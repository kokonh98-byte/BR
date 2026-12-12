import type { OpenWorldRoomId, OpenWorldStationKey } from '../types/game';

export const OPEN_WORLD_ROOMS: Array<{
  id: OpenWorldRoomId;
  label: string;
  shortTitle: string;
  theme: 'market' | 'casino';
}> = [
  { id: 'marketroom-a', label: 'Market A', shortTitle: 'MARKETROOMS · A', theme: 'market' },
  { id: 'marketroom-b', label: 'Market B', shortTitle: 'MARKETROOMS · B', theme: 'market' },
  { id: 'casino-a', label: 'Casino A', shortTitle: 'GRAND CASINO · A', theme: 'casino' },
  { id: 'casino-b', label: 'Casino B', shortTitle: 'GRAND CASINO · B', theme: 'casino' },
];

export const MARKET_ROOM_DIMS = { cols: 28, rows: 20 } as const;
export const CASINO_ROOM_DIMS = { cols: 32, rows: 24 } as const;

export function getRoomDimensionsForId(roomId: OpenWorldRoomId): { cols: number; rows: number } {
  return roomId.startsWith('casino') ? CASINO_ROOM_DIMS : MARKET_ROOM_DIMS;
}

export const MARKET_STATIONS = {
  bank: { x: 2.8, y: 0.3 },
  bar: { x: 8.6, y: 2.4 },
  vipStage: { x: 21.8, y: 3.4 },
  wheel: { x: 21.8, y: 3.1 },
  slots: { x: 14.0, y: 8.4 },
  minirace: { x: 5.4, y: 12.6 },
  glassTableA: { x: 12.6, y: 15.6 },
  glassTableB: { x: 19.0, y: 15.6 },
  spawn: { x: 14.0, y: 12.4 },
} as const;

export const CASINO_STATIONS = {
  wheel: { x: 3.4, y: 3.4 },
  slots: { x: 11.2, y: 3.2 },
  dice: { x: 19.0, y: 4.0 },
  bar: { x: 26.8, y: 3.6 },
  roulette: { x: 4.2, y: 11.6 },
  fountain: { x: 16.0, y: 11.8 },
  glassTable: { x: 26.4, y: 12.4 },
  spawn: { x: 16.0, y: 15.2 },
} as const;

export interface LayoutSeatDef {
  id: string;
  x: number;
  y: number;
  tableId: string;
  label: string;
  isBar?: boolean;
}

export const MARKET_SEATS: LayoutSeatDef[] = [
  { id: 'c1', x: 11.3, y: 14.3, tableId: 'lounge-a', label: 'Armchair' },
  { id: 'c2', x: 12.6, y: 14.3, tableId: 'lounge-a', label: 'Armchair' },
  { id: 'c3', x: 13.9, y: 14.3, tableId: 'lounge-a', label: 'Armchair' },
  { id: 'c4', x: 11.6, y: 17.1, tableId: 'lounge-a', label: 'Armchair' },
  { id: 'c5', x: 13.6, y: 17.1, tableId: 'lounge-a', label: 'Armchair' },
  { id: 'c6', x: 17.7, y: 14.3, tableId: 'lounge-b', label: 'Armchair' },
  { id: 'c7', x: 20.3, y: 14.3, tableId: 'lounge-b', label: 'Armchair' },
  { id: 'c8', x: 17.7, y: 17.1, tableId: 'lounge-b', label: 'Armchair' },
  { id: 'c9', x: 20.3, y: 17.1, tableId: 'lounge-b', label: 'Armchair' },
  { id: 'bar1', x: 7.3, y: 3.85, tableId: 'bar', label: 'Bar Stool', isBar: true },
  { id: 'bar2', x: 8.6, y: 3.85, tableId: 'bar', label: 'Bar Stool', isBar: true },
  { id: 'bar3', x: 9.9, y: 3.85, tableId: 'bar', label: 'Bar Stool', isBar: true },
];

export const CASINO_SEATS: LayoutSeatDef[] = [
  { id: 'cbar1', x: 25.5, y: 5.05, tableId: 'bar', label: 'Cocktail Stool', isBar: true },
  { id: 'cbar2', x: 26.8, y: 5.05, tableId: 'bar', label: 'Cocktail Stool', isBar: true },
  { id: 'cbar3', x: 28.1, y: 5.05, tableId: 'bar', label: 'Cocktail Stool', isBar: true },
  { id: 'cl1', x: 25.4, y: 10.7, tableId: 'lounge-casino', label: 'VIP Lounge Chair' },
  { id: 'cl2', x: 27.4, y: 10.7, tableId: 'lounge-casino', label: 'VIP Lounge Chair' },
];

export interface LayoutCoinFlipSpot {
  tableId: string;
  label: string;
  x: number;
  y: number;
  headsX: number;
  headsY: number;
  tailsX: number;
  tailsY: number;
}

export const COINFLIP_SPOTS: LayoutCoinFlipSpot[] = [
  { tableId: 'cf-1', label: 'CoinFlip #1', x: 5.8, y: 19.2, headsX: 4.7, headsY: 19.2, tailsX: 6.9, tailsY: 19.2 },
  { tableId: 'cf-2', label: 'CoinFlip #2', x: 11.8, y: 19.2, headsX: 10.7, headsY: 19.2, tailsX: 12.9, tailsY: 19.2 },
  { tableId: 'cf-3', label: 'CoinFlip #3', x: 17.8, y: 19.2, headsX: 16.7, headsY: 19.2, tailsX: 18.9, tailsY: 19.2 },
  { tableId: 'cf-4', label: 'CoinFlip #4', x: 24.8, y: 19.2, headsX: 23.7, headsY: 19.2, tailsX: 25.9, tailsY: 19.2 },
];

export const OPEN_WORLD_STATION_LOCKS: Array<{
  key: OpenWorldStationKey;
  label: string;
  icon: string;
}> = [
  { key: 'minirace', label: 'Ball Race', icon: '🏁' },
  { key: 'slots', label: 'Rare Slots', icon: '🎰' },
  { key: 'wheel', label: 'Lucky Wheel', icon: '🎡' },
  { key: 'dice', label: 'Casino Dice', icon: '🎲' },
  { key: 'roulette', label: 'Roulette', icon: '🎯' },
  { key: 'coinflip', label: 'CoinFlip Tables', icon: '🪙' },
  { key: 'bank', label: 'Bank ATM Vault', icon: '🏧' },
  { key: 'bar', label: 'Happy Hour Bar', icon: '🍺' },
];
