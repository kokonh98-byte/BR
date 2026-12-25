import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  Gamepad2,
  Handshake,
  RefreshCw,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AdminAnalyticsResponse, DailyAnalyticsRecord } from '../types/game';
import { apiFetch } from '../utils/api';

interface AdminAnalyticsTabProps {
  adminToken: string;
}

function formatTime(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '—';
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

function shortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[1]}/${parts[2]}`;
}

export function AdminAnalyticsTab({ adminToken }: AdminAnalyticsTabProps) {
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [data, setData] = useState<AdminAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [search, setSearch] = useState('');
  const [chartMode, setChartMode] = useState<'traffic' | 'activity'>('traffic');

  const fetchAnalytics = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<AdminAnalyticsResponse>(`/api/admin/analytics?days=${rangeDays}`, {
        token: adminToken,
      });
      setData(res);
      setSelectedDate(prev => {
        if (prev && res.days.some(d => d.date === prev)) return prev;
        return res.today?.date || res.days[res.days.length - 1]?.date || '';
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, rangeDays]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics]);

  const activeDay: DailyAnalyticsRecord | null = useMemo(() => {
    if (!data) return null;
    if (selectedDate) {
      const found = data.days.find(d => d.date === selectedDate);
      if (found) return found;
    }
    return data.today || data.days[data.days.length - 1] || null;
  }, [data, selectedDate]);

  const chartData = useMemo(() => {
    if (!data) return [];
    return data.days.map(d => ({
      date: d.date,
      label: shortDate(d.date),
      visits: d.totalVisits,
      unique: d.uniqueCount,
      games: d.gamesPlayed,
      trades: d.tradesCompleted,
    }));
  }, [data]);

  const filteredVisitors = useMemo(() => {
    if (!activeDay) return [];
    const q = search.trim().toLowerCase();
    const list = [...(activeDay.visitors || [])].sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
    if (!q) return list;
    return list.filter(
      v =>
        v.username.toLowerCase().includes(q) ||
        String(v.lastScreen || '').toLowerCase().includes(q),
    );
  }, [activeDay, search]);

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-white/10 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-white">Daily Game Analytics</h2>
            <p className="text-xs text-slate-400">
              Track daily visits, unique players, activity trends, and who visited each day.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-slate-950/80 border border-white/10 rounded-xl p-1">
            {([7, 14, 30] as const).map(d => (
              <button
                key={d}
                type="button"
                onClick={() => setRangeDays(d)}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  rangeDays === d
                    ? 'bg-cyan-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void fetchAnalytics()}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-400/50 px-4 py-2.5 text-xs font-bold text-rose-200">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-slate-900/80 border border-cyan-500/30 p-3.5">
          <div className="flex items-center justify-between text-xs text-cyan-300 font-bold mb-1">
            <span>Today Visits</span>
            <Activity className="w-4 h-4" />
          </div>
          <div className="font-num text-2xl font-extrabold text-white">
            {data?.today?.totalVisits ?? 0}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">{data?.today?.date || 'UTC today'}</div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-emerald-500/30 p-3.5">
          <div className="flex items-center justify-between text-xs text-emerald-300 font-bold mb-1">
            <span>Today Unique</span>
            <UserCheck className="w-4 h-4" />
          </div>
          <div className="font-num text-2xl font-extrabold text-white">
            {data?.today?.uniqueCount ?? 0}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Distinct players today</div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-violet-500/30 p-3.5">
          <div className="flex items-center justify-between text-xs text-violet-300 font-bold mb-1">
            <span>Visits ({rangeDays}d)</span>
            <Users className="w-4 h-4" />
          </div>
          <div className="font-num text-2xl font-extrabold text-white">
            {data?.totals?.totalVisits ?? 0}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {data?.totals?.registeredPlayers ?? 0} registered total
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-amber-500/30 p-3.5">
          <div className="flex items-center justify-between text-xs text-amber-300 font-bold mb-1">
            <span>Today Games</span>
            <Gamepad2 className="w-4 h-4" />
          </div>
          <div className="font-num text-2xl font-extrabold text-white">
            {data?.today?.gamesPlayed ?? 0}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {data?.totals?.totalGamesPlayed ?? 0} in {rangeDays}d
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-pink-500/30 p-3.5">
          <div className="flex items-center justify-between text-xs text-pink-300 font-bold mb-1">
            <span>Today Trades</span>
            <Handshake className="w-4 h-4" />
          </div>
          <div className="font-num text-2xl font-extrabold text-white">
            {data?.today?.tradesCompleted ?? 0}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {data?.totals?.totalTradesCompleted ?? 0} in {rangeDays}d
          </div>
        </div>
      </div>

      {/* Chart Panel */}
      <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-display font-bold text-white">
            {chartMode === 'traffic' ? 'Daily Visits & Unique Players' : 'Daily Games Played & Trades'}
          </div>
          <div className="flex items-center gap-1 bg-slate-950/80 border border-white/10 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setChartMode('traffic')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                chartMode === 'traffic' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Visits & Unique
            </button>
            <button
              type="button"
              onClick={() => setChartMode('activity')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                chartMode === 'activity' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Games & Trades
            </button>
          </div>
        </div>

        <div className="h-64 w-full">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-400">
              {loading ? 'Loading chart data...' : 'No analytics data recorded yet.'}
            </div>
          ) : chartMode === 'traffic' ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradVisits" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradUnique" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(255,255,255,0.18)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="visits"
                  name="Total Visits"
                  stroke="#06b6d4"
                  strokeWidth={2}
                  fill="url(#gradVisits)"
                />
                <Area
                  type="monotone"
                  dataKey="unique"
                  name="Unique Players"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="url(#gradUnique)"
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(255,255,255,0.18)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="games" name="Games Played" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                <Bar dataKey="trades" name="Trades Completed" fill="#ec4899" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Day Selector + Visitors Table */}
      <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-cyan-300" />
            <h3 className="font-display text-sm font-bold text-white">
              Visitors on {activeDay?.date || '—'}
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold">
              {activeDay?.uniqueCount ?? 0} unique · {activeDay?.totalVisits ?? 0} visits
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedDate}
              onChange={e => setSelectedDate(e.target.value)}
              className="rounded-xl bg-slate-950 border border-white/15 px-3 py-1.5 text-xs font-bold text-white outline-none focus:border-cyan-400"
            >
              {[...(data?.days || [])].reverse().map(d => (
                <option key={d.date} value={d.date}>
                  {d.date} ({d.uniqueCount} unique / {d.totalVisits} visits)
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search player or screen..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400 w-48"
              />
            </div>
          </div>
        </div>

        {/* Quick day pills */}
        {data && data.days.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[...data.days].reverse().slice(0, 10).map(d => (
              <button
                key={d.date}
                type="button"
                onClick={() => setSelectedDate(d.date)}
                className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                  selectedDate === d.date
                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                    : 'bg-slate-950/70 border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                {shortDate(d.date)} · {d.uniqueCount}
              </button>
            ))}
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/90 text-slate-400 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-3 py-2.5">Player</th>
                <th className="px-3 py-2.5 text-right">Visits</th>
                <th className="px-3 py-2.5 text-right">First Seen</th>
                <th className="px-3 py-2.5 text-right">Last Seen</th>
                <th className="px-3 py-2.5 text-right">Games</th>
                <th className="px-3 py-2.5 text-right">Trades</th>
                <th className="px-3 py-2.5">Last Screen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 bg-slate-900/50">
              {filteredVisitors.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                    {loading ? 'Loading visitors...' : 'No visitors recorded for this day yet.'}
                  </td>
                </tr>
              ) : (
                filteredVisitors.map(v => (
                  <tr key={v.username} className="hover:bg-white/5 transition-colors">
                    <td className="px-3 py-2 font-bold text-white">
                      <span>{v.username}</span>
                      {v.isGuest && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 text-[9px] font-bold uppercase">
                          Guest
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-num text-cyan-300 font-bold">{v.visits}</td>
                    <td className="px-3 py-2 text-right font-num text-slate-300">{formatTime(v.firstSeen)}</td>
                    <td className="px-3 py-2 text-right font-num text-emerald-300">{formatTime(v.lastSeen)}</td>
                    <td className="px-3 py-2 text-right font-num text-amber-300">{v.gamesPlayed}</td>
                    <td className="px-3 py-2 text-right font-num text-pink-300">{v.tradesCompleted}</td>
                    <td className="px-3 py-2 text-slate-300 capitalize">{v.lastScreen || 'menu'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
