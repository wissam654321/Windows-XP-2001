import React, { useEffect, useRef, useState } from 'react';
import { playGameBoom, playGameBounce, playGameWin } from '../../os/sound';

const BRICK_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6'];

export function BreakoutGame({
  highScore,
  onScore,
}: {
  highScore: number;
  onScore: (score: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [running, setRunning] = useState(false);
  const [score, setScore] = useState(0);
  const [stateLabel, setStateLabel] = useState<'ready' | 'playing' | 'won' | 'lost'>('ready');
  const paddleXRef = useRef(155);

  const start = () => {
    setScore(0);
    setStateLabel('playing');
    setRunning(true);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const paddleW = 74;
    const paddleH = 10;
    let ballX = w / 2;
    let ballY = h - 42;
    let dx = 3.2;
    let dy = -3.4;
    let curScore = 0;

    const bricks: Array<{ x: number; y: number; alive: boolean; color: string }> = [];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 8; c++) {
        bricks.push({ x: 14 + c * 46, y: 28 + r * 20, alive: true, color: BRICK_COLORS[r] });
      }
    }

    const renderStatic = () => {
      ctx.fillStyle = '#0d1526';
      ctx.fillRect(0, 0, w, h);
      bricks.forEach((b) => {
        if (!b.alive) return;
        ctx.fillStyle = b.color;
        ctx.fillRect(b.x, b.y, 40, 14);
      });
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(paddleXRef.current, h - 22, paddleW, paddleH);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(ballX, ballY, 6, 0, Math.PI * 2);
      ctx.fill();
    };

    renderStatic();
    if (!running) return;

    let raf = 0;
    const loop = () => {
      ballX += dx;
      ballY += dy;

      if (ballX < 6 || ballX > w - 6) {
        dx = -dx;
        playGameBounce();
      }
      if (ballY < 6) {
        dy = -dy;
        playGameBounce();
      }

      if (
        ballY > h - 28 &&
        ballY < h - 16 &&
        ballX >= paddleXRef.current &&
        ballX <= paddleXRef.current + paddleW
      ) {
        dy = -Math.abs(dy);
        const offset = (ballX - (paddleXRef.current + paddleW / 2)) / (paddleW / 2);
        dx = offset * 4.2;
        playGameBounce();
      }

      if (ballY > h) {
        setRunning(false);
        setStateLabel('lost');
        playGameBoom();
        return;
      }

      let aliveCount = 0;
      for (const b of bricks) {
        if (!b.alive) continue;
        aliveCount++;
        if (ballX > b.x && ballX < b.x + 40 && ballY > b.y && ballY < b.y + 14) {
          b.alive = false;
          dy = -dy;
          curScore += 15;
          setScore(curScore);
          onScore(curScore);
          playGameBounce();
        }
      }
      if (aliveCount === 0) {
        setRunning(false);
        setStateLabel('won');
        playGameWin();
        return;
      }

      renderStatic();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, onScore]);

  const movePaddle = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const rel = ((clientX - rect.left) / rect.width) * canvas.width;
    paddleXRef.current = Math.max(0, Math.min(canvas.width - 74, rel - 37));
  };

  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#0d1526] p-3 text-white text-[12px]">
      <div className="flex w-full max-w-[392px] items-center justify-between font-[var(--font-dos)]">
        <span className="tabular-nums text-[#38bdf8]">SCORE : {score}</span>
        <span className="tabular-nums text-[#fbbf24]">RECORD : {highScore}</span>
      </div>

      <div className="relative overflow-hidden rounded border-2 border-[#334e80]">
        <canvas
          ref={canvasRef}
          width={392}
          height={310}
          onMouseMove={(e) => movePaddle(e.clientX)}
          onTouchMove={(e) => movePaddle(e.touches[0].clientX)}
          className="block max-w-full cursor-none touch-none"
        />
        {!running && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/65">
            <div className="font-[var(--font-dos)] text-[18px] font-bold text-[#7dd3fc]">
              {stateLabel === 'won'
                ? 'Mur détruit !'
                : stateLabel === 'lost'
                  ? `Partie terminée · ${score} pts`
                  : 'CASSE-BRIQUES XP'}
            </div>
            <button type="button" onClick={start} className="xp-classic-btn px-5 py-1.5 font-bold">
              {stateLabel === 'ready' ? 'Jouer' : 'Rejouer'}
            </button>
          </div>
        )}
      </div>

      <p className="text-[11px] text-blue-200/80">
        Déplacez la raquette avec la souris ou le doigt.
      </p>
    </div>
  );
}
