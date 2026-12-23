import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Home,
  Search,
  Upload,
  FolderUp,
  FilePlus,
  Download,
  Play,
  Trash2,
  Star,
  UserCircle2,
  LogOut,
  ImagePlus,
  CheckCircle2,
  AlertTriangle,
  HardDrive,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  X,
  Lock,
  Loader2,
  MousePointerClick,
  Package,
  ChevronRight,
  Zap,
  Globe,
} from 'lucide-react';
import {
  auth,
  translateFirebaseError,
} from '../os/firebase';
import {
  compressImageToDataUrl,
  deleteStoreApp,
  downloadStoreAppFiles,
  fetchStoreApps,
  fetchStoreReviews,
  formatSpeed,
  formatStorageCompact,
  getDisplayName,
  getExtension,
  isStoreAdmin,
  publishStoreApp,
  registerStoreAccount,
  safeImageUrl,
  signInStoreAccount,
  signInStoreWithGoogle,
  signOutStoreAccount,
  STORE_CATEGORIES,
  StoreAppItem,
  StoreCategory,
  StoreProgress,
  StoreReview,
  StoreScreenshot,
  submitStoreReview,
} from '../os/storeService';
import { INSTALLABLE_PACKAGES } from '../os/constants';
import { AppId, CustomAppRecord, InstallablePackage, VfsNode, WindowState } from '../os/types';
import { loadCustomAppFileMap } from '../os/customAppBundler';
import { DraftProjectFile, PublishCustomAppPayload } from './VsCodeXpApp';
import { XpIcon } from '../components/XpIcons';
import { playDingSound, playErrorSound, playRecycleSound } from '../os/sound';

interface StoreAppProps {
  customApps: CustomAppRecord[];
  nodes: VfsNode[];
  installedPkgIds: string[];
  initialStoreAppId?: string;
  initialPublishCustomAppId?: string;
  onInstallStoreApp: (payload: PublishCustomAppPayload & { storeAppId: string }) => Promise<CustomAppRecord | null>;
  onUninstallCustomApp: (appId: string) => void;
  onInstallBuiltInPkg: (pkg: InstallablePackage) => void;
  onUninstallBuiltInPkg: (pkg: InstallablePackage) => void;
  onOpenApp: (appId: AppId, payload?: WindowState['payload']) => void;
  onLogEvent?: (source: string, level: 'info' | 'warning' | 'error', message: string) => void;
}

type StoreView =
  | { kind: 'browse'; section: 'home' | 'installed' | 'mine' | 'builtin'; category: StoreCategory | 'Toutes' }
  | { kind: 'detail'; appId: string }
  | { kind: 'publish' };

function guessEntryPath(paths: string[]): string {
  if (!paths.length) return '';
  const exact = paths.find((p) => /(^|\/)index\.html?$/i.test(p));
  if (exact) return exact;
  const anyHtml = paths.find((p) => /\.html?$/i.test(p));
  if (anyHtml) return anyHtml;
  const anyExe = paths.find((p) => /\.exe$/i.test(p));
  if (anyExe) return anyExe;
  const anyPy = paths.find((p) => /\.py$/i.test(p));
  if (anyPy) return anyPy;
  const anyBat = paths.find((p) => /\.(bat|cmd)$/i.test(p));
  if (anyBat) return anyBat;
  return paths[0];
}

function StarRow({
  value,
  count,
  size = 12,
  interactive,
  onSelect,
}: {
  value: number;
  count?: number;
  size?: number;
  interactive?: boolean;
  onSelect?: (n: number) => void;
}) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = n <= Math.round(value);
        return (
          <button
            key={n}
            type="button"
            disabled={!interactive}
            onClick={interactive ? () => onSelect?.(n) : undefined}
            className={interactive ? 'cursor-pointer transition-transform hover:scale-110' : 'cursor-default'}
            aria-label={interactive ? `${n} étoile${n > 1 ? 's' : ''}` : undefined}
          >
            <Star
              style={{ width: size, height: size }}
              className={
                filled
                  ? 'fill-[#f59e0b] text-[#b45309]'
                  : 'fill-[#e5e7eb] text-[#9ca3af]'
              }
            />
          </button>
        );
      })}
      {typeof count === 'number' && (
        <span className="ml-1 text-[10.5px] font-medium text-[#475569]">
          ({count})
        </span>
      )}
    </span>
  );
}

