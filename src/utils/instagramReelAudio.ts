import type { ReelMusicTrackId } from './instagramReels';

const SAMPLE_RATE = 48_000;

interface ChordProgression {
  chords: number[][];
  bpm: number;
  wave: OscillatorType;
  padGain: number;
  pulseFreq: number;
  pulseGain: number;
  cutoffHz: number;
}

const TRACK_CONFIGS: Record<Exclude<ReelMusicTrackId, 'none'>, ChordProgression> = {
  upbeat_modern: {
    chords: [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 392.0], // G6
    ],
    bpm: 112,
    wave: 'triangle',
    padGain: 0.14,
    pulseFreq: 130.81,
    pulseGain: 0.12,
    cutoffHz: 1850,
  },
  luxury_ambient: {
    chords: [
      [146.83, 220.0, 261.63, 329.63], // Dm7
      [164.81, 246.94, 293.66, 392.0], // Em7
      [174.61, 220.0, 261.63, 349.23], // Fmaj7
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
    ],
    bpm: 84,
    wave: 'sine',
    padGain: 0.16,
    pulseFreq: 73.42,
    pulseGain: 0.08,
    cutoffHz: 950,
  },
  minimal_lofi: {
    chords: [
      [196.0, 246.94, 293.66, 369.99], // Gmaj7
      [164.81, 196.0, 246.94, 293.66], // Em7
      [130.81, 164.81, 196.0, 246.94], // Cmaj7
      [146.83, 185.0, 220.0, 261.63], // D7
    ],
    bpm: 92,
    wave: 'triangle',
    padGain: 0.12,
    pulseFreq: 98.0,
    pulseGain: 0.09,
    cutoffHz: 1200,
  },
  warm_pulse: {
    chords: [
      [220.0, 277.18, 329.63, 415.3], // Amaj7
      [185.0, 220.0, 277.18, 329.63], // F#m7
      [146.83, 185.0, 220.0, 277.18], // Dmaj7
      [164.81, 207.65, 246.94, 329.63], // E6
    ],
    bpm: 104,
    wave: 'triangle',
    padGain: 0.13,
    pulseFreq: 110.0,
    pulseGain: 0.11,
    cutoffHz: 1550,
  },
};

/**
 * Generates an original, royalty-free, commercial-use stereo PCM background track
 * directly in the browser using OfflineAudioContext (zero external downloads, zero cost).
 */
