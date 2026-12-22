import { AppId, VfsNode, WindowState } from './types';
import { findNodeByPath, formatBytes, getChildren, getNodePath } from './vfs';

export interface BatchContext {
  nodes: VfsNode[];
  cwdId: string;
  username: string;
  computerName: string;
  onCreateFolder?: (parentId: string, name: string) => void;
  onCreateFile?: (parentId: string, name: string, content?: string, mimeType?: VfsNode['mimeType']) => void;
  onTrashNode?: (id: string) => void;
  onOpenApp?: (appId: AppId, payload?: WindowState['payload']) => void;
  onSetColor?: (hex: string) => void;
  onSetCwd?: (folderId: string) => void;
}

export interface BatchResult {
  output: string[];
  cleared?: boolean;
  exitCode: number;
}

function expandVars(line: string, vars: Record<string, string>, ctx: BatchContext): string {
  return line.replace(/%([a-zA-Z0-9_]+)%/g, (_m, rawName) => {
    const key = String(rawName).toUpperCase();
    if (key === 'USERNAME') return ctx.username;
    if (key === 'COMPUTERNAME') return ctx.computerName;
    if (key === 'OS') return 'Windows_XP_Sandbox';
    if (key === 'DATE') return new Date().toLocaleDateString('fr-FR');
    if (key === 'TIME') return new Date().toLocaleTimeString('fr-FR');
    if (key === 'CD') return getNodePath(ctx.nodes, ctx.cwdId);
    if (key === 'RANDOM') return String(Math.floor(Math.random() * 32768));
    if (key === 'USERPROFILE') return 'C:\\Documents and Settings\\Utilisateur';
    if (key === 'SYSTEMROOT' || key === 'WINDIR') return 'C:\\WINDOWS';
    return vars[key] ?? `%${rawName}%`;
  });
}

const DOS_COLORS: Record<string, string> = {
  '0': '#0c0c0c',
  '1': '#1d4ed8',
  '2': '#22c55e',
  '3': '#06b6d4',
  '4': '#ef4444',
  '5': '#a855f7',
  '6': '#eab308',
  '7': '#e5e7eb',
  '8': '#9ca3af',
  '9': '#60a5fa',
  a: '#4ade80',
  b: '#67e8f9',
  c: '#f87171',
  d: '#e879f9',
  e: '#fde047',
  f: '#ffffff',
};

const APP_MAP: Record<string, { appId: AppId; payload?: WindowState['payload'] }> = {
  browser: { appId: 'browser', payload: { url: 'accueil.xp' } },
  iexplore: { appId: 'browser', payload: { url: 'accueil.xp' } },
  googxp: { appId: 'browser', payload: { url: 'accueil.xp' } },
  explorer: { appId: 'explorer', payload: { path: 'root-c' } },
  notepad: { appId: 'notepad' },
  paint: { appId: 'paint' },
  mspaint: { appId: 'paint' },
  media: { appId: 'media' },
  wmplayer: { appId: 'media' },
  games: { appId: 'games', payload: { game: 'minesweeper' } },
  winmine: { appId: 'games', payload: { game: 'minesweeper' } },
  snake: { appId: 'games', payload: { game: 'snake' } },
  tetris: { appId: 'games', payload: { game: 'tetris' } },
  cubecraft: { appId: 'cubecraft' },
  minecraft: { appId: 'cubecraft' },
  calc: { appId: 'calculator' },
  control: { appId: 'control' },
  defender: { appId: 'defender' },
  taskmgr: { appId: 'taskmgr' },
  regedit: { appId: 'regedit' },
  services: { appId: 'services' },
  python: { appId: 'python' },
  py: { appId: 'python' },
  idle: { appId: 'python' },
  msn: { appId: 'messenger' },
  messenger: { appId: 'messenger' },
  winzip: { appId: 'archiver' },
  terminal: { appId: 'terminal' },
  cmd: { appId: 'terminal' },
};

