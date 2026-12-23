import React, { useEffect, useRef, useState } from 'react';
import { VirtualProcess, WindowState } from '../os/types';
import { XpIcon } from '../components/XpIcons';

interface TaskManagerAppProps {
  windows: WindowState[];
  processes?: VirtualProcess[];
  onKillProcess?: (pid: number) => void;
  onFocusWindow: (id: string) => void;
  onCloseWindow: (id: string) => void;
}

export function TaskManagerApp({
  windows,
  processes = [],
  onKillProcess,
  onFocusWindow,
  onCloseWindow,
}: TaskManagerAppProps) {
  const [tab, setTab] = useState<'apps' | 'procs' | 'perf'>('apps');
  const [cpuHistory, setCpuHistory] = useState<number[]>(() => Array(28).fill(8));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      const base = Math.min(92, 6 + windows.length * 8 + processes.length * 3 + Math.random() * 14);
      setCpuHistory((prev) => [...prev.slice(1), Math.round(base)]);
    }, 900);
    return () => window.clearInterval(id);
  }, [windows.length, processes.length]);

  useEffect(() => {
    if (tab !== 'perf') return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#0b4f21';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 24) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 20) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    ctx.strokeStyle = '#00ff55';
    ctx.lineWidth = 2;
    ctx.beginPath();
    cpuHistory.forEach((val, i) => {
      const x = (i / (cpuHistory.length - 1)) * w;
      const y = h - (val / 100) * (h - 10) - 4;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }, [cpuHistory, tab]);

  const currentCpu = cpuHistory[cpuHistory.length - 1];
  const ramMb = Math.min(512, 86 + windows.length * 32 + Math.round(processes.reduce((a, p) => a + p.memKb, 0) / 1024));

  return (
    <div className="flex h-full flex-col bg-[#ece9d8] p-2.5 text-[12px]">
      <div className="flex gap-1 border-b border-[#b9b5aa] px-1">
        {[
          { id: 'apps' as const, label: `Applications (${windows.length})` },
          { id: 'procs' as const, label: `Processus (${processes.length})` },
          { id: 'perf' as const, label: 'Performances' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-t-[3px] border border-b-0 px-3 py-1 ${
              tab === t.id ? 'border-[#7f9db9] bg-white font-bold' : 'border-transparent bg-[#d6d3c4]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="xp-scroll flex-1 overflow-y-auto border border-t-0 border-[#b9b5aa] bg-white p-3">
        {tab === 'apps' && (
          <div className="space-y-1.5">
            {windows.length === 0 ? (
              <p className="py-8 text-center text-[#64748b]">Aucune fenêtre ouverte.</p>
            ) : (
              windows.map((w) => (
                <div key={w.id} className="flex items-center justify-between gap-2 rounded border border-[#e5e7eb] px-2.5 py-2 hover:bg-[#f3f6fc]">
                  <div className="flex min-w-0 items-center gap-2">
                    <XpIcon name={w.appId} size={18} />
                    <span className="truncate font-medium">{w.title}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-[11px] text-[#15803d]">{w.isMinimized ? 'Réduite' : 'Active'}</span>
                    <button type="button" onClick={() => onFocusWindow(w.id)} className="xp-classic-btn px-2 py-0.5 text-[11px]">Aller</button>
                    <button type="button" onClick={() => onCloseWindow(w.id)} className="xp-classic-btn px-2 py-0.5 text-[11px] text-[#991b1b]">Terminer</button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'procs' && (
          <table className="w-full border-collapse text-left text-[11.5px]">
            <thead className="border-b border-[#cbd5e1] text-[#475569]">
              <tr>
                <th className="py-1.5">Image</th>
                <th className="py-1.5">PID</th>
                <th className="py-1.5">Mémoire</th>
                <th className="py-1.5">État</th>
                <th className="py-1.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f9]">
              {processes.map((p) => (
                <tr key={p.pid} className="hover:bg-[#f8fafc]">
                  <td className="py-1.5 font-mono font-semibold text-[#111827]">{p.exeName}</td>
                  <td className="py-1.5 font-mono tabular-nums text-[#475569]">{p.pid}</td>
                  <td className="py-1.5 tabular-nums text-[#475569]">{p.memKb.toLocaleString('fr-FR')} Ko</td>
                  <td className="py-1.5 text-[#15803d]">{p.status}</td>
                  <td className="py-1.5 text-right">
                    {onKillProcess && p.pid >= 1000 && (
                      <button type="button" onClick={() => onKillProcess(p.pid)} className="xp-classic-btn px-2 py-0.5 text-[10.5px] text-[#991b1b]">
                        Arrêter
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'perf' && (
          <div className="space-y-4">
            <div>
              <div className="mb-1 flex justify-between text-[11.5px] font-bold">
                <span>Utilisation de l’UC virtuelle</span>
                <span className="tabular-nums text-[#15803d]">{currentCpu} %</span>
              </div>
              <canvas ref={canvasRef} width={440} height={150} className="w-full rounded border border-[#555]" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-[11.5px]">
              <div className="rounded border border-[#d1d5db] bg-[#f8fafc] p-2.5">
                <div className="text-[#6b7280]">Mémoire vive utilisée</div>
                <div className="text-[15px] font-bold tabular-nums text-[#111827]">{ramMb} Mo / 512 Mo</div>
              </div>
              <div className="rounded border border-[#d1d5db] bg-[#f8fafc] p-2.5">
                <div className="text-[#6b7280]">Processus isolés</div>
                <div className="text-[15px] font-bold tabular-nums text-[#111827]">{processes.length}</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