export function StoreApp({
  customApps,
  nodes,
  installedPkgIds,
  initialStoreAppId,
  initialPublishCustomAppId,
  onInstallStoreApp,
  onUninstallCustomApp,
  onInstallBuiltInPkg,
  onUninstallBuiltInPkg,
  onOpenApp,
  onLogEvent,
}: StoreAppProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [apps, setApps] = useState<StoreAppItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [history, setHistory] = useState<StoreView[]>([
    initialPublishCustomAppId
      ? { kind: 'publish' }
      : initialStoreAppId
      ? { kind: 'detail', appId: initialStoreAppId }
      : { kind: 'browse', section: 'home', category: 'Toutes' },
  ]);
  const [histIdx, setHistIdx] = useState(0);
  const currentView = history[histIdx] || { kind: 'browse', section: 'home', category: 'Toutes' };

  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  // Auth modal
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Active progress / toast
  const [progress, setProgress] = useState<StoreProgress | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Detail state
  const [reviews, setReviews] = useState<StoreReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [activeShotIdx, setActiveShotIdx] = useState(0);
  const [myRating, setMyRating] = useState(5);
  const [myComment, setMyComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Publish form state
  const [pubName, setPubName] = useState('');
  const [pubDesc, setPubDesc] = useState('');
  const [pubCategory, setPubCategory] = useState<StoreCategory>('Jeux');
  const [pubVersion, setPubVersion] = useState('1.0');
  const [pubSizeValue, setPubSizeValue] = useState('1');
  const [pubSizeUnit, setPubSizeUnit] = useState<'Ko' | 'Mo' | 'Go'>('Mo');
  const [pubPointerLock, setPubPointerLock] = useState(false);
  const [pubIconDataUrl, setPubIconDataUrl] = useState<string | undefined>(undefined);
  const [pubScreenshots, setPubScreenshots] = useState<StoreScreenshot[]>([]);
  const [pubFiles, setPubFiles] = useState<Array<{ file: File; path: string }>>([]);
  const [pubEntryPath, setPubEntryPath] = useState('');
  const [pubDragOver, setPubDragOver] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [importingVsCode, setImportingVsCode] = useState(false);
  const [importedFromAppName, setImportedFromAppName] = useState<string | null>(null);
  const [showVsCodePicker, setShowVsCodePicker] = useState(false);
  const autoImportedRef = useRef<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const iconInputRef = useRef<HTMLInputElement | null>(null);
  const shotInputRef = useRef<HTMLInputElement | null>(null);

  const pushToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    if (kind === 'ok') playDingSound();
    else playErrorSound();
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const navigate = useCallback((next: StoreView) => {
    setHistory((prev) => {
      const sliced = prev.slice(0, histIdx + 1);
      return [...sliced, next];
    });
    setHistIdx((i) => i + 1);
  }, [histIdx]);

  const goBack = () => setHistIdx((i) => Math.max(0, i - 1));
  const goForward = () => setHistIdx((i) => Math.min(history.length - 1, i + 1));

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return () => unsub();
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchStoreApps(60);
      setApps(list);
    } catch (err) {
      setErrorMsg(translateFirebaseError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const selectedApp = useMemo(() => {
    if (currentView.kind !== 'detail') return null;
    return apps.find((a) => a.id === currentView.appId) || null;
  }, [apps, currentView]);

  // Load reviews whenever detail app changes
  useEffect(() => {
    if (currentView.kind !== 'detail') return;
    setActiveShotIdx(0);
    let cancelled = false;
    setLoadingReviews(true);
    fetchStoreReviews(currentView.appId)
      .then((list) => {
        if (cancelled) return;
        setReviews(list);
        const mine = user ? list.find((r) => r.uid === user.uid) : null;
        if (mine) {
          setMyRating(mine.rating);
          setMyComment(mine.comment);
        } else {
          setMyRating(5);
          setMyComment('');
        }
      })
      .catch(() => {
        if (!cancelled) setReviews([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingReviews(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentView, user]);

  // Map storeAppId -> installed CustomAppRecord
  const installedByStoreId = useMemo(() => {
    const map = new Map<string, CustomAppRecord>();
    for (const ca of customApps) {
      if (ca.storeAppId) map.set(ca.storeAppId, ca);
    }
    return map;
  }, [customApps]);

  const filteredApps = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase();
    return apps.filter((a) => {
      if (currentView.kind === 'browse') {
        if (currentView.section === 'installed' && !installedByStoreId.has(a.id)) return false;
        if (currentView.section === 'mine' && (!user || a.authorUid !== user.uid)) return false;
        if (currentView.category !== 'Toutes' && a.category !== currentView.category) return false;
      }
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.authorName.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
  }, [apps, appliedSearch, currentView, installedByStoreId, user]);

  const filteredBuiltIns = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase();
    return INSTALLABLE_PACKAGES.filter((pkg) => {
      if (!q) return true;
      return (
        pkg.name.toLowerCase().includes(q) ||
        pkg.description.toLowerCase().includes(q) ||
        pkg.category.toLowerCase().includes(q)
      );
    });
  }, [appliedSearch]);

  const featuredApp = useMemo(() => {
    if (!apps.length) return null;
    return [...apps].sort((a, b) => {
      const scoreA = a.downloadsCount * 2 + (a.ratingCount ? a.ratingSum / a.ratingCount : 0) * 5;
      const scoreB = b.downloadsCount * 2 + (b.ratingCount ? b.ratingSum / b.ratingCount : 0) * 5;
      return scoreB - scoreA;
    })[0];
  }, [apps]);

  const addressBarText = useMemo(() => {
    if (currentView.kind === 'publish') return 'store://microsoft.xp/publier';
    if (currentView.kind === 'detail') {
      const found = apps.find((a) => a.id === currentView.appId);
      return `store://microsoft.xp/app/${found ? encodeURIComponent(found.name.toLowerCase().replace(/\s+/g, '-')) : currentView.appId}`;
    }
    if (currentView.section === 'installed') return 'store://microsoft.xp/mes-applications';
    if (currentView.section === 'mine') return 'store://microsoft.xp/mes-publications';
    if (currentView.section === 'builtin') return 'store://microsoft.xp/windows-xp-officiel';
    if (currentView.category !== 'Toutes') return `store://microsoft.xp/categorie/${encodeURIComponent(currentView.category.toLowerCase())}`;
    return 'store://microsoft.xp/accueil';
  }, [apps, currentView]);

  // Auth handlers
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authTab === 'register') {
        if (!authDisplayName.trim()) throw new Error('Choisissez un pseudo développeur.');
        await registerStoreAccount(authDisplayName, authEmail, authPassword);
        pushToast('ok', 'Compte Microsoft Store créé ! Vous pouvez publier et commenter.');
      } else {
        await signInStoreAccount(authEmail, authPassword);
        pushToast('ok', 'Connexion réussie au Microsoft Store.');
      }
      setShowAuthModal(false);
      setAuthPassword('');
    } catch (err) {
      setAuthError(translateFirebaseError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInStoreWithGoogle();
      pushToast('ok', 'Connecté avec Google !');
      setShowAuthModal(false);
    } catch (err) {
      setAuthError(translateFirebaseError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutStoreAccount();
      pushToast('ok', 'Déconnecté du Microsoft Store.');
    } catch (err) {
      pushToast('err', translateFirebaseError(err));
    }
  };

  // Install / Uninstall / Delete store app
  const handleInstall = async (app: StoreAppItem) => {
    if (progress) return;
    try {
      const files: DraftProjectFile[] = await downloadStoreAppFiles(app, (p) => setProgress(p));
      if (!files.length) {
        throw new Error('Cette fiche ne contient aucun fichier téléchargeable.');
      }
      setProgress({
        phase: 'install',
        done: files.length,
        total: files.length,
        bytesDone: app.actualSizeBytes,
        bytesTotal: app.actualSizeBytes,
        speedBps: 0,
        message: `Installation de ${app.name} dans C:\\Program Files\\...`,
      });
      const iconType: CustomAppRecord['iconType'] =
        app.category === 'Jeux' ? 'games' : app.category === 'Multimédia' ? 'media' : 'customApp';
      const installed = await onInstallStoreApp({
        storeAppId: app.id,
        name: app.name,
        description: app.description,
        version: app.version,
        publisher: app.authorName,
        category: app.category,
        pointerLock: app.pointerLock,
        iconType,
        customIconDataUrl: app.iconDataUrl,
        entryFilePath: app.entryFilePath || files[0].path,
        files,
      });
      setProgress(null);
      if (installed) {
        setApps((prev) =>
          prev.map((item) =>
            item.id === app.id ? { ...item, downloadsCount: item.downloadsCount + 1 } : item
          )
        );
        pushToast('ok', `${app.name} installé ! Raccourci créé sur le bureau.`);
        onLogEvent?.('Microsoft Store', 'info', `Installation réussie : ${app.name} (${app.storageLabel})`);
      }
    } catch (err) {
      setProgress(null);
      pushToast('err', translateFirebaseError(err));
    }
  };

  const handleUninstallLocal = (app: StoreAppItem) => {
    const installed = installedByStoreId.get(app.id);
    if (!installed) return;
    onUninstallCustomApp(installed.id);
    playRecycleSound();
    pushToast('ok', `${app.name} désinstallé de cet ordinateur.`);
  };

  const handleDeleteRemote = async (app: StoreAppItem) => {
    if (!user || (app.authorUid !== user.uid && !isStoreAdmin(user))) {
      pushToast('err', 'Seul le créateur de cette fiche peut la supprimer.');
      return;
    }
    try {
      await deleteStoreApp(app.id, (p) => setProgress(p));
      const local = installedByStoreId.get(app.id);
      if (local) onUninstallCustomApp(local.id);
      setApps((prev) => prev.filter((a) => a.id !== app.id));
      setProgress(null);
      pushToast('ok', `${app.name} supprimé définitivement du Microsoft Store.`);
      onLogEvent?.('Microsoft Store', 'info', `Suppression du Store : ${app.name}`);
      if (currentView.kind === 'detail' && currentView.appId === app.id) {
        navigate({ kind: 'browse', section: 'home', category: 'Toutes' });
      }
    } catch (err) {
      setProgress(null);
      pushToast('err', translateFirebaseError(err));
    }
  };

  // Review submit
  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    setSubmittingReview(true);
    try {
      const updated = await submitStoreReview(selectedApp.id, user, myRating, myComment);
      setApps((prev) =>
        prev.map((a) =>
          a.id === selectedApp.id
            ? { ...a, ratingSum: updated.ratingSum, ratingCount: updated.ratingCount }
            : a
        )
      );
      const refreshed = await fetchStoreReviews(selectedApp.id);
      setReviews(refreshed);
      pushToast('ok', 'Votre avis a été publié !');
    } catch (err) {
      pushToast('err', translateFirebaseError(err));
    } finally {
      setSubmittingReview(false);
    }
  };

  // Publish file & image import helpers
  const appendProjectFiles = useCallback((fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (!incoming.length) return;
    setPubFiles((prev) => {
      const map = new Map<string, { file: File; path: string }>();
      prev.forEach((p) => map.set(p.path, p));
      incoming.forEach((f) => {
        const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
        const cleanPath = (rel || f.name).replace(/\\/g, '/').replace(/^\/+/, '');
        map.set(cleanPath, { file: f, path: cleanPath });
      });
      const next = Array.from(map.values());
      const totalBytes = next.reduce((acc, item) => acc + item.file.size, 0);
      if (totalBytes < 1024 * 1024) {
        setPubSizeUnit('Ko');
        setPubSizeValue(String(Math.max(1, Math.round(totalBytes / 1024))));
      } else if (totalBytes < 1024 * 1024 * 1024) {
        setPubSizeUnit('Mo');
        setPubSizeValue(String(Number((totalBytes / (1024 * 1024)).toFixed(2))));
      } else {
        setPubSizeUnit('Go');
        setPubSizeValue(String(Number((totalBytes / (1024 * 1024 * 1024)).toFixed(2))));
      }
      setPubEntryPath((curr) => (curr && map.has(curr) ? curr : guessEntryPath(next.map((x) => x.path))));
      return next;
    });
  }, []);

  const handleIconPick = async (file?: File) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 128, 128, 0.82);
      setPubIconDataUrl(dataUrl);
    } catch {
      pushToast('err', 'Format d’icône non reconnu.');
    }
  };

  const handleAddScreenshots = async (files: FileList | null) => {
    if (!files || !files.length) return;
    const remaining = Math.max(0, 4 - pubScreenshots.length);
    if (remaining === 0) {
      pushToast('err', 'Maximum 4 images de présentation.');
      return;
    }
    const picked = Array.from(files).slice(0, remaining);
    const added: StoreScreenshot[] = [];
    for (const f of picked) {
      try {
        const dataUrl = await compressImageToDataUrl(f, 820, 460, 0.75);
        const baseName = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        added.push({
          id: `shot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label: baseName.slice(0, 45) || `Capture ${pubScreenshots.length + added.length + 1}`,
          dataUrl,
        });
      } catch {
        // skip unreadable image
      }
    }
    if (added.length) {
      setPubScreenshots((prev) => [...prev, ...added].slice(0, 4));
    }
  };

  const vsCodeCreatedApps = useMemo(
    () => customApps.filter((a) => !a.storeAppId),
    [customApps]
  );

  const importFromVsCodeApp = useCallback(
    async (app: CustomAppRecord) => {
      setImportingVsCode(true);
      try {
        const fileMap = await loadCustomAppFileMap(app, nodes);
        const extracted: Array<{ file: File; path: string }> = [];
        for (const [relPath, entry] of fileMap.entries()) {
          const cleanPath = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
          const fileName = cleanPath.split('/').pop() || 'fichier';
          let fileObj: File;
          if (entry.blob) {
            fileObj = new File([entry.blob], fileName, {
              type: entry.mimeType || entry.blob.type || 'application/octet-stream',
            });
          } else {
            fileObj = new File([entry.text ?? ''], fileName, {
              type: entry.mimeType || 'text/plain',
            });
          }
          extracted.push({ file: fileObj, path: cleanPath });
        }

        if (!extracted.length) {
          throw new Error('Aucun fichier trouvé dans cette application VS Code XP.');
        }

        const totalBytes = extracted.reduce((acc, item) => acc + item.file.size, 0);
        setPubFiles(extracted);
        setPubEntryPath(
          extracted.some((e) => e.path === app.entryFilePath)
            ? app.entryFilePath
            : guessEntryPath(extracted.map((e) => e.path))
        );
        setPubName(app.name);
        setPubDesc(app.description || '');
        setPubVersion(app.version || '1.0');
        setPubPointerLock(Boolean(app.pointerLock));
        if (app.customIconDataUrl) {
          setPubIconDataUrl(app.customIconDataUrl);
        }
        const matchedCat = STORE_CATEGORIES.find(
          (c) => c.toLowerCase() === (app.category || '').toLowerCase()
        );
        if (matchedCat) {
          setPubCategory(matchedCat);
        } else if (/jeu|game/i.test(app.category || '') || app.pointerLock) {
          setPubCategory('Jeux');
        }
        if (totalBytes < 1024 * 1024) {
          setPubSizeUnit('Ko');
          setPubSizeValue(String(Math.max(1, Math.round(totalBytes / 1024))));
        } else if (totalBytes < 1024 * 1024 * 1024) {
          setPubSizeUnit('Mo');
          setPubSizeValue(String(Number((totalBytes / (1024 * 1024)).toFixed(2))));
        } else {
          setPubSizeUnit('Go');
          setPubSizeValue(String(Number((totalBytes / (1024 * 1024 * 1024)).toFixed(2))));
        }
        setImportedFromAppName(app.name);
        setShowVsCodePicker(false);
        pushToast('ok', `${app.name}.exe importé depuis VS Code XP (${extracted.length} fichier(s)).`);
      } catch (err) {
        pushToast('err', err instanceof Error ? err.message : 'Impossible d’importer ce projet VS Code XP.');
      } finally {
        setImportingVsCode(false);
      }
    },
    [nodes, pushToast]
  );

  // Auto-import when launched directly from VS Code XP "Publier sur le Store" button
  useEffect(() => {
    if (!initialPublishCustomAppId || autoImportedRef.current === initialPublishCustomAppId) return;
    const found = customApps.find((a) => a.id === initialPublishCustomAppId);
    if (!found) return;
    autoImportedRef.current = initialPublishCustomAppId;
    if (currentView.kind !== 'publish') {
      navigate({ kind: 'publish' });
    }
    void importFromVsCodeApp(found);
  }, [currentView.kind, customApps, importFromVsCodeApp, initialPublishCustomAppId, navigate]);

  const handlePublishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    if (!pubName.trim()) {
      pushToast('err', 'Entrez un nom pour votre jeu ou application.');
      return;
    }
    if (!pubFiles.length) {
      pushToast('err', 'Importez au moins un fichier ou un dossier complet.');
      return;
    }
    const numVal = Math.max(0, Number(pubSizeValue.replace(',', '.')) || 0);
    const declaredSizeMb =
      pubSizeUnit === 'Ko' ? numVal / 1024 : pubSizeUnit === 'Go' ? numVal * 1024 : numVal;
    const storageLabel = `${pubSizeValue || '1'} ${pubSizeUnit}`;

    setPublishing(true);
    try {
      const created = await publishStoreApp(
        user,
        {
          name: pubName,
          description: pubDesc || 'Application publiée sur le Microsoft Store XP.',
          category: pubCategory,
          version: pubVersion || '1.0',
          storageLabel,
          declaredSizeMb,
          entryFilePath: pubEntryPath || pubFiles[0].path,
          pointerLock: pubPointerLock,
          iconDataUrl: pubIconDataUrl,
          screenshots: pubScreenshots,
          files: pubFiles.map((f) => f.file),
          filePaths: pubFiles.map((f) => f.path),
        },
        (p) => setProgress(p)
      );
      setApps((prev) => [created, ...prev]);
      setProgress(null);
      setPublishing(false);
      // Reset form cleanly
      setPubName('');
      setPubDesc('');
      setPubVersion('1.0');
      setPubIconDataUrl(undefined);
      setPubScreenshots([]);
      setPubFiles([]);
      setPubEntryPath('');
      setPubPointerLock(false);
      setImportedFromAppName(null);
      pushToast('ok', `${created.name} est publié en ligne sur le Microsoft Store !`);
      onLogEvent?.('Microsoft Store', 'info', `Publication réussie : ${created.name} (${created.fileCount} fichier(s))`);
      navigate({ kind: 'detail', appId: created.id });
    } catch (err) {
      setProgress(null);
      setPublishing(false);
      pushToast('err', translateFirebaseError(err));
    }
  };

  const totalPubBytes = useMemo(
    () => pubFiles.reduce((acc, f) => acc + f.file.size, 0),
    [pubFiles]
  );

  const renderAppCard = (app: StoreAppItem) => {
    const installed = installedByStoreId.get(app.id);
    const avg = app.ratingCount > 0 ? app.ratingSum / app.ratingCount : 0;
    const cover = safeImageUrl(app.coverDataUrl);
    const icon = safeImageUrl(app.iconDataUrl);
    return (
      <div
        key={app.id}
        className="group flex flex-col overflow-hidden rounded-[5px] border border-[#9dbbe6] bg-white shadow-[0_2px_6px_rgba(12,45,92,0.08)] transition-all hover:border-[#215dc6] hover:shadow-[0_4px_12px_rgba(33,93,198,0.18)]"
      >
        {/* Cover */}
        <button
          type="button"
          onClick={() => navigate({ kind: 'detail', appId: app.id })}
          className="relative flex h-28 w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#1d5ec4] via-[#2c7ee8] to-[#0f3c8a] text-left"
        >
          {cover ? (
            <img
              src={cover}
              alt={app.name}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex flex-col items-center gap-1.5 text-white/95">
              {icon ? (
                <img src={icon} alt="" className="h-12 w-12 rounded-[6px] border border-white/60 bg-white/15 object-contain p-1 shadow" />
              ) : (
                <XpIcon name={app.category === 'Jeux' ? 'games' : 'store'} size={42} />
              )}
              <span className="max-w-[90%] truncate text-[11px] font-bold drop-shadow">{app.name}</span>
            </div>
          )}
          <span className="absolute top-1.5 left-1.5 rounded-[2px] border border-white/60 bg-[#0b3e91]/85 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-white shadow-sm">
            {app.category}
          </span>
          <span className="absolute right-1.5 bottom-1.5 rounded-[2px] bg-black/65 px-1.5 py-0.5 text-[9.5px] font-bold text-[#e0f2fe]">
            {app.storageLabel}
          </span>
        </button>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-1.5 p-2.5">
          <div className="flex items-start gap-2">
            {icon ? (
              <img src={icon} alt="" className="h-8 w-8 shrink-0 rounded-[4px] border border-[#c7d7ef] bg-[#f8fafc] object-contain" />
            ) : (
              <div className="shrink-0">
                <XpIcon name={app.category === 'Jeux' ? 'games' : 'customApp'} size={30} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => navigate({ kind: 'detail', appId: app.id })}
                className="block w-full truncate text-left text-[12.5px] font-bold text-[#0c2d5c] hover:text-[#1d5ec4] hover:underline"
              >
                {app.name}
              </button>
              <div className="truncate text-[10.5px] text-[#64748b]">
                par {app.authorName} · v{app.version}
              </div>
            </div>
          </div>

          <p className="line-clamp-2 min-h-[30px] text-[11px] leading-snug text-[#334155]">
            {app.description || 'Aucune description fournie.'}
          </p>

          <div className="mt-auto flex items-center justify-between pt-1">
            <StarRow value={avg} count={app.ratingCount} size={11} />
            <span className="text-[10px] text-[#64748b]">
              {app.downloadsCount} inst.
            </span>
          </div>

          <div className="flex items-center gap-1.5 border-t border-[#e2e8f0] pt-2">
            {installed ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenApp('customApp', { customAppId: installed.id, customTitle: installed.name })}
                  className="flex flex-1 items-center justify-center gap-1 rounded-[3px] border border-[#20661e] bg-gradient-to-b from-[#69c964] to-[#2c8a28] px-2 py-1 text-[11px] font-bold text-white shadow-sm hover:brightness-105"
                >
                  <Play className="h-3 w-3" />
                  <span>Ouvrir</span>
                </button>
                <button
                  type="button"
                  title="Désinstaller de ce PC"
                  onClick={() => handleUninstallLocal(app)}
                  className="xp-classic-btn flex items-center justify-center px-2 py-1 text-[#991b1b]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={Boolean(progress)}
                onClick={() => void handleInstall(app)}
                className="flex flex-1 items-center justify-center gap-1 rounded-[3px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] px-2.5 py-1 text-[11px] font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60"
              >
                <Download className="h-3 w-3" />
                <span>Installer</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate({ kind: 'detail', appId: app.id })}
              className="xp-classic-btn px-2 py-1 text-[11px] font-medium"
            >
              Détails
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderBuiltInCard = (pkg: InstallablePackage) => {
    const isInstalled = installedPkgIds.includes(pkg.id);
    return (
      <div
        key={pkg.id}
        className="flex flex-col justify-between gap-2 rounded-[5px] border border-[#b4cae9] bg-gradient-to-b from-white to-[#f2f7ff] p-2.5 shadow-sm hover:border-[#215dc6]"
      >
        <div className="flex items-start gap-2.5">
          <div className="shrink-0">
            <XpIcon name={pkg.iconType} size={34} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h4 className="truncate text-[12px] font-bold text-[#0c2d5c]">{pkg.name}</h4>
            </div>
            <div className="text-[10px] text-[#475569]">
              {pkg.category} · v{pkg.version} · {pkg.sizeKb >= 1024 ? `${(pkg.sizeKb / 1024).toFixed(1)} Mo` : `${pkg.sizeKb} Ko`}
            </div>
            <p className="mt-1 line-clamp-2 text-[10.5px] leading-snug text-[#334155]">
              {pkg.description}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-1.5 border-t border-[#d8e5f7] pt-2">
          <span className="rounded-[2px] bg-[#dbeafe] px-1.5 py-0.5 text-[9.5px] font-bold text-[#1e40af]">
            XP Officiel
          </span>
          <div className="flex items-center gap-1.5">
            {isInstalled ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenApp(pkg.appId, pkg.payload)}
                  className="flex items-center gap-1 rounded-[3px] border border-[#20661e] bg-gradient-to-b from-[#69c964] to-[#2c8a28] px-2.5 py-1 text-[10.5px] font-bold text-white hover:brightness-105"
                >
                  <Play className="h-3 w-3" />
                  <span>Lancer</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUninstallBuiltInPkg(pkg)}
                  className="xp-classic-btn px-2 py-1 text-[#991b1b]"
                  title="Désinstaller"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onInstallBuiltInPkg(pkg);
                  pushToast('ok', `${pkg.name} installé sur le PC.`);
                }}
                className="flex items-center gap-1 rounded-[3px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] px-2.5 py-1 text-[10.5px] font-bold text-white hover:brightness-110"
              >
                <Download className="h-3 w-3" />
                <span>Installer</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#ece9d8] text-[#111827] select-none">
      {/* Classic XP Browser-Style Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#9ab3d5] bg-gradient-to-b from-[#f6f8fd] via-[#e9eff9] to-[#d6e2f5] px-2 py-1.5 shadow-sm">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={histIdx <= 0}
            onClick={goBack}
            title="Précédent"
            className="flex h-7 items-center gap-1 rounded-full border border-[#4f8243] bg-gradient-to-b from-[#8ce07c] to-[#34942b] px-2 text-[11px] font-bold text-white shadow-sm hover:brightness-105 disabled:border-[#94a3b8] disabled:from-[#cbd5e1] disabled:to-[#94a3b8]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={histIdx >= history.length - 1}
            onClick={goForward}
            title="Suivant"
            className="flex h-7 items-center rounded-full border border-[#4f8243] bg-gradient-to-b from-[#8ce07c] to-[#34942b] px-2 text-white shadow-sm hover:brightness-105 disabled:border-[#94a3b8] disabled:from-[#cbd5e1] disabled:to-[#94a3b8]"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void loadCatalog()}
            title="Actualiser le Store"
            className="xp-classic-btn flex h-7 w-7 items-center justify-center p-0"
          >
            <RotateCw className={`h-3.5 w-3.5 text-[#1d57b8] ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              setAppliedSearch('');
              setSearchInput('');
              navigate({ kind: 'browse', section: 'home', category: 'Toutes' });
            }}
            title="Accueil du Microsoft Store"
            className="xp-classic-btn flex h-7 w-7 items-center justify-center p-0"
          >
            <Home className="h-3.5 w-3.5 text-[#1d57b8]" />
          </button>
        </div>

        {/* Classic Address Bar */}
        <div className="flex min-w-[160px] flex-1 items-center gap-1.5 rounded-[3px] border border-[#7f9db9] bg-white px-2 py-1 shadow-inner">
          <XpIcon name="store" size={14} />
          <span className="truncate font-mono text-[11px] text-[#334155] select-text">
            {addressBarText}
          </span>
        </div>

        {/* Search Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchInput);
            if (currentView.kind !== 'browse') {
              navigate({ kind: 'browse', section: 'home', category: 'Toutes' });
            }
          }}
          className="flex items-center gap-1"
        >
          <div className="flex items-center gap-1 rounded-[3px] border border-[#7f9db9] bg-white px-2 py-1 shadow-inner">
            <Search className="h-3 w-3 text-[#64748b]" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Rechercher un jeu..."
              className="w-28 bg-transparent text-[11px] outline-none sm:w-36"
            />
          </div>
          <button type="submit" className="xp-classic-btn h-7 px-2 text-[11px] font-bold text-[#0c3c94]">
            OK
          </button>
        </form>

        {/* Publish & Account */}
        <button
          type="button"
          onClick={() => navigate({ kind: 'publish' })}
          className="flex h-7 items-center gap-1 rounded-[3px] border border-[#a16207] bg-gradient-to-b from-[#fcd34d] via-[#f59e0b] to-[#d97706] px-2.5 text-[11px] font-bold text-[#1e1b18] shadow-sm hover:brightness-105"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Publier</span>
        </button>

        {user ? (
          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            className="flex h-7 items-center gap-1.5 rounded-[3px] border border-[#1d4ed8] bg-gradient-to-b from-[#dbeafe] to-[#bfdbfe] px-2 text-[11px] font-bold text-[#0c2d5c] shadow-sm hover:brightness-105"
          >
            <UserCircle2 className="h-3.5 w-3.5 text-[#1d4ed8]" />
            <span className="max-w-[90px] truncate">{getDisplayName(user)}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setAuthTab('login');
              setShowAuthModal(true);
            }}
            className="flex h-7 items-center gap-1 rounded-[3px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] px-2.5 text-[11px] font-bold text-white shadow-sm hover:brightness-110"
          >
            <UserCircle2 className="h-3.5 w-3.5" />
            <span>Connexion</span>
          </button>
        )}
      </div>

      {/* Retro Glossy Blue Sub-Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0c3c94] bg-gradient-to-r from-[#0e46a3] via-[#1c6fe2] to-[#0b3e91] px-3 py-1.5 text-white">
        <div className="flex items-center gap-2">
          <XpIcon name="store" size={22} />
          <div className="leading-tight">
            <div className="text-[13.5px] font-bold tracking-tight drop-shadow-sm">
              Microsoft Store XP
            </div>
            <div className="text-[9.5px] text-[#dbeafe]">
              Bibliothèque communautaire · Jeux & Applications
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1 text-[11px]">
          {[
            { label: 'Accueil', active: currentView.kind === 'browse' && currentView.section === 'home', onClick: () => navigate({ kind: 'browse', section: 'home', category: 'Toutes' }) },
            { label: `Installées (${installedByStoreId.size})`, active: currentView.kind === 'browse' && currentView.section === 'installed', onClick: () => navigate({ kind: 'browse', section: 'installed', category: 'Toutes' }) },
            { label: 'Mes publications', active: currentView.kind === 'browse' && currentView.section === 'mine', onClick: () => navigate({ kind: 'browse', section: 'mine', category: 'Toutes' }) },
            { label: 'XP Officiel', active: currentView.kind === 'browse' && currentView.section === 'builtin', onClick: () => navigate({ kind: 'browse', section: 'builtin', category: 'Toutes' }) },
          ].map((tab) => (
            <button
              key={tab.label}
              type="button"
              onClick={tab.onClick}
              className={`rounded-[3px] px-2.5 py-0.5 font-bold transition-colors ${
                tab.active
                  ? 'border border-white/70 bg-white/25 text-white shadow-inner'
                  : 'text-[#dbeafe] hover:bg-white/15 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area: Sidebar + Portal Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Classic XP Left Task-Pane Sidebar */}
        <aside className="xp-scroll hidden w-[195px] shrink-0 flex-col gap-2.5 overflow-y-auto border-r border-[#9ab3d5] bg-gradient-to-b from-[#7ba2e7] via-[#6e96e0] to-[#5a84d6] p-2.5 sm:flex">
          {/* Categories Box */}
          <div className="overflow-hidden rounded-[4px] border border-white/80 bg-[#eef4fd] shadow-sm">
            <div className="bg-gradient-to-r from-[#215dc6] to-[#3a7ee8] px-2.5 py-1 text-[11px] font-bold text-white">
              Catégories
            </div>
            <div className="flex flex-col p-1">
              {(['Toutes', ...STORE_CATEGORIES] as const).map((cat) => {
                const isAct = currentView.kind === 'browse' && currentView.category === cat && currentView.section === 'home';
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => navigate({ kind: 'browse', section: 'home', category: cat })}
                    className={`flex items-center justify-between rounded-[2px] px-2 py-1 text-left text-[11px] ${
                      isAct
                        ? 'bg-[#2f71cd] font-bold text-white'
                        : 'text-[#0c2d5c] hover:bg-[#d3e5fa]'
                    }`}
                  >
                    <span>{cat}</span>
                    <ChevronRight className="h-3 w-3 opacity-60" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Account Card */}
          <div className="overflow-hidden rounded-[4px] border border-white/80 bg-[#eef4fd] shadow-sm">
            <div className="bg-gradient-to-r from-[#215dc6] to-[#3a7ee8] px-2.5 py-1 text-[11px] font-bold text-white">
              Compte créateur
            </div>
            <div className="space-y-2 p-2 text-[11px] text-[#1e293b]">
              {user ? (
                <>
                  <div className="flex items-center gap-1.5">
                    <UserCircle2 className="h-6 w-6 shrink-0 text-[#1d5ec4]" />
                    <div className="min-w-0">
                      <div className="truncate font-bold text-[#0c2d5c]">{getDisplayName(user)}</div>
                      {isStoreAdmin(user) && (
                        <span className="inline-block rounded bg-[#f59e0b] px-1 text-[9px] font-bold text-white">
                          Admin
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate({ kind: 'publish' })}
                    className="flex w-full items-center justify-center gap-1 rounded-[3px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] py-1 text-[10.5px] font-bold text-white hover:brightness-110"
                  >
                    <Upload className="h-3 w-3" />
                    <span>Publier une appli</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="xp-classic-btn flex w-full items-center justify-center gap-1 py-1 text-[10.5px]"
                  >
                    <LogOut className="h-3 w-3" />
                    <span>Se déconnecter</span>
                  </button>
                </>
              ) : (
                <>
                  <p className="text-[10.5px] leading-snug text-[#475569]">
                    Créez un compte gratuit pour publier vos jeux, noter et commenter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('register');
                      setShowAuthModal(true);
                    }}
                    className="flex w-full items-center justify-center gap-1 rounded-[3px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] py-1 text-[10.5px] font-bold text-white hover:brightness-110"
                  >
                    <span>Créer un compte</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Spark Info Box */}
          <div className="overflow-hidden rounded-[4px] border border-white/80 bg-[#eef4fd] shadow-sm">
            <div className="bg-gradient-to-r from-[#1c7c54] to-[#2ea44f] px-2.5 py-1 text-[11px] font-bold text-white">
              Publication Express
            </div>
            <div className="space-y-1 p-2 text-[10px] leading-snug text-[#334155]">
              <div className="flex items-center gap-1 font-bold text-[#166534]">
                <Zap className="h-3 w-3" />
                <span>Compression + envoi parallèle</span>
              </div>
              <p>Toutes extensions acceptées (.html, .js, .exe, .zip, .py, .wasm, images...).</p>
            </div>
          </div>
        </aside>

        {/* Scrollable Right Portal Area */}
        <main className="xp-scroll relative flex-1 overflow-y-auto bg-gradient-to-b from-[#f3f7fd] to-[#e4ecf7] p-3.5 select-text">

          {/* BROWSE VIEW */}
          {currentView.kind === 'browse' && (
            <div className="space-y-4">
              {/* Hero Banner (only on home when not searching) */}
              {currentView.section === 'home' && currentView.category === 'Toutes' && !appliedSearch && (
                <section className="relative overflow-hidden rounded-[6px] border border-[#0c3c94] bg-gradient-to-r from-[#0a3683] via-[#1b69d8] to-[#34a2f7] p-4 text-white shadow-md">
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
                    <div className="max-w-lg space-y-1.5">
                      <div className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                        <Sparkles className="h-3 w-3 text-[#fde047]" />
                        <span>{featuredApp ? 'À la une de la communauté' : 'Bienvenue sur le Store XP'}</span>
                      </div>
                      <h2 className="text-[20px] font-bold leading-tight drop-shadow">
                        {featuredApp ? featuredApp.name : 'Découvrez, installez et publiez vos jeux'}
                      </h2>
                      <p className="line-clamp-2 text-[12px] text-[#dbeafe]">
                        {featuredApp
                          ? featuredApp.description
                          : 'Installez des applications complètes directement dans C:\\Program Files\\, notez les créations des autres joueurs et publiez vos dossiers en quelques secondes.'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {featuredApp ? (
                          <button
                            type="button"
                            onClick={() => navigate({ kind: 'detail', appId: featuredApp.id })}
                            className="flex items-center gap-1.5 rounded-[3px] border border-white/80 bg-gradient-to-b from-[#69c964] to-[#2c8a28] px-3.5 py-1.5 text-[12px] font-bold text-white shadow hover:brightness-110"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Voir la fiche ({featuredApp.storageLabel})</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => navigate({ kind: 'publish' })}
                          className="flex items-center gap-1.5 rounded-[3px] border border-[#fde68a] bg-gradient-to-b from-[#fcd34d] to-[#d97706] px-3.5 py-1.5 text-[12px] font-bold text-[#1e1b18] shadow hover:brightness-105"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>Publier un jeu / une appli</span>
                        </button>
                      </div>
                    </div>
                    {featuredApp?.coverDataUrl ? (
                      <img
                        src={featuredApp.coverDataUrl}
                        alt={featuredApp.name}
                        className="h-28 w-48 rounded-[5px] border-2 border-white/75 object-cover shadow-lg"
                      />
                    ) : (
                      <div className="flex h-24 w-24 items-center justify-center rounded-xl border-2 border-white/40 bg-white/15 shadow-inner">
                        <XpIcon name="store" size={64} />
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Community Firestore Section */}
              {currentView.section !== 'builtin' && (
                <section className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b4cae9] pb-1.5">
                    <h3 className="flex items-center gap-1.5 text-[14px] font-bold text-[#0c2d5c]">
                      <Globe className="h-4 w-4 text-[#1d5ec4]" />
                      <span>
                        {currentView.section === 'installed'
                          ? 'Applications du Store installées sur ce PC'
                          : currentView.section === 'mine'
                          ? 'Mes publications en ligne'
                          : currentView.category === 'Toutes'
                          ? 'Catalogue communautaire'
                          : `Catégorie : ${currentView.category}`}
                      </span>
                      <span className="rounded bg-[#dbeafe] px-1.5 py-0.5 text-[10px] font-bold text-[#1e40af]">
                        {filteredApps.length}
                      </span>
                    </h3>
                    {appliedSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchInput('');
                          setAppliedSearch('');
                        }}
                        className="text-[11px] font-bold text-[#1d5ec4] hover:underline"
                      >
                        Effacer la recherche « {appliedSearch} »
                      </button>
                    )}
                  </div>

                  {loading ? (
                    <div className="flex items-center justify-center gap-2 rounded-[5px] border border-[#b4cae9] bg-white p-10 text-[12px] text-[#475569]">
                      <Loader2 className="h-5 w-5 animate-spin text-[#1d5ec4]" />
                      <span>Chargement du Microsoft Store...</span>
                    </div>
                  ) : errorMsg && apps.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-[5px] border border-[#fca5a5] bg-[#fef2f2] p-6 text-center text-[12px] text-[#7f1d1d]">
                      <AlertTriangle className="h-7 w-7 text-[#dc2626]" />
                      <p className="font-bold">{errorMsg}</p>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => void loadCatalog()} className="xp-classic-btn px-3 py-1 font-bold">
                          Réessayer
                        </button>
                      </div>
                    </div>
                  ) : filteredApps.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-[5px] border border-dashed border-[#93b5e8] bg-white/80 p-8 text-center">
                      <Package className="h-9 w-9 text-[#64748b]" />
                      <p className="text-[12.5px] font-bold text-[#0c2d5c]">
                        {currentView.section === 'mine' && !user
                          ? 'Connectez-vous pour voir vos publications.'
                          : 'Aucune application trouvée ici pour le moment.'}
                      </p>
                      <div className="flex gap-2">
                        {currentView.section === 'mine' && !user ? (
                          <button
                            type="button"
                            onClick={() => setShowAuthModal(true)}
                            className="xp-classic-btn px-3 py-1 font-bold text-[#0c3c94]"
                          >
                            Se connecter
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => navigate({ kind: 'publish' })}
                            className="flex items-center gap-1 rounded-[3px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] px-3 py-1 text-[11.5px] font-bold text-white"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span>Publier la première</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {filteredApps.map(renderAppCard)}
                    </div>
                  )}
                </section>
              )}

              {/* Built-in Windows XP Apps & Games */}
              {(currentView.section === 'home' && currentView.category === 'Toutes' || currentView.section === 'builtin') && (
                <section className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between border-b border-[#b4cae9] pb-1.5">
                    <h3 className="flex items-center gap-1.5 text-[14px] font-bold text-[#0c2d5c]">
                      <ShieldCheck className="h-4 w-4 text-[#16a34a]" />
                      <span>Jeux & Logiciels Windows XP Officiels</span>
                      <span className="rounded bg-[#dcfce7] px-1.5 py-0.5 text-[10px] font-bold text-[#166534]">
                        {filteredBuiltIns.length}
                      </span>
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                    {filteredBuiltIns.map(renderBuiltInCard)}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* DETAIL VIEW */}
          {currentView.kind === 'detail' && (
            selectedApp ? (() => {
              const installed = installedByStoreId.get(selectedApp.id);
              const avg = selectedApp.ratingCount > 0 ? selectedApp.ratingSum / selectedApp.ratingCount : 0;
              const canDelete = Boolean(user && (selectedApp.authorUid === user.uid || isStoreAdmin(user)));
              const gallery = selectedApp.screenshots;
              const currentShot = gallery[activeShotIdx] || gallery[0];

              return (
                <div className="mx-auto max-w-4xl space-y-4">
                  {/* Product Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4 rounded-[6px] border border-[#9dbbe6] bg-white p-4 shadow-sm">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[8px] border border-[#b4cae9] bg-[#f8fafc] shadow-sm">
                        {selectedApp.iconDataUrl ? (
                          <img src={selectedApp.iconDataUrl} alt={selectedApp.name} className="h-full w-full object-contain" />
                        ) : (
                          <XpIcon name={selectedApp.category === 'Jeux' ? 'games' : 'store'} size={44} />
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-[19px] font-bold text-[#0c2d5c]">{selectedApp.name}</h2>
                          <span className="rounded bg-[#dbeafe] px-2 py-0.5 text-[10px] font-bold text-[#1e40af]">
                            {selectedApp.category}
                          </span>
                          {selectedApp.pointerLock && (
                            <span className="inline-flex items-center gap-1 rounded bg-[#dcfce7] px-2 py-0.5 text-[10px] font-bold text-[#166534]">
                              <MousePointerClick className="h-3 w-3" />
                              <span>Jeu 3D</span>
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-[#475569]">
                          Publié par <strong>{selectedApp.authorName}</strong> · Version {selectedApp.version} · {selectedApp.fileCount} fichier(s)
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-3">
                          <StarRow value={avg} count={selectedApp.ratingCount} size={14} />
                          <span className="text-[11px] font-bold text-[#0c2d5c]">
                            {selectedApp.ratingCount > 0 ? `${avg.toFixed(1)}/5` : 'Nouveau'}
                          </span>
                          <span className="text-[11px] text-[#475569]">
                            {selectedApp.downloadsCount} installation{selectedApp.downloadsCount > 1 ? 's' : ''}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded border border-[#cbd5e1] bg-[#f1f5f9] px-2 py-0.5 text-[10.5px] font-bold text-[#334155]">
                            <HardDrive className="h-3 w-3 text-[#1d5ec4]" />
                            <span>{selectedApp.storageLabel}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {installed ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenApp('customApp', { customAppId: installed.id, customTitle: installed.name })}
                            className="flex items-center gap-1.5 rounded-[4px] border border-[#20661e] bg-gradient-to-b from-[#69c964] to-[#2c8a28] px-4 py-2 text-[12.5px] font-bold text-white shadow hover:brightness-105"
                          >
                            <Play className="h-4 w-4" />
                            <span>Ouvrir</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUninstallLocal(selectedApp)}
                            className="xp-classic-btn flex items-center gap-1 px-3 py-2 text-[12px] font-bold text-[#991b1b]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Désinstaller</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(progress)}
                          onClick={() => void handleInstall(selectedApp)}
                          className="flex items-center gap-1.5 rounded-[4px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] px-5 py-2 text-[12.5px] font-bold text-white shadow hover:brightness-110 disabled:opacity-60"
                        >
                          <Download className="h-4 w-4" />
                          <span>Installer sur ce PC</span>
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteRemote(selectedApp)}
                          className="xp-classic-btn flex items-center gap-1 px-3 py-2 text-[11.5px] font-bold text-[#7f1d1d]"
                          title="Supprimer définitivement du Microsoft Store"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Supprimer du Store</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Named Screenshots Gallery */}
                  {gallery.length > 0 && (
                    <div className="overflow-hidden rounded-[6px] border border-[#9dbbe6] bg-white shadow-sm">
                      <div className="flex items-center justify-between border-b border-[#d8e5f7] bg-[#eef4fd] px-3 py-1.5 text-[11.5px] font-bold text-[#0c2d5c]">
                        <span>Aperçu : {currentShot?.label}</span>
                        <span className="text-[10.5px] text-[#64748b]">{activeShotIdx + 1} / {gallery.length}</span>
                      </div>
                      <div className="flex max-h-[340px] items-center justify-center bg-[#0f172a]">
                        {currentShot && (
                          <img
                            src={currentShot.dataUrl}
                            alt={currentShot.label}
                            className="max-h-[340px] w-full object-contain"
                          />
                        )}
                      </div>
                      {gallery.length > 1 && (
                        <div className="flex gap-2 overflow-x-auto border-t border-[#d8e5f7] bg-[#f8fafc] p-2">
                          {gallery.map((shot, idx) => (
                            <button
                              key={shot.id}
                              type="button"
                              onClick={() => setActiveShotIdx(idx)}
                              className={`flex shrink-0 flex-col items-center overflow-hidden rounded border-2 p-0.5 transition-all ${
                                idx === activeShotIdx ? 'border-[#1d5ec4] bg-[#dbeafe]' : 'border-transparent hover:border-[#93b5e8]'
                              }`}
                            >
                              <img src={shot.dataUrl} alt={shot.label} className="h-14 w-24 rounded-sm object-cover" />
                              <span className="max-w-[96px] truncate px-1 py-0.5 text-[10px] font-bold text-[#0c2d5c]">
                                {shot.label}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Description + Technical Files */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    <div className="space-y-2 rounded-[6px] border border-[#9dbbe6] bg-white p-3.5 shadow-sm md:col-span-7">
                      <h3 className="border-b border-[#e2e8f0] pb-1 text-[13px] font-bold text-[#0c2d5c]">
                        Description
                      </h3>
                      <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-[#334155]">
                        {selectedApp.description || 'Aucune description.'}
                      </p>
                    </div>
                    <div className="space-y-2 rounded-[6px] border border-[#9dbbe6] bg-white p-3.5 shadow-sm md:col-span-5">
                      <h3 className="border-b border-[#e2e8f0] pb-1 text-[13px] font-bold text-[#0c2d5c]">
                        Détails du paquet
                      </h3>
                      <div className="space-y-1 text-[11px] text-[#334155]">
                        <div><strong>Stockage affiché :</strong> {selectedApp.storageLabel}</div>
                        <div><strong>Taille réelle :</strong> {formatStorageCompact(selectedApp.actualSizeBytes)}</div>
                        <div><strong>Taille compressée cloud :</strong> {formatStorageCompact(selectedApp.compressedSizeBytes)}</div>
                        <div><strong>Point d’entrée :</strong> <span className="font-mono">{selectedApp.entryFilePath}</span></div>
                        {selectedApp.extensions.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {selectedApp.extensions.map((ext) => (
                              <span key={ext} className="rounded bg-[#eff6ff] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1d4ed8]">
                                {ext}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      {selectedApp.fileSummaries.length > 0 && (
                        <div className="xp-scroll mt-2 max-h-32 overflow-y-auto rounded border border-[#e2e8f0] bg-[#f8fafc] p-1.5 font-mono text-[10px] text-[#475569]">
                          {selectedApp.fileSummaries.map((fs, i) => (
                            <div key={`${fs.path}-${i}`} className="flex justify-between gap-2 truncate">
                              <span className="truncate">{fs.path}</span>
                              <span className="shrink-0">{formatStorageCompact(fs.size)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Ratings & Comments */}
                  <div className="space-y-3 rounded-[6px] border border-[#9dbbe6] bg-white p-4 shadow-sm">
                    <h3 className="flex items-center gap-1.5 border-b border-[#e2e8f0] pb-1.5 text-[13.5px] font-bold text-[#0c2d5c]">
                      <MessageSquare className="h-4 w-4 text-[#1d5ec4]" />
                      <span>Notes & Commentaires ({selectedApp.ratingCount})</span>
                    </h3>

                    <form onSubmit={handleSubmitReview} className="space-y-2 rounded-[4px] border border-[#cbd5e1] bg-[#f8fafc] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11.5px] font-bold text-[#0c2d5c]">
                          {user ? `Votre avis (${getDisplayName(user)})` : 'Connectez-vous pour noter et commenter'}
                        </span>
                        <StarRow value={myRating} size={18} interactive onSelect={setMyRating} />
                      </div>
                      <textarea
                        rows={2}
                        maxLength={1000}
                        value={myComment}
                        onChange={(e) => setMyComment(e.target.value)}
                        placeholder="Partagez votre avis sur ce jeu ou cette application..."
                        className="w-full rounded-[3px] border border-[#94a3b8] bg-white p-2 text-[12px] outline-none focus:border-[#1d5ec4]"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={submittingReview}
                          className="flex items-center gap-1.5 rounded-[3px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] px-3.5 py-1 text-[11.5px] font-bold text-white hover:brightness-110 disabled:opacity-60"
                        >
                          {submittingReview && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          <span>{user ? 'Publier mon avis' : 'Se connecter pour publier'}</span>
                        </button>
                      </div>
                    </form>

                    {loadingReviews ? (
                      <div className="py-4 text-center text-[11.5px] text-[#64748b]">Chargement des avis...</div>
                    ) : reviews.length === 0 ? (
                      <div className="py-4 text-center text-[11.5px] text-[#64748b]">
                        Aucun commentaire pour le moment. Soyez le premier à donner votre avis !
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {reviews.map((rev) => (
                          <div key={rev.id} className="rounded-[4px] border border-[#e2e8f0] bg-[#fcfdff] p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-[11.5px] font-bold text-[#0c2d5c]">{rev.authorName}</span>
                                <StarRow value={rev.rating} size={11} />
                              </div>
                              <span className="text-[10px] text-[#64748b]">
                                {new Date(rev.updatedAtMs).toLocaleDateString('fr-FR')}
                              </span>
                            </div>
                            {rev.comment && (
                              <p className="mt-1 whitespace-pre-wrap text-[11.5px] text-[#334155]">{rev.comment}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })() : (
              <div className="rounded-[5px] border border-[#b4cae9] bg-white p-8 text-center text-[12px] text-[#475569]">
                Cette application n’est plus disponible.
              </div>
            )
          )}

          {/* PUBLISH VIEW */}
          {currentView.kind === 'publish' && (
            <div className="mx-auto max-w-3xl space-y-3">
              <div className="rounded-[6px] border border-[#0c3c94] bg-gradient-to-r from-[#0e46a3] to-[#2878e4] px-4 py-3 text-white shadow-sm">
                <h2 className="flex items-center gap-2 text-[16px] font-bold">
                  <Upload className="h-4 w-4 text-[#fde047]" />
                  <span>Publier sur le Microsoft Store XP</span>
                </h2>
                <p className="text-[11px] text-[#dbeafe]">
                  Compression automatique + envoi parallèle ultra-rapide.
                </p>
              </div>

              {!user ? (
                <div className="flex flex-col items-center gap-3 rounded-[6px] border border-[#9dbbe6] bg-white p-8 text-center shadow-sm">
                  <Lock className="h-10 w-10 text-[#1d5ec4]" />
                  <h3 className="text-[15px] font-bold text-[#0c2d5c]">Compte requis pour publier</h3>
                  <p className="max-w-md text-[12px] text-[#475569]">
                    Créez un compte gratuit ou connectez-vous pour publier vos jeux et applications, recevoir des notes et gérer vos suppressions.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('register');
                        setShowAuthModal(true);
                      }}
                      className="rounded-[3px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] px-4 py-1.5 text-[12px] font-bold text-white"
                    >
                      Créer un compte
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('login');
                        setShowAuthModal(true);
                      }}
                      className="xp-classic-btn px-4 py-1.5 text-[12px] font-bold"
                    >
                      Se connecter
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handlePublishSubmit} className="space-y-3.5 rounded-[6px] border border-[#9dbbe6] bg-white p-4 shadow-sm">
                  {/* Direct Import from VS Code XP */}
                  <div className="rounded-[5px] border border-[#60a5fa] bg-gradient-to-r from-[#eff6ff] to-[#e0f2fe] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <XpIcon name="vscode" size={26} />
                        <div>
                          <div className="text-[12px] font-bold text-[#0c2d5c]">
                            Importer un .exe créé dans VS Code XP
                          </div>
                          <div className="text-[10px] text-[#334155]">
                            {importedFromAppName
                              ? `Projet chargé : ${importedFromAppName} (modifiez les détails ou ajoutez vos images puis publiez !)`
                              : vsCodeCreatedApps.length > 0
                              ? `${vsCodeCreatedApps.length} application(s) prête(s) à importer avec tous leurs fichiers, icône et réglages 3D.`
                              : 'Aucune appli créée dans VS Code XP pour le moment.'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={importingVsCode || vsCodeCreatedApps.length === 0}
                        onClick={() => setShowVsCodePicker((v) => !v)}
                        className="flex items-center gap-1.5 rounded-[3px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] px-3 py-1 text-[11px] font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50"
                      >
                        {importingVsCode ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                        <span>{showVsCodePicker ? 'Fermer la liste' : 'Choisir un .exe VS Code XP'}</span>
                      </button>
                    </div>

                    {showVsCodePicker && vsCodeCreatedApps.length > 0 && (
                      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {vsCodeCreatedApps.map((vApp) => {
                          const vBytes = vApp.files.reduce((a, f) => a + (f.size || 0), 0);
                          return (
                            <button
                              key={vApp.id}
                              type="button"
                              onClick={() => void importFromVsCodeApp(vApp)}
                              className="flex items-center gap-2.5 rounded-[4px] border border-[#93c5fd] bg-white p-2 text-left transition-colors hover:border-[#1d4ed8] hover:bg-[#dbeafe]"
                            >
                              {vApp.customIconDataUrl ? (
                                <img src={vApp.customIconDataUrl} alt="" className="h-8 w-8 shrink-0 rounded object-contain" />
                              ) : (
                                <XpIcon name={vApp.iconType} size={28} />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[11.5px] font-bold text-[#0c2d5c]">
                                  {vApp.slug}.exe ({vApp.name})
                                </div>
                                <div className="truncate text-[10px] text-[#475569]">
                                  {vApp.files.length} fichier(s) · {formatStorageCompact(vBytes)} · v{vApp.version || '1.0'}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Basic info */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="space-y-1">
                      <label className="block text-[11.5px] font-bold text-[#0c2d5c]">
                        Nom du jeu ou de l’application *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={pubName}
                        onChange={(e) => setPubName(e.target.value)}
                        placeholder="Ex. Super Course 3D"
                        className="w-full rounded-[3px] border border-[#7f9db9] px-2.5 py-1.5 text-[12px] outline-none focus:border-[#1d5ec4]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="block text-[11.5px] font-bold text-[#0c2d5c]">Catégorie</label>
                        <select
                          value={pubCategory}
                          onChange={(e) => setPubCategory(e.target.value as StoreCategory)}
                          className="w-full rounded-[3px] border border-[#7f9db9] bg-white px-2 py-1.5 text-[12px] outline-none focus:border-[#1d5ec4]"
                        >
                          {STORE_CATEGORIES.map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11.5px] font-bold text-[#0c2d5c]">Version</label>
                        <input
                          type="text"
                          maxLength={20}
                          value={pubVersion}
                          onChange={(e) => setPubVersion(e.target.value)}
                          placeholder="1.0"
                          className="w-full rounded-[3px] border border-[#7f9db9] px-2.5 py-1.5 text-[12px] outline-none focus:border-[#1d5ec4]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Description */}
                  <div className="space-y-1">
                    <label className="block text-[11.5px] font-bold text-[#0c2d5c]">Description *</label>
                    <textarea
                      required
                      rows={3}
                      maxLength={2000}
                      value={pubDesc}
                      onChange={(e) => setPubDesc(e.target.value)}
                      placeholder="Présentez votre jeu/application, les contrôles, les fonctionnalités..."
                      className="w-full rounded-[3px] border border-[#7f9db9] p-2 text-[12px] outline-none focus:border-[#1d5ec4]"
                    />
                  </div>

                  {/* Storage space + Icon + 3D Mode */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    <div className="space-y-1 md:col-span-4">
                      <label className="block text-[11.5px] font-bold text-[#0c2d5c]">
                        Espace de stockage requis
                      </label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={pubSizeValue}
                          onChange={(e) => setPubSizeValue(e.target.value)}
                          className="w-full rounded-[3px] border border-[#7f9db9] px-2 py-1.5 text-[12px] outline-none focus:border-[#1d5ec4]"
                        />
                        <select
                          value={pubSizeUnit}
                          onChange={(e) => setPubSizeUnit(e.target.value as 'Ko' | 'Mo' | 'Go')}
                          className="rounded-[3px] border border-[#7f9db9] bg-white px-2 py-1.5 text-[12px]"
                        >
                          <option value="Ko">Ko</option>
                          <option value="Mo">Mo</option>
                          <option value="Go">Go</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1 md:col-span-4">
                      <label className="block text-[11.5px] font-bold text-[#0c2d5c]">Icône de l’appli</label>
                      <div className="flex items-center gap-2">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded border border-[#9dbbe6] bg-[#f8fafc]">
                          {pubIconDataUrl ? (
                            <img src={pubIconDataUrl} alt="" className="h-full w-full object-contain" />
                          ) : (
                            <XpIcon name="store" size={24} />
                          )}
                        </div>
                        <input
                          ref={iconInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => void handleIconPick(e.target.files?.[0])}
                        />
                        <button
                          type="button"
                          onClick={() => iconInputRef.current?.click()}
                          className="xp-classic-btn flex-1 py-1 text-[11px] font-medium"
                        >
                          Choisir icône
                        </button>
                      </div>
                    </div>

                    <div className="flex items-end md:col-span-4">
                      <label className="flex w-full cursor-pointer items-center gap-2 rounded-[3px] border border-[#cbd5e1] bg-[#f8fafc] px-2.5 py-2 text-[11px]">
                        <input
                          type="checkbox"
                          checked={pubPointerLock}
                          onChange={(e) => setPubPointerLock(e.target.checked)}
                        />
                        <span className="font-bold text-[#0c2d5c]">Mode jeu 3D (capture souris)</span>
                      </label>
                    </div>
                  </div>

                  {/* Named Screenshots Section */}
                  <div className="space-y-2 rounded-[4px] border border-[#cbd5e1] bg-[#f8fafc] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11.5px] font-bold text-[#0c2d5c]">
                          Images de présentation nommées ({pubScreenshots.length}/4)
                        </div>
                        <div className="text-[10px] text-[#64748b]">
                          Ajoutez jusqu’à 4 captures et choisissez un nom pour chaque image (ex. « Menu », « Gameplay 3D »).
                        </div>
                      </div>
                      <input
                        ref={shotInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          void handleAddScreenshots(e.target.files);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={pubScreenshots.length >= 4}
                        onClick={() => shotInputRef.current?.click()}
                        className="xp-classic-btn flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold disabled:opacity-50"
                      >
                        <ImagePlus className="h-3.5 w-3.5 text-[#1d5ec4]" />
                        <span>Ajouter des images</span>
                      </button>
                    </div>

                    {pubScreenshots.length > 0 && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {pubScreenshots.map((shot, idx) => (
                          <div key={shot.id} className="flex items-center gap-2 rounded border border-[#cbd5e1] bg-white p-1.5">
                            <img src={shot.dataUrl} alt={shot.label} className="h-14 w-20 shrink-0 rounded object-cover" />
                            <div className="min-w-0 flex-1 space-y-1">
                              <input
                                type="text"
                                maxLength={60}
                                value={shot.label}
                                onChange={(e) =>
                                  setPubScreenshots((prev) =>
                                    prev.map((s) => (s.id === shot.id ? { ...s, label: e.target.value } : s))
                                  )
                                }
                                placeholder="Nom de l'image..."
                                className="w-full rounded border border-[#94a3b8] px-1.5 py-0.5 text-[11px] outline-none focus:border-[#1d5ec4]"
                              />
                              <div className="text-[9.5px] font-bold text-[#1d5ec4]">
                                {idx === 0 ? 'Couverture principale' : `Image #${idx + 1}`}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setPubScreenshots((prev) => prev.filter((s) => s.id !== shot.id))}
                              className="rounded p-1 text-[#991b1b] hover:bg-[#fee2e2]"
                              title="Retirer cette image"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Files / Folder Dropzone (ALL extensions) */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setPubDragOver(true);
                    }}
                    onDragLeave={() => setPubDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setPubDragOver(false);
                      if (e.dataTransfer.files?.length) appendProjectFiles(e.dataTransfer.files);
                    }}
                    className={`space-y-2.5 rounded-[5px] border-2 border-dashed p-3.5 transition-colors ${
                      pubDragOver ? 'border-[#1d5ec4] bg-[#dbeafe]' : 'border-[#93b5e8] bg-[#f4f8fe]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[12px] font-bold text-[#0c2d5c]">
                          Fichiers ou dossier du jeu / appli (toutes extensions acceptées)
                        </div>
                        <div className="text-[10.5px] text-[#475569]">
                          Importez un dossier complet ou plusieurs fichiers (.html, .js, .css, .exe, .py, .zip, .wasm, .png, .mp3, etc.)
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <input
                          ref={fileInputRef}
                          type="file"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files) appendProjectFiles(e.target.files);
                            e.target.value = '';
                          }}
                        />
                        <input
                          ref={folderInputRef}
                          type="file"
                          multiple
                          {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files) appendProjectFiles(e.target.files);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          disabled={vsCodeCreatedApps.length === 0}
                          onClick={() => setShowVsCodePicker(true)}
                          className="xp-classic-btn flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#1d4ed8] disabled:opacity-50"
                          title="Importer une application créée dans VS Code XP"
                        >
                          <XpIcon name="vscode" size={14} />
                          <span>Depuis VS Code XP</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => folderInputRef.current?.click()}
                          className="xp-classic-btn flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#0c3c94]"
                        >
                          <FolderUp className="h-3.5 w-3.5" />
                          <span>Importer un dossier</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="xp-classic-btn flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold"
                        >
                          <FilePlus className="h-3.5 w-3.5" />
                          <span>Importer fichiers</span>
                        </button>
                      </div>
                    </div>

                    {pubFiles.length > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10.5px] font-bold text-[#0c2d5c]">
                          <span>{pubFiles.length} fichier(s) · {formatStorageCompact(totalPubBytes)}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setPubFiles([]);
                              setPubEntryPath('');
                            }}
                            className="text-[#991b1b] hover:underline"
                          >
                            Tout vider
                          </button>
                        </div>
                        <div className="xp-scroll max-h-44 overflow-y-auto rounded border border-[#cbd5e1] bg-white p-1.5">
                          {pubFiles.map((item) => {
                            const ext = getExtension(item.file.name) || 'fichier';
                            const isEntry = pubEntryPath === item.path;
                            return (
                              <div
                                key={item.path}
                                className={`flex items-center justify-between gap-2 rounded px-1.5 py-1 text-[11px] ${
                                  isEntry ? 'bg-[#dbeafe]' : 'hover:bg-[#f1f5f9]'
                                }`}
                              >
                                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                                  <input
                                    type="radio"
                                    name="entryFile"
                                    checked={isEntry}
                                    onChange={() => setPubEntryPath(item.path)}
                                  />
                                  <span className="truncate font-mono text-[10.5px] text-[#0f172a]">{item.path}</span>
                                  <span className="shrink-0 rounded bg-[#e2e8f0] px-1 text-[9.5px] font-bold text-[#334155]">
                                    {ext}
                                  </span>
                                  {isEntry && (
                                    <span className="shrink-0 rounded bg-[#1d4ed8] px-1 text-[9px] font-bold text-white">
                                      Entrée
                                    </span>
                                  )}
                                </label>
                                <div className="flex shrink-0 items-center gap-2">
                                  <span className="text-[10px] text-[#64748b]">{formatStorageCompact(item.file.size)}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPubFiles((prev) => {
                                        const next = prev.filter((p) => p.path !== item.path);
                                        if (pubEntryPath === item.path) {
                                          setPubEntryPath(guessEntryPath(next.map((x) => x.path)));
                                        }
                                        return next;
                                      });
                                    }}
                                    className="text-[#991b1b] hover:opacity-75"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Submit Button */}
                  <div className="flex items-center justify-end gap-2 border-t border-[#e2e8f0] pt-3">
                    <button
                      type="button"
                      onClick={() => navigate({ kind: 'browse', section: 'home', category: 'Toutes' })}
                      className="xp-classic-btn px-3.5 py-1.5 text-[12px]"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={publishing}
                      className="flex items-center gap-1.5 rounded-[4px] border border-[#20661e] bg-gradient-to-b from-[#69c964] to-[#2c8a28] px-5 py-1.5 text-[12.5px] font-bold text-white shadow hover:brightness-105 disabled:opacity-60"
                    >
                      {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                      <span>{publishing ? 'Publication rapide...' : 'Publier sur le Microsoft Store'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Classic XP Status Bar */}
      <div className="flex h-6 shrink-0 items-center justify-between border-t border-[#aca899] bg-[#ece9d8] px-2.5 text-[10.5px] text-[#334155]">
        <div className="flex items-center gap-2 truncate">
          <span className="inline-block h-2 w-2 rounded-full bg-[#16a34a]" />
          <span className="truncate">
            En ligne · {apps.length} appli(s) disponibles · {installedByStoreId.size} installée(s)
          </span>
        </div>
        <div className="shrink-0 font-bold text-[#0c3c94]">
          {user ? getDisplayName(user) : 'Mode invité'}
        </div>
      </div>

      {/* Progress Overlay */}
      {progress && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md overflow-hidden rounded-[6px] border-2 border-[#0054e3] bg-[#ece9d8] shadow-2xl">
            <div className="bg-gradient-to-r from-[#0054e3] to-[#3a8ef6] px-3 py-1.5 text-[12.5px] font-bold text-white">
              {progress.phase === 'download'
                ? 'Téléchargement Microsoft Store'
                : progress.phase === 'delete'
                ? 'Suppression en cours'
                : 'Publication rapide en cours'}
            </div>
            <div className="space-y-2.5 p-4">
              <div className="truncate text-[12px] font-bold text-[#0c2d5c]">{progress.message}</div>
              <div className="h-4 w-full overflow-hidden rounded-sm border border-[#7f9db9] bg-white p-0.5 shadow-inner">
                <div
                  className="h-full rounded-[1px] bg-gradient-to-r from-[#2ea44f] via-[#4ade80] to-[#16a34a] transition-all duration-150"
                  style={{
                    width: `${Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%`,
                  }}
                />
              </div>
              <div className="flex justify-between text-[10.5px] text-[#475569]">
                <span>{progress.done} / {progress.total}</span>
                <span>{formatSpeed(progress.speedBps)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed right-5 bottom-12 z-[9500] flex max-w-sm items-center gap-2 rounded-[4px] border px-3 py-2 text-[11.5px] font-bold shadow-xl ${
            toast.kind === 'ok'
              ? 'border-[#166534] bg-[#dcfce7] text-[#14532d]'
              : 'border-[#991b1b] bg-[#fee2e2] text-[#7f1d1d]'
          }`}
        >
          {toast.kind === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Auth Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-[9400] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm overflow-hidden rounded-[6px] border-2 border-[#0054e3] bg-[#ece9d8] shadow-2xl">
            <div className="flex items-center justify-between bg-gradient-to-r from-[#0054e3] to-[#3a8ef6] px-3 py-1.5 text-[12.5px] font-bold text-white">
              <span>Compte Microsoft Store XP</span>
              <button type="button" onClick={() => setShowAuthModal(false)} className="rounded p-0.5 hover:bg-white/20">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4">
              {user ? (
                <div className="space-y-3 text-center">
                  <UserCircle2 className="mx-auto h-12 w-12 text-[#1d5ec4]" />
                  <div>
                    <div className="text-[14px] font-bold text-[#0c2d5c]">{getDisplayName(user)}</div>
                    <div className="text-[11px] text-[#475569]">{user.email}</div>
                  </div>
                  <div className="flex justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAuthModal(false);
                        navigate({ kind: 'publish' });
                      }}
                      className="rounded-[3px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] px-3 py-1.5 text-[11.5px] font-bold text-white"
                    >
                      Publier une appli
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleSignOut();
                        setShowAuthModal(false);
                      }}
                      className="xp-classic-btn px-3 py-1.5 text-[11.5px] font-bold"
                    >
                      Déconnexion
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-1 rounded border border-[#9dbbe6] bg-[#dbeafe] p-0.5">
                    <button
                      type="button"
                      onClick={() => { setAuthTab('login'); setAuthError(null); }}
                      className={`rounded-[2px] py-1 text-[11.5px] font-bold ${
                        authTab === 'login' ? 'bg-white text-[#0c2d5c] shadow-sm' : 'text-[#1e40af]'
                      }`}
                    >
                      Connexion
                    </button>
                    <button
                      type="button"
                      onClick={() => { setAuthTab('register'); setAuthError(null); }}
                      className={`rounded-[2px] py-1 text-[11.5px] font-bold ${
                        authTab === 'register' ? 'bg-white text-[#0c2d5c] shadow-sm' : 'text-[#1e40af]'
                      }`}
                    >
                      Créer un compte
                    </button>
                  </div>

                  {authError && (
                    <div className="rounded border border-[#fca5a5] bg-[#fef2f2] p-2 text-[11px] text-[#7f1d1d]">
                      {authError}
                    </div>
                  )}

                  <form onSubmit={handleAuthSubmit} className="space-y-2.5">
                    {authTab === 'register' && (
                      <div className="space-y-0.5">
                        <label className="text-[11px] font-bold text-[#0c2d5c]">Pseudo public</label>
                        <input
                          type="text"
                          required
                          maxLength={40}
                          value={authDisplayName}
                          onChange={(e) => setAuthDisplayName(e.target.value)}
                          placeholder="Ex. AlexDev"
                          className="w-full rounded-[3px] border border-[#7f9db9] bg-white px-2.5 py-1.5 text-[12px] outline-none"
                        />
                      </div>
                    )}
                    <div className="space-y-0.5">
                      <label className="text-[11px] font-bold text-[#0c2d5c]">Adresse e-mail</label>
                      <input
                        type="email"
                        required
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="vous@exemple.com"
                        className="w-full rounded-[3px] border border-[#7f9db9] bg-white px-2.5 py-1.5 text-[12px] outline-none"
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[11px] font-bold text-[#0c2d5c]">Mot de passe</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="Minimum 6 caractères"
                        className="w-full rounded-[3px] border border-[#7f9db9] bg-white px-2.5 py-1.5 text-[12px] outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="flex w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#0b3e91] bg-gradient-to-b from-[#4993f5] to-[#1a56c4] py-1.5 text-[12px] font-bold text-white shadow hover:brightness-110 disabled:opacity-60"
                    >
                      {authBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>{authTab === 'register' ? 'Créer mon compte' : 'Me connecter'}</span>
                    </button>
                  </form>

                  <div className="flex items-center gap-2 text-[10px] text-[#64748b]">
                    <div className="h-px flex-1 bg-[#cbd5e1]" />
                    <span>ou</span>
                    <div className="h-px flex-1 bg-[#cbd5e1]" />
                  </div>

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleGoogleSignIn()}
                    className="xp-classic-btn flex w-full items-center justify-center gap-2 py-1.5 text-[11.5px] font-bold"
                  >
                    <span>Continuer avec Google</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
