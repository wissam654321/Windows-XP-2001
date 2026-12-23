import React, { useEffect, useState } from 'react';

export function ClockApp() {
  const [now, setNow] = useState(() => new Date());
  const [tab, setTab] = useState<'clock' | 'stopwatch'>('clock');
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!running) return;
    const start = Date.now() - elapsedMs;
    const id = window.setInterval(() => setElapsedMs(Date.now() - start), 40);
    return () => window.clearInterval(id);
  }, [running]);

  const sec = now.getSeconds();
  const min = now.getMinutes();
  const hr = now.getHours() % 12;

  const formatSw = (ms: number) => {
    const totalS = Math.floor(ms / 1000);
    const m = Math.floor(totalS / 60);
    const s = totalS % 60;
    const cs = Math.floor((ms % 1000) / 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  };

  return (
    <div className="flex h-full flex-col bg-[#ece9d8] p-3 text-[12px]">
      <div className="mb-3 flex gap-1.5">
        <button
          type="button"
          onClick={() => setTab('clock')}
          className={`xp-classic-btn flex-1 py-1 ${tab === 'clock' ? 'font-bold ring-1 ring-[#0054e3]' : ''}`}
        >
          Horloge
        </button>
        <button
          type="button"
          onClick={() => setTab('stopwatch')}
          className={`xp-classic-btn flex-1 py-1 ${tab === 'stopwatch' ? 'font-bold ring-1 ring-[#0054e3]' : ''}`}
        >
          Chronomètre
        </button>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded border border-[#b9b5aa] bg-white p-4">
        {tab === 'clock' ? (
          <>
            <svg width="170" height="170" viewBox="0 0 180 180" aria-hidden="true">
              <circle cx="90" cy="90" r="80" fill="#f8fafc" stroke="#1d57b8" strokeWidth="6" />
              {Array.from({ length: 12 }).map((_, i) => {
                const a = (i * Math.PI) / 6;
                return (
                  <line
                    key={i}
                    x1={90 + Math.sin(a) * 62}
                    y1={90 - Math.cos(a) * 62}
                    x2={90 + Math.sin(a) * 72}
                    y2={90 - Math.cos(a) * 72}
                    stroke="#334155"
                    strokeWidth={i % 3 === 0 ? 3.5 : 1.8}
                  />
                );
              })}
              <line
                x1="90"
                y1="90"
                x2={90 + Math.sin(((hr + min / 60) * Math.PI) / 6) * 42}
                y2={90 - Math.cos(((hr + min / 60) * Math.PI) / 6) * 42}
                stroke="#0f172a"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <line
                x1="90"
                y1="90"
                x2={90 + Math.sin(((min + sec / 60) * Math.PI) / 30) * 58}
                y2={90 - Math.cos(((min + sec / 60) * Math.PI) / 30) * 58}
                stroke="#1d57b8"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <line
                x1="90"
                y1="90"
                x2={90 + Math.sin((sec * Math.PI) / 30) * 66}
                y2={90 - Math.cos((sec * Math.PI) / 30) * 66}
                stroke="#dc2626"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <circle cx="90" cy="90" r="4.5" fill="#dc2626" />
            </svg>
            <div className="font-[var(--font-dos)] text-[22px] font-bold tabular-nums text-[#0f172a]">
              {now.toLocaleTimeString('fr-FR')}
            </div>
            <div className="text-[11.5px] text-[#64748b]">
              {now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </>
        ) : (
          <>
            <div className="font-[var(--font-dos)] text-[34px] font-bold tabular-nums text-[#1d4ed8]">
              {formatSw(elapsedMs)}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                className="xp-classic-btn px-5 py-1.5 font-bold"
              >
                {running ? 'Pause' : 'Démarrer'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRunning(false);
                  setElapsedMs(0);
                }}
                className="xp-classic-btn px-4 py-1.5"
              >
                Réinitialiser
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
