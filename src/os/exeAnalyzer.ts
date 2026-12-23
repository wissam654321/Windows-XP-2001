import { AppId, ExeMetadata, WindowState } from './types';

function bufferToHex(buf: Uint8Array, maxBytes = 128): string {
  const slice = buf.slice(0, maxBytes);
  const lines: string[] = [];
  for (let i = 0; i < slice.length; i += 16) {
    const row = slice.slice(i, i + 16);
    const hex = Array.from(row)
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(' ');
    const ascii = Array.from(row)
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
      .join('');
    lines.push(`${i.toString(16).padStart(4, '0').toUpperCase()}  ${hex.padEnd(47, ' ')}  ${ascii}`);
  }
  return lines.join('\n');
}

function computeEntropy(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  const counts = new Uint32Array(256);
  for (let i = 0; i < bytes.length; i++) counts[bytes[i]]++;
  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    if (counts[i] === 0) continue;
    const p = counts[i] / bytes.length;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(2));
}

function detectDlls(bytes: Uint8Array): string[] {
  const text = new TextDecoder('latin1').decode(bytes);
  const matches = text.match(/[a-zA-Z0-9_-]{3,24}\.dll/gi) || [];
  const unique = Array.from(new Set(matches.map((m) => m.toLowerCase())));
  return unique.slice(0, 12);
}

function extractStringsPreview(bytes: Uint8Array, maxItems = 24): string[] {
  const found = new Set<string>();
  let current = '';
  const flush = () => {
    const trimmed = current.trim();
    if (trimmed.length >= 6 && trimmed.length <= 48 && /[a-zA-Z]{3}/.test(trimmed)) {
      found.add(trimmed);
    }
    current = '';
  };
  for (let i = 0; i < bytes.length && found.size < maxItems * 2; i++) {
    const b = bytes[i];
    if (b >= 32 && b <= 126) {
      current += String.fromCharCode(b);
    } else {
      flush();
    }
  }
  flush();
  return Array.from(found).slice(0, maxItems);
}

export function matchVirtualApp(name: string): {
  appId?: AppId;
  payload?: WindowState['payload'];
  label?: string;
} {
  const n = name.toLowerCase();
  if (/minecraft|cubecraft|voxel|tlauncher/.test(n)) {
    return { appId: 'cubecraft', label: 'CubeCraft XP (3D)' };
  }
  if (/^mspaint|^paint\b/.test(n)) {
    return { appId: 'paint', label: 'Paint Studio XP' };
  }
  if (/python|idle|pip|py\.exe|^py-/.test(n)) {
    return { appId: 'python', label: 'Python 3.12 IDLE (XP)' };
  }
  if (/^notepad|^bloc-?notes|^wordpad/.test(n)) {
    return { appId: 'notepad', label: 'Bloc-notes XP' };
  }
  if (/^calc\b|calculatrice/.test(n)) {
    return { appId: 'calculator', label: 'Calculatrice Bureau' };
  }
  if (/^cmd\b|powershell|terminal/.test(n)) {
    return { appId: 'terminal', label: 'Invite de commandes DOS' };
  }
  if (/snake|serpent/.test(n)) {
    return { appId: 'games', payload: { game: 'snake' }, label: 'Serpent 98' };
  }
  if (/minesweeper|demineur/.test(n)) {
    return { appId: 'games', payload: { game: 'minesweeper' }, label: 'Démineur Classique' };
  }
  if (/tetris|tetrabloc/.test(n)) {
    return { appId: 'games', payload: { game: 'tetris' }, label: 'Tétrablocs 95' };
  }
  if (/breakout|casse-?briques|pong/.test(n)) {
    return { appId: 'games', payload: { game: 'breakout' }, label: 'Casse-Briques XP' };
  }
  if (/wmplayer|winamp|media_?player|lecteur_?windows_?media/.test(n)) {
    return { appId: 'media', label: 'Lecteur Windows Media 9' };
  }
  if (/iexplore|googxp|internet_?explorer/.test(n)) {
    return { appId: 'browser', payload: { url: 'accueil.xp' }, label: 'GoogXP Navigateur Isolé' };
  }
  if (/^msn\b|xp_?messenger|windows_?messenger/.test(n)) {
    return { appId: 'messenger', label: 'XP Messenger (MSN)' };
  }
  if (/winzip|archiveur|xparch/.test(n)) {
    return { appId: 'archiver', label: 'WinZip / Archiveur XP' };
  }
  if (/defender|windefend/.test(n)) {
    return { appId: 'defender', label: 'Windows Defender XP Pro' };
  }
  if (/regedit/.test(n)) {
    return { appId: 'regedit', label: 'Éditeur du Registre' };
  }
  if (/taskmgr/.test(n)) {
    return { appId: 'taskmgr', label: 'Gestionnaire des tâches' };
  }
  if (/defrag|dfrg/.test(n)) {
    return { appId: 'defrag', label: 'Défragmenteur de disque' };
  }
  if (/^clock\b|horloge/.test(n)) {
    return { appId: 'clock', label: 'Horloge & Chronomètre XP' };
  }
  return {};
}

