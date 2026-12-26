export interface ReplayEndStats {
  mode: 'single' | 'multi';
  username: string;
  score: number;
  gold: number;
  blue: number;
  rank?: number;
  won?: boolean;
  label?: string;
}

export interface RecordedReplay {
  blob: Blob;
  url: string;
  mimeType: string;
  fileName: string;
  durationSec: number;
  stats: ReplayEndStats;
}

export interface GameVideoRecorder {
  stop: (endStats: ReplayEndStats) => Promise<RecordedReplay | null>;
  cancel: () => void;
  isRecording: () => boolean;
}

function pickSupportedMime(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === 'undefined') return { mimeType: '', ext: 'webm' };
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: '', ext: 'webm' };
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
) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#090d1f');
  grad.addColorStop(0.5, '#17153b');
  grad.addColorStop(1, '#0b1930');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Glowing orbs
  ctx.save();
  const r1 = ctx.createRadialGradient(w * 0.25, h * 0.28, 10, w * 0.25, h * 0.28, 340);
  r1.addColorStop(0, 'rgba(56,189,248,0.28)');
  r1.addColorStop(1, 'rgba(56,189,248,0)');
  ctx.fillStyle = r1;
  ctx.fillRect(0, 0, w, h);

  const r2 = ctx.createRadialGradient(w * 0.78, h * 0.72, 10, w * 0.78, h * 0.72, 340);
  r2.addColorStop(0, 'rgba(250,204,21,0.24)');
  r2.addColorStop(1, 'rgba(250,204,21,0)');
  ctx.fillStyle = r2;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  const scale = 0.9 + Math.sin(Math.min(1, progress * 1.4) * Math.PI * 0.5) * 0.1;
  const alpha = progress > 0.85 ? Math.max(0, (1 - progress) / 0.15) : Math.min(1, progress * 4);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(w / 2, h / 2);
  ctx.scale(scale, scale);

  // Top badge
  const badgeText = mode === 'multi' ? 'MULTIPLAYER RACE REPLAY' : 'SINGLEPLAYER RUN REPLAY';
  ctx.fillStyle = 'rgba(56,189,248,0.18)';
  ctx.strokeStyle = 'rgba(56,189,248,0.75)';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, -190, -148, 380, 44, 22);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, 0, -126);

  // Title
  ctx.font = '900 92px system-ui, -apple-system, sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#0f172a';
  ctx.strokeText('BALL RUN', 0, -34);
  const titleGrad = ctx.createLinearGradient(-220, -70, 220, 0);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(0.55, '#fde047');
  titleGrad.addColorStop(1, '#f97316');
  ctx.fillStyle = titleGrad;
  ctx.fillText('BALL RUN', 0, -34);

  // Player pill
  ctx.fillStyle = 'rgba(15,23,42,0.85)';
  ctx.strokeStyle = 'rgba(250,204,21,0.7)';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, -210, 42, 420, 64, 32);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  ctx.font = '800 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(`RUNNER: ${username.toUpperCase()}`, 0, 74);

  // Bottom bar
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '700 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('GET READY...', 0, 148);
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

  const alpha = Math.min(1, progress * 3.5);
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

  // Stat cards
  const cards = [
    { label: 'DISTANCE', val: `${stats.score.toLocaleString()} m`, color: '#38bdf8' },
    { label: 'GOLD COINS', val: `+${stats.gold.toLocaleString()}`, color: '#fbbf24' },
    { label: 'TC GEMS', val: `+${stats.blue.toLocaleString()}`, color: '#a78bfa' },
  ];
  const cardW = 240;
  const gap = 28;
  const totalW = cards.length * cardW + (cards.length - 1) * gap;
  const startX = (w - totalW) / 2;
  const cardY = h * 0.44;
  cards.forEach((c, i) => {
    const cx = startX + i * (cardW + gap);
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.strokeStyle = c.color;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, cx, cardY, cardW, 130, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(226,232,240,0.72)';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(c.label, cx + cardW / 2, cardY + 38);

    ctx.fillStyle = c.color;
    ctx.font = '900 38px system-ui, -apple-system, sans-serif';
    ctx.fillText(c.val, cx + cardW / 2, cardY + 86);
  });

  // Footer CTA
  ctx.fillStyle = '#fde047';
  drawRoundedRect(ctx, w / 2 - 200, h * 0.74, 400, 62, 31);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('PLAY BALL RUN NOW!', w / 2, h * 0.74 + 31);

  ctx.restore();
}

