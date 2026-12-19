import { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import type { PrankHitPayload } from '../types/game';
import { PRANK_EFFECTS } from '../data/catalog';
import { sound } from '../utils/sound';

interface PrankOverlayProps {
  prank: PrankHitPayload;
  onDismiss: () => void;
}

interface BlobSpec {
  id: number;
  x: number;
  y: number;
  size: number;
  rot: number;
  delay: number;
  color: string;
}

export function PrankOverlay({ prank, onDismiss }: PrankOverlayProps) {
  const [cleanProgress, setCleanProgress] = useState(0);
  const [remainingSec, setRemainingSec] = useState(Math.ceil((prank.durationMs || 13_500) / 1000));
  const [removedIds, setRemovedIds] = useState<number[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const meta = useMemo(
    () => PRANK_EFFECTS.find(e => e.id === prank.effectId) || PRANK_EFFECTS[0],
    [prank.effectId],
  );

  const blobs = useMemo<BlobSpec[]>(() => {
    const palette: Record<string, string[]> = {
      slime: ['#22c55e', '#4ade80', '#84cc16', '#16a34a'],
      eggs: ['#ffffff', '#fef9c3', '#facc15', '#f59e0b'],
      paint: ['#ec4899', '#06b6d4', '#facc15', '#a855f7', '#fb7185'],
      mud: ['#78350f', '#92400e', '#5c2d0c', '#451a03'],
      pie: ['#ffffff', '#fef3c7', '#fde68a', '#f8fafc'],
      confetti: ['#f43f5e', '#a855f7', '#22d3ee', '#facc15', '#4ade80'],
      glitch: ['#38bdf8', '#f43f5e', '#a855f7'],
    };
    const colors = palette[prank.effectId] || palette.slime;
    const count = prank.effectId === 'pie' ? 6 : prank.effectId === 'eggs' ? 7 : 12;
    const arr: BlobSpec[] = [];
    for (let i = 0; i < count; i++) {
      arr.push({
        id: i,
        x: 8 + Math.random() * 82,
        y: 10 + Math.random() * 76,
        size: prank.effectId === 'pie' ? 130 + Math.random() * 140 : 88 + Math.random() * 120,
        rot: Math.random() * 360,
        delay: i * 45,
        color: colors[i % colors.length],
      });
    }
    return arr;
  }, [prank.id, prank.effectId]);

  useEffect(() => {
    sound.prankHit();
    setCleanProgress(0);
    setRemovedIds([]);
    const endsAt = Date.now() + (prank.durationMs || 13_500);
    const tick = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        window.clearInterval(tick);
        onDismiss();
      }
    }, 250);
    return () => window.clearInterval(tick);
  }, [prank.id, prank.durationMs, onDismiss]);

  // Confetti physics canvas when prank is confetti
  useEffect(() => {
    if (prank.effectId !== 'confetti') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const colors = ['#f43f5e', '#facc15', '#22d3ee', '#a855f7', '#4ade80', '#fb923c', '#ffffff'];
    const parts = Array.from({ length: 180 }, () => ({
      x: Math.random() * window.innerWidth,
      y: -Math.random() * window.innerHeight * 0.6,
      vx: (Math.random() - 0.5) * 8,
      vy: 3 + Math.random() * 6,
      w: 8 + Math.random() * 10,
      h: 5 + Math.random() * 8,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    let raf = 0;
    const loop = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of parts) {
        p.x += p.vx + Math.sin(p.rot) * 1.1;
        p.y += p.vy;
        p.rot += p.vrot;
        if (p.y > canvas.height + 24) {
          p.y = -20;
          p.x = Math.random() * canvas.width;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [prank.id, prank.effectId]);

  const handleWipeBlob = (id: number) => {
    sound.click();
    setRemovedIds(prev => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      const pct = Math.round((next.length / Math.max(1, blobs.length)) * 100);
      setCleanProgress(pct);
      if (next.length >= blobs.length) {
        window.setTimeout(onDismiss, 180);
      }
      return next;
    });
  };

  const isGlitch = prank.effectId === 'glitch';
  const fadeOpacity = remainingSec <= 2 ? Math.max(0.15, remainingSec / 2.2) : 1;

  return (
    <div
      className={`fixed inset-0 z-[120] overflow-hidden select-none transition-opacity duration-500 ${
        isGlitch ? 'animate-prank-shake' : ''
      }`}
      style={{ opacity: fadeOpacity, pointerEvents: 'none' }}
    >
      {/* Glitch RGB flash backdrop */}
      {isGlitch && (
        <div
          className="absolute inset-0 animate-prank-glitch pointer-events-auto cursor-pointer"
          onClick={() => {
            setCleanProgress(p => {
              const next = Math.min(100, p + 34);
              if (next >= 100) onDismiss();
              return next;
            });
          }}
          style={{
            background:
              'repeating-linear-gradient(0deg, rgba(14,165,233,0.18) 0px, rgba(14,165,233,0.18) 4px, rgba(244,63,94,0.2) 4px, rgba(244,63,94,0.2) 8px, transparent 8px, transparent 14px)',
          }}
        >
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="px-6 py-4 rounded-2xl bg-slate-950/90 border-2 border-cyan-400 text-cyan-200 font-display text-2xl sm:text-4xl font-black tracking-wider shadow-[0_0_40px_rgba(34,211,238,0.6)]">
              📺 SIGNAL HIJACKED! TAP TO REBOOT ({cleanProgress}%)
            </div>
          </div>
        </div>
      )}

      {/* Confetti Canvas */}
      {prank.effectId === 'confetti' && (
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
      )}

      {/* Pie big center splat */}
      {prank.effectId === 'pie' && (
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-auto cursor-pointer animate-prank-splat"
          onClick={() => onDismiss()}
          title="Tap to wipe off!"
        >
          <div className="w-[300px] h-[300px] sm:w-[380px] sm:h-[380px] rounded-full bg-gradient-to-br from-white via-amber-50 to-amber-100 border-8 border-amber-300/80 shadow-[0_20px_60px_rgba(255,255,255,0.45)] flex items-center justify-center relative">
            <span className="text-7xl sm:text-8xl opacity-90">🥧</span>
            <div className="absolute -bottom-8 left-12 w-10 h-16 rounded-full bg-white/95 animate-prank-drip" />
            <div className="absolute -bottom-12 right-16 w-12 h-24 rounded-full bg-amber-50/95 animate-prank-drip" />
            <div className="absolute -bottom-6 left-1/2 w-8 h-12 rounded-full bg-white/95 animate-prank-drip" />
          </div>
        </div>
      )}

      {/* Interactive splat blobs (Slime, Eggs, Paint, Mud, Confetti glitter, extra Pie cream) */}
      {!isGlitch &&
        blobs.map(b => {
          if (removedIds.includes(b.id)) return null;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => handleWipeBlob(b.id)}
              title="Tap to wipe clean!"
              className="absolute pointer-events-auto cursor-pointer animate-prank-splat focus:outline-none hover:scale-105 transition-transform"
              style={{
                left: `${b.x}%`,
                top: `${b.y}%`,
                width: `${b.size}px`,
                height: `${b.size * (prank.effectId === 'mud' ? 0.72 : 1)}px`,
                transform: `translate(-50%, -50%) rotate(${b.rot}deg)`,
                animationDelay: `${b.delay}ms`,
              }}
            >
              {prank.effectId === 'eggs' ? (
                <div className="relative w-full h-full flex items-center justify-center">
                  <div className="w-full h-full rounded-[44%_56%_60%_40%/48%_44%_56%_52%] bg-white/90 shadow-lg border-2 border-amber-100/70" />
                  <div
                    className="absolute w-[38%] h-[38%] rounded-full shadow-inner"
                    style={{ background: 'radial-gradient(circle at 35% 35%, #fef08a, #f59e0b 65%, #d97706)' }}
                  />
                  <div className="absolute -bottom-5 left-[42%] w-4 h-10 rounded-full bg-white/85 animate-prank-drip" />
                </div>
              ) : (
                <svg viewBox="0 0 120 120" className="w-full h-full drop-shadow-[0_10px_22px_rgba(0,0,0,0.45)]">
                  <path
                    d="M60 12 C76 8, 92 22, 98 38 C112 46, 114 72, 98 84 C96 102, 74 110, 62 102 C54 116, 32 112, 26 92 C8 84, 8 58, 22 44 C20 24, 42 14, 60 12 Z"
                    fill={b.color}
                    fillOpacity={prank.effectId === 'slime' ? 0.88 : 0.92}
                  />
                  <ellipse cx="44" cy="36" rx="12" ry="6" fill="white" fillOpacity="0.35" transform="rotate(-20 44 36)" />
                  <circle cx="80" cy="84" r="6" fill={b.color} fillOpacity="0.85" />
                  {(prank.effectId === 'slime' || prank.effectId === 'paint') && (
                    <rect x="52" y="96" width="9" height="22" rx="4.5" fill={b.color} className="animate-prank-drip" />
                  )}
                </svg>
              )}
            </button>
          );
        })}

      {/* Top banner notification */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[125] pointer-events-auto">
        <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-slate-950/92 border-2 border-fuchsia-400 shadow-[0_0_28px_rgba(232,121,249,0.55)] text-white">
          <span className="text-2xl">{meta.emoji}</span>
          <div className="leading-tight">
            <div className="font-display text-sm sm:text-base font-black text-fuchsia-300 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              PRANKED BY {prank.fromUsername}!
            </div>
            <div className="text-[11px] font-bold text-slate-200">
              {meta.name} · Tap splatters to wipe clean ({remainingSec}s)
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.click();
              onDismiss();
            }}
            className="ml-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-black text-white flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Clean
          </button>
        </div>
      </div>
    </div>
  );
}
