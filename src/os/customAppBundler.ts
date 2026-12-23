import { CustomAppRecord, VfsNode } from './types';
import { idbGetBlob } from './idbStorage';

function normalizeRelPath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .split('?')[0]
    .split('#')[0]
    .trim();
}

function resolveRelativePath(baseFile: string, ref: string): string {
  const cleanRef = normalizeRelPath(ref);
  if (!baseFile.includes('/')) return cleanRef;
  const baseParts = baseFile.split('/').slice(0, -1);
  for (const part of cleanRef.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join('/');
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Lecture impossible'));
    reader.readAsDataURL(blob);
  });
}

function isProbablyExternal(url: string): boolean {
  return /^(https?:|data:|blob:|mailto:|tel:|#|javascript:)/i.test(url.trim());
}

export function guessMimeType(fileName: string, fallback = 'application/octet-stream'): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html';
  if (lower.endsWith('.css')) return 'text/css';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'application/javascript';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.py') || lower.endsWith('.bat') || lower.endsWith('.cmd')) {
    return 'text/plain';
  }
  return fallback;
}

export function isTextFileName(fileName: string): boolean {
  return /\.(html?|css|m?js|ts|tsx|jsx|json|txt|md|py|bat|cmd|xml|svg|csv|ini|cfg|log|yml|yaml|sql)$/i.test(
    fileName
  );
}

export async function bundleCustomHtmlApp(
  entryPath: string,
  fileMap: Map<string, { text?: string; blob?: Blob; mimeType: string }>
): Promise<string> {
  const findEntry = (ref: string) => {
    const resolved = resolveRelativePath(entryPath, ref);
    const candidates = [resolved, normalizeRelPath(ref)];
    for (const key of candidates) {
      if (fileMap.has(key)) return { key, item: fileMap.get(key)! };
    }
    const lowerTarget = resolved.toLowerCase();
    for (const [k, v] of fileMap.entries()) {
      if (k.toLowerCase() === lowerTarget) return { key: k, item: v };
    }
    const baseName = lowerTarget.split('/').pop() || lowerTarget;
    for (const [k, v] of fileMap.entries()) {
      if (k.toLowerCase().split('/').pop() === baseName) return { key: k, item: v };
    }
    return null;
  };

  const getText = async (key: string): Promise<string> => {
    const item = fileMap.get(key);
    if (!item) return '';
    if (item.text !== undefined) return item.text;
    if (item.blob) return await item.blob.text().catch(() => '');
    return '';
  };

  const getDataUrl = async (key: string): Promise<string | null> => {
    const item = fileMap.get(key);
    if (!item) return null;
    if (item.blob) {
      try {
        return await blobToDataUrl(item.blob);
      } catch {
        return null;
      }
    }
    if (item.text !== undefined) {
      const mime = item.mimeType || guessMimeType(key, 'text/plain');
      const b = new Blob([item.text], { type: mime });
      return await blobToDataUrl(b).catch(() => null);
    }
    return null;
  };

  const inlineCssUrls = async (css: string, cssPath: string): Promise<string> => {
    const matches = Array.from(css.matchAll(/url\((['"]?)([^'")]+)\1\)/gi));
    let out = css;
    for (const m of matches) {
      const full = m[0];
      const rawUrl = m[2].trim();
      if (!rawUrl || isProbablyExternal(rawUrl)) continue;
      const found = findEntry(resolveRelativePath(cssPath, rawUrl));
      if (!found) continue;
      const dataUrl = await getDataUrl(found.key);
      if (dataUrl) {
        out = out.split(full).join(`url("${dataUrl}")`);
      }
    }
    return out;
  };

  const entryItem = findEntry(entryPath);
  if (!entryItem) return '<!doctype html><html><body><p>Fichier d’entrée introuvable.</p></body></html>';
  let html = await getText(entryItem.key);

  // Inline <link rel="stylesheet" href="...">
  const linkTags = Array.from(html.matchAll(/<link\b[^>]*href=(['"])([^'"]+)\1[^>]*>/gi));
  for (const m of linkTags) {
    const tag = m[0];
    if (!/stylesheet/i.test(tag)) continue;
    const href = m[2];
    if (isProbablyExternal(href)) continue;
    const found = findEntry(href);
    if (!found) continue;
    const rawCss = await getText(found.key);
    const inlinedCss = await inlineCssUrls(rawCss, found.key);
    html = html.replace(tag, () => `<style data-xp-src="${found.key}">\n${inlinedCss}\n</style>`);
  }

  // Inline <script src="...">
  const scriptTags = Array.from(html.matchAll(/<script\b[^>]*src=(['"])([^'"]+)\1[^>]*>\s*<\/script>/gi));
  for (const m of scriptTags) {
    const tag = m[0];
    const src = m[2];
    if (isProbablyExternal(src)) continue;
    const found = findEntry(src);
    if (!found) continue;
    const js = await getText(found.key);
    const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
    html = html.replace(tag, () => `<script data-xp-src="${found.key}">\n${safeJs}\n</script>`);
  }

  // Inline relative src/href on img, audio, video, source
  const mediaMatches = Array.from(
    html.matchAll(/(<(?:img|audio|video|source)\b[^>]*?\bsrc=)(['"])([^'"]+)\2/gi)
  );
  for (const m of mediaMatches) {
    const prefix = m[1];
    const quote = m[2];
    const rawSrc = m[3];
    if (isProbablyExternal(rawSrc)) continue;
    const found = findEntry(rawSrc);
    if (!found) continue;
    const dataUrl = await getDataUrl(found.key);
    if (dataUrl) {
      html = html.split(m[0]).join(`${prefix}${quote}${dataUrl}${quote}`);
    }
  }

  // Inline CSS url(...) inside inline <style> blocks
  const styleBlocks = Array.from(html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi));
  for (const m of styleBlocks) {
    const css = m[1];
    if (/url\(/i.test(css)) {
      const updated = await inlineCssUrls(css, entryItem.key);
      if (updated !== css) {
        html = html.replace(m[0], () => m[0].replace(css, updated));
      }
    }
  }

  return html;
}

export async function loadCustomAppFileMap(
  app: CustomAppRecord,
  nodes: VfsNode[]
): Promise<Map<string, { text?: string; blob?: Blob; mimeType: string }>> {
  const map = new Map<string, { text?: string; blob?: Blob; mimeType: string }>();
  for (const f of app.files) {
    const node = nodes.find((n) => n.id === f.nodeId);
    let blob: Blob | null = null;
    if (node?.hasBlob) {
      blob = await idbGetBlob(node.id).catch(() => null);
    }
    const text = node?.content;
    map.set(f.path, {
      text,
      blob: blob || undefined,
      mimeType: f.mimeType || guessMimeType(f.name),
    });
  }
  return map;
}