/** Real isolated Windows Batch (.bat / .cmd) interpreter with GOTO, SET, IF, redirection, and VM commands */
export function executeBatchScript(script: string, ctx: BatchContext): BatchResult {
  const rawLines = script.split(/\r?\n/);
  const labels = new Map<string, number>();
  rawLines.forEach((l, idx) => {
    const trimmed = l.trim();
    if (trimmed.startsWith(':') && !trimmed.startsWith('::')) {
      labels.set(trimmed.slice(1).split(/\s+/)[0].toLowerCase(), idx);
    }
  });

  const out: string[] = [];
  const vars: Record<string, string> = {};
  let echoOn = true;
  let cleared = false;
  let cwdId = ctx.cwdId;
  let steps = 0;
  const MAX_STEPS = 400;

  for (let i = 0; i < rawLines.length && steps < MAX_STEPS; i++) {
    steps++;
    const raw = rawLines[i].trim();
    if (!raw || raw.startsWith('::') || raw.toLowerCase().startsWith('rem ') || (raw.startsWith(':') && !raw.startsWith('::'))) {
      continue;
    }

    const silent = raw.startsWith('@');
    const cleanRaw = silent ? raw.slice(1).trim() : raw;
    const expanded = expandVars(cleanRaw, vars, { ...ctx, cwdId });
    const lower = expanded.toLowerCase();

    if (lower === 'echo off') {
      echoOn = false;
      continue;
    }
    if (lower === 'echo on') {
      echoOn = true;
      continue;
    }
    if (echoOn && !silent) {
      out.push(`${getNodePath(ctx.nodes, cwdId)}> ${expanded}`);
    }

    // Output redirection: echo hello > fichier.txt (or .html!)
    const redirMatch = expanded.match(/^echo\s+(.+?)\s*>>?\s*(.+)$/i);
    if (redirMatch && ctx.onCreateFile) {
      const content = redirMatch[1].replace(/^"|"$/g, '');
      const fname = redirMatch[2].trim().replace(/^"|"$/g, '');
      const mime: VfsNode['mimeType'] = /\.(html|htm)$/i.test(fname) ? 'text/html' : 'text/plain';
      ctx.onCreateFile(cwdId, fname, content, mime);
      out.push(`Fichier « ${fname} » écrit dans ${getNodePath(ctx.nodes, cwdId)}.`);
      continue;
    }

    // Simple IF statement: if "a"=="b" command  |  if exist file command
    const ifEq = expanded.match(/^if\s+(?:\/i\s+)?("[^"]*"|\S+)\s*==\s*("[^"]*"|\S+)\s+(.+)$/i);
    if (ifEq) {
      const a = ifEq[1].replace(/^"|"$/g, '');
      const b = ifEq[2].replace(/^"|"$/g, '');
      if (a.toLowerCase() === b.toLowerCase()) {
        rawLines.splice(i + 1, 0, ifEq[3]);
      }
      continue;
    }
    const ifExist = expanded.match(/^if\s+(not\s+)?exist\s+("[^"]*"|\S+)\s+(.+)$/i);
    if (ifExist) {
      const negate = Boolean(ifExist[1]);
      const targetName = ifExist[2].replace(/^"|"$/g, '');
      const found = Boolean(findNodeByPath(ctx.nodes, cwdId, targetName));
      if (negate ? !found : found) {
        rawLines.splice(i + 1, 0, ifExist[3]);
      }
      continue;
    }

    if (lower.startsWith('goto ')) {
      const lbl = expanded.slice(5).trim().replace(/^:/, '').toLowerCase();
      if (lbl === 'eof') break;
      const targetIdx = labels.get(lbl);
      if (targetIdx !== undefined) {
        i = targetIdx;
      } else {
        out.push(`Étiquette introuvable : ${lbl}`);
      }
      continue;
    }

    if (lower === 'exit' || lower.startsWith('exit ')) break;
    if (lower === 'echo.') {
      out.push('');
    } else if (lower.startsWith('echo ')) {
      out.push(expanded.slice(5));
    } else if (lower === 'echo') {
      out.push(echoOn ? 'ECHO est activé.' : 'ECHO est désactivé.');
    } else if (lower.startsWith('set ')) {
      const expr = expanded.slice(4).trim();
      const cleaned = expr.replace(/^\/[ap]\s+/i, '');
      const eq = cleaned.indexOf('=');
      if (eq > 0) {
        const k = cleaned.slice(0, eq).trim().toUpperCase();
        let v = cleaned.slice(eq + 1).trim().replace(/^"|"$/g, '');
        if (/^\/a\s+/i.test(expr) && /^[0-9+\-*/().\s]+$/.test(v)) {
          try {
            v = String(Function(`"use strict"; return (${v});`)());
          } catch {
            // keep literal
          }
        }
        vars[k] = v;
      } else {
        const matchKey = cleaned.toUpperCase();
        if (vars[matchKey] !== undefined) out.push(`${matchKey}=${vars[matchKey]}`);
      }
    } else if (lower.startsWith('title ')) {
      out.push(`[Titre console : ${expanded.slice(6)}]`);
    } else if (lower === 'cls' || lower === 'clear') {
      out.length = 0;
      cleared = true;
    } else if (lower === 'ver') {
      out.push('Bureau Virtuel XP [Version 5.1.2600 SP3 — Sandbox]');
    } else if (lower === 'whoami') {
      out.push(`${ctx.computerName}\\${ctx.username}`);
    } else if (lower === 'date' || lower === 'time') {
      out.push(new Date().toLocaleString('fr-FR'));
    } else if (lower === 'ipconfig') {
      out.push('Carte réseau isolée XP : 192.168.199.42 (IP hôte masquée)');
    } else if (lower.startsWith('ping ')) {
      const host = expanded.slice(5).trim();
      out.push(`Ping isolé vers ${host} : 4 paquets reçus (temps=28ms, TTL=64)`);
    } else if (lower === 'dir' || lower === 'ls') {
      const children = getChildren(ctx.nodes, cwdId);
      out.push(` Répertoire de ${getNodePath(ctx.nodes, cwdId)} :`);
      children.forEach((n) => {
        out.push(`  ${n.kind === 'folder' ? '<REP>     ' : formatBytes(n.size).padStart(10, ' ')}  ${n.name}`);
      });
    } else if (lower.startsWith('cd ')) {
      const target = findNodeByPath(ctx.nodes, cwdId, expanded.slice(3).trim().replace(/^"|"$/g, ''));
      if (target && target.kind === 'folder') {
        cwdId = target.id;
        ctx.onSetCwd?.(target.id);
      } else {
        out.push(`Chemin introuvable : ${expanded.slice(3).trim()}`);
      }
    } else if (lower.startsWith('mkdir ') || lower.startsWith('md ')) {
      const name = expanded.replace(/^(mkdir|md)\s+/i, '').trim().replace(/^"|"$/g, '');
      if (name && ctx.onCreateFolder) {
        ctx.onCreateFolder(cwdId, name);
        out.push(`Dossier « ${name} » créé.`);
      }
    } else if (lower.startsWith('del ') || lower.startsWith('rm ')) {
      const name = expanded.replace(/^(del|rm)\s+/i, '').trim().replace(/^"|"$/g, '');
      const target = findNodeByPath(ctx.nodes, cwdId, name);
      if (target && !target.isSystem && ctx.onTrashNode) {
        ctx.onTrashNode(target.id);
        out.push(`« ${target.name} » envoyé à la Corbeille.`);
      } else {
        out.push(`Impossible de supprimer : ${name}`);
      }
    } else if (lower.startsWith('type ') || lower.startsWith('cat ')) {
      const name = expanded.replace(/^(type|cat)\s+/i, '').trim().replace(/^"|"$/g, '');
      const target = findNodeByPath(ctx.nodes, cwdId, name);
      if (target?.kind === 'file' && target.content) {
        out.push(...target.content.split(/\r?\n/).slice(0, 40));
      } else {
        out.push(`Fichier introuvable ou binaire : ${name}`);
      }
    } else if (lower.startsWith('color ')) {
      const code = expanded.slice(6).trim().toLowerCase();
      const fg = code.length >= 2 ? code[1] : code[0];
      const hex = DOS_COLORS[fg];
      if (hex) ctx.onSetColor?.(hex);
      out.push(`[Couleur console modifiée : ${code}]`);
    } else if (lower.startsWith('python ') || lower.startsWith('py ')) {
      const pyArg = expanded.replace(/^(python|py)\s+/i, '').trim().replace(/^"|"$/g, '');
      const pyNode = findNodeByPath(ctx.nodes, cwdId, pyArg);
      if (pyNode) {
        ctx.onOpenApp?.('python', { pyFileId: pyNode.id });
        out.push(`[Python XP] Ouverture de « ${pyNode.name} » dans IDLE...`);
      } else {
        ctx.onOpenApp?.('python');
        out.push(`[Python XP] Ouverture de l’interpréteur...`);
      }
    } else if (lower.startsWith('start ')) {
      const target = expanded.slice(6).trim().replace(/^"|"$/g, '').replace(/\.exe$/i, '').toLowerCase();
      const hit = APP_MAP[target];
      if (hit) {
        ctx.onOpenApp?.(hit.appId, hit.payload);
        out.push(`[Lancé] ${target}`);
      } else if (/^https?:\/\//i.test(target) || target.endsWith('.xp')) {
        ctx.onOpenApp?.('browser', { url: target });
        out.push(`[GoogXP] Ouverture de ${target}`);
      } else {
        out.push(`[Isolé] start : cible « ${target} » non reconnue.`);
      }
    } else if (lower === 'pause' || lower.startsWith('pause ')) {
      out.push('Appuyez sur une touche pour continuer... (poursuivi dans la Sandbox)');
    } else if (lower.startsWith('timeout ')) {
      out.push('[Pause courte simulée dans la Sandbox]');
    } else {
      out.push(`[Sandbox] ${expanded}`);
    }
  }

  if (steps >= MAX_STEPS) {
    out.push('[Arrêt sécurité] Nombre maximal d’étapes Batch atteint (boucle détectée).');
  }

  return {
    output: out.length ? out : ['(Script Batch exécuté avec succès sans sortie console.)'],
    cleared,
    exitCode: 0,
  };
}
