import React, { useEffect, useRef, useState } from 'react';
import { AppId, VfsNode, VirtualOsState, WindowState } from '../os/types';
import { executeBatchScript } from '../os/batchRunner';
import { idbGetBlob } from '../os/idbStorage';
import { findNodeByPath, formatBytes, getChildren, getNodePath, getTotalUsedBytes } from '../os/vfs';

interface TerminalAppProps {
  osState: VirtualOsState;
  onCreateFolder: (parentId: string, name: string) => void;
  onCreateFile: (parentId: string, name: string, content?: string) => void;
  onTrashNode: (id: string) => void;
  onOpenApp: (appId: AppId, payload?: WindowState['payload']) => void;
  onResetVm: () => void;
}

interface TermLine {
  id: number;
  text: string;
  tone?: 'normal' | 'muted' | 'green' | 'amber' | 'red';
}

export function TerminalApp({
  osState,
  onCreateFolder,
  onCreateFile,
  onTrashNode,
  onOpenApp,
  onResetVm,
}: TerminalAppProps) {
  const [cwdId, setCwdId] = useState('root-c');
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histCursor, setHistCursor] = useState(-1);
  const [textColor, setTextColor] = useState('#e5e7eb');
  const [matrixMode, setMatrixMode] = useState(false);
  const [lines, setLines] = useState<TermLine[]>([
    { id: 1, text: 'Bureau Virtuel XP [Version 5.1.2600 — Bac à sable isolé]', tone: 'normal' },
    { id: 2, text: '(C) Environnement virtuel 1995-2001. Aucun accès à votre PC réel.', tone: 'muted' },
    { id: 3, text: 'Tapez "help" pour voir les commandes disponibles.', tone: 'green' },
    { id: 4, text: '' },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const matrixCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const idRef = useRef(10);

  const cwdPath = getNodePath(osState.nodes, cwdId);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines]);

  // Classic Matrix falling characters effect
  useEffect(() => {
    if (!matrixMode) return;
    const canvas = matrixCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = canvas.clientWidth || 640;
    canvas.height = canvas.clientHeight || 360;
    const cols = Math.floor(canvas.width / 14);
    const drops = Array.from({ length: cols }, () => Math.random() * 20);
    const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$#@%&';

    const interval = window.setInterval(() => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#33ff66';
      ctx.font = '13px monospace';
      for (let i = 0; i < drops.length; i++) {
        const ch = chars[Math.floor(Math.random() * chars.length)];
        ctx.fillText(ch, i * 14, drops[i] * 14);
        if (drops[i] * 14 > canvas.height && Math.random() > 0.96) {
          drops[i] = 0;
        }
        drops[i] += 1;
      }
    }, 55);

    return () => window.clearInterval(interval);
  }, [matrixMode]);

  const pushLines = (entries: Array<string | { text: string; tone?: TermLine['tone'] }>) => {
    setLines((prev) => [
      ...prev,
      ...entries.map((entry) =>
        typeof entry === 'string'
          ? { id: ++idRef.current, text: entry }
          : { id: ++idRef.current, text: entry.text, tone: entry.tone }
      ),
    ]);
  };

  const buildTree = (parentId: string, prefix = ''): string[] => {
    const children = getChildren(osState.nodes, parentId);
    const out: string[] = [];
    children.forEach((child, i) => {
      const last = i === children.length - 1;
      out.push(`${prefix}${last ? '└── ' : '├── '}${child.name}${child.kind === 'folder' ? '\\' : ''}`);
      if (child.kind === 'folder') {
        out.push(...buildTree(child.id, prefix + (last ? '    ' : '│   ')));
      }
    });
    return out;
  };

  const runCommand = (raw: string) => {
    const trimmed = raw.trim();
    pushLines([{ text: `${cwdPath}> ${trimmed}`, tone: 'muted' }]);
    if (!trimmed) return;

    setHistory((h) => [trimmed, ...h.slice(0, 49)]);
    setHistCursor(-1);

    // Handle echo redirection: echo hello > note.txt
    const redir = trimmed.match(/^echo\s+(.+?)\s*>\s*(.+)$/i);
    if (redir) {
      const text = redir[1].replace(/^"|"$/g, '');
      const fname = redir[2].trim().replace(/^"|"$/g, '');
      onCreateFile(cwdId, fname, text);
      pushLines([{ text: `Fichier « ${fname} » créé dans ${cwdPath}.`, tone: 'green' }]);
      return;
    }

    const parts = trimmed.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ');

    switch (cmd) {
      case 'help':
      case '?':
        pushLines([
          { text: 'Commandes disponibles :', tone: 'green' },
          '  dir / ls          Lister le contenu du dossier courant',
          '  cd <dossier>      Changer de répertoire (.. pour remonter)',
          '  mkdir <nom>       Créer un nouveau dossier',
          '  touch <fichier>   Créer un fichier texte vide',
          '  echo txt > f.txt  Écrire du texte dans un fichier virtuel',
          '  type / cat <f>    Afficher le contenu d’un fichier texte',
          '  del / rm <nom>    Mettre un fichier à la Corbeille',
          '  tree              Afficher toute l’arborescence de C:\\',
          '  cls / clear       Effacer l’écran',
          '  color <0-4>       Changer la couleur (0=blanc,1=vert,2=ambre,3=cyan)',
          '  ver               Afficher la version du système',
          '  whoami            Afficher l’utilisateur actif',
          '  date / time       Afficher la date et l’heure',
          '  sysinfo           Afficher la configuration de la VM',
          '  sandbox           Vérifier l’isolation du PC réel',
          '  ipconfig          Afficher l’adresse réseau virtuelle',
          '  ping <hôte>       Simuler un test réseau isolé',
          '  calc <expr>       Calculer une expression simple (ex: 12*8)',
          '  matrix            Lancer la pluie numérique rétro',
          '  start <app>       Ouvrir (browser, paint, media, games, python)',
          '  python [f.py]     Lancer Python 3.12 IDLE (ou exécuter un script)',
          '  script.bat        Exécuter un fichier Batch (.bat / .cmd) réel',
          '  resetvm           Réinitialiser le disque virtuel C:\\',
        ]);
        break;

      case 'cls':
      case 'clear':
        setLines([]);
        break;

      case 'dir':
      case 'ls': {
        const children = getChildren(osState.nodes, cwdId);
        pushLines([` Répertoire de ${cwdPath}`, '']);
        if (children.length === 0) {
          pushLines(['  (dossier vide)']);
        } else {
          children.forEach((c: VfsNode) => {
            const tag = c.kind === 'folder' ? '<DIR>     ' : formatBytes(c.size).padStart(10, ' ');
            pushLines([`  ${tag}  ${c.name}`]);
          });
        }
        pushLines([`       ${children.length} élément(s)`]);
        break;
      }

      case 'cd': {
        if (!arg) {
          pushLines([cwdPath]);
          break;
        }
        const target = findNodeByPath(osState.nodes, cwdId, arg);
        if (!target || target.kind !== 'folder') {
          pushLines([{ text: `Chemin introuvable : ${arg}`, tone: 'red' }]);
        } else {
          setCwdId(target.id);
        }
        break;
      }

      case 'mkdir':
      case 'md':
        if (!arg) {
          pushLines([{ text: 'Usage : mkdir <nom_du_dossier>', tone: 'amber' }]);
        } else {
          onCreateFolder(cwdId, arg);
          pushLines([{ text: `Dossier « ${arg} » créé.`, tone: 'green' }]);
        }
        break;

      case 'touch':
        if (!arg) {
          pushLines([{ text: 'Usage : touch <nom_du_fichier>', tone: 'amber' }]);
        } else {
          onCreateFile(cwdId, arg, '');
          pushLines([{ text: `Fichier « ${arg} » créé.`, tone: 'green' }]);
        }
        break;

      case 'echo':
        pushLines([arg]);
        break;

      case 'type':
      case 'cat': {
        const target = findNodeByPath(osState.nodes, cwdId, arg);
        if (!target || target.kind !== 'file') {
          pushLines([{ text: `Fichier introuvable : ${arg}`, tone: 'red' }]);
        } else if (target.mimeType?.startsWith('image/')) {
          pushLines([{ text: '(Fichier image binaire — utilisez la Visionneuse d’images)', tone: 'amber' }]);
        } else {
          pushLines((target.content || '').split('\n'));
        }
        break;
      }

      case 'del':
      case 'rm': {
        const target = findNodeByPath(osState.nodes, cwdId, arg);
        if (!target) {
          pushLines([{ text: `Élément introuvable : ${arg}`, tone: 'red' }]);
        } else if (target.isSystem) {
          pushLines([{ text: 'Accès refusé : fichier système protégé.', tone: 'red' }]);
        } else {
          onTrashNode(target.id);
          pushLines([{ text: `« ${target.name} » envoyé dans la Corbeille.`, tone: 'amber' }]);
        }
        break;
      }

      case 'tree':
        pushLines([cwdPath, ...buildTree(cwdId)]);
        break;

      case 'ver':
        pushLines(['Bureau Virtuel XP [Version 5.1.2600.SP3-Sandbox]']);
        break;

      case 'whoami':
        pushLines([`${osState.settings.computerName}\\${osState.settings.username}`]);
        break;

      case 'date':
      case 'time':
        pushLines([new Date().toLocaleString('fr-FR')]);
        break;

      case 'color': {
        const map: Record<string, string> = {
          '0': '#e5e7eb',
          '1': '#4ade80',
          '2': '#fbbf24',
          '3': '#67e8f9',
          '4': '#fda4af',
        };
        setTextColor(map[arg] || '#e5e7eb');
        pushLines([`Couleur de la console mise à jour.`]);
        break;
      }

      case 'sysinfo':
        pushLines([
          `Nom de l’ordinateur : ${osState.settings.computerName}`,
          `Système             : Bureau Virtuel XP (Isolé)`,
          `Processeur émulé    : Pentium III 1,0 GHz (Virtuel)`,
          `Mémoire vive        : 512 Mo RAM (Sandbox)`,
          `Disque C: utilisé   : ${formatBytes(getTotalUsedBytes(osState.nodes))} / 128 Mo`,
          `Logiciels installés : ${osState.installedPkgIds.length}`,
        ]);
        break;

      case 'sandbox':
        pushLines([
          { text: 'VERIFICATION DE PROTECTION DU BAC A SABLE', tone: 'green' },
          '  Accès au disque dur réel  : BLOQUÉ',
          '  Exécution native .exe     : DÉSACTIVÉE',
          '  Stockage virtuel C:\\      : ISOLÉ DANS LE NAVIGATEUR',
          '  État global               : PC RÉEL PROTÉGÉ',
        ]);
        break;

      case 'ipconfig':
        pushLines([
          'Carte virtuelle Ethernet LAN :',
          '  Adresse IPv4 locale : 192.168.199.42',
          '  Masque sous-réseau  : 255.255.255.0',
          '  Passerelle virtuelle: 192.168.199.1 (Modem 56k)',
        ]);
        break;

      case 'ping': {
        const host = arg || 'portail.xp';
        pushLines([
          `Envoi d’une requête « ping » sur ${host} (virtuel) :`,
          `  Réponse de 192.168.199.1 : octets=32 temps=42ms TTL=64`,
          `  Réponse de 192.168.199.1 : octets=32 temps=39ms TTL=64`,
          `  Paquets : envoyés = 2, reçus = 2, perdus = 0`,
        ]);
        break;
      }

      case 'calc': {
        const safe = arg.replace(/[^0-9+\-*/().\s]/g, '');
        if (!safe) {
          pushLines([{ text: 'Usage : calc 12 * (4 + 3)', tone: 'amber' }]);
          break;
        }
        try {
          // Strict arithmetic-only evaluation
          const result = Function(`"use strict"; return (${safe});`)();
          pushLines([{ text: `= ${result}`, tone: 'green' }]);
        } catch {
          pushLines([{ text: 'Expression invalide.', tone: 'red' }]);
        }
        break;
      }

      case 'matrix':
        setMatrixMode(true);
        pushLines([{ text: 'Mode Matrix activé. Cliquez sur l’écran pour quitter.', tone: 'green' }]);
        break;

      case 'start':
      case 'open': {
        const appMap: Record<string, { appId: AppId; payload?: WindowState['payload'] }> = {
          browser: { appId: 'browser', payload: { url: 'accueil.xp' } },
          iexplore: { appId: 'browser', payload: { url: 'accueil.xp' } },
          explorer: { appId: 'explorer', payload: { path: cwdId } },
          notepad: { appId: 'notepad' },
          paint: { appId: 'paint' },
          mspaint: { appId: 'paint' },
          media: { appId: 'media' },
          games: { appId: 'games', payload: { game: 'minesweeper' } },
          winmine: { appId: 'games', payload: { game: 'minesweeper' } },
          snake: { appId: 'games', payload: { game: 'snake' } },
          tetris: { appId: 'games', payload: { game: 'tetris' } },
          calc: { appId: 'calculator' },
          control: { appId: 'control' },
          install: { appId: 'installer' },
          python: { appId: 'python' },
          py: { appId: 'python' },
          idle: { appId: 'python' },
          defender: { appId: 'defender' },
          regedit: { appId: 'regedit' },
          services: { appId: 'services' },
          msn: { appId: 'messenger' },
          messenger: { appId: 'messenger' },
          winzip: { appId: 'archiver' },
        };
        const hit = appMap[arg.toLowerCase()];
        if (hit) {
          onOpenApp(hit.appId, hit.payload);
          pushLines([{ text: `Lancement de ${arg}...`, tone: 'green' }]);
        } else {
          pushLines([{ text: `Application inconnue : ${arg}`, tone: 'red' }]);
        }
        break;
      }

      case 'python':
      case 'python3':
      case 'py': {
        if (!arg) {
          onOpenApp('python');
          pushLines([{ text: 'Python 3.12 IDLE ouvert.', tone: 'green' }]);
          break;
        }
        const pyNode = findNodeByPath(osState.nodes, cwdId, arg);
        if (pyNode) {
          onOpenApp('python', { pyFileId: pyNode.id });
          pushLines([{ text: `Ouverture de « ${pyNode.name} » dans Python 3.12 IDLE...`, tone: 'green' }]);
        } else {
          onOpenApp('python');
          pushLines([{ text: `Fichier « ${arg} » introuvable — interpréteur ouvert.`, tone: 'amber' }]);
        }
        break;
      }

      case 'resetvm':
        onResetVm();
        pushLines([{ text: 'Machine virtuelle réinitialisée aux paramètres d’usine.', tone: 'amber' }]);
        break;

      default: {
        // Check if the user typed a .bat / .cmd / .py / .html file inside the current directory!
        const candidate = findNodeByPath(osState.nodes, cwdId, trimmed);
        if (candidate && candidate.kind === 'file') {
          const lowerName = candidate.name.toLowerCase();
          if (lowerName.endsWith('.bat') || lowerName.endsWith('.cmd')) {
            const runIt = (text: string) => {
              const res = executeBatchScript(text, {
                nodes: osState.nodes,
                cwdId,
                username: osState.settings.username,
                computerName: osState.settings.computerName,
                onCreateFolder,
                onCreateFile,
                onTrashNode,
                onOpenApp,
                onSetColor: setTextColor,
                onSetCwd: setCwdId,
              });
              if (res.cleared) setLines([]);
              pushLines(res.output.map((t) => ({ text: t, tone: 'green' })));
            };
            if (candidate.content) {
              runIt(candidate.content);
            } else if (candidate.hasBlob) {
              idbGetBlob(candidate.id).then(async (blob) => {
                runIt(blob ? await blob.text() : '');
              });
            } else {
              pushLines([{ text: `Script « ${candidate.name} » vide.`, tone: 'amber' }]);
            }
            break;
          }
          if (lowerName.endsWith('.py')) {
            onOpenApp('python', { pyFileId: candidate.id });
            pushLines([{ text: `Exécution de ${candidate.name} dans Python XP...`, tone: 'green' }]);
            break;
          }
          if (lowerName.endsWith('.html') || lowerName.endsWith('.htm')) {
            onOpenApp('browser', { localFileId: candidate.id });
            pushLines([{ text: `Ouverture de ${candidate.name} dans GoogXP...`, tone: 'green' }]);
            break;
          }
        }
        pushLines([
          { text: `« ${cmd} » n’est pas reconnu comme une commande interne.`, tone: 'red' },
          { text: 'Tapez "help" pour afficher la liste des commandes.', tone: 'muted' },
        ]);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length === 0) return;
      const next = Math.min(history.length - 1, histCursor + 1);
      setHistCursor(next);
      setInput(history[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histCursor <= 0) {
        setHistCursor(-1);
        setInput('');
      } else {
        const next = histCursor - 1;
        setHistCursor(next);
        setInput(history[next]);
      }
    }
  };

  const toneClass = (tone?: TermLine['tone']) => {
    if (tone === 'muted') return 'text-neutral-400';
    if (tone === 'green') return 'text-[#4ade80]';
    if (tone === 'amber') return 'text-[#fbbf24]';
    if (tone === 'red') return 'text-[#f87171]';
    return '';
  };

  return (
    <div
      onClick={() => {
        if (matrixMode) setMatrixMode(false);
        else inputRef.current?.focus();
      }}
      className="relative flex h-full min-h-0 flex-col bg-[#0c0c0c] font-[var(--font-dos)] text-[13px]"
      style={{ color: textColor }}
    >
      {matrixMode ? (
        <div className="relative h-full w-full cursor-pointer bg-black">
          <canvas ref={matrixCanvasRef} className="h-full w-full" />
          <div className="absolute right-0 bottom-3 left-0 text-center text-[11px] text-[#4ade80]/80">
            Cliquez pour revenir à l’Invite de commandes
          </div>
        </div>
      ) : (
        <div ref={scrollRef} className="xp-scroll min-h-0 flex-1 overflow-y-auto p-3 leading-snug">
          {lines.map((line) => (
            <div key={line.id} className={`whitespace-pre-wrap break-words ${toneClass(line.tone)}`}>
              {line.text || '\u00A0'}
            </div>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runCommand(input);
              setInput('');
            }}
            className="mt-1 flex items-center gap-1.5"
          >
            <span className="shrink-0 font-bold text-[#4ade80]">{cwdPath}&gt;</span>
            <input
              ref={inputRef}
              autoFocus
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              autoComplete="off"
              className="w-full min-w-0 bg-transparent text-[13px] outline-none"
              style={{ color: textColor }}
            />
          </form>
        </div>
      )}
    </div>
  );
}
