import {
  Eye,
  Film,
  Gauge,
  LayoutGrid,
  Maximize2,
  Minimize2,
  MousePointer2,
  Radio,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { SkinThumb } from './CharacterPreview';
import { DevReplayGalleryModal } from './DevReplayGalleryModal';
import type { StreamQualityMode } from '../utils/liveScreenStream';
import { sound } from '../utils/sound';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const QUALITY_STORAGE_KEY = 'ballrun_dev_stream_quality';
const QUALITY_ORDER: StreamQualityMode[] = ['hd', 'fast', 'low'];
const QUALITY_META: Record<
  StreamQualityMode,
  { label: string; badgeClass: string; title: string }
> = {
  hd: {
    label: 'HD',
    badgeClass: 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200 hover:bg-emerald-500/40',
    title: 'HD (720p · 15 FPS · crisp text) — click to switch to Fast',
  },
  fast: {
    label: 'Fast',
    badgeClass: 'bg-cyan-500/25 border-cyan-400/70 text-cyan-200 hover:bg-cyan-500/40',
    title: 'Fast (540p · 12 FPS · balanced) — click to switch to Low-FPS',
  },
  low: {
    label: 'Low-FPS',
    badgeClass: 'bg-amber-500/25 border-amber-400/70 text-amber-200 hover:bg-amber-500/40',
    title: 'Low-FPS (360p · 5 FPS · minimal CPU) — click to switch to HD',
  },
};

function readInitialQuality(): StreamQualityMode {
  try {
    const saved = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    if (saved === 'hd' || saved === 'fast' || saved === 'low') return saved;
  } catch {
    // ignore storage errors
  }
  return 'fast';
}

const RECONNECT_DELAYS_MS = [1200, 2400, 4500, 8000, 8000, 8000];

export interface DevLivePlayer {
  username: string;
  skin: string;
  level: number;
  rank: string;
  screen: string;
  location: string;
  status: 'playing' | 'lobby' | 'idle';
  phase: string;
  score: number;
  gold: number;
  blue: number;
  canStreamCanvas: boolean;
  watchedCount: number;
  isStaff?: boolean;
}

interface CanvasFramePayload {
  username: string;
  frame: string;
  phase: string;
  score: number;
  gold: number;
  blue: number;
  ts: number;
}

interface PlayerInputPayload {
  username: string;
  kind: 'move' | 'click' | 'key';
  x: number;
  y: number;
  label: string;
  screen: string;
  ts: number;
}

interface ClickRipple {
  id: number;
  x: number;
  y: number;
  label: string;
  ts: number;
}

interface ActionEntry {
  id: number;
  kind: 'click' | 'key';
  label: string;
  screen: string;
  ts: number;
}

interface TrackedPlayerInput {
  x: number;
  y: number;
  cursorTs: number;
  screen: string;
  ripples: ClickRipple[];
  actions: ActionEntry[];
}

interface DevLiveMonitorDockProps {
  socket: Socket | null;
  authToken: string;
  currentUsername?: string;
}

function getStageGradient(screen: string): string {
  switch (screen) {
    case 'single':
    case 'multi':
      return 'from-sky-950 via-indigo-950 to-slate-950';
    case 'marketplace':
      return 'from-emerald-950 via-teal-950 to-slate-950';
    case 'minigames':
      return 'from-fuchsia-950 via-purple-950 to-slate-950';
    case 'bidding':
      return 'from-amber-950 via-orange-950 to-slate-950';
    case 'world':
      return 'from-cyan-950 via-blue-950 to-slate-950';
    case 'editor':
    case 'browser':
      return 'from-violet-950 via-slate-900 to-slate-950';
    default:
      return 'from-slate-900 via-indigo-950 to-slate-950';
  }
}

function LiveVideoSurface({
  stream,
  userKey,
  onReadyChange,
}: {
  stream: MediaStream | null;
  userKey: string;
  onReadyChange: (key: string, ready: boolean) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onReadyRef = useRef(onReadyChange);
  onReadyRef.current = onReadyChange;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !stream) {
      onReadyRef.current(userKey, false);
      return;
    }
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    const handleReady = () => onReadyRef.current(userKey, el.readyState >= 2 && el.videoWidth > 0);
    const handleEmpty = () => onReadyRef.current(userKey, false);
    el.addEventListener('loadeddata', handleReady);
    el.addEventListener('playing', handleReady);
    el.addEventListener('emptied', handleEmpty);
    void el.play().catch(() => {});
    handleReady();
    return () => {
      el.removeEventListener('loadeddata', handleReady);
      el.removeEventListener('playing', handleReady);
      el.removeEventListener('emptied', handleEmpty);
      onReadyRef.current(userKey, false);
    };
  }, [stream, userKey]);

  if (!stream) return null;
  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
      className="w-full h-full object-contain bg-black"
    />
  );
}

