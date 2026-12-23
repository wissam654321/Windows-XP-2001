import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Home,
  ShieldCheck,
  Globe,
  Download,
  Lock,
  Loader2,
  AlertTriangle,
  EyeOff,
  Search,
  Plus,
  X,
  BookOpen,
  LayoutTemplate,
  Star,
  Volume2,
  RefreshCw,
  Trash2,
  Shield,
  ArrowRightCircle,
} from 'lucide-react';
import { ASSETS, INSTALLABLE_PACKAGES } from '../os/constants';
import { AppId, InstallablePackage, VfsNode, WindowState } from '../os/types';
import { idbGetBlob } from '../os/idbStorage';
import { XpIcon } from '../components/XpIcons';

interface BrowserAppProps {
  initialUrl?: string;
  initialLocalFileId?: string;
  nodes?: VfsNode[];
  installedPkgIds: string[];
  firewallBlockedDomains?: string[];
  onDownloadAndInstall: (pkg: InstallablePackage) => void;
  onSaveStoreSetup?: (pkg: InstallablePackage) => void;
  onDownloadVirtualExe: (name: string, url: string, realBlob?: Blob) => Promise<{ ok: boolean; error?: string } | void> | { ok: boolean; error?: string } | void;
  onOpenApp: (appId: AppId, payload?: WindowState['payload']) => void;
  onLogEvent?: (source: string, level: 'info' | 'warning' | 'error', message: string) => void;
}

interface ParsedBlock {
  type: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'img' | 'quote';
  text?: string;
  src?: string;
  alt?: string;
  links?: Array<{ label: string; href: string }>;
}

interface ProxyPage {
  url: string;
  title: string;
  description: string;
  https: boolean;
  blockedTrackers: number;
  blocks: ParsedBlock[];
  navLinks: Array<{ label: string; href: string }>;
  downloads: Array<{ name: string; href: string; ext: string }>;
  maskedRoute: string;
}

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

interface YtVideo {
  id: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  thumb: string;
}

type SearchCategory = 'all' | 'web' | 'code' | 'news' | 'wiki';
type ViewMode = 'real' | 'reader';
type CircuitId = 'auto' | 'ch' | 'is' | 'nl' | 'se' | 'de';
type UaProfile = 'tor' | 'firefox' | 'chrome';

const CIRCUIT_OPTIONS: Array<{ id: CircuitId; label: string; entry: string; relay: string; exit: string }> = [
  { id: 'auto', label: 'Auto (Aléatoire)', entry: 'FR-Entrée', relay: 'EU-Relais', exit: 'Relais-Anonyme' },
  { id: 'ch', label: 'Suisse (Zurich)', entry: 'DE-Entrée', relay: 'AT-Relais', exit: 'CH-Zurich' },
  { id: 'is', label: 'Islande (Reykjavik)', entry: 'NL-Entrée', relay: 'NO-Relais', exit: 'IS-Reykjavik' },
  { id: 'nl', label: 'Pays-Bas (Amsterdam)', entry: 'FR-Entrée', relay: 'BE-Relais', exit: 'NL-Amsterdam' },
  { id: 'se', label: 'Suède (Stockholm)', entry: 'DE-Entrée', relay: 'DK-Relais', exit: 'SE-Stockholm' },
  { id: 'de', label: 'Allemagne (Francfort)', entry: 'NL-Entrée', relay: 'CH-Relais', exit: 'DE-Francfort' },
];

interface TabState {
  id: string;
  history: string[];
  histIdx: number;
  addressInput: string;
  title: string;
  query: string;
  searchCat: SearchCategory;
  searchPage: number;
  hasMoreResults: boolean;
  loading: boolean;
  pageData: ProxyPage | null;
  renderedHtml: string | null;
  searchResults: SearchResult[] | null;
  ytVideos: YtVideo[] | null;
  ytQuery: string;
  ytVideoId: string | null;
  localFileId: string | null;
  localHtml: string | null;
  allowLocalJs: boolean;
  viewMode: ViewMode;
  frameVersion: number;
  error: string | null;
}

function extractYouTubeVideoId(raw: string): string | null {
  try {
    const u = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') {
        const v = u.searchParams.get('v') || '';
        return /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null;
      }
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch {
    return null;
  }
  return null;
}

function isYouTubePortalUrl(raw: string): { match: boolean; query?: string } {
  const clean = raw.trim();
  if (/^youtube\.xp/i.test(clean)) return { match: true, query: 'Windows XP retro' };
  try {
    const u = new URL(clean.startsWith('http') ? clean : `https://${clean}`);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const q = u.searchParams.get('search_query') || '';
      return { match: true, query: q || 'Windows XP retro' };
    }
  } catch {
    return { match: false };
  }
  return { match: false };
}

function makeTab(url = 'accueil.xp', idx = 1, localFileId: string | null = null): TabState {
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    history: [url],
    histIdx: 0,
    addressInput: url,
    title: url === 'accueil.xp' ? 'GoogXP' : `Onglet ${idx}`,
    query: '',
    searchCat: 'all',
    searchPage: 1,
    hasMoreResults: false,
    loading: false,
    pageData: null,
    renderedHtml: null,
    searchResults: null,
    ytVideos: null,
    ytQuery: '',
    ytVideoId: null,
    localFileId,
    localHtml: null,
    allowLocalJs: true,
    viewMode: 'real',
    frameVersion: 0,
    error: null,
  };
}

