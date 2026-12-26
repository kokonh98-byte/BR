import type { UserProfile } from '../types/game';

export interface TitleBadgeDef {
  id: string;
  label: string;
  emoji: string;
  desc: string;
  badgeClass: string;
  isUnlocked: (u: Partial<UserProfile>) => boolean;
}

export interface VictoryAnimDef {
  id: string;
  name: string;
  emoji: string;
  taunt: string;
  desc: string;
  colors: string[];
  badgeClass: string;
  isUnlocked: (u: Partial<UserProfile>) => boolean;
}

export const TITLE_BADGES: TitleBadgeDef[] = [
  {
    id: 'rookie',
    label: 'Fresh Runner',
    emoji: '🏃',
    desc: 'Starter title for all players',
    badgeClass: 'bg-slate-700/90 border-slate-500/70 text-slate-100',
    isUnlocked: () => true,
  },
  {
    id: 'sprinter',
    label: 'Speed Demon',
    emoji: '⚡',
    desc: 'Reach 500m best score',
    badgeClass: 'bg-cyan-500/20 border-cyan-400/70 text-cyan-200',
    isUnlocked: u => (u.best || 0) >= 500,
  },
  {
    id: 'boxmaster',
    label: 'Crate Hopper',
    emoji: '📦',
    desc: 'Land 25+ boxjumps',
    badgeClass: 'bg-amber-500/20 border-amber-400/70 text-amber-200',
    isUnlocked: u => (u.boxjumps || 0) >= 25,
  },
  {
    id: 'champion',
    label: 'Race Champion',
    emoji: '🏆',
    desc: 'Win 3+ multiplayer rounds',
    badgeClass: 'bg-yellow-500/25 border-yellow-300 text-yellow-200',
    isUnlocked: u => (u.roundsWon || 0) >= 3,
  },
  {
    id: 'highroller',
    label: 'High Roller',
    emoji: '🪙',
    desc: 'Hold 1,000+ Gold Coins',
    badgeClass: 'bg-orange-500/20 border-orange-400 text-orange-200',
    isUnlocked: u => (u.gold || 0) >= 1000 || (u.totalEarnings || 0) >= 2500,
  },
  {
    id: 'diamond',
    label: 'Gem Hunter',
    emoji: '💎',
    desc: 'Collect 25+ Blue Trade Coins',
    badgeClass: 'bg-sky-500/25 border-sky-300 text-sky-200',
    isUnlocked: u => (u.blue || 0) >= 25,
  },
  {
    id: 'streak',
    label: 'Streak Master',
    emoji: '🔥',
    desc: 'Reach a 3-day login streak',
    badgeClass: 'bg-rose-500/25 border-rose-400 text-rose-200',
    isUnlocked: u => (u.loginStreak || 0) >= 3,
  },
  {
    id: 'trader',
    label: 'Market Shark',
    emoji: '🤝',
    desc: 'Earn 2+ Trust Points',
    badgeClass: 'bg-emerald-500/25 border-emerald-400 text-emerald-200',
    isUnlocked: u => (u.trustPoints || 0) >= 2,
  },
  {
    id: 'veteran',
    label: 'Veteran',
    emoji: '🎖️',
    desc: 'Reach Level 5+',
    badgeClass: 'bg-indigo-500/25 border-indigo-400 text-indigo-200',
    isUnlocked: u => (u.level || 1) >= 5,
  },
  {
    id: 'legend',
    label: 'Ball Run Legend',
    emoji: '👑',
    desc: 'Reach Level 15+ or 2,000m best',
    badgeClass: 'bg-gradient-to-r from-amber-500/35 to-fuchsia-500/35 border-amber-300 text-amber-100',
    isUnlocked: u => (u.level || 1) >= 15 || (u.best || 0) >= 2000,
  },
];

