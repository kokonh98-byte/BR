import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Calculator, Check, Gift, Sparkles, Timer, X } from 'lucide-react';
import type { GiveawayChallengePayload, TradeItemRef } from '../types/game';
import { sound } from '../utils/sound';
import { ItemVisualTile } from './ItemVisualTile';
import { useSpringClose } from '../hooks/useSpringClose';

interface GiveawayChallengeModalProps {
  challenge: GiveawayChallengePayload;
  errorText?: string;
  submitting?: boolean;
  onSubmitAnswer: (challengeId: string, answer: string) => void;
  onDismiss: () => void;
}

export function GiveawayChallengeModal({
  challenge,
  errorText,
  submitting = false,
  onSubmitAnswer,
  onDismiss,
}: GiveawayChallengeModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onDismiss);
  const [answer, setAnswer] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.ceil((challenge.expiresAt - Date.now()) / 1000)),
  );
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setAnswer('');
    sound.challengeAlert();
    window.setTimeout(() => inputRef.current?.focus(), 60);
  }, [challenge.id]);

  useEffect(() => {
    const update = () => {
      setSecondsLeft(Math.max(0, Math.ceil((challenge.expiresAt - Date.now()) / 1000)));
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [challenge.expiresAt]);

  const isMath = challenge.category === 'math';
  const itemRef: TradeItemRef = {
    kind: challenge.item.kind as TradeItemRef['kind'],
    id: challenge.item.id,
    name: challenge.item.name,
  };

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = answer.trim();
    if (!clean || submitting) return;
    sound.click();
    onSubmitAnswer(challenge.id, clean);
  }

  return (
    <div
      className={`fixed inset-0 z-[80] bg-slate-950/75 flex items-center justify-center p-4 ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-md rounded-2xl bg-slate-900 border-[3px] shadow-2xl overflow-hidden text-white ${panelClass} ${
          isMath ? 'border-cyan-400' : 'border-amber-400'
        }`}
        onClick={e => e.stopPropagation()}
      >
        <div
          className={`px-5 py-3 flex items-center justify-between border-b-2 border-slate-950 ${
            isMath
              ? 'bg-gradient-to-r from-cyan-600 to-indigo-700'
              : 'bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950'
          }`}
        >
          <div className="flex items-center gap-2 font-display font-extrabold text-sm tracking-wide uppercase">
            {isMath ? <Calculator className="w-4 h-4" /> : <BookOpen className="w-4 h-4" />}
            <span>{challenge.categoryLabel}</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded-lg text-xs font-mono font-bold flex items-center gap-1 ${
                isMath ? 'bg-slate-950/60 text-cyan-200' : 'bg-slate-950/80 text-amber-300'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              {secondsLeft}s
            </span>
            <button
              type="button"
              onClick={() => {
                sound.click();
                handleClose();
              }}
              aria-label="Close giveaway challenge"
              className={`p-1 rounded-lg cursor-pointer ${
                isMath ? 'bg-slate-950/40 hover:bg-slate-950/70 text-white' : 'bg-slate-950/20 hover:bg-slate-950/40 text-slate-950'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/80 border border-slate-700">
            <ItemVisualTile item={itemRef} size="md" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                <Gift className="w-3.5 h-3.5" />
                <span>Room Drop Reward · {challenge.roomLabel}</span>
              </div>
              <div className="font-display font-extrabold text-base text-white truncate flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="truncate">{challenge.item.name}</span>
              </div>
              <div className="text-[11px] text-slate-400">
                First player in this room to answer correctly wins! · Hosted by {challenge.createdBy}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-4 text-center space-y-1.5">
            <div className="font-display font-bold text-lg text-white leading-snug">
              {challenge.prompt}
            </div>
            {challenge.hint && (
              <div className="text-xs text-slate-300">
                Hint: <span className="text-amber-300 font-semibold">{challenge.hint}</span>
              </div>
            )}
          </div>

          {errorText && (
            <div className="px-3 py-2 rounded-xl bg-rose-950/70 border border-rose-500/70 text-rose-200 text-xs font-bold text-center">
              {errorText}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              ref={inputRef}
              type="text"
              value={answer}
              onChange={e => setAnswer(e.target.value)}
              placeholder={isMath ? 'Type the number answer...' : 'Type your English answer...'}
              maxLength={64}
              autoComplete="off"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border-2 border-slate-700 focus:border-amber-400 outline-none text-white font-display text-base font-bold text-center"
            />
            <button
              type="submit"
              disabled={!answer.trim() || submitting || secondsLeft <= 0}
              className="arcade-btn w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 border-2 border-slate-950 text-slate-950 font-display font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{submitting ? 'Checking...' : 'Confirm Answer'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
