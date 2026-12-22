/**
 * Фоновая атмосфера боя: синтезированный шум, окрашенный под биом и погоду.
 * Живёт отдельно от музыки и эффектов, чтобы можно было выключить только выстрелы.
 */
import type { Biome, Weather } from '../logic/types';

export interface AmbienceProfile {
  filter: BiquadFilterType;
  frequency: number;
  q: number;
  gain: number;
  /** Скорость «дыхания» ветра и глубина модуляции фильтра. */
  lfoRate: number;
  lfoDepth: number;
}

const BASE: Record<Biome, AmbienceProfile> = {
  forest: { filter: 'lowpass', frequency: 900, q: 0.6, gain: 0.05, lfoRate: 0.09, lfoDepth: 0.02 },
  desert: { filter: 'bandpass', frequency: 750, q: 0.8, gain: 0.055, lfoRate: 0.05, lfoDepth: 0.03 },
  arctic: { filter: 'highpass', frequency: 520, q: 0.5, gain: 0.05, lfoRate: 0.12, lfoDepth: 0.03 },
  city: { filter: 'lowpass', frequency: 320, q: 0.7, gain: 0.045, lfoRate: 0.03, lfoDepth: 0.01 },
  port: { filter: 'lowpass', frequency: 480, q: 0.6, gain: 0.05, lfoRate: 0.07, lfoDepth: 0.025 },
  ufo: { filter: 'bandpass', frequency: 190, q: 2.2, gain: 0.06, lfoRate: 0.16, lfoDepth: 0.04 }
};

/** Профиль атмосферы: биом задаёт тембр, погода — громкость и высоту. */
export function ambienceProfile(biome?: Biome, weather: Weather = 'clear'): AmbienceProfile {
  const profile = { ...(BASE[biome ?? 'forest'] ?? BASE.forest) };
  if (weather === 'rain') {
    profile.filter = 'highpass';
    profile.frequency = 1500;
    profile.gain += 0.02;
    profile.lfoRate = 0.3;
  } else if (weather === 'snow') {
    profile.frequency *= 0.8;
    profile.gain *= 0.85;
  } else if (weather === 'dust') {
    profile.filter = 'bandpass';
    profile.frequency = 520;
    profile.gain += 0.015;
    profile.q = 1.1;
  } else if (weather === 'fog') {
    profile.gain *= 0.7;
  }
  return profile;
}

class AmbienceEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private lfo: OscillatorNode | null = null;
  private enabled = true;
  private profile: AmbienceProfile | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('ataka:sfx', this.onSfx as EventListener);
    }
  }

  private onSfx = (event: Event) => {
    this.enabled = Boolean((event as CustomEvent<boolean>).detail);
    this.applyGain();
  };

  private init(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  start(profile: AmbienceProfile) {
    const ctx = this.init();
    if (!ctx || !this.master) return;
    this.profile = profile;
    this.stopNodes();

    const length = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      // Мягкий «коричневый» шум: без резких высоких частот, ближе к ветру.
      last = (last + Math.random() * 2 - 1) * 0.98;
      data[i] = last;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = profile.filter;
    filter.frequency.value = profile.frequency;
    filter.Q.value = profile.q;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = profile.lfoRate;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = profile.frequency * profile.lfoDepth;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    source.connect(filter);
    filter.connect(this.master);
    source.start();
    lfo.start();

    this.source = source;
    this.lfo = lfo;
    this.applyGain();
  }

  private applyGain() {
    if (!this.ctx || !this.master || !this.profile) return;
    this.master.gain.setTargetAtTime(this.enabled ? this.profile.gain : 0, this.ctx.currentTime, 0.3);
  }

  stop() {
    this.stopNodes();
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
    this.profile = null;
  }

  private stopNodes() {
    try {
      this.source?.stop();
    } catch {
      /* уже остановлен */
    }
    try {
      this.lfo?.stop();
    } catch {
      /* уже остановлен */
    }
    this.source = null;
    this.lfo = null;
  }
}

export const ambience = new AmbienceEngine();
