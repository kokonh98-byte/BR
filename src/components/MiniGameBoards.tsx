import { useEffect, useRef, useState } from 'react';
import type {
  DotsAndBoxesBoardState,
  MillsBoardState,
  RpsBoardState,
  RpsChoice,
  TicTacToeBoardState,
} from '../types/game';
import { sound } from '../utils/sound';

// ---------- 1) INFINITY TIC-TAC-TOE 3x3 BOARD (MAX 3 MARKS PER PLAYER, FIFO) ----------
export function TicTacToeBoard({
  board,
  myRole,
  headsName,
  tailsName,
  onMove,
}: {
  board: TicTacToeBoardState;
  myRole: 'heads' | 'tails' | null;
  headsName: string;
  tailsName: string;
  onMove: (index: number) => void;
}) {
  const isMyTurn = myRole === board.turn && !board.winLine && !board.draw;
  const winSet = new Set(board.winLine || []);
  const headsQueue = board.moveQueues?.heads || [];
  const tailsQueue = board.moveQueues?.tails || [];
  const oldestHeads = headsQueue.length >= 3 ? headsQueue[0] : -1;
  const oldestTails = tailsQueue.length >= 3 ? tailsQueue[0] : -1;
  const prevTurnRef = useRef(board.turn);
  useEffect(() => {
    if (board.turn !== prevTurnRef.current) {
      sound.boardPlace();
    }
    prevTurnRef.current = board.turn;
  }, [board.turn]);

  return (
    <div className="flex flex-col items-center gap-2.5 py-1">
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/60 text-fuchsia-200 text-[10px] font-extrabold uppercase tracking-wider">
        <span>∞</span>
        <span>Infinity Mode · Max 3 Marks (4th removes oldest!)</span>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold">
        <span
          className={`px-2.5 py-1 rounded-full border ${
            board.turn === 'heads' && !board.winLine && !board.draw
              ? 'bg-amber-400 text-slate-950 border-white shadow'
              : 'bg-slate-900 text-amber-300 border-amber-500/40'
          }`}
        >
          ❌ {headsName} <span className="font-num opacity-80">({headsQueue.length}/3)</span>
        </span>
        <span className="text-slate-400 font-display">VS</span>
        <span
          className={`px-2.5 py-1 rounded-full border ${
            board.turn === 'tails' && !board.winLine && !board.draw
              ? 'bg-sky-400 text-slate-950 border-white shadow'
              : 'bg-slate-900 text-sky-300 border-sky-500/40'
          }`}
        >
          ⭕ {tailsName} <span className="font-num opacity-80">({tailsQueue.length}/3)</span>
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 bg-slate-950/85 p-2.5 rounded-2xl border-2 border-emerald-400/50 shadow-xl">
        {board.cells.map((cell, idx) => {
          const isWin = winSet.has(idx);
          const isNextOutHeads = !board.winLine && cell === 'heads' && idx === oldestHeads && board.turn === 'heads';
          const isNextOutTails = !board.winLine && cell === 'tails' && idx === oldestTails && board.turn === 'tails';
          const isFadingHeads = !board.winLine && cell === 'heads' && idx === oldestHeads;
          const isFadingTails = !board.winLine && cell === 'tails' && idx === oldestTails;
          const isNextOut = isNextOutHeads || isNextOutTails;
          const isFading = isFadingHeads || isFadingTails;
          const canClick = isMyTurn && cell === null;
          return (
            <button
              key={idx}
              type="button"
              disabled={!canClick}
              onClick={() => {
                if (!canClick) return;
                sound.click();
                onMove(idx);
              }}
              className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl border-2 flex items-center justify-center font-display text-3xl sm:text-4xl font-black transition-all ${
                isWin
                  ? 'bg-emerald-500/35 border-amber-300 scale-105 shadow-[0_0_16px_rgba(251,191,36,0.5)]'
                  : isNextOut
                    ? 'bg-rose-500/15 border-rose-400/80 border-dashed text-rose-200 opacity-65 animate-pulse'
                    : cell === 'heads'
                      ? `bg-amber-500/15 border-amber-400/60 text-amber-300 ${isFading ? 'opacity-70' : ''}`
                      : cell === 'tails'
                        ? `bg-sky-500/15 border-sky-400/60 text-sky-300 ${isFading ? 'opacity-70' : ''}`
                        : canClick
                          ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 hover:border-emerald-400 cursor-pointer'
                          : 'bg-slate-900/70 border-slate-800 text-slate-600'
              }`}
            >
              {cell === 'heads' ? '✕' : cell === 'tails' ? '◯' : ''}
              {isFading && !isWin && (
                <span className="absolute bottom-0.5 inset-x-0 text-center text-[8px] font-black uppercase tracking-tight text-rose-300">
                  {isNextOut ? 'Next Out' : 'Oldest'}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="text-xs font-display font-bold text-center">
        {board.winLine ? (
          <span className="text-amber-300">Winner Decided!</span>
        ) : isMyTurn ? (
          <span className="text-emerald-300 animate-pulse">
            {(myRole === 'heads' ? headsQueue.length : tailsQueue.length) >= 3
              ? 'Your Turn — Your oldest mark vanishes on this move!'
              : 'Your Turn — Click an empty square!'}
          </span>
        ) : (
          <span className="text-slate-400">
            Waiting for {board.turn === 'heads' ? headsName : tailsName}...
          </span>
        )}
      </div>
    </div>
  );
}

// ---------- 2) DOTS & BOXES (4x4 dots = 3x3 boxes) ----------
export function DotsAndBoxesBoard({
  board,
  myRole,
  headsName,
  tailsName,
  onMove,
}: {
  board: DotsAndBoxesBoardState;
  myRole: 'heads' | 'tails' | null;
  headsName: string;
  tailsName: string;
  onMove: (edgeType: 'h' | 'v', index: number) => void;
}) {
  const finished = board.scores.heads + board.scores.tails >= 9;
  const isMyTurn = myRole === board.turn && !finished;
  const edgeCount =
    board.hEdges.filter(Boolean).length + board.vEdges.filter(Boolean).length;
  const boxTotal = board.scores.heads + board.scores.tails;
  const prevStateRef = useRef({ edgeCount, boxTotal });
  useEffect(() => {
    if (boxTotal > prevStateRef.current.boxTotal) {
      sound.boxCapture();
    } else if (edgeCount > prevStateRef.current.edgeCount) {
      sound.boardPlace();
    }
    prevStateRef.current = { edgeCount, boxTotal };
  }, [edgeCount, boxTotal]);
  const pad = 26;
  const step = 62;
  const svgSize = pad * 2 + step * 3; // 238

  return (
    <div className="flex flex-col items-center gap-2 py-1">
      <div className="flex items-center gap-3 text-xs font-bold">
        <span
          className={`px-2.5 py-1 rounded-full border ${
            board.turn === 'heads' && !finished
              ? 'bg-amber-400 text-slate-950 border-white shadow'
              : 'bg-slate-900 text-amber-300 border-amber-500/40'
          }`}
        >
          {headsName}: {board.scores.heads}
        </span>
        <span
          className={`px-2.5 py-1 rounded-full border ${
            board.turn === 'tails' && !finished
              ? 'bg-sky-400 text-slate-950 border-white shadow'
              : 'bg-slate-900 text-sky-300 border-sky-500/40'
          }`}
        >
          {tailsName}: {board.scores.tails}
        </span>
      </div>

      <div className="rounded-2xl bg-slate-950/90 border-2 border-emerald-400/50 p-2 shadow-xl">
        <svg viewBox={`0 0 ${svgSize} ${svgSize}`} className="w-56 h-56 sm:w-64 sm:h-64 select-none">
          {/* Claimed Boxes */}
          {[0, 1, 2].map(r =>
            [0, 1, 2].map(c => {
              const owner = board.boxes[r * 3 + c];
              if (!owner) return null;
              return (
                <g key={`box-${r}-${c}`}>
                  <rect
                    x={pad + c * step + 5}
                    y={pad + r * step + 5}
                    width={step - 10}
                    height={step - 10}
                    rx={8}
                    fill={owner === 'heads' ? 'rgba(251,191,36,0.28)' : 'rgba(56,189,248,0.28)'}
                  />
                  <text
                    x={pad + c * step + step / 2}
                    y={pad + r * step + step / 2 + 5}
                    textAnchor="middle"
                    fontSize="16"
                    fontWeight="900"
                    fill={owner === 'heads' ? '#fde047' : '#7dd3fc'}
                  >
                    {owner === 'heads' ? 'P1' : 'P2'}
                  </text>
                </g>
              );
            }),
          )}

          {/* Horizontal Edges: 4 rows x 3 cols */}
          {[0, 1, 2, 3].map(r =>
            [0, 1, 2].map(c => {
              const idx = r * 3 + c;
              const owner = board.hEdges[idx];
              const x1 = pad + c * step;
              const x2 = x1 + step;
              const y = pad + r * step;
              const clickable = isMyTurn && owner === null;
              return (
                <g
                  key={`h-${idx}`}
                  onClick={() => {
                    if (!clickable) return;
                    sound.click();
                    onMove('h', idx);
                  }}
                  style={{ cursor: clickable ? 'pointer' : 'default' }}
                >
                  <line x1={x1 + 6} y1={y} x2={x2 - 6} y2={y} stroke="transparent" strokeWidth={18} />
                  <line
                    x1={x1 + 5}
                    y1={y}
                    x2={x2 - 5}
                    y2={y}
                    stroke={
                      owner === 'heads'
                        ? '#fbbf24'
                        : owner === 'tails'
                          ? '#38bdf8'
                          : clickable
                            ? '#475569'
                            : '#1e293b'
                    }
                    strokeWidth={owner ? 7 : 5}
                    strokeLinecap="round"
                  />
                </g>
              );
            }),
          )}

          {/* Vertical Edges: 3 rows x 4 cols */}
          {[0, 1, 2].map(r =>
            [0, 1, 2, 3].map(c => {
              const idx = r * 4 + c;
              const owner = board.vEdges[idx];
              const x = pad + c * step;
              const y1 = pad + r * step;
              const y2 = y1 + step;
              const clickable = isMyTurn && owner === null;
              return (
                <g
                  key={`v-${idx}`}
                  onClick={() => {
                    if (!clickable) return;
                    sound.click();
                    onMove('v', idx);
                  }}
                  style={{ cursor: clickable ? 'pointer' : 'default' }}
                >
                  <line x1={x} y1={y1 + 6} x2={x} y2={y2 - 6} stroke="transparent" strokeWidth={18} />
                  <line
                    x1={x}
                    y1={y1 + 5}
                    x2={x}
                    y2={y2 - 5}
                    stroke={
                      owner === 'heads'
                        ? '#fbbf24'
                        : owner === 'tails'
                          ? '#38bdf8'
                          : clickable
                            ? '#475569'
                            : '#1e293b'
                    }
                    strokeWidth={owner ? 7 : 5}
                    strokeLinecap="round"
                  />
                </g>
              );
            }),
          )}

          {/* 4x4 Dots */}
          {[0, 1, 2, 3].map(r =>
            [0, 1, 2, 3].map(c => (
              <circle
                key={`dot-${r}-${c}`}
                cx={pad + c * step}
                cy={pad + r * step}
                r={5.5}
                fill="#f8fafc"
                stroke="#0f172a"
                strokeWidth={2}
              />
            )),
          )}
        </svg>
      </div>

      <div className="text-xs font-display font-bold text-center">
        {finished ? (
          <span className="text-amber-300">Match Complete!</span>
        ) : isMyTurn ? (
          <span className="text-emerald-300 animate-pulse">Your Turn — Click any empty line!</span>
        ) : (
          <span className="text-slate-400">
            Waiting for {board.turn === 'heads' ? headsName : tailsName}...
          </span>
        )}
      </div>
    </div>
  );
}

// ---------- 3) NINE MEN'S MORRIS (MILLS) 24-NODE BOARD ----------
// Coordinates inside 260x260 viewBox
const MILLS_COORDS: Array<[number, number]> = [
  // Outer ring (0..7)
  [22, 22], [130, 22], [238, 22], [238, 130], [238, 238], [130, 238], [22, 238], [22, 130],
  // Middle ring (8..15)
  [58, 58], [130, 58], [202, 58], [202, 130], [202, 202], [130, 202], [58, 202], [58, 130],
  // Inner ring (16..23)
  [94, 94], [130, 94], [166, 94], [166, 130], [166, 166], [130, 166], [94, 166], [94, 130],
];

const MILLS_SEGMENTS: Array<[number, number]> = [
  [0, 2], [2, 4], [4, 6], [6, 0],
  [8, 10], [10, 12], [12, 14], [14, 8],
  [16, 18], [18, 20], [20, 22], [22, 16],
  [1, 17], [3, 19], [5, 21], [7, 23],
];

const MILLS_ADJ_CLIENT: number[][] = [
  [1, 7], [0, 2, 9], [1, 3], [2, 4, 11], [3, 5], [4, 6, 13], [5, 7], [6, 0, 15],
  [9, 15], [8, 10, 1, 17], [9, 11], [10, 12, 3, 19], [11, 13], [12, 14, 5, 21], [13, 15], [14, 8, 7, 23],
  [17, 23], [16, 18, 9], [17, 19], [18, 20, 11], [19, 21], [20, 22, 13], [21, 23], [22, 16, 15],
];

const MILLS_LINES_CLIENT: number[][] = [
  [0, 1, 2], [2, 3, 4], [4, 5, 6], [6, 7, 0],
  [8, 9, 10], [10, 11, 12], [12, 13, 14], [14, 15, 8],
  [16, 17, 18], [18, 19, 20], [20, 21, 22], [22, 23, 16],
  [1, 9, 17], [3, 11, 19], [5, 13, 21], [7, 15, 23],
];

function isNodeInMillClient(nodes: Array<'heads' | 'tails' | null>, idx: number, owner: 'heads' | 'tails'): boolean {
  return MILLS_LINES_CLIENT.some(line => line.includes(idx) && line.every(n => nodes[n] === owner));
}

export function MillsBoard({
  board,
  myRole,
  headsName,
  tailsName,
  finished,
  onClickNode,
}: {
  board: MillsBoardState;
  myRole: 'heads' | 'tails' | null;
  headsName: string;
  tailsName: string;
  finished: boolean;
  onClickNode: (node: number) => void;
}) {
  const isMyTurn = myRole === board.turn && !finished;
  const oppRole: 'heads' | 'tails' | null = myRole === 'heads' ? 'tails' : myRole === 'tails' ? 'heads' : null;
  const myOnBoard = myRole ? board.nodes.filter(n => n === myRole).length : 0;
  const canFly = Boolean(myRole && board.toPlace[myRole] === 0 && myOnBoard <= 3);
  const oppHasNonMill = Boolean(
    oppRole && board.nodes.some((n, i) => n === oppRole && !isNodeInMillClient(board.nodes, i, oppRole)),
  );
  const placedSig = board.nodes.map(n => (n ? n[0] : '.')).join('');
  const nodeCount = board.nodes.filter(Boolean).length;
  const prevMillsRef = useRef({ placedSig, nodeCount, mustCapture: board.mustCapture });
  useEffect(() => {
    const prev = prevMillsRef.current;
    if (board.mustCapture && !prev.mustCapture) {
      sound.millRemove();
    } else if (nodeCount < prev.nodeCount) {
      sound.millRemove();
    } else if (placedSig !== prev.placedSig) {
      sound.boardPlace();
    }
    prevMillsRef.current = { placedSig, nodeCount, mustCapture: board.mustCapture };
  }, [placedSig, nodeCount, board.mustCapture]);

  return (
    <div className="flex flex-col items-center gap-2 py-1">
      <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold">
        <span
          className={`px-2.5 py-0.5 rounded-full border ${
            board.turn === 'heads' && !finished
              ? 'bg-amber-400 text-slate-950 border-white shadow'
              : 'bg-slate-900 text-amber-300 border-amber-500/40'
          }`}
        >
          🟡 {headsName} (Left: {board.toPlace.heads})
        </span>
        <span
          className={`px-2.5 py-0.5 rounded-full border ${
            board.turn === 'tails' && !finished
              ? 'bg-sky-400 text-slate-950 border-white shadow'
              : 'bg-slate-900 text-sky-300 border-sky-500/40'
          }`}
        >
          🔵 {tailsName} (Left: {board.toPlace.tails})
        </span>
      </div>

      <div className="rounded-2xl bg-slate-950/90 border-2 border-emerald-400/50 p-2 shadow-xl">
        <svg viewBox="0 0 260 260" className="w-56 h-56 sm:w-64 sm:h-64 select-none">
          {MILLS_SEGMENTS.map(([a, b], i) => (
            <line
              key={i}
              x1={MILLS_COORDS[a][0]}
              y1={MILLS_COORDS[a][1]}
              x2={MILLS_COORDS[b][0]}
              y2={MILLS_COORDS[b][1]}
              stroke="#475569"
              strokeWidth={3.5}
              strokeLinecap="round"
            />
          ))}

          {MILLS_COORDS.map(([cx, cy], idx) => {
            const owner = board.nodes[idx];
            const isSelected = board.selectedNode === idx;
            const isLegalMoveTarget =
              isMyTurn &&
              !board.mustCapture &&
              myRole !== null &&
              board.toPlace[myRole] === 0 &&
              board.selectedNode !== null &&
              owner === null &&
              (canFly || MILLS_ADJ_CLIENT[board.selectedNode].includes(idx));
            const isShieldedInMill = Boolean(
              isMyTurn &&
              board.mustCapture &&
              oppRole &&
              owner === oppRole &&
              oppHasNonMill &&
              isNodeInMillClient(board.nodes, idx, oppRole),
            );
            const isCapturable = isMyTurn && board.mustCapture && owner === oppRole && !isShieldedInMill;
            const canPlace = isMyTurn && !board.mustCapture && myRole !== null && board.toPlace[myRole] > 0 && owner === null;
            const canSelectOwn = isMyTurn && !board.mustCapture && myRole !== null && board.toPlace[myRole] === 0 && owner === myRole;
            const interactive = canPlace || isCapturable || canSelectOwn || isLegalMoveTarget;

            return (
              <g
                key={idx}
                onClick={() => {
                  if (!interactive) return;
                  sound.click();
                  onClickNode(idx);
                }}
                style={{ cursor: interactive ? 'pointer' : 'default' }}
              >
                <circle cx={cx} cy={cy} r={14} fill="transparent" />
                {isSelected && (
                  <circle cx={cx} cy={cy} r={12.5} fill="none" stroke="#34d399" strokeWidth={2.5} />
                )}
                {isCapturable && (
                  <circle cx={cx} cy={cy} r={12.5} fill="none" stroke="#fb7185" strokeWidth={2.5} strokeDasharray="3 2" />
                )}
                {isShieldedInMill && (
                  <circle cx={cx} cy={cy} r={12} fill="none" stroke="#64748b" strokeWidth={1.5} opacity={0.65} />
                )}
                {isLegalMoveTarget && (
                  <circle cx={cx} cy={cy} r={9} fill="rgba(52,211,153,0.28)" stroke="#34d399" strokeWidth={1.5} />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={owner ? 9.5 : 5}
                  fill={
                    owner === 'heads'
                      ? '#fbbf24'
                      : owner === 'tails'
                        ? '#38bdf8'
                        : canPlace
                          ? '#64748b'
                          : '#334155'
                  }
                  stroke="#0f172a"
                  strokeWidth={2}
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="text-[11px] font-bold text-center max-w-xs">
        {board.lastActionText && <div className="text-amber-200">{board.lastActionText}</div>}
        {!finished && isMyTurn && (
          <div className="text-emerald-300 mt-0.5">
            {board.mustCapture
              ? 'MILL! Click an opponent piece to capture!'
              : myRole && board.toPlace[myRole] > 0
                ? 'Click any dot to place your piece'
                : board.selectedNode !== null
                  ? canFly
                    ? 'Click any empty dot to fly!'
                    : 'Click a green connected dot to move'
                  : 'Select one of your pieces to move'}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- 4) ROCK PAPER SCISSORS (BEST OF 3 / FIRST TO 2) ----------
const RPS_CHOICES: Array<{ id: RpsChoice; icon: string; label: string; beats: string }> = [
  { id: 'rock', icon: '✊', label: 'Rock', beats: 'Beats Scissors' },
  { id: 'paper', icon: '✋', label: 'Paper', beats: 'Beats Rock' },
  { id: 'scissors', icon: '✌️', label: 'Scissors', beats: 'Beats Paper' },
];

function rpsIcon(c: RpsChoice | 'hidden' | null) {
  if (c === 'rock') return '✊';
  if (c === 'paper') return '✋';
  if (c === 'scissors') return '✌️';
  return '🔒';
}

export function RockPaperScissorsBoard({
  board,
  myRole,
  headsName,
  tailsName,
  finished,
  onPick,
}: {
  board: RpsBoardState;
  myRole: 'heads' | 'tails' | null;
  headsName: string;
  tailsName: string;
  finished: boolean;
  onPick: (choice: RpsChoice) => void;
}) {
  const [pendingPick, setPendingPick] = useState<RpsChoice | null>(null);

  const prevHistRef = useRef(board.history.length);
  useEffect(() => {
    setPendingPick(null);
    if (board.history.length > prevHistRef.current) {
      const newest = board.history[board.history.length - 1];
      if (!newest || newest.winner === 'draw') {
        sound.rpsThrow();
      } else if (myRole && newest.winner === myRole) {
        sound.coin(true);
      } else if (myRole) {
        sound.errorBuzz();
      } else {
        sound.rpsThrow();
      }
    }
    prevHistRef.current = board.history.length;
  }, [board.round, board.history.length, board.scores.heads, board.scores.tails, finished, myRole, board.history]);

  const serverPick = myRole ? board.picks[myRole] : null;
  const effectiveMyPick = serverPick ?? pendingPick;
  const oppRole: 'heads' | 'tails' | null = myRole === 'heads' ? 'tails' : myRole === 'tails' ? 'heads' : null;
  const oppPick = oppRole ? board.picks[oppRole] : null;
  const canPick = Boolean(myRole && !finished && effectiveMyPick === null);
  const lastRound = board.history.length > 0 ? board.history[board.history.length - 1] : null;

  return (
    <div className="flex flex-col items-center gap-3 py-1 w-full max-w-md">
      {/* Scoreboard */}
      <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold">
        <span className="px-3 py-1 rounded-2xl bg-amber-500/20 border border-amber-400/60 text-amber-200 font-num">
          {headsName}: {board.scores.heads}
        </span>
        <span className="px-2.5 py-1 rounded-2xl bg-slate-900 border border-white/15 text-emerald-300 font-display">
          {finished ? 'Final Score' : `Round ${board.round} · First to 2`}
        </span>
        <span className="px-3 py-1 rounded-2xl bg-sky-500/20 border border-sky-400/60 text-sky-200 font-num">
          {tailsName}: {board.scores.tails}
        </span>
      </div>

      {/* Prominent Last Round Result Banner */}
      {lastRound && (
        <div
          className={`w-full rounded-xl border px-3 py-1.5 text-center text-xs font-bold ${
            lastRound.winner === 'draw'
              ? 'bg-slate-800/85 border-slate-500/60 text-slate-200'
              : lastRound.winner === myRole
                ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200'
                : 'bg-rose-500/20 border-rose-400/60 text-rose-200'
          }`}
        >
          Round {lastRound.round}: {headsName} {rpsIcon(lastRound.headsChoice)} vs {rpsIcon(lastRound.tailsChoice)} {tailsName} —{' '}
          {lastRound.winner === 'draw'
            ? 'Tie! Pick again!'
            : `${lastRound.winner === 'heads' ? headsName : tailsName} won the round!`}
        </div>
      )}

      {/* Round Status Pills */}
      {!finished && (
        <div className="flex items-center justify-center gap-2 text-[11px] font-bold">
          <span
            className={`px-2.5 py-1 rounded-xl border ${
              board.picks.heads || (myRole === 'heads' && pendingPick)
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : 'bg-slate-900/70 border-slate-700 text-slate-400'
            }`}
          >
            {headsName}: {board.picks.heads || (myRole === 'heads' && pendingPick) ? '🔒 Pick Locked' : 'Thinking...'}
          </span>
          <span
            className={`px-2.5 py-1 rounded-xl border ${
              board.picks.tails || (myRole === 'tails' && pendingPick)
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : 'bg-slate-900/70 border-slate-700 text-slate-400'
            }`}
          >
            {tailsName}: {board.picks.tails || (myRole === 'tails' && pendingPick) ? '🔒 Pick Locked' : 'Thinking...'}
          </span>
        </div>
      )}

      {/* Secret Choice Cards */}
      <div className="grid grid-cols-3 gap-2.5 w-full">
        {RPS_CHOICES.map(ch => {
          const isSelected = effectiveMyPick === ch.id;
          return (
            <button
              key={ch.id}
              type="button"
              disabled={!canPick}
              onClick={e => {
                e.currentTarget.blur();
                if (!canPick) return;
                setPendingPick(ch.id);
                sound.rpsThrow();
                onPick(ch.id);
              }}
              className={`rounded-2xl border-2 p-3 flex flex-col items-center justify-center gap-1 transition-all ${
                isSelected
                  ? 'bg-emerald-500/35 border-amber-300 scale-105 ring-2 ring-amber-300/60 shadow-[0_0_20px_rgba(251,191,36,0.5)]'
                  : canPick
                    ? 'bg-slate-950/90 hover:bg-slate-900 border-emerald-400/45 hover:border-amber-300 active:scale-95 cursor-pointer'
                    : 'bg-slate-950/60 border-slate-800 opacity-60 cursor-default'
              }`}
            >
              <span className="text-3xl sm:text-4xl">{ch.icon}</span>
              <span className="font-display text-xs sm:text-sm font-extrabold text-white">{ch.label}</span>
              <span className="text-[9px] text-slate-400 font-bold">{ch.beats}</span>
            </button>
          );
        })}
      </div>

      {/* Action Hint */}
      <div className="text-xs font-display font-bold text-center">
        {finished ? (
          <span className="text-amber-300">Match Complete!</span>
        ) : !myRole ? (
          <span className="text-purple-300">Spectating secret moves...</span>
        ) : effectiveMyPick !== null ? (
          <span className="text-emerald-300 animate-pulse">
            {oppPick === 'hidden'
              ? 'Revealing round...'
              : `Locked ${rpsIcon(effectiveMyPick)} — Waiting for opponent...`}
          </span>
        ) : (
          <span className="text-amber-200">Pick Rock, Paper, or Scissors secretly!</span>
        )}
      </div>

      {/* Round History */}
      {board.history.length > 0 && (
        <div className="w-full flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
          {board.history.map(h => (
            <span
              key={h.round}
              className="px-2 py-0.5 rounded-xl bg-slate-950/85 border border-white/15 text-[10px] font-bold text-slate-200"
            >
              R{h.round}: {rpsIcon(h.headsChoice)} vs {rpsIcon(h.tailsChoice)} →{' '}
              <span className={h.winner === 'heads' ? 'text-amber-300' : h.winner === 'tails' ? 'text-sky-300' : 'text-slate-400'}>
                {h.winner === 'heads' ? headsName : h.winner === 'tails' ? tailsName : 'Tie'}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

