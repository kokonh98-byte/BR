import { resolveServerUrl } from '../utils/api';
import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Briefcase,
  Coins,
  Flag,
  Flame,
  Maximize2,
  Moon,
  Music,
  Plus,
  Settings,
  Shield,
  Sun,
  Target,
  Trophy,
  User as UserIcon,
  Users,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DOGS, getSkinCardTheme, getSkinDef, getStreakCycleInfo, subscribeCatalog, xpForNextLevel } from '../data/catalog';
import { canEnterAdminPanel, type UserProfile } from '../types/game';
import { drawRunnerCharacter } from '../utils/drawCharacter';
import { drawScenery } from '../utils/drawScenery';
import { requestLandscapeFullscreen } from '../hooks/usePWAInstall';
import { sound } from '../utils/sound';
import { CharacterPreview } from './CharacterPreview';
import { getAvatarFrameDef } from './ProfileModal';
import { StaffRankBadge, copyPlayerIdToClipboard, formatPlayerId } from './RankBadge';
import { getTitleBadgeDef } from '../data/titlesAndVictory';

export type ActiveModal =
  | null
  | 'profile'
  | 'friends'
  | 'crews'
  | 'shop'
  | 'streak'
  | 'luckySpin'
  | 'packs'
  | 'achievements'
  | 'missions'
  | 'leaderboard'
  | 'report'
  | 'career'
  | 'settings';

interface MainMenuProps {
  user: UserProfile;
  onlineCount: number;
  onlineFriendsCount?: number;
  pendingFriendRequests?: number;
  unreadMessagesCount?: number;
  onPlaySingle: () => void;
  onPlayMulti: () => void;
  onOpenInventory: () => void;
  onOpenModal: (m: ActiveModal) => void;
  onOpenAdminPanel?: () => void;
  onQuickClaimQuests?: () => void;
  quickClaimingQuests?: boolean;
  theme?: 'dark' | 'normal';
  onToggleTheme?: () => void;
}

