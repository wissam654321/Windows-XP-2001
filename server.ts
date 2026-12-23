import 'dotenv/config';
import express, { Request, Response } from 'express';
import dns from 'dns/promises';
import net from 'net';
import path from 'path';
import fs from 'fs';
import http from 'http';
import https from 'https';
import { fileURLToPath } from 'url';
import { HttpProxyAgent } from 'http-proxy-agent';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Separate rate limits: generous for proxied page assets (CSS/images/fonts), tighter for page/search fetches
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, maxPerMin = 50): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= maxPerMin) return false;
  entry.count += 1;
  return true;
}

function isPrivateIp(ip: string): boolean {
  const clean = ip.toLowerCase().trim();
  if (clean.startsWith('::ffff:')) {
    return isPrivateIp(clean.slice(7));
  }
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true;
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Adresse URL invalide.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Seuls les protocoles HTTP et HTTPS sont autorisés.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Accès aux adresses locales ou internes bloqué par le bouclier VM.');
  }
  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    throw new Error('Adresse IP privée bloquée par le bouclier VM.');
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records.length) {
    throw new Error('Nom de domaine introuvable.');
  }
  for (const r of records) {
    if (isPrivateIp(r.address)) {
      throw new Error('Résolution DNS vers une adresse privée bloquée.');
    }
  }
  return parsed;
}

const CIRCUIT_LANG_MAP: Record<string, string> = {
  auto: 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
  ch: 'de-CH,fr-CH;q=0.9,it-CH;q=0.8,en;q=0.6',
  is: 'is-IS,en-GB;q=0.9,fr;q=0.7',
  nl: 'nl-NL,en-US;q=0.9,fr;q=0.7',
  se: 'sv-SE,en-US;q=0.9,fr;q=0.7',
  de: 'de-DE,de;q=0.9,en;q=0.7,fr;q=0.5',
};

function isBinaryResponseHeaders(contentType: string, contentDisposition: string): boolean {
  const ctLower = contentType.toLowerCase();
  const cdLower = contentDisposition.toLowerCase();
  return (
    cdLower.includes('attachment') ||
    ctLower.includes('application/octet-stream') ||
    ctLower.includes('application/x-msdownload') ||
    ctLower.includes('application/x-msi') ||
    ctLower.includes('application/zip') ||
    ctLower.includes('application/x-zip') ||
    ctLower.includes('application/x-7z') ||
    ctLower.includes('application/x-rar') ||
    ctLower.includes('application/gzip') ||
    ctLower.includes('application/pdf') ||
    ctLower.startsWith('audio/') ||
    ctLower.startsWith('video/')
  );
}

interface ActiveProxyState {
  url: string | null;
  hostLabel: string | null;
  mode: 'relay' | 'external';
}

const activeProxyState: ActiveProxyState = {
  url: null,
  hostLabel: null,
  mode: 'relay',
};

function sanitizeProxyHostLabel(raw: string): string {
  try {
    const u = new URL(raw);
    return `${u.protocol}//${u.hostname}${u.port ? `:${u.port}` : ''}`;
  } catch {
    return 'proxy-externe';
  }
}

function buildProxyAgent(proxyUrl: string, targetProtocol: string) {
  const parsed = new URL(proxyUrl);
  const proto = parsed.protocol.toLowerCase();
  if (proto.startsWith('socks')) {
    return new SocksProxyAgent(proxyUrl);
  }
  if (proto === 'http:' || proto === 'https:') {
    return targetProtocol === 'https:' ? new HttpsProxyAgent(proxyUrl) : new HttpProxyAgent(proxyUrl);
  }
  throw new Error('Protocole proxy non supporté. Utilisez http://, https://, socks5:// ou socks5h://.');
}

function requestViaAgent(
  urlObj: URL,
  proxyUrl: string,
  headers: Record<string, string>,
  maxBytes: number,
  timeoutMs: number,
  method = 'GET',
  body?: string,
  stopIfBinary = false
): Promise<{ status: number; headers: Record<string, string>; buffer: Buffer }> {
  return new Promise((resolve, reject) => {
    let agent: http.Agent | https.Agent;
    try {
      agent = buildProxyAgent(proxyUrl, urlObj.protocol);
    } catch (e) {
      reject(e);
      return;
    }
    const lib = urlObj.protocol === 'https:' ? https : http;
    const req = lib.request(
      {
        hostname: urlObj.hostname,
        port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
        path: `${urlObj.pathname}${urlObj.search}`,
        method,
        headers,
        agent,
        timeout: timeoutMs,
      },
      (res) => {
        const flatHeaders: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.headers)) {
          if (typeof v === 'string') flatHeaders[k.toLowerCase()] = v;
          else if (Array.isArray(v)) flatHeaders[k.toLowerCase()] = v.join(', ');
        }
        const status = res.statusCode || 0;
        const ct = flatHeaders['content-type'] || '';
        const cd = flatHeaders['content-disposition'] || '';
        if (stopIfBinary && isBinaryResponseHeaders(ct, cd)) {
          res.destroy();
          resolve({ status, headers: flatHeaders, buffer: Buffer.alloc(0) });
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > maxBytes) {
            res.destroy();
            resolve({ status, headers: flatHeaders, buffer: Buffer.concat(chunks) });
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve({ status, headers: flatHeaders, buffer: Buffer.concat(chunks) }));
        res.on('error', reject);
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Délai dépassé via le proxy.'));
    });
    req.on('error', reject);
    if (body && method !== 'GET' && method !== 'HEAD') {
      req.write(body);
    }
    req.end();
  });
}

