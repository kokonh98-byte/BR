import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Eye,
  Film,
  Lock,
  MessageCircle,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Swords,
  Target,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { POWERUP_INFO, getEquippedBonuses, getItemCount, getUserOwnedTradeableItems, subscribeCatalog } from '../data/catalog';
import {
  hasAnyCommandPermission,
  isStaffRank,
  type CustomLevelData,
  type EquippedOutfit,
  type FriendStatusEntry,
  type OpponentRunner,
  type PowerUpKey,
  type RaceChatMessage,
  type RaceLobbyId,
  type RaceWagerState,
  type TradeItemRef,
  type UserProfile,
  type WagerChallenge,
} from '../types/game';
import { apiFetch } from '../utils/api';
import { drawRunnerCharacter } from '../utils/drawCharacter';
import { drawScenery } from '../utils/drawScenery';
import { sound } from '../utils/sound';
import { CharacterPreview } from './CharacterPreview';
import { ItemVisualTile } from './ItemVisualTile';
import { StaffRankBadge, copyPlayerIdToClipboard } from './RankBadge';
import { getTitleBadgeDef } from '../data/titlesAndVictory';
import { VictoryBurstBanner } from './ParticleEffects';
import { ReplayShareModal } from './ReplayShareModal';
import {
  convertClipToMp4,
  startGameVideoRecorder,
  uploadReplayToServer,
  type GameVideoRecorder,
  type RecordedReplay,
  type ReplayEndStats,
} from '../utils/gameRecorder';
import { saveReplayToGallery, updateGalleryReplayClip } from '../utils/videoGalleryDb';
import {
  TRACK_BASE_PLAYER_X,
  TRACK_FIRST_SPAWN_X,
  TRACK_PX_PER_METER,
  mulberry32,
  spawnEndlessPattern,
} from '../game/raceTrack';

interface GameCanvasProps {
  mode: 'single' | 'multi';
  user: UserProfile;
  token: string;
  socket: Socket | null;
  customLevel?: CustomLevelData;
  verifyMode?: boolean;
  raceRoomId?: RaceLobbyId;
  openWagerOnJoin?: boolean;
  onConsumedOpenWager?: () => void;
  onUserUpdate: (u: UserProfile) => void;
  onCustomLevelVerified?: (level: CustomLevelData) => void;
  onExit: () => void;
  activeChallenge?: WagerChallenge | null;
  onChallengeFinished?: (challenge: WagerChallenge, won: boolean, achieved: number) => void;
  onOpenChallengeModal?: (stats: { score: number; boxjumps: number }) => void;
}

type GamePhase =
  | 'lobby'
  | 'countdown'
  | 'playing'
  | 'paused'
  | 'spectating'
  | 'intermission'
  | 'podium'
  | 'failed'
  | 'completed';

interface Obstacle {
  id: number;
  kind: 'crate' | 'glass' | 'bridge' | 'saw' | 'spring' | 'overhead';
  x: number;
  yOffset: number; // height above ground of bottom edge (0 for ground objects)
  w: number;
  h: number;
  bounced?: boolean;
  landed?: boolean;
}

interface CoinObj {
  id: number;
  x: number;
  yOffset: number; // height above ground of center
  isBlue: boolean;
  collected: boolean;
}

interface PowerUpOrb {
  id: number;
  key: PowerUpKey;
  x: number;
  yOffset: number;
  collected: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  kind?: 'text' | 'spark' | 'ring' | 'shard' | 'glow' | 'glint';
  gravity?: number;
  ringMax?: number;
  text?: string;
}

interface RaceStanding {
  rank: number;
  username: string;
  score: number;
  totalPoints?: number;
  lastRoundScore?: number;
  lastRoundPlacement?: number;
  lastRoundPoints?: number;
  roundScores?: number[];
  roundPoints?: number[];
  id: string;
  skin?: string;
  equipped?: EquippedOutfit;
  dog?: string;
  prizeGold?: number;
}

interface RaceFinishResult {
  soloPractice?: boolean;
  podiumDurationSec?: number;
  maxRounds?: number;
  winnerId?: string;
  winnerName?: string;
  wagerWinnerName?: string;
  wagerPotGold?: number;
  wagerPotBlue?: number;
  wagerPotItems?: number;
  standings: RaceStanding[];
}

interface IntermissionInfo {
  finishedRound: number;
  nextRound: number;
  maxRounds: number;
  countdownSec: number;
  seed: number;
  standings: RaceStanding[];
}

const HOTBAR_KEYS: Array<{ key: PowerUpKey; shortcut: string }> = [
  { key: 'rocket', shortcut: 'B' },
  { key: 'speed', shortcut: 'N' },
  { key: 'shield', shortcut: 'M' },
  { key: 'dash', shortcut: 'V' },
  { key: 'magnet', shortcut: 'Q' },
  { key: 'doubleCoins', shortcut: 'E' },
];

const RACE_LOBBY_LABELS: Record<string, string> = {
  'fast-lane': 'Fast Lane',
  'chill-runs': 'Chill Runs',
  'run-crew': 'Run Crew',
  'speed-trials': 'Speed Trials',
};

