import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Volume2, Sparkles, User, RefreshCw, HardDrive, Upload, Trash2, FolderOpen, Unlink, CheckCircle2 } from 'lucide-react';
import { THEMES, WALLPAPERS } from '../os/constants';
import { OsSettings, WallpaperId, XpThemeId } from '../os/types';
import { formatBytes } from '../os/vfs';
import { getBrowserStorageEstimate } from '../os/idbStorage';
import {
  disconnectHostFolder,
  getHostFolderStatus,
  HostFolderStatus,
  pickAndMountHostFolder,
  reauthorizeHostFolder,
} from '../os/hostStorage';
import {
  playBalloonSound,
  playClickSound,
  playDefenderAlert,
  playDingSound,
  playErrorSound,
  playHardwareInsert,
  playHardwareRemove,
  playLogoffSound,
  playLogonSound,
  playRecycleSound,
  playShutdownChime,
  playStartupChime,
  playWarningSound,
  setCustomSoundUrl,
  SoundEventKey,
} from '../os/sound';

interface ControlPanelAppProps {
  settings: OsSettings;
  usedBytes: number;
  onUpdateSettings: (patch: Partial<OsSettings>) => void;
  onOpenScreensaver: () => void;
  onOpenInstaller: () => void;
}

const QUOTA_PRESETS = [
  { mb: 512, label: '512 Mo' },
  { mb: 1024, label: '1 Go' },
  { mb: 5120, label: '5 Go' },
  { mb: 10240, label: '10 Go' },
  { mb: 20480, label: '20 Go' },
  { mb: 51200, label: '50 Go' },
];