export function buildRenamedExeMeta(
  newName: string,
  byteSize: number,
  content?: string,
  existing?: ExeMetadata
): ExeMetadata {
  const lower = newName.toLowerCase();
  const isBatch = /\.(bat|cmd)$/i.test(lower);
  const matched = matchVirtualApp(newName);
  return {
    originalName: newName,
    byteSize,
    sha256: existing?.sha256 || 'renommé-localement',
    hasMzHeader: isBatch ? false : existing?.hasMzHeader ?? false,
    architecture: isBatch
      ? 'Script Batch'
      : existing?.hasMzHeader
        ? existing.architecture
        : 'Exécutable simulé',
    subsystem: isBatch
      ? 'Interpréteur CMD isolé'
      : existing?.hasMzHeader
        ? existing.subsystem
        : 'Paquet virtuel XP',
    entryPointRva: existing?.entryPointRva,
    compileTimestamp: existing?.compileTimestamp,
    sections: existing?.sections,
    entropy: existing?.entropy,
    dlls: existing?.dlls,
    stringsPreview: existing?.stringsPreview,
    matchedAppId: matched.appId,
    matchedPayload: matched.payload,
    matchedLabel: matched.label,
    hexPreview: isBatch ? (content || '').slice(0, 1000) : existing?.hexPreview || (content || '').slice(0, 240),
    importedAt: new Date().toISOString(),
  };
}

export async function analyzeExeFile(file: File): Promise<ExeMetadata> {
  const lower = file.name.toLowerCase();
  const headerSlice = await file.slice(0, 65536).arrayBuffer();
  const bytes = new Uint8Array(headerSlice);
  const entropy = computeEntropy(bytes.slice(0, 16384));
  const dlls = detectDlls(bytes);
  const isBatch = lower.endsWith('.bat') || lower.endsWith('.cmd');
  const stringsPreview = isBatch ? [] : extractStringsPreview(bytes, 24);
  const hasMzHeader = bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a;
  let architecture: ExeMetadata['architecture'] = isBatch ? 'Script Batch' : 'Binaire inconnu';
  let subsystem = isBatch ? 'Interpréteur CMD isolé' : 'Indéterminé';
  let entryPointRva: string | undefined;
  let compileTimestamp: string | undefined;
  const sections: string[] = [];

  if (hasMzHeader && bytes.length >= 64) {
    const view = new DataView(headerSlice);
    const peOffset = view.getUint32(0x3c, true);
    if (peOffset > 0 && peOffset + 28 < bytes.length) {
      const isPe =
        bytes[peOffset] === 0x50 &&
        bytes[peOffset + 1] === 0x45 &&
        bytes[peOffset + 2] === 0x00 &&
        bytes[peOffset + 3] === 0x00;
      if (isPe) {
        const machine = view.getUint16(peOffset + 4, true);
        const numSections = view.getUint16(peOffset + 6, true);
        const tsRaw = view.getUint32(peOffset + 8, true);
        if (tsRaw > 631152000 && tsRaw < 2208988800) {
          compileTimestamp = new Date(tsRaw * 1000).toLocaleDateString('fr-FR', {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
          });
        }
        const optHeaderSize = view.getUint16(peOffset + 20, true);
        const optMagic = view.getUint16(peOffset + 24, true);
        if (peOffset + 24 + 20 <= bytes.length) {
          const ep = view.getUint32(peOffset + 24 + 16, true);
          if (ep > 0) {
            entryPointRva = `0x${ep.toString(16).toUpperCase().padStart(8, '0')}`;
          }
        }
        if (machine === 0xaa64) {
          architecture = 'PE32+ (ARM64)' as ExeMetadata['architecture'];
        } else if (optMagic === 0x20b || machine === 0x8664) {
          architecture = 'PE32+ (64 bits)';
        } else if (machine === 0x014c || optMagic === 0x10b) {
          architecture = 'PE32 (32 bits)';
        } else {
          architecture = 'PE32 (32 bits)';
        }
        if (peOffset + 24 + 69 < bytes.length) {
          const sub = view.getUint16(peOffset + 24 + 68, true);
          subsystem = sub === 2 ? 'Interface graphique (Windows GUI)' : sub === 3 ? 'Console (CLI)' : `Sous-système ${sub}`;
        }
        // Read PE section names safely
        const secTableOffset = peOffset + 24 + optHeaderSize;
        for (let s = 0; s < Math.min(numSections, 12); s++) {
          const off = secTableOffset + s * 40;
          if (off + 8 > bytes.length) break;
          let secName = '';
          for (let j = 0; j < 8; j++) {
            const ch = bytes[off + j];
            if (ch >= 32 && ch <= 126) secName += String.fromCharCode(ch);
          }
          if (secName.trim()) sections.push(secName.trim());
        }
      } else {
        architecture = 'DOS 16 bits';
        subsystem = 'MS-DOS';
      }
    } else {
      architecture = 'DOS 16 bits';
      subsystem = 'MS-DOS';
    }
  } else if (lower.endsWith('.exe')) {
    architecture = 'Exécutable simulé';
    subsystem = 'Paquet virtuel XP';
  }

  let sha256 = 'non-calculé';
  try {
    const sampleForHash = file.size <= 16 * 1024 * 1024 ? await file.arrayBuffer() : headerSlice;
    const hashBuf = await crypto.subtle.digest('SHA-256', sampleForHash);
    sha256 = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    sha256 = 'indisponible';
  }

  const matched = matchVirtualApp(file.name);

  return {
    originalName: file.name,
    byteSize: file.size,
    sha256,
    hasMzHeader,
    architecture,
    subsystem,
    entryPointRva,
    compileTimestamp,
    sections: sections.length ? sections : undefined,
    entropy,
    dlls: dlls.length ? dlls : undefined,
    stringsPreview: stringsPreview.length ? stringsPreview : undefined,
    matchedAppId: matched.appId,
    matchedPayload: matched.payload,
    matchedLabel: matched.label,
    hexPreview: isBatch ? new TextDecoder('utf-8').decode(bytes).slice(0, 1000) : bufferToHex(bytes, 128),
    importedAt: new Date().toISOString(),
  };
}
