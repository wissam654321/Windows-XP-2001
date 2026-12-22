import React from 'react';
import { Cpu, HardDrive, Monitor, Network, Volume2, ShieldCheck, CheckCircle2 } from 'lucide-react';

interface DeviceManagerAppProps {
  computerName: string;
  storageQuotaMb: number;
}

export function DeviceManagerApp({ computerName, storageQuotaMb }: DeviceManagerAppProps) {
  const quotaLabel =
    storageQuotaMb >= 1024 ? `${(storageQuotaMb / 1024).toFixed(1)} Go` : `${storageQuotaMb} Mo`;

  const groups = [
    {
      title: 'Processeurs',
      icon: Cpu,
      items: ['Intel(R) Pentium(R) 4 CPU 3.00GHz (Virtualisé)', 'Unité arithmétique Sandbox x86'],
    },
    {
      title: 'Cartes graphiques',
      icon: Monitor,
      items: ['Adaptateur WebGL / Three.js 3D (CubeCraft)', 'Moniteur Plug-and-Play (CRT/LCD)'],
    },
    {
      title: 'Lecteurs de disque',
      icon: HardDrive,
      items: [`Disque virtuel IndexedDB C: (${quotaLabel})`],
    },
    {
      title: 'Cartes réseau',
      icon: Network,
      items: ['Relais Proxy Isolé GoogXP (IP masquée)'],
    },
    {
      title: 'Contrôleurs audio',
      icon: Volume2,
      items: ['Synthétiseur Web Audio XP Multi-Voix'],
    },
    {
      title: 'Périphériques de sécurité',
      icon: ShieldCheck,
      items: ['Module de confinement Bac à sable navigateur'],
    },
  ];

  return (
    <div className="xp-scroll flex h-full flex-col gap-2.5 overflow-y-auto bg-white p-3 text-[12px]">
      <div className="border-b border-[#cbd5e1] pb-2 font-bold text-[#1e3a8a]">
        {computerName} — Tous les périphériques fonctionnent correctement
      </div>
      <div className="space-y-3">
        {groups.map((g) => {
          const Icon = g.icon;
          return (
            <div key={g.title} className="space-y-1">
              <div className="flex items-center gap-2 font-bold text-[#111827]">
                <Icon className="h-4 w-4 text-[#1d57b8]" />
                <span>{g.title}</span>
              </div>
              <div className="ml-6 space-y-1">
                {g.items.map((item) => (
                  <div key={item} className="flex items-center gap-2 rounded bg-[#f8fafc] px-2.5 py-1 text-[11.5px] text-[#334155]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16a34a]" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
