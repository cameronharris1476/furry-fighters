type RarityTone = "common" | "rare" | "epic" | "legendary";

export class AudioBus {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = false;

  unlock(): void {
    const ctx = this.ensure();
    if (ctx.state === "suspended") void ctx.resume();
  }

  setMuted(on: boolean): void {
    this.muted = on;
    if (this.master) this.master.gain.value = on ? 0 : 0.28;
  }

  private ensure(): AudioContext {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.28;
      this.master.connect(this.ctx.destination);
      const n = Math.floor(this.ctx.sampleRate * 0.4);
      this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < n; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.96 * b0 + 0.04 * white;
        data[i] = b0 * 2.2;
      }
    }
    return this.ctx;
  }

  private envGain(duration: number, peak: number, attack = 0.005): GainNode {
    const ctx = this.ensure();
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    g.connect(this.master!);
    return g;
  }

  private tone(freq: number, duration: number, type: OscillatorType, peak: number, slideTo?: number): void {
    if (this.muted) return;
    const ctx = this.ensure();
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), ctx.currentTime + duration);
    const g = this.envGain(duration, peak);
    osc.connect(g);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  }

  private burst(duration: number, peak: number, filterFreq: number): void {
    if (this.muted || !this.noise) return;
    const ctx = this.ensure();
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.7;
    const g = this.envGain(duration, peak, 0.002);
    src.connect(filter);
    filter.connect(g);
    src.start();
    src.stop(ctx.currentTime + duration + 0.02);
  }

  shoot(kind: "sidearm" | "smg" | "shotgun" | "rifle"): void {
    if (kind === "shotgun") {
      this.burst(0.16, 0.55, 420);
      this.tone(140, 0.12, "triangle", 0.18, 60);
      return;
    }
    if (kind === "smg") {
      this.burst(0.045, 0.22, 1800);
      this.tone(520 + Math.random() * 80, 0.04, "square", 0.05, 220);
      return;
    }
    if (kind === "rifle") {
      this.burst(0.07, 0.32, 1400);
      this.tone(220, 0.08, "sawtooth", 0.06, 90);
      return;
    }
    this.burst(0.06, 0.28, 1600);
    this.tone(340, 0.06, "square", 0.06, 140);
  }

  hit(): void {
    this.tone(880, 0.04, "square", 0.05, 440);
  }

  poof(): void {
    this.tone(520, 0.12, "sine", 0.08, 180);
    this.burst(0.1, 0.12, 900);
  }

  coin(): void {
    this.tone(880, 0.07, "square", 0.05);
    this.tone(1320, 0.09, "square", 0.04);
  }

  hurt(): void {
    this.tone(180, 0.18, "sawtooth", 0.12, 70);
  }

  jump(): void {
    this.tone(280, 0.08, "sine", 0.05, 520);
  }

  dash(): void {
    this.burst(0.12, 0.2, 700);
    this.tone(240, 0.12, "triangle", 0.08, 640);
  }

  explode(): void {
    this.burst(0.28, 0.45, 240);
    this.tone(90, 0.25, "sine", 0.16, 40);
  }

  reload(): void {
    this.tone(180, 0.04, "square", 0.04);
    setTimeout(() => this.tone(260, 0.05, "square", 0.04), 90);
  }

  wave(): void {
    this.tone(330, 0.12, "square", 0.06);
    setTimeout(() => this.tone(440, 0.14, "square", 0.06), 120);
    setTimeout(() => this.tone(660, 0.18, "square", 0.06), 240);
  }

  boss(): void {
    this.tone(70, 0.45, "sawtooth", 0.14, 40);
    this.burst(0.3, 0.2, 180);
  }

  tick(): void {
    this.tone(1400, 0.02, "square", 0.03);
  }

  ui(): void {
    this.tone(620, 0.05, "square", 0.04);
  }

  fanfare(rarity: RarityTone): void {
    const base = rarity === "legendary" ? 523 : rarity === "epic" ? 466 : rarity === "rare" ? 392 : 330;
    this.tone(base, 0.1, "square", 0.06);
    setTimeout(() => this.tone(base * 1.25, 0.12, "square", 0.06), 90);
    setTimeout(() => this.tone(base * 1.5, 0.18, "square", 0.07), 180);
  }

  step(): void {
    this.burst(0.04, 0.05, 280);
  }

  empty(): void {
    this.tone(90, 0.04, "square", 0.04);
  }
}
