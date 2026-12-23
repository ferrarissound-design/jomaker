// Keep the music position through pauses and mute changes. The large track is
// only requested when an unmuted player starts their first game.
const SOUND_KEY = 'jomaker.sound';
const MUSIC_VOLUME = 0.27;
const DUCKED_VOLUME = 0.16;

let enabled = true;
try {
  enabled = localStorage.getItem(SOUND_KEY) !== 'off';
} catch {
  // Private browsing may only allow this preference to live for the session.
}
let playing = false;
let music, jump, stomp, context, synthBus, duckTimer;
let lastPlace = -Infinity;

export function soundEnabled() {
  return enabled;
}

export function toggleSound() {
  enabled = !enabled;
  try {
    localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off');
  } catch {
    // The mute switch must also work with storage disabled.
  }
  if (synthBus) synthBus.gain.value = enabled ? 1 : 0;
  if (!enabled) {
    pauseMusic();
    jump?.pause();
    stomp?.pause();
  } else {
    if (playing) startBgm();
    playClickSfx();
  }
  return enabled;
}

function prepareSynth() {
  if (!enabled) return null;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return null;
  try {
    if (!context || context.state === 'closed') {
      context = new Context();
      synthBus = context.createGain();
      synthBus.connect(context.destination);
    }
    if (context.state === 'suspended' || context.state === 'interrupted') {
      context.resume().catch(() => {});
    }
    return context;
  } catch {
    // Audio output can be unavailable even when Web Audio is supported.
    return null;
  }
}

function clip(src, volume) {
  const audio = new Audio(src);
  audio.volume = volume;
  return audio;
}

export function startBgm() {
  playing = true;
  if (!enabled) return;
  prepareSynth();
  jump ??= clip('./ジャンプ.mp3', 0.62);
  stomp ??= clip('./可愛く着地.mp3', 0.8);
  music ??= clip('./sunrise_at_pixel_peak.mp3', MUSIC_VOLUME);
  music.loop = true;
  music.volume = MUSIC_VOLUME;
  music.play().catch(() => {});
}

function pauseMusic() {
  clearTimeout(duckTimer);
  music?.pause();
}

export function stopBgm() {
  playing = false;
  pauseMusic();
}

function duck(duration) {
  if (!music || !enabled || !playing) return;
  clearTimeout(duckTimer);
  music.volume = DUCKED_VOLUME;
  duckTimer = setTimeout(() => {
    music.volume = MUSIC_VOLUME;
  }, duration);
}

function sample(audio, duration) {
  if (!enabled || !audio) return;
  duck(duration);
  audio.currentTime = 0;
  audio.play().catch(() => {});
}

function tone(type, from, to, duration, volume, delay = 0) {
  const ctx = prepareSynth();
  if (!ctx) return;
  const time = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, time);
  osc.frequency.exponentialRampToValueAtTime(to, time + duration);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(volume, time + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  osc.connect(gain);
  gain.connect(synthBus);
  osc.start(time);
  osc.stop(time + duration + 0.02);
}

function chime(notes, step, duration, volume) {
  notes.forEach((hz, i) => tone('triangle', hz, hz * 1.015, duration, volume, i * step));
}

export function playJumpSfx() {
  sample(jump, 500);
}

export function playStompSfx() {
  sample(stomp, 180);
}

export function playCoinSfx() {
  duck(130);
  tone('triangle', 920, 1460, 0.1, 0.22);
  tone('sine', 1460, 1880, 0.08, 0.12, 0.045);
}

export function playLandingSfx() {
  duck(100);
  tone('triangle', 260, 145, 0.095, 0.17);
  tone('square', 520, 280, 0.06, 0.055);
}

export function playGoalSfx() {
  duck(420);
  chime([523.25, 659.25, 783.99, 1046.5], 0.085, 0.14, 0.17);
}

export function playClickSfx() {
  tone('sine', 620, 880, 0.075, 0.085);
}

export function playSaveSfx() {
  chime([659.25, 987.77, 1318.51], 0.06, 0.16, 0.105);
}

export function playPlaceSfx() {
  const now = performance.now();
  if (!enabled || now - lastPlace < 80) return;
  lastPlace = now;
  tone('triangle', 490, 265, 0.09, 0.09);
}

export function playDeathSfx() {
  duck(360);
  tone('triangle', 392, 174, 0.19, 0.17);
  tone('triangle', 247, 98, 0.24, 0.14, 0.105);
}

export function playCheckpointSfx() {
  duck(250);
  chime([783.99, 1046.5, 1567.98], 0.058, 0.18, 0.135);
}
