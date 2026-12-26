import { domToCanvas } from 'modern-screenshot';
import type { Socket } from 'socket.io-client';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const TRANSPARENT_PX =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export interface LiveStreamMeta {
  screen: string;
  phase?: string;
  score?: number;
  gold?: number;
  blue?: number;
}

export interface LiveScreenPublisher {
  start: (hd: boolean, watcherIds?: string[]) => void;
  updateHd: (hd: boolean, watcherIds?: string[]) => void;
  stop: () => void;
  triggerCapture: () => void;
  destroy: () => void;
}

function isSensitiveInput(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag !== 'input' && tag !== 'textarea') return false;
  const type = (el.getAttribute('type') || '').toLowerCase();
  if (type === 'password') return true;
  const auto = (el.getAttribute('autocomplete') || '').toLowerCase();
  const name = (el.getAttribute('name') || '').toLowerCase();
  return auto.includes('password') || name.includes('password');
}

function findMainGameCanvas(): HTMLCanvasElement | null {
  const tagged = document.querySelector<HTMLCanvasElement>('canvas[data-game-canvas="true"]');
  if (tagged && tagged.width > 0 && tagged.height > 0) return tagged;
  const canvases = Array.from(document.querySelectorAll('canvas'));
  let best: HTMLCanvasElement | null = null;
  let bestArea = 0;
  for (const cv of canvases) {
    if (cv.closest('[data-dev-monitor-ignore="true"]')) continue;
    const rect = cv.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (rect.width >= 300 && rect.height >= 200 && area > bestArea && cv.width > 0 && cv.height > 0) {
      best = cv;
      bestArea = area;
    }
  }
  return best;
}

