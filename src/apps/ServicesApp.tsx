import React from 'react';
import { Play, Square, RotateCw } from 'lucide-react';
import { ServiceEntry } from '../os/types';

interface ServicesAppProps {
  services: ServiceEntry[];
  onToggleService: (serviceId: string, action: 'start' | 'stop' | 'restart') => void;
}

export function ServicesApp({ services, onToggleService }: ServicesAppProps) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px]">
      <div className="border-b border-[#b9b5aa] bg-[#f4f2e8] px-3 py-2 text-[11.5px] text-[#334155]">
        <strong>Services (locaux) :</strong> démarrez ou arrêtez les vrais services de la VM (ex : arrêter <em>Audio Windows</em> coupe le son, arrêter <em>Windows Defender XP</em> désactive l’antivirus).
      </div>

      <div className="xp-scroll min-h-0 flex-1 overflow-auto bg-white">
        <table className="w-full border-collapse text-left text-[12px]">
          <thead className="sticky top-0 bg-[#ece9d8] text-[11.5px] text-[#374151]">
            <tr className="border-b border-[#b9b5aa]">
              <th className="px-3 py-2 font-semibold">Nom du service</th>
              <th className="px-3 py-2 font-semibold">État</th>
              <th className="hidden px-3 py-2 font-semibold sm:table-cell">Démarrage</th>
              <th className="hidden px-3 py-2 font-semibold md:table-cell">Description</th>
              <th className="px-3 py-2 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e5e7eb]">
            {services.map((svc) => (
              <tr key={svc.id} className="hover:bg-[#f8fafc]">
                <td className="px-3 py-2">
                  <div className="font-bold text-[#111827]">{svc.displayName}</div>
                  <div className="font-mono text-[10.5px] text-[#64748b]">{svc.name}{svc.pid ? ` · PID ${svc.pid}` : ''}</div>
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`font-semibold ${
                      svc.status === 'running' ? 'text-[#15803d]' : 'text-[#64748b]'
                    }`}
                  >
                    {svc.status === 'running' ? 'Démarré' : 'Arrêté'}
                  </span>
                </td>
                <td className="hidden px-3 py-2 text-[#374151] sm:table-cell">{svc.startup}</td>
                <td className="hidden px-3 py-2 text-[11px] text-[#475569] md:table-cell">{svc.description}</td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    {svc.status === 'stopped' ? (
                      <button
                        type="button"
                        onClick={() => onToggleService(svc.id, 'start')}
                        className="xp-classic-btn inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                        title="Démarrer"
                      >
                        <Play className="h-3 w-3 text-[#15803d]" />
                        <span>Démarrer</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onToggleService(svc.id, 'restart')}
                          className="xp-classic-btn p-1"
                          title="Redémarrer"
                        >
                          <RotateCw className="h-3.5 w-3.5 text-[#1d57b8]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleService(svc.id, 'stop')}
                          className="xp-classic-btn inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[#991b1b]"
                          title="Arrêter"
                        >
                          <Square className="h-3 w-3" />
                          <span>Arrêter</span>
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
