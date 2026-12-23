import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  FolderUp,
  FilePlus,
  Rocket,
  Trash2,
  Play,
  Code2,
  Eye,
  CheckCircle2,
  Download,
  ImagePlus,
  Sparkles,
  FileCode2,
  FileText,
  Plus,
  Lock,
  Columns2,
  Terminal,
  Search,
  RefreshCw,
  Package,
  X,
  AlertTriangle,
  Gamepad2,
  Layers,
  Calculator,
  Wand2,
  MousePointerClick,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { AppId, CustomAppRecord, VfsNode, WindowState } from '../os/types';
import { bundleCustomHtmlApp, guessMimeType, isTextFileName } from '../os/customAppBundler';
import {
  analyzeCodeDiagnostics,
  applyDetectedExtension,
  CodeSuggestion,
  detectLanguageFromCode,
  getAutoCloseTag,
  getAutocompleteSuggestions,
  injectHtmlScript,
  POINTER_LOCK_SCRIPT,
} from '../os/codeAssist';
import { formatBytes } from '../os/vfs';
import { playDingSound, playErrorSound } from '../os/sound';
import { XpIcon } from '../components/XpIcons';

export interface DraftProjectFile {
  path: string;
  name: string;
  mimeType: string;
  size: number;
  isText: boolean;
  textContent?: string;
  blob?: Blob;
}

export interface PublishCustomAppPayload {
  id?: string;
  name: string;
  description: string;
  version?: string;
  publisher?: string;
  category?: string;
  pointerLock?: boolean;
  storeAppId?: string;
  iconType: CustomAppRecord['iconType'];
  customIconDataUrl?: string;
  entryFilePath: string;
  files: DraftProjectFile[];
}

interface VsCodeXpAppProps {
  customApps: CustomAppRecord[];
  nodes: VfsNode[];
  editCustomAppId?: string;
  onPublishApp: (payload: PublishCustomAppPayload) => Promise<CustomAppRecord | null>;
  onDeleteCustomApp: (appId: string) => void;
  onOpenApp: (appId: AppId, payload?: WindowState['payload']) => void;
  onLogEvent?: (source: string, level: 'info' | 'warning' | 'error', message: string) => void;
}

interface ConsoleEntry {
  id: number;
  level: 'log' | 'warn' | 'error';
  text: string;
  time: string;
}

const ICON_CHOICES: Array<{ id: CustomAppRecord['iconType']; label: string }> = [
  { id: 'games', label: 'Jeu' },
  { id: 'cubecraft', label: '3D' },
  { id: 'browser', label: 'Web' },
  { id: 'media', label: 'Média' },
  { id: 'paint', label: 'Dessin' },
  { id: 'python', label: 'Python' },
  { id: 'terminal', label: 'Terminal' },
  { id: 'notepad', label: 'Éditeur' },
  { id: 'calculator', label: 'Calcul' },
  { id: 'archiver', label: 'Archive' },
  { id: 'defender', label: 'Sécurité' },
  { id: 'customApp', label: 'Cube' },
];

const CONSOLE_BRIDGE_SCRIPT = `<script>(function(){
  function send(level, args){
    try{
      var msg = Array.prototype.slice.call(args).map(function(a){
        if(a instanceof Error) return a.message || String(a);
        if(typeof a === 'object'){ try { return JSON.stringify(a); } catch(e){ return String(a); } }
        return String(a);
      }).join(' ');
      parent.postMessage({ type: 'vscode-xp-console', level: level, text: msg }, '*');
    }catch(e){}
  }
  ['log','warn','error'].forEach(function(lv){
    var orig = console[lv];
    console[lv] = function(){ send(lv, arguments); if(orig) orig.apply(console, arguments); };
  });
  window.addEventListener('error', function(e){
    send('error', [e.message + (e.lineno ? ' (ligne ' + e.lineno + ')' : '')]);
  });
})();</script>`;

