import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, STORE_ADMIN_EMAIL } from './firebase';
import { DraftProjectFile } from '../apps/VsCodeXpApp';
import { guessMimeType, isTextFileName } from './customAppBundler';

export type StoreCategory =
  | 'Jeux'
  | 'Applications'
  | 'Utilitaires'
  | 'Multimédia'
  | 'Outils Dev'
  | 'Éducation';

export const STORE_CATEGORIES: StoreCategory[] = [
  'Jeux',
  'Applications',
  'Utilitaires',
  'Multimédia',
  'Outils Dev',
  'Éducation',
];

export interface StoreScreenshot {
  id: string;
  label: string;
  dataUrl: string;
}

export interface StoreFileSummary {
  path: string;
  name: string;
  size: number;
  ext: string;
}

export interface StoreAppItem {
  id: string;
  name: string;
  description: string;
  category: StoreCategory;
  version: string;
  entryFilePath: string;
  pointerLock: boolean;
  storageLabel: string;
  declaredSizeMb: number;
  actualSizeBytes: number;
  compressedSizeBytes: number;
  fileCount: number;
  extensions: string[];
  fileSummaries: StoreFileSummary[];
  iconDataUrl?: string;
  coverDataUrl?: string;
  screenshots: StoreScreenshot[];
  authorUid: string;
  authorName: string;
  ratingSum: number;
  ratingCount: number;
  downloadsCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StoreReview {
  id: string;
  uid: string;
  authorName: string;
  rating: number;
  comment: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StoreProgress {
  phase: 'compress' | 'upload' | 'download' | 'install' | 'delete';
  done: number;
  total: number;
  bytesDone: number;
  bytesTotal: number;
  speedBps: number;
  message: string;
}

export interface PublishStoreInput {
  name: string;
  description: string;
  category: StoreCategory;
  version: string;
  storageLabel: string;
  declaredSizeMb: number;
  entryFilePath: string;
  pointerLock: boolean;
  iconDataUrl?: string;
  screenshots: StoreScreenshot[];
  files: File[];
  filePaths: string[];
}

const INLINE_B64_LIMIT = 300_000;
const CHUNK_B64_SIZE = 550_000;
const UPLOAD_CONCURRENCY = 6;
const DOWNLOAD_CONCURRENCY = 6;

const ALREADY_COMPRESSED_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif',
  '.zip', '.rar', '.7z', '.gz', '.br',
  '.mp3', '.aac', '.ogg', '.m4a', '.flac',
  '.mp4', '.webm', '.mov', '.avi', '.mkv',
  '.woff', '.woff2', '.pdf',
]);

export function safeImageUrl(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(url)) return url;
  if (/^https:\/\//i.test(url)) return url;
  return undefined;
}

export function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx <= 0 || idx === fileName.length - 1) return '';
  return fileName.slice(idx).toLowerCase();
}

export function formatStorageCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2).replace(/\.?0+$/, '')} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2).replace(/\.?0+$/, '')} Go`;
}

export function formatSpeed(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return '—';
  if (bps < 1024) return `${Math.round(bps)} o/s`;
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(0)} Ko/s`;
  return `${(bps / (1024 * 1024)).toFixed(2)} Mo/s`;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode.apply(null, Array.from(sub)));
  }
  return btoa(parts.join(''));
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const len = bin.length;
  const buf = new ArrayBuffer(len);
  const out = new Uint8Array(buf);
  for (let i = 0; i < len; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function compressGzipIfSmaller(
  bytes: Uint8Array<ArrayBuffer>,
  ext: string
): Promise<{ data: Uint8Array<ArrayBuffer>; encoding: 'gzip-b64' | 'raw-b64' }> {
  if (
    typeof CompressionStream === 'undefined' ||
    bytes.byteLength < 512 ||
    ALREADY_COMPRESSED_EXTS.has(ext)
  ) {
    return { data: bytes, encoding: 'raw-b64' };
  }
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    const compressedBuf = await new Response(stream).arrayBuffer();
    const compressed = new Uint8Array(compressedBuf);
    if (compressed.byteLength < bytes.byteLength * 0.92) {
      return { data: compressed, encoding: 'gzip-b64' };
    }
  } catch {
    // Fallback cleanly to raw bytes
  }
  return { data: bytes, encoding: 'raw-b64' };
}