export const VICTORY_ANIMS: VictoryAnimDef[] = [
  {
    id: 'confetti_crown',
    name: 'Confetti Crown',
    emoji: '👑',
    taunt: 'Too easy! Crown secured!',
    desc: 'Classic gold & rainbow confetti shower',
    colors: ['#fbbf24', '#38bdf8', '#34d399', '#f472b6', '#ffffff'],
    badgeClass: 'from-amber-400 to-yellow-600 text-slate-950',
    isUnlocked: () => true,
  },
  {
    id: 'lightning_flex',
    name: 'Thunder Flex',
    emoji: '⚡',
    taunt: 'Blinked and you missed me!',
    desc: 'High-voltage cyan & white spark burst',
    colors: ['#22d3ee', '#38bdf8', '#e0f2fe', '#818cf8'],
    badgeClass: 'from-cyan-400 to-blue-600 text-slate-950',
    isUnlocked: u => (u.best || 0) >= 250 || (u.gamesPlayed || 0) >= 3,
  },
  {
    id: 'coin_shower',
    name: 'Golden Shower',
    emoji: '🪙',
    taunt: 'Stacking W’s and coins!',
    desc: 'Cascading metallic gold coins & sparkles',
    colors: ['#facc15', '#f59e0b', '#fef08a', '#fb923c'],
    badgeClass: 'from-amber-300 to-orange-500 text-slate-950',
    isUnlocked: u => (u.gold || 0) >= 500 || (u.totalEarnings || 0) >= 800,
  },
  {
    id: 'rocket_launch',
    name: 'Hyper Launch',
    emoji: '🚀',
    taunt: 'See ya at the finish line!',
    desc: 'Blazing rocket embers & flame streaks',
    colors: ['#fb7185', '#f97316', '#facc15', '#fde68a'],
    badgeClass: 'from-orange-500 to-rose-600 text-white',
    isUnlocked: u => (u.roundsWon || 0) >= 1,
  },
  {
    id: 'neon_wave',
    name: 'Neon Pulse',
    emoji: '💜',
    taunt: 'GG — pure flow state!',
    desc: 'Electric magenta & violet energy burst',
    colors: ['#e879f9', '#a855f7', '#38bdf8', '#2dd4bf'],
    badgeClass: 'from-fuchsia-500 to-purple-600 text-white',
    isUnlocked: u => (u.level || 1) >= 3,
  },
  {
    id: 'firework_king',
    name: 'Firework King',
    emoji: '🎆',
    taunt: 'Bow down to the champion!',
    desc: 'Multi-color stadium firework finale',
    colors: ['#fbbf24', '#f43f5e', '#34d399', '#60a5fa', '#c084fc'],
    badgeClass: 'from-rose-500 via-amber-400 to-emerald-400 text-slate-950',
    isUnlocked: u => (u.roundsWon || 0) >= 5 || (u.level || 1) >= 10,
  },
];

export function getTitleBadgeDef(titleId?: string): TitleBadgeDef {
  if (!titleId) return TITLE_BADGES[0];
  return TITLE_BADGES.find(t => t.id === titleId) || TITLE_BADGES[0];
}

export function getVictoryAnimDef(animId?: string): VictoryAnimDef {
  if (!animId) return VICTORY_ANIMS[0];
  return VICTORY_ANIMS.find(v => v.id === animId) || VICTORY_ANIMS[0];
}

export function getItemTrailColors(name = '', rarity = '', category = ''): string[] {
  const s = `${name} ${rarity} ${category}`.toLowerCase();
  if (/fire|flame|ember|inferno|magma|blaze|lava|blood/.test(s)) return ['#ef4444', '#f97316', '#facc15', '#fde68a'];
  if (/ice|frost|snow|xmas|freeze|crystal|diamond|cyan|neon/.test(s)) return ['#22d3ee', '#38bdf8', '#e0f2fe', '#67e8f9'];
  if (/gold|royal|crown|king|rich|amber|solar|sun/.test(s)) return ['#facc15', '#f59e0b', '#fef08a', '#ffffff'];
  if (/rainbow|cosmic|galaxy|ultra|mythic|prism/.test(s)) return ['#f472b6', '#a855f7', '#38bdf8', '#34d399', '#facc15'];
  if (/toxic|slime|emerald|lime|forest|nature|green/.test(s)) return ['#34d399', '#10b981', '#a3e635', '#d9f99d'];
  if (/purple|violet|shadow|dark|void|obsidian|ghost|event/.test(s)) return ['#c084fc', '#9333ea', '#e879f9', '#818cf8'];
  if (/rare/.test(s)) return ['#38bdf8', '#818cf8', '#c084fc'];
  if (/epic|prem/.test(s)) return ['#f472b6', '#c084fc', '#facc15'];
  return ['#38bdf8', '#facc15', '#34d399', '#ffffff'];
}
