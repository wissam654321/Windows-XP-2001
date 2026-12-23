// Real PC folder mount via the browser's File System Access API.
// Stores virtual PC app source files & installers physically inside ONE user-chosen folder on their drive,
// strictly dedicated to the virtual machine without accessing anything else on the host OS.

import { idbDeleteHandle, idbGetHandle, idbPutHandle } from './idbStorage';

const HANDLE_KEY = 'xp_host_vm_folder';

export interface HostFolderStatus {
  supported: boolean;
  connected: boolean;
  permissionNeeded: boolean;
  folderName: string | null;
  appsCount: number;
  filesCount: number;
  totalBytes: number;
  apps: string[];
  error?: string;
}

type FsPermMode = 'read' | 'readwrite';

interface ExtendedDirHandle extends FileSystemDirectoryHandle {
  queryPermission?: (desc: { mode: FsPermMode }) => Promise<PermissionState>;
  requestPermission?: (desc: { mode: FsPermMode }) => Promise<PermissionState>;
}

function sanitizeSegment(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\.+$/g, '').trim();
  return (cleaned || 'app').slice(0, 80);
}

export function isHostFolderSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as Window & { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

export async function getSavedHostHandle(): Promise<ExtendedDirHandle | null> {
  if (!isHostFolderSupported()) return null;
  const h = await idbGetHandle<ExtendedDirHandle>(HANDLE_KEY);
  return h || null;
}

export async function checkHostPermission(handle: ExtendedDirHandle, request = false): Promise<boolean> {
  try {
    if (handle.queryPermission) {
      const state = await handle.queryPermission({ mode: 'readwrite' });
      if (state === 'granted') return true;
      if (!request) return false;
    }
    if (request && handle.requestPermission) {
      const state = await handle.requestPermission({ mode: 'readwrite' });
      return state === 'granted';
    }
    return false;
  } catch {
    return false;
  }
}

export async function pickAndMountHostFolder(): Promise<{ name: string; error?: string } | null> {
  if (!isHostFolderSupported()) {
    return { name: '', error: 'Votre navigateur ne supporte pas le montage direct de dossier PC (utilisez Chrome, Edge ou Brave).' };
  }
  try {
    const picker = (window as unknown as {
      showDirectoryPicker: (opts?: { id?: string; mode?: FsPermMode; startIn?: string }) => Promise<ExtendedDirHandle>;
    }).showDirectoryPicker;
    const handle = await picker({ id: 'xp-vm-disk', mode: 'readwrite' });
    // Ensure base VM directory structure exists immediately inside the chosen folder
    await handle.getDirectoryHandle('Program Files', { create: true });
    await handle.getDirectoryHandle('Downloads', { create: true });
    await idbPutHandle(HANDLE_KEY, handle);
    return { name: handle.name };
  } catch (err) {
    const e = err as { name?: string; message?: string };
    if (e?.name === 'AbortError') return null;
    if (e?.name === 'SecurityError') {
      return {
        name: '',
        error: 'L’aperçu intégré bloque l’accès direct aux dossiers du PC. Ouvrez l’application dans un onglet navigateur séparé (Chrome/Edge) pour activer le disque PC physique.',
      };
    }
    return { name: '', error: e?.message || 'Impossible de lier ce dossier.' };
  }
}

export async function reauthorizeHostFolder(): Promise<boolean> {
  const handle = await getSavedHostHandle();
  if (!handle) return false;
  return checkHostPermission(handle, true);
}

export async function disconnectHostFolder(): Promise<void> {
  await idbDeleteHandle(HANDLE_KEY);
}

async function getReadyRoot(askIfNeeded = false): Promise<ExtendedDirHandle | null> {
  const handle = await getSavedHostHandle();
  if (!handle) return null;
  const ok = await checkHostPermission(handle, askIfNeeded);
  if (!ok) return null;
  return handle;
}

async function writeFileInDir(dir: FileSystemDirectoryHandle, fileName: string, data: Blob | string): Promise<void> {
  const safeName = sanitizeSegment(fileName);
  const fileHandle = await dir.getFileHandle(safeName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(data);
  await writable.close();
}

export async function writeVmAppToHostFolder(
  appFolderName: string,
  exeFileName: string,
  data: Blob | string | null,
  manifest: Record<string, unknown>,
  askPermission = false
): Promise<{ path: string; folderName: string } | null> {
  const root = await getReadyRoot(askPermission);
  if (!root) return null;
  try {
    const progDir = await root.getDirectoryHandle('Program Files', { create: true });
    const safeFolder = sanitizeSegment(appFolderName);
    const appDir = await progDir.getDirectoryHandle(safeFolder, { create: true });
    await writeFileInDir(appDir, 'manifest.xp.json', JSON.stringify(manifest, null, 2));
    const safeExe = sanitizeSegment(exeFileName);
    if (data !== null) {
      await writeFileInDir(appDir, safeExe, data);
    }
    return {
      folderName: root.name,
      path: `${root.name}\\Program Files\\${safeFolder}\\${safeExe}`,
    };
  } catch {
    return null;
  }
}

export async function writeVmAppSubfileToHostFolder(
  appFolderName: string,
  relativePath: string,
  data: Blob | string
): Promise<boolean> {
  const root = await getReadyRoot(false);
  if (!root) return false;
  try {
    const progDir = await root.getDirectoryHandle('Program Files', { create: true });
    let dir = await progDir.getDirectoryHandle(sanitizeSegment(appFolderName), { create: true });
    const parts = relativePath.replace(/\\/g, '/').split('/').filter((p) => p && p !== '.' && p !== '..');
    const fileName = parts.pop();
    if (!fileName) return false;
    for (const seg of parts) {
      dir = await dir.getDirectoryHandle(sanitizeSegment(seg), { create: true });
    }
    await writeFileInDir(dir, fileName, data);
    return true;
  } catch {
    return false;
  }
}

export async function writeVmDownloadToHostFolder(
  fileName: string,
  data: Blob | string
): Promise<boolean> {
  const root = await getReadyRoot(false);
  if (!root) return false;
  try {
    const dlDir = await root.getDirectoryHandle('Downloads', { create: true });
    await writeFileInDir(dlDir, fileName, data);
    return true;
  } catch {
    return false;
  }
}

export async function readVmAppFileFromHostFolder(
  appFolderName: string,
  fileName: string
): Promise<Blob | null> {
  const root = await getReadyRoot(false);
  if (!root) return null;
  try {
    const progDir = await root.getDirectoryHandle('Program Files');
    const appDir = await progDir.getDirectoryHandle(sanitizeSegment(appFolderName));
    const fileHandle = await appDir.getFileHandle(sanitizeSegment(fileName));
    return await fileHandle.getFile();
  } catch {
    return null;
  }
}

export async function removeVmAppFromHostFolder(appFolderName: string): Promise<void> {
  const root = await getReadyRoot(false);
  if (!root) return;
  try {
    const progDir = await root.getDirectoryHandle('Program Files');
    await progDir.removeEntry(sanitizeSegment(appFolderName), { recursive: true });
  } catch {
    // ignore if absent
  }
}

export async function getHostFolderStatus(): Promise<HostFolderStatus> {
  const supported = isHostFolderSupported();
  if (!supported) {
    return {
      supported: false,
      connected: false,
      permissionNeeded: false,
      folderName: null,
      appsCount: 0,
      filesCount: 0,
      totalBytes: 0,
      apps: [],
    };
  }
  const handle = await getSavedHostHandle();
  if (!handle) {
    return {
      supported: true,
      connected: false,
      permissionNeeded: false,
      folderName: null,
      appsCount: 0,
      filesCount: 0,
      totalBytes: 0,
      apps: [],
    };
  }
  const granted = await checkHostPermission(handle, false);
  if (!granted) {
    return {
      supported: true,
      connected: false,
      permissionNeeded: true,
      folderName: handle.name,
      appsCount: 0,
      filesCount: 0,
      totalBytes: 0,
      apps: [],
    };
  }
  let appsCount = 0;
  let filesCount = 0;
  let totalBytes = 0;
  const apps: string[] = [];

  try {
    const progDir = (await handle.getDirectoryHandle('Program Files', { create: true })) as ExtendedDirHandle;
    if (progDir.entries) {
      for await (const [entryName, entryHandle] of progDir.entries()) {
        if (entryHandle.kind === 'directory') {
          appsCount++;
          apps.push(entryName);
          const sub = entryHandle as ExtendedDirHandle;
          if (sub.entries) {
            for await (const [, child] of sub.entries()) {
              if (child.kind === 'file') {
                filesCount++;
                const f = await (child as FileSystemFileHandle).getFile().catch(() => null);
                if (f) totalBytes += f.size;
              }
            }
          }
        }
      }
    }
  } catch {
    // ignore read error on detached folder
  }

  return {
    supported: true,
    connected: true,
    permissionNeeded: false,
    folderName: handle.name,
    appsCount,
    filesCount,
    totalBytes,
    apps,
  };
}
