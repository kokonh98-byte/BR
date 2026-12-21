import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Coins,
  Eye,
  Gamepad2,
  MessageSquare,
  PackagePlus,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldAlert,
  Sliders,
  Store,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getEffectiveSkins } from '../data/catalog';
import type {
  BotCatalogItemSummary,
  BotCategoryRule,
  BotItemCategoryKey,
  BotItemRule,
  BotLogEntry,
  BotsSystemConfig,
  BotStatusSnapshot,
  MarketBotConfig,
  MarketplaceOffer,
  MarketplaceSectorId,
  MiniGameAggressionProfile,
  MiniGameBotEntryConfig,
  MiniGameKind,
  SmartBotConfig,
  SmartBotPersonality,
} from '../types/game';
import { apiFetch } from '../utils/api';

export interface AdminBotsStatePayload {
  config: BotsSystemConfig;
  statuses: BotStatusSnapshot[];
  logs: BotLogEntry[];
  catalogItems: BotCatalogItemSummary[];
}

const ALL_CATEGORIES: Array<{ key: BotItemCategoryKey; label: string }> = [
  { key: 'skin', label: 'Skins' },
  { key: 'head', label: 'Head' },
  { key: 'eyes', label: 'Eyes' },
  { key: 'mouth', label: 'Mouth' },
  { key: 'neck', label: 'Neck' },
  { key: 'hands', label: 'Hands' },
  { key: 'shoes', label: 'Shoes' },
  { key: 'wings', label: 'Wings' },
  { key: 'bg', label: 'Backgrounds' },
  { key: 'dog', label: 'Companions (Dogs)' },
];

const SECTORS: Array<{ id: MarketplaceSectorId; label: string }> = [
  { id: 'sector-a', label: 'Sector A' },
  { id: 'sector-b', label: 'Sector B' },
  { id: 'sector-c', label: 'Sector C' },
];

const MINIGAME_META: Array<{ kind: MiniGameKind; label: string; icon: string }> = [
  { kind: 'coinflip', label: 'CoinFlip Arena', icon: '🪙' },
  { kind: 'tictactoe', label: 'Tic-Tac-Toe 1v1', icon: '⭕' },
  { kind: 'dotsandboxes', label: 'Dots & Boxes', icon: '🔲' },
  { kind: 'mills', label: 'Mills (Morris)', icon: '♟️' },
  { kind: 'rps', label: 'Rock-Paper-Scissors', icon: '✊' },
];

