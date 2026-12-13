import React, { useState } from 'react';
import type { UserProfile } from '../types/game';
import { WHEEL_SEGMENTS } from '../data/catalog';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';

interface Props {
  user: UserProfile;
  onClose: () => void;
  onUpdateUser: (u: UserProfile) => void;
}

export const DailyLuckySpinModal: React.FC<Props> = ({ user, onClose, onUpdateUser }) => {
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const now = Date.now();
  const cooldownMs = 24 * 60 * 60 * 1000;
  const canSpin = !user.lastLuckySpinTs || now - user.lastLuckySpinTs >= cooldownMs;
  const remainingMs = user.lastLuckySpinTs ? cooldownMs - (now - user.lastLuckySpinTs) : 0;
  const hoursLeft = Math.ceil(remainingMs / 3600000);

  const handleSpin = async () => {
    if (spinning || !canSpin) return;
    setSpinning(true);
    setErrorMsg(null);
    setResultMessage(null);
    sound.wheelSpin();

    const extraSpins = 5 * 360;
    const randomOffset = Math.floor(Math.random() * 360);
    const targetRotation = rotation + extraSpins + randomOffset;
    setRotation(targetRotation);

    try {
      const res = await apiFetch<{ success: boolean; user: UserProfile; prizeLabel: string; error?: string }>(
        '/api/spin-wheel',
        { method: 'POST' }
      );
      setTimeout(() => {
        setSpinning(false);
        if (res.error) {
          setErrorMsg(res.error);
        } else if (res.user && res.prizeLabel) {
          onUpdateUser(res.user);
          setResultMessage(`🎉 Lucky Spin Won: ${res.prizeLabel}!`);
          sound.tradeComplete();
        }
      }, 3500);
    } catch (err) {
      setSpinning(false);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to spin wheel');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-slate-950 border-2 border-amber-400/60 p-6 shadow-2xl text-white relative animate-in fade-in zoom-in duration-200">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 font-bold cursor-pointer"
        >
          ✕
        </button>

        <div className="text-center mb-5">
          <div className="inline-block px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400 text-amber-300 font-bold text-xs uppercase tracking-wider mb-1">
            🎁 Daily Bonus
          </div>
          <h2 className="text-2xl font-black font-display text-amber-300">Lucky Spin Wheel</h2>
          <p className="text-xs text-slate-400 mt-1">Spin once every 24 hours for free Gold, Blue Diamonds, XP or Mystery Items!</p>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/20 border border-red-400 text-xs font-bold text-red-200 text-center">
            {errorMsg}
          </div>
        )}

        {resultMessage && (
          <div className="mb-4 p-3 rounded-xl bg-amber-500/20 border border-amber-400 text-sm font-bold text-amber-200 text-center animate-bounce">
            {resultMessage}
          </div>
        )}

        <div className="relative w-64 h-64 mx-auto my-4 flex items-center justify-center">
          <div className="absolute -top-3 z-20 w-0 h-0 border-l-[12px] border-l-transparent border-r-[12px] border-r-transparent border-t-[20px] border-t-amber-400 filter drop-shadow"></div>

          <div
            className="w-full h-full rounded-full border-4 border-amber-400 shadow-xl overflow-hidden transition-all duration-[3500ms] ease-out relative bg-slate-900"
            style={{ transform: `rotate(${rotation}deg)` }}
          >
            {WHEEL_SEGMENTS.map((seg, idx) => {
              const angle = (idx * 360) / WHEEL_SEGMENTS.length;
              return (
                <div
                  key={seg.id}
                  className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-slate-950 uppercase"
                  style={{
                    backgroundColor: seg.color,
                    clipPath: 'polygon(50% 50%, 0 0, 100% 0)',
                    transform: `rotate(${angle}deg)`,
                    transformOrigin: '50% 50%',
                  }}
                >
                  <span className="transform -rotate-90 translate-y-16 font-extrabold text-white text-shadow">
                    {seg.label}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="absolute z-10 w-16 h-16 rounded-full bg-slate-950 border-4 border-amber-400 flex items-center justify-center shadow-lg font-display font-extrabold text-amber-300 text-xs">
            SPIN
          </div>
        </div>

        <div className="text-center mt-5 space-y-3">
          {canSpin ? (
            <button
              disabled={spinning}
              onClick={handleSpin}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-yellow-400 font-display text-lg font-black text-slate-950 shadow-lg hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
            >
              {spinning ? 'Spinning Wheel...' : 'SPIN LUCKY WHEEL!'}
            </button>
          ) : (
            <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 text-xs font-bold text-slate-400">
              ⏳ Next Free Spin available in <span className="text-amber-300 font-num">{hoursLeft} hours</span>.
            </div>
          )}

          <button
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 font-display text-xs font-bold text-slate-300 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
