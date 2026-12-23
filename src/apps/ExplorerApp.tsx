import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FolderPlus,
  FilePlus,
  Trash2,
  RotateCcw,
  Upload,
  Edit3,
  Download,
  FolderUp,
  Scissors,
  Copy,
  ClipboardPaste,
  Eye,
  EyeOff,
  FileArchive,
} from 'lucide-react';
import { AppId, VfsNode, WindowState } from '../os/types';
import { formatBytes, getChildren, getNodePath } from '../os/vfs';
import { idbGetBlob } from '../os/idbStorage';
import { XpIcon } from '../components/XpIcons';

interface ExplorerAppProps {
  nodes: VfsNode[];
  initialPath?: string;
  mode?: 'explorer' | 'recycle';
  showHiddenFiles?: boolean;
  onToggleHiddenFiles?: () => void;
  onCreateFolder: (parentId: string, name: string) => void;
  onCreateFile: (parentId: string, name: string, content?: string, mimeType?: VfsNode['mimeType']) => void;
  onImportRealFiles: (parentId: string, files: FileList | File[]) => Promise<void>;
  onMoveNode: (nodeId: string, targetFolderId: string) => void;
  onCopyNode: (nodeId: string, targetFolderId: string) => void;
  onRenameNode: (id: string, newName: string) => void;
  onTrashNode: (id: string) => void;
  onRestoreNode: (id: string) => void;
  onDeleteForever: (id: string) => void;
  onEmptyTrash: () => void;
  onOpenApp: (appId: AppId, payload?: WindowState['payload']) => void;
}

const VFS_DRAG_MIME = 'application/x-xp-vfs-node';

