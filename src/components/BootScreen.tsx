import React, { useEffect } from 'react';
import { XpLogoFlag } from './XpIcons';

export function BootScreen({ onFinish }: { onFinish: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onFinish, 1750);
    return () => window.clearTimeout(t);
  }, [onFinish]);

  return (
    <div
      onClick={onFinish}
      className="fixed inset-0 z-[10000] flex cursor-pointer flex-col items-center justify-center bg-black text-white select-none"
    >
      <div className="flex flex-col items-center gap-3">
        <div className="mb-1">
          <XpLogoFlag size={62} />
        </div>
        <div className="flex items-baseline gap-1.5 font-[var(--font-xp-display)]">
          <span className="text-4xl font-bold tracking-tight md:text-5xl">Bureau Virtuel</span>
          <span className="text-2xl font-bold text-[#f26522] md:text-3xl">XP</span>
        </div>
        <p className="text-xs tracking-wide text-neutral-400">
          Environnement isolé · Édition Rétro 2001
        </p>

        {/* Classic animated blue progress bar */}
        <div className="mt-8 h-4 w-[184px] overflow-hidden rounded-[4px] border border-[#5f6368] bg-black p-[2px]">
          <div className="xp-boot-bar flex h-full w-12 gap-[3px]">
            <div className="h-full w-3 rounded-[1px] bg-gradient-to-b from-[#6ea8fe] via-[#2563eb] to-[#1e40af]" />
            <div className="h-full w-3 rounded-[1px] bg-gradient-to-b from-[#6ea8fe] via-[#2563eb] to-[#1e40af]" />
            <div className="h-full w-3 rounded-[1px] bg-gradient-to-b from-[#6ea8fe] via-[#2563eb] to-[#1e40af]" />
          </div>
        </div>
      </div>

      <p className="fixed bottom-6 text-xs text-neutral-500">
        Cliquez n’importe où pour passer le démarrage
      </p>
    </div>
  );
}
