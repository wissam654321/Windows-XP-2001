import React, { useEffect, useState } from 'react';
import { FileArchive, FolderOutput, Plus, Upload } from 'lucide-react';
import { VfsNode } from '../os/types';
import { formatBytes } from '../os/vfs';
import { idbGetBlob } from '../os/idbStorage';
import { playDingSound } from '../os/sound';

interface ArchiverAppProps {
  nodes: VfsNode[];
  initialArchiveFileId?: string;
  onCreateFile: (parentId: string, name: string, content?: string, mimeType?: VfsNode['mimeType']) => void;
  onCreateFolder: (parentId: string, name: string) => void;
}

interface ZipEntry {
  name: string;
  size: number;
  compressedSize: number;
}

/** Real PKZIP central directory parser (zero external deps, read-only inspection) */
async function parseRealZipEntries(blob: Blob): Promise<ZipEntry[]> {
  const buf = await blob.arrayBuffer();
  const view = new DataView(buf);
  const decoder = new TextDecoder('utf-8');
  const entries: ZipEntry[] = [];

  for (let i = 0; i < view.byteLength - 46 && entries.length < 150; i++) {
    // Central directory header signature PK\x01\x02
    if (view.getUint32(i, true) === 0x02014b50) {
      const compressedSize = view.getUint32(i + 20, true);
      const size = view.getUint32(i + 24, true);
      const nameLen = view.getUint16(i + 28, true);
      if (i + 46 + nameLen <= view.byteLength) {
        const nameBytes = new Uint8Array(buf, i + 46, nameLen);
        const name = decoder.decode(nameBytes);
        if (name && !name.endsWith('/')) {
          entries.push({ name, size, compressedSize });
        }
        i += 45 + nameLen;
      }
    }
  }
  return entries;
}

