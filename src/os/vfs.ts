import { ASSETS, DEFAULT_SETTINGS, INSTALLABLE_PACKAGES, VFS_STORAGE_KEY } from './constants';
import { RegistryValue, ServiceEntry, SystemEventEntry, VfsNode, VirtualOsState } from './types';

function nowIso() {
  return new Date().toISOString();
}

export function createInitialRegistry(): Record<string, RegistryValue[]> {
  return {
    'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion': [
      { name: 'ProductName', type: 'REG_SZ', data: 'Bureau Virtuel XP Professionnel' },
      { name: 'CurrentVersion', type: 'REG_SZ', data: '5.1' },
      { name: 'CurrentBuildNumber', type: 'REG_SZ', data: '2600' },
      { name: 'CSDVersion', type: 'REG_SZ', data: 'Service Pack 3 (Sandbox)' },
      { name: 'SystemRoot', type: 'REG_SZ', data: 'C:\\WINDOWS' },
    ],
    'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run': [
      { name: 'WindowsDefenderXP', type: 'REG_SZ', data: 'C:\\Program Files\\Windows Defender\\defender.exe /tray' },
      { name: 'SoundMan', type: 'REG_SZ', data: 'C:\\WINDOWS\\System32\\soundman.exe' },
      { name: 'SandboxGuard', type: 'REG_SZ', data: 'C:\\WINDOWS\\System32\\sandbox.sys /isolate' },
    ],
    'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Services\\WinDefend': [
      { name: 'DisplayName', type: 'REG_SZ', data: 'Windows Defender XP Service' },
      { name: 'Start', type: 'REG_DWORD', data: '2' },
      { name: 'RealtimeProtection', type: 'REG_DWORD', data: '1' },
      { name: 'HeuristicLevel', type: 'REG_SZ', data: 'High' },
    ],
    'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess': [
      { name: 'DisplayName', type: 'REG_SZ', data: 'Pare-feu Windows / ICS' },
      { name: 'EnableFirewall', type: 'REG_DWORD', data: '1' },
      { name: 'ProxyIsolation', type: 'REG_DWORD', data: '1' },
    ],
    'HKEY_CURRENT_USER\\Control Panel\\Desktop': [
      { name: 'Wallpaper', type: 'REG_SZ', data: 'Collines d’émeraude' },
      { name: 'ScreenSaveActive', type: 'REG_DWORD', data: '0' },
      { name: 'MenuShowDelay', type: 'REG_SZ', data: '200' },
    ],
    'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced': [
      { name: 'Hidden', type: 'REG_DWORD', data: '2' },
      { name: 'HideFileExt', type: 'REG_DWORD', data: '0' },
      { name: 'SnapToGrid', type: 'REG_DWORD', data: '1' },
    ],
    'HKEY_CLASSES_ROOT\\.exe': [
      { name: '(Par défaut)', type: 'REG_SZ', data: 'exefile' },
      { name: 'SandboxHandler', type: 'REG_SZ', data: 'ExeRunnerApp (Isolé)' },
    ],
  };
}

