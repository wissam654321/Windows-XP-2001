import React, { useState } from 'react';
import { Info, AlertTriangle, XCircle, Trash2 } from 'lucide-react';
import { SystemEventEntry } from '../os/types';

interface EventViewerAppProps {
  logs: SystemEventEntry[];
  onClearLogs: () => void;
}

export function EventViewerApp({ logs, onClearLogs }: EventViewerAppProps) {
  const [filter, setFilter] = useState<'all' | 'info' | 'warning' | 'error'>('all');
  const shown = filter === 'all' ? logs : logs.filter((l) => l.level === filter);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b9b5aa] bg-[#f4f2e8] px-3 py-1.5">
        <div className="flex gap-1">
          {(
            [
              { id: 'all', label: `Tout (${logs.length})` },
              { id: 'info', label: 'Infos' },
              { id: 'warning', label: 'Avertissements' },
              { id: 'error', label: 'Erreurs' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`xp-classic-btn px-2.5 py-0.5 text-[11px] ${filter === f.id ? 'font-bold ring-1 ring-[#2563eb]' : ''}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClearLogs} className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px]">
          <Trash2 className="h-3.5 w-3.5 text-[#991b1b]" /> Effacer
        </button>
      </div>

      <div className="xp-scroll min-h-0 flex-1 overflow-auto bg-white">
        <table className="w-full border-collapse text-left text-[11.5px]">
          <thead className="sticky top-0 bg-[#ece9d8] text-[#374151]">
            <tr className="border-b border-[#b9b5aa]">
              <th className="px-3 py-1.5 font-semibold">Niveau</th>
              <th className="px-3 py-1.5 font-semibold">Heure</th>
              <th className="px-3 py-1.5 font-semibold">Source</th>
              <th className="px-3 py-1.5 font-semibold">Message</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f1f5f9]">
            {shown.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-6 text-center text-[#64748b]">
                  Aucun événement dans cette catégorie.
                </td>
              </tr>
            ) : (
              shown.map((e) => (
                <tr key={e.id} className="hover:bg-[#f8fafc]">
                  <td className="px-3 py-1.5">
                    {e.level === 'error' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#b91c1c]">
                        <XCircle className="h-3.5 w-3.5" /> Erreur
                      </span>
                    ) : e.level === 'warning' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#b45309]">
                        <AlertTriangle className="h-3.5 w-3.5" /> Alerte
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#1d4ed8]">
                        <Info className="h-3.5 w-3.5" /> Info
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 font-mono tabular-nums text-[#475569]">{e.time}</td>
                  <td className="px-3 py-1.5 font-semibold text-[#111827]">{e.source}</td>
                  <td className="px-3 py-1.5 text-[#334155]">{e.message}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
