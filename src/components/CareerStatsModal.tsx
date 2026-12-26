import { Award, Coins, Flame, Gauge, MapPin, Shield, Trophy, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ACHIEVEMENTS, xpForNextLevel } from '../data/catalog';
import { useSpringClose } from '../hooks/useSpringClose';
import type { UserProfile } from '../types/game';
import { sound } from '../utils/sound';
import { CharacterPreview } from './CharacterPreview';
import { getAvatarFrameDef } from './ProfileModal';

interface CareerStatsModalProps {
  user: UserProfile;
  onClose: () => void;
}

export function CareerStatsModal({ user, onClose }: CareerStatsModalProps) {
  const { handleClose, backdropClass, panelClass } = useSpringClose(onClose);

  const runs = Math.max(0, user.gamesPlayed || 0);
  const wins = Math.max(0, user.roundsWon || 0);
  const losses = Math.max(0, user.roundsLost || 0);
  const totalDecided = wins + losses;
  const winRate = totalDecided > 0 ? Math.round((wins / totalDecided) * 100) : 0;
  const totalDistance = Math.max(0, Math.round(user.totalDistance || 0));
  const totalCoins = Math.max(0, Math.round(user.totalEarnings || 0));
  const bestRun = Math.max(0, Math.round(user.best || 0));
  const boxjumps = Math.max(0, user.boxjumps || 0);
  const avgDist = runs > 0 ? Math.round(totalDistance / runs) : 0;
  const avgCoins = runs > 0 ? Math.round(totalCoins / runs) : 0;
  const nextXp = xpForNextLevel(user.level || 1);
  const xpPct = Math.min(100, Math.round(((user.xp || 0) / nextXp) * 100));
  const unlockedAch = (user.achievements || []).length;
  const frame = getAvatarFrameDef(user.avatarFrame);

  const chartData = [
    { name: 'Races', value: runs, color: '#38bdf8' },
    { name: 'Wins', value: wins, color: '#34d399' },
    { name: 'Losses', value: losses, color: '#fb7185' },
    { name: 'Boxjumps', value: boxjumps, color: '#fbbf24' },
  ];

  const kpis = [
    {
      label: 'Total Races Run',
      value: runs.toLocaleString(),
      sub: `${avgDist.toLocaleString()}m avg / run`,
      icon: Flame,
      accent: 'text-sky-300 border-sky-400/35 bg-sky-500/10',
    },
    {
      label: 'Win Rate',
      value: `${winRate}%`,
      sub: `${wins.toLocaleString()}W · ${losses.toLocaleString()}L`,
      icon: Trophy,
      accent: 'text-emerald-300 border-emerald-400/35 bg-emerald-500/10',
    },
    {
      label: 'Distance Traveled',
      value: `${totalDistance.toLocaleString()} m`,
      sub: `Best run: ${bestRun.toLocaleString()} m`,
      icon: MapPin,
      accent: 'text-fuchsia-300 border-fuchsia-400/35 bg-fuchsia-500/10',
    },
    {
      label: 'Total Coins Earned',
      value: `${totalCoins.toLocaleString()} 🪙`,
      sub: `${avgCoins.toLocaleString()} avg / run`,
      icon: Coins,
      accent: 'text-amber-300 border-amber-400/35 bg-amber-500/10',
    },
  ];

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 ${backdropClass}`}
      onClick={() => {
        sound.click();
        handleClose();
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        className={`relative w-full max-w-2xl max-h-[90dvh] overflow-y-auto game-scroll rounded-3xl bg-slate-900/95 border-2 border-sky-400/50 shadow-2xl text-white p-4 sm:p-6 space-y-4 ${panelClass}`}
      >
        <button
          type="button"
          onClick={() => {
            sound.click();
            handleClose();
          }}
          className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center text-white cursor-pointer"
          aria-label="Close career stats"
        >
          <X className="w-5 h-5" />
        </button>

        {/* HEADER */}
        <div className="flex items-center gap-3.5 pr-10">
          <div
            className={`w-16 h-16 rounded-2xl bg-slate-800 border-2 flex items-center justify-center overflow-hidden shrink-0 ${frame.ringClass}`}
            style={
              frame.borderColor
                ? { borderColor: frame.borderColor, boxShadow: frame.glowColor ? `0 0 14px ${frame.glowColor}` : undefined }
                : undefined
            }
          >
            <CharacterPreview
              skinId={user.skin}
              equipped={user.equipped}
              dogId={user.dog?.equipped}
              width={62}
              height={62}
              scale={0.58}
              animated
              customColors={user.customColors}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-display font-extrabold uppercase tracking-wider text-sky-300">
              Player Career Stats
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white truncate">
              {user.username}
            </h2>
            <div className="mt-1 flex items-center gap-2 text-xs font-bold text-slate-300">
              <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 text-amber-300 font-num">
                Lv. {user.level}
              </span>
              <div className="flex-1 max-w-[180px] h-2 bg-slate-950 rounded-full overflow-hidden border border-white/10">
                <div
                  className="h-full bg-gradient-to-r from-sky-400 to-emerald-400"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
              <span className="font-num text-[11px] text-slate-400">{xpPct}% XP</span>
            </div>
          </div>
        </div>

        {/* PRIMARY KPIs */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          {kpis.map(k => {
            const Icon = k.icon;
            return (
              <div
                key={k.label}
                className={`rounded-2xl border p-3 sm:p-3.5 ${k.accent}`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[10px] sm:text-[11px] font-display font-extrabold uppercase tracking-wide text-white/80">
                    {k.label}
                  </span>
                  <Icon className="w-4 h-4 opacity-90 shrink-0" />
                </div>
                <div className="font-num text-xl sm:text-2xl font-extrabold text-white leading-tight">
                  {k.value}
                </div>
                <div className="font-num text-[11px] font-semibold text-white/65 mt-0.5">
                  {k.sub}
                </div>
              </div>
            );
          })}
        </div>

        {/* WIN RATE BAR */}
        <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5">
          <div className="flex items-center justify-between text-xs font-bold mb-1.5">
            <span className="text-emerald-300">Multiplayer Win / Loss Ratio</span>
            <span className="font-num text-white">
              {wins} Wins · {losses} Losses ({winRate}%)
            </span>
          </div>
          <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden flex">
            {totalDecided > 0 ? (
              <>
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all"
                  style={{ width: `${winRate}%` }}
                />
                <div
                  className="h-full bg-gradient-to-r from-rose-500 to-pink-400 transition-all"
                  style={{ width: `${100 - winRate}%` }}
                />
              </>
            ) : (
              <div className="w-full h-full bg-slate-700/60" />
            )}
          </div>
        </div>

        {/* RECHARTS ACTIVITY BREAKDOWN */}
        <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5">
          <div className="flex items-center gap-2 text-xs font-display font-extrabold uppercase tracking-wide text-amber-300 mb-2">
            <Gauge className="w-4 h-4" />
            <span>Career Performance Breakdown</span>
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="name" tick={{ fill: '#cbd5e1', fontSize: 11, fontWeight: 700 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(56,189,248,0.45)',
                    borderRadius: 12,
                    fontSize: 12,
                    color: '#fff',
                  }}
                />
                <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                  {chartData.map(entry => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* SECONDARY METRICS */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          <div className="rounded-xl bg-slate-950/70 border border-white/10 p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-400">Best Run</div>
            <div className="font-num text-base font-extrabold text-amber-300">{bestRun.toLocaleString()} m</div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-white/10 p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-400">Boxjumps</div>
            <div className="font-num text-base font-extrabold text-sky-300">{boxjumps.toLocaleString()}</div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-white/10 p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center justify-center gap-1">
              <Award className="w-3 h-3 text-fuchsia-300" />
              <span>Badges</span>
            </div>
            <div className="font-num text-base font-extrabold text-fuchsia-300">
              {unlockedAch} / {ACHIEVEMENTS.length}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-white/10 p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center justify-center gap-1">
              <Shield className="w-3 h-3 text-emerald-300" />
              <span>Streak</span>
            </div>
            <div className="font-num text-base font-extrabold text-emerald-300">
              {user.loginStreak || 0}d
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
