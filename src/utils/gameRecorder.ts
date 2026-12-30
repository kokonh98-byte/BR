import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { PUBLIC_APP_URL } from '../data/catalog';
import { resolveServerUrl } from './api';

export interface ReplayChapterMarker {
  label: string;
  timeSec: number;
  kind: 'round' | 'highlight' | 'lead' | 'finish';
}

export interface ReplayHudSnapshot {
  score?: number;
  boxjumps?: number;
  gold?: number;
  blue?: number;
  round?: number;
  maxRounds?: number;
  leaderName?: string;
}

export interface ReplayEndStats {
  mode: 'single' | 'multi';
  username: string;
  score: number;
  boxjumps?: number;
  gold: number;
  blue: number;
  rank?: number;
  won?: boolean;
  label?: string;
  players?: string[];
  dateLabel?: string;
}

export interface RecordedReplay {
  blob: Blob;
  url: string;
  mimeType: string;
  format: 'mp4' | 'webm';
  codecLabel: string;
  fileName: string;
  durationSec: number;
  thumbnailDataUrl: string;
  stats: ReplayEndStats;
  chapters?: ReplayChapterMarker[];
  galleryId?: string;
}

export interface GameVideoRecorder {
  stop: (endStats: ReplayEndStats) => Promise<RecordedReplay | null>;
  cancel: () => void;
  isRecording: () => boolean;
  markRound?: (round: number, maxRounds?: number) => void;
  markHighlight?: (label: string, kind?: ReplayChapterMarker['kind']) => void;
  updateHud?: (hud: ReplayHudSnapshot) => void;
  setPlayers?: (names: string[]) => void;
}

interface SupportedCodecInfo {
  codec: string;
  hardware: boolean;
}

const H264_PROFILES = [
  'avc1.42001f',
  'avc1.42E01E',
  'avc1.4d001f',
  'avc1.64001f',
];

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise(resolve => {
    let settled = false;
    const t = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    promise
      .then(val => {
        if (!settled) {
          settled = true;
          window.clearTimeout(t);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          window.clearTimeout(t);
          resolve(fallback);
        }
      });
  });
}

const cachedEncoderProbe = new Map<string, Promise<SupportedCodecInfo | null>>();

function probeH264Encoder(width: number, height: number, bitrate: number, fps: number): Promise<SupportedCodecInfo | null> {
  const key = `${width}x${height}@${fps}:${bitrate}`;
  const existing = cachedEncoderProbe.get(key);
  if (existing) return existing;

  const p = (async (): Promise<SupportedCodecInfo | null> => {
    if (typeof window === 'undefined' || typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
      return null;
    }
    for (const hardware of [true, false]) {
      for (const codec of H264_PROFILES) {
        try {
          const res = await withTimeout(
            VideoEncoder.isConfigSupported({
              codec,
              width,
              height,
              bitrate,
              framerate: fps,
              hardwareAcceleration: hardware ? 'prefer-hardware' : 'prefer-software',
              latencyMode: 'realtime',
            }),
            900,
            { supported: false } as VideoEncoderSupport,
          );
          if (res?.supported) return { codec, hardware };
        } catch {
          // Try next profile
        }
      }
    }
    return null;
  })();

  cachedEncoderProbe.set(key, p);
  return p;
}

if (typeof window !== 'undefined') {
  const warmMobile = window.innerWidth < 768 || /Mobi|Android/i.test(navigator.userAgent);
  void probeH264Encoder(warmMobile ? 854 : 960, warmMobile ? 480 : 540, warmMobile ? 1_100_000 : 1_450_000, 24);
}

function pickMediaRecorderMime(): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') return { mimeType: '', ext: 'webm' };
  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1.42001f', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {
      // Continue
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export interface Mp4ConvertResult {
  blob: Blob | null;
  error?: string;
}

export function ensureVideoFileName(fileName: string, format: 'mp4' | 'webm'): string {
  const base = (fileName || 'ball-run-replay').replace(/\.(webm|mp4)$/i, '').trim() || 'ball-run-replay';
  return `${base}.${format}`;
}

