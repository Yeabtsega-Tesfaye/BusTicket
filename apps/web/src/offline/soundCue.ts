let sharedAudioCtx: AudioContext | null = null;

function getOrResumeAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => undefined);
  }
  return sharedAudioCtx;
}

function playToneSequence(
  notes: Array<{ freq: number; delaySec: number; durationSec: number; wave: OscillatorType }>,
): void {
  const ctx = getOrResumeAudioContext();
  if (!ctx) {
    return;
  }
  const baseTime = ctx.currentTime;
  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = note.wave;
    osc.frequency.setValueAtTime(note.freq, baseTime + note.delaySec);
    gain.gain.setValueAtTime(0.001, baseTime + note.delaySec);
    gain.gain.exponentialRampToValueAtTime(0.18, baseTime + note.delaySec + 0.02);
    gain.gain.exponentialRampToValueAtTime(
      0.001,
      baseTime + note.delaySec + note.durationSec,
    );
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(baseTime + note.delaySec);
    osc.stop(baseTime + note.delaySec + note.durationSec + 0.01);
  }
}

/**
 * Plays unmistakable non-visual audio feedback for VALID vs INVALID ticket scans (`FR-105`).
 */
export function playScanAudioCue(valid: boolean, muted: boolean): void {
  if (muted) {
    return;
  }
  try {
    if (valid) {
      playToneSequence([
        { freq: 523.25, delaySec: 0, durationSec: 0.11, wave: 'sine' },
        { freq: 783.99, delaySec: 0.12, durationSec: 0.16, wave: 'sine' },
      ]);
    } else {
      playToneSequence([
        { freq: 220, delaySec: 0, durationSec: 0.16, wave: 'sawtooth' },
        { freq: 164.81, delaySec: 0.17, durationSec: 0.22, wave: 'sawtooth' },
      ]);
    }
  } catch {
    // Ignore blocked audio contexts in automated headless runs
  }
}
