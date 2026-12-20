// Aurora Canyon sound, synthesised live with WebAudio — no audio files.
//
// Two detuned sawtooths beat against each other for the twin props, a
// loop of filtered noise is the slipstream, and every cue (gate chime,
// phase fanfare, stall warble, wall scrape, touchdown thump) is a short
// oscillator envelope. The context is created lazily on the first user
// gesture, as browsers require.

export class PolarAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  /** Create (or resume) the context; safe to call on every keypress. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const ContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!ContextCtor) return;

    const ctx = (this.ctx = new ContextCtor());
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);

    this.#buildEngines(ctx);
    this.#buildWind(ctx);
  }

  #buildEngines(ctx) {
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 420;

    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    lowpass.connect(this.engGain);
    this.engGain.connect(this.master);

    this.oscA = ctx.createOscillator();
    this.oscB = ctx.createOscillator();
    for (const osc of [this.oscA, this.oscB]) {
      osc.type = 'sawtooth';
      osc.connect(lowpass);
      osc.start();
    }
  }

  #buildWind(ctx) {
    const frames = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) samples[i] = Math.random() * 2 - 1;

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 900;
    bandpass.Q.value = 0.6;

    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(bandpass);
    bandpass.connect(this.windGain);
    this.windGain.connect(this.master);
    noise.start();
  }

  /** Follow throttle and airspeed; silent on the ground or when muted. */
  update(throttle, speed, flying) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const propHz = 52 + throttle * 68;
    this.oscA.frequency.setTargetAtTime(propHz, now, 0.08);
    this.oscB.frequency.setTargetAtTime(propHz * 1.007 + 1.5, now, 0.08);

    const audible = flying && !this.muted;
    this.engGain.gain.setTargetAtTime(
      audible ? 0.05 + throttle * 0.075 : 0,
      now,
      0.1,
    );
    this.windGain.gain.setTargetAtTime(
      audible ? Math.min(0.16, speed / 900) : 0,
      now,
      0.15,
    );
  }

  /** One enveloped oscillator blip; `slide` bends the pitch in Hz. */
  tone(freq, dur, type = 'sine', vol = 0.16, delay = 0, slide = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slide) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(30, freq + slide),
        start + dur,
      );
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(vol, start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(env);
    env.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  /** Gate chime climbs a pentatonic ladder as the combo grows. */
  gate(combo) {
    const ladder = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const note = ladder[Math.min(combo, ladder.length - 1)];
    this.tone(note, 0.5, 'sine', 0.18);
    this.tone(note * 2, 0.35, 'sine', 0.07, 0.02);
  }

  phase() {
    [392, 523.25, 659.25, 783.99].forEach((note, i) =>
      this.tone(note, 0.6, 'triangle', 0.14, i * 0.11),
    );
  }

  warn() {
    this.tone(880, 0.14, 'square', 0.05);
    this.tone(880, 0.14, 'square', 0.05, 0.2);
  }

  scrape() {
    this.tone(140, 0.3, 'sawtooth', 0.12, 0, -70);
  }

  touchdown(grade) {
    this.tone(90, 0.45, 'sine', 0.3, 0, -40);
    if (grade === 'S' || grade === 'A') {
      [659.25, 783.99, 1046.5].forEach((note, i) =>
        this.tone(note, 0.7, 'triangle', 0.15, 0.15 + i * 0.13),
      );
    }
  }

  crash() {
    this.tone(70, 0.9, 'sawtooth', 0.28, 0, -45);
    this.tone(48, 1.1, 'sine', 0.3, 0.05, -20);
  }

  click() {
    this.tone(1200, 0.06, 'sine', 0.08);
  }
}
