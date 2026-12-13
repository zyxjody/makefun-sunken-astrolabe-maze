// All sound is synthesized with WebAudio — no audio files, no network.
// A soft two-oscillator pad hums underneath like water through brass pipes,
// and every action gets a short pitched blip in the same key (D major-ish),
// so the whole game sounds like one small underwater instrument.

export class SoundKit {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.pad = null;
  }

  ensure() {
    if (this.ctx || typeof window === "undefined") return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  resume() {
    this.ensure();
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled) this.stopPad();
    else if (this.ctx) this.startPad();
    return this.enabled;
  }

  tone(freq, { type = "sine", seconds = 0.18, gain = 0.16, slideTo = null, delay = 0 } = {}) {
    if (!this.enabled) return;
    this.resume();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  noise({ seconds = 0.25, gain = 0.1, delay = 0 } = {}) {
    if (!this.enabled) return;
    this.resume();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * seconds, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    const env = this.ctx.createGain();
    env.gain.value = gain;
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
  }

  step() { this.tone(196 + Math.random() * 30, { type: "triangle", seconds: 0.07, gain: 0.045 }); }
  bump() { this.tone(110, { type: "square", seconds: 0.08, gain: 0.05, slideTo: 82 }); }
  shard() { this.tone(1174.7, { seconds: 0.22, gain: 0.12 }); this.tone(1760, { seconds: 0.3, gain: 0.07, delay: 0.05 }); }
  key() {
    [587.3, 880, 1174.7].forEach((f, i) => this.tone(f, { type: "triangle", seconds: 0.34, gain: 0.14, delay: i * 0.09 }));
  }
  gateShift() {
    this.noise({ seconds: 0.4, gain: 0.12 });
    this.tone(73.4, { type: "triangle", seconds: 0.55, gain: 0.2, slideTo: 55 });
    this.tone(146.8, { seconds: 0.4, gain: 0.08, delay: 0.06 });
  }
  sting() {
    this.tone(830, { type: "sawtooth", seconds: 0.3, gain: 0.1, slideTo: 220 });
    this.noise({ seconds: 0.2, gain: 0.08 });
  }
  unlock() { [440, 554.4, 659.3, 880].forEach((f, i) => this.tone(f, { type: "triangle", seconds: 0.4, gain: 0.13, delay: i * 0.1 })); }
  fanfare() {
    [587.3, 739.99, 880, 1174.7, 880, 1174.7, 1568].forEach((f, i) =>
      this.tone(f, { type: "triangle", seconds: 0.5, gain: 0.15, delay: i * 0.13 }));
  }

  startPad() {
    if (!this.enabled || this.pad) return;
    this.resume();
    if (!this.ctx) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.035, this.ctx.currentTime + 2.5);
    const oscs = [146.83, 220, 293.66].map((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = f;
      osc.detune.value = i * 4 - 4;
      osc.connect(gain);
      osc.start();
      return osc;
    });
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain).connect(gain.gain);
    lfo.start();
    gain.connect(this.master);
    this.pad = { gain, oscs, lfo };
  }

  stopPad() {
    if (!this.pad || !this.ctx) return;
    const { gain, oscs, lfo } = this.pad;
    gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.4);
    const stopAt = this.ctx.currentTime + 0.5;
    oscs.forEach((o) => o.stop(stopAt));
    lfo.stop(stopAt);
    this.pad = null;
  }
}
