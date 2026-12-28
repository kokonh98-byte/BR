import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  ArrowLeftRight,
  Beer,
  Compass,
  Feather,
  LogOut,
  Map as MapIcon,
  Minus,
  Plus,
  RotateCcw,
  Send,
  Smartphone,
  Smile,
  Users,
  X,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import {
  getEffectiveWheelSegments,
  getUserOwnedTradeableItems,
  OPEN_WORLD_EMOTES,
} from '../data/catalog';
import {
  hasAnyCommandPermission,
  hasStaffPermission,
  isStaffRank,
  type AtmLockStatus,
  type BallRaceColor,
  type BallRaceLiveState,
  type CoinFlipTableState,
  type DiceRollBroadcast,
  type FriendStatusEntry,
  type OpenWorldRoomId,
  type OpenWorldStationKey,
  type RouletteSpinBroadcast,
  type SlotsSpinBroadcast,
  type TradeItemRef,
  type UserProfile,
  type WheelSpinBroadcast,
  type WorldChatMessage,
  type WorldConfigPayload,
  type WorldPlayerState,
} from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';
import { SkinThumb } from './CharacterPreview';
import { StaffRankBadge, copyPlayerIdToClipboard, formatPlayerId } from './RankBadge';
import {
  BankStaffModal,
  CasinoStationModal,
  CoinFlipTableHud,
  FriendsPanelModal,
  type CasinoStationKind,
} from './OpenWorldModals';
import {
  type AnimatedWorldRig,
  type AvatarRig3D,
  type InteractTarget,
  type WorldCoinFlipSpot,
  type WorldSeatDef,
  animateAvatar3D,
  animateBartenders,
  animateFountainDroplets,
  getSeatCameraYaw,
  buildBallRaceTrack3D,
  buildCasinoFountain3D,
  buildCoinFlipTable3D,
  buildDiceTable3D,
  buildHappyHourBar3D,
  buildLuckyWheel3D,
  buildRareSlotMachine3D,
  buildRoomShell3D,
  buildRouletteTable3D,
  buildSeat3D,
  buildTealGlassTable3D,
  buildVipStage3D,
  buildWalkMarker3D,
  buildWallAtm3D,
  createAvatar3D,
  isAvatarAppearanceChanged,
  resolveWorldCollision,
  syncAtmScreens3D,
  syncAvatarBadge3D,
  syncStationScreens3D,
} from './world3d/models';
import { createContactShadowTexture } from './world3d/textures';
import {
  CASINO_SEATS,
  CASINO_STATIONS,
  COINFLIP_SPOTS,
  MARKET_SEATS,
  MARKET_STATIONS,
  OPEN_WORLD_ROOMS,
  getRoomDimensionsForId,
} from '../data/worldLayout';
import { ItemVisualTile } from './ItemVisualTile';

interface OpenWorldProps {
  roomId?: OpenWorldRoomId;
  user: UserProfile;
  token: string;
  socket: Socket | null;
  onUserUpdate: (u: UserProfile) => void;
  onLeave: () => void;
  onSwitchRoom: (next: OpenWorldRoomId) => void;
  onOpenShop: () => void;
  onOpenInventory: () => void;
  onOpenStreak: () => void;
  onInitiateTrade: (targetSocketId: string) => void;
  onInviteFriendTrade: (targetUsername: string) => void;
  onJoinFriendRoom?: (friend: FriendStatusEntry) => void;
}

const ROOM_OPTIONS: Array<{ id: OpenWorldRoomId; label: string }> = [
  { id: 'marketroom-a', label: 'Market A' },
  { id: 'marketroom-b', label: 'Market B' },
  { id: 'casino-a', label: 'Casino A' },
  { id: 'casino-b', label: 'Casino B' },
];

function getRoomDimensions(roomId: OpenWorldRoomId) {
  return getRoomDimensionsForId(roomId);
}

function getRoomMeta(roomId: OpenWorldRoomId) {
  if (roomId === 'casino-a' || roomId === 'casino-b') {
    const letter = roomId === 'casino-a' ? 'A' : 'B';
    return { title: `GRAND CASINO · ${letter}`, vipLabel: 'HIGH ROLLERS', theme: 'casino' as const };
  }
  const letter = roomId.split('-')[1]?.toUpperCase() || 'A';
  return { title: `MARKETROOMS · ${letter}`, vipLabel: 'VIP', theme: 'market' as const };
}

function getZoneLabel(x: number, y: number, roomId: OpenWorldRoomId): string {
  if (roomId.startsWith('casino')) {
    if (Math.hypot(x - 16.0, y - 11.8) < 3.2) return 'Golden Fountain Plaza';
    if (y <= 6 && x <= 7) return 'Lucky Wheel';
    if (y <= 6 && x >= 8 && x <= 15) return 'Rare Slots Wing';
    if (y <= 6 && x >= 16 && x <= 22) return 'Casino Dice';
    if (x >= 23 && y <= 7) return 'Cocktail Bar';
    if (y >= 16) return 'CoinFlip Alley';
    if (x <= 7 && y >= 8 && y <= 16) return 'Royal Roulette Wing';
    return `Casino Floor ${roomId === 'casino-b' ? 'B' : 'A'}`;
  }
  if (x >= 14.5 && y <= 7) return 'VIP Wheel & Stage';
  if (x <= 5.8 && y <= 5.0) return 'Wall ATM Vault';
  if (y <= 5.0 && x >= 6.0 && x <= 14.0) return 'Happy Hour Bar';
  if (x <= 10.0 && y >= 9.0) return 'Ball Race Arena';
  if (y >= 11.0 && x >= 10.0) return 'Chillout Lounge';
  return `MarketRooms ${roomId.split('-')[1]?.toUpperCase() || 'A'}`;
}

