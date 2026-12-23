import React, { useEffect, useRef, useState } from 'react';
import { playGameBoom, playGameEat } from '../../os/sound';

const COLS = 10;
const ROWS = 18;
const SHAPES = [
  { color: '#22d3ee', blocks: [[1, 1, 1, 1]] },
  { color: '#facc15', blocks: [[1, 1], [1, 1]] },
  { color: '#a855f7', blocks: [[0, 1, 0], [1, 1, 1]] },
  { color: '#22c55e', blocks: [[0, 1, 1], [1, 1, 0]] },
  { color: '#ef4444', blocks: [[1, 1, 0], [0, 1, 1]] },
  { color: '#3b82f6', blocks: [[1, 0, 0], [1, 1, 1]] },
  { color: '#f97316', blocks: [[0, 0, 1], [1, 1, 1]] },
];

type Piece = { x: number; y: number; color: string; blocks: number[][] };

function randomPiece(): Piece {
  const s = SHAPES[Math.floor(Math.random() * SHAPES.length)];
  return { x: Math.floor((COLS - s.blocks[0].length) / 2), y: 0, color: s.color, blocks: s.blocks };
}

function rotateMatrix(mat: number[][]): number[][] {
  return mat[0].map((_, c) => mat.map((row) => row[c]).reverse());
}

export function TetrisGame({
  highScore,
  onScore,
}: {
  highScore: number;
  onScore: (score: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gridRef = useRef<(string | null)[][]>(
    Array.from({ length: ROWS }, () => Array(COLS).fill(null))
  );
  const pieceRef = useRef<Piece>(randomPiece());
  const scoreRef = useRef(0);
  const [score, setScore] = useState(0);
  const [running, setRunning] = useState(false);
  const [gameOver, setGameOver] = useState(false);

  const collides = (p: Piece) => {
    for (let r = 0; r < p.blocks.length; r++) {
      for (let c = 0; c < p.blocks[r].length; c++) {
        if (!p.blocks[r][c]) continue;
        const nx = p.x + c;
        const ny = p.y + r;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && gridRef.current[ny][nx]) return true;
      }
    }
    return false;
  };

  const draw = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const size = 20;
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const col = gridRef.current[r][c];
        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        ctx.strokeRect(c * size, r * size, size, size);
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(c * size + 1, r * size + 1, size - 2, size - 2);
        }
      }
    }

    const p = pieceRef.current;
    p.blocks.forEach((row, r) =>
      row.forEach((val, c) => {
        if (!val) return;
        ctx.fillStyle = p.color;
        ctx.fillRect((p.x + c) * size + 1, (p.y + r) * size + 1, size - 2, size - 2);
      })
    );
  };

  const lockAndClear = () => {
    const p = pieceRef.current;
    p.blocks.forEach((row, r) =>
      row.forEach((val, c) => {
        if (val && p.y + r >= 0) {
          gridRef.current[p.y + r][p.x + c] = p.color;
        }
      })
    );

    let cleared = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (gridRef.current[r].every(Boolean)) {
        gridRef.current.splice(r, 1);
        gridRef.current.unshift(Array(COLS).fill(null));
        cleared++;
        r++;
      }
    }
    if (cleared > 0) {
      playGameEat();
      scoreRef.current += cleared * 100;
      setScore(scoreRef.current);
      onScore(scoreRef.current);
    }

    pieceRef.current = randomPiece();
    if (collides(pieceRef.current)) {
      setRunning(false);
      setGameOver(true);
      playGameBoom();
    }
  };

  const move = (dx: number, dy: number) => {
    if (!running || gameOver) return;
    const candidate = { ...pieceRef.current, x: pieceRef.current.x + dx, y: pieceRef.current.y + dy };
    if (!collides(candidate)) {
      pieceRef.current = candidate;
    } else if (dy > 0) {
      lockAndClear();
    }
    draw();
  };

  const rotate = () => {
    if (!running || gameOver) return;
    const candidate = { ...pieceRef.current, blocks: rotateMatrix(pieceRef.current.blocks) };
    if (!collides(candidate)) {
      pieceRef.current = candidate;
      draw();
    }
  };

  const reset = () => {
    gridRef.current = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    pieceRef.current = randomPiece();
    scoreRef.current = 0;
    setScore(0);
    setGameOver(false);
    setRunning(true);
  };

  useEffect(() => {
    draw();
    if (!running || gameOver) return;
    const id = window.setInterval(() => move(0, 1), 460);
    return () => window.clearInterval(id);
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!running) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.key)) e.preventDefault();
      if (e.key === 'ArrowLeft') move(-1, 0);
      if (e.key === 'ArrowRight') move(1, 0);
      if (e.key === 'ArrowDown') move(0, 1);
      if (e.key === 'ArrowUp' || e.key === ' ') rotate();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#101829] p-3 text-white text-[12px]">
      <div className="flex w-[200px] items-center justify-between font-[var(--font-dos)]">
        <span className="tabular-nums text-[#a78bfa]">SCORE : {score}</span>
        <span className="tabular-nums text-[#fbbf24]">MAX : {highScore}</span>
      </div>

      <div className="relative overflow-hidden rounded border-2 border-[#475569]">
        <canvas ref={canvasRef} width={200} height={360} className="block" />
        {(!running || gameOver) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70">
            <div className="font-[var(--font-dos)] text-[16px] font-bold text-[#c4b5fd]">
              {gameOver ? `Fin · ${score} pts` : 'TÉTRABLOCS 95'}
            </div>
            <button type="button" onClick={reset} className="xp-classic-btn px-5 py-1.5 font-bold">
              {gameOver ? 'Rejouer' : 'Démarrer'}
            </button>
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={() => move(-1, 0)} className="xp-classic-btn h-9 w-9 font-bold">←</button>
        <button type="button" onClick={rotate} className="xp-classic-btn px-3 h-9 font-bold">↻</button>
        <button type="button" onClick={() => move(0, 1)} className="xp-classic-btn h-9 w-9 font-bold">↓</button>
        <button type="button" onClick={() => move(1, 0)} className="xp-classic-btn h-9 w-9 font-bold">→</button>
      </div>
    </div>
  );
}