async function decompressGzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof DecompressionStream === 'undefined') {
    return bytes;
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const outBuf = await new Response(stream).arrayBuffer();
  return new Uint8Array(outBuf);
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

export async function compressImageToDataUrl(
  file: File,
  maxWidth: number,
  maxHeight: number,
  quality = 0.78
): Promise<string> {
  const bitmap = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('Image illisible'));
    };
    img.src = objUrl;
  });

  const ratio = Math.min(1, maxWidth / Math.max(1, bitmap.width), maxHeight / Math.max(1, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * ratio));
  const h = Math.max(1, Math.round(bitmap.height * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible');
  ctx.drawImage(bitmap, 0, 0, w, h);

  let dataUrl = canvas.toDataURL('image/webp', quality);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}

export function isStoreAdmin(user: User | null): boolean {
  return Boolean(user?.email && user.email.toLowerCase() === STORE_ADMIN_EMAIL.toLowerCase());
}

export function getDisplayName(user: User | null): string {
  if (!user) return 'Invité';
  if (user.displayName?.trim()) return user.displayName.trim();
  if (user.email) return user.email.split('@')[0];
  return 'Développeur XP';
}

export async function registerStoreAccount(
  displayName: string,
  email: string,
  password: string
): Promise<User> {
  const cleanName = displayName.trim().slice(0, 40) || email.split('@')[0] || 'Utilisateur';
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await updateProfile(cred.user, { displayName: cleanName });
  await setDoc(doc(db, 'storeUsers', cred.user.uid), {
    uid: cred.user.uid,
    displayName: cleanName,
    email: cred.user.email || email.trim(),
    createdAt: serverTimestamp(),
  }).catch(() => {
    // Non-blocking if profile rules aren't configured yet
  });
  return cred.user;
}

export async function signInStoreAccount(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signInStoreWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  await setDoc(
    doc(db, 'storeUsers', cred.user.uid),
    {
      uid: cred.user.uid,
      displayName: getDisplayName(cred.user),
      email: cred.user.email || '',
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  ).catch(() => {});
  return cred.user;
}

export async function signOutStoreAccount(): Promise<void> {
  await signOut(auth);
}

function toMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'number') return val;
  const maybeTs = val as { toMillis?: () => number; seconds?: number };
  if (typeof maybeTs.toMillis === 'function') return maybeTs.toMillis();
  if (typeof maybeTs.seconds === 'number') return maybeTs.seconds * 1000;
  return Date.now();
}

export async function fetchStoreApps(maxItems = 60): Promise<StoreAppItem[]> {
  const q = query(
    collection(db, 'storeApps'),
    orderBy('updatedAt', 'desc'),
    limit(maxItems)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    const rawScreens = Array.isArray(data.screenshots) ? data.screenshots : [];
    const screenshots: StoreScreenshot[] = rawScreens
      .map((s: { id?: string; label?: string; dataUrl?: string }, idx: number) => ({
        id: String(s?.id || `scr-${idx}`),
        label: String(s?.label || `Capture ${idx + 1}`).slice(0, 60),
        dataUrl: safeImageUrl(s?.dataUrl) || '',
      }))
      .filter((s: StoreScreenshot) => Boolean(s.dataUrl));

    return {
      id: d.id,
      name: String(data.name || 'Sans nom'),
      description: String(data.description || ''),
      category: (STORE_CATEGORIES.includes(data.category) ? data.category : 'Applications') as StoreCategory,
      version: String(data.version || '1.0'),
      entryFilePath: String(data.entryFilePath || ''),
      pointerLock: Boolean(data.pointerLock),
      storageLabel: String(data.storageLabel || formatStorageCompact(Number(data.actualSizeBytes || 0))),
      declaredSizeMb: Number(data.declaredSizeMb || 0),
      actualSizeBytes: Number(data.actualSizeBytes || 0),
      compressedSizeBytes: Number(data.compressedSizeBytes || 0),
      fileCount: Number(data.fileCount || 0),
      extensions: Array.isArray(data.extensions) ? data.extensions.map(String) : [],
      fileSummaries: Array.isArray(data.fileSummaries)
        ? data.fileSummaries.slice(0, 80).map((f: StoreFileSummary) => ({
            path: String(f?.path || ''),
            name: String(f?.name || ''),
            size: Number(f?.size || 0),
            ext: String(f?.ext || ''),
          }))
        : [],
      iconDataUrl: safeImageUrl(data.iconDataUrl),
      coverDataUrl: safeImageUrl(data.coverDataUrl) || screenshots[0]?.dataUrl,
      screenshots,
      authorUid: String(data.authorUid || ''),
      authorName: String(data.authorName || 'Développeur XP'),
      ratingSum: Number(data.ratingSum || 0),
      ratingCount: Number(data.ratingCount || 0),
      downloadsCount: Number(data.downloadsCount || 0),
      createdAtMs: toMs(data.createdAt),
      updatedAtMs: toMs(data.updatedAt),
    };
  });
}