export function createLiveScreenPublisher(
  socket: Socket,
  getMeta: () => LiveStreamMeta,
): LiveScreenPublisher {
  let active = false;
  let hd = false;
  let destroyed = false;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = 854;
  outCanvas.height = 480;
  const outCtx = outCanvas.getContext('2d');

  let mediaStream: MediaStream | null = null;
  const peers = new Map<string, RTCPeerConnection>();
  const pendingIce = new Map<string, RTCIceCandidateInit[]>();

  let canvasLoopTimer = 0;
  let domLoopTimer = 0;
  let quickCaptureTimer = 0;
  let lastJpegSentAt = 0;
  let capturingDom = false;
  let domNeedsRecapture = false;

  const ensureCanvasSize = () => {
    const w = hd ? 1024 : 854;
    const h = hd ? 576 : 480;
    if (outCanvas.width !== w || outCanvas.height !== h) {
      outCanvas.width = w;
      outCanvas.height = h;
    }
  };

  const ensureMediaStream = (): MediaStream | null => {
    if (mediaStream && mediaStream.getVideoTracks().some(t => t.readyState === 'live')) {
      return mediaStream;
    }
    try {
      const cap = (outCanvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream;
      if (typeof cap !== 'function') return null;
      mediaStream = cap.call(outCanvas, 15);
      return mediaStream;
    } catch {
      return null;
    }
  };

  const drawContain = (src: CanvasImageSource, sw: number, sh: number) => {
    if (!outCtx || sw <= 0 || sh <= 0) return;
    const dw = outCanvas.width;
    const dh = outCanvas.height;
    outCtx.fillStyle = '#090d1f';
    outCtx.fillRect(0, 0, dw, dh);
    const scale = Math.min(dw / sw, dh / sh);
    const rw = Math.max(1, Math.round(sw * scale));
    const rh = Math.max(1, Math.round(sh * scale));
    const dx = Math.round((dw - rw) / 2);
    const dy = Math.round((dh - rh) / 2);
    outCtx.drawImage(src, 0, 0, sw, sh, dx, dy, rw, rh);
  };

  const emitJpegFrame = (preferredQuality: number) => {
    if (!active || destroyed) return;
    const meta = getMeta();
    try {
      let frame = outCanvas.toDataURL('image/jpeg', preferredQuality);
      if (frame.length > 395_000) {
        frame = outCanvas.toDataURL('image/jpeg', 0.44);
      }
      if (frame.length > 395_000) {
        frame = outCanvas.toDataURL('image/jpeg', 0.30);
      }
      if (frame.startsWith('data:image/jpeg;base64,') && frame.length <= 415_000) {
        lastJpegSentAt = Date.now();
        socket.emit('player:canvas_frame', {
          frame,
          phase: meta.phase || undefined,
          score: typeof meta.score === 'number' ? Math.floor(meta.score) : undefined,
          gold: typeof meta.gold === 'number' ? Math.floor(meta.gold) : undefined,
          blue: typeof meta.blue === 'number' ? Math.floor(meta.blue) : undefined,
        });
      }
    } catch {
      // Ignore transient encode error
    }
  };

  const hasConnectedPeer = (): boolean => {
    for (const pc of peers.values()) {
      if (pc.connectionState === 'connected' || pc.iceConnectionState === 'connected') {
        return true;
      }
    }
    return false;
  };

  const closePeer = (watcherSid: string) => {
    const pc = peers.get(watcherSid);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore close error
      }
      peers.delete(watcherSid);
    }
    pendingIce.delete(watcherSid);
  };

  const closeAllPeers = () => {
    for (const sid of [...peers.keys()]) {
      closePeer(sid);
    }
  };

  const createAndSendOffer = async (watcherSid: string) => {
    if (!active || destroyed || !watcherSid) return;
    const stream = ensureMediaStream();
    if (!stream) return;

    closePeer(watcherSid);
    let pc: RTCPeerConnection;
    try {
      pc = new RTCPeerConnection(RTC_CONFIG);
    } catch {
      return;
    }
    peers.set(watcherSid, pc);

    for (const track of stream.getTracks()) {
      try {
        pc.addTrack(track, stream);
      } catch {
        // ignore addTrack error
      }
    }

    pc.onicecandidate = ev => {
      if (ev.candidate && active && !destroyed) {
        socket.emit('webrtc:ice', {
          toSid: watcherSid,
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        closePeer(watcherSid);
      }
    };

    try {
      const offer = await pc.createOffer({
        offerToReceiveAudio: false,
        offerToReceiveVideo: false,
      });
      if (!active || destroyed || peers.get(watcherSid) !== pc) return;
      await pc.setLocalDescription(offer);
      socket.emit('player:webrtc_offer', {
        watcherSid,
        sdp: offer,
      });
    } catch {
      closePeer(watcherSid);
    }
  };

  const syncWatcherPeers = (watcherIds?: string[]) => {
    if (!Array.isArray(watcherIds)) return;
    const valid = new Set(watcherIds.filter(Boolean));
    for (const sid of [...peers.keys()]) {
      if (!valid.has(sid)) closePeer(sid);
    }
    for (const sid of valid) {
      if (!peers.has(sid)) {
        void createAndSendOffer(sid);
      }
    }
  };

  const captureDomOnce = async () => {
    if (!active || destroyed || capturingDom) {
      if (active && !destroyed) domNeedsRecapture = true;
      return;
    }
    const meta = getMeta();
    // If currently in a run with a live game canvas, fast canvas loop handles frames
    if ((meta.screen === 'single' || meta.screen === 'multi') && findMainGameCanvas()) {
      return;
    }

    capturingDom = true;
    domNeedsRecapture = false;
    const vw = Math.max(320, window.innerWidth || 1280);
    const vh = Math.max(200, window.innerHeight || 720);
    const captureScale = hd ? 0.62 : 0.48;

    try {
      const captured = await domToCanvas(document.body, {
        width: vw,
        height: vh,
        scale: captureScale,
        backgroundColor: '#090d1f',
        font: false,
        timeout: 2400,
        features: {
          copyScrollbar: false,
          restoreScrollPosition: false,
          fixSvgXmlDecode: true,
        },
        fetch: {
          requestInit: { mode: 'cors' },
          placeholderImage: TRANSPARENT_PX,
        },
        style: {
          width: `${vw}px`,
          height: `${vh}px`,
          overflow: 'hidden',
        },
        filter: (el: Node) => {
          if (!(el instanceof Element)) return true;
          const tag = el.tagName;
          if (tag === 'SCRIPT' || tag === 'NOSCRIPT') return false;
          if (el.getAttribute('data-dev-monitor-ignore') === 'true') return false;
          return true;
        },
        onCloneEachNode: (cloned: Node) => {
          if (!(cloned instanceof Element)) return;
          if (isSensitiveInput(cloned)) {
            const input = cloned as HTMLInputElement;
            input.value = '';
            input.setAttribute('value', '');
            if ((input.getAttribute('type') || '').toLowerCase() === 'password') {
              input.setAttribute('placeholder', '••••••');
            }
          }
        },
      });

      if (!active || destroyed) return;
      ensureCanvasSize();
      drawContain(captured, captured.width, captured.height);

      // Push fallback JPEG frame immediately (lower cadence if WebRTC P2P is already healthy)
      const p2pHealthy = hasConnectedPeer();
      if (!p2pHealthy || Date.now() - lastJpegSentAt > 1200) {
        emitJpegFrame(hd ? 0.64 : 0.54);
      }
    } catch {
      // Ignore transient capture errors so loop stays alive
    } finally {
      capturingDom = false;
      if (domNeedsRecapture && active && !destroyed) {
        domNeedsRecapture = false;
        window.setTimeout(() => void captureDomOnce(), 80);
      }
    }
  };

  const stopLoops = () => {
    if (canvasLoopTimer) {
      window.clearInterval(canvasLoopTimer);
      canvasLoopTimer = 0;
    }
    if (domLoopTimer) {
      window.clearTimeout(domLoopTimer);
      domLoopTimer = 0;
    }
    if (quickCaptureTimer) {
      window.clearTimeout(quickCaptureTimer);
      quickCaptureTimer = 0;
    }
  };

  const scheduleNextDomTick = () => {
    if (!active || destroyed) return;
    if (domLoopTimer) window.clearTimeout(domLoopTimer);
    const meta = getMeta();
    const delay =
      meta.screen === 'single' || meta.screen === 'multi'
        ? 900
        : hd
          ? 420
          : 620;
    domLoopTimer = window.setTimeout(async () => {
      if (!active || destroyed) return;
      await captureDomOnce();
      scheduleNextDomTick();
    }, delay);
  };

  const startLoops = () => {
    stopLoops();
    ensureCanvasSize();
    ensureMediaStream();

    // Fast 12.5 FPS loop for live gameplay <canvas> frames (feeds WebRTC smoothly + JPEG fallback)
    canvasLoopTimer = window.setInterval(() => {
      if (!active || destroyed) return;
      const meta = getMeta();
      if (meta.screen !== 'single' && meta.screen !== 'multi') return;
      const gameCv = findMainGameCanvas();
      if (!gameCv) return;
      ensureCanvasSize();
      try {
        drawContain(gameCv, gameCv.width, gameCv.height);
        const now = Date.now();
        const minGap = hasConnectedPeer() ? 1000 : hd ? 220 : 300;
        if (now - lastJpegSentAt >= minGap) {
          emitJpegFrame(hd ? 0.66 : 0.56);
        }
      } catch {
        // ignore transient canvas read error
      }
    }, 80);

    // Kick off an immediate DOM capture for menus/rooms + adaptive loop
    void captureDomOnce();
    scheduleNextDomTick();
  };

  const onWebRtcRequest = (d: { watcherSid?: string; hd?: boolean }) => {
    if (!active || destroyed || !d?.watcherSid) return;
    const sid = String(d.watcherSid);
    if (typeof d.hd === 'boolean' && d.hd !== hd) {
      hd = d.hd;
      ensureCanvasSize();
    }
    const existing = peers.get(sid);
    if (
      existing &&
      (existing.connectionState === 'new' ||
        existing.connectionState === 'connecting' ||
        existing.connectionState === 'connected')
    ) {
      return;
    }
    void createAndSendOffer(sid);
  };

  const onWebRtcAnswer = async (d: { watcherSid?: string; sdp?: RTCSessionDescriptionInit }) => {
    const sid = String(d?.watcherSid || '');
    const pc = peers.get(sid);
    if (!pc || !d?.sdp) return;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(d.sdp));
      const queued = pendingIce.get(sid) || [];
      pendingIce.delete(sid);
      for (const c of queued) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
    } catch {
      closePeer(sid);
    }
  };

  const onIce = async (d: { fromSid?: string; candidate?: RTCIceCandidateInit }) => {
    const sid = String(d?.fromSid || '');
    const pc = peers.get(sid);
    if (!pc || !d?.candidate) return;
    if (!pc.remoteDescription) {
      const arr = pendingIce.get(sid) || [];
      arr.push(d.candidate);
      pendingIce.set(sid, arr.slice(-20));
      return;
    }
    try {
      await pc.addIceCandidate(new RTCIceCandidate(d.candidate));
    } catch {
      // ignore stale ICE candidate
    }
  };

  socket.on('player:webrtc_request', onWebRtcRequest);
  socket.on('player:webrtc_answer', onWebRtcAnswer);
  socket.on('webrtc:ice', onIce);

  const stop = () => {
    active = false;
    stopLoops();
    closeAllPeers();
    if (mediaStream) {
      for (const t of mediaStream.getTracks()) {
        try {
          t.stop();
        } catch {
          // ignore
        }
      }
      mediaStream = null;
    }
  };

  return {
    start(nextHd: boolean, watcherIds?: string[]) {
      if (destroyed) return;
      hd = nextHd;
      if (!active) {
        active = true;
        startLoops();
      } else {
        ensureCanvasSize();
        void captureDomOnce();
      }
      syncWatcherPeers(watcherIds);
    },
    updateHd(nextHd: boolean, watcherIds?: string[]) {
      if (!active || destroyed) return;
      if (nextHd !== hd) {
        hd = nextHd;
        ensureCanvasSize();
        void captureDomOnce();
      }
      syncWatcherPeers(watcherIds);
    },
    triggerCapture() {
      if (!active || destroyed) return;
      const meta = getMeta();
      if (meta.screen === 'single' || meta.screen === 'multi') return;
      if (quickCaptureTimer) return;
      quickCaptureTimer = window.setTimeout(() => {
        quickCaptureTimer = 0;
        if (active && !destroyed) {
          void captureDomOnce();
        }
      }, 130);
    },
    stop,
    destroy() {
      destroyed = true;
      stop();
      socket.off('player:webrtc_request', onWebRtcRequest);
      socket.off('player:webrtc_answer', onWebRtcAnswer);
      socket.off('webrtc:ice', onIce);
    },
  };
}
