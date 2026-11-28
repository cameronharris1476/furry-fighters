type RarityTone = "common" | "rare" | "epic" | "legendary";

export class AudioBus {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = false;
  private sfxVol = 1;
  private musicVol = 0.75;
  private scene: "menu" | "fight" | "off" = "off";
  private nextAt = 0;
  private beat = 0;

  unlock(): void {
    const ctx = this.ensure();
    if (ctx.state === "suspended") void ctx.resume();
  }

  setMuted(on: boolean): void {
    this.muted = on;
    this.applyGains();
  }

  setSfxVolume(v: number): void {
    this.sfxVol = Math.max(0, Math.min(1, v));
    this.applyGains();
  }

  setMusicVolume(v: number): void {
    this.musicVol = Math.max(0, Math.min(1, v));
    this.applyGains();
  }

  setScene(scene: "menu" | "fight" | "off"): void {
    if (this.scene === scene) return;
    this.scene = scene;
    this.beat = 0;
    this.nextAt = 0;
  }

  drive(): void {
    if (this.muted || this.scene === "off" || this.musicVol <= 0.01) return;
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    if (ctx.state === "suspended") return;
    const bpm = this.scene === "menu" ? 142 : 168;
    const step = 60 / bpm / 2;
    if (this.nextAt < ctx.currentTime) this.nextAt = ctx.currentTime + 0.02;
    const horizon = ctx.currentTime + 0.18;
    while (this.nextAt < horizon) {
      this.playStep(this.scene, this.beat, this.nextAt);
      this.beat = (this.beat + 1) % 16;
      this.nextAt += step;
    }
  }

  private applyGains(): void {
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.28;
    if (this.sfxGain) this.sfxGain.gain.value = this.sfxVol;
    if (this.musicGain) this.musicGain.gain.value = this.musicVol;
  }

  private ensure(): AudioContext {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(this.master);
      this.musicGain.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.applyGains();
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

  private playStep(scene: "menu" | "fight", step: number, when: number): void {
    const menuBass = [110, 0, 130.81, 0, 146.83, 0, 130.81, 110, 98, 0, 110, 0, 164.81, 146.83, 130.81, 0];
    const menuLead = [0, 329.63, 0, 392, 0, 349.23, 0, 0, 0, 311.13, 0, 349.23, 0, 392, 0, 329.63];
    const fightBass = [73.42, 77.78, 98, 73.42, 116.54, 98, 87.31, 73.42, 73.42, 0, 87.31, 98, 116.54, 98, 77.78, 73.42];
    const fightLead = [0, 0, 233.08, 0, 277.18, 0, 0, 196, 0, 311.13, 0, 233.08, 0, 349.23, 0, 196];
    const bass = scene === "menu" ? menuBass[step] : fightBass[step];
    const lead = scene === "menu" ? menuLead[step] : fightLead[step];
    if (bass) this.blip(bass, when, 0.16, "sawtooth", scene === "menu" ? 0.16 : 0.2);
    if (lead) this.blip(lead, when, 0.09, "square", 0.045);
    if (step % 4 === 0) this.thump(when, scene === "fight" ? 0.22 : 0.14);
    if (step % 2 === 1) this.hat(when, 0.04);
  }

  private blip(freq: number, when: number, dur: number, type: OscillatorType, peak: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  private thump(when: number, peak: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(90, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.12);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.16);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(when);
    osc.stop(when + 0.18);
  }

  private hat(when: number, peak: number): void {
    if (!this.ctx || !this.musicGain || !this.noise) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 4200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.04);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    src.start(when);
    src.stop(when + 0.05);
  }

  private envGain(duration: number, peak: number, attack = 0.005): GainNode {
    const ctx = this.ensure();
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    g.connect(this.sfxGain!);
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

  headshot(): void {
    this.tone(1560, 0.045, "sine", 0.028, 980);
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