export function downloadReplayBlob(blob: Blob, fileName: string, format: 'mp4' | 'webm'): string {
  const safeName = ensureVideoFileName(fileName, format);
  const typedBlob =
    blob.type && blob.type.toLowerCase().includes(format)
      ? blob
      : new Blob([blob], { type: format === 'mp4' ? 'video/mp4' : 'video/webm' });
  const url = URL.createObjectURL(typedBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Keep blob URL alive long enough for Firefox to preserve the requested filename
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return safeName;
}

/**
 * Transcodes a WebM blob into universal H.264 MP4 via the server worker.
 * Always bounded by an AbortController timeout with 1 automatic retry for transient errors.
 */
export async function convertClipToMp4(inputBlob: Blob, token?: string): Promise<Mp4ConvertResult> {
  if (!token) return { blob: null, error: 'Please sign in to convert clips to MP4.' };
  if (inputBlob.size < 256) return { blob: null, error: 'Recorded clip is empty.' };
  if (inputBlob.size > 44 * 1024 * 1024) return { blob: null, error: 'Clip is too large (max 44 MB) for server conversion.' };

  let lastError = 'MP4 conversion failed.';
  const endpoint = resolveServerUrl('/api/replay/convert-mp4');

  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timeoutId = window.setTimeout(() => ctrl.abort(), 50_000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': inputBlob.type && inputBlob.type.startsWith('video/') ? inputBlob.type.split(';')[0] : 'video/webm',
        },
        body: inputBlob,
        signal: ctrl.signal,
      });
      if (!res.ok) {
        let serverMsg = '';
        try {
          const j = (await res.json()) as { error?: string };
          serverMsg = j?.error || '';
        } catch {
          // Non-JSON response
        }
        lastError = serverMsg || `Server returned ${res.status}.`;
        if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
          await new Promise(r => window.setTimeout(r, 1200));
          continue;
        }
        return { blob: null, error: lastError };
      }
      const rawMp4 = await res.blob();
      if (rawMp4.size < 256) {
        lastError = 'Converted MP4 was empty.';
        continue;
      }
      const mp4 = rawMp4.type === 'video/mp4' ? rawMp4 : new Blob([rawMp4], { type: 'video/mp4' });
      return { blob: mp4 };
    } catch (err) {
      lastError =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'MP4 conversion timed out — try again shortly.'
          : 'Network error while converting to MP4.';
      if (attempt === 0) {
        await new Promise(r => window.setTimeout(r, 1000));
        continue;
      }
    } finally {
      window.clearTimeout(timeoutId);
    }
  }
  return { blob: null, error: lastError };
}

/**
 * Uploads a finished in-game replay clip to the server so staff/developer
 * galleries can review it (bounded per-player cap enforced server-side).
 */
export async function uploadReplayToServer(
  clip: {
    blob: Blob;
    stats: ReplayEndStats;
    durationSec: number;
    format: 'mp4' | 'webm';
  },
  token?: string,
  replaceId?: string,
): Promise<string | null> {
  if (!token || clip.blob.size < 256 || clip.blob.size > 24 * 1024 * 1024) return null;
  const params = new URLSearchParams({
    mode: clip.stats.mode,
    score: String(Math.max(0, Math.floor(clip.stats.score || 0))),
    gold: String(Math.max(0, Math.floor(clip.stats.gold || 0))),
    blue: String(Math.max(0, Math.floor(clip.stats.blue || 0))),
    durationSec: String(Math.max(1, Math.floor(clip.durationSec || 1))),
    won: clip.stats.won ? '1' : '0',
  });
  if (clip.stats.rank) params.set('rank', String(clip.stats.rank));
  if (clip.stats.label) params.set('label', clip.stats.label);
  if (replaceId) params.set('replaceId', replaceId);

  const ctrl = new AbortController();
  const tid = window.setTimeout(() => ctrl.abort(), 35_000);
  try {
    const res = await fetch(resolveServerUrl(`/api/replays/upload?${params.toString()}`), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': clip.format === 'mp4' ? 'video/mp4' : 'video/webm',
      },
      body: clip.blob,
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { id?: string };
    return j?.id || null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(tid);
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawIntroFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progress: number,
  mode: 'single' | 'multi',
  username: string,
  players: string[] = [],
  dateLabel?: string,
) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#090d1f');
  grad.addColorStop(0.5, '#17153b');
  grad.addColorStop(1, '#0b1930');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  const r1 = ctx.createRadialGradient(w * 0.25, h * 0.28, 10, w * 0.25, h * 0.28, 340);
  r1.addColorStop(0, 'rgba(56,189,248,0.34)');
  r1.addColorStop(1, 'rgba(56,189,248,0)');
  ctx.fillStyle = r1;
  ctx.fillRect(0, 0, w, h);

  const r2 = ctx.createRadialGradient(w * 0.78, h * 0.72, 10, w * 0.78, h * 0.72, 340);
  r2.addColorStop(0, 'rgba(250,204,21,0.30)');
  r2.addColorStop(1, 'rgba(250,204,21,0)');
  ctx.fillStyle = r2;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  const scale = 0.94 + Math.sin(Math.min(1, progress * 1.4) * Math.PI * 0.5) * 0.06;
  const alpha = progress > 0.88 ? Math.max(0.25, (1 - progress) / 0.12) : Math.min(1, 0.85 + progress);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(w / 2, h / 2);
  ctx.scale(scale, scale);

  const badgeText = mode === 'multi' ? 'FULL MULTIPLAYER MATCH REPLAY' : 'SINGLEPLAYER RUN REPLAY';
  ctx.fillStyle = 'rgba(56,189,248,0.22)';
  ctx.strokeStyle = 'rgba(56,189,248,0.85)';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, -230, -168, 460, 44, 22);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#bae6fd';
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, 0, -146);

  ctx.font = '900 92px system-ui, -apple-system, sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#0f172a';
  ctx.strokeText('BALL RUN', 0, -54);
  const titleGrad = ctx.createLinearGradient(-220, -90, 220, -20);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(0.55, '#fde047');
  titleGrad.addColorStop(1, '#f97316');
  ctx.fillStyle = titleGrad;
  ctx.fillText('BALL RUN', 0, -54);

  ctx.fillStyle = 'rgba(15,23,42,0.9)';
  ctx.strokeStyle = 'rgba(250,204,21,0.85)';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, -290, 22, 580, 62, 31);
  ctx.fill();
  ctx.stroke();

  const roster = players.length > 0 ? players.slice(0, 4).join(' · ') : username;
  const trimmedRoster = roster.length > 42 ? `${roster.slice(0, 41)}…` : roster;
  ctx.fillStyle = '#fef08a';
  ctx.font = '800 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(mode === 'multi' && players.length > 1 ? trimmedRoster : `RUNNER: ${username.toUpperCase()}`, 0, 53);

  ctx.fillStyle = 'rgba(226,232,240,0.88)';
  ctx.font = '700 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${dateLabel || new Date().toLocaleDateString()} · ${PUBLIC_APP_URL.replace(/^https?:\/\//, '')}`, 0, 128);
  ctx.restore();
}

function drawOutroFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progress: number,
  stats: ReplayEndStats,
) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#070b1a');
  grad.addColorStop(0.5, stats.won ? '#0d2b2e' : '#25102b');
  grad.addColorStop(1, '#091224');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const alpha = Math.min(1, 0.72 + progress * 2);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const heading =
    stats.label ||
    (stats.mode === 'multi'
      ? stats.won || stats.rank === 1
        ? 'VICTORY!'
        : `FINISHED #${stats.rank || '-'}`
      : 'RUN COMPLETE!');

  ctx.font = '900 74px system-ui, -apple-system, sans-serif';
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#0f172a';
  ctx.strokeText(heading, w / 2, h * 0.24);
  ctx.fillStyle = stats.won || stats.rank === 1 ? '#4ade80' : '#fde047';
  ctx.fillText(heading, w / 2, h * 0.24);

  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(
    `${stats.username} · ${stats.mode === 'multi' ? 'Multiplayer Race' : 'Singleplayer Run'}`,
    w / 2,
    h * 0.35,
  );

  const cards = [
    { label: 'DISTANCE', val: `${stats.score.toLocaleString()} m`, color: '#38bdf8' },
    stats.boxjumps
      ? { label: 'BOX JUMPS', val: `${stats.boxjumps.toLocaleString()}`, color: '#34d399' }
      : { label: 'GOLD COINS', val: `+${stats.gold.toLocaleString()}`, color: '#fbbf24' },
    { label: 'TC GEMS', val: `+${stats.blue.toLocaleString()}`, color: '#a78bfa' },
  ];
  const cardW = 240;
  const gap = 28;
  const totalW = cards.length * cardW + (cards.length - 1) * gap;
  const startX = (w - totalW) / 2;
  const cardY = h * 0.44;
  cards.forEach((c, i) => {
    const cx = startX + i * (cardW + gap);
    ctx.fillStyle = 'rgba(15,23,42,0.9)';
    ctx.strokeStyle = c.color;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, cx, cardY, cardW, 130, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(226,232,240,0.8)';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(c.label, cx + cardW / 2, cardY + 38);

    ctx.fillStyle = c.color;
    ctx.font = '900 38px system-ui, -apple-system, sans-serif';
    ctx.fillText(c.val, cx + cardW / 2, cardY + 86);
  });

  ctx.fillStyle = '#fde047';
  drawRoundedRect(ctx, w / 2 - 260, h * 0.72, 520, 62, 31);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('PLAY NOW · kokonh98-byte.github.io/BR/', w / 2, h * 0.72 + 31);

  ctx.fillStyle = 'rgba(226,232,240,0.75)';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(stats.dateLabel || new Date().toLocaleDateString(), w / 2, h * 0.87);

  ctx.restore();
}

function makeWatermarkCanvas(username: string): HTMLCanvasElement {
  const wm = document.createElement('canvas');
  wm.width = 220;
  wm.height = 32;
  const wmCtx = wm.getContext('2d');
  if (wmCtx) {
    wmCtx.fillStyle = 'rgba(15,23,42,0.72)';
    wmCtx.strokeStyle = 'rgba(255,255,255,0.32)';
    wmCtx.lineWidth = 1.5;
    drawRoundedRect(wmCtx, 1, 1, 218, 30, 15);
    wmCtx.fill();
    wmCtx.stroke();
    wmCtx.fillStyle = '#fde047';
    wmCtx.font = '800 12px system-ui, -apple-system, sans-serif';
    wmCtx.textAlign = 'left';
    wmCtx.textBaseline = 'middle';
    const shortName = username.length > 16 ? `${username.slice(0, 15)}…` : username;
    wmCtx.fillText(`BALL RUN · ${shortName}`, 12, 16);
  }
  return wm;
}

