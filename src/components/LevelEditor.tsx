import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Flag,
  Lock,
  Play,
  Save,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CustomLevelData, CustomLevelItemKind, CustomLevelObject } from '../types/game';
import { apiFetch } from '../utils/api';
import { sound } from '../utils/sound';

interface LevelEditorProps {
  token: string;
  initialSlot?: number;
  verifiedLevelOverride?: CustomLevelData | null;
  onTestLevel: (level: CustomLevelData) => void;
  onBack: () => void;
}

type ToolKind = CustomLevelItemKind | 'eraser';

const CELL_W = 54;
const ROWS = 7; // my = 0 (bottom ground row) .. 6 (top sky row)
const STEP_METERS = 4;

const TOOLS: Array<{ id: ToolKind; label: string; color: string }> = [
  { id: 'crate', label: 'Crate', color: 'from-amber-400 to-orange-600' },
  { id: 'glass', label: 'Glass', color: 'from-sky-300 to-cyan-600' },
  { id: 'saw', label: 'Saw', color: 'from-slate-300 to-slate-600' },
  { id: 'jump_pad', label: 'Jump Pad', color: 'from-rose-400 to-red-600' },
  { id: 'coin', label: 'Coin', color: 'from-yellow-300 to-amber-500' },
  { id: 'eraser', label: 'Eraser', color: 'from-pink-300 to-rose-500' },
];