export function ExplorerApp({
  nodes,
  initialPath = 'root-c',
  mode = 'explorer',
  showHiddenFiles = false,
  onToggleHiddenFiles,
  onCreateFolder,
  onCreateFile,
  onImportRealFiles,
  onMoveNode,
  onCopyNode,
  onRenameNode,
  onTrashNode,
  onRestoreNode,
  onDeleteForever,
  onEmptyTrash,
  onOpenApp,
}: ExplorerAppProps) {
  const [history, setHistory] = useState<string[]>([initialPath]);
  const [histIdx, setHistIdx] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [creating, setCreating] = useState<'folder' | 'file' | null>(null);
  const [newName, setNewName] = useState('');
  const [dragOverHost, setDragOverHost] = useState(false);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<{ mode: 'cut' | 'copy'; nodeId: string } | null>(null);
  const [itemMenu, setItemMenu] = useState<{ x: number; y: number; node: VfsNode } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const isTrash = mode === 'recycle';
  const currentId = history[histIdx] || 'root-c';
  const currentFolder = nodes.find((n) => n.id === currentId);
  const currentPathStr = isTrash ? 'Corbeille' : getNodePath(nodes, currentId);

  const items = isTrash
    ? nodes.filter((n) => n.trashed)
    : getChildren(nodes, currentId, showHiddenFiles);

  const selectedNode = nodes.find((n) => n.id === selectedId) || null;

  useEffect(() => {
    const closeMenu = () => setItemMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  const navigate = (folderId: string) => {
    setSelectedId(null);
    setRenamingId(null);
    setItemMenu(null);
    const next = [...history.slice(0, histIdx + 1), folderId];
    setHistory(next);
    setHistIdx(next.length - 1);
  };

  const goBack = () => {
    if (histIdx > 0) {
      setHistIdx(histIdx - 1);
      setSelectedId(null);
    }
  };

  const goForward = () => {
    if (histIdx < history.length - 1) {
      setHistIdx(histIdx + 1);
      setSelectedId(null);
    }
  };

  const goUp = () => {
    if (currentFolder?.parentId) {
      navigate(currentFolder.parentId);
    }
  };

  const openNode = (node: VfsNode) => {
    if (isTrash) return;
    const lower = node.name.toLowerCase();
    if (node.kind === 'folder') {
      navigate(node.id);
    } else if (node.customAppId) {
      onOpenApp('customApp', { customAppId: node.customAppId, customTitle: node.exeMeta?.matchedLabel || node.name.replace(/\.exe$/i, '') });
    } else if (node.kind === 'shortcut' && node.shortcutTarget) {
      onOpenApp(node.shortcutTarget.appId, node.shortcutTarget.payload);
    } else if (node.mimeType === 'application/x-xp-setup') {
      onOpenApp('installer', { setupPkgId: node.setupPkgId });
    } else if (node.mimeType === 'application/x-msdownload' || /\.(exe|bat|cmd|msi|com)$/i.test(lower)) {
      const isBatch = /\.(bat|cmd)$/i.test(lower);
      if (!isBatch && node.exeMeta?.matchedAppId) {
        const cleanTitle = node.exeMeta.matchedLabel || node.name.replace(/\.(exe|msi|com)$/i, '');
        onOpenApp(node.exeMeta.matchedAppId, {
          ...(node.exeMeta.matchedPayload || {}),
          customTitle: cleanTitle,
        });
      } else {
        onOpenApp('exeRunner', { exeFileId: node.id });
      }
    } else if (node.mimeType === 'application/zip' || lower.endsWith('.zip') || lower.endsWith('.xparch')) {
      onOpenApp('archiver', { archiveFileId: node.id });
    } else if (node.mimeType === 'audio/mpeg' || node.mimeType === 'video/mp4' || /\.(mp3|wav|ogg|m4a|mp4|webm)$/i.test(lower)) {
      onOpenApp('media', { mediaFileId: node.id });
    } else if (node.mimeType === 'text/html' || /\.(html|htm)$/i.test(lower)) {
      onOpenApp('browser', { localFileId: node.id });
    } else if (lower.endsWith('.py')) {
      onOpenApp('python', { pyFileId: node.id });
    } else if (node.mimeType === 'image/jpeg' || node.mimeType === 'image/png') {
      onOpenApp('viewer', { fileId: node.id });
    } else {
      onOpenApp('notepad', { fileId: node.id });
    }
  };

  const getIconForNode = (node: VfsNode) => {
    const lower = node.name.toLowerCase();
    if (node.kind === 'folder') return 'folder' as const;
    if (node.kind === 'shortcut' && node.shortcutTarget) return node.shortcutTarget.appId;
    if (node.mimeType === 'application/x-xp-setup') return 'setup' as const;
    if (node.mimeType === 'application/x-msdownload' || /\.(exe|bat|cmd|msi)$/i.test(lower)) return 'exeRunner' as const;
    if (node.mimeType === 'application/zip' || lower.endsWith('.zip') || lower.endsWith('.xparch')) return 'archiver' as const;
    if (node.mimeType === 'audio/mpeg' || node.mimeType === 'video/mp4' || /\.(mp3|wav|ogg|mp4|webm)$/i.test(lower)) return 'media' as const;
    if (node.mimeType === 'text/html' || /\.(html|htm)$/i.test(lower)) return 'html' as const;
    if (lower.endsWith('.py')) return 'python' as const;
    if (node.mimeType === 'image/jpeg' || node.mimeType === 'image/png') return 'image' as const;
    return 'text' as const;
  };

  const handleConfirmCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    if (creating === 'folder') {
      onCreateFolder(currentId, clean);
    } else if (creating === 'file') {
      onCreateFile(
        currentId,
        clean.includes('.') ? clean : `${clean}.txt`,
        '',
        'text/plain'
      );
    }
    setCreating(null);
    setNewName('');
  };

  const handlePaste = () => {
    if (!clipboard || isTrash) return;
    if (clipboard.mode === 'cut') {
      onMoveNode(clipboard.nodeId, currentId);
      setClipboard(null);
    } else {
      onCopyNode(clipboard.nodeId, currentId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (renamingId || creating || isTrash) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x' && selectedNode && !selectedNode.isSystem) {
      e.preventDefault();
      setClipboard({ mode: 'cut', nodeId: selectedNode.id });
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedNode) {
      e.preventDefault();
      setClipboard({ mode: 'copy', nodeId: selectedNode.id });
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboard) {
      e.preventDefault();
      handlePaste();
    } else if (e.key === 'F2' && selectedNode && !selectedNode.isSystem) {
      e.preventDefault();
      setRenamingId(selectedNode.id);
      setRenameValue(selectedNode.name);
    } else if (e.key === 'Delete' && selectedNode && !selectedNode.isSystem) {
      onTrashNode(selectedNode.id);
      setSelectedId(null);
    }
  };

  const getFileTypeLabel = (node: VfsNode): string => {
    if (node.kind === 'folder') return 'Dossier de fichiers';
    if (node.kind === 'shortcut') return 'Raccourci XP';
    const dot = node.name.lastIndexOf('.');
    const ext = dot > 0 ? node.name.slice(dot + 1).toLowerCase() : '';
    const map: Record<string, string> = {
      html: 'Page HTML (.html)',
      htm: 'Page HTML (.htm)',
      py: 'Script Python (.py)',
      bat: 'Script Batch (.bat)',
      cmd: 'Script Windows (.cmd)',
      exe: 'Application (.exe)',
      msi: 'Installateur (.msi)',
      txt: 'Document texte (.txt)',
      js: 'Script JavaScript (.js)',
      css: 'Feuille de style (.css)',
      json: 'Données JSON (.json)',
      zip: 'Archive ZIP (.zip)',
      mp3: 'Audio MP3 (.mp3)',
      wav: 'Audio WAV (.wav)',
      mp4: 'Vidéo MP4 (.mp4)',
      png: 'Image PNG (.png)',
      jpg: 'Image JPEG (.jpg)',
      jpeg: 'Image JPEG (.jpeg)',
    };
    return map[ext] || (ext ? `Fichier .${ext.toUpperCase()}` : 'Fichier');
  };

  const handleImportHostFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    await onImportRealFiles(currentId, files);
    e.target.value = '';
  };

  const handleExportNode = async (node: VfsNode) => {
    if (node.kind !== 'file') return;
    const a = document.createElement('a');
    if (node.hasBlob) {
      const blob = await idbGetBlob(node.id);
      if (!blob) return;
      a.href = URL.createObjectURL(blob);
    } else if (node.content) {
      if (node.content.startsWith('data:image/') || node.content.startsWith('/src/')) {
        a.href = node.content;
      } else {
        const blob = new Blob([node.content], { type: 'text/plain;charset=utf-8' });
        a.href = URL.createObjectURL(blob);
      }
    } else {
      return;
    }
    a.download = node.name;
    a.click();
  };

  const startInternalDrag = (e: React.DragEvent, node: VfsNode) => {
    if (isTrash || node.isSystem) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData(VFS_DRAG_MIME, node.id);
    e.dataTransfer.effectAllowed = 'move';
    setSelectedId(node.id);
  };

  const acceptFolderDrop = (e: React.DragEvent, targetFolderId: string) => {
    if (isTrash) return;
    const hasVfs = Array.from(e.dataTransfer.types).includes(VFS_DRAG_MIME);
    if (hasVfs) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      setDropTargetId(targetFolderId);
    }
  };

  const handleFolderDrop = (e: React.DragEvent, targetFolderId: string) => {
    if (isTrash) return;
    const draggedId = e.dataTransfer.getData(VFS_DRAG_MIME);
    setDropTargetId(null);
    if (!draggedId) return;
    e.preventDefault();
    e.stopPropagation();
    if (draggedId === targetFolderId) return;
    onMoveNode(draggedId, targetFolderId);
  };

  const sidebarLocations = [
    { id: 'root-c', label: 'Disque local (C:)', icon: 'drive' as const },
    { id: 'dir-desktop', label: 'Bureau', icon: 'computer' as const },
    { id: 'dir-docs', label: 'Mes documents', icon: 'folder' as const },
    { id: 'dir-pics', label: 'Mes images', icon: 'viewer' as const },
    { id: 'dir-music', label: 'Ma musique', icon: 'media' as const },
    { id: 'dir-downloads', label: 'Téléchargements', icon: 'installer' as const },
    { id: 'dir-prog', label: 'Program Files', icon: 'folder' as const },
    { id: 'dir-win', label: 'WINDOWS', icon: 'folder' as const },
  ];

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px] focus:outline-none"
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#c5c2b8] bg-[#f4f2e8] px-2 py-1.5">
        {!isTrash && (
          <>
            <button type="button" onClick={goBack} disabled={histIdx === 0} className="xp-classic-btn flex items-center gap-1 px-2 py-1 text-[11.5px]" title="Précédent">
              <ArrowLeft className="h-3.5 w-3.5 text-[#2e8b2b]" />
            </button>
            <button type="button" onClick={goForward} disabled={histIdx >= history.length - 1} className="xp-classic-btn flex items-center px-1.5 py-1" title="Suivant">
              <ArrowRight className="h-3.5 w-3.5 text-[#2e8b2b]" />
            </button>
            <button
              type="button"
              onClick={goUp}
              disabled={!currentFolder?.parentId}
              onDragOver={(e) => {
                if (currentFolder?.parentId) acceptFolderDrop(e, currentFolder.parentId);
              }}
              onDragLeave={() => setDropTargetId(null)}
              onDrop={(e) => {
                if (currentFolder?.parentId) handleFolderDrop(e, currentFolder.parentId);
              }}
              className={`xp-classic-btn flex items-center gap-1 px-2 py-1 text-[11.5px] ${
                currentFolder?.parentId && dropTargetId === currentFolder.parentId ? 'ring-2 ring-[#2563eb]' : ''
              }`}
              title="Dossier parent (déposez un élément ici pour le remonter)"
            >
              <ArrowUp className="h-3.5 w-3.5 text-[#d98a1f]" />
            </button>
            <div className="mx-0.5 h-5 w-px bg-[#c9c6bc]" />
            <button
              type="button"
              onClick={() => {
                setCreating('folder');
                setNewName('Nouveau dossier');
              }}
              className="xp-classic-btn flex items-center gap-1 px-2 py-1 text-[11.5px]"
            >
              <FolderPlus className="h-3.5 w-3.5 text-[#c78b1e]" />
              <span className="hidden sm:inline">Dossier</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCreating('file');
                setNewName('Note.txt');
              }}
              className="xp-classic-btn flex items-center gap-1 px-2 py-1 text-[11.5px]"
            >
              <FilePlus className="h-3.5 w-3.5 text-[#2b6cd4]" />
              <span className="hidden sm:inline">Fichier</span>
            </button>
            <button type="button" onClick={() => fileInputRef.current?.click()} className="xp-classic-btn flex items-center gap-1 px-2 py-1 text-[11.5px]" title="Importer des fichiers (toutes extensions)">
              <Upload className="h-3.5 w-3.5 text-[#257d3b]" />
              <span className="hidden md:inline">Importer</span>
            </button>
            <button type="button" onClick={() => folderInputRef.current?.click()} className="xp-classic-btn flex items-center gap-1 px-2 py-1 text-[11.5px]" title="Importer un dossier complet">
              <FolderUp className="h-3.5 w-3.5 text-[#1d57b8]" />
              <span className="hidden lg:inline">Dossier PC</span>
            </button>
            <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleImportHostFile} />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
              className="hidden"
              onChange={handleImportHostFile}
            />
            <div className="mx-0.5 h-5 w-px bg-[#c9c6bc]" />
            <button
              type="button"
              disabled={!selectedNode || selectedNode.isSystem}
              onClick={() => selectedNode && setClipboard({ mode: 'cut', nodeId: selectedNode.id })}
              className="xp-classic-btn p-1"
              title="Couper (Ctrl+X)"
            >
              <Scissors className="h-3.5 w-3.5 text-[#374151]" />
            </button>
            <button
              type="button"
              disabled={!selectedNode}
              onClick={() => selectedNode && setClipboard({ mode: 'copy', nodeId: selectedNode.id })}
              className="xp-classic-btn p-1"
              title="Copier (Ctrl+C)"
            >
              <Copy className="h-3.5 w-3.5 text-[#1d57b8]" />
            </button>
            <button
              type="button"
              disabled={!clipboard}
              onClick={handlePaste}
              className={`xp-classic-btn p-1 ${clipboard ? 'ring-1 ring-[#2563eb]' : ''}`}
              title="Coller ici (Ctrl+V)"
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-[#15803d]" />
            </button>
            <button
              type="button"
              onClick={() => navigate('dir-downloads')}
              className={`xp-classic-btn inline-flex items-center gap-1 px-2 py-1 text-[11px] sm:hidden ${
                currentId === 'dir-downloads' ? 'font-bold ring-1 ring-[#2563eb]' : ''
              }`}
              title="Aller à C:\Téléchargements\"
            >
              <Download className="h-3.5 w-3.5 text-[#1d57b8]" />
              <span>Téléch.</span>
            </button>
            {onToggleHiddenFiles && (
              <button
                type="button"
                onClick={onToggleHiddenFiles}
                className={`xp-classic-btn ml-auto inline-flex items-center gap-1 px-2 py-1 text-[11px] ${
                  showHiddenFiles ? 'font-bold ring-1 ring-[#2563eb]' : ''
                }`}
                title="Afficher ou masquer les fichiers cachés et système de Windows (boot.ini, hosts, system.ini...)"
              >
                {showHiddenFiles ? <Eye className="h-3.5 w-3.5 text-[#1d57b8]" /> : <EyeOff className="h-3.5 w-3.5 text-[#6b7280]" />}
                <span className="hidden md:inline">Cachés</span>
              </button>
            )}
          </>
        )}

        {isTrash && (
          <button type="button" disabled={items.length === 0} onClick={onEmptyTrash} className="xp-classic-btn flex items-center gap-1 px-2.5 py-1 text-[11.5px]">
            <Trash2 className="h-3.5 w-3.5 text-[#c9361e]" />
            <span>Vider la Corbeille</span>
          </button>
        )}

        {selectedNode && !isTrash && !selectedNode.isSystem && (
          <>
            <button
              type="button"
              onClick={() => {
                setRenamingId(selectedNode.id);
                setRenameValue(selectedNode.name);
              }}
              className="xp-classic-btn flex items-center gap-1 px-2 py-1 text-[11.5px]"
              title="Renommer"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onTrashNode(selectedNode.id);
                setSelectedId(null);
              }}
              className="xp-classic-btn flex items-center gap-1 px-2 py-1 text-[11.5px]"
              title="Mettre à la corbeille"
            >
              <Trash2 className="h-3.5 w-3.5 text-[#c9361e]" />
            </button>
          </>
        )}

        {selectedNode && selectedNode.kind === 'file' && !isTrash && (
          <button type="button" onClick={() => handleExportNode(selectedNode)} className="xp-classic-btn flex items-center gap-1 px-2 py-1 text-[11.5px]" title="Exporter hors de la VM">
            <Download className="h-3.5 w-3.5 text-[#1d57b8]" />
          </button>
        )}

        {selectedNode && isTrash && (
          <>
            <button
              type="button"
              onClick={() => {
                onRestoreNode(selectedNode.id);
                setSelectedId(null);
              }}
              className="xp-classic-btn flex items-center gap-1 px-2.5 py-1 text-[11.5px]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#2a8f27]" />
              <span>Restaurer</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteForever(selectedNode.id);
                setSelectedId(null);
              }}
              className="xp-classic-btn flex items-center gap-1 px-2.5 py-1 text-[11.5px]"
            >
              <Trash2 className="h-3.5 w-3.5 text-[#c9361e]" />
              <span>Supprimer</span>
            </button>
          </>
        )}
      </div>

      {/* Address Bar */}
      <div className="flex items-center gap-2 border-b border-[#b9b5aa] bg-[#f4f2e8] px-2 py-1">
        <span className="shrink-0 text-[11.5px] text-[#555]">Adresse</span>
        <div className="flex flex-1 items-center gap-1.5 rounded-[2px] border border-[#7f9db9] bg-white px-2 py-0.5 text-[12px]">
          <XpIcon name={isTrash ? 'recycle' : 'folder'} size={15} />
          <span className="truncate font-medium text-[#111]">{currentPathStr}</span>
        </div>
        {clipboard && (
          <span className="hidden rounded bg-[#dbeafe] px-2 py-0.5 text-[10.5px] font-semibold text-[#1e40af] sm:inline">
            {clipboard.mode === 'cut' ? 'Coupé' : 'Copié'}
          </span>
        )}
      </div>

      {/* Inline creation bar */}
      {creating && (
        <form onSubmit={handleConfirmCreate} className="flex items-center gap-2 border-b border-[#c6b984] bg-[#fff8dc] px-3 py-1.5">
          <span className="font-semibold">{creating === 'folder' ? 'Nom du dossier :' : 'Nom du fichier :'}</span>
          <input autoFocus type="text" value={newName} onChange={(e) => setNewName(e.target.value)} className="flex-1 rounded-[2px] border border-[#7f9db9] bg-white px-2 py-0.5 text-[12px]" />
          <button type="submit" className="xp-classic-btn px-3 py-0.5">Créer</button>
          <button type="button" onClick={() => setCreating(null)} className="xp-classic-btn px-2.5 py-0.5">Annuler</button>
        </form>
      )}

      {/* Main Split: Left Blue Task Pane (also drop targets!) + White Content Area */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {!isTrash && (
          <aside style={{ background: 'var(--xp-pane-top)' }} className="xp-scroll hidden w-[188px] shrink-0 flex-col gap-3 overflow-y-auto p-2.5 sm:flex">
            <div className="overflow-hidden rounded-[4px] bg-white/95 shadow-sm">
              <div style={{ background: 'var(--xp-pane-head)', color: 'var(--xp-pane-text)' }} className="px-2.5 py-1 text-[11.5px] font-bold">
                Raccourcis disque
              </div>
              <div style={{ backgroundColor: 'var(--xp-pane-card)' }} className="flex flex-col gap-0.5 p-1.5 text-[11.5px]">
                {sidebarLocations.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => navigate(loc.id)}
                    onDragOver={(e) => acceptFolderDrop(e, loc.id)}
                    onDragLeave={() => setDropTargetId(null)}
                    onDrop={(e) => handleFolderDrop(e, loc.id)}
                    className={`flex items-center gap-1.5 rounded px-1.5 py-1 text-left transition-colors hover:underline ${
                      dropTargetId === loc.id
                        ? 'bg-[#bfdbfe] font-bold text-[#0c2d5c] ring-1 ring-[#2563eb]'
                        : currentId === loc.id
                          ? 'bg-white/60 font-bold text-[#0c2d5c]'
                          : 'text-[#215dc6]'
                    }`}
                  >
                    <XpIcon name={loc.icon} size={15} />
                    <span className="truncate">{loc.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-[4px] bg-white/95 shadow-sm">
              <div style={{ background: 'var(--xp-pane-head)', color: 'var(--xp-pane-text)' }} className="px-2.5 py-1 text-[11.5px] font-bold">
                Détails
              </div>
              <div style={{ backgroundColor: 'var(--xp-pane-card)' }} className="space-y-1 p-2 text-[11px] text-[#1e3a5f]">
                {selectedNode ? (
                  <>
                    <div className="truncate font-bold">{selectedNode.name}</div>
                    <div>Type : {getFileTypeLabel(selectedNode)}</div>
                    {selectedNode.kind === 'file' && <div className="tabular-nums">Taille : {formatBytes(selectedNode.size)}</div>}
                    {selectedNode.isHidden && <div className="text-[10.5px] text-[#64748b]">Attribut : Caché / Système</div>}
                    {selectedNode.isSystem && !selectedNode.isHidden && <div className="text-[10.5px] text-[#3a5c8a]">Élément protégé VM</div>}
                  </>
                ) : (
                  <div className="space-y-1">
                    <div>{items.length} élément(s)</div>
                    <div className="text-[10.5px] opacity-80">Glissez un fichier sur un dossier ou un raccourci à gauche pour le déplacer.</div>
                  </div>
                )}
              </div>
            </div>
          </aside>
        )}

        {/* File Grid with both internal drag-move and host PC import drop */}
        <div
          onClick={() => {
            setSelectedId(null);
            setItemMenu(null);
          }}
          onDragOver={(e) => {
            if (isTrash) return;
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              setDragOverHost(true);
            }
          }}
          onDragLeave={() => setDragOverHost(false)}
          onDrop={async (e) => {
            if (isTrash) return;
            setDragOverHost(false);
            setDropTargetId(null);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              e.preventDefault();
              await onImportRealFiles(currentId, e.dataTransfer.files);
            }
          }}
          className={`xp-scroll min-w-0 flex-1 overflow-y-auto p-3 transition-colors ${
            dragOverHost ? 'bg-[#e8f2ff] ring-2 ring-inset ring-[#2563eb]' : 'bg-white'
          }`}
        >
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-[#6b7280]">
              <XpIcon name={isTrash ? 'recycle' : 'folder'} size={44} />
              <p className="text-[13px] font-medium">{isTrash ? 'La Corbeille est vide.' : 'Ce dossier est vide.'}</p>
              {!isTrash && (
                <p className="max-w-xs text-[11.5px]">
                  Déposez des fichiers ici depuis votre PC ou déplacez des dossiers avec la souris.
                </p>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {items.map((node) => {
                const isSelected = node.id === selectedId;
                const isDropHere = node.kind === 'folder' && dropTargetId === node.id;
                const isCut = clipboard?.mode === 'cut' && clipboard.nodeId === node.id;
                return (
                  <div
                    key={node.id}
                    draggable={!isTrash && !node.isSystem}
                    onDragStart={(e) => startInternalDrag(e, node)}
                    onDragEnd={() => setDropTargetId(null)}
                    onDragOver={(e) => {
                      if (node.kind === 'folder') acceptFolderDrop(e, node.id);
                    }}
                    onDragLeave={() => {
                      if (dropTargetId === node.id) setDropTargetId(null);
                    }}
                    onDrop={(e) => {
                      if (node.kind === 'folder') handleFolderDrop(e, node.id);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setItemMenu(null);
                      setSelectedId(node.id);
                    }}
                    onContextMenu={(e) => {
                      if (isTrash) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedId(node.id);
                      setItemMenu({ x: Math.min(e.clientX, window.innerWidth - 190), y: Math.min(e.clientY, window.innerHeight - 210), node });
                    }}
                    onDoubleClick={() => openNode(node)}
                    className={`group flex cursor-pointer flex-col items-center gap-1 rounded-[4px] border p-2 text-center transition-colors ${
                      isCut || node.isHidden ? 'opacity-65' : ''
                    } ${
                      isDropHere
                        ? 'border-[#2563eb] bg-[#bfdbfe] ring-2 ring-[#2563eb]'
                        : isSelected
                          ? 'border-[#316ac5] bg-[#cfe0fc]'
                          : 'border-transparent hover:border-[#dbeafe] hover:bg-[#f0f6ff]'
                    }`}
                  >
                    {node.shortcutTarget?.customIconDataUrl ? (
                      <img
                        src={node.shortcutTarget.customIconDataUrl}
                        alt={node.name}
                        className="h-10 w-10 rounded-[4px] object-contain"
                      />
                    ) : (
                      <XpIcon name={node.customAppId ? 'customApp' : getIconForNode(node)} size={40} />
                    )}
                    {renamingId === node.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const trimmed = renameValue.trim();
                          if (trimmed && trimmed !== node.name) onRenameNode(node.id, trimmed);
                          setRenamingId(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full"
                      >
                        <input
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setRenamingId(null);
                            }
                          }}
                          onBlur={() => {
                            const trimmed = renameValue.trim();
                            if (trimmed && trimmed !== node.name) onRenameNode(node.id, trimmed);
                            setRenamingId(null);
                          }}
                          className="w-full rounded-[2px] border border-[#0054e3] bg-white px-1 py-0.5 text-center text-[11px]"
                        />
                      </form>
                    ) : (
                      <span className="line-clamp-2 w-full break-words text-[11.5px] leading-tight text-[#111827]">{node.name}</span>
                    )}
                    {node.kind === 'file' && (
                      <span className="text-[10px] text-[#6b7280] tabular-nums">{formatBytes(node.size)}</span>
                    )}
                    {node.kind === 'folder' && node.id === 'dir-downloads' && (
                      <span className="text-[10px] font-semibold text-[#1d57b8] tabular-nums">
                        {getChildren(nodes, 'dir-downloads', false).length} fichier(s)
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Item Context Menu */}
      {itemMenu && (
        <div
          style={{ left: itemMenu.x, top: itemMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[9400] w-[185px] rounded-[3px] border border-[#9ea1a8] bg-white py-1 text-[12px] text-[#1f2937] shadow-xl"
        >
          <button type="button" onClick={() => { openNode(itemMenu.node); setItemMenu(null); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-bold hover:bg-[#316ac5] hover:text-white">
            Ouvrir
          </button>
          <div className="my-1 h-px bg-[#e5e7eb]" />
          {!itemMenu.node.isSystem && (
            <button type="button" onClick={() => { setClipboard({ mode: 'cut', nodeId: itemMenu.node.id }); setItemMenu(null); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white">
              <Scissors className="h-3.5 w-3.5" /> Couper
            </button>
          )}
          <button type="button" onClick={() => { setClipboard({ mode: 'copy', nodeId: itemMenu.node.id }); setItemMenu(null); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white">
            <Copy className="h-3.5 w-3.5" /> Copier
          </button>
          <button type="button" onClick={() => { onOpenApp('archiver', { archiveFileId: itemMenu.node.id }); setItemMenu(null); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white">
            <FileArchive className="h-3.5 w-3.5" /> Ouvrir avec WinZip XP
          </button>
          {itemMenu.node.kind === 'file' && (
            <button type="button" onClick={() => { handleExportNode(itemMenu.node); setItemMenu(null); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white">
              <Download className="h-3.5 w-3.5" /> Exporter hors VM
            </button>
          )}
          {!itemMenu.node.isSystem && (
            <>
              <div className="my-1 h-px bg-[#e5e7eb]" />
              <button type="button" onClick={() => { setRenamingId(itemMenu.node.id); setRenameValue(itemMenu.node.name); setItemMenu(null); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#316ac5] hover:text-white">
                <Edit3 className="h-3.5 w-3.5" /> Renommer
              </button>
              <button type="button" onClick={() => { onTrashNode(itemMenu.node.id); setSelectedId(null); setItemMenu(null); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#991b1b] hover:bg-[#316ac5] hover:text-white">
                <Trash2 className="h-3.5 w-3.5" /> Supprimer
              </button>
            </>
          )}
        </div>
      )}

      {/* Status Footer */}
      <div className="flex items-center justify-between border-t border-[#c5c2b8] bg-[#ece9d8] px-3 py-1 text-[11px] text-[#4b5563]">
        <span className="tabular-nums">{items.length} objet(s){showHiddenFiles ? ' (cachés inclus)' : ''}</span>
        <span className="truncate">
          {isTrash ? 'Corbeille isolée' : 'Glisser-déposer interne actif · Ctrl+X / C / V'}
        </span>
      </div>
    </div>
  );
}
