import type {
  AchievementDef,
  BgDef,
  CatalogSyncPayload,
  CustomAvatarFrameDef,
  CustomCatalogEntry,
  ItemDef,
  ItemOffsetConfig,
  MissionDef,
  MysteryPackCategory,
  MysteryPackDef,
  MysteryPackPoolConfig,
  OutfitCategory,
  PowerUpKey,
  PrankEffectId,
  SkinDef,
  TradeItemRef,
  UserProfile,
  WheelSegmentDef,
} from '../types/game';
const BASE_URL = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');

function resolveAssetUrl(path: string): string {
  if (!path) return '';
  if (/^(https?:\/\/|data:|blob:)/i.test(path)) return path;
  if (path.startsWith('/src/')) {
    const clean = path.replace(/^\/src\//, '');
    return `${BASE_URL}${clean}`;
  }
  return `${BASE_URL}${path.replace(/^\/+/, '')}`;
}


export const MYSTERY_PACK_IMAGE_URL = resolveAssetUrl(
  '/src/assets/images/mystery_pack_crate_1797186941492.jpg',
);

export const SKINS: SkinDef[] = [
  {
    id: 'sky',
    name: 'Sky Blue',
    price: 0,
    currency: 'gold',
    rarity: 'starter',
    kind: 'cube_png',
    color: '#003cff',
    imageUrl: '/assets/aistudio/sky_fcdaaef6.png',
  },
  {
    id: 'lime',
    name: 'Lime Cube',
    price: 0,
    currency: 'gold',
    rarity: 'starter',
    kind: 'cube_png',
    color: '#00dd00',
    imageUrl: '/assets/aistudio/lime_23cb0a2d.png',
  },
  {
    id: 'classic',
    name: 'Classic Gold',
    price: 0,
    currency: 'gold',
    rarity: 'starter',
    kind: 'cube_png',
    color: '#e6de00',
    imageUrl: '/assets/aistudio/classic_892fac5d.png',
  },
  {
    id: 'ember',
    name: 'Ember Red',
    price: 0,
    currency: 'gold',
    rarity: 'starter',
    kind: 'cube_png',
    color: '#e50000',
    imageUrl: '/assets/aistudio/ember_8718e62e.png',
  },
  {
    id: 'snow',
    name: 'Snow White',
    price: 0,
    currency: 'gold',
    rarity: 'starter',
    kind: 'cube_png',
    color: '#eeeeee',
    imageUrl: '/assets/aistudio/snow_605c25ca.png',
  },
  {
    id: 'xmas18skin',
    name: 'Xmas Frost',
    price: 12,
    currency: 'blue',
    rarity: 'epic',
    kind: 'cube_png',
    color: '#4de8f4',
    imageUrl: '/assets/aistudio/xmas18skin_0f198184.png',
    bonus: '+10% XP',
  },
  {
    id: 'black',
    name: 'Obsidian',
    price: 60,
    currency: 'gold',
    rarity: 'common',
    kind: 'cube_custom',
    color: '#1b1d24',
    accent: '#4a4e5a',
  },
  {
    id: 'white',
    name: 'Pearl',
    price: 60,
    currency: 'gold',
    rarity: 'common',
    kind: 'cube_custom',
    color: '#f8fafc',
    accent: '#cbd5e1',
  },
  {
    id: 'hardcore',
    name: 'Hardcore',
    price: 80,
    currency: 'gold',
    rarity: 'common',
    kind: 'cube_custom',
    color: '#222222',
    accent: '#ff3b30',
    bonus: '+5% XP per run',
  },
  {
    id: 'lol',
    name: 'LOL',
    price: 120,
    currency: 'gold',
    rarity: 'rare',
    kind: 'cube_custom',
    color: '#ffe066',
    accent: '#111111',
    bonus: '+5% Coins',
  },
  {
    id: 'gold',
    name: 'Golden Skin',
    price: 20,
    currency: 'blue',
    rarity: 'legendary',
    kind: 'cube_custom',
    color: '#ffd700',
    accent: '#fff3a1',
    bonus: '+15% Gold Coins',
  },
  {
    id: 'diamond',
    name: 'Diamond',
    price: 15,
    currency: 'blue',
    rarity: 'epic',
    kind: 'cube_custom',
    color: '#38bdf8',
    accent: '#e0f2fe',
    bonus: '+10% Score XP',
  },
  {
    id: 'runner',
    name: 'Flame Runner',
    price: 160,
    currency: 'gold',
    rarity: 'rare',
    kind: 'cube_custom',
    color: '#f97316',
    accent: '#fde047',
    bonus: '+5% Base Speed',
  },
  {
    id: 'pumpkin',
    name: 'Pumpkin',
    price: 110,
    currency: 'gold',
    rarity: 'rare',
    kind: 'cube_custom',
    color: '#ea580c',
    accent: '#16a34a',
  },
  {
    id: 'radioactive',
    name: 'Radioactive',
    price: 220,
    currency: 'gold',
    rarity: 'epic',
    kind: 'cube_custom',
    color: '#84cc16',
    accent: '#18181b',
  },
  {
    id: 'rainbow',
    name: 'Rainbow',
    price: 25,
    currency: 'blue',
    rarity: 'legendary',
    kind: 'cube_custom',
    color: '#ec4899',
    accent: '#22d3ee',
    bonus: '+10% All Gains',
  },
  {
    id: 'ghost',
    name: 'Ghost',
    price: 260,
    currency: 'gold',
    rarity: 'epic',
    kind: 'cube_custom',
    color: '#e2e8f0',
    accent: '#94a3b8',
  },
  {
    id: 'infinity',
    name: 'Infinity',
    price: 35,
    currency: 'blue',
    rarity: 'legendary',
    kind: 'cube_custom',
    color: '#4f46e5',
    accent: '#c084fc',
    bonus: '+15% XP & Coins',
  },
  {
    id: 'stick_white',
    name: 'Stickman Classic',
    price: 0,
    currency: 'gold',
    rarity: 'starter',
    kind: 'stickman',
    color: '#ffffff',
    accent: '#1e293b',
    bonus: 'Nimble runner',
  },
  {
    id: 'stick_red',
    name: 'Stickman Red',
    price: 90,
    currency: 'gold',
    rarity: 'common',
    kind: 'stickman',
    color: '#ef4444',
    accent: '#7f1d1d',
  },
  {
    id: 'stick_blue',
    name: 'Stickman Blue',
    price: 90,
    currency: 'gold',
    rarity: 'common',
    kind: 'stickman',
    color: '#3b82f6',
    accent: '#1e3a8a',
  },
  {
    id: 'stick_green',
    name: 'Stickman Green',
    price: 90,
    currency: 'gold',
    rarity: 'common',
    kind: 'stickman',
    color: '#22c55e',
    accent: '#14532d',
  },
  {
    id: 'stick_orange',
    name: 'Stickman Orange',
    price: 90,
    currency: 'gold',
    rarity: 'common',
    kind: 'stickman',
    color: '#f97316',
    accent: '#7c2d12',
  },
  {
    id: 'stick_pink',
    name: 'Stickman Pink',
    price: 90,
    currency: 'gold',
    rarity: 'common',
    kind: 'stickman',
    color: '#ec4899',
    accent: '#831843',
  },
  {
    id: 'stick_purple',
    name: 'Stickman Purple',
    price: 100,
    currency: 'gold',
    rarity: 'common',
    kind: 'stickman',
    color: '#a855f7',
    accent: '#581c87',
  },
  {
    id: 'stick_black',
    name: 'Stickman Shadow',
    price: 10,
    currency: 'blue',
    rarity: 'rare',
    kind: 'stickman',
    color: '#1e293b',
    accent: '#000000',
  },
];

export const ITEMS: Record<OutfitCategory, ItemDef[]> = {
  head: [],
  eyes: [],
  mouth: [],
  neck: [],
  hands: [],
  shoes: [],
  wings: [],
};

export const BACKGROUNDS: BgDef[] = [
  {
    id: 'default',
    name: 'Sunny Day',
    price: 0,
    currency: 'gold',
    rarity: 'starter',
    skyTop: '#0b74de',
    skyBottom: '#62b8ff',
    sunColor: '#ffe047',
    mountainColor: '#6d8aa6',
    hillBack: '#4ba44a',
    hillFront: '#388e3c',
    trackColor: '#9e3f28',
  },
];

export const DOGS = [
  { id: 'none', name: 'No Companion', price: 0, currency: 'gold' as const, color: '#cbd5e1', accent: '#94a3b8', perk: 'Adopt a pup to run with you!' },
  { id: 'golden', name: 'Sunny Pup', price: 150, currency: 'gold' as const, color: '#eab308', accent: '#fef08a', perk: '+15% Coin Pickup Range' },
  { id: 'husky', name: 'Arctic Husky', price: 280, currency: 'gold' as const, color: '#94a3b8', accent: '#f8fafc', perk: '+25% Coin Pickup Range & +5% XP' },
  { id: 'cyber', name: 'Robo Hound', price: 18, currency: 'blue' as const, color: '#0ea5e9', accent: '#22d3ee', perk: '+40% Coin Pickup Range & +10% Gold' },
  { id: 'shadow', name: 'Shadow Wolf', price: 28, currency: 'blue' as const, color: '#1e293b', accent: '#a855f7', perk: '+50% Pickup Range & +15% XP' },
];

export const POWERUP_INFO: Record<
  PowerUpKey,
  { name: string; key: string; price: number; icon: string; color: string; desc: string }
> = {
  rocket: { name: 'Jet Rocket', key: 'B', price: 40, icon: '🚀', color: '#ef4444', desc: 'Fly invincibly above obstacles for 4s' },
  speed: { name: 'Nitro Sprint', key: 'N', price: 30, icon: '⚡', color: '#3b82f6', desc: '2x Score gain & turbo speed burst for 5s' },
  shield: { name: 'Bubble Shield', key: 'M', price: 35, icon: '🛡️', color: '#06b6d4', desc: 'Absorbs one obstacle collision safely' },
  dash: { name: 'Mega Dash', key: 'V', price: 45, icon: '💨', color: '#a855f7', desc: 'Smash through obstacles ahead for 3s' },
  magnet: { name: 'Coin Magnet', key: 'Q', price: 30, icon: '🧲', color: '#f97316', desc: 'Pulls all nearby coins automatically for 8s' },
  doubleCoins: { name: '2x Coins', key: 'E', price: 50, icon: '🏅', color: '#eab308', desc: 'Doubles every coin collected for 10s' },
};

// Escalating 7-day Daily Login Streak Rewards (repeats every week with progressive streak multiplier!)
export const STREAK_REWARDS = [
  { day: 1, gold: 60, blue: 1, packs: 0, spins: 0, xp: 40, bonusItem: false, label: '60 Gold + 1 Blue' },
  { day: 2, gold: 100, blue: 2, packs: 0, spins: 0, xp: 60, bonusItem: false, label: '100 Gold + 2 Blue' },
  { day: 3, gold: 180, blue: 3, packs: 0, spins: 1, xp: 90, bonusItem: false, label: '180 Gold + 3 Blue + 1 Spin' },
  { day: 4, gold: 240, blue: 3, packs: 0, spins: 1, xp: 120, bonusItem: false, label: '240 Gold + 3 Blue + 1 Spin' },
  { day: 5, gold: 320, blue: 4, packs: 0, spins: 1, xp: 160, bonusItem: true, label: '320 Gold + 4 Blue + 1 Spin + Random Item' },
  { day: 6, gold: 450, blue: 6, packs: 0, spins: 2, xp: 200, bonusItem: false, label: '450 Gold + 6 Blue + 2 Spins' },
  { day: 7, gold: 750, blue: 10, packs: 1, spins: 3, xp: 350, bonusItem: true, label: '750 Gold + 10 Blue + 1 Pack + 3 Spins + Premium Item' },
];

export interface StreakMilestoneDef {
  days: number;
  title: string;
  subtitle: string;
  gold: number;
  blue: number;
  packs: number;
  spins: number;
  xp: number;
  bonusItem: boolean;
  premiumItem: boolean;
  tier: 'bronze' | 'gold' | 'emerald' | 'cyan' | 'legendary';
}

export const STREAK_MILESTONES: StreakMilestoneDef[] = [
  {
    days: 3,
    title: '3-Day Starter Flame',
    subtitle: 'Momentum Bonus',
    gold: 150,
    blue: 3,
    packs: 0,
    spins: 1,
    xp: 150,
    bonusItem: false,
    premiumItem: false,
    tier: 'bronze',
  },
  {
    days: 7,
    title: '7-Day Champion Vault',
    subtitle: 'Weekly Loyalty Crown',
    gold: 750,
    blue: 10,
    packs: 1,
    spins: 3,
    xp: 350,
    bonusItem: true,
    premiumItem: false,
    tier: 'gold',
  },
  {
    days: 14,
    title: '14-Day Veteran Chest',
    subtitle: 'Two-Week Dedication',
    gold: 1500,
    blue: 25,
    packs: 2,
    spins: 5,
    xp: 750,
    bonusItem: true,
    premiumItem: true,
    tier: 'emerald',
  },
  {
    days: 21,
    title: '21-Day Mastery Cache',
    subtitle: 'Unstoppable Runner',
    gold: 2500,
    blue: 50,
    packs: 2,
    spins: 7,
    xp: 1200,
    bonusItem: true,
    premiumItem: true,
    tier: 'cyan',
  },
  {
    days: 30,
    title: '30-Day Legendary Vault',
    subtitle: 'Monthly Grand Master',
    gold: 5000,
    blue: 150,
    packs: 3,
    spins: 10,
    xp: 2500,
    bonusItem: true,
    premiumItem: true,
    tier: 'legendary',
  },
];

export function getStreakMultiplier(streak: number): number {
  const s = Math.max(1, Math.floor(streak || 1));
  if (s >= 30) return 2.0;
  if (s >= 22) return 1.75;
  if (s >= 15) return 1.5;
  if (s >= 8) return 1.25;
  return 1.0;
}

export function getStreakCycleInfo(streak: number): {
  cycleDay: number;
  weekNumber: number;
  multiplier: number;
} {
  const s = Math.max(1, Math.floor(streak || 1));
  return {
    cycleDay: ((s - 1) % 7) + 1,
    weekNumber: Math.floor((s - 1) / 7) + 1,
    multiplier: getStreakMultiplier(s),
  };
}

export const WHEEL_SEGMENTS: WheelSegmentDef[] = [
  { id: 'blue5', label: '5 Blue', weight: 22, color: '#0ea5e9', blue: 5, gold: 0, xp: 0 },
  { id: 'gold50', label: '50 Gold', weight: 20, color: '#f59e0b', blue: 0, gold: 50, xp: 0 },
  { id: 'xp100', label: '100 XP', weight: 14, color: '#22c55e', blue: 0, gold: 0, xp: 100 },
  { id: 'blue10', label: '10 Blue', weight: 10, color: '#2563eb', blue: 10, gold: 0, xp: 0 },
  { id: 'gold100', label: '100 Gold', weight: 10, color: '#ea580c', blue: 0, gold: 100, xp: 0 },
  { id: 'xp250', label: '250 XP', weight: 7, color: '#16a34a', blue: 0, gold: 0, xp: 250 },
  { id: 'item_rare', label: 'Mystery Pack', weight: 9, color: '#9333ea', blue: 0, gold: 0, xp: 50, randomItem: true, packId: 'mystery_pack_normal' },
  { id: 'gold250', label: '250 Gold', weight: 4, color: '#d97706', blue: 0, gold: 250, xp: 0 },
  { id: 'item_prem', label: 'Rare Skin!', weight: 4, color: '#ec4899', blue: 2, gold: 0, xp: 100, randomPremium: true },
];

export const MYSTERY_PACK_CATEGORIES: Array<{ id: MysteryPackCategory; label: string; color: string }> = [
  { id: 'normal', label: 'Normal', color: '#64748b' },
  { id: 'prem', label: 'Prem', color: '#0ea5e9' },
  { id: 'rare', label: 'Rare', color: '#9333ea' },
  { id: 'event', label: 'Event', color: '#f97316' },
  { id: 'ultra', label: 'Ultra', color: '#eab308' },
];

export const DEFAULT_MYSTERY_PACKS: MysteryPackDef[] = [
  {
    id: 'mystery_pack_normal',
    name: 'Normal Mystery Pack',
    category: 'normal',
    description: 'Standard crate packed with classic items, gold coins & a PowerUp.',
    price: 120,
    currency: 'gold',
    color: '#64748b',
    poolMode: 'all',
    entries: [],
    bonusGoldMin: 25,
    bonusGoldMax: 75,
    bonusBlueChance: 12,
    bonusBlueAmount: 1,
    bonusPowerup: true,
  },
  {
    id: 'mystery_pack_prem',
    name: 'Prem Mystery Pack',
    category: 'prem',
    description: 'Premium crate loaded with Blue-tier items, extra gems & PowerUps.',
    price: 8,
    currency: 'blue',
    color: '#0ea5e9',
    poolMode: 'all',
    entries: [],
    bonusGoldMin: 60,
    bonusGoldMax: 150,
    bonusBlueChance: 28,
    bonusBlueAmount: 2,
    bonusPowerup: true,
  },
  {
    id: 'mystery_pack_rare',
    name: 'Rare Mystery Pack',
    category: 'rare',
    description: 'High-rarity crate featuring Rare skins, accessories & bonus Blue Diamonds.',
    price: 14,
    currency: 'blue',
    color: '#9333ea',
    poolMode: 'all',
    entries: [],
    bonusGoldMin: 110,
    bonusGoldMax: 240,
    bonusBlueChance: 40,
    bonusBlueAmount: 3,
    bonusPowerup: true,
  },
  {
    id: 'mystery_pack_event',
    name: 'Event Mystery Pack',
    category: 'event',
    description: 'Limited Event crate with festive drops, bonus coins & gems.',
    price: 18,
    currency: 'blue',
    color: '#f97316',
    poolMode: 'all',
    entries: [],
    bonusGoldMin: 150,
    bonusGoldMax: 320,
    bonusBlueChance: 50,
    bonusBlueAmount: 4,
    bonusPowerup: true,
  },
  {
    id: 'mystery_pack_ultra',
    name: 'Ultra Mystery Pack',
    category: 'ultra',
    description: 'Ultra Vault crate containing elite Skins, Wings & massive jackpot bonuses.',
    price: 30,
    currency: 'blue',
    color: '#eab308',
    poolMode: 'all',
    entries: [],
    bonusGoldMin: 280,
    bonusGoldMax: 600,
    bonusBlueChance: 65,
    bonusBlueAmount: 6,
    bonusPowerup: true,
  },
];

export const DEFAULT_MYSTERY_PACK_POOL: MysteryPackPoolConfig = {
  mode: 'all',
  entries: [],
  bonusGoldMin: 0,
  bonusGoldMax: 0,
  bonusBlueChance: 0,
  bonusBlueAmount: 1,
  bonusPowerup: true,
};

export const BAR_DRINKS = [
  { id: 'beer', name: 'Cold Beer', desc: 'Golden, frothy, ice cold (+25 XP)', priceBlue: 1, xp: 25, icon: '🍺', sobersUp: false },
  { id: 'mojito', name: 'Mojito', desc: 'Lime, mint and crushed ice (+40 XP)', priceBlue: 2, xp: 40, icon: '🍹', sobersUp: false },
  { id: 'coffee', name: 'Hot Espresso', desc: 'Clears drunk sway & sobers you up immediately (+15 XP)', priceBlue: 1, xp: 15, icon: '☕', sobersUp: true },
];

export const OPEN_WORLD_EMOTES = ['👋', '😄', '🔥', '💎', '🏆', '⚡', '❤️', '😎'];

export const MISSIONS: MissionDef[] = [
  { id: 'm_run_3', title: 'Warm-up Runner (Play 3 runs)', target: 3, metric: 'runs', rewardGold: 80, rewardBlue: 1, rewardXp: 120 },
  { id: 'm_dist_1000', title: 'Marathoner (Run 1,000m total)', target: 1000, metric: 'distance', rewardGold: 150, rewardBlue: 2, rewardXp: 250 },
  { id: 'm_coins_30', title: 'Gold Rusher (Collect 30 coins)', target: 30, metric: 'coins', rewardGold: 120, rewardBlue: 1, rewardXp: 180 },
  { id: 'm_box_10', title: 'Crate Hopper (Land 10 Boxjumps)', target: 10, metric: 'boxjumps', rewardGold: 140, rewardBlue: 2, rewardXp: 220 },
  { id: 'm_mp_1', title: 'Rival Spirit (Finish 1 Multiplayer race)', target: 1, metric: 'mpRaces', rewardGold: 200, rewardBlue: 3, rewardXp: 300 },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'a1', name: 'First Steps', desc: 'Complete your first run', rewardGold: 30, rewardXp: 50, tier: 'bronze', icon: '👟', progress: u => ({ current: u.gamesPlayed, target: 1 }), check: u => u.gamesPlayed >= 1 },
  { id: 'a2', name: 'Getting Warmed Up', desc: 'Complete 5 runs', rewardGold: 60, rewardXp: 100, tier: 'bronze', icon: '🏃', progress: u => ({ current: u.gamesPlayed, target: 5 }), check: u => u.gamesPlayed >= 5 },
  { id: 'a3', name: 'Dedicated Runner', desc: 'Complete 20 runs', rewardGold: 150, rewardXp: 250, tier: 'silver', icon: '🏅', progress: u => ({ current: u.gamesPlayed, target: 20 }), check: u => u.gamesPlayed >= 20 },
  { id: 'a4', name: 'Track Veteran', desc: 'Complete 50 runs', rewardGold: 300, rewardXp: 500, tier: 'gold', icon: '🎖️', progress: u => ({ current: u.gamesPlayed, target: 50 }), check: u => u.gamesPlayed >= 50 },
  { id: 'a5', name: 'Sprinter', desc: 'Reach 150m in a single run', rewardGold: 40, rewardXp: 60, tier: 'bronze', icon: '⚡', progress: u => ({ current: u.best, target: 150 }), check: u => u.best >= 150 },
  { id: 'a6', name: 'Distance Dasher', desc: 'Reach 400m in a single run', rewardGold: 80, rewardXp: 120, tier: 'bronze', icon: '💨', progress: u => ({ current: u.best, target: 400 }), check: u => u.best >= 400 },
  { id: 'a7', name: 'Horizon Chaser', desc: 'Reach 800m in a single run', rewardGold: 150, rewardXp: 240, tier: 'silver', icon: '🌅', progress: u => ({ current: u.best, target: 800 }), check: u => u.best >= 800 },
  { id: 'a8', name: 'Velocity Master', desc: 'Reach 1,500m in a single run', rewardGold: 300, rewardXp: 400, tier: 'gold', icon: '🚀', progress: u => ({ current: u.best, target: 1500 }), check: u => u.best >= 1500 },
  { id: 'a9', name: 'Legend of the Track', desc: 'Reach 2,500m in a single run', rewardGold: 500, rewardXp: 800, tier: 'diamond', icon: '👑', progress: u => ({ current: u.best, target: 2500 }), check: u => u.best >= 2500 },
  { id: 'a10', name: 'Box Hopper', desc: 'Perform 5 Boxjumps', rewardGold: 40, rewardXp: 60, tier: 'bronze', icon: '📦', progress: u => ({ current: u.boxjumps, target: 5 }), check: u => u.boxjumps >= 5 },
  { id: 'a11', name: 'Crate King', desc: 'Perform 25 Boxjumps', rewardGold: 100, rewardXp: 150, tier: 'silver', icon: '🧱', progress: u => ({ current: u.boxjumps, target: 25 }), check: u => u.boxjumps >= 25 },
  { id: 'a12', name: 'Parkour Pro', desc: 'Perform 100 Boxjumps', rewardGold: 250, rewardXp: 350, tier: 'gold', icon: '🤸', progress: u => ({ current: u.boxjumps, target: 100 }), check: u => u.boxjumps >= 100 },
  { id: 'a13', name: 'Pocket Change', desc: 'Hold 200 Gold Coins', rewardGold: 30, rewardXp: 40, tier: 'bronze', icon: '🪙', progress: u => ({ current: u.gold, target: 200 }), check: u => u.gold >= 200 },
  { id: 'a14', name: 'Coin Collector', desc: 'Hold 1,000 Gold Coins', rewardGold: 100, rewardXp: 150, tier: 'silver', icon: '💰', progress: u => ({ current: u.gold, target: 1000 }), check: u => u.gold >= 1000 },
  { id: 'a15', name: 'High Roller', desc: 'Hold 5,000 Gold Coins', rewardGold: 250, rewardXp: 400, tier: 'diamond', icon: '🏦', progress: u => ({ current: u.gold, target: 5000 }), check: u => u.gold >= 5000 },
  { id: 'a16', name: 'Gem Hunter', desc: 'Hold 5 Blue Coins', rewardGold: 50, rewardXp: 80, tier: 'silver', icon: '💎', progress: u => ({ current: u.blue, target: 5 }), check: u => u.blue >= 5 },
  { id: 'a17', name: 'Sapphire Vault', desc: 'Hold 20 Blue Coins', rewardGold: 150, rewardXp: 220, tier: 'gold', icon: '💠', progress: u => ({ current: u.blue, target: 20 }), check: u => u.blue >= 20 },
  { id: 'a18', name: 'Rising Star', desc: 'Reach Level 3', rewardGold: 60, rewardXp: 100, tier: 'bronze', icon: '⭐', progress: u => ({ current: u.level, target: 3 }), check: u => u.level >= 3 },
  { id: 'a19', name: 'Seasoned Pro', desc: 'Reach Level 7', rewardGold: 150, rewardXp: 250, tier: 'silver', icon: '🌟', progress: u => ({ current: u.level, target: 7 }), check: u => u.level >= 7 },
  { id: 'a20', name: 'Elite Athlete', desc: 'Reach Level 15', rewardGold: 350, rewardXp: 500, tier: 'diamond', icon: '🏆', progress: u => ({ current: u.level, target: 15 }), check: u => u.level >= 15 },
  { id: 'a21', name: 'Fashionista', desc: 'Own 3 Outfit items', rewardGold: 60, rewardXp: 90, tier: 'bronze', icon: '🧢', progress: u => ({ current: countOwnedItems(u), target: 3 }), check: u => countOwnedItems(u) >= 3 },
  { id: 'a22', name: 'Wardrobe Collector', desc: 'Own 10 Outfit items', rewardGold: 160, rewardXp: 240, tier: 'silver', icon: '🕶️', progress: u => ({ current: countOwnedItems(u), target: 10 }), check: u => countOwnedItems(u) >= 10 },
  { id: 'a23', name: 'Style Icon', desc: 'Own 20 Outfit items', rewardGold: 320, rewardXp: 450, tier: 'diamond', icon: '✨', progress: u => ({ current: countOwnedItems(u), target: 20 }), check: u => countOwnedItems(u) >= 20 },
  { id: 'a24', name: 'Skin Enthusiast', desc: 'Own 5 Skins', rewardGold: 100, rewardXp: 140, tier: 'silver', icon: '🎨', progress: u => ({ current: u.ownedSkins.length, target: 5 }), check: u => u.ownedSkins.length >= 5 },
  { id: 'a25', name: 'Skin Vault', desc: 'Own 12 Skins', rewardGold: 250, rewardXp: 350, tier: 'gold', icon: '🎭', progress: u => ({ current: u.ownedSkins.length, target: 12 }), check: u => u.ownedSkins.length >= 12 },
  { id: 'a26', name: 'World Traveler', desc: 'Own 3 Backgrounds', rewardGold: 100, rewardXp: 150, tier: 'silver', icon: '🌍', progress: u => ({ current: u.ownedBgs.length, target: 3 }), check: u => u.ownedBgs.length >= 3 },
  { id: 'a27', name: 'Man’s Best Friend', desc: 'Adopt a Dog companion', rewardGold: 100, rewardXp: 150, tier: 'silver', icon: '🐶', progress: u => ({ current: u.dog.owned.length, target: 1 }), check: u => u.dog.owned.length > 0 },
  { id: 'a28', name: 'First Rival', desc: 'Win 1 Multiplayer round', rewardGold: 120, rewardXp: 200, tier: 'silver', icon: '⚔️', progress: u => ({ current: u.roundsWon, target: 1 }), check: u => u.roundsWon >= 1 },
  { id: 'a29', name: 'Multiplayer Champ', desc: 'Win 5 Multiplayer rounds', rewardGold: 280, rewardXp: 420, tier: 'gold', icon: '🥇', progress: u => ({ current: u.roundsWon, target: 5 }), check: u => u.roundsWon >= 5 },
  { id: 'a30', name: 'Ultra Marathon', desc: 'Run 5,000m total distance', rewardGold: 200, rewardXp: 300, tier: 'gold', icon: '🗺️', progress: u => ({ current: u.totalDistance, target: 5000 }), check: u => u.totalDistance >= 5000 },
  { id: 'a31', name: 'Streak Master', desc: 'Reach a 3-day login streak', rewardGold: 200, rewardXp: 300, tier: 'gold', icon: '🔥', progress: u => ({ current: u.loginStreak || 0, target: 3 }), check: u => (u.loginStreak || 0) >= 3 },
];