export function createInitialServices(): ServiceEntry[] {
  return [
    {
      id: 'WinDefend',
      name: 'WinDefend',
      displayName: 'Windows Defender XP',
      description: 'Protection antivirus en temps réel, heuristique et quarantaine isolée de C:\\.',
      status: 'running',
      startup: 'Automatique',
      pid: 412,
    },
    {
      id: 'MpsSvc',
      name: 'MpsSvc',
      displayName: 'Pare-feu Windows XP',
      description: 'Filtre le trafic web sortant du navigateur GoogXP selon vos règles de domaine.',
      status: 'running',
      startup: 'Automatique',
      pid: 516,
    },
    {
      id: 'AudioSrv',
      name: 'AudioSrv',
      displayName: 'Audio Windows',
      description: 'Gère les effets sonores Windows XP et la synthèse Web Audio. Arrêter coupe le son.',
      status: 'running',
      startup: 'Automatique',
      pid: 620,
    },
    {
      id: 'EventLog',
      name: 'EventLog',
      displayName: 'Journal d’événements',
      description: 'Enregistre les événements système, sécurité et applications dans l’Observateur.',
      status: 'running',
      startup: 'Automatique',
      pid: 388,
    },
    {
      id: 'Dnscache',
      name: 'Dnscache',
      displayName: 'Client DNS isolé',
      description: 'Résout les noms de domaine côté serveur sans exposer votre IP réelle.',
      status: 'running',
      startup: 'Automatique',
      pid: 704,
    },
    {
      id: 'Themes',
      name: 'Themes',
      displayName: 'Thèmes Luna XP',
      description: 'Assure le rendu visuel Luna Bleu, Vert Olive, Argent et Classique 98.',
      status: 'running',
      startup: 'Automatique',
      pid: 812,
    },
    {
      id: 'Spooler',
      name: 'Spooler',
      displayName: 'Spouleur d’impression',
      description: 'Service d’impression virtuel (aucune imprimante physique connectée).',
      status: 'stopped',
      startup: 'Manuel',
    },
    {
      id: 'RemoteRegistry',
      name: 'RemoteRegistry',
      displayName: 'Registre à distance',
      description: 'Désactivé par sécurité afin de protéger le Registre de votre VM.',
      status: 'stopped',
      startup: 'Désactivé',
    },
  ];
}

export function createInitialEventLogs(): SystemEventEntry[] {
  const t = new Date().toLocaleTimeString('fr-FR');
  return [
    {
      id: 'evt-1',
      time: t,
      source: 'Kernel XP',
      level: 'info',
      message: 'Démarrage du noyau virtuel XP (Build 2600 SP3 Sandbox) réussi.',
    },
    {
      id: 'evt-2',
      time: t,
      source: 'WinDefend',
      level: 'info',
      message: 'Bouclier temps réel et pare-feu Windows activés.',
    },
    {
      id: 'evt-3',
      time: t,
      source: 'IndexedDB',
      level: 'info',
      message: 'Disque virtuel isolé C:\\ monté en mémoire locale.',
    },
  ];
}