export function MainMenu({
  user,
  onlineCount,
  onlineFriendsCount = 0,
  pendingFriendRequests = 0,
  unreadMessagesCount = 0,
  onPlaySingle,
  onPlayMulti,
  onOpenInventory,
  onOpenModal,
  onOpenAdminPanel,
  onQuickClaimQuests,
  quickClaimingQuests = false,
  theme: uiTheme = 'dark',
  onToggleTheme,
}: MainMenuProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [musicOn, setMusicOn] = useState(sound.musicEnabled);
  const [sfxOn, setSfxOn] = useState(sound.sfxEnabled);
  const [masterMuted, setMasterMuted] = useState(sound.masterMuted);
  const [masterVol, setMasterVol] = useState(Math.round(sound.masterVolume * 100));
  const [musicVol, setMusicVol] = useState(Math.round(sound.musicVolume * 100));
  const [sfxVol, setSfxVol] = useState(Math.round(sound.sfxVolume * 100));
  const [uiVol, setUiVol] = useState(Math.round(sound.uiVolume * 100));
  const [audioPanelOpen, setAudioPanelOpen] = useState(false);
  const [menuSparks, setMenuSparks] = useState<Array<{ id: number; x: number; y: number; dx: number; dy: number; color: string; size: number }>>([]);
  const sparkSeqRef = useRef(1);
  const [, setCatRev] = useState(0);
  const hopRef = useRef(0);
  const prevCurrencyRef = useRef({ gold: user.gold, blue: user.blue });
  const [menuHudPop, setMenuHudPop] = useState({ gold: 0, blue: 0 });
  const [menuFloaters, setMenuFloaters] = useState<Array<{ id: number; kind: 'gold' | 'blue'; text: string }>>([]);
  const floaterSeqRef = useRef(1);

  const emitMenuBurst = (e: { clientX: number; clientY: number }, colors: string[], count = 8) => {
    if (!e.clientX && !e.clientY) return;
    const spawned = Array.from({ length: count }, (_, i) => {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const dist = 26 + Math.random() * 34;
      return {
        id: sparkSeqRef.current++,
        x: e.clientX,
        y: e.clientY,
        dx: Math.cos(ang) * dist,
        dy: Math.sin(ang) * dist,
        color: colors[i % colors.length],
        size: 5 + Math.random() * 4,
      };
    });
    setMenuSparks(prev => [...prev.slice(-36), ...spawned]);
    const rm = new Set(spawned.map(s => s.id));
    window.setTimeout(() => {
      setMenuSparks(prev => prev.filter(s => !rm.has(s.id)));
    }, 620);
  };

  useEffect(() => {
    const prev = prevCurrencyRef.current;
    const nextFloaters: Array<{ id: number; kind: 'gold' | 'blue'; text: string }> = [];
    const nextPop = { gold: 0, blue: 0 };
    if (user.gold !== prev.gold) {
      const diff = user.gold - prev.gold;
      nextPop.gold = Date.now();
      nextFloaters.push({ id: floaterSeqRef.current++, kind: 'gold', text: `${diff > 0 ? '+' : ''}${diff} 🪙` });
    }
    if (user.blue !== prev.blue) {
      const diff = user.blue - prev.blue;
      nextPop.blue = Date.now();
      nextFloaters.push({ id: floaterSeqRef.current++, kind: 'blue', text: `${diff > 0 ? '+' : ''}${diff} 💎` });
    }
    prev.gold = user.gold;
    prev.blue = user.blue;
    if (nextPop.gold || nextPop.blue) {
      setMenuHudPop(p => ({ gold: nextPop.gold || p.gold, blue: nextPop.blue || p.blue }));
    }
    if (nextFloaters.length > 0) {
      setMenuFloaters(list => [...list.slice(-4), ...nextFloaters]);
      const rm = new Set(nextFloaters.map(f => f.id));
      window.setTimeout(() => {
        setMenuFloaters(list => list.filter(f => !rm.has(f.id)));
      }, 950);
    }
  }, [user.gold, user.blue]);

  useEffect(() => {
    return subscribeCatalog(() => setCatRev(v => v + 1));
  }, []);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let tick = 0;

    const render = () => {
      tick += 1;
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth || window.innerWidth;
      const h = cv.clientHeight || window.innerHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      drawScenery(ctx, w, h, user.bg, tick * 0.65, 'menu');

      const trackGroundY = Math.round(h * 0.9);
      const hopY = hopRef.current > 0 ? Math.sin((hopRef.current / 22) * Math.PI) * -46 : 0;
      if (hopRef.current > 0) hopRef.current -= 1;

      drawRunnerCharacter(ctx, w * 0.5, trackGroundY + hopY, {
        skinId: user.skin,
        equipped: user.equipped,
        dogId: user.dog.equipped,
        scale: Math.min(2.1, Math.max(1.2, h / 410)),
        animTime: tick,
        running: false,
        jumping: hopRef.current > 0,
        customColors: user.customColors,
      });

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(raf);
  }, [user]);

  const todayKey = new Date().toISOString().slice(0, 10);
  const streakReady = user.lastStreakClaimDate !== todayKey;
  const { cycleDay: streakCycleDay, multiplier: streakMultiplier } = getStreakCycleInfo(user.loginStreak || 1);
  const claimableQuests = (user.dailyQuests?.quests || []).filter(q => q.progress >= q.target && !q.claimed).length;
  const theme = getSkinCardTheme(user.skin);
  const frameDef = getAvatarFrameDef(user.avatarFrame);
  const titleBadge = getTitleBadgeDef(user.equippedTitle);
  const activeSkinDef = getSkinDef(user.skin);
  const activeSkinName = activeSkinDef?.name || 'Classic';
  const menuBannerUrl = activeSkinDef?.menuImageUrl
  ? resolveServerUrl(activeSkinDef.menuImageUrl)
  : undefined;

  const favPetId = user.favoritePet && user.favoritePet !== 'none' ? user.favoritePet : user.dog?.equipped;
  const favPetName = favPetId && favPetId !== 'none' ? DOGS.find(d => d.id === favPetId)?.name || favPetId : '';

  const nextXp = xpForNextLevel(user.level);
  const xpPct = Math.min(100, Math.round((user.xp / nextXp) * 100));

  return (
    <div className="relative w-screen h-dvh overflow-y-auto overflow-x-hidden lg:[@media(min-height:600px)]:overflow-hidden select-none game-scroll flex flex-col">
      <canvas
        ref={canvasRef}
        onClick={() => {
          hopRef.current = 22;
          sound.jump(false);
        }}
        className="fixed inset-0 w-full h-full cursor-pointer"
      />

      {/* TOP BAR */}
      <div
        className="relative z-10 shrink-0 flex flex-wrap items-center justify-between gap-2 pt-2 sm:pt-3 [@media(max-height:520px)]:pt-1.5 pb-1 pointer-events-none"
        style={{
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        <div className="pointer-events-auto">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl sm:text-4xl lg:text-6xl [@media(max-height:520px)]:text-2xl font-bold tracking-tight leading-none -rotate-2">
              <span className="text-white text-outline-lg">Ball</span>{' '}
              <span className="text-amber-400 text-outline-lg">Run</span>
            </h1>
          </div>
          <p className="text-[10px] sm:text-xs font-bold text-white/90 text-outline-sm pl-1 mt-0.5 [@media(max-height:520px)]:hidden">
            Developed by kokohack
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
          {/* DAILY LOGIN STREAK BADGE */}
          <button
            onClick={() => { sound.tab(); onOpenModal('streak'); }}
            className={`arcade-btn flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full border shadow-lg backdrop-blur-md cursor-pointer ${
              streakReady
                ? 'bg-gradient-to-b from-amber-300 to-orange-500 border-amber-200/70 text-slate-950 animate-pulse'
                : 'bg-slate-950/70 border-white/20 text-amber-300'
            }`}
          >
            <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-orange-500 text-orange-500" />
            <span className="font-num text-[11px] sm:text-xs font-extrabold whitespace-nowrap">
              {streakReady
                ? `Claim Day ${streakCycleDay}${streakMultiplier > 1 ? ` · ${streakMultiplier}×` : ''}!`
                : `Streak: ${user.loginStreak || 1}d${streakMultiplier > 1 ? ` · ${streakMultiplier}×` : ''}`}
            </span>
          </button>

          {/* DAILY LUCKY SPIN WHEEL */}
          {(() => {
            const spinReady = !user.lastLuckySpinTs || Date.now() - user.lastLuckySpinTs >= 24 * 60 * 60 * 1000;
            const remHrs = user.lastLuckySpinTs
              ? Math.max(1, Math.ceil((24 * 60 * 60 * 1000 - (Date.now() - user.lastLuckySpinTs)) / 3600000))
              : 0;
            return (
              <button
                onClick={() => { sound.tab(); onOpenModal('luckySpin'); }}
                title="Daily Lucky Spin Wheel (Gold, Mystery Packs & Rare Skins)"
                className={`arcade-btn flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full border shadow-lg backdrop-blur-md cursor-pointer ${
                  spinReady
                    ? 'bg-gradient-to-r from-fuchsia-500 via-pink-500 to-amber-400 border-amber-200/80 text-white animate-pulse'
                    : 'bg-slate-950/70 border-white/20 text-fuchsia-300'
                }`}
              >
                <span className="text-sm leading-none">🎡</span>
                <span className="font-num text-[11px] sm:text-xs font-extrabold whitespace-nowrap">
                  {spinReady ? 'Lucky Spin!' : `Spin: ${remHrs}h`}
                </span>
              </button>
            );
          })()}

          {/* TC (Trade Coins) */}
          <div
            title="TC (Trade Coins)"
            className="relative flex items-center gap-1.5 bg-slate-950/75 backdrop-blur-md border border-sky-400/35 rounded-full pl-2 pr-1 py-0.5 sm:py-1 shadow-lg"
          >
            <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-gradient-to-b from-sky-300 to-blue-600 border border-white/80 shadow-inner" />
            <span className="text-[10px] font-display font-extrabold text-sky-300 hidden sm:inline">TC</span>
            <span key={menuHudPop.blue} className={`font-num text-xs sm:text-sm font-bold text-white px-0.5 sm:px-1 inline-block ${menuHudPop.blue ? 'animate-hud-pop' : ''}`}>
              {user.blue}
            </span>
            <button
              onClick={() => { sound.click(); onOpenModal('shop'); }}
              title="Open Shops"
              className="w-5 h-5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
            </button>
            {menuFloaters
              .filter(f => f.kind === 'blue')
              .map(f => (
                <span
                  key={f.id}
                  className={`animate-hud-float absolute -bottom-5 left-1/2 -translate-x-1/2 font-num text-xs font-extrabold whitespace-nowrap pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] ${
                    f.text.startsWith('-') ? 'text-rose-400' : 'text-sky-300'
                  }`}
                >
                  {f.text}
                </span>
              ))}
          </div>

          {/* Gold Coins */}
          <div
            title="Gold Coins"
            className="relative flex items-center gap-1.5 bg-slate-950/75 backdrop-blur-md border border-amber-400/35 rounded-full pl-2 pr-1 py-0.5 sm:py-1 shadow-lg"
          >
            <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-gradient-to-b from-yellow-300 to-amber-500 border border-yellow-100 shadow-inner" />
            <span key={menuHudPop.gold} className={`font-num text-xs sm:text-sm font-bold text-white px-0.5 sm:px-1 inline-block ${menuHudPop.gold ? 'animate-hud-pop' : ''}`}>
              {user.gold}
            </span>
            <button
              onClick={() => { sound.click(); onOpenModal('shop'); }}
              title="Open Shops"
              className="w-5 h-5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
            </button>
            {menuFloaters
              .filter(f => f.kind === 'gold')
              .map(f => (
                <span
                  key={f.id}
                  className="animate-hud-float absolute -bottom-5 left-1/2 -translate-x-1/2 font-num text-xs font-extrabold text-amber-300 whitespace-nowrap pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
                >
                  {f.text}
                </span>
              ))}
          </div>

          {/* Quick-access Master Volume Slider & Mute Toggle */}
          <div
            title="Master Volume"
            className="hidden sm:flex items-center gap-1.5 bg-slate-950/75 backdrop-blur-md border border-white/20 rounded-xl px-2 py-1 h-8 sm:h-10 shadow-lg"
          >
            <button
              type="button"
              onClick={() => {
                const next = !masterMuted;
                sound.setMasterMuted(next);
                setMasterMuted(next);
                if (!next) sound.click();
              }}
              aria-label={masterMuted ? 'Unmute audio' : 'Mute audio'}
              className={`p-1 rounded-lg cursor-pointer transition ${
                masterMuted || masterVol === 0 ? 'text-rose-400 hover:bg-rose-500/20' : 'text-emerald-300 hover:bg-white/10'
              }`}
            >
              {masterMuted || masterVol === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={masterMuted ? 0 : masterVol}
              aria-label="Master volume"
              onChange={e => {
                const v = Number(e.target.value);
                setMasterVol(v);
                if (v > 0 && masterMuted) {
                  sound.setMasterMuted(false);
                  setMasterMuted(false);
                }
                sound.setMasterVolume(v / 100);
              }}
              className="w-16 md:w-20 accent-amber-400 cursor-pointer"
            />
          </div>

          {onToggleTheme && (
            <button
              onClick={() => { sound.click(); onToggleTheme(); }}
              title={uiTheme === 'normal' ? 'Switch to Dark Mode' : 'Switch to Normal (Light) Mode'}
              className="arcade-btn w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-slate-950/70 backdrop-blur-md border border-white/20 text-amber-300 flex items-center justify-center shadow-lg cursor-pointer"
            >
              {uiTheme === 'normal' ? <Moon className="w-4 h-4 sm:w-5 sm:h-5" /> : <Sun className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>
          )}

          <button
            onClick={() => { sound.click(); onOpenModal('settings'); }}
            title="Settings"
            className="arcade-btn w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-slate-950/70 backdrop-blur-md border border-white/20 text-white flex items-center justify-center shadow-lg cursor-pointer"
          >
            <Settings className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </div>

      {/* RESPONSIVE BODY: Open center viewport on landscape & desktop so runner & background stay clear */}
      <div
        className="relative z-10 flex-1 pt-1.5 sm:pt-2 pb-14 lg:[@media(min-height:600px)]:p-0 flex flex-col sm:flex-row sm:justify-between lg:[@media(min-height:600px)]:block gap-2.5 items-start pointer-events-none"
        style={{
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        {/* LEFT COLUMN: Singleplayer, Multiplayer & Profile Card */}
        <div className="w-full sm:w-[240px] md:w-[265px] lg:[@media(min-height:600px)]:absolute lg:[@media(min-height:600px)]:left-5 lg:[@media(min-height:600px)]:top-24 lg:[@media(min-height:600px)]:w-[315px] flex flex-col gap-1.5 sm:gap-2 [@media(max-height:520px)]:gap-1.5 pointer-events-auto">
          <button
            onPointerDown={e => emitMenuBurst(e, ['#facc15', '#38bdf8', '#ffffff'], 10)}
            onMouseEnter={e => emitMenuBurst(e, ['#facc15', '#fde047'], 5)}
            onClick={() => { sound.click(); onPlaySingle(); }}
            className="arcade-btn h-11 sm:h-12 [@media(max-height:520px)]:h-9 px-3.5 sm:px-5 rounded-2xl bg-gradient-to-b from-white to-slate-100 border border-white/60 shadow-[0_6px_20px_rgba(15,23,42,0.45)] lg:[@media(min-height:600px)]:-skew-x-6 flex items-center gap-2.5 cursor-pointer"
          >
            <span className="lg:skew-x-6 w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center text-base font-bold shrink-0">
              🏃
            </span>
            <span className="lg:skew-x-6 font-display text-lg sm:text-xl font-bold text-slate-900 tracking-tight whitespace-nowrap">
              Singleplayer
            </span>
          </button>

          <button
            onPointerDown={e => emitMenuBurst(e, ['#34d399', '#38bdf8', '#facc15'], 10)}
            onMouseEnter={e => emitMenuBurst(e, ['#34d399', '#6ee7b7'], 5)}
            onClick={() => { sound.click(); onPlayMulti(); }}
            className="arcade-btn relative h-12 sm:h-12 [@media(max-height:500px)]:h-10 px-4 sm:px-5 rounded-2xl bg-gradient-to-b from-white to-slate-100 border border-white/60 shadow-[0_6px_20px_rgba(15,23,42,0.45)] lg:-skew-x-6 flex items-center justify-between gap-2 cursor-pointer"
          >
            <div className="lg:skew-x-6 flex items-center gap-3 min-w-0">
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                <Users className="w-4 h-4 sm:w-5 sm:h-5" />
              </span>
              <span className="font-display text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
                Multiplayer
              </span>
            </div>
            <span className="lg:skew-x-6 font-num text-xs font-bold bg-emerald-500 text-white px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
              {onlineCount} online
            </span>
            {unreadMessagesCount > 0 && (
              <span className="lg:skew-x-6 absolute -top-2 -right-2 flex items-center justify-center min-w-[22px] h-[22px]">
                <span className="absolute inset-0 rounded-full bg-rose-500 opacity-75 animate-ping" />
                <span className="relative min-w-[22px] h-[22px] px-1.5 rounded-full bg-gradient-to-b from-rose-400 to-rose-600 border-2 border-white text-white font-num text-[11px] font-extrabold flex items-center justify-center shadow-[0_0_12px_rgba(244,63,94,0.85)]">
                  {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                </span>
              </span>
            )}
          </button>

          {/* Dynamic Skin-Themed Player Profile Card */}
          <div
            className={`relative mt-0.5 rounded-2xl backdrop-blur-md border p-3 [@media(max-height:500px)]:p-2.5 shadow-2xl transition-all overflow-hidden ${
              menuBannerUrl ? 'border-white/25 text-white' : `${theme.cardClass} ${theme.textPrimary}`
            }`}
          >
            {menuBannerUrl && (
              <>
                <img
                  src={menuBannerUrl}
                  alt={activeSkinName}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-slate-950/65 via-slate-950/55 to-slate-950/80 pointer-events-none" />
              </>
            )}

            <div className="relative z-10">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => { sound.click(); onOpenModal('profile'); }}
                  title="Open Profile & Customization"
                  className={`w-14 h-14 rounded-xl overflow-hidden flex items-center justify-center shrink-0 cursor-pointer transition hover:scale-105 ${
                    menuBannerUrl ? 'bg-slate-900/70' : theme.avatarBgClass
                  } ${frameDef.ringClass}`}
                >
                  <CharacterPreview
                    skinId={user.skin}
                    equipped={user.equipped}
                    dogId={favPetId && favPetId !== 'none' ? favPetId : undefined}
                    width={56}
                    height={56}
                    scale={0.48}
                    animated={false}
                  />
                </button>

                <div className="flex-1 min-w-0">
                  <div
                    className={`font-display text-lg font-bold truncate leading-tight flex items-center gap-1.5 ${
                      menuBannerUrl ? 'text-white' : theme.textPrimary
                    }`}
                  >
                    {user.crewTag && (
                      <span
                        style={{ borderColor: user.crewColor || '#22d3ee', color: user.crewColor || '#67e8f9' }}
                        className="px-1.5 py-0.2 rounded bg-slate-950/85 border font-num text-[11px] font-extrabold shrink-0"
                      >
                        [{user.crewTag}]
                      </span>
                    )}
                    <span className="truncate">{user.username}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md border text-[9px] font-extrabold leading-tight ${titleBadge.badgeClass}`}>
                      <span>{titleBadge.emoji}</span>
                      <span>{titleBadge.label}</span>
                    </span>
                  </div>
                  <div
                    className={`flex items-center gap-2 text-xs font-bold mt-0.5 ${
                      menuBannerUrl ? 'text-slate-200' : theme.textMuted
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Shield className="w-3.5 h-3.5 text-amber-400 fill-amber-300" />
                      Lv.{user.level}
                    </span>
                    <button
                      type="button"
                      onClick={() => { sound.tab(); onOpenModal('streak'); }}
                      title="View Daily Login Streak Rewards"
                      className={`inline-flex items-center gap-0.5 cursor-pointer hover:underline ${
                        streakReady ? 'text-amber-300 font-extrabold' : 'text-orange-400'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5 fill-orange-500" />
                      {user.loginStreak || 1}d{streakMultiplier > 1 ? ` · ${streakMultiplier}×` : ''}{streakReady ? ' · Claim!' : ''}
                    </button>
                  </div>
                  <div
                    className={`text-[10px] font-extrabold uppercase tracking-wide mt-0.5 truncate flex items-center gap-1.5 ${
                      menuBannerUrl ? 'text-amber-300' : theme.textMuted
                    }`}
                  >
                    <span className="truncate">
                      Skin: {activeSkinName}{favPetName ? ` · 🐾 ${favPetName}` : ''}
                    </span>
                    {typeof user.playerId === 'number' && (
                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          copyPlayerIdToClipboard(user.playerId, user.username);
                        }}
                        title="Click to copy your Player ID"
                        className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-950/70 border border-amber-400/40 text-amber-300 hover:bg-slate-900 shrink-0 cursor-pointer"
                      >
                        {formatPlayerId(user.playerId)}
                      </button>
                    )}
                  </div>
                </div>

                <StaffRankBadge rank={user.rank} />
              </div>

              {user.bio && (
                <div
                  className={`mt-1.5 px-2.5 py-1 rounded-lg text-[11px] italic truncate border ${
                    menuBannerUrl
                      ? 'bg-slate-950/55 border-white/15 text-slate-100'
                      : 'bg-slate-950/25 border-black/15 text-inherit'
                  }`}
                  title={user.bio}
                >
                  "{user.bio}"
                </div>
              )}

              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs font-bold">
                <div className="flex justify-between">
                  <span className={menuBannerUrl ? 'text-slate-300' : theme.textMuted}>Highscore:</span>
                  <span className="font-num text-amber-400 font-extrabold">{user.best}</span>
                </div>
                <div className="flex justify-between">
                  <span className={menuBannerUrl ? 'text-slate-300' : theme.textMuted}>Boxjumps:</span>
                  <span className={`font-num ${menuBannerUrl ? 'text-white' : theme.textPrimary}`}>
                    {user.boxjumps}
                  </span>
                </div>
              </div>

              <div className="mt-1.5">
                <div className={`flex justify-between text-[11px] font-bold ${menuBannerUrl ? 'text-slate-200' : theme.textMuted}`}>
                  <span>XP:</span>
                  <span className="font-num">{user.xp} / {nextXp}</span>
                </div>
                <div className="w-full h-2 bg-slate-950/40 rounded-full overflow-hidden border border-slate-900/60 mt-0.5">
                  <div
                    className={`h-full bg-gradient-to-r ${theme.xpBarClass} transition-all`}
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
              </div>

              <div
                className={`mt-2 pt-1.5 border-t ${
                  menuBannerUrl ? 'border-white/20' : theme.dividerClass
                } grid grid-cols-3 text-center text-[11px] font-bold`}
              >
                <div>
                  <div className={menuBannerUrl ? 'text-slate-300' : theme.textMuted}>Runs</div>
                  <div className="font-num">{user.gamesPlayed}</div>
                </div>
                <div>
                  <div className={menuBannerUrl ? 'text-slate-300' : theme.textMuted}>Wins</div>
                  <div className="font-num text-emerald-400">{user.roundsWon}</div>
                </div>
                <div>
                  <div className={menuBannerUrl ? 'text-slate-300' : theme.textMuted}>Losses</div>
                  <div className="font-num text-rose-400">{user.roundsLost}</div>
                </div>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => { sound.click(); onOpenModal('profile'); }}
                  className="py-1.5 px-2 rounded-xl bg-slate-950/55 hover:bg-slate-950/80 border border-white/20 text-[11px] font-display font-bold text-white flex items-center justify-center gap-1 cursor-pointer transition"
                >
                  <UserIcon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="truncate">Profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => { sound.click(); onOpenModal('career'); }}
                  className="py-1.5 px-2 rounded-xl bg-slate-950/55 hover:bg-slate-950/80 border border-sky-400/35 text-[11px] font-display font-bold text-sky-200 flex items-center justify-center gap-1 cursor-pointer transition"
                >
                  <span className="text-xs leading-none">📊</span>
                  <span className="truncate">Career Stats</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div className="w-full sm:w-[235px] md:w-[260px] lg:[@media(min-height:600px)]:absolute lg:[@media(min-height:600px)]:right-5 lg:[@media(min-height:600px)]:top-20 lg:[@media(min-height:600px)]:w-[295px] flex flex-col gap-1.5 sm:gap-2 [@media(max-height:520px)]:gap-1 pointer-events-auto">
          {canEnterAdminPanel(user) && onOpenAdminPanel && (
            <button
              onClick={() => { sound.click(); onOpenAdminPanel(); }}
              className="arcade-btn h-10 [@media(max-height:520px)]:h-8 px-3 rounded-xl bg-gradient-to-r from-rose-600 via-red-600 to-amber-500 border-[3px] border-white text-white font-display text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-xl cursor-pointer"
            >
              <Shield className="w-4 h-4" />
              <span>ADMIN PANEL CONTROL</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => { sound.click(); onOpenModal('achievements'); }}
              className="arcade-btn w-full py-2 [@media(max-height:500px)]:py-1 px-2.5 rounded-2xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white shadow-lg flex flex-col items-center cursor-pointer"
            >
              <div className="flex items-center gap-1 font-display text-xs sm:text-sm font-bold">
                <Award className="w-4 h-4 text-amber-400" />
                <span>Achievements</span>
              </div>
              <span className="font-num text-[10px] sm:text-[11px] text-amber-300 font-semibold">
                {user.achievements.length} / 31 earned
              </span>
            </button>

            <button
              onClick={() => { sound.click(); onOpenModal('crews'); }}
              className="arcade-btn w-full py-2 [@media(max-height:500px)]:py-1 px-2.5 rounded-2xl bg-slate-950/75 backdrop-blur-md border border-cyan-400/35 text-white shadow-lg flex flex-col items-center cursor-pointer"
            >
              <div className="flex items-center gap-1 font-display text-xs sm:text-sm font-bold">
                <Shield className="w-4 h-4 text-cyan-400" />
                <span>Run Crews</span>
              </div>
              <span className="font-num text-[10px] sm:text-[11px] text-cyan-300 font-semibold truncate max-w-full">
                {user.crewTag ? `[${user.crewTag}] Wars` : 'Weekly Wars'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => { sound.click(); onOpenModal('missions'); }}
              className={`arcade-btn relative h-10 [@media(max-height:500px)]:h-9 px-2 rounded-xl bg-slate-950/75 backdrop-blur-md text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg cursor-pointer transition-all ${
                claimableQuests > 0
                  ? 'border border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.55)] ring-1 ring-emerald-300/60'
                  : 'border border-white/15'
              }`}
            >
              <Target className={`w-3.5 h-3.5 ${claimableQuests > 0 ? 'text-emerald-300 animate-pulse' : 'text-emerald-400'}`} />
              <span>Daily Missions</span>
              {claimableQuests > 0 && (
                <span
                  aria-label={`${claimableQuests} mission${claimableQuests === 1 ? '' : 's'} ready to claim`}
                  className="absolute -top-2 -right-2 flex items-center justify-center w-5 h-5"
                >
                  <span className="absolute inset-0 rounded-full bg-emerald-400 opacity-80 animate-ping" />
                  <span className="relative w-5 h-5 rounded-full bg-gradient-to-b from-emerald-300 to-emerald-500 border-2 border-white text-slate-950 text-[10px] font-num font-extrabold flex items-center justify-center shadow-[0_0_12px_rgba(52,211,153,0.95)]">
                    {claimableQuests}
                  </span>
                </span>
              )}
            </button>
            <button
              onClick={() => { sound.click(); onOpenModal('leaderboard'); }}
              className="arcade-btn h-10 [@media(max-height:500px)]:h-9 px-2 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span>Leaderboard</span>
            </button>
          </div>

          {claimableQuests > 0 && onQuickClaimQuests && (
            <button
              type="button"
              disabled={quickClaimingQuests}
              onClick={() => {
                sound.click();
                onQuickClaimQuests();
              }}
              className="arcade-btn w-full h-9 px-3 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 border border-white/40 text-slate-950 font-display text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_0_20px_rgba(52,211,153,0.65)] hover:brightness-110 disabled:opacity-60 cursor-pointer"
            >
              <Target className="w-3.5 h-3.5" />
              <span>
                {quickClaimingQuests
                  ? 'Claiming Rewards...'
                  : `Quick Claim ${claimableQuests} Daily Quest${claimableQuests === 1 ? '' : 's'}!`}
              </span>
            </button>
          )}

          {/* FRIENDS LIST & PRIVATE RACE INVITES */}
          <button
            onPointerDown={e => emitMenuBurst(e, ['#818cf8', '#38bdf8', '#facc15'], 9)}
            onMouseEnter={e => emitMenuBurst(e, ['#818cf8', '#a5b4fc'], 4)}
            onClick={() => { sound.click(); onOpenModal('friends'); }}
            className="arcade-btn relative h-10 [@media(max-height:500px)]:h-9 px-3 rounded-2xl bg-gradient-to-b from-indigo-500 to-indigo-700 border border-white/25 shadow-lg flex items-center justify-between text-white cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-200 shrink-0" />
              <span className="font-display text-sm sm:text-base font-bold tracking-wide text-outline-sm">
                FRIENDS
              </span>
            </div>
            <span className="font-num text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-slate-950/75 border border-white/10 text-emerald-300 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
              {onlineFriendsCount} online
            </span>
            {pendingFriendRequests > 0 && (
              <span className="absolute -top-2 -right-2 flex items-center justify-center min-w-[22px] h-[22px]">
                <span className="absolute inset-0 rounded-full bg-amber-400 opacity-75 animate-ping" />
                <span className="relative px-1.5 min-w-[22px] h-[22px] rounded-full bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-slate-950 text-slate-950 font-num text-[11px] font-extrabold flex items-center justify-center shadow-[0_0_12px_rgba(251,191,36,0.9)]">
                  +{pendingFriendRequests}
                </span>
              </span>
            )}
          </button>

          {/* COINS & PREM SHOPS */}
          <button
            onPointerDown={e => emitMenuBurst(e, ['#38bdf8', '#facc15', '#ffffff'], 10)}
            onMouseEnter={e => emitMenuBurst(e, ['#38bdf8', '#7dd3fc'], 5)}
            onClick={() => { sound.click(); onOpenModal('shop'); }}
            className="arcade-btn h-12 [@media(max-height:500px)]:h-10 px-4 rounded-2xl bg-gradient-to-b from-[#2bb3f6] to-[#0a68b8] border border-white/25 shadow-lg flex items-center justify-between text-white cursor-pointer"
          >
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-amber-400 flex items-center justify-center text-slate-950 shrink-0">
              <Coins className="w-4 h-4 sm:w-5 sm:h-5" />
            </span>
            <span className="font-display text-base sm:text-lg font-bold tracking-wide text-outline-sm whitespace-nowrap">
              COINS &amp; SHOPS
            </span>
            <span className="font-display text-xl sm:text-2xl font-bold text-white/85">$</span>
          </button>

          {/* INVENTORY */}
          <button
            onPointerDown={e => emitMenuBurst(e, ['#fb923c', '#facc15', '#fde68a'], 10)}
            onMouseEnter={e => emitMenuBurst(e, ['#fb923c', '#fdba74'], 5)}
            onClick={() => { sound.click(); onOpenInventory(); }}
            className="arcade-btn relative h-12 [@media(max-height:500px)]:h-10 px-4 rounded-2xl bg-gradient-to-b from-[#e89543] to-[#b55f1c] border border-white/25 shadow-lg flex items-center justify-between text-white cursor-pointer"
          >
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-amber-950/45 flex items-center justify-center shrink-0">
              <Briefcase className="w-4 h-4 text-amber-200" />
            </span>
            <span className="font-display text-base sm:text-lg font-bold tracking-wide text-outline-sm">
              INVENTORY
            </span>
            <span className="w-7 h-7 rounded-md bg-amber-200/20 border border-white/30 flex items-center justify-center text-xs font-bold shrink-0">
              🎒
            </span>
            {user.packs > 0 && (
              <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 border-2 border-white text-white font-num text-xs font-bold flex items-center justify-center shadow">
                {user.packs}
              </span>
            )}
          </button>

          <button
            onClick={() => { sound.click(); onOpenModal('report'); }}
            className="arcade-btn h-9 px-3 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5 text-rose-400" />
            <span>Report Player</span>
          </button>
        </div>
      </div>

      {/* BOTTOM-RIGHT UTILITY ICONS */}
      <div className="fixed lg:absolute right-3 sm:right-5 bottom-3 z-20 flex flex-col items-end gap-2">
        {audioPanelOpen && (
          <div className="w-64 rounded-2xl bg-slate-950/92 backdrop-blur-xl border border-sky-400/35 p-3.5 shadow-[0_14px_40px_rgba(2,6,23,0.85)] text-white space-y-3 animate-modal-spring-in">
            <div className="flex items-center justify-between">
              <span className="font-display text-xs font-extrabold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Audio Settings
              </span>
              <button
                type="button"
                onClick={() => setAudioPanelOpen(false)}
                className="text-[11px] font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                Done
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !masterMuted;
                sound.setMasterMuted(next);
                setMasterMuted(next);
                if (!next) sound.click();
              }}
              className={`w-full py-2 px-3 rounded-xl border text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition ${
                masterMuted
                  ? 'bg-rose-500/25 border-rose-400/70 text-rose-200 hover:bg-rose-500/35'
                  : 'bg-slate-800/90 border-white/15 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {masterMuted ? <VolumeX className="w-4 h-4 text-rose-300" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
              {masterMuted ? 'All Audio Muted · Unmute' : 'Mute All Audio'}
            </button>

            <div className={`space-y-1.5 transition-opacity ${masterMuted ? 'opacity-50' : ''}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-200 flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5 text-sky-400" />
                  Music
                </span>
                <span className="font-num font-bold text-sky-300">
                  {masterMuted ? 'All Muted' : musicOn && musicVol > 0 ? `${musicVol}%` : 'Muted'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={musicVol}
                  onChange={e => {
                    const v = Number(e.target.value);
                    setMusicVol(v);
                    if (masterMuted && v > 0) {
                      sound.setMasterMuted(false);
                      setMasterMuted(false);
                    }
                    sound.setMusicVolume(v / 100);
                    setMusicOn(sound.musicEnabled);
                  }}
                  className="flex-1 accent-sky-400 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = !musicOn;
                    if (masterMuted && next) {
                      sound.setMasterMuted(false);
                      setMasterMuted(false);
                    }
                    if (next && musicVol === 0) {
                      setMusicVol(50);
                      sound.setMusicVolume(0.5);
                    } else {
                      sound.setMusic(next);
                    }
                    setMusicOn(next);
                  }}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer border ${
                    !masterMuted && musicOn && musicVol > 0
                      ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                      : 'bg-slate-800 border-slate-600 text-slate-400'
                  }`}
                >
                  {!masterMuted && musicOn && musicVol > 0 ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            <div className={`space-y-1.5 transition-opacity ${masterMuted ? 'opacity-50' : ''}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-200 flex items-center gap-1.5">
                  {!masterMuted && sfxOn && sfxVol > 0 ? (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  Sound FX
                </span>
                <span className="font-num font-bold text-emerald-300">
                  {masterMuted ? 'All Muted' : sfxOn && sfxVol > 0 ? `${sfxVol}%` : 'Muted'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sfxVol}
                  onChange={e => {
                    const v = Number(e.target.value);
                    setSfxVol(v);
                    if (masterMuted && v > 0) {
                      sound.setMasterMuted(false);
                      setMasterMuted(false);
                    }
                    sound.setSfxVolume(v / 100);
                    setSfxOn(sound.sfxEnabled);
                  }}
                  onMouseUp={() => sound.coin(false)}
                  onTouchEnd={() => sound.coin(false)}
                  className="flex-1 accent-emerald-400 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = !sfxOn;
                    if (masterMuted && next) {
                      sound.setMasterMuted(false);
                      setMasterMuted(false);
                    }
                    if (next && sfxVol === 0) {
                      setSfxVol(80);
                      sound.setSfxVolume(0.8);
                    } else {
                      sound.setSfxEnabled(next);
                    }
                    setSfxOn(next);
                    if (next) sound.click();
                  }}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer border ${
                    !masterMuted && sfxOn && sfxVol > 0
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : 'bg-slate-800 border-slate-600 text-slate-400'
                  }`}
                >
                  {!masterMuted && sfxOn && sfxVol > 0 ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            <div className={`space-y-1.5 transition-opacity ${masterMuted ? 'opacity-50' : ''}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-200 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-fuchsia-400" />
                  UI Feedback Clicks
                </span>
                <span className="font-num font-bold text-fuchsia-300">
                  {masterMuted ? 'All Muted' : `${uiVol}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={uiVol}
                onChange={e => {
                  const v = Number(e.target.value);
                  setUiVol(v);
                  if (masterMuted && v > 0) {
                    sound.setMasterMuted(false);
                    setMasterMuted(false);
                  }
                  sound.setUiVolume(v / 100);
                }}
                onMouseUp={() => sound.click()}
                onTouchEnd={() => sound.click()}
                className="w-full accent-fuchsia-400 cursor-pointer"
              />
            </div>

            <div className={`space-y-1.5 transition-opacity ${masterMuted ? 'opacity-50' : ''}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-200 flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                  Master Volume
                </span>
                <span className="font-num font-bold text-amber-300">
                  {masterMuted ? 'All Muted' : `${masterVol}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={masterVol}
                onChange={e => {
                  const v = Number(e.target.value);
                  setMasterVol(v);
                  if (masterMuted && v > 0) {
                    sound.setMasterMuted(false);
                    setMasterMuted(false);
                  }
                  sound.setMasterVolume(v / 100);
                }}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                if (masterMuted) {
                  sound.setMasterMuted(false);
                  setMasterMuted(false);
                }
                sound.coin(true);
              }}
              className="w-full py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-white/10 text-[11px] font-bold text-amber-300 cursor-pointer"
            >
              Test Sound Effect
            </button>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            onClick={() => { sound.click(); onOpenModal('streak'); }}
            title="Daily Login Streak"
            className="arcade-btn w-10 h-10 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/20 text-orange-400 flex items-center justify-center shadow-lg cursor-pointer"
          >
            <Flame className="w-5 h-5" />
          </button>
          <button
            onClick={() => {
              sound.click();
              setMasterMuted(sound.masterMuted);
              setAudioPanelOpen(prev => !prev);
            }}
            title={masterMuted ? 'Audio Settings (All Muted)' : 'Audio Volume Settings'}
            className={`arcade-btn w-10 h-10 rounded-xl border backdrop-blur-md flex items-center justify-center shadow-lg cursor-pointer ${
              audioPanelOpen
                ? 'bg-emerald-500/90 border-emerald-300 text-slate-950'
                : masterMuted
                ? 'bg-rose-500/25 border-rose-400/70 text-rose-300'
                : 'bg-slate-950/75 border-white/20 text-sky-300'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              const next = !musicOn;
              if (masterMuted && next) {
                sound.setMasterMuted(false);
                setMasterMuted(false);
              }
              if (next && musicVol === 0) {
                setMusicVol(50);
                sound.setMusicVolume(0.5);
              } else {
                sound.setMusic(next);
              }
              setMusicOn(next);
            }}
            title={masterMuted ? 'Audio Muted · Click to Enable Music' : musicOn ? 'Mute Music' : 'Enable Music'}
            className={`arcade-btn w-10 h-10 rounded-xl border border-white/20 backdrop-blur-md flex items-center justify-center shadow-lg cursor-pointer ${
              !masterMuted && musicOn ? 'bg-sky-500/90 text-white' : 'bg-slate-950/75 text-slate-300'
            }`}
          >
            <Music className="w-5 h-5" />
          </button>
          <button
            onClick={() => {
              const next = !sfxOn;
              if (masterMuted && next) {
                sound.setMasterMuted(false);
                setMasterMuted(false);
              }
              if (next && sfxVol === 0) {
                setSfxVol(80);
                sound.setSfxVolume(0.8);
              } else {
                sound.setSfxEnabled(next);
              }
              setSfxOn(next);
            }}
            title={masterMuted ? 'Audio Muted · Click to Enable SFX' : sfxOn ? 'Mute SFX' : 'Enable SFX'}
            className={`arcade-btn w-10 h-10 rounded-xl border border-white/20 backdrop-blur-md flex items-center justify-center shadow-lg cursor-pointer ${
              !masterMuted && sfxOn ? 'bg-sky-500/90 text-white' : 'bg-slate-950/75 text-slate-300'
            }`}
          >
            {!masterMuted && sfxOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>
          <button
            onClick={() => {
              if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
              else requestLandscapeFullscreen().catch(() => {});
            }}
            title="Fullscreen Landscape"
            className="arcade-btn w-10 h-10 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/20 text-white flex items-center justify-center shadow-lg cursor-pointer"
          >
            <Maximize2 className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Hover & Click Particle Bursts Layer */}
      {menuSparks.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
          {menuSparks.map(s => (
            <span
              key={s.id}
              className="animate-menu-spark fixed rounded-full"
              style={{
                left: s.x,
                top: s.y,
                width: s.size,
                height: s.size,
                backgroundColor: s.color,
                boxShadow: `0 0 8px ${s.color}`,
                ['--mx' as string]: `${s.dx}px`,
                ['--my' as string]: `${s.dy}px`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