export function getAchievementBadgeMeta(ach: AchievementDef) {
  const tier =
    ach.tier ||
    (ach.rewardGold >= 300 ? 'diamond' : ach.rewardGold >= 180 ? 'gold' : ach.rewardGold >= 80 ? 'silver' : 'bronze');
  const styleMap = {
    bronze: {
      label: 'Bronze Badge',
      bgClass: 'from-amber-700/90 to-orange-950/90',
      borderClass: 'border-amber-600/80',
      badgeText: 'text-amber-300',
      glowClass: 'shadow-[0_0_12px_rgba(217,119,6,0.3)]',
    },
    silver: {
      label: 'Silver Badge',
      bgClass: 'from-slate-400/30 to-slate-800/90',
      borderClass: 'border-slate-300/80',
      badgeText: 'text-slate-100',
      glowClass: 'shadow-[0_0_14px_rgba(203,213,225,0.35)]',
    },
    gold: {
      label: 'Gold Badge',
      bgClass: 'from-amber-400/35 to-yellow-900/85',
      borderClass: 'border-amber-300',
      badgeText: 'text-amber-300',
      glowClass: 'shadow-[0_0_18px_rgba(250,204,21,0.45)]',
    },
    diamond: {
      label: 'Diamond Badge',
      bgClass: 'from-cyan-400/35 via-sky-500/25 to-indigo-950/90',
      borderClass: 'border-cyan-300',
      badgeText: 'text-cyan-200',
      glowClass: 'shadow-[0_0_22px_rgba(34,211,238,0.55)]',
    },
  };
  return {
    tier,
    icon: ach.icon || '🏅',
    ...styleMap[tier],
  };
}

