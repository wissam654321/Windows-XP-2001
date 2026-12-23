import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, FolderPlus, FilePlus, Monitor, ShieldCheck, Terminal, Power, RotateCcw, Moon, Activity } from 'lucide-react';
import { APP_CATALOG, WALLPAPERS } from './os/constants';
import {
  AppId,
  ContextMenuState,
  CustomAppFile,
  CustomAppRecord,
  ExeMetadata,
  InstallablePackage,
  OsSettings,
  RegistryValue,
  SystemEventEntry,
  VfsNode,
  VirtualOsState,
  VirtualProcess,
  WindowState,
} from './os/types';
import {
  createInitialOsState,
  getChildren,
  getTotalUsedBytes,
  isDescendant,
  loadOsState,
  makeId,
  saveOsState,
} from './os/vfs';
import { idbClearAllBlobs, idbDeleteBlob, idbGetBlob, idbPutBlob } from './os/idbStorage';
import {
  removeVmAppFromHostFolder,
  writeVmAppSubfileToHostFolder,
  writeVmAppToHostFolder,
  writeVmDownloadToHostFolder,
} from './os/hostStorage';
import { analyzeExeFile, buildRenamedExeMeta, matchVirtualApp } from './os/exeAnalyzer';
import {
  playClickSound,
  playDefenderAlert,
  playDingSound,
  playErrorSound,
  playHardwareInsert,
  playRecycleSound,
  playShutdownChime,
  playStartupChime,
  playWarningSound,
  setSoundEnabled,
} from './os/sound';
import { XpIcon } from './components/XpIcons';
import { WindowFrame } from './components/WindowFrame';
import { Taskbar } from './components/Taskbar';
import { StartMenu } from './components/StartMenu';
import { BootScreen } from './components/BootScreen';
import { RunDialog } from './components/RunDialog';
import { StarfieldScreensaver } from './components/StarfieldScreensaver';
import { ExplorerApp } from './apps/ExplorerApp';
import { InstallerApp } from './apps/InstallerApp';
import { ControlPanelApp } from './apps/ControlPanelApp';
import { NotepadApp } from './apps/NotepadApp';
import { PaintApp } from './apps/PaintApp';
import { ImageViewerApp } from './apps/ImageViewerApp';
import { CalculatorApp } from './apps/CalculatorApp';
import { TerminalApp } from './apps/TerminalApp';
import { BrowserApp } from './apps/BrowserApp';
import { MediaPlayerApp } from './apps/MediaPlayerApp';
import { GamesApp } from './apps/GamesApp';
import { CubeCraftApp } from './apps/CubeCraftApp';
import { ExeRunnerApp } from './apps/ExeRunnerApp';
import { DefenderApp } from './apps/DefenderApp';
import { TaskManagerApp } from './apps/TaskManagerApp';
import { ClockApp } from './apps/ClockApp';
import { RegeditApp } from './apps/RegeditApp';
import { ServicesApp } from './apps/ServicesApp';
import { EventViewerApp } from './apps/EventViewerApp';
import { DefragApp } from './apps/DefragApp';
import { DeviceManagerApp } from './apps/DeviceManagerApp';
import { MessengerApp } from './apps/MessengerApp';
import { ArchiverApp } from './apps/ArchiverApp';
import { PythonApp } from './apps/PythonApp';
import { PublishCustomAppPayload, VsCodeXpApp } from './apps/VsCodeXpApp';
import { StoreApp } from './apps/StoreApp';
import { CustomAppWindow } from './apps/CustomAppWindow';

function inferMimeFromName(name: string, fallback: VfsNode['mimeType'] = 'text/plain'): VfsNode['mimeType'] {
  const lower = name.toLowerCase();
  if (/\.(html|htm)$/i.test(lower)) return 'text/html';
  if (/\.(exe|bat|cmd|msi|com|scr)$/i.test(lower)) return 'application/x-msdownload';
  if (/\.(zip|xparch)$/i.test(lower)) return 'application/zip';
  if (/\.(mp3|wav|ogg|flac|m4a)$/i.test(lower)) return 'audio/mpeg';
  if (/\.(mp4|webm|mov|avi|mkv)$/i.test(lower)) return 'video/mp4';
  if (/\.png$/i.test(lower)) return 'image/png';
  if (/\.(jpg|jpeg)$/i.test(lower)) return 'image/jpeg';
  if (/\.(txt|md|py|js|ts|css|json|csv|xml|ini|log|cfg|yaml|yml)$/i.test(lower)) return 'text/plain';
  // If user renamed away from a known extension to another extension, switch to text/plain cleanly
  if (name.includes('.')) return 'text/plain';
  return fallback;
}

