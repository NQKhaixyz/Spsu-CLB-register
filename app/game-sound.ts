"use client";

import { useSyncExternalStore } from "react";

export type GameSound = "dice" | "step" | "card" | "chip" | "gain" | "loss" | "deal" | "tick" | "coin" | "place" | "trap" | "cock" | "click" | "hop" | "bonk" | "flip" | "fanfare" | "plink";
type Tone = readonly [offset: number, duration: number, startHz: number, endHz: number, volume: number, wave: OscillatorType];
type Noise = readonly [offset: number, duration: number, frequency: number, volume: number];
const cues: Record<GameSound, { tones?: readonly Tone[]; noise?: readonly Noise[] }> = {
  dice: {
    tones: [[.015, .07, 295, 147, .07, "triangle"], [.092, .065, 350, 171, .06, "triangle"],
      [.164, .045, 281, 108, .045, "sine"]],
    noise: [[0, .055, 1400, .22], [.081, .052, 1900, .19], [.15, .04, 1100, .15]],
  },
  step: { tones: [[0, .05, 282, 136, .05, "triangle"]] },
  card: { tones: [[.065, .06, 446, 224, .028, "triangle"]], noise: [[0, .12, 2380, .14]] },
  chip: { tones: [[0, .044, 1260, 1048, .07, "triangle"], [.014, .09, 1580, 1490, .032, "sine"]],
    noise: [[0, .039, 3900, .095]] },
  gain: { tones: [[0, .13, 523.25, 523.25, .058, "sine"], [.069, .16, 659.25, 659.25, .065, "sine"],
    [.142, .2, 783.99, 783.99, .058, "triangle"]] },
  loss: { tones: [[0, .14, 347, 277, .053, "triangle"], [.11, .2, 233, 176, .048, "sine"]] },
  deal: { tones: [[.022, .047, 438, 290, .023, "triangle"]], noise: [[0, .061, 2860, .13]] },
  tick: { tones: [[0, .026, 980, 560, .038, "triangle"]], noise: [[0, .018, 3400, .06]] },
  coin: {
    tones: [[0, .09, 1680, 1520, .055, "sine"], [.05, .14, 2240, 2080, .045, "sine"], [.12, .16, 1890, 1760, .035, "triangle"]],
    noise: [[0, .04, 4800, .07]],
  },
  place: { tones: [[0, .055, 360, 175, .065, "triangle"]], noise: [[0, .03, 1600, .11]] },
  trap: {
    tones: [[0, .18, 195, 72, .11, "sawtooth"], [.06, .28, 138, 52, .09, "triangle"]],
    noise: [[0, .16, 640, .24]],
  },
  cock: {
    tones: [[0, .025, 1950, 1420, .055, "triangle"], [.058, .032, 2480, 1680, .068, "triangle"]],
    noise: [[0, .018, 4200, .14], [.055, .024, 5200, .18]],
  },
  click: {
    tones: [[0, .022, 2900, 1180, .085, "triangle"], [.012, .048, 1640, 920, .042, "sine"]],
    noise: [[0, .02, 5600, .24], [.014, .028, 3200, .12]],
  },
  hop: {
    tones: [[0, .065, 520, 790, .06, "sine"], [.045, .055, 790, 660, .04, "triangle"]],
    noise: [[0, .02, 2200, .05]],
  },
  bonk: {
    tones: [[0, .09, 480, 165, .085, "triangle"], [.06, .14, 720, 310, .06, "sine"]],
    noise: [[0, .06, 1200, .18]],
  },
  flip: {
    tones: [[.018, .055, 620, 340, .045, "triangle"]],
    noise: [[0, .085, 3100, .18]],
  },
  fanfare: {
    tones: [
      [0, .14, 523.25, 523.25, .06, "triangle"],
      [.08, .15, 659.25, 659.25, .06, "triangle"],
      [.16, .18, 783.99, 783.99, .065, "sine"],
      [.24, .34, 1046.5, 1046.5, .07, "sine"],
    ],
  },
  plink: {
    tones: [[0, .055, 880, 1180, .034, "sine"]],
    noise: [[0, .016, 4200, .04]],
  },
};

const preferenceKey = "nhip-doi:game-sound";
const preferenceEvent = "nhip-doi:game-sound-change";
const defaultEnabled = () => true;
let memoryPreference = true;
let audio: AudioContext | undefined;
let master: GainNode | undefined;
let paper: AudioBuffer | undefined;
let resuming: Promise<void> | undefined;

function getEnabled() {
  try {
    const value = window.localStorage.getItem(preferenceKey);
    return value === null ? memoryPreference : value === "on";
  } catch {
    return memoryPreference;
  }
}

function setOutput() {
  if (audio && master && audio.state !== "closed") {
    master.gain.setValueAtTime(getEnabled() ? .7 : 0, audio.currentTime);
  }
}

