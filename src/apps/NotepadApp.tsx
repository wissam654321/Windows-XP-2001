import React, { useState } from 'react';
import { Save, FilePlus, WrapText } from 'lucide-react';
import { VfsNode } from '../os/types';

interface NotepadAppProps {
  nodes: VfsNode[];
  fileId?: string;
  onSaveFile: (fileId: string | null, name: string, content: string) => string;
}

export function NotepadApp({ nodes, fileId, onSaveFile }: NotepadAppProps) {
  const initialFile = fileId ? nodes.find((n) => n.id === fileId) : null;
  const [currentId, setCurrentId] = useState<string | null>(initialFile?.id || null);
  const [fileName, setFileName] = useState(initialFile?.name || 'Sans_titre.txt');
  const [text, setText] = useState(initialFile?.content || '');
  const [wordWrap, setWordWrap] = useState(true);
  const [savedNotice, setSavedNotice] = useState('');

  const handleSave = () => {
    const cleanName = fileName.trim() || 'Sans_titre.txt';
    const nextId = onSaveFile(currentId, cleanName, text);
    setCurrentId(nextId);
    setSavedNotice('Enregistré dans Mes documents');
    window.setTimeout(() => setSavedNotice(''), 2000);
  };

  const handleNew = () => {
    setCurrentId(null);
    setFileName('Sans_titre.txt');
    setText('');
  };

  const lines = text.split('\n').length;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px]">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#c5c2b8] bg-[#f4f2e8] px-2 py-1">
        <button
          type="button"
          onClick={handleNew}
          className="xp-classic-btn inline-flex items-center gap-1 px-2 py-1"
        >
          <FilePlus className="h-3.5 w-3.5" />
          <span>Nouveau</span>
        </button>
        <input
          type="text"
          value={fileName}
          onChange={(e) => setFileName(e.target.value)}
          className="w-36 rounded-[2px] border border-[#7f9db9] bg-white px-2 py-0.5 text-[12px] sm:w-48"
          aria-label="Nom du fichier"
        />
        <button
          type="button"
          onClick={handleSave}
          className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1 font-medium"
        >
          <Save className="h-3.5 w-3.5 text-[#1d57b8]" />
          <span>Enregistrer</span>
        </button>
        <button
          type="button"
          onClick={() => setWordWrap((v) => !v)}
          className={`xp-classic-btn inline-flex items-center gap-1 px-2 py-1 ${
            wordWrap ? 'ring-1 ring-[#0054e3]' : ''
          }`}
          title="Retour à la ligne automatique"
        >
          <WrapText className="h-3.5 w-3.5" />
        </button>
        {savedNotice && <span className="text-[11px] font-medium text-[#238f1a]">{savedNotice}</span>}
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        wrap={wordWrap ? 'soft' : 'off'}
        spellCheck={false}
        placeholder="Écrivez vos notes ici. Tout reste sauvegardé dans le disque virtuel C:\..."
        className="xp-scroll min-h-0 flex-1 resize-none border-0 bg-white p-3 font-[var(--font-dos)] text-[13px] leading-relaxed text-[#111] focus:outline-none"
      />

      <div className="flex items-center justify-between border-t border-[#c5c2b8] bg-[#ece9d8] px-3 py-1 text-[11px] text-[#4b5563]">
        <span className="tabular-nums">
          {lines} ligne(s) · {text.length} caractère(s)
        </span>
        <span>{currentId ? 'Sauvegardé dans C:\\' : 'Nouveau document'}</span>
      </div>
    </div>
  );
}
