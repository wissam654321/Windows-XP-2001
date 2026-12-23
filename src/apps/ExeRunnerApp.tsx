import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Play,
  Upload,
  FolderOpen,
  FileCode2,
  Info,
  TerminalSquare,
  Cpu,
  PackageCheck,
  CheckCircle2,
  AppWindow,
  Link2,
  Download,
} from 'lucide-react';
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
  onBindExeToApp?: (nodeId: string, appId: AppId, label: string, payload?: WindowState['payload']) => void;
  onCreateFolder?: (parentId: string, name: string) => void;
  onCreateFile?: (parentId: string, name: string, content?: string, mimeType?: VfsNode['mimeType']) => void;
  onTrashNode?: (id: string) => void;
  onOpenApp: (appId: AppId, payload?: WindowState['payload']) => void;
  onLogEvent?: (source: string, level: 'info' | 'warning' | 'error', message: string) => void;
  onRegisterProcess?: (exeName: string, memKb: number) => void;
}

const VM_APP_OPTIONS: Array<{ id: AppId; label: string; payload?: WindowState['payload'] }> = [
  { id: 'cubecraft', label: 'CubeCraft XP (Jeu 3D Voxel)' },
  { id: 'python', label: 'Python 3.12 IDLE (Code & Scripts)' },
  { id: 'notepad', label: 'Éditeur / Bloc-notes XP' },
  { id: 'paint', label: 'Paint Studio XP (Dessin & Image)' },
  { id: 'media', label: 'Lecteur Windows Media 9 (Audio/Vidéo)' },
  { id: 'browser', label: 'GoogXP Navigateur Isolé (Web)', payload: { url: 'accueil.xp' } },
  { id: 'games', label: 'Salle de Jeux / Arcade XP', payload: { game: 'breakout' } },
  { id: 'messenger', label: 'XP Messenger (Chat)' },
  { id: 'archiver', label: 'WinZip / Archiveur XP' },
  { id: 'calculator', label: 'Calculatrice Bureau' },
  { id: 'terminal', label: 'Invite de commandes DOS' },
];

