import React, { useEffect, useState } from 'react';
import { HardDrive, Play, Search } from 'lucide-react';
import { playDingSound } from '../os/sound';

// 0 = free (white), 1 = contiguous (blue), 2 = fragmented (red), 3 = system (green)
function makeInitialBlocks(): number[] {
  const arr: number[] = [];
  for (let i = 0; i < 160; i++) {
    if (i < 14) arr.push(3);
    else {
      const r = Math.random();
      arr.push(r < 0.28 ? 2 : r < 0.62 ? 1 : 0);
    }
  }
  return arr;
}

export function DefragApp() {
  const [blocks, setBlocks] = useState<number[]>(() => makeInitialBlocks());
  const [status, setStatus] = useState('Prêt à analyser le volume local (C:).');
  const [running, setRunning] = useState(false);

  const fragCount = blocks.filter((b) => b === 2).length;
  const pctFrag = Math.round((fragCount / blocks.length) * 100);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setBlocks((prev) => {
        const next = [...prev];
        const redIdx = next.findIndex((b) => b === 2);
        if (redIdx === -1) {
          setRunning(false);
          setStatus('Défragmentation terminée ! Le disque C: est optimisé (0 % fragmenté).');
          playDingSound();
          return next;
        }
        next[redIdx] = 1;
        // Compact one white gap forward for authentic visual feel
        const firstWhite = next.findIndex((b, i) => i >= 14 && b === 0);
        const lastBlue = next.lastIndexOf(1);
        if (firstWhite !== -1 && lastBlue > firstWhite) {
          next[firstWhite] = 1;
          next[lastBlue] = 0;
        }
        return next;
      });
    }, 55);
    return () => window.clearInterval(id);
  }, [running]);

  const analyze = () => {
    setBlocks(makeInitialBlocks());
    setStatus('Analyse terminée : des fichiers fragmentés ont été détectés. Lancez la défragmentation.');
  };

  return (
    <div className="flex h-full flex-col gap-3 bg-[#ece9d8] p-4 text-[12px]">
      <div className="flex items-center gap-2.5 rounded border border-[#b9b5aa] bg-white p-3">
        <HardDrive className="h-7 w-7 text-[#1d57b8]" />
        <div className="min-w-0 flex-1">
          <div className="font-bold text-[#111827]">Disque local (C:) — NTFS virtuel</div>
          <div className="text-[11.5px] text-[#475569] tabular-nums">
            Fragmentation estimée : <strong className={pctFrag > 10 ? 'text-[#b91c1c]' : 'text-[#15803d]'}>{pctFrag} %</strong>
          </div>
        </div>
        <button type="button" disabled={running} onClick={analyze} className="xp-classic-btn inline-flex items-center gap-1 px-3 py-1.5">
          <Search className="h-3.5 w-3.5" /> Analyser
        </button>
        <button
          type="button"
          disabled={running || fragCount === 0}
          onClick={() => {
            setStatus('Défragmentation en cours...');
            setRunning(true);
          }}
          className="xp-classic-btn inline-flex items-center gap-1 px-3 py-1.5 font-bold"
        >
          <Play className="h-3.5 w-3.5 text-[#15803d]" /> Défragmenter
        </button>
      </div>

      <div className="flex-1 rounded border border-[#7f9db9] bg-white p-3">
        <div className="grid grid-cols-[repeat(20,minmax(0,1fr))] gap-[2px]">
          {blocks.map((b, i) => (
            <div
              key={i}
              className="h-4 rounded-[1px] transition-colors duration-100"
              style={{
                backgroundColor:
                  b === 3 ? '#16a34a' : b === 2 ? '#dc2626' : b === 1 ? '#2563eb' : '#f1f5f9',
              }}
            />
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#c5c2b8] bg-[#f4f2e8] px-3 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1"><i className="inline-block h-3 w-3 bg-[#dc2626]" /> Fragmentés</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block h-3 w-3 bg-[#2563eb]" /> Contigus</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block h-3 w-3 bg-[#16a34a]" /> Système</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block h-3 w-3 border border-[#cbd5e1] bg-[#f1f5f9]" /> Espace libre</span>
        </div>
        <span className="font-medium text-[#1e3a8a]">{status}</span>
      </div>
    </div>
  );
}
