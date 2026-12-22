import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Play, Upload, FolderOpen, FileCode2, Info, TerminalSquare, Cpu, PackageCheck, CheckCircle2 } from 'lucide-react';
import { analyzeExeFile } from '../os/exeAnalyzer';
import { executeBatchScript } from '../os/batchRunner';
import { idbGetBlob } from '../os/idbStorage';
import {
  getHostFolderStatus,
  HostFolderStatus,
  pickAndMountHostFolder,
  readVmAppFileFromHostFolder,
} from '../os/hostStorage';
import { AppId, ExeMetadata, VfsNode, WindowState } from '../os/types';
import { formatBytes } from '../os/vfs';
import { playDingSound, playErrorSound } from '../os/sound';
import { XpIcon } from '../components/XpIcons';

interface ExeRunnerAppProps {
  nodes: VfsNode[];
  initialFileId?: string;
  username?: string;
  computerName?: string;
  onImportExeNode: (meta: ExeMetadata, content?: string, rawFile?: File) => string;
  onInstallExeShortcut: (meta: ExeMetadata, sourceNodeId?: string, rawFile?: File | null) => Promise<string | null> | void;
  onCreateFolder?: (parentId: string, name: string) => void;
  onCreateFile?: (parentId: string, name: string, content?: string, mimeType?: VfsNode['mimeType']) => void;
  onTrashNode?: (id: string) => void;
  onOpenApp: (appId: AppId, payload?: WindowState['payload']) => void;
  onLogEvent?: (source: string, level: 'info' | 'warning' | 'error', message: string) => void;
  onRegisterProcess?: (exeName: string, memKb: number) => void;
}

