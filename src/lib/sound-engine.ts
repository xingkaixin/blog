import { SOUND_CHANGED_EVENT } from "@/lib/site-events";

export const SOUND_STORAGE_KEY = "site-sound";

export type SoundId =
  | "flip-to-dark"
  | "flip-to-light"
  | "flip-back"
  | "search-open"
  | "search-close"
  | "search-tick"
  | "search-confirm"
  | "menu-open"
  | "menu-close"
  | "pill-switch"
  | "sound-on"
  | "sound-off"
  | "copy-ok"
  | "copy-err"
  | "highlight-add"
  | "highlight-remove"
  | "shutter-open"
  | "photo-step"
  | "agent-open"
  | "agent-close"
  | "stamp-collect"
  | "stamp-book-open"
  | "plane-roll"
  | "snow-shake"
  | "sunset-on"
  | "sunset-off"
  | "radio-tune"
  | "record-shuffle"
  | "pond-ripple"
  | "pond-catch"
  | "cheek-boing"
  | "dial-detent";

export type PlaySoundOptions = {
  bypassMute?: boolean;
  /** Skip playing if no user gesture has unlocked Web Audio yet (e.g. initial arrival stamp). */
  requireUnlocked?: boolean;
};

type ToneSpec = {
  type?: OscillatorType;
  freq: number;
  freqTo?: number;
  at?: number;
  dur?: number;
  attack?: number;
  gain?: number;
  lpFreq?: number;
  wet?: number;
};

type NoiseSpec = {
  pink?: boolean;
  filter?: BiquadFilterType;
  freq?: number;
  freqTo?: number;
  q?: number;
  at?: number;
  dur?: number;
  attack?: number;
  peakAt?: number;
  gain?: number;
  wet?: number;
};

const MASTER_LEVEL = 0.85;
const BGM_DUCK_FACTOR = 0.5;

const COOLDOWN_MS: Partial<Record<SoundId, number>> = {
  "search-tick": 38,
  "dial-detent": 22,
};

const DEFAULT_COOLDOWN_MS = 16;

export function readStoredSoundPreference(): "on" | "off" | null {
  try {
    const value = localStorage.getItem(SOUND_STORAGE_KEY);
    return value === "on" || value === "off" ? value : null;
  } catch {
    return null;
  }
}

export function isSoundEnabled(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  const stored = readStoredSoundPreference();
  if (stored) {
    return stored === "on";
  }
  return document.documentElement.dataset.sound !== "off";
}

export function applySoundDataset(enabled: boolean): void {
  if (typeof document === "undefined") {
    return;
  }
  document.documentElement.dataset.sound = enabled ? "on" : "off";
}

export function syncSoundPreference(): boolean {
  const enabled = isSoundEnabled();
  applySoundDataset(enabled);
  return enabled;
}

