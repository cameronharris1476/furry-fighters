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
  private tracks = new Map<string, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private loopTimer = 0;
  private loopToken = 0;

  unlock(): void {
    const ctx = this.ensure();
    const resume = ctx.state === "suspended" ? ctx.resume() : Promise.resolve();
    void resume.then(() => this.restartMusic());
  }

  setMuted(on: boolean): void {
    this.muted = on;
    this.applyGains();
    if (on) this.stopMusic();
    else this.restartMusic();
  }

  setSfxVolume(v: number): void {
    this.sfxVol = Math.max(0, Math.min(1, v));
    this.applyGains();
  }

  setMusicVolume(v: number): void {
    this.musicVol = Math.max(0, Math.min(1, v));
    this.applyGains();
    if (this.musicVol <= 0.01) this.stopMusic();
    else if (this.loopTimer === 0) this.restartMusic();
  }

  setScene(scene: "menu" | "fight" | "off"): void {
    if (this.scene === scene) return;
    this.scene = scene;
    this.restartMusic();
  }

  drive(): void {
    if (!this.ctx || this.ctx.state !== "running") return;
    if (this.muted || this.scene === "off" || this.musicVol <= 0.01 || this.loading) return;
    if (this.loopTimer === 0) this.restartMusic();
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

  private stopMusic(): void {
    this.loopToken += 1;
    window.clearTimeout(this.loopTimer);
    this.loopTimer = 0;
  }

  private restartMusic(): void {
    this.stopMusic();
    if (!this.ctx || !this.musicGain || this.scene === "off" || this.muted || this.musicVol <= 0.01) return;
    if (this.ctx.state !== "running") return;
    const cached = this.tracks.get(this.scene);
    if (!cached) {
      void this.ensureTracks().then(() => this.restartMusic());
      return;
    }
    this.scheduleLoop(cached, this.ctx.currentTime + 0.05, this.loopToken);
  }

  private ensureTracks(): Promise<void> {
    if (this.tracks.size >= 2) return Promise.resolve();
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const ctx = this.ensure();
      for (const [name, url] of [
        ["menu", "./music/menu.mp3"],
        ["fight", "./music/fight.mp3"],
      ] as const) {
        if (this.tracks.has(name)) continue;
        const res = await fetch(url);
        if (!res.ok) continue;
        const raw = await res.arrayBuffer();
        const audio = await ctx.decodeAudioData(raw.slice(0));
        this.tracks.set(name, audio);
      }
    })().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  private scheduleLoop(buf: AudioBuffer, when: number, token: number): void {
    if (token !== this.loopToken || !this.ctx || !this.musicGain) return;
    const fade = 0.16;
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    src.buffer = buf;
    const end = when + buf.duration;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(1, when + fade);
    g.gain.setValueAtTime(1, Math.max(when + fade + 0.01, end - fade));
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    src.connect(g);
    g.connect(this.musicGain);
    src.start(when);
    src.stop(end + 0.02);
    const next = end - fade;
    const wait = Math.max(0, (next - this.ctx.currentTime) * 1000);
    this.loopTimer = window.setTimeout(() => this.scheduleLoop(buf, next, token), wait);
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
