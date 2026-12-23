import React, { useEffect, useState } from 'react';
import { Flag } from 'lucide-react';
import { playGameBoom, playGameWin } from '../../os/sound';

interface Cell {
  mine: boolean;
  revealed: boolean;
  flagged: boolean;
  count: number;
}

const NUMBER_COLORS = [
  '',
  '#0000ff',
  '#008000',
  '#ff0000',
  '#000080',
  '#800000',
  '#008080',
  '#000000',
  '#808080',
];

function createBoard(rows: number, cols: number, mines: number): Cell[][] {
  const board: Cell[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ mine: false, revealed: false, flagged: false, count: 0 }))
  );
  let placed = 0;
  while (placed < mines) {
    const r = Math.floor(Math.random() * rows);
    const c = Math.floor(Math.random() * cols);
    if (!board[r][c].mine) {
      board[r][c].mine = true;
      placed++;
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c].mine) continue;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && board[nr][nc].mine) n++;
        }
      }
      board[r][c].count = n;
    }
  }
  return board;
}

export function Minesweeper({
  bestSec,
  onWinRecord,
}: {
  bestSec: number | null;
  onWinRecord: (sec: number) => void;
}) {
  const [size, setSize] = useState<'easy' | 'med'>('easy');
  const rows = size === 'easy' ? 9 : 12;
  const cols = size === 'easy' ? 9 : 12;
  const mineCount = size === 'easy' ? 10 : 22;

  const [board, setBoard] = useState<Cell[][]>(() => createBoard(rows, cols, mineCount));
  const [status, setStatus] = useState<'playing' | 'won' | 'lost'>('playing');
  const [seconds, setSeconds] = useState(0);
  const [started, setStarted] = useState(false);
  const [flagMode, setFlagMode] = useState(false);

  useEffect(() => {
    setBoard(createBoard(rows, cols, mineCount));
    setStatus('playing');
    setSeconds(0);
    setStarted(false);
  }, [rows, cols, mineCount]);

  useEffect(() => {
    if (!started || status !== 'playing') return;
    const t = window.setInterval(() => setSeconds((s) => Math.min(999, s + 1)), 1000);
    return () => window.clearInterval(t);
  }, [started, status]);

  const reset = () => {
    setBoard(createBoard(rows, cols, mineCount));
    setStatus('playing');
    setSeconds(0);
    setStarted(false);
  };

  const revealCell = (r: number, c: number) => {
    if (status !== 'playing') return;
    if (flagMode) {
      toggleFlag(r, c);
      return;
    }
    const cell = board[r][c];
    if (cell.revealed || cell.flagged) return;
    if (!started) setStarted(true);

    const next = board.map((row) => row.map((item) => ({ ...item })));
    if (next[r][c].mine) {
      next.forEach((row) => row.forEach((item) => { if (item.mine) item.revealed = true; }));
      setBoard(next);
      setStatus('lost');
      playGameBoom();
      return;
    }

    const stack: Array<[number, number]> = [[r, c]];
    while (stack.length) {
      const [cr, cc] = stack.pop()!;
      const cur = next[cr][cc];
      if (cur.revealed || cur.flagged) continue;
      cur.revealed = true;
      if (cur.count === 0) {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = cr + dr;
            const nc = cc + dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !next[nr][nc].revealed) {
              stack.push([nr, nc]);
            }
          }
        }
      }
    }

    let safeLeft = 0;
    next.forEach((row) => row.forEach((item) => { if (!item.mine && !item.revealed) safeLeft++; }));
    setBoard(next);
    if (safeLeft === 0) {
      setStatus('won');
      playGameWin();
      onWinRecord(seconds);
    }
  };

  const toggleFlag = (r: number, c: number) => {
    if (status !== 'playing' || board[r][c].revealed) return;
    const next = board.map((row) => row.map((item) => ({ ...item })));
    next[r][c].flagged = !next[r][c].flagged;
    setBoard(next);
  };

  const flagsUsed = board.flat().filter((c) => c.flagged).length;
  const minesLeft = mineCount - flagsUsed;

  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#c0c0c0] p-3 text-[12px]">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => setSize('easy')}
          className={`xp-classic-btn px-2.5 py-1 ${size === 'easy' ? 'font-bold ring-1 ring-[#0054e3]' : ''}`}
        >
          Débutant 9×9
        </button>
        <button
          type="button"
          onClick={() => setSize('med')}
          className={`xp-classic-btn px-2.5 py-1 ${size === 'med' ? 'font-bold ring-1 ring-[#0054e3]' : ''}`}
        >
          Moyen 12×12
        </button>
        <button
          type="button"
          onClick={() => setFlagMode((v) => !v)}
          className={`xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1 ${
            flagMode ? 'bg-[#ffe4b5] font-bold ring-1 ring-[#d97706]' : ''
          }`}
          title="Utile sur écran tactile"
        >
          <Flag className="h-3.5 w-3.5 text-[#c9361e]" />
          <span>Mode drapeau</span>
        </button>
      </div>

      {/* Classic 3D Beveled Frame */}
      <div className="xp-bevel-out bg-[#c0c0c0] p-2.5">
        <div className="xp-bevel-in mb-2.5 flex items-center justify-between bg-[#c0c0c0] px-2 py-1.5">
          <div className="min-w-[54px] bg-black px-1.5 py-0.5 text-center font-[var(--font-dos)] text-[20px] font-bold text-[#ff2b2b] tabular-nums">
            {String(Math.max(-99, minesLeft)).padStart(3, '0')}
          </div>
          <button
            type="button"
            onClick={reset}
            className="xp-bevel-out flex h-9 w-9 items-center justify-center bg-[#c0c0c0] text-[18px] active:border-[#7b7b7b]"
            title="Nouvelle partie"
          >
            {status === 'lost' ? '😵' : status === 'won' ? '😎' : '🙂'}
          </button>
          <div className="min-w-[54px] bg-black px-1.5 py-0.5 text-center font-[var(--font-dos)] text-[20px] font-bold text-[#ff2b2b] tabular-nums">
            {String(seconds).padStart(3, '0')}
          </div>
        </div>

        <div
          className="xp-bevel-in grid gap-0 bg-[#7b7b7b]"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(24px, 30px))` }}
        >
          {board.map((row, r) =>
            row.map((cell, c) => (
              <button
                key={`${r}-${c}`}
                type="button"
                onClick={() => revealCell(r, c)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  toggleFlag(r, c);
                }}
                className={`flex aspect-square items-center justify-center text-[13px] font-bold select-none ${
                  cell.revealed
                    ? `border border-[#9e9e9e] ${cell.mine ? 'bg-[#ff4d4d]' : 'bg-[#dcdcdc]'}`
                    : 'xp-bevel-out bg-[#c0c0c0] hover:brightness-105'
                }`}
                style={{ color: cell.revealed && !cell.mine ? NUMBER_COLORS[cell.count] : undefined }}
              >
                {cell.revealed
                  ? cell.mine
                    ? '💣'
                    : cell.count > 0
                      ? cell.count
                      : ''
                  : cell.flagged
                    ? '🚩'
                    : ''}
              </button>
            ))
          )}
        </div>
      </div>

      <div className="text-[11.5px] font-medium text-[#222]">
        {status === 'won'
          ? `Bravo ! Victoire en ${seconds} s.`
          : status === 'lost'
            ? 'Mine touchée ! Cliquez sur le visage pour rejouer.'
            : `Clic gauche : révéler · Clic droit : drapeau${bestSec !== null ? ` · Record : ${bestSec} s` : ''}`}
      </div>
    </div>
  );
}
