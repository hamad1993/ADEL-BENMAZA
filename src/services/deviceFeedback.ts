import type { ResolvedTheme } from '../types';

export function getSystemColorScheme(): ResolvedTheme {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function triggerHaptic(type: 'tap' | 'success' | 'warning' = 'tap'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    if (type === 'success') {
      navigator.vibrate([12, 24, 16]);
    } else if (type === 'warning') {
      navigator.vibrate(25);
    } else {
      navigator.vibrate(8);
    }
  } catch {
    // Graceful no-op when Vibration API is restricted
  }
}

let sharedAudioCtx: AudioContext | null = null;

/**
 * Plays subtle UI sound feedback only when invoked directly from user interaction.
 */
export function playInteractionSound(kind: 'tap' | 'success' = 'tap'): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.type = 'sine';
    const now = sharedAudioCtx.currentTime;
    if (kind === 'success') {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    } else {
      osc.frequency.setValueAtTime(420, now);
      gain.gain.setValueAtTime(0.02, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    }
  } catch {
    // Graceful no-op if Web Audio is unavailable
  }
}
