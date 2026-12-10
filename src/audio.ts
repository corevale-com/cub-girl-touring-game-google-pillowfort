import { WeatherType } from './types';

export type SfxName = 'acorn' | 'onsen' | 'upgrade' | 'bump' | 'bell' | 'checkpoint' | 'splash' | 'horn';

const SFX_URLS: Record<SfxName, string> = {
  acorn: 'assets/audio/sfx_acorn.wav',
  onsen: 'assets/audio/sfx_onsen.wav',
  upgrade: 'assets/audio/sfx_upgrade.wav',
  bump: 'assets/audio/sfx_bump.wav',
  bell: 'assets/audio/sfx_bell.wav',
  checkpoint: 'assets/audio/sfx_checkpoint.wav',
  splash: 'assets/audio/sfx_splash.wav',
  horn: 'assets/audio/sfx_horn.wav',
};

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmAudio: HTMLAudioElement | null = null;
  private sfxBuffers = new Map<SfxName, AudioBuffer>();
  private engineOsc: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private unlocked = false;
  private muted = false;
  private loadingStarted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 1, this.ctx.currentTime, 0.05);
    }
    if (this.bgmAudio) {
      this.bgmAudio.volume = mute ? 0 : 0.28;
    }
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);
      this.setupProceduralBeds();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.loadingStarted) {
      this.loadingStarted = true;
      this.loadSfxBuffers();
    }

    if (!this.bgmAudio) {
      const audio = new Audio('assets/audio/bgm_touring.mp3');
      audio.loop = true;
      audio.volume = this.muted ? 0 : 0.28;
      audio.play().catch(() => {});
      this.bgmAudio = audio;
    } else if (this.bgmAudio.paused) {
      this.bgmAudio.play().catch(() => {});
    }

    this.unlocked = true;
  }

  private setupProceduralBeds(): void {
    if (!this.ctx || !this.masterGain) return;

    // Gentle low-pass filtered vintage moped purr
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'triangle';
    this.engineOsc.frequency.value = 46;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'sawtooth';
    this.engineOsc2.frequency.value = 92;

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.25;

    this.engineOsc.connect(filter);
    this.engineOsc2.connect(subGain);
    subGain.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc.start();
    this.engineOsc2.start();

    // Soft rain / wind noise loop
    const bufLen = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 2.5;
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 950;
    rainFilter.Q.value = 0.7;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.0;

    noiseSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    noiseSrc.start();
  }

  private async loadSfxBuffers(): Promise<void> {
    if (!this.ctx) return;
    const entries = Object.entries(SFX_URLS) as [SfxName, string][];
    await Promise.all(
      entries.map(async ([name, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          if (!this.ctx) return;
          const decoded = await this.ctx.decodeAudioData(arr);
          this.sfxBuffers.set(name, decoded);
        } catch {
          // Ignore individual audio load failures gracefully
        }
      }),
    );
  }

  public playSfx(name: SfxName, volume = 0.65): void {
    if (!this.unlocked || this.muted || !this.ctx || !this.masterGain) return;
    const buf = this.sfxBuffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(this.masterGain);
    src.start();
  }

  public updateContinuous(speedRatio: number, weather: WeatherType, playing: boolean): void {
    if (!this.unlocked || !this.ctx || !this.engineGain || !this.engineOsc || !this.engineOsc2 || !this.rainGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.2, speedRatio));
    const targetEngineVol = playing ? 0.025 + clamped * 0.055 : 0.0;
    const baseFreq = 44 + clamped * 68;
    this.engineGain.gain.setTargetAtTime(targetEngineVol, now, 0.08);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.06);

    const targetRainVol = weather === 'rain' ? 0.085 : weather === 'fog' ? 0.022 : 0.008;
    this.rainGain.gain.setTargetAtTime(playing ? targetRainVol : 0.0, now, 0.35);
  }
}