export function GameCanvas({
  mode,
  user,
  token,
  socket,
  customLevel,
  verifyMode = false,
  raceRoomId = 'fast-lane',
  openWagerOnJoin = false,
  onConsumedOpenWager,
  onUserUpdate,
  onCustomLevelVerified,
  onExit,
  activeChallenge = null,
  onChallengeFinished,
  onOpenChallengeModal,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canViewPlayerIds = isStaffRank(user.rank) || hasAnyCommandPermission(user);
  const [, setCatRev] = useState(0);
  useEffect(() => subscribeCatalog(() => setCatRev(v => v + 1)), []);
  const [phase, setPhase] = useState<GamePhase>(mode === 'multi' ? 'lobby' : 'countdown');
  const [countdownNum, setCountdownNum] = useState(3);
  const [hud, setHud] = useState({ score: 0, coins: 0, gold: 0, blue: 0, speedPct: 12, jumps: 0, boxjumps: 0, combo: 0 });
  const [hudPop, setHudPop] = useState({ score: 0, coins: 0, blue: 0 });
  const hudPopSeqRef = useRef(1);
  const [hudFloaters, setHudFloaters] = useState<
    Array<{ id: number; slot: 'score' | 'coins' | 'blue'; text: string; color: string }>
  >([]);
  const hudPrevRef = useRef({ score: 0, gold: 0, blue: 0, scoreMilestone: 0 });
  const hudFloaterSeqRef = useRef(1);
  const [liveRivals, setLiveRivals] = useState<Array<{ id: string; username: string; score: number; alive: boolean }>>([]);
  const liveRivalsRef = useRef(liveRivals);
  liveRivalsRef.current = liveRivals;
  const [rankDeltas, setRankDeltas] = useState<Record<string, { dir: 'up' | 'down'; diff: number; seq: number }>>({});
  const prevRankMapRef = useRef<Record<string, number>>({});
  const rankDeltaSeqRef = useRef(1);
  const rankDeltaClearTimerRef = useRef<number | null>(null);
  const [verifiedDone, setVerifiedDone] = useState(false);
  const [failStats, setFailStats] = useState({
    score: 0,
    gold: 0,
    blue: 0,
    jumps: 0,
    boxjumps: 0,
    gainedXp: 0,
    unlocked: [] as string[],
    usedSecondChance: false,
    clearTimeMs: 0,
  });

  // Multiplayer room state
  const [lobbyPlayers, setLobbyPlayers] = useState<
    Array<OpponentRunner & { ready: boolean; isHost?: boolean; totalPoints?: number; equippedTitle?: string; victoryAnim?: string }>
  >([]);
  const [isPrivateLobby, setIsPrivateLobby] = useState(String(raceRoomId).startsWith('private-'));
  const [lobbyHostName, setLobbyHostName] = useState('');
  const [isReady, setIsReady] = useState(false);
  const [raceResult, setRaceResult] = useState<RaceFinishResult | null>(null);
  const [lobbyChat, setLobbyChat] = useState<RaceChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [wagerState, setWagerState] = useState<RaceWagerState | null>(null);
  const [lobbyError, setLobbyError] = useState('');
  const [lobbyFullMsg, setLobbyFullMsg] = useState('');
  const [showWagerModal, setShowWagerModal] = useState(false);
  const [wagerGold, setWagerGold] = useState(0);
  const [wagerBlue, setWagerBlue] = useState(0);
  const [wagerItems, setWagerItems] = useState<TradeItemRef[]>([]);
  const [showInviteDrawer, setShowInviteDrawer] = useState(false);
  const [lobbyFriends, setLobbyFriends] = useState<FriendStatusEntry[]>([]);
  const [lobbyBots, setLobbyBots] = useState<Array<{ id: string; username: string; skin: string; personality?: string; online: boolean }>>([]);
  const [invitedFriendMap, setInvitedFriendMap] = useState<Record<string, boolean>>({});
  const [botJoinNotice, setBotJoinNotice] = useState('');
  const botNoticeTimerRef = useRef<number | null>(null);
  const [currentRound, setCurrentRound] = useState(1);
  const [maxRounds, setMaxRounds] = useState(3);
  const [showPointsModal, setShowPointsModal] = useState(false);
  const [spectateTargetId, setSpectateTargetId] = useState<string | null>(null);
  const [spectateTargetName, setSpectateTargetName] = useState('');
  const spectateTargetIdRef = useRef<string | null>(null);
  const [intermissionInfo, setIntermissionInfo] = useState<IntermissionInfo | null>(null);
  const [intermissionSec, setIntermissionSec] = useState(5);

  // Single-use Second Chance lock per run
  const runIdRef = useRef<string>(`run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const secondChanceBusyRef = useRef(false);
  const [secondChanceBusy, setSecondChanceBusy] = useState(false);

  // Live Daily Quest HUD widget state
  const [showQuestHud, setShowQuestHud] = useState(false);
  const [claimingQuestId, setClaimingQuestId] = useState<string | null>(null);

  // Gameplay Video Recorder state (auto-records every run by default!)
  const recorderRef = useRef<GameVideoRecorder | null>(null);
  const autoRecordDisabledByUserRef = useRef(false);
  const [autoRecordEnabled, setAutoRecordEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('ballrun_auto_record') !== '0';
    } catch {
      return true;
    }
  });
  const autoRecordEnabledRef = useRef(autoRecordEnabled);
  useEffect(() => {
    autoRecordEnabledRef.current = autoRecordEnabled;
    try {
      window.localStorage.setItem('ballrun_auto_record', autoRecordEnabled ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, [autoRecordEnabled]);

  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [finishingVideo, setFinishingVideo] = useState(false);
  const [convertingMp4, setConvertingMp4] = useState(false);
  const [mp4ConvertError, setMp4ConvertError] = useState('');
  const [recordedReplay, setRecordedReplay] = useState<RecordedReplay | null>(null);
  const [showReplayModal, setShowReplayModal] = useState(false);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
      recorderRef.current = null;
    };
  }, []);

  const challengeSubmittedRef = useRef(false);
  useEffect(() => {
    challengeSubmittedRef.current = false;
  }, [activeChallenge?.id]);

  // Live in-game telemetry for developer monitor dock + continuous replay HUD sync
  useEffect(() => {
    if (!socket) return;
    const sendMeta = () => {
      const g = gRef.current;
      const oppName = activeChallenge
        ? activeChallenge.creatorUsername
        : mode === 'multi'
          ? Array.from(opponentsRef.current.values()).map(o => o.username).slice(0, 2).join(', ')
          : undefined;
      socket.emit('player:activity', {
        screen: mode,
        phase: g.phase,
        score: Math.floor(g.score || 0),
        boxjumps: Math.floor(g.boxjumps || 0),
        gold: Math.floor(g.gold || 0),
        blue: Math.floor(g.blue || 0),
        round: mode === 'multi' ? currentRound : undefined,
        maxRounds: mode === 'multi' ? maxRounds : undefined,
        opponent: oppName || undefined,
        wagerText: activeChallenge ? `${activeChallenge.itemName}` : undefined,
      });
    };
    sendMeta();
    const id = window.setInterval(sendMeta, 2000);
    return () => window.clearInterval(id);
  }, [socket, mode, phase, currentRound, maxRounds, activeChallenge]);

  // Push compact HUD snapshot to active video recorder & mark combo highlights
  useEffect(() => {
    const rec = recorderRef.current;
    if (!rec || !rec.isRecording()) return;
    const rivals = liveRivalsRef.current;
    const leader = rivals.length > 0
      ? [...rivals].sort((a, b) => b.score - a.score)[0]
      : null;
    rec.updateHud?.({
      score: hud.score,
      boxjumps: hud.boxjumps,
      gold: hud.gold,
      blue: hud.blue,
      round: mode === 'multi' ? currentRound : undefined,
      maxRounds: mode === 'multi' ? maxRounds : undefined,
      leaderName: leader && leader.score > hud.score ? leader.username : userRef.current.username,
    });
    if (hud.boxjumps > 0 && hud.boxjumps % 5 === 0) {
      rec.markHighlight?.(`${hud.boxjumps} Box Jumps!`, 'highlight');
    }
  }, [hud.score, hud.boxjumps, hud.gold, hud.blue, mode, currentRound, maxRounds]);

  const startAutoRecording = useCallback(() => {
    if (!autoRecordEnabledRef.current || autoRecordDisabledByUserRef.current) return;
    if (recorderRef.current && recorderRef.current.isRecording()) return;
    const cv = canvasRef.current;
    if (!cv) return;
    const rec = startGameVideoRecorder(cv, { mode, username: userRef.current.username });
    if (!rec) return;
    recorderRef.current = rec;
    setRecordedReplay(prev => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    setConvertingMp4(false);
    setMp4ConvertError('');
    setIsRecordingVideo(true);
  }, [mode]);

  const stopRecordingWithStats = useCallback(async (endStats: ReplayEndStats) => {
    const rec = recorderRef.current;
    if (!rec || !rec.isRecording()) return;
    setIsRecordingVideo(false);
    setFinishingVideo(true);
    let clip: RecordedReplay | null = null;
    try {
      clip = await rec.stop(endStats);
      recorderRef.current = null;
    } finally {
      setFinishingVideo(false);
    }
    if (!clip) return;

    // Save & show clip IMMEDIATELY (never block the UI waiting for server transcoding!)
    const saved = await saveReplayToGallery({
      username: userRef.current.username,
      blob: clip.blob,
      mimeType: clip.mimeType,
      format: clip.format,
      fileName: clip.fileName,
      durationSec: clip.durationSec,
      thumbnailDataUrl: clip.thumbnailDataUrl,
      stats: clip.stats,
    });
    const readyClip: RecordedReplay = { ...clip, galleryId: saved?.id };
    setRecordedReplay(prev => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return readyClip;
    });
    setMp4ConvertError('');

    // Sync replay clip to server in background so staff/developer replay galleries stay up to date
    const uploadedIdPromise = token
      ? uploadReplayToServer(
          {
            blob: readyClip.blob,
            stats: readyClip.stats,
            durationSec: readyClip.durationSec,
            format: readyClip.format,
          },
          token,
        )
      : Promise.resolve(null);

    // If browser recorded WebM (e.g. Firefox), auto-upgrade to universal H.264 MP4 in the background
    if (readyClip.format === 'webm' && token) {
      setConvertingMp4(true);
      void (async () => {
        try {
          const { blob: mp4Blob, error } = await convertClipToMp4(readyClip.blob, token);
          if (!mp4Blob) {
            if (error) setMp4ConvertError(error);
            return;
          }
          const mp4Name = readyClip.fileName.replace(/\.(webm|mp4)$/i, '.mp4');
          const mp4Url = URL.createObjectURL(mp4Blob);
          if (readyClip.galleryId) {
            await updateGalleryReplayClip(readyClip.galleryId, {
              blob: mp4Blob,
              mimeType: 'video/mp4',
              format: 'mp4',
              fileName: mp4Name,
            });
          }
          const initialServerId = await uploadedIdPromise;
          void uploadReplayToServer(
            {
              blob: mp4Blob,
              stats: readyClip.stats,
              durationSec: readyClip.durationSec,
              format: 'mp4',
            },
            token,
            initialServerId || undefined,
          );
          setRecordedReplay(prev => {
            if (
              !prev ||
              (readyClip.galleryId && prev.galleryId !== readyClip.galleryId) ||
              (!readyClip.galleryId && prev.url !== readyClip.url)
            ) {
              URL.revokeObjectURL(mp4Url);
              return prev;
            }
            URL.revokeObjectURL(prev.url);
            return {
              ...prev,
              blob: mp4Blob,
              url: mp4Url,
              mimeType: 'video/mp4',
              format: 'mp4',
              codecLabel: 'MP4 · H.264',
              fileName: mp4Name,
            };
          });
        } finally {
          setConvertingMp4(false);
        }
      })();
    }
  }, [token]);

  const toggleRecordingVideo = useCallback(() => {
    if (recorderRef.current && recorderRef.current.isRecording()) {
      autoRecordDisabledByUserRef.current = true;
      const g = gRef.current;
      void stopRecordingWithStats({
        mode,
        username: userRef.current.username,
        score: Math.floor(g.score),
        gold: g.gold,
        blue: g.blue,
        label: 'HIGHLIGHT CLIP',
      });
      return;
    }
    autoRecordDisabledByUserRef.current = false;
    setAutoRecordEnabled(true);
    const cv = canvasRef.current;
    if (!cv) return;
    const rec = startGameVideoRecorder(cv, { mode, username: userRef.current.username });
    if (!rec) return;
    recorderRef.current = rec;
    setRecordedReplay(prev => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    setConvertingMp4(false);
    setMp4ConvertError('');
    setIsRecordingVideo(true);
    sound.click();
  }, [mode, stopRecordingWithStats]);

  const handleClaimQuestInHud = useCallback(
    async (questId: string) => {
      if (!token || claimingQuestId) return;
      setClaimingQuestId(questId);
      try {
        const res = await apiFetch<{ user: UserProfile }>('/api/quests/claim', {
          method: 'POST',
          token,
          body: { questId },
        });
        if (res.user) {
          onUserUpdateRef.current(res.user);
          sound.buy();
        }
      } catch {
        sound.crash();
      } finally {
        setClaimingQuestId(null);
      }
    },
    [token, claimingQuestId],
  );
  const [podiumSec, setPodiumSec] = useState(10);
  const intermissionTimerRef = useRef<number | null>(null);
  const podiumTimerRef = useRef<number | null>(null);
  const countdownTimersRef = useRef<number[]>([]);
  const chatBoxRef = useRef<HTMLDivElement | null>(null);
  const [copyToast, setCopyToast] = useState('');
  const raceSubmittedRef = useRef(false);
  const openWagerPendingRef = useRef(Boolean(openWagerOnJoin));
  openWagerPendingRef.current = Boolean(openWagerOnJoin) || openWagerPendingRef.current;

  // Auto-shrinking expandable Powerups bar (big at start, tiny during play, tap once to expand big)
  const [powerupBarExpanded, setPowerupBarExpanded] = useState(true);
  const powerupCollapseTimerRef = useRef<number | null>(null);
  const schedulePowerupCollapse = useCallback((delayMs: number) => {
    if (powerupCollapseTimerRef.current) {
      window.clearTimeout(powerupCollapseTimerRef.current);
      powerupCollapseTimerRef.current = null;
    }
    powerupCollapseTimerRef.current = window.setTimeout(() => {
      setPowerupBarExpanded(false);
      powerupCollapseTimerRef.current = null;
    }, delayMs);
  }, []);

  useEffect(() => {
    if (phase === 'countdown') {
      if (powerupCollapseTimerRef.current) {
        window.clearTimeout(powerupCollapseTimerRef.current);
        powerupCollapseTimerRef.current = null;
      }
      setPowerupBarExpanded(true);
    } else if (phase === 'playing') {
      setPowerupBarExpanded(true);
      schedulePowerupCollapse(3500);
    }
    return () => {
      if (powerupCollapseTimerRef.current) {
        window.clearTimeout(powerupCollapseTimerRef.current);
        powerupCollapseTimerRef.current = null;
      }
    };
  }, [phase, schedulePowerupCollapse]);

  const userRef = useRef(user);
  userRef.current = user;
  const customLevelRef = useRef(customLevel);
  customLevelRef.current = customLevel;
  const onUserUpdateRef = useRef(onUserUpdate);
  onUserUpdateRef.current = onUserUpdate;
  const onConsumedOpenWagerRef = useRef(onConsumedOpenWager);
  onConsumedOpenWagerRef.current = onConsumedOpenWager;
  const onCustomLevelVerifiedRef = useRef(onCustomLevelVerified);
  onCustomLevelVerifiedRef.current = onCustomLevelVerified;
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;

  const opponentsRef = useRef<Map<string, OpponentRunner>>(new Map());
  const opponentRenderRef = useRef<Map<string, { y: number; score: number; pxOffset: number; lastMs: number }>>(
    new Map(),
  );

  const gRef = useRef({
    tick: 0,
    lastFrameMs: 0,
    lastPosEmitMs: 0,
    worldX: 0,
    finishWorldX: 0,
    roundSeed: Date.now(),
    speed: 4.8,
    pxOffset: 0,
    moveLeft: false,
    moveRight: false,
    py: 0, // height above ground (0 = on ground, >0 = in air)
    vy: 0,
    squashX: 1,
    squashY: 1,
    flipDir: 0 as 0 | 1 | -1,
    flipAngle: 0,
    wasElevated: false,
    isSliding: false,
    slideTicks: 0,
    slideQueued: false,
    slideHeld: false,
    jumpsUsed: 0,
    totalJumps: 0,
    boxjumps: 0,
    boxjumpChain: 0,
    platformWindowTicks: 0,
    jumpCombo: 0,
    jumpComboShowTicks: 0,
    score: 0,
    gold: 0,
    blue: 0,
    obstacles: [] as Obstacle[],
    coins: [] as CoinObj[],
    powerupOrbs: [] as PowerUpOrb[],
    particles: [] as Particle[],
    shake: 0,
    nextSpawnX: 520,
    objId: 1,
    rng: mulberry32(Date.now()),
    active: {
      rocket: 0,
      speed: 0,
      shield: false,
      dash: 0,
      magnet: 0,
      doubleCoins: 0,
      invuln: 0,
    },
    standingOnTop: false,
    usedSecondChance: false,
    powerupsUsed: 0,
    runStartMs: 0,
    phase: (mode === 'multi' ? 'lobby' : 'countdown') as GamePhase,
  });

  const resetRunState = useCallback((seed: number, startActivePowerups = true) => {
    const g = gRef.current;
    const vw = canvasRef.current?.clientWidth || window.innerWidth;
    const playerX = Math.min(220, vw * 0.22);
    const lvl = customLevelRef.current;
    raceSubmittedRef.current = false;

    g.tick = 0;
    g.lastFrameMs = 0;
    g.lastPosEmitMs = 0;
    g.worldX = 0;
    g.roundSeed = seed;
    g.finishWorldX = lvl ? lvl.lengthMeters * 12 : 0;
    g.speed = 4.8;
    g.pxOffset = 0;
    g.moveLeft = false;
    g.moveRight = false;
    g.py = 0;
    g.vy = 0;
    g.squashX = 1;
    g.squashY = 1;
    g.flipDir = 0;
    g.flipAngle = 0;
    g.wasElevated = false;
    g.isSliding = false;
    g.slideTicks = 0;
    g.slideQueued = false;
    g.slideHeld = false;
    g.jumpsUsed = 0;
    g.totalJumps = 0;
    g.boxjumps = 0;
    g.boxjumpChain = 0;
    g.platformWindowTicks = 0;
    g.jumpCombo = 0;
    g.jumpComboShowTicks = 0;
    g.score = 0;
    g.gold = 0;
    g.blue = 0;
    g.obstacles = [];
    g.coins = [];
    g.powerupOrbs = [];
    g.particles = [];
    g.shake = 0;
    g.nextSpawnX = TRACK_FIRST_SPAWN_X;
    g.objId = 1;
    g.rng = mulberry32(seed);
    g.standingOnTop = false;
    g.usedSecondChance = false;
    g.powerupsUsed = 0;
    hudPrevRef.current = { score: 0, gold: 0, blue: 0, scoreMilestone: 0 };
    setHudFloaters([]);
    g.active = {
      rocket: 0,
      speed: 0,
      shield: false,
      dash: 0,
      magnet: lvl ? 0 : startActivePowerups ? 220 : 0,
      doubleCoins: lvl ? 0 : startActivePowerups ? 220 : 0,
      invuln: 0,
    };

    if (lvl) {
      let idSeq = 1;
      for (const obj of lvl.objects) {
        const wx = playerX + obj.mx * 12;
        const wy = obj.my * 48;
        if (obj.kind === 'coin') {
          g.coins.push({
            id: idSeq++,
            x: wx + 24,
            yOffset: wy + 24,
            isBlue: false,
            collected: false,
          });
        } else if (obj.kind === 'jump_pad') {
          g.obstacles.push({
            id: idSeq++,
            kind: 'spring',
            x: wx,
            yOffset: wy,
            w: 44,
            h: 26,
          });
        } else {
          g.obstacles.push({
            id: idSeq++,
            kind: obj.kind,
            x: wx,
            yOffset: wy,
            w: 48,
            h: 48,
          });
        }
      }
      g.objId = idSeq;
    } else {
      // Pre-spawn endless obstacles/coins so track appears immediately during 3..2..1 countdown
      while (g.nextSpawnX < vw + 420) {
        g.nextSpawnX = spawnEndlessPattern(g, g.nextSpawnX, g.rng);
      }
    }

    setVerifiedDone(false);
    setHud(prev => ({ ...prev, score: 0, coins: 0, speedPct: 12, jumps: 0, boxjumps: 0, combo: 0 }));
    setRaceResult(null);
  }, []);

  const clearCountdownTimers = useCallback(() => {
    for (const tid of countdownTimersRef.current) clearTimeout(tid);
    countdownTimersRef.current = [];
  }, []);

  // Countdown sequence
  const beginCountdown = useCallback(
    (seed: number) => {
      clearCountdownTimers();
      runIdRef.current = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      secondChanceBusyRef.current = false;
      setSecondChanceBusy(false);
      // Cancel any stale recorder from a previous run and auto-start a fresh recording for every new run
      if (recorderRef.current && recorderRef.current.isRecording()) {
        recorderRef.current.cancel();
        recorderRef.current = null;
        setIsRecordingVideo(false);
      }
      autoRecordDisabledByUserRef.current = false;
      resetRunState(seed, true);
      gRef.current.phase = 'countdown';
      setPhase('countdown');
      setCountdownNum(3);
      sound.countdown(false);
      window.setTimeout(() => startAutoRecording(), 120);

      const t1 = window.setTimeout(() => {
        setCountdownNum(2);
        sound.countdown(false);
      }, 950);
      const t2 = window.setTimeout(() => {
        setCountdownNum(1);
        sound.countdown(false);
      }, 1900);
      const t3 = window.setTimeout(() => {
        sound.countdown(true);
        gRef.current.runStartMs = performance.now();
        gRef.current.phase = 'playing';
        setPhase('playing');
        startAutoRecording();
      }, 2850);
      countdownTimersRef.current = [t1, t2, t3];

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    },
    [resetRunState, clearCountdownTimers, startAutoRecording],
  );

  // Start Singleplayer immediately on mount
  useEffect(() => {
    if (mode === 'single') {
      return beginCountdown(Math.floor(Math.random() * 999999));
    }
  }, [mode, beginCountdown, customLevel]);

  // Multiplayer Socket.IO wiring scoped by raceRoomId
  useEffect(() => {
    if (mode !== 'multi' || !socket) return;
    setLobbyFullMsg('');
    setLobbyError('');
    setLobbyChat([]);
    setWagerState(null);
    setIsReady(false);
    setRaceResult(null);
    setLiveRivals([]);
    setShowInviteDrawer(false);
    setInvitedFriendMap({});
    setIsPrivateLobby(String(raceRoomId).startsWith('private-'));
    opponentsRef.current.clear();
    opponentRenderRef.current.clear();

    socket.emit('race:join', { roomId: raceRoomId });

    const onState = (data: {
      roomId?: RaceLobbyId;
      phase: 'lobby' | 'countdown' | 'running' | 'intermission' | 'podium';
      seed: number;
      round?: number;
      maxRounds?: number;
      isPrivate?: boolean;
      hostUsername?: string;
      players: Array<OpponentRunner & { ready: boolean; isHost?: boolean; totalPoints?: number }>;
      wager?: RaceWagerState | null;
    }) => {
      setLobbyPlayers(data.players);
      setWagerState(data.wager || null);
      if (typeof data.round === 'number') setCurrentRound(data.round);
      if (typeof data.maxRounds === 'number') setMaxRounds(data.maxRounds);
      if (typeof data.isPrivate === 'boolean') setIsPrivateLobby(data.isPrivate);
      if (data.hostUsername) setLobbyHostName(data.hostUsername);

      if (openWagerPendingRef.current && data.phase === 'lobby') {
        openWagerPendingRef.current = false;
        onConsumedOpenWagerRef.current?.();
        setWagerGold(50);
        setWagerBlue(0);
        setWagerItems([]);
        setShowWagerModal(true);
      }

      const activeIds = new Set(data.players.map(p => p.id));
      for (const existingId of opponentsRef.current.keys()) {
        if (!activeIds.has(existingId)) {
          opponentsRef.current.delete(existingId);
          opponentRenderRef.current.delete(existingId);
        }
      }
      for (const p of data.players) {
        if (p.id !== socket.id) {
          if (data.phase === 'lobby' && (gRef.current.phase === 'lobby' || gRef.current.phase === 'countdown')) {
            opponentsRef.current.set(p.id, { ...p });
          } else if (!opponentsRef.current.has(p.id)) {
            opponentsRef.current.set(p.id, { ...p });
          } else if (data.phase === 'running') {
            const existing = opponentsRef.current.get(p.id)!;
            existing.alive = p.alive;
            existing.skin = p.skin;
            existing.equipped = p.equipped;
            existing.dog = p.dog;
            existing.y = typeof p.y === 'number' ? p.y : existing.y;
            existing.vy = typeof p.vy === 'number' ? p.vy : existing.vy;
            existing.sliding = Boolean(p.sliding);
            existing.flipAngle = typeof p.flipAngle === 'number' ? p.flipAngle : existing.flipAngle;
            existing.pxOffset = typeof p.pxOffset === 'number' ? p.pxOffset : existing.pxOffset;
            if (p.score > existing.score) existing.score = p.score;
          }
        } else if (data.phase === 'lobby') {
          setIsReady(Boolean(p.ready));
        }
      }
      if (data.phase === 'countdown' && gRef.current.phase === 'lobby') {
        setShowWagerModal(false);
        setShowInviteDrawer(false);
        setIntermissionInfo(null);
        spectateTargetIdRef.current = null;
        setSpectateTargetId(null);
        setSpectateTargetName('');
        opponentRenderRef.current.clear();
        beginCountdown(data.seed);
      } else if (data.phase === 'running' && gRef.current.phase === 'countdown') {
        clearCountdownTimers();
        sound.countdown(true);
        gRef.current.runStartMs = performance.now();
        gRef.current.phase = 'playing';
        setPhase('playing');
        startAutoRecording();
      } else if (data.phase === 'lobby' && gRef.current.phase !== 'lobby' && gRef.current.phase !== 'podium') {
        clearCountdownTimers();
        if (recorderRef.current && recorderRef.current.isRecording()) {
          recorderRef.current.cancel();
          recorderRef.current = null;
          setIsRecordingVideo(false);
        }
        gRef.current.phase = 'lobby';
        setPhase('lobby');
      }
    };

    const onRunner = (p: OpponentRunner) => {
      if (p.id !== socket.id) {
        opponentsRef.current.set(p.id, p);
        const curRender = opponentRenderRef.current.get(p.id);
        if (!curRender) {
          opponentRenderRef.current.set(p.id, {
            y: p.y || 0,
            score: p.score || 0,
            pxOffset: p.pxOffset || 0,
            lastMs: performance.now(),
          });
        } else {
          curRender.lastMs = performance.now();
        }
      }
    };

    const onPositions = (runners: OpponentRunner[]) => {
      if (!Array.isArray(runners)) return;
      for (const p of runners) {
        if (p && p.id && p.id !== socket.id) onRunner(p);
      }
    };

    const onChatHistory = (history: RaceChatMessage[]) => {
      setLobbyChat(Array.isArray(history) ? history : []);
    };

    const onChat = (msg: RaceChatMessage) => {
      setLobbyChat(prev => [...prev.slice(-39), msg]);
    };

    const onRaceError = (err: { message: string }) => {
      const msg = err?.message || 'Lobby action failed.';
      setLobbyError(msg);
      if (msg.toLowerCase().includes('full')) {
        setLobbyFullMsg(msg);
      }
      window.setTimeout(() => {
        setLobbyError(cur => (cur === msg ? '' : cur));
      }, 4500);
    };

    const onRoundEnd = (data: IntermissionInfo) => {
      clearCountdownTimers();
      if (intermissionTimerRef.current) clearInterval(intermissionTimerRef.current);
      setIntermissionInfo(data);
      setIntermissionSec(data.countdownSec || 5);
      setCurrentRound(data.nextRound);
      setMaxRounds(data.maxRounds || 3);
      spectateTargetIdRef.current = null;
      setSpectateTargetId(null);
      setSpectateTargetName('');
      gRef.current.phase = 'intermission';
      setPhase('intermission');
      sound.roundEnd();

      intermissionTimerRef.current = window.setInterval(() => {
        setIntermissionSec(prev => Math.max(0, prev - 1));
      }, 1000);
    };

    const onRoundCountdown = (data: { round: number; maxRounds: number; seed: number; countdownSec?: number }) => {
      clearCountdownTimers();
      if (intermissionTimerRef.current) {
        clearInterval(intermissionTimerRef.current);
        intermissionTimerRef.current = null;
      }
      setIntermissionInfo(null);
      setCurrentRound(data.round);
      setMaxRounds(data.maxRounds || 3);
      for (const op of opponentsRef.current.values()) {
        op.alive = true;
        op.score = 0;
        op.y = 0;
        op.vy = 0;
        op.flipAngle = 0;
        op.pxOffset = 0;
        op.sliding = false;
      }
      opponentRenderRef.current.clear();
      spectateTargetIdRef.current = null;
      setSpectateTargetId(null);
      setSpectateTargetName('');
      beginCountdown(data.seed);
      recorderRef.current?.markRound?.(data.round, data.maxRounds || 3);
    };

    const onRoundStart = (data: { round: number; maxRounds: number; seed: number }) => {
      if (intermissionTimerRef.current) {
        clearInterval(intermissionTimerRef.current);
        intermissionTimerRef.current = null;
      }
      setIntermissionInfo(null);
      setCurrentRound(data.round);
      setMaxRounds(data.maxRounds || 3);
      if (gRef.current.phase !== 'playing') {
        clearCountdownTimers();
        for (const op of opponentsRef.current.values()) {
          op.alive = true;
          op.score = 0;
          op.y = 0;
          op.vy = 0;
          op.flipAngle = 0;
          op.pxOffset = 0;
          op.sliding = false;
        }
        opponentRenderRef.current.clear();
        spectateTargetIdRef.current = null;
        setSpectateTargetId(null);
        setSpectateTargetName('');
        resetRunState(data.seed, true);
        gRef.current.lastPosEmitMs = 0;
        gRef.current.runStartMs = performance.now();
        gRef.current.phase = 'playing';
        setPhase('playing');
        sound.countdown(true);
      }
      const names = [userRef.current.username, ...Array.from(opponentsRef.current.values()).map(o => o.username)];
      recorderRef.current?.setPlayers?.(names);
      recorderRef.current?.markRound?.(data.round, data.maxRounds || 3);
    };

    const onFinish = (res: RaceFinishResult) => {
      clearCountdownTimers();
      if (intermissionTimerRef.current) {
        clearInterval(intermissionTimerRef.current);
        intermissionTimerRef.current = null;
      }
      if (podiumTimerRef.current) {
        clearInterval(podiumTimerRef.current);
        podiumTimerRef.current = null;
      }
      setIntermissionInfo(null);
      setRaceResult({
        soloPractice: res.soloPractice,
        podiumDurationSec: res.podiumDurationSec ?? 10,
        maxRounds: res.maxRounds ?? 3,
        winnerId: res.winnerId,
        winnerName: res.winnerName,
        wagerWinnerName: res.wagerWinnerName,
        wagerPotGold: res.wagerPotGold,
        wagerPotBlue: res.wagerPotBlue,
        wagerPotItems: res.wagerPotItems,
        standings: res.standings,
      });

      const sec = res.podiumDurationSec ?? 10;
      setPodiumSec(sec);
      podiumTimerRef.current = window.setInterval(() => {
        setPodiumSec(prev => Math.max(0, prev - 1));
      }, 1000);

      gRef.current.phase = 'podium';
      setPhase('podium');
      const meStanding = res.standings.find(s => s.id === socket.id);
      void stopRecordingWithStats({
        mode: 'multi',
        username: userRef.current.username,
        score: meStanding?.score ?? Math.floor(gRef.current.score),
        boxjumps: gRef.current.boxjumps,
        gold: gRef.current.gold + (meStanding?.prizeGold || 0),
        blue: gRef.current.blue,
        rank: meStanding?.rank,
        won: res.winnerId === socket.id,
        players: res.standings.map(s => s.username),
      });
      if (res.winnerId === socket.id) sound.victory();
      else sound.roundEnd();
    };

    const onPodiumEnd = () => {
      clearCountdownTimers();
      if (podiumTimerRef.current) {
        clearInterval(podiumTimerRef.current);
        podiumTimerRef.current = null;
      }
      setRaceResult(null);
      setIsReady(false);
      setCurrentRound(1);
      gRef.current.phase = 'lobby';
      setPhase('lobby');
    };

    const onBotJoined = (data: { byUsername?: string; botUsername?: string; roomId?: string; count?: number }) => {
      const name = data?.botUsername || data?.byUsername || 'Bot';
      sound.coin();
      setBotJoinNotice(`🤖 ${name} joined the lobby${data?.count ? ` (${data.count}/4)` : ''}!`);
      if (botNoticeTimerRef.current) window.clearTimeout(botNoticeTimerRef.current);
      botNoticeTimerRef.current = window.setTimeout(() => setBotJoinNotice(''), 3600);
      setInvitedFriendMap(prev => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    };

    socket.on('race:state', onState);
    socket.on('race:runner', onRunner);
    socket.on('race:positions', onPositions);
    socket.on('race:chat_history', onChatHistory);
    socket.on('race:chat', onChat);
    socket.on('race:error', onRaceError);
    socket.on('race:bot_joined', onBotJoined);
    socket.on('race:round_end', onRoundEnd);
    socket.on('race:round_countdown', onRoundCountdown);
    socket.on('race:round_start', onRoundStart);
    socket.on('race:finish', onFinish);
    socket.on('race:podium_end', onPodiumEnd);

    return () => {
      clearCountdownTimers();
      if (intermissionTimerRef.current) clearInterval(intermissionTimerRef.current);
      if (podiumTimerRef.current) clearInterval(podiumTimerRef.current);
      if (botNoticeTimerRef.current) window.clearTimeout(botNoticeTimerRef.current);
      socket.emit('race:leave');
      socket.off('race:state', onState);
      socket.off('race:runner', onRunner);
      socket.off('race:positions', onPositions);
      socket.off('race:chat_history', onChatHistory);
      socket.off('race:chat', onChat);
      socket.off('race:error', onRaceError);
      socket.off('race:bot_joined', onBotJoined);
      socket.off('race:round_end', onRoundEnd);
      socket.off('race:round_countdown', onRoundCountdown);
      socket.off('race:round_start', onRoundStart);
      socket.off('race:finish', onFinish);
      socket.off('race:podium_end', onPodiumEnd);
    };
  }, [mode, socket, raceRoomId, token, beginCountdown, resetRunState, clearCountdownTimers]);

  // Smooth rank-change animation tracker for live multiplayer race HUD
  useEffect(() => {
    if (mode !== 'multi' || liveRivals.length === 0) {
      prevRankMapRef.current = {};
      return;
    }
    const prev = prevRankMapRef.current;
    const nextMap: Record<string, number> = {};
    const updates: Record<string, { dir: 'up' | 'down'; diff: number; seq: number }> = {};
    let changed = false;

    liveRivals.forEach((r, idx) => {
      nextMap[r.id] = idx;
      if (prev[r.id] !== undefined && prev[r.id] !== idx) {
        const movedUp = idx < prev[r.id];
        updates[r.id] = {
          dir: movedUp ? 'up' : 'down',
          diff: Math.abs(prev[r.id] - idx),
          seq: rankDeltaSeqRef.current++,
        };
        changed = true;
      }
    });
    prevRankMapRef.current = nextMap;

    if (changed) {
      setRankDeltas(cur => ({ ...cur, ...updates }));
      if (rankDeltaClearTimerRef.current) window.clearTimeout(rankDeltaClearTimerRef.current);
      rankDeltaClearTimerRef.current = window.setTimeout(() => {
        setRankDeltas({});
      }, 1250);
    }
  }, [liveRivals, mode]);

  useEffect(() => {
    const el = chatBoxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lobbyChat]);

  const spawnPopup = (x: number, y: number, text: string, color: string) => {
    gRef.current.particles.push({
      x,
      y,
      vx: 0,
      vy: -1.6,
      life: 42,
      maxLife: 42,
      color,
      size: 14,
      kind: 'text',
      text,
    });
  };

  const spawnBurst = (
    x: number,
    y: number,
    color: string,
    count = 12,
    kind: 'spark' | 'shard' = 'spark',
    speedScale = 1,
  ) => {
    const g = gRef.current;
    for (let i = 0; i < count; i += 1) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = (2.2 + Math.random() * 4.5) * speedScale;
      g.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 1.2,
        life: 24 + Math.floor(Math.random() * 14),
        maxLife: 38,
        color,
        size: kind === 'shard' ? 5 + Math.random() * 4 : 3.2 + Math.random() * 2.5,
        kind,
        gravity: 0.22,
      });
    }
  };

  const spawnRing = (x: number, y: number, color: string, ringMax = 48) => {
    gRef.current.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      life: 20,
      maxLife: 20,
      color,
      size: 6,
      kind: 'ring',
      ringMax,
    });
  };

  const spawnCoinShimmer = (x: number, y: number, isBlue: boolean) => {
    const g = gRef.current;
    // Soft expanding radial shimmering glow flash
    g.particles.push({
      x,
      y,
      vx: 0,
      vy: -0.3,
      life: 22,
      maxLife: 22,
      color: isBlue ? '#38bdf8' : '#fde047',
      size: isBlue ? 20 : 16,
      ringMax: isBlue ? 52 : 42,
      kind: 'glow',
    });
    // Floating 4-point diamond star glints drifting gently upward
    const glintCount = isBlue ? 6 : 5;
    for (let i = 0; i < glintCount; i += 1) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
      const spd = 1.6 + Math.random() * 2.6;
      const colors = isBlue ? ['#e0f2fe', '#38bdf8', '#c084fc'] : ['#fef9c3', '#fde047', '#f59e0b'];
      g.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 10,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 0.9,
        life: 28 + Math.floor(Math.random() * 14),
        maxLife: 42,
        color: colors[i % colors.length],
        size: (isBlue ? 7.5 : 6.2) + Math.random() * 3.5,
        kind: 'glint',
        gravity: 0.04,
      });
    }
  };

  const triggerJump = useCallback(() => {
    const g = gRef.current;
    if (g.phase !== 'playing') return;
    const bonuses = getEquippedBonuses(userRef.current);
    const maxJumps = bonuses.extraJump ? 3 : 2;

    if (g.jumpsUsed < maxJumps) {
      const fromElevated = g.standingOnTop || g.wasElevated || g.py > 6;
      const withinPlatformWindow = g.standingOnTop || g.platformWindowTicks > 0;
      g.isSliding = false;
      g.slideTicks = 0;
      g.slideQueued = false;
      g.vy = g.jumpsUsed === 0 ? 15.2 : 13.5;
      g.jumpsUsed += 1;
      g.totalJumps += 1;

      if (withinPlatformWindow) {
        g.jumpCombo = Math.min(99, Math.max(1, g.jumpCombo) + 1);
        g.jumpComboShowTicks = 72;
        g.platformWindowTicks = 0;
        if (g.jumpCombo >= 2) {
          sound.boxJump(g.jumpCombo);
        }
      } else if (g.jumpsUsed === 1 && g.py <= 6) {
        g.jumpCombo = 0;
      }

      g.standingOnTop = false;
      g.wasElevated = false;
      // Frontflip on flat ground jump (+1), Backflip when jumping from crates/bridges/mid-air (-1)
      g.flipDir = fromElevated ? -1 : 1;
      g.flipAngle = 0;
      g.squashX = 0.84;
      g.squashY = 1.2;
      sound.jump(g.jumpsUsed > 1);
      const vw = canvasRef.current?.clientWidth || window.innerWidth;
      const vh = canvasRef.current?.clientHeight || window.innerHeight;
      const px = Math.min(220, vw * 0.22) + g.pxOffset;
      const py = vh * 0.84 - g.py;
      spawnBurst(px, py, g.jumpsUsed > 1 ? '#38bdf8' : '#e2e8f0', 6, 'spark', 0.55);
    }
  }, []);

  const triggerSlideStart = useCallback(() => {
    const g = gRef.current;
    if (g.phase !== 'playing') return;
    g.slideHeld = true;
    if (g.py > 6 && !g.standingOnTop) {
      g.vy = Math.min(g.vy, -14.5);
      g.slideQueued = true;
    } else if (!g.isSliding) {
      g.isSliding = true;
      g.slideTicks = 28;
      g.slideQueued = false;
      g.flipDir = 0;
      g.flipAngle = 0;
      g.squashX = 1.18;
      g.squashY = 0.72;
      sound.slide();
      const vw = canvasRef.current?.clientWidth || window.innerWidth;
      const vh = canvasRef.current?.clientHeight || window.innerHeight;
      const px = Math.min(220, vw * 0.22) + g.pxOffset;
      const py = vh * 0.84 - g.py;
      spawnBurst(px - 10, py, '#fbbf24', 5, 'spark', 0.65);
    }
  }, []);

  const triggerSlideEnd = useCallback(() => {
    gRef.current.slideHeld = false;
  }, []);

  const activatePowerUp = useCallback(
    async (key: PowerUpKey) => {
      const g = gRef.current;
      if (g.phase !== 'playing') return;
      if ((userRef.current.powerups[key] || 0) <= 0) return;
      try {
        const res = await apiFetch<{ user: UserProfile }>('/api/powerup/use', {
          method: 'POST',
          token,
          body: { key },
        });
        onUserUpdate(res.user);
        g.powerupsUsed += 1;
        sound.powerup();
        if (key === 'rocket') g.active.rocket = 240;
        if (key === 'speed') g.active.speed = 300;
        if (key === 'shield') g.active.shield = true;
        if (key === 'dash') g.active.dash = 180;
        if (key === 'magnet') g.active.magnet = 480;
        if (key === 'doubleCoins') g.active.doubleCoins = 600;
        const vw = canvasRef.current?.clientWidth || window.innerWidth;
        const vh = canvasRef.current?.clientHeight || window.innerHeight;
        const px = Math.min(220, vw * 0.22) + g.pxOffset;
        const py = vh * 0.84 - g.py - 44;
        const col = POWERUP_INFO[key].color;
        spawnBurst(px, py, col, 18, 'spark', 1.25);
        spawnRing(px, py, col, 64);
        spawnPopup(px, py - 24, `${POWERUP_INFO[key].name}!`, '#fde047');
        schedulePowerupCollapse(900);
      } catch {
        // Ignore if out of stock
      }
    },
    [token, onUserUpdate, schedulePowerupCollapse],
  );

  const handleLevelComplete = useCallback(async () => {
    const g = gRef.current;
    const lvl = customLevelRef.current;
    if (g.phase !== 'playing' || !lvl) return;
    g.phase = 'completed';
    setPhase('completed');
    sound.buy();

    const finalScore = lvl.lengthMeters;
    const finalGold = g.gold + 25;
    const finalBlue = g.blue;
    void stopRecordingWithStats({
      mode,
      username: userRef.current.username,
      score: finalScore,
      gold: finalGold,
      blue: finalBlue,
      won: true,
      label: 'LEVEL COMPLETE!',
    });
    const elapsedMs = g.runStartMs > 0 ? Math.max(1500, Math.round(performance.now() - g.runStartMs)) : Math.max(1500, Math.round((g.tick / 60) * 1000));
    let gainedXp = Math.max(25, Math.floor(finalScore * 0.4));
    let unlocked: string[] = [];

    try {
      const scoreRes = await apiFetch<{ user: UserProfile; gainedXp: number; unlockedAchievements: string[] }>(
        '/api/score',
        {
          method: 'POST',
          token,
          body: {
            score: finalScore,
            gold: finalGold,
            blue: finalBlue,
            boxjumps: g.boxjumps,
            powerupsUsed: g.powerupsUsed,
            isMultiplayer: false,
            won: true,
          },
        },
      );
      let latestUser = scoreRes.user;
      gainedXp = scoreRes.gainedXp;
      unlocked = scoreRes.unlockedAchievements || [];

      const clearRes = await apiFetch<{ user: UserProfile }>('/api/levels/clear', {
        method: 'POST',
        token,
        body: { levelId: lvl.id, elapsedMs },
      }).catch(() => null);
      if (clearRes?.user) {
        latestUser = clearRes.user;
      }
      onUserUpdateRef.current(latestUser);

      if (verifyMode) {
        const verRes = await apiFetch<{ level: CustomLevelData }>('/api/levels/verify', {
          method: 'POST',
          token,
          body: { levelId: lvl.id },
        });
        setVerifiedDone(true);
        onCustomLevelVerifiedRef.current?.(verRes.level);
      }
    } catch {
      // Keep display stats
    }

    setFailStats({
      score: finalScore,
      gold: finalGold,
      blue: finalBlue,
      jumps: g.totalJumps,
      boxjumps: g.boxjumps,
      gainedXp,
      unlocked,
      usedSecondChance: false,
      clearTimeMs: elapsedMs,
    });
  }, [token, verifyMode]);

  const cycleSpectateTarget = useCallback((dir: 1 | -1) => {
    const aliveOps = [...opponentsRef.current.values()]
      .filter(op => op.alive)
      .sort((a, b) => b.score - a.score);
    if (aliveOps.length === 0) return;
    const curIdx = aliveOps.findIndex(op => op.id === spectateTargetIdRef.current);
    const nextIdx = curIdx === -1 ? 0 : (curIdx + dir + aliveOps.length) % aliveOps.length;
    const picked = aliveOps[nextIdx];
    spectateTargetIdRef.current = picked.id;
    setSpectateTargetId(picked.id);
    setSpectateTargetName(picked.username);
  }, []);

  const handleCrash = useCallback(async () => {
    const g = gRef.current;
    if (g.phase !== 'playing') return;
    g.shake = 14;
    const vw = canvasRef.current?.clientWidth || window.innerWidth;
    const vh = canvasRef.current?.clientHeight || window.innerHeight;
    const px = Math.min(220, vw * 0.22);
    const py = vh * 0.84 - g.py - 40;
    spawnBurst(px, py, '#ef4444', 22, 'shard', 1.45);
    spawnRing(px, py, '#fca5a5', 75);
    sound.crash();

    const finalScore = Math.floor(g.score);
    const finalGold = g.gold;
    const finalBlue = g.blue;

    if (mode === 'multi') {
      if (socket) {
        socket.emit('race:pos', {
          y: g.py,
          vy: g.vy,
          score: Number(g.score.toFixed(2)),
          alive: false,
          frame: Math.floor(g.tick),
          flipAngle: Number(g.flipAngle.toFixed(3)),
          pxOffset: Number(g.pxOffset.toFixed(1)),
          sliding: false,
        });
      }
      const aliveOps = [...opponentsRef.current.values()]
        .filter(op => op.alive)
        .sort((a, b) => b.score - a.score);
      if (aliveOps.length > 0) {
        spectateTargetIdRef.current = aliveOps[0].id;
        setSpectateTargetId(aliveOps[0].id);
        setSpectateTargetName(aliveOps[0].username);
      } else {
        spectateTargetIdRef.current = null;
        setSpectateTargetId(null);
        setSpectateTargetName('');
      }
      g.phase = 'spectating';
      setPhase('spectating');

      if (!raceSubmittedRef.current) {
        raceSubmittedRef.current = true;
        apiFetch<{ user: UserProfile; gainedXp: number; unlockedAchievements: string[] }>('/api/score', {
          method: 'POST',
          token,
          body: {
            score: finalScore,
            gold: finalGold,
            blue: finalBlue,
            boxjumps: g.boxjumps,
            powerupsUsed: g.powerupsUsed,
            isMultiplayer: true,
            won: false,
          },
        })
          .then(res => onUserUpdateRef.current(res.user))
          .catch(() => {});
      }
      return;
    }

    g.phase = 'failed';
    setPhase('failed');
    void stopRecordingWithStats({
      mode: 'single',
      username: userRef.current.username,
      score: finalScore,
      boxjumps: g.boxjumps,
      gold: finalGold,
      blue: finalBlue,
      won: false,
      label: 'RUN COMPLETE!',
    });

    // Auto-submit active Item Wager Challenge attempt
    if (activeChallenge && !challengeSubmittedRef.current && token) {
      challengeSubmittedRef.current = true;
      const achieved = activeChallenge.targetType === 'boxjumps' ? g.boxjumps : finalScore;
      apiFetch<{ challenge: WagerChallenge; won: boolean; updatedUsers?: Record<string, UserProfile> }>(
        `/api/challenges/${encodeURIComponent(activeChallenge.id)}/submit`,
        {
          method: 'POST',
          token,
          body: { achieved },
        },
      )
        .then(res => {
          const meUpdated = res.updatedUsers?.[userRef.current.username.toLowerCase()];
          if (meUpdated) onUserUpdateRef.current(meUpdated);
          onChallengeFinished?.(res.challenge, res.won, achieved);
        })
        .catch(() => undefined);
    }

    if (raceSubmittedRef.current) return;
    raceSubmittedRef.current = true;

    let gainedXp = Math.max(12, Math.floor(finalScore * 0.35) + finalGold * 2 + g.boxjumps * 5);
    let unlocked: string[] = [];

    try {
      const res = await apiFetch<{ user: UserProfile; gainedXp: number; unlockedAchievements: string[] }>(
        '/api/score',
        {
          method: 'POST',
          token,
          body: {
            score: finalScore,
            gold: finalGold,
            blue: finalBlue,
            boxjumps: g.boxjumps,
            powerupsUsed: g.powerupsUsed,
            isMultiplayer: false,
            won: false,
          },
        },
      );
      onUserUpdateRef.current(res.user);
      gainedXp = res.gainedXp;
      unlocked = res.unlockedAchievements || [];
    } catch {
      // Keep local display stats
    }

    setFailStats({
      score: finalScore,
      gold: finalGold,
      blue: finalBlue,
      jumps: g.totalJumps,
      boxjumps: g.boxjumps,
      gainedXp,
      unlocked,
      usedSecondChance: g.usedSecondChance,
      clearTimeMs: 0,
    });
  }, [mode, socket, token]);

  const handleCrashRef = useRef(handleCrash);
  handleCrashRef.current = handleCrash;
  const handleLevelCompleteRef = useRef(handleLevelComplete);
  handleLevelCompleteRef.current = handleLevelComplete;

  const handleSecondChance = useCallback(async () => {
    const g = gRef.current;
    if (g.usedSecondChance || secondChanceBusyRef.current || userRef.current.blue < 1) return;
    secondChanceBusyRef.current = true;
    setSecondChanceBusy(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/second-chance', {
        method: 'POST',
        token,
        body: { runId: runIdRef.current },
      });
      onUserUpdate(res.user);
      sound.powerup();
      g.usedSecondChance = true;
      setFailStats(p => ({ ...p, usedSecondChance: true }));
      g.py = 90;
      g.vy = 6;
      g.jumpsUsed = 1;
      g.active.invuln = 150;
      g.obstacles = g.obstacles.filter(o => o.x > 460 || o.x + o.w < 120);
      g.phase = 'playing';
      setPhase('playing');
      startAutoRecording();
    } catch {
      g.usedSecondChance = true;
      setFailStats(p => ({ ...p, usedSecondChance: true }));
    } finally {
      secondChanceBusyRef.current = false;
      setSecondChanceBusy(false);
    }
  }, [token, onUserUpdate]);

  // Keyboard controls (Race Chat INPUT/TEXTAREA ignored)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        gRef.current.moveLeft = true;
        return;
      }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        gRef.current.moveRight = true;
        return;
      }
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (gRef.current.phase === 'playing') {
          triggerJump();
        } else if (gRef.current.phase === 'failed' && mode === 'single') {
          beginCountdown(Math.floor(Math.random() * 999999));
        }
      } else if (e.code === 'Enter' && gRef.current.phase === 'failed' && mode === 'single') {
        beginCountdown(Math.floor(Math.random() * 999999));
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        triggerSlideStart();
      } else if (e.code === 'Escape') {
        if (gRef.current.phase === 'playing') {
          gRef.current.phase = 'paused';
          setPhase('paused');
        } else if (gRef.current.phase === 'paused') {
          gRef.current.lastFrameMs = performance.now();
          gRef.current.phase = 'playing';
          setPhase('playing');
        } else if (gRef.current.phase === 'failed') {
          onExit();
        }
      } else if (e.code === 'KeyB') activatePowerUp('rocket');
      else if (e.code === 'KeyN') activatePowerUp('speed');
      else if (e.code === 'KeyM') activatePowerUp('shield');
      else if (e.code === 'KeyV') activatePowerUp('dash');
      else if (e.code === 'KeyQ') activatePowerUp('magnet');
      else if (e.code === 'KeyE') activatePowerUp('doubleCoins');
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        triggerSlideEnd();
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        gRef.current.moveLeft = false;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        gRef.current.moveRight = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      gRef.current.moveLeft = false;
      gRef.current.moveRight = false;
    };
  }, [mode, beginCountdown, triggerJump, triggerSlideStart, triggerSlideEnd, activatePowerUp, onExit]);

  // Main 60fps Game Loop
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    let raf = 0;

    const syncObstaclesToWorldX = (g: typeof gRef.current, targetWorldX: number, vw: number) => {
      const rng = mulberry32(g.roundSeed);
      let spawnX = TRACK_FIRST_SPAWN_X;
      g.obstacles = [];
      g.coins = [];
      g.powerupOrbs = [];
      g.objId = 1;
      while (spawnX - targetWorldX < vw + 420) {
        spawnX = spawnEndlessPattern(g, spawnX, rng);
      }
      for (const o of g.obstacles) o.x -= targetWorldX;
      for (const c of g.coins) c.x -= targetWorldX;
      for (const orb of g.powerupOrbs) orb.x -= targetWorldX;
      g.obstacles = g.obstacles.filter(o => o.x + o.w > -120);
      g.coins = g.coins.filter(c => c.x > -60);
      g.powerupOrbs = g.powerupOrbs.filter(o => o.x > -80);
      g.rng = rng;
      g.nextSpawnX = spawnX - targetWorldX;
      g.worldX = targetWorldX;
      g.score = targetWorldX / 28;
    };

    const frame = () => {
      const g = gRef.current;
      const now = performance.now();
      const dt = g.lastFrameMs ? Math.min(2.0, Math.max(0.4, (now - g.lastFrameMs) / 16.6667)) : 1;
      g.lastFrameMs = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = cv.clientWidth || window.innerWidth;
      const h = cv.clientHeight || window.innerHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }

      const groundY = h * 0.84;
      const basePlayerX = Math.min(220, w * 0.22);
      const bonuses = getEquippedBonuses(userRef.current);

      // Smoothly recover squash/stretch spring normalized to dt
      const springFactor = Math.min(1, 0.22 * dt);
      g.squashX += (1 - g.squashX) * springFactor;
      g.squashY += (1 - g.squashY) * springFactor;

      if (g.phase === 'playing') {
        g.tick += dt;
        const speedBoost = g.active.speed > 0 ? 1.42 : g.active.rocket > 0 ? 1.55 : g.active.dash > 0 ? 1.65 : 1;
        const baseSpeed = (4.8 + Math.min(7.8, g.score / 250)) * bonuses.speedMult;
        g.speed = baseSpeed * speedBoost;
        const moveStep = g.speed * dt;
        g.worldX += moveStep;
        const pxPerMeter = customLevelRef.current ? 12 : 28;
        g.score += moveStep / pxPerMeter;

        // Horizontal movement left/right within screen bounds
        const hDir = (g.moveRight ? 1 : 0) - (g.moveLeft ? 1 : 0);
        if (hDir !== 0) {
          const minOff = -(basePlayerX - 42);
          const maxOff = Math.max(80, w - basePlayerX - 48);
          g.pxOffset = Math.max(minOff, Math.min(maxOff, g.pxOffset + hDir * 4.6 * dt));
        }

        if (g.active.rocket > 0) g.active.rocket = Math.max(0, g.active.rocket - dt);
        if (g.active.speed > 0) g.active.speed = Math.max(0, g.active.speed - dt);
        if (g.active.dash > 0) g.active.dash = Math.max(0, g.active.dash - dt);
        if (g.active.magnet > 0) g.active.magnet = Math.max(0, g.active.magnet - dt);
        if (g.active.doubleCoins > 0) g.active.doubleCoins = Math.max(0, g.active.doubleCoins - dt);
        if (g.active.invuln > 0) g.active.invuln = Math.max(0, g.active.invuln - dt);
        if (g.platformWindowTicks > 0) g.platformWindowTicks = Math.max(0, g.platformWindowTicks - dt);
        if (g.jumpComboShowTicks > 0) g.jumpComboShowTicks = Math.max(0, g.jumpComboShowTicks - dt);

        // Slide duration management
        if (g.isSliding) {
          g.slideTicks -= dt;
          if (g.slideHeld && (g.py <= 6 || g.standingOnTop) && g.slideTicks < 8) {
            g.slideTicks = 8;
          }
          if (g.slideTicks <= 0 && !g.slideHeld) {
            g.isSliding = false;
            g.slideTicks = 0;
          }
        }

        const curPlayerXPre = basePlayerX + g.pxOffset;

        // Custom particle trail animations behind runner during high-speed power-ups
        if (g.active.speed > 0 && Math.random() < 0.9) {
          g.particles.push({
            x: curPlayerXPre - 16,
            y: groundY - g.py - 18 - Math.random() * 34,
            vx: -5 - Math.random() * 3.5,
            vy: (Math.random() - 0.5) * 1.4,
            life: 14 + Math.floor(Math.random() * 8),
            maxLife: 22,
            color: Math.random() < 0.55 ? '#22d3ee' : '#e0f2fe',
            size: 2.8 + Math.random() * 3,
            kind: 'spark',
            gravity: 0,
          });
        }
        if (g.active.dash > 0) {
          g.particles.push({
            x: curPlayerXPre - 20,
            y: groundY - g.py - 14 - Math.random() * 42,
            vx: -6.5 - Math.random() * 4.5,
            vy: (Math.random() - 0.5) * 1.8,
            life: 15 + Math.floor(Math.random() * 10),
            maxLife: 25,
            color: Math.random() < 0.5 ? '#c084fc' : '#ffffff',
            size: 3.4 + Math.random() * 3.4,
            kind: 'spark',
            gravity: 0,
          });
        }

        // Vertical physics
        const prevPy = g.py;
        const prevVy = g.vy;
        const wasStandingTop = g.standingOnTop;
        g.standingOnTop = false;
        if (g.active.rocket > 0) {
          g.isSliding = false;
          g.slideQueued = false;
          g.py += (155 - g.py) * Math.min(1, 0.16 * dt);
          g.vy = 0;
          g.jumpsUsed = 0;
          g.flipDir = 0;
          g.flipAngle = 0;
          const ry = groundY - g.py - 28;
          g.particles.push({
            x: curPlayerXPre - 22,
            y: ry + (Math.random() - 0.5) * 14,
            vx: -4.5 - Math.random() * 4,
            vy: (Math.random() - 0.5) * 2.2,
            life: 16 + Math.floor(Math.random() * 10),
            maxLife: 26,
            color: Math.random() < 0.45 ? '#facc15' : Math.random() < 0.7 ? '#f97316' : '#ef4444',
            size: 4 + Math.random() * 4.5,
            kind: 'spark',
            gravity: -0.04,
          });
        } else {
          g.vy -= 0.72 * dt;
          g.py += g.vy * dt;
          if (g.py <= 0) {
            if (prevPy > 2 && prevVy < -2) {
              g.squashX = 1.24;
              g.squashY = 0.78;
              sound.land();
              spawnBurst(curPlayerXPre, groundY, '#cbd5e1', 6, 'spark', 0.45);
            }
            g.py = 0;
            g.vy = 0;
            g.jumpsUsed = 0;
            g.wasElevated = false;
            g.boxjumpChain = 0;
            if (g.platformWindowTicks <= 0 && g.jumpCombo > 0) {
              g.jumpCombo = 0;
            }
            g.flipDir = 0;
            g.flipAngle = 0;
            if (g.slideQueued || g.slideHeld) {
              g.slideQueued = false;
              if (!g.isSliding) {
                g.isSliding = true;
                g.slideTicks = 28;
                sound.slide();
              }
            }
          }
        }

        // Spawn endless obstacles only when NOT playing a custom level
        if (!customLevelRef.current) {
          while (g.nextSpawnX < w + 420) {
            g.nextSpawnX = spawnEndlessPattern(g, g.nextSpawnX, g.rng);
          }
          g.nextSpawnX -= moveStep;
        }

        // Move & check collisions
        const playerX = basePlayerX + g.pxOffset;
        let crashed = false;
        const isCrouching = g.isSliding && (g.py <= 6 || g.standingOnTop);
        const pHalfW = isCrouching ? 18 : 14;
        const pHeight = isCrouching ? 28 : 76;

        for (const o of g.obstacles) {
          o.x -= moveStep;

          const oLeft = o.x;
          const oRight = o.x + o.w;
          const oBottom = o.yOffset;
          const oTop = o.yOffset + o.h;

          const overlapX = playerX + pHalfW > oLeft + 4 && playerX - pHalfW < oRight - 4;
          if (!overlapX) continue;

          // Glass blocks ALWAYS shatter on any contact (front, top, bottom, corners) — never block or kill
          if (o.kind === 'glass') {
            if (g.py <= oTop + 4 && g.py + pHeight >= oBottom - 4) {
              const bx = o.x + o.w / 2;
              const by = groundY - o.yOffset - o.h / 2;
              o.x = -500;
              g.shake = Math.max(g.shake, 5);
              sound.shatter();
              spawnBurst(bx, by, '#67e8f9', 16, 'shard', 1.35);
              spawnRing(bx, by, '#bae6fd', 52);
              spawnPopup(playerX + 24, groundY - g.py - 62, 'SHATTER!', '#67e8f9');
            }
            continue;
          }

          if (o.kind === 'spring') {
            if (g.py >= oBottom - 10 && g.py <= oTop + 10 && g.vy <= 2) {
              g.isSliding = false;
              g.slideTicks = 0;
              g.vy = 20.5;
              g.py = oTop + 4;
              g.jumpsUsed = 1;
              g.platformWindowTicks = 95;
              g.flipDir = 1;
              g.flipAngle = 0;
              g.squashX = 0.8;
              g.squashY = 1.26;
              o.bounced = true;
              sound.spring();
              spawnBurst(playerX, groundY - g.py, '#38bdf8', 10, 'spark', 0.9);
              spawnPopup(playerX, groundY - g.py - 85, 'BOING!', '#38bdf8');
            }
            continue;
          }

          if (o.kind === 'crate' || o.kind === 'bridge') {
            // Land on top!
            if (prevPy >= oTop - 12 && g.py <= oTop + 8 && g.vy <= 0) {
              if (prevVy < -2.2) {
                g.squashX = 1.22;
                g.squashY = 0.8;
                sound.land();
              }
              g.py = oTop;
              g.vy = 0;
              g.jumpsUsed = 0;
              g.standingOnTop = true;
              g.wasElevated = true;
              g.platformWindowTicks = 95;
              g.flipDir = 0;
              g.flipAngle = 0;
              if (!o.landed) {
                o.landed = true;
                g.boxjumps += 1;
                g.boxjumpChain += 1;
                sound.boxJump(g.boxjumpChain);
                if (g.boxjumpChain >= 2) {
                  const bonusGold = Math.min(10, g.boxjumpChain);
                  g.gold += bonusGold;
                  g.score += g.boxjumpChain * 25;
                  spawnBurst(playerX, groundY - g.py, '#facc15', 14, 'spark', 0.95);
                  spawnRing(playerX, groundY - g.py, '#a3e635', 52);
                  spawnPopup(playerX, groundY - g.py - 92, `COMBO x${g.boxjumpChain}! +${bonusGold}🪙`, '#facc15');
                } else {
                  spawnBurst(playerX, groundY - g.py, '#a3e635', 8, 'spark', 0.7);
                  spawnPopup(playerX, groundY - g.py - 90, '+Boxjump!', '#a3e635');
                }
              }
              continue;
            }
            // Bridge lets you run safely underneath if below yOffset
            if (o.kind === 'bridge' && g.py + pHeight <= oBottom + 6) {
              continue;
            }
          }

          // Overhead laser barrier lets you slide cleanly underneath
          if (o.kind === 'overhead' && g.py + pHeight <= oBottom + 4) {
            continue;
          }

          // Side or hazard collision
          const overlapY = g.py < oTop - 5 && g.py + pHeight > oBottom + 5;
          if (overlapY) {
            if (g.active.rocket > 0 || g.active.dash > 0 || g.active.invuln > 0) {
              if (g.active.dash > 0) {
                const bx = o.x + o.w / 2;
                const by = groundY - o.yOffset - o.h / 2;
                o.x = -500;
                g.shake = Math.max(g.shake, 5);
                spawnBurst(bx, by, '#c084fc', 14, 'shard', 1.2);
                spawnRing(bx, by, '#e879f9', 50);
                spawnPopup(playerX + 30, groundY - g.py - 60, 'SMASH!', '#c084fc');
              }
            } else if (g.active.shield) {
              g.active.shield = false;
              g.active.invuln = 75;
              o.x = -500;
              g.shake = Math.max(g.shake, 7);
              sound.powerup();
              spawnBurst(playerX, groundY - g.py - 45, '#22d3ee', 16, 'shard', 1.15);
              spawnRing(playerX, groundY - g.py - 45, '#67e8f9', 62);
              spawnPopup(playerX, groundY - g.py - 80, 'Shield Saved!', '#22d3ee');
            } else {
              crashed = true;
            }
          }
        }

        // Trigger backflip when running/dropping off a high obstacle without jumping
        if (wasStandingTop && !g.standingOnTop && g.py > 6 && g.flipDir === 0) {
          g.flipDir = -1;
          g.flipAngle = 0;
          g.wasElevated = false;
        }
        // Advance 360-degree flip rotation while airborne
        if (g.py > 0 && !g.standingOnTop && g.flipDir !== 0) {
          g.flipAngle += g.flipDir * 0.24 * dt;
          if (Math.abs(g.flipAngle) >= Math.PI * 2) {
            g.flipAngle = 0;
            g.flipDir = 0;
          }
        }

        g.obstacles = g.obstacles.filter(o => o.x + o.w > -120);

        // Collectible PowerUp orbs
        for (const orb of g.powerupOrbs) {
          orb.x -= moveStep;
          if (orb.collected) continue;
          const oy = groundY - orb.yOffset;
          const pyCenter = groundY - g.py - (g.isSliding ? 20 : 42);
          if (Math.hypot(playerX - orb.x, pyCenter - oy) < 42) {
            orb.collected = true;
            g.powerupsUsed += 1;
            sound.powerup();
            if (orb.key === 'rocket') g.active.rocket = 240;
            if (orb.key === 'speed') g.active.speed = 300;
            if (orb.key === 'shield') g.active.shield = true;
            if (orb.key === 'dash') g.active.dash = 180;
            if (orb.key === 'magnet') g.active.magnet = 480;
            if (orb.key === 'doubleCoins') g.active.doubleCoins = 600;
            const col = POWERUP_INFO[orb.key].color;
            spawnBurst(orb.x, oy, col, 16, 'spark', 1.2);
            spawnRing(orb.x, oy, col, 58);
            spawnPopup(orb.x, oy - 22, `${POWERUP_INFO[orb.key].icon} ${POWERUP_INFO[orb.key].name}!`, col);
          }
        }
        g.powerupOrbs = g.powerupOrbs.filter(o => !o.collected && o.x > -80);

        // Coins movement & magnet pull
        const magnetR = (g.active.magnet > 0 ? 230 : 48) + bonuses.magnetRadius;
        for (const c of g.coins) {
          c.x -= moveStep;
          if (c.collected) continue;
          const cy = groundY - c.yOffset;
          const pyCenter = groundY - g.py - (g.isSliding ? 20 : 42);
          const dist = Math.hypot(playerX - c.x, pyCenter - cy);

          if (dist < magnetR && dist > 1) {
            const pull = (g.active.magnet > 0 ? 11 : 4.5) * dt;
            c.x += ((playerX - c.x) / dist) * pull;
            c.yOffset += ((g.py + (g.isSliding ? 20 : 42) - c.yOffset) / dist) * pull;
          }

          if (dist < 38) {
            c.collected = true;
            const mult = g.active.doubleCoins > 0 ? 2 : 1;
            if (c.isBlue) {
              g.blue += 1 * mult;
              sound.coin(true);
              spawnCoinShimmer(c.x, cy, true);
              spawnBurst(c.x, cy, '#38bdf8', 12, 'spark', 0.95);
              spawnRing(c.x, cy, '#38bdf8', 38);
              spawnRing(c.x, cy, '#c084fc', 54);
              spawnPopup(c.x, cy - 18, `+${1 * mult} 💎`, '#7dd3fc');
            } else {
              g.gold += 1 * mult;
              sound.coin(false);
              spawnCoinShimmer(c.x, cy, false);
              spawnBurst(c.x, cy, '#facc15', 10, 'spark', 0.85);
              spawnRing(c.x, cy, '#fde047', 30);
              spawnPopup(c.x, cy - 18, `+${1 * mult}`, '#fef08a');
            }
          }
        }
        g.coins = g.coins.filter(c => !c.collected && c.x > -60);

        if (crashed) {
          handleCrashRef.current();
        } else if (customLevelRef.current && g.finishWorldX > 0 && g.worldX >= g.finishWorldX) {
          handleLevelCompleteRef.current();
        } else if (mode === 'multi' && socket && now - g.lastPosEmitMs >= 65) {
          g.lastPosEmitMs = now;
          socket.emit('race:pos', {
            y: Number(g.py.toFixed(1)),
            vy: Number(g.vy.toFixed(2)),
            score: Number(g.score.toFixed(2)),
            alive: true,
            frame: Math.floor(g.tick),
            flipAngle: Number(g.flipAngle.toFixed(3)),
            pxOffset: Number(g.pxOffset.toFixed(1)),
            sliding: isCrouching,
          });
        }

        if (Math.floor(g.tick) % 4 === 0) {
          const curScore = Math.floor(g.score);
          const curGold = g.gold;
          const curBlue = g.blue;
          const prev = hudPrevRef.current;
          const addedParticles: Array<{ id: number; slot: 'score' | 'coins' | 'blue'; text: string; color: string }> = [];
          const nextPop = { score: 0, coins: 0, blue: 0 };

          if (curGold > prev.gold) {
            const diffG = curGold - prev.gold;
            nextPop.coins = hudPopSeqRef.current++;
            addedParticles.push({
              id: hudFloaterSeqRef.current++,
              slot: 'coins',
              text: `+${diffG} 🪙`,
              color: '#fde047',
            });
          }
          if (curBlue > prev.blue) {
            const diffB = curBlue - prev.blue;
            nextPop.blue = hudPopSeqRef.current++;
            addedParticles.push({
              id: hudFloaterSeqRef.current++,
              slot: 'blue',
              text: `+${diffB} 💎`,
              color: '#38bdf8',
            });
          }
          const milestone = Math.floor(curScore / 100);
          if (milestone > prev.scoreMilestone && curScore >= 100) {
            prev.scoreMilestone = milestone;
            nextPop.score = hudPopSeqRef.current++;
            addedParticles.push({
              id: hudFloaterSeqRef.current++,
              slot: 'score',
              text: `${milestone * 100}m!`,
              color: '#a3e635',
            });
          }
          prev.score = curScore;
          prev.gold = curGold;
          prev.blue = curBlue;

          if (nextPop.score || nextPop.coins || nextPop.blue) {
            setHudPop(p => ({
              score: nextPop.score || p.score,
              coins: nextPop.coins || p.coins,
              blue: nextPop.blue || p.blue,
            }));
          }
          if (addedParticles.length > 0) {
            setHudFloaters(list => [...list.slice(-5), ...addedParticles]);
            const removeIds = new Set(addedParticles.map(p => p.id));
            window.setTimeout(() => {
              setHudFloaters(list => list.filter(p => !removeIds.has(p.id)));
            }, 950);
          }

          setHud({
            score: curScore,
            coins: curGold + curBlue,
            gold: curGold,
            blue: curBlue,
            speedPct: Math.min(100, Math.round(((g.speed - 4.4) / 12) * 100)),
            jumps: g.totalJumps,
            boxjumps: g.boxjumps,
            combo: Math.max(g.boxjumpChain, g.jumpCombo),
          });
          if (mode === 'multi' && socket) {
            const list = [
              { id: socket.id || 'me', username: userRef.current.username, score: Math.floor(g.score), alive: true },
              ...[...opponentsRef.current.values()].map(op => ({
                id: op.id,
                username: op.username,
                score: Math.floor(op.score || 0),
                alive: op.alive,
              })),
            ].sort((a, b) => (a.alive !== b.alive ? (a.alive ? -1 : 1) : b.score - a.score));
            setLiveRivals(list);
          }
        }
      } else if (g.phase === 'spectating' && mode === 'multi') {
        g.tick += dt;
        const aliveOps = [...opponentsRef.current.values()]
          .filter(op => op.alive)
          .sort((a, b) => b.score - a.score);
        let target = spectateTargetIdRef.current ? opponentsRef.current.get(spectateTargetIdRef.current) || null : null;
        if (!target || !target.alive) {
          target = aliveOps[0] || null;
          if (target && spectateTargetIdRef.current !== target.id) {
            spectateTargetIdRef.current = target.id;
            setSpectateTargetId(target.id);
            setSpectateTargetName(target.username);
          } else if (!target && spectateTargetIdRef.current !== null) {
            spectateTargetIdRef.current = null;
            setSpectateTargetId(null);
            setSpectateTargetName('');
          }
        }

        if (target && target.alive) {
          const isBotTarget = target.id.startsWith('bot:');
          const camOffsetFix = isBotTarget ? TRACK_BASE_PLAYER_X - basePlayerX : 0;
          const desiredWorldX = Math.max(0, target.score * TRACK_PX_PER_METER + camOffsetFix);
          if (Math.abs(desiredWorldX - g.worldX) > 220) {
            syncObstaclesToWorldX(g, desiredWorldX, w);
          } else {
            const estSpeed = 4.8 + Math.min(7.8, target.score / 250);
            const step = Math.max(0, (estSpeed + (desiredWorldX - g.worldX) * 0.24) * dt);
            g.speed = step / dt;
            g.worldX += step;
            g.score = Math.max(0, (g.worldX - camOffsetFix) / TRACK_PX_PER_METER);
            for (const o of g.obstacles) o.x -= step;
            for (const c of g.coins) c.x -= step;
            for (const orb of g.powerupOrbs) orb.x -= step;
            while (g.nextSpawnX < w + 420) {
              g.nextSpawnX = spawnEndlessPattern(g, g.nextSpawnX, g.rng);
            }
            g.nextSpawnX -= step;
            g.obstacles = g.obstacles.filter(o => o.x + o.w > -120);
            g.coins = g.coins.filter(c => c.x > -60);
            g.powerupOrbs = g.powerupOrbs.filter(o => o.x > -80);
          }
        }

        if (Math.floor(g.tick) % 4 === 0 && socket) {
          const list = [
            { id: socket.id || 'me', username: userRef.current.username, score: Math.floor(g.score), alive: false },
            ...[...opponentsRef.current.values()].map(op => ({
              id: op.id,
              username: op.username,
              score: Math.floor(op.score || 0),
              alive: op.alive,
            })),
          ].sort((a, b) => (a.alive !== b.alive ? (a.alive ? -1 : 1) : b.score - a.score));
          setLiveRivals(list);
          if (target) {
            setHud(prev => ({
              ...prev,
              score: Math.floor(target.score),
              speedPct: Math.min(100, Math.round(((g.speed - 4.4) / 12) * 100)),
            }));
          }
        }
      }

      // Update particles & camera shake
      if (g.shake > 0) g.shake = Math.max(0, g.shake - 0.9 * dt);
      for (const p of g.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.gravity) p.vy += p.gravity * dt;
        p.life -= dt;
      }
      g.particles = g.particles.filter(p => p.life > 0);

      // ---------- RENDER FRAME ----------
      ctx.save();
      ctx.scale(dpr, dpr);
      if (g.shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
      }

      drawScenery(ctx, w, h, userRef.current.bg, g.worldX, 'gameplay');

      // Scale world cleanly around groundY on compact phone landscape screens (e.g. 360px height)
      const worldScale = h < 500 ? Math.max(0.62, h / 500) : 1;
      const drawPlayerX = basePlayerX + g.pxOffset;
      ctx.save();
      if (worldScale < 1) {
        ctx.translate(basePlayerX, groundY);
        ctx.scale(worldScale, worldScale);
        ctx.translate(-basePlayerX, -groundY);
      }

      // Custom level Finish Gate Banner
      if (customLevelRef.current && g.finishWorldX > 0) {
        const fx = basePlayerX + (g.finishWorldX - g.worldX);
        if (fx > -60 && fx < w + 120) {
          ctx.save();
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(fx, groundY - 190, 8, 190);
          ctx.fillStyle = '#10b981';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(fx - 44, groundY - 216, 96, 30, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 14px Fredoka, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('FINISH 🏁', fx + 4, groundY - 196);
          ctx.restore();
        }
      }

      // Draw obstacles
      for (const o of g.obstacles) {
        if (o.kind === 'crate') {
          drawWoodenCrate(ctx, o.x, groundY - o.yOffset - o.h, o.w, o.h);
        } else if (o.kind === 'glass') {
          drawGlassBlock(ctx, o.x, groundY - o.yOffset - o.h, o.w, o.h);
        } else if (o.kind === 'bridge') {
          drawWoodenBridge(ctx, o.x, groundY - o.yOffset - o.h, o.w, o.h, o.yOffset);
        } else if (o.kind === 'saw') {
          drawSawblade(ctx, o.x + o.w / 2, groundY - o.yOffset - o.h / 2 + 4, o.w / 2, g.tick * 0.16);
        } else if (o.kind === 'spring') {
          drawSpringPad(ctx, o.x, groundY - o.yOffset, o.w, o.h, Boolean(o.bounced));
        } else if (o.kind === 'overhead') {
          drawOverheadBarrier(ctx, o.x, groundY - o.yOffset - o.h, o.w, o.h, g.tick);
        }
      }

      // Draw coins
      for (const c of g.coins) {
        if (c.collected) continue;
        drawCoin(ctx, c.x, groundY - c.yOffset, c.isBlue, g.tick);
      }

      // Draw collectible PowerUp orbs
      for (const orb of g.powerupOrbs) {
        if (orb.collected) continue;
        const info = POWERUP_INFO[orb.key];
        const oy = groundY - orb.yOffset + Math.sin(g.tick * 0.12 + orb.id) * 6;
        ctx.save();
        ctx.translate(orb.x, oy);
        ctx.fillStyle = info.color;
        ctx.globalAlpha = 0.25 + Math.sin(g.tick * 0.16) * 0.1;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = info.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = '16px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(info.icon, 0, 1);
        ctx.restore();
      }

      // Draw multiplayer opponents (and featured spectate target at basePlayerX!)
      if (mode === 'multi') {
        const lerpF = Math.min(1, 0.36 * dt);
        const lerpY = Math.min(1, 0.48 * dt);
        for (const op of opponentsRef.current.values()) {
          const curR = opponentRenderRef.current.get(op.id);
          const targetScore = Number(op.score || 0);
          const targetY = Number(op.y || 0);
          const targetPx = Number(op.pxOffset || 0);
          if (!curR) {
            opponentRenderRef.current.set(op.id, {
              y: targetY,
              score: targetScore,
              pxOffset: targetPx,
              lastMs: now,
            });
          } else {
            curR.y += (targetY - curR.y) * lerpY;
            curR.score += (targetScore - curR.score) * lerpF;
            curR.pxOffset += (targetPx - curR.pxOffset) * lerpF;
          }
        }

        const spectateId = g.phase === 'spectating' ? spectateTargetIdRef.current : null;
        const spectatedRender = spectateId ? opponentRenderRef.current.get(spectateId) : null;
        const spectatedOp = spectateId ? opponentsRef.current.get(spectateId) : null;
        const camScore =
          g.phase === 'spectating' && (spectatedRender || spectatedOp)
            ? (spectatedRender?.score ?? spectatedOp?.score ?? g.score)
            : g.score;

        const offLeft: Array<{ name: string; dist: number }> = [];
        const offRight: Array<{ name: string; dist: number }> = [];

        for (const op of opponentsRef.current.values()) {
          if (!op.alive) continue;
          const sr = opponentRenderRef.current.get(op.id);
          const drawScore = sr ? sr.score : op.score;
          const drawY = sr ? sr.y : op.y;
          const drawPxOff = sr ? sr.pxOffset : op.pxOffset || 0;
          const isFeatured = g.phase === 'spectating' && op.id === spectateId;
          const relX = isFeatured
            ? basePlayerX + drawPxOff
            : basePlayerX + (drawScore - camScore) * 14 + drawPxOff;
          if (relX < -40) {
            offLeft.push({ name: op.username, dist: Math.round(camScore - drawScore) });
            continue;
          }
          if (relX > w + 40) {
            offRight.push({ name: op.username, dist: Math.round(drawScore - camScore) });
            continue;
          }
          ctx.save();
          ctx.globalAlpha = isFeatured ? 1 : 0.78;
          drawRunnerCharacter(ctx, relX, groundY - drawY, {
            skinId: op.skin,
            equipped: op.equipped,
            dogId: op.dog,
            scale: isFeatured ? 1 : 0.92,
            animTime: g.tick,
            running: drawY <= 2 && !op.sliding,
            jumping: drawY > 2,
            sliding: Boolean(op.sliding) && drawY <= 6,
            flipAngle: op.flipAngle || 0,
          });
          ctx.font = 'bold 12px Fredoka, sans-serif';
          ctx.fillStyle = isFeatured ? '#fde047' : '#ffffff';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 3;
          ctx.textAlign = 'center';
          ctx.strokeText(op.username, relX, groundY - drawY - (op.sliding ? 64 : 102));
          ctx.fillText(op.username, relX, groundY - drawY - (op.sliding ? 64 : 102));
          ctx.restore();
        }

        // Sleek off-screen rival distance arrows on canvas edges
        if (g.phase === 'playing' || g.phase === 'spectating') {
          ctx.save();
          ctx.font = 'bold 11px Fredoka, sans-serif';
          ctx.textBaseline = 'middle';
          offRight.slice(0, 3).forEach((item, idx) => {
            const ay = groundY - 82 - idx * 28;
            const label = `${item.name.slice(0, 8)} +${Math.max(1, item.dist)}m ▸`;
            const tw = ctx.measureText(label).width;
            const bw = tw + 16;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
            ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(w - bw - 10, ay - 11, bw, 22, 11);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#6ee7b7';
            ctx.textAlign = 'right';
            ctx.fillText(label, w - 18, ay + 0.5);
          });
          offLeft.slice(0, 3).forEach((item, idx) => {
            const ay = groundY - 82 - idx * 28;
            const label = `◂ ${item.name.slice(0, 8)} -${Math.max(1, item.dist)}m`;
            const tw = ctx.measureText(label).width;
            const bw = tw + 16;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
            ctx.strokeStyle = 'rgba(251, 113, 133, 0.75)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(10, ay - 11, bw, 22, 11);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fda4af';
            ctx.textAlign = 'left';
            ctx.fillText(label, 18, ay + 0.5);
          });
          ctx.restore();
        }
      }

      // Draw local player + floating 'x2'/'x3' Jump Combo indicator directly overhead
      if (g.phase !== 'failed' && g.phase !== 'spectating' && g.phase !== 'podium') {
        const blink = g.active.invuln > 0 && Math.floor(g.active.invuln / 5) % 2 === 0;
        const crouchingPose = g.phase === 'playing' && g.isSliding && (g.py <= 6 || g.standingOnTop);
        if (!blink) {
          drawRunnerCharacter(ctx, drawPlayerX, groundY - g.py, {
            skinId: userRef.current.skin,
            equipped: userRef.current.equipped,
            dogId: userRef.current.dog.equipped,
            scale: 1,
            squashX: g.squashX,
            squashY: g.squashY,
            flipAngle: g.flipAngle,
            animTime: g.phase === 'countdown' ? 0 : g.tick,
            running: g.phase === 'playing' && g.py === 0,
            jumping: g.py > 0,
            sliding: crouchingPose,
            shielded: g.active.shield,
            rocketActive: g.active.rocket > 0,
            magnetActive: g.active.magnet > 0,
            speedActive: g.active.speed > 0,
            dashActive: g.active.dash > 0,
            customColors: userRef.current.customColors,
          });
        }

        const overheadCombo = Math.max(g.boxjumpChain, g.jumpCombo);
        if (overheadCombo >= 2 && (g.jumpComboShowTicks > 0 || g.boxjumpChain >= 2)) {
          const badgeY = groundY - g.py - (crouchingPose ? 58 : 114) + Math.sin(g.tick * 0.25) * 3;
          const label = `x${overheadCombo}`;
          ctx.save();
          ctx.translate(drawPlayerX, badgeY);
          const pulse = 1 + Math.sin(g.tick * 0.35) * 0.08;
          ctx.scale(pulse, pulse);
          ctx.font = '900 18px Fredoka, sans-serif';
          const tw = Math.max(38, ctx.measureText(label).width + 16);
          const grad = ctx.createLinearGradient(-tw / 2, -13, tw / 2, 13);
          grad.addColorStop(0, '#fde047');
          grad.addColorStop(1, '#84cc16');
          ctx.fillStyle = grad;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(-tw / 2, -13, tw, 26, 10);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#0f172a';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, 0, 1);
          ctx.restore();
        }
      }

      // Draw particles (sparks, shards, rings, popups)
      for (const p of g.particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        if (p.kind === 'glow') {
          const progress = 1 - alpha;
          const r = p.size + (p.ringMax || 42) * progress;
          const glowGrad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r);
          glowGrad.addColorStop(0, '#ffffff');
          glowGrad.addColorStop(0.35, p.color);
          glowGrad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.globalAlpha = alpha * 0.82;
          ctx.fillStyle = glowGrad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 'glint') {
          const twinkle = 0.65 + 0.35 * Math.sin(p.life * 0.9);
          const s = p.size * (0.45 + 0.55 * alpha) * twinkle;
          ctx.translate(p.x, p.y);
          ctx.rotate((1 - alpha) * 1.4);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.quadraticCurveTo(s * 0.22, -s * 0.22, s, 0);
          ctx.quadraticCurveTo(s * 0.22, s * 0.22, 0, s);
          ctx.quadraticCurveTo(-s * 0.22, s * 0.22, -s, 0);
          ctx.quadraticCurveTo(-s * 0.22, -s * 0.22, 0, -s);
          ctx.closePath();
          ctx.fill();
        } else if (p.kind === 'ring') {
          const progress = 1 - alpha;
          const r = p.size + (p.ringMax || 48) * progress;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1.5, 4 * alpha);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.kind === 'shard') {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.life * 0.2);
          ctx.fillStyle = p.color;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
          ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size);
        } else if (p.kind === 'spark') {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
          ctx.fill();
        } else if (p.text) {
          ctx.font = 'bold 16px Fredoka, sans-serif';
          ctx.textAlign = 'center';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 3.5;
          ctx.strokeText(p.text, p.x, p.y);
          ctx.fillStyle = p.color;
          ctx.fillText(p.text, p.x, p.y);
        }
        ctx.restore();
      }

      ctx.restore(); // end worldScale transform
      ctx.restore();
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [mode, socket]);

  const gActive = gRef.current.active;

  return (
    <div className="relative w-screen h-dvh overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        data-game-canvas="true"
        onPointerDown={() => {
          if (phase === 'playing') triggerJump();
        }}
        className="w-full h-full block cursor-pointer touch-none"
      />

      {/* TOP-LEFT HUD (Clean floating arcade pills + Scale Pop & Floating Particles) */}
      <div className="absolute top-2.5 left-2.5 sm:top-3.5 sm:left-4 z-10 flex flex-wrap items-center gap-2 pointer-events-none max-w-[74vw]">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 rounded-2xl bg-slate-950/75 backdrop-blur-md border border-white/15 px-3 py-1.5 shadow-lg">
          <div
            key={`s-${hudPop.score}`}
            className={`relative font-display text-sm sm:text-lg font-bold text-white flex items-baseline gap-1 px-1.5 py-0.5 rounded-lg ${
              hudPop.score ? 'animate-hud-pill-bounce bg-lime-500/15' : ''
            }`}
          >
            <span className="text-slate-300 text-xs uppercase tracking-wider">Score</span>
            <span key={hudPop.score} className={`font-num text-white inline-block ${hudPop.score ? 'animate-hud-pop' : ''}`}>
              {hud.score}m
            </span>
            {hudFloaters
              .filter(f => f.slot === 'score')
              .map(f => (
                <span
                  key={f.id}
                  style={{ color: f.color }}
                  className="animate-hud-float absolute -top-2 right-0 font-num text-xs font-extrabold whitespace-nowrap pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
                >
                  {f.text}
                </span>
              ))}
          </div>

          <div
            key={`c-${hudPop.coins}`}
            className={`relative font-display text-sm sm:text-lg font-bold text-amber-300 flex items-baseline gap-1 px-1.5 py-0.5 rounded-lg ${
              hudPop.coins ? 'animate-hud-pill-bounce bg-amber-400/20 shadow-[0_0_16px_rgba(251,191,36,0.45)]' : ''
            }`}
          >
            <span className="text-amber-200/80 text-xs uppercase tracking-wider">🪙</span>
            <span key={hudPop.coins} className={`font-num inline-block ${hudPop.coins ? 'animate-hud-pop' : ''}`}>
              {hud.gold}
            </span>
            {hudFloaters
              .filter(f => f.slot === 'coins')
              .map(f => (
                <span
                  key={f.id}
                  style={{ color: f.color }}
                  className="animate-hud-float absolute -top-2 right-0 font-num text-xs font-extrabold whitespace-nowrap pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
                >
                  {f.text}
                </span>
              ))}
          </div>

          <div
            key={`b-${hudPop.blue}`}
            className={`relative font-display text-sm sm:text-lg font-bold text-sky-300 flex items-baseline gap-1 px-1.5 py-0.5 rounded-lg ${
              hudPop.blue ? 'animate-hud-pill-bounce bg-sky-400/20 shadow-[0_0_16px_rgba(56,189,248,0.45)]' : ''
            }`}
          >
            <span className="text-sky-200/80 text-xs uppercase tracking-wider">💎</span>
            <span key={hudPop.blue} className={`font-num inline-block ${hudPop.blue ? 'animate-hud-pop' : ''}`}>
              {hud.blue}
            </span>
            {hudFloaters
              .filter(f => f.slot === 'blue')
              .map(f => (
                <span
                  key={f.id}
                  style={{ color: f.color }}
                  className="animate-hud-float absolute -top-2 right-0 font-num text-xs font-extrabold whitespace-nowrap pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
                >
                  {f.text}
                </span>
              ))}
          </div>

          <div className="font-display text-sm sm:text-lg font-bold text-lime-400 flex items-baseline gap-1">
            <span className="text-lime-200/75 text-xs uppercase tracking-wider">Best</span>
            <span className="font-num">{Math.max(user.best, hud.score)}</span>
          </div>
        </div>

        {hud.combo >= 2 && (
          <div className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-amber-400 to-lime-400 text-slate-950 font-display text-xs sm:text-sm font-black shadow-lg tracking-wide">
            COMBO x{hud.combo}
          </div>
        )}

        {/* Active Powerup badges */}
        <div className="flex items-center gap-1">
          {gActive.magnet > 0 && <span className="text-base sm:text-lg drop-shadow">🧲</span>}
          {gActive.doubleCoins > 0 && <span className="text-base sm:text-lg drop-shadow">🏅</span>}
          {gActive.shield && <span className="text-base sm:text-lg drop-shadow">🛡️</span>}
          {gActive.rocket > 0 && <span className="text-base sm:text-lg drop-shadow">🚀</span>}
          {gActive.speed > 0 && <span className="text-base sm:text-lg drop-shadow">⚡</span>}
          {gActive.dash > 0 && <span className="text-base sm:text-lg drop-shadow">💨</span>}
        </div>
      </div>

      {/* LIVE MULTIPLAYER RIVALS HUD (with smooth rank-change animations & live distance deltas) */}
      {mode === 'multi' && (phase === 'playing' || phase === 'countdown' || phase === 'spectating') && liveRivals.length > 0 && (() => {
        const myId = socket?.id || 'me';
        const myEntry = liveRivals.find(r => r.id === myId);
        const myDist = myEntry ? myEntry.score : hud.score;
        return (
          <div className="flex absolute top-2.5 sm:top-3 left-1/2 -translate-x-1/2 z-10 max-w-[92vw] overflow-x-auto items-center gap-1 sm:gap-1.5 bg-slate-950/80 backdrop-blur-md border border-white/15 rounded-full px-2 sm:px-3 py-1 pointer-events-none shadow-xl">
            <span className="shrink-0 px-1.5 sm:px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 text-amber-300 font-display text-[10px] sm:text-[11px] font-bold">
              R{currentRound}/{maxRounds}
            </span>
            {liveRivals.slice(0, 4).map((r, idx) => {
              const isMe = r.id === myId;
              const delta = rankDeltas[r.id];
              const gap = r.score - myDist;
              const gapText = isMe ? 'YOU' : gap === 0 ? '±0m' : gap > 0 ? `+${gap}m` : `${gap}m`;
              return (
                <div
                  key={r.id}
                  className={`shrink-0 flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold transition-all duration-300 ${
                    delta?.dir === 'up'
                      ? 'scale-105 ring-1 ring-emerald-400/80 bg-emerald-500/25'
                      : delta?.dir === 'down'
                        ? 'scale-95 ring-1 ring-rose-400/70 bg-rose-500/20'
                        : ''
                  } ${
                    isMe
                      ? 'bg-sky-500/30 text-sky-200 border border-sky-400/60'
                      : r.id === spectateTargetId
                        ? 'bg-amber-400/30 text-amber-200 border border-amber-300'
                        : 'text-slate-200 border border-transparent'
                  } ${!r.alive ? 'opacity-50 line-through' : ''}`}
                >
                  <span className={`font-num ${idx === 0 ? 'text-amber-300' : idx === 1 ? 'text-slate-200' : 'text-amber-600'}`}>
                    #{idx + 1}
                  </span>
                  {delta && (
                    <span
                      key={delta.seq}
                      className={`text-[9px] font-black leading-none animate-bounce ${
                        delta.dir === 'up' ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {delta.dir === 'up' ? '▲' : '▼'}
                    </span>
                  )}
                  <span className="max-w-[54px] sm:max-w-[76px] truncate">{r.username}</span>
                  <span className="font-num text-slate-300 hidden sm:inline">{r.score}m</span>
                  <span
                    className={`font-num text-[9px] sm:text-[10px] px-1 rounded ${
                      isMe
                        ? 'text-sky-200 bg-sky-500/20'
                        : gap > 0
                          ? 'text-emerald-300 bg-emerald-500/15'
                          : gap < 0
                            ? 'text-rose-300 bg-rose-500/15'
                            : 'text-amber-200 bg-amber-500/15'
                    }`}
                  >
                    {gapText}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* SPECTATOR CAMERA CONTROLS BAR */}
      {mode === 'multi' && phase === 'spectating' && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 sm:gap-3 bg-slate-950/85 backdrop-blur-md border border-sky-400/60 rounded-2xl px-4 py-2 text-white shadow-2xl">
          <Eye className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="text-xs sm:text-sm font-display font-bold">
            {spectateTargetName ? (
              <span>
                Spectating <span className="text-amber-300">{spectateTargetName}</span>
              </span>
            ) : (
              <span className="text-slate-300">All runners finished · Calculating scores...</span>
            )}
          </div>
          {spectateTargetName && (
            <div className="flex items-center gap-1.5 ml-1">
              <button
                onClick={() => cycleSpectateTarget(-1)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-bold flex items-center gap-0.5 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <button
                onClick={() => cycleSpectateTarget(1)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-bold flex items-center gap-0.5 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* TOP-RIGHT HUD: Pause + Record + Quests + Speed Bar */}
      <div className="absolute top-2.5 right-2.5 sm:top-3.5 sm:right-4 z-10 flex flex-col items-end gap-1.5">
        <div className="flex items-center gap-1.5">
          {(phase === 'playing' || phase === 'countdown' || phase === 'spectating') && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                toggleRecordingVideo();
              }}
              title={isRecordingVideo ? 'Stop Recording Replay' : 'Record Gameplay Video (with Intro & Outro)'}
              className={`arcade-btn h-8 sm:h-9 px-2.5 rounded-full backdrop-blur-md border text-[10px] sm:text-[11px] font-display font-extrabold flex items-center gap-1.5 shadow-lg cursor-pointer ${
                isRecordingVideo
                  ? 'bg-rose-600/90 border-rose-200 text-white animate-pulse'
                  : 'bg-slate-950/75 hover:bg-slate-900 border-white/25 text-rose-300'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isRecordingVideo ? 'bg-white' : 'bg-rose-500'}`} />
              <span className="font-num">
                {isRecordingVideo ? <RecordingTimerLabel /> : 'REC'}
              </span>
            </button>
          )}

          {mode === 'single' && (
            <button
              onClick={() => {
                if (phase === 'playing') {
                  gRef.current.phase = 'paused';
                  setPhase('paused');
                } else if (phase === 'paused') {
                  gRef.current.lastFrameMs = performance.now();
                  gRef.current.phase = 'playing';
                  setPhase('playing');
                }
              }}
              className="arcade-btn w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-slate-950/75 backdrop-blur-md border border-white/25 text-white flex items-center justify-center shadow-lg cursor-pointer"
            >
              {phase === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
          )}
        </div>

        <div className="w-20 sm:w-28 bg-slate-950/75 backdrop-blur-md border border-white/15 rounded-xl p-1.5 shadow-lg">
          <div className="text-[9px] sm:text-[10px] font-bold text-slate-200 text-center leading-none mb-1 uppercase tracking-wider">
            Speed
          </div>
          <div className="w-full h-2 sm:h-2.5 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-sky-400 via-amber-400 to-rose-500 transition-all"
              style={{ width: `${Math.max(10, hud.speedPct)}%` }}
            />
          </div>
        </div>

        {/* COLLAPSIBLE LIVE DAILY QUESTS HUD */}
        {(phase === 'playing' || phase === 'countdown' || phase === 'paused' || phase === 'spectating') && (() => {
          const quests = user.dailyQuests?.quests || [];
          if (!quests.length) return null;
          const claimableCount = quests.filter(q => q.progress >= q.target && !q.claimed).length;
          const claimedCount = quests.filter(q => q.claimed).length;
          return (
            <div className="flex flex-col items-end gap-1 pointer-events-auto">
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  sound.click();
                  setShowQuestHud(v => !v);
                }}
                className={`relative px-2.5 py-1 rounded-full backdrop-blur-md border text-[10px] font-display font-extrabold flex items-center gap-1 shadow-lg cursor-pointer ${
                  claimableCount > 0
                    ? 'bg-amber-500/85 border-amber-200 text-slate-950 animate-pulse'
                    : 'bg-slate-950/75 border-white/20 text-amber-200 hover:bg-slate-900'
                }`}
              >
                <Target className="w-3 h-3" />
                <span className="font-num">
                  Quests {claimedCount}/{quests.length}
                </span>
                {claimableCount > 0 && (
                  <span className="px-1 rounded-full bg-emerald-600 text-white text-[8px] font-black">
                    +{claimableCount}
                  </span>
                )}
              </button>

              {showQuestHud && (
                <div
                  onClick={e => e.stopPropagation()}
                  className="w-56 sm:w-64 max-h-56 overflow-y-auto game-scroll rounded-2xl bg-slate-950/92 backdrop-blur-md border border-amber-400/40 p-2.5 shadow-2xl space-y-2 text-left"
                >
                  <div className="flex items-center justify-between text-[10px] font-display font-extrabold uppercase tracking-wide text-amber-300">
                    <span>Daily Quests</span>
                    <button
                      type="button"
                      onClick={() => setShowQuestHud(false)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  {quests.map(q => {
                    const liveAdd =
                      q.claimed || (phase !== 'playing' && phase !== 'paused')
                        ? 0
                        : q.metric === 'distance'
                          ? hud.score
                          : q.metric === 'coins'
                            ? hud.gold
                            : q.metric === 'boxjumps'
                              ? hud.boxjumps
                              : q.metric === 'powerups'
                                ? gRef.current.powerupsUsed
                                : 0;
                    const displayProg = Math.min(q.target, q.progress + liveAdd);
                    const pct = q.target > 0 ? Math.min(100, Math.round((displayProg / q.target) * 100)) : 0;
                    const canClaim = q.progress >= q.target && !q.claimed;
                    return (
                      <div key={q.id} className="rounded-xl bg-slate-900/90 border border-white/10 p-2 space-y-1">
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="text-[10px] font-bold text-white leading-tight">{q.title}</span>
                          {q.claimed ? (
                            <span className="text-[9px] font-black text-emerald-400 shrink-0">✓</span>
                          ) : canClaim ? (
                            <button
                              type="button"
                              disabled={claimingQuestId === q.id}
                              onClick={() => void handleClaimQuestInHud(q.id)}
                              className="px-1.5 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-[9px] font-black shrink-0 cursor-pointer disabled:opacity-60"
                            >
                              {claimingQuestId === q.id ? '...' : 'Claim'}
                            </button>
                          ) : (
                            <span className="font-num text-[9px] text-slate-300 shrink-0">
                              {displayProg}/{q.target}
                            </span>
                          )}
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full transition-all ${q.claimed || canClaim ? 'bg-emerald-400' : 'bg-gradient-to-r from-sky-400 to-amber-400'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="text-[9px] font-num font-bold text-amber-300">
                          +{q.rewardGold}🪙 {q.rewardBlue ? `+${q.rewardBlue}💎` : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* COUNTDOWN BANNER */}
      {phase === 'countdown' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
          <div className="font-display text-2xl sm:text-4xl font-bold text-amber-300 text-outline mb-2">
            {mode === 'multi' ? `Round ${currentRound} of ${maxRounds} — Coin Magnet + Double Coins!` : 'Coin Magnet + Double Coins!'}
          </div>
          <div className="font-display text-7xl sm:text-8xl font-bold text-white text-outline-lg">
            {countdownNum}
          </div>
          <div className="mt-2 px-3 py-1 rounded-full bg-slate-950/60 backdrop-blur-sm border border-white/15 text-xs font-bold text-sky-200">
            Space / Tap: Jump · A / D: Move L/R · S / ↓: Slide & Fast-Fall
          </div>
        </div>
      )}

      {/* BOTTOM CORNER TOUCH CONTROLS: SLIDE (bottom-left) · AUTO-SHRINK POWERUPS (bottom-center) · JUMP (bottom-right) */}
      {(phase === 'playing' || phase === 'countdown') && (
        <>
          {/* BOTTOM-LEFT: SLIDE + subtle L/R move buttons */}
          <div
            className="absolute z-20 flex items-end gap-1.5 sm:gap-2 pointer-events-auto"
            style={{
              left: 'max(0.75rem, env(safe-area-inset-left))',
              bottom: 'max(0.75rem, env(safe-area-inset-bottom))',
            }}
          >
            <button
              type="button"
              onPointerDown={e => {
                e.stopPropagation();
                triggerSlideStart();
              }}
              onPointerUp={e => {
                e.stopPropagation();
                triggerSlideEnd();
              }}
              onPointerLeave={triggerSlideEnd}
              onPointerCancel={triggerSlideEnd}
              aria-label="Slide"
              className="w-[74px] h-[74px] sm:w-20 sm:h-20 rounded-2xl border-2 border-amber-300/75 bg-amber-500/30 active:bg-amber-400/55 active:scale-95 backdrop-blur-sm text-amber-100 font-display text-xs sm:text-sm font-extrabold flex flex-col items-center justify-center gap-0.5 shadow-[0_6px_20px_rgba(0,0,0,0.45)] cursor-pointer touch-none select-none transition-transform"
            >
              <span className="text-xl sm:text-2xl leading-none">⬇</span>
              <span>SLIDE</span>
              <span className="hidden lg:block text-[9px] text-amber-200/80 font-num">S / ↓</span>
            </button>

            <div className="flex items-center gap-1 pb-1">
              <button
                type="button"
                onPointerDown={e => {
                  e.stopPropagation();
                  gRef.current.moveLeft = true;
                }}
                onPointerUp={e => {
                  e.stopPropagation();
                  gRef.current.moveLeft = false;
                }}
                onPointerLeave={() => {
                  gRef.current.moveLeft = false;
                }}
                onPointerCancel={() => {
                  gRef.current.moveLeft = false;
                }}
                title="Move Left (A / ←)"
                className="w-10 h-11 sm:w-11 sm:h-11 rounded-xl border border-white/25 bg-slate-950/60 active:bg-slate-800/90 backdrop-blur-sm text-white font-display text-sm font-bold flex items-center justify-center cursor-pointer touch-none select-none"
              >
                ◀
              </button>
              <button
                type="button"
                onPointerDown={e => {
                  e.stopPropagation();
                  gRef.current.moveRight = true;
                }}
                onPointerUp={e => {
                  e.stopPropagation();
                  gRef.current.moveRight = false;
                }}
                onPointerLeave={() => {
                  gRef.current.moveRight = false;
                }}
                onPointerCancel={() => {
                  gRef.current.moveRight = false;
                }}
                title="Move Right (D / →)"
                className="w-10 h-11 sm:w-11 sm:h-11 rounded-xl border border-white/25 bg-slate-950/60 active:bg-slate-800/90 backdrop-blur-sm text-white font-display text-sm font-bold flex items-center justify-center cursor-pointer touch-none select-none"
              >
                ▶
              </button>
            </div>
          </div>

          {/* BOTTOM-CENTER: AUTO-SHRINKING POWERUPS DOCK (big at start, tiny during play, single tap expands big) */}
          <div
            className="absolute z-20 left-1/2 -translate-x-1/2 pointer-events-auto transition-all duration-300"
            style={{
              bottom: 'max(0.55rem, env(safe-area-inset-bottom))',
            }}
          >
            {powerupBarExpanded ? (
              <div className="flex flex-col items-center gap-1">
                <div className="flex items-center gap-1.5 bg-slate-950/88 backdrop-blur-md border border-amber-400/50 rounded-2xl px-2.5 py-2 shadow-[0_8px_28px_rgba(0,0,0,0.6)] max-w-[66vw] sm:max-w-[72vw] overflow-x-auto game-scroll">
                  {HOTBAR_KEYS.map(({ key, shortcut }) => {
                    const info = POWERUP_INFO[key];
                    const count = user.powerups[key] || 0;
                    return (
                      <button
                        type="button"
                        key={key}
                        onClick={e => {
                          e.stopPropagation();
                          if (count > 0) {
                            void activatePowerUp(key);
                          } else {
                            schedulePowerupCollapse(2200);
                          }
                        }}
                        title={`${info.name} (${shortcut})`}
                        className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl border bg-slate-800/95 active:scale-95 flex items-center justify-center text-xl sm:text-2xl cursor-pointer shrink-0 transition-transform ${
                          count > 0 ? 'border-amber-300/60 hover:bg-slate-700' : 'border-white/10 opacity-40'
                        }`}
                      >
                        <span>{info.icon}</span>
                        <span className="absolute -top-1 -right-1 px-1 rounded-md bg-amber-400 text-slate-950 font-num text-[9px] font-extrabold leading-tight">
                          {count}
                        </span>
                        <span className="hidden lg:block absolute -bottom-1 left-1/2 -translate-x-1/2 px-1 rounded bg-slate-950 text-white font-num text-[8px] font-bold">
                          {shortcut}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      if (powerupCollapseTimerRef.current) {
                        window.clearTimeout(powerupCollapseTimerRef.current);
                        powerupCollapseTimerRef.current = null;
                      }
                      setPowerupBarExpanded(false);
                    }}
                    title="Minimize powerups"
                    className="w-7 h-10 rounded-lg bg-slate-800/80 border border-white/15 text-slate-300 text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    ▾
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  sound.click();
                  setPowerupBarExpanded(true);
                  schedulePowerupCollapse(4500);
                }}
                aria-label="Open Powerups"
                className="flex items-center gap-1 bg-slate-950/65 hover:bg-slate-900/85 active:scale-95 backdrop-blur-sm border border-white/20 rounded-full px-2 py-1 shadow-lg cursor-pointer transition-all"
              >
                {HOTBAR_KEYS.map(({ key }) => {
                  const info = POWERUP_INFO[key];
                  const count = user.powerups[key] || 0;
                  return (
                    <span
                      key={key}
                      className={`relative w-6 h-6 rounded-full bg-slate-800/85 flex items-center justify-center text-xs ${
                        count > 0 ? 'opacity-100 ring-1 ring-amber-400/50' : 'opacity-30'
                      }`}
                    >
                      {info.icon}
                      {count > 0 && (
                        <span className="absolute -top-0.5 -right-0.5 min-w-[11px] h-[11px] px-0.5 rounded-full bg-amber-400 text-slate-950 font-num text-[7px] font-black flex items-center justify-center leading-none">
                          {count}
                        </span>
                      )}
                    </span>
                  );
                })}
              </button>
            )}
          </div>

          {/* BOTTOM-RIGHT: JUMP */}
          <button
            type="button"
            onPointerDown={e => {
              e.stopPropagation();
              triggerJump();
            }}
            aria-label="Jump"
            style={{
              right: 'max(0.75rem, env(safe-area-inset-right))',
              bottom: 'max(0.75rem, env(safe-area-inset-bottom))',
            }}
            className="absolute z-20 w-[82px] h-[82px] sm:w-22 sm:h-22 rounded-full border-2 border-sky-300/80 bg-sky-500/35 active:bg-sky-400/60 active:scale-95 backdrop-blur-sm text-white font-display text-sm sm:text-base font-extrabold flex flex-col items-center justify-center gap-0.5 shadow-[0_6px_22px_rgba(0,0,0,0.5)] cursor-pointer touch-none select-none transition-transform pointer-events-auto"
          >
            <span className="text-2xl sm:text-3xl leading-none">⬆</span>
            <span>JUMP</span>
            <span className="hidden lg:block text-[9px] text-sky-200/85 font-num">Space</span>
          </button>
        </>
      )}

      {/* PAUSE OVERLAY */}
      {phase === 'paused' && (
        <div className="absolute inset-0 z-30 bg-slate-950/65 backdrop-blur-md flex flex-col items-center justify-center gap-4">
          <h2 className="font-display text-5xl font-bold text-white text-outline-lg">PAUSED</h2>
          <div className="flex gap-3">
            <button
              onClick={() => {
                gRef.current.lastFrameMs = performance.now();
                gRef.current.phase = 'playing';
                setPhase('playing');
              }}
              className="arcade-btn px-6 py-2.5 rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 border border-white/20 text-white font-display text-xl font-bold shadow-lg cursor-pointer"
            >
              Resume
            </button>
            <button
              onClick={onExit}
              className="arcade-btn px-6 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-white font-display text-xl font-bold shadow-lg cursor-pointer"
            >
              Menu
            </button>
          </div>
        </div>
      )}

      {/* MULTIPLAYER LOBBY (4 PLAYERS MAX + CHATROOM + REAL WAGER GAME) */}
      {phase === 'lobby' && (
        <div className="absolute inset-0 z-30 bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
          {lobbyFullMsg ? (
            <div className="w-full max-w-md rounded-3xl bg-slate-900/95 border border-red-400/50 p-6 text-white text-center shadow-2xl">
              <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto mb-3" />
              <h2 className="font-display text-2xl font-bold mb-2">Lobby Full (4/4)</h2>
              <p className="text-sm text-slate-300 mb-5">{lobbyFullMsg}</p>
              <button
                onClick={onExit}
                className="arcade-btn px-6 py-2.5 rounded-xl bg-sky-500 text-white font-display font-bold cursor-pointer"
              >
                Back to Menu
              </button>
            </div>
          ) : (
            <div className="w-full max-w-4xl rounded-3xl bg-slate-900/92 border border-sky-400/40 p-3.5 sm:p-5 text-white shadow-2xl max-h-[94dvh] overflow-y-auto game-scroll flex flex-col">
              {/* Top Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-700/80">
                <div className="flex items-center gap-2.5 flex-wrap">
                  {isPrivateLobby ? (
                    <Lock className="w-5 h-5 text-emerald-400" />
                  ) : (
                    <Users className="w-6 h-6 text-sky-400" />
                  )}
                  <h2 className="font-display text-xl sm:text-2xl font-bold">
                    {isPrivateLobby
                      ? 'Private Race Lobby'
                      : `${RACE_LOBBY_LABELS[raceRoomId] || 'Running'} Lobby`}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-lg bg-sky-500/20 border border-sky-400/50 text-sky-200 font-num text-xs font-bold">
                    {lobbyPlayers.length} / 4 Runners
                  </span>
                  {isPrivateLobby && lobbyHostName && (
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[11px] font-bold">
                      Host: {lobbyHostName}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => {
                      sound.click();
                      setShowInviteDrawer(v => {
                        const next = !v;
                        if (next) {
                          apiFetch<{ friends: FriendStatusEntry[] }>('/api/friends', { token })
                            .then(res => setLobbyFriends((res?.friends || []).filter(f => f.online)))
                            .catch(() => {});
                          apiFetch<{ bots: Array<{ id: string; username: string; skin: string; personality?: string; online: boolean }> }>('/api/race/available-bots', { token })
                            .then(res => setLobbyBots(res?.bots || []))
                            .catch(() => {});
                        }
                        return next;
                      });
                    }}
                    className="arcade-btn px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 border border-slate-950 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Invite Friend / Bot</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sound.click();
                      setShowPointsModal(true);
                    }}
                    className="arcade-btn px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 border border-slate-950 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1 cursor-pointer shadow"
                    title="View 3-Round Points rules & standings"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    <span>3-Round Points</span>
                  </button>
                  <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold">
                    <span className="text-amber-300">🥇 100🪙</span>
                    <span className="text-slate-300">🥈 50🪙</span>
                    <span className="text-amber-600">🥉 25🪙</span>
                    <span className="text-slate-500">4th 0🪙</span>
                  </div>
                  <button
                    onClick={onExit}
                    className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-bold cursor-pointer"
                  >
                    Back to Menu
                  </button>
                </div>
              </div>

              {botJoinNotice && (
                <div className="mt-2 rounded-xl bg-emerald-500/20 border border-emerald-400/60 px-3 py-1.5 text-xs font-bold text-emerald-200 flex items-center justify-between">
                  <span>{botJoinNotice}</span>
                  <button
                    type="button"
                    onClick={() => setBotJoinNotice('')}
                    className="text-emerald-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {showInviteDrawer && (
                <div className="mt-2.5 rounded-xl bg-slate-800/95 border border-emerald-400/50 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-emerald-300">
                      {isPrivateLobby
                        ? 'Invite online friends or bots directly to this Private Lobby:'
                        : 'Invite online friends or bots into this lobby (up to 4/4):'}
                    </div>
                    <button
                      onClick={() => setShowInviteDrawer(false)}
                      className="p-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-300 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Online Friends */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">Friends:</span>
                    {lobbyFriends.length === 0 ? (
                      <span className="text-xs text-slate-400">No friends currently online.</span>
                    ) : (
                      lobbyFriends.map(f => {
                        const alreadyHere = lobbyPlayers.some(p => p.username.toLowerCase() === f.username.toLowerCase());
                        return (
                          <button
                            key={f.username}
                            disabled={alreadyHere || lobbyPlayers.length >= 4}
                            onClick={() => {
                              sound.click();
                              setInvitedFriendMap(prev => ({ ...prev, [f.username]: true }));
                              socket?.emit('race:private_invite', {
                                targetUsername: f.username,
                                roomId: raceRoomId,
                              });
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                              alreadyHere
                                ? 'bg-slate-700 text-emerald-300 border border-emerald-500/40'
                                : invitedFriendMap[f.username]
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            }`}
                          >
                            <span>{f.username}</span>
                            <span>{alreadyHere ? '✓ In Lobby' : invitedFriendMap[f.username] ? '✓ Invited' : '+ Invite'}</span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Online Smart Bots (can invite multiple up to 4/4!) */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 mr-1">🤖 Online Bots:</span>
                    {lobbyBots.length === 0 ? (
                      <span className="text-xs text-slate-400">No bots available right now.</span>
                    ) : (
                      lobbyBots.map(b => {
                        const alreadyHere = lobbyPlayers.some(p => p.username.toLowerCase() === b.username.toLowerCase());
                        const isFull = lobbyPlayers.length >= 4;
                        return (
                          <button
                            key={b.id || b.username}
                            disabled={alreadyHere || isFull}
                            onClick={() => {
                              sound.click();
                              setInvitedFriendMap(prev => ({ ...prev, [b.username]: true }));
                              socket?.emit('race:private_invite', {
                                targetUsername: b.username,
                                roomId: raceRoomId,
                              });
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                              alreadyHere
                                ? 'bg-slate-700 text-sky-300 border border-sky-400/50'
                                : invitedFriendMap[b.username]
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                            }`}
                          >
                            <span>🤖 {b.username}</span>
                            <span>{alreadyHere ? '✓ In Lobby' : invitedFriendMap[b.username] ? 'Joining...' : isFull ? 'Full' : '+ Invite'}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {lobbyError && (
                <div className="mt-2.5 px-3 py-2 rounded-xl bg-red-500/20 border border-red-400 text-red-200 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{lobbyError}</span>
                </div>
              )}

              {/* 2-Column Body (stacks cleanly on mobile/portrait without overlapping) */}
              <div className="flex flex-col md:grid md:grid-cols-12 gap-3.5 mt-3 shrink-0">
                {/* LEFT COLUMN: 4 Runner Slots + Wager Panel + Start Buttons */}
                <div className="md:col-span-7 flex flex-col gap-3 shrink-0">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>
                      {lobbyPlayers.length < 2
                        ? 'Waiting for at least 2 runners (2–4 players) to start 3-Round Race...'
                        : '3-Round Match · Shared seed · Podium prizes: 100 / 50 / 25 / 0 Coins'}
                    </span>
                  </div>

                  {/* 4 Runner Slots */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[0, 1, 2, 3].map(slotIdx => {
                      const p = lobbyPlayers[slotIdx];
                      if (!p) {
                        return (
                          <div
                            key={`empty-${slotIdx}`}
                            className="flex items-center justify-center h-[58px] rounded-xl border-2 border-dashed border-slate-700/80 bg-slate-800/35 text-slate-500 text-xs font-bold"
                          >
                            Slot {slotIdx + 1} · Open
                          </div>
                        );
                      }
                      const isMe = p.id === socket?.id;
                      const isWagerHost = wagerState?.hostSocketId === p.id;
                      const inWager = wagerState?.participants.some(wp => wp.socketId === p.id);
                      return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between rounded-xl px-2.5 py-2 border ${
                            isMe
                              ? 'bg-sky-950/60 border-sky-400/70'
                              : 'bg-slate-800 border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-10 h-10 rounded-lg bg-sky-900/50 border border-slate-600 overflow-hidden flex items-center justify-center shrink-0">
                              <CharacterPreview
                                skinId={p.skin}
                                equipped={p.equipped}
                                width={40}
                                height={40}
                                scale={0.35}
                                animated={false}
                              />
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!canViewPlayerIds) return;
                                  sound.click();
                                  copyPlayerIdToClipboard(p.playerId, p.username, msg => {
                                    setCopyToast(msg);
                                    window.setTimeout(() => setCopyToast(''), 2200);
                                  });
                                }}
                                title={canViewPlayerIds ? 'Click to copy Player ID' : p.username}
                                className={`font-display font-bold text-sm truncate flex items-center gap-1 text-left ${
                                  canViewPlayerIds ? 'hover:underline cursor-pointer' : 'cursor-default'
                                }`}
                              >
                                <StaffRankBadge rank={p.rank} compact />
                                <span className="truncate">{p.username}</span>
                                {isMe && <span className="text-[10px] text-sky-300">(You)</span>}
                              </button>
                              <div className="flex items-center gap-1 text-[10px] flex-wrap mt-0.5">
                                {(() => {
                                  const tb = getTitleBadgeDef(p.equippedTitle || (isMe ? user.equippedTitle : undefined));
                                  return (
                                    <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded border text-[9px] font-extrabold ${tb.badgeClass}`}>
                                      <span>{tb.emoji}</span>
                                      <span>{tb.label}</span>
                                    </span>
                                  );
                                })()}
                                {isWagerHost && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-500/25 text-amber-300 font-bold">
                                    WAGER HOST
                                  </span>
                                )}
                                {!isWagerHost && inWager && (
                                  <span className="px-1.5 py-0.2 rounded bg-purple-500/25 text-purple-300 font-bold">
                                    WAGERED
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                              p.ready ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                            }`}
                          >
                            {p.ready ? 'READY' : 'WAITING'}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* WAGER GAME PANEL */}
                  <div className="rounded-xl bg-gradient-to-br from-slate-800/95 to-slate-900 border-2 border-amber-500/50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Swords className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="font-display font-bold text-sm text-amber-300 leading-tight">
                          Wager Game (Winner Takes All)
                        </span>
                      </div>
                      {!wagerState ? (
                        <button
                          onClick={() => {
                            setWagerGold(50);
                            setWagerBlue(0);
                            setWagerItems([]);
                            setShowWagerModal(true);
                          }}
                          className="arcade-btn shrink-0 whitespace-nowrap px-3 py-1.5 rounded-lg bg-gradient-to-b from-amber-400 to-amber-500 border-2 border-slate-950 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                        >
                          + Wager Game
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          {wagerState.hostSocketId !== socket?.id && (
                            <button
                              onClick={() => {
                                const mine = wagerState.participants.find(wp => wp.socketId === socket?.id);
                                setWagerGold(mine?.gold ?? 50);
                                setWagerBlue(mine?.blue ?? 0);
                                setWagerItems(mine?.items ?? []);
                                setShowWagerModal(true);
                              }}
                              className="arcade-btn px-2.5 py-1 rounded-lg bg-emerald-500 border border-slate-950 text-slate-950 font-display text-xs font-extrabold cursor-pointer"
                            >
                              {wagerState.participants.some(wp => wp.socketId === socket?.id)
                                ? 'Edit Stake'
                                : 'Join Wager'}
                            </button>
                          )}
                          {wagerState.participants.some(wp => wp.socketId === socket?.id) && (
                            <button
                              onClick={() => socket?.emit('race:wager_cancel')}
                              className="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/35 border border-red-400/60 text-red-200 text-xs font-bold cursor-pointer"
                            >
                              {wagerState.hostSocketId === socket?.id ? 'Cancel Wager' : 'Leave Wager'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {!wagerState ? (
                      <p className="text-[11px] text-slate-400">
                        Host a real server wager! Bet Gold, Blue Gems, or up to 6 Inventory Items — 1st place wins the entire pot.
                      </p>
                    ) : (
                      <div className="space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/60 rounded-lg px-2.5 py-1.5 border border-slate-700">
                          <span className="text-slate-300">
                            Host: <strong className="text-amber-300">{wagerState.hostUsername}</strong>
                          </span>
                          <span className="font-num font-bold text-amber-300">
                            Pot: {wagerState.participants.reduce((s, p) => s + p.gold, 0)}🪙 ·{' '}
                            {wagerState.participants.reduce((s, p) => s + p.blue, 0)}💎 ·{' '}
                            {wagerState.participants.reduce((s, p) => s + p.items.length, 0)} items
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {wagerState.participants.map(wp => (
                            <span
                              key={wp.socketId}
                              className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-600 text-[11px] font-num"
                            >
                              {wp.username}: {wp.gold}🪙 {wp.blue}💎 {wp.items.length}📦
                            </span>
                          ))}
                        </div>
                        {wagerState.participants.length < 2 && (
                          <div className="text-[11px] text-amber-300 font-bold">
                            ⏳ Waiting for at least 1 more player to join the Wager before starting!
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Start / Ready Controls */}
                  <div className="flex gap-2.5 mt-auto">
                    <button
                      disabled={lobbyPlayers.length < 2}
                      onClick={() => {
                        const next = !isReady;
                        setIsReady(next);
                        socket?.emit('race:ready', next);
                      }}
                      className={`arcade-btn flex-1 py-2.5 rounded-xl border-2 border-slate-950 font-display text-base sm:text-lg font-bold cursor-pointer disabled:opacity-45 ${
                        isReady ? 'bg-amber-400 text-slate-950' : 'bg-emerald-500 text-white'
                      }`}
                    >
                      {isReady ? 'Cancel Ready' : 'Ready Up'}
                    </button>
                    <button
                      disabled={lobbyPlayers.length < 2 || Boolean(wagerState && wagerState.participants.length < 2)}
                      onClick={() => socket?.emit('race:start_now')}
                      className="arcade-btn flex-1 py-2.5 rounded-xl border-2 border-slate-950 bg-sky-500 disabled:opacity-45 text-white font-display text-base sm:text-lg font-bold cursor-pointer"
                    >
                      {lobbyPlayers.length < 2 ? 'Need 2+ Runners' : 'Start 3-Round Race'}
                    </button>
                  </div>
                </div>

                {/* RIGHT COLUMN: LIVE LOBBY CHATROOM */}
                <div className="md:col-span-5 flex flex-col rounded-xl bg-slate-950/75 border-2 border-slate-700/90 overflow-hidden min-h-[220px] max-h-[340px] shrink-0">
                  <div className="px-3 py-2 bg-slate-800/90 border-b border-slate-700 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MessageCircle className="w-4 h-4 text-sky-400" />
                      <span className="font-display font-bold text-sm">Lobby Chatroom</span>
                    </div>
                    {copyToast && (
                      <span className="text-[10px] font-bold text-emerald-300 truncate">{copyToast}</span>
                    )}
                  </div>

                  <div ref={chatBoxRef} className="flex-1 overflow-y-auto game-scroll p-2.5 space-y-1.5 text-xs">
                    {lobbyChat.length === 0 ? (
                      <div className="text-slate-500 italic text-center py-6">
                        Chat with runners in this lobby or coordinate a Wager Match!
                      </div>
                    ) : (
                      lobbyChat.map(m => (
                        <div
                          key={m.id}
                          className={`rounded-lg px-2.5 py-1.5 break-words ${
                            m.isSystem
                              ? 'bg-amber-500/15 border border-amber-500/35 text-amber-200 font-bold'
                              : m.username === user.username
                                ? 'bg-sky-600/25 border border-sky-500/35 text-slate-100'
                                : 'bg-slate-800/80 border border-slate-700/80 text-slate-200'
                          }`}
                        >
                          {!m.isSystem && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!canViewPlayerIds) return;
                                sound.click();
                                copyPlayerIdToClipboard(m.playerId, m.username, msg => {
                                  setCopyToast(msg);
                                  window.setTimeout(() => setCopyToast(''), 2200);
                                });
                              }}
                              title={canViewPlayerIds ? 'Click to copy Player ID' : m.username}
                              className={`inline-flex items-center gap-1 font-bold text-sky-300 mr-1.5 ${
                                canViewPlayerIds ? 'hover:underline cursor-pointer' : 'cursor-default'
                              }`}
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
                      const clean = chatInput.trim();
                      if (!clean || !socket) return;
                      socket.emit('race:chat', { text: clean });
                      setChatInput('');
                    }}
                    className="p-2 bg-slate-900 border-t border-slate-700 flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={e => setChatInput(e.target.value)}
                      maxLength={140}
                      placeholder="Say something in lobby..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* WAGER STAKE PICKER MODAL */}
          {showWagerModal && (
            <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4">
              <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto game-scroll rounded-2xl bg-slate-900 border-[3px] border-amber-400 p-4 text-white shadow-2xl">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Coins className="w-5 h-5 text-amber-400" />
                    <h3 className="font-display text-lg font-bold">
                      {!wagerState ? 'Host Wager Game' : 'Join Wager Game'}
                    </h3>
                  </div>
                  <button
                    onClick={() => setShowWagerModal(false)}
                    className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div>
                    <label className="block text-[11px] font-bold text-amber-300 mb-1">
                      Gold Coins (You have {user.gold})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={user.gold}
                      value={wagerGold}
                      onChange={e => setWagerGold(Math.max(0, Math.min(user.gold, Math.floor(Number(e.target.value) || 0))))}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-600 font-num text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-sky-300 mb-1">
                      Blue Coins (You have {user.blue})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={user.blue}
                      value={wagerBlue}
                      onChange={e => setWagerBlue(Math.max(0, Math.min(user.blue, Math.floor(Number(e.target.value) || 0))))}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-600 font-num text-sm"
                    />
                  </div>
                </div>

                <div className="mb-3">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-300 mb-1.5">
                    <span>Stake Inventory Items (Max 6, Multi-Copy Supported)</span>
                    <span className="text-amber-300">{wagerItems.length} / 6 selected</span>
                  </div>
                  <div className="max-h-44 overflow-y-auto game-scroll grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1.5 bg-slate-950/60 rounded-xl border border-slate-800">
                    {getUserOwnedTradeableItems(user).length === 0 ? (
                      <div className="col-span-full text-center text-xs text-slate-500 py-4">
                        No extra tradeable items in inventory — wager Coins!
                      </div>
                    ) : (
                      getUserOwnedTradeableItems(user).map(it => {
                        const rawCnt = getItemCount(user, it.kind, it.id);
                        const avail =
                          (it.kind === 'skin' && user.ownedSkins.length <= 1) || (it.kind === 'bg' && it.id === 'default')
                            ? Math.max(0, rawCnt - 1)
                            : rawCnt;
                        if (avail <= 0) return null;
                        const qty = wagerItems.filter(x => x.kind === it.kind && x.id === it.id).length;
                        return (
                          <div
                            key={`${it.kind}:${it.id}`}
                            className={`p-1.5 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-2 ${
                              qty > 0
                                ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                                : 'bg-slate-800/80 border-slate-700 text-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <ItemVisualTile item={it} size="sm" />
                              <div className="min-w-0">
                                <div className="truncate font-bold">{it.name}</div>
                                <div className="text-[10px] font-num text-slate-400">Avail: ×{avail}</div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={qty <= 0}
                                onClick={() => {
                                  const idx = wagerItems.findIndex(x => x.kind === it.kind && x.id === it.id);
                                  if (idx >= 0) {
                                    setWagerItems(prev => [...prev.slice(0, idx), ...prev.slice(idx + 1)]);
                                  }
                                }}
                                className="w-5 h-5 rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-num w-4 text-center font-bold text-amber-300">{qty}</span>
                              <button
                                type="button"
                                disabled={qty >= avail || wagerItems.length >= 6}
                                onClick={() => {
                                  if (qty < avail && wagerItems.length < 6) {
                                    setWagerItems(prev => [...prev, it]);
                                  }
                                }}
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
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => setShowWagerModal(false)}
                    className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      const event = !wagerState ? 'race:wager_host' : 'race:wager_join';
                      socket?.emit(event, {
                        gold: wagerGold,
                        blue: wagerBlue,
                        items: wagerItems,
                      });
                      setShowWagerModal(false);
                    }}
                    className="arcade-btn flex-1 py-2 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 border-2 border-slate-950 text-slate-950 font-display text-sm font-extrabold cursor-pointer"
                  >
                    {!wagerState ? 'Lock Host Stake & Open Wager' : 'Lock Stake & Join Wager'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3-ROUND CHAMPIONSHIP POINTS MODAL */}
      {showPointsModal && (
        <div className="absolute inset-0 z-40 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-lg rounded-3xl bg-slate-900/95 border-2 border-amber-400/60 p-5 text-white shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Trophy className="w-6 h-6 text-amber-400" />
                <h3 className="font-display text-xl font-bold text-amber-300">
                  3-Round Championship Rules &amp; Points
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPointsModal(false)}
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Every multiplayer running lobby is played across <strong>3 consecutive rounds</strong>.
              After each round, runners earn Championship Points based on their finish placement.
              The runner with the highest <strong>Total Points</strong> across all 3 rounds wins 1st place
              and claims the podium gold &amp; the full Wager Pot!
            </p>

            <div className="rounded-2xl bg-black/40 border border-white/10 p-3">
              <div className="text-[11px] font-bold text-amber-300 uppercase tracking-wider mb-2">
                Placement Points Scale (Per Round)
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs">
                <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/50">
                  <div className="font-extrabold text-amber-300">1st 🥇</div>
                  <div className="font-num font-black text-white text-base">10 pts</div>
                </div>
                <div className="p-2 rounded-xl bg-slate-400/20 border border-slate-300/50">
                  <div className="font-extrabold text-slate-200">2nd 🥈</div>
                  <div className="font-num font-black text-white text-base">6 pts</div>
                </div>
                <div className="p-2 rounded-xl bg-amber-700/20 border border-amber-600/50">
                  <div className="font-extrabold text-amber-500">3rd 🥉</div>
                  <div className="font-num font-black text-white text-base">4 pts</div>
                </div>
                <div className="p-2 rounded-xl bg-slate-800 border border-slate-700">
                  <div className="font-extrabold text-slate-400">4th</div>
                  <div className="font-num font-black text-white text-base">3 pts</div>
                </div>
                <div className="p-2 rounded-xl bg-slate-800 border border-slate-700">
                  <div className="font-extrabold text-slate-400">5th</div>
                  <div className="font-num font-black text-white text-base">2 pts</div>
                </div>
                <div className="p-2 rounded-xl bg-slate-800 border border-slate-700">
                  <div className="font-extrabold text-slate-400">6th</div>
                  <div className="font-num font-black text-white text-base">1 pt</div>
                </div>
              </div>
            </div>

            {lobbyPlayers.length > 0 && (
              <div className="rounded-2xl bg-black/40 border border-white/10 p-3 space-y-2">
                <div className="text-[11px] font-bold text-sky-300 uppercase tracking-wider">
                  Current Match Runners ({lobbyPlayers.length})
                </div>
                <div className="space-y-1.5 text-xs">
                  {lobbyPlayers.map((p, idx) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-num text-amber-300 font-bold">#{idx + 1}</span>
                        <span className="font-bold">{p.username}</span>
                        {p.isHost && (
                          <span className="text-[9px] px-1 rounded bg-emerald-500/20 text-emerald-300">HOST</span>
                        )}
                      </div>
                      <div className="font-num text-slate-400 text-xs">
                        {p.totalPoints !== undefined ? (
                          <span className="font-bold text-amber-300">{p.totalPoints} pts</span>
                        ) : (
                          <span>Ready for Round {currentRound}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowPointsModal(false)}
              className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-extrabold text-sm cursor-pointer shadow-lg"
            >
              Got It
            </button>
          </div>
        </div>
      )}

      {/* INTER-ROUND COUNTDOWN UI */}
      {phase === 'intermission' && intermissionInfo && (
        <div className="absolute inset-0 z-30 bg-slate-950/75 backdrop-blur-md overflow-y-auto game-scroll flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-slate-900/95 border border-sky-400/50 p-5 text-white shadow-2xl text-center space-y-4">
            <div>
              <div className="inline-block px-3 py-1 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-300 font-display text-xs font-bold mb-1">
                ROUND {intermissionInfo.finishedRound} OF {intermissionInfo.maxRounds} COMPLETE
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-outline-sm">
                Round {intermissionInfo.nextRound} starts in...
              </h2>
              <div className="font-display text-6xl font-black text-amber-300 text-outline mt-1">
                {intermissionSec}
              </div>
            </div>

            <div className="bg-slate-950/75 rounded-2xl border border-white/10 p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                <span>Cumulative 3-Round Championship Standings</span>
                <span className="text-amber-300 font-bold">1st: 10p · 2nd: 6p · 3rd: 4p</span>
              </div>
              {intermissionInfo.standings.map(s => (
                <div
                  key={s.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
                    s.id === socket?.id
                      ? 'bg-sky-500/20 border-sky-400/50 text-white'
                      : 'bg-slate-900 border-white/10 text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-num font-extrabold text-amber-300">#{s.rank}</span>
                    <span className="font-display font-bold truncate">{s.username}</span>
                    {s.lastRoundPlacement !== undefined && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 font-bold">
                        R{intermissionInfo.finishedRound}: #{s.lastRoundPlacement} (+{s.lastRoundPoints ?? 0}p)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 font-num shrink-0">
                    <span className="text-slate-400 text-[11px]">
                      {s.score}m
                    </span>
                    <span className="font-black text-amber-300 text-sm px-2 py-0.5 rounded-lg bg-black/40 border border-amber-400/30">
                      {s.totalPoints ?? 0} PTS
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 10-SECOND POST-GAME PODIUM & LEADERBOARD UI */}
      {phase === 'podium' && raceResult && (() => {
        const first = raceResult.standings[0];
        const second = raceResult.standings[1];
        const third = raceResult.standings[2];
        const fourth = raceResult.standings[3];
        const podiumOrder = [
          second ? { entry: second, heightClass: 'h-24', medal: '🥈', bg: 'from-slate-300 to-slate-500', text: 'text-slate-950' } : null,
          first ? { entry: first, heightClass: 'h-32', medal: '🥇', bg: 'from-amber-300 to-yellow-500', text: 'text-slate-950' } : null,
          third ? { entry: third, heightClass: 'h-18', medal: '🥉', bg: 'from-amber-600 to-orange-800', text: 'text-white' } : null,
        ].filter(Boolean) as Array<{
          entry: RaceStanding;
          heightClass: string;
          medal: string;
          bg: string;
          text: string;
        }>;

        return (
          <div className="absolute inset-0 z-30 bg-slate-950/80 backdrop-blur-md overflow-y-auto game-scroll flex items-center justify-center p-3 sm:p-5">
            <div className="w-full max-w-2xl rounded-3xl bg-gradient-to-b from-slate-900 to-slate-950 border border-amber-400/50 p-4 sm:p-6 text-white shadow-2xl space-y-4 my-auto">
              <div className="text-center">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/60 text-amber-300 font-display text-xs font-bold mb-1">
                  <Trophy className="w-4 h-4" /> {raceResult.maxRounds || 3}-ROUND RACE COMPLETE
                </div>
                <h2 className="font-display text-3xl sm:text-4xl font-black text-amber-300 text-outline">
                  🏆 {raceResult.winnerName} Wins!
                </h2>
                <div className="mt-2.5 max-w-md mx-auto">
                  {(() => {
                    const safeWinnerName = raceResult.winnerName || first?.username || 'Winner';
                    const winnerLobby = lobbyPlayers.find(
                      lp => lp.username.toLowerCase() === safeWinnerName.toLowerCase(),
                    );
                    const winAnimId =
                      winnerLobby?.victoryAnim ||
                      (safeWinnerName.toLowerCase() === user.username.toLowerCase() ? user.victoryAnim : undefined);
                    return (
                      <VictoryBurstBanner
                        animId={winAnimId}
                        winnerName={safeWinnerName}
                        compact
                      />
                    );
                  })()}
                </div>
                {raceResult.wagerWinnerName && (
                  <div className="mt-2 inline-block px-3.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400 text-emerald-200 text-xs font-bold">
                    🎲 Wager Pot Winner: <strong>{raceResult.wagerWinnerName}</strong> (+{raceResult.wagerPotGold || 0}🪙{' '}
                    +{raceResult.wagerPotBlue || 0}💎 +{raceResult.wagerPotItems || 0} items)
                  </div>
                )}
              </div>

              {/* Visual Podium Pedestals */}
              <div className="grid grid-cols-3 gap-2 sm:gap-4 items-end pt-2 px-2">
                {podiumOrder.map(({ entry, heightClass, medal, bg, text }) => (
                  <div key={entry.id} className="flex flex-col items-center text-center">
                    <CharacterPreview
                      skinId={entry.skin || 'stick_white'}
                      equipped={
                        entry.equipped || {
                          head: 'none',
                          eyes: 'none',
                          mouth: 'none',
                          neck: 'none',
                          hands: 'none',
                          shoes: 'none',
                          wings: 'none',
                        }
                      }
                      dogId={entry.dog}
                      width={78}
                      height={78}
                      scale={0.62}
                      animated={entry.rank === 1}
                    />
                    <div className="font-display text-xs sm:text-sm font-bold text-white truncate max-w-full mt-0.5">
                      {entry.username}
                    </div>
                    <div className="font-num text-[11px] text-amber-300 font-bold mb-1">
                      {entry.score}m · +{entry.prizeGold ?? 0}🪙
                    </div>
                    <div
                      className={`w-full ${heightClass} rounded-t-2xl bg-gradient-to-b ${bg} ${text} border-2 border-slate-950 flex flex-col items-center justify-center shadow-lg`}
                    >
                      <span className="text-2xl">{medal}</span>
                      <span className="font-display text-xs font-black">#{entry.rank}</span>
                    </div>
                  </div>
                ))}
              </div>

              {fourth && (
                <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-800/70 border border-slate-700 text-xs text-slate-300">
                  <span>#4 {fourth.username}</span>
                  <span className="font-num">{fourth.score}m · +0🪙</span>
                </div>
              )}

              {/* 3-Round Score Breakdown */}
              <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <span>Final 3-Round Championship Leaderboard</span>
                  <span className="text-amber-300 font-bold">Decided by Total Points</span>
                </div>
                {raceResult.standings.map(s => (
                  <div
                    key={s.id}
                    className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg ${
                      s.id === socket?.id ? 'bg-sky-500/20 border border-sky-400/50' : 'bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold">
                      <span className="font-num text-amber-300">#{s.rank}</span>
                      <span>{s.username}</span>
                      <span className="font-black text-amber-300 text-xs px-2 py-0.5 rounded bg-black/50 border border-amber-400/40">
                        {s.totalPoints ?? 0} PTS
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-num text-[11px]">
                      {(s.roundScores || []).map((rs, idx) => (
                        <span key={idx} className="text-slate-400">
                          R{idx + 1}: {s.roundPoints?.[idx] ?? 0}p ({rs}m)
                        </span>
                      ))}
                      <span className="text-white font-bold">{s.score}m total</span>
                      <span className="text-amber-300 font-extrabold">+{s.prizeGold ?? 0}🪙</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Podium Return Countdown + Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="font-display text-xs sm:text-sm font-bold text-sky-300">
                  Returning to lobby in <span className="font-num text-amber-300">{podiumSec}s</span>...
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(finishingVideo || recordedReplay) && (
                    <button
                      type="button"
                      disabled={finishingVideo}
                      onClick={() => {
                        if (recordedReplay) {
                          sound.click();
                          setShowReplayModal(true);
                        }
                      }}
                      className="arcade-btn px-3.5 py-2 rounded-xl bg-gradient-to-b from-rose-500 to-pink-600 border-2 border-slate-950 text-white font-display text-xs sm:text-sm font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-70"
                    >
                      <Film className="w-4 h-4" />
                      <span>{finishingVideo ? 'Finalizing Video...' : 'Watch & Share Replay'}</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      if (podiumTimerRef.current) {
                        clearInterval(podiumTimerRef.current);
                        podiumTimerRef.current = null;
                      }
                      setRaceResult(null);
                      setIsReady(false);
                      gRef.current.phase = 'lobby';
                      setPhase('lobby');
                    }}
                    className="arcade-btn px-4 py-2 rounded-xl bg-emerald-500 border-2 border-slate-950 text-slate-950 font-display text-xs sm:text-sm font-extrabold cursor-pointer"
                  >
                    Return to Lobby
                  </button>
                  <button
                    onClick={onExit}
                    className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    Menu
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ACTIVE CHALLENGE TARGET HUD */}
      {activeChallenge && mode === 'single' && phase === 'playing' && (() => {
        const currentVal = activeChallenge.targetType === 'boxjumps' ? hud.boxjumps : hud.score;
        const pct = Math.min(100, Math.round((currentVal / Math.max(1, activeChallenge.targetValue)) * 100));
        const beating = currentVal >= activeChallenge.targetValue;
        return (
          <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20 w-[min(90vw,310px)] rounded-2xl border border-amber-400/70 bg-slate-950/80 px-3 py-1.5 backdrop-blur-sm text-white shadow-lg">
            <div className="flex items-center justify-between text-[11px] font-black">
              <span className="text-amber-300 truncate">
                ⚔️ vs {activeChallenge.creatorUsername} ({activeChallenge.itemName})
              </span>
              <span className={beating ? 'text-emerald-300' : 'text-sky-200'}>
                {currentVal}/{activeChallenge.targetValue}
              </span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-all duration-150 ${
                  beating ? 'bg-emerald-400' : 'bg-gradient-to-r from-amber-400 to-orange-400'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })()}

      {/* YOU FAILED / RACE VICTORY OVERLAY */}
      {phase === 'failed' && (() => {
        const isRaceWinner =
          mode === 'multi' && Boolean(raceResult && !raceResult.soloPractice && raceResult.winnerId === socket?.id);
        return (
        <div className="absolute inset-0 z-30 bg-slate-950/45 backdrop-blur-[2px] overflow-y-auto game-scroll flex flex-col items-center justify-center p-3 sm:p-4">
          <div className="my-auto flex flex-col items-center">
            <h2
              className={`font-display text-4xl sm:text-6xl font-bold text-outline-lg tracking-wide mb-2 sm:mb-3 ${
                isRaceWinner ? 'text-emerald-400' : 'text-[#ef4444]'
              }`}
            >
              {isRaceWinner ? '🏆 YOU WIN!' : 'YOU FAILED'}
            </h2>

          <div className="space-y-0.5 text-center font-display text-lg sm:text-xl font-bold text-white text-outline-sm mb-4">
            <div>
              Score: <span className="font-num text-white">{failStats.score} m</span>
            </div>
            <div>
              Coins: <span className="font-num text-amber-300">{failStats.gold + failStats.blue}</span>
            </div>
            <div>
              Jumps: <span className="font-num">{failStats.jumps}</span>
            </div>
            <div>
              Best: <span className="font-num text-lime-400">{Math.max(user.best, failStats.score)}</span>
            </div>
            <div className="text-amber-300 font-num pt-1">
              +{failStats.gold} 🪙 {failStats.blue > 0 ? ` · +${failStats.blue} 💎` : ''}
            </div>
            <div className="text-lime-400 font-num text-base">+{failStats.gainedXp} XP</div>
          </div>

          {failStats.unlocked.length > 0 && (
            <div className="mb-3 px-4 py-1.5 rounded-xl bg-amber-400 border-2 border-slate-900 text-slate-950 font-display text-sm font-bold shadow">
              🏆 Unlocked: {failStats.unlocked.join(', ')}
            </div>
          )}

          {raceResult && (
            <div className="mb-3 px-4 py-2.5 rounded-xl bg-slate-900/95 border-2 border-sky-400 text-white text-xs min-w-[260px]">
              {raceResult.soloPractice ? (
                <div className="font-display text-sm font-bold text-sky-300 mb-1 flex items-center gap-1.5">
                  <span>🏃 Solo Practice Run (No MP Podium Prize)</span>
                </div>
              ) : (
                <div className="font-display text-sm font-bold text-amber-300 mb-1.5 flex items-center gap-1.5">
                  <Trophy className="w-4 h-4" />
                  <span>Winner: {raceResult.winnerName}</span>
                </div>
              )}

              {raceResult.wagerWinnerName && (
                <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400 text-amber-200 font-bold">
                  🏆 {raceResult.wagerWinnerName} won Wager Pot: {raceResult.wagerPotGold || 0}🪙{' '}
                  {raceResult.wagerPotBlue || 0}💎 {raceResult.wagerPotItems || 0} items!
                </div>
              )}

              <div className="space-y-1">
                {raceResult.standings.map(s => (
                  <div key={s.id} className="flex items-center justify-between gap-6 font-num">
                    <span>
                      #{s.rank} {s.username}
                    </span>
                    <div className="flex items-center gap-2">
                      <span>{s.score} m</span>
                      {!raceResult.soloPractice && (
                        <span className={s.prizeGold ? 'text-amber-300 font-bold' : 'text-slate-500'}>
                          +{s.prizeGold || 0}🪙
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {!failStats.usedSecondChance && !isRaceWinner && (
              <button
                onClick={handleSecondChance}
                disabled={user.blue < 1 || secondChanceBusy}
                className="arcade-btn px-4 py-2.5 rounded-xl bg-gradient-to-b from-white to-slate-200 border-[3px] border-slate-900 text-slate-900 font-display text-base font-bold flex items-center gap-2 shadow-lg cursor-pointer disabled:opacity-50"
              >
                <span className="w-4 h-4 rounded-full bg-sky-500 border border-slate-900 inline-block" />
                <span>{secondChanceBusy ? 'Reviving...' : 'Second Chance (1)'}</span>
              </button>
            )}

            {(finishingVideo || recordedReplay) && (
              <button
                type="button"
                disabled={finishingVideo}
                onClick={() => {
                  if (recordedReplay) {
                    sound.click();
                    setShowReplayModal(true);
                  }
                }}
                className="arcade-btn px-4 py-2.5 rounded-xl bg-gradient-to-b from-rose-500 to-pink-600 border-[3px] border-slate-900 text-white font-display text-base font-bold flex items-center gap-2 shadow-lg cursor-pointer disabled:opacity-70"
              >
                <Film className="w-4 h-4" />
                <span>{finishingVideo ? 'Finalizing...' : 'Watch & Share'}</span>
              </button>
            )}

            {mode === 'single' && onOpenChallengeModal && !activeChallenge && !verifyMode && (
              <button
                type="button"
                onClick={() => {
                  sound.click();
                  onOpenChallengeModal({
                    score: failStats.score,
                    boxjumps: failStats.boxjumps,
                  });
                }}
                className="arcade-btn px-4 py-2.5 rounded-xl bg-gradient-to-b from-amber-300 to-orange-500 border-[3px] border-slate-900 text-slate-950 font-display text-base font-bold flex items-center gap-2 shadow-lg cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                <span>Challenge a Player</span>
              </button>
            )}

            <button
              onClick={() => {
                if (mode === 'multi') {
                  setRaceResult(null);
                  gRef.current.phase = 'lobby';
                  setPhase('lobby');
                } else {
                  beginCountdown(Math.floor(Math.random() * 999999));
                }
              }}
              className="arcade-btn px-6 py-2.5 rounded-xl bg-gradient-to-b from-[#4ade80] to-[#16a34a] border-[3px] border-slate-900 text-white font-display text-base font-bold flex items-center gap-2 shadow-lg cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{mode === 'multi' ? 'Back to Lobby' : 'Play Again'}</span>
            </button>

            <button
              onClick={onExit}
              className="arcade-btn px-5 py-2.5 rounded-xl bg-gradient-to-b from-slate-200 to-slate-300 border-[3px] border-slate-900 text-slate-900 font-display text-base font-bold shadow-lg cursor-pointer"
            >
              {verifyMode ? 'Back to Editor' : customLevel ? 'Level Browser' : 'Menu'}
            </button>
          </div>

            <p className="mt-2.5 text-xs font-bold text-white/90 text-outline-sm">
              Space / Enter to play again · Esc for menu
            </p>
          </div>
        </div>
        );
      })()}

      {/* CUSTOM LEVEL COMPLETED / VERIFIED OVERLAY */}
      {phase === 'completed' && (
        <div className="absolute inset-0 z-30 bg-slate-950/55 backdrop-blur-sm overflow-y-auto game-scroll flex flex-col items-center justify-center p-3 sm:p-4">
          <div className="my-auto flex flex-col items-center">
            <h2 className="font-display text-4xl sm:text-6xl font-bold text-emerald-400 text-outline-lg tracking-wide mb-2">
              LEVEL COMPLETE!
            </h2>
          {customLevel && (
            <div className="text-base font-display font-bold text-amber-300 text-outline-sm mb-3">
              {customLevel.name} · {customLevel.lengthMeters}m
            </div>
          )}

          {verifyMode && (
            <div className="mb-4 px-5 py-2.5 rounded-2xl bg-emerald-500/20 border-2 border-emerald-400 text-emerald-200 font-display text-base font-bold text-center shadow-lg">
              {verifiedDone
                ? '✓ Level Verified! Publish is now unlocked in your Level Editor.'
                : 'Verifying completion...'}
            </div>
          )}

          <div className="space-y-0.5 text-center font-display text-lg font-bold text-white text-outline-sm mb-5">
            <div>
              Distance: <span className="font-num text-white">{failStats.score} m</span>
            </div>
            {failStats.clearTimeMs > 0 && (
              <div>
                Clear Time: <span className="font-num text-cyan-300">{(failStats.clearTimeMs / 1000).toFixed(2)}s</span>
              </div>
            )}
            <div>
              Coins Reward: <span className="font-num text-amber-300">+{failStats.gold} 🪙</span>
            </div>
            <div className="text-lime-400 font-num text-base">+{failStats.gainedXp} XP</div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {!verifyMode && (
              <button
                onClick={() => beginCountdown(Math.floor(Math.random() * 999999))}
                className="arcade-btn px-6 py-2.5 rounded-xl bg-gradient-to-b from-[#4ade80] to-[#16a34a] border-[3px] border-slate-900 text-white font-display text-base font-bold flex items-center gap-2 shadow-lg cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>
            )}

            {(finishingVideo || recordedReplay) && (
              <button
                type="button"
                disabled={finishingVideo}
                onClick={() => {
                  if (recordedReplay) {
                    sound.click();
                    setShowReplayModal(true);
                  }
                }}
                className="arcade-btn px-5 py-2.5 rounded-xl bg-gradient-to-b from-rose-500 to-pink-600 border-[3px] border-slate-900 text-white font-display text-base font-bold flex items-center gap-2 shadow-lg cursor-pointer disabled:opacity-70"
              >
                <Film className="w-4 h-4" />
                <span>{finishingVideo ? 'Finalizing...' : 'Watch & Share'}</span>
              </button>
            )}

            <button
              onClick={onExit}
              className="arcade-btn px-6 py-2.5 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 border-[3px] border-slate-900 text-slate-950 font-display text-base font-bold shadow-lg cursor-pointer"
            >
              {verifyMode ? 'Back to Editor & Publish' : 'Back'}
            </button>
          </div>
          </div>
        </div>
      )}

      {showReplayModal && recordedReplay && (
        <ReplayShareModal
          replay={recordedReplay}
          convertingMp4={convertingMp4}
          mp4Error={mp4ConvertError}
          token={token}
          onReplayUpdated={updated => {
            setMp4ConvertError('');
            setRecordedReplay(updated);
          }}
          onClose={() => setShowReplayModal(false)}
        />
      )}
    </div>
  );
}

// ---------- GAMEPLAY OBJECT DRAWING HELPERS (matching Screenshot 4 & 5) ----------

function drawGlassBlock(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.fillStyle = 'rgba(125, 211, 252, 0.55)';
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 2.5;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 8, y + h - 10);
  ctx.lineTo(x + w - 10, y + 8);
  ctx.moveTo(x + 14, y + h - 8);
  ctx.lineTo(x + w - 8, y + 18);
  ctx.stroke();
  ctx.restore();
}

function drawWoodenCrate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.fillStyle = '#c58442';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2.5;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);

  // Inner recessed panel
  ctx.fillStyle = '#a4682c';
  ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
  ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);

  // Diagonal X brace
  ctx.strokeStyle = '#c58442';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x + 8, y + 8);
  ctx.lineTo(x + w - 8, y + h - 8);
  ctx.moveTo(x + w - 8, y + 8);
  ctx.lineTo(x + 8, y + h - 8);
  ctx.stroke();

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
  ctx.restore();
}

function drawWoodenBridge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  clearance: number,
) {
  ctx.save();
  // Support stilts
  ctx.fillStyle = '#64748b';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.fillRect(x + 12, y + h, 10, clearance);
  ctx.strokeRect(x + 12, y + h, 10, clearance);
  ctx.fillRect(x + w - 22, y + h, 10, clearance);
  ctx.strokeRect(x + w - 22, y + h, 10, clearance);

  // Wooden deck planks
  ctx.fillStyle = '#b47135';
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = '#d4904d';
  ctx.fillRect(x + 3, y + 3, w - 6, 6);
  ctx.restore();
}

function drawSawblade(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  const teeth = 12;
  ctx.fillStyle = '#94a3b8';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i * Math.PI) / teeth;
    const rad = i % 2 === 0 ? r + 6 : r - 4;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSpringPad(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  w: number,
  h: number,
  bounced: boolean,
) {
  ctx.save();
  const topH = bounced ? h + 8 : h;
  // Zigzag coil
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x + 12, groundY);
  ctx.lineTo(x + w - 12, groundY - topH * 0.4);
  ctx.lineTo(x + 12, groundY - topH * 0.75);
  ctx.stroke();

  // Red top bounce pad
  ctx.fillStyle = '#ef4444';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, groundY - topH, w, 10, 4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawOverheadBarrier(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  tick: number,
) {
  ctx.save();
  // Overhead support struts & hazard warning bar
  const pulse = 0.72 + Math.sin(tick * 0.25) * 0.28;
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();

  // Emitter side caps
  ctx.fillStyle = '#334155';
  ctx.fillRect(x + 4, y + 4, 10, h - 8);
  ctx.fillRect(x + w - 14, y + 4, 10, h - 8);

  // Glowing crimson laser beams across the bar
  ctx.strokeStyle = `rgba(244, 63, 94, ${pulse})`;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x + 14, y + h * 0.35);
  ctx.lineTo(x + w - 14, y + h * 0.35);
  ctx.moveTo(x + 14, y + h * 0.72);
  ctx.lineTo(x + w - 14, y + h * 0.72);
  ctx.stroke();

  // Downward arrow / SLIDE hint label
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 10px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('▼ SLIDE ▼', x + w / 2, y - 6);
  ctx.restore();
}

function drawCoin(ctx: CanvasRenderingContext2D, x: number, y: number, isBlue: boolean, tick: number) {
  ctx.save();
  ctx.translate(x, y);

  // Subtle shimmering ambient glow halo on track
  const pulse = 0.78 + 0.22 * Math.sin(tick * 0.14 + x * 0.05);
  const haloR = (isBlue ? 24 : 21) * pulse;
  const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, haloR);
  halo.addColorStop(0, isBlue ? 'rgba(56, 189, 248, 0.55)' : 'rgba(250, 204, 21, 0.52)');
  halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, haloR, 0, Math.PI * 2);
  ctx.fill();

  const squash = 0.65 + Math.abs(Math.cos(tick * 0.12)) * 0.35;
  ctx.scale(squash, 1);

  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.fillStyle = isBlue ? '#0ea5e9' : '#facc15';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.strokeStyle = isBlue ? '#bae6fd' : '#fef08a';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Traveling specular shimmer glint
  const glintAlpha = Math.max(0, Math.sin(tick * 0.2 + x * 0.07));
  if (glintAlpha > 0.25) {
    ctx.globalAlpha = glintAlpha;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-4, -5, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function RecordingTimerLabel() {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setSec(s => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <>{`STOP ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`}</>;
}
