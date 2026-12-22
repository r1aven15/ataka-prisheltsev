/**
 * Звуковые эффекты боя без внешних файлов: короткие синтезированные сигналы на WebAudio.
 * Живут отдельно от музыки, чтобы выстрелы не пропадали при выключенной теме.
 */
export type SfxName =
  | 'shot'
  | 'alien-shot'
  | 'hit'
  | 'explosion'
  | 'reload'
  | 'heal'
  | 'pickup'
  | 'death'
  | 'down'
  | 'revive'
  | 'stun'
  | 'ui';

const STORAGE_KEY = 'ataka.sfx';

class SfxEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private enabled = true;

  constructor() {
    try {
      this.enabled = localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
      this.enabled = true;
    }
  }

  get isEnabled() {
    return this.enabled;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.enabled ? 0.32 : 0;
    master.connect(ctx.destination);
    this.master = master;

    const length = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
  }

  toggle(): boolean {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem(STORAGE_KEY, this.enabled ? 'on' : 'off');
    } catch {
      /* приватный режим: настройка живёт до перезагрузки */
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.enabled ? 0.32 : 0, this.ctx.currentTime, 0.02);
    if (this.enabled) this.init();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ataka:sfx', { detail: this.enabled }));
    }
    return this.enabled;
  }

  play(name: SfxName) {
    if (!this.enabled) return;
    this.init();
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    switch (name) {
      case 'shot':
        this.burst(now, 0.09, 1500, 0.9);
        this.tone(now, 180, 70, 0.12, 'square', 0.25);
        break;
      case 'alien-shot':
        this.burst(now, 0.12, 2400, 0.5);
        this.tone(now, 520, 120, 0.16, 'sawtooth', 0.18);
        break;
      case 'hit':
        this.tone(now, 110, 60, 0.14, 'triangle', 0.35);
        break;
      case 'explosion':
        this.burst(now, 0.42, 520, 1);
        this.tone(now, 90, 32, 0.4, 'sine', 0.4);
        break;
      case 'reload':
        this.tone(now, 900, 900, 0.04, 'square', 0.12);
        this.tone(now + 0.11, 600, 600, 0.05, 'square', 0.12);
        break;
      case 'heal':
        this.tone(now, 420, 660, 0.18, 'sine', 0.2);
        break;
      case 'pickup':
        this.tone(now, 660, 660, 0.08, 'triangle', 0.18);
        this.tone(now + 0.09, 990, 990, 0.1, 'triangle', 0.16);
        break;
      case 'death':
        this.tone(now, 320, 70, 0.32, 'sawtooth', 0.22);
        break;
      case 'down':
        this.burst(now, 0.22, 380, 0.6);
        this.tone(now, 140, 60, 0.3, 'triangle', 0.28);
        this.tone(now + 0.28, 120, 90, 0.16, 'sine', 0.18);
        break;
      case 'stun':
        // Электрический разряд: короткий писк и треск.
        this.tone(now, 1400, 380, 0.16, 'sawtooth', 0.2);
        this.burst(now + 0.02, 0.14, 3200, 0.5);
        this.tone(now + 0.1, 520, 180, 0.12, 'square', 0.14);
        break;
      case 'revive':
        this.tone(now, 300, 520, 0.16, 'sine', 0.22);
        this.tone(now + 0.14, 520, 780, 0.2, 'sine', 0.2);
        break;
      case 'ui':
        this.tone(now, 720, 720, 0.03, 'square', 0.08);
        break;
    }
  }

  private tone(at: number, from: number, to: number, duration: number, type: OscillatorType, volume: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + duration);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain).connect(this.master!);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  }

  private burst(at: number, duration: number, cutoff: number, volume: number) {
    if (!this.noise) return;
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.25), at + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter).connect(gain).connect(this.master!);
    source.start(at);
    source.stop(at + duration + 0.02);
  }
}

export const sfx = new SfxEngine();
