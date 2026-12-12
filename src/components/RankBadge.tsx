import React from 'react';
import { isStaffRank, type UserRank } from '../types/game';

export const RANK_STYLE_MAP: Record<
  UserRank,
  { label: string; badgeClass: string; textClass: string; glowClass: string }
> = {
  owner: {
    label: 'OWNER',
    badgeClass:
      'bg-gradient-to-r from-amber-500/35 via-yellow-500/25 to-rose-500/35 border-amber-300/80 text-amber-100',
    textClass: 'text-amber-300',
    glowClass: 'shadow-[0_0_8px_rgba(251,191,36,0.35)]',
  },
  developer: {
    label: 'DEV',
    badgeClass:
      'bg-gradient-to-r from-violet-500/35 via-indigo-500/25 to-cyan-500/35 border-cyan-300/75 text-cyan-100',
    textClass: 'text-cyan-300',
    glowClass: 'shadow-[0_0_8px_rgba(34,211,238,0.3)]',
  },
  admin: {
    label: 'ADMIN',
    badgeClass: 'bg-gradient-to-r from-rose-600/35 to-red-500/30 border-rose-400/75 text-rose-100',
    textClass: 'text-rose-300',
    glowClass: 'shadow-[0_0_7px_rgba(244,63,94,0.28)]',
  },
  'co-admin': {
    label: 'CO-ADMIN',
    badgeClass: 'bg-gradient-to-r from-orange-500/35 to-amber-600/30 border-orange-400/70 text-orange-100',
    textClass: 'text-orange-300',
    glowClass: '',
  },
  moderator: {
    label: 'MOD',
    badgeClass: 'bg-gradient-to-r from-sky-500/30 to-blue-600/30 border-sky-400/70 text-sky-100',
    textClass: 'text-sky-300',
    glowClass: '',
  },
  helper: {
    label: 'HELPER',
    badgeClass: 'bg-gradient-to-r from-emerald-500/30 to-teal-600/30 border-emerald-400/70 text-emerald-100',
    textClass: 'text-emerald-300',
    glowClass: '',
  },
  donator: {
    label: 'DONATOR',
    badgeClass: 'bg-gradient-to-r from-pink-500/30 to-fuchsia-600/30 border-pink-400/70 text-pink-100',
    textClass: 'text-pink-300',
    glowClass: '',
  },
  'vip+': {
    label: 'VIP+',
    badgeClass: 'bg-gradient-to-r from-amber-400/35 to-yellow-300/30 border-yellow-300/80 text-yellow-100',
    textClass: 'text-yellow-300',
    glowClass: 'shadow-[0_0_6px_rgba(253,224,71,0.25)]',
  },
  vip: {
    label: 'VIP',
    badgeClass: 'bg-gradient-to-r from-amber-500/25 to-orange-400/25 border-amber-400/60 text-amber-200',
    textClass: 'text-amber-300',
    glowClass: '',
  },
  player: {
    label: 'PLAYER',
    badgeClass: 'bg-slate-800/80 border-teal-400/40 text-teal-200',
    textClass: 'text-teal-200',
    glowClass: '',
  },
};

