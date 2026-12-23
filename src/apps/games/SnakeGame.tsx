import React, { useEffect, useRef, useState } from 'react';
import { playGameBoom, playGameEat } from '../../os/sound';

const GRID = 20;

export function SnakeGame({
  highScore,
  onScore,
}: {
  highScore: number;
  onScore: (score: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dirRef = useRef({ x: 1, y: 0 });
  const nextDirRef = useRef({ x: 1, y: 0 });
  const snakeRef = useRef<Array<{ x: number; y: number }>>([
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 },
  ]);
  const foodRef = useRef({ x: 15, y: 8 });
  const [score, setScore] = useState(0);
  const [running, setRunning] = useState(false);
  const [gameOver, setGameOver] = useState(false);

  const spawnFood = () => {
    let f = { x: 0, y: 0 };
    do {
      f = { x: Math.floor(Math.random() * GRID), y: Math.floor(Math.random() * GRID) };
    } while (snakeRef.current.some((s) => s.x === f.x && s.y === f.y));
    foodRef.current = f;
  };

  const reset = () => {
    snakeRef.current = [
      { x: 10, y: 10 },
      { x: 9, y: 10 },
      { x: 8, y: 10 },
    ];
    dirRef.current = { x: 1, y: 0 };
    nextDirRef.current = { x: 1, y: 0 };
    spawnFood();
    setScore(0);
    setGameOver(false);
    setRunning(true);
  };

  const setDirection = (dx: number, dy: number) => {
    if (dx === -dirRef.current.x && dy === -dirRef.current.y) return;
    nextDirRef.current = { x: dx, y: dy };
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
      }
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'z') setDirection(0, -1);
      if (e.key === 'ArrowDown' || e.key === 's') setDirection(0, 1);
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'q') setDirection(-1, 0);
      if (e.key === 'ArrowRight' || e.key === 'd') setDirection(1, 0);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const draw = () => {
      const cell = canvas.width / GRID;
      ctx.fillStyle = '#081b0c';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtle CRT grid
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.08)';
      for (let i = 0; i <= GRID; i++) {
        ctx.beginPath();
        ctx.moveTo(i * cell, 0);
        ctx.lineTo(i * cell, canvas.height);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * cell);
        ctx.lineTo(canvas.width, i * cell);
        ctx.stroke();
      }

      // Food
      ctx.fillStyle = '#f87171';
      ctx.fillRect(foodRef.current.x * cell + 2, foodRef.current.y * cell + 2, cell - 4, cell - 4);

      // Snake
      snakeRef.current.forEach((seg, idx) => {
        ctx.fillStyle = idx === 0 ? '#86efac' : '#22c55e';
        ctx.fillRect(seg.x * cell + 1, seg.y * cell + 1, cell - 2, cell - 2);
      });
    };

    draw();
    if (!running || gameOver) return;

    const timer = window.setInterval(() => {
      dirRef.current = nextDirRef.current;
      const head = snakeRef.current[0];
      const next = { x: head.x + dirRef.current.x, y: head.y + dirRef.current.y };

      if (
        next.x < 0 ||
        next.x >= GRID ||
        next.y < 0 ||
        next.y >= GRID ||
        snakeRef.current.some((s) => s.x === next.x && s.y === next.y)
      ) {
        setRunning(false);
        setGameOver(true);
        playGameBoom();
        return;
      }

      snakeRef.current.unshift(next);
      if (next.x === foodRef.current.x && next.y === foodRef.current.y) {
        playGameEat();
        setScore((prev) => {
          const val = prev + 10;
          onScore(val);
          return val;
        });
        spawnFood();
      } else {
        snakeRef.current.pop();
      }
      draw();
    }, 115);

    return () => window.clearInterval(timer);
  }, [running, gameOver, onScore]);

  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#102014] p-3 text-white text-[12px]">
      <div className="flex w-full max-w-[340px] items-center justify-between font-[var(--font-dos)]">
        <span className="tabular-nums text-[#86efac]">SCORE : {score}</span>
        <span className="tabular-nums text-[#fbbf24]">RECORD : {highScore}</span>
      </div>

      <div className="relative overflow-hidden rounded border-2 border-[#2d6a3c] shadow-lg">
        <canvas ref={canvasRef} width={320} height={320} className="block max-w-full" />
        {(!running || gameOver) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/65">
            <div className="font-[var(--font-dos)] text-[18px] font-bold text-[#86efac]">
              {gameOver ? `Fin de partie · ${score} pts` : 'SERPENT 98'}
            </div>
            <button
              type="button"
              onClick={reset}
              className="xp-classic-btn px-5 py-1.5 font-bold"
            >
              {gameOver ? 'Rejouer' : 'Démarrer'}
            </button>
          </div>
        )}
      </div>

      {/* Touch D-Pad */}
      <div className="grid grid-cols-3 gap-1.5 md:hidden">
        <div />
        <button type="button" onClick={() => setDirection(0, -1)} className="xp-classic-btn h-10 w-10 font-bold">↑</button>
        <div />
        <button type="button" onClick={() => setDirection(-1, 0)} className="xp-classic-btn h-10 w-10 font-bold">←</button>
        <button type="button" onClick={() => setDirection(0, 1)} className="xp-classic-btn h-10 w-10 font-bold">↓</button>
        <button type="button" onClick={() => setDirection(1, 0)} className="xp-classic-btn h-10 w-10 font-bold">→</button>
      </div>
      <p className="hidden text-[11px] text-[#a7f3d0]/80 md:block">
        Utilisez les flèches du clavier ou ZQSD / WASD.
      </p>
    </div>
  );
}