function captureThumbnail(comp: HTMLCanvasElement): string {
  try {
    const tc = document.createElement('canvas');
    tc.width = 320;
    tc.height = 180;
    const tctx = tc.getContext('2d');
    if (!tctx) return '';
    tctx.drawImage(comp, 0, 0, comp.width, comp.height, 0, 0, tc.width, tc.height);
    return tc.toDataURL('image/jpeg', 0.72);
  } catch {
    return '';
  }
}

export function startGameVideoRecorder(
  sourceCanvas: HTMLCanvasElement,
  opts: { mode: 'single' | 'multi'; username: string },
): GameVideoRecorder | null {
  if (typeof window === 'undefined') return null;

  const isMobile = window.innerWidth < 768 || /Mobi|Android/i.test(navigator.userAgent);
  const outW = isMobile ? 854 : 960;
  const outH = isMobile ? 480 : 540;
  const targetFps = 24;
  const frameIntervalMs = Math.round(1000 / targetFps);
  const bitrate = isMobile ? 1_100_000 : 1_450_000;

  const comp = document.createElement('canvas');
  comp.width = outW;
  comp.height = outH;
  const ctx = comp.getContext('2d', { alpha: false });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'low';

  const uiScale = outW / 1280;
  const wm = makeWatermarkCanvas(opts.username);

  const dateLabel = new Date().toLocaleDateString();
  let playersList: string[] = [opts.username];
  let liveHud: ReplayHudSnapshot = { score: 0, boxjumps: 0, gold: 0, blue: 0 };
  const chapters: ReplayChapterMarker[] = [];
  let roundBannerText = '';
  let roundBannerUntil = 0;

  const drawScaledIntro = (p: number) => {
    ctx.save();
    ctx.scale(uiScale, uiScale);
    drawIntroFrame(ctx, 1280, 720, p, opts.mode, opts.username, playersList, dateLabel);
    ctx.restore();
  };
  const drawScaledOutro = (p: number, s: ReplayEndStats) => {
    ctx.save();
    ctx.scale(uiScale, uiScale);
    drawOutroFrame(ctx, 1280, 720, p, {
      ...s,
      players: s.players || playersList,
      dateLabel: s.dateLabel || dateLabel,
    });
    ctx.restore();
  };

  let stopped = false;
  let cancelled = false;
  let timerId = 0;
  let safetyStopTimer = 0;
  let stage: 'intro' | 'live' | 'outro' = 'intro';
  const startedAt = performance.now();
  let outroStartedAt = 0;
  let outroStats: ReplayEndStats | null = null;
  let stopResolve: ((res: RecordedReplay | null) => void) | null = null;
  let thumbnailDataUrl = '';
  let liveFramesDrawn = 0;
  let resolvedOnce = false;

  const elapsedSec = () => Math.max(0, Number(((performance.now() - startedAt) / 1000).toFixed(1)));

  const resolveStop = (val: RecordedReplay | null) => {
    if (resolvedOnce) return;
    resolvedOnce = true;
    window.clearInterval(timerId);
    window.clearTimeout(safetyStopTimer);
    const fn = stopResolve;
    stopResolve = null;
    if (fn) fn(val);
  };

  let lastSw = 0;
  let lastSh = 0;
  let dx = 0;
  let dy = 0;
  let dw = outW;
  let dh = outH;
  let needsLetterbox = false;

  const INTRO_MS = 1200;
  const OUTRO_MS = 1800;

  let hudCacheCanvas: HTMLCanvasElement | null = null;
  let lastHudText = '';

  const paintLiveOverlays = (now: number) => {
    // Persistent compact live HUD pill along top edge (cached offscreen so we skip measureText/roundRect per frame)
    const parts: string[] = [];
    if (liveHud.round) parts.push(`R${liveHud.round}${liveHud.maxRounds ? `/${liveHud.maxRounds}` : ''}`);
    parts.push(`${Math.floor(liveHud.score || 0)}m`);
    if (liveHud.boxjumps !== undefined) parts.push(`Jumps ${Math.floor(liveHud.boxjumps)}`);
    if (liveHud.gold) parts.push(`+${Math.floor(liveHud.gold)}c`);
    if (liveHud.leaderName && opts.mode === 'multi') parts.push(`Lead: ${liveHud.leaderName}`);
    const hudText = parts.join('  ·  ');

    if (hudText !== lastHudText || !hudCacheCanvas) {
      lastHudText = hudText;
      if (!hudCacheCanvas) {
        hudCacheCanvas = document.createElement('canvas');
      }
      const hctx = hudCacheCanvas.getContext('2d');
      if (hctx) {
        hctx.font = '800 13px system-ui, -apple-system, sans-serif';
        const textW = hctx.measureText(hudText).width;
        const pillW = Math.ceil(Math.min(outW - 28, Math.max(150, textW + 28)));
        const pillH = 26;
        hudCacheCanvas.width = pillW + 4;
        hudCacheCanvas.height = pillH + 4;
        hctx.clearRect(0, 0, hudCacheCanvas.width, hudCacheCanvas.height);
        hctx.fillStyle = 'rgba(10,16,32,0.72)';
        hctx.strokeStyle = 'rgba(56,189,248,0.45)';
        hctx.lineWidth = 1.5;
        drawRoundedRect(hctx, 2, 2, pillW, pillH, 13);
        hctx.fill();
        hctx.stroke();
        hctx.font = '800 13px system-ui, -apple-system, sans-serif';
        hctx.fillStyle = '#f8fafc';
        hctx.textAlign = 'center';
        hctx.textBaseline = 'middle';
        hctx.fillText(hudText, hudCacheCanvas.width / 2, hudCacheCanvas.height / 2 + 0.5);
      }
    }

    if (hudCacheCanvas) {
      ctx.drawImage(hudCacheCanvas, Math.round((outW - hudCacheCanvas.width) / 2), 8);
    }

    // Animated Round Marker Banner (e.g. ROUND 1, ROUND 2, ROUND 3)
    if (roundBannerText && now < roundBannerUntil) {
      const remain = roundBannerUntil - now;
      const alpha = remain < 350 ? remain / 350 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = 'rgba(15,23,42,0.88)';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, outW / 2 - 150, outH * 0.16, 300, 56, 20);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 26px system-ui, -apple-system, sans-serif';
      ctx.fillText(roundBannerText, outW / 2, outH * 0.16 + 29);
      ctx.restore();
    }
  };

  const paintCurrentStage = (now: number): boolean => {
    if (stage === 'intro') {
      const p = (now - startedAt) / INTRO_MS;
      if (p < 1) {
        drawScaledIntro(p);
        return false;
      }
      stage = 'live';
    }

    if (stage === 'live') {
      const sw = sourceCanvas.width || outW;
      const sh = sourceCanvas.height || outH;
      if (sw !== lastSw || sh !== lastSh) {
        lastSw = sw;
        lastSh = sh;
        const srcAspect = sw / sh;
        const dstAspect = outW / outH;
        if (Math.abs(srcAspect - dstAspect) < 0.02) {
          dx = 0;
          dy = 0;
          dw = outW;
          dh = outH;
          needsLetterbox = false;
        } else if (srcAspect > dstAspect) {
          dw = outW;
          dh = Math.round(outW / srcAspect);
          dx = 0;
          dy = Math.round((outH - dh) / 2);
          needsLetterbox = true;
        } else {
          dh = outH;
          dw = Math.round(outH * srcAspect);
          dx = Math.round((outW - dw) / 2);
          dy = 0;
          needsLetterbox = true;
        }
      }
      if (needsLetterbox) {
        ctx.fillStyle = '#090d1f';
        ctx.fillRect(0, 0, outW, outH);
      }
      try {
        ctx.drawImage(sourceCanvas, 0, 0, sw, sh, dx, dy, dw, dh);
      } catch {
        // Ignore transient tainted canvas frame
      }
      paintLiveOverlays(now);
      ctx.drawImage(wm, 14, outH - 44);
      liveFramesDrawn += 1;
      if (liveFramesDrawn === 6) {
        thumbnailDataUrl = captureThumbnail(comp);
      }
      return false;
    }

    if (stage === 'outro' && outroStats) {
      const p = (now - outroStartedAt) / OUTRO_MS;
      drawScaledOutro(Math.min(1, p), outroStats);
      return p >= 1;
    }

    return false;
  };

  drawScaledIntro(0.15);
  thumbnailDataUrl = captureThumbnail(comp);

  let backendReady = false;
  let onFrameEncoded: ((now: number) => void) | null = null;
  let onCancelBackend: (() => void) | null = null;
  let onFinishBackend: (() => void) | null = null;

  const startLoop = () => {
    if (cancelled || stopped) return;
    timerId = window.setInterval(() => {
      if (cancelled || stopped) return;
      const now = performance.now();
      const done = paintCurrentStage(now);
      onFrameEncoded?.(now);
      if (done && !stopped) {
        stopped = true;
        window.clearInterval(timerId);
        onFinishBackend?.();
      }
    }, frameIntervalMs);
  };

  const makeFileName = (ext: 'mp4' | 'webm', score: number) => {
    const safeName = opts.username.replace(/[^a-z0-9_-]/gi, '_') || 'player';
    return `ball-run-${opts.mode}-${safeName}-${score}m.${ext}`;
  };

  // Detect Firefox: its WebCodecs VideoEncoder can stall on H.264 flush, so use rock-solid MediaRecorder directly!
  const isFirefox = /Firefox/i.test(navigator.userAgent);

  void (async () => {
    // Path A: Hardware WebCodecs H.264 -> instant universal .MP4 (Chrome/Edge/Safari/Opera)
    const h264 = isFirefox ? null : await probeH264Encoder(outW, outH, bitrate, targetFps);
    if (cancelled) return;

    if (h264) {
      try {
        const target = new ArrayBufferTarget();
        const muxer = new Muxer({
          target,
          video: { codec: 'avc', width: outW, height: outH },
          fastStart: 'in-memory',
          firstTimestampBehavior: 'offset',
        });

        let encoderFailed = false;
        let frameIndex = 0;
        const frameDurationUs = Math.round(1_000_000 / targetFps);
        const startUs = Math.round(performance.now() * 1000);

        const encoder = new VideoEncoder({
          output: (chunk, meta) => {
            try {
              muxer.addVideoChunk(chunk, meta);
            } catch {
              encoderFailed = true;
            }
          },
          error: () => {
            encoderFailed = true;
          },
        });

        encoder.configure({
          codec: h264.codec,
          width: outW,
          height: outH,
          bitrate,
          framerate: targetFps,
          hardwareAcceleration: h264.hardware ? 'prefer-hardware' : 'prefer-software',
          latencyMode: 'realtime',
        });

        const encodeOne = (now: number, keyFrame: boolean) => {
          if (encoderFailed || encoder.state !== 'configured') return;
          if (encoder.encodeQueueSize > 3) return;
          try {
            const timestamp = Math.max(0, Math.round(now * 1000) - startUs);
            const vf = new VideoFrame(comp, { timestamp, duration: frameDurationUs });
            encoder.encode(vf, { keyFrame });
            vf.close();
            frameIndex += 1;
          } catch {
            // Skip frame safely
          }
        };

        encodeOne(performance.now(), true);

        onFrameEncoded = (now: number) => {
          if (encoderFailed) return;
          encodeOne(now, frameIndex % (targetFps * 2) === 0);
        };

        onFinishBackend = () => {
          void (async () => {
            try {
              if (!encoderFailed && encoder.state === 'configured') {
                await withTimeout(encoder.flush(), 2500, undefined);
              }
              if (encoder.state !== 'closed') encoder.close();
              if (cancelled || !outroStats || frameIndex === 0) {
                resolveStop(null);
                return;
              }
              muxer.finalize();
              if (target.buffer.byteLength < 256) {
                resolveStop(null);
                return;
              }
              const blob = new Blob([target.buffer], { type: 'video/mp4' });
              const url = URL.createObjectURL(blob);
              const durationSec = Math.max(1, Math.round((performance.now() - startedAt) / 1000));
              resolveStop({
                blob,
                url,
                mimeType: 'video/mp4',
                format: 'mp4',
                codecLabel: h264.hardware ? 'MP4 · H.264 (HW)' : 'MP4 · H.264',
                fileName: makeFileName('mp4', outroStats.score),
                durationSec,
                thumbnailDataUrl: thumbnailDataUrl || captureThumbnail(comp),
                stats: outroStats,
                chapters: [...chapters],
              });
            } catch {
              resolveStop(null);
            }
          })();
        };

        onCancelBackend = () => {
          try {
            if (encoder.state !== 'closed') encoder.close();
          } catch {
            // Ignore
          }
        };

        backendReady = true;
        if (stopped) {
          onFinishBackend();
        } else {
          startLoop();
        }
        return;
      } catch {
        // Fall through to reliable MediaRecorder
      }
    }

    // Path B: Reliable captureStream(targetFps) MediaRecorder (works everywhere incl. Firefox!)
    if (typeof MediaRecorder === 'undefined' || typeof comp.captureStream !== 'function') {
      resolveStop(null);
      return;
    }

    const { mimeType, ext } = pickMediaRecorderMime();
    let stream: MediaStream;
    try {
      stream = comp.captureStream(targetFps);
    } catch {
      resolveStop(null);
      return;
    }

    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate })
        : new MediaRecorder(stream, { videoBitsPerSecond: bitrate });
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        stream.getTracks().forEach(t => t.stop());
        resolveStop(null);
        return;
      }
    }

    const chunks: Blob[] = [];
    let totalBytes = 0;
    let finalized = false;
    let finalizeFallbackTimer = 0;
    let recorderErrored = false;

    recorder.ondataavailable = e => {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
        totalBytes += e.data.size;
      }
    };

    recorder.onerror = () => {
      recorderErrored = true;
    };

    const finalizeChunks = () => {
      if (finalized) return;
      finalized = true;
      if (finalizeFallbackTimer) {
        window.clearTimeout(finalizeFallbackTimer);
        finalizeFallbackTimer = 0;
      }
      try {
        stream.getTracks().forEach(t => t.stop());
      } catch {
        // Ignore
      }
      if (cancelled || totalBytes < 256 || !chunks.length || !outroStats) {
        resolveStop(null);
        return;
      }
      const rawMime = (recorder.mimeType || mimeType || (ext === 'mp4' ? 'video/mp4' : 'video/webm')).toLowerCase();
      const isMp4 = rawMime.includes('mp4') || ext === 'mp4';
      const finalMime = isMp4 ? 'video/mp4' : 'video/webm';
      const finalExt: 'mp4' | 'webm' = isMp4 ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: finalMime });
      if (blob.size < 256) {
        resolveStop(null);
        return;
      }
      const url = URL.createObjectURL(blob);
      const durationSec = Math.max(1, Math.round((performance.now() - startedAt) / 1000));
      resolveStop({
        blob,
        url,
        mimeType: finalMime,
        format: finalExt,
        codecLabel: isMp4 ? 'MP4 · H.264' : 'WebM · VP8',
        fileName: makeFileName(finalExt, outroStats.score),
        durationSec,
        thumbnailDataUrl: thumbnailDataUrl || captureThumbnail(comp),
        stats: outroStats,
        chapters: [...chapters],
      });
    };

    recorder.onstop = () => {
      finalizeChunks();
    };

    onFinishBackend = () => {
      if (finalized) return;
      try {
        if (!recorderErrored && recorder.state === 'recording') {
          // Do NOT call requestData() synchronously before stop() — known Firefox hang!
          recorder.stop();
          // Hard fallback in case a browser forgets to fire onstop
          finalizeFallbackTimer = window.setTimeout(() => finalizeChunks(), 1800);
          return;
        }
        if (recorder.state === 'paused') {
          recorder.stop();
          finalizeFallbackTimer = window.setTimeout(() => finalizeChunks(), 1800);
          return;
        }
      } catch {
        // Fall through
      }
      finalizeChunks();
    };

    onCancelBackend = () => {
      finalized = true;
      if (finalizeFallbackTimer) {
        window.clearTimeout(finalizeFallbackTimer);
        finalizeFallbackTimer = 0;
      }
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Ignore
      }
      try {
        stream.getTracks().forEach(t => t.stop());
      } catch {
        // Ignore
      }
    };

    try {
      recorder.start(1000);
    } catch {
      stream.getTracks().forEach(t => t.stop());
      resolveStop(null);
      return;
    }

    backendReady = true;
    if (stopped) {
      onFinishBackend();
    } else {
      startLoop();
    }
  })();

  return {
    isRecording: () => !stopped && !cancelled,
    markRound: (round: number, maxRounds?: number) => {
      if (stopped || cancelled) return;
      const label = `ROUND ${round}${maxRounds ? ` / ${maxRounds}` : ''}`;
      roundBannerText = label;
      roundBannerUntil = performance.now() + 1900;
      liveHud = { ...liveHud, round, maxRounds };
      if (!chapters.some(c => c.kind === 'round' && c.label === label)) {
        chapters.push({ label, timeSec: elapsedSec(), kind: 'round' });
      }
    },
    markHighlight: (label: string, kind: ReplayChapterMarker['kind'] = 'highlight') => {
      if (stopped || cancelled || chapters.length >= 18) return;
      const t = elapsedSec();
      const prev = chapters[chapters.length - 1];
      if (prev && Math.abs(prev.timeSec - t) < 2.2 && prev.label === label) return;
      chapters.push({ label: label.slice(0, 32), timeSec: t, kind });
    },
    updateHud: (hud: ReplayHudSnapshot) => {
      if (stopped || cancelled) return;
      liveHud = { ...liveHud, ...hud };
    },
    setPlayers: (names: string[]) => {
      const clean = names.filter(Boolean).slice(0, 6);
      if (clean.length > 0) playersList = clean;
    },
    stop: (endStats: ReplayEndStats) =>
      new Promise<RecordedReplay | null>(resolve => {
        if (stopped || cancelled || resolvedOnce) {
          resolve(null);
          return;
        }
        chapters.push({ label: 'Finish', timeSec: elapsedSec(), kind: 'finish' });
        outroStats = {
          ...endStats,
          players: endStats.players || playersList,
          dateLabel: endStats.dateLabel || dateLabel,
        };
        outroStartedAt = performance.now();
        stage = 'outro';
        stopResolve = resolve;

        // Hard safety timeout: NEVER leave the UI stuck on "Finalizing..."!
        safetyStopTimer = window.setTimeout(() => {
          if (!resolvedOnce) {
            stopped = true;
            if (onFinishBackend) {
              onFinishBackend();
            } else {
              resolveStop(null);
            }
          }
        }, OUTRO_MS + 2200);

        if (!backendReady && !stopped) {
          // Backend failed or still initializing; safetyStopTimer guarantees resolution
        }
      }),
    cancel: () => {
      cancelled = true;
      stopped = true;
      onCancelBackend?.();
      resolveStop(null);
    },
  };
}