export function setSoundEnabled(enabled: boolean, options?: { playCue?: boolean }): boolean {
  const previous = isSoundEnabled();
  const playCue = options?.playCue ?? true;

  if (!enabled && previous && playCue) {
    playSound("sound-off", { bypassMute: true });
  }

  try {
    localStorage.setItem(SOUND_STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Still apply in-memory DOM state when storage is restricted.
  }

  applySoundDataset(enabled);

  if (enabled && !previous && playCue) {
    playSound("sound-on");
  }

  if (typeof window !== "undefined" && previous !== enabled) {
    window.dispatchEvent(
      new CustomEvent<{ enabled: boolean }>(SOUND_CHANGED_EVENT, { detail: { enabled } }),
    );
  }
  return enabled;
}

export function toggleSound(options?: { playCue?: boolean }): boolean {
  return setSoundEnabled(!isSoundEnabled(), options);
}

type AudioBus = {
  ctx: AudioContext;
  master: GainNode;
  dry: GainNode;
  reverbSend: GainNode;
  whiteBuf: AudioBuffer;
  pinkBuf: AudioBuffer;
};

let bus: AudioBus | null = null;
const lastPlayedAt = new Map<SoundId, number>();

function hasPlayingBackgroundAudio(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  for (const audio of document.querySelectorAll("audio")) {
    if (!audio.paused && !audio.ended) {
      return true;
    }
  }
  return false;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function buildWhiteNoise(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function buildPinkNoise(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  return buffer;
}

function buildDeskImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  const preDelay = Math.floor(ctx.sampleRate * 0.009);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let smoothed = 0;
    for (let i = preDelay; i < length; i++) {
      smoothed += 0.35 * (Math.random() * 2 - 1 - smoothed);
      data[i] = smoothed * (1 - i / length) ** 3.2;
    }
  }
  return buffer;
}

function ensureBus(): AudioBus | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (bus) {
    if (bus.ctx.state === "suspended") {
      void bus.ctx.resume().catch(() => {});
    }
    return bus;
  }
  const AudioCtx =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return null;
  }
  try {
    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = MASTER_LEVEL;

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 11500;
    lp.Q.value = 0.5;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.14;

    const dry = ctx.createGain();
    dry.gain.value = 1;

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.18;
    const convolver = ctx.createConvolver();
    convolver.buffer = buildDeskImpulse(ctx, 0.48);

    dry.connect(master);
    reverbSend.connect(convolver);
    convolver.connect(master);
    master.connect(lp);
    lp.connect(comp);
    comp.connect(ctx.destination);

    bus = {
      ctx,
      master,
      dry,
      reverbSend,
      whiteBuf: buildWhiteNoise(ctx, 0.6),
      pinkBuf: buildPinkNoise(ctx, 0.8),
    };
    return bus;
  } catch {
    return null;
  }
}

function jitter(amount = 0.018): number {
  return 1 + (Math.random() - 0.5) * 2 * amount;
}

function playTone(audio: AudioBus, spec: ToneSpec): void {
  const {
    type = "sine",
    freq,
    freqTo,
    at = 0,
    dur = 0.08,
    attack = 0.004,
    gain = 0.16,
    lpFreq = 0,
    wet = 0,
  } = spec;
  const { ctx } = audio;
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (freqTo && freqTo !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t0 + dur);
  }

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  let tail: AudioNode = osc;
  if (lpFreq > 0) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(lpFreq, t0);
    tail.connect(filter);
    tail = filter;
  }
  tail.connect(env);
  env.connect(audio.dry);
  if (wet > 0) {
    const send = ctx.createGain();
    send.gain.value = wet;
    env.connect(send);
    send.connect(audio.reverbSend);
  }
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}

function playNoise(audio: AudioBus, spec: NoiseSpec): void {
  const {
    pink = true,
    filter: filterType = "bandpass",
    freq = 1200,
    freqTo,
    q = 1.8,
    at = 0,
    dur = 0.06,
    attack = 0.005,
    peakAt,
    gain = 0.14,
    wet = 0,
  } = spec;
  const { ctx } = audio;
  const t0 = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  src.buffer = pink ? audio.pinkBuf : audio.whiteBuf;
  const offset = Math.random() * 0.15;

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, t0);
  if (freqTo && freqTo !== freq) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), t0 + dur);
  }

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + (peakAt ?? attack));
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  src.connect(filter);
  filter.connect(env);
  env.connect(audio.dry);
  if (wet > 0) {
    const send = ctx.createGain();
    send.gain.value = wet;
    env.connect(send);
    send.connect(audio.reverbSend);
  }
  src.start(t0, offset, dur + 0.03);
}