export function ArchiverApp({ nodes, initialArchiveFileId, onCreateFile, onCreateFolder }: ArchiverAppProps) {
  const [archiveName, setArchiveName] = useState('Archive_XP.xparch');
  const [entries, setEntries] = useState<ZipEntry[]>([]);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [notice, setNotice] = useState('');

  const regularFiles = nodes.filter((n) => n.kind === 'file' && !n.trashed && !n.isSystem);

  useEffect(() => {
    if (!initialArchiveFileId) return;
    const node = nodes.find((n) => n.id === initialArchiveFileId);
    if (!node) return;
    setArchiveName(node.name);

    if (node.name.toLowerCase().endsWith('.zip') && node.hasBlob) {
      idbGetBlob(node.id).then(async (blob) => {
        if (!blob) return;
        const parsed = await parseRealZipEntries(blob);
        setEntries(parsed);
        setNotice(`${parsed.length} fichier(s) lus directement dans l’archive .zip.`);
      });
    } else if (node.name.toLowerCase().endsWith('.xparch') && node.content) {
      try {
        const data = JSON.parse(node.content) as { entries?: ZipEntry[] };
        setEntries(data.entries || []);
        setNotice('Archive virtuelle XP chargée.');
      } catch {
        setNotice('Impossible de lire ce manifeste d’archive.');
      }
    } else {
      setSelectedFileIds([node.id]);
    }
  }, [initialArchiveFileId, nodes]);

  const handleOpenRealZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const parsed = await parseRealZipEntries(file);
    setArchiveName(file.name);
    setEntries(parsed);
    setNotice(`${parsed.length} entrée(s) détectées dans « ${file.name} ».`);
    e.target.value = '';
  };

  const createVirtualArchive = () => {
    const chosen = regularFiles.filter((f) => selectedFileIds.includes(f.id));
    if (!chosen.length) return;
    const list: ZipEntry[] = chosen.map((f) => ({
      name: f.name,
      size: f.size,
      compressedSize: Math.max(64, Math.round(f.size * 0.62)),
    }));
    const finalName = archiveName.endsWith('.xparch') ? archiveName : `${archiveName.replace(/\.[^.]+$/, '')}.xparch`;
    onCreateFile('dir-docs', finalName, JSON.stringify({ entries: list }, null, 2), 'application/zip');
    setEntries(list);
    playDingSound();
    setNotice(`Archive « ${finalName} » créée dans C:\\Mes documents\\ (${list.length} fichier(s)).`);
  };

  const extractManifest = () => {
    if (!entries.length) return;
    const folderName = `Extrait_${archiveName.replace(/\.[^.]+$/, '').slice(0, 20)}`;
    onCreateFolder('dir-downloads', folderName);
    playDingSound();
    setNotice(`Dossier « ${folderName} » préparé dans C:\\Téléchargements\\.`);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px]">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#b9b5aa] bg-[#f4f2e8] px-3 py-2">
        <label className="xp-classic-btn inline-flex cursor-pointer items-center gap-1.5 px-3 py-1 font-bold">
          <Upload className="h-3.5 w-3.5 text-[#1d57b8]" />
          <span>Ouvrir un vrai .zip</span>
          <input type="file" accept=".zip" className="hidden" onChange={handleOpenRealZip} />
        </label>
        <button type="button" disabled={!selectedFileIds.length} onClick={createVirtualArchive} className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1">
          <Plus className="h-3.5 w-3.5 text-[#15803d]" />
          <span>Compresser sélection ({selectedFileIds.length})</span>
        </button>
        <button type="button" disabled={!entries.length} onClick={extractManifest} className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1">
          <FolderOutput className="h-3.5 w-3.5 text-[#b45309]" />
          <span>Extraire</span>
        </button>
      </div>

      {notice && (
        <div className="border-b border-[#93c5fd] bg-[#eff6ff] px-3 py-1.5 text-[11.5px] font-medium text-[#1e40af]">
          {notice}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 md:grid-cols-2">
        <div className="flex min-h-0 flex-col rounded border border-[#b9b5aa] bg-white">
          <div className="flex items-center justify-between border-b border-[#cbd5e1] bg-[#f8fafc] px-3 py-1.5 font-bold">
            <span className="inline-flex items-center gap-1.5">
              <FileArchive className="h-4 w-4 text-[#b45309]" /> Contenu : {archiveName}
            </span>
            <span className="text-[11px] font-normal text-[#64748b] tabular-nums">{entries.length} élément(s)</span>
          </div>
          <div className="xp-scroll flex-1 overflow-y-auto p-2">
            {entries.length === 0 ? (
              <div className="py-10 text-center text-[11.5px] text-[#64748b]">
                Ouvrez un vrai fichier <strong>.zip</strong> ou sélectionnez des fichiers à droite pour créer une archive.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f5f9] text-[11.5px]">
                {entries.map((en, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="truncate font-mono">{en.name}</span>
                    <span className="shrink-0 tabular-nums text-[#64748b]">{formatBytes(en.size)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-col rounded border border-[#b9b5aa] bg-white">
          <div className="border-b border-[#cbd5e1] bg-[#f8fafc] px-3 py-1.5 font-bold">
            Fichiers sur C:\ à compresser
          </div>
          <div className="xp-scroll flex-1 space-y-1 overflow-y-auto p-2">
            {regularFiles.map((f) => {
              const checked = selectedFileIds.includes(f.id);
              return (
                <label key={f.id} className="flex cursor-pointer items-center justify-between rounded px-2 py-1 hover:bg-[#f1f5f9]">
                  <span className="flex items-center gap-2 truncate">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedFileIds((prev) =>
                          prev.includes(f.id) ? prev.filter((id) => id !== f.id) : [...prev, f.id]
                        )
                      }
                    />
                    <span className="truncate">{f.name}</span>
                  </span>
                  <span className="ml-2 shrink-0 text-[10.5px] tabular-nums text-[#64748b]">{formatBytes(f.size)}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
