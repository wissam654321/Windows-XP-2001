import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, ShieldCheck, ShieldOff } from 'lucide-react';
import { AppId, WindowState, XpThemeId } from '../os/types';
import { XpIcon, XpLogoFlag } from './XpIcons';

interface TaskbarProps {
  windows: WindowState[];
  activeWindowId: string | null;
  startMenuOpen: boolean;
  soundEnabled: boolean;
  defenderEnabled: boolean;
  theme: XpThemeId;
  onToggleStartMenu: () => void;
  onWindowClick: (id: string) => void;
  onQuickLaunch: (appId: AppId, payload?: WindowState['payload']) => void;
  onToggleSound: () => void;
  onOpenDefender: () => void;
}

export function Taskbar({
  windows,
  activeWindowId,
  startMenuOpen,
  soundEnabled,
  defenderEnabled,
  theme,
  onToggleStartMenu,
  onWindowClick,
  onQuickLaunch,
  onToggleSound,
  onOpenDefender,
}: TaskbarProps) {
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 10000);
    return () => window.clearInterval(id);
  }, []);

  const timeLabel = clock.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const dateLabel = clock.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const isClassic = theme === 'classic98';

  return (
    <footer
      style={{
        height: 'var(--xp-taskbar-h)',
        background: 'var(--xp-taskbar)',
        borderTop: isClassic ? '2px solid #ffffff' : '1px solid #4fa0f0',
      }}
      className="fixed right-0 bottom-0 left-0 z-[9000] flex items-center justify-between overflow-hidden select-none"
    >
      {/* Left: Start Button + Quick Launch + Window Tabs */}
      <div className="flex h-full min-w-0 flex-1 items-center">
        <button
          type="button"
          onClick={onToggleStartMenu}
          style={{
            background: startMenuOpen ? 'var(--xp-start-btn-hover)' : 'var(--xp-start-btn)',
            borderRight: isClassic ? '2px solid #606060' : '1px solid #1d5720',
            boxShadow: isClassic ? 'inset 1px 1px 0 #fff' : 'inset 0 1px 0 rgba(255,255,255,0.45)',
          }}
          className={`flex h-full shrink-0 items-center gap-1.5 px-3 font-bold whitespace-nowrap transition-all hover:brightness-105 active:brightness-95 md:px-4 ${
            isClassic ? 'rounded-none text-[#111]' : 'rounded-r-[11px] text-white italic'
          }`}
          aria-expanded={startMenuOpen}
        >
          <XpLogoFlag size={18} />
          <span
            className="text-[14px] tracking-tight"
            style={{ textShadow: isClassic ? 'none' : '0 1px 2px rgba(0,0,0,0.6)' }}
          >
            démarrer
          </span>
        </button>

        {/* Quick Launch (Desktop only) */}
        <div className="mx-1.5 hidden h-full shrink-0 items-center gap-1 border-r border-white/20 pr-2 md:flex">
          <button
            type="button"
            title="Internet Explorer"
            onClick={() => onQuickLaunch('browser', { url: 'accueil.xp' })}
            className="flex h-7 w-7 items-center justify-center rounded hover:bg-white/20 active:bg-black/15"
          >
            <XpIcon name="browser" size={18} />
          </button>
          <button
            type="button"
            title="Explorateur Windows"
            onClick={() => onQuickLaunch('explorer', { path: 'root-c' })}
            className="flex h-7 w-7 items-center justify-center rounded hover:bg-white/20 active:bg-black/15"
          >
            <XpIcon name="explorer" size={18} />
          </button>
          <button
            type="button"
            title="Invite de commandes"
            onClick={() => onQuickLaunch('terminal')}
            className="flex h-7 w-7 items-center justify-center rounded hover:bg-white/20 active:bg-black/15"
          >
            <XpIcon name="terminal" size={18} />
          </button>
          <button
            type="button"
            title="Lecteur Windows Media"
            onClick={() => onQuickLaunch('media')}
            className="flex h-7 w-7 items-center justify-center rounded hover:bg-white/20 active:bg-black/15"
          >
            <XpIcon name="media" size={18} />
          </button>
        </div>

        {/* Open Windows Strip */}
        <div className="flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1">
          {windows.map((w) => {
            const active = w.id === activeWindowId && !w.isMinimized;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => onWindowClick(w.id)}
                style={{
                  background: active ? 'var(--xp-task-btn-active)' : 'var(--xp-task-btn)',
                }}
                className={`flex h-[calc(100%-6px)] max-w-[168px] min-w-[44px] shrink-0 items-center gap-1.5 px-2 text-left text-[12px] whitespace-nowrap transition-colors md:flex-1 ${
                  isClassic ? 'rounded-none border border-[#444]' : 'rounded-[3px] border border-white/25'
                } ${active ? 'font-bold shadow-inner' : 'hover:brightness-105'} ${
                  theme === 'silver' || isClassic ? 'text-[#111]' : 'text-white'
                }`}
                title={w.title}
              >
                <div className="flex shrink-0 items-center justify-center">
                  {w.iconDataUrl ? (
                    <img src={w.iconDataUrl} alt="" className="h-[16px] w-[16px] rounded-[2px] object-contain" />
                  ) : (
                    <XpIcon name={w.iconType || w.appId} size={16} />
                  )}
                </div>
                <span className="hidden truncate sm:inline">{w.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: System Tray */}
      <div
        style={{
          background: 'var(--xp-tray)',
          borderLeft: '1px solid var(--xp-tray-border)',
        }}
        className={`flex h-full shrink-0 items-center gap-2 px-2.5 text-[12px] ${
          theme === 'silver' || isClassic ? 'text-[#111]' : 'text-white'
        }`}
      >
        <button
          type="button"
          onClick={onOpenDefender}
          title={
            defenderEnabled
              ? 'Windows Defender XP : protection en temps réel active (cliquer pour ouvrir)'
              : 'Windows Defender XP : désactivé (cliquer pour réactiver)'
          }
          className="flex h-7 w-7 items-center justify-center rounded hover:bg-white/20"
        >
          {defenderEnabled ? (
            <ShieldCheck className="h-4 w-4 text-[#a6f598]" />
          ) : (
            <ShieldOff className="h-4 w-4 text-[#f87171]" />
          )}
        </button>
        <button
          type="button"
          onClick={onToggleSound}
          title={soundEnabled ? 'Couper le son' : 'Activer le son'}
          className="flex h-7 w-7 items-center justify-center rounded hover:bg-white/20"
        >
          {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 opacity-75" />}
        </button>
        <span
          title={dateLabel}
          className="cursor-default pr-0.5 text-[12px] font-medium tabular-nums whitespace-nowrap"
        >
          {timeLabel}
        </span>
      </div>
    </footer>
  );
}
