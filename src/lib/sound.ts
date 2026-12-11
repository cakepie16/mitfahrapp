// Hupe ohne Audiodatei: zwei leicht verstimmte Töne über die Web Audio API.

let ctx: AudioContext | null = null;
const STUMM_KEY = 'mitfahr:hupe-stumm';

export function istStumm(): boolean {
  try {
    return localStorage.getItem(STUMM_KEY) === '1';
  } catch {
    return false;
  }
}

export function setzeStumm(stumm: boolean) {
  try {
    localStorage.setItem(STUMM_KEY, stumm ? '1' : '0');
  } catch {
    /* */
  }
}

function kontext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  return ctx;
}

/** Versucht, Ton freizuschalten. false = Browser verlangt erst eine Berührung. */
export async function tonBereit(): Promise<boolean> {
  const c = kontext();
  if (!c) return false;
  if (c.state === 'running') return true;
  try {
    await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 150))]);
  } catch {
    /* */
  }
  return (c.state as string) === 'running';
}

/** Doppeltes „Tröt-tröt“ */
export function hupen() {
  if (istStumm()) return;
  const c = kontext();
  if (!c || c.state !== 'running') return;
  const ausgang = c.createGain();
  ausgang.gain.value = 0.18;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1800;
  filter.connect(ausgang);
  ausgang.connect(c.destination);
  const t0 = c.currentTime + 0.02;
  for (const [start, dauer] of [
    [0, 0.16],
    [0.24, 0.32],
  ]) {
    for (const freq of [392, 494]) {
      const osz = c.createOscillator();
      osz.type = 'sawtooth';
      osz.frequency.value = freq;
      const g = c.createGain();
      g.gain.setValueAtTime(0, t0 + start);
      g.gain.linearRampToValueAtTime(0.5, t0 + start + 0.02);
      g.gain.setValueAtTime(0.5, t0 + start + dauer - 0.04);
      g.gain.linearRampToValueAtTime(0, t0 + start + dauer);
      osz.connect(g);
      g.connect(filter);
      osz.start(t0 + start);
      osz.stop(t0 + start + dauer + 0.02);
    }
  }
}
