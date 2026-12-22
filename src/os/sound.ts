let audioCtx: AudioContext | null = null;
let reverbNode: ConvolverNode | null = null;
let soundEnabled = true;

// Optional user-imported authentic .wav/.mp3 sound overrides (stored as object URLs / data URLs)
const customSounds: Partial<Record<SoundEventKey, string>> = {};

export type SoundEventKey =
  | 'startup'
  | 'shutdown'
  | 'logon'
  | 'logoff'
  | 'error'
  | 'warning'
  | 'ding'
  | 'balloon'
  | 'click'
  | 'hardwareIn'
  | 'hardwareOut'
  | 'recycle'
  | 'defender';

export function setCustomSoundUrl(key: SoundEventKey, url: string | null) {
  if (!url) delete customSounds[key];
  else customSounds[key] = url;
}

export function getCustomSoundKeys(): SoundEventKey[] {
  return Object.keys(customSounds) as SoundEventKey[];
}

function tryPlayCustom(key: SoundEventKey): boolean {
  if (!soundEnabled) return true;
  const url = customSounds[key];
  if (!url) return false;
  try {
    const audio = new Audio(url);
    audio.volume = 0.85;
    audio.play().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export function setSoundEnabled(enabled: boolean) {
  soundEnabled = enabled;
}

export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/** Synthesizes a smooth studio room impulse response so XP chimes shimmer authentically */
function getReverb(ctx: AudioContext): ConvolverNode {
  if (reverbNode) return reverbNode;
  const duration = 1.6;
  const length = Math.floor(ctx.sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.6);
    }
  }
  const conv = ctx.createConvolver();
  conv.buffer = impulse;
  const wet = ctx.createGain();
  wet.gain.value = 0.24;
  conv.connect(wet);
  wet.connect(ctx.destination);
  reverbNode = conv;
  return conv;
}

function playEpianoNote(
  freq: number,
  duration: number,
  volume = 0.08,
  delay = 0,
  brightness = 2.0,
  useReverb = true
) {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + delay;

  // Carrier + subtle FM bell modulator (DX7 / Rhodes style used in 2001 XP cues)
  const carrier = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const modGain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  carrier.type = 'sine';
  carrier.frequency.setValueAtTime(freq, now);

  harmonic.type = 'triangle';
  harmonic.frequency.setValueAtTime(freq * 2, now);

  mod.type = 'sine';
  mod.frequency.setValueAtTime(freq * 3, now);
  modGain.gain.setValueAtTime(freq * 0.45 * brightness, now);
  modGain.gain.exponentialRampToValueAtTime(1, now + Math.min(0.45, duration * 0.6));

  const harmGain = ctx.createGain();
  harmGain.gain.setValueAtTime(0.22, now);
  harmGain.gain.exponentialRampToValueAtTime(0.01, now + duration * 0.85);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.min(5500, freq * 6), now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 2.2), now + duration);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.016);
  gain.gain.exponentialRampToValueAtTime(volume * 0.55, now + Math.min(0.22, duration * 0.3));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  mod.connect(modGain);
  modGain.connect(carrier.frequency);
  carrier.connect(filter);
  harmonic.connect(harmGain);
  harmGain.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  if (useReverb) {
    gain.connect(getReverb(ctx));
  }

  carrier.start(now);
  harmonic.start(now);
  mod.start(now);
  const stopAt = now + duration + 0.08;
  carrier.stop(stopAt);
  harmonic.stop(stopAt);
  mod.stop(stopAt);
}

function playFilteredTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume = 0.08,
  delay = 0,
  endFreq?: number,
  cutoffHz = 2800,
  useReverb = false
) {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoffHz, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.018, duration * 0.14));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  if (useReverb) gain.connect(getReverb(ctx));
  osc.start(now);
  osc.stop(now + duration + 0.05);
}

function playNoiseBurst(duration: number, volume = 0.04, freqHz = 1800, delay = 0) {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + delay;

  const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.3);
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freqHz, now);
  filter.Q.setValueAtTime(1.6, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(now);
}

/** Windows XP Startup (D# major lush piano/bell cadence with reverb) */
export function playStartupChime() {
  if (tryPlayCustom('startup')) return;
  // Exact rhythmic contour of the 2001 startup motif (Eb - Eb - Bb - Ab - Eb - Bb)
  playEpianoNote(311.13, 2.2, 0.072, 0.00, 1.4, true); // Eb4
  playEpianoNote(622.25, 1.8, 0.088, 0.09, 2.2, true); // Eb5
  playEpianoNote(466.16, 1.9, 0.078, 0.24, 1.8, true); // Bb4
  playEpianoNote(415.30, 2.0, 0.086, 0.44, 1.9, true); // Ab4
  playEpianoNote(311.13, 1.8, 0.062, 0.72, 1.3, true); // Eb4
  playEpianoNote(466.16, 2.1, 0.092, 0.90, 2.1, true); // Bb4
  playEpianoNote(622.25, 2.2, 0.055, 0.95, 2.4, true); // Eb5 shimmer
  playEpianoNote(783.99, 2.3, 0.036, 1.00, 2.5, true); // G5 sparkle
  // Warm stereo-like bass support pad
  playFilteredTone(155.56, 2.6, 'sine', 0.075, 0.00, undefined, 500, true); // Eb3
  playFilteredTone(207.65, 2.0, 'sine', 0.055, 0.44, undefined, 520, true); // Ab3
  playFilteredTone(116.54, 1.9, 'sine', 0.050, 0.90, undefined, 420, true); // Bb2
}

