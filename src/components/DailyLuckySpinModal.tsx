import React, { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import type { UserProfile } from '../types/game';
import {
  getEffectiveWheelSegments,
  getMysteryPackDef,
  MYSTERY_PACK_IMAGE_URL,
  subscribeCatalog,
} from '../data/catalog';
import { apiFetch } from '../utils/api';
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

const COOLDOWN_MS = 24 * 60 * 60 * 1000;

export const DailyLuckySpinModal: React.FC<Props> = ({ user, token, onClose, onUpdateUser }) => {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [rewardDetail, setRewardDetail] = useState<SpinRewardSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [, setCatTick] = useState(0);

  useEffect(() => subscribeCatalog(() => setCatTick(v => v + 1)), []);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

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
      // Slice `idx` spans [idx*sliceDeg, (idx+1)*sliceDeg] clockwise from 12 o'clock.
      // Rotating wheel clockwise by `targetAngle` brings slice center under top pointer when (targetAngle % 360) == 360 - centerAngle.
      const centerAngle = (idx + 0.5) * sliceDeg;
      const desiredMod = (360 - (centerAngle % 360) + 360) % 360;
      const currentMod = ((rotation % 360) + 360) % 360;
      const deltaMod = (desiredMod - currentMod + 360) % 360;
      const jitter = (Math.random() - 0.5) * (sliceDeg * 0.45);
      const nextRotation = rotation + 6 * 360 + deltaMod + jitter;
      setRotation(nextRotation);

      window.setTimeout(() => {
        setSpinning(false);
        if (res.user) onUpdateUser(res.user);
        setResultMessage(res.prizeLabel || 'Reward Claimed!');
        if (res.reward) setRewardDetail(res.reward);
        sound.victory();
      }, 3600);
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
      <div
        className={`w-full max-w-md max-h-[94dvh] overflow-y-auto game-scroll rounded-3xl bg-slate-950 border-[3px] border-amber-400 p-5 sm:p-6 shadow-2xl text-white relative ${panelClass}`}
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
          <div className="mb-4 p-3 rounded-2xl bg-gradient-to-r from-amber-500/20 via-yellow-500/20 to-emerald-500/20 border border-amber-400 text-center space-y-2">
            <div className="text-sm font-extrabold text-amber-200">🎉 {resultMessage}</div>
            {rewardDetail && rewardDetail.pack > 0 && (() => {
              const pDef = getMysteryPackDef(rewardDetail.packId);
              return (
                <div className="flex items-center justify-center gap-2.5 bg-slate-900/80 rounded-xl p-2 border border-amber-400/50">
                  <img
                    src={pDef.imageUrl || MYSTERY_PACK_IMAGE_URL}
                    alt={rewardDetail.packName || pDef.name}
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
          {/* Top Pointer */}
          <div className="absolute -top-3.5 z-20 flex flex-col items-center">
            <div className="w-0 h-0 border-l-[13px] border-l-transparent border-r-[13px] border-r-transparent border-t-[24px] border-t-amber-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]" />
          </div>

          <div
            className="w-full h-full rounded-full border-[5px] border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.35)] overflow-hidden relative"
            style={{
              background: conicGradient,
              transform: `rotate(${rotation}deg)`,
              transition: spinning ? 'transform 3.5s cubic-bezier(0.14, 0.85, 0.22, 1)' : undefined,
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

          <div className="absolute z-10 w-16 h-16 rounded-full bg-slate-950 border-[4px] border-amber-400 flex items-center justify-center shadow-2xl font-display font-extrabold text-amber-300 text-xs">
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
              onClose();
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
