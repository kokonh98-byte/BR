import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Coins,
  Dices,
  Eye,
  Feather,
  Lock,
  MessageCircle,
  Minus,
  Plus,
  Send,
  Sparkles,
  Trophy,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import {
  DOGS,
  getBgDef,
  getItemCount,
  getItemDef,
  getSkinDef,
  getUserOwnedTradeableItems,
  subscribeCatalog,
} from '../data/catalog';
import {
  hasAnyCommandPermission,
  isStaffRank,
  isVipOrAboveRank,
  type MiniGameChatMessage,
  type MiniGameKind,
  type MiniGamePlazaPlayer,
  type MiniGameSideState,
  type MiniGameTableState,
  type MiniGameTableSummary,
  type OutfitCategory,
  type Rarity,
  type TradeItemRef,
  type UserProfile,
} from '../types/game';
import { drawDogCompanion, drawRunnerCharacter } from '../utils/drawCharacter';
import { sound } from '../utils/sound';
import { CharacterPreview, SkinThumb } from './CharacterPreview';
import { ItemVisualTile } from './ItemVisualTile';
import { VictoryBurstBanner } from './ParticleEffects';
import {
  DotsAndBoxesBoard,
  MillsBoard,
  RockPaperScissorsBoard,
  TicTacToeBoard,
} from './MiniGameBoards';
import { PlayerInspectorModal } from './PlayerInspectorModal';
import { StaffRankBadge, copyPlayerIdToClipboard } from './RankBadge';

interface MiniGamesRoomProps {
  user: UserProfile;
  token: string | null;
  socket: Socket | null;
  initialGameKind?: MiniGameKind;
  onUserUpdate: (u: UserProfile) => void;
  onInviteRace?: (username: string) => void;
  onInviteCoinFlip?: (username: string) => void;
  onInviteMiniGame?: (username: string, gameKind: MiniGameKind) => void;
  onDirectTrade?: (username: string) => void;
  onLeave: () => void;
}

const ROOM_META: Array<{ id: MiniGameKind; label: string; short: string; icon: string; desc: string }> = [
  { id: 'coinflip', label: 'CoinFlip Arena', short: 'CoinFlip', icon: '🪙', desc: '1v1 Heads vs Tails · Winner Takes All' },
  { id: 'tictactoe', label: 'Infinity Tic-Tac-Toe', short: 'Tic-Tac-Toe', icon: '♾️', desc: 'Infinity 3×3 (Max 3 Marks) · Optional Stakes' },
  { id: 'dotsandboxes', label: 'Dots & Boxes', short: 'Dots & Boxes', icon: '🔲', desc: 'Claim Boxes 1v1 · Optional Stakes' },
  { id: 'mills', label: 'Mills (Morris)', short: 'Mills', icon: '♟️', desc: 'Nine Men’s Morris Strategy · Optional Stakes' },
  { id: 'rps', label: 'Rock Paper Scissors', short: 'RPS', icon: '✊', desc: 'Best of 3 (First to 2) · Optional Stakes' },
];

function getTradeItemRarity(item: TradeItemRef): string | undefined {
  if (item.kind === 'pack') return 'event';
  if (item.kind === 'skin') return getSkinDef(item.id)?.rarity;
  if (item.kind === 'bg') return getBgDef(item.id)?.rarity;
  if (item.kind === 'dog') {
    const dog = DOGS.find(d => d.id === item.id);
    return dog?.currency === 'blue' ? 'ultra' : 'rare';
  }
  return getItemDef(item.kind as OutfitCategory, item.id)?.rarity;
}

const PLAZA_W = 920;
const PLAZA_H = 215;
const GROUND_Y = 182;

function getAvailTradeableCopies(user: UserProfile, item: TradeItemRef): number {
  const cnt = getItemCount(user, item.kind, item.id);
  if (cnt <= 0) return 0;
  if (item.kind === 'skin' && user.ownedSkins.length <= 1) return Math.max(0, cnt - 1);
  if (item.kind === 'bg' && item.id === 'default') return Math.max(0, cnt - 1);
  return cnt;
}

function groupStakeItems(items: TradeItemRef[]): Array<{ item: TradeItemRef; qty: number }> {
  const map = new Map<string, { item: TradeItemRef; qty: number }>();
  for (const it of items) {
    const key = `${it.kind}:${it.id}`;
    const prev = map.get(key);
    if (prev) prev.qty += 1;
    else map.set(key, { item: it, qty: 1 });
  }
  return [...map.values()];
}

function MiniGameCompanionPet({ dogId, excited }: { dogId: string; excited?: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !dogId || dogId === 'none') return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let t = 0;
    const loop = () => {
      t += 1;
      ctx.clearRect(0, 0, cv.width, cv.height);
      drawDogCompanion(ctx, cv.width / 2 - 2, cv.height - 6, dogId, 0.92, t, excited, false, false);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [dogId, excited]);

  if (!dogId || dogId === 'none') return null;
  const def = DOGS.find(d => d.id === dogId);
  return (
    <div
      title={def ? `${def.name} is cheering you on!` : 'Companion Pet'}
      className="flex items-center gap-1 pr-2 pl-1 py-0.5 rounded-full bg-slate-900/85 border border-emerald-400/40 shrink-0"
    >
      <canvas ref={ref} width={54} height={42} className="w-[46px] h-[34px] pointer-events-none" />
      <span className="hidden md:inline text-[10px] font-bold text-emerald-300 leading-none">
        {def?.name || 'Pet'}
      </span>
    </div>
  );
}