export function RankBadgeIcon({
  rank,
  size = 11,
}: {
  rank: UserRank;
  size?: number;
}) {
  switch (rank) {
    case 'owner':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
          <path
            d="M2 12L1.2 4.5L5.2 7.5L8 3L10.8 7.5L14.8 4.5L14 12H2Z"
            fill="#FBBF24"
            stroke="#FEF08A"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <rect x="2" y="12.5" width="12" height="2" rx="0.8" fill="#F59E0B" />
          <circle cx="8" cy="8.8" r="1.3" fill="#FB7185" />
        </svg>
      );
    case 'developer':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
          <rect x="1.5" y="2" width="13" height="12" rx="3" fill="#1E1B4B" stroke="#22D3EE" strokeWidth="1.3" />
          <path d="M5.5 5.5L3.3 8L5.5 10.5M10.5 5.5L12.7 8L10.5 10.5M8.8 5L7.2 11" stroke="#A78BFA" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'admin':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M8 1.5L13.5 3.6V7.7C13.5 11.1 11.2 13.7 8 14.7C4.8 13.7 2.5 11.1 2.5 7.7V3.6L8 1.5Z" fill="#E11D48" stroke="#FDA4AF" strokeWidth="1.2" />
          <path d="M8 4.4L8.9 6.4L11 6.7L9.4 8.2L9.8 10.3L8 9.2L6.2 10.3L6.6 8.2L5 6.7L7.1 6.4L8 4.4Z" fill="#FFF1F2" />
        </svg>
      );
    case 'co-admin':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M8 1.5L13.5 4V8C13.5 11.2 11.1 13.8 8 14.7C4.9 13.8 2.5 11.2 2.5 8V4L8 1.5Z" fill="#EA580C" stroke="#FED7AA" strokeWidth="1.2" />
          <path d="M5.2 6.4L8 4.6L10.8 6.4M5.2 9.4L8 7.6L10.8 9.4" stroke="#FFF7ED" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'moderator':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M8 1.5L13.3 3.7V7.8C13.3 11 11 13.6 8 14.6C5 13.6 2.7 11 2.7 7.8V3.7L8 1.5Z" fill="#0284C7" stroke="#BAE6FD" strokeWidth="1.2" />
          <path d="M5.4 8.1L7.2 9.9L10.8 6.2" stroke="#F0F9FF" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'helper':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
          <circle cx="8" cy="8" r="6.3" fill="#059669" stroke="#A7F3D0" strokeWidth="1.2" />
          <path d="M8 4.6V11.4M4.6 8H11.4" stroke="#ECFDF5" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'donator':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M4.5 2.5H11.5L14.3 6.2L8 14L1.7 6.2L4.5 2.5Z" fill="#DB2777" stroke="#FBCFE8" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M5.2 6.2L8 11.4L10.8 6.2H5.2Z" fill="#F9A8D4" />
        </svg>
      );
    case 'vip+':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M6.8 2L8.2 5L11.5 5.4L9 7.6L9.7 10.9L6.8 9.2L3.9 10.9L4.6 7.6L2.1 5.4L5.4 5L6.8 2Z" fill="#FACC15" stroke="#FEF9C3" strokeWidth="1" strokeLinejoin="round" />
          <path d="M12.5 9.5V14.2M10.2 11.8H14.8" stroke="#FDE047" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'vip':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M8 1.8L9.8 5.6L14 6.2L10.9 9.1L11.7 13.3L8 11.2L4.3 13.3L5.1 9.1L2 6.2L6.2 5.6L8 1.8Z" fill="#F59E0B" stroke="#FEF08A" strokeWidth="1.1" strokeLinejoin="round" />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
          <circle cx="8" cy="8" r="6" fill="#0F766E" stroke="#5EEAD4" strokeWidth="1.2" />
          <path d="M6 5.4L11 8L6 10.6V5.4Z" fill="#CCFBF1" />
        </svg>
      );
  }
}

export function StaffRankBadge({
  rank,
  compact = false,
  showPlayer = true,
}: {
  rank?: UserRank | string | null;
  compact?: boolean;
  showPlayer?: boolean;
}) {
  const normalized = (String(rank || 'player').toLowerCase() as UserRank) || 'player';
  if (normalized === 'player' && !showPlayer) return null;
  const info = RANK_STYLE_MAP[normalized] || RANK_STYLE_MAP.player;
  const isPlayer = normalized === 'player';
  return (
    <span
      title={`${info.label} Rank`}
      className={`inline-flex items-center gap-1 rounded border font-black uppercase tracking-wider leading-none shrink-0 ${
        compact
          ? isPlayer
            ? 'px-1 py-0.5 text-[7.5px]'
            : 'px-1.5 py-0.5 text-[8px]'
          : 'px-1.5 py-0.5 text-[9px]'
      } ${info.badgeClass} ${info.glowClass}`}
    >
      <RankBadgeIcon rank={normalized} size={compact ? 10 : 12} />
      {!(compact && isPlayer) && <span>{info.label}</span>}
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