export function createInitialNodes(): VfsNode[] {
  const ts = nowIso();
  const baseFolders: VfsNode[] = [
    { id: 'root-c', name: 'C:', kind: 'folder', parentId: null, size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
    { id: 'dir-desktop', name: 'Bureau', kind: 'folder', parentId: 'root-c', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
    { id: 'dir-docs', name: 'Mes documents', kind: 'folder', parentId: 'root-c', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
    { id: 'dir-pics', name: 'Mes images', kind: 'folder', parentId: 'root-c', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
    { id: 'dir-music', name: 'Ma musique', kind: 'folder', parentId: 'root-c', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
    { id: 'dir-downloads', name: 'Téléchargements', kind: 'folder', parentId: 'root-c', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
    { id: 'dir-prog', name: 'Program Files', kind: 'folder', parentId: 'root-c', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
    { id: 'dir-win', name: 'WINDOWS', kind: 'folder', parentId: 'root-c', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
    { id: 'dir-sys32', name: 'System32', kind: 'folder', parentId: 'dir-win', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
    { id: 'dir-drivers', name: 'drivers', kind: 'folder', parentId: 'dir-sys32', size: 0, createdAt: ts, updatedAt: ts, isSystem: true, isHidden: true },
    { id: 'dir-etc', name: 'etc', kind: 'folder', parentId: 'dir-drivers', size: 0, createdAt: ts, updatedAt: ts, isSystem: true, isHidden: true },
  ];

  const desktopShortcuts: VfsNode[] = [
    {
      id: 'desk-explorer',
      name: 'Poste de travail',
      kind: 'shortcut',
      parentId: 'dir-desktop',
      mimeType: 'shortcut',
      size: 1024,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      shortcutTarget: { appId: 'explorer', label: 'Poste de travail', payload: { path: 'root-c' } },
    },
    {
      id: 'desk-browser',
      name: 'GoogXP Navigateur',
      kind: 'shortcut',
      parentId: 'dir-desktop',
      mimeType: 'shortcut',
      size: 1024,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      shortcutTarget: { appId: 'browser', label: 'GoogXP Navigateur', payload: { url: 'accueil.xp' } },
    },
    {
      id: 'desk-store',
      name: 'Microsoft Store',
      kind: 'shortcut',
      parentId: 'dir-desktop',
      mimeType: 'shortcut',
      size: 1024,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      shortcutTarget: { appId: 'store', label: 'Microsoft Store' },
    },
    {
      id: 'desk-recycle',
      name: 'Corbeille',
      kind: 'shortcut',
      parentId: 'dir-desktop',
      mimeType: 'shortcut',
      size: 0,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      shortcutTarget: { appId: 'recycle', label: 'Corbeille' },
    },
  ];

  const readmeContent = `Bienvenue sur Bureau Virtuel XP Professionnel !
=============================================

NOUVEAUTÉS
- Navigateur GoogXP avec vrai rendu visuel HTML/CSS/images (scripts bloqués)
  et recherche multi-moteurs (Web, Actualités, Wikipédia).
- Explorateur avec glisser-déposer interne entre dossiers, Couper/Copier/Coller
  (Ctrl+X / Ctrl+C / Ctrl+V) et affichage des fichiers cachés système.
- Windows Defender XP Pro avec Pare-feu, Anti-rançongiciel, Analyse personnalisée,
  Liste blanche, Mises à jour des définitions et Quarantaine.
- Outils système authentiques : Éditeur du Registre (regedit), Services (services.msc),
  Observateur d'événements (eventvwr), Défragmenteur (dfrgmgr.msc) et Périphériques.
- Nouvelles apps : XP Messenger (MSN) avec Wizz, WinZip / Archiveur XP et
  lecture des vrais MP3/WAV/MP4 importés dans Windows Media Player.
`;

  const hostsContent = `# Fichier hosts de Bureau Virtuel XP (Isolé)
# Bloque localement les domaines de suivi connus
127.0.0.1       localhost
127.0.0.1       doubleclick.net
127.0.0.1       google-analytics.com
`;

  const demoBat = `@echo off
title Diagnostic Bureau Virtuel XP
echo =========================================
echo   Script Batch isole dans la Sandbox VM
echo =========================================
dir
echo.
echo Tout est isole : votre vrai PC est protege !
`;

  const sampleFiles: VfsNode[] = [
    {
      id: 'file-readme',
      name: 'Lisez-moi.txt',
      kind: 'file',
      parentId: 'dir-desktop',
      mimeType: 'text/plain',
      content: readmeContent,
      size: readmeContent.length,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'file-demo-bat',
      name: 'Diagnostic_XP.bat',
      kind: 'file',
      parentId: 'dir-docs',
      mimeType: 'application/x-msdownload',
      content: demoBat,
      size: demoBat.length,
      createdAt: ts,
      updatedAt: ts,
      exeMeta: {
        originalName: 'Diagnostic_XP.bat',
        byteSize: demoBat.length,
        sha256: 'script-batch-local-xp',
        hasMzHeader: false,
        architecture: 'Script Batch',
        subsystem: 'Interpréteur CMD isolé',
        hexPreview: demoBat,
        importedAt: ts,
      },
    },
    {
      id: 'file-journal',
      name: 'Journal_1999.txt',
      kind: 'file',
      parentId: 'dir-docs',
      mimeType: 'text/plain',
      content: `Journal d'un PC en 1999\n=======================\n12 décembre 1999 :\n- Mon disque dur fait 6,4 Go, c'est immense !\n- Le modem 56k vient de se connecter au premier essai.\n- Pensez à défragmenter C:\\ avant l'an 2000.\n`,
      size: 210,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'file-img-bliss',
      name: 'Collines_emeraude.jpg',
      kind: 'file',
      parentId: 'dir-pics',
      mimeType: 'image/jpeg',
      content: ASSETS.bliss,
      size: 245760,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'file-img-desk',
      name: 'Bureau_1999.jpg',
      kind: 'file',
      parentId: 'dir-pics',
      mimeType: 'image/jpeg',
      content: ASSETS.retroDesk,
      size: 198400,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'file-img-autumn',
      name: 'Automne_2001.jpg',
      kind: 'file',
      parentId: 'dir-pics',
      mimeType: 'image/jpeg',
      content: ASSETS.autumn,
      size: 221000,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'file-img-space',
      name: 'Nebuleuse_98.jpg',
      kind: 'file',
      parentId: 'dir-pics',
      mimeType: 'image/jpeg',
      content: ASSETS.space,
      size: 185000,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'file-setup-cubecraft',
      name: 'CubeCraft_Setup.exe',
      kind: 'file',
      parentId: 'dir-downloads',
      mimeType: 'application/x-xp-setup',
      setupPkgId: 'pkg-cubecraft',
      size: 4382720,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'file-setup-breakout',
      name: 'CasseBriques_Setup.exe',
      kind: 'file',
      parentId: 'dir-downloads',
      mimeType: 'application/x-xp-setup',
      setupPkgId: 'pkg-breakout',
      size: 655360,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'file-setup-tetris',
      name: 'Tetrablocs95_Setup.exe',
      kind: 'file',
      parentId: 'dir-downloads',
      mimeType: 'application/x-xp-setup',
      setupPkgId: 'pkg-tetris',
      size: 522240,
      createdAt: ts,
      updatedAt: ts,
    },
    // Hidden authentic Windows XP system files (shown when toggling "Fichiers cachés")
    {
      id: 'file-sys-boot',
      name: 'boot.ini',
      kind: 'file',
      parentId: 'root-c',
      mimeType: 'text/plain',
      content: '[boot loader]\ntimeout=2\ndefault=virtual-xp(sandbox)\n[operating systems]\nvirtual-xp(sandbox)="Bureau Virtuel XP Pro (Isolé)" /fastdetect /noexecute=optin',
      size: 158,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      isHidden: true,
    },
    {
      id: 'file-sys-autoexec',
      name: 'AUTOEXEC.BAT',
      kind: 'file',
      parentId: 'root-c',
      mimeType: 'text/plain',
      content: '@ECHO OFF\nPATH C:\\WINDOWS;C:\\WINDOWS\\System32\nSET SANDBOX=STRICT\n',
      size: 66,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      isHidden: true,
    },
    {
      id: 'file-sys-config',
      name: 'CONFIG.SYS',
      kind: 'file',
      parentId: 'root-c',
      mimeType: 'text/plain',
      content: 'FILES=40\nBUFFERS=20\nDEVICE=C:\\WINDOWS\\System32\\sandbox.sys\n',
      size: 60,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      isHidden: true,
    },
    {
      id: 'file-sys-winini',
      name: 'win.ini',
      kind: 'file',
      parentId: 'dir-win',
      mimeType: 'text/plain',
      content: '; Configuration Windows XP\n[windows]\nload=\nrun=\n[Desktop]\nWallpaper=Collines d’émeraude\n',
      size: 86,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      isHidden: true,
    },
    {
      id: 'file-sys-sysini',
      name: 'system.ini',
      kind: 'file',
      parentId: 'dir-win',
      mimeType: 'text/plain',
      content: '; Paramètres matériels virtuels\n[boot]\nshell=explorer.exe\n[386Enh]\nPaging=Virtual-IndexedDB\n',
      size: 98,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      isHidden: true,
    },
    {
      id: 'file-sys-kernel',
      name: 'ntoskrnl.exe',
      kind: 'file',
      parentId: 'dir-sys32',
      mimeType: 'text/plain',
      content: 'Noyau système virtuel XP Build 2600 (protégé en lecture seule).',
      size: 2146304,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      isHidden: true,
    },
    {
      id: 'file-sys-sandbox',
      name: 'sandbox.sys',
      kind: 'file',
      parentId: 'dir-sys32',
      mimeType: 'text/plain',
      content: 'Pilote de virtualisation navigateur : isolation complète de C:\\ activée.',
      size: 74,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      isHidden: true,
    },
    {
      id: 'file-sys-hosts',
      name: 'hosts',
      kind: 'file',
      parentId: 'dir-etc',
      mimeType: 'text/plain',
      content: hostsContent,
      size: hostsContent.length,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      isHidden: true,
    },
  ];

  const progFolders: VfsNode[] = INSTALLABLE_PACKAGES.filter((p) => p.defaultInstalled).map((pkg) => ({
    id: `prog-${pkg.id}`,
    name: pkg.name,
    kind: 'folder',
    parentId: 'dir-prog',
    size: pkg.sizeKb * 1024,
    createdAt: ts,
    updatedAt: ts,
    isSystem: true,
  }));

  const progLaunchers: VfsNode[] = INSTALLABLE_PACKAGES.filter((p) => p.defaultInstalled).map((pkg) => {
    const exeSlug = pkg.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'app';
    return {
      id: `prog-exe-${pkg.id}`,
      name: `${exeSlug}.exe`,
      kind: 'file',
      parentId: `prog-${pkg.id}`,
      mimeType: 'application/x-msdownload',
      size: pkg.sizeKb * 1024,
      createdAt: ts,
      updatedAt: ts,
      isSystem: true,
      exeMeta: {
        originalName: `${exeSlug}.exe`,
        byteSize: pkg.sizeKb * 1024,
        sha256: `xp-package-${pkg.id}-verifie`,
        hasMzHeader: false,
        architecture: 'Exécutable simulé',
        subsystem: 'Application intégrée XP',
        matchedAppId: pkg.appId,
        matchedPayload: pkg.payload,
        matchedLabel: pkg.name,
        hexPreview: `Application intégrée Bureau Virtuel XP : ${pkg.name} v${pkg.version}\nDossier : ${pkg.installPath}`,
        importedAt: ts,
      },
    };
  });

  return [...baseFolders, ...desktopShortcuts, ...sampleFiles, ...progFolders, ...progLaunchers];
}

export function createInitialOsState(): VirtualOsState {
  return {
    version: 3,
    nodes: createInitialNodes(),
    installedPkgIds: INSTALLABLE_PACKAGES.filter((p) => p.defaultInstalled).map((p) => p.id),
    customApps: [],
    iconPositions: {},
    settings: { ...DEFAULT_SETTINGS },
    registry: createInitialRegistry(),
    services: createInitialServices(),
    eventLogs: createInitialEventLogs(),
    highScores: {
      snake: 0,
      breakout: 0,
      tetris: 0,
      minesweeperBestSec: null,
    },
    lastSavedAt: nowIso(),
  };
}

export function loadOsState(): VirtualOsState {
  try {
    const raw = localStorage.getItem(VFS_STORAGE_KEY);
    if (!raw) return createInitialOsState();
    const parsed = JSON.parse(raw) as Partial<VirtualOsState>;
    if (!parsed || !Array.isArray(parsed.nodes) || !parsed.settings) {
      return createInitialOsState();
    }
    const existingIds = new Set(parsed.nodes.map((n) => n.id));
    const missingLaunchers: VfsNode[] = [];
    const ts = nowIso();
    for (const pkg of INSTALLABLE_PACKAGES) {
      if (existingIds.has(`prog-${pkg.id}`) && !existingIds.has(`prog-exe-${pkg.id}`)) {
        const exeSlug = pkg.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'app';
        missingLaunchers.push({
          id: `prog-exe-${pkg.id}`,
          name: `${exeSlug}.exe`,
          kind: 'file',
          parentId: `prog-${pkg.id}`,
          mimeType: 'application/x-msdownload',
          size: pkg.sizeKb * 1024,
          createdAt: ts,
          updatedAt: ts,
          isSystem: true,
          exeMeta: {
            originalName: `${exeSlug}.exe`,
            byteSize: pkg.sizeKb * 1024,
            sha256: `xp-package-${pkg.id}-verifie`,
            hasMzHeader: false,
            architecture: 'Exécutable simulé',
            subsystem: 'Application intégrée XP',
            matchedAppId: pkg.appId,
            matchedPayload: pkg.payload,
            matchedLabel: pkg.name,
            hexPreview: `Application intégrée Bureau Virtuel XP : ${pkg.name} v${pkg.version}\nDossier : ${pkg.installPath}`,
            importedAt: ts,
          },
        });
      }
    }
    const repairedNodes: VfsNode[] = parsed.nodes.map((n) => {
      if (n.id === 'dir-downloads' || n.id === 'dir-desktop' || n.id === 'dir-prog' || n.id === 'dir-docs') {
        return { ...n, parentId: 'root-c', trashed: false, quarantined: false, isHidden: false };
      }
      if (n.id === 'root-c') {
        return { ...n, parentId: null, trashed: false, quarantined: false, isHidden: false };
      }
      return n;
    });
    const coreFolders: VfsNode[] = [
      { id: 'root-c', name: 'C:', kind: 'folder', parentId: null, size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
      { id: 'dir-desktop', name: 'Bureau', kind: 'folder', parentId: 'root-c', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
      { id: 'dir-docs', name: 'Mes documents', kind: 'folder', parentId: 'root-c', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
      { id: 'dir-downloads', name: 'Téléchargements', kind: 'folder', parentId: 'root-c', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
      { id: 'dir-prog', name: 'Program Files', kind: 'folder', parentId: 'root-c', size: 0, createdAt: ts, updatedAt: ts, isSystem: true },
    ];
    for (const f of coreFolders) {
      if (!existingIds.has(f.id)) {
        repairedNodes.push(f);
        existingIds.add(f.id);
      }
    }
    if (!existingIds.has('desk-store')) {
      repairedNodes.push({
        id: 'desk-store',
        name: 'Microsoft Store',
        kind: 'shortcut',
        parentId: 'dir-desktop',
        mimeType: 'shortcut',
        size: 1024,
        createdAt: ts,
        updatedAt: ts,
        isSystem: true,
        shortcutTarget: { appId: 'store', label: 'Microsoft Store' },
      });
    }
    const mergedPkgIds = Array.isArray(parsed.installedPkgIds)
      ? Array.from(new Set([...parsed.installedPkgIds, 'pkg-store']))
      : INSTALLABLE_PACKAGES.filter((p) => p.defaultInstalled).map((p) => p.id);

    const loadedCustomApps = Array.isArray(parsed.customApps)
      ? parsed.customApps.map((a) => ({ ...a, locked: true }))
      : [];
    const sealedIds = new Set<string>();
    const sealedPrefixes: string[] = [];
    for (const ca of loadedCustomApps) {
      sealedIds.add(ca.folderId);
      sealedIds.add(ca.launcherNodeId);
      sealedPrefixes.push(`capp-sub-${ca.id}-`);
      for (const f of ca.files || []) sealedIds.add(f.nodeId);
    }
    const finalNodes = (missingLaunchers.length ? [...repairedNodes, ...missingLaunchers] : repairedNodes).map((n) =>
      sealedIds.has(n.id) || sealedPrefixes.some((p) => n.id.startsWith(p)) ? { ...n, isSystem: true } : n
    );

    return {
      version: 3,
      nodes: finalNodes,
      installedPkgIds: mergedPkgIds,
      customApps: loadedCustomApps,
      iconPositions: parsed.iconPositions && typeof parsed.iconPositions === 'object' ? parsed.iconPositions : {},
      settings: {
        ...DEFAULT_SETTINGS,
        ...parsed.settings,
        firewallRules: Array.isArray(parsed.settings.firewallRules)
          ? parsed.settings.firewallRules
          : DEFAULT_SETTINGS.firewallRules,
        exclusions: Array.isArray(parsed.settings.exclusions)
          ? parsed.settings.exclusions
          : [],
        screensaverActive: false,
      },
      registry: parsed.registry && typeof parsed.registry === 'object'
        ? parsed.registry
        : createInitialRegistry(),
      services: Array.isArray(parsed.services) && parsed.services.length > 0
        ? parsed.services
        : createInitialServices(),
      eventLogs: Array.isArray(parsed.eventLogs) && parsed.eventLogs.length > 0
        ? parsed.eventLogs
        : createInitialEventLogs(),
      highScores: {
        snake: parsed.highScores?.snake ?? 0,
        breakout: parsed.highScores?.breakout ?? 0,
        tetris: parsed.highScores?.tetris ?? 0,
        minesweeperBestSec: parsed.highScores?.minesweeperBestSec ?? null,
      },
      lastSavedAt: parsed.lastSavedAt || nowIso(),
    };
  } catch {
    return createInitialOsState();
  }
}

export function saveOsState(state: VirtualOsState) {
  try {
    localStorage.setItem(
      VFS_STORAGE_KEY,
      JSON.stringify({
        ...state,
        lastSavedAt: nowIso(),
      })
    );
  } catch {
    // Quota safely handled
  }
}

export function getNodePath(nodes: VfsNode[], nodeId: string): string {
  const parts: string[] = [];
  let current = nodes.find((n) => n.id === nodeId);
  let guard = 0;
  while (current && guard < 32) {
    parts.unshift(current.name);
    if (!current.parentId) break;
    current = nodes.find((n) => n.id === current!.parentId);
    guard++;
  }
  return parts.length ? parts.join('\\') : 'C:';
}

export function getChildren(nodes: VfsNode[], parentId: string, showHidden = false): VfsNode[] {
  return nodes
    .filter((n) => n.parentId === parentId && !n.trashed && !n.quarantined && (showHidden || !n.isHidden))
    .sort((a, b) => {
      if (a.kind === 'folder' && b.kind !== 'folder') return -1;
      if (a.kind !== 'folder' && b.kind === 'folder') return 1;
      return a.name.localeCompare(b.name, 'fr');
    });
}

export function isDescendant(nodes: VfsNode[], ancestorId: string, candidateId: string): boolean {
  let curr = nodes.find((n) => n.id === candidateId);
  let guard = 0;
  while (curr && guard < 32) {
    if (curr.id === ancestorId) return true;
    if (!curr.parentId) return false;
    curr = nodes.find((n) => n.id === curr!.parentId);
    guard++;
  }
  return false;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

export function getTotalUsedBytes(nodes: VfsNode[]): number {
  return nodes.reduce((acc, n) => acc + (n.size || 0), 0);
}

export function findNodeByPath(nodes: VfsNode[], cwdId: string, rawPath: string): VfsNode | null {
  const cleaned = rawPath.trim().replace(/\//g, '\\').replace(/^"|"$/g, '');
  if (!cleaned || cleaned === '.') return nodes.find((n) => n.id === cwdId) || null;
  if (cleaned === '\\' || cleaned.toLowerCase() === 'c:' || cleaned.toLowerCase() === 'c:\\') {
    return nodes.find((n) => n.id === 'root-c') || null;
  }

  let currentId = cleaned.toLowerCase().startsWith('c:\\') ? 'root-c' : cwdId;
  const rel = cleaned.toLowerCase().startsWith('c:\\') ? cleaned.slice(3) : cleaned;
  const segments = rel.split('\\').filter(Boolean);

  for (const seg of segments) {
    const curr = nodes.find((n) => n.id === currentId);
    if (!curr) return null;
    if (seg === '.') continue;
    if (seg === '..') {
      currentId = curr.parentId || 'root-c';
      continue;
    }
    const next = nodes.find(
      (n) =>
        n.parentId === currentId &&
        !n.trashed &&
        !n.quarantined &&
        n.name.toLowerCase() === seg.toLowerCase()
    );
    if (!next) return null;
    currentId = next.id;
  }
  return nodes.find((n) => n.id === currentId) || null;
}

export function makeId(prefix = 'node'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
