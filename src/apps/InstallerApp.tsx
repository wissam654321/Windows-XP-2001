import React, { useEffect, useState } from 'react';
import { ShieldCheck, Download, Trash2, RefreshCw, Play, CheckCircle2, HardDrive } from 'lucide-react';
import { INSTALLABLE_PACKAGES } from '../os/constants';
import { AppId, InstallablePackage, VfsNode, VirtualOsState, WindowState } from '../os/types';
import { formatBytes, getTotalUsedBytes } from '../os/vfs';
import { XpIcon } from '../components/XpIcons';

interface InstallerAppProps {
  osState: VirtualOsState;
  initialSetupPkgId?: string;
  onInstallPkg: (pkg: InstallablePackage) => void;
  onUninstallPkg: (pkg: InstallablePackage) => void;
  onDeleteCustomApp?: (appId: string) => void;
  onOpenApp: (appId: AppId, payload?: WindowState['payload']) => void;
  onResetVm: () => void;
  onExportBackup: () => void;
}

export function InstallerApp({
  osState,
  initialSetupPkgId,
  onInstallPkg,
  onUninstallPkg,
  onDeleteCustomApp,
  onOpenApp,
  onResetVm,
  onExportBackup,
}: InstallerAppProps) {
  const [tab, setTab] = useState<'catalog' | 'installed' | 'sandbox'>('catalog');
  const customApps = osState.customApps || [];
  const totalInstalledCount = osState.installedPkgIds.length + customApps.length;
  const [wizardPkg, setWizardPkg] = useState<InstallablePackage | null>(() => {
    if (!initialSetupPkgId) return null;
    return INSTALLABLE_PACKAGES.find((p) => p.id === initialSetupPkgId) || null;
  });
  const [wizardStep, setWizardStep] = useState<'welcome' | 'progress' | 'done'>('welcome');
  const [progress, setProgress] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);

  const usedBytes = getTotalUsedBytes(osState.nodes);
  const quotaBytes = (osState.settings.storageQuotaMb || 256) * 1024 * 1024;
  const usedPct = Math.min(100, (usedBytes / quotaBytes) * 100);
  const quotaLabel =
    osState.settings.storageQuotaMb >= 1024
      ? `${(osState.settings.storageQuotaMb / 1024).toFixed(1)} Go`
      : `${osState.settings.storageQuotaMb} Mo`;

  const installedFlagRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (wizardStep !== 'progress' || !wizardPkg) return;
    installedFlagRef.current = null;
    setProgress(8);
    const id = window.setInterval(() => {
      setProgress((prev) => Math.min(100, prev + Math.floor(Math.random() * 18) + 14));
    }, 180);
    return () => window.clearInterval(id);
  }, [wizardStep, wizardPkg]);

  useEffect(() => {
    if (wizardStep !== 'progress' || !wizardPkg || progress < 100) return;
    if (installedFlagRef.current === wizardPkg.id) return;
    installedFlagRef.current = wizardPkg.id;
    onInstallPkg(wizardPkg);
    setWizardStep('done');
  }, [progress, wizardStep, wizardPkg, onInstallPkg]);

  const startWizard = (pkg: InstallablePackage) => {
    setWizardPkg(pkg);
    setWizardStep('welcome');
    setProgress(0);
  };

  if (wizardPkg) {
    return (
      <div className="flex h-full flex-col bg-[#ece9d8] text-[12px]">
        <div className="flex flex-1 overflow-hidden">
          {/* Classic Blue Setup Banner */}
          <div className="hidden w-[165px] shrink-0 flex-col justify-between bg-gradient-to-b from-[#0b3e96] via-[#1c62cf] to-[#0a3073] p-4 text-white sm:flex">
            <div>
              <XpIcon name="installer" size={44} />
              <div className="mt-3 text-[15px] font-bold leading-snug">
                Assistant d’installation XP
              </div>
              <p className="mt-2 text-[11px] text-blue-100">
                Installation strictement isolée dans C:\Program Files\.
              </p>
            </div>
            <div className="text-[10.5px] text-blue-200">PC réel protégé</div>
          </div>

          <div className="flex flex-1 flex-col justify-between bg-white p-5">
            {wizardStep === 'welcome' && (
              <div className="space-y-3">
                <h2 className="text-[18px] font-bold text-[#111827]">
                  Installer {wizardPkg.name}
                </h2>
                <p className="text-[12.5px] leading-relaxed text-[#374151]">
                  {wizardPkg.description}
                </p>
                <div className="space-y-1 rounded border border-[#d1d5db] bg-[#f8fafc] p-3 text-[12px]">
                  <div>
                    <span className="font-semibold">Éditeur :</span> {wizardPkg.publisher}
                  </div>
                  <div>
                    <span className="font-semibold">Version :</span> {wizardPkg.version}
                  </div>
                  <div>
                    <span className="font-semibold">Dossier cible :</span>{' '}
                    <span className="font-mono text-[11.5px]">{wizardPkg.installPath}</span>
                  </div>
                  <div className="tabular-nums">
                    <span className="font-semibold">Espace virtuel requis :</span> {wizardPkg.sizeKb} Ko
                  </div>
                </div>
                <div className="flex items-start gap-2 rounded border border-[#b7e1c1] bg-[#f0faf2] p-2.5 text-[11.5px] text-[#1c592a]">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Bac à sable actif : ce logiciel est installé uniquement dans le stockage isolé du navigateur. Votre vrai ordinateur n’est jamais touché.
                  </span>
                </div>
              </div>
            )}

            {wizardStep === 'progress' && (
              <div className="space-y-4 py-6">
                <h2 className="text-[17px] font-bold text-[#111827]">
                  Installation en cours...
                </h2>
                <p className="text-[12px] text-[#4b5563]">
                  Copie des fichiers dans <span className="font-mono">{wizardPkg.installPath}</span>
                </p>
                <div className="h-5 w-full overflow-hidden rounded-[2px] border border-[#7f9db9] bg-white p-0.5">
                  <div
                    className="h-full bg-gradient-to-b from-[#66d65b] via-[#31b226] to-[#238f1a] transition-all duration-150"
                    style={{ width: `${Math.min(100, progress)}%` }}
                  />
                </div>
                <p className="text-right text-[12px] font-bold tabular-nums text-[#1f2937]">
                  {Math.min(100, progress)} %
                </p>
              </div>
            )}

            {wizardStep === 'done' && (
              <div className="space-y-3 py-4">
                <div className="flex items-center gap-2 text-[#238f1a]">
                  <CheckCircle2 className="h-7 w-7" />
                  <h2 className="text-[18px] font-bold text-[#111827]">
                    Installation terminée
                  </h2>
                </div>
                <p className="text-[12.5px] text-[#374151]">
                  <strong>{wizardPkg.name}</strong> a été installé dans votre ordinateur virtuel et un raccourci a été ajouté sur le Bureau.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const target = wizardPkg;
                    setWizardPkg(null);
                    onOpenApp(target.appId, target.payload);
                  }}
                  className="xp-classic-btn inline-flex items-center gap-1.5 px-4 py-1.5 font-bold"
                >
                  <Play className="h-3.5 w-3.5 text-[#238f1a]" />
                  <span>Lancer maintenant</span>
                </button>
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-[#e5e7eb] pt-3">
              {wizardStep === 'welcome' && (
                <>
                  <button
                    type="button"
                    onClick={() => setWizardStep('progress')}
                    className="xp-classic-btn px-5 py-1.5 font-bold"
                  >
                    Installer
                  </button>
                  <button
                    type="button"
                    onClick={() => setWizardPkg(null)}
                    className="xp-classic-btn px-4 py-1.5"
                  >
                    Annuler
                  </button>
                </>
              )}
              {wizardStep === 'done' && (
                <button
                  type="button"
                  onClick={() => setWizardPkg(null)}
                  className="xp-classic-btn px-5 py-1.5 font-bold"
                >
                  Terminer
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px]">
      {/* Header Banner */}
      <div className="flex items-center justify-between gap-3 border-b border-[#b9b5aa] bg-gradient-to-r from-[#1c5fc7] to-[#2e85e8] px-4 py-3 text-white">
        <div className="flex items-center gap-3">
          <XpIcon name="shield" size={34} />
          <div>
            <h1 className="text-[15px] font-bold">Installateur de logiciels & Bac à sable</h1>
            <p className="text-[11.5px] text-blue-100">
              Tout ce que vous installez reste enfermé dans ce PC virtuel.
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-[#b9b5aa] bg-[#e2dfd0] px-3 pt-2">
        {[
          { id: 'catalog' as const, label: 'Catalogue virtuel' },
          {
            id: 'installed' as const,
            label: `Programmes installés (${totalInstalledCount})`,
          },
          { id: 'sandbox' as const, label: 'Protection & Disque C:' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-t-[4px] border border-b-0 px-3 py-1.5 text-[12px] whitespace-nowrap transition-colors ${
              tab === t.id
                ? 'border-[#7f9db9] bg-white font-bold text-[#111827]'
                : 'border-transparent bg-[#d6d3c4] text-[#374151] hover:bg-[#e9e6d8]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="xp-scroll min-h-0 flex-1 overflow-y-auto bg-white p-4">
        {tab === 'catalog' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {INSTALLABLE_PACKAGES.map((pkg) => {
              const isInstalled = osState.installedPkgIds.includes(pkg.id);
              return (
                <div
                  key={pkg.id}
                  className="flex flex-col justify-between gap-3 rounded-[4px] border border-[#d1d5db] bg-[#fafbff] p-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="shrink-0">
                      <XpIcon name={pkg.iconType} size={36} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-[13px] font-bold text-[#111827]">{pkg.name}</h3>
                      <div className="text-[11px] text-[#6b7280]">
                        {pkg.category} · v{pkg.version} · {pkg.sizeKb} Ko
                      </div>
                      <p className="mt-1 text-[11.5px] leading-snug text-[#374151]">
                        {pkg.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 border-t border-[#e5e7eb] pt-2">
                    {isInstalled ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenApp(pkg.appId, pkg.payload)}
                          className="xp-classic-btn inline-flex items-center gap-1 px-3 py-1 font-medium"
                        >
                          <Play className="h-3 w-3 text-[#2a8f27]" />
                          <span>Ouvrir</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onUninstallPkg(pkg)}
                          className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1 text-[#991b1b]"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Désinstaller</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startWizard(pkg)}
                        className="xp-classic-btn inline-flex items-center gap-1.5 px-3.5 py-1 font-bold"
                      >
                        <Download className="h-3.5 w-3.5 text-[#1d57b8]" />
                        <span>Installer dans la VM</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'installed' && (
          <div className="space-y-3">
            {customApps.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#0c3c94]">
                  Applications installées (Microsoft Store & VS Code XP) ({customApps.length})
                </div>
                {customApps.map((app) => {
                  const totalSize = app.files.reduce((acc, f) => acc + (f.size || 0), 0);
                  return (
                    <div
                      key={app.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#93c5fd] bg-[#eff6ff] px-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {app.customIconDataUrl ? (
                          <img src={app.customIconDataUrl} alt={app.name} className="h-8 w-8 shrink-0 rounded object-contain" />
                        ) : (
                          <XpIcon name={app.iconType} size={30} />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-bold text-[#0c2d5c]">{app.name}</span>
                            <span className="rounded bg-[#1d4ed8] px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                              {app.storeAppId ? 'Microsoft Store' : 'VS Code XP'} · v{app.version || '1.0'}
                            </span>
                          </div>
                          <div className="truncate text-[11px] text-[#334155]">{app.description}</div>
                          <div className="font-mono text-[10px] text-[#64748b]">
                            C:\Program Files\{app.name} · {app.files.length} fichier(s)
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] tabular-nums text-[#475569]">{formatBytes(totalSize)}</span>
                        <button
                          type="button"
                          onClick={() => onOpenApp('customApp', { customAppId: app.id, customTitle: app.name })}
                          className="xp-classic-btn inline-flex items-center gap-1 px-3 py-1 font-bold"
                        >
                          <Play className="h-3 w-3 text-[#2a8f27]" />
                          <span>Ouvrir</span>
                        </button>
                        {onDeleteCustomApp && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomApp(app.id)}
                            className="xp-classic-btn inline-flex items-center gap-1 px-3 py-1 text-[#991b1b]"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Désinstaller</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-2">
              {customApps.length > 0 && (
                <div className="pt-1 text-[11px] font-bold uppercase tracking-wide text-[#475569]">
                  Logiciels du catalogue VM ({osState.installedPkgIds.length})
                </div>
              )}
              {INSTALLABLE_PACKAGES.filter((p) => osState.installedPkgIds.includes(p.id)).map((pkg) => (
                <div
                  key={pkg.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[3px] border border-[#d1d5db] bg-[#f9fafb] px-3 py-2.5"
                >
                  <div className="flex items-center gap-3">
                    <XpIcon name={pkg.iconType} size={28} />
                    <div>
                      <div className="font-bold text-[#111827]">{pkg.name}</div>
                      <div className="font-mono text-[10.5px] text-[#6b7280]">{pkg.installPath}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] tabular-nums text-[#6b7280]">{pkg.sizeKb} Ko</span>
                    <button
                      type="button"
                      onClick={() => onOpenApp(pkg.appId, pkg.payload)}
                      className="xp-classic-btn px-3 py-1"
                    >
                      Ouvrir
                    </button>
                    <button
                      type="button"
                      onClick={() => onUninstallPkg(pkg)}
                      className="xp-classic-btn px-3 py-1 text-[#991b1b]"
                    >
                      Supprimer
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'sandbox' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-[4px] border border-[#9fd4ab] bg-[#effaf2] p-3.5 text-[#184c24]">
              <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0" />
              <div className="space-y-1">
                <div className="text-[13.5px] font-bold">Isolation complète du PC hôte active</div>
                <p className="text-[12px] leading-relaxed">
                  Vos fichiers, vos programmes installés et vos scores existent uniquement dans la mémoire locale dédiée à cette page. Aucun exécutable réel ne peut s’exécuter et aucun dossier de votre vrai ordinateur n’est accessible.
                </p>
              </div>
            </div>

            <div className="rounded-[4px] border border-[#d1d5db] bg-[#f8fafc] p-4">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-[#1f2937]">
                  <HardDrive className="h-4 w-4 text-[#1d57b8]" />
                  <span>Disque local virtuel (C:)</span>
                </div>
                <span className="text-[12px] font-semibold tabular-nums text-[#374151]">
                  {formatBytes(usedBytes)} / {quotaLabel}
                </span>
              </div>
              <div className="h-4 w-full overflow-hidden rounded-[2px] border border-[#7f9db9] bg-white p-0.5">
                <div
                  className="h-full bg-gradient-to-r from-[#246ee6] to-[#5aa3ff]"
                  style={{ width: `${Math.max(2, usedPct)}%` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-[#4b5563]">
                <span className="tabular-nums">Éléments C:\ : {osState.nodes.filter((n: VfsNode) => !n.trashed).length}</span>
                <span className="tabular-nums">Corbeille : {osState.nodes.filter((n: VfsNode) => n.trashed).length}</span>
                <span className="tabular-nums">Logiciels : {totalInstalledCount}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[#e5e7eb] pt-3">
              <button
                type="button"
                onClick={onExportBackup}
                className="xp-classic-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 font-medium"
              >
                <Download className="h-3.5 w-3.5 text-[#1d57b8]" />
                <span>Sauvegarder la VM (.json)</span>
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="xp-classic-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[#991b1b]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Réinitialiser le PC virtuel</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 rounded border border-[#f5c2c0] bg-[#fef2f2] px-3 py-1">
                  <span className="text-[11.5px] font-semibold text-[#991b1b]">
                    Tout effacer dans la VM ?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onResetVm();
                      setConfirmReset(false);
                    }}
                    className="xp-classic-btn px-2.5 py-0.5 font-bold text-[#991b1b]"
                  >
                    Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="xp-classic-btn px-2.5 py-0.5"
                  >
                    Annuler
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