function subscribe(notify: () => void) {
  function changed(event: Event) {
    if (event instanceof StorageEvent && event.key !== null && event.key !== preferenceKey) return;
    setOutput();
    notify();
  }
  window.addEventListener("storage", changed);
  window.addEventListener(preferenceEvent, changed);
  return () => {
    window.removeEventListener("storage", changed);
    window.removeEventListener(preferenceEvent, changed);
  };
}

function unlock() {
  if (typeof window === "undefined" || !getEnabled() || window.navigator.userActivation?.isActive === false) return;
  try {
    const Audio = window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    if (!audio || audio.state === "closed") {
      audio = new Audio();
      master = audio.createGain();
      master.connect(audio.destination);
      paper = undefined;
      setOutput();
    }
    if (audio.state !== "running") {
      const request = audio.resume().catch(() => {});
      resuming = request;
      void request.finally(() => { if (resuming === request) resuming = undefined; });
    }
  } catch {
    // Browsers can refuse sound based on device state or permissions.
  }
}

function envelope(context: AudioContext, output: GainNode, from: number, duration: number, volume: number) {
  const gain = context.createGain();
  gain.gain.setValueAtTime(.0001, from);
  gain.gain.linearRampToValueAtTime(volume, from + .004);
  gain.gain.exponentialRampToValueAtTime(.0001, from + duration);
  gain.connect(output);
  return gain;
}

function synthesize(context: AudioContext, output: GainNode, cue: GameSound) {
  const start = context.currentTime + .001;
  for (const [offset, duration, from, to, volume, wave] of cues[cue].tones ?? []) {
    const time = start + offset;
    const tone = context.createOscillator();
    const gain = envelope(context, output, time, duration, volume);
    tone.type = wave;
    tone.frequency.setValueAtTime(from, time);
    tone.frequency.exponentialRampToValueAtTime(to, time + duration);
    tone.connect(gain);
    tone.onended = () => { tone.disconnect(); gain.disconnect(); };
    tone.start(time);
    tone.stop(time + duration);
  }
  for (const [offset, duration, frequency, volume] of cues[cue].noise ?? []) {
    if (!paper) {
      paper = context.createBuffer(1, context.sampleRate / 4, context.sampleRate);
      const samples = paper.getChannelData(0);
      for (let index = 0; index < samples.length; index++) samples[index] = 2 * Math.random() - 1;
    }
    const time = start + offset;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = envelope(context, output, time, duration, volume);
    source.buffer = paper;
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = .8;
    source.connect(filter);
    filter.connect(gain);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
    source.start(time, 0, duration);
  }
}

function play(cue: GameSound) {
  if (typeof document === "undefined" || document.hidden || !getEnabled()) return;
  const context = audio, output = master;
  if (!context || !output) return;
  const now = Date.now();
  function start() {
    if (context?.state !== "running" || !output || document.hidden || !getEnabled() || Date.now() - now > 750) return;
    try { synthesize(context, output, cue); } catch { /* Keep game controls available when audio fails. */ }
  }
  if (context.state === "running") start();
  else if (resuming) void resuming.then(start);
}

function toggle() {
  memoryPreference = !getEnabled();
  try { window.localStorage.setItem(preferenceKey, memoryPreference ? "on" : "off"); } catch { /* In-memory preference is enough. */ }
  setOutput();
  window.dispatchEvent(new Event(preferenceEvent));
  if (memoryPreference) unlock();
}

const plinkNotes = [523.25, 587.33, 659.25, 783.99, 880, 987.77, 1046.5, 1174.66, 1318.51];

function playPlink(rowIndex: number, totalRows: number) {
  if (typeof document === "undefined" || document.hidden || !getEnabled()) return;
  const context = audio, output = master;
  if (!context || !output || context.state !== "running") return;
  try {
    const ratio = totalRows > 1 ? Math.max(0, Math.min(1, rowIndex / (totalRows - 1))) : 0.5;
    const note = plinkNotes[Math.min(plinkNotes.length - 1, Math.floor(ratio * plinkNotes.length))];
    const start = context.currentTime + .001;
    const tone = context.createOscillator();
    const gain = envelope(context, output, start, .048, .026);
    tone.type = "triangle";
    tone.frequency.setValueAtTime(note, start);
    tone.frequency.exponentialRampToValueAtTime(note * 1.06, start + .045);
    tone.connect(gain);
    tone.onended = () => { tone.disconnect(); gain.disconnect(); };
    tone.start(start);
    tone.stop(start + .048);
  } catch {
    // Keep drop animations smooth if audio is busy.
  }
}

export function useGameSound() {
  const enabled = useSyncExternalStore(subscribe, getEnabled, defaultEnabled);
  return { enabled, toggle, play, playPlink, unlock };
}
