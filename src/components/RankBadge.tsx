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
  'co-admin': {
    label: 'CO-ADMIN',
    badgeClass: 'bg-orange-500/25 border-orange-400/50 text-orange-200',
    textClass: 'text-orange-300',
  },
  moderator: {
    label: 'MOD',
    badgeClass: 'bg-sky-500/25 border-sky-400/50 text-sky-200',
    textClass: 'text-sky-300',
  },
  helper: {
    label: 'HELPER',
    badgeClass: 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200',
    textClass: 'text-emerald-300',
  },
  donator: {
    label: 'DONATOR',
    badgeClass: 'bg-pink-500/25 border-pink-400/50 text-pink-200',
    textClass: 'text-pink-300',
  },
  'vip+': {
    label: 'VIP+',
    badgeClass: 'bg-gradient-to-r from-amber-400/30 to-yellow-300/25 border-yellow-300/60 text-yellow-200',
    textClass: 'text-yellow-300',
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
