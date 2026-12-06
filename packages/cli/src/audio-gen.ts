/**
 * Pure PCM 16-bit mono WAV synthesizer generating default offline-safe audio assets
 * for scaffolded starter workspaces (ambient loop, footstep, and obstacle bump SFX).
 */

function encodeMonoWav16(samples: Float32Array, sampleRate = 22050): Buffer {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM linear quantization
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  buf.writeUInt16LE(2, 32); // Block align
  buf.writeUInt16LE(16, 34); // Bits per sample
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

/** Synthesizes a seamless 3.2-second soft ambient pentatonic loop (`ambient-theme.wav`). */
export function generateAmbientThemeWav(): Buffer {
  const sampleRate = 22050;
  const durationSeconds = 3.2;
  const totalSamples = Math.floor(sampleRate * durationSeconds);
  const samples = new Float32Array(totalSamples);

  // Calm C-major pentatonic arpeggio notes (Hz) across 8 0.4s beats
  const notes = [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66];
  const beatLen = 0.4;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const beatIdx = Math.min(notes.length - 1, Math.floor(t / beatLen));
    const beatT = t - beatIdx * beatLen;
    const freq = notes[beatIdx] ?? 261.63;

    // Gentle soft-attack, exponential decay envelope + warm sub-octave pad
    const env = Math.min(1, beatT / 0.025) * Math.exp(-beatT * 4.5);
    const tone =
      Math.sin(2 * Math.PI * freq * t) * 0.65 + Math.sin(2 * Math.PI * (freq * 0.5) * t) * 0.35;

    // Crossfade boundary 20ms for click-free seamless looping
    const fadeEdge = 0.02;
    const loopFade =
      t < fadeEdge
        ? t / fadeEdge
        : t > durationSeconds - fadeEdge
          ? (durationSeconds - t) / fadeEdge
          : 1;

    samples[i] = tone * env * loopFade * 0.24;
  }

  return encodeMonoWav16(samples, sampleRate);
}

/** Synthesizes a subtle 55ms soft grass/stone footstep sound (`step.wav`). */
export function generateStepSfxWav(): Buffer {
  const sampleRate = 22050;
  const durationSeconds = 0.055;
  const totalSamples = Math.floor(sampleRate * durationSeconds);
  const samples = new Float32Array(totalSamples);

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * 65);
    const freq = 210 - t * 1400;
    samples[i] = Math.sin(2 * Math.PI * Math.max(80, freq) * t) * env * 0.28;
  }

  return encodeMonoWav16(samples, sampleRate);
}

/** Synthesizes a classic Pokémon-style gentle 110ms wall bump thump (`bump.wav`). */
export function generateBumpSfxWav(): Buffer {
  const sampleRate = 22050;
  const durationSeconds = 0.11;
  const totalSamples = Math.floor(sampleRate * durationSeconds);
  const samples = new Float32Array(totalSamples);

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * 32);
    const freq = 125 - t * 380;
    samples[i] =
      (Math.sin(2 * Math.PI * Math.max(55, freq) * t) +
        0.3 * Math.sin(2 * Math.PI * Math.max(110, freq * 2) * t)) *
      env *
      0.34;
  }

  return encodeMonoWav16(samples, sampleRate);
}