export function DevLiveMonitorDock({
  socket,
  authToken,
  currentUsername,
}: DevLiveMonitorDockProps) {
  const [open, setOpen] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const [players, setPlayers] = useState<DevLivePlayer[]>([]);
  const [watchingUsers, setWatchingUsers] = useState<string[]>([]);
  const [fullscreenUser, setFullscreenUser] = useState<string | null>(null);
  const [framesMap, setFramesMap] = useState<Record<string, CanvasFramePayload>>({});
  const [inputsMap, setInputsMap] = useState<Record<string, TrackedPlayerInput>>({});
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [rtcReadyMap, setRtcReadyMap] = useState<Record<string, boolean>>({});
  const [reconnectingMap, setReconnectingMap] = useState<Record<string, boolean>>({});
  const [quality, setQuality] = useState<StreamQualityMode>(readInitialQuality);
  const [galleryUser, setGalleryUser] = useState<string | null>(null);

  const fullscreenContainerRef = useRef<HTMLDivElement | null>(null);
  const authTokenRef = useRef<string>(authToken);
  const watchingRef = useRef<string[]>([]);
  const fullscreenRef = useRef<string | null>(null);
  const qualityRef = useRef<StreamQualityMode>(quality);
  const seqRef = useRef<number>(1);
  const lastMoveUpdateRef = useRef<Record<string, number>>({});
  const peersRef = useRef<Map<string, { pc: RTCPeerConnection; targetSid: string }>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const reconnectTimersRef = useRef<Map<string, number>>(new Map());
  const reconnectAttemptsRef = useRef<Map<string, number>>(new Map());

  authTokenRef.current = authToken;
  watchingRef.current = watchingUsers;
  fullscreenRef.current = fullscreenUser;
  qualityRef.current = quality;

  const isUserStillWatched = (userKey: string): boolean => {
    if (fullscreenRef.current?.toLowerCase() === userKey) return true;
    return watchingRef.current.some(u => u.toLowerCase() === userKey);
  };

  const resolveWatchedDisplayName = (userKey: string): string | null => {
    if (fullscreenRef.current?.toLowerCase() === userKey) return fullscreenRef.current;
    return watchingRef.current.find(u => u.toLowerCase() === userKey) || null;
  };

  const clearReconnectTimer = (userKey: string) => {
    const t = reconnectTimersRef.current.get(userKey);
    if (t) {
      window.clearTimeout(t);
      reconnectTimersRef.current.delete(userKey);
    }
  };

  const clearAllReconnectTimers = () => {
    for (const t of reconnectTimersRef.current.values()) {
      window.clearTimeout(t);
    }
    reconnectTimersRef.current.clear();
    reconnectAttemptsRef.current.clear();
    setReconnectingMap({});
  };

  const handleVideoReadyChange = useCallback((key: string, ready: boolean) => {
    setRtcReadyMap(prev => (prev[key] === ready ? prev : { ...prev, [key]: ready }));
    if (ready) {
      reconnectAttemptsRef.current.delete(key);
      clearReconnectTimer(key);
      setReconnectingMap(prev => {
        if (!prev[key]) return prev;
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
  }, []);

  const closePeerForUser = (userKey: string, keepReconnectState = false) => {
    const entry = peersRef.current.get(userKey);
    if (entry) {
      try {
        entry.pc.onicecandidate = null;
        entry.pc.ontrack = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.close();
      } catch {
        // ignore close error
      }
      pendingIceRef.current.delete(entry.targetSid);
      peersRef.current.delete(userKey);
    }
    if (!keepReconnectState) {
      clearReconnectTimer(userKey);
      reconnectAttemptsRef.current.delete(userKey);
      setReconnectingMap(prev => {
        if (!prev[userKey]) return prev;
        const copy = { ...prev };
        delete copy[userKey];
        return copy;
      });
    }
    setRemoteStreams(prev => {
      if (!prev[userKey]) return prev;
      const copy = { ...prev };
      delete copy[userKey];
      return copy;
    });
    setRtcReadyMap(prev => {
      if (!prev[userKey]) return prev;
      const copy = { ...prev };
      delete copy[userKey];
      return copy;
    });
  };

  const closeAllPeers = () => {
    clearAllReconnectTimers();
    for (const key of [...peersRef.current.keys()]) {
      closePeerForUser(key);
    }
  };

  const schedulePeerReconnect = (sock: Socket, userKey: string) => {
    if (!isUserStillWatched(userKey)) {
      closePeerForUser(userKey);
      return;
    }
    if (reconnectTimersRef.current.has(userKey)) return;
    const attempt = reconnectAttemptsRef.current.get(userKey) || 0;
    if (attempt >= RECONNECT_DELAYS_MS.length) {
      setReconnectingMap(prev => {
        if (!prev[userKey]) return prev;
        const copy = { ...prev };
        delete copy[userKey];
        return copy;
      });
      return;
    }
    const delay = RECONNECT_DELAYS_MS[attempt];
    reconnectAttemptsRef.current.set(userKey, attempt + 1);
    setReconnectingMap(prev => (prev[userKey] ? prev : { ...prev, [userKey]: true }));

    const timer = window.setTimeout(() => {
      reconnectTimersRef.current.delete(userKey);
      if (!sock.connected || !isUserStillWatched(userKey)) return;
      const targetUsername = resolveWatchedDisplayName(userKey);
      if (!targetUsername) return;
      sock.emit('dev:webrtc_request', {
        token: authTokenRef.current || undefined,
        targetUsername,
        quality: qualityRef.current,
        forceRestart: true,
      });
    }, delay);
    reconnectTimersRef.current.set(userKey, timer);
  };

  const forceReconnectUser = (username: string) => {
    if (!socket) return;
    sound.click();
    const key = username.toLowerCase();
    closePeerForUser(key, true);
    reconnectAttemptsRef.current.set(key, 0);
    setReconnectingMap(prev => ({ ...prev, [key]: true }));
    socket.emit('dev:webrtc_request', {
      token: authTokenRef.current || undefined,
      targetUsername: username,
      quality: qualityRef.current,
      forceRestart: true,
    });
  };

  const cycleQuality = () => {
    sound.click();
    setQuality(prev => {
      const idx = QUALITY_ORDER.indexOf(prev);
      const next = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
      try {
        window.localStorage.setItem(QUALITY_STORAGE_KEY, next);
      } catch {
        // ignore storage error
      }
      return next;
    });
  };

  // Zero-churn cleanup sweep: ONLY triggers a re-render when expired ripples/actions actually exist
  useEffect(() => {
    if (watchingUsers.length === 0 && !fullscreenUser) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setInputsMap(prev => {
        let changed = false;
        const next: Record<string, TrackedPlayerInput> = {};
        for (const [k, v] of Object.entries(prev)) {
          const freshRipples = v.ripples.filter(r => now - r.ts < 1400);
          const freshActions = v.actions.filter(a => now - a.ts < 12000);
          const keepCursor = now - v.cursorTs < 6500 ? v.cursorTs : 0;
          if (
            freshRipples.length !== v.ripples.length ||
            freshActions.length !== v.actions.length ||
            keepCursor !== v.cursorTs
          ) {
            changed = true;
            next[k] = { ...v, cursorTs: keepCursor, ripples: freshRipples, actions: freshActions };
          } else {
            next[k] = v;
          }
        }
        return changed ? next : prev;
      });
    }, 1200);
    return () => window.clearInterval(id);
  }, [watchingUsers.length, fullscreenUser]);

  // Stable staff-only socket subscription (WebRTC signaling + auto-reconnect + JPEG relay + input overlay)
  useEffect(() => {
    if (!socket) return;

    const subscribe = () => {
      socket.emit('dev:players_subscribe', { token: authTokenRef.current || undefined });
    };

    const resyncWatch = (forceRestartRtc = false) => {
      const targetSet = new Set<string>(watchingRef.current.slice(0, 4));
      if (fullscreenRef.current) {
        targetSet.add(fullscreenRef.current);
      }
      const list = [...targetSet].slice(0, 4);
      if (list.length === 0) return;
      socket.emit('dev:watch_set', {
        token: authTokenRef.current || undefined,
        usernames: list,
        hdUser: qualityRef.current === 'hd' ? fullscreenRef.current || list[0] : null,
        quality: qualityRef.current,
      });
      if (forceRestartRtc) {
        for (const uname of list) {
          const key = uname.toLowerCase();
          reconnectAttemptsRef.current.delete(key);
          clearReconnectTimer(key);
          socket.emit('dev:webrtc_request', {
            token: authTokenRef.current || undefined,
            targetUsername: uname,
            quality: qualityRef.current,
            forceRestart: true,
          });
        }
      }
    };

    const onConnect = () => {
      subscribe();
      resyncWatch(true);
    };

    const onList = (d: { players?: DevLivePlayer[] }) => {
      if (!Array.isArray(d?.players)) return;
      setPlayers(d.players);
      // If a watched player came back online without an active WebRTC peer, reconnect automatically
      const onlineKeys = new Set(d.players.map(p => p.username.toLowerCase()));
      for (const uname of [...watchingRef.current, ...(fullscreenRef.current ? [fullscreenRef.current] : [])]) {
        const key = uname.toLowerCase();
        if (onlineKeys.has(key) && !peersRef.current.has(key) && !reconnectTimersRef.current.has(key)) {
          schedulePeerReconnect(socket, key);
        }
      }
    };

    const onFrame = (d: CanvasFramePayload) => {
      if (!d?.username || !d?.frame) return;
      const key = d.username.toLowerCase();
      setFramesMap(prev => ({ ...prev, [key]: d }));
    };

    const onWebRtcOffer = async (d: {
      username?: string;
      fromSid?: string;
      sdp?: RTCSessionDescriptionInit;
    }) => {
      if (!d?.username || !d?.fromSid || !d?.sdp) return;
      const key = d.username.toLowerCase();
      const targetSid = d.fromSid;

      closePeerForUser(key, true);

      let pc: RTCPeerConnection;
      try {
        pc = new RTCPeerConnection(RTC_CONFIG);
      } catch {
        schedulePeerReconnect(socket, key);
        return;
      }
      peersRef.current.set(key, { pc, targetSid });

      pc.ontrack = ev => {
        const stream = ev.streams?.[0] || new MediaStream([ev.track]);
        setRemoteStreams(prev => ({ ...prev, [key]: stream }));
        ev.track.onended = () => {
          if (peersRef.current.get(key)?.pc === pc && isUserStillWatched(key)) {
            closePeerForUser(key, true);
            schedulePeerReconnect(socket, key);
          }
        };
      };

      pc.onicecandidate = ev => {
        if (ev.candidate) {
          socket.emit('webrtc:ice', {
            toSid: targetSid,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (peersRef.current.get(key)?.pc !== pc) return;
        const state = pc.connectionState;
        if (state === 'connected') {
          reconnectAttemptsRef.current.delete(key);
          clearReconnectTimer(key);
          setReconnectingMap(prev => {
            if (!prev[key]) return prev;
            const copy = { ...prev };
            delete copy[key];
            return copy;
          });
        } else if (state === 'disconnected' || state === 'failed' || state === 'closed') {
          closePeerForUser(key, true);
          schedulePeerReconnect(socket, key);
        }
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(d.sdp));
        const queued = pendingIceRef.current.get(targetSid) || [];
        pendingIceRef.current.delete(targetSid);
        for (const c of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('dev:webrtc_answer', {
          token: authTokenRef.current || undefined,
          targetSid,
          sdp: answer,
        });
      } catch {
        closePeerForUser(key, true);
        schedulePeerReconnect(socket, key);
      }
    };

    const onIce = async (d: { fromSid?: string; candidate?: RTCIceCandidateInit }) => {
      const fromSid = String(d?.fromSid || '');
      if (!fromSid || !d?.candidate) return;
      let match: RTCPeerConnection | null = null;
      for (const entry of peersRef.current.values()) {
        if (entry.targetSid === fromSid) {
          match = entry.pc;
          break;
        }
      }
      if (!match || !match.remoteDescription) {
        const arr = pendingIceRef.current.get(fromSid) || [];
        arr.push(d.candidate);
        pendingIceRef.current.set(fromSid, arr.slice(-20));
        return;
      }
      try {
        await match.addIceCandidate(new RTCIceCandidate(d.candidate));
      } catch {
        // ignore stale ICE candidate
      }
    };

    const onInput = (d: PlayerInputPayload) => {
      if (!d?.username) return;
      const key = d.username.toLowerCase();
      const nowLocal = Date.now();
      if (d.kind === 'move') {
        const last = lastMoveUpdateRef.current[key] || 0;
        if (nowLocal - last < 160) return;
        lastMoveUpdateRef.current[key] = nowLocal;
      }
      const ts = Number.isFinite(d.ts) ? d.ts : nowLocal;
      const x = Math.max(0, Math.min(1, Number(d.x) || 0));
      const y = Math.max(0, Math.min(1, Number(d.y) || 0));
      const id = seqRef.current++;

      setInputsMap(prev => {
        const cur = prev[key] || {
          x,
          y,
          cursorTs: ts,
          screen: d.screen || '',
          ripples: [],
          actions: [],
        };

        const freshRipples = cur.ripples.filter(r => ts - r.ts < 1400);
        const nextRipples =
          d.kind === 'click'
            ? [...freshRipples.slice(-5), { id, x, y, label: d.label || '', ts }]
            : freshRipples;

        const nextActions =
          d.kind === 'click' || d.kind === 'key'
            ? [
                {
                  id,
                  kind: d.kind,
                  label: d.label || (d.kind === 'click' ? 'Click' : 'Key'),
                  screen: d.screen || cur.screen,
                  ts,
                },
                ...cur.actions.filter(a => ts - a.ts < 12000),
              ].slice(0, 4)
            : cur.actions.filter(a => ts - a.ts < 12000);

        return {
          ...prev,
          [key]: {
            x: d.kind === 'key' ? cur.x : x,
            y: d.kind === 'key' ? cur.y : y,
            cursorTs: d.kind === 'key' ? cur.cursorTs : ts,
            screen: d.screen || cur.screen,
            ripples: nextRipples,
            actions: nextActions,
          },
        };
      });
    };

    const onEnded = (d: { username?: string }) => {
      if (!d?.username) return;
      const key = d.username.toLowerCase();
      closePeerForUser(key, true);
      setFramesMap(prev => {
        if (!prev[key]) return prev;
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setInputsMap(prev => {
        if (!prev[key]) return prev;
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      if (isUserStillWatched(key)) {
        setReconnectingMap(prev => ({ ...prev, [key]: true }));
      }
    };

    subscribe();
    socket.on('connect', onConnect);
    socket.on('dev:players_list', onList);
    socket.on('dev:canvas_frame', onFrame);
    socket.on('dev:webrtc_offer', onWebRtcOffer);
    socket.on('webrtc:ice', onIce);
    socket.on('dev:player_input', onInput);
    socket.on('dev:watch_ended', onEnded);

    return () => {
      closeAllPeers();
      socket.emit('dev:watch_stop');
      socket.emit('dev:players_unsubscribe');
      socket.off('connect', onConnect);
      socket.off('dev:players_list', onList);
      socket.off('dev:canvas_frame', onFrame);
      socket.off('dev:webrtc_offer', onWebRtcOffer);
      socket.off('webrtc:ice', onIce);
      socket.off('dev:player_input', onInput);
      socket.off('dev:watch_ended', onEnded);
    };
  }, [socket]);

  // Re-subscribe automatically if token updates or list is still empty (prevents DEV 0 stall)
  useEffect(() => {
    if (!socket) return;
    if (authToken) {
      socket.emit('dev:players_subscribe', { token: authToken });
    }
    if (players.length > 0) return;
    const retryId = window.setInterval(() => {
      if (socket.connected) {
        socket.emit('dev:players_subscribe', { token: authTokenRef.current || undefined });
      }
    }, 4000);
    return () => window.clearInterval(retryId);
  }, [socket, authToken, players.length]);

  // Sync desired watch list + quality preset + prune stale WebRTC peers
  useEffect(() => {
    if (!socket) return;
    const targetSet = new Set<string>(watchingUsers.slice(0, 4));
    if (fullscreenUser) {
      targetSet.add(fullscreenUser);
    }
    const list = [...targetSet].slice(0, 4);
    const activeKeys = new Set(list.map(u => u.toLowerCase()));
    for (const key of [...peersRef.current.keys()]) {
      if (!activeKeys.has(key)) {
        closePeerForUser(key);
      }
    }
    socket.emit('dev:watch_set', {
      token: authTokenRef.current || undefined,
      usernames: list,
      hdUser: quality === 'hd' ? fullscreenUser || list[0] || null : null,
      quality,
    });
    for (const uname of list) {
      const k = uname.toLowerCase();
      if (!peersRef.current.has(k)) {
        socket.emit('dev:webrtc_request', {
          token: authTokenRef.current || undefined,
          targetUsername: uname,
          quality,
        });
      }
    }
  }, [socket, watchingUsers, fullscreenUser, authToken, quality]);

  // Keyboard Escape closes Fullscreen Theater
  useEffect(() => {
    if (!fullscreenUser) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        setFullscreenUser(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreenUser]);

  const toggleWatchUser = (username: string) => {
    sound.click();
    const lower = username.toLowerCase();
    setWatchingUsers(prev => {
      const exists = prev.some(u => u.toLowerCase() === lower);
      if (exists) {
        if (fullscreenRef.current?.toLowerCase() === lower) {
          setFullscreenUser(null);
        }
        return prev.filter(u => u.toLowerCase() !== lower);
      }
      const next = [...prev, username].slice(-4);
      setGridOpen(true);
      return next;
    });
  };

  const openWatchGridAll = () => {
    sound.click();
    const candidates = [...players]
      .sort(
        (a, b) =>
          Number(b.status === 'playing') - Number(a.status === 'playing') ||
          Number(a.username.toLowerCase() === currentUsername?.toLowerCase()) -
            Number(b.username.toLowerCase() === currentUsername?.toLowerCase()),
      )
      .slice(0, 4)
      .map(p => p.username);
    if (candidates.length === 0) return;
    setWatchingUsers(candidates);
    setGridOpen(true);
  };

  const openFullscreen = (username: string) => {
    sound.click();
    setWatchingUsers(prev =>
      prev.some(u => u.toLowerCase() === username.toLowerCase()) ? prev : [...prev, username].slice(-4),
    );
    setFullscreenUser(username);
  };

  const closeFullscreen = () => {
    sound.click();
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    setFullscreenUser(null);
  };

  const toggleNativeBrowserFullscreen = () => {
    sound.click();
    const el = fullscreenContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen?.().catch(() => {});
    }
  };

  const stopAllWatching = () => {
    sound.click();
    closeAllPeers();
    setWatchingUsers([]);
    setGridOpen(false);
    setFullscreenUser(null);
  };

  const statusColor = (status: DevLivePlayer['status']) =>
    status === 'playing' ? 'bg-emerald-400' : status === 'lobby' ? 'bg-amber-400' : 'bg-slate-500';

  const qMeta = QUALITY_META[quality];

  const renderQualityButton = (compact = false) => (
    <button
      type="button"
      onClick={cycleQuality}
      className={`border rounded-md font-extrabold flex items-center gap-1 cursor-pointer transition shrink-0 ${
        qMeta.badgeClass
      } ${compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-1 text-[11px] rounded-lg'}`}
      title={qMeta.title}
    >
      <Gauge className={compact ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'} />
      <span>{qMeta.label}</span>
    </button>
  );

  const renderInputOverlay = (username: string, isFullscreen: boolean) => {
    const key = username.toLowerCase();
    const input = inputsMap[key];
    if (!input) return null;

    const now = Date.now();
    const showCursor = input.cursorTs > 0 && now - input.cursorTs < 6500;
    const ripples = input.ripples.filter(r => now - r.ts < 1400);
    const actions = input.actions.filter(a => now - a.ts < 12000);

    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
        {ripples.map(r => (
          <div
            key={r.id}
            className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
            style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%` }}
          >
            <span
              className={`${
                isFullscreen ? 'w-12 h-12' : 'w-8 h-8'
              } rounded-full border-2 border-amber-300 bg-amber-300/20 animate-ping`}
            />
            {r.label && (
              <span
                className={`mt-1 px-1.5 py-0.5 rounded bg-amber-400/90 text-slate-950 font-extrabold whitespace-nowrap shadow ${
                  isFullscreen ? 'text-[10px]' : 'text-[8px]'
                }`}
              >
                {r.label}
              </span>
            )}
          </div>
        ))}

        {showCursor && (
          <div
            className="absolute -translate-x-1 -translate-y-1 transition-all duration-150 ease-linear"
            style={{ left: `${input.x * 100}%`, top: `${input.y * 100}%` }}
          >
            <div className="relative">
              <span className="absolute -inset-1 rounded-full bg-cyan-400/35 blur-[2px]" />
              <MousePointer2
                className={`${
                  isFullscreen ? 'w-5 h-5' : 'w-3.5 h-3.5'
                } relative text-cyan-300 fill-slate-950 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]`}
              />
            </div>
          </div>
        )}

        {actions.length > 0 && (
          <div
            className={`absolute ${
              isFullscreen ? 'top-3 right-3 gap-1.5' : 'bottom-8 right-1.5 gap-1'
            } flex flex-col items-end max-w-[65%]`}
          >
            {actions.slice(0, isFullscreen ? 4 : 2).map((a, idx) => (
              <div
                key={a.id}
                className={`px-2 py-0.5 rounded-md backdrop-blur-sm border font-mono font-bold truncate max-w-full ${
                  a.kind === 'click'
                    ? 'bg-amber-950/80 border-amber-400/60 text-amber-200'
                    : 'bg-cyan-950/80 border-cyan-400/60 text-cyan-200'
                } ${isFullscreen ? 'text-[11px]' : 'text-[8px]'}`}
                style={{ opacity: Math.max(0.45, 1 - idx * 0.2) }}
              >
                {a.kind === 'click' ? 'CLICK' : 'KEY'}: {a.label}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderVisualTile = (username: string, isFullscreen = false) => {
    const key = username.toLowerCase();
    const frame = framesMap[key];
    const meta = players.find(p => p.username.toLowerCase() === key) || null;
    const remoteStream = remoteStreams[key] || null;
    const rtcReady = Boolean(rtcReadyMap[key]);
    const isReconnecting = Boolean(reconnectingMap[key]);
    const isFreshFrame = Boolean(frame && Date.now() - frame.ts < 15000);
    const hasLiveVisual = rtcReady || isFreshFrame;

    return (
      <div className="relative w-full h-full bg-black overflow-hidden">
        {!hasLiveVisual && (
          <div
            className={`absolute inset-0 bg-gradient-to-br ${getStageGradient(meta?.screen || 'menu')} flex flex-col items-center justify-center p-4 text-center`}
          >
            <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_30%_25%,rgba(56,189,248,0.6),transparent_50%),radial-gradient(circle_at_75%_75%,rgba(250,204,21,0.45),transparent_55%)]" />
            <div className="relative z-10 flex flex-col items-center gap-2">
              <div className="animate-bounce" style={{ animationDuration: '2.6s' }}>
                <SkinThumb skinId={meta?.skin || 'default'} size={isFullscreen ? 88 : 52} />
              </div>
              <div className={`font-display font-extrabold text-white ${isFullscreen ? 'text-2xl' : 'text-sm'}`}>
                {username}
              </div>
              <div
                className={`px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 font-bold ${
                  isFullscreen ? 'text-sm' : 'text-[10px]'
                }`}
              >
                {meta?.location || 'Offline'}
              </div>
              <div className={`${isFullscreen ? 'text-xs' : 'text-[10px]'} text-slate-300/90 max-w-xs flex items-center gap-1.5`}>
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                <span>
                  {isReconnecting
                    ? 'Reconnecting live stream...'
                    : 'Connecting live screen stream...'}
                </span>
              </div>
            </div>
          </div>
        )}

        {isFreshFrame && frame && (
          <img
            src={frame.frame}
            alt={`${username} live screen`}
            className={`absolute inset-0 w-full h-full object-contain bg-black transition-opacity duration-200 ${
              rtcReady ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          />
        )}

        {remoteStream && (
          <div
            className={`absolute inset-0 w-full h-full transition-opacity duration-200 ${
              rtcReady ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <LiveVideoSurface
              stream={remoteStream}
              userKey={key}
              onReadyChange={handleVideoReadyChange}
            />
          </div>
        )}

        {renderInputOverlay(username, isFullscreen)}

        {(meta || frame) && (
          <div
            className={`absolute bottom-2 left-2 right-2 z-10 flex items-center justify-between gap-2 bg-black/70 backdrop-blur-sm rounded-lg px-2.5 py-1 ${
              isFullscreen ? 'text-xs sm:text-sm' : 'text-[10px]'
            } font-bold`}
          >
            <span className="text-sky-300 font-num">
              {((frame?.score ?? meta?.score) || 0).toLocaleString()}m
            </span>
            <span className="text-amber-300 font-num">
              🪙 {((frame?.gold ?? meta?.gold) || 0).toLocaleString()}
            </span>
            <span className="text-indigo-300 font-num">
              💎 {((frame?.blue ?? meta?.blue) || 0).toLocaleString()}
            </span>
            <span
              className={`uppercase tracking-wide font-extrabold flex items-center gap-1 ${
                isReconnecting
                  ? 'text-amber-300'
                  : rtcReady
                    ? 'text-emerald-300'
                    : isFreshFrame
                      ? 'text-rose-300'
                      : 'text-cyan-300'
              }`}
            >
              {isReconnecting && <RefreshCw className="w-3 h-3 animate-spin" />}
              <span>
                {isReconnecting
                  ? 'Reconnecting'
                  : rtcReady
                    ? `P2P · ${qMeta.label}`
                    : isFreshFrame
                      ? `LIVE · ${qMeta.label}`
                      : 'SYNC'}
              </span>
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div data-dev-monitor-ignore="true">
      {/* FLOATING BOTTOM-LEFT STAFF QUICK-ACCESS BUTTON */}
      <button
        type="button"
        onClick={() => {
          sound.click();
          setOpen(v => !v);
        }}
        className="fixed left-3 bottom-3 z-[65] px-2.5 py-2 rounded-xl bg-slate-950/92 hover:bg-slate-900 border border-cyan-400/65 shadow-2xl backdrop-blur-md text-white flex items-center gap-1.5 cursor-pointer transition"
        title="Staff Live In-Game Monitor & Streams"
      >
        <span
          className={`w-2 h-2 rounded-full animate-pulse ${
            players.length > 0 ? 'bg-emerald-400' : 'bg-slate-500'
          }`}
        />
        <Users className="w-4 h-4 text-cyan-300" />
        <span className="font-display text-[11px] font-extrabold text-cyan-200 hidden sm:inline">
          DEV
        </span>
        <span className="font-num text-[11px] font-extrabold px-1.5 rounded bg-cyan-500/20 text-cyan-200">
          {players.length}
        </span>
      </button>

      {/* EXPANDED STAFF MONITOR DRAWER */}
      {open && (
        <div className="fixed left-3 bottom-14 z-[66] w-[310px] max-w-[92vw] max-h-[68dvh] flex flex-col rounded-2xl bg-slate-950/95 border-2 border-cyan-400/55 shadow-2xl backdrop-blur-lg text-white overflow-hidden">
          <div className="px-3 py-2.5 bg-slate-900/90 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse shrink-0" />
              <span className="font-display text-xs font-extrabold text-white truncate">
                Staff Live Monitor
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {renderQualityButton(true)}
              {players.length > 0 && (
                <button
                  type="button"
                  onClick={openWatchGridAll}
                  className="px-2 py-0.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-extrabold flex items-center gap-1 cursor-pointer"
                  title="Watch up to 4 live streams in a grid"
                >
                  <LayoutGrid className="w-3 h-3" />
                  <span>Grid</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-6 h-6 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-200 cursor-pointer"
                aria-label="Collapse live panel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="px-3 py-1.5 bg-cyan-500/10 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <span className="text-[10px] font-bold text-cyan-200/90 uppercase tracking-wider">
              All Screens · Staff Only
            </span>
            <button
              type="button"
              onClick={() => {
                sound.click();
                setGalleryUser('');
              }}
              className="px-2 py-0.5 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-[10px] font-extrabold flex items-center gap-1 cursor-pointer"
            >
              <Film className="w-3 h-3" />
              <span>All Replays</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto game-scroll p-2 space-y-1.5">
            {players.length === 0 ? (
              <div className="py-6 text-center text-xs font-bold text-slate-400">
                No players online right now.
              </div>
            ) : (
              players.map(p => {
                const isSelf =
                  Boolean(currentUsername) &&
                  p.username.toLowerCase() === currentUsername!.toLowerCase();
                const isWatching = watchingUsers.some(
                  u => u.toLowerCase() === p.username.toLowerCase(),
                );
                return (
                  <div
                    key={p.username}
                    className={`rounded-xl p-2 border transition space-y-1.5 ${
                      isWatching
                        ? 'bg-cyan-950/50 border-cyan-400/70'
                        : 'bg-slate-900/80 border-white/10 hover:border-cyan-400/35'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="relative shrink-0">
                        <SkinThumb skinId={p.skin} size={28} />
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-slate-950 ${statusColor(p.status)}`}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="font-display text-xs font-extrabold text-white truncate">
                            {p.username}
                          </span>
                          {isSelf && (
                            <span className="text-[9px] font-extrabold px-1 rounded bg-amber-400/20 text-amber-300 shrink-0">
                              You
                            </span>
                          )}
                          <span className="text-[9px] font-bold text-slate-400 shrink-0">
                            Lv.{p.level}
                          </span>
                        </div>
                        <div className="text-[10px] font-semibold text-cyan-300 truncate">
                          {p.location}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleWatchUser(p.username)}
                        className={`flex-1 py-1 rounded-lg text-[10px] font-extrabold flex items-center justify-center gap-1 cursor-pointer transition ${
                          isWatching
                            ? 'bg-rose-500 hover:bg-rose-400 text-white'
                            : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                        <span>{isWatching ? 'Hide' : 'Watch'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openFullscreen(p.username)}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-sky-600 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                        title="Open Fullscreen live stream"
                      >
                        <Maximize2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          setGalleryUser(p.username);
                        }}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                        title={`Open ${p.username}'s replay gallery`}
                      >
                        <Film className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* COLLAPSIBLE FLOATING LIVE STREAM GRID WIDGET */}
      {gridOpen && watchingUsers.length > 0 && !fullscreenUser && (
        <div
          className={`fixed left-3 bottom-14 z-[67] rounded-2xl bg-slate-950/95 border-2 border-cyan-400/70 shadow-2xl overflow-hidden text-white flex flex-col ${
            watchingUsers.length === 1 ? 'w-[320px] sm:w-[420px]' : 'w-[94vw] sm:w-[680px]'
          } max-w-[95vw]`}
        >
          <div className="px-3 py-1.5 bg-slate-900 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
              <span className="font-display text-xs font-extrabold text-white truncate">
                Live Streams ({watchingUsers.length})
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {renderQualityButton(true)}
              {watchingUsers.length === 1 && (
                <button
                  type="button"
                  onClick={() => openFullscreen(watchingUsers[0])}
                  className="p-1 rounded-md bg-slate-800 hover:bg-sky-600 text-cyan-200 cursor-pointer"
                  title="Fullscreen"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setGridOpen(false)}
                className="px-1.5 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-200 cursor-pointer"
                title="Collapse grid"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={stopAllWatching}
                className="p-1 rounded-md bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white cursor-pointer"
                title="Close all streams"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div
            className={`grid gap-1.5 p-1.5 bg-slate-950 ${
              watchingUsers.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {watchingUsers.map(uname => {
              const uKey = uname.toLowerCase();
              return (
                <div
                  key={uname}
                  className="relative rounded-xl overflow-hidden border border-white/15 bg-black aspect-video group"
                >
                  {renderVisualTile(uname, false)}
                  <div className="absolute top-1.5 left-1.5 right-1.5 z-30 flex items-center justify-between gap-1 pointer-events-none">
                    <div className="px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-sm flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full animate-pulse shrink-0 ${
                          reconnectingMap[uKey]
                            ? 'bg-amber-400'
                            : rtcReadyMap[uKey]
                              ? 'bg-emerald-400'
                              : 'bg-rose-500'
                        }`}
                      />
                      <span className="font-display text-[10px] font-extrabold text-white truncate">
                        {uname}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 pointer-events-auto">
                      <button
                        type="button"
                        onClick={() => forceReconnectUser(uname)}
                        className="p-1 rounded-md bg-black/75 hover:bg-amber-500 text-white cursor-pointer"
                        title="Reconnect WebRTC stream"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${reconnectingMap[uKey] ? 'animate-spin text-amber-300' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => openFullscreen(uname)}
                        className="p-1 rounded-md bg-black/75 hover:bg-sky-600 text-white cursor-pointer"
                        title="Open Fullscreen"
                      >
                        <Maximize2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          setGalleryUser(uname);
                        }}
                        className="p-1 rounded-md bg-black/75 hover:bg-cyan-600 text-white cursor-pointer"
                        title="Replay Gallery"
                      >
                        <Film className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleWatchUser(uname)}
                        className="p-1 rounded-md bg-black/75 hover:bg-rose-600 text-white cursor-pointer"
                        title="Remove from grid"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* FULLSCREEN THEATER VIEWER */}
      {fullscreenUser && (
        <div
          ref={fullscreenContainerRef}
          className="fixed inset-0 z-[90] bg-slate-950/98 flex flex-col text-white"
        >
          <div className="px-4 py-2.5 bg-slate-900 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full animate-pulse shrink-0 ${
                  reconnectingMap[fullscreenUser.toLowerCase()]
                    ? 'bg-amber-400'
                    : rtcReadyMap[fullscreenUser.toLowerCase()]
                      ? 'bg-emerald-400'
                      : 'bg-rose-500'
                }`}
              />
              <span className="font-display text-base sm:text-lg font-extrabold text-white truncate">
                {fullscreenUser}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-[11px] font-bold truncate">
                {players.find(p => p.username.toLowerCase() === fullscreenUser.toLowerCase())?.location ||
                  'Offline'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {renderQualityButton(false)}
              <button
                type="button"
                onClick={() => forceReconnectUser(fullscreenUser)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-amber-600 text-white font-display text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                title="Reconnect live stream"
              >
                <RefreshCw
                  className={`w-4 h-4 ${
                    reconnectingMap[fullscreenUser.toLowerCase()] ? 'animate-spin text-amber-300' : ''
                  }`}
                />
                <span className="hidden md:inline">Reconnect</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  sound.click();
                  setGalleryUser(fullscreenUser);
                }}
                className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Film className="w-4 h-4" />
                <span className="hidden sm:inline">Replays</span>
              </button>
              <button
                type="button"
                onClick={toggleNativeBrowserFullscreen}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-sky-600 text-white font-display text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                title="Toggle Fullscreen"
              >
                <Maximize2 className="w-4 h-4" />
                <span className="hidden sm:inline">Full Screen</span>
              </button>
              <button
                type="button"
                onClick={closeFullscreen}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 className="w-4 h-4" />
                <span>Exit</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center bg-black p-2 sm:p-4">
            <div className="w-full h-full max-w-[1440px] max-h-[82vh] rounded-2xl overflow-hidden border border-white/15 bg-black shadow-2xl">
              {renderVisualTile(fullscreenUser, true)}
            </div>
          </div>

          {players.length > 1 && (
            <div className="px-3 py-2 bg-slate-900 border-t border-white/10 flex items-center gap-2 overflow-x-auto shrink-0">
              {players.map(p => (
                <button
                  key={p.username}
                  type="button"
                  onClick={() => openFullscreen(p.username)}
                  className={`px-3 py-1.5 rounded-xl flex items-center gap-1.5 shrink-0 cursor-pointer text-xs font-bold transition ${
                    p.username.toLowerCase() === fullscreenUser.toLowerCase()
                      ? 'bg-cyan-400 text-slate-950'
                      : 'bg-slate-800 hover:bg-slate-700 text-white'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${statusColor(p.status)}`} />
                  <span>{p.username}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STAFF REPLAY GALLERY MODAL */}
      {galleryUser !== null && (
        <DevReplayGalleryModal
          authToken={authToken}
          initialUsername={galleryUser}
          onClose={() => setGalleryUser(null)}
        />
      )}
    </div>
  );
}
