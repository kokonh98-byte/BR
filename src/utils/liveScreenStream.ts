import { createContext, destroyContext, domToCanvas, type Context } from 'modern-screenshot';
import type { Socket } from 'socket.io-client';

export type StreamQualityMode = 'hd' | 'fast' | 'low';

interface QualityPreset {
  width: number;
  height: number;
  captureScale: number;
  maxBitrate: number;
  maxFramerate: number;
  domBaseDelayMs: number;
  domCpuMultiplier: number;
  canvasTickMs: number;
  jpegQuality: number;
  jpegFallbackGapMs: number;
}

const QUALITY_PRESETS: Record<StreamQualityMode, QualityPreset> = {
  hd: {
    width: 1280,
    height: 720,
    captureScale: 0.85,
    maxBitrate: 1_600_000,
    maxFramerate: 15,
    domBaseDelayMs: 950,
    domCpuMultiplier: 3,
    canvasTickMs: 66,
    jpegQuality: 0.72,
    jpegFallbackGapMs: 280,
  },
  fast: {
    width: 960,
    height: 540,
    captureScale: 0.62,
    maxBitrate: 850_000,
    maxFramerate: 12,
    domBaseDelayMs: 1250,
    domCpuMultiplier: 3.5,
    canvasTickMs: 85,
    jpegQuality: 0.58,
    jpegFallbackGapMs: 420,
  },
  low: {
    width: 640,
    height: 360,
    captureScale: 0.42,
    maxBitrate: 280_000,
    maxFramerate: 5,
    domBaseDelayMs: 2400,
    domCpuMultiplier: 4.5,
    canvasTickMs: 200,
    jpegQuality: 0.44,
    jpegFallbackGapMs: 900,
  },
};

