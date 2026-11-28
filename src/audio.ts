type RarityTone = "common" | "rare" | "epic" | "legendary";

export class AudioBus {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = false;
  private sfxVol = 0.5;
  private musicVol = 0.5;
  private scene: "menu" | "fight" | "off" = "off";
  private unlocked = false;
  private menuAudio: HTMLAudioElement | null = null;
  private fightAudio: HTMLAudioElement | null = null;
  private current: HTMLAudioElement | null = null;

  unlock(): void {
    this.unlocked = true;
    const ctx = this.ensure();
    if (ctx.state === "suspended") void ctx.resume();
    this.playCurrent();
  }

  setMuted(on: boolean): void {
    this.muted = on;
    this.applyGains();
    if (on) this.pauseAll();
    else this.playCurrent();
  }

  setSfxVolume(v: number): void {
    this.sfxVol = Math.max(0, Math.min(1, v));
    this.applyGains();
  }

  setMusicVolume(v: number): void {
    this.musicVol = Math.max(0, Math.min(1, v));
    this.applyGains();
    if (this.musicVol <= 0.01) this.pauseAll();
    else this.playCurrent();
  }

  setScene(scene: "menu" | "fight" | "off"): void {
    this.scene = scene;
    this.playCurrent();
  }

  drive(): void {
    if (!this.unlocked || this.muted || this.scene === "off" || this.musicVol <= 0.01) return;
    if (!this.current || this.current.paused) this.playCurrent();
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

  private element(which: "menu" | "fight"): HTMLAudioElement {
    const ready = which === "menu" ? this.menuAudio : this.fightAudio;
    if (ready) return ready;
    const el = new Audio(which === "menu" ? "./music/menu.m4a" : "./music/fight.m4a");
    el.loop = true;
    el.preload = "auto";
    el.setAttribute("playsinline", "true");
    if (which === "menu") this.menuAudio = el;
    else this.fightAudio = el;
    return el;
  }

  private pauseAll(): void {
    this.menuAudio?.pause();
    this.fightAudio?.pause();
    this.current = null;
  }

  private playCurrent(): void {
    if (!this.unlocked || this.scene === "off" || this.muted || this.musicVol <= 0.01) {
      this.pauseAll();
      return;
    }
    const next = this.element(this.scene === "fight" ? "fight" : "menu");
    const other = this.scene === "fight" ? this.menuAudio : this.fightAudio;
    if (other && other !== next) other.pause();
    next.volume = Math.max(0, Math.min(1, this.musicVol * 0.62));
    this.current = next;
    const pending = next.play();
    if (pending) pending.catch(() => undefined);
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

  whack(): void {
    this.burst(0.08, 0.4, 280);
    this.tone(90, 0.09, "triangle", 0.16, 50);
    this.tone(420, 0.04, "square", 0.05, 180);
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