export function LevelEditor({
  token,
  initialSlot = 1,
  verifiedLevelOverride,
  onTestLevel,
  onBack,
}: LevelEditorProps) {
  const [slots, setSlots] = useState<CustomLevelData[]>([]);
  const [activeSlot, setActiveSlot] = useState(initialSlot);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [objects, setObjects] = useState<CustomLevelObject[]>([]);
  const [verified, setVerified] = useState(false);
  const [published, setPublished] = useState(false);
  const [dirtySinceVerify, setDirtySinceVerify] = useState(false);

  const [tool, setTool] = useState<ToolKind>('crate');
  const [scrollCol, setScrollCol] = useState(0);
  const [statusMsg, setStatusMsg] = useState('Place items on the grid, save, and finish your level to publish.');
  const [busy, setBusy] = useState(false);
  const paintingRef = useRef(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const autoLengthMeters = useMemo(() => {
    if (objects.length === 0) return 50;
    const maxMx = Math.max(...objects.map(o => o.mx));
    return Math.min(600, maxMx + 40);
  }, [objects]);

  const totalCols = Math.min(150, Math.max(50, Math.ceil((autoLengthMeters + 24) / STEP_METERS)));
  const maxScrollCol = Math.max(0, totalCols - 18);
  const maxEditableMx = 560;

  function loadSlotIntoForm(slotData: CustomLevelData) {
    setName(slotData.name || '');
    setDescription(slotData.description || '');
    setObjects(slotData.objects || []);
    setVerified(Boolean(slotData.verified));
    setPublished(Boolean(slotData.published));
    setDirtySinceVerify(false);
    setScrollCol(0);
    if ((slotData.objects || []).length === 0) {
      setStatusMsg('An empty slot: place some things and save.');
    } else if (slotData.published) {
      setStatusMsg('Published & Live in Level Browser!');
    } else if (slotData.verified) {
      setStatusMsg('Verified ✓ — Click Publish to share your level with other players!');
    } else {
      setStatusMsg('Click Test & Finish and cross the Finish Line to unlock Publish!');
    }
  }

  useEffect(() => {
    apiFetch<{ slots: CustomLevelData[] }>('/api/levels/my-slots', { token })
      .then(res => {
        const list = res.slots || [];
        if (verifiedLevelOverride) {
          const merged = list.map(s => (s.slot === verifiedLevelOverride.slot ? verifiedLevelOverride : s));
          setSlots(merged);
          const pick = merged.find(s => s.slot === (verifiedLevelOverride.slot || activeSlot)) || merged[0];
          if (pick) {
            setActiveSlot(pick.slot || 1);
            loadSlotIntoForm(pick);
          }
        } else {
          setSlots(list);
          const pick = list.find(s => s.slot === activeSlot) || list[0];
          if (pick) loadSlotIntoForm(pick);
        }
      })
      .catch(() => {});
  }, [token, verifiedLevelOverride]);

  function selectSlot(slotNum: number) {
    sound.click();
    setActiveSlot(slotNum);
    const found = slots.find(s => s.slot === slotNum);
    if (found) loadSlotIntoForm(found);
  }

  const objMap = useMemo(() => {
    const m = new Map<string, CustomLevelObject>();
    for (const o of objects) m.set(`${o.mx}:${o.my}`, o);
    return m;
  }, [objects]);

  function applyCell(mx: number, my: number, forceErase = false) {
    if (mx < STEP_METERS || mx > maxEditableMx) return;
    const key = `${mx}:${my}`;
    const useEraser = forceErase || tool === 'eraser';

    if (useEraser) {
      if (!objMap.has(key)) return;
      setObjects(prev => prev.filter(o => !(o.mx === mx && o.my === my)));
      setVerified(false);
      setPublished(false);
      setDirtySinceVerify(true);
      sound.click();
      return;
    }

    const existing = objMap.get(key);
    if (existing && existing.kind === tool) return;
    setObjects(prev => {
      const filtered = prev.filter(o => !(o.mx === mx && o.my === my));
      return [...filtered, { id: `${mx}_${my}`, kind: tool, mx, my }];
    });
    setVerified(false);
    setPublished(false);
    setDirtySinceVerify(true);
    sound.click();
  }

  async function saveDraft(): Promise<CustomLevelData | null> {
    setBusy(true);
    try {
      const res = await apiFetch<{ level: CustomLevelData; slots: CustomLevelData[] }>(
        '/api/levels/save',
        {
          method: 'POST',
          token,
          body: {
            slot: activeSlot,
            name: name.trim() || `Level ${activeSlot}`,
            description: description.trim(),
            lengthMeters: autoLengthMeters,
            objects,
          },
        },
      );
      setSlots(res.slots);
      setVerified(res.level.verified);
      setPublished(res.level.published);
      setDirtySinceVerify(false);
      setStatusMsg(
        res.level.verified
          ? 'Saved ✓ Ready to Publish!'
          : 'Saved! Now click Test & Finish and complete your level to publish.',
      );
      return res.level;
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Save failed');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleTestAndFinish() {
    if (objects.length === 0) {
      setStatusMsg('Place at least 1 obstacle or coin before testing!');
      return;
    }
    const saved = await saveDraft();
    if (saved) {
      sound.powerup();
      onTestLevel(saved);
    }
  }

  async function handlePublish() {
    if (!verified || dirtySinceVerify) {
      setStatusMsg('First you must click Test & Finish and beat your level!');
      return;
    }
    setBusy(true);
    try {
      const levelId = `lvl_${slots[0]?.author?.toLowerCase() || ''}_s${activeSlot}`;
      const currentSlotObj = slots.find(s => s.slot === activeSlot);
      const targetId = currentSlotObj?.id || levelId;

      // Save metadata (like title/description) if untouched layout
      await saveDraft();
      const res = await apiFetch<{ level: CustomLevelData; slots: CustomLevelData[] }>(
        '/api/levels/publish',
        {
          method: 'POST',
          token,
          body: { levelId: targetId },
        },
      );
      setSlots(res.slots);
      setPublished(true);
      sound.buy();
      setStatusMsg('Published! Other players can now play your level in Level Browser.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleClearSlot() {
    const currentSlotObj = slots.find(s => s.slot === activeSlot);
    if (!currentSlotObj) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ slots: CustomLevelData[] }>('/api/levels/delete', {
        method: 'POST',
        token,
        body: { levelId: currentSlotObj.id },
      });
      setSlots(res.slots);
      const cleared = res.slots.find(s => s.slot === activeSlot);
      if (cleared) loadSlotIntoForm(cleared);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const stopPaint = () => {
      paintingRef.current = false;
    };
    window.addEventListener('pointerup', stopPaint);
    return () => window.removeEventListener('pointerup', stopPaint);
  }, []);

  const canPublish = verified && !dirtySinceVerify && objects.length > 0 && !busy;

  return (
    <div className="w-screen h-dvh bg-[#151821] text-white flex flex-col select-none overflow-y-auto lg:overflow-hidden game-scroll">
      {/* TOP BAR (matching image_5b87966c.png) */}
      <div className="px-3 sm:px-4 py-2.5 bg-[#11131a] border-b border-slate-800 flex flex-wrap items-center gap-2.5 justify-between">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => {
              sound.click();
              onBack();
            }}
            className="arcade-btn h-9 px-3 rounded-lg bg-slate-800 border-2 border-slate-950 text-white font-display text-sm font-bold flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <h1 className="font-display text-xl sm:text-2xl font-bold text-amber-400 tracking-wide mr-1">
            LEVEL EDITOR
          </h1>

          {/* 3 Slots */}
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map(sNum => {
              const sData = slots.find(s => s.slot === sNum);
              const isSelected = activeSlot === sNum;
              const isEmpty = !sData || (sData.objects.length === 0 && !sData.name);
              return (
                <button
                  key={sNum}
                  onClick={() => selectSlot(sNum)}
                  className={`arcade-btn px-3 py-1 rounded-lg border-2 text-left cursor-pointer min-w-[82px] ${
                    isSelected
                      ? 'bg-gradient-to-b from-lime-400 to-green-600 border-slate-950 text-slate-950'
                      : 'bg-slate-800 border-slate-950 text-white hover:bg-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[10px] font-bold opacity-80 leading-none">
                    <span>Slot {sNum}</span>
                    {sData?.published ? (
                      <Star className="w-3 h-3 fill-amber-300 text-amber-400" />
                    ) : sData?.verified ? (
                      <CheckCircle2 className="w-3 h-3 text-emerald-300" />
                    ) : null}
                  </div>
                  <div className="font-display text-xs font-bold truncate mt-0.5">
                    {isEmpty ? 'Empty' : sData?.name || `Level ${sNum}`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Name + Length Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-extrabold text-slate-400">NAME</span>
            <input
              type="text"
              maxLength={32}
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Name your level"
              className="h-9 w-40 sm:w-48 px-3 rounded-lg bg-[#0b0d12] border border-slate-700 text-sm font-medium text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700">
            <span className="text-[11px] font-extrabold text-slate-400">AUTO LENGTH</span>
            <span className="font-num text-sm font-bold text-emerald-400">{autoLengthMeters} m</span>
            <span className="text-[10px] text-slate-500 hidden md:inline">(+40m past last item)</span>
          </div>
        </div>
      </div>

      {/* GRID CANVAS VIEWPORT */}
      <div className="relative flex-1 m-2 sm:m-3 rounded-2xl overflow-hidden border-[3px] border-slate-900 bg-gradient-to-b from-[#65c3f7] via-[#7cd1fb] to-[#a9e4ff] flex flex-col">
        {/* Scroll Left / Right Arrows */}
        <button
          onClick={() => setScrollCol(s => Math.max(0, s - 5))}
          className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-14 rounded-xl bg-slate-950/60 hover:bg-slate-950/85 border border-white/20 text-white flex items-center justify-center cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <button
          onClick={() => setScrollCol(s => Math.min(maxScrollCol, s + 5))}
          className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-14 rounded-xl bg-slate-950/60 hover:bg-slate-950/85 border border-white/20 text-white flex items-center justify-center cursor-pointer"
        >
          <ChevronRight className="w-6 h-6" />
        </button>

        {/* Scrollable inner strip */}
        <div
          ref={viewportRef}
          className="relative flex-1 overflow-hidden flex flex-col justify-end"
          onContextMenu={e => e.preventDefault()}
        >
          {/* Decorative background hills */}
          <svg
            viewBox="0 0 1200 180"
            preserveAspectRatio="none"
            className="absolute inset-x-0 bottom-8 w-full h-36 pointer-events-none opacity-45"
          >
            <path
              d="M0,180 L0,95 Q180,25 360,90 T720,85 T1080,60 L1200,75 L1200,180 Z"
              fill="#62b56e"
            />
          </svg>

          {/* Grid container shifted by scrollCol */}
          <div
            className="relative transition-transform duration-150 ease-out"
            style={{
              width: totalCols * CELL_W,
              transform: `translateX(${-scrollCol * CELL_W}px)`,
            }}
          >
            {/* START label at column 0 */}
            <div className="absolute left-3 bottom-10 z-10 font-display text-sm font-extrabold text-sky-700 pointer-events-none">
              START
            </div>

            {/* FINISH flag placed dynamically at autoLengthMeters */}
            <div
              className="absolute bottom-8 z-10 flex flex-col items-center pointer-events-none transition-all duration-150"
              style={{ left: Math.max(0, (autoLengthMeters / STEP_METERS) * CELL_W - 24) }}
            >
              <div className="px-2 py-0.5 rounded bg-emerald-600 border border-slate-950 text-[10px] font-display font-bold text-white flex items-center gap-1 shadow whitespace-nowrap">
                <Flag className="w-3 h-3" /> FINISH ({autoLengthMeters}m)
              </div>
              <div className="w-1.5 h-36 bg-slate-900" />
            </div>

            {/* 7 Vertical Rows x totalCols Columns */}
            <div className="relative flex flex-col-reverse">
              {Array.from({ length: ROWS }).map((_, my) => (
                <div key={my} className="flex">
                  {Array.from({ length: totalCols }).map((__, colIdx) => {
                    const mx = colIdx * STEP_METERS;
                    const isStartPad = colIdx === 0;
                    const obj = objMap.get(`${mx}:${my}`);
                    return (
                      <div
                        key={colIdx}
                        onPointerDown={e => {
                          if (isStartPad) return;
                          paintingRef.current = true;
                          applyCell(mx, my, e.button === 2);
                        }}
                        onPointerEnter={() => {
                          if (!paintingRef.current || isStartPad) return;
                          applyCell(mx, my);
                        }}
                        style={{ width: CELL_W, height: CELL_W }}
                        className={`shrink-0 border-r border-t flex items-center justify-center relative cursor-crosshair ${
                          colIdx % 5 === 0
                            ? 'border-r-slate-900/35 border-t-slate-900/15'
                            : 'border-r-slate-900/12 border-t-slate-900/12'
                        } ${isStartPad ? 'bg-sky-400/20 cursor-not-allowed' : 'hover:bg-white/20'}`}
                      >
                        {obj && <EditorTileSprite kind={obj.kind} />}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Green Grass Strip + Brown Ground Ruler (0m, 20m, 40m...) */}
            <div className="h-2.5 bg-gradient-to-b from-[#69df46] to-[#3ca121] border-t border-slate-900/40" />
            <div className="relative h-7 bg-[#7c4d2b] border-t border-slate-950 flex items-center">
              {Array.from({ length: Math.floor(totalCols / 5) + 1 }).map((_, idx) => {
                const m = idx * 20;
                return (
                  <span
                    key={m}
                    style={{ left: idx * 5 * CELL_W + 4 }}
                    className="absolute font-num text-xs font-bold text-amber-100"
                  >
                    {m} m
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* HORIZONTAL GOLD SLIDER */}
      <div className="px-4 py-1 flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={Math.max(1, maxScrollCol)}
          value={scrollCol}
          onChange={e => setScrollCol(Number(e.target.value))}
          className="w-full accent-amber-400 cursor-pointer h-2.5"
        />
      </div>

      {/* BOTTOM TOOLBAR (matching image_5b87966c.png) */}
      <div className="px-3 sm:px-4 pb-2.5 pt-1 flex flex-wrap items-center justify-between gap-2.5">
        {/* Tools */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {TOOLS.map(t => {
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  sound.click();
                  setTool(t.id);
                }}
                className={`arcade-btn w-16 h-14 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                  active
                    ? `bg-gradient-to-b ${t.color} border-amber-300 text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.45)]`
                    : 'bg-[#1f2430] border-slate-800 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <div className="scale-75 h-6 flex items-center justify-center">
                  {t.id === 'eraser' ? (
                    <Eraser className="w-6 h-6 text-pink-200" />
                  ) : (
                    <EditorTileSprite kind={t.id} />
                  )}
                </div>
                <span className="text-[10px] font-bold leading-none">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Description input */}
        <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-md">
          <span className="text-xs font-extrabold text-slate-400 hidden sm:inline">DESCRIPTION</span>
          <input
            type="text"
            maxLength={140}
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Tell players about it (optional)"
            className="flex-1 h-10 px-3 rounded-xl bg-[#0b0d12] border border-slate-700 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
          />
        </div>

        {/* Actions: Save | Test & Finish | Publish */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={saveDraft}
            disabled={busy}
            className="arcade-btn h-10 px-3.5 rounded-xl bg-slate-700 hover:bg-slate-600 border-2 border-slate-950 text-white font-display text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>Save</span>
          </button>

          <button
            onClick={handleTestAndFinish}
            disabled={busy || objects.length === 0}
            className="arcade-btn h-10 px-4 rounded-xl bg-gradient-to-b from-sky-400 to-blue-600 border-2 border-slate-950 text-white font-display text-sm font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-4 h-4 fill-white" />
            <span>Test &amp; Finish</span>
          </button>

          <button
            onClick={handlePublish}
            disabled={!canPublish}
            title={
              canPublish
                ? 'Publish to Level Browser'
                : 'Finish your level in Test & Finish first to unlock Publish'
            }
            className={`arcade-btn h-10 px-4 rounded-xl border-2 border-slate-950 font-display text-sm font-bold flex items-center gap-1.5 ${
              canPublish
                ? 'bg-gradient-to-b from-emerald-400 to-green-600 text-white cursor-pointer'
                : 'bg-slate-800 text-slate-400 cursor-not-allowed opacity-70'
            }`}
          >
            {canPublish ? <Upload className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span>{published ? 'Published ✓' : 'Publish'}</span>
          </button>

          <button
            onClick={handleClearSlot}
            disabled={busy}
            title="Clear Slot"
            className="arcade-btn w-10 h-10 rounded-xl bg-rose-950/70 hover:bg-rose-800 border-2 border-slate-950 text-rose-300 flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Status text footer */}
      <div className="pb-2 text-center text-xs font-bold text-slate-300">
        {statusMsg}
      </div>
    </div>
  );
}

function EditorTileSprite({ kind }: { kind: CustomLevelItemKind }) {
  if (kind === 'crate') {
    return (
      <div className="w-10 h-10 rounded bg-[#c58442] border-2 border-slate-900 flex items-center justify-center shadow">
        <div className="w-6 h-6 border-2 border-slate-900/60 bg-[#a4682c]" />
      </div>
    );
  }
  if (kind === 'glass') {
    return (
      <div className="w-10 h-10 rounded bg-sky-300/65 border-2 border-cyan-100 shadow-inner relative overflow-hidden">
        <div className="absolute -left-2 top-1 w-12 h-2 bg-white/60 -rotate-45" />
      </div>
    );
  }
  if (kind === 'saw') {
    return (
      <div className="w-10 h-10 rounded-full bg-slate-300 border-2 border-slate-950 flex items-center justify-center shadow">
        <div className="w-4 h-4 rounded-full bg-slate-700 border border-slate-950" />
      </div>
    );
  }
  if (kind === 'jump_pad') {
    return (
      <div className="w-10 h-7 flex flex-col items-center justify-end">
        <div className="w-10 h-2.5 rounded bg-red-500 border border-slate-950" />
        <div className="w-6 h-3 border-x-2 border-b-2 border-slate-300" />
      </div>
    );
  }
  return (
    <div className="w-8 h-8 rounded-full bg-yellow-400 border-2 border-slate-950 flex items-center justify-center text-[11px] font-bold text-amber-900 shadow">
      $
    </div>
  );
}
