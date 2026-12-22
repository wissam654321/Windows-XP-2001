import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Upload, Music } from 'lucide-react';
import { SYNTH_TRACKS } from '../os/constants';
import { VfsNode } from '../os/types';
import { getAudioContext, midiToFreq } from '../os/sound';
import { idbGetBlob } from '../os/idbStorage';

type VizMode = 'bars' | 'wave' | 'stars';

interface MediaPlayerAppProps {
  nodes?: VfsNode[];
  initialMediaFileId?: string;
}

export function MediaPlayerApp({ nodes = [], initialMediaFileId }: MediaPlayerAppProps) {
  const [trackIdx, setTrackIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.55);
  const [muted, setMuted] = useState(false);
  const [vizMode, setVizMode] = useState<VizMode>('bars');
  const [step, setStep] = useState(0);
  const [localMediaUrl, setLocalMediaUrl] = useState<string | null>(null);
  const [localMediaName, setLocalMediaName] = useState<string | null>(null);
  const [isVideo, setIsVideo] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const energyRef = useRef(0);

  const track = SYNTH_TRACKS[trackIdx];

  // Auto-load imported audio/video file from IndexedDB when opened from Explorer!
  useEffect(() => {
    if (!initialMediaFileId) return;
    const node = nodes.find((n) => n.id === initialMediaFileId);
    if (!node || !node.hasBlob) return;
    let revoked = false;
    let createdUrl = '';
    idbGetBlob(node.id).then((blob) => {
      if (!blob || revoked) return;
      createdUrl = URL.createObjectURL(blob);
      const vid = node.mimeType === 'video/mp4' || /\.(mp4|webm|mov|mkv|avi)$/i.test(node.name);
      setIsVideo(vid);
      setLocalMediaUrl(createdUrl);
      setLocalMediaName(node.name);
      setIsPlaying(true);
    });
    return () => {
      revoked = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [initialMediaFileId, nodes]);

  // Synth Sequencer
  useEffect(() => {
    if (!isPlaying || localMediaUrl) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const msPerStep = (60 / track.bpm / 2) * 1000;
    const timer = window.setInterval(() => {
      setStep((prev) => {
        const nextIdx = (prev + 1) % track.notes.length;
        const leadNote = track.notes[nextIdx];
        const bassNote = track.bass[nextIdx];
        const gainLevel = muted ? 0 : volume * 0.14;

        if (leadNote > 0 && gainLevel > 0) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = track.wave;
          osc.frequency.setValueAtTime(midiToFreq(leadNote), ctx.currentTime);
          gain.gain.setValueAtTime(0.0001, ctx.currentTime);
          gain.gain.linearRampToValueAtTime(gainLevel, ctx.currentTime + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (msPerStep / 1000) * 0.92);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + msPerStep / 1000);
          energyRef.current = 1;
        } else {
          energyRef.current = Math.max(0.25, energyRef.current * 0.8);
        }

        if (bassNote > 0 && gainLevel > 0) {
          const bOsc = ctx.createOscillator();
          const bGain = ctx.createGain();
          bOsc.type = 'triangle';
          bOsc.frequency.setValueAtTime(midiToFreq(bassNote), ctx.currentTime);
          bGain.gain.setValueAtTime(gainLevel * 0.55, ctx.currentTime);
          bGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (msPerStep / 1000) * 0.95);
          bOsc.connect(bGain);
          bGain.connect(ctx.destination);
          bOsc.start();
          bOsc.stop(ctx.currentTime + msPerStep / 1000);
        }

        return nextIdx;
      });
    }, msPerStep);

    return () => window.clearInterval(timer);
  }, [isPlaying, track, volume, muted, localMediaUrl]);

  // Local HTML5 audio/video sync
  useEffect(() => {
    const el = isVideo ? videoElRef.current : audioElRef.current;
    if (!el || !localMediaUrl) return;
    el.volume = muted ? 0 : volume;
    if (isPlaying) {
      el.play().catch(() => setIsPlaying(false));
    } else {
      el.pause();
    }
  }, [isPlaying, localMediaUrl, isVideo, volume, muted]);

  // Live retro visualizer canvas
  useEffect(() => {
    if (isVideo && localMediaUrl) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let phase = 0;
    const stars = Array.from({ length: 65 }, () => ({
      x: (Math.random() - 0.5) * 400,
      y: (Math.random() - 0.5) * 260,
      z: Math.random() * 400 + 20,
    }));

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      phase += isPlaying ? 0.08 : 0.015;
      energyRef.current = isPlaying ? Math.max(0.42, energyRef.current * 0.94) : 0.08;

      ctx.fillStyle = 'rgba(7, 13, 28, 0.35)';
      ctx.fillRect(0, 0, w, h);

      if (vizMode === 'bars') {
        const count = 28;
        const barW = (w - 32) / count;
        for (let i = 0; i < count; i++) {
          const wave = Math.abs(Math.sin(phase + i * 0.38) * Math.cos(phase * 0.6 + i * 0.12));
          const barH = Math.max(6, wave * energyRef.current * (h - 28));
          const grad = ctx.createLinearGradient(0, h, 0, h - barH);
          grad.addColorStop(0, '#1d4ed8');
          grad.addColorStop(0.55, '#38bdf8');
          grad.addColorStop(1, '#a3e635');
          ctx.fillStyle = grad;
          ctx.fillRect(16 + i * barW + 2, h - 10 - barH, barW - 4, barH);
        }
      } else if (vizMode === 'wave') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let x = 0; x < w; x += 4) {
          const y = h / 2 + Math.sin(x * 0.03 + phase * 1.8) * 32 * energyRef.current + Math.cos(x * 0.07 - phase) * 16 * energyRef.current;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.strokeStyle = '#a3e635';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let x = 0; x < w; x += 5) {
          const y = h / 2 + Math.cos(x * 0.04 - phase * 1.3) * 26 * energyRef.current;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {
        for (const s of stars) {
          s.z -= isPlaying ? 5.5 : 1.2;
          if (s.z <= 2) {
            s.x = (Math.random() - 0.5) * 400;
            s.y = (Math.random() - 0.5) * 260;
            s.z = 400;
          }
          const px = w / 2 + (s.x / s.z) * 180;
          const py = h / 2 + (s.y / s.z) * 140;
          const r = Math.max(1, (1 - s.z / 400) * 3.8);
          ctx.fillStyle = `hsl(${(phase * 40 + s.z) % 360}, 85%, 72%)`;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, vizMode, isVideo, localMediaUrl]);

  const selectSynthTrack = (idx: number) => {
    setLocalMediaUrl(null);
    setLocalMediaName(null);
    setIsVideo(false);
    setTrackIdx(idx);
    setStep(0);
    setIsPlaying(true);
  };

  const handleImportMedia = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localMediaUrl) URL.revokeObjectURL(localMediaUrl);
    const url = URL.createObjectURL(file);
    setIsVideo(file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(file.name));
    setLocalMediaUrl(url);
    setLocalMediaName(file.name);
    setIsPlaying(true);
    e.target.value = '';
  };

  const pct = ((step + 1) / track.notes.length) * 100;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#162238] text-[12px] text-white">
      {localMediaUrl && !isVideo && (
        <audio ref={audioElRef} src={localMediaUrl} onEnded={() => setIsPlaying(false)} />
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <div className="relative flex min-h-[190px] flex-1 flex-col items-center justify-center bg-[#070d1c]">
          {isVideo && localMediaUrl ? (
            <video
              ref={videoElRef}
              src={localMediaUrl}
              controls
              onEnded={() => setIsPlaying(false)}
              className="h-full w-full object-contain bg-black"
            />
          ) : (
            <canvas ref={canvasRef} width={520} height={280} className="h-full w-full" />
          )}

          <div className="pointer-events-none absolute top-3 left-3">
            <div className="text-[14px] font-bold text-white drop-shadow">{localMediaName || track.title}</div>
            <div className="text-[11px] text-blue-200/80">
              {localMediaName ? 'Fichier média isolé (IndexedDB / local)' : `${track.artist} · ${track.album}`}
            </div>
          </div>

          {!isVideo && (
            <div className="absolute right-2 bottom-2 flex gap-1">
              {(
                [
                  { id: 'bars', label: 'Barres' },
                  { id: 'wave', label: 'Onde' },
                  { id: 'stars', label: 'Étoiles' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setVizMode(m.id)}
                  className={`rounded px-2 py-0.5 text-[10.5px] transition-colors ${
                    vizMode === m.id ? 'bg-[#2563eb] font-bold text-white' : 'bg-white/10 text-blue-100 hover:bg-white/20'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Playlist Sidebar */}
        <div className="xp-scroll flex w-full shrink-0 flex-col border-t border-white/15 bg-[#101a2e] md:w-[215px] md:border-t-0 md:border-l">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
            <span className="flex items-center gap-1.5 font-bold text-blue-100">
              <Music className="h-3.5 w-3.5" />
              Liste de lecture
            </span>
            <button type="button" onClick={() => fileRef.current?.click()} title="Lire un MP3/WAV/MP4 local" className="rounded bg-white/10 p-1 hover:bg-white/20">
              <Upload className="h-3.5 w-3.5" />
            </button>
            <input ref={fileRef} type="file" accept="audio/*,video/*" className="hidden" onChange={handleImportMedia} />
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto p-1.5">
            {SYNTH_TRACKS.map((t, i) => {
              const active = !localMediaUrl && i === trackIdx;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectSynthTrack(i)}
                  className={`flex w-full items-center justify-between rounded px-2.5 py-2 text-left transition-colors ${
                    active ? 'bg-[#1e4fa3] text-white' : 'text-blue-100/80 hover:bg-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{t.title}</div>
                    <div className="truncate text-[10.5px] opacity-75">{t.artist}</div>
                  </div>
                  <span className="ml-2 shrink-0 text-[10px] tabular-nums opacity-70">{t.bpm} BPM</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="border-t border-[#3b66b0] bg-gradient-to-b from-[#2f5ba6] via-[#1b3f80] to-[#0f2957] px-3 py-2.5">
        <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-black/40">
          <div className="h-full bg-gradient-to-r from-[#38bdf8] to-[#84cc16] transition-all duration-150" style={{ width: `${localMediaUrl ? (isPlaying ? 60 : 0) : pct}%` }} />
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => selectSynthTrack((trackIdx - 1 + SYNTH_TRACKS.length) % SYNTH_TRACKS.length)} className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/10 hover:bg-white/20" aria-label="Piste précédente">
              <SkipBack className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => setIsPlaying((p) => !p)} className="flex h-10 w-10 items-center justify-center rounded-full border border-blue-200/80 bg-gradient-to-b from-[#4da3ff] to-[#1251b8] shadow-md hover:brightness-110" aria-label={isPlaying ? 'Pause' : 'Lecture'}>
              {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
            </button>
            <button type="button" onClick={() => selectSynthTrack((trackIdx + 1) % SYNTH_TRACKS.length)} className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/10 hover:bg-white/20" aria-label="Piste suivante">
              <SkipForward className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setMuted((m) => !m)} className="rounded p-1 hover:bg-white/15" aria-label={muted ? 'Réactiver' : 'Muet'}>
              {muted ? <VolumeX className="h-4 w-4 opacity-70" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <input type="range" min={0} max={1} step={0.02} value={muted ? 0 : volume} onChange={(e) => { setMuted(false); setVolume(Number(e.target.value)); }} className="w-24 accent-[#38bdf8]" aria-label="Volume" />
          </div>
        </div>
      </div>
    </div>
  );
}
