import React, { useState } from 'react';
import { X } from 'lucide-react';
import { AppId, WindowState } from '../os/types';
import { XpIcon } from './XpIcons';

interface RunDialogProps {
  onClose: () => void;
  onExecute: (appId: AppId, payload?: WindowState['payload']) => void;
  onError: (msg: string) => void;
}

const COMMAND_MAP: Record<string, { appId: AppId; payload?: WindowState['payload'] }> = {
  cmd: { appId: 'terminal' },
  terminal: { appId: 'terminal' },
  notepad: { appId: 'notepad' },
  mspaint: { appId: 'paint' },
  paint: { appId: 'paint' },
  calc: { appId: 'calculator' },
  iexplore: { appId: 'browser', payload: { url: 'accueil.xp' } },
  internet: { appId: 'browser', payload: { url: 'accueil.xp' } },
  wmplayer: { appId: 'media' },
  explorer: { appId: 'explorer', payload: { path: 'root-c' } },
  control: { appId: 'control' },
  install: { appId: 'installer' },
  winmine: { appId: 'games', payload: { game: 'minesweeper' } },
  snake: { appId: 'games', payload: { game: 'snake' } },
  breakout: { appId: 'games', payload: { game: 'breakout' } },
  tetris: { appId: 'games', payload: { game: 'tetris' } },
  cubecraft: { appId: 'cubecraft' },
  minecraft: { appId: 'cubecraft' },
  exe: { appId: 'exeRunner' },
  defender: { appId: 'defender' },
  antivirus: { appId: 'defender' },
  taskmgr: { appId: 'taskmgr' },
  clock: { appId: 'clock' },
  horloge: { appId: 'clock' },
  googxp: { appId: 'browser', payload: { url: 'accueil.xp' } },
  google: { appId: 'browser', payload: { url: 'accueil.xp' } },
  regedit: { appId: 'regedit' },
  services: { appId: 'services' },
  'services.msc': { appId: 'services' },
  eventvwr: { appId: 'eventvwr' },
  defrag: { appId: 'defrag' },
  dfrgmgr: { appId: 'defrag' },
  'dfrgmgr.msc': { appId: 'defrag' },
  devmgmt: { appId: 'devmgmt' },
  'devmgmt.msc': { appId: 'devmgmt' },
  msn: { appId: 'messenger' },
  messenger: { appId: 'messenger' },
  winzip: { appId: 'archiver' },
  zip: { appId: 'archiver' },
  archive: { appId: 'archiver' },
  python: { appId: 'python' },
  python3: { appId: 'python' },
  py: { appId: 'python' },
  idle: { appId: 'python' },
};

export function RunDialog({ onClose, onExecute, onError }: RunDialogProps) {
  const [cmd, setCmd] = useState('cmd');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const key = cmd.trim().toLowerCase().replace(/\.exe$/, '');
    const match = COMMAND_MAP[key];
    if (match) {
      onExecute(match.appId, match.payload);
      onClose();
    } else if (key.startsWith('http://') || key.startsWith('https://') || key.endsWith('.xp')) {
      onExecute('browser', { url: cmd.trim() });
      onClose();
    } else {
      onError(`Windows ne trouve pas « ${cmd.trim()} ». Essayez : cmd, notepad, mspaint, calc, iexplore, winmine, snake, tetris, control.`);
    }
  };

  return (
    <div className="fixed inset-0 z-[9500] flex items-center justify-center bg-black/25 p-4">
      <div className="xp-window-frame xp-window-enter w-full max-w-[400px] overflow-hidden rounded-t-[6px] border-[3px] border-[#0054e3] bg-[#ece9d8]">
        <div
          style={{ background: 'var(--xp-title-active)' }}
          className="flex h-8 items-center justify-between px-2.5 text-white"
        >
          <span className="text-[13px] font-bold">Exécuter</span>
          <button
            type="button"
            onClick={onClose}
            className="flex h-5 w-5 items-center justify-center rounded-[2px] border border-white/70 bg-gradient-to-b from-[#f08365] to-[#c9361e]"
            aria-label="Fermer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 p-4 text-[12px]">
          <div className="flex items-start gap-3">
            <XpIcon name="terminal" size={34} />
            <p className="leading-snug text-[#1f2937]">
              Tapez le nom d’un programme, d’un dossier ou d’une adresse web (ex :{' '}
              <span className="font-mono font-bold">cmd</span>,{' '}
              <span className="font-mono font-bold">winmine</span>,{' '}
              <span className="font-mono font-bold">mspaint</span>).
            </p>
          </div>
          <label className="flex items-center gap-3">
            <span className="shrink-0 font-medium">Ouvrir :</span>
            <input
              type="text"
              autoFocus
              value={cmd}
              onChange={(e) => setCmd(e.target.value)}
              className="w-full rounded-[2px] border border-[#7f9db9] bg-white px-2 py-1 text-[13px] focus:border-[#0054e3] focus:outline-none"
            />
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button type="submit" className="xp-classic-btn px-5 py-1 text-[12px] font-medium">
              OK
            </button>
            <button type="button" onClick={onClose} className="xp-classic-btn px-4 py-1 text-[12px]">
              Annuler
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