export function startGameVideoRecorder(
  sourceCanvas: HTMLCanvasElement,
  opts: { mode: 'single' | 'multi'; username: string },
): GameVideoRecorder | null {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return null;
  }

  const isMobile = typeof window !== 'undefined' && (window.innerWidth < 768 || /Mobi|Android/i.test(navigator.userAgent));
  const outW = isMobile ? 854 : 960;
  const outH = isMobile ? 480 : 540;
  const targetFps = 24;
  const frameIntervalMs = Math.round(1000 / targetFps);
  const comp = document.createElement('canvas');
  comp.width = outW;
  comp.height = outH;
  const ctx = comp.getContext('2d', { alpha: false });
  if (!ctx || typeof comp.captureStream !== 'function') return null;

  // Logical 1280x720 scaling helper so intro/outro stay crisp at any output resolution
  const uiScale = outW / 1280;
  const drawScaledIntro = (p: number) => {
    ctx.save();
    ctx.scale(uiScale, uiScale);
    drawIntroFrame(ctx, 1280, 720, p, opts.mode, opts.username);
    ctx.restore();
  };
  const drawScaledOutro = (p: number, s: ReplayEndStats) => {
    ctx.save();
    ctx.scale(uiScale, uiScale);
    drawOutroFrame(ctx, 1280, 720, p, s);
    ctx.restore();
  };

  // Pre-render subtle watermark badge once instead of stroking/filling text every frame
  const wm = document.createElement('canvas');
  wm.width = 220;
  wm.height = 32;
  const wmCtx = wm.getContext('2d');
  if (wmCtx) {
    wmCtx.fillStyle = 'rgba(15,23,42,0.68)';
    wmCtx.strokeStyle = 'rgba(255,255,255,0.28)';
    wmCtx.lineWidth = 1.5;
    drawRoundedRect(wmCtx, 1, 1, 218, 30, 15);
    wmCtx.fill();
    wmCtx.stroke();
    wmCtx.fillStyle = '#fde047';
    wmCtx.font = '800 12px system-ui, -apple-system, sans-serif';
    wmCtx.textAlign = 'left';
    wmCtx.textBaseline = 'middle';
    const shortName = opts.username.length > 16 ? `${opts.username.slice(0, 15)}…` : opts.username;
    wmCtx.fillText(`BALL RUN · ${shortName}`, 12, 16);
  }

  const { mimeType, ext } = pickSupportedMime();
  let stream: MediaStream;
  try {
    stream = comp.captureStream(targetFps);
  } catch {
    return null;
  }

  let recorder: MediaRecorder;
  try {
    const bitrate = isMobile ? 1_100_000 : 1_450_000;
    recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate })
      : new MediaRecorder(stream, { videoBitsPerSecond: bitrate });
  } catch {
    try {
      recorder = new MediaRecorder(stream);
    } catch {
      return null;
    }
  }

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = e => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  let stopped = false;
  let cancelled = false;
  let timerId = 0;
  let stage: 'intro' | 'live' | 'outro' = 'intro';
  const startedAt = performance.now();
  let outroStartedAt = 0;
  let outroStats: ReplayEndStats | null = null;
  let stopResolve: ((res: RecordedReplay | null) => void) | null = null;
  let lastSw = 0;
  let lastSh = 0;
  let dx = 0;
  let dy = 0;
  let dw = outW;
  let dh = outH;
  let needsLetterbox = false;

  const INTRO_MS = 1400;
  const OUTRO_MS = 2200;

  const tickFrame = () => {
    if (cancelled || stopped) return;
    const now = performance.now();

    if (stage === 'intro') {
      const p = (now - startedAt) / INTRO_MS;
      if (p < 1) {
        drawScaledIntro(p);
      } else {
        stage = 'live';
      }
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
      if (wmCtx) {
        ctx.drawImage(wm, 14, outH - 44);
      }
    }

    if (stage === 'outro' && outroStats) {
      const p = (now - outroStartedAt) / OUTRO_MS;
      drawScaledOutro(Math.min(1, p), outroStats);
      if (p >= 1 && !stopped) {
        stopped = true;
        window.clearInterval(timerId);
        try {
          recorder.stop();
        } catch {
          stopResolve?.(null);
          stopResolve = null;
        }
      }
    }
  };

  recorder.onstop = () => {
    window.clearInterval(timerId);
    stream.getTracks().forEach(t => t.stop());
    if (cancelled || !chunks.length || !outroStats) {
      stopResolve?.(null);
      stopResolve = null;
      return;
    }
    const finalMime = recorder.mimeType || mimeType || 'video/webm';
    const blob = new Blob(chunks, { type: finalMime });
    const url = URL.createObjectURL(blob);
    const safeName = opts.username.replace(/[^a-z0-9_-]/gi, '_') || 'player';
    const fileName = `ball-run-${opts.mode}-${safeName}-${outroStats.score}m.${ext}`;
    const durationSec = Math.max(1, Math.round((performance.now() - startedAt) / 1000));
    stopResolve?.({ blob, url, mimeType: finalMime, fileName, durationSec, stats: outroStats });
    stopResolve = null;
  };

  // Paint initial intro frame before starting recorder so frame 0 is crisp
  drawScaledIntro(0.05);
  recorder.start(1500);
  timerId = window.setInterval(tickFrame, frameIntervalMs);

  return {
    isRecording: () => !stopped && !cancelled,
    stop: (endStats: ReplayEndStats) =>
      new Promise<RecordedReplay | null>(resolve => {
        if (stopped || cancelled) {
          resolve(null);
          return;
        }
        outroStats = endStats;
        outroStartedAt = performance.now();
        stage = 'outro';
        stopResolve = resolve;
      }),
    cancel: () => {
      cancelled = true;
      stopped = true;
      window.clearInterval(timerId);
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Ignore
      }
      stream.getTracks().forEach(t => t.stop());
      stopResolve?.(null);
      stopResolve = null;
    },
  };
}