// Reusable module-level temporaries (Zero-GC render loop)
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();
const _rayNdc = new THREE.Vector2();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function OpenWorld({
  roomId = 'marketroom-a',
  user,
  token,
  socket,
  onUserUpdate,
  onLeave,
  onSwitchRoom,
  onOpenShop,
  onOpenInventory,
  onOpenStreak,
  onInitiateTrade,
  onInviteFriendTrade,
  onJoinFriendRoom,
}: OpenWorldProps) {
  const roomMeta = useMemo(() => getRoomMeta(roomId), [roomId]);
  const dims = useMemo(() => getRoomDimensions(roomId), [roomId]);
  const activeSeats = roomMeta.theme === 'casino' ? CASINO_SEATS : MARKET_SEATS;
  const canViewPlayerIds = isStaffRank(user.rank) || hasAnyCommandPermission(user);
  const isStaff = isStaffRank(user.rank);
  const [flyMode, setFlyMode] = useState(false);
  const flyModeRef = useRef(false);
  const flyHeightRef = useRef(0);
  const [flyHeightHud, setFlyHeightHud] = useState(0);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const [players, setPlayers] = useState<Record<string, WorldPlayerState>>({});
  const playersRef = useRef<Record<string, WorldPlayerState>>({});
  const socketRef = useRef<Socket | null>(socket);

  const initialSpawn = roomMeta.theme === 'casino' ? CASINO_STATIONS.spawn : MARKET_STATIONS.spawn;
  const myPosRef = useRef<{ x: number; y: number; targetX: number; targetY: number }>({
    x: initialSpawn.x,
    y: initialSpawn.y,
    targetX: initialSpawn.x,
    targetY: initialSpawn.y,
  });
  const [myMapPos, setMyMapPos] = useState<{ x: number; y: number }>({ x: initialSpawn.x, y: initialSpawn.y });
  const keysRef = useRef<Record<string, boolean>>({});
  const joystickRef = useRef<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false });
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyOriginRef = useRef<{ cx: number; cy: number } | null>(null);

  const [zoom, setZoom] = useState(1.0);
  const zoomRef = useRef(1.0);
  const camYawRef = useRef(0);
  const camPitchRef = useRef(0.56);

  const flagRef = useRef<{ x: number; y: number; ttl: number } | null>(null);
  const bubblesRef = useRef<Record<string, { text: string; until: number }>>({});
  const emotesRef = useRef<Record<string, { emoji: string; until: number }>>({});

  const [chatLog, setChatLog] = useState<WorldChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [chatChannel, setChatChannel] = useState<'public' | 'table'>('public');
  const worldChatBoxRef = useRef<HTMLDivElement | null>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<WorldPlayerState | null>(null);
  const [inspectPlayer, setInspectPlayer] = useState<WorldPlayerState | null>(null);
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffAmount, setStaffAmount] = useState('100');
  const [staffItemQuery, setStaffItemQuery] = useState('');
  const [staffItemQty, setStaffItemQty] = useState('1');
  const [showBigMap, setShowBigMap] = useState(false);
  const [showFriends, setShowFriends] = useState(false);
  const [showBankModal, setShowBankModal] = useState(false);
  const [showEmotes, setShowEmotes] = useState(false);
  const [showPhone, setShowPhone] = useState(false);
  const [showItemPicker, setShowItemPicker] = useState(false);
  const [showingItem, setShowingItem] = useState<TradeItemRef | null>(null);
  const [seatedAt, setSeatedAt] = useState<WorldSeatDef | null>(null);
  const seatedAtRef = useRef<WorldSeatDef | null>(null);
  const [stationModal, setStationModal] = useState<CasinoStationKind | null>(null);
  const [nearInteract, setNearInteract] = useState<InteractTarget | null>(null);
  const nearInteractRef = useRef<InteractTarget | null>(null);
  const [toast, setToast] = useState('');
  const [cursorStyle, setCursorStyle] = useState<'grab' | 'pointer'>('grab');

  const [cfTables, setCfTables] = useState<CoinFlipTableState[]>([]);
  const cfTablesRef = useRef<CoinFlipTableState[]>([]);
  const [cfHistory, setCfHistory] = useState<Array<'H' | 'T'>>([]);
  const [cfBanner, setCfBanner] = useState<{ result: 'heads' | 'tails'; winner: string } | null>(null);
  const [spectatingTableId, setSpectatingTableId] = useState<string | null>(null);

  const [liveWheel, setLiveWheel] = useState<WheelSpinBroadcast | null>(null);
  const [liveSlots, setLiveSlots] = useState<SlotsSpinBroadcast | null>(null);
  const [ballRaceState, setBallRaceState] = useState<BallRaceLiveState | null>(null);
  const [casinoBanner, setCasinoBanner] = useState<{
    kind: 'wheel' | 'slots';
    username: string;
    detail: string;
    reels?: string[];
    startedAt: number;
    durationMs: number;
  } | null>(null);
  const [worldNowMs, setWorldNowMs] = useState(() => Date.now());
  const [worldConfig, setWorldConfig] = useState<WorldConfigPayload>({
    ballRaceMultiplier: 4,
    lockedStations: {},
  });

  const wheelAnimRef = useRef<{
    activeUser: string | null;
    startAngle: number;
    targetAngle: number;
    startedAt: number;
    durationMs: number;
    rewardText: string | null;
  } | null>(null);
  const slotsAnimRef = useRef<{
    activeUser: string | null;
    reels: string[];
    winText: string | null;
    startedAt: number;
    durationMs: number;
  } | null>(null);
  const diceAnimRef = useRef<{ startedAt: number; durationMs: number } | null>(null);
  const rouletteAnimRef = useRef<{ startedAt: number; durationMs: number } | null>(null);
  const ballRaceRef = useRef<BallRaceLiveState | null>(null);
  const movementLockedRef = useRef(false);
  const modalOpenRef = useRef(false);
  const popupOpenRef = useRef(false);
  const selectedPlayerRef = useRef<WorldPlayerState | null>(null);
  selectedPlayerRef.current = selectedPlayer;

  const [zoneName, setZoneName] = useState(roomMeta.title);
  const [atmStatus, setAtmStatus] = useState<AtmLockStatus>({ occupiedBy: null, busy: false, pulseTs: 0 });
  const atmStatusRef = useRef<AtmLockStatus>({ occupiedBy: null, busy: false, pulseTs: 0 });
  const playerDrinksRef = useRef<Record<string, { id: string; untilMs: number; expiresPropMs: number; x: number; y: number }>>({});
  const drunkRef = useRef(0);
  const [drunkNow, setDrunkNow] = useState(() => Math.min(6, Math.max(0, user.drunkLevel || 0)));
  const seatedCoinFlipActiveRef = useRef(false);
  const rigRef = useRef<AnimatedWorldRig | null>(null);
  const ownTradeables = useMemo(() => getUserOwnedTradeableItems(user, { includeBlacklisted: true }), [user]);

  function computeLocalDrunk(u: UserProfile): number {
    const raw = Math.max(0, Math.min(6, Math.floor(u.drunkLevel || 0)));
    if (raw <= 0 || !u.drunkUpdatedAt) return 0;
    const decayed = Math.floor(Math.max(0, Date.now() - u.drunkUpdatedAt) / 45_000);
    return Math.max(0, raw - decayed);
  }

  useEffect(() => {
    const lvl = computeLocalDrunk(user);
    drunkRef.current = lvl;
    setDrunkNow(lvl);
  }, [user.drunkLevel, user.drunkUpdatedAt]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const lvl = computeLocalDrunk(user);
      if (lvl !== drunkRef.current) {
        drunkRef.current = lvl;
        setDrunkNow(lvl);
      }
    }, 3000);
    return () => window.clearInterval(id);
  }, [user]);

  useEffect(() => {
    const raceActive =
      Boolean(ballRaceState) &&
      (ballRaceState!.status === 'racing' ||
        (ballRaceState!.status === 'finished' &&
          Boolean(ballRaceState!.finishedAt) &&
          Date.now() - (ballRaceState!.finishedAt || 0) < 5200));
    const bannerActive =
      Boolean(casinoBanner) && Date.now() - casinoBanner!.startedAt < casinoBanner!.durationMs + 4200;
    if (!raceActive && !bannerActive) return;

    setWorldNowMs(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setWorldNowMs(now);
      if (casinoBanner && now - casinoBanner.startedAt >= casinoBanner.durationMs + 4200) {
        setCasinoBanner(null);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [ballRaceState, casinoBanner]);

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  useEffect(() => {
    cfTablesRef.current = cfTables;
  }, [cfTables]);
  useEffect(() => {
    seatedAtRef.current = seatedAt;
  }, [seatedAt]);

  useEffect(() => {
    const el = worldChatBoxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatLog]);

  function flash(text: string) {
    setToast(text);
    window.setTimeout(() => setToast(prev => (prev === text ? '' : prev)), 2800);
  }

  async function runWorldStaffAction(
    action: string,
    opts?: { amount?: number; itemQuery?: string; reason?: string },
  ) {
    if (!selectedPlayer || staffBusy) return;
    setStaffBusy(true);
    try {
      const res = await apiFetch<{ success: boolean; message?: string; targetUser?: Partial<WorldPlayerState> }>(
        '/api/world/admin/player-action',
        {
          method: 'POST',
          token,
          body: {
            target: selectedPlayer.playerId ? String(selectedPlayer.playerId) : selectedPlayer.username,
            action,
            amount: opts?.amount,
            itemQuery: opts?.itemQuery,
            reason: opts?.reason,
          },
        },
      );
      flash(res.message || 'Staff action applied.');
      if (res.targetUser) {
        setSelectedPlayer(prev =>
          prev
            ? {
                ...prev,
                trustPoints: res.targetUser?.trustPoints ?? prev.trustPoints,
                scamPoints: res.targetUser?.scamPoints ?? prev.scamPoints,
              }
            : null,
        );
      }
      if (action === 'kick' || action === 'ban') {
        setSelectedPlayer(null);
      }
    } catch (errVal) {
      flash(errVal instanceof Error ? errVal.message : 'Action failed');
    } finally {
      setStaffBusy(false);
    }
  }

  function standUpFromSeat() {
    if (!seatedAtRef.current) return;
    const prevSeat = seatedAtRef.current;
    setSeatedAt(null);
    seatedAtRef.current = null;
    // Step cleanly clear of bar stools and chairs without overlapping the seat collider
    const colliders = rigRef.current?.colliders || [];
    const candidates: Array<[number, number]> = prevSeat.isBar
      ? [
          [prevSeat.x, prevSeat.y + 1.05],
          [prevSeat.x - 0.95, prevSeat.y + 0.85],
          [prevSeat.x + 0.95, prevSeat.y + 0.85],
          [prevSeat.x, prevSeat.y + 1.25],
        ]
      : [
          [prevSeat.x, prevSeat.y - 0.96],
          [prevSeat.x, prevSeat.y + 0.96],
          [prevSeat.x + 0.96, prevSeat.y],
          [prevSeat.x - 0.96, prevSeat.y],
        ];
    let bestPos = { x: prevSeat.x, z: prevSeat.y + (prevSeat.isBar ? 1.05 : 0.92) };
    let bestClear = -1;
    for (const [cx, cy] of candidates) {
      const clampedX = Math.max(0.6, Math.min(dims.cols - 0.6, cx));
      const clampedZ = Math.max(0.6, Math.min(dims.rows - 0.6, cy));
      const resolved = colliders.length
        ? resolveWorldCollision(clampedX, clampedZ, colliders, 0.34)
        : { x: clampedX, z: clampedZ };
      const distFromSeat = Math.hypot(resolved.x - prevSeat.x, resolved.z - prevSeat.y);
      if (distFromSeat > bestClear) {
        bestClear = distFromSeat;
        bestPos = resolved;
      }
      if (distFromSeat >= 0.72) break;
    }
    const nx = Math.max(0.5, Math.min(dims.cols - 0.5, bestPos.x));
    const ny = Math.max(0.5, Math.min(dims.rows - 0.5, bestPos.z));
    myPosRef.current = { x: nx, y: ny, targetX: nx, targetY: ny };
    socketRef.current?.emit('world:sit', { seatId: null, x: nx, y: ny });
    socketRef.current?.emit('world:move', { x: nx, y: ny, targetX: nx, targetY: ny });
    flash('Stood up');
  }

  function requestOpenAtm() {
    if (
      seatedAtRef.current ||
      activeCoinFlipTable ||
      stationModal ||
      showBankModal ||
      showBigMap ||
      showFriends ||
      showItemPicker ||
      inspectPlayer
    ) {
      flash('Stand up or close your active panel before using the ATM!');
      return;
    }
    if (socketRef.current) {
      socketRef.current.emit('atm:acquire');
    } else {
      setShowBankModal(true);
    }
  }

  function clearResidualWalkAndKeys() {
    keysRef.current = {};
    joystickRef.current = { x: 0, y: 0, active: false };
    setJoyKnob({ x: 0, y: 0 });
    myPosRef.current.targetX = myPosRef.current.x;
    myPosRef.current.targetY = myPosRef.current.y;
    flagRef.current = null;
  }

  function walkTowardPoint(wx: number, wz: number, standOff = 1.65) {
    const px = myPosRef.current.x;
    const py = myPosRef.current.y;
    const dx = px - wx;
    const dz = py - wz;
    const dist = Math.hypot(dx, dz) || 1;
    let gx = wx + (dx / dist) * standOff;
    let gy = wz + (dz / dist) * standOff;
    if (rigRef.current) {
      const resolved = resolveWorldCollision(gx, gy, rigRef.current.colliders, 0.36);
      gx = resolved.x;
      gy = resolved.z;
    }
    gx = Math.max(0.5, Math.min(dims.cols - 0.5, Number(gx.toFixed(2))));
    gy = Math.max(0.5, Math.min(dims.rows - 0.5, Number(gy.toFixed(2))));
    myPosRef.current.targetX = gx;
    myPosRef.current.targetY = gy;
    flagRef.current = { x: gx, y: gy, ttl: 140 };
    socketRef.current?.emit('world:move', {
      x: myPosRef.current.x,
      y: myPosRef.current.y,
      targetX: gx,
      targetY: gy,
    });
  }

  function triggerInteract(target: InteractTarget) {
    // Hard lock: never trigger another station/seat/ATM while another panel or coinflip dock is open
    if (
      stationModal ||
      showBankModal ||
      showBigMap ||
      showFriends ||
      showItemPicker ||
      inspectPlayer ||
      activeCoinFlipTable
    ) {
      flash('Close your active panel before interacting elsewhere!');
      return;
    }

    if (target.kind === 'player') {
      sound.click();
      const p = playersRef.current[target.playerId];
      if (p && p.id !== socketRef.current?.id) {
        clearResidualWalkAndKeys();
        setSelectedPlayer(p);
      }
      return;
    }
    setSelectedPlayer(null);

    // If seated: only a Bar stool lets you open the Bar drink menu; all other systems require standing up first
    if (seatedAtRef.current) {
      const allowBarOrder =
        seatedAtRef.current.isBar && target.kind === 'station' && target.station === 'bar';
      if (!allowBarOrder) {
        flash('Stand up (Space) before using another station!');
        return;
      }
    }

    // Distance / proximity enforcement so distant clicks walk cleanly instead of teleport-opening
    const distToTarget = Math.hypot(target.wx - myPosRef.current.x, target.wz - myPosRef.current.y);
    const maxReach =
      target.kind === 'station'
        ? target.station === 'minirace'
          ? 4.3
          : target.station === 'bar'
            ? 3.9
            : 3.5
        : target.kind === 'coinflip'
          ? 3.2
          : target.kind === 'seat'
            ? 2.9
            : 3.5;

    if (!seatedAtRef.current && distToTarget > maxReach) {
      sound.click();
      walkTowardPoint(
        target.wx,
        target.wz,
        target.kind === 'station' && target.station === 'minirace' ? 2.4 : 1.65,
      );
      flash('Walking closer to interact...');
      return;
    }

    // Admin station lock enforcement
    if (!isStaffRank(user.rank)) {
      const lockKey: OpenWorldStationKey | null =
        target.kind === 'bank'
          ? 'bank'
          : target.kind === 'coinflip'
            ? 'coinflip'
            : target.kind === 'station'
              ? target.station
              : null;
      if (lockKey && worldConfig.lockedStations?.[lockKey]) {
        flash(`⚠️ ${target.label} is currently locked by Administrator.`);
        return;
      }
    }

    sound.click();
    if (target.kind === 'bank') {
      clearResidualWalkAndKeys();
      requestOpenAtm();
      return;
    }
    if (target.kind === 'station') {
      if (target.station === 'bar' && !seatedAtRef.current?.isBar) {
        flash('Sit on a bar stool first to order from the bartender!');
        return;
      }
      clearResidualWalkAndKeys();
      setStationModal(target.station);
      return;
    }
    if (target.kind === 'seat') {
      const occupant = Object.values(playersRef.current).find(
        p => p.id !== socketRef.current?.id && p.sittingAt === target.seatId,
      );
      if (occupant) {
        flash(`That seat is already occupied by ${occupant.username}!`);
        return;
      }
      clearResidualWalkAndKeys();
      setSpectatingTableId(null);
      myPosRef.current = { x: target.x, y: target.y, targetX: target.x, targetY: target.y };
      const seatObj: WorldSeatDef = {
        id: target.seatId,
        x: target.x,
        y: target.y,
        tableId: target.tableId,
        label: target.label.replace(/^Sit \(|\)$/g, ''),
        isBar: target.seatId.includes('bar'),
      };
      setSeatedAt(seatObj);
      seatedAtRef.current = seatObj;
      socketRef.current?.emit('world:sit', { seatId: target.seatId, x: target.x, y: target.y });
      flash(`Sat at ${seatObj.label} (Table Chat unlocked!)`);
      return;
    }
    if (target.kind === 'coinflip') {
      const table = cfTablesRef.current.find(t => t.tableId === target.tableId);
      const sideSlot = table?.[target.side];
      if (sideSlot?.socketId && sideSlot.socketId !== socketRef.current?.id) {
        if (isStaffRank(user.rank)) {
          clearResidualWalkAndKeys();
          socketRef.current?.emit('coinflip:spectate', { tableId: target.tableId });
        } else {
          flash(`That CoinFlip stool is already occupied by ${sideSlot.username || 'another player'}!`);
        }
        return;
      }
      clearResidualWalkAndKeys();
      setSpectatingTableId(null);
      setSeatedAt(null);
      seatedAtRef.current = null;
      myPosRef.current = { x: target.x, y: target.y, targetX: target.x, targetY: target.y };
      socketRef.current?.emit('coinflip:sit', {
        tableId: target.tableId,
        side: target.side,
        x: target.x,
        y: target.y,
      });
      flash(`Sat at ${target.tableId.toUpperCase()} — ${target.side.toUpperCase()}`);
    }
  }
  const triggerInteractRef = useRef(triggerInteract);
  triggerInteractRef.current = triggerInteract;

  // Socket lifecycle scoped to roomId
  useEffect(() => {
    setChatLog([
      {
        id: `welcome_${roomId}`,
        username: 'SYSTEM',
        text:
          roomMeta.theme === 'casino'
            ? `Welcome to ${roomMeta.title} (3D)! Use WASD / Joystick, drag to rotate camera, or click any 3D station.`
            : `Welcome to ${roomMeta.title} (3D)! Walk freely with WASD / Joystick or click stations & players.`,
        channel: 'system',
        ts: Date.now(),
      },
    ]);
    setSeatedAt(null);
    seatedAtRef.current = null;
    setSpectatingTableId(null);
    setCfTables([]);
    setCfBanner(null);
    setLiveWheel(null);
    setLiveSlots(null);
    setBallRaceState(null);
    ballRaceRef.current = null;
    wheelAnimRef.current = null;
    slotsAnimRef.current = null;
    diceAnimRef.current = null;
    rouletteAnimRef.current = null;
    camYawRef.current = 0;

    if (!socket) return;
    socket.emit('world:join', { roomId });

    const onState = (list: WorldPlayerState[]) => {
      const next: Record<string, WorldPlayerState> = {};
      for (const p of list) {
        next[p.id] = p;
        if (p.id === socket.id) {
          myPosRef.current = { x: p.x, y: p.y, targetX: p.targetX, targetY: p.targetY };
          if (!p.sittingAt && seatedAtRef.current) {
            setSeatedAt(null);
            seatedAtRef.current = null;
          }
        }
      }
      playersRef.current = next;
      setPlayers(next);
    };

    const onMoved = (d: {
      id: string;
      x: number;
      y: number;
      targetX: number;
      targetY: number;
      sittingAt: string | null;
      flying?: boolean;
      height?: number;
    }) => {
      const p = playersRef.current[d.id];
      if (!p) return;
      p.targetX = d.targetX;
      p.targetY = d.targetY;
      p.sittingAt = d.sittingAt;
      if (typeof d.flying === 'boolean') p.flying = d.flying;
      if (typeof d.height === 'number') p.height = d.height;
    };

    const onWorldError = (d: { message: string }) => {
      if (d?.message) flash(d.message);
    };

    const onChatHistory = (hist: WorldChatMessage[]) => {
      if (Array.isArray(hist)) {
        setChatLog(hist.slice(-50));
      }
    };

    const onChat = (msg: WorldChatMessage) => {
      setChatLog(prev => [...prev.slice(-39), msg]);
      if (msg.channel !== 'system') {
        bubblesRef.current[msg.username] = { text: msg.text, until: Date.now() + 4500 };
      }
    };

    const onClearChat = () => {
      setChatLog([]);
    };

    const onEmote = (d: { id: string; emote: string }) => {
      emotesRef.current[d.id] = { emoji: d.emote, until: Date.now() + 2600 };
    };

    const onAtmStatus = (st: AtmLockStatus) => {
      atmStatusRef.current = st;
      setAtmStatus(st);
    };

    const onAtmAcquired = (res: { ok: boolean; occupiedBy?: string }) => {
      if (res.ok) {
        setShowBankModal(true);
      } else {
        flash(`ATM is currently in use by ${res.occupiedBy || 'another player'} — please wait.`);
      }
    };

    const onPlayerDrink = (d: {
      id: string;
      drinkId: string;
      drinkName: string;
      drunkLevel: number;
      drunkUpdatedAt: number;
      drinkingUntil: number;
      serveDurationMs?: number;
      x?: number;
      y?: number;
    }) => {
      const wp = playersRef.current[d.id];
      if (wp) {
        wp.drunkLevel = d.drunkLevel;
        wp.drunkUpdatedAt = d.drunkUpdatedAt;
        wp.drinkKind = d.drinkId;
        wp.drinkingUntil = d.drinkingUntil;
      }
      const px = wp ? wp.x : d.x ?? myPosRef.current.x;
      const py = wp ? wp.y : d.y ?? myPosRef.current.y;
      playerDrinksRef.current[d.id] = {
        id: d.drinkId,
        untilMs: Date.now() + 5200,
        expiresPropMs: Date.now() + 14_000,
        x: px,
        y: py,
      };
      if (rigRef.current) {
        for (const b of rigRef.current.bartenders) {
          b.targetX = px;
          b.servingUntilMs = performance.now() + (d.serveDurationMs || 1400);
        }
      }
      if (d.id === socket.id) {
        drunkRef.current = d.drunkLevel;
        setDrunkNow(d.drunkLevel);
      }
    };

    const onWheelSpin = (d: WheelSpinBroadcast) => {
      sound.wheelSpin();
      const now = Date.now();
      setLiveWheel(d);
      setCasinoBanner({
        kind: 'wheel',
        username: d.username,
        detail: d.rewardText,
        startedAt: now,
        durationMs: d.durationMs || 2200,
      });
      const curZ = rigRef.current?.wheelDiscs[0]?.rotation.z || 0;
      const segCount = Math.max(1, getEffectiveWheelSegments().length);
      const step = (Math.PI * 2) / segCount;
      const targetCenter = d.segmentIndex * step + step / 2;
      const base = Math.ceil(curZ / (Math.PI * 2)) * (Math.PI * 2);
      wheelAnimRef.current = {
        activeUser: d.username,
        startAngle: curZ,
        targetAngle: base + Math.PI * 10 - targetCenter,
        startedAt: now,
        durationMs: d.durationMs || 2200,
        rewardText: d.rewardText,
      };
    };

    const onSlotsSpin = (d: SlotsSpinBroadcast) => {
      sound.diceRoll();
      if (d.wonItem || d.winBlue > 0 || d.winGold > 0) {
        window.setTimeout(() => sound.coin(d.winBlue > 0 || Boolean(d.wonItem)), d.durationMs || 1200);
      }
      const now = Date.now();
      setLiveSlots(d);
      const winText = d.wonItem
        ? `RARE: ${d.wonItem}`
        : d.winBlue > 0
          ? `+${d.winBlue} BLUE!`
          : d.winGold > 0
            ? `+${d.winGold} GOLD!`
            : 'NO MATCH';
      // Slots results are animated cleanly on the 3D marquee cabinet without HUD banner spam
      slotsAnimRef.current = {
        activeUser: d.username,
        reels: d.reels,
        winText,
        startedAt: now,
        durationMs: d.durationMs || 1400,
      };
    };

    const onDiceRoll = (d: DiceRollBroadcast) => {
      sound.diceRoll();
      if (d.won) {
        window.setTimeout(() => sound.coin(d.currency === 'blue'), Math.min(950, d.durationMs || 950));
      }
      diceAnimRef.current = { startedAt: Date.now(), durationMs: d.durationMs || 1100 };
    };

    const onRouletteSpin = (d: RouletteSpinBroadcast) => {
      sound.wheelSpin();
      if (d.won) {
        window.setTimeout(() => sound.coin(true), Math.min(1150, d.durationMs || 1150));
      }
      rouletteAnimRef.current = { startedAt: Date.now(), durationMs: d.durationMs || 1300 };
    };

    const onMiniRaceSync = (d: BallRaceLiveState) => {
      const prevStatus = ballRaceRef.current?.status;
      if (d.status === 'racing' && prevStatus !== 'racing') {
        sound.ballRaceStart();
      } else if (d.status === 'finished' && prevStatus === 'racing') {
        sound.roundEnd();
      }
      const serverElapsed =
        d.serverNow && d.startedAt ? Math.max(0, d.serverNow - d.startedAt) : 0;
      const normalized: BallRaceLiveState =
        d.status === 'racing' && d.startedAt > 0
          ? { ...d, startedAt: Date.now() - serverElapsed }
          : d;
      ballRaceRef.current = normalized;
      setBallRaceState(normalized);
    };

    const onWorldConfig = (cfg: WorldConfigPayload) => {
      if (cfg) setWorldConfig(cfg);
    };

    const onCoinFlipSync = (data: { tables: CoinFlipTableState[]; history: Array<'H' | 'T'> }) => {
      setCfTables(data.tables || []);
      setCfHistory(data.history || []);
    };

    const onCoinFlipResult = (res: { result: 'heads' | 'tails'; winnerUsername: string }) => {
      sound.buy();
      setCfBanner({ result: res.result, winner: res.winnerUsername });
      window.setTimeout(() => setCfBanner(null), 4500);
    };

    const onCoinFlipError = (d: { message: string }) => {
      flash(d.message || 'CoinFlip error');
    };

    const onCoinFlipSpectating = (d: { tableId: string }) => {
      setSpectatingTableId(d.tableId);
      flash(`Admin Spectating ${d.tableId.toUpperCase()}`);
    };

    // Initial fetch of world station locks & settings
    apiFetch<typeof worldConfig & { error?: unknown }>('/api/world/config')
      .then(d => {
        if (d && !d.error) setWorldConfig(d);
      })
      .catch(() => {});

    socket.on('world:state', onState);
    socket.on('world:player_moved', onMoved);
    socket.on('world:error', onWorldError);
    socket.on('world:chat', onChat);
    socket.on('world:chat_history', onChatHistory);
    socket.on('world:clear_chat', onClearChat);
    socket.on('world:player_emote', onEmote);
    socket.on('atm:status', onAtmStatus);
    socket.on('atm:acquired', onAtmAcquired);
    socket.on('world:player_drink', onPlayerDrink);
    socket.on('world:wheel_spin', onWheelSpin);
    socket.on('world:slots_spin', onSlotsSpin);
    socket.on('world:dice_roll', onDiceRoll);
    socket.on('world:roulette_spin', onRouletteSpin);
    socket.on('world:config', onWorldConfig);
    socket.on('world:minirace_sync', onMiniRaceSync);
    socket.on('coinflip:sync', onCoinFlipSync);
    socket.on('coinflip:result', onCoinFlipResult);
    socket.on('coinflip:error', onCoinFlipError);
    socket.on('coinflip:spectating', onCoinFlipSpectating);

    return () => {
      socket.emit('atm:release');
      socket.emit('world:leave');
      socket.off('world:state', onState);
      socket.off('world:player_moved', onMoved);
      socket.off('world:error', onWorldError);
      socket.off('world:chat', onChat);
      socket.off('world:chat_history', onChatHistory);
      socket.off('world:clear_chat', onClearChat);
      socket.off('world:player_emote', onEmote);
      socket.off('atm:status', onAtmStatus);
      socket.off('atm:acquired', onAtmAcquired);
      socket.off('world:player_drink', onPlayerDrink);
      socket.off('world:wheel_spin', onWheelSpin);
      socket.off('world:slots_spin', onSlotsSpin);
      socket.off('world:dice_roll', onDiceRoll);
      socket.off('world:roulette_spin', onRouletteSpin);
      socket.off('world:config', onWorldConfig);
      socket.off('world:minirace_sync', onMiniRaceSync);
      socket.off('coinflip:sync', onCoinFlipSync);
      socket.off('coinflip:result', onCoinFlipResult);
      socket.off('coinflip:error', onCoinFlipError);
      socket.off('coinflip:spectating', onCoinFlipSpectating);
    };
  }, [socket, roomId, roomMeta.theme, roomMeta.title]);

  // Keyboard WASD + E interact + M map + Space Stand Up shortcut
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
      const lower = e.key.toLowerCase();
      if (lower === 'm' && !e.repeat) {
        sound.click();
        setShowBigMap(v => !v);
        return;
      }
      if (lower === 'f' && !e.repeat && isStaff) {
        sound.click();
        const next = !flyModeRef.current;
        flyModeRef.current = next;
        setFlyMode(next);
        if (next) {
          flyHeightRef.current = Math.max(1.8, flyHeightRef.current);
          if (seatedAtRef.current) {
            standUpFromSeat();
          }
          flash('Flight Mode ON · Space = Up · Shift/C = Down · F = Off');
        } else {
          flyHeightRef.current = 0;
          setFlyHeightHud(0);
          socketRef.current?.emit('world:move', {
            x: Number(myPosRef.current.x.toFixed(2)),
            y: Number(myPosRef.current.y.toFixed(2)),
            targetX: Number(myPosRef.current.x.toFixed(2)),
            targetY: Number(myPosRef.current.y.toFixed(2)),
            flying: false,
            height: 0,
          });
          flash('Flight Mode OFF');
        }
        return;
      }
      if (lower === ' ' && !e.repeat && seatedAtRef.current) {
        e.preventDefault();
        standUpFromSeat();
        return;
      }
      if (lower === ' ' && flyModeRef.current && isStaff) {
        e.preventDefault();
      }
      if (lower === 'e' && !e.repeat && nearInteractRef.current) {
        triggerInteractRef.current(nearInteractRef.current);
        return;
      }
      if (e.key === 'Escape') {
        setShowBigMap(false);
        setShowFriends(false);
      }
      keysRef.current[lower] = true;
    };
    const up = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [isStaff]);

  // Main Three.js 3D Room Scene Lifecycle (scoped ONLY to roomId/theme/dims)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAniso = isSoftwareGl ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());

    const scene = new THREE.Scene();
    const skyColor = roomMeta.theme === 'casino' ? 0x12050a : 0x0c1624;
    scene.background = new THREE.Color(skyColor);
    scene.fog = new THREE.FogExp2(skyColor, 0.014);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      54,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      140,
    );

    // Balanced Architectural Studio Lighting Rig (<= 3 lights total)
    const hemi = new THREE.HemisphereLight(
      roomMeta.theme === 'casino' ? 0xfff1db : 0xe8f4ff,
      roomMeta.theme === 'casino' ? 0x2b0711 : 0x0f172a,
      1.05,
    );
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.55);
    keyLight.position.set(dims.cols * 0.72, 18, dims.rows * 0.85);
    keyLight.target.position.set(dims.cols / 2, 0, dims.rows / 2);
    scene.add(keyLight.target);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      const d = Math.max(dims.cols, dims.rows) * 0.65;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 45;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const accentLight = new THREE.PointLight(
      roomMeta.theme === 'casino' ? 0xf5c869 : 0x93c5fd,
      2.1,
      30,
      1.15,
    );
    accentLight.position.set(dims.cols / 2, 5.4, dims.rows / 2);
    scene.add(accentLight);

    const shadowTex = createContactShadowTexture();
    const rig: AnimatedWorldRig = {
      wheelDiscs: [],
      wheelSpinButtons: [],
      wheelStatusScreens: [],
      slotReels: [],
      slotLevers: [],
      slotScreens: [],
      raceBalls: [],
      raceScreens: [],
      diceMeshes: [],
      rouletteRotors: [],
      coinFlipNodes: [],
      fountainOrbs: [],
      fountainRings: [],
      fountainDroplets: [],
      bartenders: [],
      atmScreens: [],
      colliders: [],
      interactables: [],
    };
    rigRef.current = rig;

    // Assemble Room Shell & Furniture
    const shellGroup = buildRoomShell3D(dims.cols, dims.rows, roomMeta.theme, maxAniso);
    scene.add(shellGroup);

    const floorMeshes: THREE.Object3D[] = [];
    shellGroup.traverse(obj => {
      if (obj.userData?.isFloor) floorMeshes.push(obj);
    });

    if (roomMeta.theme === 'casino') {
      scene.add(buildLuckyWheel3D(CASINO_STATIONS.wheel.x, CASINO_STATIONS.wheel.y, maxAniso, shadowTex, rig));
      scene.add(buildRareSlotMachine3D(CASINO_STATIONS.slots.x, CASINO_STATIONS.slots.y, maxAniso, shadowTex, rig));
      scene.add(buildDiceTable3D(CASINO_STATIONS.dice.x, CASINO_STATIONS.dice.y, maxAniso, shadowTex, rig));
      scene.add(buildRouletteTable3D(CASINO_STATIONS.roulette.x, CASINO_STATIONS.roulette.y, maxAniso, shadowTex, rig));
      scene.add(buildHappyHourBar3D(CASINO_STATIONS.bar.x, CASINO_STATIONS.bar.y, 'COCKTAIL BAR', maxAniso, shadowTex, rig));
      scene.add(buildCasinoFountain3D(CASINO_STATIONS.fountain.x, CASINO_STATIONS.fountain.y, shadowTex, rig));
      scene.add(buildTealGlassTable3D(CASINO_STATIONS.glassTable.x, CASINO_STATIONS.glassTable.y, shadowTex, rig));
      for (const spot of COINFLIP_SPOTS) {
        scene.add(buildCoinFlipTable3D(spot, maxAniso, shadowTex, rig));
      }
    } else {
      scene.add(buildVipStage3D(MARKET_STATIONS.vipStage.x, MARKET_STATIONS.vipStage.y, maxAniso));
      scene.add(buildWallAtm3D(MARKET_STATIONS.bank.x, MARKET_STATIONS.bank.y, maxAniso, shadowTex, rig));
      scene.add(buildHappyHourBar3D(MARKET_STATIONS.bar.x, MARKET_STATIONS.bar.y, 'HAPPY HOUR BAR', maxAniso, shadowTex, rig));
      scene.add(buildLuckyWheel3D(MARKET_STATIONS.wheel.x, MARKET_STATIONS.wheel.y, maxAniso, shadowTex, rig));
      scene.add(buildRareSlotMachine3D(MARKET_STATIONS.slots.x, MARKET_STATIONS.slots.y, maxAniso, shadowTex, rig));
      scene.add(buildBallRaceTrack3D(MARKET_STATIONS.minirace.x, MARKET_STATIONS.minirace.y, maxAniso, shadowTex, rig));
      scene.add(buildTealGlassTable3D(MARKET_STATIONS.glassTableA.x, MARKET_STATIONS.glassTableA.y, shadowTex, rig));
      scene.add(buildTealGlassTable3D(MARKET_STATIONS.glassTableB.x, MARKET_STATIONS.glassTableB.y, shadowTex, rig));
    }

    for (const seat of activeSeats) {
      scene.add(buildSeat3D(seat, shadowTex, rig));
    }

    const walkMarker = buildWalkMarker3D();
    scene.add(walkMarker);

    // Pre-compile shaders on hardware GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Dynamic avatar registry
    const avatarMap = new Map<string, AvatarRig3D>();
    const raycaster = new THREE.Raycaster();

    // Pointer Drag Orbit + Click Raycast (strictly scoped to WebGL canvas!)
    let dragStart: {
      x: number;
      y: number;
      yaw: number;
      pitch: number;
      moved: boolean;
      startedOnCanvas: boolean;
    } | null = null;
    let lastHoverCheck = 0;

    const extractInteractTarget = (hitObj: THREE.Object3D | null): InteractTarget | null => {
      let cur: THREE.Object3D | null = hitObj;
      while (cur) {
        if (cur.userData?.interact) return cur.userData.interact as InteractTarget;
        cur = cur.parent;
      }
      return null;
    };

    const getPickTargets = (): THREE.Object3D[] => {
      const list: THREE.Object3D[] = [];
      for (const item of rig.interactables) list.push(item.root);
      const mySid = socketRef.current?.id;
      for (const [pid, av] of avatarMap.entries()) {
        if (pid !== mySid) list.push(av.root);
      }
      return list;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.target !== renderer.domElement) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      dragStart = {
        x: e.clientX,
        y: e.clientY,
        yaw: camYawRef.current,
        pitch: camPitchRef.current,
        moved: false,
        startedOnCanvas: true,
      };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (dragStart) {
        const dx = e.clientX - dragStart.x;
        const dy = e.clientY - dragStart.y;
        if (Math.hypot(dx, dy) > 6) {
          dragStart.moved = true;
        }
        const isSeatedNow = Boolean(
          seatedAtRef.current ||
            seatedCoinFlipActiveRef.current ||
            (socketRef.current?.id && playersRef.current[socketRef.current.id]?.sittingAt),
        );
        if (dragStart.moved && !isSeatedNow) {
          camYawRef.current = dragStart.yaw - dx * 0.0065;
          camPitchRef.current = Math.max(0.26, Math.min(0.92, dragStart.pitch + dy * 0.0045));
        }
        return;
      }

      if (e.target !== renderer.domElement) return;
      if (modalOpenRef.current || popupOpenRef.current) {
        setCursorStyle('grab');
        return;
      }
      const now = performance.now();
      if (now - lastHoverCheck < 75) return;
      lastHoverCheck = now;
      const rect = renderer.domElement.getBoundingClientRect();
      _rayNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _rayNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_rayNdc, camera);
      const hits = raycaster.intersectObjects(getPickTargets(), true);
      if (hits.length > 0 && seatedAtRef.current) {
        const t = extractInteractTarget(hits[0].object);
        const allow = Boolean(seatedAtRef.current.isBar && t?.kind === 'station' && t.station === 'bar');
        setCursorStyle(allow ? 'pointer' : 'grab');
        return;
      }
      setCursorStyle(hits.length > 0 ? 'pointer' : 'grab');
    };

    const onPointerUp = (e: PointerEvent) => {
      const start = dragStart;
      dragStart = null;
      if (!start || !start.startedOnCanvas || start.moved) return;
      if (e.target !== renderer.domElement) return;

      // Never trigger floor movement or remote stations when any modal/table is active
      if (modalOpenRef.current) return;

      // Clicking empty canvas dismisses floating popups (Phone / Emotes / Player Card) WITHOUT moving the stickman
      if (popupOpenRef.current) {
        setShowPhone(false);
        setShowEmotes(false);
        setSelectedPlayer(null);
        return;
      }

      const rect = renderer.domElement.getBoundingClientRect();
      _rayNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _rayNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_rayNdc, camera);

      const hits = raycaster.intersectObjects(getPickTargets(), true);
      if (hits.length > 0) {
        const target = extractInteractTarget(hits[0].object);
        if (target) {
          triggerInteractRef.current(target);
          return;
        }
      }

      // Lock click-to-walk whenever seated or inside any game/station/info panel
      if (movementLockedRef.current || seatedAtRef.current) return;

      const floorHits = raycaster.intersectObjects(floorMeshes, false);
      if (floorHits.length > 0) {
        const pt = floorHits[0].point;
        const gx = Math.max(0.5, Math.min(dims.cols - 0.5, Number(pt.x.toFixed(2))));
        const gy = Math.max(0.5, Math.min(dims.rows - 0.5, Number(pt.z.toFixed(2))));
        setSelectedPlayer(null);
        myPosRef.current.targetX = gx;
        myPosRef.current.targetY = gy;
        flagRef.current = { x: gx, y: gy, ttl: 120 };
        socketRef.current?.emit('world:move', {
          x: myPosRef.current.x,
          y: myPosRef.current.y,
          targetX: gx,
          targetY: gy,
          flying: flyModeRef.current && isStaff,
          height: flyModeRef.current && isStaff ? Number(flyHeightRef.current.toFixed(2)) : 0,
        });
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom(z => {
        const next = Math.max(0.72, Math.min(1.35, Number((z - e.deltaY * 0.0009).toFixed(2))));
        zoomRef.current = next;
        return next;
      });
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Initialize camera behind spawn immediately so first frame is clean
    const startDist = 8.4 / Math.max(0.72, Math.min(1.35, zoomRef.current));
    const initPitch = Math.max(0.26, Math.min(0.92, camPitchRef.current));
    camera.position.set(
      Math.max(0.28, Math.min(dims.cols - 0.28, myPosRef.current.x + Math.sin(camYawRef.current) * Math.cos(initPitch) * startDist)),
      Math.max(1.65, Math.min(3.65, Math.sin(initPitch) * startDist + 1.15)),
      Math.max(0.28, Math.min(dims.rows - 0.28, myPosRef.current.y + Math.cos(camYawRef.current) * Math.cos(initPitch) * startDist)),
    );
    _lookGoal.set(myPosRef.current.x, 1.02, myPosRef.current.y);
    camera.lookAt(_lookGoal);

    let frameId = 0;
    let disposed = false;
    let prevMs = performance.now();
    let lastMoveEmit = 0;
    let lastUiSync = 0;
    let lastZoneStr = '';
    let lastNearKey = '';

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function tick() {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min(0.08, Math.max(0.005, (nowMs - prevMs) / 1000));
      prevMs = nowMs;
      const nowSec = nowMs * 0.001;
      const dateNow = Date.now();

      // 1. Camera-relative WASD / Virtual Joystick Input (Locked while seated or in any modal/game)
      const isMoveLocked = movementLockedRef.current || Boolean(seatedAtRef.current);
      let inputRight = 0;
      let inputFwd = 0;
      if (!isMoveLocked) {
        const k = keysRef.current;
        if (k.w || k.arrowup) inputFwd += 1;
        if (k.s || k.arrowdown) inputFwd -= 1;
        if (k.d || k.arrowright) inputRight += 1;
        if (k.a || k.arrowleft) inputRight -= 1;

        const joy = joystickRef.current;
        if (joy.active && (Math.abs(joy.x) > 0.08 || Math.abs(joy.y) > 0.08)) {
          inputRight += joy.x;
          inputFwd -= joy.y;
        }
      }

      const isFlyingSelf = flyModeRef.current && isStaff && !seatedAtRef.current;
      let verticalMoved = false;
      if (isFlyingSelf && !isMoveLocked) {
        const k = keysRef.current;
        const prevH = flyHeightRef.current;
        if (k[' ']) flyHeightRef.current = Math.min(12, flyHeightRef.current + 4.4 * dt);
        if (k.shift || k.c) flyHeightRef.current = Math.max(0, flyHeightRef.current - 4.4 * dt);
        if (Math.abs(flyHeightRef.current - prevH) > 0.005) {
          verticalMoved = true;
          setFlyHeightHud(Number(flyHeightRef.current.toFixed(1)));
        }
      } else if (!isFlyingSelf && flyHeightRef.current > 0) {
        flyHeightRef.current = 0;
        setFlyHeightHud(0);
      }

      const inputMag = Math.hypot(inputRight, inputFwd);
      if (isMoveLocked) {
        myPosRef.current.targetX = myPosRef.current.x;
        myPosRef.current.targetY = myPosRef.current.y;
        flagRef.current = null;
      } else if (inputMag > 0.05 || verticalMoved) {
        if (inputMag > 0.05) {
          const nr = inputRight / Math.max(1, inputMag);
          const nf = inputFwd / Math.max(1, inputMag);
          const yaw = camYawRef.current;
          const worldDx = nr * Math.cos(yaw) - nf * Math.sin(yaw);
          const worldDz = -nr * Math.sin(yaw) - nf * Math.cos(yaw);
          const speed = (isFlyingSelf ? 8.2 : 5.6) * dt;

          const rawX = Math.max(0.5, Math.min(dims.cols - 0.5, myPosRef.current.x + worldDx * speed));
          const rawY = Math.max(0.5, Math.min(dims.rows - 0.5, myPosRef.current.y + worldDz * speed));
          if (isFlyingSelf && flyHeightRef.current > 1.2) {
            myPosRef.current.x = rawX;
            myPosRef.current.y = rawY;
          } else {
            const resolved = resolveWorldCollision(rawX, rawY, rig.colliders, 0.34);
            myPosRef.current.x = Math.max(0.5, Math.min(dims.cols - 0.5, resolved.x));
            myPosRef.current.y = Math.max(0.5, Math.min(dims.rows - 0.5, resolved.z));
          }
          myPosRef.current.targetX = myPosRef.current.x;
          myPosRef.current.targetY = myPosRef.current.y;
          flagRef.current = null;
        }

        if (nowMs - lastMoveEmit > 75 && socketRef.current) {
          lastMoveEmit = nowMs;
          socketRef.current.emit('world:move', {
            x: Number(myPosRef.current.x.toFixed(2)),
            y: Number(myPosRef.current.y.toFixed(2)),
            targetX: Number(myPosRef.current.x.toFixed(2)),
            targetY: Number(myPosRef.current.y.toFixed(2)),
            flying: isFlyingSelf,
            height: isFlyingSelf ? Number(flyHeightRef.current.toFixed(2)) : 0,
          });
        }
      } else {
        const dx = myPosRef.current.targetX - myPosRef.current.x;
        const dy = myPosRef.current.targetY - myPosRef.current.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.05) {
          const step = Math.min(dist, (isFlyingSelf ? 7.6 : 5.4) * dt);
          const rawX = myPosRef.current.x + (dx / dist) * step;
          const rawY = myPosRef.current.y + (dy / dist) * step;
          if (isFlyingSelf && flyHeightRef.current > 1.2) {
            myPosRef.current.x = Math.max(0.5, Math.min(dims.cols - 0.5, rawX));
            myPosRef.current.y = Math.max(0.5, Math.min(dims.rows - 0.5, rawY));
          } else {
            const resolved = resolveWorldCollision(rawX, rawY, rig.colliders, 0.34);
            myPosRef.current.x = Math.max(0.5, Math.min(dims.cols - 0.5, resolved.x));
            myPosRef.current.y = Math.max(0.5, Math.min(dims.rows - 0.5, resolved.z));
          }
        }
      }

      // 1b. Update Chase Camera FIRST (locked straight forward when seated, slid laterally near walls when walking)
      const mySidPre = socketRef.current?.id;
      const activeSeatId =
        seatedAtRef.current?.id ||
        (mySidPre && playersRef.current[mySidPre]?.sittingAt) ||
        null;
      if (activeSeatId) {
        const targetSeatYaw = getSeatCameraYaw(activeSeatId);
        const yawDiff = Math.atan2(
          Math.sin(targetSeatYaw - camYawRef.current),
          Math.cos(targetSeatYaw - camYawRef.current),
        );
        camYawRef.current += yawDiff * Math.min(1, dt * 11);
        camPitchRef.current = THREE.MathUtils.damp(camPitchRef.current, 0.36, 11, dt);
      }
      const dist = 8.4 / Math.max(0.72, Math.min(1.35, zoomRef.current));
      const yaw = camYawRef.current;
      const pitch = Math.max(0.26, Math.min(0.92, camPitchRef.current));
      const horiz = Math.cos(pitch) * dist;
      const vert = Math.sin(pitch) * dist + 1.15;

      const dirX = Math.sin(yaw);
      const dirZ = Math.cos(yaw);
      const wallMargin = 0.28;
      const px = myPosRef.current.x;
      const pz = myPosRef.current.y;

      let camX = Math.max(wallMargin, Math.min(dims.cols - wallMargin, px + dirX * horiz));
      let camZ = Math.max(wallMargin, Math.min(dims.rows - wallMargin, pz + dirZ * horiz));

      const minHoriz = 2.55;
      const dxC = camX - px;
      const dzC = camZ - pz;
      const dHoriz = Math.hypot(dxC, dzC);
      if (dHoriz < minHoriz) {
        const hitXWall =
          px + dirX * horiz < wallMargin + 0.05 || px + dirX * horiz > dims.cols - wallMargin - 0.05;
        const hitZWall =
          pz + dirZ * horiz < wallMargin + 0.05 || pz + dirZ * horiz > dims.rows - wallMargin - 0.05;
        const roomCx = dims.cols * 0.5;
        const roomCz = dims.rows * 0.5;
        if (hitXWall && !hitZWall) {
          const signZ = Math.abs(dzC) > 0.2 ? Math.sign(dzC) : pz <= roomCz ? 1 : -1;
          const neededZ = Math.sqrt(Math.max(0, minHoriz * minHoriz - dxC * dxC));
          camZ = Math.max(wallMargin, Math.min(dims.rows - wallMargin, pz + signZ * neededZ));
        } else if (hitZWall && !hitXWall) {
          const signX = Math.abs(dxC) > 0.2 ? Math.sign(dxC) : px <= roomCx ? 1 : -1;
          const neededX = Math.sqrt(Math.max(0, minHoriz * minHoriz - dzC * dzC));
          camX = Math.max(wallMargin, Math.min(dims.cols - wallMargin, px + signX * neededX));
        } else {
          const toCenterX = roomCx - px;
          const toCenterZ = roomCz - pz;
          const toCenterLen = Math.max(0.01, Math.hypot(toCenterX, toCenterZ));
          camX = Math.max(wallMargin, Math.min(dims.cols - wallMargin, px + (toCenterX / toCenterLen) * minHoriz));
          camZ = Math.max(wallMargin, Math.min(dims.rows - wallMargin, pz + (toCenterZ / toCenterLen) * minHoriz));
        }
      }

      const finalHoriz = Math.max(1.2, Math.hypot(camX - px, camZ - pz));
      const zoomRatio = horiz > 0.01 ? Math.min(1, finalHoriz / horiz) : 1;
      const selfElev = flyModeRef.current && isStaff && !seatedAtRef.current ? flyHeightRef.current : 0;
      const clampedVert = Math.max(1.65, Math.min(16, 1.15 + selfElev + (vert - 1.15) * (0.45 + 0.55 * zoomRatio)));

      _camGoal.set(camX, clampedVert, camZ);
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, 9, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y, 9, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, 9, dt);

      _lookGoal.x = THREE.MathUtils.damp(_lookGoal.x, px, 11, dt);
      _lookGoal.y = 1.02 + selfElev;
      _lookGoal.z = THREE.MathUtils.damp(_lookGoal.z, pz, 11, dt);
      camera.lookAt(_lookGoal);

      // Progressive drunk camera sway after 3+ drinks
      if (drunkRef.current >= 3) {
        const drunkIntensity = Math.min(1, (drunkRef.current - 2) / 4);
        camera.rotation.z += Math.sin(nowSec * 1.45) * 0.055 * drunkIntensity;
      }

      // 2. Sync & Animate Live Players + Dressed Stickman + Pets (always facing actual camera.position so never thin!)
      const currentPlayers = playersRef.current;
      const mySid = socketRef.current?.id;
      if (mySid && currentPlayers[mySid]) {
        currentPlayers[mySid].x = myPosRef.current.x;
        currentPlayers[mySid].y = myPosRef.current.y;
        currentPlayers[mySid].targetX = myPosRef.current.targetX;
        currentPlayers[mySid].targetY = myPosRef.current.targetY;
        currentPlayers[mySid].drunkLevel = drunkRef.current;
        currentPlayers[mySid].flying = isFlyingSelf;
        currentPlayers[mySid].height = selfElev;
      }

      for (const [pid, av] of avatarMap.entries()) {
        const p = currentPlayers[pid];
        if (!p || isAvatarAppearanceChanged(av, p)) {
          scene.remove(av.root);
          av.badgeTexture.dispose();
          av.stickmanTexture.dispose();
          av.root.traverse(obj => {
            const mesh = obj as THREE.Mesh;
            mesh.geometry?.dispose();
            if (Array.isArray(mesh.material)) mesh.material.forEach(m => m.dispose());
            else mesh.material?.dispose();
          });
          avatarMap.delete(pid);
        }
      }

      for (const p of Object.values(currentPlayers)) {
        const isSelf = p.id === mySid;
        let av = avatarMap.get(p.id);
        if (!av) {
          av = createAvatar3D(p, isSelf, shadowTex);
          scene.add(av.root);
          avatarMap.set(p.id, av);
        }

        if (!isSelf) {
          const pdx = p.targetX - p.x;
          const pdy = p.targetY - p.y;
          const pDist = Math.hypot(pdx, pdy);
          if (pDist > 0.04) {
            const step = Math.min(pDist, 5.4 * dt);
            p.x += (pdx / pDist) * step;
            p.y += (pdy / pDist) * step;
          }
        }

        const targetElev = p.flying ? Math.max(0, p.height || 0) : 0;
        const curElev = av.root.position.y;
        const smoothElev = isSelf ? targetElev : THREE.MathUtils.damp(curElev, targetElev, 10, dt);
        av.root.position.set(p.x, smoothElev, p.y);
        const moving = Math.hypot(p.targetX - p.x, p.targetY - p.y) > 0.07 || (isSelf && inputMag > 0.05);
        const seated = Boolean(p.sittingAt) || (isSelf && Boolean(seatedAtRef.current));
        const dr = playerDrinksRef.current[p.id];
        const activeSip = dr && dr.expiresPropMs > dateNow ? { id: dr.id, untilMs: dr.untilMs, expiresPropMs: dr.expiresPropMs } : null;
        const playerDrunk = isSelf ? drunkRef.current : p.drunkLevel || 0;
        const faceYaw = Math.atan2(camera.position.x - p.x, camera.position.z - p.y);
        animateAvatar3D(av, p, faceYaw, nowMs, nowSec, moving, seated, activeSip, playerDrunk, dateNow);

        const bubble = bubblesRef.current[p.username];
        const chatStr = bubble && bubble.until > dateNow ? bubble.text : undefined;
        const em = emotesRef.current[p.id];
        const emoteStr = em && em.until > dateNow ? em.emoji : undefined;
        syncAvatarBadge3D(av, p, isSelf, chatStr, emoteStr);
      }

      // Prune expired active sip states cleanly (drinks render exclusively in the player's hands)
      for (const [pid, rec] of Object.entries(playerDrinksRef.current)) {
        if (rec.expiresPropMs <= dateNow) {
          delete playerDrinksRef.current[pid];
        }
      }

      // 3. Animate 3D World Props, Real-Time Casino Stations, Fountain Droplets, Bartenders & ATM Screen
      syncAtmScreens3D(rig, atmStatusRef.current, dateNow);

      // Lucky Wheel live room spin
      const wAnim = wheelAnimRef.current;
      let wheelOpts: { activeUser?: string | null; spinning?: boolean; rewardText?: string | null } = {};
      if (wAnim) {
        const wElapsed = dateNow - wAnim.startedAt;
        if (wElapsed < wAnim.durationMs) {
          const wp = Math.max(0, wElapsed / wAnim.durationMs);
          const eased = 1 - Math.pow(1 - wp, 3);
          const curRot = wAnim.startAngle + (wAnim.targetAngle - wAnim.startAngle) * eased;
          for (const w of rig.wheelDiscs) w.rotation.z = curRot;
          const press = wp < 0.18 ? Math.sin((wp / 0.18) * Math.PI) * 0.07 : 0;
          for (const btn of rig.wheelSpinButtons) btn.position.y = 0.72 - press;
          wheelOpts = { activeUser: wAnim.activeUser, spinning: true, rewardText: null };
        } else if (wElapsed < wAnim.durationMs + 4200) {
          for (const w of rig.wheelDiscs) w.rotation.z = wAnim.targetAngle;
          for (const btn of rig.wheelSpinButtons) btn.position.y = 0.72;
          wheelOpts = { activeUser: wAnim.activeUser, spinning: false, rewardText: wAnim.rewardText };
        } else {
          wheelAnimRef.current = null;
        }
      }
      if (!wheelAnimRef.current) {
        for (const w of rig.wheelDiscs) w.rotation.z += dt * 0.35;
        for (const btn of rig.wheelSpinButtons) btn.position.y = 0.72;
      }

      // Rare Slots live room lever pull & staggered reel stops
      const sAnim = slotsAnimRef.current;
      let slotsOpts: { activeUser?: string | null; reels?: string[]; winText?: string | null; spinning?: boolean } = {};
      if (sAnim) {
        const sElapsed = dateNow - sAnim.startedAt;
        const sp = Math.min(1, Math.max(0, sElapsed / sAnim.durationMs));
        const leverPull = sp < 0.22 ? (sp / 0.22) * 0.78 : Math.max(0, 0.78 * (1 - (sp - 0.22) / 0.35));
        for (const lv of rig.slotLevers) lv.rotation.x = 0.2 + leverPull;
        if (sElapsed < sAnim.durationMs) {
          for (let i = 0; i < rig.slotReels.length; i++) {
            const stopAt = [0.46, 0.72, 0.96][i % 3];
            if (sp < stopAt) {
              rig.slotReels[i].rotation.x += dt * (20 + (i % 3) * 3.5);
            }
          }
          slotsOpts = { activeUser: sAnim.activeUser, spinning: true, reels: sAnim.reels };
        } else if (sElapsed < sAnim.durationMs + 4200) {
          slotsOpts = {
            activeUser: sAnim.activeUser,
            spinning: false,
            reels: sAnim.reels,
            winText: sAnim.winText,
          };
        } else {
          slotsAnimRef.current = null;
        }
      }
      if (!slotsAnimRef.current) {
        for (const lv of rig.slotLevers) lv.rotation.x = 0.2;
        for (let i = 0; i < rig.slotReels.length; i++) {
          rig.slotReels[i].rotation.x += dt * (0.65 + (i % 3) * 0.2);
        }
      }

      // Live Room Ball Race 3D oval animation (2.5s start gate + 10s sprint) & scoreboard
      const br = ballRaceRef.current;
      let brTotalBlue = 0;
      let brReadyCount = 0;
      if (br) {
        for (let i = 0; i < br.bets.length; i++) {
          brTotalBlue += br.bets[i].betBlue || 0;
          if (br.bets[i].ready) brReadyCount++;
        }
      }
      let raceOpts: {
        status: 'idle' | 'lobby' | 'racing' | 'finished';
        secondsLeft: number;
        leader: string | null;
        betCount: number;
        readyCount?: number;
        totalBlue?: number;
        multiplier?: number;
        winner: string | null;
      } = {
        status: 'idle',
        secondsLeft: 0,
        leader: null,
        betCount: 0,
        readyCount: 0,
        totalBlue: 0,
        multiplier: br?.multiplier || 4,
        winner: null,
      };

      if (br && br.status === 'racing') {
        const gateMs = br.countdownMs ?? 2500;
        const brElapsed = Math.max(0, dateNow - br.startedAt);
        const sprintTotal = Math.max(1000, (br.durationMs || 12_500) - gateMs);
        const sprintElapsed = Math.max(0, brElapsed - gateMs);
        const brT = Math.min(1, sprintElapsed / sprintTotal);
        let bestProg = -1;
        let leaderCol: BallRaceColor | null = null;
        for (const rb of rig.raceBalls) {
          const kf = br.lanes?.[rb.color];
          let pct = 0;
          if (brElapsed >= gateMs && kf && kf.length > 0) {
            const idx = brT * (kf.length - 1);
            const lo = Math.floor(idx);
            const hi = Math.min(kf.length - 1, lo + 1);
            pct = kf[lo] + (kf[hi] - kf[lo]) * (idx - lo);
          }
          if (pct > bestProg) {
            bestProg = pct;
            leaderCol = rb.color;
          }
          const frac = Math.min(1, Math.max(0, pct / 100));
          rb.mesh.position.x = rb.startX + (rb.finishX - rb.startX) * frac;
          rb.mesh.position.z = rb.laneZ;
          rb.mesh.rotation.z = brElapsed < gateMs ? Math.sin(nowSec * 18) * 0.2 : -(rb.mesh.position.x - rb.startX) * 3;
        }
        raceOpts = {
          status: 'racing',
          secondsLeft: Math.max(0, ((br.durationMs || 12_500) - brElapsed) / 1000),
          leader: brElapsed < gateMs ? null : leaderCol,
          betCount: br.bets.length,
          readyCount: brReadyCount,
          totalBlue: brTotalBlue,
          multiplier: br.multiplier,
          winner: null,
        };
      } else if (br && br.status === 'finished') {
        for (const rb of rig.raceBalls) {
          const isWinner = br.winner === rb.color;
          const kf = br.lanes?.[rb.color];
          const finalPct = kf && kf.length > 0 ? kf[kf.length - 1] : isWinner ? 100 : 88;
          const frac = Math.min(1, Math.max(0, finalPct / 100));
          rb.mesh.position.x = rb.startX + (rb.finishX - rb.startX) * frac;
          rb.mesh.position.z = rb.laneZ;
        }
        raceOpts = {
          status: 'finished',
          secondsLeft: 0,
          leader: br.winner,
          betCount: br.bets.length,
          readyCount: brReadyCount,
          totalBlue: brTotalBlue,
          multiplier: br.multiplier,
          winner: br.winner,
        };
      } else {
        for (const rb of rig.raceBalls) {
          rb.mesh.position.x = rb.startX;
          rb.mesh.position.z = rb.laneZ;
          rb.mesh.rotation.z = 0;
        }
        if (br && br.status === 'lobby') {
          raceOpts = {
            status: 'lobby',
            secondsLeft: 0,
            leader: null,
            betCount: br.bets.length,
            readyCount: brReadyCount,
            totalBlue: brTotalBlue,
            multiplier: br.multiplier,
            winner: null,
          };
        }
      }

      // Dice & Roulette real-time room activity bursts
      const diceBusyNow = diceAnimRef.current && dateNow - diceAnimRef.current.startedAt < diceAnimRef.current.durationMs;
      if (diceAnimRef.current && !diceBusyNow) diceAnimRef.current = null;
      for (let i = 0; i < rig.diceMeshes.length; i++) {
        const die = rig.diceMeshes[i];
        die.rotation.y += dt * (diceBusyNow ? 14 : 0.9 + i * 0.3);
        die.rotation.x = diceBusyNow ? die.rotation.x + dt * 11 : 0;
        die.position.y = diceBusyNow
          ? 1.48 + Math.abs(Math.sin(nowSec * 14 + i)) * 0.24
          : 1.38 + Math.sin(nowSec * 3 + i) * 0.06;
      }

      const rAnim = rouletteAnimRef.current;
      let rouletteMult = 0.9;
      if (rAnim) {
        const rElapsed = dateNow - rAnim.startedAt;
        if (rElapsed < rAnim.durationMs) {
          const rp = rElapsed / rAnim.durationMs;
          rouletteMult = 0.9 + 14 * (1 - rp);
        } else {
          rouletteAnimRef.current = null;
        }
      }
      for (const rotor of rig.rouletteRotors) rotor.rotation.y += dt * rouletteMult;

      for (const fo of rig.fountainOrbs) {
        fo.rotation.y = nowSec * 0.8;
        fo.position.y = 2.02 + Math.sin(nowSec * 2.2) * 0.05;
      }
      for (const fr of rig.fountainRings) {
        const s = 0.85 + ((nowSec * 0.5) % 0.6);
        fr.scale.set(s, s, 1);
      }
      animateFountainDroplets(rig, nowSec);
      animateBartenders(rig, camYawRef.current, nowMs, nowSec, dt, camera.position.x, camera.position.z);
      syncStationScreens3D(rig, { wheel: wheelOpts, slots: slotsOpts, race: raceOpts }, nowMs);

      for (const cfNode of rig.coinFlipNodes) {
        cfNode.coin.rotation.z = nowSec * 1.4;
        const live = cfTablesRef.current.find(t => t.tableId === cfNode.tableId);
        cfNode.headsMat.emissiveIntensity = live?.heads.socketId ? 1.1 : 0.45;
        cfNode.tailsMat.emissiveIntensity = live?.tails.socketId ? 1.1 : 0.45;
      }

      // Walk beacon
      if (flagRef.current && flagRef.current.ttl > 0) {
        flagRef.current.ttl -= 1;
        walkMarker.visible = true;
        walkMarker.position.set(flagRef.current.x, 0, flagRef.current.y);
        walkMarker.rotation.y = nowSec * 2.2;
      } else {
        walkMarker.visible = false;
      }

      // 5. Throttled Zone + Nearby [E] Prompt + Minimap Sync
      if (nowMs - lastUiSync > 220) {
        lastUiSync = nowMs;
        const zStr = getZoneLabel(myPosRef.current.x, myPosRef.current.y, roomId);
        if (zStr !== lastZoneStr) {
          lastZoneStr = zStr;
          setZoneName(zStr);
        }
        setMyMapPos({ x: myPosRef.current.x, y: myPosRef.current.y });

        let best: InteractTarget | null = null;
        let bestDist = 2.4;
        for (const item of rig.interactables) {
          const d = Math.hypot(item.target.wx - myPosRef.current.x, item.target.wz - myPosRef.current.y);
          if (d < bestDist) {
            bestDist = d;
            best = item.target;
          }
        }
        const nKey = best ? `${best.kind}:${best.label}` : '';
        if (nKey !== lastNearKey) {
          lastNearKey = nKey;
          nearInteractRef.current = best;
          setNearInteract(best);
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      rigRef.current = null;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);

      envRT.dispose();
      shadowTex.dispose();
      for (const av of avatarMap.values()) {
        av.badgeTexture.dispose();
        av.stickmanTexture.dispose();
      }
      scene.traverse(obj => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          std.map?.dispose();
          std.emissiveMap?.dispose();
          std.roughnessMap?.dispose();
          std.bumpMap?.dispose();
          m.dispose();
        }
      });
      renderer.dispose();
      if (domEl.parentNode === container) container.removeChild(domEl);
    };
  }, [roomId, roomMeta.theme, dims.cols, dims.rows, activeSeats]);

  // Virtual Joystick pointer handlers
  function updateJoystickFromPoint(clientX: number, clientY: number) {
    const origin = joyOriginRef.current;
    if (!origin) return;
    const maxR = 34;
    const dx = clientX - origin.cx;
    const dy = clientY - origin.cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0 ? Math.sin(angle) * clamped : 0;
    setJoyKnob({ x: kx, y: ky });
    joystickRef.current = { x: kx / maxR, y: ky / maxR, active: true };
  }

  function handleJoyDown(e: React.PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    joyOriginRef.current = { cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 };
    updateJoystickFromPoint(e.clientX, e.clientY);
  }

  function handleJoyMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!joyOriginRef.current) return;
    e.stopPropagation();
    updateJoystickFromPoint(e.clientX, e.clientY);
  }

  function handleJoyUp(e: React.PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    joyOriginRef.current = null;
    setJoyKnob({ x: 0, y: 0 });
    joystickRef.current = { x: 0, y: 0, active: false };
    if (socketRef.current) {
      socketRef.current.emit('world:move', {
        x: Number(myPosRef.current.x.toFixed(2)),
        y: Number(myPosRef.current.y.toFixed(2)),
        targetX: Number(myPosRef.current.x.toFixed(2)),
        targetY: Number(myPosRef.current.y.toFixed(2)),
      });
    }
  }

  function sendChat(e: React.FormEvent) {
    e.preventDefault();
    const t = chatText.trim();
    if (!t || !socket) return;
    socket.emit('world:chat', {
      text: t,
      channel: seatedAt && chatChannel === 'table' ? 'table' : 'public',
      tableId: seatedAt?.tableId,
    });
    setChatText('');
  }

  function handleShowItem(item: TradeItemRef | null) {
    setShowingItem(item);
    setShowItemPicker(false);
    socket?.emit('world:show_item', item);
    if (item) flash(`Now showing ${item.name}!`);
  }

  const seatedCoinFlipTable = useMemo(() => {
    if (!socket?.id) return null;
    return cfTables.find(t => t.heads.socketId === socket.id || t.tails.socketId === socket.id) || null;
  }, [cfTables, socket?.id]);

  const spectatingCoinFlipTable = useMemo(() => {
    if (seatedCoinFlipTable || !spectatingTableId || !isStaffRank(user.rank)) return null;
    return cfTables.find(t => t.tableId === spectatingTableId) || null;
  }, [cfTables, seatedCoinFlipTable, spectatingTableId, user.rank]);

  const activeCoinFlipTable = seatedCoinFlipTable || spectatingCoinFlipTable;

  useEffect(() => {
    const hasModal = Boolean(
      activeCoinFlipTable ||
        stationModal ||
        showBankModal ||
        showBigMap ||
        showFriends ||
        showItemPicker ||
        inspectPlayer,
    );
    const hasPopup = Boolean(selectedPlayer || showEmotes || showPhone);
    modalOpenRef.current = hasModal;
    popupOpenRef.current = hasPopup;
    seatedCoinFlipActiveRef.current = Boolean(seatedCoinFlipTable);
    const locked = Boolean(seatedAt || hasModal || hasPopup);
    movementLockedRef.current = locked;
    if (locked) {
      keysRef.current = {};
      joystickRef.current = { x: 0, y: 0, active: false };
      setJoyKnob({ x: 0, y: 0 });
      myPosRef.current.targetX = myPosRef.current.x;
      myPosRef.current.targetY = myPosRef.current.y;
      flagRef.current = null;
    }
  }, [
    seatedAt,
    activeCoinFlipTable,
    stationModal,
    showBankModal,
    showBigMap,
    showFriends,
    showItemPicker,
    selectedPlayer,
    inspectPlayer,
    showEmotes,
    showPhone,
  ]);

  const drunkBlurPx = drunkNow >= 3 ? Number(((drunkNow - 2) * 0.55).toFixed(2)) : 0;

  return (
    <div className="relative w-screen h-dvh overflow-hidden select-none bg-slate-950">
      {/* DEDICATED THREE.JS WEBGL CONTAINER (subtle blur when drunk >= 3) */}
      <div
        ref={mountRef}
        style={{
          cursor: cursorStyle,
          filter: drunkBlurPx > 0 ? `blur(${drunkBlurPx}px)` : undefined,
        }}
        className="absolute inset-0 w-full h-full touch-none transition-[filter] duration-500"
      />

      {/* TOP-LEFT HUD (Zero backdrop-blur over WebGL) */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-2 flex-wrap max-w-[68vw]">
        <button
          onClick={() => {
            sound.click();
            onLeave();
          }}
          className="arcade-btn h-9 px-3.5 rounded-xl bg-slate-950/92 border-2 border-slate-700 text-amber-300 font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Leave</span>
        </button>

        <button
          onClick={() => {
            sound.click();
            setShowBigMap(true);
          }}
          className="arcade-btn h-9 px-3 rounded-xl bg-sky-600 border-2 border-slate-950 text-white font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap"
          title="Big Map (M)"
        >
          <MapIcon className="w-4 h-4" />
          <span>Map (M)</span>
        </button>

        <button
          onClick={() => {
            sound.click();
            setShowFriends(true);
          }}
          className="relative arcade-btn h-9 px-3 rounded-xl bg-emerald-500 border-2 border-slate-950 text-slate-950 font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap"
        >
          <Users className="w-4 h-4" />
          <span>Friends ({user.friends?.length || 0})</span>
          {(user.friendRequests?.length || 0) > 0 && (
            <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-600 border border-white text-white font-num text-[10px] font-bold flex items-center justify-center">
              {user.friendRequests.length}
            </span>
          )}
        </button>

        {isStaffRank(user.rank) ? (
          <select
            value={roomId}
            onChange={e => {
              sound.click();
              onSwitchRoom(e.target.value as OpenWorldRoomId);
            }}
            className="h-9 px-2.5 rounded-xl bg-slate-900/95 border-2 border-slate-700 text-sky-300 font-display text-xs font-bold shadow cursor-pointer"
            title="Switch 3D Room (Admin)"
          >
            {ROOM_OPTIONS.map(opt => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="h-9 px-3 rounded-xl bg-slate-900/95 border-2 border-slate-700 text-sky-300 font-display text-xs font-bold shadow flex items-center whitespace-nowrap">
            {ROOM_OPTIONS.find(opt => opt.id === roomId)?.label || roomMeta.title}
          </span>
        )}

        <button
          onClick={() => setZoom(z => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
          className="arcade-btn w-9 h-9 rounded-xl bg-slate-900/92 border-2 border-slate-700 text-white flex items-center justify-center shadow cursor-pointer"
          title="Zoom Out"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          onClick={() => setZoom(z => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
          className="arcade-btn w-9 h-9 rounded-xl bg-slate-900/92 border-2 border-slate-700 text-white flex items-center justify-center shadow cursor-pointer"
          title="Zoom In"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          onClick={() => {
            const seatIdNow =
              seatedAtRef.current?.id ||
              (socket?.id && playersRef.current[socket.id]?.sittingAt) ||
              null;
            camYawRef.current = seatIdNow ? getSeatCameraYaw(seatIdNow) : 0;
            camPitchRef.current = seatIdNow ? 0.36 : 0.56;
            setZoom(1.0);
          }}
          className="arcade-btn w-9 h-9 rounded-xl bg-slate-900/92 border-2 border-slate-700 text-slate-200 flex items-center justify-center shadow cursor-pointer"
          title="Reset 3D Camera"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        {isStaff && (
          <button
            onClick={() => {
              sound.click();
              const next = !flyModeRef.current;
              flyModeRef.current = next;
              setFlyMode(next);
              if (next) {
                flyHeightRef.current = Math.max(1.8, flyHeightRef.current);
                if (seatedAtRef.current) standUpFromSeat();
                flash('Flight Mode ON · Space = Up · Shift/C = Down · F = Off');
              } else {
                flyHeightRef.current = 0;
                setFlyHeightHud(0);
                socketRef.current?.emit('world:move', {
                  x: Number(myPosRef.current.x.toFixed(2)),
                  y: Number(myPosRef.current.y.toFixed(2)),
                  targetX: Number(myPosRef.current.x.toFixed(2)),
                  targetY: Number(myPosRef.current.y.toFixed(2)),
                  flying: false,
                  height: 0,
                });
              }
            }}
            className={`arcade-btn h-9 px-2.5 rounded-xl border-2 text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer ${
              flyMode
                ? 'bg-sky-500 border-sky-200 text-slate-950'
                : 'bg-slate-900/92 border-slate-700 text-sky-300'
            }`}
            title="Admin Flight Mode (Key: F · Space=Up · Shift/C=Down)"
          >
            <Feather className="w-3.5 h-3.5" />
            <span>{flyMode ? `Fly ${flyHeightHud.toFixed(1)}m` : 'Fly (F)'}</span>
          </button>
        )}

        <div className="bg-slate-950/90 border-2 border-slate-800 rounded-xl px-3 py-1.5 text-xs font-bold text-white flex items-center gap-2.5">
          <span className="text-sky-300 uppercase">{roomMeta.title}</span>
          <span className="text-amber-300">🪙 {user.gold}</span>
          <span className="text-sky-300">💎 {user.blue}</span>
          {drunkNow > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-md font-num text-[11px] ${
                drunkNow >= 6
                  ? 'bg-rose-600 text-white'
                  : drunkNow >= 3
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-amber-200'
              }`}
              title="Drunk level decays by 1 every 45 seconds (Max 6)"
            >
              🍺 {drunkNow}/6
            </span>
          )}
          <span className="text-emerald-300">{Object.keys(players).length} online</span>
        </div>
      </div>

      {/* TOP-RIGHT CHAT LOG WINDOW (Solid translucent bg, no backdrop-blur) */}
      <div className="absolute top-3 right-3 z-20 w-52 sm:w-80 rounded-2xl bg-slate-950/88 border border-white/20 p-2.5 text-white shadow-xl pointer-events-auto">
        <div className="text-[11px] sm:text-xs font-bold text-lime-400 mb-1 flex items-center justify-between gap-2">
          <span className="truncate">{zoneName}</span>
          {seatedAt && <span className="text-sky-300">Seated</span>}
        </div>
        <div
          ref={worldChatBoxRef}
          className="h-24 sm:h-32 [@media(max-height:440px)]:h-20 overflow-y-auto space-y-1 text-[11px] sm:text-xs game-scroll pr-1"
        >
          {chatLog.map(m => {
            const matchedPlayer = Object.values(players).find(
              p => p.username.toLowerCase() === m.username.toLowerCase(),
            );
            const targetId = m.playerId ?? matchedPlayer?.playerId;
            return (
              <div key={m.id} className="leading-snug">
                {m.channel === 'system' ? (
                  <span className="text-amber-300 font-bold">{m.text}</span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (canViewPlayerIds) {
                          copyPlayerIdToClipboard(targetId, m.username, flash);
                        }
                        if (matchedPlayer && matchedPlayer.id !== socket?.id) {
                          setSelectedPlayer(matchedPlayer);
                        }
                      }}
                      title={canViewPlayerIds ? 'Click to copy ID / open player actions' : 'Open player actions'}
                      className={`inline-flex items-center gap-1 font-bold hover:underline cursor-pointer ${
                        m.channel === 'table' ? 'text-sky-300' : 'text-amber-200'
                      }`}
                    >
                      <span>[{m.channel === 'table' ? 'Table' : 'Plaza'}]</span>
                      <StaffRankBadge rank={m.rank} compact />
                      <span>{m.username}</span>
                      <span>:</span>
                    </button>{' '}
                    <span className="text-slate-100">{m.text}</span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* LIVE CASINO MACHINE ROOM BROADCAST BANNER (Lucky Wheel & Rare Slots) */}
      {casinoBanner && !stationModal && worldNowMs - casinoBanner.startedAt < casinoBanner.durationMs + 4000 && (() => {
        const spinning = worldNowMs - casinoBanner.startedAt < casinoBanner.durationMs;
        return (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-4 py-1.5 rounded-full bg-slate-950/92 border-2 border-amber-400 shadow-2xl flex items-center gap-2 text-xs font-bold text-white whitespace-nowrap">
            <span>{casinoBanner.kind === 'wheel' ? '🎡' : '🎰'}</span>
            <span className="text-amber-300 uppercase">
              {casinoBanner.kind === 'wheel' ? 'Lucky Wheel' : 'Rare Slots'}
            </span>
            <span className="text-slate-200">·</span>
            {spinning ? (
              <span className="text-sky-300 animate-pulse">
                {casinoBanner.username} {casinoBanner.kind === 'wheel' ? 'is spinning...' : 'pulled the lever...'}
              </span>
            ) : (
              <span className="text-emerald-300">
                {casinoBanner.username}: {casinoBanner.reels ? `${casinoBanner.reels.join(' ')} · ` : ''}
                {casinoBanner.detail}
              </span>
            )}
          </div>
        );
      })()}

      {/* LIVE 10S BALL RACE LEADERBOARD & TOTAL WAGERED OVERLAY */}
      {ballRaceState &&
        !stationModal &&
        (ballRaceState.status === 'racing' ||
          (ballRaceState.status === 'finished' &&
            Boolean(ballRaceState.finishedAt) &&
            worldNowMs - (ballRaceState.finishedAt || 0) < 5000)) &&
        (() => {
          const durationMs = ballRaceState.durationMs || 10_000;
          const elapsedMs = Math.max(0, worldNowMs - ballRaceState.startedAt);
          const isRacing = ballRaceState.status === 'racing';
          const secLeft = isRacing ? Math.max(0, (durationMs - elapsedMs) / 1000) : 0;
          const bettingOpen = !isRacing;
          const totalBlue = ballRaceState.bets.reduce((sum, b) => sum + (b.betBlue || 0), 0);
          const t = isRacing ? Math.min(1, Math.max(0, elapsedMs / durationMs)) : 1;
          const lanesMeta: Array<{ name: BallRaceColor; bg: string }> = [
            { name: 'Red', bg: '#ef4444' },
            { name: 'Blue', bg: '#3b82f6' },
            { name: 'Lime', bg: '#22c55e' },
            { name: 'Gold', bg: '#facc15' },
          ];
          const board = lanesMeta
            .map(l => {
              const kf = ballRaceState.lanes?.[l.name];
              let pct = 6;
              if (kf && kf.length > 0) {
                const idx = t * (kf.length - 1);
                const lo = Math.floor(idx);
                const hi = Math.min(kf.length - 1, lo + 1);
                pct = kf[lo] + (kf[hi] - kf[lo]) * (idx - lo);
              }
              return { ...l, pct };
            })
            .sort((a, b) => {
              if (!isRacing && ballRaceState.winner) {
                if (a.name === ballRaceState.winner) return -1;
                if (b.name === ballRaceState.winner) return 1;
              }
              return b.pct - a.pct;
            });

          return (
            <div className="absolute top-16 left-3 z-20 w-72 sm:w-80 rounded-2xl bg-slate-950/92 border-2 border-amber-400/90 p-3 text-white shadow-2xl pointer-events-auto space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                  <span>🏁</span>
                  <span>{isRacing ? `BALL RACE · ${secLeft.toFixed(1)}s` : `WINNER: ${ballRaceState.winner?.toUpperCase()}`}</span>
                </div>
                <button
                  onClick={() => {
                    sound.click();
                    if (
                      seatedAt ||
                      activeCoinFlipTable ||
                      stationModal ||
                      showBankModal ||
                      showBigMap ||
                      showFriends ||
                      showItemPicker ||
                      inspectPlayer
                    ) {
                      flash('Stand up or close your active panel first!');
                      return;
                    }
                    const distRace = Math.hypot(3.2 - myPosRef.current.x, 11.2 - myPosRef.current.y);
                    if (distRace > 4.3) {
                      walkTowardPoint(3.2, 11.2, 2.4);
                      flash('Walking to the Ball Race track...');
                      return;
                    }
                    clearResidualWalkAndKeys();
                    setStationModal('minirace');
                  }}
                  className="arcade-btn px-2.5 py-0.5 rounded-lg bg-amber-400 border border-slate-950 text-slate-950 font-display text-[11px] font-bold cursor-pointer"
                >
                  {bettingOpen ? 'Bet / View' : 'View'}
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1">
                <span className="text-slate-300 font-bold">Total Wagered</span>
                <span className="font-num font-extrabold text-sky-300">
                  💎 {totalBlue} Blue ({ballRaceState.bets.length} {ballRaceState.bets.length === 1 ? 'bet' : 'bets'})
                </span>
              </div>

              <div className="space-y-1">
                {board.map((row, idx) => (
                  <div key={row.name} className="flex items-center gap-2 text-[11px]">
                    <span className={`w-5 font-num font-extrabold ${idx === 0 ? 'text-amber-300' : 'text-slate-400'}`}>
                      #{idx + 1}
                    </span>
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/80 shrink-0"
                      style={{ backgroundColor: row.bg }}
                    />
                    <span className="w-10 font-bold text-slate-100">{row.name}</span>
                    <div className="flex-1 h-2 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                      <div
                        className="h-full transition-[width] duration-100"
                        style={{ width: `${Math.min(100, Math.max(4, Math.round(row.pct)))}%`, backgroundColor: row.bg }}
                      />
                    </div>
                    <span className="w-8 text-right font-num font-bold text-emerald-300">{Math.round(row.pct)}%</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

      {/* NEARBY [E] INTERACT PROMPT */}
      {nearInteract &&
        !activeCoinFlipTable &&
        !stationModal &&
        !showBankModal &&
        !showBigMap &&
        !showFriends &&
        !showItemPicker &&
        (!seatedAt || (seatedAt.isBar && nearInteract.kind === 'station' && nearInteract.station === 'bar')) && (
        <div className="absolute bottom-28 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
          <button
            onClick={() => triggerInteract(nearInteract)}
            className="arcade-btn px-4 py-2 rounded-full bg-amber-400 border-2 border-slate-950 text-slate-950 font-display text-xs sm:text-sm font-bold shadow-2xl flex items-center gap-2 cursor-pointer"
          >
            <span className="px-1.5 py-0.5 rounded bg-slate-950 text-amber-300 text-[11px] font-mono">E</span>
            <span>{nearInteract.label}</span>
          </button>
        </div>
      )}

      {/* VIRTUAL JOYSTICK (Bottom-Left) */}
      {!activeCoinFlipTable && !seatedAt && (
        <div className="absolute bottom-16 left-4 z-20 flex flex-col items-center gap-1 pointer-events-auto">
          <div
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            className="relative w-24 h-24 rounded-full bg-slate-950/75 border-2 border-sky-400/60 shadow-2xl flex items-center justify-center touch-none cursor-pointer"
            title="Virtual Joystick (or WASD / Arrows)"
          >
            <div className="w-12 h-12 rounded-full border border-dashed border-sky-400/35 pointer-events-none" />
            <div
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
              className="absolute w-10 h-10 rounded-full bg-gradient-to-b from-sky-400 to-blue-600 border-2 border-white shadow-lg pointer-events-none"
            />
          </div>
          <span className="text-[10px] font-bold text-slate-300 bg-slate-950/80 px-2 py-0.5 rounded-full border border-slate-700">
            Move / Drag Cam
          </span>
        </div>
      )}

      {/* CLICKED PLAYER ACTION CARD (Zero backdrop-blur over WebGL) */}
      {selectedPlayer && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-80 max-w-[94vw] max-h-[80dvh] overflow-y-auto game-scroll rounded-2xl bg-slate-950/95 border-[3px] border-sky-400 p-3.5 text-white shadow-2xl space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <SkinThumb skinId={selectedPlayer.skin} size={40} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-display text-base font-bold truncate">{selectedPlayer.username}</span>
                  <StaffRankBadge rank={selectedPlayer.rank} />
                </div>
                <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[10px] font-bold">
                  {(canViewPlayerIds || selectedPlayer.username === user.username) && (
                    <button
                      type="button"
                      onClick={() => copyPlayerIdToClipboard(selectedPlayer.playerId, selectedPlayer.username, flash)}
                      className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/50 text-sky-200 font-num cursor-pointer"
                      title="Click to copy Player ID"
                    >
                      ID: {formatPlayerId(selectedPlayer.playerId)} 📋
                    </button>
                  )}
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-num">
                    🛡️ {selectedPlayer.trustPoints ?? 0}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-200 font-num">
                    ⚠️ {selectedPlayer.scamPoints ?? 0}
                  </span>
                </div>
              </div>
            </div>
            <button onClick={() => setSelectedPlayer(null)} className="text-slate-400 hover:text-white cursor-pointer shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => {
                sound.click();
                onInitiateTrade(selectedPlayer.id);
                setSelectedPlayer(null);
              }}
              className="arcade-btn py-2 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 border-2 border-slate-950 text-slate-950 font-display text-sm font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>Trade</span>
            </button>
            <button
              onClick={() => {
                sound.click();
                setInspectPlayer(selectedPlayer);
                setSelectedPlayer(null);
              }}
              className="arcade-btn py-2 rounded-xl bg-sky-600 border-2 border-slate-950 text-white font-display text-sm font-bold cursor-pointer"
            >
              Inspect
            </button>
          </div>

          {(isStaffRank(user.rank) || hasAnyCommandPermission(user)) && selectedPlayer.username !== user.username && (
            <div className="pt-2 border-t border-white/15 space-y-2 text-[11px]">
              <div className="flex items-center justify-between text-amber-300 font-display font-bold uppercase tracking-wide">
                <span>⚡ Staff Controls</span>
                <button
                  type="button"
                  onClick={() => copyPlayerIdToClipboard(selectedPlayer.playerId, selectedPlayer.username, flash)}
                  className="text-[10px] text-sky-300 hover:underline normal-case cursor-pointer"
                  title="Click to copy Player ID"
                >
                  #{selectedPlayer.playerId || '?'} 📋
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {hasStaffPermission(user, 'kick') && (
                  <button
                    type="button"
                    disabled={staffBusy}
                    onClick={() => runWorldStaffAction('kick')}
                    className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 font-bold cursor-pointer disabled:opacity-50"
                  >
                    Kick
                  </button>
                )}
                {hasStaffPermission(user, 'mute') && (
                  <button
                    type="button"
                    disabled={staffBusy}
                    onClick={() => runWorldStaffAction('mute')}
                    className="py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 font-bold cursor-pointer disabled:opacity-50"
                  >
                    Mute
                  </button>
                )}
                {hasStaffPermission(user, 'ban') && (
                  <button
                    type="button"
                    disabled={staffBusy}
                    onClick={() => runWorldStaffAction('ban')}
                    className="py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 font-bold cursor-pointer disabled:opacity-50"
                  >
                    Ban
                  </button>
                )}
                {hasStaffPermission(user, 'rewipe') && (
                  <button
                    type="button"
                    disabled={staffBusy}
                    onClick={() => runWorldStaffAction('rewipe')}
                    className="py-1.5 rounded-lg bg-red-900 hover:bg-red-800 border border-rose-400/40 font-bold cursor-pointer disabled:opacity-50"
                  >
                    Rewipe
                  </button>
                )}
              </div>

              {(hasStaffPermission(user, 'addcoins') ||
                hasStaffPermission(user, 'removecoins') ||
                hasStaffPermission(user, 'adddiamonds') ||
                hasStaffPermission(user, 'removediamonds')) && (
                <div className="space-y-1">
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      value={staffAmount}
                      onChange={e => setStaffAmount(e.target.value)}
                      placeholder="Amount"
                      className="w-20 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white font-num text-xs"
                    />
                    {hasStaffPermission(user, 'addcoins') && (
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={() => runWorldStaffAction('add_coins', { amount: Math.max(1, Number(staffAmount) || 1) })}
                        className="flex-1 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                      >
                        +🪙
                      </button>
                    )}
                    {hasStaffPermission(user, 'removecoins') && (
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={() => runWorldStaffAction('remove_coins', { amount: Math.max(1, Number(staffAmount) || 1) })}
                        className="flex-1 py-1 rounded-lg bg-amber-900 text-amber-200 font-bold cursor-pointer disabled:opacity-50"
                      >
                        -🪙
                      </button>
                    )}
                    {hasStaffPermission(user, 'adddiamonds') && (
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={() => runWorldStaffAction('add_diamonds', { amount: Math.max(1, Number(staffAmount) || 1) })}
                        className="flex-1 py-1 rounded-lg bg-sky-500 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                      >
                        +💎
                      </button>
                    )}
                    {hasStaffPermission(user, 'removediamonds') && (
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={() => runWorldStaffAction('remove_diamonds', { amount: Math.max(1, Number(staffAmount) || 1) })}
                        className="flex-1 py-1 rounded-lg bg-sky-950 text-sky-200 border border-sky-400/40 font-bold cursor-pointer disabled:opacity-50"
                      >
                        -💎
                      </button>
                    )}
                  </div>
                </div>
              )}

              {(hasStaffPermission(user, 'trust') || hasStaffPermission(user, 'scam')) && (
                <div className="grid grid-cols-4 gap-1">
                  {hasStaffPermission(user, 'trust') && (
                    <>
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={() => runWorldStaffAction('give_trust', { amount: 1 })}
                        className="py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 font-bold cursor-pointer disabled:opacity-50"
                      >
                        +Trust
                      </button>
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={() => runWorldStaffAction('remove_trust', { amount: 1 })}
                        className="py-1 rounded-lg bg-emerald-950 border border-emerald-400/40 text-emerald-200 font-bold cursor-pointer disabled:opacity-50"
                      >
                        -Trust
                      </button>
                    </>
                  )}
                  {hasStaffPermission(user, 'scam') && (
                    <>
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={() => runWorldStaffAction('give_scam', { amount: 1 })}
                        className="py-1 rounded-lg bg-rose-700 hover:bg-rose-600 font-bold cursor-pointer disabled:opacity-50"
                      >
                        +Scam
                      </button>
                      <button
                        type="button"
                        disabled={staffBusy}
                        onClick={() => runWorldStaffAction('remove_scam', { amount: 1 })}
                        className="py-1 rounded-lg bg-rose-950 border border-rose-400/40 text-rose-200 font-bold cursor-pointer disabled:opacity-50"
                      >
                        -Scam
                      </button>
                    </>
                  )}
                </div>
              )}

              {(hasStaffPermission(user, 'give') || hasStaffPermission(user, 'remove')) && (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={staffItemQuery}
                    onChange={e => setStaffItemQuery(e.target.value)}
                    placeholder="Item name or ID"
                    className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={staffItemQty}
                    onChange={e => setStaffItemQty(e.target.value)}
                    className="w-11 px-1.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white font-num text-xs text-center"
                  />
                  {hasStaffPermission(user, 'give') && (
                    <button
                      type="button"
                      disabled={staffBusy || !staffItemQuery.trim()}
                      onClick={() =>
                        runWorldStaffAction('give_item', {
                          itemQuery: staffItemQuery.trim(),
                          amount: Math.max(1, Number(staffItemQty) || 1),
                        })
                      }
                      className="px-2 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 font-bold cursor-pointer disabled:opacity-50"
                    >
                      Give
                    </button>
                  )}
                  {hasStaffPermission(user, 'remove') && (
                    <button
                      type="button"
                      disabled={staffBusy || !staffItemQuery.trim()}
                      onClick={() =>
                        runWorldStaffAction('remove_item', {
                          itemQuery: staffItemQuery.trim(),
                          amount: Math.max(1, Number(staffItemQty) || 1),
                        })
                      }
                      className="px-2 py-1 rounded-lg bg-rose-800 hover:bg-rose-700 font-bold cursor-pointer disabled:opacity-50"
                    >
                      Del
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SHOWING ITEM FLOATING BAR */}
      {showingItem && (
        <div className="absolute bottom-16 left-32 z-20 flex items-center gap-3 rounded-2xl bg-white/95 border-[3px] border-slate-900 px-3.5 py-2 text-slate-900 shadow-xl">
          <span className="text-xs font-bold">
            Showing <span className="text-sky-700">{showingItem.name}</span>
          </span>
          <button
            onClick={() => handleShowItem(null)}
            className="arcade-btn px-3 py-1 rounded-lg bg-red-600 border-2 border-slate-950 text-white font-display text-xs font-bold cursor-pointer"
          >
            PUT AWAY
          </button>
        </div>
      )}

      {/* SEATED BAR / CHAIR CONTROLS (Stand Up + Bar-Only Drink Order) */}
      {seatedAt && !activeCoinFlipTable && (
        <div className="absolute bottom-16 right-4 z-20 flex items-center gap-2 flex-wrap justify-end">
          {seatedAt.isBar && (
            <button
              onClick={() => {
                sound.click();
                if (stationModal || showBankModal || showBigMap || showFriends || showItemPicker) return;
                clearResidualWalkAndKeys();
                setStationModal('bar');
              }}
              className="arcade-btn px-3.5 py-2 rounded-xl bg-indigo-500 border-2 border-slate-950 text-white font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xl cursor-pointer"
            >
              <Beer className="w-4 h-4 text-amber-300" />
              <span>Order Drink</span>
            </button>
          )}
          <button
            onClick={() => {
              sound.click();
              standUpFromSeat();
            }}
            className="arcade-btn px-4 py-2 rounded-xl bg-rose-600 border-2 border-slate-950 text-white font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xl cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Stand Up (Space)</span>
          </button>
        </div>
      )}

      {/* SEATED / ADMIN-SPECTATING 2-PLAYER COINFLIP DOCK */}
      {activeCoinFlipTable && (
        <CoinFlipTableHud
          table={activeCoinFlipTable}
          history={cfHistory}
          mySocketId={socket?.id || ''}
          user={user}
          lastFlipBanner={cfBanner}
          spectating={!seatedCoinFlipTable && Boolean(spectatingCoinFlipTable)}
          onStopSpectate={() => setSpectatingTableId(null)}
          onUpdateStake={(items, gold, blue) => {
            socket?.emit('coinflip:update', {
              tableId: activeCoinFlipTable.tableId,
              items,
              gold,
              blue,
            });
          }}
          onAccept={() => {
            socket?.emit('coinflip:accept', { tableId: activeCoinFlipTable.tableId });
          }}
          onLeaveSeat={() => {
            socket?.emit('coinflip:leave');
          }}
        />
      )}

      {/* BOTTOM CHAT + EMOTES + PHONE BAR */}
      <form
        onSubmit={sendChat}
        className="absolute bottom-2.5 inset-x-3 z-20 flex items-center gap-2 bg-slate-950/92 border-2 border-slate-800 rounded-2xl p-1.5 shadow-2xl"
      >
        <input
          type="text"
          value={chatText}
          onChange={e => setChatText(e.target.value)}
          placeholder="Click here or start typing to chat..."
          className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-white text-slate-950 text-sm font-medium focus:outline-none"
        />

        <button
          type="submit"
          className="arcade-btn h-9 px-3.5 rounded-xl bg-slate-800 border border-slate-600 text-white font-display text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Chat</span>
        </button>

        {seatedAt ? (
          <button
            type="button"
            onClick={() => setChatChannel(c => (c === 'public' ? 'table' : 'public'))}
            className="arcade-btn h-9 px-3 rounded-xl bg-sky-600 border border-sky-400 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            {chatChannel === 'table' ? 'Table Chat' : 'Public Chat'}
          </button>
        ) : (
          <div className="hidden sm:flex items-center px-3 h-9 rounded-xl border border-dashed border-sky-400/60 text-sky-300 text-xs font-bold whitespace-nowrap">
            {zoneName}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            setShowEmotes(v => !v);
            setShowPhone(false);
          }}
          className="arcade-btn h-9 px-3 rounded-xl bg-slate-800 border border-slate-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Smile className="w-3.5 h-3.5 text-amber-300" />
          <span>Emotes</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowPhone(v => !v);
            setShowEmotes(false);
          }}
          className="arcade-btn h-9 px-3 rounded-xl bg-sky-500 border border-sky-300 text-white text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Phone</span>
        </button>
      </form>

      {/* EMOTES POPUP */}
      {showEmotes && (
        <div className="absolute bottom-16 right-24 z-30 bg-slate-950 border-2 border-amber-400 rounded-2xl p-2 flex items-center gap-1.5 shadow-2xl">
          {OPEN_WORLD_EMOTES.map(em => (
            <button
              key={em}
              onClick={() => {
                socket?.emit('world:emote', em);
                setShowEmotes(false);
              }}
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-lg flex items-center justify-center cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* PHONE QUICK MENU */}
      {showPhone && (
        <div className="absolute bottom-16 right-4 z-30 w-56 rounded-2xl bg-slate-950 border-[3px] border-sky-400 p-3 text-white shadow-2xl space-y-2">
          <div className="font-display text-sm font-bold text-sky-300 border-b border-slate-800 pb-1.5">
            Plaza Phone
          </div>
          <button
            onClick={() => {
              setShowPhone(false);
              setShowFriends(true);
            }}
            className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-left text-xs font-bold cursor-pointer"
          >
            👥 Friends &amp; Trade Invites
          </button>
          <button
            onClick={() => {
              setShowPhone(false);
              requestOpenAtm();
            }}
            className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-left text-xs font-bold cursor-pointer"
          >
            🏧 BallRun ATM Vault
          </button>
          <button
            onClick={() => {
              setShowPhone(false);
              setShowItemPicker(true);
            }}
            className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-left text-xs font-bold cursor-pointer"
          >
            ✨ Show Item Above Head
          </button>
          <button
            onClick={() => {
              setShowPhone(false);
              onOpenInventory();
            }}
            className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-left text-xs font-bold cursor-pointer"
          >
            🎒 Open Inventory
          </button>
          <button
            onClick={() => {
              setShowPhone(false);
              onOpenShop();
            }}
            className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-left text-xs font-bold cursor-pointer"
          >
            🛍️ Open Coins &amp; Prem Shops
          </button>
          <button
            onClick={() => {
              setShowPhone(false);
              onOpenStreak();
            }}
            className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-left text-xs font-bold cursor-pointer"
          >
            🔥 Daily Login Streak
          </button>
        </div>
      )}

      {/* SHOW ITEM PICKER MODAL */}
      {showItemPicker && (
        <div className="fixed inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border-[3px] border-amber-400 p-5 text-white shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-xl font-bold text-amber-300">Show Item Above Head</h3>
              <button onClick={() => setShowItemPicker(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto game-scroll p-1">
              {ownTradeables.map(it => (
                <button
                  key={`${it.kind}:${it.id}`}
                  onClick={() => handleShowItem(it)}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border-2 border-slate-700 hover:border-amber-400 flex flex-col items-center gap-1.5 cursor-pointer transition-all"
                >
                  <ItemVisualTile item={it} size="md" />
                  <div className="font-display text-xs font-bold truncate max-w-full text-white">{it.name}</div>
                  <div className="text-[10px] text-slate-400 capitalize">{it.kind}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* INSPECT PLAYER MODAL */}
      {inspectPlayer && (
        <div className="fixed inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border-[3px] border-sky-400 p-5 text-white shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display text-xl font-bold">{inspectPlayer.username}</h3>
                <StaffRankBadge rank={inspectPlayer.rank} />
              </div>
              <button onClick={() => setInspectPlayer(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex items-center gap-3 mb-3">
              <SkinThumb skinId={inspectPlayer.skin} size={56} />
              <div className="text-xs space-y-1">
                {(canViewPlayerIds || inspectPlayer.username === user.username) && (
                  <div>
                    Player ID:{' '}
                    <button
                      type="button"
                      onClick={() => copyPlayerIdToClipboard(inspectPlayer.playerId, inspectPlayer.username, flash)}
                      className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/50 text-sky-200 font-num font-bold cursor-pointer"
                    >
                      {formatPlayerId(inspectPlayer.playerId)} 📋
                    </button>
                  </div>
                )}
                <div>
                  Skin: <span className="text-sky-300 font-bold">{inspectPlayer.skin}</span>
                </div>
                <div>
                  Pet: <span className="text-emerald-300 font-bold">{inspectPlayer.dogName || 'None'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-emerald-300 font-bold">🛡️ Trust: {inspectPlayer.trustPoints ?? 0}</span>
                  <span className="text-rose-300 font-bold">⚠️ Scam: {inspectPlayer.scamPoints ?? 0}</span>
                </div>
              </div>
            </div>
            <button
              onClick={() => {
                onInitiateTrade(inspectPlayer.id);
                setInspectPlayer(null);
              }}
              className="arcade-btn w-full py-2.5 rounded-xl bg-amber-400 border-2 border-slate-950 text-slate-950 font-display text-base font-bold cursor-pointer"
            >
              Request Trade
            </button>
          </div>
        </div>
      )}

      {/* FRIENDS PANEL */}
      {showFriends && (
        <FriendsPanelModal
          token={token}
          currentRoomId={roomId}
          isAdmin={isStaffRank(user.rank)}
          onInviteTrade={onInviteFriendTrade}
          onSwitchRoom={onSwitchRoom}
          onJoinFriendRoom={onJoinFriendRoom}
          onUserUpdate={onUserUpdate}
          onClose={() => setShowFriends(false)}
        />
      )}

      {/* WALL ATM VAULT MODAL */}
      {showBankModal && (
        <BankStaffModal
          user={user}
          token={token}
          socket={socket}
          atmOccupiedBy={atmStatus.busy ? atmStatus.occupiedBy : null}
          onUserUpdate={onUserUpdate}
          onClose={() => setShowBankModal(false)}
        />
      )}

      {/* CASINO & MINIGAME MODALS */}
      {stationModal && (
        <CasinoStationModal
          station={stationModal}
          user={user}
          token={token}
          isSeatedAtBar={Boolean(seatedAt?.isBar)}
          liveWheel={liveWheel}
          liveSlots={liveSlots}
          ballRaceState={ballRaceState}
          onUserUpdate={onUserUpdate}
          onEmitEmote={emoji => socket?.emit('world:emote', emoji)}
          onDrinkOrdered={(drinkId, drunkLevel) => {
            drunkRef.current = drunkLevel;
            setDrunkNow(drunkLevel);
            const sid = socket?.id;
            if (sid) {
              playerDrinksRef.current[sid] = {
                id: drinkId,
                untilMs: Date.now() + 5200,
                expiresPropMs: Date.now() + 14_000,
                x: myPosRef.current.x,
                y: myPosRef.current.y,
              };
            }
            setStationModal(null);
            flash('🍻 Cheers! Enjoying your drink at the bar!');
          }}
          onClose={() => setStationModal(null)}
        />
      )}

      {/* DYNAMIC BIG MAP */}
      {showBigMap && (
        <BigMap
          roomTitle={roomMeta.title}
          roomTheme={roomMeta.theme}
          cols={dims.cols}
          rows={dims.rows}
          zoneName={zoneName}
          mySocketId={socket?.id || ''}
          myPos={myMapPos}
          players={Object.values(players)}
          onNavigateTo={(tx, ty) => {
            if (seatedAt || activeCoinFlipTable) {
              flash('Stand up or leave your table before walking!');
              return;
            }
            const clampedX = Math.max(0.6, Math.min(dims.cols - 0.6, Number(tx.toFixed(2))));
            const clampedY = Math.max(0.6, Math.min(dims.rows - 0.6, Number(ty.toFixed(2))));
            myPosRef.current.targetX = clampedX;
            myPosRef.current.targetY = clampedY;
            flagRef.current = { x: clampedX, y: clampedY, ttl: 110 };
            socket?.emit('world:move', {
              x: myPosRef.current.x,
              y: myPosRef.current.y,
              targetX: clampedX,
              targetY: clampedY,
            });
            setShowBigMap(false);
            flash(`Walking to (${clampedX.toFixed(1)}, ${clampedY.toFixed(1)})`);
          }}
          onSelectPlayer={p => {
            setSelectedPlayer(p);
            setShowBigMap(false);
          }}
          onClose={() => setShowBigMap(false)}
        />
      )}

      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-5 py-2 rounded-full bg-slate-950/92 border-2 border-amber-400 text-amber-300 font-display text-sm font-bold shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}

// ================= DYNAMIC BIG MAP COMPONENT =================
interface BigMapProps {
  roomTitle: string;
  roomTheme: 'market' | 'bank' | 'casino';
  cols: number;
  rows: number;
  zoneName: string;
  mySocketId: string;
  myPos: { x: number; y: number };
  players: WorldPlayerState[];
  onNavigateTo: (x: number, y: number) => void;
  onSelectPlayer: (p: WorldPlayerState) => void;
  onClose: () => void;
}

export function BigMap({
  roomTitle,
  roomTheme,
  cols,
  rows,
  zoneName,
  mySocketId,
  myPos,
  players,
  onNavigateTo,
  onSelectPlayer,
  onClose,
}: BigMapProps) {
  const hubs = useMemo(() => {
    if (roomTheme === 'casino') {
      return [
        { id: 'fountain', label: 'Fountain Plaza', desc: 'Central Casino Spawn', x: CASINO_STATIONS.fountain.x, y: CASINO_STATIONS.fountain.y, color: 'bg-sky-500 text-white border-sky-200' },
        { id: 'wheel', label: 'Lucky Wheel', desc: 'Daily Free Spins', x: CASINO_STATIONS.wheel.x, y: CASINO_STATIONS.wheel.y, color: 'bg-amber-400 text-slate-950 border-white' },
        { id: 'slots', label: 'Rare Slots', desc: 'Blue Coin Jackpots', x: CASINO_STATIONS.slots.x, y: CASINO_STATIONS.slots.y, color: 'bg-emerald-500 text-white border-emerald-200' },
        { id: 'dice', label: 'Casino Dice', desc: '2d6 High/Low/Lucky 7', x: CASINO_STATIONS.dice.x, y: CASINO_STATIONS.dice.y, color: 'bg-pink-500 text-white border-pink-200' },
        { id: 'roulette', label: 'Roulette', desc: 'Red/Black/Green 0', x: CASINO_STATIONS.roulette.x, y: CASINO_STATIONS.roulette.y, color: 'bg-rose-600 text-white border-rose-200' },
        { id: 'cf1', label: 'CoinFlip Alley', desc: '2-Player Heads/Tails', x: 16.0, y: 19.2, color: 'bg-amber-500 text-slate-950 border-white' },
        { id: 'bar', label: 'Cocktail Bar', desc: 'Drinks & XP Boosts', x: CASINO_STATIONS.bar.x, y: CASINO_STATIONS.bar.y, color: 'bg-indigo-500 text-white border-indigo-200' },
      ];
    }
    return [
      { id: 'bank', label: 'Wall Bank ATM', desc: 'Password Vault (+5%/day)', x: MARKET_STATIONS.bank.x, y: MARKET_STATIONS.bank.y, color: 'bg-amber-400 text-slate-950 border-white' },
      { id: 'bar', label: 'Happy Hour Bar', desc: 'Drinks & XP Boosts', x: MARKET_STATIONS.bar.x, y: MARKET_STATIONS.bar.y, color: 'bg-sky-500 text-white border-sky-300' },
      { id: 'vip', label: 'VIP Stage & Wheel', desc: 'Lucky Wheel & Stage', x: MARKET_STATIONS.vipStage.x, y: MARKET_STATIONS.vipStage.y, color: 'bg-yellow-400 text-slate-950 border-white' },
      { id: 'slots', label: 'Rare Slots', desc: '3D Slot Cabinets', x: MARKET_STATIONS.slots.x, y: MARKET_STATIONS.slots.y, color: 'bg-emerald-500 text-white border-emerald-300' },
      { id: 'minirace', label: 'Ball Race', desc: '4-Lane Straight Stadium', x: MARKET_STATIONS.minirace.x, y: MARKET_STATIONS.minirace.y, color: 'bg-orange-500 text-white border-amber-200' },
      { id: 'lounge', label: 'Chillout Lounge', desc: 'Armchairs & Glass Tables', x: 15.8, y: 15.6, color: 'bg-indigo-500 text-white border-sky-300' },
    ];
  }, [roomTheme]);

  function handleMapClick(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    onNavigateTo(relX * cols, relY * rows);
  }

  const otherPlayers = players.filter(p => p.id !== mySocketId);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4 select-none">
      <div className="w-full max-w-4xl rounded-3xl bg-[#0e1525] border-[3px] border-sky-400 p-5 text-white shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400 flex items-center justify-center">
              <Compass className="w-6 h-6 text-sky-400" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold leading-none text-amber-300">
                BIG MAP · {roomTitle}
              </h2>
              <p className="text-xs text-slate-300 mt-1">
                Zone: <span className="text-sky-300 font-bold">{zoneName}</span> · Coords:{' '}
                <span className="font-num text-emerald-300 font-bold">
                  ({myPos.x.toFixed(1)}, {myPos.y.toFixed(1)})
                </span>{' '}
                · Click anywhere on map or hub to walk there
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-red-600 border-2 border-slate-950 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div
            onClick={handleMapClick}
            className={`lg:col-span-3 relative aspect-[14/10] rounded-2xl border-2 border-slate-700 overflow-hidden cursor-crosshair shadow-inner ${
              roomTheme === 'casino'
                ? 'bg-gradient-to-br from-[#5d1122] via-[#2b0914] to-slate-950'
                : 'bg-gradient-to-br from-[#4e7292] via-[#2a455e] to-slate-900'
            }`}
          >
            <div
              className="absolute inset-0 opacity-20 pointer-events-none"
              style={{
                backgroundImage:
                  'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
                backgroundSize: `${100 / cols}% ${100 / rows}%`,
              }}
            />

            {hubs.map(hub => (
              <button
                key={hub.id}
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onNavigateTo(hub.x, hub.y);
                }}
                style={{
                  left: `${(hub.x / cols) * 100}%`,
                  top: `${(hub.y / rows) * 100}%`,
                }}
                className={`-translate-x-1/2 -translate-y-1/2 absolute px-2 py-1 rounded-lg border text-[10px] font-display font-bold shadow-lg cursor-pointer hover:scale-105 transition-transform whitespace-nowrap ${hub.color}`}
              >
                {hub.label}
              </button>
            ))}

            {otherPlayers.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onSelectPlayer(p);
                }}
                style={{
                  left: `${(p.x / cols) * 100}%`,
                  top: `${(p.y / rows) * 100}%`,
                }}
                title={`Click to trade/inspect ${p.username}`}
                className="-translate-x-1/2 -translate-y-1/2 absolute group flex flex-col items-center cursor-pointer z-10"
              >
                <span className="w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-slate-950 shadow-md group-hover:scale-125 transition-transform" />
                <span className="mt-0.5 px-1.5 py-0.2 rounded bg-slate-950/90 border border-slate-700 text-[9px] font-bold text-amber-200 whitespace-nowrap">
                  {p.username}
                </span>
              </button>
            ))}

            <div
              style={{
                left: `${(myPos.x / cols) * 100}%`,
                top: `${(myPos.y / rows) * 100}%`,
              }}
              className="-translate-x-1/2 -translate-y-1/2 absolute flex flex-col items-center pointer-events-none z-20"
            >
              <span className="relative w-4 h-4 rounded-full bg-cyan-400 border-2 border-white shadow-[0_0_12px_#22d3ee]" />
              <span className="mt-0.5 px-2 py-0.5 rounded bg-cyan-500 border border-slate-950 text-[10px] font-display font-extrabold text-slate-950 whitespace-nowrap shadow">
                YOU
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-3 flex flex-col justify-between gap-3 max-h-[370px] overflow-y-auto game-scroll">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-sky-400 mb-2">
                Key Hubs ({cols}×{rows})
              </div>
              <div className="space-y-1.5">
                {hubs.map(hub => (
                  <button
                    key={hub.id}
                    onClick={() => onNavigateTo(hub.x, hub.y)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left flex items-center justify-between cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">{hub.label}</div>
                      <div className="text-[10px] text-slate-400">{hub.desc}</div>
                    </div>
                    <span className="text-[10px] font-bold text-sky-400">Go →</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 mb-1.5">
                Players in Room ({players.length})
              </div>
              {otherPlayers.length === 0 ? (
                <div className="text-[11px] text-slate-400">Only you are in this room right now.</div>
              ) : (
                <div className="space-y-1.5">
                  {otherPlayers.map(p => (
                    <button
                      key={p.id}
                      onClick={() => onSelectPlayer(p)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-xs font-bold text-amber-200 truncate">{p.username}</span>
                      <span className="text-[10px] font-bold text-emerald-400">Trade</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
