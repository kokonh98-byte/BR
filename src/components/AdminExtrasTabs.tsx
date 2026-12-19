import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Edit3,
  Gift,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  applyCatalogState,
  getEffectiveAvatarFrames,
  getEffectiveBgs,
  getEffectiveItems,
  getEffectiveSkins,
  MYSTERY_PACK_CATEGORIES,
  getEffectiveMysteryPacks,
  DOGS,
} from '../data/catalog';
import type {
  AdminChatLogEntry,
  AutoGiveawayConfig,
  AutoGiveawayQuestion,
  CatalogSyncPayload,
  CustomAvatarFrameDef,
  OutfitCategory,
  Rarity,
  TradeItemRef,
} from '../types/game';
import { apiFetch } from '../utils/api';
import { StaffRankBadge } from './RankBadge';

interface TabProps {
  token: string;
  flash: (msg: string) => void;
}

function buildSelectableRewards(): Array<{ ref: TradeItemRef; label: string; group: string }> {
  const out: Array<{ ref: TradeItemRef; label: string; group: string }> = [];
  for (const s of getEffectiveSkins()) {
    out.push({ ref: { kind: 'skin', id: s.id, name: s.name }, label: s.name, group: 'Skins' });
  }
  for (const b of getEffectiveBgs()) {
    out.push({ ref: { kind: 'bg', id: b.id, name: b.name }, label: b.name, group: 'BGs' });
  }
  for (const d of DOGS) {
    if (d.id === 'none') continue;
    out.push({ ref: { kind: 'dog', id: d.id, name: d.name }, label: d.name, group: 'Dogs' });
  }
  for (const p of getEffectiveMysteryPacks()) {
    out.push({ ref: { kind: 'pack', id: p.id, name: p.name }, label: p.name, group: 'Packs' });
  }
  const allItems = getEffectiveItems();
  const cats: OutfitCategory[] = ['head', 'eyes', 'mouth', 'neck', 'hands', 'shoes', 'wings'];
  for (const c of cats) {
    for (const it of allItems[c] || []) {
      if (it.id === 'none') continue;
      out.push({ ref: { kind: c, id: it.id, name: it.name }, label: it.name, group: c.toUpperCase() });
    }
  }
  return out;
}