/** Windows XP Shutdown (Ab4 - Eb4 - Ab3 - Bb3 descending warm bell chime) */
export function playShutdownChime() {
  if (tryPlayCustom('shutdown')) return;
  playEpianoNote(415.30, 0.75, 0.075, 0.00, 1.6, true); // Ab4
  playEpianoNote(311.13, 0.75, 0.072, 0.19, 1.4, true); // Eb4
  playEpianoNote(207.65, 0.95, 0.068, 0.38, 1.2, true); // Ab3
  playEpianoNote(233.08, 1.55, 0.078, 0.56, 1.5, true); // Bb3
  playEpianoNote(466.16, 1.35, 0.032, 0.56, 1.9, true); // Bb4 overtone
}

/** Windows XP Logon chime */
export function playLogonSound() {
  if (tryPlayCustom('logon')) return;
  playEpianoNote(311.13, 0.8, 0.06, 0.0, 1.7, true);
  playEpianoNote(466.16, 0.9, 0.07, 0.11, 2.0, true);
  playEpianoNote(622.25, 1.3, 0.075, 0.22, 2.2, true);
}

/** Windows XP Logoff chime */
export function playLogoffSound() {
  if (tryPlayCustom('logoff')) return;
  playEpianoNote(622.25, 0.65, 0.065, 0.0, 1.8, true);
  playEpianoNote(466.16, 0.65, 0.065, 0.12, 1.6, true);
  playEpianoNote(311.13, 1.1, 0.07, 0.25, 1.4, true);
}

/** Windows XP Navigation Start soft crisp tick */
export function playClickSound() {
  if (tryPlayCustom('click')) return;
  playNoiseBurst(0.016, 0.05, 3200);
  playFilteredTone(1680, 0.022, 'triangle', 0.022, 0, 740, 3400);
}

/** Windows XP Critical Stop (authentic deep percussive piano/bass thump) */
export function playErrorSound() {
  if (tryPlayCustom('error')) return;
  playEpianoNote(146.83, 0.36, 0.11, 0, 2.6, true); // D3 punch
  playEpianoNote(138.59, 0.34, 0.10, 0, 2.2, false); // C#3 dissonance
  playFilteredTone(73.42, 0.38, 'triangle', 0.11, 0, 58, 420); // sub thump
  playFilteredTone(293.66, 0.16, 'sawtooth', 0.026, 0, 220, 1200);
}

/** Windows XP Exclamation (classic bright double harmonic note) */
export function playWarningSound() {
  if (tryPlayCustom('warning')) return;
  playEpianoNote(587.33, 0.22, 0.075, 0.00, 2.0, true); // D5
  playEpianoNote(440.00, 0.38, 0.072, 0.09, 1.7, true); // A4
}

/** Windows XP Ding / Default Beep */
export function playDingSound() {
  if (tryPlayCustom('ding')) return;
  playEpianoNote(880, 0.48, 0.072, 0, 2.1, true);
  playEpianoNote(1760, 0.32, 0.022, 0.01, 2.4, true);
}

/** Windows XP Balloon notification soft double pop */
export function playBalloonSound() {
  if (tryPlayCustom('balloon')) return;
  playFilteredTone(520, 0.09, 'sine', 0.05, 0.00, 760, 2800, true);
  playFilteredTone(760, 0.18, 'sine', 0.055, 0.07, 1020, 3200, true);
}

/** Windows XP Hardware Insert (iconic 2-step ascending marimba interval) */
export function playHardwareInsert() {
  if (tryPlayCustom('hardwareIn')) return;
  playEpianoNote(440.0, 0.18, 0.072, 0.00, 2.1, true); // A4
  playEpianoNote(659.25, 0.22, 0.078, 0.085, 2.2, true); // E5
  playEpianoNote(880.0, 0.38, 0.068, 0.17, 2.0, true); // A5
}

/** Windows XP Hardware Remove (descending marimba interval) */
export function playHardwareRemove() {
  if (tryPlayCustom('hardwareOut')) return;
  playEpianoNote(880.0, 0.18, 0.07, 0.00, 1.9, true);
  playEpianoNote(659.25, 0.22, 0.07, 0.085, 1.8, true);
  playEpianoNote(440.0, 0.36, 0.068, 0.17, 1.6, true);
}

/** Windows XP Recycle Bin crisp paper crinkle */
export function playRecycleSound() {
  if (tryPlayCustom('recycle')) return;
  playNoiseBurst(0.08, 0.065, 2600, 0.00);
  playNoiseBurst(0.11, 0.058, 1750, 0.055);
  playNoiseBurst(0.14, 0.045, 1250, 0.12);
}

/** Windows Defender XP alert chime */
export function playDefenderAlert() {
  if (tryPlayCustom('defender')) return;
  playFilteredTone(880, 0.11, 'triangle', 0.065, 0, 740, 2600, true);
  playFilteredTone(659.25, 0.13, 'triangle', 0.065, 0.12, 523.25, 2200, true);
  playEpianoNote(880, 0.34, 0.062, 0.25, 2.4, true);
}

export function playGameEat() {
  playFilteredTone(560, 0.06, 'square', 0.03, 0, 840, 2600);
}

export function playGameBounce() {
  playFilteredTone(360, 0.05, 'triangle', 0.04, 0, 560, 2200);
}

export function playGameBoom() {
  playNoiseBurst(0.32, 0.08, 360);
  playFilteredTone(150, 0.34, 'sawtooth', 0.065, 0, 38, 900);
}

export function playGameWin() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    playEpianoNote(f, 0.35, 0.065, i * 0.09, 2.0, true);
  });
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}