export function ExeRunnerApp({
  nodes,
  initialFileId,
  username = 'Utilisateur',
  computerName = 'PC-RETRO-2001',
  onImportExeNode,
  onInstallExeShortcut,
  onBindExeToApp,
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
  const [activeTab, setActiveTab] = useState<'launch' | 'inspect'>('launch');
  const [selectedBindApp, setSelectedBindApp] = useState<AppId | ''>('');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const lastFileRef = useRef<File | null>(null);
  const autoRanBatRef = useRef<string | null>(null);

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
    setActiveTab('launch');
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

  // Auto-run .bat/.cmd scripts once loaded so double-clicking feels instant like Windows
  useEffect(() => {
    if (!initialNode || !meta) return;
    if (!/\.(bat|cmd)$/i.test(meta.originalName)) return;
    if (autoRanBatRef.current === initialNode.id) return;
    const text = rawContent || initialNode.content || meta.hexPreview;
    if (!text) return;
    autoRanBatRef.current = initialNode.id;
    const pid = Math.floor(1200 + Math.random() * 7800);
    onRegisterProcess?.(meta.originalName, 3200);
    const res = executeBatchScript(text, {
      nodes,
      cwdId: initialNode.parentId || 'dir-desktop',
      username,
      computerName,
      onCreateFolder,
      onCreateFile,
      onTrashNode,
      onOpenApp,
    });
    setSandboxOutput([
      `[CMD.EXE Isolé] PID=${pid} — Exécution automatique de ${meta.originalName}`,
      '--------------------------------------------------------',
      ...res.output,
      '--------------------------------------------------------',
      `Processus terminé (code de sortie ${res.exitCode}).`,
    ]);
  }, [initialNode?.id, meta, rawContent]);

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

  const handleDownloadToHostPc = async () => {
    if (!meta) return;
    let blob: Blob | null = null;
    if (lastFileRef.current && lastFileRef.current.name === meta.originalName) {
      blob = lastFileRef.current;
    }
    if (!blob && activeNode?.id) {
      blob = await idbGetBlob(activeNode.id);
    }
    if (!blob && lastNodeId) {
      blob = await idbGetBlob(lastNodeId);
    }
    if (!blob) {
      const cleanFolder = meta.matchedLabel || meta.originalName.replace(/\.(exe|msi|bat|cmd)$/i, '');
      blob = await readVmAppFileFromHostFolder(cleanFolder, meta.originalName);
    }
    const isRealBinary = Boolean(blob);
    if (!blob) {
      blob = new Blob([rawContent || meta.hexPreview || `Lanceur virtuel XP : ${meta.originalName}`], {
        type: 'application/octet-stream',
      });
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = meta.originalName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    playDingSound();
    if (isRealBinary) {
      setInstalledMsg(
        `« ${meta.originalName} » téléchargé sur votre vrai PC ! Vous pouvez maintenant l’exécuter sous Windows (hors bac à sable).`
      );
      onLogEvent?.('Sandbox .EXE', 'info', `Export vers le PC hôte : ${meta.originalName}`);
    } else {
      setInstalledMsg(
        `Fiche/lanceur « ${meta.originalName} » enregistré sur votre PC (aucun binaire Windows original n’était stocké pour ce raccourci).`
      );
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalyzing(true);
    setSandboxOutput(null);
    setInstalledMsg('');
    setSetupProgress(null);
    setActiveTab('launch');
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

  const handleBindAndOpen = () => {
    if (!meta || !selectedBindApp) return;
    const opt = VM_APP_OPTIONS.find((o) => o.id === selectedBindApp);
    if (!opt) return;
    const appTitle = meta.originalName.replace(/\.(exe|msi|com|scr)$/i, '') || opt.label;
    const targetId = activeNode?.id || lastNodeId;
    if (targetId && onBindExeToApp) {
      onBindExeToApp(targetId, opt.id, appTitle, opt.payload);
    }
    setMeta((prev) =>
      prev
        ? {
            ...prev,
            matchedAppId: opt.id,
            matchedLabel: appTitle,
            matchedPayload: opt.payload,
          }
        : prev
    );
    onRegisterProcess?.(meta.originalName, Math.max(8400, Math.round(meta.byteSize / 1024)));
    onLogEvent?.('Sandbox .EXE', 'info', `${meta.originalName} associé à ${opt.label}`);
    onOpenApp(opt.id, { ...(opt.payload || {}), customTitle: appTitle });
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
        `[CMD.EXE Isolé] PID=${pid} — Exécution de ${meta.originalName}`,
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
      const cleanTitle = meta.matchedLabel || meta.originalName.replace(/\.(exe|msi|com|scr)$/i, '');
      onRegisterProcess?.(meta.originalName, Math.max(8400, Math.round(meta.byteSize / 1024)));
      onLogEvent?.('Sandbox .EXE', 'info', `Lancement isolé de ${meta.originalName} → ${cleanTitle}`);
      onOpenApp(meta.matchedAppId, { ...(meta.matchedPayload || {}), customTitle: cleanTitle });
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
      `[Limitation réelle] Pour protéger votre vrai PC, un navigateur ne peut pas exécuter de code machine Windows x86/x64 natif.`,
      `[Solution] Associez ce fichier à une application de la VM ci-dessus pour l’ouvrir directement à chaque double-clic !`,
    ];

    trace.forEach((line, idx) => {
      window.setTimeout(() => {
        setSandboxOutput((prev) => [...(prev || []), line]);
        if (idx === trace.length - 1) setSandboxRunning(false);
      }, idx * 100);
    });
    onLogEvent?.('Sandbox .EXE', 'warning', `Conteneur isolé ouvert pour ${meta.originalName} (PID ${pid})`);
  };

  const isBatchFile = meta ? meta.architecture === 'Script Batch' || /\.(bat|cmd)$/i.test(meta.originalName) : false;

  return (
    <div className="xp-scroll flex h-full flex-col gap-3 overflow-y-auto bg-[#ece9d8] p-4 text-[12px]">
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
          <span>Python XP</span>
        </button>
        <button type="button" onClick={() => onOpenApp('cubecraft')} className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1.5">
          <XpIcon name="cubecraft" size={16} />
          <span>CubeCraft 3D</span>
        </button>
      </div>

      {meta ? (
        <div className="flex flex-1 flex-col gap-3 rounded-[4px] border border-[#c5c2b8] bg-white p-4">
          {/* App Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e7eb] pb-3">
            <div className="flex items-center gap-2.5">
              <XpIcon name={meta.matchedAppId || 'exeRunner'} size={38} />
              <div>
                <div className="text-[15px] font-bold text-[#111827]">
                  {meta.originalName}
                </div>
                <div className="text-[11px] text-[#6b7280] tabular-nums">
                  {formatBytes(meta.byteSize)} · {meta.architecture}
                  {meta.matchedLabel ? ` · Associé à ${meta.matchedLabel}` : ''}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {!isBatchFile && (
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
                onClick={handleDownloadToHostPc}
                className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1.5 font-medium"
                title="Enregistrer le fichier sur votre vrai PC pour pouvoir l’exécuter sous Windows (hors navigateur)"
              >
                <Download className="h-3.5 w-3.5 text-[#1d57b8]" />
                <span>Télécharger sur mon PC</span>
              </button>
              <button
                type="button"
                disabled={sandboxRunning}
                onClick={executeInSandbox}
                className="xp-classic-btn inline-flex items-center gap-1.5 px-4 py-1.5 font-bold text-[#1c5e24]"
              >
                <Play className="h-3.5 w-3.5" />
                <span>
                  {isBatchFile
                    ? 'Relancer le script .BAT'
                    : meta.matchedAppId
                      ? 'Lancer l’application'
                      : 'Tester dans la Sandbox'}
                </span>
              </button>
            </div>
          </div>

          {/* XP Tabs */}
          <div className="flex gap-1 border-b border-[#d1d5db]">
            <button
              type="button"
              onClick={() => setActiveTab('launch')}
              className={`inline-flex items-center gap-1.5 rounded-t-[4px] border border-b-0 px-3 py-1.5 text-[11.5px] font-bold transition-colors ${
                activeTab === 'launch'
                  ? 'border-[#9ca3af] bg-[#f8fafc] text-[#0c2d5c]'
                  : 'border-transparent bg-transparent text-[#6b7280] hover:bg-[#f3f4f6]'
              }`}
            >
              <AppWindow className="h-3.5 w-3.5" />
              <span>Application</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('inspect')}
              className={`inline-flex items-center gap-1.5 rounded-t-[4px] border border-b-0 px-3 py-1.5 text-[11.5px] font-bold transition-colors ${
                activeTab === 'inspect'
                  ? 'border-[#9ca3af] bg-[#f8fafc] text-[#0c2d5c]'
                  : 'border-transparent bg-transparent text-[#6b7280] hover:bg-[#f3f4f6]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Inspecteur PE / Sécurité</span>
            </button>
          </div>

          {meta.hostPath && (
            <div className="flex items-center gap-2 rounded border border-[#bfd5f5] bg-[#f4f8ff] px-3 py-1.5 text-[11px] text-[#1e3a8a]">
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                Fichiers stockés sur votre PC pour la VM : <strong className="font-mono">{meta.hostPath}</strong>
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

          {activeTab === 'launch' ? (
            <div className="space-y-3">
              {/* Recognized App Quick Launch */}
              {meta.matchedAppId && !isBatchFile && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#b7dfc0] bg-[#effaf2] p-3 text-[#184c24]">
                  <div>
                    <div className="font-bold">Prêt à s’ouvrir dans la machine virtuelle</div>
                    <div className="text-[11.5px]">
                      Ce programme utilise le moteur intégré <strong>{meta.matchedLabel}</strong> et s’ouvre sans erreur à chaque double-clic.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={executeInSandbox}
                    className="xp-classic-btn inline-flex items-center gap-1.5 px-4 py-1.5 font-bold text-[#15803d]"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Ouvrir maintenant</span>
                  </button>
                </div>
              )}

              {/* Unrecognized Native Windows .EXE: Honest note + Bind to real VM app */}
              {!meta.matchedAppId && !isBatchFile && (
                <div className="space-y-3 rounded-[4px] border border-[#d6d3c9] bg-[#f8fafc] p-3.5">
                  <div className="flex items-start gap-2 rounded border border-[#f5d896] bg-[#fffbeb] p-2.5 text-[11.5px] text-[#78490b]">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      <strong>Limite réelle des navigateurs :</strong> aucun site web ne peut exécuter directement du code machine Windows natif (.exe x86/x64) compilé pour un autre système — c’est ce qui protège votre vrai PC. Le fichier reste stocké dans votre machine virtuelle (et dans votre dossier PC lié s’il est actif).
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#0c2d5c]">
                      <Link2 className="h-4 w-4 text-[#1d57b8]" />
                      <span>Associer ce .exe à une vraie application de la machine virtuelle</span>
                    </div>
                    <p className="text-[11px] text-[#475569]">
                      Choisissez quel moteur de la VM doit s’ouvrir automatiquement quand vous double-cliquez sur <strong>{meta.originalName}</strong> ou son raccourci Bureau :
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={selectedBindApp}
                        onChange={(e) => setSelectedBindApp(e.target.value as AppId | '')}
                        className="flex-1 min-w-[200px] rounded-[3px] border border-[#7f9db9] bg-white px-2.5 py-1.5 text-[12px]"
                      >
                        <option value="">Choisir une application intégrée...</option>
                        {VM_APP_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedBindApp}
                        onClick={handleBindAndOpen}
                        className="xp-classic-btn inline-flex items-center gap-1.5 px-4 py-1.5 font-bold text-[#1d4ed8] disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Ouvrir & Associer</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-[#e5e7eb] pt-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenApp('terminal')}
                      className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1 text-[11.5px]"
                    >
                      <TerminalSquare className="h-3.5 w-3.5" />
                      <span>Ouvrir le Terminal DOS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('inspect')}
                      className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1 text-[11.5px]"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Voir l’analyse technique PE</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Live Console Output (Auto-shown for .BAT or Sandbox trace) */}
              {sandboxOutput && (
                <div className="rounded border border-[#334155] bg-[#050a14] p-3 font-[var(--font-dos)] text-[11px] leading-relaxed text-[#4ade80]">
                  <div className="mb-1.5 flex items-center gap-1.5 border-b border-white/10 pb-1 text-[#93c5fd]">
                    <TerminalSquare className="h-3.5 w-3.5" />
                    <span>Console isolée — {meta.originalName}</span>
                  </div>
                  {sandboxOutput.map((l, i) => (
                    <div key={i}>{l}</div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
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
                    <div className="mb-1 font-semibold text-[#374151]">
                      Chaînes ASCII extraites du binaire ({meta.stringsPreview.length})
                    </div>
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

              <div>
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-[#374151]">
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>{isBatchFile ? 'Contenu du script Batch' : 'Aperçu hexadécimal (128 premiers octets)'}</span>
                </div>
                <pre className="xp-scroll max-h-48 overflow-auto rounded border border-[#334155] bg-[#0f172a] p-2.5 font-[var(--font-dos)] text-[10.5px] leading-relaxed text-[#7dd3fc]">
                  {rawContent && isBatchFile ? rawContent : meta.hexPreview}
                </pre>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-[4px] border border-dashed border-[#9ca3af] bg-white/70 p-6 text-center text-[#4b5563]">
          <XpIcon name="exeRunner" size={44} />
          <p className="text-[13px] font-semibold">Aucun exécutable chargé</p>
          <p className="max-w-sm text-[11.5px]">
            Importez un fichier <strong>.exe</strong> ou <strong>.bat</strong> depuis votre PC pour l’installer dans la machine virtuelle, ou ouvrez <span className="font-mono font-bold">Diagnostic_XP.bat</span> dans Mes documents !
          </p>
        </div>
      )}
    </div>
  );
}