function makeExampleFiles(templateId: 'starter' | 'game' | 'xp-tool' | 'tabs', appName: string, desc: string): DraftProjectFile[] {
  const safeName = appName.trim() || 'Mon Appli XP';
  const safeDesc = desc.trim() || 'Créée avec VS Code XP.';

  if (templateId === 'game') {
    const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>${safeName}</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="hud">
    <span><strong>${safeName}</strong></span>
    <span>Score : <strong id="score">0</strong></span>
    <button id="restart">Rejouer</button>
  </div>
  <canvas id="game" width="520" height="340"></canvas>
  <p class="hint">Flèches gauche/droite ou souris pour déplacer la raquette.</p>
  <script src="game.js"></script>
</body>
</html>`;
    const css = `*{box-sizing:border-box}body{margin:0;background:#0f172a;color:#e2e8f0;font-family:Tahoma,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;gap:10px}.hud{width:520px;max-width:95vw;display:flex;justify-content:space-between;align-items:center;background:#1e293b;padding:8px 14px;border-radius:8px;border:1px solid #334155}button{background:#22c55e;color:#052e16;border:0;border-radius:5px;padding:5px 12px;font-weight:bold;cursor:pointer}canvas{background:#020617;border:2px solid #38bdf8;border-radius:8px;max-width:95vw}.hint{margin:0;font-size:12px;color:#94a3b8}`;
    const js = `const c = document.getElementById('game');
const ctx = c.getContext('2d');
let score = 0, px = 210, bx = 260, by = 180, vx = 3.2, vy = -3.2;
let bricks = [];
function reset(){
  score = 0; bx = 260; by = 180; vx = 3.2; vy = -3.2; bricks = [];
  for(let r=0;r<4;r++) for(let col=0;col<8;col++) bricks.push({x:26+col*60,y:24+r*22,alive:true,hue:col*36+r*15});
  document.getElementById('score').textContent = score;
  console.log('Partie démarrée !');
}
document.getElementById('restart').onclick = reset;
c.addEventListener('mousemove', e => { const rect = c.getBoundingClientRect(); px = (e.clientX - rect.left) * (c.width/rect.width) - 45; });
window.addEventListener('keydown', e => { if(e.key==='ArrowLeft') px -= 24; if(e.key==='ArrowRight') px += 24; });
reset();
function loop(){
  px = Math.max(0, Math.min(c.width - 90, px));
  bx += vx; by += vy;
  if(bx < 7 || bx > c.width - 7) vx *= -1;
  if(by < 7) vy *= -1;
  if(by > c.height - 24 && bx > px && bx < px + 90 && vy > 0) vy *= -1;
  if(by > c.height + 10) reset();
  bricks.forEach(b => {
    if(!b.alive) return;
    if(bx > b.x && bx < b.x + 52 && by > b.y && by < b.y + 16){ b.alive = false; vy *= -1; score += 10; document.getElementById('score').textContent = score; }
  });
  ctx.clearRect(0,0,c.width,c.height);
  bricks.forEach(b => { if(!b.alive) return; ctx.fillStyle = 'hsl('+b.hue+',80%,55%)'; ctx.fillRect(b.x,b.y,52,16); });
  ctx.fillStyle = '#38bdf8'; ctx.fillRect(px, c.height - 18, 90, 10);
  ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(bx, by, 7, 0, Math.PI*2); ctx.fill();
  requestAnimationFrame(loop);
}
loop();`;
    return [
      { path: 'index.html', name: 'index.html', mimeType: 'text/html', size: html.length, isText: true, textContent: html },
      { path: 'style.css', name: 'style.css', mimeType: 'text/css', size: css.length, isText: true, textContent: css },
      { path: 'game.js', name: 'game.js', mimeType: 'application/javascript', size: js.length, isText: true, textContent: js },
    ];
  }

  if (templateId === 'xp-tool') {
    const html = `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8" /><title>${safeName}</title><link rel="stylesheet" href="style.css" /></head>
<body>
  <div class="xp-box">
    <h2>${safeName}</h2>
    <p>${safeDesc}</p>
    <div class="row">
      <input id="noteInput" placeholder="Ajouter une tâche ou une note..." />
      <button id="addBtn">Ajouter</button>
    </div>
    <ul id="list"></ul>
  </div>
  <script src="app.js"></script>
</body>
</html>`;
    const css = `body{margin:0;background:#ece9d8;font-family:Tahoma,sans-serif;font-size:13px;padding:18px;color:#111}.xp-box{background:#fff;border:1px solid #7f9db9;border-radius:4px;padding:16px;max-width:480px;margin:0 auto;box-shadow:0 2px 6px rgba(0,0,0,.1)}h2{margin:0 0 6px;color:#0c3c94;font-size:17px}p{margin:0 0 12px;color:#475569}.row{display:flex;gap:8px}input{flex:1;padding:6px 8px;border:1px solid #7f9db9;border-radius:2px}button{padding:6px 14px;background:linear-gradient(#f8f6f0,#dcd8c9);border:1px solid #003c74;border-radius:3px;font-weight:bold;cursor:pointer}ul{list-style:none;padding:0;margin:14px 0 0}li{display:flex;justify-content:space-between;align-items:center;padding:6px 8px;border-bottom:1px solid #e5e7eb}li button{padding:2px 8px;color:#b91c1c;font-size:11px}`;
    const js = `const input = document.getElementById('noteInput');
const list = document.getElementById('list');
function addItem(){
  const v = input.value.trim();
  if(!v) return;
  const li = document.createElement('li');
  const span = document.createElement('span');
  span.textContent = v;
  const del = document.createElement('button');
  del.textContent = 'Suppr.';
  del.onclick = () => li.remove();
  li.append(span, del);
  list.appendChild(li);
  input.value = '';
  console.log('Ajouté :', v);
}
document.getElementById('addBtn').onclick = addItem;
input.addEventListener('keydown', e => { if(e.key === 'Enter') addItem(); });`;
    return [
      { path: 'index.html', name: 'index.html', mimeType: 'text/html', size: html.length, isText: true, textContent: html },
      { path: 'style.css', name: 'style.css', mimeType: 'text/css', size: css.length, isText: true, textContent: css },
      { path: 'app.js', name: 'app.js', mimeType: 'application/javascript', size: js.length, isText: true, textContent: js },
    ];
  }

  if (templateId === 'tabs') {
    const html = `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8" /><title>${safeName}</title><link rel="stylesheet" href="styles.css" /></head>
<body>
  <nav>
    <strong>${safeName}</strong>
    <div class="tabs">
      <button class="active" data-tab="home">Accueil</button>
      <button data-tab="stats">Infos</button>
      <button data-tab="about">À propos</button>
    </div>
  </nav>
  <main>
    <section id="home" class="panel active"><h1>Bienvenue sur ${safeName}</h1><p>${safeDesc}</p></section>
    <section id="stats" class="panel"><h1>Statistiques</h1><p>Ajoutez vos graphiques, tableaux ou outils ici.</p></section>
    <section id="about" class="panel"><h1>À propos</h1><p>Application autonome publiée via VS Code XP.</p></section>
  </main>
  <script src="main.js"></script>
</body>
</html>`;
    const css = `*{box-sizing:border-box}body{margin:0;font-family:Tahoma,sans-serif;background:#0f172a;color:#e2e8f0}nav{display:flex;justify-content:space-between;align-items:center;padding:12px 18px;background:#1e293b;border-bottom:1px solid #334155}.tabs{display:flex;gap:8px}.tabs button{background:#334155;color:#e2e8f0;border:0;padding:6px 14px;border-radius:6px;cursor:pointer;font-weight:bold}.tabs button.active{background:#0ea5e9;color:#fff}main{padding:24px;max-width:720px;margin:0 auto}.panel{display:none;background:#1e293b;padding:22px;border-radius:10px;border:1px solid #334155}.panel.active{display:block}`;
    const js = `document.querySelectorAll('.tabs button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tabs button,.panel').forEach(el => el.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
    console.log('Onglet :', btn.dataset.tab);
  });
});`;
    return [
      { path: 'index.html', name: 'index.html', mimeType: 'text/html', size: html.length, isText: true, textContent: html },
      { path: 'styles.css', name: 'styles.css', mimeType: 'text/css', size: css.length, isText: true, textContent: css },
      { path: 'main.js', name: 'main.js', mimeType: 'application/javascript', size: js.length, isText: true, textContent: js },
    ];
  }

  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeName}</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="card">
    <h1>${safeName}</h1>
    <p>${safeDesc}</p>
    <button id="btn">Cliquer pour tester</button>
    <div id="count">Compteur : 0</div>
  </div>
  <script src="app.js"></script>
</body>
</html>`;
  const css = `body{margin:0;font-family:Tahoma,system-ui,sans-serif;background:linear-gradient(135deg,#0e4cb8,#2b82e3);color:#fff;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px;box-sizing:border-box}.card{background:#fff;color:#0f172a;border-radius:10px;padding:28px;max-width:460px;width:100%;box-shadow:0 12px 32px rgba(0,0,0,.28);text-align:center}h1{margin:0 0 8px;color:#0c3c94;font-size:24px}p{margin:0 0 18px;color:#475569;font-size:14px;line-height:1.5}button{background:#1d57b8;color:#fff;border:0;border-radius:6px;padding:10px 20px;font-size:14px;font-weight:bold;cursor:pointer}button:hover{background:#164494}#count{margin-top:14px;font-weight:bold;color:#15803d}`;
  const js = `let n = 0;
document.getElementById('btn').addEventListener('click', () => {
  n++;
  document.getElementById('count').textContent = 'Compteur : ' + n;
  console.log('Clic #' + n);
});`;
  return [
    { path: 'index.html', name: 'index.html', mimeType: 'text/html', size: html.length, isText: true, textContent: html },
    { path: 'style.css', name: 'style.css', mimeType: 'text/css', size: css.length, isText: true, textContent: css },
    { path: 'app.js', name: 'app.js', mimeType: 'application/javascript', size: js.length, isText: true, textContent: js },
  ];
}

function resizeIconToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 96;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.clearRect(0, 0, size, size);
        const ratio = Math.min(size / img.width, size / img.height);
        const w = img.width * ratio;
        const h = img.height * ratio;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(String(reader.result || ''));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(reader.error || new Error('Lecture impossible'));
    reader.readAsDataURL(file);
  });
}

function pickBestEntryPath(files: DraftProjectFile[]): string {
  if (files.length === 0) return '';
  const idxHtml = files.find((f) => f.path.toLowerCase() === 'index.html' || f.path.toLowerCase().endsWith('/index.html'));
  if (idxHtml) return idxHtml.path;
  const anyHtml = files.find((f) => /\.html?$/i.test(f.name));
  if (anyHtml) return anyHtml.path;
  const anyPy = files.find((f) => /\.py$/i.test(f.name));
  if (anyPy) return anyPy.path;
  const anyBat = files.find((f) => /\.(bat|cmd)$/i.test(f.name));
  if (anyBat) return anyBat.path;
  return files[0].path;
}

function simpleFormatCode(text: string, fileName: string): string {
  if (/\.(json)$/i.test(fileName)) {
    try {
      return JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      return text;
    }
  }
  const lines = text.split('\n');
  let indent = 0;
  const out: string[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      out.push('');
      continue;
    }
    if (/^(<\/|\}|\]|\))/.test(line)) indent = Math.max(0, indent - 1);
    out.push('  '.repeat(indent) + line);
    if (
      /(\{|\(|\[)$/.test(line) ||
      (/<(html|head|body|div|section|nav|main|ul|form|script|style)\b[^>]*>$/i.test(line) && !/<\/[a-z]+>$/i.test(line))
    ) {
      indent += 1;
    }
  }
  return out.join('\n');
}

const PAIR_CHARS: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '"': '"',
  "'": "'",
};