export function countOwnedItems(u: UserProfile): number {
  return Object.values(u.ownedItems).reduce((sum, list) => sum + list.length, 0);
}

export function normalizeMysteryPackId(id?: string | null): string {
  const clean = String(id || '').trim();
  if (!clean || clean === 'mystery_pack') return 'mystery_pack_normal';
  return clean;
}

export function getPackCategoryColor(cat: MysteryPackCategory): string {
  return MYSTERY_PACK_CATEGORIES.find(c => c.id === cat)?.color || '#9333ea';
}

export function getItemCount(u: UserProfile, kind: string, id: string): number {
  if (!id || id === 'none') return 0;
  if (kind === 'pack') {
    const nid = normalizeMysteryPackId(id);
    const counts = u.itemCounts || {};
    let explicitSum = 0;
    for (const [k, v] of Object.entries(counts)) {
      if (k.startsWith('pack:') && typeof v === 'number' && v > 0) {
        explicitSum += Math.floor(v);
      }
    }
    const direct =
      (typeof counts[`pack:${nid}`] === 'number' ? Math.max(0, Math.floor(counts[`pack:${nid}`])) : 0) +
      (nid === 'mystery_pack_normal' && typeof counts['pack:mystery_pack'] === 'number'
        ? Math.max(0, Math.floor(counts['pack:mystery_pack']))
        : 0);
    const totalPacks = Math.max(0, Math.floor(u.packs || 0));
    if (nid === 'mystery_pack_normal' && totalPacks > explicitSum) {
      return direct + (totalPacks - explicitSum);
    }
    return direct;
  }
  const key = `${kind}:${id}`;
  if (u.itemCounts && typeof u.itemCounts[key] === 'number') {
    return Math.max(0, Math.floor(u.itemCounts[key]));
  }
  if (kind === 'skin') return u.ownedSkins.includes(id) ? 1 : 0;
  if (kind === 'bg') return u.ownedBgs.includes(id) ? 1 : 0;
  if (kind === 'dog') return u.dog.owned.includes(id) ? 1 : 0;
  const catList = u.ownedItems[kind as OutfitCategory];
  return Array.isArray(catList) && catList.includes(id) ? 1 : 0;
}

