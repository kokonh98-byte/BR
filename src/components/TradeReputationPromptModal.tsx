import { useState } from 'react';
import { AlertTriangle, ShieldCheck, X } from 'lucide-react';
import type { TradeReputationPromptPayload } from '../types/game';
import { sound } from '../utils/sound';
import { SkinThumb } from './CharacterPreview';
import { StaffRankBadge } from './RankBadge';
import { useSpringClose } from '../hooks/useSpringClose';

interface TradeReputationPromptModalProps {
  prompt: TradeReputationPromptPayload;
  submitting?: boolean;
  errorText?: string;
  onSubmitVote: (promptId: string, vote: 'trust' | 'scam', reason: string) => void;
  onDismiss: () => void;
}

export function TradeReputationPromptModal({
  prompt,
  submitting = false,
  errorText,
  onSubmitVote,
  onDismiss,
}: TradeReputationPromptModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onDismiss);
  const [reason, setReason] = useState('');

  return (
    <div
      className={`fixed inset-0 z-[80] bg-slate-950/75 flex items-center justify-center p-4 ${backdropClass}`}
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-md rounded-2xl bg-slate-900 border-[3px] border-amber-400 shadow-2xl overflow-hidden text-white ${panelClass}`}
        onClick={e => e.stopPropagation()}
      >
        <div className="px-5 py-3 bg-gradient-to-r from-slate-800 to-slate-900 border-b border-slate-700 flex items-center justify-between">
          <div className="font-display font-extrabold text-sm text-amber-300 uppercase tracking-wide flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Post-Trade Reputation Review</span>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.click();
              handleClose();
            }}
            aria-label="Close review prompt"
            className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/80 border border-slate-700">
            <SkinThumb skinId={prompt.partnerSkin} size={46} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-display font-extrabold text-base text-white truncate">
                  {prompt.partnerUsername}
                </span>
                <StaffRankBadge rank={prompt.partnerRank} compact />
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                You have exchanged <strong className="text-amber-300">{prompt.totalItemsTraded}</strong> items across{' '}
                <strong className="text-emerald-300">{prompt.totalTrades}</strong> trades with this player.
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            How was your trading experience with <strong className="text-white">{prompt.partnerUsername}</strong>? Your
            selection goes directly to the <strong className="text-amber-300">Admin Panel</strong> where staff inspect
            every trade between you two before awarding points. False scam reports may result in scam points on the
            reporter.
          </p>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Optional Note for Admins
            </label>
            <input
              type="text"
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="e.g. Fast fair trader, or explain what happened..."
              maxLength={140}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 outline-none text-xs text-white"
            />
          </div>

          {errorText && (
            <div className="px-3 py-2 rounded-xl bg-rose-950/70 border border-rose-500/70 text-rose-200 text-xs font-bold text-center">
              {errorText}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                sound.click();
                onSubmitVote(prompt.promptId, 'trust', reason.trim());
              }}
              className="arcade-btn py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 border-2 border-slate-950 text-slate-950 font-display font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Give Trust</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                sound.click();
                onSubmitVote(prompt.promptId, 'scam', reason.trim());
              }}
              className="arcade-btn py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 border-2 border-slate-950 text-white font-display font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Report Scam</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