export function VsCodeXpApp({
  customApps,
  onPublishApp,
  onOpenApp,
  onLogEvent,
}: VsCodeXpAppProps) {
  const [sidebarTab, setSidebarTab] = useState<'create' | 'apps'>('create');
  const [viewMode, setViewMode] = useState<'form' | 'editor' | 'split' | 'preview'>('form');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [version, setVersion] = useState('1.0');
  const [publisher, setPublisher] = useState('Studio XP');
  const [category, setCategory] = useState<'Utilitaire' | 'Jeu' | 'Multimédia' | 'Système'>('Utilitaire');
  const [pointerLock, setPointerLock] = useState(false);
  const [iconType, setIconType] = useState<CustomAppRecord['iconType']>('games');
  const [customIconDataUrl, setCustomIconDataUrl] = useState<string | undefined>(undefined);

  // Strictly EMPTY by default — zero code exists until the user imports, creates, or clicks an optional example!
  const [files, setFiles] = useState<DraftProjectFile[]>([]);
  const [entryFilePath, setEntryFilePath] = useState('');
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [newFileName, setNewFileName] = useState('');
  const [showNewFile, setShowNewFile] = useState(false);
  const [showExamples, setShowExamples] = useState(false);
  const [fileFilter, setFileFilter] = useState('');
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewTick, setPreviewTick] = useState(0);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [lastPublished, setLastPublished] = useState<CustomAppRecord | null>(null);

  // Smart autocomplete state
  const [suggestions, setSuggestions] = useState<{ startOffset: number; items: CodeSuggestion[] } | null>(null);
  const [selectedSuggestion, setSelectedSuggestion] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const iconInputRef = useRef<HTMLInputElement | null>(null);
  const gutterRef = useRef<HTMLPreElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const consoleSeqRef = useRef(0);

  const totalSize = useMemo(() => files.reduce((acc, f) => acc + (f.size || 0), 0), [files]);
  const activeFile = useMemo(
    () => files.find((f) => f.path === activeFilePath) || null,
    [files, activeFilePath]
  );
  const activeDetected = useMemo(
    () => (activeFile ? detectLanguageFromCode(activeFile.textContent || '', activeFile.name) : null),
    [activeFile]
  );
  const activeExtSuggestion = useMemo(
    () => (activeFile && activeFile.isText ? applyDetectedExtension(activeFile.path, activeFile.textContent || '') : null),
    [activeFile]
  );
  const activeDiagnostics = useMemo(
    () =>
      activeFile && activeFile.isText && activeDetected
        ? analyzeCodeDiagnostics(activeFile.textContent || '', activeDetected.lang)
        : [],
    [activeFile, activeDetected]
  );
  const filteredFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.path.toLowerCase().includes(q) || (f.textContent || '').toLowerCase().includes(q));
  }, [files, fileFilter]);

  const errorCount = useMemo(() => consoleLogs.filter((l) => l.level === 'error').length, [consoleLogs]);
  const activeLines = useMemo(() => {
    const count = (activeFile?.textContent || '').split('\n').length;
    return Array.from({ length: Math.max(1, count) }, (_, i) => i + 1).join('\n');
  }, [activeFile?.textContent]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!e.data || e.data.type !== 'vscode-xp-console') return;
      const lv = e.data.level === 'error' ? 'error' : e.data.level === 'warn' ? 'warn' : 'log';
      const entry: ConsoleEntry = {
        id: ++consoleSeqRef.current,
        level: lv,
        text: String(e.data.text || '').slice(0, 600),
        time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      };
      setConsoleLogs((prev) => [...prev.slice(-120), entry]);
      if (lv === 'error') setConsoleOpen(true);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  const resetForm = () => {
    setName('');
    setDescription('');
    setVersion('1.0');
    setPublisher('Studio XP');
    setCategory('Utilitaire');
    setPointerLock(false);
    setIconType('games');
    setCustomIconDataUrl(undefined);
    setFiles([]);
    setEntryFilePath('');
    setActiveFilePath(null);
    setOpenTabs([]);
    setPreviewHtml('');
    setConsoleLogs([]);
    setSuggestions(null);
    setLastPublished(null);
    setStatusMsg(null);
    setViewMode('form');
    setSidebarTab('create');
  };

  const openFileTab = (path: string, switchMode = true) => {
    setActiveFilePath(path);
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setSuggestions(null);
    if (switchMode && viewMode === 'form') {
      setViewMode('editor');
    }
  };

  const closeFileTab = (path: string) => {
    setOpenTabs((prev) => {
      const next = prev.filter((p) => p !== path);
      if (activeFilePath === path) setActiveFilePath(next[next.length - 1] || null);
      return next;
    });
  };

  const renameFilePath = (oldPath: string, nextPath: string) => {
    const newName = nextPath.split('/').pop() || nextPath;
    setFiles((prev) =>
      prev.map((f) =>
        f.path === oldPath ? { ...f, path: nextPath, name: newName, mimeType: guessMimeType(newName, f.mimeType) } : f
      )
    );
    setOpenTabs((prev) => prev.map((p) => (p === oldPath ? nextPath : p)));
    if (activeFilePath === oldPath) setActiveFilePath(nextPath);
    if (entryFilePath === oldPath) setEntryFilePath(nextPath);
    playDingSound();
    setStatusMsg({ kind: 'ok', text: `Extension reconnue automatiquement : ${oldPath} → ${nextPath}` });
  };

  const applyTemplate = (templateId: 'starter' | 'game' | 'xp-tool' | 'tabs') => {
    const generated = makeExampleFiles(templateId, name, description);
    setFiles(generated);
    setEntryFilePath('index.html');
    setActiveFilePath('index.html');
    setOpenTabs(generated.map((f) => f.path));
    if (templateId === 'game') setIconType('games');
    if (templateId === 'xp-tool') setIconType('calculator');
    setViewMode('split');
    void buildPreviewFromFiles(generated, 'index.html');
    playDingSound();
    setStatusMsg({ kind: 'ok', text: `Exemple chargé (${generated.length} fichiers). Modifiez le code à votre guise !` });
  };

  const addImportedFiles = async (fileList: FileList | null, stripRootFolder = false) => {
    if (!fileList || fileList.length === 0) return;
    const nextDrafts: DraftProjectFile[] = [];
    const arr = Array.from(fileList).slice(0, 150);
    for (const file of arr) {
      const relRaw = ((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name).replace(/\\/g, '/');
      let relPath = relRaw;
      if (stripRootFolder && relRaw.includes('/')) {
        relPath = relRaw.split('/').slice(1).join('/');
      }
      if (!relPath) relPath = file.name;
      const isText = isTextFileName(file.name) && file.size <= 512 * 1024;
      const textContent = isText ? await file.text().catch(() => '') : undefined;

      // Auto-detect extension when an imported code file has no extension
      let finalPath = relPath;
      let finalName = file.name;
      if (isText && textContent) {
        const auto = applyDetectedExtension(relPath, textContent);
        if (auto && !/\.[a-z0-9]+$/i.test(file.name)) {
          finalPath = auto.nextPath;
          finalName = auto.nextPath.split('/').pop() || file.name;
        }
      }

      nextDrafts.push({
        path: finalPath,
        name: finalName,
        mimeType: file.type || guessMimeType(finalName),
        size: file.size,
        isText,
        textContent,
        blob: file,
      });
    }

    setFiles((prev) => {
      const byPath = new Map<string, DraftProjectFile>();
      for (const f of prev) byPath.set(f.path, f);
      for (const f of nextDrafts) byPath.set(f.path, f);
      const merged = Array.from(byPath.values());
      const best = !entryFilePath || !merged.some((f) => f.path === entryFilePath) ? pickBestEntryPath(merged) : entryFilePath;
      if (!entryFilePath || !merged.some((f) => f.path === entryFilePath)) setEntryFilePath(best);
      if (!activeFilePath && best) openFileTab(best, false);
      return merged;
    });

    if (!name.trim() && stripRootFolder) {
      const firstRel = (arr[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
      const folderName = firstRel.split('/')[0];
      if (folderName) setName(folderName);
    }

    playDingSound();
    setStatusMsg({
      kind: 'ok',
      text: `${nextDrafts.length} fichier(s) importé(s)${stripRootFolder ? ' depuis le dossier' : ''}.`,
    });
  };

  const handleImportIcon = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeIconToDataUrl(file);
      setCustomIconDataUrl(dataUrl);
      setStatusMsg({ kind: 'ok', text: `Logo « ${file.name} » chargé (barre bleue, Bureau & Installateur VM).` });
    } catch {
      setStatusMsg({ kind: 'err', text: 'Impossible de lire cette image.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleAddEmptyFile = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFileName.trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!clean) return;
    const baseName = clean.split('/').pop() || clean;
    const draft: DraftProjectFile = {
      path: clean,
      name: baseName,
      mimeType: guessMimeType(baseName, 'text/plain'),
      size: 0,
      isText: true,
      textContent: '',
    };
    setFiles((prev) => {
      const next = [...prev.filter((f) => f.path !== clean), draft];
      if (!entryFilePath) setEntryFilePath(pickBestEntryPath(next));
      return next;
    });
    setNewFileName('');
    setShowNewFile(false);
    openFileTab(clean, true);
    setStatusMsg({
      kind: 'ok',
      text: `Fichier vide « ${clean} » créé. Écrivez ou collez votre code : l’extension sera reconnue automatiquement.`,
    });
  };

  const updateActiveFileContent = (nextText: string, cursorPos?: number) => {
    if (!activeFilePath) return;
    setFiles((prev) =>
      prev.map((f) =>
        f.path === activeFilePath
          ? { ...f, textContent: nextText, size: new Blob([nextText]).size, blob: undefined }
          : f
      )
    );

    if (typeof cursorPos === 'number' && activeFile) {
      const lang = detectLanguageFromCode(nextText, activeFile.name).lang;
      const before = nextText.slice(0, cursorPos);
      const found = getAutocompleteSuggestions(before, lang);
      if (found) {
        setSuggestions({ startOffset: found.startOffset, items: found.items });
        setSelectedSuggestion(0);
      } else {
        setSuggestions(null);
      }
    }
  };

  const applySuggestion = (s: CodeSuggestion) => {
    const el = editorRef.current;
    if (!el || !activeFile || !suggestions) return;
    const val = activeFile.textContent || '';
    const cursor = el.selectionStart;
    const nextVal = `${val.slice(0, suggestions.startOffset)}${s.insertText}${val.slice(cursor)}`;
    const nextCursor = suggestions.startOffset + (s.cursorOffset ?? s.insertText.length);
    setFiles((prev) =>
      prev.map((f) =>
        f.path === activeFile.path ? { ...f, textContent: nextVal, size: new Blob([nextVal]).size, blob: undefined } : f
      )
    );
    setSuggestions(null);
    window.requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = nextCursor;
    });
  };

  const removeFile = (path: string) => {
    setFiles((prev) => {
      const next = prev.filter((f) => f.path !== path);
      if (entryFilePath === path) setEntryFilePath(pickBestEntryPath(next));
      return next;
    });
    closeFileTab(path);
  };

  const buildPreviewFromFiles = async (targetFiles: DraftProjectFile[], targetEntry: string) => {
    if (targetFiles.length === 0) {
      setStatusMsg({ kind: 'err', text: 'Votre projet est vide. Importez ou créez un fichier (ou choisissez un exemple en bas de Projet).' });
      return;
    }
    const entry = targetEntry || pickBestEntryPath(targetFiles);
    if (!entry || !/\.html?$/i.test(entry)) {
      setStatusMsg({ kind: 'err', text: 'Sélectionnez un fichier .html comme point d’entrée pour l’aperçu direct.' });
      return;
    }
    const map = new Map<string, { text?: string; blob?: Blob; mimeType: string }>();
    for (const f of targetFiles) {
      map.set(f.path, { text: f.textContent, blob: f.blob, mimeType: f.mimeType });
    }
    let bundled = await bundleCustomHtmlApp(entry, map);
    bundled = injectHtmlScript(bundled, CONSOLE_BRIDGE_SCRIPT);
    if (pointerLock) {
      bundled = injectHtmlScript(bundled, POINTER_LOCK_SCRIPT);
    }
    setConsoleLogs([]);
    setPreviewHtml(bundled);
    setPreviewTick((t) => t + 1);
  };

  const openModeWithPreview = async (mode: 'split' | 'preview') => {
    if (files.length === 0) {
      setStatusMsg({ kind: 'err', text: 'Aucun fichier dans le projet. Créez un fichier vide, importez vos fichiers, ou choisissez un exemple tout en bas de l’onglet Projet.' });
      return;
    }
    await buildPreviewFromFiles(files, entryFilePath);
    setViewMode(mode);
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const val = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;

    // Autocomplete popup keyboard controls
    if (suggestions && suggestions.items.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedSuggestion((i) => (i + 1) % suggestions.items.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedSuggestion((i) => (i - 1 + suggestions.items.length) % suggestions.items.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applySuggestion(suggestions.items[selectedSuggestion]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSuggestions(null);
        return;
      }
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (files.length > 0 && /\.html?$/i.test(entryFilePath || pickBestEntryPath(files))) {
        void buildPreviewFromFiles(files, entryFilePath);
        setStatusMsg({ kind: 'ok', text: 'Projet sauvegardé et aperçu actualisé.' });
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const next = `${val.slice(0, start)}  ${val.slice(end)}`;
      updateActiveFileContent(next, start + 2);
      window.requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2;
      });
      return;
    }

    // Smart HTML auto-closing tag: typing `>` after `<h1>` inserts `</h1>` and keeps cursor inside!
    if (e.key === '>' && start === end) {
      const beforeWithGt = `${val.slice(0, start)}>`;
      const after = val.slice(end);
      const closing = getAutoCloseTag(beforeWithGt, after);
      if (closing) {
        e.preventDefault();
        const next = `${beforeWithGt}${closing}${after}`;
        const nextPos = start + 1;
        updateActiveFileContent(next);
        setSuggestions(null);
        window.requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = nextPos;
        });
        return;
      }
    }

    // Auto-pair brackets and quotes
    if (PAIR_CHARS[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const closeChar = PAIR_CHARS[e.key];
      if (start !== end) {
        e.preventDefault();
        const sel = val.slice(start, end);
        const next = `${val.slice(0, start)}${e.key}${sel}${closeChar}${val.slice(end)}`;
        updateActiveFileContent(next);
        window.requestAnimationFrame(() => {
          el.selectionStart = start + 1;
          el.selectionEnd = end + 1;
        });
        return;
      }
      // If typing same closing quote right before it, just step over
      if ((e.key === '"' || e.key === "'") && val[start] === e.key) {
        e.preventDefault();
        window.requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = start + 1;
        });
        return;
      }
      e.preventDefault();
      const next = `${val.slice(0, start)}${e.key}${closeChar}${val.slice(end)}`;
      updateActiveFileContent(next);
      window.requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 1;
      });
      return;
    }

    // Skip over closing bracket if already typed right ahead
    if ((e.key === ')' || e.key === ']' || e.key === '}') && start === end && val[start] === e.key) {
      e.preventDefault();
      window.requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 1;
      });
    }
  };

  const handleFormatActive = () => {
    if (!activeFile || !activeFile.isText) return;
    const formatted = simpleFormatCode(activeFile.textContent || '', activeFile.name);
    updateActiveFileContent(formatted);
    setStatusMsg({ kind: 'ok', text: `Code de « ${activeFile.name} » formaté.` });
  };

  const handlePublish = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      playErrorSound();
      setStatusMsg({ kind: 'err', text: 'Donnez un nom à votre application avant de publier.' });
      setViewMode('form');
      return;
    }
    if (files.length === 0) {
      playErrorSound();
      setStatusMsg({
        kind: 'err',
        text: 'Aucun fichier dans le projet. Importez vos fichiers/dossier, créez un fichier vide, ou chargez un exemple tout en bas de Projet.',
      });
      setViewMode('form');
      return;
    }

    // Auto-apply detected extensions to extensionless text files right before compiling/publishing
    const normalizedFiles = files.map((f) => {
      if (!f.isText || !f.textContent) return f;
      const auto = applyDetectedExtension(f.path, f.textContent);
      if (auto && !/\.[a-z0-9]+$/i.test(f.name)) {
        const nextName = auto.nextPath.split('/').pop() || f.name;
        return { ...f, path: auto.nextPath, name: nextName, mimeType: guessMimeType(nextName, f.mimeType) };
      }
      return f;
    });

    let entry = entryFilePath;
    if (!entry || !normalizedFiles.some((f) => f.path === entry)) {
      entry = pickBestEntryPath(normalizedFiles);
    }

    setPublishing(true);
    setStatusMsg(null);
    try {
      const result = await onPublishApp({
        name: cleanName,
        description: description.trim() || 'Application publiée avec VS Code XP.',
        version: version.trim() || '1.0',
        publisher: publisher.trim() || 'Studio XP',
        category,
        pointerLock,
        iconType,
        customIconDataUrl,
        entryFilePath: entry,
        files: normalizedFiles,
      });
      if (!result) {
        playErrorSound();
        setStatusMsg({ kind: 'err', text: 'Publication échouée (vérifiez l’espace disque virtuel).' });
        return;
      }
      playDingSound();
      setLastPublished(result);
      setName('');
      setDescription('');
      setVersion('1.0');
      setPointerLock(false);
      setFiles([]);
      setEntryFilePath('');
      setActiveFilePath(null);
      setOpenTabs([]);
      setCustomIconDataUrl(undefined);
      setPreviewHtml('');
      setSuggestions(null);
      setSidebarTab('apps');
      setViewMode('form');
      setStatusMsg({
        kind: 'ok',
        text: `« ${result.name} » publiée et verrouillée ! Visible dans Installateur VM → Programmes installés et sur le Bureau.`,
      });
      onLogEvent?.('VS Code XP', 'info', `Application publiée et verrouillée : ${result.name} v${result.version || '1.0'}.`);
    } finally {
      setPublishing(false);
    }
  };

  const handleExportStandaloneHtml = async () => {
    const entry = entryFilePath || pickBestEntryPath(files);
    if (!entry || !/\.html?$/i.test(entry)) {
      setStatusMsg({ kind: 'err', text: 'L’export autonome nécessite un point d’entrée .html.' });
      return;
    }
    const map = new Map<string, { text?: string; blob?: Blob; mimeType: string }>();
    for (const f of files) map.set(f.path, { text: f.textContent, blob: f.blob, mimeType: f.mimeType });
    let html = await bundleCustomHtmlApp(entry, map);
    if (pointerLock) html = injectHtmlScript(html, POINTER_LOCK_SCRIPT);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(name.trim() || 'MonAppliXP').replace(/[^a-zA-Z0-9_-]+/g, '_')}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    setStatusMsg({ kind: 'ok', text: 'Fichier HTML autonome exporté sur votre PC.' });
  };

  const previewSandbox = pointerLock
    ? 'allow-scripts allow-forms allow-pointer-lock'
    : 'allow-scripts allow-forms';

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#1e1e1e] text-[12px] text-[#e5e7eb]">
      {/* Top IDE Bar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#333] bg-[#252526] px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 pr-1 font-bold text-[#38bdf8]">
          <XpIcon name="vscode" size={20} />
          <span className="hidden sm:inline">VS Code XP</span>
        </div>
        <div className="h-4 w-px bg-[#444]" />
        {[
          { id: 'form' as const, label: 'Projet', icon: Sparkles },
          { id: 'editor' as const, label: 'Code', icon: Code2 },
          { id: 'split' as const, label: 'Split', icon: Columns2 },
          { id: 'preview' as const, label: 'Aperçu', icon: Eye },
        ].map((item) => {
          const Icon = item.icon;
          const active = viewMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'split' || item.id === 'preview') void openModeWithPreview(item.id);
                else setViewMode(item.id);
              }}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] ${
                active ? 'bg-[#0e639c] font-bold text-white' : 'text-[#cbd5e1] hover:bg-[#333]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setConsoleOpen((v) => !v)}
          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] ${
            consoleOpen ? 'bg-[#334155] text-white' : 'text-[#94a3b8] hover:bg-[#333]'
          }`}
          title="Afficher/masquer la console intégrée"
        >
          <Terminal className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Console</span>
          {errorCount > 0 && (
            <span className="rounded bg-[#dc2626] px-1 text-[9.5px] font-bold text-white">{errorCount}</span>
          )}
        </button>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center gap-1 rounded border border-[#444] bg-[#2d2d2d] px-2 py-1 text-[11px] text-[#e2e8f0] hover:bg-[#3c3c3c]"
            title="Nouveau projet vierge"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Nouveau</span>
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={() => void handlePublish()}
            className="inline-flex items-center gap-1.5 rounded bg-[#16a34a] px-3 py-1 text-[11.5px] font-bold text-white shadow hover:bg-[#15803d] disabled:opacity-60"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span>{publishing ? 'Compilation...' : 'Publier & Verrouiller'}</span>
          </button>
        </div>
      </div>

      {/* Hidden pickers */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void addImportedFiles(e.target.files, false);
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
          void addImportedFiles(e.target.files, true);
          e.target.value = '';
        }}
      />
      <input ref={iconInputRef} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif" className="hidden" onChange={handleImportIcon} />

      {/* Status bar */}
      {statusMsg && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-[11.5px] ${
            statusMsg.kind === 'ok'
              ? 'border-[#166534] bg-[#052e16] text-[#bbf7d0]'
              : 'border-[#991b1b] bg-[#450a0a] text-[#fecaca]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {statusMsg.kind === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4ade80]" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#f87171]" />
            )}
            <span>{statusMsg.text}</span>
          </span>
          {lastPublished && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onOpenApp('customApp', { customAppId: lastPublished.id, customTitle: lastPublished.name })}
                className="inline-flex items-center gap-1 rounded bg-[#22c55e] px-2.5 py-0.5 text-[11px] font-bold text-[#052e16] hover:bg-[#4ade80]"
              >
                <Play className="h-3 w-3" />
                <span>Lancer {lastPublished.name}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenApp('installer')}
                className="inline-flex items-center gap-1 rounded border border-[#4ade80]/40 bg-[#14532d] px-2.5 py-0.5 text-[11px] text-white hover:bg-[#166534]"
              >
                <Package className="h-3 w-3" />
                <span>Installateur VM</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Split */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Sidebar */}
        <aside className="flex w-[210px] shrink-0 flex-col border-r border-[#333] bg-[#252526]">
          <div className="flex border-b border-[#333] text-[10.5px]">
            <button
              type="button"
              onClick={() => setSidebarTab('create')}
              className={`flex-1 px-2 py-1.5 font-bold ${
                sidebarTab === 'create' ? 'border-b-2 border-[#38bdf8] bg-[#1e1e1e] text-white' : 'text-[#94a3b8]'
              }`}
            >
              Projet ({files.length})
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('apps')}
              className={`flex-1 px-2 py-1.5 font-bold ${
                sidebarTab === 'apps' ? 'border-b-2 border-[#38bdf8] bg-[#1e1e1e] text-white' : 'text-[#94a3b8]'
              }`}
            >
              Publiées ({customApps.length})
            </button>
          </div>

          {sidebarTab === 'create' ? (
            <div className="xp-scroll flex min-h-0 flex-1 flex-col overflow-y-auto p-2">
              <div className="mb-1.5 flex gap-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-[#0e639c] px-1.5 py-1 text-[10.5px] font-bold text-white hover:bg-[#1177bb]"
                >
                  <Upload className="h-3 w-3" />
                  <span>Fichiers</span>
                </button>
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-[#334155] px-1.5 py-1 text-[10.5px] font-bold text-white hover:bg-[#475569]"
                >
                  <FolderUp className="h-3 w-3" />
                  <span>Dossier</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowNewFile((v) => !v)}
                className="mb-1.5 inline-flex items-center justify-center gap-1 rounded border border-[#444] bg-[#2d2d2d] px-2 py-1 text-[10.5px] text-[#e2e8f0] hover:bg-[#3c3c3c]"
              >
                <FilePlus className="h-3 w-3" />
                <span>Nouveau fichier vide</span>
              </button>

              {showNewFile && (
                <form onSubmit={handleAddEmptyFile} className="mb-1.5 flex gap-1">
                  <input
                    autoFocus
                    type="text"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    placeholder="nom (ex: page)"
                    className="min-w-0 flex-1 rounded border border-[#555] bg-[#1e1e1e] px-1.5 py-0.5 text-[11px] text-white"
                  />
                  <button type="submit" className="rounded bg-[#16a34a] px-2 py-0.5 text-[10.5px] font-bold text-white">OK</button>
                </form>
              )}

              {files.length > 0 && (
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute top-1.5 left-1.5 h-3 w-3 text-[#64748b]" />
                  <input
                    type="text"
                    value={fileFilter}
                    onChange={(e) => setFileFilter(e.target.value)}
                    placeholder="Rechercher dans le code..."
                    className="w-full rounded border border-[#3a3a3a] bg-[#1e1e1e] py-1 pr-2 pl-6 text-[10.5px] text-[#e2e8f0] focus:border-[#38bdf8] focus:outline-none"
                  />
                </div>
              )}

              {filteredFiles.length === 0 ? (
                <div className="mt-3 rounded border border-dashed border-[#444] p-3 text-center text-[10.5px] text-[#94a3b8]">
                  {files.length === 0
                    ? 'Projet vide. Importez vos fichiers/dossier ou créez un fichier vide.'
                    : 'Aucun fichier ne correspond.'}
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filteredFiles.map((f) => {
                    const isEntry = f.path === entryFilePath;
                    const isAct = f.path === activeFilePath;
                    const lang = detectLanguageFromCode(f.textContent || '', f.name);
                    return (
                      <div
                        key={f.path}
                        onClick={() => openFileTab(f.path, true)}
                        className={`group flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-[11px] ${
                          isAct ? 'bg-[#094771] text-white' : 'text-[#cbd5e1] hover:bg-[#2a2d2e]'
                        }`}
                      >
                        {f.isText ? (
                          <FileCode2 className="h-3.5 w-3.5 shrink-0" style={{ color: lang.color }} />
                        ) : (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-[#f59e0b]" />
                        )}
                        <span className="min-w-0 flex-1 truncate" title={f.path}>{f.path}</span>
                        {isEntry && (
                          <span className="shrink-0 rounded bg-[#16a34a]/30 px-1 text-[8.5px] font-bold text-[#4ade80]">MAIN</span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeFile(f.path);
                          }}
                          className="hidden rounded p-0.5 text-[#f87171] hover:bg-black/30 group-hover:inline-flex"
                          title="Retirer du projet"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="xp-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
              {customApps.length === 0 ? (
                <div className="mt-4 text-center text-[11px] text-[#94a3b8]">Aucune appli publiée.</div>
              ) : (
                customApps.map((app) => (
                  <div key={app.id} className="space-y-1.5 rounded border border-[#334155] bg-[#1e1e1e] p-2">
                    <div className="flex items-center gap-2">
                      {app.customIconDataUrl ? (
                        <img src={app.customIconDataUrl} alt={app.name} className="h-7 w-7 shrink-0 rounded object-contain" />
                      ) : (
                        <XpIcon name={app.iconType} size={26} />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-bold text-white">{app.name}</div>
                        <div className="flex items-center gap-1 text-[9.5px] text-[#94a3b8]">
                          <Lock className="h-2.5 w-2.5 text-[#f59e0b]" />
                          <span>v{app.version || '1.0'} · Scellée</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenApp('customApp', { customAppId: app.id, customTitle: app.name })}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-[#16a34a] px-2 py-1 text-[10.5px] font-bold text-white hover:bg-[#15803d]"
                      >
                        <Play className="h-3 w-3" />
                        <span>Lancer</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenApp('store', { publishCustomAppId: app.id })}
                        className="inline-flex items-center justify-center gap-1 rounded border border-[#2563eb] bg-[#1d4ed8] px-2 py-1 text-[10px] font-bold text-white hover:bg-[#1e40af]"
                        title="Publier ce .exe sur le Microsoft Store XP"
                      >
                        <Upload className="h-3 w-3" />
                        <span>Store</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenApp('installer')}
                        className="inline-flex items-center justify-center rounded border border-[#475569] bg-[#2d2d2d] px-2 py-1 text-[10px] text-[#cbd5e1] hover:bg-[#3c3c3c]"
                        title="Gérer ou désinstaller dans l’Installateur VM"
                      >
                        <Package className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
              <p className="pt-1 text-[10px] leading-snug text-[#64748b]">
                Une fois publiée, une appli et son dossier sont verrouillés. Pour la désinstaller, passez par <strong>Installateur VM → Programmes installés</strong>.
              </p>
            </div>
          )}
        </aside>

        {/* Right Workspace */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#1e1e1e]">
          {viewMode === 'form' && (
            <div className="xp-scroll mx-auto flex h-full w-full max-w-3xl flex-col gap-4 overflow-y-auto p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-[18px] font-bold text-white">Studio VS Code XP</h1>
                  <p className="text-[12px] text-[#94a3b8]">
                    Projet vierge par défaut : importez vos fichiers, créez un fichier vide, puis compilez une vraie application XP verrouillée.
                  </p>
                </div>
                {files.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleExportStandaloneHtml()}
                    className="inline-flex items-center gap-1.5 rounded border border-[#475569] bg-[#2d2d2d] px-3 py-1.5 text-[11px] text-[#e2e8f0] hover:bg-[#3c3c3c]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Exporter .html</span>
                  </button>
                )}
              </div>

              {/* Metadata */}
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#333] bg-[#252526] p-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#e2e8f0]">1. Nom de l’application *</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Mon Application, Calcul Pro..."
                    className="w-full rounded border border-[#475569] bg-[#1e1e1e] px-3 py-1.5 text-[13px] text-white focus:border-[#38bdf8] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#e2e8f0]">2. Point d’entrée</label>
                  <select
                    value={entryFilePath}
                    onChange={(e) => setEntryFilePath(e.target.value)}
                    className="w-full rounded border border-[#475569] bg-[#1e1e1e] px-3 py-1.5 text-[12px] text-white focus:border-[#38bdf8] focus:outline-none"
                  >
                    {files.length === 0 ? (
                      <option value="">Aucun fichier ajouté</option>
                    ) : (
                      files.map((f) => <option key={f.path} value={f.path}>{f.path}</option>)
                    )}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                  <div className="space-y-1">
                    <label className="text-[10.5px] font-bold text-[#cbd5e1]">Version</label>
                    <input value={version} onChange={(e) => setVersion(e.target.value)} className="w-full rounded border border-[#475569] bg-[#1e1e1e] px-2 py-1 text-[12px] text-white" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10.5px] font-bold text-[#cbd5e1]">Éditeur</label>
                    <input value={publisher} onChange={(e) => setPublisher(e.target.value)} className="w-full rounded border border-[#475569] bg-[#1e1e1e] px-2 py-1 text-[12px] text-white" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10.5px] font-bold text-[#cbd5e1]">Catégorie</label>
                    <select value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className="w-full rounded border border-[#475569] bg-[#1e1e1e] px-2 py-1 text-[12px] text-white">
                      <option value="Utilitaire">Utilitaire</option>
                      <option value="Jeu">Jeu</option>
                      <option value="Multimédia">Multimédia</option>
                      <option value="Système">Système</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-[11px] font-bold text-[#e2e8f0]">3. Description</label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Décrivez votre application..."
                    className="w-full rounded border border-[#475569] bg-[#1e1e1e] px-3 py-1.5 text-[12px] text-white focus:border-[#38bdf8] focus:outline-none"
                  />
                </div>

                {/* App-specific 3D Pointer Lock Setting */}
                <label className="flex cursor-pointer items-start gap-2.5 rounded border border-[#334155] bg-[#1e1e1e] p-3 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={pointerLock}
                    onChange={(e) => setPointerLock(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#38bdf8]"
                  />
                  <div className="space-y-0.5">
                    <div className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#e2e8f0]">
                      <MousePointerClick className="h-3.5 w-3.5 text-[#38bdf8]" />
                      <span>Mode jeu 3D / Capture de souris (Échap pour libérer)</span>
                    </div>
                    <p className="text-[10.5px] leading-snug text-[#94a3b8]">
                      Intelligent : ne bloque <strong>jamais</strong> les menus, boutons ou inventaires. La souris disparaît uniquement quand vous cliquez directement sur la zone de jeu (canvas) et revient automatiquement avec <strong>Échap</strong> ou dès qu’un menu/inventaire s’ouvre.
                    </p>
                  </div>
                </label>
              </div>

              {/* Icon Picker */}
              <div className="space-y-2 rounded-lg border border-[#333] bg-[#252526] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-[#e2e8f0]">4. Logo de l’application (barre bleue, Bureau & Installateur VM)</label>
                  <button
                    type="button"
                    onClick={() => iconInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded border border-[#38bdf8] bg-[#0c4a6e]/40 px-2.5 py-1 text-[11px] font-bold text-[#bae6fd] hover:bg-[#0c4a6e]/70"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>Importer mon logo</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {customIconDataUrl && (
                    <button
                      type="button"
                      onClick={() => setCustomIconDataUrl(undefined)}
                      className="flex flex-col items-center gap-1 rounded border-2 border-[#38bdf8] bg-[#0f172a] p-2 text-[10px] text-[#38bdf8]"
                    >
                      <img src={customIconDataUrl} alt="Logo" className="h-8 w-8 rounded object-contain" />
                      <span>Perso ×</span>
                    </button>
                  )}
                  {ICON_CHOICES.map((ic) => (
                    <button
                      key={ic.id}
                      type="button"
                      onClick={() => {
                        setIconType(ic.id);
                        setCustomIconDataUrl(undefined);
                      }}
                      className={`flex flex-col items-center gap-1 rounded border p-2 text-[10px] ${
                        !customIconDataUrl && iconType === ic.id
                          ? 'border-[#38bdf8] bg-[#0c4a6e]/50 font-bold text-white'
                          : 'border-[#3a3a3a] bg-[#1e1e1e] text-[#cbd5e1] hover:border-[#64748b]'
                      }`}
                    >
                      <XpIcon name={ic.id} size={26} />
                      <span>{ic.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Imports */}
              <div className="space-y-3 rounded-lg border border-[#333] bg-[#252526] p-4">
                <div className="text-[11px] font-bold text-[#e2e8f0]">5. Importer vos fichiers ou un dossier complet</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-3 rounded-lg border border-dashed border-[#38bdf8] bg-[#0c4a6e]/25 p-3 text-left hover:bg-[#0c4a6e]/45"
                  >
                    <Upload className="h-6 w-6 shrink-0 text-[#38bdf8]" />
                    <div>
                      <div className="font-bold text-white">Importer fichier(s)</div>
                      <div className="text-[10.5px] text-[#94a3b8]">HTML, CSS, JS, images, audio, Python, BAT</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="flex items-center gap-3 rounded-lg border border-dashed border-[#a78bfa] bg-[#4c1d95]/25 p-3 text-left hover:bg-[#4c1d95]/45"
                  >
                    <FolderUp className="h-6 w-6 shrink-0 text-[#c4b5fd]" />
                    <div>
                      <div className="font-bold text-white">Importer un dossier complet</div>
                      <div className="text-[10.5px] text-[#94a3b8]">Garde tous les sous-dossiers automatiquement</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Publish Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#334155] bg-[#0f172a] p-3 text-[11px] text-[#94a3b8]">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-[#f59e0b]" />
                  Après publication, l’application et son dossier <code>C:\Program Files\</code> sont verrouillés.
                </span>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => void handlePublish()}
                  className="inline-flex items-center gap-2 rounded bg-[#16a34a] px-5 py-1.5 text-[12.5px] font-bold text-white shadow hover:bg-[#15803d] disabled:opacity-60"
                >
                  <Rocket className="h-4 w-4" />
                  <span>{publishing ? 'Compilation...' : 'Publier & Verrouiller'}</span>
                </button>
              </div>

              {/* Optional Code Examples strictly at the very bottom — nothing loaded unless clicked */}
              <div className="rounded-lg border border-[#333] bg-[#1a1a1c]">
                <button
                  type="button"
                  onClick={() => setShowExamples((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[11.5px] font-semibold text-[#94a3b8] hover:text-white"
                >
                  <span>Exemples de code (optionnels — rien n’est chargé par défaut)</span>
                  {showExamples ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                {showExamples && (
                  <div className="grid grid-cols-2 gap-2 border-t border-[#333] p-3 sm:grid-cols-4">
                    {[
                      { id: 'starter' as const, label: 'Appli HTML/JS', icon: Code2 },
                      { id: 'game' as const, label: 'Jeu 2D Casse-briques', icon: Gamepad2 },
                      { id: 'xp-tool' as const, label: 'Outil style XP', icon: Calculator },
                      { id: 'tabs' as const, label: 'Appli à onglets', icon: Layers },
                    ].map((tpl) => {
                      const Icon = tpl.icon;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => applyTemplate(tpl.id)}
                          className="flex flex-col items-center gap-1 rounded border border-[#3a3a3a] bg-[#252526] p-2.5 text-[10.5px] text-[#e2e8f0] hover:border-[#38bdf8] hover:bg-[#0f172a]"
                        >
                          <Icon className="h-4 w-4 text-[#38bdf8]" />
                          <span>{tpl.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {(viewMode === 'editor' || viewMode === 'split') && (
            <div className="flex min-h-0 flex-1 overflow-hidden">
              {/* Code Editor Column */}
              <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                {/* File Tabs */}
                <div className="flex items-center overflow-x-auto border-b border-[#333] bg-[#252526]">
                  {openTabs.map((path) => {
                    const isAct = path === activeFilePath;
                    const label = path.split('/').pop() || path;
                    return (
                      <div
                        key={path}
                        onClick={() => setActiveFilePath(path)}
                        className={`flex shrink-0 cursor-pointer items-center gap-1.5 border-r border-[#333] px-3 py-1.5 text-[11px] ${
                          isAct ? 'border-t-2 border-t-[#38bdf8] bg-[#1e1e1e] font-bold text-white' : 'text-[#94a3b8] hover:bg-[#2d2d2d]'
                        }`}
                      >
                        <span>{label}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            closeFileTab(path);
                          }}
                          className="rounded p-0.5 hover:bg-white/10"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                  <div className="ml-auto flex shrink-0 items-center gap-1 px-2">
                    {activeFile && activeExtSuggestion && (
                      <button
                        type="button"
                        onClick={() => renameFilePath(activeFile.path, activeExtSuggestion.nextPath)}
                        className="inline-flex items-center gap-1 rounded bg-[#f59e0b]/20 px-2 py-0.5 text-[10px] font-bold text-[#fbbf24] hover:bg-[#f59e0b]/35"
                        title="Appliquer automatiquement l’extension détectée à partir du code"
                      >
                        <span>Appliquer {activeExtSuggestion.detected.ext}</span>
                      </button>
                    )}
                    {activeFile?.isText && (
                      <button
                        type="button"
                        onClick={handleFormatActive}
                        className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] text-[#cbd5e1] hover:bg-[#334155]"
                        title="Formater l’indentation"
                      >
                        <Wand2 className="h-3 w-3" />
                        <span className="hidden md:inline">Formater</span>
                      </button>
                    )}
                    {activeFile && (
                      <button
                        type="button"
                        onClick={() => setEntryFilePath(activeFile.path)}
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          entryFilePath === activeFile.path ? 'bg-[#16a34a] text-white' : 'bg-[#334155] text-[#cbd5e1]'
                        }`}
                      >
                        {entryFilePath === activeFile.path ? 'MAIN' : 'Définir MAIN'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Editor Body with Line Numbers & Autocomplete Popup */}
                {activeFile && activeFile.isText ? (
                  <div className="relative flex min-h-0 flex-1 overflow-hidden bg-[#1e1e1e]">
                    <pre
                      ref={gutterRef}
                      aria-hidden="true"
                      className="w-11 shrink-0 overflow-hidden border-r border-[#2d2d2d] bg-[#1b1b1c] py-3 pr-2 text-right font-[var(--font-dos)] text-[12px] leading-[1.55] text-[#64748b] select-none"
                    >
                      {activeLines}
                    </pre>
                    <textarea
                      ref={editorRef}
                      value={activeFile.textContent || ''}
                      onChange={(e) => updateActiveFileContent(e.target.value, e.target.selectionStart)}
                      onKeyDown={handleEditorKeyDown}
                      onBlur={() => window.setTimeout(() => setSuggestions(null), 150)}
                      onScroll={(e) => {
                        if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                      }}
                      placeholder="Tapez votre code ici... (ex: <h1> ferme automatiquement en </h1>, prédictions automatiques HTML/CSS/JS/Python, détection d’extension)"
                      spellCheck={false}
                      className="xp-scroll min-h-0 min-w-0 flex-1 resize-none bg-[#1e1e1e] p-3 font-[var(--font-dos)] text-[12px] leading-[1.55] text-[#e2e8f0] focus:outline-none"
                    />

                    {/* Smart Autocomplete Prediction Popup */}
                    {suggestions && suggestions.items.length > 0 && (
                      <div className="absolute right-4 bottom-3 z-20 w-[260px] overflow-hidden rounded-md border border-[#38bdf8]/60 bg-[#0f172a] shadow-2xl">
                        <div className="flex items-center justify-between border-b border-[#1e293b] bg-[#1e293b] px-2.5 py-1 text-[9.5px] font-bold text-[#94a3b8]">
                          <span>PRÉDICTIONS (Tab / Entrée)</span>
                          <span>↑↓</span>
                        </div>
                        {suggestions.items.map((s, idx) => (
                          <button
                            key={`${s.label}-${idx}`}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applySuggestion(s);
                            }}
                            className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] ${
                              idx === selectedSuggestion ? 'bg-[#0e639c] text-white' : 'text-[#cbd5e1] hover:bg-[#1e293b]'
                            }`}
                          >
                            <span className="font-mono font-bold">{s.label}</span>
                            <span className="truncate text-[9.5px] opacity-80">{s.detail}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-[#94a3b8]">
                    <FileCode2 className="h-10 w-10 text-[#475569]" />
                    <p>{activeFile ? 'Fichier binaire inclus lors de la publication.' : 'Créez un fichier vide ou importez vos fichiers à gauche.'}</p>
                  </div>
                )}

                {/* Real-time Diagnostics / Code Interpreter Strip */}
                {activeFile && activeFile.isText && activeDiagnostics.length > 0 && (
                  <div className="flex flex-col gap-0.5 border-t border-[#334155] bg-[#1a1510] px-3 py-1 text-[10.5px]">
                    {activeDiagnostics.map((d, i) => (
                      <div
                        key={i}
                        className={`flex items-center gap-1.5 ${
                          d.level === 'error' ? 'text-[#f87171]' : 'text-[#fbbf24]'
                        }`}
                      >
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        <span className="font-mono font-bold">L{d.line}</span>
                        <span>{d.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Split Live Preview Pane */}
              {viewMode === 'split' && (
                <div className="flex min-w-0 flex-1 flex-col border-l border-[#333] bg-white">
                  <div className="flex items-center justify-between border-b border-[#333] bg-[#2d2d2d] px-2.5 py-1 text-[10.5px] text-[#e2e8f0]">
                    <span className="truncate">Aperçu direct ({entryFilePath || 'index.html'})</span>
                    <button
                      type="button"
                      onClick={() => void buildPreviewFromFiles(files, entryFilePath)}
                      className="inline-flex items-center gap-1 rounded bg-[#0e639c] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#1177bb]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Actualiser (Ctrl+S)</span>
                    </button>
                  </div>
                  <iframe
                    key={`${previewTick}-${pointerLock ? 'pl' : 'no'}`}
                    title="Aperçu live VS Code XP"
                    srcDoc={previewHtml}
                    sandbox={previewSandbox}
                    referrerPolicy="no-referrer"
                    className="h-full w-full flex-1 border-0 bg-white"
                  />
                </div>
              )}
            </div>
          )}

          {viewMode === 'preview' && (
            <div className="flex h-full min-h-0 flex-col bg-white">
              <div className="flex items-center justify-between border-b border-[#333] bg-[#2d2d2d] px-3 py-1 text-[11px] text-[#e2e8f0]">
                <span>Aperçu isolé : <strong>{name || 'Sans nom'}</strong> ({entryFilePath}){pointerLock ? ' · Souris 3D active' : ''}</span>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => void buildPreviewFromFiles(files, entryFilePath)} className="rounded bg-[#0e639c] px-2 py-0.5 text-[10.5px] text-white">Recharger</button>
                  <button type="button" onClick={() => setViewMode('split')} className="rounded bg-[#334155] px-2 py-0.5 text-[10.5px]">Mode Split</button>
                </div>
              </div>
              <iframe
                key={`${previewTick}-${pointerLock ? 'pl' : 'no'}`}
                title="Aperçu VS Code XP"
                srcDoc={previewHtml}
                sandbox={previewSandbox}
                referrerPolicy="no-referrer"
                className="h-full w-full flex-1 border-0 bg-white"
              />
            </div>
          )}

          {/* Built-in Console Drawer */}
          {consoleOpen && (
            <div className="flex h-[135px] shrink-0 flex-col border-t border-[#334155] bg-[#111827] text-[11px]">
              <div className="flex items-center justify-between border-b border-[#1e293b] px-3 py-1 text-[10.5px] text-[#94a3b8]">
                <span className="font-bold text-[#e2e8f0]">CONSOLE ({consoleLogs.length})</span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setConsoleLogs([])} className="hover:text-white">Vider</button>
                  <button type="button" onClick={() => setConsoleOpen(false)} className="hover:text-white">Fermer</button>
                </div>
              </div>
              <div className="xp-scroll flex-1 overflow-y-auto px-3 py-1.5 font-[var(--font-dos)]">
                {consoleLogs.length === 0 ? (
                  <div className="text-[#64748b]">Aucune sortie console. Utilisez console.log() dans votre code puis actualisez l’aperçu.</div>
                ) : (
                  consoleLogs.map((l) => (
                    <div
                      key={l.id}
                      className={
                        l.level === 'error'
                          ? 'text-[#f87171]'
                          : l.level === 'warn'
                            ? 'text-[#fbbf24]'
                            : 'text-[#86efac]'
                      }
                    >
                      <span className="mr-2 text-[#64748b]">[{l.time}]</span>
                      {l.text}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Status Bar */}
          <div className="flex h-5 shrink-0 items-center justify-between bg-[#007acc] px-2.5 text-[10px] text-white">
            <div className="flex items-center gap-3 truncate">
              <span>VS Code XP</span>
              {activeDetected && (
                <span className="font-bold" style={{ color: '#fff' }}>
                  [{activeDetected.label}{activeDetected.ext ? ` ${activeDetected.ext}` : ''}]
                </span>
              )}
              <span>{activeFile ? `${activeFile.path} · ${(activeFile.textContent || '').split('\n').length} lig.` : `${files.length} fichier(s)`}</span>
              {activeDiagnostics.length > 0 && (
                <span className="font-bold text-[#fde047]">{activeDiagnostics.length} alerte(s)</span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {pointerLock && <span className="font-bold text-[#bbf7d0]">Souris 3D</span>}
              <span>UTF-8</span>
              <span>{formatBytes(totalSize)}</span>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