// ======================= 1. AUTO GIVEAWAY MANAGER =======================
export function AutoGiveawayAdminTab({ token, flash }: TabProps) {
  const [cfg, setCfg] = useState<AutoGiveawayConfig | null>(null);
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const flashRef = useRef(flash);
  flashRef.current = flash;

  const [newCategory, setNewCategory] = useState('Trivia');
  const [newPrompt, setNewPrompt] = useState('');
  const [newHint, setNewHint] = useState('');
  const [newAnswers, setNewAnswers] = useState('');
  const [rewardSearch, setRewardSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ config: AutoGiveawayConfig; onlineCount?: number }>('/api/admin/auto-giveaway', { token });
      if (res?.config) setCfg(res.config);
      if (typeof res?.onlineCount === 'number') setOnlineCount(res.onlineCount);
    } catch (e: unknown) {
      flashRef.current(e instanceof Error ? e.message : 'Failed to load auto-giveaway config');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    if (!cfg) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ config: AutoGiveawayConfig }>('/api/admin/auto-giveaway', {
        method: 'POST',
        token,
        body: cfg,
      });
      if (res?.config) setCfg(res.config);
      flashRef.current('Auto-giveaway settings saved!');
    } catch (e: unknown) {
      flashRef.current(e instanceof Error ? e.message : 'Failed to save auto-giveaway config');
    } finally {
      setSaving(false);
    }
  };

  const handleTrigger = async (force: boolean) => {
    setTriggering(true);
    try {
      const res = await apiFetch<{
        triggered: boolean;
        reason?: string;
        onlineCount?: number;
        challenge?: { itemName?: string };
      }>('/api/admin/auto-giveaway/trigger', { method: 'POST', token, body: { force } });
      if (typeof res?.onlineCount === 'number') setOnlineCount(res.onlineCount);
      if (res.triggered) {
        flashRef.current(
          res.challenge?.itemName
            ? `Challenge triggered for "${res.challenge.itemName}"!`
            : 'Challenge triggered!',
        );
      } else {
        flashRef.current(res.reason || 'Did not trigger (below minimum online players).');
      }
    } catch (e: unknown) {
      flashRef.current(e instanceof Error ? e.message : 'Trigger failed');
    } finally {
      setTriggering(false);
    }
  };

  const addQuestion = () => {
    if (!cfg) return;
    const prompt = newPrompt.trim();
    const answers = newAnswers
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    if (!prompt || answers.length === 0) {
      flash('Enter a question prompt and at least one comma-separated answer.');
      return;
    }
    const q: AutoGiveawayQuestion = {
      id: `q_${Date.now().toString(36)}`,
      categoryLabel: newCategory.trim() || 'Trivia',
      prompt,
      hint: newHint.trim() || undefined,
      answers,
    };
    setCfg({ ...cfg, customQuestions: [...cfg.customQuestions, q] });
    setNewPrompt('');
    setNewHint('');
    setNewAnswers('');
  };

  const removeQuestion = (id: string) => {
    if (!cfg) return;
    setCfg({ ...cfg, customQuestions: cfg.customQuestions.filter(q => q.id !== id) });
  };

  const toggleRewardItem = (item: TradeItemRef) => {
    if (!cfg) return;
    const exists = cfg.rewardItems.some(r => r.kind === item.kind && r.id === item.id);
    setCfg({
      ...cfg,
      rewardItems: exists
        ? cfg.rewardItems.filter(r => !(r.kind === item.kind && r.id === item.id))
        : [...cfg.rewardItems, item],
    });
  };

  if (loading && !cfg) {
    return (
      <div className="bg-slate-900/80 border border-white/15 rounded-2xl p-8 text-center text-white/70">
        Loading Auto-Giveaway settings...
      </div>
    );
  }
  if (!cfg) {
    return (
      <div className="bg-slate-900/80 border border-white/15 rounded-2xl p-8 text-center space-y-3">
        <div className="text-sm text-rose-300 font-bold">Could not load Auto-Giveaway settings.</div>
        <button
          onClick={load}
          className="arcade-btn px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const allRewards = buildSelectableRewards();
  const qLower = rewardSearch.trim().toLowerCase();
  const filteredRewards = (qLower
    ? allRewards.filter(r => r.label.toLowerCase().includes(qLower) || r.group.toLowerCase().includes(qLower))
    : allRewards
  ).slice(0, 60);

  return (
    <div className="space-y-4">
      <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-amber-300 flex items-center gap-2">
              <Gift className="w-5 h-5" /> Auto Giveaway Challenge (/gc-item)
            </h3>
            <p className="text-xs text-white/70">
              Automatically launches a timed /gc-item challenge with alert sound whenever online player count meets the minimum.{' '}
              <span className="font-bold text-emerald-300">Currently online: {onlineCount}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleTrigger(false)}
              disabled={triggering}
              className="arcade-btn px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Zap className="w-3.5 h-3.5" /> Test (Check Min)
            </button>
            <button
              onClick={() => handleTrigger(true)}
              disabled={triggering}
              className="arcade-btn px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" /> Force Trigger Now
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="arcade-btn px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="flex items-center gap-2 bg-slate-950/60 border border-white/15 rounded-xl px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.enabled}
              onChange={e => setCfg({ ...cfg, enabled: e.target.checked })}
              className="w-4 h-4 accent-emerald-400"
            />
            <span className="text-xs font-bold">Auto-Challenge Enabled</span>
          </label>
          <div className="bg-slate-950/60 border border-white/15 rounded-xl px-3 py-2">
            <div className="text-[10px] text-white/60">Interval (Minutes)</div>
            <input
              type="number"
              min={1}
              max={240}
              value={cfg.intervalMinutes}
              onChange={e => setCfg({ ...cfg, intervalMinutes: Math.max(1, Number(e.target.value) || 30) })}
              className="w-full bg-transparent text-sm font-bold outline-none"
            />
          </div>
          <div className="bg-slate-950/60 border border-white/15 rounded-xl px-3 py-2">
            <div className="text-[10px] text-white/60">Min Online Players (6 = &gt; 5)</div>
            <input
              type="number"
              min={1}
              max={200}
              value={cfg.minPlayers}
              onChange={e => setCfg({ ...cfg, minPlayers: Math.max(1, Number(e.target.value) || 6) })}
              className="w-full bg-transparent text-sm font-bold outline-none"
            />
          </div>
          <div className="bg-slate-950/60 border border-white/15 rounded-xl px-3 py-2">
            <div className="text-[10px] text-white/60">Challenge Duration (Seconds)</div>
            <input
              type="number"
              min={15}
              max={300}
              value={cfg.durationSeconds}
              onChange={e => setCfg({ ...cfg, durationSeconds: Math.max(15, Number(e.target.value) || 60) })}
              className="w-full bg-transparent text-sm font-bold outline-none"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-white/85 cursor-pointer">
          <input
            type="checkbox"
            checked={cfg.useBuiltInQuestions}
            onChange={e => setCfg({ ...cfg, useBuiltInQuestions: e.target.checked })}
            className="w-4 h-4 accent-sky-400"
          />
          Include built-in math/trivia questions alongside custom questions below
        </label>
      </div>

      {/* Custom Questions */}
      <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-4 space-y-3">
        <h4 className="font-display text-sm font-bold text-sky-300">
          Custom Questions &amp; Tasks ({cfg.customQuestions.length})
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <input
            value={newCategory}
            onChange={e => setNewCategory(e.target.value)}
            placeholder="Category (e.g. Math)"
            className="px-3 py-2 rounded-lg bg-slate-950/70 border border-white/15 text-xs"
          />
          <input
            value={newPrompt}
            onChange={e => setNewPrompt(e.target.value)}
            placeholder="Question / task prompt"
            className="px-3 py-2 rounded-lg bg-slate-950/70 border border-white/15 text-xs md:col-span-2"
          />
          <input
            value={newAnswers}
            onChange={e => setNewAnswers(e.target.value)}
            placeholder="Answers (comma separated)"
            className="px-3 py-2 rounded-lg bg-slate-950/70 border border-white/15 text-xs"
          />
          <input
            value={newHint}
            onChange={e => setNewHint(e.target.value)}
            placeholder="Optional hint"
            className="px-3 py-2 rounded-lg bg-slate-950/70 border border-white/15 text-xs md:col-span-3"
          />
          <button
            onClick={addQuestion}
            className="arcade-btn px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Question
          </button>
        </div>
        <div className="space-y-1.5 max-h-56 overflow-y-auto game-scroll pr-1">
          {cfg.customQuestions.length === 0 ? (
            <div className="text-xs text-white/50 py-2">No custom questions yet — built-in challenges will be used.</div>
          ) : (
            cfg.customQuestions.map(q => (
              <div
                key={q.id}
                className="flex items-start justify-between gap-3 bg-slate-950/60 border border-white/10 rounded-lg px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-amber-200">
                    <span className="text-sky-300 mr-1.5">[{q.categoryLabel}]</span>
                    {q.prompt}
                  </div>
                  <div className="text-[11px] text-emerald-300">Answers: {q.answers.join(', ')}</div>
                  {q.hint && <div className="text-[10px] text-white/55">Hint: {q.hint}</div>}
                </div>
                <button
                  onClick={() => removeQuestion(q.id)}
                  className="p-1 rounded bg-rose-600/30 hover:bg-rose-600/60 text-rose-200 cursor-pointer shrink-0"
                  title="Remove question"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Reward Item Pool */}
      <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-display text-sm font-bold text-emerald-300">
            Reward Item Pool ({cfg.rewardMode === 'all' ? 'All Random Items' : `${cfg.rewardItems.length} Selected`})
          </h4>
          <div className="flex gap-2">
            <button
              onClick={() => setCfg({ ...cfg, rewardMode: 'all' })}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                cfg.rewardMode === 'all' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-white/75'
              }`}
            >
              All Catalog Items
            </button>
            <button
              onClick={() => setCfg({ ...cfg, rewardMode: 'custom' })}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                cfg.rewardMode === 'custom' ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-white/75'
              }`}
            >
              Custom Pool Only
            </button>
          </div>
        </div>

        {cfg.rewardMode === 'custom' && (
          <>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40" />
              <input
                value={rewardSearch}
                onChange={e => setRewardSearch(e.target.value)}
                placeholder="Search skins, items, dogs, packs..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950/70 border border-white/15 text-xs"
              />
            </div>
            {cfg.rewardItems.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {cfg.rewardItems.map(it => (
                  <button
                    key={`${it.kind}:${it.id}`}
                    onClick={() => toggleRewardItem(it as TradeItemRef)}
                    className="px-2 py-0.5 rounded-md bg-emerald-600/35 border border-emerald-400/50 text-[11px] font-bold text-emerald-100 hover:bg-rose-600/40 cursor-pointer"
                  >
                    {it.name} <span className="opacity-65">({it.kind}) ×</span>
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-48 overflow-y-auto game-scroll pr-1">
              {filteredRewards.map(r => {
                const active = cfg.rewardItems.some(x => x.kind === r.ref.kind && x.id === r.ref.id);
                return (
                  <button
                    key={`${r.ref.kind}:${r.ref.id}`}
                    onClick={() => toggleRewardItem(r.ref)}
                    className={`px-2 py-1.5 rounded-lg border text-left text-[11px] font-semibold truncate cursor-pointer ${
                      active
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                        : 'bg-slate-950/60 border-white/10 text-white/80 hover:border-white/30'
                    }`}
                  >
                    <span className="opacity-55 mr-1">[{r.group}]</span>
                    {r.label}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ======================= 2. ADMIN CHAT LOG VIEWER =======================
export function AdminChatLogTab({ token, flash }: TabProps) {
  const [logs, setLogs] = useState<AdminChatLogEntry[]>([]);
  const [roomFilter, setRoomFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const flashRef = useRef(flash);
  flashRef.current = flash;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (roomFilter !== 'all') qs.set('room', roomFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<{ logs: AdminChatLogEntry[] }>(`/api/admin/chat-logs?${qs.toString()}`, { token });
      setLogs(res?.logs || []);
    } catch (e: unknown) {
      flashRef.current(e instanceof Error ? e.message : 'Failed to load chat logs');
    } finally {
      setLoading(false);
    }
  }, [token, roomFilter, search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleClear = async () => {
    try {
      await apiFetch('/api/admin/chat-logs', { method: 'DELETE', token });
      setLogs([]);
      flash('Admin chat log cleared.');
    } catch (e: unknown) {
      flash(e instanceof Error ? e.message : 'Failed to clear chat logs');
    }
  };

  return (
    <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-bold text-sky-300 flex items-center gap-2">
            <MessageSquare className="w-5 h-5" /> Permanent Admin Chat Log ({logs.length})
          </h3>
          <p className="text-xs text-white/65">
            Player chat auto-wipes every hour, while all messages across every room remain archived here for staff review.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={load}
            disabled={loading}
            className="arcade-btn px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            onClick={handleClear}
            className="arcade-btn px-3 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear Log
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          value={roomFilter}
          onChange={e => setRoomFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg bg-slate-950/80 border border-white/20 text-xs font-bold"
        >
          <option value="all">All Rooms</option>
          <option value="marketplace">Marketplace</option>
          <option value="world">3D World / Marketroom / Casino</option>
          <option value="race">Race Lobby</option>
          <option value="minigame">Mini-Games</option>
          <option value="bidding">Bidding Room</option>
        </select>
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter by username or message text..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950/80 border border-white/20 text-xs"
          />
        </div>
      </div>

      <div className="max-h-[460px] overflow-y-auto game-scroll space-y-1 pr-1">
        {logs.length === 0 ? (
          <div className="text-center text-xs text-white/50 py-10">No chat messages recorded yet.</div>
        ) : (
          logs.map(entry => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center gap-2 bg-slate-950/60 border border-white/10 rounded-lg px-3 py-1.5 text-xs"
            >
              <span className="font-num text-[10px] text-white/50 shrink-0">
                {new Date(entry.ts).toLocaleString()}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/35 text-sky-200 text-[10px] font-bold uppercase shrink-0">
                {entry.room}
              </span>
              <span className="inline-flex items-center gap-1 font-bold text-amber-200 shrink-0">
                <StaffRankBadge rank={entry.rank} compact />
                {entry.username}:
              </span>
              <span className="text-white/90 break-words flex-1 min-w-[140px]">{entry.text}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ======================= 3. AVATAR FRAMES MANAGER =======================
const EMPTY_FRAME: CustomAvatarFrameDef = {
  id: '',
  name: '',
  desc: '',
  price: 500,
  currency: 'gold',
  rarity: 'rare',
  borderColor: '#38bdf8',
  glowColor: 'rgba(56,189,248,0.45)',
  badgeText: '',
  imageUrl: '',
  notForSale: false,
};

export function AvatarFramesAdminTab({ token, flash }: TabProps) {
  const [frames, setFrames] = useState<CustomAvatarFrameDef[]>(() => getEffectiveAvatarFrames());
  const [draft, setDraft] = useState<CustomAvatarFrameDef>({ ...EMPTY_FRAME });
  const [saving, setSaving] = useState(false);
  const flashRef = useRef(flash);
  flashRef.current = flash;

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ avatarFrames: CustomAvatarFrameDef[] }>('/api/admin/avatar-frames', { token });
      if (Array.isArray(res?.avatarFrames)) setFrames(res.avatarFrames);
    } catch (e: unknown) {
      flashRef.current(e instanceof Error ? e.message : 'Failed to load avatar frames');
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    if (!draft.name.trim()) {
      flashRef.current('Frame name is required.');
      return;
    }
    const resolvedId = (draft.id || draft.name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/^_+|_+$/g, '');
    if (resolvedId.length < 2) {
      flashRef.current('Frame ID must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{
        frame: CustomAvatarFrameDef;
        avatarFrames: CustomAvatarFrameDef[];
        catalog?: CatalogSyncPayload;
      }>('/api/admin/avatar-frames', { method: 'POST', token, body: { ...draft, id: resolvedId } });
      if (res?.catalog) applyCatalogState(res.catalog);
      if (Array.isArray(res?.avatarFrames)) setFrames(res.avatarFrames);
      flashRef.current(`Saved avatar frame "${draft.name}"!`);
      setDraft({ ...EMPTY_FRAME });
    } catch (e: unknown) {
      flashRef.current(e instanceof Error ? e.message : 'Failed to save frame');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (id === 'classic') {
      flashRef.current('Cannot delete the classic default frame.');
      return;
    }
    try {
      const res = await apiFetch<{ avatarFrames: CustomAvatarFrameDef[]; catalog?: CatalogSyncPayload }>(
        `/api/admin/avatar-frames/${encodeURIComponent(id)}`,
        { method: 'DELETE', token },
      );
      if (res?.catalog) applyCatalogState(res.catalog);
      if (Array.isArray(res?.avatarFrames)) setFrames(res.avatarFrames);
      flashRef.current('Avatar frame deleted.');
    } catch (e: unknown) {
      flashRef.current(e instanceof Error ? e.message : 'Failed to delete frame');
    }
  };

  // Unused import guard for MYSTERY_PACK_CATEGORIES kept tidy
  void MYSTERY_PACK_CATEGORIES;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-4 space-y-3">
        <h3 className="font-display text-lg font-bold text-amber-300 flex items-center gap-2">
          <Sparkles className="w-5 h-5" /> {draft.id ? `Edit Frame: ${draft.id}` : 'Create Avatar Frame'}
        </h3>

        <div className="flex items-center justify-center py-2">
          <div
            className="w-20 h-20 rounded-2xl flex items-center justify-center bg-slate-900 relative"
            style={{
              border: `4px solid ${draft.borderColor || '#38bdf8'}`,
              boxShadow: `0 0 20px ${draft.glowColor || 'rgba(56,189,248,0.4)'}`,
            }}
          >
            {draft.imageUrl ? (
              <img
                src={draft.imageUrl}
                alt={draft.name || 'Frame preview'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover rounded-xl"
              />
            ) : (
              <span className="font-display text-2xl font-bold text-white/80">AB</span>
            )}
            {draft.badgeText && (
              <span
                className="absolute -bottom-2 px-1.5 py-0.5 rounded bg-slate-950 border text-[9px] font-bold uppercase text-white"
                style={{ borderColor: draft.borderColor }}
              >
                {draft.badgeText}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <input
            value={draft.id}
            onChange={e => setDraft({ ...draft, id: e.target.value })}
            placeholder="Frame ID (auto if blank)"
            className="col-span-2 px-3 py-1.5 rounded-lg bg-slate-950/75 border border-white/20"
          />
          <input
            value={draft.name}
            onChange={e => setDraft({ ...draft, name: e.target.value })}
            placeholder="Frame Name"
            className="col-span-2 px-3 py-1.5 rounded-lg bg-slate-950/75 border border-white/20"
          />
          <input
            value={draft.desc || ''}
            onChange={e => setDraft({ ...draft, desc: e.target.value })}
            placeholder="Description"
            className="col-span-2 px-3 py-1.5 rounded-lg bg-slate-950/75 border border-white/20"
          />
          <input
            type="number"
            min={0}
            value={draft.price}
            onChange={e => setDraft({ ...draft, price: Math.max(0, Number(e.target.value) || 0) })}
            placeholder="Price"
            className="px-3 py-1.5 rounded-lg bg-slate-950/75 border border-white/20"
          />
          <select
            value={draft.currency}
            onChange={e => setDraft({ ...draft, currency: e.target.value === 'blue' ? 'blue' : 'gold' })}
            className="px-3 py-1.5 rounded-lg bg-slate-950/75 border border-white/20"
          >
            <option value="gold">Gold Coins</option>
            <option value="blue">Blue Coins (TC)</option>
          </select>
          <select
            value={draft.rarity || 'rare'}
            onChange={e => setDraft({ ...draft, rarity: e.target.value as Rarity })}
            className="px-3 py-1.5 rounded-lg bg-slate-950/75 border border-white/20"
          >
            <option value="normal">Normal</option>
            <option value="rare">Rare</option>
            <option value="prem">Prem</option>
            <option value="event">Event</option>
            <option value="ultra">Ultra</option>
          </select>
          <input
            value={draft.badgeText || ''}
            onChange={e => setDraft({ ...draft, badgeText: e.target.value })}
            placeholder="Badge text"
            className="px-3 py-1.5 rounded-lg bg-slate-950/75 border border-white/20"
          />
          <label className="flex items-center gap-2 px-2 py-1 rounded-lg bg-slate-950/75 border border-white/20">
            <input
              type="color"
              value={(draft.borderColor || '#38bdf8').startsWith('#') ? (draft.borderColor || '#38bdf8') : '#38bdf8'}
              onChange={e => setDraft({ ...draft, borderColor: e.target.value })}
              className="w-6 h-6 bg-transparent cursor-pointer"
            />
            <span className="truncate">Border</span>
          </label>
          <input
            value={draft.glowColor || ''}
            onChange={e => setDraft({ ...draft, glowColor: e.target.value })}
            placeholder="Glow rgba(...)"
            className="px-3 py-1.5 rounded-lg bg-slate-950/75 border border-white/20"
          />
          <input
            value={draft.imageUrl || ''}
            onChange={e => setDraft({ ...draft, imageUrl: e.target.value })}
            placeholder="Optional Image URL (https://...)"
            className="col-span-2 px-3 py-1.5 rounded-lg bg-slate-950/75 border border-white/20"
          />
          <label className="col-span-2 flex items-center gap-2 cursor-pointer text-white/85">
            <input
              type="checkbox"
              checked={Boolean(draft.notForSale)}
              onChange={e => setDraft({ ...draft, notForSale: e.target.checked })}
              className="w-4 h-4 accent-amber-400"
            />
            Not For Sale (Admin grant / event exclusive)
          </label>
        </div>

        <div className="flex gap-2">
          <button
            onClick={handleSave}
            disabled={saving}
            className="arcade-btn flex-1 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
          >
            {saving ? 'Saving...' : draft.id ? 'Update Frame' : 'Create Frame'}
          </button>
          {draft.id && (
            <button
              onClick={() => setDraft({ ...EMPTY_FRAME })}
              className="arcade-btn px-3 py-2 rounded-lg bg-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      <div className="lg:col-span-2 bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-sky-300">All Avatar Frames ({frames.length})</h3>
          <button
            onClick={load}
            className="arcade-btn px-2.5 py-1 rounded-lg bg-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[480px] overflow-y-auto game-scroll pr-1">
          {frames.map(f => (
            <div
              key={f.id}
              className="flex items-center gap-3 bg-slate-950/65 border border-white/15 rounded-xl p-2.5"
            >
              <div
                className="w-12 h-12 rounded-xl bg-slate-900 shrink-0 flex items-center justify-center relative"
                style={{
                  border: `3px solid ${f.borderColor}`,
                  boxShadow: f.glowColor ? `0 0 12px ${f.glowColor}` : undefined,
                }}
              >
                {f.imageUrl ? (
                  <img
                    src={f.imageUrl}
                    alt={f.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover rounded-lg"
                  />
                ) : (
                  <span className="text-xs font-bold text-white/75">{f.name.slice(0, 2).toUpperCase()}</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white truncate">
                  {f.name} <span className="text-[10px] text-white/45">({f.id})</span>
                </div>
                <div className="text-[11px] text-amber-300 font-num">
                  {f.notForSale
                    ? 'Not For Sale'
                    : f.price === 0
                      ? 'FREE'
                      : `${f.price} ${f.currency === 'blue' ? '💎 BC' : '🪙 Gold'}`}
                </div>
                <div className="text-[10px] text-white/55 truncate">{f.rarity || 'normal'}</div>
              </div>
              <div className="flex gap-1 shrink-0">
                <button
                  onClick={() => setDraft({ ...f })}
                  className="p-1.5 rounded bg-sky-600/35 hover:bg-sky-600/60 text-sky-100 cursor-pointer"
                  title="Edit"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                {f.id !== 'classic' && (
                  <button
                    onClick={() => handleDelete(f.id)}
                    className="p-1.5 rounded bg-rose-600/35 hover:bg-rose-600/60 text-rose-100 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