export function xpForNextLevel(level: number): number {
  return 100 + (level - 1) * 65;
}

// ========== LIVE DYNAMIC CATALOG REGISTRY (Shared between client & server) ==========
let runtimeCustomItems: CustomCatalogEntry[] = [];
let runtimeDisabledIds = new Set<string>();
let runtimeNotForSaleIds = new Set<string>();
let runtimeBlacklistedTradeIds = new Set<string>();
let runtimeOffsets: Record<string, ItemOffsetConfig> = {};
let runtimeCustomPrices: Record<string, { price: number; currency: 'gold' | 'blue' }> = {};
let runtimeWheelSegments: WheelSegmentDef[] | null = null;
let runtimeMysteryPackPool: MysteryPackPoolConfig | null = null;
let runtimeMysteryPacks: MysteryPackDef[] | null = null;
let runtimeAvatarFrames: CustomAvatarFrameDef[] | null = null;
let catalogVersion = 0;
const catalogListeners = new Set<() => void>();

export function subscribeCatalog(fn: () => void): () => void {
  catalogListeners.add(fn);
  return () => {
    catalogListeners.delete(fn);
  };
}

export function getCatalogVersion(): number {
  return catalogVersion;
}

export function getRuntimeDisabledIds(): string[] {
  return [...runtimeDisabledIds];
}

export function getRuntimeNotForSaleIds(): string[] {
  return [...runtimeNotForSaleIds];
}

export function getRuntimeBlacklistedTradeIds(): string[] {
  return [...runtimeBlacklistedTradeIds];
}

export function isItemBlacklistedTrade(kind: string, id: string): boolean {
  if (!kind || !id) return false;
  if (runtimeBlacklistedTradeIds.has(`${kind}:${id}`)) return true;
  if (kind === 'pack') {
    const nid = normalizeMysteryPackId(id);
    if (runtimeBlacklistedTradeIds.has(`pack:${nid}`)) return true;
    if (nid === 'mystery_pack_normal' && runtimeBlacklistedTradeIds.has('pack:mystery_pack')) return true;
  }
  return false;
}

export function getRuntimeCustomPrices(): Record<string, { price: number; currency: 'gold' | 'blue' }> {
  return runtimeCustomPrices;
}

export function getRuntimeItemOffsets(): Record<string, ItemOffsetConfig> {
  return runtimeOffsets;
}

export function getEffectiveWheelSegments(): WheelSegmentDef[] {
  return runtimeWheelSegments && runtimeWheelSegments.length >= 2 ? runtimeWheelSegments : WHEEL_SEGMENTS;
}

export function getEffectiveMysteryPackPool(): MysteryPackPoolConfig {
  return runtimeMysteryPackPool || DEFAULT_MYSTERY_PACK_POOL;
}

export function getEffectiveMysteryPacks(includeDisabled = false): MysteryPackDef[] {
  const map = new Map<string, MysteryPackDef>();
  for (const d of DEFAULT_MYSTERY_PACKS) {
    map.set(d.id, { ...d, entries: [...(d.entries || [])] });
  }
  if (Array.isArray(runtimeMysteryPacks)) {
    for (const p of runtimeMysteryPacks) {
      if (!p || !p.id) continue;
      const nid = normalizeMysteryPackId(p.id);
      const base = map.get(nid);
      map.set(nid, {
        ...(base || {}),
        ...p,
        id: nid,
        entries: Array.isArray(p.entries) ? p.entries : base?.entries || [],
      });
    }
  }
  const res: MysteryPackDef[] = [];
  for (const p of map.values()) {
    const key = `pack:${p.id}`;
    if (!includeDisabled && runtimeDisabledIds.has(key)) continue;
    const priceOv = runtimeCustomPrices[key];
    const nfs = runtimeNotForSaleIds.has(key) || Boolean(p.notForSale);
    res.push({
      ...p,
      price: priceOv ? priceOv.price : p.price,
      currency: priceOv ? priceOv.currency : p.currency,
      notForSale: nfs,
    });
  }
  return res;
}

export function getMysteryPackDef(packId?: string | null): MysteryPackDef {
  const nid = normalizeMysteryPackId(packId);
  const all = getEffectiveMysteryPacks(true);
  return all.find(p => p.id === nid) || DEFAULT_MYSTERY_PACKS.find(p => p.id === nid) || DEFAULT_MYSTERY_PACKS[0];
}

export function getUserOwnedMysteryPacks(u: UserProfile): Array<{ pack: MysteryPackDef; qty: number }> {
  const seen = new Set<string>();
  const out: Array<{ pack: MysteryPackDef; qty: number }> = [];
  for (const pack of getEffectiveMysteryPacks(true)) {
    seen.add(pack.id);
    const qty = getItemCount(u, 'pack', pack.id);
    if (qty > 0) out.push({ pack, qty });
  }
  if (u.itemCounts) {
    for (const [k, rawQty] of Object.entries(u.itemCounts)) {
      if (!k.startsWith('pack:')) continue;
      const nid = normalizeMysteryPackId(k.slice(5));
      if (seen.has(nid)) continue;
      seen.add(nid);
      const qty = Math.max(0, Math.floor(Number(rawQty) || 0));
      if (qty > 0) {
        out.push({ pack: getMysteryPackDef(nid), qty });
      }
    }
  }
  return out;
}