function findFreeDesktopPos(
  nodes: VfsNode[],
  iconPositions: Record<string, { x: number; y: number }>,
  excludeId?: string
): { x: number; y: number } {
  const desk = getChildren(nodes, 'dir-desktop', false).filter((n) => n.id !== excludeId);
  const maxRows = Math.max(
    4,
    Math.floor((typeof window !== 'undefined' ? window.innerHeight - 80 : 620) / 96)
  );
  const occupied = desk.map((n, idx) => {
    if (iconPositions[n.id]) return iconPositions[n.id];
    const col = Math.floor(idx / maxRows);
    const row = idx % maxRows;
    return { x: 14 + col * 96, y: 14 + row * 94 };
  });

  const maxCols = Math.max(
    8,
    Math.floor((typeof window !== 'undefined' ? window.innerWidth - 40 : 1024) / 96)
  );
  for (let col = 0; col < maxCols; col++) {
    for (let row = 0; row < maxRows; row++) {
      const cx = 14 + col * 96;
      const cy = 14 + row * 94;
      const hits = occupied.some((p) => Math.abs(p.x - cx) < 62 && Math.abs(p.y - cy) < 62);
      if (!hits) return { x: cx, y: cy };
    }
  }
  return { x: 14 + (desk.length % maxCols) * 96, y: 14 + Math.floor(desk.length / maxCols) * 94 };
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [osState, setOsState] = useState<VirtualOsState>(() => loadOsState());
  const [booting, setBooting] = useState(true);
  const [isPoweredOff, setIsPoweredOff] = useState(false);
  const [showShutdownModal, setShowShutdownModal] = useState(false);
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [runDialogOpen, setRunDialogOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [selectedIconId, setSelectedIconId] = useState<string | null>(null);
  const [hoverRecycleId, setHoverRecycleId] = useState<string | null>(null);
  const [desktopIconMenu, setDesktopIconMenu] = useState<{ x: number; y: number; node: VfsNode } | null>(null);
  const [renamingDesktopId, setRenamingDesktopId] = useState<string | null>(null);
  const [desktopRenameVal, setDesktopRenameVal] = useState('');
  const [windows, setWindows] = useState<WindowState[]>([]);
  const [activeWindowId, setActiveWindowId] = useState<string | null>(null);
  const [mouseLockByWin, setMouseLockByWin] = useState<Record<string, boolean>>({});
  const [processes, setProcesses] = useState<VirtualProcess[]>(() => [
    { pid: 4, name: 'Noyau système', exeName: 'System', memKb: 248, cpu: 0, status: 'Exécution Isolée', startedAt: new Date().toISOString() },
    { pid: 344, name: 'Ouverture de session', exeName: 'winlogon.exe', memKb: 3820, cpu: 1, status: 'Exécution Isolée', startedAt: new Date().toISOString() },
    { pid: 512, name: 'Explorateur Windows', exeName: 'explorer.exe', memKb: 18420, cpu: 2, status: 'Exécution Isolée', startedAt: new Date().toISOString() },
    { pid: 628, name: 'Windows Defender XP', exeName: 'windefend.exe', memKb: 11240, cpu: 1, status: 'Exécution Isolée', startedAt: new Date().toISOString() },
  ]);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  const zCounterRef = useRef(100);
  const cascadeRef = useRef(0);
  const iconElsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const iconDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  // Responsive viewport listener
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Persist virtual OS state to isolated browser storage
  useEffect(() => {
    saveOsState(osState);
    setSoundEnabled(osState.settings.soundEnabled);
  }, [osState]);

  const finishBoot = useCallback(() => {
    setBooting(false);
    playStartupChime();
  }, []);

  const showError = useCallback((msg: string) => {
    playErrorSound();
    setErrorMsg(msg);
  }, []);

  const openApp = useCallback((appId: AppId, payload?: WindowState['payload']) => {
    playClickSound();
    const spec = APP_CATALOG[appId];
    const z = ++zCounterRef.current;

    const matchedCustom =
      appId === 'customApp' && payload?.customAppId
        ? (osState.customApps || []).find((a) => a.id === payload.customAppId)
        : undefined;
    const windowTitle = matchedCustom?.name || payload?.customTitle || spec.title;
    const iconDataUrl = matchedCustom?.customIconDataUrl;
    const iconType = matchedCustom?.iconType;
    // Focus existing single-instance utility windows if no specific new payload
    if (
      (appId === 'control' ||
        appId === 'calculator' ||
        appId === 'recycle' ||
        appId === 'media' ||
        appId === 'defender' ||
        appId === 'taskmgr' ||
        appId === 'clock' ||
        appId === 'regedit' ||
        appId === 'services' ||
        appId === 'eventvwr' ||
        appId === 'defrag' ||
        appId === 'devmgmt' ||
        appId === 'messenger' ||
        appId === 'archiver' ||
        appId === 'python') &&
      !payload
    ) {
      setWindows((prev) => {
        const existing = prev.find((w) => w.appId === appId);
        if (existing) {
          setActiveWindowId(existing.id);
          return prev.map((w) =>
            w.id === existing.id ? { ...w, isMinimized: false, zIndex: z } : w
          );
        }
        const offset = (cascadeRef.current++ % 6) * 26;
        const win: WindowState = {
          id: makeId('win'),
          appId,
          title: windowTitle,
          x: Math.max(16, Math.min(window.innerWidth - spec.defaultWidth - 20, 90 + offset)),
          y: Math.max(16, 44 + offset),
          width: Math.min(spec.defaultWidth, window.innerWidth - 24),
          height: Math.min(spec.defaultHeight, window.innerHeight - 80),
          minWidth: spec.minWidth,
          minHeight: spec.minHeight,
          zIndex: z,
          isMinimized: false,
          isMaximized: false,
          payload,
        };
        setActiveWindowId(win.id);
        return [...prev, win];
      });
      return;
    }

    const offset = (cascadeRef.current++ % 6) * 26;
    const win: WindowState = {
      id: makeId('win'),
      appId,
      title: windowTitle,
      x: Math.max(16, Math.min(window.innerWidth - spec.defaultWidth - 20, 82 + offset)),
      y: Math.max(16, 36 + offset),
      width: Math.min(spec.defaultWidth, window.innerWidth - 24),
      height: Math.min(spec.defaultHeight, window.innerHeight - 80),
      minWidth: spec.minWidth,
      minHeight: spec.minHeight,
      zIndex: z,
      isMinimized: false,
      isMaximized: false,
      iconDataUrl,
      iconType,
      payload,
    };
    setWindows((prev) => [...prev, win]);
    setActiveWindowId(win.id);
  }, [osState.customApps]);

  const focusWindow = useCallback((id: string) => {
    const z = ++zCounterRef.current;
    setActiveWindowId(id);
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, zIndex: z, isMinimized: false } : w)));
  }, []);

  const closeWindow = useCallback((id: string) => {
    setWindows((prev) => {
      const next = prev.filter((w) => w.id !== id);
      if (activeWindowId === id) {
        const top = [...next].sort((a, b) => b.zIndex - a.zIndex)[0];
        setActiveWindowId(top?.id || null);
      }
      return next;
    });
  }, [activeWindowId]);

  const minimizeWindow = useCallback((id: string) => {
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, isMinimized: true } : w)));
    setActiveWindowId((curr) => (curr === id ? null : curr));
  }, []);

  const maximizeWindow = useCallback((id: string) => {
    setWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, isMaximized: !w.isMaximized } : w))
    );
  }, []);

  const moveWindow = useCallback((id: string, x: number, y: number) => {
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, x, y } : w)));
  }, []);

  const resizeWindow = useCallback((id: string, width: number, height: number) => {
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, width, height } : w)));
  }, []);

  const handleTaskbarWindowClick = useCallback((id: string) => {
    const target = windows.find((w) => w.id === id);
    if (!target) return;
    if (target.isMinimized || activeWindowId !== id) {
      focusWindow(id);
    } else {
      minimizeWindow(id);
    }
  }, [activeWindowId, focusWindow, minimizeWindow, windows]);

  // VFS Operations (strictly isolated in browser state / localStorage)
  const createFolder = useCallback((parentId: string, name: string) => {
    const ts = new Date().toISOString();
    const id = makeId('dir');
    const folder: VfsNode = {
      id,
      name,
      kind: 'folder',
      parentId,
      size: 0,
      createdAt: ts,
      updatedAt: ts,
    };
    setOsState((prev) => ({
      ...prev,
      nodes: [...prev.nodes, folder],
      iconPositions:
        parentId === 'dir-desktop'
          ? { ...prev.iconPositions, [id]: findFreeDesktopPos(prev.nodes, prev.iconPositions) }
          : prev.iconPositions,
    }));
  }, []);

  const createFile = useCallback(
    (parentId: string, name: string, content = '', mimeType?: VfsNode['mimeType']) => {
      const ts = new Date().toISOString();
      const id = makeId('file');
      const file: VfsNode = {
        id,
        name,
        kind: 'file',
        parentId,
        mimeType: mimeType || inferMimeFromName(name, 'text/plain'),
        content,
        size: content.length,
        createdAt: ts,
        updatedAt: ts,
      };
      setOsState((prev) => ({
        ...prev,
        nodes: [...prev.nodes, file],
        iconPositions:
          parentId === 'dir-desktop'
            ? { ...prev.iconPositions, [id]: findFreeDesktopPos(prev.nodes, prev.iconPositions) }
            : prev.iconPositions,
      }));
      return id;
    },
    []
  );

  const saveNotepadFile = useCallback(
    (fileId: string | null, name: string, content: string): string => {
      const ts = new Date().toISOString();
      if (fileId) {
        setOsState((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === fileId ? { ...n, name, content, size: content.length, updatedAt: ts } : n
          ),
        }));
        return fileId;
      }
      const newId = makeId('file');
      const node: VfsNode = {
        id: newId,
        name,
        kind: 'file',
        parentId: 'dir-docs',
        mimeType: 'text/plain',
        content,
        size: content.length,
        createdAt: ts,
        updatedAt: ts,
      };
      setOsState((prev) => ({ ...prev, nodes: [...prev.nodes, node] }));
      return newId;
    },
    []
  );

  const savePaintImage = useCallback((name: string, dataUrl: string) => {
    createFile('dir-pics', name, dataUrl, 'image/png');
    playDingSound();
  }, [createFile]);

  const logEvent = useCallback(
    (source: string, level: SystemEventEntry['level'], message: string) => {
      const entry: SystemEventEntry = {
        id: makeId('evt'),
        time: new Date().toISOString(),
        level,
        source,
        message,
      };
      setOsState((prev) => ({
        ...prev,
        eventLogs: [entry, ...(prev.eventLogs || [])].slice(0, 100),
      }));
    },
    []
  );

  const registerProcess = useCallback((exeName: string, memKb = 12800) => {
    const pid = 1200 + Math.floor(Math.random() * 8300);
    setProcesses((prev) => [
      {
        pid,
        name: exeName.replace(/\.(exe|bat|cmd)$/i, ''),
        exeName,
        memKb,
        cpu: 1 + Math.floor(Math.random() * 6),
        status: 'Exécution Isolée',
        startedAt: new Date().toISOString(),
      },
      ...prev.slice(0, 30),
    ]);
  }, []);

  const killProcess = useCallback(
    (pid: number) => {
      setProcesses((prev) => {
        const target = prev.find((p) => p.pid === pid);
        if (target) {
          logEvent('TaskMgr', 'warning', `Processus isolé arrêté : ${target.exeName} (PID ${pid}).`);
        }
        return prev.filter((p) => p.pid !== pid);
      });
      playClickSound();
    },
    [logEvent]
  );

  const moveNode = useCallback(
    (nodeId: string, targetFolderId: string) => {
      if (!targetFolderId || nodeId === targetFolderId) return;
      setOsState((prev) => {
        const node = prev.nodes.find((n) => n.id === nodeId);
        const target = prev.nodes.find((n) => n.id === targetFolderId && n.kind === 'folder' && !n.trashed);
        if (!node || !target || node.isSystem || node.parentId === targetFolderId) return prev;
        if (node.kind === 'folder' && isDescendant(prev.nodes, nodeId, targetFolderId)) return prev;
        playClickSound();
        const entry: SystemEventEntry = {
          id: makeId('evt'),
          time: new Date().toISOString(),
          level: 'info',
          source: 'Explorateur',
          message: `Déplacé « ${node.name} » vers « ${target.name} ».`,
        };
        return {
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === nodeId ? { ...n, parentId: targetFolderId, updatedAt: new Date().toISOString() } : n
          ),
          eventLogs: [entry, ...(prev.eventLogs || [])].slice(0, 100),
        };
      });
    },
    []
  );

  const copyNode = useCallback((nodeId: string, targetFolderId: string) => {
    setOsState((prev) => {
      const node = prev.nodes.find((n) => n.id === nodeId);
      const target = prev.nodes.find((n) => n.id === targetFolderId && n.kind === 'folder' && !n.trashed);
      if (!node || !target) return prev;
      const ts = new Date().toISOString();
      const baseName = node.parentId === targetFolderId ? `${node.name} - Copie` : node.name;
      const cloned: VfsNode = {
        ...node,
        id: makeId(node.kind === 'folder' ? 'dir' : 'file'),
        name: baseName,
        parentId: targetFolderId,
        isSystem: false,
        createdAt: ts,
        updatedAt: ts,
      };
      playClickSound();
      const entry: SystemEventEntry = {
        id: makeId('evt'),
        time: ts,
        level: 'info',
        source: 'Explorateur',
        message: `Copié « ${node.name} » vers « ${target.name} ».`,
      };
      return {
        ...prev,
        nodes: [...prev.nodes, cloned],
        eventLogs: [entry, ...(prev.eventLogs || [])].slice(0, 100),
      };
    });
  }, []);

  const updateRegistry = useCallback((next: Record<string, RegistryValue[]>) => {
    setOsState((prev) => ({ ...prev, registry: next }));
  }, []);

  const toggleService = useCallback(
    (serviceId: string, action: 'start' | 'stop' | 'restart') => {
      setOsState((prev) => {
        const nextStatus = action === 'stop' ? 'stopped' : 'running';
        const svc = (prev.services || []).find((s) => s.id === serviceId);
        if (!svc) return prev;
        let nextSettings = prev.settings;
        if (serviceId === 'AudioSrv') nextSettings = { ...nextSettings, soundEnabled: action !== 'stop' };
        if (serviceId === 'WinDefend') nextSettings = { ...nextSettings, defenderEnabled: action !== 'stop' };
        if (serviceId === 'MpsSvc') nextSettings = { ...nextSettings, firewallEnabled: action !== 'stop' };
        const actionLabel =
          action === 'start' ? 'démarré' : action === 'stop' ? 'arrêté' : 'redémarré';
        const entry: SystemEventEntry = {
          id: makeId('evt'),
          time: new Date().toISOString(),
          level: action === 'stop' ? 'warning' : 'info',
          source: 'Services',
          message: `${svc.displayName} (${serviceId}) ${actionLabel}.`,
        };
        return {
          ...prev,
          settings: nextSettings,
          services: (prev.services || []).map((s) =>
            s.id === serviceId ? { ...s, status: nextStatus } : s
          ),
          eventLogs: [entry, ...(prev.eventLogs || [])].slice(0, 100),
        };
      });
      if (action === 'stop') playClickSound();
      else playDingSound();
    },
    []
  );

  const renameNode = useCallback((id: string, newName: string) => {
    const clean = newName.trim();
    if (!clean) return;
    setOsState((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        if (n.id !== id) return n;
        const nextMime = n.kind === 'file' ? inferMimeFromName(clean, n.mimeType) : n.mimeType;
        const isExecExt = /\.(exe|bat|cmd|msi|com|scr)$/i.test(clean);
        const nextExeMeta =
          n.kind === 'file'
            ? isExecExt
              ? buildRenamedExeMeta(clean, n.size, n.content, n.exeMeta)
              : undefined
            : n.exeMeta;
        return {
          ...n,
          name: clean,
          mimeType: nextMime,
          exeMeta: nextExeMeta,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  }, []);

  const trashNode = useCallback((id: string) => {
    playRecycleSound();
    setOsState((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) =>
        n.id === id && !n.isSystem ? { ...n, trashed: true, originalParentId: n.parentId } : n
      ),
    }));
  }, []);

  const restoreNode = useCallback((id: string) => {
    setOsState((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) =>
        n.id === id ? { ...n, trashed: false, parentId: n.originalParentId || 'dir-docs' } : n
      ),
    }));
  }, []);

  const deleteForever = useCallback((id: string) => {
    void idbDeleteBlob(id);
    setOsState((prev) => ({
      ...prev,
      nodes: prev.nodes.filter((n) => n.id !== id),
    }));
  }, []);

  const emptyTrash = useCallback(() => {
    playRecycleSound();
    setOsState((prev) => {
      prev.nodes.filter((n) => n.trashed).forEach((n) => void idbDeleteBlob(n.id));
      return {
        ...prev,
        nodes: prev.nodes.filter((n) => !n.trashed),
      };
    });
  }, []);

  const installPkg = useCallback((pkg: InstallablePackage) => {
    playDingSound();
    const ts = new Date().toISOString();
    const exeSlug = pkg.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'app';
    void writeVmAppToHostFolder(
      pkg.name,
      `${exeSlug}.exe`,
      `Lanceur virtuel XP : ${pkg.name} v${pkg.version}\nDossier : ${pkg.installPath}\n`,
      {
        id: pkg.id,
        name: pkg.name,
        version: pkg.version,
        publisher: pkg.publisher,
        category: pkg.category,
        installPath: pkg.installPath,
        installedAt: ts,
      }
    );
    setOsState((prev) => {
      if (prev.installedPkgIds.includes(pkg.id)) return prev;
      const progFolder: VfsNode = {
        id: `prog-${pkg.id}`,
        name: pkg.name,
        kind: 'folder',
        parentId: 'dir-prog',
        size: pkg.sizeKb * 1024,
        createdAt: ts,
        updatedAt: ts,
        isSystem: false,
      };
      const progExe: VfsNode = {
        id: `prog-exe-${pkg.id}`,
        name: `${exeSlug}.exe`,
        kind: 'file',
        parentId: `prog-${pkg.id}`,
        mimeType: 'application/x-msdownload',
        size: pkg.sizeKb * 1024,
        createdAt: ts,
        updatedAt: ts,
        isSystem: false,
        exeMeta: {
          originalName: `${exeSlug}.exe`,
          byteSize: pkg.sizeKb * 1024,
          sha256: `xp-package-${pkg.id}-verifie`,
          hasMzHeader: false,
          architecture: 'Exécutable simulé',
          subsystem: 'Paquet virtuel XP vérifié',
          matchedAppId: pkg.appId,
          matchedPayload: pkg.payload,
          matchedLabel: pkg.name,
          hexPreview: `Lanceur vérifié Bureau Virtuel XP : ${pkg.name} v${pkg.version}\nDossier : ${pkg.installPath}`,
          importedAt: ts,
        },
      };
      const shortcut: VfsNode = {
        id: `desk-${pkg.id}`,
        name: pkg.name,
        kind: 'shortcut',
        parentId: 'dir-desktop',
        mimeType: 'shortcut',
        size: 1024,
        createdAt: ts,
        updatedAt: ts,
        shortcutTarget: { appId: pkg.appId, label: pkg.name, payload: pkg.payload },
      };
      const existingIds = new Set(prev.nodes.map((n) => n.id));
      const extras = [progFolder, progExe, shortcut].filter((n) => !existingIds.has(n.id));
      const nextPositions = !existingIds.has(shortcut.id)
        ? { ...prev.iconPositions, [shortcut.id]: findFreeDesktopPos(prev.nodes, prev.iconPositions) }
        : prev.iconPositions;
      return {
        ...prev,
        installedPkgIds: [...prev.installedPkgIds, pkg.id],
        nodes: [...prev.nodes, ...extras],
        iconPositions: nextPositions,
      };
    });
  }, []);

  const uninstallPkg = useCallback((pkg: InstallablePackage) => {
    playRecycleSound();
    void removeVmAppFromHostFolder(pkg.name);
    setOsState((prev) => ({
      ...prev,
      installedPkgIds: prev.installedPkgIds.filter((id) => id !== pkg.id),
      nodes: prev.nodes.filter(
        (n) =>
          n.id !== `prog-${pkg.id}` &&
          n.id !== `prog-exe-${pkg.id}` &&
          n.id !== `desk-${pkg.id}`
      ),
    }));
  }, []);

  const updateSettings = useCallback((patch: Partial<OsSettings>) => {
    setOsState((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  }, []);

  const updateHighScore = useCallback((patch: Partial<VirtualOsState['highScores']>) => {
    setOsState((prev) => ({ ...prev, highScores: { ...prev.highScores, ...patch } }));
  }, []);

  const resetVm = useCallback(() => {
    void idbClearAllBlobs();
    const fresh = createInitialOsState();
    setOsState(fresh);
    setWindows([]);
    setActiveWindowId(null);
    playDingSound();
  }, []);

  const exportBackup = useCallback(() => {
    const blob = new Blob([JSON.stringify(osState, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sauvegarde-bureau-virtuel-xp.json';
    a.click();
  }, [osState]);

  const importExeNode = useCallback(
    (meta: ExeMetadata, content?: string, rawFile?: File) => {
      const ts = new Date().toISOString();
      const id = makeId('exe');
      const quotaBytes = (osState.settings.storageQuotaMb || 10240) * 1024 * 1024;
      const currentUsed = getTotalUsedBytes(osState.nodes);
      if (currentUsed + (meta.byteSize || 0) > quotaBytes) {
        showError(
          `Espace disque virtuel insuffisant sur C: pour stocker ${meta.originalName}. Augmentez le quota dans Panneau de configuration → Disque C:.`
        );
        return '';
      }
      if (rawFile) {
        void idbPutBlob(id, rawFile).catch(() => {});
        void writeVmDownloadToHostFolder(meta.originalName, rawFile);
      } else if (content) {
        void writeVmDownloadToHostFolder(meta.originalName, content);
      }
      const node: VfsNode = {
        id,
        name: meta.originalName,
        kind: 'file',
        parentId: 'dir-downloads',
        mimeType: 'application/x-msdownload',
        size: meta.byteSize,
        content,
        hasBlob: Boolean(rawFile),
        createdAt: ts,
        updatedAt: ts,
        exeMeta: meta,
      };
      setOsState((prev) => ({ ...prev, nodes: [...prev.nodes, node] }));
      playDingSound();
      return id;
    },
    [osState.nodes, osState.settings.storageQuotaMb, showError]
  );

  const downloadVirtualExe = useCallback(
    async (name: string, url: string, realBlob?: Blob): Promise<{ ok: boolean; error?: string }> => {
      const ts = new Date().toISOString();
      const id = makeId('dl');
      const safeName = (name || 'telechargement.bin').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
      const byteSize = realBlob ? realBlob.size : 1024 * 64;
      const quotaBytes = (osState.settings.storageQuotaMb || 10240) * 1024 * 1024;
      if (getTotalUsedBytes(osState.nodes) + byteSize > quotaBytes) {
        const msg = 'Espace disque virtuel insuffisant sur C:. Augmentez le quota dans Panneau de configuration.';
        showError(msg);
        return { ok: false, error: msg };
      }

      const lower = safeName.toLowerCase();
      const isExec = /\.(exe|bat|cmd|msi|com|scr)$/i.test(lower);
      const mimeType = inferMimeFromName(safeName, isExec ? 'application/x-msdownload' : 'application/octet-stream');
      let exeMeta: ExeMetadata | undefined;
      let content: string | undefined;

      if (realBlob) {
        try {
          await idbPutBlob(id, realBlob);
        } catch {
          // continue safely if IndexedDB rejects large blob
        }
        void writeVmDownloadToHostFolder(safeName, realBlob);
        if (isExec) {
          try {
            const fileObj = new File([realBlob], safeName, { type: realBlob.type || mimeType });
            exeMeta = await analyzeExeFile(fileObj);
          } catch {
            // fallback below
          }
          if (/\.(bat|cmd)$/i.test(lower) && realBlob.size <= 256 * 1024) {
            content = await realBlob.text().catch(() => '');
          }
        } else if (/\.(html|htm|txt|md|py|js|css|json|csv|xml|log|ini)$/i.test(lower) && realBlob.size <= 256 * 1024) {
          content = await realBlob.text().catch(() => '');
        }
      } else {
        void writeVmDownloadToHostFolder(safeName, `Source : ${url}\nFichier enregistré en quarantaine VM.`);
      }

      if (isExec && !exeMeta) {
        const matched = matchVirtualApp(safeName);
        exeMeta = {
          originalName: safeName,
          byteSize,
          sha256: 'téléchargé-proxy-googxp',
          hasMzHeader: false,
          architecture: /\.(bat|cmd)$/i.test(lower) ? 'Script Batch' : 'Exécutable simulé',
          subsystem: `Téléchargé depuis ${url}`,
          matchedAppId: matched.appId,
          matchedPayload: matched.payload,
          matchedLabel: matched.label,
          hexPreview: `Source sécurisée (proxy anonyme) : ${url}\nEnregistré dans C:\\Téléchargements\\${safeName}`,
          importedAt: ts,
        };
      }

      const node: VfsNode = {
        id,
        name: safeName,
        kind: 'file',
        parentId: 'dir-downloads',
        mimeType,
        content,
        hasBlob: Boolean(realBlob),
        size: byteSize,
        createdAt: ts,
        updatedAt: ts,
        exeMeta,
      };
      setOsState((prev) => {
        const hasDownloads = prev.nodes.some((n) => n.id === 'dir-downloads');
        const nextNodes = hasDownloads
          ? prev.nodes.map((n) =>
              n.id === 'dir-downloads'
                ? { ...n, parentId: 'root-c', trashed: false, quarantined: false, isHidden: false }
                : n
            )
          : [
              ...prev.nodes,
              {
                id: 'dir-downloads',
                name: 'Téléchargements',
                kind: 'folder' as const,
                parentId: 'root-c',
                size: 0,
                createdAt: ts,
                updatedAt: ts,
                isSystem: true,
              },
            ];
        return { ...prev, nodes: [...nextNodes, node] };
      });
      logEvent('GoogXP', 'info', `Téléchargé dans C:\\Téléchargements\\ : ${safeName}`);
      playDingSound();
      return { ok: true };
    },
    [logEvent, osState.nodes, osState.settings.storageQuotaMb, showError]
  );

  const publishCustomApp = useCallback(
    async (payload: PublishCustomAppPayload): Promise<CustomAppRecord | null> => {
      const ts = new Date().toISOString();
      const appId = payload.id || makeId('capp');
      const slug = payload.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'appli_xp';
      const totalBytes = payload.files.reduce((acc, f) => acc + (f.size || 0), 0);
      const quotaBytes = (osState.settings.storageQuotaMb || 10240) * 1024 * 1024;
      if (getTotalUsedBytes(osState.nodes) + totalBytes > quotaBytes) {
        showError('Espace disque virtuel insuffisant sur C: pour publier cette application.');
        return null;
      }

      const folderId = `capp-dir-${appId}`;
      const launcherNodeId = `capp-exe-${appId}`;
      const shortcutNodeId = `capp-desk-${appId}`;

      const subFoldersMap = new Map<string, VfsNode>();
      const newFileNodes: VfsNode[] = [];
      const appFiles: CustomAppFile[] = [];

      const ensureSubFolder = (parts: string[]): string => {
        if (parts.length === 0) return folderId;
        let currParent = folderId;
        let runningKey = '';
        for (const seg of parts) {
          runningKey = runningKey ? `${runningKey}/${seg}` : seg;
          const existing = subFoldersMap.get(runningKey);
          if (existing) {
            currParent = existing.id;
          } else {
            const subId = `capp-sub-${appId}-${runningKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
            const dirNode: VfsNode = {
              id: subId,
              name: seg,
              kind: 'folder',
              parentId: currParent,
              size: 0,
              createdAt: ts,
              updatedAt: ts,
              isSystem: true,
            };
            subFoldersMap.set(runningKey, dirNode);
            currParent = subId;
          }
        }
        return currParent;
      };

      for (const f of payload.files) {
        const cleanPath = f.path.replace(/\\/g, '/').replace(/^\/+/, '');
        const segs = cleanPath.split('/').filter(Boolean);
        const fileName = segs.pop() || f.name;
        const parentId = ensureSubFolder(segs);
        const fileNodeId = `capp-file-${appId}-${makeId('f')}`;
        const blobToSave =
          f.blob || (f.textContent !== undefined ? new Blob([f.textContent], { type: f.mimeType || 'text/plain' }) : null);
        if (blobToSave) {
          try {
            await idbPutBlob(fileNodeId, blobToSave);
          } catch {
            // keep going cleanly
          }
        }
        const safeText = f.isText && f.textContent !== undefined && f.textContent.length <= 64 * 1024 ? f.textContent : undefined;
        newFileNodes.push({
          id: fileNodeId,
          name: fileName,
          kind: 'file',
          parentId,
          mimeType: inferMimeFromName(fileName, 'text/plain'),
          content: safeText,
          hasBlob: Boolean(blobToSave),
          size: f.size,
          createdAt: ts,
          updatedAt: ts,
          isSystem: true,
        });
        appFiles.push({
          path: cleanPath,
          name: fileName,
          mimeType: f.mimeType,
          size: f.size,
          isText: f.isText,
          nodeId: fileNodeId,
        });

        // Mirror every file into the user's linked real PC folder when mounted
        if (blobToSave) {
          void writeVmAppSubfileToHostFolder(payload.name, cleanPath, blobToSave);
        }
      }

      const appRecord: CustomAppRecord = {
        id: appId,
        name: payload.name,
        slug,
        description: payload.description,
        iconType: payload.iconType,
        customIconDataUrl: payload.customIconDataUrl,
        entryFilePath: payload.entryFilePath,
        folderId,
        launcherNodeId,
        shortcutNodeId,
        files: appFiles,
        version: payload.version || '1.0',
        publisher: payload.publisher || osState.settings.username || 'VS Code XP',
        category: payload.category || 'Utilitaire',
        locked: true,
        pointerLock: Boolean(payload.pointerLock),
        storeAppId: payload.storeAppId,
        createdAt: ts,
        updatedAt: ts,
      };

      void writeVmAppToHostFolder(
        payload.name,
        `${slug}.exe`,
        `Lanceur VS Code XP : ${payload.name}\nPoint d'entrée : ${payload.entryFilePath}\n`,
        {
          id: appId,
          name: payload.name,
          version: '1.0',
          publisher: 'VS Code XP',
          category: 'Utilitaire',
          installPath: `C:\\Program Files\\${payload.name}`,
          installedAt: ts,
        }
      );

      setOsState((prev) => {
        const oldApp = (prev.customApps || []).find((a) => a.id === appId);
        // Remove previous nodes if republishing/updating
        const oldIds = new Set<string>();
        if (oldApp) {
          oldIds.add(oldApp.folderId);
          oldIds.add(oldApp.launcherNodeId);
          oldApp.files.forEach((f) => {
            oldIds.add(f.nodeId);
            void idbDeleteBlob(f.nodeId);
          });
        }
        const cleanedNodes = prev.nodes.filter(
          (n) => !oldIds.has(n.id) && !n.id.startsWith(`capp-sub-${appId}-`)
        );

        const appFolder: VfsNode = {
          id: folderId,
          name: payload.name,
          kind: 'folder',
          parentId: 'dir-prog',
          size: totalBytes,
          createdAt: oldApp?.createdAt || ts,
          updatedAt: ts,
          isSystem: true,
        };
        const launcherExe: VfsNode = {
          id: launcherNodeId,
          name: `${slug}.exe`,
          kind: 'file',
          parentId: folderId,
          mimeType: 'application/x-msdownload',
          customAppId: appId,
          size: Math.max(2048, totalBytes),
          createdAt: oldApp?.createdAt || ts,
          updatedAt: ts,
          isSystem: true,
          exeMeta: {
            originalName: `${slug}.exe`,
            byteSize: Math.max(2048, totalBytes),
            sha256: `vscode-xp-${appId}`,
            hasMzHeader: false,
            architecture: 'Exécutable simulé',
            subsystem: 'Application VS Code XP',
            matchedAppId: 'customApp',
            matchedPayload: { customAppId: appId, customTitle: payload.name },
            matchedLabel: payload.name,
            hexPreview: `Application publiée avec VS Code XP : ${payload.name}\nEntrée : ${payload.entryFilePath}`,
            importedAt: ts,
          },
        };

        const existingShortcut = cleanedNodes.find((n) => n.id === shortcutNodeId);
        const shortcutNode: VfsNode = {
          id: shortcutNodeId,
          name: payload.name,
          kind: 'shortcut',
          parentId: 'dir-desktop',
          mimeType: 'shortcut',
          customAppId: appId,
          size: 1024,
          createdAt: oldApp?.createdAt || ts,
          updatedAt: ts,
          isSystem: false,
          shortcutTarget: {
            appId: 'customApp',
            label: payload.name,
            payload: { customAppId: appId, customTitle: payload.name },
            customIconDataUrl: payload.customIconDataUrl,
          },
        };

        const nextPositions = { ...prev.iconPositions };
        if (!existingShortcut && !nextPositions[shortcutNodeId]) {
          nextPositions[shortcutNodeId] = findFreeDesktopPos(cleanedNodes, nextPositions, shortcutNodeId);
        }

        const nextNodes = existingShortcut
          ? [
              ...cleanedNodes.map((n) => (n.id === shortcutNodeId ? shortcutNode : n)),
              appFolder,
              ...Array.from(subFoldersMap.values()),
              ...newFileNodes,
              launcherExe,
            ]
          : [
              ...cleanedNodes,
              appFolder,
              ...Array.from(subFoldersMap.values()),
              ...newFileNodes,
              launcherExe,
              shortcutNode,
            ];

        const nextApps = [
          ...(prev.customApps || []).filter((a) => a.id !== appId),
          { ...appRecord, createdAt: oldApp?.createdAt || ts },
        ];

        return {
          ...prev,
          nodes: nextNodes,
          iconPositions: nextPositions,
          customApps: nextApps,
        };
      });

      return appRecord;
    },
    [osState.nodes, osState.settings.storageQuotaMb, osState.settings.username, showError]
  );

  const deleteCustomApp = useCallback(
    (appId: string) => {
      playRecycleSound();
      setOsState((prev) => {
        const app = (prev.customApps || []).find((a) => a.id === appId);
        if (!app) return prev;
        void removeVmAppFromHostFolder(app.name);
        const dropIds = new Set<string>([app.folderId, app.launcherNodeId, app.shortcutNodeId]);
        app.files.forEach((f) => {
          dropIds.add(f.nodeId);
          void idbDeleteBlob(f.nodeId);
        });
        const nextPos = { ...prev.iconPositions };
        delete nextPos[app.shortcutNodeId];
        return {
          ...prev,
          nodes: prev.nodes.filter((n) => !dropIds.has(n.id) && !n.id.startsWith(`capp-sub-${appId}-`)),
          iconPositions: nextPos,
          customApps: (prev.customApps || []).filter((a) => a.id !== appId),
        };
      });
      setWindows((prev) => prev.filter((w) => w.payload?.customAppId !== appId));
    },
    []
  );

  const quarantineNode = useCallback((id: string, threatName: string) => {
    setOsState((prev) => ({
      ...prev,
      settings: { ...prev.settings, threatsBlocked: prev.settings.threatsBlocked + 1 },
      nodes: prev.nodes.map((n) =>
        n.id === id ? { ...n, quarantined: true, threatName, originalParentId: n.parentId } : n
      ),
    }));
  }, []);

  const restoreQuarantine = useCallback((id: string) => {
    playDingSound();
    setOsState((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) =>
        n.id === id
          ? {
              ...n,
              quarantined: false,
              threatName: undefined,
              parentId: n.originalParentId || 'dir-downloads',
            }
          : n
      ),
    }));
  }, []);

  const createTestEicar = useCallback(() => {
    const eicarStr =
      'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
    createFile('dir-downloads', 'eicar_test.txt', eicarStr, 'text/plain');
    playWarningSound();
  }, [createFile]);

  const installExeShortcut = useCallback(
    async (meta: ExeMetadata, sourceNodeId?: string, rawFile?: File | null): Promise<string | null> => {
      playDingSound();
      const ts = new Date().toISOString();
      const cleanTitle = meta.matchedLabel || meta.originalName.replace(/\.(exe|msi|bat|cmd)$/i, '');
      const safeSlug = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'app';
      const progId = `prog-custom-${safeSlug}`;
      const exeId = `prog-exe-custom-${safeSlug}`;
      const deskId = `desk-custom-${safeSlug}`;

      // Resolve exact source blob (prefer explicit rawFile, then exact sourceNodeId, then valid 64-char SHA-256)
      const validSha = meta.sha256 && /^[a-f0-9]{64}$/i.test(meta.sha256) ? meta.sha256 : null;
      const sourceNode =
        (sourceNodeId ? osState.nodes.find((n) => n.id === sourceNodeId) : undefined) ||
        (validSha
          ? osState.nodes.find((n) => n.hasBlob && n.exeMeta?.sha256 === validSha)
          : undefined);

      let blobToStore: Blob | null = rawFile || null;
      if (!blobToStore && sourceNode?.hasBlob) {
        blobToStore = await idbGetBlob(sourceNode.id);
      }

      // Physically store the app source file + manifest inside the user-linked PC folder (dedicated to VM)
      const hostRes = await writeVmAppToHostFolder(
        cleanTitle,
        meta.originalName,
        blobToStore ?? sourceNode?.content ?? null,
        {
          name: cleanTitle,
          executable: meta.originalName,
          architecture: meta.architecture,
          byteSize: meta.byteSize,
          sha256: meta.sha256,
          entryPointRva: meta.entryPointRva,
          matchedAppId: meta.matchedAppId,
          installedAt: ts,
        }
      );

      if (blobToStore) {
        void idbPutBlob(exeId, blobToStore).catch(() => {});
      }

      const enrichedMeta: ExeMetadata = hostRes?.path
        ? { ...meta, hostPath: hostRes.path }
        : meta;

      setOsState((prev) => {
        const existingIds = new Set(prev.nodes.map((n) => n.id));
        const extras: VfsNode[] = [];
        const updatedNodes = prev.nodes.map((n) =>
          n.id === exeId
            ? { ...n, name: meta.originalName, size: meta.byteSize, hasBlob: Boolean(blobToStore) || n.hasBlob, exeMeta: enrichedMeta, updatedAt: ts }
            : n
        );
        if (!existingIds.has(progId)) {
          extras.push({
            id: progId,
            name: cleanTitle,
            kind: 'folder',
            parentId: 'dir-prog',
            size: meta.byteSize,
            createdAt: ts,
            updatedAt: ts,
            isSystem: false,
          });
        }
        if (!existingIds.has(exeId)) {
          extras.push({
            id: exeId,
            name: meta.originalName,
            kind: 'file',
            parentId: progId,
            mimeType: 'application/x-msdownload',
            size: meta.byteSize,
            hasBlob: Boolean(blobToStore),
            createdAt: ts,
            updatedAt: ts,
            isSystem: false,
            exeMeta: enrichedMeta,
          });
        }
        if (!existingIds.has(deskId)) {
          extras.push({
            id: deskId,
            name: cleanTitle,
            kind: 'shortcut',
            parentId: 'dir-desktop',
            mimeType: 'shortcut',
            size: 1024,
            createdAt: ts,
            updatedAt: ts,
            shortcutTarget: meta.matchedAppId
              ? {
                  appId: meta.matchedAppId,
                  label: cleanTitle,
                  payload: { ...(meta.matchedPayload || {}), customTitle: cleanTitle },
                }
              : { appId: 'exeRunner', label: cleanTitle, payload: { exeFileId: exeId } },
          });
        }
        const nextPositions = !existingIds.has(deskId)
          ? { ...prev.iconPositions, [deskId]: findFreeDesktopPos(prev.nodes, prev.iconPositions) }
          : prev.iconPositions;
        return { ...prev, nodes: [...updatedNodes, ...extras], iconPositions: nextPositions };
      });

      return hostRes?.path || null;
    },
    [osState.nodes]
  );

  const importRealFiles = useCallback(
    async (parentId: string, files: FileList | File[]) => {
      const list = Array.from(files);
      if (!list.length) return;

      const quotaBytes = (osState.settings.storageQuotaMb || 10240) * 1024 * 1024;
      const currentUsed = getTotalUsedBytes(osState.nodes);
      const batchBytes = list.reduce((sum, f) => sum + (f.size || 0), 0);
      if (currentUsed + batchBytes > quotaBytes) {
        showError(
          `Espace disque virtuel insuffisant sur C: (quota configuré : ${
            osState.settings.storageQuotaMb >= 1024
              ? `${(osState.settings.storageQuotaMb / 1024).toFixed(1)} Go`
              : `${osState.settings.storageQuotaMb} Mo`
          }). Augmentez-le dans Panneau de configuration → Disque C:.`
        );
        return;
      }

      const ts = new Date().toISOString();
      const folderCache = new Map<string, string>();
      const newNodes: VfsNode[] = [];
      let blockedCount = 0;

      const ensureFolderPath = (baseParentId: string, relParts: string[]): string => {
        let curParent = baseParentId;
        let pathKey = baseParentId;
        for (const seg of relParts) {
          pathKey = `${pathKey}/${seg.toLowerCase()}`;
          const cached = folderCache.get(pathKey);
          if (cached) {
            curParent = cached;
            continue;
          }
          const existing = [...osState.nodes, ...newNodes].find(
            (n) =>
              n.kind === 'folder' &&
              !n.trashed &&
              n.parentId === curParent &&
              n.name.toLowerCase() === seg.toLowerCase()
          );
          if (existing) {
            folderCache.set(pathKey, existing.id);
            curParent = existing.id;
            continue;
          }
          const dirId = makeId('dir');
          newNodes.push({
            id: dirId,
            name: seg,
            kind: 'folder',
            parentId: curParent,
            size: 0,
            createdAt: ts,
            updatedAt: ts,
          });
          folderCache.set(pathKey, dirId);
          curParent = dirId;
        }
        return curParent;
      };

      const TEXT_EXT_RE = /\.(txt|md|json|csv|xml|html|htm|css|js|ts|tsx|jsx|py|bat|cmd|ini|log|cfg|yml|yaml|sql|sh|c|cpp|h|java|php)$/i;
      const EXE_EXT_RE = /\.(exe|msi|com|bat|cmd|scr)$/i;
      const DOUBLE_EXT_RE = /\.(pdf|jpg|png|txt|doc|mp3|zip)\.(exe|bat|scr|vbs|cmd|com)$/i;

      for (const file of list) {
        const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
        const parts = rel.split('/').filter(Boolean);
        const targetParentId =
          parts.length > 1 ? ensureFolderPath(parentId, parts.slice(0, -1)) : parentId;

        const fileId = makeId('file');
        try {
          await idbPutBlob(fileId, file);
        } catch {
          // Continue cleanly if IndexedDB rejects a huge blob in constrained environments
        }
        void writeVmDownloadToHostFolder(file.name, file);

        const lowerName = file.name.toLowerCase();
        let mimeType: VfsNode['mimeType'] = 'application/octet-stream';
        let content: string | undefined;
        let exeMeta: ExeMetadata | undefined;

        if (file.type === 'image/png' || lowerName.endsWith('.png')) {
          mimeType = 'image/png';
          if (file.size <= 2 * 1024 * 1024) {
            content = await fileToDataUrl(file);
          }
        } else if (
          file.type === 'image/jpeg' ||
          lowerName.endsWith('.jpg') ||
          lowerName.endsWith('.jpeg')
        ) {
          mimeType = 'image/jpeg';
          if (file.size <= 2 * 1024 * 1024) {
            content = await fileToDataUrl(file);
          }
        } else if (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a)$/i.test(lowerName)) {
          mimeType = 'audio/mpeg';
        } else if (file.type.startsWith('video/') || /\.(mp4|webm|mov|avi|mkv)$/i.test(lowerName)) {
          mimeType = 'video/mp4';
        } else if (file.type === 'application/zip' || /\.(zip|xparch)$/i.test(lowerName)) {
          mimeType = 'application/zip';
        } else if (EXE_EXT_RE.test(lowerName)) {
          mimeType = 'application/x-msdownload';
          if (/\.(bat|cmd)$/i.test(lowerName) && file.size <= 256 * 1024) {
            content = await file.text().catch(() => '');
          }
          try {
            exeMeta = await analyzeExeFile(file);
          } catch {
            // fallback without meta
          }
        } else if (/\.(html|htm)$/i.test(lowerName)) {
          mimeType = 'text/html';
          if (file.size <= 512 * 1024) {
            content = await file.text().catch(() => '');
          }
        } else if (file.type.startsWith('text/') || TEXT_EXT_RE.test(lowerName)) {
          mimeType = 'text/plain';
          if (file.size <= 256 * 1024) {
            content = await file.text().catch(() => '');
          }
        }

        let quarantined = false;
        let threatName: string | undefined;
        if (osState.settings.defenderEnabled) {
          if (
            (content && content.toUpperCase().includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE')) ||
            lowerName.includes('eicar')
          ) {
            quarantined = true;
            threatName = 'Test:EICAR-Antivirus-Test (inoffensif)';
          } else if (DOUBLE_EXT_RE.test(lowerName)) {
            quarantined = true;
            threatName = 'Heuristique:DoubleExtension.Suspect';
          }
        }
        if (quarantined) blockedCount++;

        newNodes.push({
          id: fileId,
          name: file.name,
          kind: 'file',
          parentId: targetParentId,
          mimeType,
          content,
          hasBlob: true,
          size: file.size || 0,
          createdAt: ts,
          updatedAt: ts,
          exeMeta,
          quarantined: quarantined || undefined,
          threatName,
          originalParentId: quarantined ? targetParentId : undefined,
        });
      }

      setOsState((prev) => ({
        ...prev,
        settings:
          blockedCount > 0
            ? { ...prev.settings, threatsBlocked: prev.settings.threatsBlocked + blockedCount }
            : prev.settings,
        nodes: [...prev.nodes, ...newNodes],
      }));

      if (blockedCount > 0) {
        playDefenderAlert();
        setErrorMsg(
          `Windows Defender XP a mis ${blockedCount} fichier(s) suspect(s) en quarantaine automatiquement. Ouvrez l’antivirus pour vérifier ou restaurer.`
        );
      } else {
        playHardwareInsert();
      }
    },
    [osState.nodes, osState.settings.defenderEnabled, osState.settings.storageQuotaMb, showError]
  );

  const desktopNodes = useMemo(
    () => getChildren(osState.nodes, 'dir-desktop', false),
    [osState.nodes]
  );

  const firewallBlockedDomains = useMemo(
    () =>
      osState.settings.firewallEnabled
        ? (osState.settings.firewallRules || [])
            .filter((r) => r.action === 'block')
            .map((r) => r.domain)
        : [],
    [osState.settings.firewallEnabled, osState.settings.firewallRules]
  );

  const usedBytes = useMemo(() => getTotalUsedBytes(osState.nodes), [osState.nodes]);

  const getDefaultIconPos = useCallback((index: number) => {
    const maxRows = Math.max(4, Math.floor((typeof window !== 'undefined' ? window.innerHeight - 80 : 620) / 96));
    const col = Math.floor(index / maxRows);
    const row = index % maxRows;
    return { x: 14 + col * 96, y: 14 + row * 94 };
  }, []);

  const getIconPos = useCallback(
    (nodeId: string, index: number) => osState.iconPositions[nodeId] || getDefaultIconPos(index),
    [getDefaultIconPos, osState.iconPositions]
  );

  const alignIconsToGrid = useCallback(() => {
    const next: Record<string, { x: number; y: number }> = {};
    desktopNodes.forEach((n, idx) => {
      next[n.id] = getDefaultIconPos(idx);
    });
    setOsState((prev) => ({ ...prev, iconPositions: next }));
    playClickSound();
  }, [desktopNodes, getDefaultIconPos]);

  const findRecycleBinId = useCallback(
    () => desktopNodes.find((n) => n.kind === 'shortcut' && n.shortcutTarget?.appId === 'recycle')?.id || null,
    [desktopNodes]
  );

  useEffect(() => {
    const isOverRecycle = (clientX: number, clientY: number, draggedId: string): string | null => {
      const binId = findRecycleBinId();
      if (!binId || binId === draggedId) return null;
      const draggedNode = osState.nodes.find((n) => n.id === draggedId);
      if (!draggedNode || draggedNode.isSystem) return null;
      const binEl = iconElsRef.current[binId];
      if (!binEl) return null;
      const r = binEl.getBoundingClientRect();
      if (clientX >= r.left - 8 && clientX <= r.right + 8 && clientY >= r.top - 8 && clientY <= r.bottom + 8) {
        return binId;
      }
      return null;
    };

    const onMove = (e: PointerEvent) => {
      const drag = iconDragRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 5) {
        drag.moved = true;
      }
      if (!drag.moved) return;
      setHoverRecycleId(isOverRecycle(e.clientX, e.clientY, drag.id));
      const maxX = Math.max(0, window.innerWidth - 92);
      const maxY = Math.max(0, window.innerHeight - 122);
      const nx = Math.max(4, Math.min(maxX, drag.origX + dx));
      const ny = Math.max(4, Math.min(maxY, drag.origY + dy));
      setOsState((prev) => ({
        ...prev,
        iconPositions: { ...prev.iconPositions, [drag.id]: { x: nx, y: ny } },
      }));
    };
    const onUp = (e: PointerEvent) => {
      const drag = iconDragRef.current;
      setHoverRecycleId(null);
      if (drag && drag.moved) {
        const hitBin = isOverRecycle(e.clientX, e.clientY, drag.id);
        if (hitBin) {
          trashNode(drag.id);
          setOsState((prev) => {
            const copy = { ...prev.iconPositions };
            delete copy[drag.id];
            return { ...prev, iconPositions: copy };
          });
          setSelectedIconId(null);
          iconDragRef.current = null;
          return;
        }
        if (osState.settings.snapToGrid) {
          setOsState((prev) => {
            const cur = prev.iconPositions[drag.id];
            if (!cur) return prev;
            const sx = Math.max(14, Math.round((cur.x - 14) / 96) * 96 + 14);
            const sy = Math.max(14, Math.round((cur.y - 14) / 94) * 94 + 14);
            // If another icon already sits on this snapped cell, pick next free slot cleanly
            const taken = Object.entries(prev.iconPositions).some(
              ([oid, p]) =>
                oid !== drag.id &&
                prev.nodes.some((n) => n.id === oid && n.parentId === 'dir-desktop' && !n.trashed) &&
                Math.abs(p.x - sx) < 55 &&
                Math.abs(p.y - sy) < 55
            );
            const target = taken
              ? findFreeDesktopPos(prev.nodes, prev.iconPositions, drag.id)
              : { x: sx, y: sy };
            return {
              ...prev,
              iconPositions: { ...prev.iconPositions, [drag.id]: target },
            };
          });
        }
      }
      iconDragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [findRecycleBinId, osState.nodes, osState.settings.snapToGrid, trashNode]);

  const recycleFull = useMemo(
    () => osState.nodes.some((n) => n.trashed),
    [osState.nodes]
  );

  const activeWallpaper = useMemo(() => {
    if (osState.settings.wallpaper === 'custom' && osState.settings.customWallpaper) {
      return {
        id: 'custom' as const,
        label: 'Fond personnalisé',
        src: osState.settings.customWallpaper,
        cssBackground: '#0b2454',
      };
    }
    return WALLPAPERS.find((w) => w.id === osState.settings.wallpaper) || WALLPAPERS[0];
  }, [osState.settings.wallpaper, osState.settings.customWallpaper]);

  const openDesktopNode = (node: VfsNode) => {
    const lower = node.name.toLowerCase();
    if (node.customAppId) {
      openApp('customApp', { customAppId: node.customAppId, customTitle: node.shortcutTarget?.label || node.name.replace(/\.exe$/i, '') });
    } else if (node.kind === 'shortcut' && node.shortcutTarget) {
      openApp(node.shortcutTarget.appId, node.shortcutTarget.payload);
    } else if (node.kind === 'folder') {
      openApp('explorer', { path: node.id });
    } else if (node.mimeType === 'image/jpeg' || node.mimeType === 'image/png') {
      openApp('viewer', { fileId: node.id });
    } else if (node.mimeType === 'audio/mpeg' || node.mimeType === 'video/mp4' || /\.(mp3|wav|ogg|flac|m4a|mp4|webm|mov)$/i.test(lower)) {
      openApp('media', { mediaFileId: node.id });
    } else if (node.mimeType === 'application/zip' || /\.(zip|xparch)$/i.test(lower)) {
      openApp('archiver', { archiveFileId: node.id });
    } else if (node.mimeType === 'application/x-xp-setup') {
      openApp('installer', { setupPkgId: node.setupPkgId });
    } else if (node.mimeType === 'application/x-msdownload' || /\.(exe|bat|cmd|msi|com|scr)$/i.test(lower)) {
      const isBatch = /\.(bat|cmd)$/i.test(lower);
      if (!isBatch && node.exeMeta?.matchedAppId) {
        const cleanTitle = node.exeMeta.matchedLabel || node.name.replace(/\.(exe|msi|com|scr)$/i, '');
        openApp(node.exeMeta.matchedAppId, {
          ...(node.exeMeta.matchedPayload || {}),
          customTitle: cleanTitle,
        });
      } else {
        openApp('exeRunner', { exeFileId: node.id });
      }
    } else if (node.mimeType === 'text/html' || /\.(html|htm)$/i.test(lower)) {
      openApp('browser', { localFileId: node.id });
    } else if (lower.endsWith('.py')) {
      openApp('python', { pyFileId: node.id });
    } else {
      openApp('notepad', { fileId: node.id });
    }
  };

  const getDesktopIcon = (node: VfsNode) => {
    const lower = node.name.toLowerCase();
    if (node.kind === 'shortcut' && node.shortcutTarget) return node.shortcutTarget.appId;
    if (node.kind === 'folder') return 'folder' as const;
    if (node.mimeType === 'image/jpeg' || node.mimeType === 'image/png') return 'image' as const;
    if (node.mimeType === 'audio/mpeg' || node.mimeType === 'video/mp4' || /\.(mp3|wav|ogg|flac|m4a|mp4|webm|mov)$/i.test(lower)) return 'media' as const;
    if (node.mimeType === 'application/zip' || /\.(zip|xparch)$/i.test(lower)) return 'archiver' as const;
    if (node.mimeType === 'application/x-xp-setup') return 'setup' as const;
    if (node.mimeType === 'application/x-msdownload' || /\.(exe|bat|cmd|msi|com|scr)$/i.test(lower)) return 'exeRunner' as const;
    if (node.mimeType === 'text/html' || /\.(html|htm)$/i.test(lower)) return 'html' as const;
    if (lower.endsWith('.py')) return 'python' as const;
    return 'text' as const;
  };

  const renderWindowBody = (w: WindowState) => {
    switch (w.appId) {
      case 'explorer':
        return (
          <ExplorerApp
            nodes={osState.nodes}
            initialPath={w.payload?.path || 'root-c'}
            showHiddenFiles={osState.settings.showHiddenFiles}
            onToggleHiddenFiles={() =>
              updateSettings({ showHiddenFiles: !osState.settings.showHiddenFiles })
            }
            onCreateFolder={createFolder}
            onCreateFile={createFile}
            onImportRealFiles={importRealFiles}
            onRenameNode={renameNode}
            onMoveNode={moveNode}
            onCopyNode={copyNode}
            onTrashNode={trashNode}
            onRestoreNode={restoreNode}
            onDeleteForever={deleteForever}
            onEmptyTrash={emptyTrash}
            onOpenApp={openApp}
          />
        );
      case 'recycle':
        return (
          <ExplorerApp
            nodes={osState.nodes}
            mode="recycle"
            showHiddenFiles={osState.settings.showHiddenFiles}
            onToggleHiddenFiles={() =>
              updateSettings({ showHiddenFiles: !osState.settings.showHiddenFiles })
            }
            onCreateFolder={createFolder}
            onCreateFile={createFile}
            onImportRealFiles={importRealFiles}
            onRenameNode={renameNode}
            onMoveNode={moveNode}
            onCopyNode={copyNode}
            onTrashNode={trashNode}
            onRestoreNode={restoreNode}
            onDeleteForever={deleteForever}
            onEmptyTrash={emptyTrash}
            onOpenApp={openApp}
          />
        );
      case 'browser':
        return (
          <BrowserApp
            initialUrl={w.payload?.url || 'accueil.xp'}
            initialLocalFileId={w.payload?.localFileId}
            nodes={osState.nodes}
            installedPkgIds={osState.installedPkgIds}
            firewallBlockedDomains={firewallBlockedDomains}
            onLogEvent={logEvent}
            onSaveStoreSetup={(pkg) => {
              const slug = pkg.name.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'App';
              const setupName = `${slug}_Setup.exe`;
              setOsState((prev) => {
                const exists = prev.nodes.some(
                  (n) => n.parentId === 'dir-downloads' && n.setupPkgId === pkg.id && !n.trashed
                );
                if (exists) return prev;
                const ts = new Date().toISOString();
                const setupNode: VfsNode = {
                  id: `file-setup-${pkg.id}`,
                  name: setupName,
                  kind: 'file',
                  parentId: 'dir-downloads',
                  mimeType: 'application/x-xp-setup',
                  setupPkgId: pkg.id,
                  size: pkg.sizeKb * 1024,
                  createdAt: ts,
                  updatedAt: ts,
                };
                return { ...prev, nodes: [...prev.nodes, setupNode] };
              });
              logEvent('GoogXP', 'info', `Installateur « ${setupName} » enregistré dans C:\\Téléchargements\\.`);
            }}
            onDownloadAndInstall={(pkg) => {
              const slug = pkg.name.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'App';
              const setupName = `${slug}_Setup.exe`;
              setOsState((prev) => {
                const exists = prev.nodes.some(
                  (n) => n.parentId === 'dir-downloads' && n.setupPkgId === pkg.id && !n.trashed
                );
                if (exists) return prev;
                const ts = new Date().toISOString();
                const setupNode: VfsNode = {
                  id: `file-setup-${pkg.id}`,
                  name: setupName,
                  kind: 'file',
                  parentId: 'dir-downloads',
                  mimeType: 'application/x-xp-setup',
                  setupPkgId: pkg.id,
                  size: pkg.sizeKb * 1024,
                  createdAt: ts,
                  updatedAt: ts,
                };
                return { ...prev, nodes: [...prev.nodes, setupNode] };
              });
              openApp('installer', { setupPkgId: pkg.id });
            }}
            onDownloadVirtualExe={downloadVirtualExe}
            onOpenApp={openApp}
          />
        );
      case 'terminal':
        return (
          <TerminalApp
            osState={osState}
            onCreateFolder={createFolder}
            onCreateFile={(pid, name, content) => createFile(pid, name, content)}
            onTrashNode={trashNode}
            onOpenApp={openApp}
            onResetVm={resetVm}
          />
        );
      case 'media':
        return (
          <MediaPlayerApp
            nodes={osState.nodes}
            initialMediaFileId={w.payload?.mediaFileId}
          />
        );
      case 'games':
        return (
          <GamesApp
            initialGame={w.payload?.game || 'minesweeper'}
            highScores={osState.highScores}
            onUpdateHighScore={updateHighScore}
          />
        );
      case 'cubecraft':
        return <CubeCraftApp />;
      case 'exeRunner':
        return (
          <ExeRunnerApp
            nodes={osState.nodes}
            initialFileId={w.payload?.exeFileId}
            username={osState.settings.username}
            computerName={osState.settings.computerName}
            onImportExeNode={importExeNode}
            onInstallExeShortcut={installExeShortcut}
            onBindExeToApp={(nodeId, appId, label, payload) => {
              setOsState((prev) => ({
                ...prev,
                nodes: prev.nodes.map((n) => {
                  if (n.id === nodeId && n.exeMeta) {
                    return {
                      ...n,
                      exeMeta: {
                        ...n.exeMeta,
                        matchedAppId: appId,
                        matchedLabel: label,
                        matchedPayload: payload,
                      },
                    };
                  }
                  if (n.kind === 'shortcut' && n.shortcutTarget?.payload?.exeFileId === nodeId) {
                    return {
                      ...n,
                      shortcutTarget: {
                        appId,
                        label,
                        payload: { ...(payload || {}), customTitle: label },
                      },
                    };
                  }
                  return n;
                }),
              }));
            }}
            onCreateFolder={createFolder}
            onCreateFile={createFile}
            onTrashNode={trashNode}
            onOpenApp={openApp}
            onLogEvent={logEvent}
            onRegisterProcess={registerProcess}
          />
        );
      case 'defender':
        return (
          <DefenderApp
            nodes={osState.nodes}
            settings={osState.settings}
            onUpdateSettings={updateSettings}
            onQuarantineNode={quarantineNode}
            onRestoreQuarantine={restoreQuarantine}
            onDeleteForever={deleteForever}
            onCreateTestEicar={createTestEicar}
            onLogEvent={logEvent}
          />
        );
      case 'taskmgr':
        return (
          <TaskManagerApp
            windows={windows}
            processes={processes}
            onFocusWindow={focusWindow}
            onCloseWindow={closeWindow}
            onKillProcess={killProcess}
          />
        );
      case 'clock':
        return <ClockApp />;
      case 'regedit':
        return (
          <RegeditApp
            registry={osState.registry || {}}
            onUpdateRegistry={updateRegistry}
            onLogEvent={logEvent}
          />
        );
      case 'services':
        return (
          <ServicesApp
            services={osState.services || []}
            onToggleService={toggleService}
          />
        );
      case 'eventvwr':
        return (
          <EventViewerApp
            logs={osState.eventLogs || []}
            onClearLogs={() => setOsState((prev) => ({ ...prev, eventLogs: [] }))}
          />
        );
      case 'defrag':
        return <DefragApp />;
      case 'devmgmt':
        return (
          <DeviceManagerApp
            computerName={osState.settings.computerName}
            storageQuotaMb={osState.settings.storageQuotaMb}
          />
        );
      case 'messenger':
        return <MessengerApp username={osState.settings.username} />;
      case 'archiver':
        return (
          <ArchiverApp
            nodes={osState.nodes}
            initialArchiveFileId={w.payload?.archiveFileId}
            onCreateFile={createFile}
            onCreateFolder={createFolder}
          />
        );
      case 'python':
        return (
          <PythonApp
            nodes={osState.nodes}
            initialFileId={w.payload?.pyFileId}
            onSaveFile={createFile}
            onLogEvent={logEvent}
          />
        );
      case 'vscode':
        return (
          <VsCodeXpApp
            customApps={osState.customApps || []}
            nodes={osState.nodes}
            editCustomAppId={w.payload?.editCustomAppId}
            onPublishApp={publishCustomApp}
            onDeleteCustomApp={deleteCustomApp}
            onOpenApp={openApp}
            onLogEvent={logEvent}
          />
        );
      case 'store':
        return (
          <StoreApp
            customApps={osState.customApps || []}
            nodes={osState.nodes}
            installedPkgIds={osState.installedPkgIds}
            initialStoreAppId={w.payload?.storeAppId}
            initialPublishCustomAppId={w.payload?.publishCustomAppId}
            onInstallStoreApp={publishCustomApp}
            onUninstallCustomApp={deleteCustomApp}
            onInstallBuiltInPkg={installPkg}
            onUninstallBuiltInPkg={uninstallPkg}
            onOpenApp={openApp}
            onLogEvent={logEvent}
          />
        );
      case 'customApp': {
        const matched = (osState.customApps || []).find((a) => a.id === w.payload?.customAppId);
        const lockEnabled = mouseLockByWin[w.id] ?? Boolean(matched?.pointerLock);
        return (
          <CustomAppWindow
            customAppId={w.payload?.customAppId}
            customApps={osState.customApps || []}
            nodes={osState.nodes}
            mouseLockEnabled={lockEnabled}
            onOpenApp={openApp}
          />
        );
      }
      case 'notepad':
        return (
          <NotepadApp
            nodes={osState.nodes}
            fileId={w.payload?.fileId}
            onSaveFile={saveNotepadFile}
          />
        );
      case 'paint':
        return <PaintApp onSaveImage={savePaintImage} />;
      case 'viewer':
        return <ImageViewerApp nodes={osState.nodes} initialFileId={w.payload?.fileId} />;
      case 'calculator':
        return <CalculatorApp />;
      case 'control':
        return (
          <ControlPanelApp
            settings={osState.settings}
            usedBytes={usedBytes}
            onUpdateSettings={updateSettings}
            onOpenScreensaver={() => updateSettings({ screensaverActive: true })}
            onOpenInstaller={() => openApp('installer')}
          />
        );
      case 'installer':
        return (
          <InstallerApp
            osState={osState}
            initialSetupPkgId={w.payload?.setupPkgId}
            onInstallPkg={installPkg}
            onUninstallPkg={uninstallPkg}
            onDeleteCustomApp={deleteCustomApp}
            onOpenApp={openApp}
            onResetVm={resetVm}
            onExportBackup={exportBackup}
          />
        );
    }
  };

  if (isPoweredOff) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-5 bg-black p-6 text-center text-white">
        <p className="font-[var(--font-xp-display)] text-2xl font-bold text-[#f2952c]">
          Vous pouvez maintenant éteindre votre ordinateur virtuel en toute sécurité.
        </p>
        <button
          type="button"
          onClick={() => {
            setIsPoweredOff(false);
            setBooting(true);
          }}
          className="xp-classic-btn inline-flex items-center gap-2 px-5 py-2 text-[13px] font-bold"
        >
          <RotateCcw className="h-4 w-4 text-[#2a8f27]" />
          <span>Redémarrer Bureau Virtuel XP</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`xp-theme-${osState.settings.theme} relative h-full w-full overflow-hidden`}
      style={{ background: activeWallpaper.cssBackground }}
      onContextMenu={(e) => {
        e.preventDefault();
        setStartMenuOpen(false);
        setDesktopIconMenu(null);
        setContextMenu({
          x: Math.min(e.clientX, window.innerWidth - 210),
          y: Math.min(e.clientY, window.innerHeight - 220),
          target: 'desktop',
        });
      }}
      onClick={() => {
        setContextMenu(null);
        setDesktopIconMenu(null);
        setSelectedIconId(null);
      }}
    >
      {/* Wallpaper Image Layer with graceful CSS fallback */}
      {activeWallpaper.src && (
        <img
          src={activeWallpaper.src}
          alt={activeWallpaper.label}
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      )}

      {/* Desktop Icons Layer: free draggable positioning on desktop, clean grid on mobile */}
      {osState.settings.showDesktopIcons && (
        <main
          className={
            isMobile
              ? 'relative z-10 grid h-[calc(100%-var(--xp-taskbar-h))] w-full grid-cols-3 content-start gap-2 overflow-y-auto p-3 sm:grid-cols-4'
              : 'relative z-10 h-[calc(100%-var(--xp-taskbar-h))] w-full overflow-hidden'
          }
        >
          {desktopNodes.map((node, index) => {
            const selected = node.id === selectedIconId;
            const iconKey = getDesktopIcon(node);
            const pos = getIconPos(node.id, index);
            return (
              <button
                key={node.id}
                ref={(el) => {
                  iconElsRef.current[node.id] = el;
                }}
                type="button"
                title={node.name}
                style={isMobile ? undefined : { left: pos.x, top: pos.y }}
                onPointerDown={(e) => {
                  if (isMobile || e.button !== 0 || renamingDesktopId === node.id) return;
                  e.stopPropagation();
                  setContextMenu(null);
                  setDesktopIconMenu(null);
                  setSelectedIconId(node.id);
                  iconDragRef.current = {
                    id: node.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pos.x,
                    origY: pos.y,
                    moved: false,
                  };
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setContextMenu(null);
                  setDesktopIconMenu(null);
                  setSelectedIconId(node.id);
                  if (isMobile && renamingDesktopId !== node.id) openDesktopNode(node);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu(null);
                  setSelectedIconId(node.id);
                  setDesktopIconMenu({
                    x: Math.min(e.clientX, window.innerWidth - 190),
                    y: Math.min(e.clientY, window.innerHeight - 160),
                    node,
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'F2' && !node.isSystem && renamingDesktopId !== node.id) {
                    e.preventDefault();
                    setRenamingDesktopId(node.id);
                    setDesktopRenameVal(node.name);
                  }
                }}
                onDoubleClick={(e) => {
                  if (renamingDesktopId === node.id) return;
                  e.stopPropagation();
                  openDesktopNode(node);
                }}
                className={`group flex flex-col items-center justify-start gap-1 rounded-[4px] border p-1.5 text-center transition-colors ${
                  isMobile ? 'w-full max-w-[92px]' : 'absolute w-[88px] cursor-grab active:cursor-grabbing'
                } ${
                  hoverRecycleId === node.id
                    ? 'scale-110 border-[#fca5a5] bg-[#dc2626]/55 ring-2 ring-[#fecaca]'
                    : selected
                      ? 'border-[#7db2f5] bg-[#1c64d4]/45'
                      : 'border-transparent hover:bg-white/15'
                }`}
              >
                <div className="pointer-events-none drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]">
                  {node.shortcutTarget?.customIconDataUrl ? (
                    <img
                      src={node.shortcutTarget.customIconDataUrl}
                      alt={node.name}
                      className="h-10 w-10 rounded-[6px] object-contain"
                    />
                  ) : (
                    <XpIcon name={iconKey} size={40} full={iconKey === 'recycle' && recycleFull} />
                  )}
                </div>
                {renamingDesktopId === node.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = desktopRenameVal.trim();
                      if (trimmed && trimmed !== node.name) renameNode(node.id, trimmed);
                      setRenamingDesktopId(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full"
                  >
                    <input
                      autoFocus
                      value={desktopRenameVal}
                      onChange={(e) => setDesktopRenameVal(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setRenamingDesktopId(null);
                        }
                      }}
                      onBlur={() => {
                        const trimmed = desktopRenameVal.trim();
                        if (trimmed && trimmed !== node.name) renameNode(node.id, trimmed);
                        setRenamingDesktopId(null);
                      }}
                      className="w-full rounded-[2px] border border-[#0054e3] bg-white px-1 py-0.5 text-center text-[11px] text-[#111827] focus:outline-none"
                    />
                  </form>
                ) : (
                  <span className="xp-icon-text pointer-events-none line-clamp-2 w-full break-words text-[11.5px] leading-tight font-medium text-white">
                    {node.name}
                  </span>
                )}
              </button>
            );
          })}
        </main>
      )}

      {/* Desktop Icon Right-Click Context Menu */}
      {desktopIconMenu && (
        <div
          style={{ left: desktopIconMenu.x, top: desktopIconMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[9250] w-[180px] rounded-[3px] border border-[#9ea1a8] bg-white py-1 text-[12px] text-[#1f2937] shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              const target = desktopIconMenu.node;
              setDesktopIconMenu(null);
              openDesktopNode(target);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-bold hover:bg-[#316ac5] hover:text-white"
          >
            Ouvrir
          </button>
          {!desktopIconMenu.node.isSystem && (
            <>
              <div className="my-1 h-px bg-[#e5e7eb]" />
              <button
                type="button"
                onClick={() => {
                  const target = desktopIconMenu.node;
                  setDesktopIconMenu(null);
                  setRenamingDesktopId(target.id);
                  setDesktopRenameVal(target.name);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white"
              >
                Renommer (F2)
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = desktopIconMenu.node;
                  setDesktopIconMenu(null);
                  trashNode(target.id);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#991b1b] hover:bg-[#316ac5] hover:text-white"
              >
                Mettre à la Corbeille
              </button>
            </>
          )}
        </div>
      )}

      {/* Active Windows Layer */}
      {windows.map((win) => {
        const matchedCustom =
          win.appId === 'customApp' && win.payload?.customAppId
            ? (osState.customApps || []).find((a) => a.id === win.payload?.customAppId)
            : undefined;
        const resolvedWin = matchedCustom
          ? {
              ...win,
              title: matchedCustom.name,
              iconDataUrl: matchedCustom.customIconDataUrl,
              iconType: matchedCustom.iconType,
            }
          : win;
        const hasMouseToggle = Boolean(
          matchedCustom && /\.html?$/i.test(matchedCustom.entryFilePath || '') && matchedCustom.pointerLock
        );
        const lockEnabled = mouseLockByWin[win.id] ?? Boolean(matchedCustom?.pointerLock);
        return (
          <WindowFrame
            key={win.id}
            win={resolvedWin}
            isActive={win.id === activeWindowId}
            isMobile={isMobile}
            theme={osState.settings.theme}
            mouseLockEnabled={hasMouseToggle ? lockEnabled : undefined}
            onToggleMouseLock={
              hasMouseToggle
                ? () => {
                    setMouseLockByWin((prev) => ({
                      ...prev,
                      [win.id]: !(prev[win.id] ?? Boolean(matchedCustom?.pointerLock)),
                    }));
                  }
                : undefined
            }
            onFocus={() => focusWindow(win.id)}
            onClose={() => closeWindow(win.id)}
            onMinimize={() => minimizeWindow(win.id)}
            onMaximize={() => maximizeWindow(win.id)}
            onMove={(x, y) => moveWindow(win.id, x, y)}
            onResize={(w, h) => resizeWindow(win.id, w, h)}
          >
            {renderWindowBody(resolvedWin)}
          </WindowFrame>
        );
      })}

      {/* Desktop Right-Click Context Menu */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[9200] w-[205px] rounded-[3px] border border-[#9ea1a8] bg-white py-1 text-[12px] text-[#1f2937] shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              playClickSound();
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Actualiser</span>
          </button>
          <div className="my-1 h-px bg-[#e5e7eb]" />
          <button
            type="button"
            onClick={() => {
              createFolder('dir-desktop', 'Nouveau dossier');
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Nouveau dossier</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const id = createFile('dir-desktop', 'Note.txt', '');
              setContextMenu(null);
              openApp('notepad', { fileId: id });
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white"
          >
            <FilePlus className="h-3.5 w-3.5" />
            <span>Nouveau document texte</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              openApp('terminal');
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white"
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>Ouvrir le terminal</span>
          </button>
          <div className="my-1 h-px bg-[#e5e7eb]" />
          <button
            type="button"
            onClick={() => {
              alignIconsToGrid();
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Aligner sur la grille</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              openApp('defender');
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Windows Defender XP</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              openApp('taskmgr');
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white"
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Gestionnaire des tâches</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              openApp('control');
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white"
          >
            <Monitor className="h-3.5 w-3.5" />
            <span>Propriétés d’affichage</span>
          </button>
        </div>
      )}

      {/* Start Menu */}
      {startMenuOpen && (
        <StartMenu
          username={osState.settings.username}
          customApps={osState.customApps || []}
          onLaunch={(appId, payload) => openApp(appId, payload)}
          onOpenRun={() => setRunDialogOpen(true)}
          onShutdownClick={() => setShowShutdownModal(true)}
          onLockScreensaver={() => updateSettings({ screensaverActive: true })}
          onClose={() => setStartMenuOpen(false)}
        />
      )}

      {/* Taskbar */}
      <Taskbar
        windows={windows.map((w) => {
          const matched =
            w.appId === 'customApp' && w.payload?.customAppId
              ? (osState.customApps || []).find((a) => a.id === w.payload?.customAppId)
              : undefined;
          return matched
            ? { ...w, title: matched.name, iconDataUrl: matched.customIconDataUrl, iconType: matched.iconType }
            : w;
        })}
        activeWindowId={activeWindowId}
        startMenuOpen={startMenuOpen}
        soundEnabled={osState.settings.soundEnabled}
        defenderEnabled={osState.settings.defenderEnabled}
        theme={osState.settings.theme}
        onToggleStartMenu={() => {
          playClickSound();
          setStartMenuOpen((o) => !o);
        }}
        onWindowClick={handleTaskbarWindowClick}
        onQuickLaunch={openApp}
        onToggleSound={() => updateSettings({ soundEnabled: !osState.settings.soundEnabled })}
        onOpenDefender={() => openApp('defender')}
      />

      {/* Run Dialog */}
      {runDialogOpen && (
        <RunDialog
          onClose={() => setRunDialogOpen(false)}
          onExecute={openApp}
          onError={showError}
        />
      )}

      {/* Classic XP Error Dialog */}
      {errorMsg && (
        <div className="fixed inset-0 z-[9600] flex items-center justify-center bg-black/25 p-4">
          <div className="xp-window-frame w-full max-w-[380px] overflow-hidden rounded-t-[6px] border-[3px] border-[#0054e3] bg-[#ece9d8] text-[12px]">
            <div
              style={{ background: 'var(--xp-title-active)' }}
              className="flex h-7 items-center px-2.5 font-bold text-white"
            >
              Information système
            </div>
            <div className="space-y-4 p-4">
              <p className="leading-snug text-[#111827]">{errorMsg}</p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="xp-classic-btn px-5 py-1 font-medium"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shutdown Dialog */}
      {showShutdownModal && (
        <div className="fixed inset-0 z-[9600] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]">
          <div className="xp-window-frame w-full max-w-[340px] overflow-hidden rounded-[4px] border border-[#0b3e96] bg-[#5a8be0] text-white">
            <div className="flex items-center justify-between bg-[#0e3f9e] px-4 py-3 text-[15px] font-bold">
              <span>Arrêter l’ordinateur</span>
            </div>
            <div className="grid grid-cols-3 gap-3 bg-gradient-to-b from-[#6ea0f0] to-[#3a6cd0] p-5 text-center text-[11.5px]">
              <button
                type="button"
                onClick={() => {
                  setShowShutdownModal(false);
                  updateSettings({ screensaverActive: true });
                }}
                className="flex flex-col items-center gap-1.5 rounded p-2 hover:bg-white/15"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded border border-white/60 bg-[#f5a623] shadow">
                  <Moon className="h-5 w-5" />
                </span>
                <span>Veille</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playShutdownChime();
                  setShowShutdownModal(false);
                  setWindows([]);
                  setIsPoweredOff(true);
                }}
                className="flex flex-col items-center gap-1.5 rounded p-2 hover:bg-white/15"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded border border-white/60 bg-[#d93d26] shadow">
                  <Power className="h-5 w-5" />
                </span>
                <span>Arrêter</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playShutdownChime();
                  setShowShutdownModal(false);
                  setWindows([]);
                  setBooting(true);
                }}
                className="flex flex-col items-center gap-1.5 rounded p-2 hover:bg-white/15"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded border border-white/60 bg-[#3da337] shadow">
                  <RotateCcw className="h-5 w-5" />
                </span>
                <span>Redémarrer</span>
              </button>
            </div>
            <div className="flex justify-end bg-[#0e3f9e] px-4 py-2">
              <button
                type="button"
                onClick={() => setShowShutdownModal(false)}
                className="xp-classic-btn px-4 py-1 text-[12px]"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Optional CRT Scanlines Overlay */}
      {osState.settings.crtEnabled && <div className="xp-crt-overlay fixed inset-0 z-[9800]" />}

      {/* Screensaver Overlay */}
      {osState.settings.screensaverActive && (
        <StarfieldScreensaver onExit={() => updateSettings({ screensaverActive: false })} />
      )}

      {/* Boot Screen */}
      {booting && <BootScreen onFinish={finishBoot} />}
    </div>
  );
}
