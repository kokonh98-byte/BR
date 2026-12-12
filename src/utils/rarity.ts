import type { CanonicalRarity } from '../types/game';

export const RARITY_LIST: readonly CanonicalRarity[] = [
  'normal',
  'premium',
  'rare',
  'event',
  'ultra',
  'cash',
] as const;

export function normalizeRarity(rarity?: string | null): CanonicalRarity {
  const r = String(rarity || '').trim().toLowerCase();
  if (r === 'normal' || r === 'starter' || r === 'common') return 'normal';
  if (r === 'premium') return 'premium';
  if (r === 'rare') return 'rare';
  if (r === 'event' || r === 'epic') return 'event';
  if (r === 'ultra' || r === 'legendary') return 'ultra';
  if (r === 'cash') return 'cash';
  return 'normal';
}

export interface RarityMeta {
  tier: CanonicalRarity;
  label: string;
  borderClass: string;
  badgeClass: string;
  bgClass: string;
  textClass: string;
  glowClass: string;
  shineClass: string;
  cardFrameClass: string;
}

const RARITY_META_MAP: Record<CanonicalRarity, RarityMeta> = {
  normal: {
    tier: 'normal',
    label: 'Normal',
    borderClass: 'border-slate-400/80',
    badgeClass: 'bg-slate-600/90 text-slate-100 border-slate-300/60',
    bgClass: 'bg-slate-800/75',
    textClass: 'text-slate-300',
    glowClass: 'shadow-[0_0_12px_rgba(148,163,184,0.22)]',
    shineClass: 'rarity-shine rarity-shine-normal',
    cardFrameClass: 'rounded-2xl border-2 border-slate-400/80 shadow-[0_0_12px_rgba(148,163,184,0.22)] rarity-shine rarity-shine-normal',
  },
  premium: {
    tier: 'premium',
    label: 'Premium',
    borderClass: 'border-yellow-400',
    badgeClass: 'bg-yellow-500 text-slate-950 border-yellow-200',
    bgClass: 'bg-yellow-950/35',
    textClass: 'text-yellow-300',
    glowClass: 'shadow-[0_0_16px_rgba(250,204,21,0.34)]',
    shineClass: 'rarity-shine rarity-shine-premium',
    cardFrameClass: 'rounded-2xl border-2 border-yellow-400 shadow-[0_0_16px_rgba(250,204,21,0.34)] rarity-shine rarity-shine-premium',
  },
  rare: {
    tier: 'rare',
    label: 'Rare',
    borderClass: 'border-emerald-400',
    badgeClass: 'bg-emerald-500 text-slate-950 border-emerald-200',
    bgClass: 'bg-emerald-950/35',
    textClass: 'text-emerald-300',
    glowClass: 'shadow-[0_0_16px_rgba(52,211,153,0.34)]',
    shineClass: 'rarity-shine rarity-shine-rare',
    cardFrameClass: 'rounded-2xl border-2 border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.34)] rarity-shine rarity-shine-rare',
  },
  event: {
    tier: 'event',
    label: 'Event',
    borderClass: 'border-orange-400',
    badgeClass: 'bg-orange-500 text-slate-950 border-orange-200',
    bgClass: 'bg-orange-950/35',
    textClass: 'text-orange-300',
    glowClass: 'shadow-[0_0_16px_rgba(251,146,60,0.36)]',
    shineClass: 'rarity-shine rarity-shine-event',
    cardFrameClass: 'rounded-2xl border-2 border-orange-400 shadow-[0_0_16px_rgba(251,146,60,0.36)] rarity-shine rarity-shine-event',
  },
  ultra: {
    tier: 'ultra',
    label: 'Ultra',
    borderClass: 'border-red-500',
    badgeClass: 'bg-red-500 text-white border-red-200',
    bgClass: 'bg-red-950/35',
    textClass: 'text-red-300',
    glowClass: 'shadow-[0_0_18px_rgba(239,68,68,0.42)]',
    shineClass: 'rarity-shine rarity-shine-ultra',
    cardFrameClass: 'rounded-2xl border-2 border-red-500 shadow-[0_0_18px_rgba(239,68,68,0.42)] rarity-shine rarity-shine-ultra',
  },
  cash: {
    tier: 'cash',
    label: 'Cash',
    borderClass: 'border-sky-400',
    badgeClass: 'bg-sky-400 text-slate-950 border-sky-100',
    bgClass: 'bg-sky-950/35',
    textClass: 'text-sky-300',
    glowClass: 'shadow-[0_0_18px_rgba(56,189,248,0.45)]',
    shineClass: 'rarity-shine rarity-shine-cash',
    cardFrameClass: 'rounded-2xl border-2 border-sky-400 shadow-[0_0_18px_rgba(56,189,248,0.45)] rarity-shine rarity-shine-cash',
  },
};

export function getRarityMeta(rarity?: string | null): RarityMeta {
  return RARITY_META_MAP[normalizeRarity(rarity)];
}