export function MiniGamesRoom({
  user,
  token,
  socket,
  initialGameKind = 'coinflip',
  onInviteRace,
  onInviteCoinFlip,
  onInviteMiniGame,
  onDirectTrade,
  onLeave,
}: MiniGamesRoomProps) {
  const [gameKind, setGameKind] = useState<MiniGameKind>(initialGameKind);
  const [tables, setTables] = useState<MiniGameTableSummary[]>([]);
  const canViewPlayerIds = isStaffRank(user.rank) || hasAnyCommandPermission(user);
  const [plazaPlayers, setPlazaPlayers] = useState<MiniGamePlazaPlayer[]>([]);
  const [roomChat, setRoomChat] = useState<MiniGameChatMessage[]>([]);
  const [roomChatInput, setRoomChatInput] = useState('');
  const [activeTable, setActiveTable] = useState<MiniGameTableState | null>(null);
  const [tableChatInput, setTableChatInput] = useState('');
  const [chatTab, setChatTab] = useState<'table' | 'public'>('table');
  const [unreadPublicChat, setUnreadPublicChat] = useState(0);
  const [unreadTableChat, setUnreadTableChat] = useState(0);
  const chatTabRef = useRef<'table' | 'public'>('table');
  chatTabRef.current = chatTab;
  const lastTableChatLenRef = useRef(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');
  const [inspectTarget, setInspectTarget] = useState<string | null>(null);
  const [inviteUserInput, setInviteUserInput] = useState('');

  // Create Table modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState(`${user.username}'s Table`);
  const [newPassword, setNewPassword] = useState('');

  // Password Join modal
  const [passwordPromptTable, setPasswordPromptTable] = useState<MiniGameTableSummary | null>(null);
  const [joinPassword, setJoinPassword] = useState('');

  // Draft stake state for local seated player
  const [draftGold, setDraftGold] = useState(0);
  const [draftBlue, setDraftBlue] = useState(0);
  const [draftItems, setDraftItems] = useState<TradeItemRef[]>([]);
  const [rarityFilter, setRarityFilter] = useState<'all' | Rarity>('all');

  // Post-match 15s summary modal state
  const [dismissedSummaryKey, setDismissedSummaryKey] = useState<string | null>(null);
  const [summaryNow, setSummaryNow] = useState(() => Date.now());

  // Plaza Physics Refs (Local runner + interpolated peers + hit rects)
  const plazaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const flyOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const keysRef = useRef<{ left: boolean; right: boolean; up: boolean; down: boolean }>({
    left: false,
    right: false,
    up: false,
    down: false,
  });
  const localPhysRef = useRef<{
    x: number;
    y: number;
    vy: number;
    dir: 1 | -1;
    jumping: boolean;
    flying: boolean;
    flipAngle: number;
    lastEmit: number;
  }>({
    x: 240 + Math.round(Math.random() * 340),
    y: 0,
    vy: 0,
    dir: 1,
    jumping: false,
    flying: false,
    flipAngle: 0,
    lastEmit: 0,
  });
  const [isFlyingState, setIsFlyingState] = useState(false);
  const plazaPlayersRef = useRef<MiniGamePlazaPlayer[]>([]);
  const hitBoxesRef = useRef<Array<{ username: string; x1: number; y1: number; x2: number; y2: number }>>([]);

  const roomChatBoxRef = useRef<HTMLDivElement | null>(null);
  const tableChatBoxRef = useRef<HTMLDivElement | null>(null);
  const wasFlippingRef = useRef(false);
  const lastSyncedSeatKeyRef = useRef('');

  useEffect(() => {
    setGameKind(initialGameKind);
  }, [initialGameKind]);

  useEffect(() => {
    const exp = activeTable?.postMatchSummary?.expiresAt;
    if (!exp || exp <= Date.now()) return;
    setSummaryNow(Date.now());
    const id = window.setInterval(() => {
      setSummaryNow(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [activeTable?.postMatchSummary?.expiresAt]);

  const flashError = (msg: string) => {
    setErrorMsg(msg);
    window.setTimeout(() => setErrorMsg(cur => (cur === msg ? '' : cur)), 3800);
  };

  useEffect(() => {
    plazaPlayersRef.current = plazaPlayers;
  }, [plazaPlayers]);

  useEffect(() => {
    if (!socket) return;
    socket.emit('minigame:join_room', { gameKind });

    const onTables = (list: MiniGameTableSummary[]) => {
      setTables(Array.isArray(list) ? list : []);
    };
    const onPlazaState = (d: { gameKind: MiniGameKind; players: MiniGamePlazaPlayer[] }) => {
      if (d?.gameKind && d.gameKind !== gameKind) return;
      setPlazaPlayers(Array.isArray(d?.players) ? d.players : []);
    };
    const onRoomChatHistory = (hist: MiniGameChatMessage[]) => {
      setRoomChat(Array.isArray(hist) ? hist : []);
    };
    const onPublicChat = (msg: MiniGameChatMessage) => {
      setRoomChat(prev => [...prev.slice(-49), msg]);
      if (chatTabRef.current !== 'public' && msg.username !== user.username) {
        setUnreadPublicChat(c => c + 1);
      }
    };
    const onTableSync = (tbl: MiniGameTableState) => {
      const nextLen = tbl.chat?.length || 0;
      if (nextLen > lastTableChatLenRef.current && chatTabRef.current !== 'table') {
        setUnreadTableChat(c => c + (nextLen - lastTableChatLenRef.current));
      }
      lastTableChatLenRef.current = nextLen;
      setActiveTable(prev => {
        if (prev && prev.tableId === tbl.tableId && prev.status !== 'playing' && tbl.status === 'playing' && !tbl.flipping) {
          sound.countdown(true);
        }
        return tbl;
      });
      if (tbl.flipping && !wasFlippingRef.current) {
        sound.coinFlip();
      }
      wasFlippingRef.current = Boolean(tbl.flipping);

      const sid = socket.id;
      const mySideKey =
        tbl.heads.socketId === sid ? 'heads' : tbl.tails.socketId === sid ? 'tails' : '';
      const mySide =
        mySideKey === 'heads' ? tbl.heads : mySideKey === 'tails' ? tbl.tails : null;
      const seatSig = mySide ? `${tbl.tableId}:${mySideKey}:${tbl.status}` : '';
      if (mySide && (seatSig !== lastSyncedSeatKeyRef.current || mySide.accepted)) {
        lastSyncedSeatKeyRef.current = seatSig;
        setDraftItems(mySide.items || []);
        setDraftGold(mySide.gold || 0);
        setDraftBlue(mySide.blue || 0);
      } else if (!mySide) {
        lastSyncedSeatKeyRef.current = '';
      }
      if (tbl.heads.username && tbl.tails.username) {
        setChatTab('table');
      }
    };
    const onTableClosed = (d: { reason?: string }) => {
      setActiveTable(null);
      wasFlippingRef.current = false;
      lastSyncedSeatKeyRef.current = '';
      setDraftItems([]);
      setDraftGold(0);
      setDraftBlue(0);
      if (d?.reason) flashError(d.reason);
    };
    const onFlipResult = (d: {
      result: 'heads' | 'tails' | 'draw';
      winnerUsername: string | null;
      potGold: number;
      potBlue: number;
      potItemsCount: number;
      summary?: string;
    }) => {
      const won = Boolean(d.winnerUsername && d.winnerUsername.toLowerCase() === user.username.toLowerCase());
      sound.coinFlip(won);
      const txt =
        d.summary ||
        (d.result === 'draw'
          ? 'Match ended in a Draw! Stakes returned.'
          : `${d.winnerUsername} won ${d.potGold}🪙 ${d.potBlue}💎 ${d.potItemsCount} item(s)!`);
      setBannerMsg(txt);
      window.setTimeout(() => setBannerMsg(cur => (cur === txt ? '' : cur)), 5500);
    };
    const onErr = (d: { message?: string }) => {
      sound.errorBuzz();
      if (d?.message) flashError(d.message);
    };

    socket.on('minigame:tables', onTables);
    socket.on('minigame:plaza_state', onPlazaState);
    socket.on('minigame:room_chat_history', onRoomChatHistory);
    socket.on('minigame:public_chat', onPublicChat);
    socket.on('minigame:table_sync', onTableSync);
    socket.on('minigame:table_closed', onTableClosed);
    socket.on('minigame:flip_result', onFlipResult);
    socket.on('minigame:error', onErr);

    return () => {
      socket.emit('minigame:leave_room');
      socket.off('minigame:tables', onTables);
      socket.off('minigame:plaza_state', onPlazaState);
      socket.off('minigame:room_chat_history', onRoomChatHistory);
      socket.off('minigame:public_chat', onPublicChat);
      socket.off('minigame:table_sync', onTableSync);
      socket.off('minigame:table_closed', onTableClosed);
      socket.off('minigame:flip_result', onFlipResult);
      socket.off('minigame:error', onErr);
    };
  }, [socket, gameKind, user.username]);

  // Keyboard Listeners for Live Plaza (e.code supports Bulgarian/Cyrillic and Latin keyboards alike)
  useEffect(() => {
    if (activeTable) return;
    const isTyping = () => {
      const tag = document.activeElement?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    };

    const triggerJumpOrFlyUp = () => {
      const p = localPhysRef.current;
      if (p.flying) {
        keysRef.current.up = true;
        return;
      }
      if (!p.jumping && p.y <= 1) {
        sound.jump();
        p.jumping = true;
        p.vy = isVipOrAboveRank(user.rank) ? 14.5 : 11.2;
        p.flipAngle = 0.05;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping()) return;
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
      }
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keysRef.current.left = true;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keysRef.current.right = true;
      if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        if (localPhysRef.current.flying) e.preventDefault();
        keysRef.current.down = true;
      }
      if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'Space') {
        if (e.code === 'Space' || localPhysRef.current.flying || e.code === 'ArrowUp') {
          e.preventDefault();
        }
        triggerJumpOrFlyUp();
      }
      if (e.code === 'KeyF' && isStaffRank(user.rank)) {
        localPhysRef.current.flying = !localPhysRef.current.flying;
        if (!localPhysRef.current.flying) {
          localPhysRef.current.x = Math.max(28, Math.min(PLAZA_W - 28, localPhysRef.current.x));
          localPhysRef.current.y = Math.max(0, Math.min(138, localPhysRef.current.y));
          localPhysRef.current.jumping = localPhysRef.current.y > 0;
          localPhysRef.current.vy = 0;
        } else {
          localPhysRef.current.flipAngle = 0;
        }
        setIsFlyingState(localPhysRef.current.flying);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keysRef.current.left = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keysRef.current.right = false;
      if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'Space') keysRef.current.up = false;
      if (e.code === 'KeyS' || e.code === 'ArrowDown') keysRef.current.down = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      keysRef.current = { left: false, right: false, up: false, down: false };
    };
  }, [activeTable, user.rank]);

  // Plaza 60FPS Canvas Animation + Physics Loop (with unclipped viewport flight overlay for Admins)
  useEffect(() => {
    if (activeTable) return;
    const cv = plazaCanvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let tick = 0;

    const loop = () => {
      tick += 1;
      const p = localPhysRef.current;
      const keys = keysRef.current;
      const walking = keys.left || keys.right;
      const rect = cv.getBoundingClientRect();
      const canFlyAnywhere = p.flying && isStaffRank(user.rank);

      if (canFlyAnywhere) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const scaleX = rect.width > 10 ? rect.width / PLAZA_W : 1;
        const scaleY = rect.height > 10 ? rect.height / PLAZA_H : 1;
        const minPlazaX = Math.max(-680, (28 - rect.left) / scaleX);
        const maxPlazaX = Math.min(2550, (vw - 28 - rect.left) / scaleX);
        // screenY = rect.top + (GROUND_Y - p.y) * scaleY -> p.y = GROUND_Y - (screenY - rect.top) / scaleY
        const maxPlazaY = Math.min(880, GROUND_Y - (62 - rect.top) / scaleY);
        const minPlazaY = Math.max(-560, GROUND_Y - (vh - 22 - rect.top) / scaleY);

        if (keys.left) {
          p.x = Math.max(minPlazaX, p.x - 5.2);
          p.dir = -1;
        }
        if (keys.right) {
          p.x = Math.min(maxPlazaX, p.x + 5.2);
          p.dir = 1;
        }
        if (keys.up) p.y = Math.min(maxPlazaY, p.y + 4.8);
        if (keys.down) p.y = Math.max(minPlazaY, p.y - 4.8);
        p.jumping = false;
        p.vy = 0;
        p.flipAngle = 0;
      } else {
        if (keys.left) {
          p.x = Math.max(28, p.x - 4.2);
          p.dir = -1;
        }
        if (keys.right) {
          p.x = Math.min(PLAZA_W - 28, p.x + 4.2);
          p.dir = 1;
        }
        if (p.jumping || p.y > 0) {
          p.y += p.vy;
          p.vy -= 0.62;
          p.flipAngle = Math.min(Math.PI * 2, p.flipAngle + 0.19);
          if (p.y <= 0) {
            p.y = 0;
            p.vy = 0;
            p.jumping = false;
            p.flipAngle = 0;
          }
        }
      }

      const now = performance.now();
      const moving = walking || p.jumping || p.y !== 0 || p.flying;
      if (socket && (moving || now - p.lastEmit > 450) && now - p.lastEmit > 55) {
        p.lastEmit = now;
        socket.emit('minigame:plaza_move', {
          x: Math.round(p.x),
          y: Math.round(p.y),
          vy: p.vy,
          dir: p.dir,
          jumping: p.jumping,
          flying: p.flying,
          flipAngle: p.flipAngle,
        });
      }

      // Draw Plaza Scene
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== PLAZA_W * dpr || cv.height !== PLAZA_H * dpr) {
        cv.width = PLAZA_W * dpr;
        cv.height = PLAZA_H * dpr;
      }
      ctx.save();
      ctx.scale(dpr, dpr);

      // Sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
      sky.addColorStop(0, '#042f2e');
      sky.addColorStop(1, '#065f46');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, PLAZA_W, GROUND_Y);

      // Decorative subtle arcade lights
      ctx.fillStyle = 'rgba(251, 191, 36, 0.08)';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(90 + i * 150, 50 + Math.sin(tick * 0.03 + i) * 8, 28, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ground floor
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, GROUND_Y, PLAZA_W, PLAZA_H - GROUND_Y);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(0, GROUND_Y, PLAZA_W, 3);

      // Floor tiles
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.18)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < PLAZA_W; gx += 46) {
        ctx.beginPath();
        ctx.moveTo(gx, GROUND_Y + 3);
        ctx.lineTo(gx - 18, PLAZA_H);
        ctx.stroke();
      }

      // Render every plaza player (using local smoothed coords for self)
      const peers = plazaPlayersRef.current;
      const list: MiniGamePlazaPlayer[] = peers.some(pp => pp.username === user.username)
        ? peers.map(pp =>
            pp.username === user.username
              ? {
                  ...pp,
                  x: p.x,
                  y: p.y,
                  dir: p.dir,
                  jumping: p.jumping,
                  flying: p.flying,
                  flipAngle: p.flipAngle,
                }
              : pp,
          )
        : [
            ...peers,
            {
              socketId: 'self',
              username: user.username,
              rank: user.rank,
              skin: user.skin,
              equipped: user.equipped,
              dog: user.dog.equipped,
              gameKind,
              x: p.x,
              y: p.y,
              vy: p.vy,
              dir: p.dir,
              jumping: p.jumping,
              flying: p.flying,
              flipAngle: p.flipAngle,
            },
          ];

      const flyCv = flyOverlayCanvasRef.current;
      const flyCtx = flyCv ? flyCv.getContext('2d') : null;
      if (flyCv && flyCtx) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        if (flyCv.width !== Math.round(vw * dpr) || flyCv.height !== Math.round(vh * dpr)) {
          flyCv.width = Math.round(vw * dpr);
          flyCv.height = Math.round(vh * dpr);
        }
        flyCtx.clearRect(0, 0, flyCv.width, flyCv.height);
      }

      const newHitBoxes: Array<{ username: string; x1: number; y1: number; x2: number; y2: number }> = [];
      for (const pl of list) {
        const footY = GROUND_Y - pl.y;
        const sc = 0.62;
        const isMe = pl.username === user.username;
        const isMoving = isMe ? walking : Boolean(pl.jumping || pl.flying);
        const isFlyingAdmin = Boolean(pl.flying && isStaffRank(pl.rank));

        if (isFlyingAdmin && flyCtx && rect.width > 10 && rect.height > 10) {
          // Render unclipped in viewport overlay canvas so flying Staff roam the entire screen
          const sx = rect.left + (pl.x / PLAZA_W) * rect.width;
          const sy = rect.top + (footY / PLAZA_H) * rect.height;

          flyCtx.save();
          flyCtx.scale(dpr, dpr);
          flyCtx.save();
          flyCtx.translate(sx, sy);
          if (pl.dir === -1) flyCtx.scale(-1, 1);
          drawRunnerCharacter(flyCtx, 0, 0, {
            skinId: pl.skin || 'stick_white',
            equipped: pl.equipped,
            dogId: pl.dog || 'none',
            scale: sc,
            animTime: tick,
            running: isMoving,
            jumping: pl.jumping,
            flying: true,
            flipAngle: pl.flipAngle || 0,
          });
          flyCtx.restore();

          const rankLabelMap: Record<string, string> = {
            owner: '[OWNER]',
            developer: '[DEV]',
            admin: '[ADMIN]',
            'co-admin': '[CO-ADMIN]',
            moderator: '[MOD]',
            helper: '[HELPER]',
            donator: '[DONATOR]',
            'vip+': '[VIP+]',
            vip: '[VIP]',
          };
          const rankColorMap: Record<string, string> = {
            owner: '#f59e0b',
            developer: '#22d3ee',
            admin: '#f43f5e',
            'co-admin': '#fb923c',
            moderator: '#38bdf8',
            helper: '#34d399',
            donator: '#f472b6',
            'vip+': '#fde047',
            vip: '#fbbf24',
          };
          const prefix = rankLabelMap[pl.rank || 'player'] || '[STAFF]';
          const tag = `${prefix} ${pl.username}`;
          flyCtx.font = 'bold 11px sans-serif';
          const tw = flyCtx.measureText(tag).width + 12;
          const tagY = sy - 80;
          flyCtx.fillStyle = isMe ? 'rgba(251, 191, 36, 0.94)' : 'rgba(15, 23, 42, 0.9)';
          flyCtx.strokeStyle = rankColorMap[pl.rank || 'player'] || '#f43f5e';
          flyCtx.lineWidth = 1.5;
          flyCtx.beginPath();
          flyCtx.roundRect(sx - tw / 2, tagY - 12, tw, 17, 6);
          flyCtx.fill();
          flyCtx.stroke();
          flyCtx.fillStyle = isMe ? '#0f172a' : '#f8fafc';
          flyCtx.textAlign = 'center';
          flyCtx.fillText(tag, sx, tagY);
          flyCtx.restore();
        } else {
          // Ground floor shadow inside plaza
          const shadowScale = Math.max(0.35, 1 - pl.y / 170);
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.beginPath();
          ctx.ellipse(pl.x, GROUND_Y + 6, 17 * shadowScale, 4.5 * shadowScale, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.translate(pl.x, footY);
          if (pl.dir === -1) ctx.scale(-1, 1);
          drawRunnerCharacter(ctx, 0, 0, {
            skinId: pl.skin || 'stick_white',
            equipped: pl.equipped,
            dogId: pl.dog || 'none',
            scale: sc,
            animTime: tick,
            running: isMoving,
            jumping: pl.jumping,
            flying: false,
            flipAngle: pl.flipAngle || 0,
          });
          ctx.restore();

          // Nameplate above head
          const rankLabelMap: Record<string, string> = {
            owner: '[OWNER] ',
            developer: '[DEV] ',
            admin: '[ADMIN] ',
            'co-admin': '[CO-ADMIN] ',
            moderator: '[MOD] ',
            helper: '[HELPER] ',
            donator: '[DONATOR] ',
            'vip+': '[VIP+] ',
            vip: '[VIP] ',
          };
          const rankColorMap: Record<string, string> = {
            owner: '#f59e0b',
            developer: '#22d3ee',
            admin: '#f43f5e',
            'co-admin': '#fb923c',
            moderator: '#38bdf8',
            helper: '#34d399',
            donator: '#f472b6',
            'vip+': '#fde047',
            vip: '#fbbf24',
          };
          const staffLabel = rankLabelMap[pl.rank || 'player'] || '';
          const tag = `${staffLabel}${pl.username}`;
          ctx.font = 'bold 11px sans-serif';
          const tw = ctx.measureText(tag).width + 12;
          const tagY = footY - 80;
          ctx.fillStyle = isMe ? 'rgba(251, 191, 36, 0.92)' : 'rgba(15, 23, 42, 0.85)';
          ctx.strokeStyle = rankColorMap[pl.rank || 'player'] || '#38bdf8';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(pl.x - tw / 2, tagY - 12, tw, 17, 6);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isMe ? '#0f172a' : '#f8fafc';
          ctx.textAlign = 'center';
          ctx.fillText(tag, pl.x, tagY);
        }

        newHitBoxes.push({
          username: pl.username,
          x1: pl.x - 28,
          y1: footY - 90,
          x2: pl.x + 28,
          y2: footY + 12,
        });
      }
      hitBoxesRef.current = newHitBoxes;

      ctx.restore();
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [activeTable, socket, user, gameKind]);

  useEffect(() => {
    const el = roomChatBoxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [roomChat]);

  useEffect(() => {
    const el = tableChatBoxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeTable?.chat]);

  const [catRev, setCatRev] = useState(0);
  useEffect(() => subscribeCatalog(() => setCatRev(v => v + 1)), []);

  const tradeableItems = useMemo(() => {
    return getUserOwnedTradeableItems(user)
      .map(it => ({ ...it, avail: getAvailTradeableCopies(user, it) }))
      .filter(it => it.avail > 0);
  }, [user, catRev]);

  const mySideKey: 'heads' | 'tails' | null = useMemo(() => {
    if (!activeTable || !socket) return null;
    if (activeTable.heads.socketId === socket.id) return 'heads';
    if (activeTable.tails.socketId === socket.id) return 'tails';
    return null;
  }, [activeTable, socket]);

  const mySide: MiniGameSideState | null =
    mySideKey && activeTable ? activeTable[mySideKey] : null;
  const isSpectating = Boolean(activeTable && !mySideKey);
  const bothSeated = Boolean(activeTable?.heads.username && activeTable?.tails.username);
  const curMeta = ROOM_META.find(r => r.id === gameKind) || ROOM_META[0];
  const activeMeta = activeTable ? ROOM_META.find(r => r.id === activeTable.gameKind) || curMeta : curMeta;

  const emitStakeUpdate = (nextItems: TradeItemRef[], nextGold: number, nextBlue: number) => {
    if (!socket || !activeTable || !mySideKey) return;
    socket.emit('minigame:update_stake', {
      tableId: activeTable.tableId,
      items: nextItems.slice(0, 12),
      gold: Math.max(0, Math.min(user.gold, Math.floor(nextGold) || 0)),
      blue: Math.max(0, Math.min(user.blue, Math.floor(nextBlue) || 0)),
    });
  };

  const adjustDraftItem = (item: TradeItemRef & { avail: number }, delta: number) => {
    if (!activeTable || activeTable.flipping || activeTable.status === 'playing' || activeTable.playAgainPrompt) return;
    const currentQty = draftItems.filter(x => x.kind === item.kind && x.id === item.id).length;
    if (delta > 0) {
      if (draftItems.length >= 12 || currentQty >= item.avail) return;
      sound.click();
      const next = [...draftItems, { kind: item.kind, id: item.id, name: item.name }];
      setDraftItems(next);
      emitStakeUpdate(next, draftGold, draftBlue);
    } else if (delta < 0 && currentQty > 0) {
      const idx = draftItems.findIndex(x => x.kind === item.kind && x.id === item.id);
      if (idx === -1) return;
      sound.click();
      const next = [...draftItems.slice(0, idx), ...draftItems.slice(idx + 1)];
      setDraftItems(next);
      emitStakeUpdate(next, draftGold, draftBlue);
    }
  };

  const handlePlazaClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cv = plazaCanvasRef.current;
    if (!cv) return;
    const rect = cv.getBoundingClientRect();
    const lx = ((e.clientX - rect.left) / rect.width) * PLAZA_W;
    const ly = ((e.clientY - rect.top) / rect.height) * PLAZA_H;
    for (let i = hitBoxesRef.current.length - 1; i >= 0; i--) {
      const hb = hitBoxesRef.current[i];
      if (lx >= hb.x1 && lx <= hb.x2 && ly >= hb.y1 && ly <= hb.y2) {
        sound.click();
        const found = plazaPlayersRef.current.find(p => p.username === hb.username);
        if (canViewPlayerIds && found?.playerId) {
          copyPlayerIdToClipboard(found.playerId, found.username, msg => {
            setBannerMsg(msg);
            window.setTimeout(() => setBannerMsg(''), 2400);
          });
        }
        setInspectTarget(hb.username);
        return;
      }
    }
  };

  const renderTableSide = (side: MiniGameSideState, isHeads: boolean) => {
    const grouped = groupStakeItems(side.items || []);
    const isMe = Boolean(socket && side.socketId === socket.id);
    const isWinner =
      Boolean(activeTable?.lastWinner && side.username && activeTable.lastWinner === side.username && !activeTable.flipping);

    const roleBadge =
      activeTable?.gameKind === 'coinflip'
        ? isHeads
          ? '🟡 HEADS'
          : '💎 TAILS'
        : isHeads
          ? '🟡 PLAYER 1'
          : '🔵 PLAYER 2';

    return (
      <div
        className={`flex flex-col justify-between rounded-2xl border-2 p-2.5 sm:p-3 transition-all min-h-[195px] ${
          isWinner
            ? 'bg-emerald-950/75 border-amber-300 shadow-[0_0_25px_rgba(251,191,36,0.35)]'
            : isHeads
              ? 'bg-amber-950/35 border-amber-500/45'
              : 'bg-sky-950/35 border-sky-400/45'
        }`}
      >
        {/* Top Side Header */}
        <div className="flex items-center justify-between gap-1.5 mb-1">
          <span
            className={`px-2 py-0.5 rounded-full font-display text-[11px] font-extrabold border ${
              isHeads
                ? 'bg-amber-400 text-slate-950 border-amber-200'
                : 'bg-sky-400 text-slate-950 border-sky-200'
            }`}
          >
            {roleBadge}
          </span>

          {side.username ? (
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                side.accepted ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300 border border-slate-600'
              }`}
            >
              {side.accepted ? 'READY ✓' : activeTable?.status === 'playing' ? 'PLAYING' : 'STAKING'}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900/70 text-slate-400">
              OPEN SEAT
            </span>
          )}
        </div>

        {/* Character Avatar */}
        {side.username ? (
          <button
            type="button"
            onClick={() => {
              sound.click();
              if (side.username) setInspectTarget(side.username);
            }}
            className="flex flex-col items-center my-1 cursor-pointer hover:opacity-90"
          >
            <div className="relative">
              <CharacterPreview
                skinId={side.skin || 'stick_white'}
                equipped={side.equipped}
                dogId={side.dog}
                width={86}
                height={86}
                scale={0.68}
                animated={Boolean(side.accepted || isWinner)}
              />
              {isWinner && (
                <div className="absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-display text-[10px] font-extrabold border border-slate-950 shadow">
                  🏆 WIN
                </div>
              )}
            </div>
            <div className="font-display text-sm font-bold text-white truncate max-w-full flex items-center justify-center gap-1">
              <StaffRankBadge rank={side.rank} compact />
              <span className="truncate">{side.username}</span>
              {isMe && <span className="text-[11px] text-amber-300">(You)</span>}
            </div>
          </button>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-xs italic py-5 gap-2">
            <span>Waiting for Challenger...</span>
            {mySideKey && (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={inviteUserInput}
                  onChange={e => setInviteUserInput(e.target.value)}
                  placeholder="Invite username..."
                  className="w-28 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] text-white not-italic"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = inviteUserInput.trim();
                    if (!clean || !socket || !activeTable) return;
                    sound.click();
                    socket.emit('minigame:invite', {
                      targetUsername: clean,
                      gameKind: activeTable.gameKind,
                      tableId: activeTable.tableId,
                    });
                    setInviteUserInput('');
                    setBannerMsg(`Invited ${clean} to this table!`);
                    window.setTimeout(() => setBannerMsg(''), 2500);
                  }}
                  className="px-2 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-extrabold not-italic flex items-center gap-1 cursor-pointer"
                >
                  <UserPlus className="w-3 h-3" /> Invite
                </button>
              </div>
            )}
          </div>
        )}

        {/* Visual Staked Felt Pile */}
        <div className="mt-1.5 rounded-xl bg-black/35 border border-white/10 p-2 min-h-[60px] flex flex-col justify-center">
          {side.gold === 0 && side.blue === 0 && grouped.length === 0 ? (
            <div className="text-[11px] text-slate-400 text-center">
              {activeTable?.gameKind === 'coinflip' ? 'No stakes placed yet' : 'Optional stakes (0)'}
            </div>
          ) : (
            <div className="space-y-1.5">
              {(side.gold > 0 || side.blue > 0) && (
                <div className="flex flex-wrap items-center justify-center gap-2 font-num text-xs font-extrabold">
                  {side.gold > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/60 text-amber-300">
                      🪙 {side.gold}
                    </span>
                  )}
                  {side.blue > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/60 text-sky-300">
                      💎 {side.blue}
                    </span>
                  )}
                </div>
              )}
              {grouped.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {grouped.map(({ item, qty }) => (
                    <ItemVisualTile key={`${item.kind}:${item.id}`} item={item} qty={qty} size="md" />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="w-screen h-dvh overflow-y-auto overflow-x-hidden flex flex-col bg-gradient-to-br from-[#064e3b] via-[#065f46] to-[#0f172a] text-white game-scroll">
      {/* TOP BAR */}
      <header className="shrink-0 bg-slate-950/75 backdrop-blur-md border-b border-amber-400/30 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => {
              sound.click();
              if (activeTable) {
                socket?.emit('minigame:leave_table');
                setActiveTable(null);
              } else {
                onLeave();
              }
            }}
            className="arcade-btn px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-white/15 text-white font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{activeTable ? 'Leave Table' : 'Menu'}</span>
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <Dices className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400 shrink-0" />
            <h1 className="font-display text-base sm:text-xl font-bold text-amber-300 text-outline-sm truncate">
              {activeTable ? `${activeMeta.icon} ${activeTable.title}` : `${curMeta.icon} ${curMeta.label}`}
            </h1>
          </div>
          {isSpectating && (
            <span className="px-2 py-0.5 rounded-full bg-purple-600/80 border border-purple-300 text-[11px] font-bold flex items-center gap-1 shrink-0">
              <Eye className="w-3.5 h-3.5" /> Admin Spectate
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {user.dog?.equipped && user.dog.equipped !== 'none' && (
            <MiniGameCompanionPet
              dogId={user.dog.equipped}
              excited={Boolean(activeTable?.postMatchSummary?.winnerUsername === user.username)}
            />
          )}
          <div className="flex items-center gap-2 bg-slate-900/90 border border-amber-500/40 rounded-full px-3 py-1 font-num text-xs sm:text-sm font-extrabold">
            <span className="text-amber-300">🪙 {user.gold}</span>
            <span className="opacity-35">|</span>
            <span className="text-sky-300">💎 {user.blue}</span>
          </div>

          {!activeTable && (
            <button
              onClick={() => {
                sound.click();
                setNewTitle(`${user.username}'s ${curMeta.short}`);
                setNewPassword('');
                setShowCreateModal(true);
              }}
              className="arcade-btn px-3.5 py-1.5 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 border border-amber-200/40 text-slate-950 font-display text-xs sm:text-sm font-extrabold flex items-center gap-1.5 cursor-pointer shadow-lg"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Create Table</span>
            </button>
          )}
        </div>
      </header>

      {/* 5-ROOM SWITCHER TABS (HORIZONTALLY SCROLLABLE) */}
      {!activeTable && (
        <div className="shrink-0 bg-slate-950/55 backdrop-blur-md border-b border-white/10 px-3 sm:px-5 py-2 flex items-center gap-2 overflow-x-auto game-scroll">
          {ROOM_META.map(rm => {
            const selected = rm.id === gameKind;
            return (
              <button
                key={rm.id}
                type="button"
                onClick={e => {
                  e.currentTarget.blur();
                  sound.tab();
                  setGameKind(rm.id);
                }}
                className={`shrink-0 px-3 py-1.5 rounded-xl border text-xs font-display font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                  selected
                    ? 'bg-amber-400 border-amber-200/60 text-slate-950 shadow'
                    : 'bg-slate-900/75 border-white/15 text-slate-200 hover:bg-slate-800/90'
                }`}
              >
                <span>{rm.icon}</span>
                <span>{rm.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* ALERT / RESULT BANNER */}
      {(errorMsg || bannerMsg) && (
        <div className="shrink-0 px-4 pt-2">
          {errorMsg && (
            <div className="max-w-3xl mx-auto px-4 py-2 rounded-xl bg-rose-600/90 border border-rose-300/60 text-white text-xs font-bold text-center shadow-lg">
              {errorMsg}
            </div>
          )}
          {bannerMsg && !errorMsg && (
            <div className="max-w-3xl mx-auto px-4 py-2 rounded-xl bg-amber-400 border border-amber-200/60 text-slate-950 font-display text-sm font-extrabold text-center shadow-lg">
              {bannerMsg}
            </div>
          )}
        </div>
      )}

      {/* BODY */}
      {!activeTable ? (
        <div className="flex-1 min-h-0 p-2.5 sm:p-4 flex flex-col gap-3">
          {/* Unclipped Full-Viewport Overlay for Flying Admins */}
          <canvas
            ref={flyOverlayCanvasRef}
            className="fixed inset-0 pointer-events-none z-40 w-screen h-dvh"
          />

          {/* TOP: TABLES GRID + PUBLIC ROOM CHAT */}
          <div className="flex-1 min-h-[260px] grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* TABLES GRID */}
            <div className="lg:col-span-8 flex flex-col min-h-[240px] bg-slate-950/60 backdrop-blur-md border border-white/15 rounded-3xl p-3 sm:p-4 shadow-xl">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-400" />
                  <h2 className="font-display text-base sm:text-lg font-bold text-white">
                    {curMeta.short} Tables ({tables.length})
                  </h2>
                </div>
                <span className="text-[11px] text-emerald-200/80 font-bold truncate">
                  {curMeta.desc}
                </span>
              </div>

              {tables.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-6 border border-dashed border-emerald-400/35 rounded-2xl">
                  <Dices className="w-10 h-10 text-amber-400/70 mb-2" />
                  <div className="font-display text-lg font-bold text-amber-200">
                    No {curMeta.short} Tables Open Yet
                  </div>
                  <p className="text-xs text-slate-300 mt-1 mb-4 max-w-sm">
                    Create a public or password-locked table, optionally stake Coins or Inventory items, and challenge rivals 1v1!
                  </p>
                  <button
                    onClick={e => {
                      e.currentTarget.blur();
                      sound.click();
                      setNewTitle(`${user.username}'s ${curMeta.short}`);
                      setNewPassword('');
                      setShowCreateModal(true);
                    }}
                    className="arcade-btn px-5 py-2 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 border border-amber-200/40 text-slate-950 font-display text-sm font-extrabold cursor-pointer"
                  >
                    + Host First Table
                  </button>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto game-scroll grid grid-cols-1 sm:grid-cols-2 gap-3 pr-1 content-start max-h-[380px]">
                  {tables.map(t => {
                    const canJoin = t.status === 'open' && !t.tailsUsername;
                    return (
                      <div
                        key={t.tableId}
                        className="rounded-2xl bg-slate-900/85 border border-emerald-400/35 hover:border-emerald-400/60 transition-colors p-3 flex flex-col justify-between gap-2.5 shadow-lg"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-display font-bold text-sm text-amber-300 truncate flex items-center gap-1.5">
                              {t.hasPassword ? (
                                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              ) : (
                                <Unlock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              )}
                              <span className="truncate">{t.title}</span>
                            </div>
                            <div className="text-[11px] text-slate-400">Host: {t.hostUsername}</div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                              t.status === 'playing'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                                : canJoin
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                                  : 'bg-slate-700 text-slate-300'
                            }`}
                          >
                            {t.status === 'playing' ? '🎲 IN GAME' : canJoin ? 'OPEN 1/2' : 'FULL 2/2'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 bg-slate-950/60 rounded-lg p-2 border border-slate-800 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {t.headsSkin ? (
                              <SkinThumb skinId={t.headsSkin} size={26} />
                            ) : (
                              <div className="w-6 h-6 rounded bg-slate-800" />
                            )}
                            <div className="min-w-0">
                              <div className="text-[9px] text-amber-300 font-bold">PLAYER 1</div>
                              <div className="truncate font-bold">{t.headsUsername || 'Open'}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 min-w-0">
                            {t.tailsSkin ? (
                              <SkinThumb skinId={t.tailsSkin} size={26} />
                            ) : (
                              <div className="w-6 h-6 rounded bg-slate-800 flex items-center justify-center text-[10px] text-slate-500">
                                ?
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-[9px] text-sky-300 font-bold">PLAYER 2</div>
                              <div className="truncate font-bold text-slate-200">{t.tailsUsername || 'Waiting...'}</div>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div className="font-num text-[11px] font-bold text-amber-200">
                            Pot: {t.potGold}🪙 {t.potBlue}💎 {t.potItemsCount}📦
                          </div>

                          <div className="flex items-center gap-1.5">
                            {isStaffRank(user.rank) && (
                              <button
                                onClick={e => {
                                  e.currentTarget.blur();
                                  sound.click();
                                  socket?.emit('minigame:spectate_table', { tableId: t.tableId });
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Spectate</span>
                              </button>
                            )}
                            {canJoin && (
                              <button
                                onClick={e => {
                                  e.currentTarget.blur();
                                  sound.lobbyJoin();
                                  if (t.hasPassword) {
                                    setJoinPassword('');
                                    setPasswordPromptTable(t);
                                  } else {
                                    socket?.emit('minigame:join_table', { tableId: t.tableId });
                                  }
                                }}
                                className="arcade-btn px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 border border-slate-950 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                              >
                                Join Table
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* PUBLIC MINI-GAMES ROOM CHAT */}
            <div className="lg:col-span-4 flex flex-col min-h-[240px] max-h-[420px] bg-slate-950/75 backdrop-blur-md border border-white/15 rounded-3xl overflow-hidden shadow-xl">
              <div className="px-3.5 py-2.5 bg-slate-900/90 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-emerald-400" />
                  <span className="font-display font-bold text-sm">{curMeta.short} Public Chat</span>
                </div>
                <span className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Users className="w-3 h-3" /> Open Lobby
                </span>
              </div>

              <div ref={roomChatBoxRef} className="flex-1 overflow-y-auto game-scroll p-3 space-y-1.5 text-xs">
                {roomChat.length === 0 ? (
                  <div className="text-slate-500 italic text-center py-6">
                    Say hello, call out bets, or invite players to your table!
                  </div>
                ) : (
                  roomChat.map(m => (
                    <div
                      key={m.id}
                      className={`rounded-lg px-2.5 py-1.5 break-words ${
                        m.isSystem
                          ? 'bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 font-bold'
                          : m.isAdmin
                            ? 'bg-purple-600/25 border border-purple-400/60 text-purple-100'
                            : m.username === user.username
                              ? 'bg-emerald-600/25 border border-emerald-500/40 text-white'
                              : 'bg-slate-800/80 border border-slate-700 text-slate-200'
                      }`}
                    >
                      {!m.isSystem && (
                        <button
                          type="button"
                          onClick={() => {
                            if (canViewPlayerIds) {
                              copyPlayerIdToClipboard(m.playerId, m.username, msg => {
                                setBannerMsg(msg);
                                window.setTimeout(() => setBannerMsg(''), 2400);
                              });
                            }
                            setInspectTarget(m.username);
                          }}
                          title={canViewPlayerIds ? 'Click to copy Player ID & Inspect' : `Inspect ${m.username}`}
                          className="inline-flex items-center gap-1 font-bold text-amber-300 mr-1.5 hover:underline cursor-pointer"
                        >
                          <StaffRankBadge rank={m.rank} compact />
                          <span>{m.username}</span>
                          <span>:</span>
                        </button>
                      )}
                      <span>{m.text}</span>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={e => {
                  e.preventDefault();
                  const clean = roomChatInput.trim();
                  if (!clean || !socket) return;
                  socket.emit('minigame:public_chat', { text: clean, gameKind });
                  setRoomChatInput('');
                }}
                className="p-2.5 bg-slate-900 border-t border-slate-700 flex gap-2"
              >
                <input
                  type="text"
                  value={roomChatInput}
                  onChange={e => setRoomChatInput(e.target.value)}
                  maxLength={160}
                  placeholder={`Chat in ${curMeta.short} room...`}
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>

          {/* BOTTOM: LIVE INTERACTIVE GROUND PLAZA (Walk, Frontflip Jump, VIP High Jump, Full-Screen Admin Flight, Click to Inspect) */}
          <div className="rounded-3xl bg-slate-950/70 backdrop-blur-md border border-emerald-400/30 p-2.5 sm:p-3 space-y-2 shrink-0 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-emerald-300">
                  🏃 Live Room Plaza ({plazaPlayers.length} online)
                </span>
                <span className="hidden md:inline text-[11px] text-slate-300">
                  A/D Walk · Space/W Jump (Frontflip{user.rank !== 'player' ? ' · VIP High Jump!' : ''}) · Click any stickman to inspect!
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {isStaffRank(user.rank) && (
                  <button
                    type="button"
                    onClick={e => {
                      e.currentTarget.blur();
                      localPhysRef.current.flying = !localPhysRef.current.flying;
                      if (!localPhysRef.current.flying) {
                        localPhysRef.current.x = Math.max(28, Math.min(PLAZA_W - 28, localPhysRef.current.x));
                        localPhysRef.current.y = Math.max(0, Math.min(138, localPhysRef.current.y));
                        localPhysRef.current.jumping = localPhysRef.current.y > 0;
                        localPhysRef.current.vy = 0;
                      }
                      setIsFlyingState(localPhysRef.current.flying);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer border ${
                      isFlyingState
                        ? 'bg-amber-400 text-slate-950 border-white'
                        : 'bg-slate-800 text-amber-300 border-amber-500/50'
                    }`}
                  >
                    <Feather className="w-3.5 h-3.5" />
                    <span>{isFlyingState ? 'Flying ON (WASD)' : 'Fly (F)'}</span>
                  </button>
                )}

                {/* Touch Controls for Mobile Landscape */}
                <div className="flex items-center gap-1 md:hidden">
                  <button
                    type="button"
                    onMouseDown={() => (keysRef.current.left = true)}
                    onMouseUp={() => (keysRef.current.left = false)}
                    onTouchStart={() => (keysRef.current.left = true)}
                    onTouchEnd={() => (keysRef.current.left = false)}
                    className="px-2.5 py-1 rounded bg-slate-800 border border-slate-600 text-xs font-bold"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    onMouseDown={() => (keysRef.current.right = true)}
                    onMouseUp={() => (keysRef.current.right = false)}
                    onTouchStart={() => (keysRef.current.right = true)}
                    onTouchEnd={() => (keysRef.current.right = false)}
                    className="px-2.5 py-1 rounded bg-slate-800 border border-slate-600 text-xs font-bold"
                  >
                    ▶
                  </button>
                  <button
                    type="button"
                    onClick={e => {
                      e.currentTarget.blur();
                      const p = localPhysRef.current;
                      if (p.flying) {
                        p.y = Math.min(820, p.y + 32);
                      } else if (!p.jumping && p.y <= 1) {
                        sound.jump();
                        p.jumping = true;
                        p.vy = isVipOrAboveRank(user.rank) ? 14.5 : 11.2;
                        p.flipAngle = 0.05;
                      }
                    }}
                    className="px-2.5 py-1 rounded bg-emerald-600 border border-emerald-400 text-xs font-bold"
                  >
                    Jump
                  </button>
                </div>
              </div>
            </div>

            <div className="w-full overflow-x-auto game-scroll rounded-xl border border-emerald-400/30 bg-slate-950">
              <canvas
                ref={plazaCanvasRef}
                onClick={handlePlazaClick}
                className="w-full min-w-[600px] h-36 sm:h-44 block cursor-pointer"
              />
            </div>
          </div>
        </div>
      ) : (
        /* ========== SEATED / SPECTATING TABLE ARENA (ALL 4 GAME MODES) ========== */
        <div className="flex-1 min-h-0 p-2.5 sm:p-4 flex flex-col gap-3 overflow-y-auto game-scroll">
          <div className="relative rounded-3xl bg-gradient-to-b from-[#065f46] via-[#064e3b] to-[#022c22] border border-amber-400/50 p-3 sm:p-4 shadow-2xl">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
              <div className="md:col-span-3">{renderTableSide(activeTable.heads, true)}</div>

              {/* CENTER GAME STAGE (CoinFlip OR TicTacToe OR Dots & Boxes OR Mills OR RPS) */}
              <div className="md:col-span-6 flex flex-col items-center justify-center py-1 px-2 text-center relative">
                {activeTable.gameKind !== 'coinflip' && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5 mb-1">
                    <span className="px-2 py-0.5 rounded-full bg-slate-950/70 border border-white/15 text-[10px] font-extrabold text-amber-300">
                      Match #{activeTable.matchNumber || 1}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-bold text-emerald-200">
                      First Move: {(activeTable.starterRole === 'tails' ? activeTable.tails.username : activeTable.heads.username) || (activeTable.starterRole === 'tails' ? 'Player 2' : 'Host')}
                    </span>
                  </div>
                )}
                <div className="text-[11px] font-bold text-amber-200/90 uppercase tracking-wider mb-1">
                  Total Pot: {(activeTable.heads.gold + activeTable.tails.gold) || activeTable.lastPotGold}🪙 ·{' '}
                  {(activeTable.heads.blue + activeTable.tails.blue) || activeTable.lastPotBlue}💎 ·{' '}
                  {(activeTable.heads.items.length + activeTable.tails.items.length) || activeTable.lastPotItemsCount}📦
                </div>

                {activeTable.gameKind === 'coinflip' ? (
                  <div className="h-32 flex items-center justify-center">
                    <div
                      className={`relative w-24 h-24 rounded-full border-4 flex flex-col items-center justify-center shadow-2xl ${
                        activeTable.flipping
                          ? `animate-coinflip-${activeTable.animStyle} border-amber-200 bg-gradient-to-br from-amber-300 via-yellow-400 to-orange-500 text-slate-950`
                          : activeTable.lastResult === 'tails'
                            ? 'border-sky-200 bg-gradient-to-br from-sky-300 via-cyan-400 to-blue-600 text-slate-950'
                            : 'border-amber-200 bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-600 text-slate-950'
                      }`}
                    >
                      <Sparkles className="w-5 h-5 mb-0.5" />
                      <span className="font-display text-sm font-black tracking-wide">
                        {activeTable.flipping
                          ? 'FLIPPING!'
                          : activeTable.lastResult
                            ? activeTable.lastResult.toUpperCase()
                            : 'COINFLIP'}
                      </span>
                      <span className="text-[10px] font-bold opacity-80">
                        {activeTable.flipping ? `Style #${activeTable.animStyle}` : '50 / 50'}
                      </span>
                    </div>
                  </div>
                ) : activeTable.gameKind === 'tictactoe' && activeTable.tttBoard ? (
                  <TicTacToeBoard
                    board={activeTable.tttBoard}
                    myRole={mySideKey}
                    headsName={activeTable.heads.username || 'Player 1'}
                    tailsName={activeTable.tails.username || 'Player 2'}
                    onMove={index => {
                      sound.click();
                      socket?.emit('minigame:move', { tableId: activeTable.tableId, index });
                    }}
                  />
                ) : activeTable.gameKind === 'dotsandboxes' && activeTable.dabBoard ? (
                  <DotsAndBoxesBoard
                    board={activeTable.dabBoard}
                    myRole={mySideKey}
                    headsName={activeTable.heads.username || 'Player 1'}
                    tailsName={activeTable.tails.username || 'Player 2'}
                    onMove={(edgeType, index) => {
                      sound.click();
                      socket?.emit('minigame:move', { tableId: activeTable.tableId, edgeType, index });
                    }}
                  />
                ) : activeTable.gameKind === 'mills' && activeTable.millsBoard ? (
                  <MillsBoard
                    board={activeTable.millsBoard}
                    myRole={mySideKey}
                    headsName={activeTable.heads.username || 'Player 1'}
                    tailsName={activeTable.tails.username || 'Player 2'}
                    finished={activeTable.playAgainPrompt}
                    onClickNode={node => {
                      sound.click();
                      socket?.emit('minigame:move', { tableId: activeTable.tableId, node });
                    }}
                  />
                ) : activeTable.gameKind === 'rps' && activeTable.rpsBoard ? (
                  <RockPaperScissorsBoard
                    board={activeTable.rpsBoard}
                    myRole={mySideKey}
                    headsName={activeTable.heads.username || 'Player 1'}
                    tailsName={activeTable.tails.username || 'Player 2'}
                    finished={activeTable.playAgainPrompt}
                    onPick={choice => {
                      sound.click();
                      socket?.emit('minigame:move', { tableId: activeTable.tableId, choice });
                    }}
                  />
                ) : (
                  <div className="py-10 px-4 rounded-2xl bg-black/25 border border-emerald-400/30 text-xs text-emerald-100/90 max-w-xs">
                    <div className="text-2xl mb-1">{activeMeta.icon}</div>
                    <div className="font-display text-base font-bold text-amber-300 mb-1">
                      {activeMeta.label}
                    </div>
                    <p>
                      {bothSeated
                        ? 'Stake Gold, Blue Coins or Items below (or play free for 0) and both players click READY to begin!'
                        : 'Waiting for a second player to join — you can add Gold, Blue Coins or Items below right now!'}
                    </p>
                  </div>
                )}

                {activeTable.lastWinner && !activeTable.flipping && (
                  <div className="mt-1 w-full max-w-xs">
                    <VictoryBurstBanner
                      animId={activeTable.lastWinner.toLowerCase() === user.username.toLowerCase() ? user.victoryAnim : 'confetti_crown'}
                      winnerName={activeTable.lastWinner}
                      subtitle="Match Winner!"
                      compact
                    />
                  </div>
                )}
                {activeTable.lastResult === 'draw' && !activeTable.flipping && (
                  <div className="mt-1 px-3 py-1 rounded-full bg-slate-200 border-2 border-slate-950 text-slate-950 font-display text-xs font-extrabold shadow">
                    🤝 Draw! Stakes Returned
                  </div>
                )}

                {/* Play Again Prompt */}
                {activeTable.playAgainPrompt && mySideKey && (
                  <div className="mt-2.5 w-full max-w-xs rounded-xl bg-slate-950/90 border-2 border-amber-400 p-2.5 space-y-2 shadow-xl">
                    <div className="font-display text-xs font-bold text-amber-300">
                      Play Again on this table?
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => {
                          sound.click();
                          socket?.emit('minigame:play_again', { tableId: activeTable.tableId, choice: 'again' });
                        }}
                        disabled={activeTable.playAgainReady[mySideKey]}
                        className="arcade-btn flex-1 py-1.5 rounded-lg bg-emerald-500 disabled:opacity-60 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                      >
                        {activeTable.playAgainReady[mySideKey] ? 'Waiting...' : 'Yes, Again!'}
                      </button>
                      <button
                        onClick={() => {
                          sound.click();
                          socket?.emit('minigame:play_again', { tableId: activeTable.tableId, choice: 'leave' });
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-display text-xs font-bold cursor-pointer"
                      >
                        Leave
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="md:col-span-3">{renderTableSide(activeTable.tails, false)}</div>
            </div>
          </div>

          {/* BOTTOM ROW: STAKE BUILDER (LEFT) + CHAT (RIGHT) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 flex-1 min-h-[220px]">
            {/* STAKE BUILDER */}
            <div className="lg:col-span-7 bg-slate-950/75 backdrop-blur-md border border-white/15 rounded-3xl p-3 sm:p-4 flex flex-col gap-2.5 shadow-xl">
              {isSpectating ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-300 text-xs p-4">
                  <Eye className="w-8 h-8 text-purple-400 mb-2" />
                  <div className="font-display text-base font-bold text-purple-200">Admin Spectator Mode</div>
                  <p className="text-slate-400 mt-1">
                    Watching {activeTable.heads.username || 'Open'} vs {activeTable.tails.username || 'Open'}. You can send messages in Table Chat on the right.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Coins className="w-4 h-4 text-amber-400" />
                      <span className="font-display text-sm font-bold text-amber-300">
                        Your Stake · Gold, Blue &amp; Items ({draftItems.length}/12{activeTable.gameKind !== 'coinflip' ? ' · optional' : ''})
                      </span>
                    </div>
                    <button
                      disabled={!bothSeated || activeTable.flipping || activeTable.status === 'playing' || activeTable.playAgainPrompt}
                      onClick={() => {
                        sound.click();
                        socket?.emit('minigame:ready', {
                          tableId: activeTable.tableId,
                          ready: !mySide?.accepted,
                        });
                      }}
                      className={`arcade-btn px-4 py-1.5 rounded-xl border-2 border-slate-950 font-display text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-45 flex items-center gap-1.5 ${
                        mySide?.accepted ? 'bg-amber-400 text-slate-950' : 'bg-emerald-500 text-slate-950'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {mySide?.accepted
                          ? 'Cancel Ready'
                          : activeTable.gameKind === 'coinflip'
                            ? 'READY TO FLIP'
                            : 'READY TO PLAY'}
                      </span>
                    </button>
                  </div>

                  {/* Gold & Blue Coin Stake Controls */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="flex items-center gap-2 bg-slate-900 rounded-xl px-2.5 py-1.5 border border-slate-700">
                      <span className="font-bold text-amber-300 shrink-0">🪙 Gold:</span>
                      <input
                        type="number"
                        min={0}
                        max={user.gold}
                        disabled={activeTable.flipping || activeTable.status === 'playing' || activeTable.playAgainPrompt}
                        value={draftGold}
                        onChange={e => {
                          const v = Math.max(0, Math.min(user.gold, Math.floor(Number(e.target.value) || 0)));
                          setDraftGold(v);
                          emitStakeUpdate(draftItems, v, draftBlue);
                        }}
                        className="w-full min-w-0 bg-slate-950 border border-slate-700 rounded px-2 py-1 font-num text-white"
                      />
                    </div>
                    <div className="flex items-center gap-2 bg-slate-900 rounded-xl px-2.5 py-1.5 border border-slate-700">
                      <span className="font-bold text-sky-300 shrink-0">💎 Blue:</span>
                      <input
                        type="number"
                        min={0}
                        max={user.blue}
                        disabled={activeTable.flipping || activeTable.status === 'playing' || activeTable.playAgainPrompt}
                        value={draftBlue}
                        onChange={e => {
                          const v = Math.max(0, Math.min(user.blue, Math.floor(Number(e.target.value) || 0)));
                          setDraftBlue(v);
                          emitStakeUpdate(draftItems, draftGold, v);
                        }}
                        className="w-full min-w-0 bg-slate-950 border border-slate-700 rounded px-2 py-1 font-num text-white"
                      />
                    </div>
                  </div>

                  {/* Rarity Category Filter Tabs */}
                  <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold">
                    {(['all', 'normal', 'premium', 'rare', 'event', 'ultra', 'cash'] as const).map(cat => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setRarityFilter(cat)}
                        className={`px-2 py-0.5 rounded-md border uppercase cursor-pointer transition-colors ${
                          rarityFilter === cat
                            ? 'bg-amber-400 text-slate-950 border-white'
                            : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Stackable Multi-Copy Inventory Picker */}
                  <div className="flex-1 min-h-[130px] max-h-52 overflow-y-auto game-scroll grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 p-1.5 bg-slate-900/70 rounded-xl border border-slate-800">
                    {tradeableItems.filter(it => rarityFilter === 'all' || (getTradeItemRarity(it) || 'normal') === rarityFilter).length === 0 ? (
                      <div className="col-span-full text-center text-xs text-slate-500 py-6">
                        {tradeableItems.length === 0
                          ? 'No extra tradeable items in inventory — bet Gold/Blue Coins or play free!'
                          : `No ${rarityFilter} items available to stake.`}
                      </div>
                    ) : (
                      tradeableItems
                        .filter(it => rarityFilter === 'all' || (getTradeItemRarity(it) || 'normal') === rarityFilter)
                        .map(it => {
                          const qty = draftItems.filter(x => x.kind === it.kind && x.id === it.id).length;
                          const lockedStake = activeTable.flipping || activeTable.status === 'playing' || activeTable.playAgainPrompt;
                          return (
                            <div
                              key={`${it.kind}:${it.id}`}
                              className={`rounded-2xl border p-1.5 flex items-center justify-between gap-1.5 text-[11px] ${
                                qty > 0
                                  ? 'bg-amber-400/15 border-amber-400 text-amber-100'
                                  : 'bg-slate-800/80 border-slate-700 text-slate-200'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <ItemVisualTile item={it} size="md" selected={qty > 0} />
                                <div className="min-w-0">
                                  <div className="font-bold truncate">{it.name}</div>
                                  <div className="text-[9px] font-num text-slate-400">
                                    Own: ×{it.avail}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={qty <= 0 || lockedStake}
                                  onClick={() => adjustDraftItem(it, -1)}
                                  className="w-5 h-5 rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="font-num font-bold w-4 text-center">{qty}</span>
                                <button
                                  type="button"
                                  disabled={qty >= it.avail || draftItems.length >= 12 || lockedStake}
                                  onClick={() => adjustDraftItem(it, 1)}
                                  className="w-5 h-5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })
                    )}
                  </div>
                </>
              )}
            </div>

            {/* TABLE CHAT (PLUS SOLO HOST ROOM CHAT TOGGLE) */}
            <div className="lg:col-span-5 bg-slate-950/75 backdrop-blur-md border border-white/15 rounded-3xl overflow-hidden flex flex-col min-h-[200px] max-h-[320px] shadow-xl">
              <div className="px-3.5 py-2.5 bg-slate-900/90 border-b border-white/10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <MessageCircle className="w-4 h-4 text-amber-400" />
                  <span className="font-display text-sm font-bold">
                    {chatTab === 'table' || bothSeated ? 'Table Chat' : 'Public Lobby Chat'}
                  </span>
                </div>
                {!bothSeated && !isSpectating && (
                  <div className="flex items-center gap-1 text-[10px]">
                    <button
                      onClick={() => {
                        setChatTab('table');
                        setUnreadTableChat(0);
                      }}
                      className={`relative px-2 py-0.5 rounded font-bold cursor-pointer flex items-center gap-1 ${
                        chatTab === 'table' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      <span>Table</span>
                      {unreadTableChat > 0 && chatTab !== 'table' && (
                        <span className="px-1 rounded-full bg-rose-500 text-white text-[9px] font-num font-extrabold animate-pulse">
                          {unreadTableChat > 9 ? '9+' : unreadTableChat}
                        </span>
                      )}
                    </button>
                    <button
                      onClick={() => {
                        setChatTab('public');
                        setUnreadPublicChat(0);
                      }}
                      className={`relative px-2 py-0.5 rounded font-bold cursor-pointer flex items-center gap-1 ${
                        chatTab === 'public' ? 'bg-emerald-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      <span>Lobby</span>
                      {unreadPublicChat > 0 && chatTab !== 'public' && (
                        <span className="px-1 rounded-full bg-rose-500 text-white text-[9px] font-num font-extrabold animate-pulse">
                          {unreadPublicChat > 9 ? '9+' : unreadPublicChat}
                        </span>
                      )}
                    </button>
                  </div>
                )}
              </div>

              <div ref={tableChatBoxRef} className="flex-1 overflow-y-auto game-scroll p-2.5 space-y-1.5 text-xs">
                {(chatTab === 'public' && !bothSeated ? roomChat : activeTable.chat).map(m => (
                  <div
                    key={m.id}
                    className={`rounded-lg px-2.5 py-1.5 break-words ${
                      m.isSystem
                        ? 'bg-amber-500/15 border border-amber-400/40 text-amber-200 font-bold'
                        : m.isAdmin
                          ? 'bg-purple-600/30 border border-purple-400 text-purple-100 font-bold'
                          : m.username === user.username
                            ? 'bg-sky-600/25 border border-sky-500/35 text-white'
                            : 'bg-slate-800/80 border border-slate-700 text-slate-200'
                    }`}
                  >
                    {!m.isSystem && (
                      <button
                        type="button"
                        onClick={() => {
                          if (canViewPlayerIds) {
                            copyPlayerIdToClipboard(m.playerId, m.username, msg => {
                              setBannerMsg(msg);
                              window.setTimeout(() => setBannerMsg(''), 2400);
                            });
                          }
                          setInspectTarget(m.username);
                        }}
                        title={canViewPlayerIds ? 'Click to copy Player ID & Inspect' : `Inspect ${m.username}`}
                        className="inline-flex items-center gap-1 font-bold text-amber-300 mr-1.5 hover:underline cursor-pointer"
                      >
                        <StaffRankBadge rank={m.rank} compact />
                        <span>{m.username}</span>
                        <span>:</span>
                      </button>
                    )}
                    <span>{m.text}</span>
                  </div>
                ))}
              </div>

              <form
                onSubmit={e => {
                  e.preventDefault();
                  const clean = tableChatInput.trim();
                  if (!clean || !socket) return;
                  if (chatTab === 'public' && !bothSeated && !isSpectating) {
                    socket.emit('minigame:public_chat', { text: clean, gameKind: activeTable.gameKind });
                  } else {
                    socket.emit('minigame:table_chat', { tableId: activeTable.tableId, text: clean });
                  }
                  setTableChatInput('');
                }}
                className="p-2 bg-slate-900 border-t border-slate-700 flex gap-1.5"
              >
                <input
                  type="text"
                  value={tableChatInput}
                  onChange={e => setTableChatInput(e.target.value)}
                  maxLength={160}
                  placeholder={chatTab === 'public' && !bothSeated ? 'Ask lobby players to join...' : 'Chat at table...'}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>

          {/* 15-SECOND DISMISSIBLE POST-GAME SUMMARY BOARD (ALL 5 MINIGAMES) */}
          {(() => {
            const pms = activeTable.postMatchSummary;
            if (!pms) return null;
            const secsLeft = Math.ceil((pms.expiresAt - summaryNow) / 1000);
            const sumKey = `${activeTable.tableId}:${pms.id}`;
            if (secsLeft <= 0 || dismissedSummaryKey === sumKey) return null;
            const headsGrouped = groupStakeItems(pms.headsSide.items || []);
            const tailsGrouped = groupStakeItems(pms.tailsSide.items || []);
            const totalGold = pms.headsSide.gold + pms.tailsSide.gold;
            const totalBlue = pms.headsSide.blue + pms.tailsSide.blue;
            const totalItemsCount = (pms.headsSide.items?.length || 0) + (pms.tailsSide.items?.length || 0);
            const rpsSym = (c: 'rock' | 'paper' | 'scissors' | null) =>
              c === 'rock' ? '✊' : c === 'paper' ? '✋' : c === 'scissors' ? '✌️' : '—';
            return (
              <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
                <div className="w-full max-w-lg rounded-3xl bg-slate-900/95 border-2 border-amber-400/80 p-4 sm:p-5 text-white shadow-2xl space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                        {activeMeta.icon} {activeMeta.label} · Match Summary
                      </div>
                      <h3 className="font-display text-xl sm:text-2xl font-extrabold text-amber-300">
                        {pms.result === 'draw'
                          ? '🤝 Match Ended in a Draw!'
                          : `🏆 ${pms.winnerUsername || 'Winner'} Won!`}
                      </h3>
                      <p className="text-xs text-slate-200 mt-0.5">{pms.scoreText}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-200 font-num text-xs font-extrabold">
                        {secsLeft}s
                      </span>
                      <button
                        type="button"
                        onClick={() => setDismissedSummaryKey(sumKey)}
                        className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 cursor-pointer"
                        title="Dismiss"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Optional RPS round breakdown */}
                  {pms.rpsHistory && pms.rpsHistory.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {pms.rpsHistory.map(r => (
                        <span
                          key={r.round}
                          className="px-2 py-0.5 rounded-xl bg-slate-950/85 border border-white/15 text-[10px] font-bold text-slate-200"
                        >
                          R{r.round}: {rpsSym(r.headsChoice)} vs {rpsSym(r.tailsChoice)}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Pot Summary Bar */}
                  <div className="rounded-2xl bg-slate-950/90 border border-emerald-400/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                    <span className="text-slate-300">
                      {pms.result === 'draw' ? 'Stakes Returned:' : 'Total Pot Exchanged:'}
                    </span>
                    <span className="font-num text-amber-300">
                      🪙 {totalGold} Gold · 💎 {totalBlue} Blue · 📦 {totalItemsCount} Item(s)
                    </span>
                  </div>

                  {/* Two Sides Breakdown */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[
                      {
                        label: 'Player 1',
                        name: pms.headsSide.username || 'Player 1',
                        gold: pms.headsSide.gold,
                        blue: pms.headsSide.blue,
                        grouped: headsGrouped,
                        won: pms.result === 'heads',
                      },
                      {
                        label: 'Player 2',
                        name: pms.tailsSide.username || 'Player 2',
                        gold: pms.tailsSide.gold,
                        blue: pms.tailsSide.blue,
                        grouped: tailsGrouped,
                        won: pms.result === 'tails',
                      },
                    ].map(side => (
                      <div
                        key={side.label}
                        className={`rounded-2xl border-2 p-2.5 space-y-1.5 ${
                          side.won
                            ? 'bg-emerald-950/55 border-amber-300'
                            : 'bg-slate-950/70 border-white/15'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-xs font-bold">
                          <span className="truncate text-white">{side.name}</span>
                          <span className="text-[10px] uppercase text-amber-300">
                            {side.won ? '🏆 Winner' : pms.result === 'draw' ? 'Draw' : side.label}
                          </span>
                        </div>
                        <div className="text-[11px] font-num text-slate-300">
                          Staked: 🪙 {side.gold} · 💎 {side.blue}
                        </div>
                        {side.grouped.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {side.grouped.map(({ item, qty }) => (
                              <ItemVisualTile key={`${item.kind}:${item.id}`} item={item} qty={qty} size="md" />
                            ))}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-500 italic">No items staked</div>
                        )}
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setDismissedSummaryKey(sumKey)}
                    className="arcade-btn w-full py-2.5 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 border border-amber-200/40 text-slate-950 font-display text-sm font-extrabold cursor-pointer"
                  >
                    Dismiss Summary ({secsLeft}s)
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* PLAYER INSPECTOR MODAL */}
      {inspectTarget && (
        <PlayerInspectorModal
          targetUsername={inspectTarget}
          currentUsername={user.username}
          currentUser={user}
          token={token}
          onClose={() => setInspectTarget(null)}
          onInviteRace={onInviteRace}
          onInviteCoinFlip={onInviteCoinFlip}
          onInviteMiniGame={onInviteMiniGame}
          onDirectTrade={onDirectTrade}
        />
      )}

      {/* CREATE TABLE MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={e => {
              e.preventDefault();
              sound.lobbyJoin();
              socket?.emit('minigame:create_table', {
                title: newTitle.trim() || `${user.username}'s ${curMeta.short}`,
                password: newPassword.trim(),
                gameKind,
              });
              setShowCreateModal(false);
            }}
            className="w-full max-w-sm rounded-3xl bg-slate-900/95 border border-amber-400/50 p-5 text-white shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-amber-300">
                Create {curMeta.short} Table
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Table Name</label>
              <input
                type="text"
                maxLength={28}
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Table Password (optional — leave blank for public)
              </label>
              <input
                type="password"
                maxLength={24}
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder="Optional secret password..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              className="arcade-btn w-full py-2.5 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 border border-amber-200/40 text-slate-950 font-display text-sm font-extrabold cursor-pointer"
            >
              Open {curMeta.short} Table
            </button>
          </form>
        </div>
      )}

      {/* PASSWORD JOIN PROMPT MODAL */}
      {passwordPromptTable && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={e => {
              e.preventDefault();
              socket?.emit('minigame:join_table', {
                tableId: passwordPromptTable.tableId,
                password: joinPassword,
              });
              setPasswordPromptTable(null);
            }}
            className="w-full max-w-sm rounded-3xl bg-slate-900/95 border border-amber-400/50 p-5 text-white shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-amber-300 flex items-center gap-2">
                <Lock className="w-4 h-4" /> Locked Table
              </h3>
              <button
                type="button"
                onClick={() => setPasswordPromptTable(null)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Enter the password for <strong>{passwordPromptTable.title}</strong>:
            </p>
            <input
              type="password"
              required
              autoFocus
              value={joinPassword}
              onChange={e => setJoinPassword(e.target.value)}
              placeholder="Table password..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
            />
            <button
              type="submit"
              className="arcade-btn w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 border border-emerald-200/40 text-slate-950 font-display text-sm font-extrabold cursor-pointer"
            >
              Join &amp; Sit as Player 2
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
