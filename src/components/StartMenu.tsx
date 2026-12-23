import React, { useState } from 'react';
import { ChevronRight, LogOut, Power, PlaySquare } from 'lucide-react';
import { ASSETS } from '../os/constants';
import { AppId, CustomAppRecord, WindowState } from '../os/types';
import { XpIcon } from './XpIcons';

interface StartMenuProps {
  username: string;
  customApps?: CustomAppRecord[];
  onLaunch: (appId: AppId, payload?: WindowState['payload']) => void;
  onOpenRun: () => void;
  onShutdownClick: () => void;
  onLockScreensaver: () => void;
  onClose: () => void;
}

const LEFT_PINNED: Array<{ appId: AppId; label: string; sub: string; payload?: WindowState['payload'] }> = [
  { appId: 'store', label: 'Microsoft Store XP', sub: 'Jeux, applis & publications' },
  { appId: 'browser', label: 'GoogXP Navigateur', sub: 'Navigation web & proxy', payload: { url: 'accueil.xp' } },
  { appId: 'explorer', label: 'Explorateur Windows', sub: 'Disque virtuel C:\\', payload: { path: 'root-c' } },
  { appId: 'defender', label: 'Windows Defender', sub: 'Antivirus & sécurité' },
  { appId: 'notepad', label: 'Bloc-notes', sub: 'Éditeur de texte simple' },
  { appId: 'paint', label: 'Paint', sub: 'Dessin & images' },
  { appId: 'media', label: 'Windows Media Player', sub: 'Musique & vidéos' },
  { appId: 'terminal', label: 'Invite de commandes', sub: 'Terminal DOS' },
];

const ALL_PROGRAMS: Array<{ appId: AppId; label: string; payload?: WindowState['payload'] }> = [
  { appId: 'store', label: 'Microsoft Store XP' },
  { appId: 'vscode', label: 'VS Code XP (Créer appli)' },
  { appId: 'defender', label: 'Windows Defender XP' },
  { appId: 'python', label: 'Python 3.12 IDLE' },
  { appId: 'messenger', label: 'XP Messenger (MSN)' },
  { appId: 'archiver', label: 'WinZip / Archiveur XP' },
  { appId: 'regedit', label: 'Éditeur du Registre' },
  { appId: 'services', label: 'Services Windows' },
  { appId: 'eventvwr', label: 'Observateur d’événements' },
  { appId: 'defrag', label: 'Défragmenteur de disque' },
  { appId: 'devmgmt', label: 'Périphériques' },
  { appId: 'taskmgr', label: 'Gestionnaire des tâches' },
  { appId: 'clock', label: 'Horloge & Chronomètre' },
  { appId: 'cubecraft', label: 'CubeCraft XP (3D)' },
  { appId: 'exeRunner', label: 'Exécuteur .EXE Sandbox' },
  { appId: 'games', label: 'Démineur', payload: { game: 'minesweeper' } },
  { appId: 'games', label: 'Serpent 98', payload: { game: 'snake' } },
  { appId: 'games', label: 'Casse-Briques XP', payload: { game: 'breakout' } },
  { appId: 'games', label: 'Tétrablocs 95', payload: { game: 'tetris' } },
  { appId: 'calculator', label: 'Calculatrice' },
  { appId: 'viewer', label: 'Visionneuse d’images' },
  { appId: 'installer', label: 'Installateur & Bac à sable' },
  { appId: 'paint', label: 'Paint' },
  { appId: 'notepad', label: 'Bloc-notes' },
  { appId: 'terminal', label: 'Invite de commandes' },
  { appId: 'media', label: 'Windows Media Player' },
  { appId: 'browser', label: 'GoogXP / NetSurf XP', payload: { url: 'accueil.xp' } },
];