function StatusBadge({ status }: { status: string }) {
  const low = (status || '').toLowerCase();
  const cls =
    low === 'playing'
      ? 'bg-fuchsia-500/25 border-fuchsia-400 text-fuchsia-200'
      : low === 'in_offer' || low === 'in_table'
        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
        : low === 'roaming'
          ? 'bg-sky-500/25 border-sky-400 text-sky-200'
          : low === 'online'
            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
            : 'bg-slate-700/60 border-slate-500 text-slate-300';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase ${cls}`}>
      {status}
    </span>
  );
}

const SMART_ROOMS: Array<{ id: SmartBotConfig['currentSector']; label: string }> = [
  { id: 'sector-a', label: 'Market A' },
  { id: 'sector-b', label: 'Market B' },
  { id: 'sector-c', label: 'Market C' },
  { id: 'plaza-coinflip', label: 'CoinFlip Plaza' },
  { id: 'plaza-rps', label: 'RPS Plaza' },
  { id: 'plaza-tictactoe', label: 'TicTacToe Plaza' },
  { id: 'offline', label: 'Offline' },
];

const PERSONALITIES: SmartBotPersonality[] = ['friendly', 'haggler', 'collector', 'casual', 'social'];

function SmartFleetManager({
  adminToken,
  botsState,
  onStateChange,
  onFlash,
}: {
  adminToken: string;
  botsState: AdminBotsStatePayload | null;
  onStateChange: (next: AdminBotsStatePayload) => void;
  onFlash: (msg: string) => void;
}) {
  const skins = getEffectiveSkins().filter(s => s.id !== 'stick_white');
  const smartBots = botsState?.config.smartBots || [];
  const fleetEnabled = botsState?.config.smartFleetEnabled !== false;
  const targetA = botsState?.config.smartMarketTargetA ?? 10;

  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<SmartBotConfig | null>(null);
  const [inspectingBot, setInspectingBot] = useState<SmartBotConfig | null>(null);
  const [chatDrafts, setChatDrafts] = useState<Record<string, string>>({});
  const [targetInput, setTargetInput] = useState(targetA);

  useEffect(() => {
    setTargetInput(targetA);
  }, [targetA]);

  async function saveFleetSettings(patch: { smartFleetEnabled?: boolean; smartMarketTargetA?: number }) {
    setBusy(true);
    try {
      const next = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/fleet/settings', {
        method: 'POST',
        token: adminToken,
        body: patch,
      });
      onStateChange(next);
      onFlash('Smart Bot Fleet settings updated!');
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Failed to update fleet settings');
    } finally {
      setBusy(false);
    }
  }

  async function saveSmartBot(bot: SmartBotConfig) {
    setBusy(true);
    try {
      const next = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/fleet/upsert', {
        method: 'POST',
        token: adminToken,
        body: bot,
      });
      onStateChange(next);
      setEditing(null);
      onFlash(`Saved smart bot "${bot.username}"!`);
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Failed to save smart bot');
    } finally {
      setBusy(false);
    }
  }

  async function deleteSmartBot(bot: SmartBotConfig) {
    setBusy(true);
    try {
      const next = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/fleet/delete', {
        method: 'POST',
        token: adminToken,
        body: { botId: bot.id },
      });
      onStateChange(next);
      if (editing?.id === bot.id) setEditing(null);
      onFlash(`Removed smart bot "${bot.username}".`);
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Failed to delete smart bot');
    } finally {
      setBusy(false);
    }
  }

  async function runFleetCmd(body: Record<string, unknown>, label: string) {
    setBusy(true);
    try {
      const res = await apiFetch<{ state?: AdminBotsStatePayload }>('/api/admin/bots/fleet/command', {
        method: 'POST',
        token: adminToken,
        body,
      });
      if (res.state) onStateChange(res.state);
      onFlash(label);
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Fleet command failed');
    } finally {
      setBusy(false);
    }
  }

  const onlineCount = (botsState?.statuses || []).filter(s => s.kind === 'smart' && s.status !== 'offline').length;
  const inACount = (botsState?.statuses || []).filter(s => s.kind === 'smart' && s.currentSector === 'sector-a' && s.status !== 'offline').length;

  return (
    <div className="bg-white/15 backdrop-blur-sm border border-sky-400/35 rounded-2xl p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base sm:text-lg font-bold text-sky-300 flex items-center gap-2">
            <Bot className="w-5 h-5 text-emerald-300" />
            <span>Smart Bot Fleet Manager ({smartBots.length} bots · {onlineCount} online · {inACount} in Market A)</span>
          </h3>
          <p className="text-[11px] text-white/75">
            Human-like roaming bots that chat, selectively join offers, post listings, and visit other servers with real players.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            disabled={busy}
            onClick={() => saveFleetSettings({ smartFleetEnabled: !fleetEnabled })}
            className={`px-3 py-1.5 rounded-xl font-extrabold border cursor-pointer disabled:opacity-50 ${
              fleetEnabled
                ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                : 'bg-rose-600 text-white border-rose-300'
            }`}
          >
            Fleet: {fleetEnabled ? 'ON' : 'OFF'}
          </button>
          <div className="flex items-center gap-1 bg-black/35 border border-white/20 rounded-xl px-2 py-1">
            <span className="text-[10px] text-white/70 font-bold">Target A:</span>
            <input
              type="number"
              min={0}
              max={30}
              value={targetInput}
              onChange={e => setTargetInput(Math.max(0, Math.min(30, Number(e.target.value) || 0)))}
              onBlur={() => saveFleetSettings({ smartMarketTargetA: targetInput })}
              className="w-11 bg-slate-900 border border-white/20 rounded text-center text-amber-300 font-num font-bold text-xs py-0.5"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => runFleetCmd({ action: 'bring_all_a' }, 'Moved all enabled smart bots to Market A!')}
            className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
          >
            Bring All to A
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => runFleetCmd({ action: 'random_roam' }, 'Triggered random roam wave!')}
            className="px-2.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
          >
            Roam Wave
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setEditing({
                id: `sb_${Date.now()}`,
                username: `Runner${smartBots.length + 1}`,
                skin: skins[0]?.id || 'classic',
                enabled: true,
                personality: 'friendly',
                homeSector: 'sector-a',
                currentSector: 'sector-a',
                canPostOffers: true,
                canJoinOffers: true,
                canChat: true,
                canRoam: true,
                offerJoinChance: 25,
                postOfferChance: 20,
                chatChance: 40,
                roamChance: 20,
                greetingText: 'Hey! Down to trade or chat!',
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Bot
          </button>
        </div>
      </div>

      {/* Inline Add / Edit Editor */}
      {editing && (
        <div className="rounded-xl bg-slate-950/90 border-2 border-sky-400/70 p-3.5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-display font-bold text-sky-300 text-sm">
              {smartBots.some(b => b.id === editing.id) ? `Edit Bot: ${editing.username}` : 'Create New Smart Bot'}
            </span>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="space-y-0.5">
              <span className="text-[10px] text-white/70 font-bold">Username</span>
              <input
                type="text"
                value={editing.username}
                onChange={e => setEditing({ ...editing, username: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white font-bold"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-white/70 font-bold">Skin</span>
              <select
                value={editing.skin}
                onChange={e => setEditing({ ...editing, skin: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
              >
                {skins.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-white/70 font-bold">Personality</span>
              <select
                value={editing.personality}
                onChange={e => setEditing({ ...editing, personality: e.target.value as SmartBotPersonality })}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white capitalize"
              >
                {PERSONALITIES.map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-white/70 font-bold">Home Sector</span>
              <select
                value={editing.homeSector}
                onChange={e => setEditing({ ...editing, homeSector: e.target.value as MarketplaceSectorId })}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
              >
                {SECTORS.map(s => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="block space-y-0.5">
            <span className="text-[10px] text-white/70 font-bold">Greeting Line</span>
            <input
              type="text"
              value={editing.greetingText || ''}
              onChange={e => setEditing({ ...editing, greetingText: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
            />
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { flag: 'canJoinOffers' as const, pct: 'offerJoinChance' as const, label: 'Join Offer %' },
              { flag: 'canPostOffers' as const, pct: 'postOfferChance' as const, label: 'Post Offer %' },
              { flag: 'canChat' as const, pct: 'chatChance' as const, label: 'Chat %' },
              { flag: 'canRoam' as const, pct: 'roamChance' as const, label: 'Roam %' },
            ].map(item => (
              <div key={item.flag} className="rounded-lg bg-black/40 border border-white/15 p-2 space-y-1">
                <label className="flex items-center justify-between gap-1 cursor-pointer">
                  <span className="font-bold text-[10px]">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={editing[item.flag]}
                    onChange={e => setEditing({ ...editing, [item.flag]: e.target.checked })}
                  />
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={editing[item.pct]}
                    onChange={e => setEditing({ ...editing, [item.pct]: Number(e.target.value) })}
                    className="flex-1 accent-amber-400"
                  />
                  <span className="font-num font-bold text-amber-300 w-7 text-right">{editing[item.pct]}%</span>
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => saveSmartBot(editing)}
              className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" /> Save Bot
            </button>
          </div>
        </div>
      )}

      {/* Bot Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {smartBots.map(bot => {
          const st = botsState?.statuses.find(s => s.botId === bot.id);
          return (
            <div
              key={bot.id}
              className={`rounded-xl border p-3 space-y-2 text-xs ${
                bot.enabled ? 'bg-black/35 border-white/20' : 'bg-black/55 border-rose-500/35 opacity-70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setInspectingBot(bot)}
                  className="min-w-0 text-left group cursor-pointer"
                  title="Open full Bot Inspector & Logs"
                >
                  <div className="font-display text-sm font-bold text-white group-hover:text-sky-300 transition-colors flex items-center gap-1.5 truncate">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${st && st.status !== 'offline' ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                    <span className="truncate underline decoration-white/20 group-hover:decoration-sky-400">{bot.username}</span>
                    <span className="px-1.5 py-0.2 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-extrabold uppercase text-sky-200">
                      {bot.personality}
                    </span>
                  </div>
                  <div className="text-[10px] text-white/65 truncate mt-0.5">
                    {st?.location || bot.currentSector} · 🪙 {st?.gold ?? 0} · 🎒 {st?.itemCount ?? 0}
                  </div>
                </button>
                <StatusBadge status={st?.status || (bot.enabled ? 'online' : 'offline')} />
              </div>

              <div className="flex flex-wrap gap-1 text-[10px] text-white/75 font-num">
                <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10">Join {bot.offerJoinChance}%</span>
                <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10">Post {bot.postOfferChance}%</span>
                <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10">Chat {bot.chatChance}%</span>
                <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10">Roam {bot.roamChance}%</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
                <select
                  value={st?.currentSector || bot.currentSector}
                  onChange={e =>
                    runFleetCmd(
                      { action: 'move_sector', botId: bot.id, sectorId: e.target.value },
                      `Moved ${bot.username} → ${e.target.value}`,
                    )
                  }
                  className="px-1.5 py-1 rounded-lg bg-slate-900 border border-white/20 text-[10px] text-white font-bold"
                >
                  {SMART_ROOMS.map(r => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runFleetCmd({ action: 'toggle_enabled', botId: bot.id }, `Toggled ${bot.username}`)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                    bot.enabled ? 'bg-emerald-500 text-slate-950' : 'bg-rose-600 text-white'
                  }`}
                >
                  {bot.enabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runFleetCmd({ action: 'post_offer', botId: bot.id }, `${bot.username} posted an offer!`)}
                  className="px-2 py-1 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-bold cursor-pointer"
                >
                  Offer
                </button>
                {st?.activeOfferId && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runFleetCmd({ action: 'leave_offer', botId: bot.id }, `${bot.username} left offer.`)}
                    className="px-2 py-1 rounded-lg bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
                  >
                    Leave
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setInspectingBot(bot)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/85 hover:bg-emerald-400 text-slate-950 text-[10px] font-bold cursor-pointer ml-auto"
                  title="Inspect stats, Trade/Chat/Player logs & actions"
                >
                  <Eye className="w-3 h-3" /> Logs
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing({ ...bot })}
                  className="px-2 py-1 rounded-lg bg-sky-500/80 hover:bg-sky-400 text-slate-950 text-[10px] font-bold cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => deleteSmartBot(bot)}
                  className="p-1 rounded-lg bg-rose-800/80 hover:bg-rose-600 text-white cursor-pointer"
                  title="Delete bot"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>

              <div className="flex gap-1">
                <input
                  type="text"
                  value={chatDrafts[bot.id] || ''}
                  onChange={e => setChatDrafts(prev => ({ ...prev, [bot.id]: e.target.value }))}
                  placeholder={`Chat as ${bot.username}...`}
                  className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-900 border border-white/15 text-[11px] text-white"
                />
                <button
                  type="button"
                  disabled={busy || !(chatDrafts[bot.id] || '').trim()}
                  onClick={() => {
                    const txt = (chatDrafts[bot.id] || '').trim();
                    setChatDrafts(prev => ({ ...prev, [bot.id]: '' }));
                    runFleetCmd({ action: 'send_chat', botId: bot.id, text: txt }, `${bot.username} sent chat!`);
                  }}
                  className="px-2 py-1 rounded-lg bg-sky-500 text-slate-950 text-[10px] font-bold cursor-pointer disabled:opacity-40"
                >
                  Say
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {inspectingBot && (
        <BotInspectorModal
          bot={inspectingBot}
          status={botsState?.statuses.find(s => s.botId === inspectingBot.id)}
          catalogItems={botsState?.catalogItems || []}
          adminToken={adminToken}
          onClose={() => setInspectingBot(null)}
          onRunCmd={runFleetCmd}
          onStateChange={onStateChange}
          onFlash={onFlash}
          busy={busy}
        />
      )}
    </div>
  );
}

interface BotDetailedLogsPayload {
  botId: string;
  username: string;
  profile: {
    username: string;
    skin: string;
    level: number;
    xp: number;
    best: number;
    gold: number;
    blue: number;
    wins: number;
    playtimeMinutes: number;
    itemCount: number;
    inventory: Array<{ kind: string; id: string; name: string; qty: number }>;
  } | null;
  tradeLogs: Array<{
    id: string;
    ts: number;
    source: string;
    sectorOrRoom: string;
    sellerUsername: string;
    buyerUsername: string;
    sellerGaveItems?: Array<{ name?: string; id?: string }>;
    buyerGaveItems?: Array<{ name?: string; id?: string }>;
    sellerGaveGold?: number;
    buyerGaveGold?: number;
    sellerGaveBlue?: number;
    buyerGaveBlue?: number;
  }>;
  chatLogs: Array<{
    id: string;
    ts: number;
    room: string;
    username: string;
    text: string;
  }>;
  playerLogs: BotLogEntry[];
}

function BotInspectorModal({
  bot,
  status,
  catalogItems,
  adminToken,
  onClose,
  onRunCmd,
  onStateChange,
  onFlash,
  busy,
}: {
  bot: SmartBotConfig;
  status?: BotStatusSnapshot;
  catalogItems: BotCatalogItemSummary[];
  adminToken: string;
  onClose: () => void;
  onRunCmd: (body: Record<string, unknown>, label: string) => Promise<void>;
  onStateChange: (next: AdminBotsStatePayload) => void;
  onFlash: (msg: string) => void;
  busy: boolean;
}) {
  const [tab, setTab] = useState<'overview' | 'trades' | 'chat' | 'activity'>('overview');
  const [data, setData] = useState<BotDetailedLogsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [invBusy, setInvBusy] = useState(false);
  const [err, setErr] = useState('');
  const [inviteTarget, setInviteTarget] = useState('');
  const [chatMsg, setChatMsg] = useState('');
  const [goldDraft, setGoldDraft] = useState<number>(status?.gold ?? 0);
  const [blueDraft, setBlueDraft] = useState<number>(status?.blue ?? 0);
  const [itemSearch, setItemSearch] = useState('');
  const [selectedItemKey, setSelectedItemKey] = useState<string>('');

  const filteredCatalog = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    const list = q
      ? catalogItems.filter(it => it.name.toLowerCase().includes(q) || it.id.toLowerCase().includes(q) || it.kind.toLowerCase().includes(q))
      : catalogItems;
    return list.slice(0, 80);
  }, [catalogItems, itemSearch]);

  useEffect(() => {
    if (!selectedItemKey && filteredCatalog.length > 0) {
      setSelectedItemKey(filteredCatalog[0].key);
    }
  }, [filteredCatalog, selectedItemKey]);

  async function loadLogs() {
    setLoading(true);
    setErr('');
    try {
      const res = await apiFetch<BotDetailedLogsPayload>(
        `/api/admin/bots/fleet/logs?botId=${encodeURIComponent(bot.id)}`,
        { token: adminToken },
      );
      setData(res);
      if (res.profile) {
        setGoldDraft(res.profile.gold);
        setBlueDraft(res.profile.blue);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load bot logs');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadLogs();
  }, [bot.id]);

  async function trigger(body: Record<string, unknown>, label: string) {
    await onRunCmd({ ...body, botId: bot.id }, label);
    void loadLogs();
  }

  const p = data?.profile;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-slate-950/95 border-2 border-sky-400/60 shadow-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-gradient-to-r from-sky-900/60 via-slate-900 to-emerald-900/50 border-b border-white/15">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-display text-lg font-extrabold">
              <Bot className="w-5 h-5 text-emerald-300 shrink-0" />
              <span className="truncate">{bot.username}</span>
              <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[10px] font-extrabold uppercase text-sky-200">
                {bot.personality}
              </span>
              <StatusBadge status={status?.status || (bot.enabled ? 'online' : 'offline')} />
            </div>
            <div className="text-[11px] text-white/70 truncate mt-0.5">
              Room: {status?.location || bot.currentSector} · Bot ID: {bot.id}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadLogs()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white cursor-pointer"
              aria-label="Close Bot Inspector"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1.5 px-4 py-2 bg-black/35 border-b border-white/10 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${tab === 'overview' ? 'bg-sky-500 text-slate-950' : 'bg-white/5 text-white/75 hover:bg-white/10'}`}
          >
            Overview &amp; Actions
          </button>
          <button
            type="button"
            onClick={() => setTab('trades')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${tab === 'trades' ? 'bg-amber-400 text-slate-950' : 'bg-white/5 text-white/75 hover:bg-white/10'}`}
          >
            Trade Log ({data?.tradeLogs.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${tab === 'chat' ? 'bg-emerald-400 text-slate-950' : 'bg-white/5 text-white/75 hover:bg-white/10'}`}
          >
            Chat Log ({data?.chatLogs.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setTab('activity')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${tab === 'activity' ? 'bg-purple-400 text-slate-950' : 'bg-white/5 text-white/75 hover:bg-white/10'}`}
          >
            Player Log ({data?.playerLogs.length ?? 0})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {err && (
            <div className="p-2.5 rounded-xl bg-rose-900/50 border border-rose-500/60 text-rose-200 font-bold">
              {err}
            </div>
          )}

          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: 'Level / XP', val: `Lv.${p?.level ?? 1} (${p?.xp ?? 0} XP)` },
                  { label: 'Best SP Run', val: `${p?.best ?? 0}m` },
                  { label: 'Gold / TC', val: `${p?.gold ?? status?.gold ?? 0}g · ${p?.blue ?? status?.blue ?? 0} TC` },
                  { label: 'MP Wins / Time', val: `${p?.wins ?? 0} wins · ${p?.playtimeMinutes ?? 0}m` },
                ].map(card => (
                  <div key={card.label} className="rounded-xl bg-white/5 border border-white/15 p-3">
                    <div className="text-[10px] uppercase tracking-wider text-white/60 font-bold">{card.label}</div>
                    <div className="font-num text-sm font-extrabold text-sky-300 mt-1">{card.val}</div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-white/5 border border-white/15 p-3 space-y-2.5">
                <div className="font-display font-bold text-sm text-amber-300">Quick Live Controls</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void trigger({ action: 'run_singleplayer' }, `${bot.username} completed a Singleplayer run!`)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" /> Simulate SP Run
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void trigger({ action: 'post_offer' }, `${bot.username} posted & shouted an offer!`)}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                  >
                    Post Offer + Shout
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void trigger({ action: 'open_minigame_table', gameKind: 'coinflip' }, `${bot.username} opened a CoinFlip table!`)}
                    className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                  >
                    Open CoinFlip Table
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void trigger({ action: 'open_minigame_table', gameKind: 'rps' }, `${bot.username} opened an RPS table!`)}
                    className="px-3 py-1.5 rounded-lg bg-indigo-400 hover:bg-indigo-300 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                  >
                    Open RPS Table
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                  <input
                    type="text"
                    value={inviteTarget}
                    onChange={e => setInviteTarget(e.target.value)}
                    placeholder="Player username (blank = first online)"
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void trigger({ action: 'invite_race', targetUsername: inviteTarget.trim() }, `${bot.username} sent a Fast Lane invite!`)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    Invite Fast Lane
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void trigger({ action: 'invite_minigame', gameKind: 'coinflip', targetUsername: inviteTarget.trim() }, `${bot.username} sent a CoinFlip invite!`)}
                    className="px-2.5 py-1.5 rounded-lg bg-orange-400 hover:bg-orange-300 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                  >
                    Invite CoinFlip
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void trigger({ action: 'invite_minigame', gameKind: 'tictactoe', targetUsername: inviteTarget.trim() }, `${bot.username} sent a Tic-Tac-Toe invite!`)}
                    className="px-2.5 py-1.5 rounded-lg bg-teal-400 hover:bg-teal-300 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                  >
                    Invite TTT
                  </button>
                </div>

                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={chatMsg}
                    onChange={e => setChatMsg(e.target.value)}
                    placeholder={`Send message as ${bot.username}...`}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
                  />
                  <button
                    type="button"
                    disabled={busy || !chatMsg.trim()}
                    onClick={() => {
                      const txt = chatMsg.trim();
                      setChatMsg('');
                      void trigger({ action: 'send_chat', text: txt }, `${bot.username} said: "${txt}"`);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer disabled:opacity-40"
                  >
                    <Send className="w-3.5 h-3.5" /> Say
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-white/5 border border-white/15 p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-display font-bold text-sm text-sky-300">
                    Inventory &amp; Balance Editor ({p?.itemCount ?? 0} items)
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <label className="flex items-center gap-1 bg-slate-900 border border-white/15 rounded-lg px-2 py-1">
                      <span className="text-amber-300 font-bold">Gold</span>
                      <input
                        type="number"
                        min={0}
                        value={goldDraft}
                        onChange={e => setGoldDraft(Math.max(0, Number(e.target.value) || 0))}
                        className="w-20 bg-transparent text-white font-num font-bold outline-none"
                      />
                    </label>
                    <label className="flex items-center gap-1 bg-slate-900 border border-white/15 rounded-lg px-2 py-1">
                      <span className="text-sky-300 font-bold">TC</span>
                      <input
                        type="number"
                        min={0}
                        value={blueDraft}
                        onChange={e => setBlueDraft(Math.max(0, Number(e.target.value) || 0))}
                        className="w-16 bg-transparent text-white font-num font-bold outline-none"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={invBusy}
                      onClick={async () => {
                        setInvBusy(true);
                        try {
                          const next = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/inventory', {
                            method: 'POST',
                            token: adminToken,
                            body: { username: bot.username, action: 'set_balance', gold: goldDraft, blue: blueDraft },
                          });
                          onStateChange(next);
                          onFlash(`Updated ${bot.username}'s balance (${goldDraft}g / ${blueDraft} TC)`);
                          await loadLogs();
                        } catch (e) {
                          setErr(e instanceof Error ? e.message : 'Failed to update balance');
                        } finally {
                          setInvBusy(false);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                    >
                      Save Balance
                    </button>
                  </div>
                </div>

                {/* Grant Item Bar */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={e => setItemSearch(e.target.value)}
                    placeholder="Filter catalog items..."
                    className="w-40 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white text-[11px]"
                  />
                  <select
                    value={selectedItemKey}
                    onChange={e => setSelectedItemKey(e.target.value)}
                    className="flex-1 min-w-[180px] px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white text-[11px]"
                  >
                    {filteredCatalog.map(it => (
                      <option key={it.key} value={it.key}>
                        [{it.kind}] {it.name} ({it.rarity || 'normal'})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={invBusy || !selectedItemKey}
                    onClick={async () => {
                      const chosen = catalogItems.find(it => it.key === selectedItemKey);
                      if (!chosen) return;
                      setInvBusy(true);
                      try {
                        const next = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/inventory', {
                          method: 'POST',
                          token: adminToken,
                          body: { username: bot.username, action: 'grant_item', kind: chosen.kind, itemId: chosen.id },
                        });
                        onStateChange(next);
                        onFlash(`Added "${chosen.name}" to ${bot.username}`);
                        await loadLogs();
                      } catch (e) {
                        setErr(e instanceof Error ? e.message : 'Failed to grant item');
                      } finally {
                        setInvBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] cursor-pointer disabled:opacity-50"
                  >
                    <PackagePlus className="w-3.5 h-3.5" /> Add Item
                  </button>
                </div>

                {/* Current Inventory with 1-click Remove */}
                {(!p?.inventory || p.inventory.length === 0) ? (
                  <div className="text-white/55">No items in inventory.</div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {p.inventory.map(it => (
                      <span
                        key={`${it.kind}:${it.id}`}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-white/15 text-[11px] font-bold"
                      >
                        <span>{it.name}</span>
                        <span className="text-amber-300">×{it.qty}</span>
                        <button
                          type="button"
                          disabled={invBusy}
                          title={`Remove 1× ${it.name}`}
                          onClick={async () => {
                            setInvBusy(true);
                            try {
                              const next = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/inventory', {
                                method: 'POST',
                                token: adminToken,
                                body: { username: bot.username, action: 'revoke_item', kind: it.kind, itemId: it.id },
                              });
                              onStateChange(next);
                              onFlash(`Removed "${it.name}" from ${bot.username}`);
                              await loadLogs();
                            } catch (e) {
                              setErr(e instanceof Error ? e.message : 'Failed to remove item');
                            } finally {
                              setInvBusy(false);
                            }
                          }}
                          className="ml-0.5 text-rose-400 hover:text-rose-200 cursor-pointer disabled:opacity-40"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'trades' && (
            <div className="space-y-2">
              {(!data?.tradeLogs || data.tradeLogs.length === 0) ? (
                <div className="p-6 text-center text-white/55 bg-white/5 rounded-xl border border-white/10">
                  No completed trades recorded for {bot.username} yet.
                </div>
              ) : (
                data.tradeLogs.map(t => (
                  <div key={t.id} className="rounded-xl bg-white/5 border border-amber-400/25 p-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-amber-300">
                        {t.sellerUsername} ⇄ {t.buyerUsername}
                      </span>
                      <span className="text-white/55 font-num">{new Date(t.ts).toLocaleString()}</span>
                    </div>
                    <div className="text-[11px] text-white/80">
                      <span className="text-white/50">{t.source} · {t.sectorOrRoom}</span> — {t.sellerUsername} gave {t.sellerGaveGold || 0}g/{t.sellerGaveBlue || 0}TC ({(t.sellerGaveItems || []).map(x => x.name || x.id).join(', ') || 'no items'}) · {t.buyerUsername} gave {t.buyerGaveGold || 0}g/{t.buyerGaveBlue || 0}TC ({(t.buyerGaveItems || []).map(x => x.name || x.id).join(', ') || 'no items'})
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'chat' && (
            <div className="space-y-1.5">
              {(!data?.chatLogs || data.chatLogs.length === 0) ? (
                <div className="p-6 text-center text-white/55 bg-white/5 rounded-xl border border-white/10">
                  No chat messages logged for {bot.username} yet.
                </div>
              ) : (
                data.chatLogs.map(c => (
                  <div key={c.id} className="rounded-lg bg-white/5 border border-white/10 px-3 py-2 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="px-1.5 py-0.5 mr-2 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-extrabold uppercase text-emerald-200">
                        {c.room}
                      </span>
                      <span className="text-white">{c.text}</span>
                    </div>
                    <span className="text-[10px] text-white/50 font-num shrink-0">{new Date(c.ts).toLocaleTimeString()}</span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'activity' && (
            <div className="space-y-1.5">
              {(!data?.playerLogs || data.playerLogs.length === 0) ? (
                <div className="p-6 text-center text-white/55 bg-white/5 rounded-xl border border-white/10">
                  No activity logs recorded for {bot.username} yet.
                </div>
              ) : (
                data.playerLogs.map(l => (
                  <div key={l.id} className="rounded-lg bg-white/5 border border-white/10 px-3 py-2 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="px-1.5 py-0.5 mr-2 rounded bg-purple-500/20 border border-purple-400/40 text-[9px] font-extrabold uppercase text-purple-200">
                        {l.action}
                      </span>
                      <span className="text-white/90 font-bold mr-1.5">{l.location}</span>
                      <span className="text-white/75">{l.details}</span>
                    </div>
                    <span className="text-[10px] text-white/50 font-num shrink-0">{new Date(l.ts).toLocaleTimeString()}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// TAB A: REAL-TIME BOT MONITORING & LOGS
// ============================================================
export function BotMonitoringTab({
  adminToken,
  botsState,
  onStateChange,
  onFlash,
}: {
  adminToken: string;
  botsState: AdminBotsStatePayload | null;
  onStateChange: (next: AdminBotsStatePayload) => void;
  onFlash: (msg: string) => void;
}) {
  const [filterType, setFilterType] = useState<'all' | 'marketplace' | MiniGameKind>('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  async function refreshState() {
    setBusy(true);
    try {
      const next = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/state', { token: adminToken });
      onStateChange(next);
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Failed to refresh bot logs');
    } finally {
      setBusy(false);
    }
  }

  async function clearLogs() {
    setBusy(true);
    try {
      const res = await apiFetch<{ state: AdminBotsStatePayload }>('/api/admin/bots/logs/clear', {
        method: 'POST',
        token: adminToken,
      });
      if (res.state) onStateChange(res.state);
      onFlash('Cleared bot monitoring logs.');
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Failed to clear logs');
    } finally {
      setBusy(false);
    }
  }

  const logs = useMemo(() => {
    const raw = botsState?.logs || [];
    const q = search.trim().toLowerCase();
    return raw.filter(entry => {
      if (filterType !== 'all' && entry.botType !== filterType) return false;
      if (!q) return true;
      return (
        entry.botName.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.location.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q)
      );
    });
  }, [botsState?.logs, filterType, search]);

  return (
    <div className="space-y-4">
      {/* SMART BOT FLEET MANAGER (10+ ROAMING BOTS) */}
      <SmartFleetManager
        adminToken={adminToken}
        botsState={botsState}
        onStateChange={onStateChange}
        onFlash={onFlash}
      />

      {/* LIVE BOT STATUS CARDS */}
      <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base sm:text-lg font-bold text-amber-300 flex items-center gap-2">
            <Activity className="w-5 h-5" />
            <span>Live Bot Fleet Status ({botsState?.statuses.length || 0})</span>
          </h3>
          <button
            type="button"
            onClick={refreshState}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(botsState?.statuses || []).map(bot => (
            <div
              key={bot.botId}
              className="rounded-xl bg-black/35 border border-white/20 p-3 flex flex-col justify-between gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-white flex items-center gap-1.5 truncate">
                    <Bot className="w-4 h-4 text-sky-300 shrink-0" />
                    <span className="truncate">{bot.name}</span>
                  </div>
                  <div className="text-[11px] text-white/70 truncate mt-0.5">{bot.location}</div>
                </div>
                <StatusBadge status={bot.status} />
              </div>
              <div className="flex items-center justify-between text-xs font-num pt-1 border-t border-white/10">
                <span className="text-amber-300 font-bold">🪙 {bot.gold} · 💎 {bot.blue}</span>
                <span className="text-sky-200 font-bold">🎒 {bot.itemCount} item(s)</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* REAL-TIME BOT ACTIVITY LOGS TABLE */}
      <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base sm:text-lg font-bold text-amber-300 flex items-center gap-2">
            <Bot className="w-5 h-5" />
            <span>Real-Time Bot Activity Log ({logs.length})</span>
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterType}
              onChange={e => setFilterType(e.target.value as typeof filterType)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-white/25 text-xs font-bold text-white"
            >
              <option value="all">All Bots</option>
              <option value="marketplace">Marketplace Bot</option>
              <option value="coinflip">CoinFlip Bot</option>
              <option value="tictactoe">Tic-Tac-Toe Bot</option>
              <option value="dotsandboxes">Dots & Boxes Bot</option>
              <option value="mills">Mills Bot</option>
              <option value="rps">RPS Bot</option>
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-white/50 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search logs..."
                className="pl-7 pr-3 py-1.5 rounded-xl bg-slate-900 border border-white/25 text-xs text-white w-40 sm:w-52"
              />
            </div>
            <button
              type="button"
              onClick={clearLogs}
              disabled={busy}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[460px] overflow-y-auto game-scroll rounded-xl border border-white/15 bg-black/35">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-950/95 text-amber-300 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="px-3 py-2.5 border-b border-white/15">Timestamp</th>
                <th className="px-3 py-2.5 border-b border-white/15">Bot</th>
                <th className="px-3 py-2.5 border-b border-white/15">Scope</th>
                <th className="px-3 py-2.5 border-b border-white/15">Status</th>
                <th className="px-3 py-2.5 border-b border-white/15">Action</th>
                <th className="px-3 py-2.5 border-b border-white/15">Room / Sector</th>
                <th className="px-3 py-2.5 border-b border-white/15">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-white/60">
                    No bot events logged yet for this filter.
                  </td>
                </tr>
              ) : (
                logs.map(entry => (
                  <tr key={entry.id} className="hover:bg-white/5">
                    <td className="px-3 py-2 font-num text-white/70 whitespace-nowrap">
                      {new Date(entry.ts).toLocaleTimeString()}
                    </td>
                    <td className="px-3 py-2 font-bold text-white whitespace-nowrap">{entry.botName}</td>
                    <td className="px-3 py-2 uppercase text-[10px] font-bold text-sky-300 whitespace-nowrap">
                      {entry.botType}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <StatusBadge status={entry.status} />
                    </td>
                    <td className="px-3 py-2 font-bold text-amber-200 whitespace-nowrap">{entry.action}</td>
                    <td className="px-3 py-2 text-white/80 whitespace-nowrap">{entry.location}</td>
                    <td className="px-3 py-2 text-white/85 min-w-[220px]">{entry.details}</td>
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

// ============================================================
// TAB B: MARKETPLACE BOT CONFIGURATION, PRICING & COMMANDS
// ============================================================
export function MarketBotTab({
  adminToken,
  botsState,
  liveOffers,
  onStateChange,
  onFlash,
}: {
  adminToken: string;
  botsState: AdminBotsStatePayload | null;
  liveOffers: MarketplaceOffer[];
  onStateChange: (next: AdminBotsStatePayload) => void;
  onFlash: (msg: string) => void;
}) {
  const serverCfg = botsState?.config.market;
  const botStatus = botsState?.statuses.find(s => s.kind === 'marketplace') || null;
  const skins = getEffectiveSkins().filter(s => s.id !== 'stick_white');

  const isDirtyRef = useRef(false);
  const walletDirtyRef = useRef(false);
  const [draft, setDraft] = useState<MarketBotConfig | null>(null);
  const [itemSearch, setItemSearch] = useState('');
  const [itemFilterCat, setItemFilterCat] = useState<'all' | BotItemCategoryKey>('all');
  const [walletGold, setWalletGold] = useState(8000);
  const [walletBlue, setWalletBlue] = useState(120);
  const [grantKind, setGrantKind] = useState<BotItemCategoryKey>('head');
  const [grantItemId, setGrantItemId] = useState('');
  const [blacklistSelectId, setBlacklistSelectId] = useState('');
  const [cmdSector, setCmdSector] = useState<MarketplaceSectorId>('sector-a');
  const [cmdOfferId, setCmdOfferId] = useState('');
  const [cmdChatText, setCmdChatText] = useState('');
  const [cmdOfferNote, setCmdOfferNote] = useState('');
  const [busy, setBusy] = useState(false);

  // All-Bots Control Switcher state ('market' = main MarketBot, otherwise smart bot id)
  const [selectedBotKey, setSelectedBotKey] = useState<string>('market');
  const [fleetMoveDest, setFleetMoveDest] = useState<SmartBotConfig['currentSector']>('sector-a');
  const [fleetChatInput, setFleetChatInput] = useState('');
  const [fleetTargetPlayer, setFleetTargetPlayer] = useState('');
  const [fleetGameKind, setFleetGameKind] = useState<MiniGameKind>('coinflip');
  const [fleetGold, setFleetGold] = useState(4200);
  const [fleetBlue, setFleetBlue] = useState(90);
  const [fleetInvSearch, setFleetInvSearch] = useState('');
  const [fleetAddKey, setFleetAddKey] = useState('');
  const [fleetBusy, setFleetBusy] = useState(false);

  const smartBotsList = botsState?.config.smartBots || [];
  const selectedSmartBot = selectedBotKey !== 'market' ? smartBotsList.find(b => b.id === selectedBotKey) || null : null;
  const selectedSmartStatus = selectedSmartBot
    ? botsState?.statuses.find(s => s.botId === selectedSmartBot.id) || null
    : null;

  useEffect(() => {
    if (selectedSmartStatus) {
      setFleetGold(selectedSmartStatus.gold);
      setFleetBlue(selectedSmartStatus.blue);
      setFleetMoveDest((selectedSmartStatus.currentSector || selectedSmartBot?.currentSector || 'sector-a') as SmartBotConfig['currentSector']);
    }
  }, [selectedSmartStatus?.botId, selectedSmartStatus?.gold, selectedSmartStatus?.blue]);

  const fleetCatalogOptions = useMemo(() => {
    const q = fleetInvSearch.trim().toLowerCase();
    const list = botsState?.catalogItems || [];
    if (!q) return list.slice(0, 120);
    return list.filter(it => it.name.toLowerCase().includes(q) || it.id.toLowerCase().includes(q) || it.kind.toLowerCase().includes(q)).slice(0, 120);
  }, [botsState?.catalogItems, fleetInvSearch]);

  useEffect(() => {
    if (fleetCatalogOptions.length > 0 && !fleetCatalogOptions.some(x => x.key === fleetAddKey)) {
      setFleetAddKey(fleetCatalogOptions[0].key);
    }
  }, [fleetCatalogOptions, fleetAddKey]);

  async function runSmartCmd(botId: string, action: string, extra?: Record<string, unknown>) {
    setFleetBusy(true);
    try {
      const res = await apiFetch<{ state?: AdminBotsStatePayload }>('/api/admin/bots/fleet/command', {
        method: 'POST',
        token: adminToken,
        body: { action, botId, ...extra },
      });
      if (res.state) onStateChange(res.state);
      onFlash(`Bot command executed: ${action}`);
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Bot command failed');
    } finally {
      setFleetBusy(false);
    }
  }

  async function runSmartInv(
    username: string,
    payload: { action: 'set_balance'; gold: number; blue: number } | { action: 'grant_item' | 'revoke_item'; kind: string; itemId: string },
  ) {
    setFleetBusy(true);
    try {
      const next = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/inventory', {
        method: 'POST',
        token: adminToken,
        body: { username, ...payload },
      });
      onStateChange(next);
      onFlash(
        payload.action === 'set_balance'
          ? `Updated ${username} balance (${payload.gold}g / ${payload.blue} TC)`
          : payload.action === 'grant_item'
            ? `Added ${payload.kind}:${payload.itemId} to ${username}`
            : `Removed ${payload.kind}:${payload.itemId} from ${username}`,
      );
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Inventory update failed');
    } finally {
      setFleetBusy(false);
    }
  }

  useEffect(() => {
    if (serverCfg && !isDirtyRef.current) {
      const parsed = JSON.parse(JSON.stringify(serverCfg)) as MarketBotConfig;
      if (!Array.isArray(parsed.blacklist)) parsed.blacklist = [];
      if (typeof parsed.volatilityMultiplier !== 'number' || !Number.isFinite(parsed.volatilityMultiplier)) {
        parsed.volatilityMultiplier = 1.0;
      }
      setDraft(parsed);
    }
  }, [serverCfg]);

  useEffect(() => {
    if (botStatus && !walletDirtyRef.current) {
      setWalletGold(botStatus.gold);
      setWalletBlue(botStatus.blue);
    }
  }, [botStatus?.gold, botStatus?.blue]);

  const catalogByKind = useMemo(() => {
    const list = botsState?.catalogItems || [];
    return list.filter(x => x.kind === grantKind);
  }, [botsState?.catalogItems, grantKind]);

  useEffect(() => {
    if (catalogByKind.length > 0 && !catalogByKind.some(x => x.id === grantItemId)) {
      setGrantItemId(catalogByKind[0].id);
    }
  }, [catalogByKind, grantItemId]);

  useEffect(() => {
    if (botsState?.catalogItems && botsState.catalogItems.length > 0 && !blacklistSelectId) {
      setBlacklistSelectId(botsState.catalogItems[0].id);
    }
  }, [botsState?.catalogItems, blacklistSelectId]);

  const addToBlacklist = (itemId: string) => {
    if (!draft || !itemId) return;
    const current = draft.blacklist || [];
    if (!current.includes(itemId)) {
      setDraft({ ...draft, blacklist: [...current, itemId] });
    }
  };

  const removeFromBlacklist = (itemId: string) => {
    if (!draft) return;
    const current = draft.blacklist || [];
    setDraft({ ...draft, blacklist: current.filter(x => x !== itemId) });
  };

  if (!draft) {
    return (
      <div className="bg-white/15 rounded-2xl p-6 text-center text-sm text-white/80">
        Loading Marketplace Bot configuration...
      </div>
    );
  }

  async function saveMarketConfig(nextCfg: MarketBotConfig) {
    setBusy(true);
    try {
      const updated = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/market/config', {
        method: 'POST',
        token: adminToken,
        body: nextCfg,
      });
      onStateChange(updated);
      onFlash('Marketplace Bot configuration & pricing rules saved!');
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Failed to save Marketplace Bot config');
    } finally {
      setBusy(false);
    }
  }

  async function saveWalletBalance() {
    if (!draft) return;
    setBusy(true);
    try {
      const updated = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/inventory', {
        method: 'POST',
        token: adminToken,
        body: {
          username: draft.botUsername,
          action: 'set_balance',
          gold: walletGold,
          blue: walletBlue,
        },
      });
      onStateChange(updated);
      onFlash(`Updated ${draft.botUsername} wallet to ${walletGold}g / ${walletBlue}b`);
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Failed to update bot balance');
    } finally {
      setBusy(false);
    }
  }

  async function grantOrRevokeItem(action: 'grant_item' | 'revoke_item', kind: string, itemId: string) {
    if (!draft || !kind || !itemId) return;
    setBusy(true);
    try {
      const updated = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/inventory', {
        method: 'POST',
        token: adminToken,
        body: { username: draft.botUsername, action, kind, itemId },
      });
      onStateChange(updated);
      onFlash(action === 'grant_item' ? `Added ${kind}:${itemId} to bot` : `Removed ${kind}:${itemId} from bot`);
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Failed to modify bot inventory');
    } finally {
      setBusy(false);
    }
  }

  async function runMarketCommand(action: string, extra?: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await apiFetch<{ state?: AdminBotsStatePayload }>('/api/admin/bots/command', {
        method: 'POST',
        token: adminToken,
        body: { scope: 'market', action, sectorId: cmdSector, ...extra },
      });
      if (res.state) onStateChange(res.state);
      onFlash(`Marketplace Bot executed: ${action}`);
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Command failed');
    } finally {
      setBusy(false);
    }
  }

  const updateCatRule = (cat: BotItemCategoryKey, patch: Partial<BotCategoryRule>) => {
    setDraft(prev => {
      if (!prev) return prev;
      const cur = prev.categories[cat] || { enabled: true, minPct: 85, maxPct: 120 };
      return {
        ...prev,
        categories: {
          ...prev.categories,
          [cat]: { ...cur, ...patch },
        },
      };
    });
  };

  const updateItemRule = (key: string, patch: Partial<BotItemRule>) => {
    setDraft(prev => {
      if (!prev) return prev;
      const cur = prev.itemRules[key] || { key, allowed: true };
      return {
        ...prev,
        itemRules: {
          ...prev.itemRules,
          [key]: { ...cur, ...patch, key },
        },
      };
    });
  };

  const filteredCatalog = (botsState?.catalogItems || []).filter(it => {
    if (itemFilterCat !== 'all' && it.kind !== itemFilterCat) return false;
    const q = itemSearch.trim().toLowerCase();
    if (!q) return true;
    return it.name.toLowerCase().includes(q) || it.id.toLowerCase().includes(q) || it.kind.toLowerCase().includes(q);
  });

  const humanOffers = liveOffers.filter(o => o.makerUsername.toLowerCase() !== draft.botUsername.toLowerCase());

  return (
    <div className="space-y-4">
      {/* 0. ALL BOTS FLEET COMMAND & INVENTORY SWITCHER */}
      <div className="bg-slate-950/75 backdrop-blur-sm border border-sky-400/40 rounded-2xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="w-5 h-5 text-sky-300" />
            <div>
              <h3 className="font-display text-base font-extrabold text-sky-300">
                All Bots Command Center ({1 + smartBotsList.length} Bots)
              </h3>
              <p className="text-[11px] text-white/65">
                Pick any bot below (MarketBot or any Smart Bot) to command it, move rooms, edit Gold/TC, or add/remove items.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold text-[11px]">
            {botsState?.statuses.filter(s => s.status !== 'offline').length || 0} Online Now
          </span>
        </div>

        {/* Selectable Bot Roster Pills */}
        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto game-scroll p-1.5 rounded-xl bg-black/35 border border-white/10">
          <button
            type="button"
            onClick={() => setSelectedBotKey('market')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-bold border transition-all cursor-pointer ${
              selectedBotKey === 'market'
                ? 'bg-amber-400 text-slate-950 border-white shadow'
                : 'bg-white/5 text-white/85 border-white/15 hover:bg-white/10'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${draft.enabled ? 'bg-emerald-400' : 'bg-rose-400'}`} />
            <span>⭐ {draft.botUsername}</span>
            <span className="opacity-70 text-[10px]">({botStatus?.gold ?? 0}g)</span>
          </button>

          {smartBotsList.map(sb => {
            const st = botsState?.statuses.find(s => s.botId === sb.id);
            const active = selectedBotKey === sb.id;
            const online = st && st.status !== 'offline';
            return (
              <button
                key={sb.id}
                type="button"
                onClick={() => setSelectedBotKey(sb.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-bold border transition-all cursor-pointer ${
                  active
                    ? 'bg-sky-400 text-slate-950 border-white shadow'
                    : 'bg-white/5 text-white/85 border-white/15 hover:bg-white/10'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${online ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                <span>{sb.username}</span>
                <span className="opacity-70 text-[10px]">
                  {st ? `${st.gold}g · ${st.itemCount}📦` : sb.currentSector}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected SMART BOT live controls & inventory editor */}
        {selectedSmartBot ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
            {/* Commands */}
            <div className="lg:col-span-6 rounded-xl bg-black/35 border border-white/15 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-display font-extrabold text-sm text-sky-300">{selectedSmartBot.username}</span>
                  {selectedSmartStatus && <StatusBadge status={selectedSmartStatus.status} />}
                  <span className="text-[11px] text-white/60">@{selectedSmartStatus?.location || selectedSmartBot.currentSector}</span>
                </div>
                <button
                  type="button"
                  disabled={fleetBusy}
                  onClick={() => runSmartCmd(selectedSmartBot.id, 'toggle_enabled')}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                    selectedSmartBot.enabled ? 'bg-rose-600/80 hover:bg-rose-500 text-white' : 'bg-emerald-500 text-slate-950'
                  }`}
                >
                  {selectedSmartBot.enabled ? 'Set Offline' : 'Set Online'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={fleetMoveDest}
                  onChange={e => setFleetMoveDest(e.target.value as SmartBotConfig['currentSector'])}
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white font-bold"
                >
                  <option value="sector-a">Market A</option>
                  <option value="sector-b">Market B</option>
                  <option value="sector-c">Market C</option>
                  <option value="plaza-coinflip">CoinFlip Plaza</option>
                  <option value="plaza-rps">RPS Plaza</option>
                  <option value="plaza-tictactoe">Tic-Tac-Toe Plaza</option>
                </select>
                <button
                  type="button"
                  disabled={fleetBusy}
                  onClick={() => runSmartCmd(selectedSmartBot.id, 'move_sector', { sectorId: fleetMoveDest })}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer"
                >
                  Move
                </button>
                <button
                  type="button"
                  disabled={fleetBusy}
                  onClick={() => runSmartCmd(selectedSmartBot.id, 'post_offer', { sectorId: fleetMoveDest })}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer"
                >
                  Post Offer
                </button>
                <button
                  type="button"
                  disabled={fleetBusy}
                  onClick={() => runSmartCmd(selectedSmartBot.id, 'enter_offer')}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold cursor-pointer"
                >
                  Join Player Offer
                </button>
                <button
                  type="button"
                  disabled={fleetBusy}
                  onClick={() => runSmartCmd(selectedSmartBot.id, 'leave_offer')}
                  className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold cursor-pointer"
                >
                  Leave Offer
                </button>
                <button
                  type="button"
                  disabled={fleetBusy}
                  onClick={() => runSmartCmd(selectedSmartBot.id, 'accept_offer')}
                  className="px-2.5 py-1.5 rounded-lg bg-teal-400 hover:bg-teal-300 text-slate-950 font-bold cursor-pointer"
                >
                  Accept Trade
                </button>
                <button
                  type="button"
                  disabled={fleetBusy}
                  onClick={() => runSmartCmd(selectedSmartBot.id, 'run_singleplayer')}
                  className="px-2.5 py-1.5 rounded-lg bg-purple-500 hover:bg-purple-400 text-white font-bold cursor-pointer"
                >
                  Simulate SP Run
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <input
                  type="text"
                  value={fleetTargetPlayer}
                  onChange={e => setFleetTargetPlayer(e.target.value)}
                  placeholder="Player to invite (blank = first online)"
                  className="flex-1 min-w-[140px] px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
                />
                <select
                  value={fleetGameKind}
                  onChange={e => setFleetGameKind(e.target.value as MiniGameKind)}
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white font-bold"
                >
                  {MINIGAME_META.map(m => (
                    <option key={m.kind} value={m.kind}>{m.icon} {m.label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={fleetBusy}
                  onClick={() => runSmartCmd(selectedSmartBot.id, 'open_minigame_table', { gameKind: fleetGameKind })}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-bold cursor-pointer"
                >
                  Open Table
                </button>
                <button
                  type="button"
                  disabled={fleetBusy}
                  onClick={() => runSmartCmd(selectedSmartBot.id, 'invite_race', { targetUsername: fleetTargetPlayer })}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold cursor-pointer"
                >
                  Invite Race
                </button>
                <button
                  type="button"
                  disabled={fleetBusy}
                  onClick={() => runSmartCmd(selectedSmartBot.id, 'invite_minigame', { targetUsername: fleetTargetPlayer, gameKind: fleetGameKind })}
                  className="px-2.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-white font-bold cursor-pointer"
                >
                  Invite MG
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={fleetChatInput}
                  onChange={e => setFleetChatInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && fleetChatInput.trim()) {
                      runSmartCmd(selectedSmartBot.id, 'send_chat', { text: fleetChatInput.trim() });
                      setFleetChatInput('');
                    }
                  }}
                  placeholder={`Make ${selectedSmartBot.username} say something in chat...`}
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
                />
                <button
                  type="button"
                  disabled={fleetBusy || !fleetChatInput.trim()}
                  onClick={() => {
                    runSmartCmd(selectedSmartBot.id, 'send_chat', { text: fleetChatInput.trim() });
                    setFleetChatInput('');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" /> Say
                </button>
              </div>
            </div>

            {/* Balance & Inventory Editor */}
            <div className="lg:col-span-6 rounded-xl bg-black/35 border border-white/15 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-amber-300 flex items-center gap-1.5">
                  <Coins className="w-4 h-4" /> Balance & Inventory ({selectedSmartStatus?.itemCount ?? 0} items)
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    value={fleetGold}
                    onChange={e => setFleetGold(Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 px-2 py-1 rounded-lg bg-slate-900 border border-amber-400/40 text-amber-300 font-num font-bold text-center"
                    title="Gold"
                  />
                  <input
                    type="number"
                    min={0}
                    value={fleetBlue}
                    onChange={e => setFleetBlue(Math.max(0, Number(e.target.value) || 0))}
                    className="w-16 px-2 py-1 rounded-lg bg-slate-900 border border-sky-400/40 text-sky-300 font-num font-bold text-center"
                    title="Blue TC"
                  />
                  <button
                    type="button"
                    disabled={fleetBusy}
                    onClick={() => runSmartInv(selectedSmartBot.username, { action: 'set_balance', gold: fleetGold, blue: fleetBlue })}
                    className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  value={fleetInvSearch}
                  onChange={e => setFleetInvSearch(e.target.value)}
                  placeholder="Search item to add..."
                  className="w-36 px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
                />
                <select
                  value={fleetAddKey}
                  onChange={e => setFleetAddKey(e.target.value)}
                  className="flex-1 min-w-[140px] px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
                >
                  {fleetCatalogOptions.map(it => (
                    <option key={it.key} value={it.key}>
                      {it.name} [{it.kind}] ({it.baseGoldValue}g)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={fleetBusy || !fleetAddKey}
                  onClick={() => {
                    const item = fleetCatalogOptions.find(x => x.key === fleetAddKey);
                    if (!item) return;
                    runSmartInv(selectedSmartBot.username, { action: 'grant_item', kind: item.kind, itemId: item.id });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                >
                  <PackagePlus className="w-3.5 h-3.5" /> Add
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto game-scroll pt-0.5">
                {(selectedSmartStatus?.inventory || []).length === 0 ? (
                  <span className="text-white/45 italic text-[11px]">No items in inventory yet.</span>
                ) : (
                  (selectedSmartStatus?.inventory || []).map(it => (
                    <span
                      key={`${it.kind}:${it.id}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/10 border border-white/15 text-[11px]"
                    >
                      <span className="text-white/90 font-semibold">{it.name}</span>
                      <span className="text-white/45 text-[9px] uppercase">{it.kind}</span>
                      <button
                        type="button"
                        disabled={fleetBusy}
                        onClick={() => runSmartInv(selectedSmartBot.username, { action: 'revoke_item', kind: it.kind, itemId: it.id })}
                        className="text-rose-300 hover:text-rose-100 cursor-pointer ml-0.5"
                        title={`Remove ${it.name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-[11px] text-amber-100 flex flex-wrap items-center justify-between gap-2">
            <span>
              Viewing main <strong className="text-amber-300">{draft.botUsername}</strong>. Configure its global pricing, blacklist, sectors &amp; wallet below — or click any Smart Bot pill above to command it directly.
            </span>
          </div>
        )}
      </div>

      {/* 1. PROFILE, PRESENCE & BEHAVIOR */}
      <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Store className="w-5 h-5 text-amber-300" />
            <h3 className="font-display text-lg font-bold text-amber-300">Marketplace Bot Control</h3>
            {botStatus && <StatusBadge status={botStatus.status} />}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => saveMarketConfig(draft)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 font-display font-bold text-xs cursor-pointer shadow disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> Save All Market Bot Settings
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">
            <span className="font-bold text-white/80">Bot Online Status</span>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, enabled: !draft.enabled })}
              className={`w-full py-2 px-3 rounded-xl font-bold flex items-center justify-between cursor-pointer border ${
                draft.enabled
                  ? 'bg-emerald-600/35 border-emerald-400 text-emerald-200'
                  : 'bg-rose-700/35 border-rose-400 text-rose-200'
              }`}
            >
              <span>{draft.enabled ? 'ONLINE in Marketplace' : 'OFFLINE'}</span>
              {draft.enabled ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
            </button>
          </label>

          <label className="space-y-1">
            <span className="font-bold text-white/80">Bot Display Name</span>
            <input
              type="text"
              value={draft.botUsername}
              onChange={e => setDraft({ ...draft, botUsername: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/25 text-white font-bold"
            />
          </label>

          <label className="space-y-1">
            <span className="font-bold text-white/80">Bot Skin</span>
            <select
              value={draft.skin}
              onChange={e => setDraft({ ...draft, skin: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/25 text-white font-bold"
            >
              {skins.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-bold text-white/80">1 Blue Coin = Gold Value</span>
            <input
              type="number"
              min={1}
              max={1000}
              value={draft.blueToGoldRate}
              onChange={e => setDraft({ ...draft, blueToGoldRate: Math.max(1, Number(e.target.value) || 25) })}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/25 text-amber-300 font-num font-bold"
            />
          </label>

          <div className="space-y-1 md:col-span-2">
            <span className="font-bold text-white/80">Greeting / Chat Phrase</span>
            <input
              type="text"
              value={draft.greetingText}
              onChange={e => setDraft({ ...draft, greetingText: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/25 text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
          <span className="font-bold text-white/80">Active Sectors:</span>
          {SECTORS.map(sec => {
            const active = draft.sectors.includes(sec.id);
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => {
                  const next = active
                    ? draft.sectors.filter(s => s !== sec.id)
                    : [...draft.sectors, sec.id];
                  setDraft({ ...draft, sectors: next.length > 0 ? next : [sec.id] });
                }}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer border ${
                  active ? 'bg-amber-400 text-slate-950 border-white' : 'bg-black/30 text-white/75 border-white/20'
                }`}
              >
                {sec.label}
              </button>
            );
          })}

          <label className="inline-flex items-center gap-1.5 ml-auto cursor-pointer bg-black/30 px-3 py-1.5 rounded-xl border border-white/20">
            <input
              type="checkbox"
              checked={draft.autoRespondOffers}
              onChange={e => setDraft({ ...draft, autoRespondOffers: e.target.checked })}
            />
            <span className="font-bold">Auto-Join Player Offers</span>
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer bg-black/30 px-3 py-1.5 rounded-xl border border-white/20">
            <input
              type="checkbox"
              checked={draft.autoPostOffers}
              onChange={e => setDraft({ ...draft, autoPostOffers: e.target.checked })}
            />
            <span className="font-bold">Auto-Post Offers</span>
          </label>
        </div>
      </div>

      {/* 2. AUTOMATED TRADING LOGIC (BLACKLIST & VOLATILITY MULTIPLIER) */}
      <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-amber-300" />
            <div>
              <h3 className="font-display text-base font-bold text-amber-300">
                Automated Trading Logic
              </h3>
              <p className="text-[11px] text-white/75">
                Configure profit margin volatility multipliers and manage the blacklist of high-value items the bot must never trade.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => saveMarketConfig(draft)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer shadow disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> Save Trading Logic
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Volatility Multiplier */}
          <div className="md:col-span-5 bg-black/35 rounded-xl border border-white/20 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white text-xs">Volatility Multiplier</span>
              <span className="px-2 py-0.5 rounded-md font-num font-extrabold text-xs bg-amber-400 text-slate-950">
                {(draft.volatilityMultiplier || 1.0).toFixed(1)}x
              </span>
            </div>
            <p className="text-[11px] text-white/70">
              Dynamically scales acceptable trade profit margins. Multipliers &gt; 1.0x require players to offer higher value when buying bot items.
            </p>
            <div className="flex items-center gap-3 pt-1">
              <span className="text-[10px] text-white/60 font-num">0.2x</span>
              <input
                type="range"
                min={0.2}
                max={5.0}
                step={0.1}
                value={draft.volatilityMultiplier || 1.0}
                onChange={e =>
                  setDraft({
                    ...draft,
                    volatilityMultiplier: Math.max(0.2, Math.min(5.0, Number(e.target.value) || 1.0)),
                  })
                }
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span className="text-[10px] text-white/60 font-num">5.0x</span>
              <input
                type="number"
                min={0.2}
                max={5.0}
                step={0.1}
                value={draft.volatilityMultiplier || 1.0}
                onChange={e =>
                  setDraft({
                    ...draft,
                    volatilityMultiplier: Math.max(0.2, Math.min(5.0, Number(e.target.value) || 1.0)),
                  })
                }
                className="w-16 px-2 py-1 rounded-lg bg-slate-900 border border-white/20 text-amber-300 font-num font-bold text-xs text-center"
              />
            </div>
          </div>

          {/* High-Value Item Blacklist */}
          <div className="md:col-span-7 bg-black/35 rounded-xl border border-white/20 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-white text-xs flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                High-Value Item Blacklist ({draft.blacklist?.length || 0})
              </span>
              {draft.blacklist && draft.blacklist.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, blacklist: [] })}
                  className="text-[10px] text-rose-300 hover:text-rose-200 underline cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>
            <p className="text-[11px] text-white/70">
              The bot will <strong className="text-rose-300">never</strong> offer or accept blacklisted items in marketplace trades.
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <select
                value={blacklistSelectId}
                onChange={e => setBlacklistSelectId(e.target.value)}
                className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-xs text-white"
              >
                {(botsState?.catalogItems || []).map(item => (
                  <option key={item.key} value={item.id}>
                    {item.name} [{item.kind}] ({item.baseGoldValue}g)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  if (blacklistSelectId) addToBlacklist(blacklistSelectId);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add to Blacklist
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto game-scroll pt-1">
              {!draft.blacklist || draft.blacklist.length === 0 ? (
                <div className="text-[11px] text-white/50 italic py-1">No items blacklisted. All allowed items can be traded.</div>
              ) : (
                draft.blacklist.map(id => {
                  const catItem = botsState?.catalogItems.find(x => x.id === id || x.key === id);
                  const label = catItem ? `${catItem.name} (${catItem.kind})` : id;
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs font-semibold"
                    >
                      <span>{label}</span>
                      <button
                        type="button"
                        onClick={() => removeFromBlacklist(id)}
                        className="p-0.5 hover:bg-rose-800 rounded text-rose-300 hover:text-white cursor-pointer ml-1"
                        title="Remove from blacklist"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 3. CATEGORY TOGGLES & MIN/MAX TRADE PRICE BOUNDS */}
      <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-amber-300">
              Item Category Trade Rules &amp; Price Bounds (% of Base Item Value)
            </h3>
            <p className="text-[11px] text-white/75">
              Toggle which categories the Marketplace Bot may trade and set custom Min/Max percentage bounds (bot never gives items for free).
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => saveMarketConfig(draft)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> Apply Category Rules
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          {ALL_CATEGORIES.map(cat => {
            const rule = draft.categories[cat.key] || { enabled: true, minPct: 85, maxPct: 120 };
            return (
              <div
                key={cat.key}
                className={`rounded-xl border p-3 space-y-2 ${
                  rule.enabled ? 'bg-black/35 border-emerald-400/45' : 'bg-black/50 border-rose-500/45 opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">{cat.label}</span>
                  <button
                    type="button"
                    onClick={() => updateCatRule(cat.key, { enabled: !rule.enabled })}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold cursor-pointer ${
                      rule.enabled ? 'bg-emerald-500 text-slate-950' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {rule.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-white/65">Min %</span>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={rule.minPct}
                      onChange={e => updateCatRule(cat.key, { minPct: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-full px-2 py-1 rounded-lg bg-slate-900 border border-white/20 text-amber-300 font-num font-bold"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-white/65">Max %</span>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={rule.maxPct}
                      onChange={e => updateCatRule(cat.key, { maxPct: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-full px-2 py-1 rounded-lg bg-slate-900 border border-white/20 text-emerald-300 font-num font-bold"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. PER-ITEM VALUATION & ALLOWLIST + BOT INVENTORY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Per-item valuation overrides */}
        <div className="lg:col-span-7 bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-amber-300">
              Individual Item Valuations &amp; Allowlist
            </h3>
            <div className="flex items-center gap-1.5">
              <select
                value={itemFilterCat}
                onChange={e => setItemFilterCat(e.target.value as typeof itemFilterCat)}
                className="px-2 py-1 rounded-lg bg-slate-900 border border-white/20 text-xs text-white"
              >
                <option value="all">All Categories</option>
                {ALL_CATEGORIES.map(c => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={itemSearch}
                onChange={e => setItemSearch(e.target.value)}
                placeholder="Search item..."
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-white/20 text-xs text-white w-36"
              />
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto game-scroll rounded-xl border border-white/15 bg-black/35 divide-y divide-white/10 text-xs">
            {filteredCatalog.map(it => {
              const rule = draft.itemRules[it.key];
              const allowed = rule ? rule.allowed : true;
              const customVal = rule?.customValueGold ?? '';
              return (
                <div key={it.key} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      {it.name} <span className="text-[10px] text-sky-300 uppercase">[{it.kind}]</span>
                    </div>
                    <div className="text-[10px] text-white/65">
                      Catalog base: {it.baseGoldValue} Gold ({it.basePrice} {it.baseCurrency})
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      placeholder={String(it.baseGoldValue)}
                      value={customVal}
                      onChange={e => {
                        const raw = e.target.value;
                        updateItemRule(it.key, {
                          customValueGold: raw === '' ? undefined : Math.max(1, Number(raw) || 1),
                        });
                      }}
                      title="Custom Gold base valuation"
                      className="w-20 px-2 py-1 rounded-lg bg-slate-900 border border-white/20 text-amber-300 font-num font-bold text-right"
                    />
                    <button
                      type="button"
                      onClick={() => updateItemRule(it.key, { allowed: !allowed })}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                        allowed ? 'bg-emerald-500 text-slate-950' : 'bg-rose-600 text-white'
                      }`}
                    >
                      {allowed ? 'Tradeable' : 'Blocked'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => saveMarketConfig(draft)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> Save Item Rules
            </button>
          </div>
        </div>

        {/* Bot Wallet & Inventory */}
        <div className="lg:col-span-5 bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3">
          <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
            <Coins className="w-4 h-4" /> Market Bot Wallet &amp; Inventory
          </h3>

          <div className="grid grid-cols-3 gap-2 text-xs items-end">
            <label className="space-y-0.5">
              <span className="text-[10px] text-white/70">Gold</span>
              <input
                type="number"
                min={0}
                value={walletGold}
                onChange={e => setWalletGold(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-white/25 text-amber-300 font-num font-bold"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-white/70">Blue Coins</span>
              <input
                type="number"
                min={0}
                value={walletBlue}
                onChange={e => setWalletBlue(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-white/25 text-sky-300 font-num font-bold"
              />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={saveWalletBalance}
              className="py-2 rounded-xl bg-amber-400 text-slate-950 font-bold cursor-pointer"
            >
              Set Coins
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs pt-2 border-t border-white/15">
            <select
              value={grantKind}
              onChange={e => setGrantKind(e.target.value as BotItemCategoryKey)}
              className="px-2 py-1.5 rounded-xl bg-slate-900 border border-white/20 text-white font-bold"
            >
              {ALL_CATEGORIES.map(c => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={grantItemId}
              onChange={e => setGrantItemId(e.target.value)}
              className="flex-1 min-w-[120px] px-2 py-1.5 rounded-xl bg-slate-900 border border-white/20 text-white"
            >
              {catalogByKind.map(it => (
                <option key={it.id} value={it.id}>
                  {it.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !grantItemId}
              onClick={() => grantOrRevokeItem('grant_item', grantKind, grantItemId)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-bold cursor-pointer"
            >
              <PackagePlus className="w-3.5 h-3.5" /> Add
            </button>
          </div>

          <div className="max-h-44 overflow-y-auto game-scroll rounded-xl bg-black/35 border border-white/15 divide-y divide-white/10 text-xs">
            {(botStatus?.inventory || []).length === 0 ? (
              <div className="p-3 text-center text-white/60">No items in bot inventory.</div>
            ) : (
              (botStatus?.inventory || []).map(it => (
                <div key={`${it.kind}:${it.id}`} className="px-3 py-1.5 flex items-center justify-between gap-2">
                  <span className="truncate">
                    <span className="font-bold text-white">{it.name}</span>{' '}
                    <span className="text-[10px] text-white/60">({it.kind}) ×{it.qty}</span>
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => grantOrRevokeItem('revoke_item', it.kind, it.id)}
                    className="px-2 py-0.5 rounded bg-rose-700 hover:bg-rose-600 text-[10px] font-bold cursor-pointer"
                  >
                    -1
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 4. DIRECT COMMANDS & CHAT */}
      <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3 text-xs">
        <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
          <MessageSquare className="w-4 h-4" /> Direct Market Bot Commands
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Chat & Offer Posting */}
          <div className="space-y-2 bg-black/30 rounded-xl p-3 border border-white/15">
            <div className="flex items-center gap-2">
              <span className="font-bold text-white/75">Sector:</span>
              <select
                value={cmdSector}
                onChange={e => setCmdSector(e.target.value as MarketplaceSectorId)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white font-bold"
              >
                {SECTORS.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={cmdChatText}
                onChange={e => setCmdChatText(e.target.value)}
                placeholder="Type message for bot to send in Sector Chat..."
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
              />
              <button
                type="button"
                disabled={busy || !cmdChatText.trim()}
                onClick={() => {
                  const t = cmdChatText.trim();
                  setCmdChatText('');
                  runMarketCommand('send_chat', { text: t });
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Say
              </button>
            </div>
            <div className="flex gap-1.5 pt-1">
              <input
                type="text"
                value={cmdOfferNote}
                onChange={e => setCmdOfferNote(e.target.value)}
                placeholder="Optional offer note (blank = auto pricing note)"
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => runMarketCommand('post_offer', { note: cmdOfferNote })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Post Offer
              </button>
            </div>
          </div>

          {/* Join / Control Active Offers */}
          <div className="space-y-2 bg-black/30 rounded-xl p-3 border border-white/15">
            <div className="font-bold text-white/80">
              Active Offer: {botStatus?.activeOfferId || 'None'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <select
                value={cmdOfferId}
                onChange={e => setCmdOfferId(e.target.value)}
                className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white"
              >
                <option value="">-- Select player offer to enter --</option>
                {humanOffers.map(o => (
                  <option key={o.offerId} value={o.offerId}>
                    [{o.sectorId}] {o.makerUsername}: {o.makerItem.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !cmdOfferId}
                onClick={() => runMarketCommand('enter_offer', { offerId: cmdOfferId })}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
              >
                Enter Offer
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                disabled={busy || !botStatus?.activeOfferId}
                onClick={() => runMarketCommand('accept_offer', { offerId: botStatus?.activeOfferId })}
                className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold cursor-pointer disabled:opacity-45"
              >
                Force Accept Trade
              </button>
              <button
                type="button"
                disabled={busy || !botStatus?.activeOfferId}
                onClick={() => runMarketCommand('leave_offer', { offerId: botStatus?.activeOfferId })}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-45"
              >
                Cancel / Leave Offer
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// TAB C: 5 DEDICATED MINIGAME BOTS CONTROL
// ============================================================
export function MiniGameBotsTab({
  adminToken,
  botsState,
  onStateChange,
  onFlash,
}: {
  adminToken: string;
  botsState: AdminBotsStatePayload | null;
  onStateChange: (next: AdminBotsStatePayload) => void;
  onFlash: (msg: string) => void;
}) {
  const dirtyDraftsRef = useRef<Record<string, boolean>>({});
  const dirtyWalletsRef = useRef<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Partial<Record<MiniGameKind, MiniGameBotEntryConfig>>>({});
  const [walletDraft, setWalletDraft] = useState<Record<string, { gold: number; blue: number }>>({});
  const [joinTableTarget, setJoinTableTarget] = useState<Record<string, string>>({});
  const [chatText, setChatText] = useState<Record<string, string>>({});
  const [grantSel, setGrantSel] = useState<Record<string, { kind: BotItemCategoryKey; itemId: string }>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const skins = getEffectiveSkins().filter(s => s.id !== 'stick_white');

  useEffect(() => {
    if (botsState?.config.minigames) {
      setDrafts(prev => {
        const next = { ...prev };
        for (const k of Object.keys(botsState.config.minigames) as MiniGameKind[]) {
          if (!dirtyDraftsRef.current[k]) {
            next[k] = JSON.parse(JSON.stringify(botsState.config.minigames[k]));
          }
        }
        return next;
      });
    }
  }, [botsState?.config.minigames]);

  useEffect(() => {
    if (!botsState?.statuses) return;
    setWalletDraft(prev => {
      const nextW = { ...prev };
      for (const s of botsState.statuses) {
        if (s.kind !== 'marketplace' && s.kind !== 'smart' && !dirtyWalletsRef.current[s.kind]) {
          nextW[s.kind] = { gold: s.gold, blue: s.blue };
        }
      }
      return nextW;
    });
  }, [botsState?.statuses]);

  async function saveMiniGameBot(kind: MiniGameKind, cfg: MiniGameBotEntryConfig) {
    setBusyKey(kind);
    try {
      const updated = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/minigames/config', {
        method: 'POST',
        token: adminToken,
        body: { ...cfg, gameKind: kind },
      });
      dirtyDraftsRef.current[kind] = false;
      onStateChange(updated);
      onFlash(`Saved settings for ${cfg.botUsername} (${kind})`);
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Failed to save bot config');
    } finally {
      setBusyKey(null);
    }
  }

  async function runInventoryAction(
    kind: MiniGameKind,
    username: string,
    action: 'set_balance' | 'grant_item' | 'revoke_item',
    extra?: Record<string, unknown>,
  ) {
    setBusyKey(kind);
    try {
      const updated = await apiFetch<AdminBotsStatePayload>('/api/admin/bots/inventory', {
        method: 'POST',
        token: adminToken,
        body: { username, action, ...extra },
      });
      if (action === 'set_balance') {
        dirtyWalletsRef.current[kind] = false;
      }
      onStateChange(updated);
      onFlash(`Updated ${username} inventory/balance`);
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Inventory update failed');
    } finally {
      setBusyKey(null);
    }
  }

  async function runMiniGameCommand(kind: MiniGameKind, action: string, extra?: Record<string, unknown>) {
    setBusyKey(kind);
    try {
      const res = await apiFetch<{ state?: AdminBotsStatePayload }>('/api/admin/bots/command', {
        method: 'POST',
        token: adminToken,
        body: { scope: 'minigame', gameKind: kind, action, ...extra },
      });
      if (res.state) onStateChange(res.state);
      onFlash(`Executed ${action} for ${kind} bot`);
    } catch (err) {
      onFlash(err instanceof Error ? err.message : 'Command failed');
    } finally {
      setBusyKey(null);
    }
  }

  function updateDraft(kind: MiniGameKind, updater: (cur: MiniGameBotEntryConfig) => MiniGameBotEntryConfig) {
    dirtyDraftsRef.current[kind] = true;
    setDrafts(prev => {
      const cur = prev[kind];
      if (!cur) return prev;
      return { ...prev, [kind]: updater(cur) };
    });
  }

  return (
    <div className="space-y-4">
      <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-bold text-amber-300 flex items-center gap-2">
            <Gamepad2 className="w-5 h-5" /> 5 Dedicated MiniGames Bots
          </h3>
          <p className="text-xs text-white/80">
            Each minigame has its own independent bot that can host tables and join upon player invite. Stake rule: if opponent stakes items, bot stakes items; if opponent stakes 0 items, bot wagers strictly less coins than opponent.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {MINIGAME_META.map(meta => {
          const cfg = drafts[meta.kind];
          const status = botsState?.statuses.find(s => s.kind === meta.kind);
          const wallet = walletDraft[meta.kind] || { gold: status?.gold ?? 0, blue: status?.blue ?? 0 };
          const sel = grantSel[meta.kind] || {
            kind: 'head' as BotItemCategoryKey,
            itemId: botsState?.catalogItems.find(x => x.kind === 'head')?.id || '',
          };
          const kindItems = (botsState?.catalogItems || []).filter(x => x.kind === sel.kind);
          const effectiveGrantId = kindItems.some(x => x.id === sel.itemId) ? sel.itemId : kindItems[0]?.id || '';
          const busy = busyKey === meta.kind;

          if (!cfg) return null;

          return (
            <div
              key={meta.kind}
              className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4 space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xl">{meta.icon}</span>
                  <div>
                    <div className="font-display text-base font-bold text-white">{meta.label}</div>
                    <div className="text-[11px] text-white/70">
                      Table: {status?.activeTableId || 'None'} · 🎒 {status?.itemCount || 0} item(s)
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {status && <StatusBadge status={status.status} />}
                  <button
                    type="button"
                    onClick={() => updateDraft(meta.kind, c => ({ ...c, enabled: !c.enabled }))}
                    className={`px-2.5 py-1 rounded-lg font-extrabold cursor-pointer ${
                      cfg.enabled ? 'bg-emerald-500 text-slate-950' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {cfg.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-white/70">Bot Username</span>
                  <input
                    type="text"
                    value={cfg.botUsername}
                    onChange={e => updateDraft(meta.kind, c => ({ ...c, botUsername: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white font-bold"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-white/70">Bot Skin</span>
                  <select
                    value={cfg.skin}
                    onChange={e => updateDraft(meta.kind, c => ({ ...c, skin: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white font-bold"
                  >
                    {skins.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-white/70">Coin Underbid %</span>
                  <input
                    type="number"
                    min={5}
                    max={95}
                    value={cfg.coinUnderbidPct}
                    onChange={e =>
                      updateDraft(meta.kind, c => ({
                        ...c,
                        coinUnderbidPct: Math.max(5, Math.min(95, Number(e.target.value) || 75)),
                      }))
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-amber-300 font-num font-bold"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-white/70">Max Gold Bet</span>
                  <input
                    type="number"
                    min={0}
                    value={cfg.maxGoldBet}
                    onChange={e =>
                      updateDraft(meta.kind, c => ({
                        ...c,
                        maxGoldBet: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-amber-300 font-num font-bold"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-white/70">Max Blue Bet</span>
                  <input
                    type="number"
                    min={0}
                    value={cfg.maxBlueBet}
                    onChange={e =>
                      updateDraft(meta.kind, c => ({
                        ...c,
                        maxBlueBet: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-sky-300 font-num font-bold"
                  />
                </label>
              </div>

              {/* MiniGame Bot Behavior: Aggression Profile & Fold Threshold */}
              <div className="bg-black/40 rounded-xl border border-white/20 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-amber-300" />
                    <span>MiniGame Bot Behavior</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-md font-extrabold uppercase bg-sky-500/20 text-sky-300 border border-sky-400/30">
                    {cfg.aggressionProfile || 'Conservative'}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] font-bold text-white/70">Aggression Profile:</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['Conservative', 'Aggressive', 'Copycat'] as const).map(prof => (
                      <button
                        key={prof}
                        type="button"
                        onClick={() => updateDraft(meta.kind, c => ({ ...c, aggressionProfile: prof }))}
                        className={`px-2 py-1.5 rounded-lg text-center font-bold text-[11px] cursor-pointer border transition-colors ${
                          (cfg.aggressionProfile || 'Conservative') === prof
                            ? 'bg-amber-400 text-slate-950 border-white shadow'
                            : 'bg-black/50 text-white/75 border-white/20 hover:bg-black/70'
                        }`}
                      >
                        {prof === 'Conservative' && '🛡️ '}
                        {prof === 'Aggressive' && '⚔️ '}
                        {prof === 'Copycat' && '🎭 '}
                        {prof}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-white/60 pt-0.5 leading-relaxed">
                    {(cfg.aggressionProfile || 'Conservative') === 'Conservative' &&
                      '🛡️ Conservative: Evaluates wagers defensively (~50% coins, max 1 lower-tier item) and triggers early fold if stakes exceed threshold.'}
                    {cfg.aggressionProfile === 'Aggressive' &&
                      '⚔️ Aggressive: Maximum stakes (~88% coins, matches up to 4 high-value items) and challenges wagers, rarely folding unless bankroll is depleted.'}
                    {cfg.aggressionProfile === 'Copycat' &&
                      '🎭 Copycat: Mirrors opponent wagers 1:1 on item count and closely copies coin bets (~90%), folding if opponent exceeds threshold.'}
                  </p>
                </div>

                <div className="space-y-1 pt-1.5 border-t border-white/10">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold text-white/70">Fold Trigger Threshold:</span>
                    <span className="font-num font-bold text-amber-300">
                      {typeof cfg.foldThresholdPct === 'number' ? cfg.foldThresholdPct : 50}% of Bot Wealth
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={5}
                      value={typeof cfg.foldThresholdPct === 'number' ? cfg.foldThresholdPct : 50}
                      onChange={e =>
                        updateDraft(meta.kind, c => ({
                          ...c,
                          foldThresholdPct: Number(e.target.value) || 50,
                        }))
                      }
                      className="flex-1 accent-amber-400 cursor-pointer"
                    />
                    <input
                      type="number"
                      min={10}
                      max={100}
                      value={typeof cfg.foldThresholdPct === 'number' ? cfg.foldThresholdPct : 50}
                      onChange={e =>
                        updateDraft(meta.kind, c => ({
                          ...c,
                          foldThresholdPct: Math.max(10, Math.min(100, Number(e.target.value) || 50)),
                        }))
                      }
                      className="w-14 px-1.5 py-0.5 rounded-lg bg-slate-900 border border-white/20 text-center font-num font-bold text-amber-300 text-xs"
                    />
                  </div>
                  <p className="text-[9.5px] text-white/50">
                    If opponent's total wager exceeds this percentage of bot's net worth, the bot announces fold and resets stakes.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer bg-black/30 px-2.5 py-1 rounded-lg border border-white/15">
                    <input
                      type="checkbox"
                      checked={cfg.autoHostTable}
                      onChange={e => updateDraft(meta.kind, c => ({ ...c, autoHostTable: e.target.checked }))}
                    />
                    <span className="font-bold">Auto-Host Table</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer bg-black/30 px-2.5 py-1 rounded-lg border border-white/15">
                    <input
                      type="checkbox"
                      checked={cfg.autoAcceptInvites}
                      onChange={e => updateDraft(meta.kind, c => ({ ...c, autoAcceptInvites: e.target.checked }))}
                    />
                    <span className="font-bold">Accept Player Invites</span>
                  </label>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => saveMiniGameBot(meta.kind, cfg)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" /> Save
                </button>
              </div>

              {/* Wallet & Quick Item Grant */}
              <div className="pt-2 border-t border-white/15 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold text-white/70">Wallet:</span>
                  <input
                    type="number"
                    min={0}
                    value={wallet.gold}
                    onChange={e => {
                      dirtyWalletsRef.current[meta.kind] = true;
                      setWalletDraft(prev => ({
                        ...prev,
                        [meta.kind]: { ...wallet, gold: Math.max(0, Number(e.target.value) || 0) },
                      }));
                    }}
                    className="w-20 px-2 py-1 rounded-lg bg-slate-900 border border-white/20 text-amber-300 font-num font-bold"
                  />
                  <span className="text-[10px] text-amber-300">🪙</span>
                  <input
                    type="number"
                    min={0}
                    value={wallet.blue}
                    onChange={e => {
                      dirtyWalletsRef.current[meta.kind] = true;
                      setWalletDraft(prev => ({
                        ...prev,
                        [meta.kind]: { ...wallet, blue: Math.max(0, Number(e.target.value) || 0) },
                      }));
                    }}
                    className="w-16 px-2 py-1 rounded-lg bg-slate-900 border border-white/20 text-sky-300 font-num font-bold"
                  />
                  <span className="text-[10px] text-sky-300">💎</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runInventoryAction(meta.kind, cfg.botUsername, 'set_balance', {
                        gold: wallet.gold,
                        blue: wallet.blue,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold cursor-pointer ml-auto"
                  >
                    Set Coins
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={sel.kind}
                    onChange={e =>
                      setGrantSel(prev => ({
                        ...prev,
                        [meta.kind]: { kind: e.target.value as BotItemCategoryKey, itemId: '' },
                      }))
                    }
                    className="px-2 py-1 rounded-lg bg-slate-900 border border-white/20 text-white"
                  >
                    {ALL_CATEGORIES.map(c => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={effectiveGrantId}
                    onChange={e =>
                      setGrantSel(prev => ({
                        ...prev,
                        [meta.kind]: { kind: sel.kind, itemId: e.target.value },
                      }))
                    }
                    className="flex-1 min-w-[110px] px-2 py-1 rounded-lg bg-slate-900 border border-white/20 text-white"
                  >
                    {kindItems.map(it => (
                      <option key={it.id} value={it.id}>
                        {it.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy || !effectiveGrantId}
                    onClick={() =>
                      runInventoryAction(meta.kind, cfg.botUsername, 'grant_item', {
                        kind: sel.kind,
                        itemId: effectiveGrantId,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold cursor-pointer"
                  >
                    + Item
                  </button>
                </div>
              </div>

              {/* Manual Commands */}
              <div className="pt-2 border-t border-white/15 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runMiniGameCommand(meta.kind, 'create_table')}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold cursor-pointer"
                >
                  Open Table
                </button>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={joinTableTarget[meta.kind] || ''}
                    onChange={e => setJoinTableTarget(prev => ({ ...prev, [meta.kind]: e.target.value }))}
                    placeholder="Table # or open"
                    className="w-24 px-2 py-1.5 rounded-lg bg-slate-900 border border-white/20 text-white text-[11px] font-mono"
                    title="Specific table ID, or leave blank to join first open table"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runMiniGameCommand(meta.kind, 'join_table', {
                        tableId: (joinTableTarget[meta.kind] || '').trim() || undefined,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-bold cursor-pointer whitespace-nowrap"
                  >
                    {(joinTableTarget[meta.kind] || '').trim() ? 'Join Table' : 'Join Open Table'}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busy || !status?.activeTableId}
                  onClick={() => runMiniGameCommand(meta.kind, 'leave_table')}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-45"
                >
                  Leave Table
                </button>
                <div className="flex flex-1 min-w-[180px] gap-1">
                  <input
                    type="text"
                    value={chatText[meta.kind] || ''}
                    onChange={e => setChatText(prev => ({ ...prev, [meta.kind]: e.target.value }))}
                    placeholder="Send chat as bot..."
                    className="flex-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-white/20 text-white"
                  />
                  <button
                    type="button"
                    disabled={busy || !(chatText[meta.kind] || '').trim()}
                    onClick={() => {
                      const txt = (chatText[meta.kind] || '').trim();
                      setChatText(prev => ({ ...prev, [meta.kind]: '' }));
                      runMiniGameCommand(meta.kind, 'send_chat', { text: txt });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold cursor-pointer"
                  >
                    Say
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl bg-black/30 border border-white/15 p-3 text-[11px] text-white/75 flex items-center gap-2">
        <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
        <span>
          MiniGames Bots strictly stay inside their assigned game rooms and never enter Marketplace or Race lobbies. MarketBot strictly stays inside Marketplace sectors.
        </span>
      </div>
    </div>
  );
}

// ============================================================
// TAB: DEDICATED REAL-TIME TELEMETRY STREAM (TRADES, CHAT, MOVES)
// ============================================================
type TelemetryCategory = 'all' | 'trade' | 'chat' | 'move' | 'game' | 'invite';

function classifyBotTelemetry(entry: BotLogEntry): Exclude<TelemetryCategory, 'all'> {
  const act = (entry.action || '').toLowerCase();
  if (act.includes('chat') || act.includes('say') || act.includes('reply') || act.includes('banter')) return 'chat';
  if (act.includes('moved') || act.includes('roam') || act.includes('room')) return 'move';
  if (act.includes('invite')) return 'invite';
  if (act.includes('offer') || act.includes('trade') || act.includes('deal') || act.includes('accept') || act.includes('wager') || act.includes('fold')) return 'trade';
  return 'game';
}

export function BotTelemetryStreamTab({
  adminToken,
  botsState,
  onClearLogs,
  onFlash,
}: {
  adminToken: string;
  botsState: AdminBotsStatePayload | null;
  onClearLogs: () => void;
  onFlash: (msg: string) => void;
}) {
  const [category, setCategory] = useState<TelemetryCategory>('all');
  const [botFilter, setBotFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [paused, setPaused] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [snapshotLogs, setSnapshotLogs] = useState<BotLogEntry[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const liveLogs = botsState?.logs || [];
  const activeLogs = paused ? snapshotLogs : liveLogs;

  const counts = useMemo(() => {
    const out = { all: activeLogs.length, trade: 0, chat: 0, move: 0, game: 0, invite: 0 };
    for (const l of activeLogs) {
      out[classifyBotTelemetry(l)]++;
    }
    return out;
  }, [activeLogs]);

  const botNames = useMemo(() => {
    const s = new Set<string>();
    for (const b of botsState?.config.smartBots || []) s.add(b.username);
    for (const l of activeLogs) if (l.botName) s.add(l.botName);
    return [...s].sort((a, b) => a.localeCompare(b));
  }, [botsState?.config.smartBots, activeLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeLogs.filter(entry => {
      if (category !== 'all' && classifyBotTelemetry(entry) !== category) return false;
      if (botFilter !== 'all' && entry.botName !== botFilter) return false;
      if (q) {
        const hay = `${entry.botName} ${entry.action} ${entry.location} ${entry.details}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeLogs, category, botFilter, search]);

  useEffect(() => {
    if (!paused && autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [liveLogs.length, paused, autoScroll]);

  const badgeStyle = (cat: Exclude<TelemetryCategory, 'all'>) => {
    switch (cat) {
      case 'trade':
        return 'bg-amber-500/20 border-amber-400/50 text-amber-200';
      case 'chat':
        return 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
      case 'move':
        return 'bg-sky-500/20 border-sky-400/50 text-sky-200';
      case 'invite':
        return 'bg-rose-500/20 border-rose-400/50 text-rose-200';
      default:
        return 'bg-purple-500/20 border-purple-400/50 text-purple-200';
    }
  };

  // 60-minute rolling bucketed telemetry for Recharts visualization
  const [chartNowTick, setChartNowTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setChartNowTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const hourlyChartData = useMemo(() => {
    const bucketMs = 60_000;
    const nowMinute = Math.floor(chartNowTick / bucketMs) * bucketMs;
    const startMinute = nowMinute - 59 * bucketMs;
    const buckets: Array<{ ts: number; time: string; trades: number; moves: number; chats: number }> = [];
    const indexByMinute = new Map<number, number>();
    for (let i = 0; i < 60; i++) {
      const t = startMinute + i * bucketMs;
      const d = new Date(t);
      const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      indexByMinute.set(t, i);
      buckets.push({ ts: t, time: label, trades: 0, moves: 0, chats: 0 });
    }
    for (const l of activeLogs) {
      const m = Math.floor(l.ts / bucketMs) * bucketMs;
      const idx = indexByMinute.get(m);
      if (idx === undefined) continue;
      const cat = classifyBotTelemetry(l);
      if (cat === 'trade') buckets[idx].trades++;
      else if (cat === 'move') buckets[idx].moves++;
      else if (cat === 'chat') buckets[idx].chats++;
    }
    return buckets;
  }, [activeLogs, chartNowTick]);

  const hourlyPeaks = useMemo(() => {
    let maxTrades = 0;
    let maxMoves = 0;
    let totalTrades = 0;
    let totalMoves = 0;
    for (const pt of hourlyChartData) {
      if (pt.trades > maxTrades) maxTrades = pt.trades;
      if (pt.moves > maxMoves) maxMoves = pt.moves;
      totalTrades += pt.trades;
      totalMoves += pt.moves;
    }
    return { maxTrades, maxMoves, totalTrades, totalMoves };
  }, [hourlyChartData]);

  return (
    <div className="space-y-3.5 text-white">
      {/* Header Controls */}
      <div className="rounded-2xl bg-slate-950/80 border border-sky-400/40 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-sky-300 flex items-center gap-2">
            <Activity className="w-5 h-5 text-emerald-400" />
            <span>Real-Time Bot Telemetry Stream</span>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                paused
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${paused ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse'}`} />
              {paused ? 'Paused' : 'Streaming Live'}
            </span>
          </h2>
          <p className="text-[11px] text-white/65">
            Live Socket.io feed of bot trading actions, sector/plaza chat lines, room transitions, games, and invites.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              if (!paused) setSnapshotLogs(liveLogs);
              setPaused(v => !v);
            }}
            className={`px-3 py-1.5 rounded-xl cursor-pointer ${
              paused ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400' : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
            }`}
          >
            {paused ? 'Resume Stream' : 'Pause Stream'}
          </button>
          <button
            type="button"
            onClick={() => setAutoScroll(v => !v)}
            className={`px-3 py-1.5 rounded-xl border cursor-pointer ${
              autoScroll ? 'bg-sky-500/25 border-sky-400 text-sky-200' : 'bg-white/5 border-white/15 text-white/65'
            }`}
          >
            Auto-Pin Top: {autoScroll ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await apiFetch('/api/admin/bots/logs/clear', { method: 'POST', token: adminToken });
                onClearLogs();
                setSnapshotLogs([]);
                onFlash('Cleared bot telemetry stream.');
              } catch (e) {
                onFlash(e instanceof Error ? e.message : 'Failed to clear logs');
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600/85 hover:bg-rose-500 text-white cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear
          </button>
        </div>
      </div>

      {/* Live Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {(
          [
            { key: 'all', label: 'All Events', cls: 'border-white/20 text-white' },
            { key: 'trade', label: 'Trades & Offers', cls: 'border-amber-400/40 text-amber-300' },
            { key: 'chat', label: 'Chat & Replies', cls: 'border-emerald-400/40 text-emerald-300' },
            { key: 'move', label: 'Room Moves', cls: 'border-sky-400/40 text-sky-300' },
            { key: 'invite', label: 'Invites', cls: 'border-rose-400/40 text-rose-300' },
            { key: 'game', label: 'Games & Runs', cls: 'border-purple-400/40 text-purple-300' },
          ] as Array<{ key: TelemetryCategory; label: string; cls: string }>
        ).map(card => (
          <button
            key={card.key}
            type="button"
            onClick={() => setCategory(card.key)}
            className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer ${card.cls} ${
              category === card.key ? 'bg-white/15 ring-2 ring-sky-400/70' : 'bg-slate-950/65 hover:bg-white/10'
            }`}
          >
            <div className="text-[10px] uppercase tracking-wider opacity-75 font-bold">{card.label}</div>
            <div className="font-num text-xl font-extrabold mt-0.5">{counts[card.key]}</div>
          </button>
        ))}
      </div>

      {/* Last-Hour Recharts Visualization */}
      <div className="rounded-2xl bg-slate-950/85 border border-sky-400/30 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-extrabold text-sky-200">
              Last 60 Minutes: Trade Frequency &amp; Room Transition Spikes
            </h3>
            <p className="text-[10px] text-white/55">
              1-minute rolling buckets tracking bot trades/offers, room transitions, and chat activity in real time.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
            <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 font-num">
              Trades: {hourlyPeaks.totalTrades} (peak {hourlyPeaks.maxTrades}/m)
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200 font-num">
              Moves: {hourlyPeaks.totalMoves} (peak {hourlyPeaks.maxMoves}/m)
            </span>
          </div>
        </div>
        <div className="w-full h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={hourlyChartData} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="telTradeGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#fbbf24" stopOpacity={0.5} />
                  <stop offset="95%" stopColor="#fbbf24" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="telMoveGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.48} />
                  <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="telChatGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#34d399" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#34d399" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis
                dataKey="time"
                stroke="rgba(255,255,255,0.45)"
                tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.55)' }}
                interval={9}
              />
              <YAxis
                allowDecimals={false}
                stroke="rgba(255,255,255,0.45)"
                tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.55)' }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'rgba(2, 6, 23, 0.94)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  borderRadius: '10px',
                  fontSize: '11px',
                  color: '#fff',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
              <Area
                type="monotone"
                dataKey="trades"
                name="Trades & Offers"
                stroke="#fbbf24"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#telTradeGrad)"
              />
              <Area
                type="monotone"
                dataKey="moves"
                name="Room Transitions"
                stroke="#38bdf8"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#telMoveGrad)"
              />
              <Area
                type="monotone"
                dataKey="chats"
                name="Chat Lines"
                stroke="#34d399"
                strokeWidth={1.5}
                fillOpacity={1}
                fill="url(#telChatGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-black/30 border border-white/15 p-2.5 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-white/50 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search bot name, action, room, or message..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
          />
        </div>
        <select
          value={botFilter}
          onChange={e => setBotFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white font-bold"
        >
          <option value="all">All Bots ({botNames.length})</option>
          {botNames.map(name => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <span className="text-[11px] text-white/60 font-num px-2">
          Showing {filtered.length} / {activeLogs.length}
        </span>
      </div>

      {/* Live Stream Console */}
      <div
        ref={scrollRef}
        className="rounded-2xl bg-slate-950/90 border border-white/15 p-3 h-[520px] overflow-y-auto space-y-1.5 font-mono text-[11px]"
      >
        {filtered.length === 0 ? (
          <div className="h-full flex items-center justify-center text-white/45 text-xs">
            Waiting for matching bot telemetry events...
          </div>
        ) : (
          filtered.map(entry => {
            const cat = classifyBotTelemetry(entry);
            return (
              <div
                key={entry.id}
                className="flex flex-wrap sm:flex-nowrap items-start gap-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.07] px-2.5 py-1.5 transition-colors"
              >
                <span className="text-white/45 font-num shrink-0 w-[68px]">
                  {new Date(entry.ts).toLocaleTimeString()}
                </span>
                <span className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase shrink-0 w-[56px] text-center ${badgeStyle(cat)}`}>
                  {cat}
                </span>
                <span className="text-sky-300 font-bold shrink-0 min-w-[96px] truncate">
                  {entry.botName}
                </span>
                <span className="text-amber-300 font-semibold shrink-0">
                  [{entry.action}]
                </span>
                <span className="text-white/55 shrink-0">
                  @{entry.location}
                </span>
                <span className="text-white/90 break-words min-w-0 flex-1">
                  {entry.details}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
