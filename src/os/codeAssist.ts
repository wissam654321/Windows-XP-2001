// Smart client-side coding assistant for VS Code XP:
// - Language detection & automatic file extension assignment
// - HTML auto-closing tag helper (e.g. <h1> -> <h1></h1>)
// - Context-aware autocomplete predictions (HTML, CSS, JS, Python)
// - Lightweight real-time syntax interpreter / diagnostics
// - Opt-in 3D game Pointer Lock script (hide mouse cursor while playing, Esc to release)

export interface DetectedLanguage {
  lang: 'html' | 'css' | 'js' | 'json' | 'python' | 'batch' | 'text';
  ext: string;
  label: string;
  color: string;
  confident: boolean;
}

export interface CodeDiagnostic {
  level: 'error' | 'warn';
  line: number;
  message: string;
}

export interface CodeSuggestion {
  label: string;
  insertText: string;
  cursorOffset?: number;
  detail: string;
  kind: 'tag' | 'prop' | 'kw' | 'snippet';
}

export const VOID_HTML_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

export const POINTER_LOCK_SCRIPT = `<script>(function(){
  var allowed = true;
  var origReq = (window.Element && Element.prototype && Element.prototype.requestPointerLock) ? Element.prototype.requestPointerLock : null;

  function focusGame(){
    try {
      window.focus();
      var canvases = document.querySelectorAll('canvas');
      var best = null, bestArea = 0;
      for (var i = 0; i < canvases.length; i++) {
        var r = canvases[i].getBoundingClientRect();
        var area = r.width * r.height;
        if (area > bestArea) { best = canvases[i]; bestArea = area; }
      }
      if (best) {
        if (!best.hasAttribute('tabindex')) best.setAttribute('tabindex', '0');
        best.style.outline = 'none';
        best.focus({ preventScroll: true });
      } else if (document.body && document.body.focus) {
        document.body.focus({ preventScroll: true });
      }
    } catch (e) {}
  }

  function releaseNow(){
    try {
      if (document.pointerLockElement && document.exitPointerLock) {
        document.exitPointerLock();
      }
    } catch (e) {}
    setTimeout(focusGame, 0);
  }

  if (origReq) {
    Element.prototype.requestPointerLock = function(){
      if (!allowed) {
        releaseNow();
        try { if (this && this.focus) this.focus({ preventScroll: true }); } catch (e) {}
        return Promise.resolve();
      }
      try {
        return origReq.apply(this, arguments);
      } catch (e) {
        return Promise.resolve();
      }
    };
  }

  // Safety net: if anything locks the pointer while blocked, release immediately and keep focus
  document.addEventListener('pointerlockchange', function(){
    if (!allowed && document.pointerLockElement) {
      releaseNow();
    } else if (!document.pointerLockElement) {
      setTimeout(focusGame, 0);
    }
  }, true);

  // Keep keyboard focus alive when clicking on canvas while pointer lock is blocked
  document.addEventListener('pointerup', function(e){
    if (allowed) return;
    var tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    setTimeout(focusGame, 0);
  }, true);

  window.addEventListener('message', function(e){
    if (!e || !e.data || e.data.type !== 'xp-set-pointer-lock') return;
    allowed = Boolean(e.data.allowed);
    if (!allowed) releaseNow();
    else setTimeout(focusGame, 0);
  });

  window.xpGame = {
    isAllowed: function(){ return allowed; },
    setAllowed: function(v){
      allowed = Boolean(v);
      if (!allowed) releaseNow();
      else setTimeout(focusGame, 0);
    },
    unlock: releaseNow,
    focus: focusGame
  };
})();</script>`;