export function StartMenu({
  username,
  customApps = [],
  onLaunch,
  onOpenRun,
  onShutdownClick,
  onLockScreensaver,
  onClose,
}: StartMenuProps) {
  const [showAll, setShowAll] = useState(false);

  const launch = (appId: AppId, payload?: WindowState['payload']) => {
    onLaunch(appId, payload);
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-[8990]" onClick={onClose} />
      <aside
        role="menu"
        aria-label="Menu Démarrer"
        className="xp-window-enter fixed bottom-[var(--xp-taskbar-h)] left-0 z-[8995] flex w-[min(410px,96vw)] flex-col overflow-hidden rounded-t-[8px] border-2 border-[#0054e3] bg-white shadow-2xl"
      >
        {/* Top User Header */}
        <div
          style={{ background: 'var(--xp-menu-head)' }}
          className="flex h-[62px] items-center gap-3 px-3.5 text-white"
        >
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-[5px] border-2 border-white/85 bg-[#2963c4] shadow-md">
            <img
              src={ASSETS.avatar}
              alt="Avatar utilisateur"
              referrerPolicy="no-referrer"
              className="h-full w-full scale-[1.24] object-cover"
            />
          </div>
          <span
            className="truncate text-[17px] font-bold tracking-tight"
            style={{ textShadow: '0 1px 2px rgba(0,0,0,0.45)' }}
          >
            {username}
          </span>
        </div>

        {/* Orange XP accent strip */}
        <div className="h-[2px] bg-gradient-to-r from-[#f7941d] via-[#ffbe5c] to-[#f7941d]" />

        {/* Two Columns */}
        <div className="grid min-h-[330px] grid-cols-12">
          {/* Left White Column */}
          <div className="col-span-7 flex flex-col justify-between bg-white p-1.5">
            {!showAll ? (
              <div className="flex flex-col gap-0.5">
                {LEFT_PINNED.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => launch(item.appId, item.payload)}
                    className="flex items-center gap-2.5 rounded-[3px] px-2 py-1.5 text-left hover:bg-[#2f71cd] hover:text-white group"
                  >
                    <div className="shrink-0">
                      <XpIcon name={item.appId} size={28} />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-bold text-[#1f2937] group-hover:text-white">
                        {item.label}
                      </div>
                      <div className="truncate text-[10.5px] text-[#6b7280] group-hover:text-blue-100">
                        {item.sub}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="xp-scroll flex max-h-[285px] flex-col gap-0.5 overflow-y-auto pr-1">
                {customApps.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => launch('customApp', { customAppId: app.id, customTitle: app.name })}
                    className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 text-left text-[12px] font-bold text-[#0c3c94] hover:bg-[#2f71cd] hover:text-white"
                  >
                    {app.customIconDataUrl ? (
                      <img src={app.customIconDataUrl} alt="" className="h-[18px] w-[18px] rounded object-contain" />
                    ) : (
                      <XpIcon name={app.iconType} size={18} />
                    )}
                    <span className="truncate">{app.name}</span>
                  </button>
                ))}
                {ALL_PROGRAMS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => launch(item.appId, item.payload)}
                    className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 text-left text-[12px] text-[#1f2937] hover:bg-[#2f71cd] hover:text-white"
                  >
                    <XpIcon name={item.appId} size={18} />
                    <span className="truncate font-medium">{item.label}</span>
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="mt-1 flex items-center justify-center gap-1 rounded-[3px] border-t border-[#d8dfea] px-2 py-2 text-[12px] font-bold text-[#1f2937] hover:bg-[#2f71cd] hover:text-white"
            >
              <span>{showAll ? 'Retour aux favoris' : 'Tous les programmes'}</span>
              <ChevronRight className={`h-4 w-4 transition-transform ${showAll ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {/* Right Blue Column */}
          <div className="col-span-5 flex flex-col gap-0.5 border-l border-[#95bdee] bg-[#d3e5fa] p-1.5 text-[12px] text-[#0c2d5c]">
            <button
              type="button"
              onClick={() => launch('explorer', { path: 'dir-docs' })}
              className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 font-bold hover:bg-[#2f71cd] hover:text-white"
            >
              <XpIcon name="folder" size={20} />
              <span className="truncate">Mes documents</span>
            </button>
            <button
              type="button"
              onClick={() => launch('explorer', { path: 'dir-pics' })}
              className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 font-bold hover:bg-[#2f71cd] hover:text-white"
            >
              <XpIcon name="viewer" size={20} />
              <span className="truncate">Mes images</span>
            </button>
            <button
              type="button"
              onClick={() => launch('explorer', { path: 'dir-music' })}
              className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 font-bold hover:bg-[#2f71cd] hover:text-white"
            >
              <XpIcon name="media" size={20} />
              <span className="truncate">Ma musique</span>
            </button>
            <button
              type="button"
              onClick={() => launch('explorer', { path: 'dir-downloads' })}
              className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 font-bold hover:bg-[#2f71cd] hover:text-white"
            >
              <XpIcon name="installer" size={20} />
              <span className="truncate">Téléchargements</span>
            </button>
            <button
              type="button"
              onClick={() => launch('explorer', { path: 'root-c' })}
              className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 font-bold hover:bg-[#2f71cd] hover:text-white"
            >
              <XpIcon name="computer" size={20} />
              <span className="truncate">Poste de travail</span>
            </button>

            <div className="my-1 h-px bg-[#a3c5ef]" />

            <button
              type="button"
              onClick={() => launch('control')}
              className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 hover:bg-[#2f71cd] hover:text-white"
            >
              <XpIcon name="control" size={20} />
              <span className="truncate">Configuration</span>
            </button>
            <button
              type="button"
              onClick={() => launch('installer')}
              className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 hover:bg-[#2f71cd] hover:text-white"
            >
              <XpIcon name="installer" size={20} />
              <span className="truncate">Installateur VM</span>
            </button>
            <button
              type="button"
              onClick={() => launch('calculator')}
              className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 hover:bg-[#2f71cd] hover:text-white"
            >
              <XpIcon name="calculator" size={20} />
              <span className="truncate">Calculatrice</span>
            </button>
            <button
              type="button"
              onClick={() => launch('recycle')}
              className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 hover:bg-[#2f71cd] hover:text-white"
            >
              <XpIcon name="recycle" size={20} />
              <span className="truncate">Corbeille</span>
            </button>

            <div className="my-1 h-px bg-[#a3c5ef]" />

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRun();
              }}
              className="flex items-center gap-2 rounded-[3px] px-2 py-1.5 hover:bg-[#2f71cd] hover:text-white"
            >
              <PlaySquare className="h-4 w-4 shrink-0 text-[#215dc6]" />
              <span className="truncate">Exécuter...</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{ background: 'var(--xp-menu-head)' }}
          className="flex items-center justify-end gap-2 px-3 py-2 text-[12px] text-white"
        >
          <button
            type="button"
            onClick={() => {
              onClose();
              onLockScreensaver();
            }}
            className="flex items-center gap-1.5 rounded px-2.5 py-1 hover:bg-white/15"
          >
            <LogOut className="h-4 w-4 rounded bg-[#f5a623] p-0.5 text-white" />
            <span>Mettre en veille</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onShutdownClick();
            }}
            className="flex items-center gap-1.5 rounded px-2.5 py-1 hover:bg-white/15"
          >
            <Power className="h-4 w-4 rounded bg-[#d93d26] p-0.5 text-white" />
            <span>Arrêter</span>
          </button>
        </div>
      </aside>
    </>
  );
}