async function probeRealExitIp(proxyUrlOverride?: string | null): Promise<{
  mode: 'relay' | 'external';
  proxyHost: string | null;
  ip: string;
  country: string;
  countryCode: string;
  city: string;
  org: string;
  latencyMs: number;
}> {
  const useProxy = proxyUrlOverride !== undefined ? proxyUrlOverride : activeProxyState.url;
  const mode: 'relay' | 'external' = useProxy ? 'external' : 'relay';
  const proxyHost = useProxy ? sanitizeProxyHostLabel(useProxy) : null;
  const started = Date.now();

  const fetchJson = async (target: string): Promise<Record<string, unknown>> => {
    const u = new URL(target);
    if (useProxy) {
      const r = await requestViaAgent(
        u,
        useProxy,
        { 'User-Agent': 'GoogXP-ProxyCheck/1.0', Accept: 'application/json' },
        64_000,
        9000
      );
      if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
      return JSON.parse(r.buffer.toString('utf8')) as Record<string, unknown>;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const r = await fetch(target, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()) as Record<string, unknown>;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const info = await fetchJson('https://ipwho.is/');
    if (info && info.ip) {
      const conn = (info.connection || {}) as Record<string, unknown>;
      return {
        mode,
        proxyHost,
        ip: String(info.ip),
        country: String(info.country || 'Inconnu'),
        countryCode: String(info.country_code || ''),
        city: String(info.city || ''),
        org: String(conn.isp || conn.org || ''),
        latencyMs: Date.now() - started,
      };
    }
  } catch {
    // Fallback to ipify
  }

  const ipData = await fetchJson('https://api.ipify.org?format=json');
  return {
    mode,
    proxyHost,
    ip: String(ipData.ip || 'Inconnue'),
    country: 'Non résolu',
    countryCode: '',
    city: '',
    org: '',
    latencyMs: Date.now() - started,
  };
}

async function safeFetch(
  rawUrl: string,
  accept: string,
  maxBytes: number,
  options?: {
    method?: string;
    body?: string;
    contentType?: string;
    browserUa?: boolean;
    firefoxUa?: boolean;
    uaProfile?: string;
    circuit?: string;
    stopIfBinary?: boolean;
  }
): Promise<{ url: string; contentType: string; contentDisposition: string; buffer: Buffer }> {
  let currentUrl = rawUrl;
  const ua =
    options?.uaProfile === 'tor'
      ? 'Mozilla/5.0 (Windows NT 10.0; rv:128.0) Gecko/20100101 Firefox/128.0'
      : options?.firefoxUa || options?.uaProfile === 'firefox'
        ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0'
        : options?.browserUa
          ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
          : 'NetSurf-XP-Sandbox/3.0 (Isolated Virtual Browser)';
  const acceptLang =
    CIRCUIT_LANG_MAP[(options?.circuit || 'auto').toLowerCase()] || CIRCUIT_LANG_MAP.auto;

  for (let hop = 0; hop < 8; hop++) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9500);
    let res: globalThis.Response;
    try {
      const headers: Record<string, string> = {
        'User-Agent': ua,
        Accept: accept,
        'Accept-Language': acceptLang,
        'Upgrade-Insecure-Requests': '1',
        DNT: '1',
      };
      if (options?.browserUa && !options?.firefoxUa && options?.uaProfile !== 'tor') {
        headers['Sec-Fetch-Dest'] = 'document';
        headers['Sec-Fetch-Mode'] = 'navigate';
        headers['Sec-Fetch-Site'] = 'none';
      }
      if (options?.contentType && hop === 0) {
        headers['Content-Type'] = options.contentType;
      }
      if (activeProxyState.url) {
        const pr = await requestViaAgent(
          safeUrl,
          activeProxyState.url,
          headers,
          maxBytes,
          9500,
          hop === 0 && options?.method ? options.method : 'GET',
          hop === 0 ? options?.body : undefined,
          Boolean(options?.stopIfBinary)
        );
        if (pr.status >= 300 && pr.status < 400) {
          const loc = pr.headers['location'];
          if (!loc) throw new Error('Redirection vide.');
          currentUrl = new URL(loc, safeUrl).toString();
          continue;
        }
        if (pr.status < 200 || pr.status >= 300) {
          throw new Error(`Le serveur distant a répondu HTTP ${pr.status} via le proxy.`);
        }
        return {
          url: safeUrl.toString(),
          contentType: pr.headers['content-type'] || '',
          contentDisposition: pr.headers['content-disposition'] || '',
          buffer: pr.buffer,
        };
      }

      res = await fetch(safeUrl.toString(), {
        method: hop === 0 && options?.method ? options.method : 'GET',
        body: hop === 0 ? options?.body : undefined,
        redirect: 'manual',
        signal: ctrl.signal,
        headers,
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('Redirection vide.');
      currentUrl = new URL(loc, safeUrl).toString();
      continue;
    }

    if (!res.ok) {
      if ((res.status === 403 || res.status === 429 || res.status === 503) && options?.browserUa && !options?.firefoxUa && hop === 0 && !options?.body) {
        return safeFetch(currentUrl, 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', maxBytes, {
          ...options,
          firefoxUa: true,
        });
      }
      throw new Error(`Le serveur distant a répondu HTTP ${res.status}.`);
    }

    const contentType = res.headers.get('content-type') || '';
    const contentDisposition = res.headers.get('content-disposition') || '';
    if (options?.stopIfBinary && isBinaryResponseHeaders(contentType, contentDisposition)) {
      await res.body?.cancel().catch(() => {});
      return { url: safeUrl.toString(), contentType, contentDisposition, buffer: Buffer.alloc(0) };
    }
    const reader = res.body?.getReader();
    if (!reader) {
      const ab = await res.arrayBuffer();
      return { url: safeUrl.toString(), contentType, contentDisposition, buffer: Buffer.from(ab.slice(0, maxBytes)) };
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          reader.cancel().catch(() => {});
          break;
        }
        chunks.push(value);
      }
    }
    return { url: safeUrl.toString(), contentType, contentDisposition, buffer: Buffer.concat(chunks) };
  }
  throw new Error('Trop de redirections.');
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeHtmlAttr(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

function resolveAbsHttp(raw: string, baseUrl: string): string | null {
  const clean = decodeHtmlEntities(raw).trim();
  if (!clean || clean.startsWith('data:') || clean.startsWith('javascript:') || clean.startsWith('vbscript:') || clean.startsWith('mailto:') || clean.startsWith('tel:') || clean.startsWith('#')) {
    return null;
  }
  try {
    const normalized = clean.startsWith('//') ? `https:${clean}` : clean;
    const u = new URL(normalized, baseUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

function rewriteCssUrls(css: string, baseUrl: string): string {
  // Strip @import of unsafe protocols and rewrite url(...) to proxy-asset
  return css
    .replace(/@import\s+(?:url\(\s*['"]?([^'")]+)['"]?\s*\)|['"]([^'"]+)['"])/gi, (_m, u1, u2) => {
      const abs = resolveAbsHttp(u1 || u2, baseUrl);
      if (!abs) return '';
      return `@import url("/api/proxy-asset?url=${encodeURIComponent(abs)}&kind=css")`;
    })
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, _q, raw) => {
      const trimmed = String(raw || '').trim();
      if (trimmed.startsWith('data:') || trimmed.startsWith('/api/proxy-asset')) return m;
      if (trimmed.startsWith('#')) return m;
      const abs = resolveAbsHttp(trimmed, baseUrl);
      if (!abs) return 'none';
      return `url("/api/proxy-asset?url=${encodeURIComponent(abs)}")`;
    });
}

function rewriteHtmlForRealRender(html: string, baseUrl: string): string {
  let out = html;

  // 1. Strip dangerous executable/embedding tags while KEEPING all visual HTML & CSS
  out = out.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  out = out.replace(/<script\b[^>]*\/>/gi, '');
  out = out.replace(/<(iframe|object|embed|applet|frame|frameset|base)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  out = out.replace(/<(iframe|object|embed|applet|frame|base)\b[^>]*\/?>/gi, '');
  // Remove CSP / refresh meta tags that could break our safe proxy render
  out = out.replace(/<meta[^>]+http-equiv=["']?(?:content-security-policy|refresh|x-frame-options)["']?[^>]*>/gi, '');
  // Remove inline JS event handlers (onclick, onload, onerror, etc.)
  out = out.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Remove SRI integrity, crossorigin & nonce attributes so proxied assets render smoothly
  out = out.replace(/\s+(?:integrity|crossorigin|nonce)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Neutralize javascript: / vbscript: hrefs
  out = out.replace(/(href|src|action)\s*=\s*(["'])\s*(?:javascript|vbscript):[\s\S]*?\2/gi, '$1="#"');
  // Unwrap noscript so JS-heavy sites still display their rich static fallback content
  out = out.replace(/<\/?noscript\b[^>]*>/gi, '');

  // 2. Rewrite inline <style> blocks
  out = out.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_m, attrs, css) => {
    return `<style${attrs}>${rewriteCssUrls(css, baseUrl)}</style>`;
  });

  // 3. Rewrite inline style="...url(...)..."
  out = out.replace(/style=(["'])([\s\S]*?)\1/gi, (_m, q, val) => {
    return `style=${q}${rewriteCssUrls(val, baseUrl)}${q}`;
  });

  // 4. Rewrite <link rel="stylesheet" href="..."> and icon links
  out = out.replace(/<link\b[^>]*>/gi, (tag) => {
    const isSheet = /rel=["'][^"']*stylesheet[^"']*["']/i.test(tag);
    const isPreload = /rel=["'][^"']*preload[^"']*["']/i.test(tag);
    const isIcon = /rel=["'][^"']*icon[^"']*["']/i.test(tag);
    if (!isSheet && !isIcon) {
      if (isPreload) return '';
      return tag;
    }
    const hrefMatch = tag.match(/href=(["'])([^"']+)\1/i);
    if (!hrefMatch) return '';
    const abs = resolveAbsHttp(hrefMatch[2], baseUrl);
    if (!abs) return '';
    const kind = isSheet ? '&kind=css' : '';
    const proxied = `/api/proxy-asset?url=${encodeURIComponent(abs)}${kind}`;
    return tag.replace(/href=(["'])[^"']+\1/i, `href="${escapeHtmlAttr(proxied)}"`);
  });

  // 5. Rewrite <img ... src=..., data-src=..., srcset=...>
  out = out.replace(/<img\b[^>]*>/gi, (tag) => {
    let updated = tag;
    // Support lazy-loaded data-src / data-original
    const srcMatch = updated.match(/\ssrc=(["'])([^"']+)\1/i);
    const dataSrcMatch = updated.match(/\sdata-(?:src|original|lazy-src)=(["'])([^"']+)\1/i);
    const chosenSrc =
      srcMatch && !srcMatch[2].startsWith('data:image/gif;base64,R0lGOD')
        ? srcMatch[2]
        : dataSrcMatch
          ? dataSrcMatch[2]
          : srcMatch
            ? srcMatch[2]
            : null;
    if (chosenSrc && !chosenSrc.startsWith('data:')) {
      const abs = resolveAbsHttp(chosenSrc, baseUrl);
      if (abs) {
        const proxied = `/api/proxy-asset?url=${encodeURIComponent(abs)}`;
        if (srcMatch) {
          updated = updated.replace(/\ssrc=(["'])[^"']+\1/i, ` src="${escapeHtmlAttr(proxied)}"`);
        } else {
          updated = updated.replace(/<img\b/i, `<img src="${escapeHtmlAttr(proxied)}"`);
        }
      }
    }
    // Remove srcset so the browser uses our clean proxied src
    updated = updated.replace(/\ssrcset=(["'])[\s\S]*?\1/gi, '');
    return updated;
  });

  // 6. Recover real image URL from <picture><source srcset="..."></picture> when <img> is missing/tiny
  out = out.replace(/<picture\b[^>]*>([\s\S]*?)<\/picture>/gi, (whole, inner) => {
    const srcSetM = inner.match(/<source[^>]+srcset=(["'])([^"']+)\1/i);
    if (!srcSetM) return whole;
    const firstCandidate = srcSetM[2].split(',')[0]?.trim().split(/\s+/)[0] || '';
    const abs = resolveAbsHttp(firstCandidate, baseUrl);
    if (!abs) return inner.replace(/<source\b[^>]*>/gi, '');
    const proxied = `/api/proxy-asset?url=${encodeURIComponent(abs)}`;
    const cleaned = inner.replace(/<source\b[^>]*>/gi, '');
    if (/<img\b[^>]+src=["']data:image\/gif/i.test(cleaned)) {
      return cleaned.replace(/\ssrc=["']data:image\/gif[^"']*["']/i, ` src="${escapeHtmlAttr(proxied)}"`);
    }
    if (!/<img\b[^>]+src=/i.test(cleaned) && /<img\b/i.test(cleaned)) {
      return cleaned.replace(/<img\b/i, `<img src="${escapeHtmlAttr(proxied)}"`);
    }
    return cleaned;
  });
  out = out.replace(/<source\b[^>]*>/gi, (tag) => (/srcset=/i.test(tag) ? '' : tag));

  // 7. Rewrite <a href="..."> so clicking any link keeps navigating inside our isolated browser!
  out = out.replace(/<a\b[^>]*>/gi, (tag) => {
    let updated = tag.replace(/\starget=(["'])[^"']*\1/gi, '');
    const hrefMatch = updated.match(/\shref=(["'])([^"']+)\1/i);
    if (!hrefMatch) return updated;
    const rawHref = decodeHtmlEntities(hrefMatch[2]).trim();
    if (rawHref.startsWith('#')) return updated;
    const abs = resolveAbsHttp(rawHref, baseUrl);
    if (!abs) return updated;
    const proxied = `/api/render?url=${encodeURIComponent(abs)}`;
    return updated.replace(/\shref=(["'])[^"']+\1/i, ` href="${escapeHtmlAttr(proxied)}"`);
  });

  // 8. Rewrite GET <form action="..."> safely
  out = out.replace(/<form\b[^>]*>/gi, (tag) => {
    const actionMatch = tag.match(/\saction=(["'])([^"']*)\1/i);
    const abs = actionMatch ? resolveAbsHttp(actionMatch[2] || baseUrl, baseUrl) : baseUrl;
    if (!abs) return tag;
    let updated = tag.replace(/\saction=(["'])[^"']*\1/i, '').replace(/\smethod=(["'])[^"']*\1/i, '').replace(/\starget=(["'])[^"']*\1/i, '');
    updated = updated.replace(/<form\b/i, `<form method="GET" action="/api/render"`);
    return updated + `<input type="hidden" name="url" value="${escapeHtmlAttr(abs)}" />`;
  });

  // Inject safe CSS normalization so oversized inline SVGs and JS-hidden reveal blocks render cleanly
  const safeStyle = `<style id="xp-safe-reset">img,video{max-width:100%;height:auto;}svg{max-width:100%;max-height:420px;}[data-aos],[data-animate],.fade-in,.reveal,.js-reveal,.opacity-0-init{opacity:1!important;visibility:visible!important;transform:none!important;}body{overflow-x:hidden!important;}</style>`;
  const injectHead = `<meta name="referrer" content="no-referrer"><meta name="xp-proxied-url" content="${escapeHtmlAttr(baseUrl)}">${safeStyle}`;
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head[^>]*>/i, (m) => `${m}\n${injectHead}`);
  } else {
    out = `<!doctype html><html><head><meta charset="utf-8">${injectHead}</head><body>${out}</body></html>`;
  }

  return out;
}

interface ParsedBlock {
  type: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'img' | 'quote';
  text?: string;
  src?: string;
  alt?: string;
  links?: Array<{ label: string; href: string }>;
}

function parseSafePage(html: string, baseUrl: string) {
  let blockedTrackers = 0;
  let cleaned = html;

  const scriptMatches = cleaned.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
  blockedTrackers += scriptMatches.length;
  cleaned = cleaned.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ');

  const iframeMatches = cleaned.match(/<(iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi) || [];
  blockedTrackers += iframeMatches.length;
  cleaned = cleaned.replace(/<(iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  cleaned = cleaned.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, ' ');

  const titleMatch = cleaned.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : baseUrl;

  const metaDescMatch =
    cleaned.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    cleaned.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  const description = metaDescMatch ? decodeHtmlEntities(metaDescMatch[1]) : '';

  const bodyMatch = cleaned.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const body = bodyMatch ? bodyMatch[1] : cleaned;

  const blocks: ParsedBlock[] = [];
  const downloads: Array<{ name: string; href: string; ext: string }> = [];
  const navLinks: Array<{ label: string; href: string }> = [];
  const seenLinks = new Set<string>();

  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let am: RegExpExecArray | null;
  while ((am = anchorRegex.exec(body)) !== null) {
    const abs = resolveAbsHttp(am[1], baseUrl);
    if (!abs) continue;
    const label = stripTags(am[2]).slice(0, 80);
    if (!label) continue;
    const lower = abs.toLowerCase();
    const extMatch = lower.match(/\.(exe|msi|zip|jar|7z)(\?|#|$)/);
    if (extMatch && downloads.length < 12) {
      downloads.push({
        name: label || path.basename(new URL(abs).pathname),
        href: abs,
        ext: extMatch[1].toUpperCase(),
      });
    }
    if (!seenLinks.has(abs) && navLinks.length < 28 && label.length >= 2) {
      seenLinks.add(abs);
      navLinks.push({ label, href: abs });
    }
  }

  const blockRegex = /<(h1|h2|h3|p|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>|<img\b[^>]*>/gi;
  let bm: RegExpExecArray | null;
  while ((bm = blockRegex.exec(body)) !== null && blocks.length < 120) {
    if (bm[0].toLowerCase().startsWith('<img')) {
      const srcMatch = bm[0].match(/src=["']([^"']+)["']/i);
      const altMatch = bm[0].match(/alt=["']([^"']*)["']/i);
      if (!srcMatch) continue;
      const abs = resolveAbsHttp(srcMatch[1], baseUrl);
      if (!abs) continue;
      if (/track|pixel|analytics|doubleclick|beacon/i.test(abs)) {
        blockedTrackers++;
        continue;
      }
      blocks.push({
        type: 'img',
        src: `/api/proxy-asset?url=${encodeURIComponent(abs)}`,
        alt: altMatch ? decodeHtmlEntities(altMatch[1]) : 'Image distante',
      });
      continue;
    }

    const tag = bm[1].toLowerCase();
    const inner = bm[2];
    const text = stripTags(inner);
    if (!text || text.length < 2) continue;

    const inlineLinks: Array<{ label: string; href: string }> = [];
    const subA = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let sm: RegExpExecArray | null;
    while ((sm = subA.exec(inner)) !== null && inlineLinks.length < 6) {
      const abs = resolveAbsHttp(sm[1], baseUrl);
      const lbl = stripTags(sm[2]).slice(0, 60);
      if (abs && lbl) inlineLinks.push({ label: lbl, href: abs });
    }

    const mappedType: ParsedBlock['type'] =
      tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'li'
        ? tag
        : tag === 'blockquote'
          ? 'quote'
          : 'p';
    blocks.push({
      type: mappedType,
      text: text.slice(0, 800),
      links: inlineLinks.length ? inlineLinks : undefined,
    });
  }

  return {
    url: baseUrl,
    title: title.slice(0, 120),
    description: description.slice(0, 260),
    https: baseUrl.startsWith('https://'),
    blockedTrackers,
    blocks,
    navLinks,
    downloads,
  };
}

function unwrapDdgUrl(raw: string): string {
  let href = decodeHtmlEntities(raw).trim();
  if (href.startsWith('//')) href = `https:${href}`;
  if (href.includes('uddg=')) {
    try {
      const u = new URL(href, 'https://duckduckgo.com');
      const real = u.searchParams.get('uddg');
      if (real) href = decodeURIComponent(real);
    } catch {
      // keep as-is
    }
  }
  return href;
}

function unwrapBingUrl(raw: string): string {
  const href = decodeHtmlEntities(raw).trim();
  if (!href.includes('bing.com/ck/')) return href;
  try {
    const u = new URL(href);
    const enc = u.searchParams.get('u');
    if (enc && enc.startsWith('a1')) {
      const b64 = enc.slice(2).replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
      const decoded = Buffer.from(b64 + pad, 'base64').toString('utf8');
      if (/^https?:\/\//i.test(decoded)) return decoded;
    }
  } catch {
    // keep raw
  }
  return href;
}

function unwrapYahooUrl(raw: string): string {
  const href = decodeHtmlEntities(raw).trim();
  const ruMatch = href.match(/\/RU=([^/]+)\/RK=/i);
  if (ruMatch) {
    try {
      const decoded = decodeURIComponent(ruMatch[1]);
      if (/^https?:\/\//i.test(decoded)) return decoded;
    } catch {
      // fall through
    }
  }
  return href;
}

type SearchItem = { title: string; url: string; snippet: string; source: string };

const WEB_DIRECTORY: Array<{ keys: string[]; item: SearchItem }> = [
  { keys: ['fn', 'fn.gg', 'fortnite', 'epic', 'battle royale'], item: { title: 'Fortnite — Site officiel (fn.gg)', url: 'https://www.fortnite.com', snippet: 'Site officiel de Fortnite et lien court fn.gg : actualités, saisons, modes créatifs et téléchargements.', source: 'fortnite.com' } },
  { keys: ['fn', 'fn.gg', 'fortnite'], item: { title: 'fn.gg — Raccourci officiel Fortnite', url: 'https://fn.gg', snippet: 'Portail officiel court fn.gg redirigeant vers les pages et événements Fortnite d’Epic Games.', source: 'fn.gg' } },
  { keys: ['fn', 'fortnite', 'stats', 'tracker'], item: { title: 'Fortnite Tracker — Statistiques & Classements', url: 'https://fortnitetracker.com', snippet: 'Consultez les statistiques, classements et historiques de parties Fortnite.', source: 'fortnitetracker.com' } },
  { keys: ['github', 'git', 'code', 'repo', 'open source', 'opensource', 'dev'], item: { title: 'GitHub — Hébergement de code & Projets Open Source', url: 'https://github.com', snippet: 'Découvrez des millions de dépôts open source, outils, bibliothèques et projets collaboratifs.', source: 'github.com' } },
  { keys: ['github', 'explore', 'trending'], item: { title: 'GitHub Trending — Projets populaires du jour', url: 'https://github.com/trending', snippet: 'Les dépôts open source les plus populaires sur GitHub aujourd’hui.', source: 'github.com' } },
  { keys: ['gitlab', 'git', 'dev'], item: { title: 'GitLab — Plateforme DevSecOps', url: 'https://gitlab.com', snippet: 'Dépôts Git, intégration continue et gestion de projets logiciels.', source: 'gitlab.com' } },
  { keys: ['stackoverflow', 'stack', 'code', 'bug', 'js', 'python', 'html', 'css'], item: { title: 'Stack Overflow — Questions & réponses développeurs', url: 'https://stackoverflow.com', snippet: 'La plus grande communauté de développeurs pour apprendre et résoudre des bugs.', source: 'stackoverflow.com' } },
  { keys: ['mdn', 'html', 'css', 'javascript', 'web', 'dev'], item: { title: 'MDN Web Docs — Documentation HTML, CSS & JS', url: 'https://developer.mozilla.org/fr/', snippet: 'Documentation de référence en français pour créer des sites web modernes.', source: 'developer.mozilla.org' } },
  { keys: ['python', 'py', 'pip', 'idle'], item: { title: 'Python.org — Langage Python officiel', url: 'https://www.python.org', snippet: 'Site officiel du langage Python : documentation, téléchargements et actualités.', source: 'python.org' } },
  { keys: ['python', 'pypi', 'pip', 'package'], item: { title: 'PyPI — Catalogue de paquets Python', url: 'https://pypi.org', snippet: 'Recherchez et explorez plus de 500 000 bibliothèques Python.', source: 'pypi.org' } },
  { keys: ['npm', 'node', 'js', 'javascript'], item: { title: 'npm — Registre JavaScript & Node.js', url: 'https://www.npmjs.com', snippet: 'Paquets et outils JavaScript utilisés dans le monde entier.', source: 'npmjs.com' } },
  { keys: ['minecraft', 'mc', 'craft', 'mojang', 'java'], item: { title: 'Minecraft — Site officiel', url: 'https://www.minecraft.net/fr-fr', snippet: 'Actualités, éditions Java & Bedrock et communauté officielle Minecraft.', source: 'minecraft.net' } },
  { keys: ['minecraft', 'mod', 'mods', 'curseforge'], item: { title: 'Modrinth — Mods & Modpacks Minecraft', url: 'https://modrinth.com', snippet: 'Plateforme open source rapide pour découvrir des mods, packs et shaders Minecraft.', source: 'modrinth.com' } },
  { keys: ['roblox', 'jeu', 'jeux'], item: { title: 'Roblox — Plateforme de jeux', url: 'https://www.roblox.com', snippet: 'Explorez des millions d’expériences et jeux créés par la communauté.', source: 'roblox.com' } },
  { keys: ['steam', 'valve', 'jeu', 'jeux', 'pc'], item: { title: 'Steam — Boutique de jeux PC', url: 'https://store.steampowered.com/?l=french', snippet: 'Catalogue de jeux vidéo PC, promotions et communauté Steam.', source: 'store.steampowered.com' } },
  { keys: ['epic', 'epicgames', 'fortnite', 'jeu', 'gratuit'], item: { title: 'Epic Games Store', url: 'https://store.epicgames.com/fr/', snippet: 'Boutique Epic Games, jeux gratuits hebdomadaires et Unreal Engine.', source: 'store.epicgames.com' } },
  { keys: ['discord', 'chat', 'vocal', 'serveur'], item: { title: 'Discord — Discussion vocale & serveurs', url: 'https://discord.com', snippet: 'Espace de discussion vocale, vidéo et texte pour les communautés et joueurs.', source: 'discord.com' } },
  { keys: ['youtube', 'video', 'videos', 'yt', 'musique'], item: { title: 'YouTube — Vidéos et créateurs', url: 'https://www.youtube.com', snippet: 'Plateforme de partage vidéo, tutoriels, musique et directs.', source: 'youtube.com' } },
  { keys: ['twitch', 'stream', 'live', 'gaming'], item: { title: 'Twitch — Streams en direct', url: 'https://www.twitch.tv', snippet: 'Diffusions en direct de jeux vidéo, esport, création et discussions.', source: 'twitch.tv' } },
  { keys: ['reddit', 'forum', 'actu', 'communaute'], item: { title: 'Reddit — Communautés & Forums', url: 'https://www.reddit.com', snippet: 'Forums de discussion thématiques sur la tech, les jeux vidéo et l’actualité.', source: 'reddit.com' } },
  { keys: ['spotify', 'musique', 'audio', 'podcast'], item: { title: 'Spotify — Musique & Podcasts', url: 'https://open.spotify.com', snippet: 'Écoutez vos titres, albums et podcasts préférés.', source: 'open.spotify.com' } },
  { keys: ['archive', 'retro', 'windows', 'xp', '90s', 'wayback'], item: { title: 'Internet Archive — Wayback Machine', url: 'https://archive.org', snippet: 'Bibliothèque numérique mondiale : anciens sites web, logiciels rétro, livres et archives audio.', source: 'archive.org' } },
  { keys: ['windows', 'xp', 'microsoft'], item: { title: 'Microsoft — Support & Documentation Windows', url: 'https://support.microsoft.com/fr-fr', snippet: 'Aide officielle Microsoft, documentation système et mises à jour.', source: 'support.microsoft.com' } },
  { keys: ['linux', 'ubuntu', 'debian', 'os'], item: { title: 'Ubuntu — Système d’exploitation Linux', url: 'https://ubuntu.com', snippet: 'Distribution Linux populaire pour ordinateurs personnels et serveurs.', source: 'ubuntu.com' } },
  { keys: ['lemonde', 'monde', 'actu', 'news', 'france', 'info'], item: { title: 'Le Monde — Actualités en France et dans le monde', url: 'https://www.lemonde.fr', snippet: 'Journal quotidien d’information internationale, politique, culture et économie.', source: 'lemonde.fr' } },
  { keys: ['jeuxvideo', 'jvc', 'jeu', 'jeux', 'test'], item: { title: 'Jeuxvideo.com — Actus & tests jeux vidéo', url: 'https://www.jeuxvideo.com', snippet: 'Actualités, tests, soluces et forums francophones autour du jeu vidéo.', source: 'jeuxvideo.com' } },
  { keys: ['korben', 'tech', 'bidouille', 'pc', 'securite'], item: { title: 'Korben — Tech, logiciels & sécurité', url: 'https://korben.info', snippet: 'Blog francophone indépendant sur la culture tech, les logiciels libres et la sécurité.', source: 'korben.info' } },
  { keys: ['hacker', 'hn', 'ycombinator', 'startup', 'tech'], item: { title: 'Hacker News — Actualités tech & programmation', url: 'https://news.ycombinator.com', snippet: 'Agrégateur quotidien de liens tech, science, open source et startups.', source: 'news.ycombinator.com' } },
  { keys: ['mozilla', 'firefox', 'navigateur'], item: { title: 'Mozilla Firefox — Navigateur indépendant', url: 'https://www.mozilla.org/fr/firefox/', snippet: 'Navigateur web respectueux de la vie privée développé par Mozilla.', source: 'mozilla.org' } },
  { keys: ['blender', '3d', 'modelisation'], item: { title: 'Blender — Suite de création 3D open source', url: 'https://www.blender.org', snippet: 'Modélisation, animation, rendu 3D et montage vidéo libres et gratuits.', source: 'blender.org' } },
  { keys: ['vlc', 'videolan', 'video', 'media'], item: { title: 'VLC media player — VideoLAN', url: 'https://www.videolan.org/vlc/index.fr.html', snippet: 'Lecteur multimédia libre et gratuit capable de lire presque tous les formats.', source: 'videolan.org' } },
  { keys: ['7zip', 'zip', 'archive', 'winrar'], item: { title: '7-Zip — Archiveur gratuit & open source', url: 'https://www.7-zip.org', snippet: 'Outil léger de compression et extraction de fichiers ZIP, 7Z, RAR, TAR.', source: '7-zip.org' } },
  { keys: ['vscode', 'code', 'editor', 'ide'], item: { title: 'Visual Studio Code — Éditeur de code', url: 'https://code.visualstudio.com', snippet: 'Éditeur de code gratuit et extensible pour tous les langages.', source: 'code.visualstudio.com' } },
  { keys: ['itch', 'indie', 'jeu', 'jeux'], item: { title: 'itch.io — Jeux indépendants', url: 'https://itch.io', snippet: 'Découvrez et téléchargez des milliers de jeux indépendants créés par des studios du monde entier.', source: 'itch.io' } },
  { keys: ['speedtest', 'debit', 'internet', 'connexion'], item: { title: 'Speedtest — Test de débit internet', url: 'https://www.speedtest.net', snippet: 'Mesurez le débit descendant, montant et la latence de votre connexion.', source: 'speedtest.net' } },
  { keys: ['meteo', 'weather', 'france'], item: { title: 'Météo-France — Prévisions officielles', url: 'https://meteofrance.com', snippet: 'Prévisions météorologiques, cartes de vigilance et bulletins en France.', source: 'meteofrance.com' } },
  { keys: ['nasa', 'espace', 'space', 'planete'], item: { title: 'NASA — Exploration spatiale & images', url: 'https://www.nasa.gov', snippet: 'Missions spatiales, découvertes astronomiques et archives photo de la NASA.', source: 'nasa.gov' } },
];

function matchDirectWebDirectory(q: string): SearchItem[] {
  const lower = q.toLowerCase().trim();
  if (!lower) return [];
  const tokens = lower.split(/[\s,;:!?]+/).filter((t) => t.length >= 2);
  const scored: Array<{ score: number; item: SearchItem }> = [];

  // Direct domain match if user typed something like "fn.gg" or "github.com"
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(lower) && !lower.includes(' ')) {
    const abs = `https://${lower}`;
    try {
      const host = new URL(abs).hostname.replace(/^www\./, '');
      scored.push({
        score: 100,
        item: {
          title: `${host} — Ouvrir directement le site`,
          url: abs,
          snippet: `Accès direct isolé à ${abs} dans GoogXP.`,
          source: host,
        },
      });
    } catch {
      // ignore invalid
    }
  }

  for (const entry of WEB_DIRECTORY) {
    let score = 0;
    for (const key of entry.keys) {
      if (lower === key || lower.includes(key)) score += key.length >= 4 ? 10 : 6;
      else if (tokens.some((t) => key.startsWith(t) && t.length >= 2)) score += 3;
    }
    if (score > 0) scored.push({ score, item: entry.item });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 8).map((s) => s.item);
}

// In-memory TTL cache so browsing pages 1..10 and going back feels instant
const searchCache = new Map<string, { at: number; results: SearchItem[] }>();
const SEARCH_CACHE_TTL_MS = 90_000;

async function searchDuckDuckGoHtml(q: string, page = 1): Promise<SearchItem[]> {
  const out: SearchItem[] = [];
  const offset = (Math.max(1, page) - 1) * 20;
  const body =
    offset > 0
      ? `q=${encodeURIComponent(q)}&kl=fr-fr&s=${offset}&dc=${offset + 1}&v=l`
      : `q=${encodeURIComponent(q)}&kl=fr-fr`;
  const res = await safeFetch(
    'https://html.duckduckgo.com/html/',
    'text/html,application/xhtml+xml',
    1_400_000,
    {
      method: 'POST',
      contentType: 'application/x-www-form-urlencoded',
      body,
      browserUa: true,
    }
  );
  const html = res.buffer.toString('utf8');
  const blocks = html.split(/class="result\s+results_links/i).slice(1);
  for (const block of blocks) {
    if (out.length >= 25) break;
    const linkM = block.match(/<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkM) continue;
    const href = unwrapDdgUrl(linkM[1]);
    if (!/^https?:\/\//i.test(href) || href.includes('duckduckgo.com/y.js')) continue;
    const title = stripTags(linkM[2]).slice(0, 140);
    if (!title) continue;
    const snipM = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i);
    const snippet = snipM ? stripTags(snipM[1]).slice(0, 280) : 'Page web accessible en mode isolé.';
    try {
      out.push({ title, url: href, snippet, source: new URL(href).hostname.replace(/^www\./, '') });
    } catch {
      // skip invalid url
    }
  }
  return out;
}

async function searchBingHtml(q: string, page = 1): Promise<SearchItem[]> {
  const out: SearchItem[] = [];
  const first = (Math.max(1, page) - 1) * 10 + 1;
  const res = await safeFetch(
    `https://www.bing.com/search?q=${encodeURIComponent(q)}&first=${first}&setlang=fr&mkt=fr-FR`,
    'text/html,application/xhtml+xml',
    1_600_000,
    { browserUa: true }
  );
  const html = res.buffer.toString('utf8');
  const blocks = html.split(/<li[^>]+class="[^"]*\bb_algo\b[^"]*"[^>]*>/i).slice(1);
  for (const block of blocks) {
    if (out.length >= 18) break;
    const linkM = block.match(/<h2[^>]*>[\s\S]*?<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkM) continue;
    const href = unwrapBingUrl(linkM[1]);
    if (!/^https?:\/\//i.test(href) || href.includes('bing.com/ck/') || href.includes('microsoft.com/en-us/bing')) continue;
    const title = stripTags(linkM[2]).slice(0, 140);
    if (!title) continue;
    const snipM =
      block.match(/<p[^>]*class="[^"]*b_lineclamp[^"]*"[^>]*>([\s\S]*?)<\/p>/i) ||
      block.match(/<div[^>]*class="b_caption"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i);
    const snippet = snipM ? stripTags(snipM[1]).slice(0, 280) : 'Résultat web relayé par le moteur privé.';
    try {
      out.push({ title, url: href, snippet, source: new URL(href).hostname.replace(/^www\./, '') });
    } catch {
      // skip
    }
  }
  return out;
}

async function searchYahooFr(q: string, page = 1): Promise<SearchItem[]> {
  const out: SearchItem[] = [];
  const b = (Math.max(1, page) - 1) * 10 + 1;
  const res = await safeFetch(
    `https://fr.search.yahoo.com/search?p=${encodeURIComponent(q)}&b=${b}&ei=UTF-8`,
    'text/html,application/xhtml+xml',
    1_500_000,
    { browserUa: true }
  );
  const html = res.buffer.toString('utf8');
  const linkRe = /<h3[^>]+class="[^"]*title[^"]*"[^>]*>[\s\S]*?<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) !== null && out.length < 15) {
    const href = unwrapYahooUrl(m[1]);
    if (!/^https?:\/\//i.test(href) || /search\.yahoo\.com|r\.search\.yahoo\.com/i.test(href)) continue;
    const title = stripTags(m[2]).slice(0, 140);
    if (!title) continue;
    try {
      out.push({
        title,
        url: href,
        snippet: 'Résultat web indexé (Yahoo FR) accessible en mode isolé.',
        source: new URL(href).hostname.replace(/^www\./, ''),
      });
    } catch {
      // skip
    }
  }
  return out;
}

async function searchBraveHtml(q: string, page = 1): Promise<SearchItem[]> {
  const out: SearchItem[] = [];
  const offset = Math.max(0, page - 1);
  const res = await safeFetch(
    `https://search.brave.com/search?q=${encodeURIComponent(q)}&offset=${offset}&source=web`,
    'text/html,application/xhtml+xml',
    1_600_000,
    { browserUa: true }
  );
  const html = res.buffer.toString('utf8');
  const re = /<a[^>]+href="(https?:\/\/[^"]+)"[^>]*class="[^"]*(?:l1|result-header)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null && out.length < 15) {
    const href = decodeHtmlEntities(m[1]);
    if (!/^https?:\/\//i.test(href) || href.includes('brave.com')) continue;
    const title = stripTags(m[2]).slice(0, 140);
    if (!title) continue;
    try {
      out.push({
        title,
        url: href,
        snippet: 'Résultat web indépendant (Brave Search) relayé en mode isolé.',
        source: new URL(href).hostname.replace(/^www\./, ''),
      });
    } catch {
      // skip
    }
  }
  return out;
}

async function searchGitHubRepos(q: string, page = 1): Promise<SearchItem[]> {
  const out: SearchItem[] = [];
  const res = await safeFetch(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=8&page=${page}`,
    'application/vnd.github+json',
    400_000
  );
  const data = JSON.parse(res.buffer.toString('utf8')) as {
    items?: Array<{ full_name: string; html_url: string; description?: string; stargazers_count?: number; language?: string }>;
  };
  for (const repo of data.items || []) {
    if (!repo.html_url || !repo.full_name) continue;
    const stars = repo.stargazers_count ? `★ ${repo.stargazers_count}` : '';
    const lang = repo.language ? ` · ${repo.language}` : '';
    out.push({
      title: `GitHub — ${repo.full_name}`,
      url: repo.html_url,
      snippet: `${(repo.description || 'Dépôt open source sur GitHub.').slice(0, 190)} ${stars}${lang}`.trim(),
      source: 'github.com',
    });
  }
  return out;
}

async function searchDuckDuckGoLite(q: string): Promise<Array<{ title: string; url: string; snippet: string; source: string }>> {
  const out: Array<{ title: string; url: string; snippet: string; source: string }> = [];
  const res = await safeFetch(
    `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}&kl=fr-fr`,
    'text/html',
    900_000,
    { browserUa: true }
  );
  const html = res.buffer.toString('utf8');
  const linkRe = /<a[^>]+class=['"][^'"]*result-link[^'"]*['"][^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  const snipRe = /<td[^>]+class=['"][^'"]*result-snippet[^'"]*['"][^>]*>([\s\S]*?)<\/td>/gi;
  const snippets: string[] = [];
  let sm: RegExpExecArray | null;
  while ((sm = snipRe.exec(html)) !== null) snippets.push(stripTags(sm[1]).slice(0, 240));
  let lm: RegExpExecArray | null;
  let idx = 0;
  while ((lm = linkRe.exec(html)) !== null && out.length < 18) {
    const href = unwrapDdgUrl(lm[1]);
    if (!/^https?:\/\//i.test(href)) continue;
    const title = stripTags(lm[2]).slice(0, 130);
    if (!title) continue;
    try {
      out.push({
        title,
        url: href,
        snippet: snippets[idx] || 'Page web relayée par le moteur privé.',
        source: new URL(href).hostname.replace(/^www\./, ''),
      });
    } catch {
      // skip
    }
    idx++;
  }
  return out;
}

async function searchMojeek(
  q: string,
  page = 1
): Promise<Array<{ title: string; url: string; snippet: string; source: string }>> {
  const out: Array<{ title: string; url: string; snippet: string; source: string }> = [];
  const s = (Math.max(1, page) - 1) * 10 + 1;
  const res = await safeFetch(
    `https://www.mojeek.com/search?q=${encodeURIComponent(q)}&s=${s}`,
    'text/html',
    900_000,
    { browserUa: true }
  );
  const html = res.buffer.toString('utf8');
  const liRe = /<li[^>]*>[\s\S]*?<a[^>]+class="title"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<p[^>]+class="s"[^>]*>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  while ((m = liRe.exec(html)) !== null && out.length < 14) {
    const href = decodeHtmlEntities(m[1]);
    if (!/^https?:\/\//i.test(href)) continue;
    const title = stripTags(m[2]).slice(0, 130);
    const snippet = stripTags(m[3]).slice(0, 240);
    try {
      out.push({ title, url: href, snippet, source: new URL(href).hostname.replace(/^www\./, '') });
    } catch {
      // skip
    }
  }
  return out;
}

async function searchWikipedia(
  q: string,
  limit = 6,
  page = 1
): Promise<Array<{ title: string; url: string; snippet: string; source: string }>> {
  const offset = (Math.max(1, page) - 1) * limit;
  const wikiUrl = `https://fr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    q
  )}&format=json&srlimit=${limit}&sroffset=${offset}&utf8=1`;
  const wikiRes = await safeFetch(wikiUrl, 'application/json', 500_000);
  const data = JSON.parse(wikiRes.buffer.toString('utf8')) as {
    query?: { search?: Array<{ title: string; snippet: string }> };
  };
  return (data.query?.search || []).map((item) => ({
    title: item.title,
    url: `https://fr.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/\s+/g, '_'))}`,
    snippet: stripTags(item.snippet),
    source: 'fr.wikipedia.org',
  }));
}

async function searchNewsRss(q: string): Promise<Array<{ title: string; url: string; snippet: string; source: string }>> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=fr&gl=FR&ceid=FR:fr`;
  const res = await safeFetch(url, 'application/rss+xml,application/xml,text/xml', 700_000, { browserUa: true });
  const xml = res.buffer.toString('utf8');
  const out: Array<{ title: string; url: string; snippet: string; source: string }> = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) !== null && out.length < 10) {
    const chunk = m[1];
    const titleM = chunk.match(/<title>([\s\S]*?)<\/title>/i);
    const linkM = chunk.match(/<link>([\s\S]*?)<\/link>/i);
    const srcM = chunk.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
    const pubM = chunk.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const title = titleM ? stripTags(titleM[1].replace(/<!\[CDATA\[|\]\]>/g, '')) : '';
    const href = linkM ? decodeHtmlEntities(linkM[1].replace(/<!\[CDATA\[|\]\]>/g, '')) : '';
    if (!title || !/^https?:\/\//i.test(href)) continue;
    out.push({
      title,
      url: href,
      snippet: pubM ? `Actualité · ${stripTags(pubM[1])}` : 'Article d’actualité récent.',
      source: srcM ? stripTags(srcM[1]) : 'Actualités',
    });
  }
  return out;
}

const renderCache = new Map<string, { at: number; html: string }>();
const RENDER_CACHE_TTL_MS = 60_000;

async function tryRenderGitHub(rawUrl: string): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'github.com') return null;

  const parts = u.pathname.split('/').filter(Boolean);
  const ghShell = (title: string, bodyHtml: string) =>
    `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtmlAttr(title)}</title><meta name="xp-proxied-url" content="${escapeHtmlAttr(u.toString())}"><style>
      body{margin:0;background:#0d1117;color:#e6edf3;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Tahoma,sans-serif;line-height:1.5;}
      a{color:#58a6ff;text-decoration:none;}a:hover{text-decoration:underline;}
      .top{background:#010409;border-bottom:1px solid #30363d;padding:12px 20px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;}
      .brand{font-weight:700;color:#fff;font-size:15px;}
      .wrap{max-width:980px;margin:0 auto;padding:22px 20px;}
      .card{background:#161b22;border:1px solid #30363d;border-radius:8px;padding:16px;margin-bottom:12px;}
      .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px;}
      .badge{display:inline-block;background:#1f6feb33;color:#79c0ff;border:1px solid #1f6feb66;border-radius:12px;padding:1px 8px;font-size:11px;}
      .muted{color:#8b949e;font-size:12.5px;}
      .search{display:flex;gap:8px;flex:1;min-width:200px;max-width:420px;}
      .search input{flex:1;background:#0d1117;border:1px solid #30363d;color:#fff;border-radius:6px;padding:6px 10px;font-size:12.5px;}
      .search button{background:#238636;border:0;color:#fff;border-radius:6px;padding:6px 12px;font-weight:600;cursor:pointer;}
      pre{background:#0d1117;border:1px solid #30363d;border-radius:6px;padding:14px;overflow-x:auto;font-size:12px;white-space:pre-wrap;word-break:break-word;}
      .file{display:flex;justify-content:space-between;padding:7px 10px;border-bottom:1px solid #21262d;font-size:13px;}
      .file:last-child{border-bottom:0;}
    </style></head><body>
    <div class="top">
      <a class="brand" href="/api/render?url=${encodeURIComponent('https://github.com')}">GitHub XP (Anonyme)</a>
      <a href="/api/render?url=${encodeURIComponent('https://github.com/trending')}" class="muted">Tendances</a>
      <a href="/api/render?url=${encodeURIComponent('https://github.com/torvalds')}" class="muted">Linux / Torvalds</a>
      <form class="search" method="GET" action="/api/render">
        <input type="hidden" name="url" value="https://github.com/search" />
        <input type="text" name="q" placeholder="Rechercher un dépôt GitHub..." />
        <button type="submit">Aller</button>
      </form>
      <span class="badge">Relais anonyme · 0 cookie</span>
    </div>
    <div class="wrap">${bodyHtml}</div></body></html>`;

  try {
    // 1. GitHub Home / Explore / Trending / Search
    if (parts.length === 0 || parts[0] === 'explore' || parts[0] === 'trending' || parts[0] === 'search') {
      const q = (u.searchParams.get('q') || '').trim() || 'stars:>15000';
      const apiRes = await safeFetch(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=18`,
        'application/vnd.github+json',
        600_000
      );
      const data = JSON.parse(apiRes.buffer.toString('utf8')) as {
        items?: Array<{ full_name: string; html_url: string; description?: string; stargazers_count?: number; forks_count?: number; language?: string }>;
      };
      const cards = (data.items || [])
        .map(
          (r) => `<div class="card">
            <div style="font-weight:700;font-size:15px;margin-bottom:4px;">
              <a href="/api/render?url=${encodeURIComponent(r.html_url)}">${escapeHtmlAttr(r.full_name)}</a>
            </div>
            <p class="muted" style="margin:0 0 10px;">${escapeHtmlAttr((r.description || 'Dépôt open source.').slice(0, 150))}</p>
            <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:12px;" class="muted">
              ${r.language ? `<span class="badge">${escapeHtmlAttr(r.language)}</span>` : ''}
              <span>★ ${(r.stargazers_count || 0).toLocaleString('fr-FR')}</span>
              <span>⑂ ${(r.forks_count || 0).toLocaleString('fr-FR')}</span>
            </div>
          </div>`
        )
        .join('');
      const heading = u.searchParams.get('q')
        ? `Résultats GitHub pour « ${escapeHtmlAttr(u.searchParams.get('q') || '')} »`
        : 'Dépôts populaires & tendances sur GitHub';
      return ghShell('GitHub — Explorer', `<h1 style="margin:0 0 6px;font-size:24px;">${heading}</h1><p class="muted" style="margin:0 0 18px;">Page officielle GitHub affichée de manière fluide et anonyme sans scripts distants.</p><div class="grid">${cards}</div>`);
    }

    // 2. User / Organization profile (github.com/owner)
    if (parts.length === 1 && /^[a-zA-Z0-9._-]+$/.test(parts[0])) {
      const owner = parts[0];
      const [userRes, reposRes] = await Promise.all([
        safeFetch(`https://api.github.com/users/${encodeURIComponent(owner)}`, 'application/vnd.github+json', 250_000),
        safeFetch(`https://api.github.com/users/${encodeURIComponent(owner)}/repos?sort=updated&per_page=15`, 'application/vnd.github+json', 400_000),
      ]);
      const user = JSON.parse(userRes.buffer.toString('utf8')) as { login: string; name?: string; bio?: string; avatar_url?: string; followers?: number; public_repos?: number };
      const repos = JSON.parse(reposRes.buffer.toString('utf8')) as Array<{ name: string; full_name: string; html_url: string; description?: string; stargazers_count?: number; language?: string }>;
      const avatar = user.avatar_url ? `<img src="/api/proxy-asset?url=${encodeURIComponent(user.avatar_url)}" alt="" style="width:72px;height:72px;border-radius:50%;border:2px solid #30363d;" />` : '';
      const repoRows = repos
        .map(
          (r) => `<div class="card">
            <a href="/api/render?url=${encodeURIComponent(r.html_url)}" style="font-weight:700;font-size:14.5px;">${escapeHtmlAttr(r.name)}</a>
            <p class="muted" style="margin:4px 0 6px;">${escapeHtmlAttr((r.description || 'Aucune description.').slice(0, 140))}</p>
            <div class="muted" style="font-size:11.5px;">${r.language ? `<span class="badge">${escapeHtmlAttr(r.language)}</span> ` : ''}★ ${(r.stargazers_count || 0).toLocaleString('fr-FR')}</div>
          </div>`
        )
        .join('');
      return ghShell(
        `${user.login} — GitHub`,
        `<div class="card" style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">${avatar}<div><h1 style="margin:0;font-size:22px;">${escapeHtmlAttr(user.name || user.login)}</h1><div class="muted">@${escapeHtmlAttr(user.login)} · ${user.public_repos || 0} dépôts · ${(user.followers || 0).toLocaleString('fr-FR')} abonnés</div>${user.bio ? `<p style="margin:6px 0 0;font-size:13px;">${escapeHtmlAttr(user.bio)}</p>` : ''}</div></div><h2 style="font-size:17px;margin:18px 0 10px;">Dépôts publics</h2><div class="grid">${repoRows}</div>`
      );
    }

    // 3. Repository view (github.com/owner/repo)
    if (parts.length === 2 && /^[a-zA-Z0-9._-]+$/.test(parts[0]) && /^[a-zA-Z0-9._-]+$/.test(parts[1])) {
      const [owner, repo] = parts;
      const [metaRes, treeRes, readmeRes] = await Promise.all([
        safeFetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, 'application/vnd.github+json', 250_000),
        safeFetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents`, 'application/vnd.github+json', 350_000).catch(() => null),
        safeFetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`, 'application/vnd.github+json', 400_000).catch(() => null),
      ]);
      const meta = JSON.parse(metaRes.buffer.toString('utf8')) as { full_name: string; description?: string; stargazers_count?: number; forks_count?: number; open_issues_count?: number; language?: string; default_branch?: string };
      const files = treeRes ? (JSON.parse(treeRes.buffer.toString('utf8')) as Array<{ name: string; type: string; html_url: string; size: number }>) : [];
      let readmeText = '';
      if (readmeRes) {
        const rd = JSON.parse(readmeRes.buffer.toString('utf8')) as { content?: string; encoding?: string };
        if (rd.content && rd.encoding === 'base64') {
          readmeText = Buffer.from(rd.content.replace(/\n/g, ''), 'base64').toString('utf8').slice(0, 12000);
        }
      }
      const fileRows = Array.isArray(files)
        ? files
            .slice(0, 35)
            .map(
              (f) => `<div class="file"><span>${f.type === 'dir' ? '📁' : '📄'} <a href="/api/render?url=${encodeURIComponent(f.html_url)}">${escapeHtmlAttr(f.name)}</a></span><span class="muted">${f.type === 'dir' ? 'dossier' : `${f.size} o`}</span></div>`
            )
            .join('')
        : '';
      return ghShell(
        `${meta.full_name} — GitHub`,
        `<div class="card">
          <div style="font-size:12px;" class="muted"><a href="/api/render?url=${encodeURIComponent(`https://github.com/${owner}`)}">${escapeHtmlAttr(owner)}</a> / <strong style="color:#fff;">${escapeHtmlAttr(repo)}</strong></div>
          <h1 style="margin:6px 0 8px;font-size:22px;">${escapeHtmlAttr(meta.full_name)}</h1>
          <p style="margin:0 0 12px;font-size:13.5px;color:#c9d1d9;">${escapeHtmlAttr(meta.description || 'Aucune description.')}</p>
          <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:12px;" class="muted">
            ${meta.language ? `<span class="badge">${escapeHtmlAttr(meta.language)}</span>` : ''}
            <span>★ ${(meta.stargazers_count || 0).toLocaleString('fr-FR')} étoiles</span>
            <span>⑂ ${(meta.forks_count || 0).toLocaleString('fr-FR')} forks</span>
            <span>Branche : ${escapeHtmlAttr(meta.default_branch || 'main')}</span>
          </div>
        </div>
        ${fileRows ? `<div class="card" style="padding:4px 10px;">${fileRows}</div>` : ''}
        ${readmeText ? `<div class="card"><h3 style="margin:0 0 8px;font-size:14px;">README.md</h3><pre>${escapeHtmlAttr(readmeText)}</pre></div>` : ''}`
      );
    }
  } catch {
    return null;
  }
  return null;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));

  // Full visual isolated website renderer: keeps real HTML, CSS, layout, colors, and images
  // while stripping ALL scripts/event handlers and enforcing a strict CSP (zero untrusted JS!)
  app.get('/api/render', async (req: Request, res: Response) => {
    const clientKey = `render:${req.ip || 'anon'}`;
    if (!checkRateLimit(clientKey, 60)) {
      res.status(429).send('<html><body style="font-family:sans-serif;padding:24px;"><h2>Trop de requêtes</h2><p>Patientez quelques secondes.</p></body></html>');
      return;
    }

    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).send('<html><body style="font-family:sans-serif;padding:24px;"><h2>URL invalide</h2></body></html>');
      return;
    }

    try {
      const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      const circuit = typeof req.query.circuit === 'string' ? req.query.circuit : 'auto';
      const uaProfile = typeof req.query.ua === 'string' ? req.query.ua : 'tor';
      const noImg = req.query.noimg === '1';
      const noCache = req.query.nocache === '1';
      const internalParams = new Set(['url', 'circuit', 'ua', 'noimg', 'nocache', 'strict']);

      // Forward any extra GET search query parameters (e.g. GitHub search form ?url=...&q=...)
      const targetUrlObj = new URL(normalized);
      for (const [k, v] of Object.entries(req.query)) {
        if (!internalParams.has(k) && typeof v === 'string' && v.trim()) {
          targetUrlObj.searchParams.set(k, v);
        }
      }
      const finalTargetUrl = targetUrlObj.toString();
      const cacheKey = `${finalTargetUrl}::${circuit}::${noImg ? 'noimg' : 'img'}`;

      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; media-src 'self' data:; form-action 'self';"
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-XP-Circuit', circuit);

      if (!noCache) {
        const cached = renderCache.get(cacheKey);
        if (cached && Date.now() - cached.at < RENDER_CACHE_TTL_MS) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.send(cached.html);
          return;
        }
      }

      // Dedicated crisp anonymous renderer for GitHub home, trending, profiles, and repos
      const ghHtml = await tryRenderGitHub(finalTargetUrl);
      if (ghHtml) {
        if (renderCache.size > 80) renderCache.clear();
        renderCache.set(cacheKey, { at: Date.now(), html: ghHtml });
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(ghHtml);
        return;
      }

      const result = await safeFetch(
        finalTargetUrl,
        'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.2',
        2_500_000,
        { browserUa: true, uaProfile, circuit, stopIfBinary: true }
      );

      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; media-src 'self' data:; form-action 'self';"
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');

      const ctLower = result.contentType.toLowerCase();
      if (isBinaryResponseHeaders(result.contentType, result.contentDisposition)) {
        res.setHeader('X-XP-Download-Url', encodeURIComponent(result.url));
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(
          `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="xp-proxied-url" content="${escapeHtmlAttr(result.url)}"></head><body style="font-family:Tahoma,sans-serif;padding:24px;background:#f8fafc;color:#0f172a;"><h2>Téléchargement détecté…</h2><p>Récupération anonyme du fichier vers <strong>C:\\Téléchargements\\</strong>.</p></body></html>`
        );
        return;
      }

      if (!ctLower.includes('html')) {
        const text = result.buffer.toString('utf8').slice(0, 40000);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(
          `<!doctype html><html><head><meta charset="utf-8"><meta name="xp-proxied-url" content="${escapeHtmlAttr(result.url)}"></head><body style="font-family:monospace;white-space:pre-wrap;padding:16px;background:#fff;color:#111;">${escapeHtmlAttr(text)}</body></html>`
        );
        return;
      }

      const rawHtml = result.buffer.toString('utf8');
      let rewritten = rewriteHtmlForRealRender(rawHtml, result.url);
      if (noImg) {
        rewritten = rewritten
          .replace(/<img\b[^>]*>/gi, '<span style="display:inline-block;padding:2px 6px;border:1px dashed #94a3b8;color:#64748b;font-size:10px;border-radius:3px;">[Image/pixel bloqué]</span>')
          .replace(/background-image\s*:\s*url\([^)]+\)/gi, 'background-image:none');
      }

      // Detect JS-only SPA shells where visible body text is nearly empty
      const bodyOnly = rewritten.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || '';
      const visibleTextLen = stripTags(bodyOnly).length;
      if (visibleTextLen < 110) {
        const titleM = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const ogTitleM = rawHtml.match(/<meta[^>]+(?:property|name)=["'](?:og:title|twitter:title)["'][^>]+content=["']([^"']+)["']/i);
        const ogDescM = rawHtml.match(/<meta[^>]+(?:property|name)=["'](?:og:description|description|twitter:description)["'][^>]+content=["']([^"']+)["']/i);
        const ogImgM = noImg ? null : rawHtml.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/i);
        const pageTitle = decodeHtmlEntities(ogTitleM?.[1] || (titleM ? stripTags(titleM[1]) : new URL(result.url).hostname));
        const pageDesc = decodeHtmlEntities(ogDescM?.[1] || 'Ce site moderne nécessite JavaScript côté client. Il reste isolé derrière le relais anonyme GoogXP.');
        const absOgImg = ogImgM ? resolveAbsHttp(ogImgM[1], result.url) : null;
        const imgTag = absOgImg
          ? `<img src="/api/proxy-asset?url=${encodeURIComponent(absOgImg)}" alt="" style="max-width:100%;max-height:260px;border-radius:6px;margin:14px auto;display:block;object-fit:cover;" />`
          : '';
        const host = new URL(result.url).hostname.replace(/^www\./, '');
        const archiveUrl = `https://web.archive.org/web/${result.url}`;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(
          `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtmlAttr(pageTitle)}</title><meta name="xp-proxied-url" content="${escapeHtmlAttr(result.url)}"></head>
          <body style="font-family:Tahoma,system-ui,sans-serif;background:#f1f5f9;color:#0f172a;margin:0;padding:28px;">
            <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:24px;box-shadow:0 2px 10px rgba(0,0,0,0.06);">
              <div style="font-size:11px;color:#15803d;font-weight:bold;margin-bottom:6px;">${escapeHtmlAttr(host)} · Relais anonyme (0 script · 0 IP exposée)</div>
              <h1 style="margin:0 0 10px;font-size:21px;color:#0c2d5c;">${escapeHtmlAttr(pageTitle)}</h1>
              ${imgTag}
              <p style="font-size:13.5px;line-height:1.55;color:#334155;">${escapeHtmlAttr(pageDesc)}</p>
              <div style="margin-top:16px;padding:12px;background:#effaf2;border:1px solid #9fd4ab;border-radius:6px;font-size:12px;color:#14532d;">
                Pour préserver votre anonymat, les scripts distants sont bloqués en permanence. Essayez une version archivée ou la fiche Wikipédia ci-dessous.
              </div>
              <div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap;">
                <a href="/api/render?url=${encodeURIComponent(archiveUrl)}" style="background:#1d4ed8;color:#fff;text-decoration:none;padding:8px 14px;border-radius:4px;font-size:12.5px;font-weight:bold;">Essayer via Archive.org</a>
                <a href="/api/render?url=${encodeURIComponent(`https://fr.wikipedia.org/wiki/${encodeURIComponent(host.split('.')[0])}`)}" style="background:#e2e8f0;color:#0f172a;text-decoration:none;padding:8px 14px;border-radius:4px;font-size:12.5px;font-weight:bold;">Fiche Wikipédia</a>
              </div>
            </div>
          </body></html>`
        );
        return;
      }

      if (renderCache.size > 80) renderCache.clear();
      renderCache.set(cacheKey, { at: Date.now(), html: rewritten });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(rewritten);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Impossible de joindre ce site.';
      const safeFallbackArchive = `https://web.archive.org/web/${rawUrl}`;
      let safeHost = rawUrl;
      try {
        safeHost = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`).hostname.replace(/^www\./, '');
      } catch {
        // keep raw
      }
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(
        `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="xp-proxied-url" content="${escapeHtmlAttr(rawUrl)}"><title>${escapeHtmlAttr(safeHost)}</title></head><body style="font-family:Tahoma,sans-serif;padding:28px;background:#f8fafc;color:#1e293b;">
          <div style="max-width:560px;margin:20px auto;background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:24px;">
            <h2 style="margin:0 0 8px;color:#b45309;">Ce site bloque l’accès par relais (${escapeHtmlAttr(safeHost)})</h2>
            <p style="margin:0 0 12px;font-size:13px;">${escapeHtmlAttr(msg)}</p>
            <p style="margin:0 0 16px;font-size:12px;color:#64748b;">Certains sites protègent leurs serveurs contre les navigateurs proxy (Cloudflare, anti-robot). Vous pouvez essayer <strong>Lecture XP</strong> ou consulter une version archivée.</p>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <a href="/api/render?url=${encodeURIComponent(safeFallbackArchive)}" style="background:#1d4ed8;color:#fff;text-decoration:none;padding:8px 14px;border-radius:4px;font-size:12.5px;font-weight:bold;">Consulter sur Archive.org</a>
            </div>
          </div>
        </body></html>`
      );
    }
  });

  // Proxies CSS stylesheets (rewriting nested url(...)), images, and fonts cleanly & anonymously
  app.get('/api/proxy-asset', async (req: Request, res: Response) => {
    const clientKey = `asset:${req.ip || 'anon'}`;
    if (!checkRateLimit(clientKey, 240)) {
      res.status(429).end();
      return;
    }

    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const kind = typeof req.query.kind === 'string' ? req.query.kind : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).end();
      return;
    }

    try {
      const result = await safeFetch(
        rawUrl,
        kind === 'css'
          ? 'text/css,*/*;q=0.1'
          : 'image/avif,image/webp,image/png,image/jpeg,image/gif,image/svg+xml,font/woff2,font/woff,*/*;q=0.5',
        3_000_000,
        { browserUa: true }
      );
      const ct = result.contentType.toLowerCase();
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=300');

      if (kind === 'css' || ct.includes('text/css')) {
        const css = rewriteCssUrls(result.buffer.toString('utf8'), result.url);
        res.setHeader('Content-Type', 'text/css; charset=utf-8');
        res.send(css);
        return;
      }
      if (ct.startsWith('image/') || ct.startsWith('font/') || ct.includes('font-') || ct.includes('woff')) {
        res.setHeader('Content-Type', result.contentType.split(';')[0]);
        res.send(result.buffer);
        return;
      }
      res.status(415).end();
    } catch {
      res.status(404).end();
    }
  });

  // Anonymous file download proxy for GoogXP -> C:\Téléchargements\ (strictly SSRF-checked, zero cookies/IP forwarded)
  app.get('/api/download', async (req: Request, res: Response) => {
    const clientKey = `dl:${req.ip || 'anon'}`;
    if (!checkRateLimit(clientKey, 25)) {
      res.status(429).json({ error: 'Trop de téléchargements simultanés. Patientez quelques secondes.' });
      return;
    }

    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ error: 'URL invalide.' });
      return;
    }

    try {
      const result = await safeFetch(rawUrl, '*/*', 25_000_000, { browserUa: true });
      let fileName = 'telechargement.bin';
      const cdStar = result.contentDisposition.match(/filename\*\s*=\s*UTF-8''([^;\s]+)/i);
      const cdPlain = result.contentDisposition.match(/filename\s*=\s*["']?([^"';]+)["']?/i);
      if (cdStar?.[1]) {
        try {
          fileName = decodeURIComponent(cdStar[1]).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 96);
        } catch {
          // ignore malformed encoding
        }
      } else if (cdPlain?.[1]) {
        fileName = cdPlain[1].trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 96);
      } else {
        try {
          const parsed = new URL(result.url);
          const seg = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || '');
          if (seg) fileName = seg.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 96);
        } catch {
          // fallback name
        }
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', result.contentType.split(';')[0] || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('X-XP-Filename', encodeURIComponent(fileName));
      res.setHeader('X-XP-Source-Url', encodeURIComponent(result.url));
      res.setHeader('Cache-Control', 'no-store');
      res.send(result.buffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Téléchargement impossible.';
      res.status(502).json({ error: msg });
    }
  });

  // Real live proxy exit IP & location verifier (queries ipwho.is / ipify through active proxy agent)
  app.get('/api/proxy/status', async (_req: Request, res: Response) => {
    try {
      const status = await probeRealExitIp();
      res.json({ ok: true, ...status });
    } catch (err) {
      res.status(502).json({
        ok: false,
        mode: activeProxyState.mode,
        proxyHost: activeProxyState.hostLabel,
        error: err instanceof Error ? err.message : 'Vérification IP impossible.',
      });
    }
  });

  // Connect or disconnect a REAL external HTTP/HTTPS/SOCKS5/Tor proxy (verified live before activation!)
  app.post('/api/proxy/config', async (req: Request, res: Response) => {
    const raw = typeof req.body?.proxyUrl === 'string' ? req.body.proxyUrl.trim() : '';
    if (!raw) {
      activeProxyState.url = null;
      activeProxyState.hostLabel = null;
      activeProxyState.mode = 'relay';
      renderCache.clear();
      try {
        const status = await probeRealExitIp(null);
        res.json({ ok: true, ...status });
      } catch {
        res.json({ ok: true, mode: 'relay', proxyHost: null, ip: 'Relais serveur', country: '', countryCode: '', city: '', org: '', latencyMs: 0 });
      }
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      res.status(400).json({ ok: false, error: 'Format proxy invalide. Exemple : http://host:port ou socks5://host:port' });
      return;
    }
    const allowed = ['http:', 'https:', 'socks:', 'socks4:', 'socks4a:', 'socks5:', 'socks5h:'];
    if (!allowed.includes(parsed.protocol.toLowerCase())) {
      res.status(400).json({ ok: false, error: 'Protocole non supporté. Utilisez http://, https://, socks5:// ou socks5h://.' });
      return;
    }

    try {
      const verified = await probeRealExitIp(raw);
      activeProxyState.url = raw;
      activeProxyState.hostLabel = sanitizeProxyHostLabel(raw);
      activeProxyState.mode = 'external';
      renderCache.clear();
      res.json({ ok: true, ...verified });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: `Ce proxy ne répond pas ou a refusé la connexion (${err instanceof Error ? err.message : 'échec'}).`,
      });
    }
  });

  // Flush server-side anonymous render cache on "Nouvelle identité"
  app.post('/api/proxy/rotate', (_req: Request, res: Response) => {
    renderCache.clear();
    res.json({ ok: true, clearedAt: new Date().toISOString() });
  });

  // Backwards-compatible reader mode endpoint
  app.get('/api/browse', async (req: Request, res: Response) => {
    const clientKey = `browse:${req.ip || 'anon'}`;
    if (!checkRateLimit(clientKey, 50)) {
      res.status(429).json({ error: 'Trop de requêtes. Patientez quelques secondes.' });
      return;
    }
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ error: 'URL manquante ou trop longue.' });
      return;
    }
    try {
      const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      const circuit = typeof req.query.circuit === 'string' ? req.query.circuit : 'auto';
      const uaProfile = typeof req.query.ua === 'string' ? req.query.ua : 'tor';
      const result = await safeFetch(
        normalized,
        'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.2',
        1_800_000,
        { browserUa: true, uaProfile, circuit }
      );
      if (result.contentType.includes('text/plain') || result.contentType.includes('application/json')) {
        const text = result.buffer.toString('utf8').slice(0, 12000);
        res.json({
          url: result.url,
          title: new URL(result.url).hostname,
          description: 'Document texte brut relayé par le proxy isolé.',
          https: result.url.startsWith('https://'),
          blockedTrackers: 0,
          blocks: [{ type: 'p', text }],
          navLinks: [],
          downloads: [],
          maskedRoute: `Circuit Anonyme (${circuit.toUpperCase()})`,
        });
        return;
      }
      const parsed = parseSafePage(result.buffer.toString('utf8'), result.url);
      res.json({ ...parsed, maskedRoute: `Circuit Anonyme (${circuit.toUpperCase()})` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Impossible de joindre ce site.';
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/proxy-image', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).end();
      return;
    }
    try {
      const result = await safeFetch(rawUrl, 'image/*,*/*;q=0.5', 2_500_000, { browserUa: true });
      if (!result.contentType.toLowerCase().startsWith('image/')) {
        res.status(415).end();
        return;
      }
      res.setHeader('Content-Type', result.contentType.split(';')[0]);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(result.buffer);
    } catch {
      res.status(404).end();
    }
  });

  // Multi-source private web search with pagination & TTL cache (DDG HTML + Bing + Mojeek + DDG Lite + News + Wiki)
  app.get('/api/search', async (req: Request, res: Response) => {
    const clientKey = `search:${req.ip || 'anon'}`;
    if (!checkRateLimit(clientKey, 60)) {
      res.status(429).json({ error: 'Trop de recherches. Patientez quelques secondes.' });
      return;
    }
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.cat === 'string' ? req.query.cat : 'all';
    const page = Math.max(1, Math.min(10, Number(req.query.page) || 1));
    if (!q || q.length > 200) {
      res.status(400).json({ error: 'Requête de recherche invalide.' });
      return;
    }

    const cacheKey = `${category}:${page}:${q.toLowerCase()}`;
    const cached = searchCache.get(cacheKey);
    if (cached && Date.now() - cached.at < SEARCH_CACHE_TTL_MS) {
      res.json({
        query: q,
        category,
        page,
        hasMore: page < 10 && cached.results.length >= 6,
        results: cached.results,
        cached: true,
        privacy: 'Relais multi-moteurs isolé · cache 90s · IP masquée',
      });
      return;
    }

    const seen = new Set<string>();
    const results: SearchItem[] = [];
    const pushUnique = (items: SearchItem[]) => {
      for (const item of items) {
        if (!item.url || seen.has(item.url) || results.length >= 50) continue;
        seen.add(item.url);
        results.push(item);
      }
    };

    try {
      if (category === 'news') {
        const [news, ddgNews, bingNews] = await Promise.all([
          searchNewsRss(q).catch(() => []),
          searchDuckDuckGoHtml(`${q} actualités`, page).catch(() => []),
          searchBingHtml(`${q} actualités`, page).catch(() => []),
        ]);
        pushUnique(bingNews);
        pushUnique(ddgNews);
        pushUnique(news);
      } else if (category === 'wiki') {
        pushUnique(await searchWikipedia(q, 20, page).catch(() => []));
      } else if (category === 'code') {
        const [gh, bingCode, ddgCode] = await Promise.all([
          searchGitHubRepos(q, page).catch(() => []),
          searchBingHtml(`${q} github OR docs`, page).catch(() => []),
          searchDuckDuckGoHtml(`${q} github`, page).catch(() => []),
        ]);
        pushUnique(gh);
        pushUnique(bingCode);
        pushUnique(ddgCode);
      } else {
        // Direct directory matches (fn.gg, github.com, discord.com, etc.) on page 1
        if (page === 1) {
          pushUnique(matchDirectWebDirectory(q));
        }

        // Parallel multi-engine fan-out for maximum real web coverage & speed
        const [ddgHtml, bing, yahoo, brave, mojeek, gh] = await Promise.all([
          searchDuckDuckGoHtml(q, page).catch(() => []),
          searchBingHtml(q, page).catch(() => []),
          searchYahooFr(q, page).catch(() => []),
          searchBraveHtml(q, page).catch(() => []),
          searchMojeek(q, page).catch(() => []),
          page === 1 ? searchGitHubRepos(q, 1).catch(() => []) : Promise.resolve([]),
        ]);
        pushUnique(bing);
        pushUnique(ddgHtml);
        pushUnique(yahoo);
        pushUnique(brave);
        pushUnique(mojeek);
        if (results.length < 18 && page === 1) {
          pushUnique(await searchDuckDuckGoLite(q).catch(() => []));
        }
        // Real open-source GitHub repositories (capped nicely so web results stay balanced)
        pushUnique(gh.slice(0, 5));
        // Only add 2 Wikipedia references at the end of page 1+ so the wider web dominates
        if (category === 'all') {
          const wiki = await searchWikipedia(q, 2, page).catch(() => []);
          pushUnique(wiki);
        }
      }
    } catch {
      // ignore individual upstream failures
    }

    if (results.length > 0) {
      if (searchCache.size > 120) searchCache.clear();
      searchCache.set(cacheKey, { at: Date.now(), results });
    }

    res.json({
      query: q,
      category,
      page,
      hasMore: page < 10 && results.length >= 4,
      results,
      privacy: 'Relais multi-moteurs isolé · Bing + DDG + Yahoo + Brave + GitHub + Wiki',
    });
  });

  // Real YouTube search proxy (parses ytInitialData server-side, zero API key needed!)
  app.get('/api/youtube', async (req: Request, res: Response) => {
    const clientKey = `yt:${req.ip || 'anon'}`;
    if (!checkRateLimit(clientKey, 45)) {
      res.status(429).json({ error: 'Trop de requêtes YouTube.' });
      return;
    }
    const q = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim().slice(0, 120) : 'Windows XP retro';
    try {
      const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=fr`;
      const result = await safeFetch(ytUrl, 'text/html,application/xhtml+xml', 2_600_000, { browserUa: true });
      const html = result.buffer.toString('utf8');
      const videos: Array<{
        id: string;
        title: string;
        channel: string;
        duration: string;
        views: string;
        thumb: string;
      }> = [];
      const seenIds = new Set<string>();

      const jsonMatch = html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[1]) as {
            contents?: {
              twoColumnSearchResultsRenderer?: {
                primaryContents?: {
                  sectionListRenderer?: {
                    contents?: Array<{
                      itemSectionRenderer?: {
                        contents?: Array<{
                          videoRenderer?: {
                            videoId?: string;
                            title?: { runs?: Array<{ text?: string }> };
                            ownerText?: { runs?: Array<{ text?: string }> };
                            lengthText?: { simpleText?: string };
                            shortViewCountText?: { simpleText?: string };
                            viewCountText?: { simpleText?: string };
                            thumbnail?: { thumbnails?: Array<{ url?: string }> };
                          };
                        }>;
                      };
                    }>;
                  };
                };
              };
            };
          };
          const sections =
            parsed.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
          for (const sec of sections) {
            const items = sec.itemSectionRenderer?.contents || [];
            for (const item of items) {
              const vr = item.videoRenderer;
              if (!vr?.videoId || seenIds.has(vr.videoId)) continue;
              if (!/^[a-zA-Z0-9_-]{11}$/.test(vr.videoId)) continue;
              seenIds.add(vr.videoId);
              const title = (vr.title?.runs || []).map((r) => r.text || '').join('').trim();
              if (!title) continue;
              const channel = (vr.ownerText?.runs || []).map((r) => r.text || '').join('').trim() || 'YouTube';
              const duration = vr.lengthText?.simpleText || '';
              const views = vr.shortViewCountText?.simpleText || vr.viewCountText?.simpleText || '';
              const rawThumb = `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`;
              videos.push({
                id: vr.videoId,
                title: title.slice(0, 120),
                channel: channel.slice(0, 60),
                duration: duration.slice(0, 16),
                views: views.slice(0, 40),
                thumb: `/api/proxy-asset?url=${encodeURIComponent(rawThumb)}`,
              });
              if (videos.length >= 18) break;
            }
            if (videos.length >= 18) break;
          }
        } catch {
          // fallback below
        }
      }

      // Regex fallback if ytInitialData structure changes
      if (videos.length === 0) {
        const vidRe = /"videoId":"([a-zA-Z0-9_-]{11})".{0,400}?"title":\{"runs":\[\{"text":"([^"]+)"\}/g;
        let m: RegExpExecArray | null;
        while ((m = vidRe.exec(html)) !== null && videos.length < 16) {
          if (seenIds.has(m[1])) continue;
          seenIds.add(m[1]);
          const rawThumb = `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg`;
          videos.push({
            id: m[1],
            title: decodeHtmlEntities(m[2].replace(/\\u0026/g, '&')).slice(0, 120),
            channel: 'YouTube',
            duration: '',
            views: '',
            thumb: `/api/proxy-asset?url=${encodeURIComponent(rawThumb)}`,
          });
        }
      }

      res.json({ query: q, videos });
    } catch {
      res.status(502).json({ error: 'Impossible de contacter YouTube depuis le relais serveur.' });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const publicDist = fs.existsSync(path.join(distDir, 'index.html'))
      ? distDir
      : path.resolve(process.cwd(), 'dist');
    app.use(express.static(publicDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(publicDist, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bureau Virtuel XP serveur prêt sur le port ${PORT}`);
  });
}

startServer();
