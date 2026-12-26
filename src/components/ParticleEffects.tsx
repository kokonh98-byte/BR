import { useEffect, useRef } from 'react';
import { getVictoryAnimDef } from '../data/titlesAndVictory';

/**
 * Live animated particle trail preview overlay rendered inside Shop / Inventory
 * item cards when hovering over runner aura, wings, skin, or particle items.
 */
export function ParticleTrailPreview({
  colors,
  active,
  className = '',
}: {
  colors: string[];
  active: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const palette = colors.length > 0 ? colors : ['#38bdf8', '#facc15', '#34d399'];
    let raf = 0;
    let t = 0;
    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      life: number;
      maxLife: number;
      color: string;
    }> = [];

    const step = () => {
      const w = cv.clientWidth || 120;
      const h = cv.clientHeight || 80;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      t += 0.09;
      // Orbiting emitter mimicking a moving runner aura
      const ex = w * 0.5 + Math.cos(t * 1.4) * (w * 0.26);
      const ey = h * 0.5 + Math.sin(t * 2.1) * (h * 0.16);

      for (let i = 0; i < 2; i++) {
        particles.push({
          x: ex + (Math.random() - 0.5) * 6,
          y: ey + (Math.random() - 0.5) * 6,
          vx: -Math.sin(t * 1.4) * 1.2 + (Math.random() - 0.5) * 0.8,
          vy: -0.4 + (Math.random() - 0.5) * 0.9,
          size: 2 + Math.random() * 3.5,
          life: 24 + Math.random() * 14,
          maxLife: 38,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 1;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        const a = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = a * 0.9;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [active, colors]);

  if (!active) return null;
  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none absolute inset-0 w-full h-full z-10 rounded-xl ${className}`}
    />
  );
}

/**
 * Celebratory Victory Animation & Taunt burst overlay used when winning
 * multiplayer races, mini-games, or previewing a victory animation in Profile.
 */
export function VictoryBurstBanner({
  animId,
  winnerName,
  subtitle,
  compact = false,
}: {
  animId?: string;
  winnerName: string;
  subtitle?: string;
  compact?: boolean;
}) {
  const def = getVictoryAnimDef(animId);
  const particles = Array.from({ length: compact ? 16 : 26 }, (_, i) => {
    const angle = (i / (compact ? 16 : 26)) * Math.PI * 2;
    const dist = (compact ? 58 : 110) + (i % 3) * (compact ? 18 : 34);
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist * 0.72;
    const color = def.colors[i % def.colors.length];
    return { i, dx, dy, color, delay: (i % 5) * 0.04, size: 6 + (i % 3) * 3 };
  });

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border-2 border-amber-300/80 bg-gradient-to-br from-slate-950/95 via-slate-900/90 to-slate-950/95 text-center shadow-[0_0_28px_rgba(251,191,36,0.35)] ${
        compact ? 'px-3 py-2.5' : 'px-5 py-4'
      }`}
    >
      {/* Radial celebration burst */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
        {particles.map(p => (
          <span
            key={p.i}
            className="animate-burst-particle absolute rounded-full"
            style={{
              width: p.size,
              height: p.size,
              backgroundColor: p.color,
              boxShadow: `0 0 10px ${p.color}`,
              ['--bx' as string]: `${p.dx}px`,
              ['--by' as string]: `${p.dy}px`,
              animationDelay: `${p.delay}s`,
            }}
          />
        ))}
      </div>

      <div className="relative z-10 flex flex-col items-center gap-1">
        <div className={`${compact ? 'text-2xl' : 'text-4xl'} animate-bounce leading-none`}>
          {def.emoji}
        </div>
        <div className={`font-display font-extrabold text-amber-300 ${compact ? 'text-sm' : 'text-lg'}`}>
          {winnerName} · {def.name}
        </div>
        <div className={`inline-block rounded-full bg-white/10 border border-white/20 px-3 py-0.5 font-bold text-white italic ${compact ? 'text-[10px]' : 'text-xs'}`}>
          “{def.taunt}”
        </div>
        {subtitle && (
          <div className="text-[11px] font-bold text-emerald-300 mt-0.5">{subtitle}</div>
        )}
      </div>
    </div>
  );
}

/**
 * Celebratory confetti burst + falling gold/blue coin drops for Daily Streak claim popup.
 */
export function StreakCelebrationOverlay({ active }: { active: boolean }) {
  if (!active) return null;
  const confetti = Array.from({ length: 28 }, (_, i) => {
    const colors = ['#fbbf24', '#38bdf8', '#34d399', '#f472b6', '#a855f7', '#ffffff'];
    return {
      id: i,
      left: `${6 + ((i * 37) % 88)}%`,
      delay: `${(i % 7) * 0.08}s`,
      dur: `${1.4 + (i % 4) * 0.25}s`,
      color: colors[i % colors.length],
      size: 6 + (i % 3) * 3,
      rot: `${(i * 53) % 360}deg`,
    };
  });
  const coins = Array.from({ length: 14 }, (_, i) => ({
    id: i,
    left: `${8 + ((i * 29) % 84)}%`,
    delay: `${(i % 6) * 0.11}s`,
    dur: `${1.15 + (i % 3) * 0.22}s`,
    isBlue: i % 4 === 0,
  }));

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-20 rounded-2xl">
      {confetti.map(c => (
        <span
          key={`cf-${c.id}`}
          className="animate-streak-confetti absolute -top-4 rounded-sm"
          style={{
            left: c.left,
            width: c.size,
            height: c.size * 1.4,
            backgroundColor: c.color,
            boxShadow: `0 0 8px ${c.color}`,
            transform: `rotate(${c.rot})`,
            animationDelay: c.delay,
            animationDuration: c.dur,
          }}
        />
      ))}
      {coins.map(c => (
        <span
          key={`cn-${c.id}`}
          className="animate-coin-drop absolute -top-8 text-xl drop-shadow-[0_2px_8px_rgba(251,191,36,0.75)]"
          style={{
            left: c.left,
            animationDelay: c.delay,
            animationDuration: c.dur,
          }}
        >
          {c.isBlue ? '💎' : '🪙'}
        </span>
      ))}
    </div>
  );
}
