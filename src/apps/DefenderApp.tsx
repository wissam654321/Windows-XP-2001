import React, { useState } from 'react';
import {
  ShieldCheck,
  ShieldOff,
  Search,
  Trash2,
  RotateCcw,
  AlertTriangle,
  FlaskConical,
  CheckCircle2,
  Flame,
  RefreshCw,
  FolderSearch,
  Plus,
} from 'lucide-react';
import { FirewallRule, OsSettings, VfsNode } from '../os/types';
import { formatBytes } from '../os/vfs';
import { playDefenderAlert, playDingSound } from '../os/sound';

interface DefenderAppProps {
  nodes: VfsNode[];
  settings: OsSettings;
  onUpdateSettings: (patch: Partial<OsSettings>) => void;
  onQuarantineNode: (id: string, threatName: string) => void;
  onRestoreQuarantine: (id: string) => void;
  onDeleteForever: (id: string) => void;
  onCreateTestEicar: () => void;
  onLogEvent?: (source: string, level: 'info' | 'warning' | 'error', message: string) => void;
}

const EICAR_SIGNATURE = 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE';

function inspectNodeThreat(
  node: VfsNode,
  heuristicLevel: 'normal' | 'high',
  exclusions: string[]
): string | null {
  if (node.kind !== 'file' || node.isSystem || node.quarantined || node.trashed) return null;
  const lowerName = node.name.toLowerCase();
  if (exclusions.some((ex) => ex && lowerName.includes(ex.toLowerCase()))) return null;

  const content = (node.content || '').toUpperCase();
  if (content.includes(EICAR_SIGNATURE) || lowerName.includes('eicar')) {
    return 'Test:EICAR-Antivirus-Test (inoffensif)';
  }
  if (/\.(pdf|jpg|png|txt|doc|mp3|zip)\.(exe|bat|scr|vbs|cmd|com)$/i.test(lowerName)) {
    return 'Heuristique:DoubleExtension.Suspect';
  }
  if (lowerName === 'autorun.inf') {
    return 'Heuristique:Autorun.Potentiel';
  }
  if (
    node.mimeType === 'text/plain' &&
    /(powershell\s+-enc|wscript\.shell|eval\s*\(\s*atob|fromcharcode|reg\s+delete\s+hklm)/i.test(
      node.content || ''
    )
  ) {
    return 'Heuristique:Script.Obscurci';
  }
  if (heuristicLevel === 'high') {
    if (node.exeMeta?.entropy && node.exeMeta.entropy > 7.4 && !node.exeMeta.matchedAppId) {
      return `Heuristique:HauteEntropie (${node.exeMeta.entropy})`;
    }
    if (
      node.mimeType === 'application/x-msdownload' &&
      node.exeMeta?.hasMzHeader &&
      !node.exeMeta?.matchedAppId
    ) {
      return 'AV:Binaire.Externe.NonSigne';
    }
  }
  return null;
}

export function DefenderApp({
  nodes,
  settings,
  onUpdateSettings,
  onQuarantineNode,
  onRestoreQuarantine,
  onDeleteForever,
  onCreateTestEicar,
  onLogEvent,
}: DefenderAppProps) {
  const [tab, setTab] = useState<'overview' | 'firewall' | 'quarantine' | 'exclusions' | 'logs'>('overview');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentFile, setCurrentFile] = useState('');
  const [customFolderId, setCustomFolderId] = useState('dir-downloads');
  const [lastResults, setLastResults] = useState<Array<{ id: string; name: string; threat: string }>>([]);
  const [newDomain, setNewDomain] = useState('');
  const [newRuleLabel, setNewRuleLabel] = useState('');
  const [newExclusion, setNewExclusion] = useState('');
  const [updatingDefs, setUpdatingDefs] = useState(false);
  const [logs, setLogs] = useState<string[]>([
    `Windows Defender XP Pro démarré (définitions v${settings.definitionsVersion}).`,
    `Pare-feu : ${settings.firewallEnabled ? 'ACTIF' : 'INACTIF'} · Anti-rançongiciel : ${settings.antiRansomwareEnabled ? 'ACTIF' : 'INACTIF'}.`,
  ]);

  const quarantined = nodes.filter((n) => n.quarantined && !n.trashed);
  const folders = nodes.filter((n) => n.kind === 'folder' && !n.trashed);

  const addLog = (msg: string, level: 'info' | 'warning' | 'error' = 'info') => {
    const time = new Date().toLocaleTimeString('fr-FR');
    setLogs((prev) => [`[${time}] ${msg}`, ...prev.slice(0, 59)]);
    onLogEvent?.('WinDefend', level, msg);
  };

  const toggleProtection = () => {
    const next = !settings.defenderEnabled;
    onUpdateSettings({ defenderEnabled: next });
    if (next) {
      playDingSound();
      addLog('Protection antivirus en temps réel ACTIVÉE.');
    } else {
      playDefenderAlert();
      addLog('Protection temps réel DÉSACTIVÉE par l’utilisateur.', 'warning');
    }
  };

  const updateDefinitions = () => {
    if (updatingDefs) return;
    setUpdatingDefs(true);
    window.setTimeout(() => {
      const parts = (settings.definitionsVersion || '1.419.812.0').split('.').map(Number);
      const nextVer = `${parts[0] || 1}.${parts[1] || 419}.${(parts[2] || 812) + 1}.0`;
      const now = new Date().toLocaleString('fr-FR');
      onUpdateSettings({ definitionsVersion: nextVer, definitionsUpdatedAt: now });
      addLog(`Définitions antivirus mises à jour vers v${nextVer}.`);
      playDingSound();
      setUpdatingDefs(false);
    }, 900);
  };

  const runScan = (mode: 'quick' | 'full' | 'custom') => {
    if (scanning) return;
    const targets = nodes.filter((n) => {
      if (n.kind !== 'file' || n.trashed || n.quarantined) return false;
      if (mode === 'quick') return ['dir-desktop', 'dir-downloads', 'dir-docs'].includes(n.parentId || '');
      if (mode === 'custom') return n.parentId === customFolderId;
      return true;
    });

    setScanning(true);
    setProgress(0);
    setLastResults([]);
    addLog(`Démarrage de l’analyse ${mode === 'quick' ? 'rapide' : mode === 'custom' ? 'personnalisée' : 'complète'} (${targets.length} fichiers)...`);

    let idx = 0;
    const found: Array<{ id: string; name: string; threat: string }> = [];

    const step = () => {
      if (idx >= targets.length) {
        setScanning(false);
        setProgress(100);
        setCurrentFile('');
        setLastResults(found);
        const now = new Date().toLocaleString('fr-FR');
        onUpdateSettings({
          lastScanAt: now,
          threatsBlocked: settings.threatsBlocked + found.length,
        });
        if (found.length > 0) {
          playDefenderAlert();
          addLog(`ALERTE : ${found.length} menace(s) détectée(s) !`, 'error');
        } else {
          playDingSound();
          addLog(`Analyse terminée : aucune menace sur ${targets.length} fichier(s).`);
        }
        return;
      }

      const file = targets[idx];
      setCurrentFile(file.name);
      setProgress(Math.round(((idx + 1) / Math.max(1, targets.length)) * 100));
      const threat = inspectNodeThreat(file, settings.heuristicLevel, settings.exclusions);
      if (threat) {
        found.push({ id: file.id, name: file.name, threat });
        if (settings.defenderEnabled) {
          onQuarantineNode(file.id, threat);
          addLog(`QUARANTAINE AUTO : ${file.name} (${threat})`, 'warning');
        }
      }
      idx++;
      window.setTimeout(step, mode === 'quick' ? 110 : 75);
    };
    step();
  };

  const addFirewallRule = (e: React.FormEvent) => {
    e.preventDefault();
    const domain = newDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!domain) return;
    const rule: FirewallRule = {
      id: `fw-${Date.now()}`,
      label: newRuleLabel.trim() || `Bloquer ${domain}`,
      domain,
      action: 'block',
      direction: 'Sortant',
    };
    onUpdateSettings({ firewallRules: [...settings.firewallRules, rule] });
    addLog(`Règle Pare-feu ajoutée : bloquer ${domain}.`);
    setNewDomain('');
    setNewRuleLabel('');
  };

  const toggleRuleAction = (ruleId: string) => {
    onUpdateSettings({
      firewallRules: settings.firewallRules.map((r) =>
        r.id === ruleId ? { ...r, action: r.action === 'block' ? 'allow' : 'block' } : r
      ),
    });
  };

  const removeRule = (ruleId: string) => {
    onUpdateSettings({
      firewallRules: settings.firewallRules.filter((r) => r.id !== ruleId),
    });
  };

  const addExclusion = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newExclusion.trim();
    if (!clean || settings.exclusions.includes(clean)) return;
    onUpdateSettings({ exclusions: [...settings.exclusions, clean] });
    addLog(`Exception ajoutée : « ${clean} ».`);
    setNewExclusion('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px]">
      {/* Header Status Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-white ${
          settings.defenderEnabled
            ? 'bg-gradient-to-r from-[#136f32] via-[#1c8740] to-[#157a37]'
            : 'bg-gradient-to-r from-[#9e1f1f] via-[#c22b2b] to-[#991b1b]'
        }`}
      >
        <div className="flex items-center gap-3">
          {settings.defenderEnabled ? <ShieldCheck className="h-9 w-9 shrink-0" /> : <ShieldOff className="h-9 w-9 shrink-0" />}
          <div>
            <h1 className="text-[15.5px] font-bold">
              {settings.defenderEnabled
                ? 'Windows Defender XP Pro : PC virtuel protégé'
                : 'Windows Defender XP Pro : Protection désactivée'}
            </h1>
            <p className="text-[11px] opacity-90">
              Déf. v{settings.definitionsVersion} ·{' '}
              {settings.lastScanAt ? `Analyse : ${settings.lastScanAt}` : 'Jamais analysé'} ·{' '}
              <span className="tabular-nums">Menaces bloquées : {settings.threatsBlocked}</span>
            </p>
          </div>
        </div>
        <button type="button" onClick={toggleProtection} className="xp-classic-btn px-3.5 py-1.5 font-bold">
          {settings.defenderEnabled ? 'Désactiver' : 'Activer'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-[#b9b5aa] bg-[#e2dfd0] px-2 pt-2">
        {[
          { id: 'overview' as const, label: 'Protection & Analyse' },
          { id: 'firewall' as const, label: `Pare-feu (${settings.firewallRules.length})` },
          { id: 'quarantine' as const, label: `Quarantaine (${quarantined.length})` },
          { id: 'exclusions' as const, label: `Exceptions (${settings.exclusions.length})` },
          { id: 'logs' as const, label: 'Journal' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`shrink-0 rounded-t-[4px] border border-b-0 px-3 py-1.5 text-[11.5px] whitespace-nowrap ${
              tab === t.id
                ? 'border-[#7f9db9] bg-white font-bold text-[#111827]'
                : 'border-transparent bg-[#d6d3c4] text-[#374151] hover:bg-[#e9e6d8]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="xp-scroll min-h-0 flex-1 overflow-y-auto bg-white p-4">
        {tab === 'overview' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={scanning} onClick={() => runScan('quick')} className="xp-classic-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 font-bold">
                <Search className="h-4 w-4 text-[#1d57b8]" /> Analyse rapide
              </button>
              <button type="button" disabled={scanning} onClick={() => runScan('full')} className="xp-classic-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 font-bold">
                <ShieldCheck className="h-4 w-4 text-[#167a38]" /> Analyse complète C:\
              </button>
              <button type="button" disabled={updatingDefs} onClick={updateDefinitions} className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1.5">
                <RefreshCw className={`h-3.5 w-3.5 text-[#1d57b8] ${updatingDefs ? 'animate-spin' : ''}`} />
                {updatingDefs ? 'Mise à jour...' : 'Mettre à jour définitions'}
              </button>
              <button
                type="button"
                disabled={scanning}
                onClick={() => {
                  onCreateTestEicar();
                  addLog('Fichier de test inoffensif « eicar_test.txt » créé dans C:\\Téléchargements.');
                }}
                className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1.5"
              >
                <FlaskConical className="h-4 w-4 text-[#7c3aed]" /> Test EICAR (sûr)
              </button>
            </div>

            {/* Custom Folder Scan */}
            <div className="flex flex-wrap items-center gap-2 rounded border border-[#e2e8f0] bg-[#f8fafc] p-2.5 text-[11.5px]">
              <FolderSearch className="h-4 w-4 text-[#1d57b8]" />
              <span className="font-semibold">Analyse ciblée :</span>
              <select
                value={customFolderId}
                onChange={(e) => setCustomFolderId(e.target.value)}
                className="rounded border border-[#7f9db9] bg-white px-2 py-1 text-[11.5px]"
              >
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
              <button type="button" disabled={scanning} onClick={() => runScan('custom')} className="xp-classic-btn px-3 py-1 font-medium">
                Scanner ce dossier
              </button>
            </div>

            {(scanning || progress === 100) && (
              <div className="space-y-2 rounded-[4px] border border-[#cbd5e1] bg-[#f8fafc] p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-bold text-[#1f2937]">{scanning ? `Analyse : ${currentFile}` : 'Analyse terminée'}</span>
                  <span className="tabular-nums font-bold">{progress} %</span>
                </div>
                <div className="h-4 w-full overflow-hidden rounded-[2px] border border-[#7f9db9] bg-white p-0.5">
                  <div
                    className={`h-full transition-all duration-150 ${
                      lastResults.length > 0 && !scanning
                        ? 'bg-gradient-to-r from-[#f59e0b] to-[#dc2626]'
                        : 'bg-gradient-to-r from-[#22c55e] to-[#16a34a]'
                    }`}
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            {!scanning && progress === 100 && lastResults.length === 0 && (
              <div className="flex items-center gap-2 rounded-[4px] border border-[#9fd4ab] bg-[#effaf2] p-3 text-[#14532d]">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <span>Aucune menace détectée. Votre PC virtuel est sain.</span>
              </div>
            )}

            {!scanning && lastResults.length > 0 && (
              <div className="space-y-2 rounded-[4px] border border-[#f5c2c0] bg-[#fef2f2] p-3">
                <div className="flex items-center gap-2 font-bold text-[#991b1b]">
                  <AlertTriangle className="h-4 w-4" />
                  <span>{lastResults.length} menace(s) détectée(s){settings.defenderEnabled ? ' et isolée(s)' : ''} :</span>
                </div>
                {lastResults.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#fecaca] bg-white px-3 py-1.5 text-[11.5px]">
                    <div>
                      <span className="font-bold">{r.name}</span> · <span className="font-mono text-[#b91c1c]">{r.threat}</span>
                    </div>
                    {!settings.defenderEnabled && (
                      <button type="button" onClick={() => onQuarantineNode(r.id, r.threat)} className="xp-classic-btn px-2.5 py-0.5 text-[#991b1b]">
                        Quarantaine
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Security Toggles Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5 rounded border border-[#d1d5db] bg-[#fafbff] p-3">
                <div className="font-bold text-[#111827]">Pare-feu Windows</div>
                <div className={`text-[11.5px] font-semibold ${settings.firewallEnabled ? 'text-[#15803d]' : 'text-[#b91c1c]'}`}>
                  {settings.firewallEnabled ? 'Actif' : 'Désactivé'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ firewallEnabled: !settings.firewallEnabled });
                    addLog(`Pare-feu Windows ${!settings.firewallEnabled ? 'ACTIVÉ' : 'DÉSACTIVÉ'}.`);
                  }}
                  className="xp-classic-btn px-2.5 py-0.5 text-[11px]"
                >
                  {settings.firewallEnabled ? 'Couper' : 'Activer'}
                </button>
              </div>
              <div className="space-y-1.5 rounded border border-[#d1d5db] bg-[#fafbff] p-3">
                <div className="font-bold text-[#111827]">Anti-rançongiciel</div>
                <div className={`text-[11.5px] font-semibold ${settings.antiRansomwareEnabled ? 'text-[#15803d]' : 'text-[#b91c1c]'}`}>
                  {settings.antiRansomwareEnabled ? 'Dossiers protégés' : 'Désactivé'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ antiRansomwareEnabled: !settings.antiRansomwareEnabled });
                    addLog(`Anti-rançongiciel ${!settings.antiRansomwareEnabled ? 'ACTIVÉ' : 'DÉSACTIVÉ'}.`);
                  }}
                  className="xp-classic-btn px-2.5 py-0.5 text-[11px]"
                >
                  {settings.antiRansomwareEnabled ? 'Couper' : 'Activer'}
                </button>
              </div>
              <div className="space-y-1.5 rounded border border-[#d1d5db] bg-[#fafbff] p-3">
                <div className="font-bold text-[#111827]">Sensibilité heuristique</div>
                <div className="text-[11.5px] font-semibold text-[#1d4ed8]">
                  {settings.heuristicLevel === 'high' ? 'Élevée (entropie + PE)' : 'Normale'}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ heuristicLevel: settings.heuristicLevel === 'high' ? 'normal' : 'high' })
                  }
                  className="xp-classic-btn px-2.5 py-0.5 text-[11px]"
                >
                  Basculer
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'firewall' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#cbd5e1] bg-[#f8fafc] p-3">
              <div className="flex items-center gap-2">
                <Flame className={`h-5 w-5 ${settings.firewallEnabled ? 'text-[#ea580c]' : 'text-[#94a3b8]'}`} />
                <div>
                  <div className="font-bold">Pare-feu Windows XP ({settings.firewallEnabled ? 'ACTIF' : 'COUPÉ'})</div>
                  <div className="text-[11px] text-[#64748b]">Les domaines bloqués ici sont immédiatement interdits dans GoogXP.</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUpdateSettings({ firewallEnabled: !settings.firewallEnabled })}
                className="xp-classic-btn px-3 py-1 font-bold"
              >
                {settings.firewallEnabled ? 'Désactiver' : 'Activer'}
              </button>
            </div>

            <form onSubmit={addFirewallRule} className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Domaine (ex: pub.com)"
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                className="min-w-[150px] flex-1 rounded border border-[#7f9db9] px-2.5 py-1 text-[12px]"
              />
              <input
                type="text"
                placeholder="Description (optionnel)"
                value={newRuleLabel}
                onChange={(e) => setNewRuleLabel(e.target.value)}
                className="min-w-[150px] flex-1 rounded border border-[#7f9db9] px-2.5 py-1 text-[12px]"
              />
              <button type="submit" className="xp-classic-btn inline-flex items-center gap-1 px-3 py-1 font-bold">
                <Plus className="h-3.5 w-3.5" /> Bloquer
              </button>
            </form>

            <div className="divide-y divide-[#e5e7eb] rounded border border-[#d1d5db]">
              {settings.firewallRules.map((rule) => (
                <div key={rule.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11.5px]">
                  <div>
                    <div className="font-bold text-[#111827]">{rule.label}</div>
                    <div className="font-mono text-[11px] text-[#475569]">{rule.direction} · {rule.domain}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleRuleAction(rule.id)}
                      className={`xp-classic-btn px-2.5 py-0.5 font-bold ${
                        rule.action === 'block' ? 'text-[#b91c1c]' : 'text-[#15803d]'
                      }`}
                    >
                      {rule.action === 'block' ? 'Bloqué' : 'Autorisé'}
                    </button>
                    <button type="button" onClick={() => removeRule(rule.id)} className="xp-classic-btn p-1 text-[#991b1b]" title="Supprimer">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'quarantine' && (
          <div className="space-y-2">
            {quarantined.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-[#6b7280]">
                <ShieldCheck className="h-10 w-10 opacity-40" />
                <p className="text-[13px]">Aucun fichier en quarantaine.</p>
              </div>
            ) : (
              quarantined.map((node) => (
                <div key={node.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#f5c2c0] bg-[#fff5f5] px-3 py-2.5">
                  <div>
                    <div className="font-bold text-[#7f1d1d]">{node.name}</div>
                    <div className="text-[11px] text-[#991b1b]">{node.threatName || 'Élément isolé'} · {formatBytes(node.size)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreQuarantine(node.id);
                        addLog(`Fichier restauré depuis la quarantaine : ${node.name}`);
                      }}
                      className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[#15803d]" /> Restaurer
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteForever(node.id);
                        addLog(`Menace supprimée définitivement : ${node.name}`);
                      }}
                      className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1 text-[#991b1b]"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Supprimer
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'exclusions' && (
          <div className="space-y-3">
            <p className="text-[12px] text-[#475569]">
              Ajoutez un nom de fichier ou mot-clé à exclure de l’analyse antivirus Defender.
            </p>
            <form onSubmit={addExclusion} className="flex gap-2">
              <input
                type="text"
                value={newExclusion}
                onChange={(e) => setNewExclusion(e.target.value)}
                placeholder="ex: mon_outil_sûr.exe"
                className="flex-1 rounded border border-[#7f9db9] px-2.5 py-1 text-[12px]"
              />
              <button type="submit" className="xp-classic-btn px-3.5 py-1 font-bold">Ajouter</button>
            </form>
            {settings.exclusions.length === 0 ? (
              <div className="rounded border border-[#e5e7eb] bg-[#f9fafb] p-4 text-center text-[#6b7280]">Aucune exception configurée.</div>
            ) : (
              <div className="divide-y divide-[#e5e7eb] rounded border border-[#d1d5db]">
                {settings.exclusions.map((ex) => (
                  <div key={ex} className="flex items-center justify-between px-3 py-2">
                    <span className="font-mono text-[12px]">{ex}</span>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ exclusions: settings.exclusions.filter((i) => i !== ex) })}
                      className="xp-classic-btn px-2 py-0.5 text-[#991b1b]"
                    >
                      Retirer
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'logs' && (
          <div className="space-y-1 rounded border border-[#cbd5e1] bg-[#0f172a] p-3 font-[var(--font-dos)] text-[11.5px] text-[#86efac]">
            {logs.map((line, i) => (
              <div key={i} className="leading-relaxed">{line}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
