import React from 'react';
import { isStaffRank, type UserRank } from '../types/game';

export const RANK_STYLE_MAP: Record<
  UserRank,
  { label: string; badgeClass: string; textClass: string }
> = {
  owner: {
    label: 'OWNER',
    badgeClass:
      'bg-gradient-to-r from-amber-500/30 to-rose-500/30 border-amber-400/60 text-amber-200',
    textClass: 'text-amber-300',
  },
  developer: {
    label: 'DEV',
    badgeClass:
      'bg-gradient-to-r from-violet-500/30 to-cyan-500/30 border-cyan-400/60 text-cyan-200',
    textClass: 'text-cyan-300',
  },
  admin: {
    label: 'ADMIN',
    badgeClass: 'bg-rose-500/25 border-rose-400/50 text-rose-200',
    textClass: 'text-rose-300',
  },
  vip: {
    label: 'VIP',
    badgeClass: 'bg-amber-500/20 border-amber-400/40 text-amber-300',
    textClass: 'text-amber-300',
  },
  player: {
    label: 'PLAYER',
    badgeClass: 'bg-white/10 border-white/15 text-slate-300',
    textClass: 'text-white',
  },
};

export function StaffRankBadge({
  rank,
  compact = false,
}: {
  rank?: UserRank | string | null;
  compact?: boolean;
}) {
  const normalized = (String(rank || 'player').toLowerCase() as UserRank) || 'player';
  if (normalized === 'player') return null;
  const info = RANK_STYLE_MAP[normalized] || RANK_STYLE_MAP.player;
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded border font-black uppercase tracking-wider leading-none ${
        compact ? 'text-[8px]' : 'text-[9px]'
      } ${info.badgeClass}`}
    >
      {info.label}
    </span>
  );
}

export function formatPlayerId(playerId?: number | null): string {
  return typeof playerId === 'number' && playerId > 0 ? `#${playerId}` : '#—';
}

export function copyPlayerIdToClipboard(
  playerId?: number | null,
  username?: string,
  onToast?: (message: string) => void,
) {
  const idText =
    typeof playerId === 'number' && playerId > 0
      ? String(playerId)
      : String(username || '');
  if (!idText) return;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(idText).catch(() => {});
  }
  const label =
    typeof playerId === 'number' && playerId > 0
      ? `Copied ID #${playerId}${username ? ` (${username})` : ''}`
      : `Copied username "${username}"`;
  onToast?.(label);
}

export function isRankStaff(rank?: UserRank | string | null): boolean {
  return isStaffRank(rank);
}