export async function synthesizeReelAudioBuffer(params: {
  trackId: ReelMusicTrackId;
  durationSec: number;
  volume: number;
  sampleRate?: number;
}): Promise<AudioBuffer | null> {
  if (params.trackId === 'none' || params.volume <= 0.001) {
    return null;
  }
  const OfflineCtx =
    typeof window !== 'undefined'
      ? window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext
      : undefined;
  if (!OfflineCtx) {
    return null;
  }

  const config = TRACK_CONFIGS[params.trackId] || TRACK_CONFIGS.upbeat_modern;
  const sampleRate = params.sampleRate ?? SAMPLE_RATE;
  const durationSec = Math.max(3, params.durationSec);
  const frameCount = Math.ceil(durationSec * sampleRate);
  const offline = new OfflineCtx(2, frameCount, sampleRate);

  const masterGain = offline.createGain();
  const safeVol = Math.max(0, Math.min(1, params.volume));
  // Gentle fade-in (0.45s) and smooth outro fade-out (0.9s)
  masterGain.gain.setValueAtTime(0.0001, 0);
  masterGain.gain.linearRampToValueAtTime(safeVol * 0.85, Math.min(0.45, durationSec * 0.15));
  masterGain.gain.setValueAtTime(
    safeVol * 0.85,
    Math.max(0.5, durationSec - 0.9)
  );
  masterGain.gain.exponentialRampToValueAtTime(0.0001, durationSec);

  const filter = offline.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(config.cutoffHz, 0);
  filter.Q.setValueAtTime(0.8, 0);

  filter.connect(masterGain);
  masterGain.connect(offline.destination);

  const beatSec = 60 / config.bpm;
  const barSec = beatSec * 4;
  const numBars = Math.ceil(durationSec / barSec);

  for (let bar = 0; bar < numBars; bar += 1) {
    const chord = config.chords[bar % config.chords.length];
    const barStart = bar * barSec;
    const barEnd = Math.min(durationSec, barStart + barSec);
    if (barStart >= durationSec) break;

    // Warm harmonic chord pad
    for (let i = 0; i < chord.length; i += 1) {
      const osc = offline.createOscillator();
      const noteGain = offline.createGain();
      osc.type = i % 2 === 0 ? config.wave : 'sine';
      osc.frequency.setValueAtTime(chord[i], barStart);
      // Slight stereo warmth via subtle detune
      osc.detune.setValueAtTime((i - 1.5) * 4, barStart);

      noteGain.gain.setValueAtTime(0.0001, barStart);
      noteGain.gain.linearRampToValueAtTime(
        config.padGain / chord.length,
        Math.min(barEnd, barStart + 0.35)
      );
      noteGain.gain.setValueAtTime(
        (config.padGain / chord.length) * 0.85,
        Math.max(barStart + 0.4, barEnd - 0.35)
      );
      noteGain.gain.exponentialRampToValueAtTime(0.0001, barEnd);

      osc.connect(noteGain);
      noteGain.connect(filter);
      osc.start(barStart);
      osc.stop(barEnd + 0.02);
    }

    // Soft rhythmic bass/pluck pulse every 2 beats
    for (let beat = 0; beat < 4; beat += 1) {
      const t = barStart + beat * beatSec;
      if (t >= durationSec) break;

      const isAccent = beat === 0 || beat === 2;
      const pluck = offline.createOscillator();
      const pluckGain = offline.createGain();
      pluck.type = 'sine';
      const baseFreq = isAccent ? config.pulseFreq : chord[beat % chord.length] / 2;
      pluck.frequency.setValueAtTime(baseFreq, t);
      pluck.frequency.exponentialRampToValueAtTime(baseFreq * 0.995, Math.min(durationSec, t + 0.25));

      const amp = isAccent ? config.pulseGain : config.pulseGain * 0.48;
      pluckGain.gain.setValueAtTime(0.0001, t);
      pluckGain.gain.linearRampToValueAtTime(amp, Math.min(durationSec, t + 0.02));
      pluckGain.gain.exponentialRampToValueAtTime(0.0001, Math.min(durationSec, t + beatSec * 0.72));

      pluck.connect(pluckGain);
      pluckGain.connect(filter);
      pluck.start(t);
      pluck.stop(Math.min(durationSec, t + beatSec * 0.78));
    }
  }

  return offline.startRendering();
}

let previewAudioCtx: AudioContext | null = null;
let previewSource: AudioBufferSourceNode | null = null;

export function stopReelMusicPreview() {
  try {
    previewSource?.stop();
  } catch {
    // Already stopped
  }
  previewSource = null;
}

export async function playReelMusicPreview(params: {
  trackId: ReelMusicTrackId;
  volume: number;
}): Promise<boolean> {
  stopReelMusicPreview();
  if (params.trackId === 'none' || params.volume <= 0.001) return false;
  try {
    const buffer = await synthesizeReelAudioBuffer({
      trackId: params.trackId,
      durationSec: 8,
      volume: params.volume,
    });
    if (!buffer) return false;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    if (!previewAudioCtx) {
      previewAudioCtx = new AudioCtx();
    }
    if (previewAudioCtx.state === 'suspended') {
      await previewAudioCtx.resume();
    }
    const src = previewAudioCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(previewAudioCtx.destination);
    src.start(0);
    previewSource = src;
    src.onended = () => {
      if (previewSource === src) previewSource = null;
    };
    return true;
  } catch {
    return false;
  }
}