function normalizeQuality(raw: unknown, fallbackHd = false): StreamQualityMode {
  if (raw === 'hd' || raw === 'fast' || raw === 'low') return raw;
  return fallbackHd ? 'hd' : 'fast';
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const TRANSPARENT_PX =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const MAX_JPEG_LEN = 530_000;

export interface LiveStreamMeta {
  screen: string;
  phase?: string;
  score?: number;
  gold?: number;
  blue?: number;
}

export interface LiveScreenPublisher {
  start: (hd: boolean, watcherIds?: string[], quality?: StreamQualityMode) => void;
  updateHd: (hd: boolean, watcherIds?: string[], quality?: StreamQualityMode) => void;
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

function applyVideoSenderLimits(pc: RTCPeerConnection, mode: StreamQualityMode) {
  const preset = QUALITY_PRESETS[mode];
  try {
    const senders = pc.getSenders();
    for (const sender of senders) {
      if (sender.track?.kind !== 'video') continue;
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = preset.maxBitrate;
      params.encodings[0].maxFramerate = preset.maxFramerate;
      if ('degradationPreference' in params) {
        (params as RTCRtpSendParameters & { degradationPreference?: string }).degradationPreference =
          mode === 'hd' ? 'maintain-resolution' : 'maintain-framerate';
      }
      void sender.setParameters(params).catch(() => {});
    }
  } catch {
    // Some browsers restrict setParameters before negotiation completes
  }
}

export function createLiveScreenPublisher(
  socket: Socket,
  getMeta: () => LiveStreamMeta,
): LiveScreenPublisher {
  let active = false;
  let quality: StreamQualityMode = 'fast';
  let destroyed = false;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = QUALITY_PRESETS.fast.width;
  outCanvas.height = QUALITY_PRESETS.fast.height;
  const outCtx = outCanvas.getContext('2d', { alpha: false });

  let mediaStream: MediaStream | null = null;
  const peers = new Map<string, RTCPeerConnection>();
  const pendingIce = new Map<string, RTCIceCandidateInit[]>();

  let captureCtx: Context<HTMLElement> | null = null;
  let captureCtxSizeKey = '';
  let adaptiveJpegQuality = QUALITY_PRESETS.fast.jpegQuality;

  let canvasLoopTimer = 0;
  let canvasLoopTickMs = 0;
  let domLoopTimer = 0;
  let quickCaptureTimer = 0;
  let lastJpegSentAt = 0;
  let lastDomFinishedAt = 0;
  let lastDomDurationMs = 250;
  let capturingDom = false;
  let domNeedsRecapture = false;

  const ensureCanvasSize = () => {
    const preset = QUALITY_PRESETS[quality];
    if (outCanvas.width !== preset.width || outCanvas.height !== preset.height) {
      outCanvas.width = preset.width;
      outCanvas.height = preset.height;
    }
  };

  const disposeCaptureContext = () => {
    if (captureCtx) {
      try {
        destroyContext(captureCtx);
      } catch {
        // ignore cleanup error
      }
      captureCtx = null;
      captureCtxSizeKey = '';
    }
  };

  const ensureMediaStream = (): MediaStream | null => {
    if (mediaStream && mediaStream.getVideoTracks().some(t => t.readyState === 'live')) {
      return mediaStream;
    }
    try {
      const cap = (
        outCanvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }
      ).captureStream;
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

  // Single-pass JPEG encode; adapts quality gradually for the next tick instead of blocking the frame
  const emitJpegFrame = () => {
    if (!active || destroyed || document.hidden) return;
    const meta = getMeta();
    const preset = QUALITY_PRESETS[quality];
    try {
      const targetQ = Math.min(preset.jpegQuality, adaptiveJpegQuality);
      const frame = outCanvas.toDataURL('image/jpeg', targetQ);
      if (frame.length > MAX_JPEG_LEN) {
        adaptiveJpegQuality = Math.max(0.28, adaptiveJpegQuality - 0.1);
        return;
      }
      if (frame.length < MAX_JPEG_LEN * 0.55 && adaptiveJpegQuality < preset.jpegQuality) {
        adaptiveJpegQuality = Math.min(preset.jpegQuality, adaptiveJpegQuality + 0.05);
      }
      if (frame.startsWith('data:image/jpeg;base64,')) {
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
    applyVideoSenderLimits(pc, quality);

    pc.onicecandidate = ev => {
      if (ev.candidate && active && !destroyed) {
        socket.emit('webrtc:ice', {
          toSid: watcherSid,
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        applyVideoSenderLimits(pc, quality);
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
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

  const getOrCreateDomContext = async (
    target: HTMLElement,
    vw: number,
    vh: number,
    captureScale: number,
  ): Promise<Context<HTMLElement> | null> => {
    const key = `${vw}x${vh}@${captureScale}`;
    if (captureCtx && captureCtxSizeKey === key && captureCtx.node === target) {
      return captureCtx;
    }
    disposeCaptureContext();
    try {
      const ctx = await createContext(target, {
        autoDestruct: false,
        width: vw,
        height: vh,
        scale: captureScale,
        backgroundColor: '#090d1f',
        font: false,
        drawImageInterval: 0,
        timeout: 2400,
        features: {
          copyScrollbar: false,
          restoreScrollPosition: false,
          fixSvgXmlDecode: false,
        },
        fetch: {
          requestInit: { mode: 'cors', cache: 'force-cache' },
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
          if (tag === 'SCRIPT' || tag === 'NOSCRIPT' || tag === 'VIDEO') return false;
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
      captureCtx = ctx;
      captureCtxSizeKey = key;
      return ctx;
    } catch {
      return null;
    }
  };

  const captureDomOnce = async () => {
    if (!active || destroyed || document.hidden || capturingDom) {
      if (active && !destroyed && !document.hidden) domNeedsRecapture = true;
      return;
    }
    const meta = getMeta();
    if ((meta.screen === 'single' || meta.screen === 'multi') && findMainGameCanvas()) {
      return;
    }

    capturingDom = true;
    domNeedsRecapture = false;
    const t0 = performance.now();
    const target = document.getElementById('root') || document.body;
    const vw = Math.max(320, window.innerWidth || 1280);
    const vh = Math.max(200, window.innerHeight || 720);
    const preset = QUALITY_PRESETS[quality];

    try {
      const ctx = await getOrCreateDomContext(target, vw, vh, preset.captureScale);
      if (!ctx || !active || destroyed) return;

      const captured = await domToCanvas(ctx);
      if (!active || destroyed) return;

      ensureCanvasSize();
      drawContain(captured, captured.width, captured.height);

      const p2pHealthy = hasConnectedPeer();
      if (!p2pHealthy || Date.now() - lastJpegSentAt > 2500) {
        emitJpegFrame();
      }
    } catch {
      disposeCaptureContext();
    } finally {
      lastDomDurationMs = Math.max(80, Math.min(2000, performance.now() - t0));
      lastDomFinishedAt = Date.now();
      capturingDom = false;
      if (domNeedsRecapture && active && !destroyed) {
        domNeedsRecapture = false;
        const wait = Math.max(320, lastDomDurationMs * 2);
        if (quickCaptureTimer) window.clearTimeout(quickCaptureTimer);
        quickCaptureTimer = window.setTimeout(() => {
          quickCaptureTimer = 0;
          void captureDomOnce();
        }, wait);
      }
    }
  };

  const stopCanvasLoop = () => {
    if (canvasLoopTimer) {
      window.clearInterval(canvasLoopTimer);
      canvasLoopTimer = 0;
      canvasLoopTickMs = 0;
    }
  };

  const startCanvasLoop = () => {
    const preset = QUALITY_PRESETS[quality];
    if (canvasLoopTimer && canvasLoopTickMs === preset.canvasTickMs) return;
    stopCanvasLoop();
    canvasLoopTickMs = preset.canvasTickMs;
    canvasLoopTimer = window.setInterval(() => {
      if (!active || destroyed || document.hidden) return;
      const meta = getMeta();
      if (meta.screen !== 'single' && meta.screen !== 'multi') return;
      const gameCv = findMainGameCanvas();
      if (!gameCv) return;
      ensureCanvasSize();
      try {
        drawContain(gameCv, gameCv.width, gameCv.height);
        const now = Date.now();
        const curPreset = QUALITY_PRESETS[quality];
        const minGap = hasConnectedPeer() ? 2200 : curPreset.jpegFallbackGapMs;
        if (now - lastJpegSentAt >= minGap) {
          emitJpegFrame();
        }
      } catch {
        // ignore transient canvas read error
      }
    }, preset.canvasTickMs);
  };

  const stopLoops = () => {
    stopCanvasLoop();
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
    const preset = QUALITY_PRESETS[quality];
    const baseDelay =
      meta.screen === 'single' || meta.screen === 'multi'
        ? 1800
        : preset.domBaseDelayMs;
    const delay = Math.min(5500, Math.max(baseDelay, Math.round(lastDomDurationMs * preset.domCpuMultiplier)));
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
    startCanvasLoop();
    domLoopTimer = window.setTimeout(async () => {
      if (!active || destroyed) return;
      await captureDomOnce();
      scheduleNextDomTick();
    }, 100);
  };

  const applyQualityChange = (nextMode: StreamQualityMode, forceImmediateDom = false) => {
    const changed = nextMode !== quality;
    quality = nextMode;
    adaptiveJpegQuality = QUALITY_PRESETS[nextMode].jpegQuality;
    ensureCanvasSize();
    for (const pc of peers.values()) {
      applyVideoSenderLimits(pc, quality);
    }
    if (active) {
      startCanvasLoop();
      if (changed || forceImmediateDom) {
        disposeCaptureContext();
        void captureDomOnce();
      }
    }
  };

  const onWebRtcRequest = (d: {
    watcherSid?: string;
    hd?: boolean;
    quality?: StreamQualityMode;
    forceRestart?: boolean;
  }) => {
    if (!active || destroyed || !d?.watcherSid) return;
    const sid = String(d.watcherSid);
    const nextMode = normalizeQuality(d.quality, Boolean(d.hd));
    if (nextMode !== quality) {
      applyQualityChange(nextMode, false);
    }
    const existing = peers.get(sid);
    if (
      !d.forceRestart &&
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
      applyVideoSenderLimits(pc, quality);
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
    disposeCaptureContext();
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
    start(nextHd: boolean, watcherIds?: string[], nextQuality?: StreamQualityMode) {
      if (destroyed) return;
      const mode = normalizeQuality(nextQuality, nextHd);
      quality = mode;
      adaptiveJpegQuality = QUALITY_PRESETS[mode].jpegQuality;
      if (!active) {
        active = true;
        startLoops();
      } else {
        applyQualityChange(mode, false);
      }
      syncWatcherPeers(watcherIds);
    },
    updateHd(nextHd: boolean, watcherIds?: string[], nextQuality?: StreamQualityMode) {
      if (!active || destroyed) return;
      const mode = normalizeQuality(nextQuality, nextHd);
      if (mode !== quality) {
        applyQualityChange(mode, true);
      }
      syncWatcherPeers(watcherIds);
    },
    triggerCapture() {
      if (!active || destroyed || document.hidden) return;
      const meta = getMeta();
      if (meta.screen === 'single' || meta.screen === 'multi') return;
      if (quickCaptureTimer) return;
      const preset = QUALITY_PRESETS[quality];
      const minGap = Math.max(700, lastDomDurationMs * preset.domCpuMultiplier * 0.7);
      const elapsed = Date.now() - lastDomFinishedAt;
      const wait = Math.max(250, minGap - elapsed);
      quickCaptureTimer = window.setTimeout(() => {
        quickCaptureTimer = 0;
        if (active && !destroyed) {
          void captureDomOnce();
        }
      }, wait);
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