export function ExeRunnerApp({
  nodes,
  initialFileId,
  username = 'Utilisateur',
  computerName = 'PC-RETRO-2001',
  onImportExeNode,
  onInstallExeShortcut,
  onCreateFolder,
  onCreateFile,
  onTrashNode,
  onOpenApp,
  onLogEvent,
  onRegisterProcess,
}: ExeRunnerAppProps) {
  const initialNode = initialFileId ? nodes.find((n) => n.id === initialFileId) : undefined;
  const [meta, setMeta] = useState<ExeMetadata | null>(initialNode?.exeMeta || null);
  const [activeNode, setActiveNode] = useState<VfsNode | undefined>(initialNode);
  const [rawContent, setRawContent] = useState<string>(initialNode?.content || '');
  const [analyzing, setAnalyzing] = useState(false);
  const [installedMsg, setInstalledMsg] = useState('');
  const [setupProgress, setSetupProgress] = useState<number | null>(null);
  const [setupLabel, setSetupLabel] = useState('');
  const [sandboxOutput, setSandboxOutput] = useState<string[] | null>(null);
  const [sandboxRunning, setSandboxRunning] = useState(false);
  const [hostStatus, setHostStatus] = useState<HostFolderStatus | null>(null);
  const [lastNodeId, setLastNodeId] = useState<string | undefined>(initialNode?.id);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const lastFileRef = useRef<File | null>(null);

  useEffect(() => {
    getHostFolderStatus().then(setHostStatus).catch(() => {});
  }, []);

  // Load full .bat/.cmd text from IndexedDB or mounted PC folder when opening a file
  useEffect(() => {
    if (!initialNode) return;
    setActiveNode(initialNode);
    setLastNodeId(initialNode.id);
    setMeta(initialNode.exeMeta || null);
    setSandboxOutput(null);
    setInstalledMsg('');
    setSetupProgress(null);
    if (initialNode.content) {
      setRawContent(initialNode.content);
    } else if (/\.(bat|cmd)$/i.test(initialNode.name)) {
      const loadText = async () => {
        if (initialNode.hasBlob) {
          const blob = await idbGetBlob(initialNode.id);
          if (blob) {
            const text = await blob.text().catch(() => '');
            if (text) {
              setRawContent(text);
              return;
            }
          }
        }
        const cleanFolder = initialNode.exeMeta?.matchedLabel || initialNode.name.replace(/\.(exe|msi|bat|cmd)$/i, '');
        const hostBlob = await readVmAppFileFromHostFolder(cleanFolder, initialNode.name);
        if (hostBlob) {
          const text = await hostBlob.text().catch(() => '');
          if (text) setRawContent(text);
        }
      };
      void loadText();
    } else {
      setRawContent('');
    }
  }, [initialNode?.id, initialNode?.name, initialNode?.exeMeta?.hostPath]);

  const handleMountHost = async () => {
    const res = await pickAndMountHostFolder();
    if (!res) return;
    if (res.error) {
      playErrorSound();
      setInstalledMsg(res.error);
      return;
    }
    playDingSound();
    setInstalledMsg(`Dossier PC « ${res.name} » lié ! Les applis installées y seront stockées physiquement pour la machine virtuelle.`);
    getHostFolderStatus().then(setHostStatus).catch(() => {});
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalyzing(true);
    setSandboxOutput(null);
    setInstalledMsg('');
    setSetupProgress(null);
    try {
      const result = await analyzeExeFile(file);
      let batchText: string | undefined;
      if (/\.(bat|cmd)$/i.test(file.name)) {
        batchText = await file.text().catch(() => '');
        setRawContent(batchText);
      } else {
        setRawContent('');
      }
      lastFileRef.current = file;
      const newId = onImportExeNode(result, batchText, file);
      setLastNodeId(newId || undefined);
      setMeta(result);
      setActiveNode(undefined);
      onLogEvent?.('Sandbox .EXE', 'info', `Analyse PE/SHA-256 effectuée sur ${result.originalName}`);
    } finally {
      setAnalyzing(false);
      e.target.value = '';
    }
  };

  const runSetupWizard = () => {
    if (!meta) return;
    const cleanTitle = meta.matchedLabel || meta.originalName.replace(/\.(exe|msi|bat|cmd)$/i, '');
    setSetupProgress(5);
    setSetupLabel(`Initialisation de l’assistant d’installation : ${cleanTitle}...`);
    const stages = [
      { pct: 25, label: `Extraction des fichiers sources de ${meta.originalName}...` },
      {
        pct: 55,
        label: hostStatus?.connected
          ? `Écriture dans ${hostStatus.folderName}\\Program Files\\${cleanTitle}\\...`
          : `Copie des modules vers C:\\Program Files\\${cleanTitle}\\...`,
      },
      { pct: 80, label: `Inscription dans HKLM\\Software\\${cleanTitle}...` },
      { pct: 100, label: `Création du raccourci sur le Bureau virtuel...` },
    ];
    stages.forEach((st, idx) => {
      window.setTimeout(async () => {
        setSetupProgress(st.pct);
        setSetupLabel(st.label);
        if (st.pct === 100) {
          const sourceId = activeNode?.id || lastNodeId;
          const fileToWrite =
            lastFileRef.current && lastFileRef.current.name === meta.originalName
              ? lastFileRef.current
              : null;
          const hostPath = (await onInstallExeShortcut(meta, sourceId, fileToWrite)) || null;
          if (hostPath) {
            setMeta((prev) => (prev ? { ...prev, hostPath } : prev));
            setInstalledMsg(
              `Installation terminée ! Fichiers stockés sur votre PC dans « ${hostPath} » et raccourci créé sur le Bureau virtuel.`
            );
            getHostFolderStatus().then(setHostStatus).catch(() => {});
          } else {
            setInstalledMsg(
              `Installation terminée ! « ${cleanTitle} » est installé dans C:\\Program Files\\ de la machine virtuelle.`
            );
          }
          playDingSound();
          onLogEvent?.('Installateur XP', 'info', `${meta.originalName} installé (${hostPath || 'stockage VM interne'}).`);
          window.setTimeout(() => setSetupProgress(null), 900);
        }
      }, (idx + 1) * 400);
    });
  };

  const executeInSandbox = async () => {
    if (!meta) return;

    const isBatch = meta.architecture === 'Script Batch' || /\.(bat|cmd)$/i.test(meta.originalName);
    if (isBatch) {
      let scriptText = rawContent;
      if (!scriptText && activeNode?.hasBlob) {
        const blob = await idbGetBlob(activeNode.id);
        if (blob) scriptText = await blob.text().catch(() => '');
      }
      if (!scriptText) scriptText = meta.hexPreview;

      const pid = Math.floor(1200 + Math.random() * 7800);
      onRegisterProcess?.(meta.originalName, 3200);
      const res = executeBatchScript(scriptText, {
        nodes,
        cwdId: activeNode?.parentId || 'dir-desktop',
        username,
        computerName,
        onCreateFolder,
        onCreateFile,
        onTrashNode,
        onOpenApp,
      });
      setSandboxOutput([
        `[CMD.EXE Isolé] PID=${pid} — Exécution réelle de ${meta.originalName}`,
        '--------------------------------------------------------',
        ...res.output,
        '--------------------------------------------------------',
        `Processus terminé (code de sortie ${res.exitCode}).`,
      ]);
      playDingSound();
      onLogEvent?.('CMD Isolé', 'info', `Script Batch exécuté : ${meta.originalName}`);
      return;
    }

    if (meta.matchedAppId) {
      onRegisterProcess?.(meta.originalName, Math.max(8400, Math.round(meta.byteSize / 1024)));
      onLogEvent?.('Sandbox .EXE', 'info', `Lancement isolé de ${meta.originalName} → ${meta.matchedLabel}`);
      onOpenApp(meta.matchedAppId, meta.matchedPayload);
      return;
    }

    const pid = Math.floor(1200 + Math.random() * 7800);
    onRegisterProcess?.(meta.originalName, Math.max(4200, Math.round(meta.byteSize / 512)));
    setSandboxRunning(true);
    setSandboxOutput([]);

    const archMode =
      meta.architecture === 'PE32+ (64 bits)'
        ? 'x64 (64 bits) — couche Wow64/x64 isolée'
        : meta.architecture === 'PE32 (32 bits)'
          ? 'x86 (32 bits) — couche Win32 isolée'
          : meta.architecture;

    const trace = [
      `[Noyau Sandbox] Conteneur isolé « ${meta.originalName} » (PID ${pid})`,
      `[Architecture] ${archMode}`,
      `[Sécurité] En-tête : ${meta.hasMzHeader ? 'Signature MZ/PE valide' : 'Format simulé / non-PE'}${meta.entryPointRva ? ` · EntryPoint ${meta.entryPointRva}` : ''}`,
      `[Sécurité] Entropie : ${meta.entropy ?? 0} bits/octet (${(meta.entropy ?? 0) > 7.1 ? 'ÉLEVÉE — possible binaire compressé/chiffré' : 'normale'})`,
      `[Moniteur API] VirtualAlloc(base=${meta.entryPointRva || '0x00401000'}, taille=${Math.max(4096, meta.byteSize)}) → isolé`,
      `[Moniteur API] NtCreateFile("C:\\\\Program Files\\\\${meta.originalName}") → redirigé (VM uniquement)`,
      `[Moniteur API] RegOpenKeyExW("HKCU\\\\Software\\\\Sandbox\\\\${meta.originalName}") → clé virtuelle`,
      meta.dlls?.length
        ? `[DLL détectées] ${meta.dlls.join(', ')}`
        : `[DLL détectées] kernel32.dll, user32.dll (stubs virtuels)`,
      `[Moniteur API] WSAConnect(sortie externe) → bloqué par Pare-feu XP (0 paquet envoyé hors VM)`,
      `[Limitation réelle] Pour protéger votre vrai PC, un navigateur ne peut pas exécuter de code machine Windows x86/x64 natif sur votre processeur.`,
      `[Astuce] Le binaire est stocké dans le disque virtuel (quota VM). Cliquez sur « Assistant d’installation » pour l’installer dans C:\\Program Files\\, ou ouvrez Python XP / .bat / .html / Minecraft.exe !`,
    ];

    trace.forEach((line, idx) => {
      window.setTimeout(() => {
        setSandboxOutput((prev) => [...(prev || []), line]);
        if (idx === trace.length - 1) setSandboxRunning(false);
      }, idx * 120);
    });
    onLogEvent?.('Sandbox .EXE', 'warning', `Conteneur isolé ouvert pour ${meta.originalName} (PID ${pid})`);
  };

  return (
    <div className="xp-scroll flex h-full flex-col gap-3 overflow-y-auto bg-[#ece9d8] p-4 text-[12px]">
      <div className="flex items-start gap-3 rounded-[4px] border border-[#b7dfc0] bg-[#effaf2] p-3 text-[#184c24]">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="space-y-0.5">
          <div className="font-bold">Assistant .EXE & Interpréteur .BAT Isolé</div>
          <p className="text-[11.5px] leading-snug">
            Vos scripts <strong>.bat</strong> s’exécutent réellement dans la Sandbox (variables, conditions, dossiers, redirections). Les installateurs reconnus (<strong>Python.exe → Python 3.12 IDLE</strong>, <strong>Minecraft.exe → CubeCraft 3D</strong>, <strong>Chrome.exe → GoogXP</strong>, <strong>Discord.exe → XP Messenger</strong>...) lancent leur vraie application intégrée.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={analyzing}
          className="xp-classic-btn inline-flex items-center gap-1.5 px-4 py-1.5 font-bold"
        >
          <Upload className="h-4 w-4 text-[#1d57b8]" />
          <span>{analyzing ? 'Analyse...' : 'Importer .exe / .bat / .msi'}</span>
        </button>
        <input ref={fileRef} type="file" accept=".exe,.msi,.com,.bat,.cmd,.scr" className="hidden" onChange={handleFile} />
        <button
          type="button"
          onClick={handleMountHost}
          className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1.5 font-medium"
          title="Choisir un dossier réel sur votre PC où la machine virtuelle stockera les fichiers sources des applis installées"
        >
          {hostStatus?.connected ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-[#15803d]" />
              <span className="text-[#15803d]">Dossier PC : {hostStatus.folderName}</span>
            </>
          ) : (
            <>
              <FolderOpen className="h-3.5 w-3.5 text-[#1d57b8]" />
              <span>Lier un dossier PC</span>
            </>
          )}
        </button>
        <button type="button" onClick={() => onOpenApp('python')} className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1.5">
          <XpIcon name="python" size={16} />
          <span>Ouvrir Python XP</span>
        </button>
        <button type="button" onClick={() => onOpenApp('cubecraft')} className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1.5">
          <XpIcon name="cubecraft" size={16} />
          <span>CubeCraft 3D</span>
        </button>
      </div>

      {meta ? (
        <div className="space-y-3 rounded-[4px] border border-[#c5c2b8] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e7eb] pb-2.5">
            <div className="flex items-center gap-2.5">
              <XpIcon name={meta.matchedAppId || 'exeRunner'} size={34} />
              <div>
                <div className="text-[14px] font-bold text-[#111827]">{meta.originalName}</div>
                <div className="text-[11px] text-[#6b7280] tabular-nums">
                  {formatBytes(meta.byteSize)} · {meta.architecture}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {!/\.(bat|cmd)$/i.test(meta.originalName) && (
                <button
                  type="button"
                  disabled={setupProgress !== null}
                  onClick={runSetupWizard}
                  className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1.5 font-medium"
                >
                  <PackageCheck className="h-3.5 w-3.5 text-[#1d57b8]" />
                  <span>Installer dans la VM</span>
                </button>
              )}
              <button
                type="button"
                disabled={sandboxRunning}
                onClick={executeInSandbox}
                className="xp-classic-btn inline-flex items-center gap-1.5 px-4 py-1.5 font-bold text-[#1c5e24]"
              >
                <Play className="h-3.5 w-3.5" />
                <span>
                  {/\.(bat|cmd)$/i.test(meta.originalName)
                    ? 'Exécuter le script .BAT'
                    : meta.matchedAppId
                      ? `Ouvrir ${meta.matchedLabel}`
                      : 'Exécuter dans la Sandbox'}
                </span>
              </button>
            </div>
          </div>

          {meta.hostPath && (
            <div className="flex items-center gap-2 rounded border border-[#bfd5f5] bg-[#f4f8ff] px-3 py-1.5 text-[11px] text-[#1e3a8a]">
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                Fichiers sources stockés sur votre PC pour la VM : <strong className="font-mono">{meta.hostPath}</strong>
              </span>
            </div>
          )}

          {setupProgress !== null && (
            <div className="space-y-1.5 rounded border border-[#93c5fd] bg-[#eff6ff] p-3 text-[11.5px] text-[#1e3a8a]">
              <div className="font-semibold">{setupLabel}</div>
              <div className="h-3 w-full overflow-hidden rounded-[2px] border border-[#7f9db9] bg-white">
                <div className="h-full bg-[#22c55e] transition-all duration-300" style={{ width: `${setupProgress}%` }} />
              </div>
            </div>
          )}

          {installedMsg && (
            <div className="rounded border border-[#9fd4ab] bg-[#effaf2] px-3 py-1.5 text-[11.5px] font-medium text-[#156d2c]">
              {installedMsg}
            </div>
          )}

          {sandboxOutput && (
            <div className="rounded border border-[#334155] bg-[#050a14] p-3 font-[var(--font-dos)] text-[11px] leading-relaxed text-[#4ade80]">
              <div className="mb-1.5 flex items-center gap-1.5 border-b border-white/10 pb-1 text-[#93c5fd]">
                <TerminalSquare className="h-3.5 w-3.5" />
                <span>Console de processus isolé — {meta.originalName}</span>
              </div>
              {sandboxOutput.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 text-[11.5px] sm:grid-cols-3">
            <div className="rounded border border-[#e5e7eb] bg-[#f9fafb] p-2.5">
              <div className="text-[#6b7280]">En-tête PE/MZ</div>
              <div className="font-bold text-[#111827]">{meta.hasMzHeader ? 'MZ valide' : meta.architecture}</div>
            </div>
            <div className="rounded border border-[#e5e7eb] bg-[#f9fafb] p-2.5">
              <div className="text-[#6b7280]">Sous-système</div>
              <div className="font-bold text-[#111827]">{meta.subsystem}</div>
            </div>
            <div className="rounded border border-[#e5e7eb] bg-[#f9fafb] p-2.5">
              <div className="flex items-center gap-1 text-[#6b7280]">
                <Cpu className="h-3 w-3" /> Entropie
              </div>
              <div className={`font-bold tabular-nums ${(meta.entropy ?? 0) > 7.1 ? 'text-[#b91c1c]' : 'text-[#15803d]'}`}>
                {meta.entropy ?? '—'} / 8.0 bits
              </div>
            </div>
            {(meta.entryPointRva || meta.compileTimestamp) && (
              <>
                <div className="rounded border border-[#e5e7eb] bg-[#f9fafb] p-2.5">
                  <div className="text-[#6b7280]">Point d’entrée (RVA)</div>
                  <div className="font-mono font-bold text-[#1d4ed8]">{meta.entryPointRva || '—'}</div>
                </div>
                <div className="rounded border border-[#e5e7eb] bg-[#f9fafb] p-2.5 sm:col-span-2">
                  <div className="text-[#6b7280]">Date de compilation PE</div>
                  <div className="font-bold text-[#111827]">{meta.compileTimestamp || 'Non renseignée'}</div>
                </div>
              </>
            )}
            {meta.sections && meta.sections.length > 0 && (
              <div className="rounded border border-[#e5e7eb] bg-[#f9fafb] p-2.5 sm:col-span-3">
                <span className="font-semibold text-[#374151]">Sections PE : </span>
                <span className="font-mono text-[#1d4ed8]">{meta.sections.join(' · ')}</span>
              </div>
            )}
            {meta.dlls && meta.dlls.length > 0 && (
              <div className="rounded border border-[#e5e7eb] bg-[#f9fafb] p-2.5 sm:col-span-3">
                <span className="font-semibold text-[#374151]">Bibliothèques DLL détectées : </span>
                <span className="font-mono text-[#334155]">{meta.dlls.join(', ')}</span>
              </div>
            )}
            {meta.stringsPreview && meta.stringsPreview.length > 0 && (
              <div className="rounded border border-[#e5e7eb] bg-[#f9fafb] p-2.5 sm:col-span-3">
                <div className="mb-1 font-semibold text-[#374151]">Chaînes ASCII extraites du binaire ({meta.stringsPreview.length})</div>
                <div className="xp-scroll flex max-h-24 flex-wrap gap-1 overflow-y-auto font-mono text-[10px] text-[#334155]">
                  {meta.stringsPreview.map((s, idx) => (
                    <span key={idx} className="rounded border border-[#d1d5db] bg-white px-1.5 py-0.5">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="rounded border border-[#e5e7eb] bg-[#f9fafb] p-2.5 sm:col-span-3">
              <div className="text-[#6b7280]">Empreinte SHA-256</div>
              <div className="break-all font-[var(--font-dos)] text-[10.5px] text-[#1f2937]">{meta.sha256}</div>
            </div>
          </div>

          {!meta.matchedAppId && !/\.(bat|cmd)$/i.test(meta.originalName) && (
            <div className="flex items-start gap-2 rounded border border-[#f5d896] bg-[#fffbeb] p-2.5 text-[11.5px] text-[#78490b]">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Pour protéger votre vrai PC, un navigateur ne peut pas exécuter d’instructions machine Windows x86/x64 natives. Ce fichier reste isolé ici et vous pouvez l’installer comme raccourci sur votre bureau virtuel.
              </span>
            </div>
          )}

          <div>
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-[#374151]">
              <FileCode2 className="h-3.5 w-3.5" />
              <span>{meta.architecture === 'Script Batch' ? 'Contenu du script Batch' : 'Aperçu hexadécimal (128 premiers octets)'}</span>
            </div>
            <pre className="xp-scroll max-h-48 overflow-auto rounded border border-[#334155] bg-[#0f172a] p-2.5 font-[var(--font-dos)] text-[10.5px] leading-relaxed text-[#7dd3fc]">
              {rawContent && /\.(bat|cmd)$/i.test(meta.originalName) ? rawContent : meta.hexPreview}
            </pre>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-[4px] border border-dashed border-[#9ca3af] bg-white/70 p-6 text-center text-[#4b5563]">
          <XpIcon name="exeRunner" size={44} />
          <p className="text-[13px] font-semibold">Aucun exécutable chargé</p>
          <p className="max-w-sm text-[11.5px]">
            Importez un fichier .exe ou .bat depuis votre PC, ou ouvrez <span className="font-mono font-bold">Diagnostic_XP.bat</span> dans Mes documents !
          </p>
        </div>
      )}
    </div>
  );
}
