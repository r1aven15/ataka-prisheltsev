/**
 * Процедурная музыка без внешних файлов: спокойная тема базы и тревожная тема боя.
 * Синтез на WebAudio: пэды, бас, арпеджио и редкая перкуссия. Запускается по первому тапу.
 */
type MusicMode = 'calm' | 'tense';

const midi = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

/** Аккорды в ля-миноре: Am — F — C — G. */
const CHORDS: number[][] = [
  [57, 60, 64],
  [53, 57, 60],
  [48, 52, 55],
  [55, 59, 62]
];

/** Арпеджио: ступени ля-минорной пентатоники. */
const ARP = [69, 72, 76, 79, 76, 72, 67, 71];

const STORAGE_KEY = 'ataka.music';

class MusicEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private padBus: GainNode | null = null;
  private arpBus: GainNode | null = null;
  private percBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: number | null = null;
  private step = 0;
  private nextTime = 0;
  private mode: MusicMode = 'calm';
  private enabled = true;
  private started = false;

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

  get isPlaying() {
    return this.started && this.enabled;
  }

  /** Создаёт аудиоконтекст. Вызывать из обработчика жеста пользователя. */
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
    master.gain.value = this.enabled ? 0.5 : 0;
    master.connect(ctx.destination);
    this.master = master;

    const pad = ctx.createGain();
    pad.gain.value = 0.5;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 900;
    pad.connect(padFilter).connect(master);
    this.padBus = pad;

    const arp = ctx.createGain();
    arp.gain.value = 0.28;
    const delay = ctx.createDelay(0.6);
    delay.delayTime.value = 0.32;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    arp.connect(master);
    arp.connect(delay);
    delay.connect(feedback).connect(delay);
    delay.connect(master);
    this.arpBus = arp;

    const perc = ctx.createGain();
    perc.gain.value = 0;
    perc.connect(master);
    this.percBus = perc;

    this.noise = this.makeNoise(ctx);
    this.started = true;
    this.nextTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.tick(), 120);
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    try {
      localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {
      /* приватный режим: настройка живёт до перезагрузки */
    }
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.linearRampToValueAtTime(enabled ? 0.5 : 0, this.ctx.currentTime + 0.4);
    }
    if (enabled) this.init();
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  setMode(mode: MusicMode) {
    if (this.mode === mode) return;
    this.mode = mode;
    if (!this.ctx || !this.percBus || !this.arpBus) return;
    const now = this.ctx.currentTime;
    this.percBus.gain.cancelScheduledValues(now);
    this.percBus.gain.linearRampToValueAtTime(mode === 'tense' ? 0.4 : 0, now + 1.6);
    this.arpBus.gain.cancelScheduledValues(now);
    this.arpBus.gain.linearRampToValueAtTime(mode === 'tense' ? 0.4 : 0.26, now + 1.2);
  }

  dispose() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    void this.ctx?.close();
    this.ctx = null;
    this.started = false;
  }

  private makeNoise(ctx: AudioContext) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Планировщик: держим очередь на 0.6 с вперёд, шаг — половина такта. */
  private tick() {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    const stepDur = this.mode === 'tense' ? 0.28 : 0.44;
    while (this.nextTime < ctx.currentTime + 0.6) {
      this.playStep(this.step, this.nextTime, stepDur);
      this.step += 1;
      this.nextTime += stepDur;
    }
  }

  private playStep(step: number, time: number, stepDur: number) {
    const bar = Math.floor(step / 8) % CHORDS.length;
    const inBar = step % 8;
    const chord = CHORDS[bar];

    if (inBar === 0) this.pad(chord, time, stepDur * 8.5);
    if (inBar === 0 || inBar === 4) this.bass(midi(chord[0] - 12), time, stepDur * 2.4);

    const note = ARP[(step + bar * 2) % ARP.length] - (this.mode === 'tense' ? 0 : 12);
    this.pluck(midi(note), time, this.mode === 'tense' ? 0.24 : 0.34);

    if (this.mode === 'tense') {
      if (inBar % 2 === 0) this.kick(time);
      if (inBar === 3 || inBar === 7) this.hat(time);
      if (inBar === 0) this.drone(midi(chord[0] + 6), time, stepDur * 8);
    }
  }

  private pad(chord: number[], time: number, dur: number) {
    const ctx = this.ctx!;
    const bus = this.padBus!;
    for (const note of chord) {
      for (const detune of [-4, 4]) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = midi(note);
        osc.detune.value = detune;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.09, time + dur * 0.35);
        gain.gain.linearRampToValueAtTime(0, time + dur);
        osc.connect(gain).connect(bus);
        osc.start(time);
        osc.stop(time + dur + 0.1);
      }
    }
  }

  private bass(freq: number, time: number, dur: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(0.22, time + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(gain).connect(this.padBus!);
    osc.start(time);
    osc.stop(time + dur + 0.05);
  }

  private pluck(freq: number, time: number, dur: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(0.11, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(gain).connect(this.arpBus!);
    osc.start(time);
    osc.stop(time + dur + 0.05);
  }

  private kick(time: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.18);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
    osc.connect(gain).connect(this.percBus!);
    osc.start(time);
    osc.stop(time + 0.24);
  }

  private hat(time: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    src.connect(filter).connect(gain).connect(this.percBus!);
    src.start(time);
    src.stop(time + 0.12);
  }

  /** Тревожный дрон: квинта с биениями, только в бою. */
  private drone(freq: number, time: number, dur: number) {
    const ctx = this.ctx!;
    for (const detune of [0, 7]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq / 2;
      osc.detune.value = detune;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, time);
      filter.frequency.linearRampToValueAtTime(760, time + dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(0.05, time + dur * 0.4);
      gain.gain.linearRampToValueAtTime(0, time + dur);
      osc.connect(filter).connect(gain).connect(this.percBus!);
      osc.start(time);
      osc.stop(time + dur + 0.1);
    }
  }
}

export const music = new MusicEngine();
