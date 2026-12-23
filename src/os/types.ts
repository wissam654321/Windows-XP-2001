export type AppId =
  | 'explorer'
  | 'browser'
  | 'terminal'
  | 'media'
  | 'games'
  | 'notepad'
  | 'paint'
  | 'installer'
  | 'control'
  | 'calculator'
  | 'viewer'
  | 'recycle'
  | 'cubecraft'
  | 'exeRunner'
  | 'defender'
  | 'taskmgr'
  | 'clock'
  | 'regedit'
  | 'services'
  | 'eventvwr'
  | 'defrag'
  | 'devmgmt'
  | 'messenger'
  | 'archiver'
  | 'python'
  | 'vscode'
  | 'store'
  | 'customApp';

export type XpThemeId = 'luna' | 'olive' | 'silver' | 'classic98';

export type WallpaperId = 'bliss' | 'autumn' | 'space' | 'teal98' | 'cobalt' | 'custom';

export interface WindowState {
  id: string;
  appId: AppId;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  zIndex: number;
  isMinimized: boolean;
  isMaximized: boolean;
  iconDataUrl?: string;
  iconType?: AppId | 'folder' | 'html' | 'setup' | 'drive' | 'computer' | 'shield' | 'matrix';
  payload?: {
    path?: string;
    fileId?: string;
    url?: string;
    game?: 'minesweeper' | 'snake' | 'breakout' | 'tetris';
    setupPkgId?: string;
    exeFileId?: string;
    archiveFileId?: string;
    mediaFileId?: string;
    localFileId?: string;
    pyFileId?: string;
    customTitle?: string;
    customAppId?: string;
    editCustomAppId?: string;
    storeAppId?: string;
    publishCustomAppId?: string;
  };
}

export type VfsNodeKind = 'folder' | 'file' | 'shortcut';

export interface ExeMetadata {
  originalName: string;
  byteSize: number;
  sha256: string;
  hasMzHeader: boolean;
  architecture: 'PE32 (32 bits)' | 'PE32+ (64 bits)' | 'PE32+ (ARM64)' | 'DOS 16 bits' | 'Script Batch' | 'Exécutable simulé' | 'Binaire inconnu';
  subsystem: string;
  entryPointRva?: string;
  compileTimestamp?: string;
  sections?: string[];
  entropy?: number;
  dlls?: string[];
  stringsPreview?: string[];
  matchedAppId?: AppId;
  matchedPayload?: WindowState['payload'];
  matchedLabel?: string;
  hostPath?: string;
  hexPreview: string;
  importedAt: string;
}

export interface VfsNode {
  id: string;
  name: string;
  kind: VfsNodeKind;
  parentId: string | null;
  mimeType?:
    | 'text/plain'
    | 'text/html'
    | 'image/jpeg'
    | 'image/png'
    | 'application/x-xp-setup'
    | 'application/x-msdownload'
    | 'application/octet-stream'
    | 'application/zip'
    | 'audio/mpeg'
    | 'video/mp4'
    | 'audio/synth'
    | 'shortcut';
  content?: string;
  hasBlob?: boolean;
  size: number;
  createdAt: string;
  updatedAt: string;
  isSystem?: boolean;
  isHidden?: boolean;
  trashed?: boolean;
  quarantined?: boolean;
  threatName?: string;
  originalParentId?: string | null;
  shortcutTarget?: {
    appId: AppId;
    label: string;
    payload?: WindowState['payload'];
    customIconDataUrl?: string;
  };
  setupPkgId?: string;
  customAppId?: string;
  exeMeta?: ExeMetadata;
}

export interface CustomAppFile {
  path: string;
  name: string;
  mimeType: string;
  size: number;
  isText: boolean;
  nodeId: string;
}

export interface CustomAppRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  iconType: AppId | 'folder' | 'html' | 'setup' | 'drive' | 'computer' | 'shield' | 'matrix';
  customIconDataUrl?: string;
  entryFilePath: string;
  folderId: string;
  launcherNodeId: string;
  shortcutNodeId: string;
  files: CustomAppFile[];
  version?: string;
  publisher?: string;
  category?: string;
  locked?: boolean;
  pointerLock?: boolean;
  storeAppId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstallablePackage {
  id: string;
  name: string;
  publisher: string;
  version: string;
  category: 'Jeu' | 'Utilitaire' | 'Multimédia' | 'Système';
  sizeKb: number;
  description: string;
  appId: AppId;
  payload?: WindowState['payload'];
  iconType: AppId | 'matrix' | 'drive';
  installPath: string;
  defaultInstalled?: boolean;
}

export interface RegistryValue {
  name: string;
  type: 'REG_SZ' | 'REG_DWORD';
  data: string;
}

export interface ServiceEntry {
  id: string;
  name: string;
  displayName: string;
  description: string;
  status: 'running' | 'stopped';
  startup: 'Automatique' | 'Manuel' | 'Désactivé';
  pid?: number;
}

export interface SystemEventEntry {
  id: string;
  time: string;
  source: string;
  level: 'info' | 'warning' | 'error';
  message: string;
}

export interface FirewallRule {
  id: string;
  label: string;
  domain: string;
  action: 'block' | 'allow';
  direction: 'Entrant' | 'Sortant';
}

export interface VirtualProcess {
  pid: number;
  name: string;
  exeName: string;
  memKb: number;
  cpu: number;
  status: 'Exécution Isolée' | 'Suspendu';
  startedAt: string;
}

export interface OsSettings {
  theme: XpThemeId;
  wallpaper: WallpaperId;
  customWallpaper?: string;
  soundEnabled: boolean;
  crtEnabled: boolean;
  username: string;
  computerName: string;
  showDesktopIcons: boolean;
  showHiddenFiles: boolean;
  screensaverActive: boolean;
  storageQuotaMb: number;
  snapToGrid: boolean;
  defenderEnabled: boolean;
  firewallEnabled: boolean;
  antiRansomwareEnabled: boolean;
  heuristicLevel: 'normal' | 'high';
  definitionsVersion: string;
  definitionsUpdatedAt: string;
  exclusions: string[];
  firewallRules: FirewallRule[];
  lastScanAt: string | null;
  threatsBlocked: number;
}

export interface VirtualOsState {
  version: number;
  nodes: VfsNode[];
  installedPkgIds: string[];
  customApps?: CustomAppRecord[];
  iconPositions: Record<string, { x: number; y: number }>;
  settings: OsSettings;
  registry: Record<string, RegistryValue[]>;
  services: ServiceEntry[];
  eventLogs: SystemEventEntry[];
  highScores: {
    snake: number;
    breakout: number;
    tetris: number;
    minesweeperBestSec: number | null;
  };
  lastSavedAt: string;
}

export interface ContextMenuState {
  x: number;
  y: number;
  target: 'desktop' | 'icon';
  nodeId?: string;
}