export function applyCatalogState(payload?: Partial<CatalogSyncPayload> | null) {
  if (!payload) return;
  runtimeCustomItems = Array.isArray(payload.customItems) ? payload.customItems : [];
  runtimeDisabledIds = new Set(Array.isArray(payload.disabledIds) ? payload.disabledIds : []);
  runtimeNotForSaleIds = new Set(Array.isArray(payload.notForSaleIds) ? payload.notForSaleIds : []);
  runtimeBlacklistedTradeIds = new Set(Array.isArray(payload.blacklistedTradeIds) ? payload.blacklistedTradeIds : []);
  runtimeOffsets = payload.itemOffsets && typeof payload.itemOffsets === 'object' ? payload.itemOffsets : {};
  runtimeCustomPrices = payload.customPrices && typeof payload.customPrices === 'object' ? payload.customPrices : {};
  runtimeWheelSegments =
    Array.isArray(payload.wheelSegments) && payload.wheelSegments.length >= 2
      ? payload.wheelSegments
      : null;
  runtimeMysteryPackPool =
    payload.mysteryPackPool && typeof payload.mysteryPackPool === 'object'
      ? payload.mysteryPackPool
      : null;
  runtimeMysteryPacks =
    Array.isArray(payload.mysteryPacks) && payload.mysteryPacks.length > 0
      ? payload.mysteryPacks
      : null;
  runtimeAvatarFrames =
    Array.isArray(payload.avatarFrames) && payload.avatarFrames.length > 0
      ? payload.avatarFrames
      : null;
  if (
    payload.loadingBackgroundUrl !== undefined ||
    payload.loadingBackgroundPreset !== undefined ||
    payload.loadingBackgroundDim !== undefined
  ) {
    const nextCfg: LoadingScreenConfig = {
      url:
        typeof payload.loadingBackgroundUrl === 'string'
          ? payload.loadingBackgroundUrl
          : runtimeLoadingScreenConfig.url,
      preset:
        typeof payload.loadingBackgroundPreset === 'string' && payload.loadingBackgroundPreset
          ? payload.loadingBackgroundPreset
          : runtimeLoadingScreenConfig.preset,
      dim:
        Number.isFinite(Number(payload.loadingBackgroundDim))
          ? Math.max(0, Math.min(85, Math.round(Number(payload.loadingBackgroundDim))))
          : runtimeLoadingScreenConfig.dim,
    };
    runtimeLoadingScreenConfig = nextCfg;
    try {
      localStorage.setItem(LOADING_BG_CACHE_KEY, JSON.stringify(nextCfg));
    } catch {
      // ignore storage errors
    }
  }
  catalogVersion += 1;
  for (const fn of catalogListeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

export interface LoadingScreenConfig {
  url: string;
  preset: string;
  dim: number;
}

export const LOADING_BG_PRESETS: Array<{ id: string; label: string; css: string }> = [
  {
    id: 'sunset-track',
    label: 'Neon Sunset Track',
    css: 'linear-gradient(160deg, #1d1042 0%, #5b1b5e 38%, #c94b3a 74%, #f59e0b 100%)',
  },
  {
    id: 'arcade-cosmic',
    label: 'Arcade Cosmic',
    css: 'linear-gradient(155deg, #0b1033 0%, #24195c 42%, #0d4b7a 78%, #0891b2 100%)',
  },
  {
    id: 'emerald-arena',
    label: 'Emerald Arena',
    css: 'linear-gradient(160deg, #06211c 0%, #0b4a3e 42%, #0f766e 76%, #34d399 100%)',
  },
  {
    id: 'golden-stadium',
    label: 'Golden Stadium',
    css: 'linear-gradient(155deg, #1c1308 0%, #4d2c0b 40%, #9a5812 78%, #fbbf24 100%)',
  },
  {
    id: 'deep-space',
    label: 'Deep Space',
    css: 'radial-gradient(circle at 25% 25%, #1d4ed8 0%, #0f172a 48%, #050814 100%)',
  },
];

const LOADING_BG_CACHE_KEY = 'ballrun_loading_bg_v1';

function readCachedLoadingBg(): LoadingScreenConfig {
  try {
    const raw = localStorage.getItem(LOADING_BG_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LoadingScreenConfig>;
      return {
        url: typeof parsed.url === 'string' ? parsed.url : '',
        preset: typeof parsed.preset === 'string' && parsed.preset ? parsed.preset : 'sunset-track',
        dim: Number.isFinite(Number(parsed.dim)) ? Math.max(0, Math.min(85, Math.round(Number(parsed.dim)))) : 38,
      };
    }
  } catch {
    // ignore
  }
  return { url: '', preset: 'sunset-track', dim: 38 };
}

let runtimeLoadingScreenConfig: LoadingScreenConfig =
  typeof window !== 'undefined' ? readCachedLoadingBg() : { url: '', preset: 'sunset-track', dim: 38 };

export function getLoadingScreenConfig(): LoadingScreenConfig {
  return runtimeLoadingScreenConfig;
}

export function getItemOffset(category: string, id: string): ItemOffsetConfig {
  const key = `${category}:${id}`;
  const override = runtimeOffsets[key];
  const custom = runtimeCustomItems.find(c => c.kind === category && c.id === id);
  return {
    offsetX: override?.offsetX ?? custom?.offsetX ?? 0,
    offsetY: override?.offsetY ?? custom?.offsetY ?? 0,
    scale: override?.scale ?? custom?.scale ?? 1,
    scaleX: override?.scaleX ?? custom?.scaleX ?? 1,
    scaleY: override?.scaleY ?? custom?.scaleY ?? 1,
    topScale: override?.topScale ?? custom?.topScale ?? 1,
    bottomScale: override?.bottomScale ?? custom?.bottomScale ?? 1,
    flipX: override?.flipX ?? custom?.flipX ?? false,
    rotation: override?.rotation ?? custom?.rotation ?? 0,
    imageUrl: override?.imageUrl || custom?.imageUrl || undefined,
  };
}

export function getEffectiveSkins(): SkinDef[] {
  const map = new Map<string, SkinDef>();
  for (const s of SKINS) {
    const key = `skin:${s.id}`;
    if (runtimeDisabledIds.has(key)) continue;
    const p = runtimeCustomPrices[key];
    const nfs = runtimeNotForSaleIds.has(key) || Boolean(s.notForSale);
    map.set(s.id, p ? { ...s, price: p.price, currency: p.currency, notForSale: nfs } : { ...s, notForSale: nfs });
  }
  for (const c of runtimeCustomItems) {
    if (c.kind !== 'skin') continue;
    const key = `skin:${c.id}`;
    if (runtimeDisabledIds.has(key)) continue;
    const p = runtimeCustomPrices[key];
    const shopImg = c.shopImageUrl || c.imageUrl;
    map.set(c.id, {
      id: c.id,
      name: c.name,
      price: p ? p.price : c.price,
      currency: p ? p.currency : c.currency,
      rarity: c.rarity || 'rare',
      kind: c.skinKind || (shopImg ? 'cube_png' : 'cube_custom'),
      color: c.color || '#38bdf8',
      accent: c.accent || '#0f172a',
      imageUrl: shopImg,
      shopImageUrl: c.shopImageUrl || c.imageUrl,
      menuImageUrl: c.menuImageUrl,
      marketImageUrl: c.marketImageUrl,
      bonus: c.bonus,
      notForSale: runtimeNotForSaleIds.has(key) || Boolean(c.notForSale),
    });
  }
  return [...map.values()];
}

export function getEffectiveBgs(): BgDef[] {
  const map = new Map<string, BgDef>();
  for (const b of BACKGROUNDS) {
    const key = `bg:${b.id}`;
    if (runtimeDisabledIds.has(key)) continue;
    const p = runtimeCustomPrices[key];
    const nfs = runtimeNotForSaleIds.has(key) || Boolean(b.notForSale);
    map.set(b.id, p ? { ...b, price: p.price, currency: p.currency, notForSale: nfs } : { ...b, notForSale: nfs });
  }
  for (const c of runtimeCustomItems) {
    if (c.kind !== 'bg') continue;
    const key = `bg:${c.id}`;
    if (runtimeDisabledIds.has(key)) continue;
    const p = runtimeCustomPrices[key];
    map.set(c.id, {
      id: c.id,
      name: c.name,
      price: p ? p.price : c.price,
      currency: p ? p.currency : c.currency,
      rarity: c.rarity || 'rare',
      skyTop: c.skyTop || '#0f172a',
      skyBottom: c.skyBottom || '#38bdf8',
      sunColor: c.sunColor || '#fde047',
      mountainColor: c.mountainColor || '#475569',
      hillBack: c.hillBack || '#15803d',
      hillFront: c.hillFront || '#14532d',
      trackColor: c.trackColor || '#78350f',
      imageUrl: c.imageUrl,
      notForSale: runtimeNotForSaleIds.has(key) || Boolean(c.notForSale),
    });
  }
  return [...map.values()];
}

export function getEffectiveItems(): Record<OutfitCategory, ItemDef[]> {
  const res: Record<OutfitCategory, ItemDef[]> = {
    head: [],
    eyes: [],
    mouth: [],
    neck: [],
    hands: [],
    shoes: [],
    wings: [],
  };
  const cats = Object.keys(ITEMS) as OutfitCategory[];
  for (const cat of cats) {
    const map = new Map<string, ItemDef>();
    for (const item of ITEMS[cat]) {
      const key = `${cat}:${item.id}`;
      if (runtimeDisabledIds.has(key)) continue;
      const p = runtimeCustomPrices[key];
      const off = runtimeOffsets[key];
      map.set(item.id, {
        ...item,
        price: p ? p.price : item.price,
        currency: p ? p.currency : item.currency,
        offsetX: off?.offsetX,
        offsetY: off?.offsetY,
        scale: off?.scale,
        scaleX: off?.scaleX,
        scaleY: off?.scaleY,
        topScale: off?.topScale,
        bottomScale: off?.bottomScale,
        flipX: off?.flipX,
        rotation: off?.rotation,
        imageUrl: off?.imageUrl,
        notForSale: runtimeNotForSaleIds.has(key) || Boolean(item.notForSale),
      });
    }
    for (const c of runtimeCustomItems) {
      if (c.kind !== cat) continue;
      const key = `${cat}:${c.id}`;
      if (runtimeDisabledIds.has(key)) continue;
      const p = runtimeCustomPrices[key];
      const off = runtimeOffsets[key];
      map.set(c.id, {
        id: c.id,
        name: c.name,
        category: cat,
        price: p ? p.price : c.price,
        currency: p ? p.currency : c.currency,
        rarity: c.rarity || 'rare',
        color: c.color || '#38bdf8',
        accent: c.accent || '#ffffff',
        bonus: c.bonus,
        imageUrl: off?.imageUrl || c.imageUrl,
        offsetX: off?.offsetX ?? c.offsetX ?? 0,
        offsetY: off?.offsetY ?? c.offsetY ?? 0,
        scale: off?.scale ?? c.scale ?? 1,
        scaleX: off?.scaleX ?? c.scaleX ?? 1,
        scaleY: off?.scaleY ?? c.scaleY ?? 1,
        topScale: off?.topScale ?? c.topScale ?? 1,
        bottomScale: off?.bottomScale ?? c.bottomScale ?? 1,
        flipX: off?.flipX ?? c.flipX ?? false,
        rotation: off?.rotation ?? c.rotation ?? 0,
        notForSale: runtimeNotForSaleIds.has(key) || Boolean(c.notForSale),
      });
    }
    res[cat] = [...map.values()];
  }
  return res;
}

export function getSkinDef(id: string): SkinDef {
  const all = getEffectiveSkins();
  return all.find(s => s.id === id) || SKINS.find(s => s.id === id) || all[0] || SKINS[0];
}

export function getBgDef(id: string): BgDef {
  const all = getEffectiveBgs();
  return all.find(b => b.id === id) || BACKGROUNDS.find(b => b.id === id) || all[0] || BACKGROUNDS[0];
}

export function getItemDef(category: OutfitCategory, id: string): ItemDef | undefined {
  const all = getEffectiveItems();
  return all[category]?.find(i => i.id === id) || ITEMS[category]?.find(i => i.id === id);
}

export function getUserOwnedTradeableItems(
  u: UserProfile,
  opts?: { includeBlacklisted?: boolean },
): TradeItemRef[] {
  const result: TradeItemRef[] = [];
  const includeBlacklisted = Boolean(opts?.includeBlacklisted);
  const allSkins = getEffectiveSkins();
  const allItems = getEffectiveItems();
  const allBgs = getEffectiveBgs();
  for (const sId of u.ownedSkins) {
    if (sId === u.skin && u.ownedSkins.length <= 1 && getItemCount(u, 'skin', sId) <= 1) continue;
    if (!includeBlacklisted && isItemBlacklistedTrade('skin', sId)) continue;
    const def = allSkins.find(s => s.id === sId) || SKINS.find(s => s.id === sId);
    if (def) result.push({ kind: 'skin', id: sId, name: def.name });
  }
  for (const cat of Object.keys(allItems) as OutfitCategory[]) {
    for (const iId of u.ownedItems[cat] || []) {
      if (!includeBlacklisted && isItemBlacklistedTrade(cat, iId)) continue;
      const def = allItems[cat].find(i => i.id === iId) || ITEMS[cat].find(i => i.id === iId);
      if (def) result.push({ kind: cat, id: iId, name: def.name });
    }
  }
  for (const bId of u.ownedBgs) {
    if (bId === 'default' && getItemCount(u, 'bg', bId) <= 1) continue;
    if (!includeBlacklisted && isItemBlacklistedTrade('bg', bId)) continue;
    const def = allBgs.find(b => b.id === bId) || BACKGROUNDS.find(b => b.id === bId);
    if (def) result.push({ kind: 'bg', id: bId, name: def.name });
  }
  for (const dId of u.dog.owned) {
    if (!includeBlacklisted && isItemBlacklistedTrade('dog', dId)) continue;
    const def = DOGS.find(d => d.id === dId);
    if (def) result.push({ kind: 'dog', id: dId, name: def.name });
  }
  for (const { pack, qty } of getUserOwnedMysteryPacks(u)) {
    if (qty <= 0) continue;
    if (!includeBlacklisted && isItemBlacklistedTrade('pack', pack.id)) continue;
    result.push({ kind: 'pack', id: pack.id, name: pack.name });
  }
  return result;
}

export function getEquippedBonuses(u: UserProfile): {
  extraJump: boolean;
  speedMult: number;
  goldMult: number;
  xpMult: number;
  magnetRadius: number;
  summary: string;
} {
  let extraJump = false;
  let speedMult = 1;
  let goldMult = 1;
  let xpMult = 1;
  let magnetRadius = 0;
  const labels: string[] = [];

  const skin = getSkinDef(u.skin);
  if (skin.id === 'gold') goldMult += 0.15;
  if (skin.id === 'runner') speedMult += 0.05;
  if (skin.id === 'diamond' || skin.id === 'hardcore' || skin.id === 'xmas18skin') xpMult += 0.1;
  if (skin.id === 'rainbow' || skin.id === 'infinity') {
    goldMult += 0.12;
    xpMult += 0.12;
  }

  if (['ninja', 'rocket', 'wings'].includes(u.equipped.shoes)) {
    extraJump = true;
    labels.push('Shoes: + all + extra jump');
  }
  if (['angel', 'phoenix', 'dragon'].includes(u.equipped.wings)) {
    extraJump = true;
    if (!labels.length) labels.push('Wings: + extra jump');
  }
  if (u.equipped.shoes === 'skates') speedMult += 0.05;
  if (u.equipped.shoes === 'rocket' || u.equipped.shoes === 'wings') speedMult += 0.08;
  if (u.equipped.head === 'crown' || u.equipped.hands === 'trophy' || u.equipped.neck === 'chain') {
    goldMult += 0.1;
  }
  if (u.equipped.head === 'halo' || u.equipped.eyes === 'vr' || u.equipped.neck === 'medal') {
    xpMult += 0.1;
  }
  if (u.equipped.hands === 'magic' || u.equipped.eyes === 'ninja') {
    magnetRadius += 35;
  }

  if (u.dog.equipped === 'golden') magnetRadius += 40;
  if (u.dog.equipped === 'husky') {
    magnetRadius += 65;
    xpMult += 0.05;
  }
  if (u.dog.equipped === 'cyber') {
    magnetRadius += 95;
    goldMult += 0.1;
  }
  if (u.dog.equipped === 'shadow') {
    magnetRadius += 120;
    xpMult += 0.15;
  }

  return {
    extraJump,
    speedMult,
    goldMult,
    xpMult,
    magnetRadius,
    summary: labels[0] || (magnetRadius > 0 ? `Magnet Range: +${magnetRadius}px` : 'Equip Shoes or Wings for Extra Jump!'),
  };
}

export interface SkinCardTheme {
  cardClass: string;
  avatarBgClass: string;
  textPrimary: string;
  textMuted: string;
  dividerClass: string;
  xpBarClass: string;
  badgeText: string;
}

export function getSkinCardTheme(skinId: string): SkinCardTheme {
  switch (skinId) {
    case 'diamond':
      return {
        cardClass:
          'bg-gradient-to-br from-cyan-200/95 via-sky-300/90 to-blue-400/95 border-cyan-900 shadow-[0_0_24px_rgba(56,189,248,0.55)]',
        avatarBgClass: 'bg-gradient-to-br from-white via-cyan-200 to-sky-400 border-cyan-900',
        textPrimary: 'text-slate-950',
        textMuted: 'text-sky-950/80',
        dividerClass: 'border-cyan-900/25',
        xpBarClass: 'from-cyan-500 to-blue-600',
        badgeText: 'DIAMOND',
      };
    case 'gold':
      return {
        cardClass:
          'bg-gradient-to-br from-amber-200/95 via-yellow-300/95 to-amber-500/95 border-amber-950 shadow-[0_0_24px_rgba(250,204,21,0.55)]',
        avatarBgClass: 'bg-gradient-to-br from-yellow-100 to-amber-400 border-amber-950',
        textPrimary: 'text-amber-950',
        textMuted: 'text-amber-900/80',
        dividerClass: 'border-amber-950/25',
        xpBarClass: 'from-amber-500 to-orange-600',
        badgeText: 'GOLD',
      };
    case 'ember':
    case 'stick_red':
      return {
        cardClass:
          'bg-gradient-to-br from-rose-200/95 via-red-300/90 to-orange-300/95 border-red-950 shadow-[0_0_20px_rgba(239,68,68,0.4)]',
        avatarBgClass: 'bg-red-500/25 border-red-950',
        textPrimary: 'text-slate-950',
        textMuted: 'text-red-950/80',
        dividerClass: 'border-red-950/25',
        xpBarClass: 'from-red-500 to-orange-500',
        badgeText: 'EMBER',
      };
    case 'sky':
    case 'stick_blue':
      return {
        cardClass:
          'bg-gradient-to-br from-sky-200/95 via-blue-300/90 to-indigo-300/90 border-blue-950 shadow-[0_0_20px_rgba(59,130,246,0.4)]',
        avatarBgClass: 'bg-blue-500/25 border-blue-950',
        textPrimary: 'text-slate-950',
        textMuted: 'text-blue-950/80',
        dividerClass: 'border-blue-950/25',
        xpBarClass: 'from-sky-500 to-indigo-600',
        badgeText: 'SKY',
      };
    case 'lime':
    case 'radioactive':
    case 'stick_green':
      return {
        cardClass:
          'bg-gradient-to-br from-lime-200/95 via-emerald-300/90 to-green-400/90 border-emerald-950 shadow-[0_0_20px_rgba(34,197,94,0.4)]',
        avatarBgClass: 'bg-emerald-500/25 border-emerald-950',
        textPrimary: 'text-slate-950',
        textMuted: 'text-emerald-950/80',
        dividerClass: 'border-emerald-950/25',
        xpBarClass: 'from-lime-500 to-emerald-600',
        badgeText: 'NEON',
      };
    case 'rainbow':
      return {
        cardClass:
          'bg-gradient-to-br from-pink-300/95 via-amber-200/95 to-cyan-300/95 border-purple-950 shadow-[0_0_24px_rgba(236,72,153,0.45)]',
        avatarBgClass: 'bg-gradient-to-br from-pink-400 via-yellow-300 to-cyan-400 border-purple-950',
        textPrimary: 'text-slate-950',
        textMuted: 'text-purple-950/80',
        dividerClass: 'border-purple-950/25',
        xpBarClass: 'from-pink-500 via-amber-400 to-cyan-500',
        badgeText: 'RAINBOW',
      };
    case 'infinity':
    case 'stick_purple':
      return {
        cardClass:
          'bg-gradient-to-br from-indigo-900/95 via-purple-900/95 to-slate-900/95 border-purple-300 text-white shadow-[0_0_24px_rgba(168,85,247,0.5)]',
        avatarBgClass: 'bg-purple-500/35 border-purple-300',
        textPrimary: 'text-white',
        textMuted: 'text-purple-200',
        dividerClass: 'border-purple-400/30',
        xpBarClass: 'from-purple-400 to-fuchsia-500',
        badgeText: 'INFINITY',
      };
    case 'black':
    case 'hardcore':
    case 'stick_black':
      return {
        cardClass:
          'bg-gradient-to-br from-slate-800/95 via-zinc-900/95 to-black/95 border-rose-500 text-white shadow-[0_0_22px_rgba(244,63,94,0.35)]',
        avatarBgClass: 'bg-rose-500/25 border-rose-400',
        textPrimary: 'text-white',
        textMuted: 'text-slate-300',
        dividerClass: 'border-white/15',
        xpBarClass: 'from-rose-500 to-amber-500',
        badgeText: 'DARK',
      };
    case 'xmas18skin':
      return {
        cardClass:
          'bg-gradient-to-br from-cyan-100/95 via-sky-200/95 to-teal-300/95 border-teal-950 shadow-[0_0_22px_rgba(45,212,191,0.45)]',
        avatarBgClass: 'bg-teal-400/30 border-teal-950',
        textPrimary: 'text-slate-950',
        textMuted: 'text-teal-950/80',
        dividerClass: 'border-teal-950/25',
        xpBarClass: 'from-teal-400 to-cyan-600',
        badgeText: 'FROST',
      };
    case 'classic':
    case 'lol':
      return {
        cardClass:
          'bg-gradient-to-br from-yellow-100/95 via-amber-200/95 to-yellow-300/95 border-amber-900',
        avatarBgClass: 'bg-amber-400/35 border-amber-900',
        textPrimary: 'text-slate-950',
        textMuted: 'text-amber-950/80',
        dividerClass: 'border-amber-900/25',
        xpBarClass: 'from-yellow-500 to-amber-600',
        badgeText: 'CLASSIC',
      };
    case 'runner':
    case 'pumpkin':
    case 'stick_orange':
      return {
        cardClass:
          'bg-gradient-to-br from-orange-200/95 via-amber-200/90 to-orange-400/90 border-orange-950',
        avatarBgClass: 'bg-orange-400/35 border-orange-950',
        textPrimary: 'text-slate-950',
        textMuted: 'text-orange-950/80',
        dividerClass: 'border-orange-950/25',
        xpBarClass: 'from-orange-500 to-red-500',
        badgeText: 'FLAME',
      };
    default:
      return {
        cardClass: 'bg-sky-100/90 border-slate-800/85',
        avatarBgClass: 'bg-sky-300/70 border-slate-800',
        textPrimary: 'text-slate-900',
        textMuted: 'text-slate-700',
        dividerClass: 'border-slate-400/50',
        xpBarClass: 'from-emerald-400 to-lime-500',
        badgeText: 'RUNNER',
      };
  }
}

export const PUBLIC_APP_URL = 'https://kokonh98-byte.github.io/BR/';

export const DAILY_QUEST_POOL: Array<{
  id: string;
  title: string;
  metric: 'mpWins' | 'runs' | 'coins' | 'trades' | 'customClears' | 'boxjumps' | 'distance' | 'marketplaceMinutes' | 'powerups' | 'challenges';
  target: number;
  rewardGold: number;
  rewardBlue: number;
  rewardXp: number;
}> = [
  { id: 'dq_dist_5000', title: 'Run 5,000m total today', metric: 'distance', target: 5000, rewardGold: 350, rewardBlue: 5, rewardXp: 200 },
  { id: 'dq_win_3', title: 'Win 3 Multiplayer Races', metric: 'mpWins', target: 3, rewardGold: 300, rewardBlue: 5, rewardXp: 180 },
  { id: 'dq_coins_150', title: 'Collect 150 Coins in Runs', metric: 'coins', target: 150, rewardGold: 200, rewardBlue: 3, rewardXp: 120 },
  { id: 'dq_powerups_5', title: 'Use 5 Power-Ups in Runs', metric: 'powerups', target: 5, rewardGold: 180, rewardBlue: 3, rewardXp: 110 },
  { id: 'dq_runs_3', title: 'Play 3 Rounds (Solo or MP)', metric: 'runs', target: 3, rewardGold: 140, rewardBlue: 2, rewardXp: 85 },
  { id: 'dq_challenge_1', title: 'Send 1 Player Challenge', metric: 'challenges', target: 1, rewardGold: 180, rewardBlue: 3, rewardXp: 100 },
  { id: 'dq_win_2', title: 'Win 2 Multiplayer Races', metric: 'mpWins', target: 2, rewardGold: 180, rewardBlue: 2, rewardXp: 100 },
  { id: 'dq_market_5m', title: 'Spend 5 minutes in Marketplace', metric: 'marketplaceMinutes', target: 5, rewardGold: 140, rewardBlue: 2, rewardXp: 80 },
  { id: 'dq_trade_1', title: 'Complete 1 Marketplace Deal', metric: 'trades', target: 1, rewardGold: 150, rewardBlue: 2, rewardXp: 85 },
  { id: 'dq_level_1', title: 'Finish 1 Community Custom Level', metric: 'customClears', target: 1, rewardGold: 140, rewardBlue: 2, rewardXp: 80 },
  { id: 'dq_box_15', title: 'Land 15 Boxjumps', metric: 'boxjumps', target: 15, rewardGold: 120, rewardBlue: 1, rewardXp: 70 },
];

export const CREW_EMBLEMS: Array<{ id: string; icon: string; label: string }> = [
  { id: 'bolt', icon: '⚡', label: 'Lightning' },
  { id: 'flame', icon: '🔥', label: 'Inferno' },
  { id: 'crown', icon: '👑', label: 'Royalty' },
  { id: 'dragon', icon: '🐉', label: 'Dragon' },
  { id: 'rocket', icon: '🚀', label: 'Rocket' },
  { id: 'wolf', icon: '🐺', label: 'Wolfpack' },
  { id: 'diamond', icon: '💎', label: 'Diamond' },
  { id: 'swords', icon: '⚔️', label: 'Blade' },
  { id: 'phoenix', icon: '🦅', label: 'Phoenix' },
  { id: 'star', icon: '🌟', label: 'Nova' },
  { id: 'shield', icon: '🛡️', label: 'Aegis' },
  { id: 'skull', icon: '💀', label: 'Reaper' },
];

export function resolveCrewEmblem(emblemOrId?: string | null): string {
  const raw = String(emblemOrId || '').trim();
  if (!raw) return '⚡';
  const found = CREW_EMBLEMS.find(e => e.id === raw.toLowerCase() || e.icon === raw);
  return found ? found.icon : raw;
}

export interface CrewBoostTierMeta {
  level: number;
  boostCount: number;
  label: string;
  badge: string;
  warMultiplier: number;
  maxMembers: number;
  nextAt: number | null;
}

export function getCrewBoostMeta(boostCountRaw?: number): CrewBoostTierMeta {
  const boostCount = Math.max(0, Math.floor(Number(boostCountRaw) || 0));
  if (boostCount >= 10) {
    return {
      level: 3,
      boostCount,
      label: 'Apex Vault (+60% War Pts · 75 Cap)',
      badge: '👑 Tier 3',
      warMultiplier: 1.6,
      maxMembers: 75,
      nextAt: null,
    };
  }
  if (boostCount >= 5) {
    return {
      level: 2,
      boostCount,
      label: 'Supercharged (+35% War Pts · 50 Cap)',
      badge: '🔥 Tier 2',
      warMultiplier: 1.35,
      maxMembers: 50,
      nextAt: 10,
    };
  }
  if (boostCount >= 2) {
    return {
      level: 1,
      boostCount,
      label: 'Powered Crew (+15% War Pts · 35 Cap)',
      badge: '⚡ Tier 1',
      warMultiplier: 1.15,
      maxMembers: 35,
      nextAt: 5,
    };
  }
  return {
    level: 0,
    boostCount,
    label: 'Base Crew (1.0x War Pts · 25 Cap)',
    badge: '',
    warMultiplier: 1,
    maxMembers: 25,
    nextAt: 2,
  };
}

export const CREW_COLORS: string[] = [
  '#f59e0b',
  '#0ea5e9',
  '#10b981',
  '#ec4899',
  '#8b5cf6',
  '#ef4444',
  '#06b6d4',
  '#84cc16',
];

export const WEEKLY_LEADERBOARD_REWARDS: Array<{
  rank: number;
  packId?: string;
  gold: number;
  blue: number;
  label: string;
}> = [
  { rank: 1, packId: 'mystery_pack_rare', gold: 0, blue: 0, label: 'Rare Mystery Pack' },
  { rank: 2, packId: 'mystery_pack_prem', gold: 0, blue: 0, label: 'Premium Mystery Pack' },
  { rank: 3, packId: 'mystery_pack_event', gold: 0, blue: 0, label: 'Event Mystery Pack' },
  { rank: 4, gold: 0, blue: 50, label: '50 TC (BC)' },
  { rank: 5, gold: 0, blue: 30, label: '30 TC (BC)' },
  { rank: 6, gold: 0, blue: 10, label: '10 TC (BC)' },
  { rank: 7, gold: 100, blue: 0, label: '100 Gold' },
  { rank: 8, gold: 80, blue: 0, label: '80 Gold' },
  { rank: 9, gold: 50, blue: 0, label: '50 Gold' },
  { rank: 10, gold: 10, blue: 0, label: '10 Gold' },
];

export const DAILY_LEADERBOARD_REWARDS: Array<{
  rank: number;
  gold: number;
  blue: number;
  xp: number;
}> = [
  { rank: 1, gold: 500, blue: 15, xp: 150 },
  { rank: 2, gold: 350, blue: 10, xp: 100 },
  { rank: 3, gold: 250, blue: 7, xp: 80 },
  { rank: 4, gold: 180, blue: 4, xp: 60 },
  { rank: 5, gold: 180, blue: 4, xp: 60 },
  { rank: 6, gold: 120, blue: 2, xp: 40 },
  { rank: 7, gold: 120, blue: 2, xp: 40 },
  { rank: 8, gold: 120, blue: 2, xp: 40 },
  { rank: 9, gold: 120, blue: 2, xp: 40 },
  { rank: 10, gold: 120, blue: 2, xp: 40 },
];

export const DEFAULT_AVATAR_FRAMES: CustomAvatarFrameDef[] = [
  {
    id: 'classic',
    name: 'Classic Steel',
    desc: 'Clean dark slate border (Always owned)',
    price: 0,
    currency: 'gold',
    rarity: 'normal',
    borderColor: '#cbd5e1',
    glowColor: 'rgba(15,23,42,0.6)',
    badgeColor: '#475569',
    ringClass: 'border-[3px] border-slate-300/70 ring-2 ring-slate-900/60',
    badgeClass: 'bg-slate-600 text-white',
  },
  {
    id: 'gold',
    name: 'Royal Gold',
    desc: 'Polished tournament gold trim',
    price: 250,
    currency: 'blue',
    rarity: 'rare',
    borderColor: '#fcd34d',
    glowColor: 'rgba(251,191,36,0.55)',
    badgeColor: '#fbbf24',
    ringClass: 'border-[3px] border-amber-300 ring-2 ring-amber-500/60 shadow-[0_0_14px_rgba(251,191,36,0.55)]',
    badgeClass: 'bg-amber-400 text-slate-950',
  },
  {
    id: 'emerald',
    name: 'Emerald Neon',
    desc: 'Vivid emerald glow frame',
    price: 200,
    currency: 'blue',
    rarity: 'rare',
    borderColor: '#6ee7b7',
    glowColor: 'rgba(16,185,129,0.55)',
    badgeColor: '#34d399',
    ringClass: 'border-[3px] border-emerald-300 ring-2 ring-emerald-500/60 shadow-[0_0_14px_rgba(16,185,129,0.55)]',
    badgeClass: 'bg-emerald-400 text-slate-950',
  },
  {
    id: 'crimson',
    name: 'Crimson Champion',
    desc: 'Fiery red competitive border',
    price: 350,
    currency: 'blue',
    rarity: 'event',
    borderColor: '#fb7185',
    glowColor: 'rgba(244,63,94,0.55)',
    badgeColor: '#f43f5e',
    ringClass: 'border-[3px] border-rose-400 ring-2 ring-red-600/60 shadow-[0_0_14px_rgba(244,63,94,0.55)]',
    badgeClass: 'bg-rose-500 text-white',
  },
  {
    id: 'cyber',
    name: 'Cyber Cyan',
    desc: 'Electric neon sky halo',
    price: 450,
    currency: 'blue',
    rarity: 'ultra',
    borderColor: '#67e8f9',
    glowColor: 'rgba(34,211,238,0.6)',
    badgeColor: '#22d3ee',
    ringClass: 'border-[3px] border-cyan-300 ring-2 ring-sky-500/65 shadow-[0_0_16px_rgba(34,211,238,0.6)]',
    badgeClass: 'bg-cyan-400 text-slate-950',
  },
  {
    id: 'royal',
    name: 'Imperial Violet',
    desc: 'Amethyst & gold prestige frame',
    price: 600,
    currency: 'blue',
    rarity: 'ultra',
    borderColor: '#f0abfc',
    glowColor: 'rgba(192,132,252,0.6)',
    badgeColor: '#a855f7',
    ringClass: 'border-[3px] border-fuchsia-300 ring-2 ring-purple-500/70 shadow-[0_0_16px_rgba(192,132,252,0.6)]',
    badgeClass: 'bg-purple-500 text-white',
  },
];

export function getEffectiveAvatarFrames(): CustomAvatarFrameDef[] {
  const map = new Map<string, CustomAvatarFrameDef>();
  for (const f of DEFAULT_AVATAR_FRAMES) {
    map.set(f.id, { ...f });
  }
  if (Array.isArray(runtimeAvatarFrames)) {
    for (const f of runtimeAvatarFrames) {
      if (!f || !f.id) continue;
      const cleanId = String(f.id).trim().toLowerCase();
      if (!cleanId) continue;
      const base = map.get(cleanId);
      map.set(cleanId, {
        ...(base || {}),
        ...f,
        id: cleanId,
      });
    }
  }
  const out: CustomAvatarFrameDef[] = [];
  for (const f of map.values()) {
    const key = `frame:${f.id}`;
    if (f.id !== 'classic' && runtimeDisabledIds.has(key)) continue;
    const priceOv = runtimeCustomPrices[key];
    const nfs = runtimeNotForSaleIds.has(key) || Boolean(f.notForSale);
    out.push({
      ...f,
      price: priceOv ? priceOv.price : f.price,
      currency: priceOv ? priceOv.currency : f.currency,
      notForSale: nfs,
    });
  }
  return out;
}

export function getCatalogAvatarFrame(frameId?: string | null): CustomAvatarFrameDef {
  const clean = String(frameId || 'classic').trim().toLowerCase();
  const all = getEffectiveAvatarFrames();
  return all.find(f => f.id === clean) || DEFAULT_AVATAR_FRAMES[0];
}

export function isUserFrameOwned(u: { ownedFrames?: string[]; avatarFrame?: string } | null | undefined, frameId: string): boolean {
  const id = String(frameId || 'classic').toLowerCase();
  if (id === 'classic') return true;
  if (!u) return false;
  if (u.avatarFrame && u.avatarFrame.toLowerCase() === id) return true;
  return Array.isArray(u.ownedFrames) && u.ownedFrames.some(f => String(f).toLowerCase() === id);
}

export const PRANK_EFFECTS: Array<{
  id: PrankEffectId;
  name: string;
  emoji: string;
  color: string;
  desc: string;
}> = [
  { id: 'slime', name: 'Toxic Slime Splatter', emoji: '🟢', color: '#4ade80', desc: 'Dripping neon green slime blobs across their screen!' },
  { id: 'eggs', name: 'Egg Splat', emoji: '🥚', color: '#facc15', desc: 'Cracked raw eggs & dripping yolks thrown right on glass!' },
  { id: 'paint', name: 'Neon Paint Splash', emoji: '🎨', color: '#ec4899', desc: 'Wild magenta, cyan & yellow paint splatter explosion!' },
  { id: 'mud', name: 'Mud Smears', emoji: '🟤', color: '#92400e', desc: 'Thick muddy tire-track splatters & brown smears!' },
  { id: 'confetti', name: 'Glitter Confetti Bomb', emoji: '🎉', color: '#a855f7', desc: 'Explosive glitter burst & fluttering chaos confetti!' },
  { id: 'glitch', name: 'Inverted Glitch Shake', emoji: '📺', color: '#38bdf8', desc: 'Screen shake, inverted RGB flash & TV static interference!' },
  { id: 'pie', name: 'Cream Pie to the Face', emoji: '🥧', color: '#fef3c7', desc: 'Splat! Whipped cream pie oozing down their viewport!' },
  { id: 'spider', name: 'Spider Swarm', emoji: '🕷️', color: '#1f2937', desc: 'Creepy spiders scurrying across the screen — tap to squash!' },
  { id: 'snow', name: 'Blizzard Freeze', emoji: '❄️', color: '#7dd3fc', desc: 'Freezing snowstorm & icy glass you must tap to thaw!' },
  { id: 'disco', name: 'Disco Party Strobe', emoji: '🪩', color: '#f472b6', desc: 'Rainbow laser beams, disco ball & chaotic dance floor!' },
  { id: 'popups', name: 'Retro Virus Popups', emoji: '⚠️', color: '#fbbf24', desc: 'Silly arcade spam popups bouncing everywhere — close them!' },
  { id: 'upsidedown', name: 'Zero-G Tilt Flip', emoji: '🙃', color: '#34d399', desc: 'Floating bubbles & dizzying screen wobble until cleared!' },
];

