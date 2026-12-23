import React, { useState } from 'react';
import { Folder, FolderOpen, Plus, Trash2, Save } from 'lucide-react';
import { RegistryValue } from '../os/types';

interface RegeditAppProps {
  registry: Record<string, RegistryValue[]>;
  onUpdateRegistry: (next: Record<string, RegistryValue[]>) => void;
  onLogEvent?: (source: string, level: 'info' | 'warning' | 'error', message: string) => void;
}

export function RegeditApp({ registry, onUpdateRegistry, onLogEvent }: RegeditAppProps) {
  const keys = Object.keys(registry).sort();
  const [selectedKey, setSelectedKey] = useState(keys[0] || '');
  const [editingName, setEditingName] = useState<string | null>(null);
  const [editData, setEditData] = useState('');
  const [newValName, setNewValName] = useState('');
  const [newValData, setNewValData] = useState('');
  const [newValType, setNewValType] = useState<'REG_SZ' | 'REG_DWORD'>('REG_SZ');

  const values = registry[selectedKey] || [];

  const saveEdit = (valName: string) => {
    const nextList = values.map((v) => (v.name === valName ? { ...v, data: editData } : v));
    onUpdateRegistry({ ...registry, [selectedKey]: nextList });
    onLogEvent?.('Regedit', 'info', `Valeur modifiée : ${selectedKey}\\${valName} = ${editData}`);
    setEditingName(null);
  };

  const addValue = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newValName.trim();
    if (!clean || !selectedKey) return;
    if (values.some((v) => v.name.toLowerCase() === clean.toLowerCase())) return;
    const nextList: RegistryValue[] = [...values, { name: clean, type: newValType, data: newValData }];
    onUpdateRegistry({ ...registry, [selectedKey]: nextList });
    onLogEvent?.('Regedit', 'info', `Nouvelle valeur créée : ${selectedKey}\\${clean}`);
    setNewValName('');
    setNewValData('');
  };

  const deleteValue = (name: string) => {
    const nextList = values.filter((v) => v.name !== name);
    onUpdateRegistry({ ...registry, [selectedKey]: nextList });
    onLogEvent?.('Regedit', 'warning', `Valeur supprimée : ${selectedKey}\\${name}`);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px]">
      <div className="flex items-center justify-between border-b border-[#b9b5aa] bg-[#f4f2e8] px-3 py-1.5 text-[11.5px]">
        <span className="truncate font-mono font-semibold text-[#1e3a8a]">
          Poste de travail\{selectedKey}
        </span>
        <span className="hidden text-[#64748b] sm:inline">Registre virtuel isolé</span>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Key Tree */}
        <aside className="xp-scroll w-[235px] shrink-0 overflow-y-auto border-r border-[#b9b5aa] bg-white p-2">
          <div className="space-y-0.5">
            {keys.map((k) => {
              const short = k.split('\\').slice(-2).join('\\');
              const isAct = k === selectedKey;
              return (
                <button
                  key={k}
                  type="button"
                  title={k}
                  onClick={() => {
                    setSelectedKey(k);
                    setEditingName(null);
                  }}
                  className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[11.5px] ${
                    isAct ? 'bg-[#316ac5] font-bold text-white' : 'text-[#1f2937] hover:bg-[#e8f0fe]'
                  }`}
                >
                  {isAct ? <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#fde047]" /> : <Folder className="h-3.5 w-3.5 shrink-0 text-[#d99b26]" />}
                  <span className="truncate">{short}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right Values Table */}
        <div className="flex min-w-0 flex-1 flex-col bg-white">
          <div className="xp-scroll min-h-0 flex-1 overflow-auto">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead className="sticky top-0 bg-[#ece9d8] text-[11.5px] text-[#374151]">
                <tr className="border-b border-[#b9b5aa]">
                  <th className="px-3 py-1.5 font-semibold">Nom</th>
                  <th className="px-3 py-1.5 font-semibold">Type</th>
                  <th className="px-3 py-1.5 font-semibold">Données</th>
                  <th className="px-2 py-1.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f5f9]">
                {values.map((v) => (
                  <tr key={v.name} className="hover:bg-[#f8fafc]">
                    <td className="px-3 py-1.5 font-mono font-semibold text-[#111827]">{v.name}</td>
                    <td className="px-3 py-1.5 font-mono text-[11px] text-[#1d4ed8]">{v.type}</td>
                    <td className="px-3 py-1.5 font-mono text-[11.5px] text-[#334155]">
                      {editingName === v.name ? (
                        <div className="flex items-center gap-1">
                          <input
                            autoFocus
                            value={editData}
                            onChange={(e) => setEditData(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEdit(v.name);
                              if (e.key === 'Escape') setEditingName(null);
                            }}
                            className="w-full rounded border border-[#2563eb] px-1.5 py-0.5 text-[11.5px]"
                          />
                          <button type="button" onClick={() => saveEdit(v.name)} className="xp-classic-btn p-1">
                            <Save className="h-3 w-3 text-[#15803d]" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingName(v.name);
                            setEditData(v.data);
                          }}
                          title="Cliquer pour modifier"
                          className="text-left break-all hover:underline"
                        >
                          {v.data}
                        </button>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <button type="button" onClick={() => deleteValue(v.name)} className="rounded p-1 text-[#991b1b] hover:bg-[#fee2e2]" title="Supprimer">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form onSubmit={addValue} className="flex flex-wrap items-center gap-1.5 border-t border-[#c5c2b8] bg-[#f4f2e8] p-2 text-[11.5px]">
            <input
              type="text"
              placeholder="Nom"
              value={newValName}
              onChange={(e) => setNewValName(e.target.value)}
              className="w-28 rounded border border-[#7f9db9] bg-white px-2 py-1"
            />
            <select value={newValType} onChange={(e) => setNewValType(e.target.value as 'REG_SZ' | 'REG_DWORD')} className="rounded border border-[#7f9db9] bg-white px-1.5 py-1">
              <option value="REG_SZ">REG_SZ</option>
              <option value="REG_DWORD">REG_DWORD</option>
            </select>
            <input
              type="text"
              placeholder="Valeur"
              value={newValData}
              onChange={(e) => setNewValData(e.target.value)}
              className="min-w-[100px] flex-1 rounded border border-[#7f9db9] bg-white px-2 py-1"
            />
            <button type="submit" className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1 font-bold">
              <Plus className="h-3.5 w-3.5" /> Ajouter
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