export function playSound(id: SoundId, options?: PlaySoundOptions): boolean {
  if (!options?.bypassMute && !isSoundEnabled()) {
    return false;
  }

  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  const cooldown = COOLDOWN_MS[id] ?? DEFAULT_COOLDOWN_MS;
  if (now - (lastPlayedAt.get(id) ?? -Infinity) < cooldown) {
    return false;
  }

  if (options?.requireUnlocked && (!bus || bus.ctx.state !== "running")) {
    return false;
  }

  const audio = ensureBus();
  if (!audio) {
    return false;
  }

  lastPlayedAt.set(id, now);
  const level = MASTER_LEVEL * (hasPlayingBackgroundAudio() ? BGM_DUCK_FACTOR : 1);
  audio.master.gain.setTargetAtTime(level, audio.ctx.currentTime, 0.015);

  const reduced = prefersReducedMotion();
  const j = jitter();

  switch (id) {
    case "flip-to-dark": {
      if (!reduced) {
        playNoise(audio, {
          pink: true,
          freq: 980,
          freqTo: 210,
          q: 1.6,
          dur: 0.27,
          peakAt: 0.08,
          gain: 0.22,
        });
      }
      playTone(audio, {
        type: "triangle",
        freq: 276 * j,
        freqTo: 118,
        dur: reduced ? 0.11 : 0.26,
        attack: 0.012,
        gain: 0.18,
        lpFreq: 640,
      });
      playTone(audio, {
        type: "sine",
        freq: 165,
        freqTo: 88,
        at: reduced ? 0.04 : 0.175,
        dur: 0.09,
        attack: 0.003,
        gain: 0.22,
      });
      playNoise(audio, {
        pink: true,
        freq: 380,
        q: 2.8,
        at: reduced ? 0.042 : 0.178,
        dur: 0.03,
        attack: 0.002,
        gain: 0.16,
      });
      break;
    }
    case "flip-to-light": {
      if (!reduced) {
        playNoise(audio, {
          pink: true,
          freq: 320,
          freqTo: 1680,
          q: 1.5,
          dur: 0.22,
          peakAt: 0.07,
          gain: 0.16,
        });
      }
      playNoise(audio, {
        pink: false,
        freq: 1950,
        q: 3.2,
        at: 0.015,
        dur: 0.018,
        attack: 0.002,
        gain: 0.09,
      });
      playTone(audio, {
        type: "sine",
        freq: 587.33 * j,
        at: 0.035,
        dur: reduced ? 0.12 : 0.21,
        attack: 0.006,
        gain: 0.14,
        wet: 0.9,
      });
      playTone(audio, {
        type: "sine",
        freq: 880 * j,
        at: 0.082,
        dur: reduced ? 0.12 : 0.22,
        attack: 0.006,
        gain: 0.12,
        wet: 1.0,
      });
      break;
    }
    case "flip-back": {
      if (!reduced) {
        playNoise(audio, {
          pink: true,
          freq: 260,
          freqTo: 1150,
          q: 1.6,
          dur: 0.34,
          peakAt: 0.14,
          gain: 0.18,
        });
      }
      [293.66, 440, 587.33].forEach((freq, index) => {
        playTone(audio, {
          type: "triangle",
          freq: freq * j,
          at: (reduced ? 0.02 : 0.07) + index * 0.068,
          dur: reduced ? 0.14 : 0.26,
          attack: 0.006,
          gain: 0.14 - index * 0.015,
          lpFreq: 2600,
          wet: 1.0,
        });
      });
      break;
    }
    case "search-open": {
      playNoise(audio, { pink: true, freq: 1450, q: 2.2, dur: 0.024, attack: 0.002, gain: 0.11 });
      playTone(audio, { type: "sine", freq: 740 * j, dur: 0.055, attack: 0.003, gain: 0.12 });
      playTone(audio, {
        type: "sine",
        freq: 880 * j,
        at: 0.032,
        dur: 0.078,
        attack: 0.003,
        gain: 0.13,
        wet: 0.5,
      });
      break;
    }
    case "search-close": {
      playTone(audio, {
        type: "sine",
        freq: 620 * j,
        freqTo: 440,
        dur: 0.068,
        attack: 0.003,
        gain: 0.11,
      });
      playNoise(audio, {
        pink: true,
        freq: 820,
        q: 2.2,
        at: 0.012,
        dur: 0.022,
        attack: 0.002,
        gain: 0.08,
      });
      break;
    }
    case "search-tick": {
      playNoise(audio, {
        pink: false,
        freq: 2250 * j,
        q: 4.0,
        dur: 0.012,
        attack: 0.001,
        gain: 0.085,
      });
      playTone(audio, {
        type: "sine",
        freq: 1180 * j,
        freqTo: 720,
        dur: 0.015,
        attack: 0.001,
        gain: 0.07,
      });
      break;
    }
    case "search-confirm": {
      playNoise(audio, { pink: false, freq: 1650, q: 3.0, dur: 0.013, attack: 0.001, gain: 0.1 });
      playTone(audio, { type: "sine", freq: 587.33 * j, dur: 0.045, attack: 0.002, gain: 0.13 });
      playTone(audio, {
        type: "sine",
        freq: 880 * j,
        at: 0.022,
        dur: 0.052,
        attack: 0.002,
        gain: 0.11,
        wet: 0.4,
      });
      break;
    }
    case "menu-open": {
      playNoise(audio, {
        pink: true,
        freq: 600,
        freqTo: 1480,
        q: 1.7,
        dur: 0.06,
        peakAt: 0.015,
        gain: 0.14,
      });
      playTone(audio, {
        type: "triangle",
        freq: 320 * j,
        freqTo: 470,
        dur: 0.075,
        attack: 0.004,
        gain: 0.11,
        lpFreq: 1600,
      });
      break;
    }
    case "menu-close": {
      playNoise(audio, {
        pink: true,
        freq: 1120,
        freqTo: 460,
        q: 1.8,
        dur: 0.048,
        peakAt: 0.01,
        gain: 0.12,
      });
      playTone(audio, {
        type: "triangle",
        freq: 390 * j,
        freqTo: 235,
        dur: 0.06,
        attack: 0.003,
        gain: 0.1,
        lpFreq: 1200,
      });
      break;
    }
    case "pill-switch": {
      playTone(audio, {
        type: "sine",
        freq: 540 * j,
        freqTo: 920 * j,
        dur: 0.026,
        attack: 0.002,
        gain: 0.12,
      });
      playNoise(audio, {
        pink: false,
        freq: 2550 * j,
        q: 3.6,
        at: 0.004,
        dur: 0.013,
        attack: 0.001,
        gain: 0.095,
      });
      break;
    }
    case "sound-on": {
      playTone(audio, {
        type: "sine",
        freq: 587.33,
        dur: 0.095,
        attack: 0.003,
        gain: 0.14,
        wet: 0.7,
      });
      playTone(audio, {
        type: "sine",
        freq: 880,
        at: 0.052,
        dur: 0.12,
        attack: 0.003,
        gain: 0.14,
        wet: 0.9,
      });
      break;
    }
    case "sound-off": {
      playTone(audio, {
        type: "triangle",
        freq: 440,
        freqTo: 293.66,
        dur: 0.105,
        attack: 0.004,
        gain: 0.13,
        lpFreq: 950,
      });
      playNoise(audio, {
        pink: true,
        freq: 720,
        freqTo: 300,
        q: 2.0,
        dur: 0.05,
        attack: 0.003,
        gain: 0.09,
      });
      break;
    }
    case "copy-ok": {
      playTone(audio, { type: "sine", freq: 659.25 * j, dur: 0.042, attack: 0.002, gain: 0.13 });
      playNoise(audio, { pink: false, freq: 2450, q: 3.5, dur: 0.012, attack: 0.001, gain: 0.09 });
      playTone(audio, {
        type: "sine",
        freq: 987.77 * j,
        at: 0.048,
        dur: 0.072,
        attack: 0.002,
        gain: 0.12,
        wet: 0.6,
      });
      break;
    }
    case "copy-err": {
      playTone(audio, {
        type: "triangle",
        freq: 215,
        freqTo: 185,
        dur: 0.055,
        attack: 0.003,
        gain: 0.16,
        lpFreq: 560,
      });
      playTone(audio, {
        type: "triangle",
        freq: 175,
        freqTo: 148,
        at: 0.068,
        dur: 0.065,
        attack: 0.003,
        gain: 0.15,
        lpFreq: 520,
      });
      break;
    }
    case "highlight-add": {
      playNoise(audio, {
        pink: true,
        freq: 1350,
        freqTo: 2150,
        q: 3.2,
        dur: 0.125,
        peakAt: 0.032,
        gain: 0.22,
      });
      playNoise(audio, {
        pink: true,
        freq: 3100,
        freqTo: 2600,
        q: 2.5,
        at: 0.01,
        dur: 0.11,
        peakAt: 0.03,
        gain: 0.12,
      });
      playTone(audio, {
        type: "sine",
        freq: 740 * j,
        at: 0.105,
        dur: 0.038,
        attack: 0.003,
        gain: 0.06,
      });
      break;
    }
    case "highlight-remove": {
      playNoise(audio, {
        pink: true,
        freq: 1900,
        freqTo: 760,
        q: 2.6,
        dur: 0.075,
        peakAt: 0.015,
        gain: 0.17,
      });
      break;
    }
    case "shutter-open": {
      playNoise(audio, {
        pink: false,
        freq: 1850 * j,
        q: 2.5,
        dur: 0.018,
        attack: 0.001,
        gain: 0.22,
      });
      playTone(audio, {
        type: "sine",
        freq: 240,
        freqTo: 95,
        dur: 0.025,
        attack: 0.001,
        gain: 0.18,
      });
      playNoise(audio, {
        pink: false,
        freq: 3450 * j,
        q: 3.0,
        at: 0.028,
        dur: 0.02,
        attack: 0.001,
        gain: 0.18,
      });
      playTone(audio, {
        type: "triangle",
        freq: 640 * j,
        freqTo: 320,
        at: 0.028,
        dur: 0.028,
        attack: 0.001,
        gain: 0.09,
      });
      break;
    }
    case "photo-step": {
      playNoise(audio, {
        pink: false,
        freq: 2150 * j,
        q: 3.8,
        dur: 0.014,
        attack: 0.001,
        gain: 0.12,
      });
      playNoise(audio, {
        pink: true,
        freq: 980,
        freqTo: 1380,
        q: 2.2,
        at: 0.01,
        dur: 0.04,
        attack: 0.005,
        gain: 0.11,
      });
      break;
    }
    case "agent-open": {
      [440, 659.25, 880].forEach((freq, index) => {
        playTone(audio, {
          type: "triangle",
          freq,
          at: index * 0.026,
          dur: 0.065,
          attack: 0.002,
          gain: 0.11,
          lpFreq: 2400,
        });
      });
      break;
    }
    case "agent-close": {
      playTone(audio, {
        type: "triangle",
        freq: 659.25,
        freqTo: 392,
        dur: 0.078,
        attack: 0.003,
        gain: 0.11,
        lpFreq: 1800,
      });
      break;
    }
    case "stamp-collect": {
      playTone(audio, {
        type: "sine",
        freq: 160,
        freqTo: 58,
        dur: 0.065,
        attack: 0.002,
        gain: 0.34,
      });
      playNoise(audio, {
        pink: true,
        filter: "lowpass",
        freq: 440,
        dur: 0.045,
        attack: 0.002,
        gain: 0.24,
      });
      playNoise(audio, {
        pink: true,
        freq: 1650,
        q: 2.5,
        at: 0.056,
        dur: 0.026,
        attack: 0.003,
        gain: 0.075,
      });
      [587.33, 739.99, 880].forEach((freq, index) => {
        playTone(audio, {
          type: "sine",
          freq,
          at: 0.082 + index * 0.036,
          dur: 0.28,
          attack: 0.004,
          gain: 0.13 - index * 0.012,
          wet: 1.0,
        });
        playTone(audio, {
          type: "triangle",
          freq: freq * 2,
          at: 0.082 + index * 0.036,
          dur: 0.11,
          attack: 0.003,
          gain: 0.032,
          lpFreq: 3800,
        });
      });
      break;
    }
    case "stamp-book-open": {
      playNoise(audio, {
        pink: true,
        freq: 520,
        freqTo: 1320,
        q: 1.5,
        dur: 0.11,
        peakAt: 0.04,
        gain: 0.18,
      });
      playTone(audio, {
        type: "sine",
        freq: 230,
        freqTo: 150,
        at: 0.075,
        dur: 0.055,
        attack: 0.004,
        gain: 0.12,
      });
      break;
    }
    case "plane-roll": {
      if (reduced) {
        playTone(audio, { type: "sine", freq: 587.33, dur: 0.09, attack: 0.004, gain: 0.12 });
        break;
      }
      const { ctx } = audio;
      const t0 = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = audio.pinkBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 2.1;
      bp.frequency.setValueAtTime(260, t0);
      bp.frequency.exponentialRampToValueAtTime(1280, t0 + 0.24);
      bp.frequency.exponentialRampToValueAtTime(310, t0 + 0.52);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.24, t0 + 0.21);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.54);
      src.connect(bp);
      bp.connect(env);
      env.connect(audio.dry);
      src.start(t0, 0, 0.56);

      const prop = ctx.createOscillator();
      prop.type = "triangle";
      prop.frequency.setValueAtTime(96, t0);
      prop.frequency.exponentialRampToValueAtTime(148, t0 + 0.23);
      prop.frequency.exponentialRampToValueAtTime(88, t0 + 0.52);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 420;
      const am = ctx.createGain();
      am.gain.value = 0.07;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 26;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.032;
      lfo.connect(lfoDepth);
      lfoDepth.connect(am.gain);
      const pEnv = ctx.createGain();
      pEnv.gain.setValueAtTime(0.0001, t0);
      pEnv.gain.linearRampToValueAtTime(1, t0 + 0.14);
      pEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.52);
      prop.connect(lp);
      lp.connect(am);
      am.connect(pEnv);
      pEnv.connect(audio.dry);
      prop.start(t0);
      lfo.start(t0);
      prop.stop(t0 + 0.55);
      lfo.stop(t0 + 0.55);
      break;
    }
    case "snow-shake": {
      if (reduced) {
        break;
      }
      playNoise(audio, {
        pink: true,
        freq: 2050 * j,
        freqTo: 720,
        q: 1.15,
        dur: 0.24,
        peakAt: 0.022,
        gain: 0.14,
        wet: 0.35,
      });
      playTone(audio, {
        type: "sine",
        freq: 1520 * j,
        freqTo: 1020,
        at: 0.01,
        dur: 0.11,
        attack: 0.008,
        gain: 0.028,
        wet: 0.5,
      });
      break;
    }
    case "sunset-on": {
      [293.66, 440, 659.25, 739.99].forEach((freq, index) => {
        playTone(audio, {
          type: "sine",
          freq,
          at: index * 0.028,
          dur: reduced ? 0.18 : 0.34,
          attack: 0.035,
          gain: 0.085,
          wet: 1.2,
        });
      });
      break;
    }
    case "sunset-off": {
      playTone(audio, { type: "sine", freq: 440, dur: 0.12, attack: 0.008, gain: 0.1, wet: 0.7 });
      playTone(audio, {
        type: "sine",
        freq: 587.33,
        at: 0.045,
        dur: 0.14,
        attack: 0.008,
        gain: 0.1,
        wet: 0.8,
      });
      break;
    }
    case "radio-tune": {
      playNoise(audio, { pink: false, freq: 1750, q: 3.4, dur: 0.015, attack: 0.001, gain: 0.14 });
      const { ctx } = audio;
      const t0 = ctx.currentTime + 0.012;
      const src = ctx.createBufferSource();
      src.buffer = audio.whiteBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 3.2;
      bp.frequency.setValueAtTime(1850, t0);
      bp.frequency.exponentialRampToValueAtTime(3400, t0 + 0.05);
      bp.frequency.exponentialRampToValueAtTime(1400, t0 + 0.105);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.11, t0 + 0.022);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.105);
      src.connect(bp);
      bp.connect(env);
      env.connect(audio.dry);
      src.start(t0, Math.random() * 0.15, 0.12);
      playTone(audio, {
        type: "sine",
        freq: 1174.66,
        at: 0.105,
        dur: 0.07,
        attack: 0.003,
        gain: 0.07,
        wet: 0.7,
      });
      break;
    }
    case "record-shuffle": {
      playNoise(audio, { pink: false, freq: 1050, q: 3.2, dur: 0.018, attack: 0.001, gain: 0.14 });
      playTone(audio, {
        type: "sine",
        freq: 340,
        freqTo: 220,
        dur: 0.032,
        attack: 0.002,
        gain: 0.11,
      });
      if (!reduced) {
        playNoise(audio, {
          pink: true,
          freq: 720,
          freqTo: 1080,
          q: 2.0,
          at: 0.08,
          dur: 0.26,
          peakAt: 0.1,
          gain: 0.09,
        });
      }
      playTone(audio, {
        type: "sine",
        freq: 128,
        freqTo: 58,
        at: reduced ? 0.05 : 0.37,
        dur: 0.065,
        attack: 0.002,
        gain: 0.24,
      });
      playNoise(audio, {
        pink: false,
        freq: 2800,
        q: 4.0,
        at: reduced ? 0.056 : 0.376,
        dur: 0.012,
        attack: 0.001,
        gain: 0.08,
      });
      break;
    }
    case "pond-ripple": {
      const base = 460 + Math.random() * 170;
      playTone(audio, {
        type: "sine",
        freq: base,
        freqTo: base * 1.88,
        dur: 0.095,
        attack: 0.005,
        gain: 0.16,
        wet: 0.85,
      });
      break;
    }
    case "pond-catch": {
      playNoise(audio, {
        pink: true,
        freq: 880,
        freqTo: 2450,
        q: 2.0,
        dur: 0.11,
        peakAt: 0.02,
        gain: 0.18,
      });
      [392, 493.88, 587.33, 783.99].forEach((freq, index) => {
        playTone(audio, {
          type: "sine",
          freq,
          at: 0.05 + index * 0.052,
          dur: 0.18,
          attack: 0.004,
          gain: 0.12,
          wet: 0.9,
        });
      });
      break;
    }
    case "cheek-boing": {
      const { ctx } = audio;
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(215 * j, t0);
      osc.frequency.linearRampToValueAtTime(365 * j, t0 + 0.045);
      osc.frequency.linearRampToValueAtTime(265 * j, t0 + 0.095);
      osc.frequency.linearRampToValueAtTime(325 * j, t0 + 0.14);
      osc.frequency.linearRampToValueAtTime(290 * j, t0 + 0.195);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1150;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.22, t0 + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      osc.connect(lp);
      lp.connect(env);
      env.connect(audio.dry);
      osc.start(t0);
      osc.stop(t0 + 0.24);
      break;
    }
    case "dial-detent": {
      playNoise(audio, {
        pink: false,
        freq: 3250 * j,
        q: 4.5,
        dur: 0.008,
        attack: 0.001,
        gain: 0.11,
      });
      playTone(audio, {
        type: "sine",
        freq: 1480 * j,
        freqTo: 1120,
        dur: 0.015,
        attack: 0.001,
        gain: 0.065,
      });
      break;
    }
  }

  return true;
}

export function resetSoundEngineForTest(): void {
  if (bus) {
    void bus.ctx.close().catch(() => {});
    bus = null;
  }
  lastPlayedAt.clear();
}
