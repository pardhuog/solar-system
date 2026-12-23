/** All sound is synthesised live with the Web Audio API: no samples, no licensed music. */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private echo!: DelayNode;
  private timer = 0;
  private chord = 0;
  private enabled = false;

  setEnabled(on: boolean, volume: number) {
    this.enabled = on;
    if (on && !this.ctx) this.start();
    if (!this.ctx) return;
    void this.ctx.resume();
    this.master.gain.setTargetAtTime(on ? volume : 0, this.ctx.currentTime, 0.25);
  }

  private start() {
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);

    // deep-space ambience: beating low drones and slowly breathing filtered noise
    const drone = ctx.createGain();
    drone.gain.value = 0.16;
    drone.connect(this.master);
    for (const [f, g] of [[41.2, 0.6], [41.55, 0.6], [61.8, 0.25], [82.4, 0.12]]) {
      const o = ctx.createOscillator(), a = ctx.createGain();
      o.frequency.value = f;
      a.gain.value = g;
      o.connect(a).connect(drone);
      o.start();
    }
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = last * 3;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = 0.045;
    depth.gain.value = 130;
    lfo.connect(depth).connect(filter.frequency);
    const wind = ctx.createGain();
    wind.gain.value = 0.18;
    noise.connect(filter).connect(wind).connect(this.master);
    noise.start();
    lfo.start();

    // pad music through a feedback echo
    this.music = ctx.createGain();
    this.music.gain.value = 0.5;
    this.echo = ctx.createDelay(2);
    this.echo.delayTime.value = 0.62;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.46;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.echo.connect(feedback).connect(this.echo);
    this.echo.connect(wet).connect(this.master);
    this.music.connect(this.master);
    this.music.connect(this.echo);
    this.playChord();
    this.timer = window.setInterval(() => this.playChord(), 9000);
  }

  private playChord() {
    const chords = [[146.8, 220, 277.2, 329.6], [123.5, 185, 246.9, 293.7], [98, 196, 246.9, 369.9], [110, 220, 277.2, 415.3]];
    const notes = chords[this.chord++ % chords.length];
    notes.forEach((f, i) => this.tone(f, { type: i ? 'sine' : 'triangle', attack: 3.2, hold: 2.5, release: 5, gain: 0.05, delay: i * 0.35, out: this.music }));
    if (Math.random() < 0.7) this.tone(notes[(Math.random() * 4) | 0] * 4, { type: 'sine', attack: 0.02, hold: 0, release: 2.4, gain: 0.018, delay: 3 + Math.random() * 4, out: this.music });
  }

  private tone(freq: number, o: { type: OscillatorType; attack: number; hold: number; release: number; gain: number; delay?: number; to?: number; out?: AudioNode }) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + (o.delay ?? 0);
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = o.type;
    osc.frequency.setValueAtTime(freq, t);
    const end = t + o.attack + o.hold + o.release;
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, end);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + o.attack);
    g.gain.setValueAtTime(o.gain, t + o.attack + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(g).connect(o.out ?? this.master);
    osc.start(t);
    osc.stop(end + 0.05);
  }

  click() {
    this.tone(1250, { type: 'sine', attack: 0.002, hold: 0, release: 0.07, gain: 0.07, to: 820 });
  }

  /** Larger bodies sound deeper. */
  select(radiusKm: number) {
    const f = 760 / Math.pow(Math.max(radiusKm, 200) / 1000, 0.3);
    this.tone(f * 0.5, { type: 'sine', attack: 0.5, hold: 0.3, release: 1.8, gain: 0.12, to: f * 0.75 });
    this.tone(f * 1.5, { type: 'sine', attack: 0.03, hold: 0, release: 1.3, gain: 0.05, delay: 0.12, out: this.ctx ? this.music : undefined });
  }

  event(id: string) {
    const roots: Record<string, number> = { solar: 73.4, lunar: 87.3, saturn: 98, jupiter: 55, earth: 110, alignment: 82.4, timetravel: 130.8 };
    const f = roots[id] ?? 98;
    this.tone(f, { type: 'sawtooth', attack: 1.6, hold: 0.6, release: 3.5, gain: 0.05 });
    [2, 3, 4, 6].forEach((m, i) => this.tone(f * m, { type: 'sine', attack: 0.4, hold: 0.3, release: 2.8, gain: 0.05, delay: i * 0.22, out: this.ctx ? this.music : undefined }));
  }
}

export const audio = new AudioEngine();