export function BrowserApp({
  initialUrl = 'accueil.xp',
  initialLocalFileId,
  nodes = [],
  installedPkgIds,
  firewallBlockedDomains = [],
  onDownloadAndInstall,
  onSaveStoreSetup,
  onDownloadVirtualExe,
  onOpenApp,
  onLogEvent,
}: BrowserAppProps) {
  const [tabs, setTabs] = useState<TabState[]>(() => [
    makeTab(
      initialLocalFileId ? `file://C:/${nodes.find((n) => n.id === initialLocalFileId)?.name || 'page.html'}` : initialUrl,
      1,
      initialLocalFileId || null
    ),
  ]);
  const [activeId, setActiveId] = useState<string>(() => tabs[0]?.id || '');
  const [shieldOpen, setShieldOpen] = useState(false);
  const [totalTrackersBlocked, setTotalTrackersBlocked] = useState(24);
  const [circuit, setCircuit] = useState<CircuitId>('ch');
  const [uaProfile, setUaProfile] = useState<UaProfile>('tor');
  const [blockImages, setBlockImages] = useState(false);
  const [privateMode, setPrivateMode] = useState(true);
  const [circuitNonce, setCircuitNonce] = useState(() => Math.floor(1000 + Math.random() * 9000));
  const [rotatingIdentity, setRotatingIdentity] = useState(false);
  const [quickDlUrl, setQuickDlUrl] = useState('');
  const [proxyInput, setProxyInput] = useState('');
  const [proxyBusy, setProxyBusy] = useState(false);
  const [proxyStatus, setProxyStatus] = useState<{
    mode: 'relay' | 'external';
    proxyHost: string | null;
    ip: string;
    country: string;
    countryCode: string;
    city: string;
    org: string;
    latencyMs: number;
    error?: string;
  } | null>(null);
  const [notice, setNotice] = useState('');
  const [noticeDownloadBtn, setNoticeDownloadBtn] = useState(false);
  const DOWNLOAD_EXT_RE = /\.(exe|msi|bat|cmd|scr|zip|rar|7z|tar|gz|bz2|xz|py|pdf|mp3|wav|mp4|webm|iso|apk|dmg|deb|rpm)(\?|#|$)/i;

  const activeCircuitInfo = CIRCUIT_OPTIONS.find((c) => c.id === circuit) || CIRCUIT_OPTIONS[0];

  const checkProxyStatus = async () => {
    setProxyBusy(true);
    try {
      const res = await fetch('/api/proxy/status');
      const data = await res.json();
      if (res.ok && data.ok) {
        setProxyStatus({
          mode: data.mode === 'external' ? 'external' : 'relay',
          proxyHost: data.proxyHost || null,
          ip: data.ip || 'Inconnue',
          country: data.country || '',
          countryCode: data.countryCode || '',
          city: data.city || '',
          org: data.org || '',
          latencyMs: Number(data.latencyMs || 0),
        });
      } else {
        setProxyStatus((prev) => ({
          mode: prev?.mode || 'relay',
          proxyHost: prev?.proxyHost || null,
          ip: prev?.ip || 'Indisponible',
          country: prev?.country || '',
          countryCode: prev?.countryCode || '',
          city: prev?.city || '',
          org: prev?.org || '',
          latencyMs: 0,
          error: data.error || 'Vérification IP impossible.',
        }));
      }
    } catch {
      setProxyStatus((prev) => ({
        mode: prev?.mode || 'relay',
        proxyHost: prev?.proxyHost || null,
        ip: prev?.ip || 'Indisponible',
        country: prev?.country || '',
        countryCode: prev?.countryCode || '',
        city: prev?.city || '',
        org: prev?.org || '',
        latencyMs: 0,
        error: 'Serveur relais injoignable.',
      }));
    } finally {
      setProxyBusy(false);
    }
  };

  const applyCustomProxy = async (nextUrl: string) => {
    setProxyBusy(true);
    try {
      const res = await fetch('/api/proxy/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proxyUrl: nextUrl.trim() || null }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setNotice(`Proxy refusé : ${data.error || 'impossible de joindre ce proxy.'}`);
        setNoticeDownloadBtn(false);
        return;
      }
      setProxyStatus({
        mode: data.mode === 'external' ? 'external' : 'relay',
        proxyHost: data.proxyHost || null,
        ip: data.ip || 'Inconnue',
        country: data.country || '',
        countryCode: data.countryCode || '',
        city: data.city || '',
        org: data.org || '',
        latencyMs: Number(data.latencyMs || 0),
      });
      if (data.mode === 'external') {
        setNotice(`Proxy réel connecté (${data.proxyHost}) · Nouvelle IP vérifiée : ${data.ip}${data.country ? ` (${data.country})` : ''}`);
      } else {
        setNotice(`Retour sur le relais serveur · IP vérifiée : ${data.ip}${data.country ? ` (${data.country})` : ''}`);
      }
      setNoticeDownloadBtn(false);
      onLogEvent?.('Proxy', 'info', data.mode === 'external' ? `Proxy externe actif : ${data.proxyHost} (${data.ip})` : `Relais serveur actif (${data.ip})`);
    } catch {
      setNotice('Erreur lors de la configuration du proxy.');
      setNoticeDownloadBtn(false);
    } finally {
      setProxyBusy(false);
    }
  };

  React.useEffect(() => {
    if (shieldOpen && !proxyStatus && !proxyBusy) {
      void checkProxyStatus();
    }
  }, [shieldOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const downloadFileViaProxy = async (rawUrl: string, suggestedName?: string) => {
    setNoticeDownloadBtn(false);
    const guessName = (() => {
      if (suggestedName) return suggestedName;
      try {
        const u = new URL(rawUrl);
        return decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || 'telechargement.bin');
      } catch {
        return 'telechargement.bin';
      }
    })();
    setNotice(`Téléchargement anonyme en cours : ${guessName}...`);
    try {
      const res = await fetch(
        `/api/download?url=${encodeURIComponent(rawUrl)}&circuit=${encodeURIComponent(circuit)}&ua=${encodeURIComponent(uaProfile)}`
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Échec du téléchargement.' }));
        setNotice(`Erreur téléchargement : ${err.error || 'fichier inaccessible via le proxy.'}`);
        return;
      }
      const headerName = res.headers.get('X-XP-Filename');
      const finalName = headerName ? decodeURIComponent(headerName) : guessName;
      const blob = await res.blob();
      const saveRes = await onDownloadVirtualExe(finalName, rawUrl, blob);
      if (saveRes && saveRes.ok === false) {
        setNotice(saveRes.error || 'Impossible d’enregistrer ce fichier dans C:\\Téléchargements\\.');
        setNoticeDownloadBtn(false);
        return;
      }
      setNotice(`« ${finalName} » enregistré dans Poste de travail → C:\\Téléchargements\\ !`);
      setNoticeDownloadBtn(true);
    } catch {
      setNotice('Impossible de télécharger ce fichier via le proxy anonyme.');
      setNoticeDownloadBtn(false);
    }
  };
  const downloadRef = useRef(downloadFileViaProxy);
  downloadRef.current = downloadFileViaProxy;
  const [bookmarks, setBookmarks] = useState<Array<{ label: string; url: string }>>([
    { label: 'GoogXP', url: 'accueil.xp' },
    { label: 'YouTube', url: 'youtube.xp' },
    { label: 'GitHub', url: 'https://github.com' },
    { label: 'fn.gg', url: 'https://www.fortnite.com' },
    { label: 'Le Monde', url: 'https://www.lemonde.fr' },
    { label: 'Wikipédia', url: 'https://fr.wikipedia.org/wiki/Windows_XP' },
    { label: 'Store .EXE', url: 'telecharger.xp' },
  ]);

  const iframeRefs = useRef<Record<string, HTMLIFrameElement | null>>({});
  const navigateRef = useRef<(raw: string, targetTabId?: string, modeOverride?: ViewMode) => void>(() => {});
  const active = tabs.find((t) => t.id === activeId) || tabs[0];
  const currentUrl = active.history[active.histIdx] || 'accueil.xp';
  const isLocalHtml = Boolean(active.localFileId && active.localHtml !== null);
  const isYouTube = Boolean(active.ytVideoId || active.ytVideos !== null);
  const isExternal = !isLocalHtml && !isYouTube && (currentUrl.startsWith('http://') || currentUrl.startsWith('https://'));

  // Load initial local .html/.htm file content from VFS or IndexedDB
  React.useEffect(() => {
    if (!initialLocalFileId) return;
    const node = nodes.find((n) => n.id === initialLocalFileId);
    if (!node) return;
    const apply = (html: string) => {
      updateTab(tabs[0]?.id || active.id, {
        localFileId: node.id,
        localHtml: html,
        title: node.name.slice(0, 24),
        addressInput: `file://C:/${node.name}`,
        searchResults: null,
        pageData: null,
        error: null,
      });
    };
    if (node.content !== undefined) {
      apply(node.content);
    } else if (node.hasBlob) {
      idbGetBlob(node.id).then(async (blob) => {
        apply(blob ? await blob.text() : '<h1>Fichier HTML vide</h1>');
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLocalFileId]);

  const isFirewallBlocked = (rawUrl: string): string | null => {
    try {
      const host = new URL(rawUrl).hostname.toLowerCase();
      return firewallBlockedDomains.find((d) => host === d || host.endsWith(`.${d}`)) || null;
    } catch {
      return null;
    }
  };

  const updateTab = (id: string, patch: Partial<TabState>) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const parseSearchHistory = (raw: string): { q: string; page: number } => {
    const qs = raw.slice('recherche.xp?'.length);
    const params = new URLSearchParams(qs);
    return {
      q: params.get('q') || '',
      page: Math.max(1, Number(params.get('p')) || 1),
    };
  };

  const fetchYouTubeSearch = async (tabId: string, query: string) => {
    const clean = query.trim() || 'Windows XP retro';
    updateTab(tabId, {
      loading: true,
      error: null,
      pageData: null,
      renderedHtml: null,
      searchResults: null,
      localFileId: null,
      localHtml: null,
      ytVideoId: null,
      ytQuery: clean,
      ytVideos: [],
      title: `YouTube — ${clean}`.slice(0, 26),
      addressInput: `https://www.youtube.com/results?search_query=${encodeURIComponent(clean)}`,
    });
    try {
      const res = await fetch(`/api/youtube?q=${encodeURIComponent(clean)}`);
      const json = await res.json();
      if (!res.ok) {
        updateTab(tabId, { loading: false, error: json.error || 'YouTube inaccessible.' });
        return;
      }
      onLogEvent?.('GoogXP', 'info', `YouTube XP : ${json.videos?.length || 0} vidéos trouvées.`);
      updateTab(tabId, { loading: false, ytVideos: (json.videos || []) as YtVideo[] });
    } catch {
      updateTab(tabId, { loading: false, error: 'Le relais vidéo YouTube n’a pas répondu.' });
    }
  };

  const runLiveSearch = async (tabId: string, query: string, cat: SearchCategory = 'all', page = 1) => {
    const clean = query.trim();
    if (!clean) return;
    updateTab(tabId, {
      loading: true,
      error: null,
      pageData: null,
      renderedHtml: null,
      localFileId: null,
      localHtml: null,
      searchResults: null,
      ytVideos: null,
      ytVideoId: null,
      query: clean,
      searchCat: cat,
      searchPage: page,
      title: `${clean} — GoogXP`,
      addressInput: `recherche.xp?q=${encodeURIComponent(clean)}&p=${page}`,
    });
    try {
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(clean)}&cat=${encodeURIComponent(cat)}&page=${page}`
      );
      const json = await res.json();
      if (!res.ok) {
        updateTab(tabId, { loading: false, error: json.error || 'Recherche indisponible.' });
      } else {
        setTotalTrackersBlocked((c) => c + 5);
        onLogEvent?.('GoogXP', 'info', `Recherche privée page ${page} (${json.results?.length || 0} résultats).`);
        updateTab(tabId, {
          loading: false,
          searchResults: (json.results || []) as SearchResult[],
          hasMoreResults: Boolean(json.hasMore),
        });
      }
    } catch {
      updateTab(tabId, {
        loading: false,
        error: 'Le moteur de recherche privé n’a pas répondu.',
      });
    }
  };

  const fetchRealPage = async (tabId: string, url: string, opts?: { noCache?: boolean; circuitOverride?: CircuitId; noImgOverride?: boolean }) => {
    let host = url;
    try {
      host = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      // keep raw
    }
    const useCircuit = opts?.circuitOverride ?? circuit;
    const useNoImg = opts?.noImgOverride ?? blockImages;
    updateTab(tabId, {
      loading: true,
      error: null,
      pageData: null,
      renderedHtml: null,
      searchResults: null,
      localFileId: null,
      localHtml: null,
      title: host.slice(0, 24),
    });
    try {
      const qs = new URLSearchParams({
        url,
        circuit: useCircuit,
        ua: uaProfile,
      });
      if (useNoImg) qs.set('noimg', '1');
      if (opts?.noCache) qs.set('nocache', '1');
      const res = await fetch(`/api/render?${qs.toString()}`);
      const dlHeader = res.headers.get('X-XP-Download-Url');
      if (dlHeader) {
        const targetDl = decodeURIComponent(dlHeader);
        updateTab(tabId, { loading: false });
        void downloadRef.current(targetDl);
        return;
      }
      const html = await res.text();
      if (!res.ok && !html.includes('<html')) {
        updateTab(tabId, { loading: false, error: 'Impossible de charger cette page en rendu réel. Essayez Lecture XP.' });
        return;
      }
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const resolvedMatch = html.match(/<meta[^>]+name=["']xp-proxied-url["'][^>]+content=["']([^"']+)["']/i);
      const cleanTitle = titleMatch
        ? titleMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
        : host;
      const finalUrl = resolvedMatch ? resolvedMatch[1] : url;
      setTabs((prev) =>
        prev.map((t) =>
          t.id === tabId
            ? {
                ...t,
                loading: false,
                renderedHtml: html,
                addressInput: finalUrl,
                title: (cleanTitle || host).slice(0, 26),
                frameVersion: t.frameVersion + 1,
              }
            : t
        )
      );
    } catch {
      updateTab(tabId, {
        loading: false,
        error: 'Le relais anonyme n’a pas répondu. Essayez le mode Lecture XP ou changez de circuit.',
      });
    }
  };

  const fetchReaderPage = async (tabId: string, url: string, circuitOverride?: CircuitId) => {
    const useCircuit = circuitOverride ?? circuit;
    updateTab(tabId, {
      loading: true,
      error: null,
      pageData: null,
      renderedHtml: null,
      searchResults: null,
      title: new URL(url).hostname,
    });
    try {
      const qs = new URLSearchParams({ url, circuit: useCircuit, ua: uaProfile });
      const res = await fetch(`/api/browse?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        updateTab(tabId, { loading: false, error: json.error || 'Impossible de charger cette page.' });
      } else {
        setTotalTrackersBlocked((c) => c + (json.blockedTrackers || 0));
        updateTab(tabId, {
          loading: false,
          pageData: json as ProxyPage,
          title: (json.title || url).slice(0, 26),
        });
      }
    } catch {
      updateTab(tabId, { loading: false, error: 'Le relais serveur isolé n’a pas répondu.' });
    }
  };

  const rotateIdentity = async () => {
    setRotatingIdentity(true);
    const ids: CircuitId[] = ['ch', 'is', 'nl', 'se', 'de'];
    const nextIdx = (ids.indexOf(circuit) + 1) % ids.length;
    const nextCircuit = ids[nextIdx];
    const nextUa: UaProfile = uaProfile === 'tor' ? 'firefox' : uaProfile === 'firefox' ? 'chrome' : 'tor';
    setCircuit(nextCircuit);
    setUaProfile(nextUa);
    setCircuitNonce(Math.floor(1000 + Math.random() * 9000));
    try {
      await fetch('/api/proxy/rotate', { method: 'POST' });
    } catch {
      // ignore network flake
    }
    const label = CIRCUIT_OPTIONS.find((c) => c.id === nextCircuit)?.label || nextCircuit;
    setNotice(`Nouvelle identité active : sortie ${label} · profil ${nextUa.toUpperCase()} · cache serveur vidé.`);
    setNoticeDownloadBtn(false);
    onLogEvent?.('Proxy Anonyme', 'info', `Rotation du circuit vers ${label} (${nextUa}).`);
    setRotatingIdentity(false);
    if (isExternal) {
      if (active.viewMode === 'reader') void fetchReaderPage(active.id, currentUrl, nextCircuit);
      else void fetchRealPage(active.id, currentUrl, { noCache: true, circuitOverride: nextCircuit });
    }
  };

  const eraseSession = async () => {
    try {
      await fetch('/api/proxy/rotate', { method: 'POST' });
    } catch {
      // ignore
    }
    const fresh = makeTab('accueil.xp', 1);
    setTabs([fresh]);
    setActiveId(fresh.id);
    setTotalTrackersBlocked(0);
    setCircuitNonce(Math.floor(1000 + Math.random() * 9000));
    setNotice('Session effacée : onglets, historique et cache du relais vidés.');
    setNoticeDownloadBtn(false);
  };

  const navigate = (raw: string, targetTabId = active.id, modeOverride?: ViewMode) => {
    const clean = raw.trim();
    if (!clean) return;
    const tab = tabs.find((t) => t.id === targetTabId) || active;
    const mode = modeOverride || tab.viewMode;

    if (/^(https?:\/\/)?(www\.)?google\.[a-z.]+\/?$/i.test(clean)) {
      const next = [...tab.history.slice(0, tab.histIdx + 1), 'accueil.xp'];
      updateTab(targetTabId, {
        history: next,
        histIdx: next.length - 1,
        addressInput: 'accueil.xp',
        pageData: null,
        renderedHtml: null,
        searchResults: null,
        ytVideos: null,
        ytVideoId: null,
        error: null,
        title: 'GoogXP',
      });
      return;
    }

    // Real YouTube watch/shorts/youtu.be video playback inside GoogXP!
    const ytId = extractYouTubeVideoId(clean);
    if (ytId) {
      const watchUrl = `https://www.youtube.com/watch?v=${ytId}`;
      const next = [...tab.history.slice(0, tab.histIdx + 1), watchUrl];
      updateTab(targetTabId, {
        history: next,
        histIdx: next.length - 1,
        addressInput: watchUrl,
        loading: false,
        error: null,
        pageData: null,
        renderedHtml: null,
        searchResults: null,
        localFileId: null,
        localHtml: null,
        ytVideoId: ytId,
        ytVideos: tab.ytVideos || [],
        title: 'YouTube — Lecture',
      });
      return;
    }

    // Real YouTube homepage / search portal inside GoogXP!
    const ytPortal = isYouTubePortalUrl(clean);
    if (ytPortal.match || clean.toLowerCase() === 'yt') {
      const q = ytPortal.query || 'Windows XP retro';
      const targetUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
      const next = [...tab.history.slice(0, tab.histIdx + 1), targetUrl];
      updateTab(targetTabId, { history: next, histIdx: next.length - 1 });
      fetchYouTubeSearch(targetTabId, q);
      return;
    }

    if (clean.startsWith('recherche.xp?')) {
      const { q, page } = parseSearchHistory(clean);
      const next = [...tab.history.slice(0, tab.histIdx + 1), clean];
      updateTab(targetTabId, { history: next, histIdx: next.length - 1 });
      runLiveSearch(targetTabId, q, tab.searchCat, page);
      return;
    }

    let url = clean;
    if (!url.endsWith('.xp') && !/^https?:\/\//i.test(url)) {
      if (/\.[a-z]{2,}(\/|$)/i.test(url) && !url.includes(' ')) {
        url = `https://${url}`;
      } else {
        const qUrl = `recherche.xp?q=${encodeURIComponent(url)}&p=1`;
        const next = [...tab.history.slice(0, tab.histIdx + 1), qUrl];
        updateTab(targetTabId, { history: next, histIdx: next.length - 1 });
        runLiveSearch(targetTabId, url, tab.searchCat, 1);
        return;
      }
    }

    if (/^https?:\/\//i.test(url)) {
      const blockedDomain = isFirewallBlocked(url);
      if (blockedDomain) {
        onLogEvent?.('Pare-feu XP', 'warning', `Accès bloqué par règle pare-feu : ${blockedDomain}`);
        const next = [...tab.history.slice(0, tab.histIdx + 1), url];
        updateTab(targetTabId, {
          history: next,
          histIdx: next.length - 1,
          addressInput: url,
          searchResults: null,
          pageData: null,
          renderedHtml: null,
          ytVideos: null,
          ytVideoId: null,
          loading: false,
          error: `Le Pare-feu Windows XP a bloqué l’accès au domaine « ${blockedDomain} ». Modifiez vos règles dans Windows Defender XP si nécessaire.`,
        });
        return;
      }
    }

    if (/^https?:\/\//i.test(url) && DOWNLOAD_EXT_RE.test(url)) {
      void downloadFileViaProxy(url);
      return;
    }

    const next = [...tab.history.slice(0, tab.histIdx + 1), url];
    updateTab(targetTabId, {
      history: next,
      histIdx: next.length - 1,
      addressInput: url,
      searchResults: null,
      pageData: null,
      renderedHtml: null,
      ytVideos: null,
      ytVideoId: null,
      localFileId: null,
      localHtml: null,
      error: null,
      viewMode: mode,
    });

    if (/^https?:\/\//i.test(url)) {
      setTotalTrackersBlocked((c) => c + 6);
      if (mode === 'reader') {
        fetchReaderPage(targetTabId, url);
      } else {
        fetchRealPage(targetTabId, url);
      }
    } else {
      updateTab(targetTabId, {
        loading: false,
        title:
          url === 'telecharger.xp'
            ? 'Store .EXE'
            : url === 'musee.xp'
              ? 'Musée 90s'
              : 'GoogXP',
      });
    }
  };
  navigateRef.current = navigate;

  // Intercept link clicks & form submits inside srcDoc iframe so navigation ALWAYS stays inside GoogXP
  // and always calls the latest navigate closure via navigateRef!
  const handleIframeLoad = (tabIdAtLoad: string) => {
    try {
      const doc = iframeRefs.current[tabIdAtLoad]?.contentDocument;
      if (!doc) return;
      const meta = doc.querySelector('meta[name="xp-proxied-url"]') as HTMLMetaElement | null;
      const resolvedUrl = meta?.content || '';
      const docTitle = (doc.title || '').trim();
      if (resolvedUrl || docTitle) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabIdAtLoad
              ? {
                  ...t,
                  loading: false,
                  addressInput: resolvedUrl || t.addressInput,
                  title: (docTitle || t.title).slice(0, 26),
                }
              : t
          )
        );
      }

      doc.addEventListener('click', (ev) => {
        const target = ev.target as HTMLElement | null;
        const anchor = target?.closest?.('a') as HTMLAnchorElement | null;
        if (!anchor) return;
        const rawHref = anchor.getAttribute('href') || '';
        if (!rawHref || rawHref.startsWith('#')) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (rawHref.includes('/api/render?url=')) {
          try {
            const u = new URL(rawHref, window.location.origin);
            const dest = u.searchParams.get('url');
            if (dest) {
              if (DOWNLOAD_EXT_RE.test(dest)) {
                void downloadRef.current(dest, (anchor.textContent || '').trim().slice(0, 64) || undefined);
              } else {
                navigateRef.current(dest, tabIdAtLoad, 'real');
              }
            }
          } catch {
            // ignore
          }
          return;
        }
        if (/^https?:\/\//i.test(rawHref)) {
          if (DOWNLOAD_EXT_RE.test(rawHref)) {
            void downloadRef.current(rawHref, (anchor.textContent || '').trim().slice(0, 64) || undefined);
          } else {
            navigateRef.current(rawHref, tabIdAtLoad, 'real');
          }
        }
      });

      doc.addEventListener('submit', (ev) => {
        const form = ev.target as HTMLFormElement | null;
        if (!form) return;
        ev.preventDefault();
        const urlInput = form.querySelector('input[name="url"]') as HTMLInputElement | null;
        if (urlInput?.value) {
          const data = new FormData(form);
          const dest = new URL(urlInput.value);
          data.forEach((v, k) => {
            if (k !== 'url') dest.searchParams.set(k, String(v));
          });
          navigateRef.current(dest.toString(), tabIdAtLoad, 'real');
        }
      });
    } catch {
      // ignore sandbox access errors
    }
  };

  const toggleViewMode = (mode: ViewMode) => {
    if (!isExternal) {
      updateTab(active.id, { viewMode: mode });
      return;
    }
    updateTab(active.id, { viewMode: mode });
    if (mode === 'reader') {
      fetchReaderPage(active.id, currentUrl);
    } else {
      fetchRealPage(active.id, currentUrl);
    }
  };

  const addBookmark = () => {
    if (!currentUrl || bookmarks.some((b) => b.url === currentUrl)) return;
    setBookmarks((prev) => [...prev, { label: active.title.slice(0, 16) || currentUrl, url: currentUrl }]);
    setNotice('Page ajoutée aux Favoris.');
    window.setTimeout(() => setNotice(''), 2200);
  };

  const hydrateHistoryTarget = (target: string, idx: number) => {
    const ytId = extractYouTubeVideoId(target);
    if (ytId) {
      updateTab(active.id, {
        histIdx: idx,
        addressInput: target,
        error: null,
        pageData: null,
        renderedHtml: null,
        searchResults: null,
        ytVideoId: ytId,
        ytVideos: active.ytVideos || [],
        loading: false,
      });
      return;
    }
    const ytPortal = isYouTubePortalUrl(target);
    if (ytPortal.match) {
      updateTab(active.id, { histIdx: idx, addressInput: target, error: null });
      fetchYouTubeSearch(active.id, ytPortal.query || 'Windows XP retro');
      return;
    }
    updateTab(active.id, {
      histIdx: idx,
      addressInput: target,
      error: null,
      ytVideos: null,
      ytVideoId: null,
    });
    if (/^https?:\/\//i.test(target)) {
      if (active.viewMode === 'reader') fetchReaderPage(active.id, target);
      else fetchRealPage(active.id, target);
    } else if (target.startsWith('recherche.xp?')) {
      const { q, page } = parseSearchHistory(target);
      runLiveSearch(active.id, q, active.searchCat, page);
    } else {
      updateTab(active.id, { pageData: null, renderedHtml: null, searchResults: null, loading: false });
    }
  };

  const goBack = () => {
    if (active.histIdx <= 0) return;
    const idx = active.histIdx - 1;
    hydrateHistoryTarget(active.history[idx], idx);
  };

  const goForward = () => {
    if (active.histIdx >= active.history.length - 1) return;
    const idx = active.histIdx + 1;
    hydrateHistoryTarget(active.history[idx], idx);
  };

  const addTab = () => {
    const nt = makeTab('accueil.xp', tabs.length + 1);
    setTabs((prev) => [...prev, nt]);
    setActiveId(nt.id);
  };

  const closeTab = (id: string) => {
    if (tabs.length === 1) {
      navigate('accueil.xp', id);
      return;
    }
    const next = tabs.filter((t) => t.id !== id);
    setTabs(next);
    if (activeId === id) setActiveId(next[next.length - 1].id);
  };

  const renderHome = () => (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center gap-6 px-5 py-10">
      <div className="text-center">
        <div
          className="font-[var(--font-xp-display)] text-[44px] font-bold tracking-tight sm:text-[56px]"
          aria-label="GoogXP"
        >
          <span className="text-[#2563eb]">G</span>
          <span className="text-[#dc2626]">o</span>
          <span className="text-[#eab308]">o</span>
          <span className="text-[#2563eb]">g</span>
          <span className="text-[#16a34a]">X</span>
          <span className="text-[#dc2626]">P</span>
        </div>
        <p className="text-[12px] text-[#64748b]">
          {proxyStatus?.mode === 'external'
            ? `Proxy externe actif (${proxyStatus.ip}${proxyStatus.country ? ` · ${proxyStatus.country}` : ''} · 0 script distant)`
            : 'Navigateur isolé via relais serveur (0 script distant · 0 cookie · IP navigateur masquée)'}
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          navigate(active.query);
        }}
        className="w-full max-w-xl space-y-3"
      >
        <div className="flex items-center gap-2 rounded-full border border-[#cbd5e1] bg-white px-4 py-2.5 shadow-sm focus-within:border-[#2563eb] focus-within:ring-2 focus-within:ring-[#bfdbfe]">
          <Search className="h-4 w-4 shrink-0 text-[#64748b]" />
          <input
            type="text"
            autoFocus
            value={active.query}
            onChange={(e) => updateTab(active.id, { query: e.target.value })}
            placeholder="Rechercher n’importe quoi sur le web ou saisir une URL (lemonde.fr, github.com...)"
            className="w-full min-w-0 bg-transparent text-[14px] text-[#0f172a] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap justify-center gap-2.5">
          <button type="submit" className="xp-classic-btn px-5 py-1.5 text-[12.5px] font-bold">
            Recherche web privée
          </button>
          <button
            type="button"
            onClick={() => navigate('telecharger.xp')}
            className="xp-classic-btn px-4 py-1.5 text-[12.5px]"
          >
            Store .EXE & CubeCraft 3D
          </button>
          <button
            type="button"
            onClick={() => onOpenApp('vscode')}
            className="xp-classic-btn px-4 py-1.5 text-[12.5px] font-semibold text-[#1d4ed8]"
          >
            Créer une appli (VS Code XP)
          </button>
        </div>
      </form>

      <div className="grid w-full grid-cols-2 gap-2.5 pt-2 sm:grid-cols-4">
        {[
          { label: 'YouTube', url: 'youtube.xp', icon: 'media' as const },
          { label: 'GitHub', url: 'https://github.com', icon: 'terminal' as const },
          { label: 'fn.gg / Fortnite', url: 'https://www.fortnite.com', icon: 'games' as const },
          { label: 'CubeCraft 3D', url: 'telecharger.xp', icon: 'cubecraft' as const },
        ].map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => navigate(s.url)}
            className="flex flex-col items-center gap-1.5 rounded border border-[#e2e8f0] bg-[#f8fafc] p-3 text-[11.5px] font-medium text-[#1e293b] hover:border-[#93c5fd] hover:bg-[#eff6ff]"
          >
            <XpIcon name={s.icon} size={26} />
            <span className="truncate">{s.label}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const renderSearchResults = () => (
    <div className="mx-auto max-w-3xl space-y-4 p-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runLiveSearch(active.id, active.query, active.searchCat);
        }}
        className="flex flex-wrap items-center gap-3 border-b border-[#e2e8f0] pb-3"
      >
        <button
          type="button"
          onClick={() => navigate('accueil.xp')}
          className="font-[var(--font-xp-display)] text-[22px] font-bold tracking-tight"
        >
          <span className="text-[#2563eb]">G</span>
          <span className="text-[#dc2626]">o</span>
          <span className="text-[#eab308]">o</span>
          <span className="text-[#2563eb]">g</span>
          <span className="text-[#16a34a]">X</span>
          <span className="text-[#dc2626]">P</span>
        </button>
        <input
          type="text"
          value={active.query}
          onChange={(e) => updateTab(active.id, { query: e.target.value })}
          className="min-w-[180px] flex-1 rounded-full border border-[#cbd5e1] bg-white px-4 py-1.5 text-[13px] focus:border-[#2563eb] focus:outline-none"
        />
        <button type="submit" className="xp-classic-btn px-4 py-1.5 font-bold">
          Rechercher
        </button>
      </form>

      {/* Search Category Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#e2e8f0] pb-2 text-[12px]">
        {(
          [
            { id: 'all', label: 'Tout le web' },
            { id: 'web', label: 'Sites web' },
            { id: 'code', label: 'GitHub & Code' },
            { id: 'news', label: 'Actualités' },
            { id: 'wiki', label: 'Wikipédia' },
          ] as const
        ).map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => runLiveSearch(active.id, active.query, c.id, 1)}
            className={`border-b-2 px-3 py-1 font-medium transition-colors ${
              active.searchCat === c.id
                ? 'border-[#2563eb] font-bold text-[#1d4ed8]'
                : 'border-transparent text-[#475569] hover:text-[#0f172a]'
            }`}
          >
            {c.label}
          </button>
        ))}
        <span className="ml-auto text-[11px] text-[#15803d]">
          {active.searchResults?.length || 0} résultat(s) · IP masquée
        </span>
      </div>

      {active.searchResults && active.searchResults.length > 0 ? (
        <div className="space-y-4">
          {active.searchResults.map((item) => (
            <div key={item.url} className="space-y-0.5 border-b border-[#f1f5f9] pb-3">
              <div className="flex items-center gap-2 truncate text-[11px] text-[#166534]">
                <span className="font-semibold">{item.source}</span>
                <span className="truncate text-[#64748b]">{item.url}</span>
              </div>
              <button
                type="button"
                onClick={() => navigate(item.url, active.id, 'real')}
                className="text-left text-[16px] font-bold text-[#1d4ed8] hover:underline"
              >
                {item.title}
              </button>
              <p className="text-[12.5px] leading-relaxed text-[#475569]">{item.snippet}</p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => navigate(item.url, active.id, 'reader')}
                  className="text-[11px] text-[#475569] underline hover:text-[#1d4ed8]"
                >
                  Ouvrir en mode Lecture XP
                </button>
              </div>
            </div>
          ))}

          {/* Multi-page Google-style pagination strip */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-[#e2e8f0] pt-4 text-[12.5px]">
            <button
              type="button"
              disabled={active.searchPage <= 1}
              onClick={() => runLiveSearch(active.id, active.query, active.searchCat, active.searchPage - 1)}
              className="xp-classic-btn px-3 py-1 font-medium disabled:opacity-45"
            >
              ← Précédent
            </button>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => runLiveSearch(active.id, active.query, active.searchCat, p)}
                className={`rounded px-2.5 py-1 font-bold ${
                  active.searchPage === p
                    ? 'bg-[#2563eb] text-white'
                    : 'text-[#1d4ed8] hover:bg-[#eff6ff]'
                }`}
              >
                {p}
              </button>
            ))}
            <button
              type="button"
              disabled={!active.hasMoreResults}
              onClick={() => runLiveSearch(active.id, active.query, active.searchCat, active.searchPage + 1)}
              className="xp-classic-btn px-3 py-1 font-medium disabled:opacity-45"
            >
              Suivant →
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded border border-[#e2e8f0] bg-[#f8fafc] p-6 text-center text-[#475569]">
          Aucun résultat pour « {active.query} ». Essayez d’autres mots-clés ou saisissez directement une adresse comme{' '}
          <button type="button" onClick={() => navigate('https://www.lemonde.fr')} className="font-bold text-[#1d4ed8] underline">
            lemonde.fr
          </button>.
        </div>
      )}
    </div>
  );

  const renderStore = () => (
    <div className="mx-auto max-w-3xl space-y-5 p-5">
      <div className="rounded border border-[#8fb2e6] bg-gradient-to-r from-[#0e4cb8] to-[#267ee3] p-4 text-white">
        <h1 className="text-[20px] font-bold">Store d’applications & .EXE virtuels</h1>
        <p className="mt-1 text-[12.5px] text-blue-100">
          {INSTALLABLE_PACKAGES.length} logiciels et jeux prêts à installer dans C:\Program Files\.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {INSTALLABLE_PACKAGES.map((pkg) => {
          const done = installedPkgIds.includes(pkg.id);
          return (
            <div key={pkg.id} className="flex flex-col justify-between gap-2 rounded border border-[#c8d4e6] bg-[#f8fbff] p-3">
              <div className="flex items-start gap-2.5">
                <XpIcon name={pkg.iconType} size={32} />
                <div className="min-w-0">
                  <div className="font-bold text-[#0c3c94]">{pkg.name}</div>
                  <div className="text-[11px] text-[#64748b]">{pkg.category} · v{pkg.version} · {pkg.sizeKb} Ko</div>
                  <p className="mt-1 text-[11.5px] text-[#334155]">{pkg.description}</p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                {onSaveStoreSetup && (
                  <button
                    type="button"
                    onClick={() => {
                      const slug = pkg.name.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'App';
                      onSaveStoreSetup(pkg);
                      setNotice(`« ${slug}_Setup.exe » enregistré dans C:\\Téléchargements\\ !`);
                      setNoticeDownloadBtn(true);
                    }}
                    className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px]"
                    title="Enregistrer le fichier d’installation dans C:\Téléchargements\"
                  >
                    <Download className="h-3.5 w-3.5 text-[#1d57b8]" />
                    <span>Télécharger</span>
                  </button>
                )}
                {done ? (
                  <button type="button" onClick={() => onOpenApp(pkg.appId, pkg.payload)} className="xp-classic-btn px-3 py-1 text-[11.5px] font-semibold text-[#1c6b22]">
                    Ouvrir
                  </button>
                ) : (
                  <button type="button" onClick={() => onDownloadAndInstall(pkg)} className="xp-classic-btn inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-bold">
                    <Download className="h-3.5 w-3.5 text-[#1d57b8]" />
                    <span>Installer .exe</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderMuseum = () => (
    <div className="mx-auto max-w-3xl space-y-5 p-5">
      <h1 className="border-b-2 border-[#0e4cb8] pb-2 text-[22px] font-bold text-[#0c2d5c]">
        Musée de l’informatique familiale (1990 – 2003)
      </h1>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="overflow-hidden rounded border border-[#cbd5e1] bg-white">
          <img src={ASSETS.retroDesk} alt="Poste informatique beige de 1999" referrerPolicy="no-referrer" className="h-52 w-full object-cover" />
          <div className="p-3 text-[11.5px] text-[#475569]">
            Poste de bureau 1999 : écran cathodique CRT, clavier mécanique et pile de disquettes 3,5 pouces.
          </div>
        </div>
        <div className="space-y-3 text-[12.5px] leading-relaxed text-[#1e293b]">
          <div className="rounded border border-[#d6e0f0] bg-[#f4f7fc] p-3">
            <div className="font-bold text-[#0e4cb8]">1995 — Le bouton Démarrer</div>
            <p>La barre des tâches, le multitâche et l’écran de veille Champ d’étoiles deviennent iconiques.</p>
          </div>
          <div className="rounded border border-[#d6e0f0] bg-[#f4f7fc] p-3">
            <div className="font-bold text-[#0e4cb8]">1998 — L’ère du modem 56k</div>
            <p>Les premiers portails web et la navigation légère sans pisteurs envahissants.</p>
          </div>
          <div className="rounded border border-[#d6e0f0] bg-[#f4f7fc] p-3">
            <div className="font-bold text-[#0e4cb8]">2001 — L’interface lumineuse</div>
            <p>Collines vertes, fenêtres arrondies bleues et lecteur audio à visualiseurs intégrés.</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px]">
      {/* Multi-Tabs Strip */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#b9b5aa] bg-[#d8d5c7] px-2 pt-1">
        {tabs.map((t) => {
          const isAct = t.id === active.id;
          return (
            <div
              key={t.id}
              onClick={() => setActiveId(t.id)}
              className={`flex max-w-[175px] cursor-pointer items-center gap-1.5 rounded-t-[4px] border border-b-0 px-2.5 py-1 text-[11.5px] ${
                isAct
                  ? 'border-[#7f9db9] bg-[#f4f2e8] font-bold text-[#111827]'
                  : 'border-transparent bg-[#cbc8ba] text-[#374151] hover:bg-[#e2dfd2]'
              }`}
            >
              <Globe className="h-3 w-3 shrink-0 text-[#1d57b8]" />
              <span className="truncate">{t.title}</span>
              {t.ytVideoId && (
                <Volume2 className="h-3 w-3 shrink-0 animate-pulse text-[#dc2626]" aria-label="Vidéo en lecture" />
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(t.id);
                }}
                className="ml-0.5 rounded p-0.5 hover:bg-black/10"
                aria-label="Fermer l’onglet"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={addTab}
          className="mb-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-black/10"
          title="Nouvel onglet"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#c5c2b8] bg-[#f4f2e8] px-2 py-1">
        <button type="button" onClick={goBack} disabled={active.histIdx === 0} className="xp-classic-btn p-1" title="Précédente">
          <ArrowLeft className="h-4 w-4 text-[#238f1a]" />
        </button>
        <button type="button" onClick={goForward} disabled={active.histIdx >= active.history.length - 1} className="xp-classic-btn p-1" title="Suivante">
          <ArrowRight className="h-4 w-4 text-[#238f1a]" />
        </button>
        <button type="button" onClick={() => navigate(currentUrl)} className="xp-classic-btn p-1" title="Actualiser">
          <RotateCw className={`h-4 w-4 text-[#1d57b8] ${active.loading ? 'animate-spin' : ''}`} />
        </button>
        <button type="button" onClick={() => navigate('accueil.xp')} className="xp-classic-btn p-1" title="Accueil GoogXP">
          <Home className="h-4 w-4 text-[#1d57b8]" />
        </button>
        <button type="button" onClick={addBookmark} className="xp-classic-btn p-1" title="Ajouter aux favoris">
          <Star className="h-4 w-4 text-[#d97706]" />
        </button>

        {isExternal && (
          <>
            <div className="mx-1 h-5 w-px bg-[#c9c6bc]" />
            <button
              type="button"
              onClick={() => toggleViewMode('real')}
              className={`xp-classic-btn inline-flex items-center gap-1 px-2 py-0.5 text-[11px] ${
                active.viewMode === 'real' ? 'font-bold ring-1 ring-[#2563eb]' : ''
              }`}
              title="Affiche le vrai site avec son CSS et ses images (scripts bloqués)"
            >
              <LayoutTemplate className="h-3.5 w-3.5 text-[#1d57b8]" />
              <span className="hidden sm:inline">Rendu réel</span>
            </button>
            <button
              type="button"
              onClick={() => toggleViewMode('reader')}
              className={`xp-classic-btn inline-flex items-center gap-1 px-2 py-0.5 text-[11px] ${
                active.viewMode === 'reader' ? 'font-bold ring-1 ring-[#2563eb]' : ''
              }`}
              title="Vue lecture simplifiée + détection de téléchargements"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#4b5563]" />
              <span className="hidden sm:inline">Lecture XP</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => void rotateIdentity()}
          disabled={rotatingIdentity}
          className="xp-classic-btn ml-auto inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#6b21a8]"
          title="Nouvelle identité : change le nœud de sortie, le profil navigateur et vide le cache serveur"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${rotatingIdentity ? 'animate-spin' : ''}`} />
          <span className="hidden md:inline">Nouvelle identité</span>
        </button>

        <button
          type="button"
          onClick={() => setShieldOpen((v) => !v)}
          className={`xp-classic-btn inline-flex items-center gap-1 px-2 py-0.5 text-[11.5px] font-semibold ${
            proxyStatus?.mode === 'external' ? 'text-[#15803d]' : 'text-[#5b21b6]'
          } ${shieldOpen ? 'ring-1 ring-[#7c3aed]' : ''}`}
          title="Ouvrir le panneau Proxy réel & Vérification IP"
        >
          <Shield className={`h-3.5 w-3.5 ${proxyStatus?.mode === 'external' ? 'text-[#16a34a]' : 'text-[#7c3aed]'}`} />
          <span className="hidden sm:inline">
            {proxyStatus?.mode === 'external'
              ? `Proxy Réel ${proxyStatus.countryCode || proxyStatus.ip}`
              : `Proxy ${proxyStatus?.countryCode ? `(${proxyStatus.countryCode})` : 'Relais'} (${totalTrackersBlocked})`}
          </span>
        </button>
      </div>

      {/* Address Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          navigate(active.addressInput);
        }}
        className="flex items-center gap-2 border-b border-[#b9b5aa] bg-[#f4f2e8] px-2 py-1"
      >
        <span className="shrink-0 text-[11.5px] text-[#555]">Adresse</span>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-[2px] border border-[#7f9db9] bg-white px-2 py-0.5">
          {isExternal ? <Lock className="h-3.5 w-3.5 shrink-0 text-[#15803d]" /> : <Globe className="h-3.5 w-3.5 shrink-0 text-[#1d57b8]" />}
          <input
            type="text"
            value={active.addressInput}
            onChange={(e) => updateTab(active.id, { addressInput: e.target.value })}
            className="w-full min-w-0 bg-transparent text-[12px] text-[#111] focus:outline-none"
          />
        </div>
        <button type="submit" className="xp-classic-btn px-3 py-0.5 font-medium">Aller</button>
      </form>

      {/* Bookmarks Bar */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#d4d0c3] bg-[#eeebe0] px-2 py-1 text-[11px]">
        {bookmarks.map((bm) => (
          <button
            key={bm.url}
            type="button"
            onClick={() => navigate(bm.url)}
            className="shrink-0 rounded px-2 py-0.5 text-[#1e3a5f] hover:bg-[#cfe0fc]"
          >
            {bm.label}
          </button>
        ))}
      </div>

      {shieldOpen && (
        <div className="space-y-2.5 border-b border-[#c4b5fd] bg-[#f5f3ff] px-3 py-2.5 text-[11.5px] text-[#3b0764]">
          {/* Real verified route diagram */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
              <span className="rounded border border-[#a78bfa] bg-white px-2 py-0.5 font-bold">Votre navigateur</span>
              <ArrowRightCircle className="h-3.5 w-3.5 text-[#7c3aed]" />
              <span className="rounded border border-[#a78bfa] bg-white px-2 py-0.5">Relais Serveur #{circuitNonce % 97}</span>
              {proxyStatus?.mode === 'external' && proxyStatus.proxyHost && (
                <>
                  <ArrowRightCircle className="h-3.5 w-3.5 text-[#16a34a]" />
                  <span className="rounded border border-[#22c55e] bg-[#dcfce7] px-2 py-0.5 font-bold text-[#14532d]">
                    {proxyStatus.proxyHost}
                  </span>
                </>
              )}
              <ArrowRightCircle className="h-3.5 w-3.5 text-[#7c3aed]" />
              <span className="rounded border border-[#cbd5e1] bg-white px-2 py-0.5 text-[#334155]">Site web</span>
            </div>
            <span className="tabular-nums text-[11px] font-bold text-[#15803d]">
              Pisteurs bloqués : {totalTrackersBlocked}
            </span>
          </div>

          {/* Real verified exit IP readout */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#ddd6fe] bg-white px-2.5 py-1.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#1e293b]">
              <span>
                <strong>Mode :</strong>{' '}
                <span className={proxyStatus?.mode === 'external' ? 'font-bold text-[#15803d]' : 'font-bold text-[#5b21b6]'}>
                  {proxyStatus?.mode === 'external' ? 'Proxy externe réel' : 'Relais serveur'}
                </span>
              </span>
              <span>
                <strong>IP de sortie réelle :</strong>{' '}
                <span className="font-mono font-bold">{proxyBusy && !proxyStatus ? 'Vérification...' : proxyStatus?.ip || '—'}</span>
              </span>
              {proxyStatus?.country && (
                <span>
                  <strong>Pays :</strong> {proxyStatus.country}
                  {proxyStatus.city ? ` (${proxyStatus.city})` : ''}
                </span>
              )}
              {proxyStatus?.latencyMs ? (
                <span className="tabular-nums text-[#64748b]">{proxyStatus.latencyMs} ms</span>
              ) : null}
              {proxyStatus?.error && (
                <span className="text-[#b91c1c]">{proxyStatus.error}</span>
              )}
            </div>
            <button
              type="button"
              disabled={proxyBusy}
              onClick={() => void checkProxyStatus()}
              className="xp-classic-btn inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${proxyBusy ? 'animate-spin' : ''}`} />
              <span>Vérifier l’IP réelle</span>
            </button>
          </div>

          {/* Real External Proxy URL Connector */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void applyCustomProxy(proxyInput);
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={proxyInput}
              onChange={(e) => setProxyInput(e.target.value)}
              placeholder="Proxy réel : http://host:port, socks5://host:port ou socks5h://127.0.0.1:9050 (Tor)"
              className="min-w-[220px] flex-1 rounded border border-[#a78bfa] bg-white px-2 py-1 font-mono text-[11px] text-[#0f172a] focus:outline-none"
            />
            <button
              type="submit"
              disabled={proxyBusy || !proxyInput.trim()}
              className="xp-classic-btn px-3 py-1 text-[11px] font-bold text-[#14532d] disabled:opacity-50"
            >
              {proxyBusy ? 'Test...' : 'Connecter'}
            </button>
            {proxyStatus?.mode === 'external' && (
              <button
                type="button"
                disabled={proxyBusy}
                onClick={() => {
                  setProxyInput('');
                  void applyCustomProxy('');
                }}
                className="xp-classic-btn px-2.5 py-1 text-[11px] text-[#991b1b]"
              >
                Déconnecter
              </button>
            )}
          </form>

          <div className="text-[10px] text-[#5b21b6]">
            Aucune localisation simulée : l’IP et le pays ci-dessus sont réellement vérifiés via ipwho.is / ipify. Toute la navigation, les images, le CSS et les téléchargements passent par le relais serveur (et par votre proxy HTTP/HTTPS/SOCKS5/Tor s’il est connecté).
          </div>

          {/* Controls row */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <label className="inline-flex items-center gap-1.5 text-[11px]">
              <span className="font-semibold">Langue HTTP :</span>
              <select
                value={circuit}
                onChange={(e) => {
                  const next = e.target.value as CircuitId;
                  setCircuit(next);
                  setCircuitNonce(Math.floor(1000 + Math.random() * 9000));
                  if (isExternal) {
                    if (active.viewMode === 'reader') void fetchReaderPage(active.id, currentUrl, next);
                    else void fetchRealPage(active.id, currentUrl, { noCache: true, circuitOverride: next });
                  }
                }}
                className="rounded border border-[#a78bfa] bg-white px-1.5 py-0.5 text-[11px]"
              >
                {CIRCUIT_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>{o.id.toUpperCase()} ({o.label.split(' ')[0]})</option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-[11px]">
              <span className="font-semibold">Empreinte :</span>
              <select
                value={uaProfile}
                onChange={(e) => setUaProfile(e.target.value as UaProfile)}
                className="rounded border border-[#a78bfa] bg-white px-1.5 py-0.5 text-[11px]"
              >
                <option value="tor">Profil Tor ESR</option>
                <option value="firefox">Firefox 128</option>
                <option value="chrome">Chrome 128</option>
              </select>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#ddd6fe] bg-white px-2 py-0.5 text-[11px]">
              <input
                type="checkbox"
                checked={blockImages}
                onChange={(e) => {
                  const next = e.target.checked;
                  setBlockImages(next);
                  if (isExternal && active.viewMode === 'real') {
                    void fetchRealPage(active.id, currentUrl, { noCache: true, noImgOverride: next });
                  }
                }}
              />
              <span>Bloquer images/pixels</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#ddd6fe] bg-white px-2 py-0.5 text-[11px]">
              <input type="checkbox" checked={privateMode} onChange={(e) => setPrivateMode(e.target.checked)} />
              <EyeOff className="h-3 w-3" />
              <span>Session privée</span>
            </label>

            <button
              type="button"
              onClick={() => void eraseSession()}
              className="xp-classic-btn ml-auto inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] text-[#991b1b]"
            >
              <Trash2 className="h-3 w-3" />
              <span>Effacer la session</span>
            </button>
          </div>

          {/* Direct anonymous file download bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = quickDlUrl.trim();
              if (!clean) return;
              const target = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
              void downloadFileViaProxy(target);
              setQuickDlUrl('');
            }}
            className="flex flex-wrap items-center gap-2 border-t border-[#ddd6fe] pt-2"
          >
            <Download className="h-3.5 w-3.5 shrink-0 text-[#5b21b6]" />
            <input
              type="text"
              value={quickDlUrl}
              onChange={(e) => setQuickDlUrl(e.target.value)}
              placeholder="Coller un lien direct à télécharger anonymement dans C:\Téléchargements\..."
              className="min-w-[180px] flex-1 rounded border border-[#a78bfa] bg-white px-2 py-0.5 text-[11px] text-[#0f172a] focus:outline-none"
            />
            <button type="submit" className="xp-classic-btn px-2.5 py-0.5 text-[11px] font-bold text-[#4c1d95]">
              Télécharger
            </button>
          </form>
        </div>
      )}

      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#93c5fd] bg-[#eff6ff] px-3 py-1 text-[11.5px] font-medium text-[#1e40af]">
          <span>{notice}</span>
          <div className="flex items-center gap-1.5">
            {noticeDownloadBtn && (
              <button
                type="button"
                onClick={() => {
                  onOpenApp('explorer', { path: 'dir-downloads' });
                }}
                className="xp-classic-btn inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-[#0c3c94]"
              >
                <span>Ouvrir C:\Téléchargements\</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setNotice('');
                setNoticeDownloadBtn(false);
              }}
              className="px-1 text-[11px] text-[#1e40af] hover:underline"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Main Content — ALL tabs stay mounted so YouTube videos & audio keep playing seamlessly across tab switches */}
      <div className="relative min-h-0 flex-1 overflow-hidden bg-white">
        {tabs.map((tab) => {
          const isAct = tab.id === active.id;
          const tabUrl = tab.history[tab.histIdx] || 'accueil.xp';
          const tabIsLocalHtml = Boolean(tab.localFileId && tab.localHtml !== null);
          const tabIsYouTube = Boolean(tab.ytVideoId || tab.ytVideos !== null);
          const tabIsExternal = !tabIsLocalHtml && !tabIsYouTube && (tabUrl.startsWith('http://') || tabUrl.startsWith('https://'));

          return (
            <div
              key={tab.id}
              aria-hidden={!isAct}
              className={
                isAct
                  ? 'relative flex h-full w-full flex-col overflow-hidden bg-white'
                  : 'pointer-events-none invisible absolute inset-0 h-full w-full overflow-hidden'
              }
            >
              {tab.error ? (
                <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center gap-3 p-8 text-center">
                  <AlertTriangle className="h-9 w-9 text-[#d97706]" />
                  <h2 className="text-[16px] font-bold text-[#1f2937]">Accès bloqué ou indisponible</h2>
                  <p className="text-[12.5px] text-[#4b5563]">{tab.error}</p>
                  <button type="button" onClick={() => navigate('accueil.xp', tab.id)} className="xp-classic-btn px-4 py-1.5 font-medium">
                    Retour à GoogXP
                  </button>
                </div>
              ) : tabIsYouTube ? (
                <div className="flex h-full flex-col bg-[#0f172a] text-white">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      fetchYouTubeSearch(tab.id, tab.ytQuery);
                    }}
                    className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#18181b] px-3 py-2"
                  >
                    <span className="rounded bg-[#dc2626] px-2 py-0.5 text-[12px] font-bold tracking-tight">YouTube XP</span>
                    <input
                      type="text"
                      value={tab.ytQuery}
                      onChange={(e) => updateTab(tab.id, { ytQuery: e.target.value })}
                      placeholder="Rechercher une vidéo YouTube..."
                      className="min-w-[160px] flex-1 rounded border border-white/20 bg-[#09090b] px-3 py-1 text-[12.5px] text-white focus:border-[#ef4444] focus:outline-none"
                    />
                    <button type="submit" className="rounded bg-[#dc2626] px-3 py-1 text-[12px] font-bold text-white hover:bg-[#b91c1c]">
                      Rechercher
                    </button>
                    {tab.ytVideoId && (
                      <button
                        type="button"
                        onClick={() => updateTab(tab.id, { ytVideoId: null, title: `YouTube — ${tab.ytQuery}`.slice(0, 26) })}
                        className="rounded border border-white/20 px-2.5 py-1 text-[11.5px] hover:bg-white/10"
                      >
                        Fermer la vidéo
                      </button>
                    )}
                  </form>

                  {tab.ytVideoId && (
                    <div className="relative w-full shrink-0 bg-black" style={{ aspectRatio: '16 / 9', maxHeight: '58%' }}>
                      <iframe
                        key={`yt-${tab.id}-${tab.ytVideoId}`}
                        title={`Lecteur YouTube XP (${tab.id})`}
                        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(tab.ytVideoId)}?rel=0`}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                        className="h-full w-full border-0"
                      />
                    </div>
                  )}

                  <div className="xp-scroll min-h-0 flex-1 overflow-y-auto p-3">
                    {tab.loading ? (
                      <div className="flex h-32 items-center justify-center gap-2 text-slate-300">
                        <Loader2 className="h-5 w-5 animate-spin text-[#ef4444]" />
                        <span>Recherche des vidéos YouTube...</span>
                      </div>
                    ) : tab.ytVideos && tab.ytVideos.length > 0 ? (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {tab.ytVideos.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              const watchUrl = `https://www.youtube.com/watch?v=${v.id}`;
                              const nextHist = [...tab.history.slice(0, tab.histIdx + 1), watchUrl];
                              updateTab(tab.id, {
                                history: nextHist,
                                histIdx: nextHist.length - 1,
                                ytVideoId: v.id,
                                addressInput: watchUrl,
                                title: v.title.slice(0, 26),
                              });
                            }}
                            className={`group flex flex-col overflow-hidden rounded border text-left transition-colors ${
                              tab.ytVideoId === v.id
                                ? 'border-[#ef4444] bg-[#27272a]'
                                : 'border-white/10 bg-[#18181b] hover:border-white/30'
                            }`}
                          >
                            <div className="relative aspect-video w-full overflow-hidden bg-black">
                              <img
                                src={v.thumb}
                                alt={v.title}
                                loading="lazy"
                                className="h-full w-full object-cover transition-transform group-hover:scale-105"
                              />
                              {v.duration && (
                                <span className="absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                                  {v.duration}
                                </span>
                              )}
                            </div>
                            <div className="space-y-0.5 p-2">
                              <div className="line-clamp-2 text-[12px] font-bold leading-snug text-white">{v.title}</div>
                              <div className="truncate text-[11px] text-slate-400">
                                {v.channel} {v.views ? `· ${v.views}` : ''}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="p-6 text-center text-[12.5px] text-slate-300">
                        Tapez une recherche ci-dessus (ex. musique, Minecraft, Fortnite, Windows XP) pour regarder des vidéos directement dans GoogXP. La lecture continue même si vous changez d’onglet !
                      </div>
                    )}
                  </div>
                </div>
              ) : tab.searchResults !== null ? (
                isAct ? <div className="xp-scroll h-full overflow-y-auto">{renderSearchResults()}</div> : null
              ) : tabIsLocalHtml ? (
                <div className="flex h-full flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#93c5fd] bg-[#eff6ff] px-3 py-1 text-[11px] text-[#1e3a8a]">
                    <span>Page HTML locale rendue en bac à sable isolé (sans accès à vos données).</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateTab(tab.id, { allowLocalJs: !tab.allowLocalJs })}
                        className={`xp-classic-btn px-2 py-0.5 text-[10.5px] ${tab.allowLocalJs ? 'font-bold text-[#15803d]' : ''}`}
                      >
                        JS isolé : {tab.allowLocalJs ? 'Activé' : 'Bloqué'}
                      </button>
                      <button
                        type="button"
                        onClick={() => tab.localFileId && onOpenApp('notepad', { fileId: tab.localFileId })}
                        className="xp-classic-btn px-2 py-0.5 text-[10.5px]"
                      >
                        Éditer le code HTML
                      </button>
                    </div>
                  </div>
                  <iframe
                    key={`local-${tab.id}-${tab.localFileId}-${tab.allowLocalJs}`}
                    title={`Fichier local : ${tab.title}`}
                    srcDoc={tab.localHtml || ''}
                    sandbox={tab.allowLocalJs ? 'allow-scripts allow-forms' : 'allow-forms'}
                    referrerPolicy="no-referrer"
                    className="h-full w-full flex-1 border-0 bg-white"
                  />
                </div>
              ) : !tabIsExternal ? (
                isAct ? (
                  <div className="xp-scroll h-full overflow-y-auto">
                    {tabUrl === 'telecharger.xp' ? renderStore() : tabUrl === 'musee.xp' ? renderMuseum() : renderHome()}
                  </div>
                ) : null
              ) : tab.viewMode === 'real' ? (
                tab.loading && !tab.renderedHtml ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 text-[#475569]">
                    <Loader2 className="h-7 w-7 animate-spin text-[#7c3aed]" />
                    <p className="text-[13px] font-medium">Chargement anonyme via {activeCircuitInfo.exit}...</p>
                  </div>
                ) : tab.renderedHtml ? (
                  <div className="relative flex h-full flex-col">
                    {tab.loading && (
                      <div className="pointer-events-none absolute top-0 right-0 left-0 z-10 flex items-center gap-2 border-b border-[#c4b5fd] bg-[#f5f3ff]/95 px-3 py-1 text-[11.5px] text-[#5b21b6]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Relais anonyme en cours ({activeCircuitInfo.exit})...</span>
                      </div>
                    )}
                    <iframe
                      ref={(el) => {
                        iframeRefs.current[tab.id] = el;
                      }}
                      key={`${tab.id}-${tab.frameVersion}`}
                      title={`Page isolée : ${tabUrl}`}
                      srcDoc={tab.renderedHtml}
                      sandbox="allow-same-origin allow-forms"
                      referrerPolicy="no-referrer"
                      onLoad={() => handleIframeLoad(tab.id)}
                      className="h-full w-full flex-1 border-0 bg-white"
                    />
                  </div>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-[#475569]">
                    <Loader2 className="h-7 w-7 animate-spin text-[#7c3aed]" />
                    <p className="text-[13px]">Connexion au relais visuel isolé...</p>
                  </div>
                )
              ) : tab.loading ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-[#475569]">
                  <Loader2 className="h-7 w-7 animate-spin text-[#1d57b8]" />
                  <p className="text-[13px] font-medium">Chargement du mode Lecture XP...</p>
                </div>
              ) : tab.pageData ? (
                <div className="xp-scroll h-full overflow-y-auto">
                  <article className="mx-auto max-w-3xl space-y-4 p-5 text-[#1e293b]">
                    <header className="border-b border-[#cbd5e1] pb-3">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#15803d]">
                        <span className="font-semibold">{tab.pageData.maskedRoute}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tab.pageData.https ? 'HTTPS vérifié' : 'HTTP'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{tab.pageData.blockedTrackers} script(s)/pisteur(s) bloqués</span>
                      </div>
                      <h1 className="mt-1 text-[22px] font-bold text-[#0f172a]">{tab.pageData.title}</h1>
                      {tab.pageData.description && <p className="mt-1 text-[13px] text-[#475569]">{tab.pageData.description}</p>}
                    </header>

                    {tab.pageData.downloads.length > 0 && (
                      <div className="rounded border border-[#93c5fd] bg-[#eff6ff] p-3">
                        <div className="mb-1.5 text-[12px] font-bold text-[#1e3a8a]">Téléchargements détectés (capturés en quarantaine VM)</div>
                        <div className="flex flex-wrap gap-2">
                          {tab.pageData.downloads.map((d) => (
                            <button
                              key={d.href}
                              type="button"
                              onClick={() => {
                                const suggested = d.name.endsWith(`.${d.ext.toLowerCase()}`)
                                  ? d.name
                                  : `${d.name}.${d.ext.toLowerCase()}`;
                                void downloadFileViaProxy(d.href, suggested);
                              }}
                              className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px]"
                            >
                              <Download className="h-3.5 w-3.5 text-[#1d57b8]" />
                              <span>{d.name} ({d.ext})</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-3 leading-relaxed">
                      {tab.pageData.blocks.map((b, i) => {
                        if (b.type === 'h1') return <h2 key={i} className="pt-2 text-[19px] font-bold text-[#0c2d5c]">{b.text}</h2>;
                        if (b.type === 'h2') return <h3 key={i} className="pt-1.5 text-[16px] font-bold text-[#1e3a8a]">{b.text}</h3>;
                        if (b.type === 'h3') return <h4 key={i} className="text-[14px] font-bold text-[#1f2937]">{b.text}</h4>;
                        if (b.type === 'quote') return <blockquote key={i} className="rounded bg-[#f8fafc] p-3 italic text-[#475569]">{b.text}</blockquote>;
                        if (b.type === 'li') return <div key={i} className="pl-4 text-[13px]">• {b.text}</div>;
                        if (b.type === 'img' && b.src) {
                          return (
                            <figure key={i} className="my-2">
                              <img src={b.src} alt={b.alt || 'Image'} loading="lazy" className="max-h-72 max-w-full rounded border border-[#cbd5e1] object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                            </figure>
                          );
                        }
                        return (
                          <p key={i} className="text-[13px] text-[#1f293b]">
                            {b.text}
                            {b.links && b.links.length > 0 && (
                              <span className="ml-1.5 inline-flex flex-wrap gap-1.5">
                                {b.links.slice(0, 3).map((lk) => (
                                  <button key={lk.href} type="button" onClick={() => navigate(lk.href, tab.id)} className="text-[12px] text-[#1d4ed8] underline">
                                    [{lk.label}]
                                  </button>
                                ))}
                              </span>
                            )}
                          </p>
                        );
                      })}
                    </div>
                  </article>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between border-t border-[#c5c2b8] bg-[#ece9d8] px-3 py-1 text-[11px] text-[#4b5563]">
        <span>
          {active.loading
            ? `Chargement via ${activeCircuitInfo.exit}...`
            : isExternal
              ? active.viewMode === 'real'
                ? `Rendu réel anonyme · ${activeCircuitInfo.exit}`
                : `Mode Lecture XP · ${activeCircuitInfo.exit}`
              : 'Prêt'}
        </span>
        <span className="flex items-center gap-1 text-[#5b21b6]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#7c3aed]" />
          {privateMode ? 'Session privée · ' : ''}Relais anonyme ({uaProfile.toUpperCase()})
        </span>
      </div>
    </div>
  );
}
