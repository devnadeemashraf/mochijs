import type { AudioAdapter, AudioPlayOptions, AudioStateSnapshot } from '../ports.js';

/** Recorded audio track entry in {@link HeadlessAudioAdapter}. */
export interface RecordedMusicTrack {
  readonly src: string;
  readonly loop: boolean;
  readonly volume: number;
}

/** Recorded sound effect invocation in {@link HeadlessAudioAdapter}. */
export interface RecordedSfxPlay {
  readonly src: string;
  readonly volume: number;
}

/**
 * Deterministic zero-DOM {@link AudioAdapter} for unit tests and headless simulation.
 */
export class HeadlessAudioAdapter implements AudioAdapter {
  private activeMusic: RecordedMusicTrack | undefined;
  private readonly sfxHistory: RecordedSfxPlay[] = [];
  private muted = false;
  private masterVolume = 1;
  private unlocked = true;
  private readonly listeners = new Set<(state: AudioStateSnapshot) => void>();

  playMusic(src: string, options?: AudioPlayOptions): Promise<void> {
    this.activeMusic = {
      src,
      loop: options?.loop ?? true,
      volume: options?.volume ?? 0.6,
    };
    this.notify();
    return Promise.resolve();
  }

  stopMusic(): void {
    this.activeMusic = undefined;
    this.notify();
  }

  playSfx(src: string, options?: { readonly volume?: number }): Promise<void> {
    this.sfxHistory.push({ src, volume: options?.volume ?? 0.8 });
    return Promise.resolve();
  }

  setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;
    this.notify();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    this.notify();
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  getActiveMusic(): RecordedMusicTrack | undefined {
    return this.activeMusic;
  }

  getSfxHistory(): readonly RecordedSfxPlay[] {
    return [...this.sfxHistory];
  }

  getState(): AudioStateSnapshot {
    return {
      muted: this.muted,
      masterVolume: this.masterVolume,
      ...(this.activeMusic ? { activeTrack: this.activeMusic.src } : {}),
      unlocked: this.unlocked,
    };
  }

  subscribe(listener: (state: AudioStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.activeMusic = undefined;
    this.sfxHistory.length = 0;
    this.listeners.clear();
  }

  private notify(): void {
    const snap = this.getState();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}

/**
 * Browser Web Audio API {@link AudioAdapter} supporting seamless looping music,
 * decoded buffer caching, mute/master gain control, and automatic browser autoplay unlock.
 */
export class WebAudioAdapter implements AudioAdapter {
  private ctx: AudioContext | undefined;
  private masterGain: GainNode | undefined;
  private musicSource: AudioBufferSourceNode | undefined;
  private musicGain: GainNode | undefined;
  private readonly bufferCache = new Map<string, Promise<AudioBuffer>>();
  private readonly listeners = new Set<(state: AudioStateSnapshot) => void>();
  private desiredMusic: { src: string; loop: boolean; volume: number } | undefined;
  private muted = false;
  private masterVolume = 1;
  private unlocked = false;
  private disposed = false;
  private readonly unlockHandler: () => void;

  constructor() {
    this.unlockHandler = () => {
      void this.unlockAndResume();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.unlockHandler, { passive: true });
      window.addEventListener('keydown', this.unlockHandler, { passive: true });
    }
  }

  async playMusic(src: string, options?: AudioPlayOptions): Promise<void> {
    if (this.disposed) return;
    const loop = options?.loop ?? true;
    const volume = options?.volume ?? 0.5;
    this.desiredMusic = { src, loop, volume };
    this.notify();

    const ready = this.ensureContext();
    if (!ready) return;
    if (ready.state === 'suspended') {
      try {
        await ready.resume();
      } catch {
        // Browser blocked autoplay until first user gesture; unlockHandler will replay desiredMusic.
        return;
      }
    }
    this.unlocked = ready.state === 'running';
    if (!this.unlocked) return;

    await this.startMusicBuffer(src, loop, volume);
  }

  stopMusic(): void {
    this.desiredMusic = undefined;
    this.stopCurrentMusicNode();
    this.notify();
  }

  async playSfx(src: string, options?: { readonly volume?: number }): Promise<void> {
    if (this.disposed || this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    try {
      const buffer = await this.loadBuffer(ctx, src);
      if (this.disposed) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, options?.volume ?? 0.8));
      source.buffer = buffer;
      source.connect(gain);
      if (this.masterGain) {
        gain.connect(this.masterGain);
      }
      source.start();
    } catch {
      // Non-fatal audio decode failure for SFX.
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
    this.notify();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    this.syncMasterGain();
    this.notify();
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  getState(): AudioStateSnapshot {
    return {
      muted: this.muted,
      masterVolume: this.masterVolume,
      ...(this.desiredMusic ? { activeTrack: this.desiredMusic.src } : {}),
      unlocked: this.unlocked,
    };
  }

  subscribe(listener: (state: AudioStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopCurrentMusicNode();
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.unlockHandler);
      window.removeEventListener('keydown', this.unlockHandler);
    }
    this.listeners.clear();
    this.bufferCache.clear();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = undefined;
    }
  }

  private ensureContext(): AudioContext | undefined {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return undefined;
    const AudioCtxCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return undefined;
    const ctx = new AudioCtxCtor();
    const gain = ctx.createGain();
    gain.gain.value = this.muted ? 0 : this.masterVolume;
    gain.connect(ctx.destination);
    this.ctx = ctx;
    this.masterGain = gain;
    this.unlocked = ctx.state === 'running';
    return ctx;
  }

  private syncMasterGain(): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime);
    }
  }

  private async unlockAndResume(): Promise<void> {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }
    this.unlocked = ctx.state === 'running';
    this.notify();
    if (this.unlocked && this.desiredMusic && !this.musicSource) {
      const { src, loop, volume } = this.desiredMusic;
      await this.startMusicBuffer(src, loop, volume);
    }
  }

  private stopCurrentMusicNode(): void {
    if (this.musicSource) {
      try {
        this.musicSource.stop();
      } catch {
        // Ignore already-stopped source nodes.
      }
      this.musicSource.disconnect();
      this.musicSource = undefined;
    }
    if (this.musicGain) {
      this.musicGain.disconnect();
      this.musicGain = undefined;
    }
  }

  private loadBuffer(ctx: AudioContext, src: string): Promise<AudioBuffer> {
    const cached = this.bufferCache.get(src);
    if (cached) return cached;
    const promise = fetch(src)
      .then((res) => res.arrayBuffer())
      .then((buf) => ctx.decodeAudioData(buf));
    this.bufferCache.set(src, promise);
    return promise;
  }

  private async startMusicBuffer(src: string, loop: boolean, volume: number): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || this.disposed) return;
    const buffer = await this.loadBuffer(ctx, src);
    if (this.disposed || this.desiredMusic?.src !== src) return;

    this.stopCurrentMusicNode();
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));
    source.buffer = buffer;
    source.loop = loop;
    source.connect(gain);
    gain.connect(this.masterGain);
    source.start();
    this.musicSource = source;
    this.musicGain = gain;
  }

  private notify(): void {
    const snap = this.getState();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}