export async function publishStoreApp(
  user: User,
  input: PublishStoreInput,
  onProgress?: (p: StoreProgress) => void
): Promise<StoreAppItem> {
  const cleanName = input.name.trim().slice(0, 80);
  if (!cleanName) throw new Error('Le nom de l’application est obligatoire.');
  const cleanDesc = input.description.trim().slice(0, 2000);
  if (!input.files.length) throw new Error('Importez au moins un fichier ou un dossier.');

  const startedAt = performance.now();
  const totalBytesRaw = input.files.reduce((acc, f) => acc + f.size, 0);

  // Step 1: Compress all files in parallel for ultra-fast publishing
  const prepared: Array<{
    fileId: string;
    path: string;
    name: string;
    ext: string;
    mimeType: string;
    rawSize: number;
    compressedSize: number;
    encoding: 'gzip-b64' | 'raw-b64';
    isText: boolean;
    b64: string;
    chunks: string[];
  }> = new Array(input.files.length);

  let compressedDone = 0;
  let compressedBytesTotal = 0;

  onProgress?.({
    phase: 'compress',
    done: 0,
    total: input.files.length,
    bytesDone: 0,
    bytesTotal: totalBytesRaw,
    speedBps: 0,
    message: 'Optimisation et compression rapide des fichiers...',
  });

  await runWithConcurrency(input.files, UPLOAD_CONCURRENCY, async (file, idx) => {
    const cleanPath = (input.filePaths[idx] || file.name).replace(/\\/g, '/').replace(/^\/+/, '');
    const fileName = cleanPath.split('/').pop() || file.name;
    const ext = getExtension(fileName);
    const ab = await file.arrayBuffer();
    const raw = new Uint8Array(ab);
    const { data, encoding } = await compressGzipIfSmaller(raw, ext);
    const b64 = bytesToBase64(data);
    const chunks: string[] = [];
    if (b64.length > INLINE_B64_LIMIT) {
      for (let pos = 0; pos < b64.length; pos += CHUNK_B64_SIZE) {
        chunks.push(b64.slice(pos, pos + CHUNK_B64_SIZE));
      }
    }
    compressedBytesTotal += data.byteLength;
    prepared[idx] = {
      fileId: `f-${idx}-${Math.random().toString(36).slice(2, 8)}`,
      path: cleanPath,
      name: fileName,
      ext,
      mimeType: file.type || guessMimeType(fileName),
      rawSize: file.size,
      compressedSize: data.byteLength,
      encoding,
      isText: isTextFileName(fileName),
      b64,
      chunks,
    };
    compressedDone++;
    const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
    onProgress?.({
      phase: 'compress',
      done: compressedDone,
      total: input.files.length,
      bytesDone: Math.min(totalBytesRaw, Math.round((compressedDone / input.files.length) * totalBytesRaw)),
      bytesTotal: totalBytesRaw,
      speedBps: totalBytesRaw * (compressedDone / input.files.length) / elapsedSec,
      message: `Compression (${compressedDone}/${input.files.length}) : ${fileName}`,
    });
  });

  // Step 2: Create metadata document FIRST (required by Firestore security rules for subcollection ownership checks)
  const appRef = doc(collection(db, 'storeApps'));
  const appId = appRef.id;

  const uniqueExts = Array.from(
    new Set(prepared.map((p) => p.ext).filter(Boolean))
  ).slice(0, 20);

  const fileSummaries: StoreFileSummary[] = prepared.slice(0, 80).map((p) => ({
    path: p.path,
    name: p.name,
    size: p.rawSize,
    ext: p.ext,
  }));

  const safeIcon = safeImageUrl(input.iconDataUrl);
  const safeScreens = input.screenshots
    .slice(0, 4)
    .map((s, i) => ({
      id: s.id || `scr-${i}`,
      label: s.label.trim().slice(0, 60) || `Capture ${i + 1}`,
      dataUrl: safeImageUrl(s.dataUrl) || '',
    }))
    .filter((s) => Boolean(s.dataUrl));

  // Guard total metadata doc size safely under 850 KB
  let finalScreens = [...safeScreens];
  const approxDocSize = () =>
    (safeIcon?.length || 0) +
    finalScreens.reduce((acc, s) => acc + s.dataUrl.length, 0) +
    cleanDesc.length +
    JSON.stringify(fileSummaries).length;
  while (finalScreens.length > 1 && approxDocSize() > 820_000) {
    finalScreens.pop();
  }

  const authorName = getDisplayName(user).slice(0, 40);
  const cleanEntry = input.entryFilePath || prepared[0].path;
  const nowMs = Date.now();

  await setDoc(appRef, {
    id: appId,
    name: cleanName,
    description: cleanDesc,
    category: input.category,
    version: input.version.trim().slice(0, 20) || '1.0',
    entryFilePath: cleanEntry,
    pointerLock: Boolean(input.pointerLock),
    storageLabel: input.storageLabel.trim().slice(0, 32) || formatStorageCompact(totalBytesRaw),
    declaredSizeMb: Number.isFinite(input.declaredSizeMb) ? Math.max(0, input.declaredSizeMb) : 0,
    actualSizeBytes: totalBytesRaw,
    compressedSizeBytes: compressedBytesTotal,
    fileCount: prepared.length,
    extensions: uniqueExts,
    fileSummaries,
    iconDataUrl: safeIcon || null,
    coverDataUrl: finalScreens[0]?.dataUrl || null,
    screenshots: finalScreens,
    authorUid: user.uid,
    authorName,
    ratingSum: 0,
    ratingCount: 0,
    downloadsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Step 3: Parallel upload of file docs + chunks (6 concurrent operations for mega speed!)
  const uploadTasks: Array<{ label: string; bytes: number; run: () => Promise<void> }> = [];
  for (const pf of prepared) {
    if (pf.chunks.length === 0) {
      uploadTasks.push({
        label: pf.name,
        bytes: pf.compressedSize,
        run: () =>
          setDoc(doc(db, 'storeApps', appId, 'files', pf.fileId), {
            path: pf.path,
            name: pf.name,
            ext: pf.ext,
            mimeType: pf.mimeType,
            size: pf.rawSize,
            compressedSize: pf.compressedSize,
            encoding: pf.encoding,
            isText: pf.isText,
            chunkCount: 0,
            inlineData: pf.b64,
          }),
      });
    } else {
      uploadTasks.push({
        label: pf.name,
        bytes: 1024,
        run: () =>
          setDoc(doc(db, 'storeApps', appId, 'files', pf.fileId), {
            path: pf.path,
            name: pf.name,
            ext: pf.ext,
            mimeType: pf.mimeType,
            size: pf.rawSize,
            compressedSize: pf.compressedSize,
            encoding: pf.encoding,
            isText: pf.isText,
            chunkCount: pf.chunks.length,
          }),
      });
      pf.chunks.forEach((chunkStr, chunkIdx) => {
        const chunkBytes = Math.round((chunkStr.length / 4) * 3);
        uploadTasks.push({
          label: `${pf.name} (${chunkIdx + 1}/${pf.chunks.length})`,
          bytes: chunkBytes,
          run: () =>
            setDoc(doc(db, 'storeApps', appId, 'chunks', `${pf.fileId}_${chunkIdx}`), {
              fileId: pf.fileId,
              index: chunkIdx,
              data: chunkStr,
            }),
        });
      });
    }
  }

  const uploadStart = performance.now();
  const totalUploadBytes = uploadTasks.reduce((acc, t) => acc + t.bytes, 0);
  let tasksDone = 0;
  let bytesUploaded = 0;

  try {
    await runWithConcurrency(uploadTasks, UPLOAD_CONCURRENCY, async (task) => {
      await task.run();
      tasksDone++;
      bytesUploaded += task.bytes;
      const elapsedSec = Math.max(0.05, (performance.now() - uploadStart) / 1000);
      onProgress?.({
        phase: 'upload',
        done: tasksDone,
        total: uploadTasks.length,
        bytesDone: bytesUploaded,
        bytesTotal: totalUploadBytes,
        speedBps: bytesUploaded / elapsedSec,
        message: `Envoi rapide (${tasksDone}/${uploadTasks.length}) : ${task.label}`,
      });
    });
  } catch (err) {
    // Roll back partial app doc so we never leave broken listings
    await deleteDoc(appRef).catch(() => {});
    throw err;
  }

  return {
    id: appId,
    name: cleanName,
    description: cleanDesc,
    category: input.category,
    version: input.version.trim().slice(0, 20) || '1.0',
    entryFilePath: cleanEntry,
    pointerLock: Boolean(input.pointerLock),
    storageLabel: input.storageLabel.trim().slice(0, 32) || formatStorageCompact(totalBytesRaw),
    declaredSizeMb: Number.isFinite(input.declaredSizeMb) ? Math.max(0, input.declaredSizeMb) : 0,
    actualSizeBytes: totalBytesRaw,
    compressedSizeBytes: compressedBytesTotal,
    fileCount: prepared.length,
    extensions: uniqueExts,
    fileSummaries,
    iconDataUrl: safeIcon,
    coverDataUrl: finalScreens[0]?.dataUrl,
    screenshots: finalScreens,
    authorUid: user.uid,
    authorName,
    ratingSum: 0,
    ratingCount: 0,
    downloadsCount: 0,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

export async function downloadStoreAppFiles(
  app: StoreAppItem,
  onProgress?: (p: StoreProgress) => void
): Promise<DraftProjectFile[]> {
  const startedAt = performance.now();
  onProgress?.({
    phase: 'download',
    done: 0,
    total: Math.max(1, app.fileCount),
    bytesDone: 0,
    bytesTotal: Math.max(1, app.compressedSizeBytes || app.actualSizeBytes),
    speedBps: 0,
    message: `Connexion au Microsoft Store pour ${app.name}...`,
  });

  const filesSnap = await getDocs(collection(db, 'storeApps', app.id, 'files'));
  const fileDocs = filesSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as Array<{
    id: string;
    path: string;
    name: string;
    mimeType: string;
    size: number;
    compressedSize: number;
    encoding: 'gzip-b64' | 'raw-b64';
    isText: boolean;
    chunkCount: number;
    inlineData?: string;
  }>;

  const needsChunks = fileDocs.some((f) => f.chunkCount > 0);
  const chunksByFile = new Map<string, Array<{ index: number; data: string }>>();
  if (needsChunks) {
    const chunkSnap = await getDocs(collection(db, 'storeApps', app.id, 'chunks'));
    chunkSnap.docs.forEach((d) => {
      const c = d.data() as { fileId: string; index: number; data: string };
      const list = chunksByFile.get(c.fileId) || [];
      list.push({ index: c.index, data: c.data });
      chunksByFile.set(c.fileId, list);
    });
  }

  const results: DraftProjectFile[] = new Array(fileDocs.length);
  let doneCount = 0;
  let bytesDone = 0;
  const bytesTotal = Math.max(1, fileDocs.reduce((a, f) => a + (f.size || 0), 0));

  await runWithConcurrency(fileDocs, DOWNLOAD_CONCURRENCY, async (f, idx) => {
    let b64 = f.inlineData || '';
    if (!b64 && f.chunkCount > 0) {
      const parts = (chunksByFile.get(f.id) || []).sort((a, b) => a.index - b.index);
      b64 = parts.map((p) => p.data).join('');
    }
    let bytes = base64ToBytes(b64);
    if (f.encoding === 'gzip-b64') {
      bytes = await decompressGzip(bytes);
    }
    const mimeType = f.mimeType || guessMimeType(f.name);
    const isText = Boolean(f.isText || isTextFileName(f.name));
    const blob = new Blob([bytes], { type: mimeType });
    const textContent = isText ? new TextDecoder('utf-8').decode(bytes) : undefined;
    results[idx] = {
      path: f.path,
      name: f.name,
      mimeType,
      size: bytes.byteLength,
      isText,
      textContent,
      blob,
    };
    doneCount++;
    bytesDone += bytes.byteLength;
    const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
    onProgress?.({
      phase: 'download',
      done: doneCount,
      total: fileDocs.length,
      bytesDone,
      bytesTotal,
      speedBps: bytesDone / elapsedSec,
      message: `Téléchargement (${doneCount}/${fileDocs.length}) : ${f.name}`,
    });
  });

  // Increment download counter if signed in (non-blocking)
  if (auth.currentUser) {
    updateDoc(doc(db, 'storeApps', app.id), {
      downloadsCount: increment(1),
    }).catch(() => {});
  }

  return results;
}

export async function deleteStoreApp(
  appId: string,
  onProgress?: (p: StoreProgress) => void
): Promise<void> {
  onProgress?.({
    phase: 'delete',
    done: 0,
    total: 3,
    bytesDone: 0,
    bytesTotal: 3,
    speedBps: 0,
    message: 'Suppression des fichiers cloud...',
  });

  const subNames = ['chunks', 'files', 'reviews'] as const;
  for (let s = 0; s < subNames.length; s++) {
    const snap = await getDocs(collection(db, 'storeApps', appId, subNames[s]));
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    onProgress?.({
      phase: 'delete',
      done: s + 1,
      total: 4,
      bytesDone: s + 1,
      bytesTotal: 4,
      speedBps: 0,
      message: `Nettoyage (${subNames[s]})...`,
    });
  }

  await deleteDoc(doc(db, 'storeApps', appId));
  onProgress?.({
    phase: 'delete',
    done: 4,
    total: 4,
    bytesDone: 4,
    bytesTotal: 4,
    speedBps: 0,
    message: 'Application supprimée du Store.',
  });
}

export async function fetchStoreReviews(appId: string): Promise<StoreReview[]> {
  const q = query(
    collection(db, 'storeApps', appId, 'reviews'),
    orderBy('updatedAt', 'desc'),
    limit(50)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      uid: String(data.uid || d.id),
      authorName: String(data.authorName || 'Utilisateur'),
      rating: Math.max(1, Math.min(5, Number(data.rating || 5))),
      comment: String(data.comment || ''),
      createdAtMs: toMs(data.createdAt),
      updatedAtMs: toMs(data.updatedAt),
    };
  });
}

export async function submitStoreReview(
  appId: string,
  user: User,
  rating: number,
  comment: string
): Promise<{ ratingSum: number; ratingCount: number }> {
  const cleanRating = Math.max(1, Math.min(5, Math.round(rating)));
  const cleanComment = comment.trim().slice(0, 1000);
  const appRef = doc(db, 'storeApps', appId);
  const revRef = doc(db, 'storeApps', appId, 'reviews', user.uid);
  const authorName = getDisplayName(user).slice(0, 40);

  return runTransaction(db, async (tx) => {
    const appSnap = await tx.get(appRef);
    if (!appSnap.exists()) throw new Error('Application introuvable.');
    const appData = appSnap.data();
    const prevRevSnap = await tx.get(revRef);

    let nextSum = Number(appData.ratingSum || 0);
    let nextCount = Number(appData.ratingCount || 0);

    if (prevRevSnap.exists()) {
      const oldRating = Number(prevRevSnap.data().rating || 0);
      nextSum = Math.max(0, nextSum - oldRating) + cleanRating;
      tx.update(revRef, {
        uid: user.uid,
        authorName,
        rating: cleanRating,
        comment: cleanComment,
        updatedAt: serverTimestamp(),
      });
    } else {
      nextSum += cleanRating;
      nextCount += 1;
      tx.set(revRef, {
        uid: user.uid,
        authorName,
        rating: cleanRating,
        comment: cleanComment,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    tx.update(appRef, {
      ratingSum: nextSum,
      ratingCount: nextCount,
      updatedAt: serverTimestamp(),
    });

    return { ratingSum: nextSum, ratingCount: nextCount };
  });
}