/**
 * Exports a vertical 9:16 (720×1280) shareable clip ready for TikTok, Reels & Shorts
 * with branded Ball Run intro header, centered gameplay, live stats overlay, and URL footer.
 */
export async function exportVerticalReplayClip(
  replay: RecordedReplay,
  onProgress?: (pct: number) => void,
): Promise<{ blob: Blob; fileName: string; format: 'mp4' | 'webm' } | null> {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return null;

  const vw = 720;
  const vh = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = vw;
  canvas.height = vh;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.src = replay.url;

  await new Promise<void>(resolve => {
    const done = () => resolve();
    video.onloadedmetadata = done;
    video.onerror = done;
    window.setTimeout(done, 4000);
  });

  const { mimeType, ext } = pickMediaRecorderMime();
  const stream = canvas.captureStream(24);
  let recorder: MediaRecorder;
  try {
    recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_800_000 })
      : new MediaRecorder(stream, { videoBitsPerSecond: 1_800_000 });
  } catch {
    stream.getTracks().forEach(t => t.stop());
    return null;
  }

  const chunks: Blob[] = [];
  recorder.ondataavailable = e => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const drawVerticalBackdrop = (headline: string, sub: string) => {
    const grad = ctx.createLinearGradient(0, 0, vw, vh);
    grad.addColorStop(0, '#060a18');
    grad.addColorStop(0.5, '#17153b');
    grad.addColorStop(1, '#091a2e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, vw, vh);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.font = '900 54px system-ui, -apple-system, sans-serif';
    ctx.fillText('BALL RUN', vw / 2, 130);

    ctx.fillStyle = '#bae6fd';
    ctx.font = '800 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(headline, vw / 2, 195);

    ctx.fillStyle = 'rgba(226,232,240,0.88)';
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(sub, vw / 2, 240);

    // Bottom CTA footer
    ctx.fillStyle = '#fde047';
    drawRoundedRect(ctx, 70, vh - 175, vw - 140, 68, 34);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 24px system-ui, -apple-system, sans-serif';
    ctx.fillText('PLAY FREE NOW!', vw / 2, vh - 141);

    ctx.fillStyle = '#93c5fd';
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(PUBLIC_APP_URL.replace(/^https?:\/\//, ''), vw / 2, vh - 78);
  };

  recorder.start(500);
  const clipDuration = Math.min(28, Math.max(4, video.duration || replay.durationSec || 10));
  const headline =
    replay.stats.mode === 'multi'
      ? replay.stats.won
        ? 'MULTIPLAYER VICTORY!'
        : `RANK #${replay.stats.rank || '-'} RACE`
      : `${replay.stats.score.toLocaleString()}m RUN!`;
  const sub = `${replay.stats.username}${replay.stats.boxjumps ? ` · ${replay.stats.boxjumps} Box Jumps` : ''}`;

  try {
    await video.play();
  } catch {
    // Fallback frame draw
  }

  const maxMs = clipDuration * 1000;
  const started = performance.now();
  await new Promise<void>(resolve => {
    const draw = () => {
      const elapsed = performance.now() - started;
      const pct = Math.min(100, Math.round((elapsed / maxMs) * 100));
      onProgress?.(pct);

      drawVerticalBackdrop(headline, sub);

      const srcW = video.videoWidth || 16;
      const srcH = video.videoHeight || 9;
      const aspect = srcW / srcH;
      const targetW = vw - 24;
      const targetH = Math.min(620, Math.round(targetW / aspect));
      const boxY = Math.round((vh - targetH) / 2);

      ctx.fillStyle = '#000';
      drawRoundedRect(ctx, 8, boxY - 4, targetW + 8, targetH + 8, 20);
      ctx.fill();
      ctx.save();
      drawRoundedRect(ctx, 12, boxY, targetW, targetH, 16);
      ctx.clip();
      try {
        ctx.drawImage(video, 12, boxY, targetW, targetH);
      } catch {
        // Skip transient frame
      }
      ctx.restore();

      if (elapsed >= maxMs || video.ended) {
        resolve();
        return;
      }
      window.setTimeout(draw, 42);
    };
    draw();
  });

  video.pause();
  const blob = await new Promise<Blob | null>(resolve => {
    recorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      if (!chunks.length) {
        resolve(null);
        return;
      }
      resolve(new Blob(chunks, { type: ext === 'mp4' ? 'video/mp4' : 'video/webm' }));
    };
    try {
      if (recorder.state !== 'inactive') recorder.stop();
      else resolve(null);
    } catch {
      resolve(null);
    }
  });

  if (!blob) return null;
  const safeName = (replay.stats.username || 'player').replace(/[^a-z0-9_-]/gi, '_');
  return {
    blob,
    format: ext,
    fileName: `ball-run-vertical-${safeName}-${replay.stats.score}m.${ext}`,
  };
}