export function ControlPanelApp({
  settings,
  usedBytes,
  onUpdateSettings,
  onOpenScreensaver,
  onOpenInstaller,
}: ControlPanelAppProps) {
  const [realEst, setRealEst] = useState<{ usage: number; quota: number } | null>(null);
  const [hostStatus, setHostStatus] = useState<HostFolderStatus | null>(null);
  const [hostMsg, setHostMsg] = useState('');
  const [wpNotice, setWpNotice] = useState('');
  const [soundKey, setSoundKey] = useState<SoundEventKey>('startup');
  const [soundMsg, setSoundMsg] = useState('');
  const wpInputRef = useRef<HTMLInputElement | null>(null);
  const soundInputRef = useRef<HTMLInputElement | null>(null);

  const refreshHostStatus = () => {
    getHostFolderStatus().then(setHostStatus).catch(() => {});
  };

  useEffect(() => {
    getBrowserStorageEstimate().then(setRealEst);
    refreshHostStatus();
  }, [usedBytes]);

  const handleMountHostFolder = async () => {
    setHostMsg('');
    const res = await pickAndMountHostFolder();
    if (!res) return;
    if (res.error) {
      setHostMsg(res.error);
      playErrorSound();
      return;
    }
    playDingSound();
    setHostMsg(`Dossier « ${res.name} » lié ! Les prochaines applis installées y stockeront leurs fichiers sources pour la VM.`);
    refreshHostStatus();
  };

  const handleReauthHostFolder = async () => {
    const ok = await reauthorizeHostFolder();
    if (ok) {
      playDingSound();
      setHostMsg('Accès au dossier PC rétabli.');
    } else {
      playErrorSound();
      setHostMsg('Autorisation refusée par le navigateur.');
    }
    refreshHostStatus();
  };

  const handleDisconnectHostFolder = async () => {
    await disconnectHostFolder();
    playClickSound();
    setHostMsg('Dossier PC délié (vos fichiers déjà écrits restent intacts sur votre disque).');
    refreshHostStatus();
  };

  const handleCustomWallpaper = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setWpNotice('Veuillez choisir une image (JPG, PNG, WebP ou GIF).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) return;
      // Downscale gracefully if > 1.2 MB so localStorage saves reliably across reloads
      const img = new Image();
      img.onload = () => {
        const maxW = 1600;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
          onUpdateSettings({ wallpaper: 'custom', customWallpaper: dataUrl });
        } else {
          onUpdateSettings({ wallpaper: 'custom', customWallpaper: rawUrl });
        }
        playDingSound();
        setWpNotice(`Fond d’écran « ${file.name} » appliqué !`);
        window.setTimeout(() => setWpNotice(''), 3000);
      };
      img.onerror = () => {
        onUpdateSettings({ wallpaper: 'custom', customWallpaper: rawUrl });
        setWpNotice(`Fond d’écran « ${file.name} » appliqué !`);
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleImportSound = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomSoundUrl(soundKey, url);
    setSoundMsg(`Son réel « ${file.name} » assigné à « ${soundKey} » !`);
    if (soundKey === 'startup') playStartupChime();
    else if (soundKey === 'shutdown') playShutdownChime();
    else if (soundKey === 'error') playErrorSound();
    else if (soundKey === 'warning') playWarningSound();
    else if (soundKey === 'ding') playDingSound();
    else if (soundKey === 'recycle') playRecycleSound();
    window.setTimeout(() => setSoundMsg(''), 3500);
    e.target.value = '';
  };
  const quotaBytes = settings.storageQuotaMb * 1024 * 1024;
  const pct = Math.min(100, (usedBytes / quotaBytes) * 100);
  const quotaText =
    settings.storageQuotaMb >= 1024
      ? `${(settings.storageQuotaMb / 1024).toFixed(settings.storageQuotaMb % 1024 === 0 ? 0 : 1)} Go`
      : `${settings.storageQuotaMb} Mo`;
  return (
    <div className="xp-scroll flex h-full flex-col gap-4 overflow-y-auto bg-[#ece9d8] p-4 text-[12px]">
      <div className="rounded-[4px] border border-[#c5c2b8] bg-white p-4">
        <div className="mb-3 flex items-center gap-2 text-[14px] font-bold text-[#0c2d5c]">
          <Monitor className="h-4 w-4 text-[#1d57b8]" />
          <span>Thème visuel</span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {THEMES.map((t) => {
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onUpdateSettings({ theme: t.id as XpThemeId })}
                className={`flex items-center gap-3 rounded-[4px] border p-2.5 text-left transition-colors ${
                  active
                    ? 'border-[#0054e3] bg-[#eaf2ff]'
                    : 'border-[#d1d5db] bg-[#fafaf8] hover:bg-[#f3f6fc]'
                }`}
              >
                <div
                  className="h-9 w-9 shrink-0 rounded-[4px] border border-black/15"
                  style={{ background: t.swatch }}
                />
                <div className="min-w-0">
                  <div className="font-bold text-[#111827]">{t.label}</div>
                  <div className="truncate text-[11px] text-[#6b7280]">{t.description}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-[4px] border border-[#c5c2b8] bg-white p-4">
        <div className="mb-3 flex items-center gap-2 text-[14px] font-bold text-[#0c2d5c]">
          <Sparkles className="h-4 w-4 text-[#1d57b8]" />
          <span>Arrière-plan du bureau</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
          {WALLPAPERS.map((wp) => {
            const active = settings.wallpaper === wp.id;
            return (
              <button
                key={wp.id}
                type="button"
                onClick={() => onUpdateSettings({ wallpaper: wp.id as WallpaperId })}
                className={`flex flex-col gap-1.5 rounded-[4px] border p-1.5 text-left ${
                  active ? 'border-[#0054e3] bg-[#eaf2ff]' : 'border-[#d1d5db] hover:bg-[#f5f7fb]'
                }`}
              >
                <div
                  className="aspect-video w-full overflow-hidden rounded-[2px] border border-black/15"
                  style={{ background: wp.cssBackground }}
                >
                  {wp.src && (
                    <img
                      src={wp.src}
                      alt={wp.label}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                </div>
                <span className="truncate text-[10.5px] font-medium text-[#1f2937]">{wp.label}</span>
              </button>
            );
          })}
          {settings.customWallpaper && (
            <button
              type="button"
              onClick={() => onUpdateSettings({ wallpaper: 'custom' })}
              className={`flex flex-col gap-1.5 rounded-[4px] border p-1.5 text-left ${
                settings.wallpaper === 'custom' ? 'border-[#0054e3] bg-[#eaf2ff]' : 'border-[#d1d5db] hover:bg-[#f5f7fb]'
              }`}
            >
              <div className="aspect-video w-full overflow-hidden rounded-[2px] border border-black/15">
                <img src={settings.customWallpaper} alt="Fond personnalisé" className="h-full w-full object-cover" />
              </div>
              <span className="truncate text-[10.5px] font-medium text-[#1f2937]">Mon image</span>
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => wpInputRef.current?.click()}
            className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold"
          >
            <Upload className="h-3.5 w-3.5 text-[#1d57b8]" />
            <span>Importer un fond d’écran depuis mon PC...</span>
          </button>
          <input ref={wpInputRef} type="file" accept="image/*" className="hidden" onChange={handleCustomWallpaper} />
          {settings.customWallpaper && (
            <button
              type="button"
              onClick={() => onUpdateSettings({ wallpaper: 'bliss', customWallpaper: undefined })}
              className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] text-[#991b1b]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Retirer</span>
            </button>
          )}
          {wpNotice && <span className="text-[11.5px] font-semibold text-[#15803d]">{wpNotice}</span>}
        </div>
      </div>

      <div className="rounded-[4px] border border-[#c5c2b8] bg-white p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14px] font-bold text-[#0c2d5c]">
            <HardDrive className="h-4 w-4 text-[#1d57b8]" />
            <span>Espace de stockage alloué (C:)</span>
          </div>
          <span className="text-[12px] font-bold tabular-nums text-[#1f2937]">
            {formatBytes(usedBytes)} / {quotaText}
          </span>
        </div>
        <div className="mb-3 h-4 w-full overflow-hidden rounded-[2px] border border-[#7f9db9] bg-[#eef2f7] p-0.5">
          <div
            className="h-full bg-gradient-to-r from-[#246ee6] to-[#56a1ff] transition-all"
            style={{ width: `${Math.max(2, pct)}%` }}
          />
        </div>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {QUOTA_PRESETS.map((q) => (
            <button
              key={q.mb}
              type="button"
              onClick={() => onUpdateSettings({ storageQuotaMb: q.mb })}
              className={`xp-classic-btn px-3 py-1 text-[11.5px] ${
                settings.storageQuotaMb === q.mb ? 'font-bold ring-1 ring-[#0054e3]' : ''
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-3 text-[11.5px] text-[#374151]">
          <span className="shrink-0">Quota personnalisé :</span>
          <input
            type="range"
            min={512}
            max={51200}
            step={512}
            value={Math.min(51200, Math.max(512, settings.storageQuotaMb))}
            onChange={(e) => onUpdateSettings({ storageQuotaMb: Number(e.target.value) })}
            className="flex-1 accent-[#0054e3]"
          />
          <span className="w-16 text-right font-bold tabular-nums">{quotaText}</span>
        </label>
        <p className="mt-2 text-[11px] text-[#6b7280]">
          Par défaut, les fichiers importés sont stockés dans la base locale isolée <strong>IndexedDB</strong> (protégée et séparée de votre disque Windows).
          {realEst && realEst.quota > 0 && (
            <> Capacité navigateur disponible : <strong className="tabular-nums">{formatBytes(realEst.quota)}</strong> (utilisé : <span className="tabular-nums">{formatBytes(realEst.usage)}</span>).</>
          )}
        </p>

        {/* Real Host PC Folder Mount for VM App Files */}
        <div className="mt-3 rounded-[4px] border border-[#bfd5f5] bg-[#f4f8ff] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-[#0c2d5c]">
              <FolderOpen className="h-4 w-4 text-[#1d57b8]" />
              <span>Dossier réel sur mon PC (stockage dédié à la machine virtuelle)</span>
            </div>
            {hostStatus?.connected && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#15803d]">
                <CheckCircle2 className="h-3.5 w-3.5" /> Lié : {hostStatus.folderName}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] leading-snug text-[#334155]">
            Choisissez un dossier dédié sur votre disque dur : la machine virtuelle y installera physiquement les fichiers sources des applis (<code>Program Files\</code> et <code>Downloads\</code>) <strong>uniquement pour elle</strong>, sans toucher au reste de votre PC.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleMountHostFolder}
              className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#1d57b8]" />
              <span>{hostStatus?.folderName ? 'Changer de dossier PC...' : 'Lier un dossier de mon PC...'}</span>
            </button>
            {hostStatus?.permissionNeeded && (
              <button
                type="button"
                onClick={handleReauthHostFolder}
                className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold text-[#15803d]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Réautoriser « {hostStatus.folderName} »</span>
              </button>
            )}
            {hostStatus?.folderName && (
              <button
                type="button"
                onClick={handleDisconnectHostFolder}
                className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] text-[#991b1b]"
              >
                <Unlink className="h-3.5 w-3.5" />
                <span>Délier</span>
              </button>
            )}
          </div>
          {hostStatus?.connected && (
            <div className="mt-2 text-[11px] text-[#1e3a8a]">
              <strong>{hostStatus.appsCount}</strong> application(s) · <strong>{hostStatus.filesCount}</strong> fichier(s) stockés sur votre PC ({formatBytes(hostStatus.totalBytes)}).
              {hostStatus.apps.length > 0 && (
                <div className="mt-1 truncate font-mono text-[10.5px] text-[#475569]">
                  {hostStatus.apps.join(' · ')}
                </div>
              )}
            </div>
          )}
          {hostStatus && !hostStatus.supported && (
            <div className="mt-2 text-[11px] text-[#92400e]">
              Navigateur incompatible avec les dossiers locaux directs (utilisez Chrome, Edge ou Brave). Le stockage IndexedDB interne reste actif.
            </div>
          )}
          {hostMsg && <div className="mt-2 text-[11px] font-semibold text-[#1e3a8a]">{hostMsg}</div>}
        </div>
      </div>

      {/* XP Soundboard + Custom WAV Importer */}
      <div className="space-y-3 rounded-[4px] border border-[#c5c2b8] bg-white p-4">
        <div className="flex items-center gap-2 text-[14px] font-bold text-[#0c2d5c]">
          <Volume2 className="h-4 w-4 text-[#1d57b8]" />
          <span>Sons Windows XP (écouter & personnaliser)</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={playStartupChime} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">Démarrage</button>
          <button type="button" onClick={playShutdownChime} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">Arrêt</button>
          <button type="button" onClick={playLogonSound} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">Connexion</button>
          <button type="button" onClick={playLogoffSound} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">Déconnexion</button>
          <button type="button" onClick={playErrorSound} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">Erreur critique</button>
          <button type="button" onClick={playWarningSound} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">Exclamation</button>
          <button type="button" onClick={playDingSound} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">Ding</button>
          <button type="button" onClick={playBalloonSound} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">Bulle</button>
          <button type="button" onClick={playHardwareInsert} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">USB branché</button>
          <button type="button" onClick={playHardwareRemove} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">USB retiré</button>
          <button type="button" onClick={playRecycleSound} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">Corbeille</button>
          <button type="button" onClick={playClickSound} className="xp-classic-btn px-2.5 py-1 text-[11.5px]">Clic</button>
          <button type="button" onClick={playDefenderAlert} className="xp-classic-btn px-2.5 py-1 text-[11.5px] text-[#991b1b]">Alerte Defender</button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[#e5e7eb] pt-2.5 text-[11.5px]">
          <span className="text-[#475569]">Importer un vrai fichier .wav/.mp3 :</span>
          <select
            value={soundKey}
            onChange={(e) => setSoundKey(e.target.value as SoundEventKey)}
            className="rounded border border-[#7f9db9] bg-white px-2 py-1 text-[11.5px]"
          >
            <option value="startup">Démarrage</option>
            <option value="shutdown">Arrêt</option>
            <option value="logon">Connexion</option>
            <option value="logoff">Déconnexion</option>
            <option value="error">Erreur critique</option>
            <option value="warning">Exclamation</option>
            <option value="ding">Ding</option>
            <option value="balloon">Bulle</option>
            <option value="hardwareIn">USB branché</option>
            <option value="hardwareOut">USB retiré</option>
            <option value="recycle">Corbeille</option>
            <option value="click">Clic</option>
            <option value="defender">Alerte Defender</option>
          </select>
          <button
            type="button"
            onClick={() => soundInputRef.current?.click()}
            className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px]"
          >
            <Upload className="h-3.5 w-3.5 text-[#1d57b8]" />
            <span>Choisir .WAV / .MP3</span>
          </button>
          <input ref={soundInputRef} type="file" accept="audio/*" className="hidden" onChange={handleImportSound} />
          {soundMsg && <span className="font-semibold text-[#15803d]">{soundMsg}</span>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-3 rounded-[4px] border border-[#c5c2b8] bg-white p-4">
          <div className="flex items-center gap-2 text-[14px] font-bold text-[#0c2d5c]">
            <Volume2 className="h-4 w-4 text-[#1d57b8]" />
            <span>Son & affichage rétro</span>
          </div>
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <span>Sons système Windows</span>
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(e) => onUpdateSettings({ soundEnabled: e.target.checked })}
              className="h-4 w-4 accent-[#0054e3]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <span>Effet écran cathodique (CRT)</span>
            <input
              type="checkbox"
              checked={settings.crtEnabled}
              onChange={(e) => onUpdateSettings({ crtEnabled: e.target.checked })}
              className="h-4 w-4 accent-[#0054e3]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <span>Afficher les icônes du bureau</span>
            <input
              type="checkbox"
              checked={settings.showDesktopIcons}
              onChange={(e) => onUpdateSettings({ showDesktopIcons: e.target.checked })}
              className="h-4 w-4 accent-[#0054e3]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <span>Aligner les icônes sur la grille</span>
            <input
              type="checkbox"
              checked={settings.snapToGrid}
              onChange={(e) => onUpdateSettings({ snapToGrid: e.target.checked })}
              className="h-4 w-4 accent-[#0054e3]"
            />
          </label>
          <button
            type="button"
            onClick={onOpenScreensaver}
            className="xp-classic-btn mt-1 w-full py-1.5 font-medium"
          >
            Aperçu écran de veille étoiles
          </button>
        </div>

        <div className="space-y-3 rounded-[4px] border border-[#c5c2b8] bg-white p-4">
          <div className="flex items-center gap-2 text-[14px] font-bold text-[#0c2d5c]">
            <User className="h-4 w-4 text-[#1d57b8]" />
            <span>Compte & machine virtuelle</span>
          </div>
          <label className="block space-y-1">
            <span className="text-[11px] text-[#4b5563]">Nom d’utilisateur</span>
            <input
              type="text"
              maxLength={24}
              value={settings.username}
              onChange={(e) => onUpdateSettings({ username: e.target.value })}
              className="w-full rounded-[2px] border border-[#7f9db9] px-2 py-1 text-[12px]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-[#4b5563]">Nom de l’ordinateur</span>
            <input
              type="text"
              maxLength={24}
              value={settings.computerName}
              onChange={(e) => onUpdateSettings({ computerName: e.target.value })}
              className="w-full rounded-[2px] border border-[#7f9db9] px-2 py-1 font-mono text-[12px]"
            />
          </label>
          <button
            type="button"
            onClick={onOpenInstaller}
            className="xp-classic-btn inline-flex w-full items-center justify-center gap-1.5 py-1.5 font-medium"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#1d57b8]" />
            <span>Ouvrir le gestionnaire Bac à sable</span>
          </button>
        </div>
      </div>
    </div>
  );
}
