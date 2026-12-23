import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Play, AlertTriangle } from 'lucide-react';
import { AppId, CustomAppRecord, VfsNode, WindowState } from '../os/types';
import { bundleCustomHtmlApp, loadCustomAppFileMap } from '../os/customAppBundler';
import { injectHtmlScript, POINTER_LOCK_SCRIPT } from '../os/codeAssist';

interface CustomAppWindowProps {
  customAppId?: string;
  customApps: CustomAppRecord[];
  nodes: VfsNode[];
  mouseLockEnabled?: boolean;
  onOpenApp: (appId: AppId, payload?: WindowState['payload']) => void;
}

export function CustomAppWindow({
  customAppId,
  customApps,
  nodes,
  mouseLockEnabled = true,
  onOpenApp,
}: CustomAppWindowProps) {
  const app = customApps.find((a) => a.id === customAppId);
  const [loading, setLoading] = useState(true);
  const [bundledHtml, setBundledHtml] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!app) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    const build = async () => {
      setLoading(true);
      setBundledHtml(null);
      setTextPreview(null);
      try {
        const fileMap = await loadCustomAppFileMap(app, nodes);
        const lower = app.entryFilePath.toLowerCase();
        if (lower.endsWith('.html') || lower.endsWith('.htm')) {
          let html = await bundleCustomHtmlApp(app.entryFilePath, fileMap);
          // Always inject the live pointer-lock guard so the title-bar toggle works instantly with ZERO reload!
          html = injectHtmlScript(html, POINTER_LOCK_SCRIPT);
          if (!cancelled) setBundledHtml(html);
        } else {
          const item = fileMap.get(app.entryFilePath);
          const txt = item?.text ?? (item?.blob ? await item.blob.text().catch(() => '') : '');
          if (!cancelled) setTextPreview(txt || `Fichier d’entrée : ${app.entryFilePath}`);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void build();
    return () => {
      cancelled = true;
    };
  }, [app?.id, app?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Send live toggle command into the iframe whenever the user clicks the title-bar mouse-lock button
  // and immediately return keyboard focus to the game so WASD/ZQSD/arrows always work!
  useEffect(() => {
    const frame = iframeRef.current;
    const win = frame?.contentWindow;
    if (!win) return;
    try {
      win.postMessage({ type: 'xp-set-pointer-lock', allowed: Boolean(mouseLockEnabled) }, '*');
    } catch {
      // ignore cross-origin edge cases
    }
    if (!mouseLockEnabled && document.pointerLockElement && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
    const raf = window.requestAnimationFrame(() => {
      try {
        frame?.focus({ preventScroll: true });
        win.focus();
      } catch {
        // ignore
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [mouseLockEnabled, bundledHtml]);

  if (!app) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#ece9d8] p-6 text-center text-[#374151]">
        <AlertTriangle className="h-9 w-9 text-[#d97706]" />
        <p className="font-bold">Application introuvable</p>
        <p className="text-[12px]">Elle a peut-être été désinstallée depuis l’Installateur VM.</p>
      </div>
    );
  }

  const entryFile = app.files.find((f) => f.path === app.entryFilePath);
  const lowerEntry = app.entryFilePath.toLowerCase();
  const isHtml = lowerEntry.endsWith('.html') || lowerEntry.endsWith('.htm');
  const isPy = lowerEntry.endsWith('.py');
  const isBat = lowerEntry.endsWith('.bat') || lowerEntry.endsWith('.cmd');

  // Full-bleed native XP app viewport (no extra beige header bar!)
  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center gap-2 bg-white text-[12.5px] text-[#475569]">
        <Loader2 className="h-5 w-5 animate-spin text-[#1d57b8]" />
        <span>Démarrage de {app.name}...</span>
      </div>
    );
  }

  if (isHtml && bundledHtml !== null) {
    const allowLock = Boolean(app.pointerLock && mouseLockEnabled);
    // Keep sandbox constant for the app lifetime; POINTER_LOCK_SCRIPT enforces the live toggle cleanly
    const sandboxVal = app.pointerLock
      ? 'allow-scripts allow-forms allow-pointer-lock'
      : 'allow-scripts allow-forms';
    return (
      <iframe
        ref={iframeRef}
        key={`${app.id}-${app.updatedAt}`}
        tabIndex={0}
        title={app.name}
        srcDoc={bundledHtml}
        sandbox={sandboxVal}
        onLoad={() => {
          const frame = iframeRef.current;
          const win = frame?.contentWindow;
          if (!frame || !win) return;
          try {
            win.postMessage({ type: 'xp-set-pointer-lock', allowed: allowLock }, '*');
            frame.focus({ preventScroll: true });
            win.focus();
          } catch {
            // ignore
          }
        }}
        referrerPolicy="no-referrer"
        className="h-full w-full flex-1 border-0 bg-white"
      />
    );
  }

  return (
    <div className="xp-scroll flex h-full flex-col gap-3 overflow-auto bg-[#0f172a] p-5 text-[#e2e8f0]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-bold text-white">{app.name}</h2>
          <p className="font-mono text-[11px] text-[#94a3b8]">Exécutable : {app.entryFilePath}</p>
        </div>
        {isPy && entryFile && (
          <button
            type="button"
            onClick={() => onOpenApp('python', { pyFileId: entryFile.nodeId })}
            className="inline-flex items-center gap-1.5 rounded bg-[#16a34a] px-3 py-1.5 text-[12px] font-bold text-white hover:bg-[#15803d]"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Exécuter dans Python IDLE</span>
          </button>
        )}
        {isBat && entryFile && (
          <button
            type="button"
            onClick={() => onOpenApp('exeRunner', { exeFileId: entryFile.nodeId })}
            className="inline-flex items-center gap-1.5 rounded bg-[#16a34a] px-3 py-1.5 text-[12px] font-bold text-white hover:bg-[#15803d]"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Exécuter le script</span>
          </button>
        )}
      </div>
      <pre className="xp-scroll flex-1 overflow-auto rounded border border-[#334155] bg-[#1e293b] p-3 font-[var(--font-dos)] text-[12px] whitespace-pre-wrap text-[#f1f5f9]">
        {textPreview || 'Contenu prêt.'}
      </pre>
    </div>
  );
}
