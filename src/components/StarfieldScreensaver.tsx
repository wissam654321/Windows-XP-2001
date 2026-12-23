import React, { useEffect, useRef } from 'react';

export function StarfieldScreensaver({ onExit }: { onExit: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const stars = Array.from({ length: 180 }, () => ({
      x: (Math.random() - 0.5) * canvas.width * 2,
      y: (Math.random() - 0.5) * canvas.height * 2,
      z: Math.random() * 1000 + 50,
    }));

    let raf = 0;
    const tick = () => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      for (const s of stars) {
        s.z -= 7;
        if (s.z <= 1) {
          s.x = (Math.random() - 0.5) * canvas.width * 2;
          s.y = (Math.random() - 0.5) * canvas.height * 2;
          s.z = 1000;
        }
        const px = cx + (s.x / s.z) * 260;
        const py = cy + (s.y / s.z) * 260;
        const size = Math.max(1, (1 - s.z / 1000) * 3.5);
        const lum = Math.floor((1 - s.z / 1000) * 255);
        ctx.fillStyle = `rgb(${lum}, ${lum}, 255)`;
        ctx.fillRect(px, py, size, size);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div
      onClick={onExit}
      onKeyDown={onExit}
      tabIndex={0}
      className="fixed inset-0 z-[10001] cursor-pointer bg-black"
    >
      <canvas ref={canvasRef} className="h-full w-full" />
      <p className="pointer-events-none fixed right-0 bottom-5 left-0 text-center text-xs text-white/50">
        Écran de veille Champ d’étoiles · Cliquez pour revenir au bureau
      </p>
    </div>
  );
}