export function injectHtmlScript(html: string, scriptBlock: string): string {
  if (!scriptBlock) return html;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}\n${scriptBlock}`);
  }
  return `${scriptBlock}\n${html}`;
}

export function getExt(fileName: string): string {
  const m = fileName.toLowerCase().match(/(\.[a-z0-9]+)$/);
  return m ? m[1] : '';
}

export function detectLanguageFromCode(content: string, fileName = ''): DetectedLanguage {
  const ext = getExt(fileName);
  const src = (content || '').trim();

  // First check explicit known extensions
  if (ext === '.html' || ext === '.htm') return { lang: 'html', ext: '.html', label: 'HTML', color: '#f97316', confident: true };
  if (ext === '.css') return { lang: 'css', ext: '.css', label: 'CSS', color: '#38bdf8', confident: true };
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return { lang: 'js', ext: '.js', label: 'JavaScript', color: '#facc15', confident: true };
  if (ext === '.json') return { lang: 'json', ext: '.json', label: 'JSON', color: '#a3e635', confident: true };
  if (ext === '.py') return { lang: 'python', ext: '.py', label: 'Python', color: '#60a5fa', confident: true };
  if (ext === '.bat' || ext === '.cmd') return { lang: 'batch', ext: '.bat', label: 'Batch', color: '#c084fc', confident: true };

  if (!src) return { lang: 'text', ext: ext || '', label: 'Texte', color: '#94a3b8', confident: false };

  // Content-based smart recognition
  if (/^\s*<!doctype\s+html/i.test(src) || /<\s*(html|head|body|div|h[1-6]|p|button|canvas|section|script|style)\b/i.test(src)) {
    return { lang: 'html', ext: '.html', label: 'HTML', color: '#f97316', confident: true };
  }
  if (/^\s*@echo\s+off/im.test(src) || /^\s*(pause|echo\s+|set\s+\w+=|cls)\b/im.test(src)) {
    return { lang: 'batch', ext: '.bat', label: 'Batch', color: '#c084fc', confident: true };
  }
  if (/^\s*[\[{][\s\S]*[\]}]\s*$/.test(src)) {
    try {
      JSON.parse(src);
      return { lang: 'json', ext: '.json', label: 'JSON', color: '#a3e635', confident: true };
    } catch {
      // fall through
    }
  }
  if (/^\s*(def\s+\w+\s*\(|class\s+\w+[:(]|import\s+\w+|from\s+\w+\s+import|print\s*\(|if\s+__name__\s*==)/m.test(src)) {
    return { lang: 'python', ext: '.py', label: 'Python', color: '#60a5fa', confident: true };
  }
  if (/\b(function\s+\w*|const\s+\w+\s*=|let\s+\w+\s*=|var\s+\w+\s*=|document\.(getElementById|querySelector|createElement)|window\.addEventListener|console\.(log|warn|error)|=>\s*\{)/m.test(src)) {
    return { lang: 'js', ext: '.js', label: 'JavaScript', color: '#facc15', confident: true };
  }
  if (/[.#a-z*][^{};]*\{\s*[a-z-]+\s*:\s*[^;{}]+;/i.test(src) && !/function\s*\(/.test(src)) {
    return { lang: 'css', ext: '.css', label: 'CSS', color: '#38bdf8', confident: true };
  }

  return { lang: 'text', ext: ext || '', label: 'Texte', color: '#94a3b8', confident: false };
}

export function applyDetectedExtension(path: string, content: string): { nextPath: string; detected: DetectedLanguage } | null {
  const detected = detectLanguageFromCode(content, path);
  if (!detected.confident || !detected.ext) return null;
  const currentExt = getExt(path);
  if (currentExt && currentExt !== '.txt') return null;
  const base = currentExt === '.txt' ? path.slice(0, -4) : path;
  const nextPath = `${base}${detected.ext}`;
  if (nextPath === path) return null;
  return { nextPath, detected };
}

export function getAutoCloseTag(textBeforeCursor: string, textAfterCursor: string): string | null {
  // Check if text right before cursor ends with an opening HTML tag just closed with `>`
  const match = textBeforeCursor.match(/<([a-zA-Z][a-zA-Z0-9-]*)(?:\s+[^<>]*?)?>$/);
  if (!match) return null;
  const full = match[0];
  if (full.endsWith('/>')) return null; // self-closing
  const tag = match[1].toLowerCase();
  if (VOID_HTML_TAGS.has(tag)) return null;
  if (textAfterCursor.toLowerCase().startsWith(`</${tag}>`)) return null;
  return `</${tag}>`;
}

const HTML_TAGS: CodeSuggestion[] = [
  { label: '!html5', insertText: '<!doctype html>\n<html lang="fr">\n<head>\n  <meta charset="utf-8" />\n  <title>Mon Appli</title>\n</head>\n<body>\n  \n</body>\n</html>', cursorOffset: 109, detail: 'Structure HTML5 complète', kind: 'snippet' },
  { label: '<h1>', insertText: '<h1></h1>', cursorOffset: 4, detail: 'Titre principal', kind: 'tag' },
  { label: '<h2>', insertText: '<h2></h2>', cursorOffset: 4, detail: 'Sous-titre', kind: 'tag' },
  { label: '<p>', insertText: '<p></p>', cursorOffset: 3, detail: 'Paragraphe', kind: 'tag' },
  { label: '<div>', insertText: '<div></div>', cursorOffset: 5, detail: 'Conteneur bloc', kind: 'tag' },
  { label: '<span>', insertText: '<span></span>', cursorOffset: 6, detail: 'Conteneur inline', kind: 'tag' },
  { label: '<button>', insertText: '<button></button>', cursorOffset: 8, detail: 'Bouton cliquable', kind: 'tag' },
  { label: '<input>', insertText: '<input type="text" placeholder="" />', cursorOffset: 32, detail: 'Champ texte', kind: 'tag' },
  { label: '<canvas>', insertText: '<canvas id="game" width="640" height="480"></canvas>', cursorOffset: 52, detail: 'Zone de dessin 2D/3D', kind: 'tag' },
  { label: '<a>', insertText: '<a href=""></a>', cursorOffset: 9, detail: 'Lien hypertexte', kind: 'tag' },
  { label: '<img>', insertText: '<img src="" alt="" />', cursorOffset: 10, detail: 'Image', kind: 'tag' },
  { label: '<ul>', insertText: '<ul>\n  <li></li>\n</ul>', cursorOffset: 11, detail: 'Liste à puces', kind: 'tag' },
  { label: '<section>', insertText: '<section>\n  \n</section>', cursorOffset: 12, detail: 'Section', kind: 'tag' },
  { label: '<style>', insertText: '<style>\n  \n</style>', cursorOffset: 10, detail: 'Feuille CSS intégrée', kind: 'tag' },
  { label: '<script>', insertText: '<script>\n  \n</script>', cursorOffset: 11, detail: 'Script JS intégré', kind: 'tag' },
  { label: '<link>', insertText: '<link rel="stylesheet" href="style.css" />', cursorOffset: 42, detail: 'Lier un fichier CSS', kind: 'tag' },
];

const CSS_PROPS: CodeSuggestion[] = [
  { label: 'display: flex;', insertText: 'display: flex;', detail: 'Disposition flexible', kind: 'prop' },
  { label: 'justify-content:', insertText: 'justify-content: center;', detail: 'Alignement horizontal', kind: 'prop' },
  { label: 'align-items:', insertText: 'align-items: center;', detail: 'Alignement vertical', kind: 'prop' },
  { label: 'background:', insertText: 'background: #1e293b;', detail: 'Couleur de fond', kind: 'prop' },
  { label: 'color:', insertText: 'color: #ffffff;', detail: 'Couleur du texte', kind: 'prop' },
  { label: 'padding:', insertText: 'padding: 12px;', detail: 'Marge interne', kind: 'prop' },
  { label: 'margin:', insertText: 'margin: 0;', detail: 'Marge externe', kind: 'prop' },
  { label: 'border-radius:', insertText: 'border-radius: 8px;', detail: 'Coins arrondis', kind: 'prop' },
  { label: 'font-family:', insertText: 'font-family: Tahoma, sans-serif;', detail: 'Police', kind: 'prop' },
  { label: 'font-size:', insertText: 'font-size: 16px;', detail: 'Taille du texte', kind: 'prop' },
  { label: 'width:', insertText: 'width: 100%;', detail: 'Largeur', kind: 'prop' },
  { label: 'height:', insertText: 'height: 100vh;', detail: 'Hauteur', kind: 'prop' },
  { label: 'position:', insertText: 'position: relative;', detail: 'Positionnement', kind: 'prop' },
  { label: 'box-shadow:', insertText: 'box-shadow: 0 8px 24px rgba(0,0,0,0.25);', detail: 'Ombre portée', kind: 'prop' },
  { label: 'cursor: pointer;', insertText: 'cursor: pointer;', detail: 'Curseur main', kind: 'prop' },
];

const JS_SNIPPETS: CodeSuggestion[] = [
  { label: 'console.log()', insertText: 'console.log();', cursorOffset: 12, detail: 'Afficher dans la console', kind: 'kw' },
  { label: 'function', insertText: 'function nom() {\n  \n}', cursorOffset: 19, detail: 'Déclarer une fonction', kind: 'snippet' },
  { label: 'const', insertText: 'const nom = ;', cursorOffset: 12, detail: 'Constante', kind: 'kw' },
  { label: 'let', insertText: 'let valeur = ;', cursorOffset: 13, detail: 'Variable', kind: 'kw' },
  { label: 'document.getElementById', insertText: "document.getElementById('')", cursorOffset: 25, detail: 'Sélectionner par ID', kind: 'kw' },
  { label: 'document.querySelector', insertText: "document.querySelector('')", cursorOffset: 24, detail: 'Sélectionner CSS', kind: 'kw' },
  { label: 'addEventListener', insertText: "addEventListener('click', () => {\n  \n});", cursorOffset: 36, detail: 'Écouter un événement', kind: 'snippet' },
  { label: 'requestAnimationFrame', insertText: 'requestAnimationFrame(loop);', detail: 'Boucle 60 FPS jeu', kind: 'kw' },
  { label: 'requestPointerLock', insertText: 'canvas.requestPointerLock();', detail: 'Capturer la souris 3D', kind: 'kw' },
  { label: 'setInterval', insertText: 'setInterval(() => {\n  \n}, 1000);', cursorOffset: 22, detail: 'Minuteur répétitif', kind: 'snippet' },
  { label: 'if / else', insertText: 'if (condition) {\n  \n} else {\n  \n}', cursorOffset: 4, detail: 'Condition', kind: 'snippet' },
];

const PY_SNIPPETS: CodeSuggestion[] = [
  { label: 'print()', insertText: 'print("")', cursorOffset: 7, detail: 'Afficher un message', kind: 'kw' },
  { label: 'def', insertText: 'def fonction():\n  pass', cursorOffset: 4, detail: 'Définir une fonction', kind: 'snippet' },
  { label: 'for i in range', insertText: 'for i in range(10):\n  print(i)', cursorOffset: 15, detail: 'Boucle for', kind: 'snippet' },
  { label: 'if / else', insertText: 'if condition:\n  pass\nelse:\n  pass', cursorOffset: 3, detail: 'Condition Python', kind: 'snippet' },
  { label: 'input()', insertText: 'input("Question : ")', detail: 'Lire au clavier', kind: 'kw' },
];

export function getAutocompleteSuggestions(
  textBeforeCursor: string,
  lang: DetectedLanguage['lang']
): { token: string; startOffset: number; items: CodeSuggestion[] } | null {
  const tokenMatch = textBeforeCursor.match(/([!<a-zA-Z_][a-zA-Z0-9_.:-]*)$/);
  if (!tokenMatch) return null;
  const rawToken = tokenMatch[1];
  const token = rawToken.replace(/^</, '').toLowerCase();
  if (!token) return null;

  let pool: CodeSuggestion[] = [];
  if (lang === 'html') {
    pool = rawToken.startsWith('<') || rawToken.startsWith('!') ? HTML_TAGS : [...HTML_TAGS, ...JS_SNIPPETS];
  } else if (lang === 'css') {
    pool = CSS_PROPS;
  } else if (lang === 'python') {
    pool = PY_SNIPPETS;
  } else {
    pool = JS_SNIPPETS;
  }

  const items = pool
    .filter((s) => {
      const cleanLabel = s.label.replace(/^</, '').toLowerCase();
      return cleanLabel.startsWith(token) && cleanLabel !== token;
    })
    .slice(0, 6);

  if (items.length === 0) return null;
  return { token: rawToken, startOffset: textBeforeCursor.length - rawToken.length, items };
}

export function analyzeCodeDiagnostics(content: string, lang: DetectedLanguage['lang']): CodeDiagnostic[] {
  const diagnostics: CodeDiagnostic[] = [];
  if (!content.trim()) return diagnostics;

  if (lang === 'json') {
    try {
      JSON.parse(content);
    } catch (e) {
      diagnostics.push({
        level: 'error',
        line: 1,
        message: `JSON invalide : ${e instanceof Error ? e.message : 'erreur de syntaxe'}`,
      });
    }
    return diagnostics;
  }

  if (lang === 'html') {
    const stack: Array<{ tag: string; line: number }> = [];
    const lines = content.split('\n');
    let inScriptOrStyle: string | null = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)(?:\s+[^<>]*?)?\/?>/g;
      let m: RegExpExecArray | null;
      while ((m = tagRe.exec(line)) !== null) {
        const full = m[0];
        const tag = m[1].toLowerCase();
        if (full.startsWith('<!--') || full.endsWith('/>') || VOID_HTML_TAGS.has(tag)) continue;
        if (inScriptOrStyle) {
          if (full.startsWith('</') && tag === inScriptOrStyle) {
            inScriptOrStyle = null;
            stack.pop();
          }
          continue;
        }
        if (full.startsWith('</')) {
          if (stack.length === 0) {
            diagnostics.push({ level: 'error', line: i + 1, message: `Balise fermante </${tag}> sans ouverture.` });
          } else {
            const top = stack[stack.length - 1];
            if (top.tag !== tag) {
              diagnostics.push({
                level: 'warn',
                line: i + 1,
                message: `Attendu </${top.tag}> (ouvert ligne ${top.line}) avant </${tag}>.`,
              });
            } else {
              stack.pop();
            }
          }
        } else {
          stack.push({ tag, line: i + 1 });
          if (tag === 'script' || tag === 'style') inScriptOrStyle = tag;
        }
      }
    }
    for (const unclosed of stack.slice(-3)) {
      diagnostics.push({
        level: 'warn',
        line: unclosed.line,
        message: `Balise <${unclosed.tag}> non fermée (ajoutez </${unclosed.tag}>).`,
      });
    }
    return diagnostics.slice(0, 4);
  }

  // Balanced braces / parens / brackets for JS, CSS, Python
  const lines = content.split('\n');
  const pairs: Record<string, string> = { '{': '}', '(': ')', '[': ']' };
  const closers: Record<string, string> = { '}': '{', ')': '(', ']': '[' };
  const stack: Array<{ ch: string; line: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (lang === 'python' && /^\s*(def|if|elif|else|for|while|class|try|except)\b/.test(line) && !line.trim().endsWith(':') && !line.trim().startsWith('#')) {
      diagnostics.push({ level: 'warn', line: i + 1, message: 'Il manque peut-être « : » en fin de ligne Python.' });
    }
    let inStr: string | null = null;
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (inStr) {
        if (ch === inStr && line[c - 1] !== '\\') inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        inStr = ch;
        continue;
      }
      if (ch === '/' && line[c + 1] === '/' && lang === 'js') break;
      if (ch === '#' && lang === 'python') break;
      if (pairs[ch]) {
        stack.push({ ch, line: i + 1 });
      } else if (closers[ch]) {
        const last = stack.pop();
        if (!last || last.ch !== closers[ch]) {
          diagnostics.push({ level: 'error', line: i + 1, message: `Caractère « ${ch} » inattendu.` });
        }
      }
    }
  }
  if (stack.length > 0) {
    const top = stack[stack.length - 1];
    diagnostics.push({ level: 'error', line: top.line, message: `« ${top.ch} » ouvert ligne ${top.line} non fermé.` });
  }
  return diagnostics.slice(0, 4);
}
