import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import type { UserProfile } from '../types/game';
import {
  getEffectiveWheelSegments,
  getMysteryPackDef,
  MYSTERY_PACK_IMAGE_URL,
  subscribeCatalog,
} from '../data/catalog';
import { apiFetch, resolveServerUrl } from '../utils/api';
import { sound } from '../utils/sound';
import { SkinThumb } from './CharacterPreview';
import { useSpringClose } from '../hooks/useSpringClose';

interface Props {
  user: UserProfile;
  token: string;
  onClose: () => void;
  onUpdateUser: (u: UserProfile) => void;
}

interface SpinRewardSummary {
  gold: number;
  blue: number;
  xp: number;
  pack: number;
  packId?: string;
  packName?: string;
  skinId?: string;
  skinName?: string;
  duplicate?: boolean;
  prizeLabel: string;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  rotSpeed: number;
  shape: 'rect' | 'circle' | 'ribbon';
  life: number;
  maxLife: number;
}

const COOLDOWN_MS = 24 * 60 * 60 * 1000;
const CONFETTI_COLORS = ['#facc15', '#34d399', '#38bdf8', '#f472b6', '#fb923c', '#a78bfa', '#fef08a'];

export const DailyLuckySpinModal: React.FC<Props> = ({ user, token, onClose, onUpdateUser }) => {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [pointerBounce, setPointerBounce] = useState(false);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [rewardDetail, setRewardDetail] = useState<SpinRewardSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [, setCatTick] = useState(0);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const confettiRafRef = useRef<number | null>(null);
  const particlesRef = useRef<ConfettiParticle[]>([]);

  useEffect(() => subscribeCatalog(() => setCatTick(v => v + 1)), []);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    return () => {
      if (confettiRafRef.current) cancelAnimationFrame(confettiRafRef.current);
    };
  }, []);

  const triggerConfetti = () => {
    const canvas = confettiCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w;
    canvas.height = h;

    const spawned: ConfettiParticle[] = [];
    const origins = [
      { x: w * 0.5, y: h * 0.42, count: 75 },
      { x: w * 0.25, y: h * 0.52, count: 35 },
      { x: w * 0.75, y: h * 0.52, count: 35 },
    ];
    for (const o of origins) {
      for (let i = 0; i < o.count; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
        const speed = 5 + Math.random() * 11;
        spawned.push({
          x: o.x,
          y: o.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - Math.random() * 3,
          size: 5 + Math.random() * 7,
          color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
          rotation: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 0.28,
          shape: (['rect', 'circle', 'ribbon'] as const)[Math.floor(Math.random() * 3)],
          life: 0,
          maxLife: 130 + Math.floor(Math.random() * 80),
        });
      }
    }
    particlesRef.current = [...particlesRef.current, ...spawned];

    const step = () => {
      const list = particlesRef.current;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const next: ConfettiParticle[] = [];
      for (const p of list) {
        p.life += 1;
        if (p.life >= p.maxLife || p.y > canvas.height + 40) continue;
        p.vy += 0.24; // gravity
        p.vx *= 0.985; // air drag
        p.vx += Math.sin(p.life * 0.14 + p.size) * 0.14; // flutter sway
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.rotSpeed;

        const alpha = Math.max(0, 1 - Math.max(0, p.life - p.maxLife * 0.65) / (p.maxLife * 0.35));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.48, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'ribbon') {
          ctx.fillRect(-p.size * 0.85, -p.size * 0.22, p.size * 1.7, p.size * 0.44);
        } else {
          ctx.fillRect(-p.size * 0.5, -p.size * 0.4, p.size, p.size * 0.8);
        }
        ctx.restore();
        next.push(p);
      }
      particlesRef.current = next;
      if (next.length > 0) {
        confettiRafRef.current = requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        confettiRafRef.current = null;
      }
    };

    if (confettiRafRef.current) cancelAnimationFrame(confettiRafRef.current);
    confettiRafRef.current = requestAnimationFrame(step);
  };

  const wheelSegments = getEffectiveWheelSegments();
  const lastTs = user.lastLuckySpinTs || 0;
  const canSpin = !lastTs || now - lastTs >= COOLDOWN_MS;
  const remainingMs = Math.max(0, lastTs ? COOLDOWN_MS - (now - lastTs) : 0);
  const hrs = Math.floor(remainingMs / 3600000);
  const mins = Math.floor((remainingMs % 3600000) / 60000);
  const secs = Math.floor((remainingMs % 60000) / 1000);

  const sliceDeg = 360 / Math.max(1, wheelSegments.length);
  const conicGradient = `conic-gradient(${wheelSegments.map((seg, i) => {
    const start = (i * sliceDeg).toFixed(2);
    const end = ((i + 1) * sliceDeg).toFixed(2);
    return `${seg.color} ${start}deg ${end}deg`;
  }).join(', ')})`;

  const handleSpin = async () => {
    if (spinning || !canSpin) return;
    setSpinning(true);
    setPointerBounce(false);
    setErrorMsg(null);
    setResultMessage(null);
    setRewardDetail(null);
    sound.wheelSpin();

    try {
      const res = await apiFetch<{
        success: boolean;
        user: UserProfile;
        segmentId: string;
        prizeLabel: string;
        reward?: SpinRewardSummary;
        error?: string;
      }>('/api/spin-wheel', {
        method: 'POST',
        token,
      });

      const idx = Math.max(
        0,
        wheelSegments.findIndex(s => s.id === res.segmentId),
      );
      const centerAngle = (idx + 0.5) * sliceDeg;
      const desiredMod = (360 - (centerAngle % 360) + 360) % 360;
      const currentMod = ((rotation % 360) + 360) % 360;
      const deltaMod = (desiredMod - currentMod + 360) % 360;
      const jitter = (Math.random() - 0.5) * (sliceDeg * 0.42);
      const nextRotation = rotation + 7 * 360 + deltaMod + jitter;
      setRotation(nextRotation);

      // Subtle bounce pulse at wheel settle
      window.setTimeout(() => setPointerBounce(true), 3300);
      window.setTimeout(() => {
        setSpinning(false);
        setPointerBounce(false);
        if (res.user) onUpdateUser(res.user);
        setResultMessage(res.prizeLabel || 'Reward Claimed!');
        if (res.reward) setRewardDetail(res.reward);
        sound.victory();
        triggerConfetti();
      }, 3950);
    } catch (err) {
      setSpinning(false);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to spin wheel');
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 ${backdropClass}`}
      onClick={() => { if (!spinning) handleClose(); }}
    >
      {/* Full-viewport physics confetti overlay */}
      <canvas
        ref={confettiCanvasRef}
        className="fixed inset-0 w-screen h-screen pointer-events-none z-[65]"
      />

      <div
        className={`w-full max-w-md max-h-[94dvh] overflow-y-auto game-scroll rounded-3xl bg-slate-950 border-[3px] border-amber-400 p-5 sm:p-6 shadow-2xl text-white relative z-10 ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        <button
          onClick={() => {
            sound.click();
            handleClose();
          }}
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="text-center mb-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400 text-amber-300 font-bold text-xs uppercase tracking-wider mb-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>24h Lucky Spin</span>
          </div>
          <h2 className="text-2xl font-black font-display text-amber-300">Daily Lucky Spin Wheel</h2>
          <p className="text-xs text-slate-300 mt-1">
            Spin once every 24 hours to win Bonus Gold, Blue Diamonds, Mystery Packs, or Rare Skins!
          </p>
        </div>

        {errorMsg && (
          <div className="mb-3 p-3 rounded-xl bg-red-500/20 border border-red-400 text-xs font-bold text-red-200 text-center">
            {errorMsg}
          </div>
        )}

        {resultMessage && (
          <div className="mb-4 p-3 rounded-2xl bg-gradient-to-r from-amber-500/20 via-yellow-500/20 to-emerald-500/20 border border-amber-400 text-center space-y-2 animate-modal-spring-in">
            <div className="text-sm font-extrabold text-amber-200">🎉 {resultMessage}</div>
            {rewardDetail && rewardDetail.pack > 0 && (() => {
              const pDef = getMysteryPackDef(rewardDetail.packId);
              return (
                <div className="flex items-center justify-center gap-2.5 bg-slate-900/80 rounded-xl p-2 border border-amber-400/50">
                  <img
                    src={resolveServerUrl(pDef.imageUrl || MYSTERY_PACK_IMAGE_URL)}
                    alt={rewardDetail.packName || pDef.name}
                    crossOrigin="anonymous"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-xl border border-amber-300 object-cover shrink-0"
                  />
                  <div className="text-left">
                    <div className="text-xs font-extrabold text-amber-300">
                      +{rewardDetail.pack} {rewardDetail.packName || pDef.name}
                    </div>
                    <div className="text-[10px] text-slate-300">
                      Open in Packs or trade it with other players!
                    </div>
                  </div>
                </div>
              );
            })()}
            {rewardDetail?.skinId && (
              <div className="flex items-center justify-center gap-2.5 bg-slate-900/80 rounded-xl p-2 border border-pink-400/40">
                <SkinThumb skinId={rewardDetail.skinId} size={46} />
                <div className="text-left">
                  <div className="text-xs font-extrabold text-pink-300">{rewardDetail.skinName}</div>
                  <div className="text-[10px] text-slate-300">
                    {rewardDetail.duplicate ? 'Duplicate copy stacked +150 Gold!' : 'Unlocked in your Skin Inventory!'}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* WHEEL */}
        <div className="relative w-64 h-64 sm:w-72 sm:h-72 mx-auto my-3 flex items-center justify-center">
          {/* Top Pointer with tick wobble */}
          <div
            className="absolute -top-3.5 z-20 flex flex-col items-center origin-top transition-transform duration-150"
            style={{
              transform: spinning
                ? pointerBounce
                  ? 'rotate(-14deg) scale(1.12)'
                  : 'rotate(-6deg)'
                : 'rotate(0deg)',
            }}
          >
            <div className="w-0 h-0 border-l-[13px] border-l-transparent border-r-[13px] border-r-transparent border-t-[24px] border-t-amber-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]" />
          </div>

          <div
            className={`w-full h-full rounded-full border-[5px] border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.35)] overflow-hidden relative ${
              pointerBounce ? 'scale-[1.03]' : 'scale-100'
            }`}
            style={{
              background: conicGradient,
              transform: `rotate(${rotation}deg)`,
              transition: spinning
                ? 'transform 3.9s cubic-bezier(0.11, 0.88, 0.14, 1.045)'
                : 'transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1)',
            }}
          >
            {/* Divider lines + readable labels */}
            {wheelSegments.map((seg, idx) => {
              const startDeg = idx * sliceDeg;
              const midDeg = (idx + 0.5) * sliceDeg;
              return (
                <React.Fragment key={seg.id}>
                  <div
                    className="absolute left-1/2 top-0 w-[2px] h-1/2 bg-slate-950/60 origin-bottom"
                    style={{ transform: `translateX(-50%) rotate(${startDeg}deg)` }}
                  />
                  <div
                    className="absolute inset-0 flex justify-center pointer-events-none"
                    style={{ transform: `rotate(${midDeg}deg)` }}
                  >
                    <span
                      className="mt-4 text-[10px] sm:text-[11px] font-black uppercase text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] tracking-tight select-none"
                      style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}
                    >
                      {seg.label}
                    </span>
                  </div>
                </React.Fragment>
              );
            })}
          </div>

          <div
            className={`absolute z-10 w-16 h-16 rounded-full bg-slate-950 border-[4px] border-amber-400 flex items-center justify-center shadow-2xl font-display font-extrabold text-amber-300 text-xs transition-transform duration-200 ${
              spinning ? 'scale-110 shadow-amber-400/50' : 'scale-100'
            }`}
          >
            {spinning ? 'GO!' : 'LUCKY'}
          </div>
        </div>

        <div className="text-center mt-4 space-y-2.5">
          {canSpin ? (
            <button
              disabled={spinning}
              onClick={handleSpin}
              className="arcade-btn w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-400 border-2 border-slate-950 font-display text-lg font-black text-slate-950 shadow-lg hover:brightness-110 cursor-pointer disabled:opacity-55"
            >
              {spinning ? 'Spinning Wheel...' : '🎡 SPIN LUCKY WHEEL!'}
            </button>
          ) : (
            <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 text-xs font-bold text-slate-300">
              ⏳ Next Free Spin in{' '}
              <span className="text-amber-300 font-num font-extrabold">
                {String(hrs).padStart(2, '0')}h {String(mins).padStart(2, '0')}m {String(secs).padStart(2, '0')}s
              </span>
            </div>
          )}

          <button
            onClick={() => {
              sound.click();
              handleClose();
            }}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 font-display text-xs font-bold text-slate-300 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
