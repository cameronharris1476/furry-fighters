import * as THREE from "three";
import { createHand } from "./hands";
import {
  CASES,
  ENEMY_NAMES,
  WEAPON_ORDER,
  WEAPONS,
  abilityCooldown,
  applyReward,
  computeGun,
  createBuild,
  describeBuild,
  grenadeDamage,
  auraDamageMul,
  bleedSeconds,
  DIFFICULTY,
  readDifficulty,
  grenadeRadius,
  jumpVelocity,
  moveSpeed,
  planWave,
  reviveFraction,
  reviveSeconds,
  rewardById,
  rollReward,
  rollStrip,
  headshotMul,
  shockDamage,
  shockPush,
  shockRadius,
  slowDuration,
  teamCoinMul,
  threatScale,
  type AbilityId,
  type BuildState,
  type Difficulty,
  type EnemyKind,
  type MapId,
  type Tune,
  type WeaponId,
} from "./balance";
import { createEnemy, disposeEnemy, hurtboxes, syncEnemy, updateEnemy, type Enemy } from "./actors";
import { AudioBus } from "./audio";
import { Input, wantsTouchUi } from "./input";
import { nextGateIndex } from "./gates";
import { buildMap, disposeMap, pushFromSeals, playerSeals, type MapRuntime, type WindowDef } from "./maps";
import { buildNav, findPath, type NavGrid } from "./nav";
import { resolveQuality } from "./quality";
import { Session, inviteBody, smsInvite, type AbilityPacket, type EnemySnap, type ShotPacket, type WorldSnap } from "./net";
import { firstWall, forActors, moveCircle, overlaps, raySphere, standHeight, type Collider } from "./physics";
import { assistEnabled, loadAim, saveAim, type AimSettings } from "./aim";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { dressMap, surfaceMaterial } from "./models";
import { Hud, type HudState, type ShopModel } from "./ui";
import { buildGun, type Viewmodel } from "./viewmodel";
import { createRagdoll, stepRagdoll, type Ragdoll } from "./ragdoll";
import { FOLK, buildFolk, disposeFolk, folkById, poseFolk, type FolkId, type FolkRig } from "./folk";
import { clearSave, continueLabel, loadSave, SAVE_VERSION, storeSave, type RunSave } from "./save";

const GRAVITY = 22;

function woodGrainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 128;
  const g = canvas.getContext("2d");
  if (g) {
    g.fillStyle = "#a56a32";
    g.fillRect(0, 0, 64, 128);
    for (let y = 0; y < 128; y += 3) {
      g.strokeStyle = y % 2 === 0 ? "rgba(70, 36, 12, 0.45)" : "rgba(210, 150, 80, 0.28)";
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(16, y + 2, 40, y - 3, 64, y + 1);
      g.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  return map;
}

function scorchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  if (g) {
    const shade = g.createRadialGradient(32, 32, 1, 32, 32, 30);
    shade.addColorStop(0, "rgba(42, 32, 26, 1)");
    shade.addColorStop(0.34, "rgba(36, 28, 22, 0.55)");
    shade.addColorStop(0.7, "rgba(32, 24, 20, 0.12)");
    shade.addColorStop(1, "rgba(32, 24, 20, 0)");
    g.fillStyle = shade;
    g.fillRect(0, 0, 64, 64);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

const SCORCH = scorchTexture();

function bloodPoolMaterial(): THREE.MeshBasicMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext("2d");
  if (g) {
    g.clearRect(0, 0, 128, 128);
    const blobs: [number, number, number][] = [
      [64, 66, 52],
      [48, 58, 28],
      [84, 60, 24],
      [58, 88, 26],
      [90, 82, 18],
    ];
    for (const [x, y, r] of blobs) {
      const shade = g.createRadialGradient(x, y, r * 0.12, x, y, r);
      shade.addColorStop(0, "rgba(176, 32, 28, 1)");
      shade.addColorStop(0.42, "rgba(138, 16, 16, 0.98)");
      shade.addColorStop(0.78, "rgba(90, 10, 10, 0.92)");
      shade.addColorStop(1, "rgba(74, 8, 8, 0)");
      g.fillStyle = shade;
      g.beginPath();
      g.ellipse(x, y, r, r * 0.8, (x - 64) * 0.015, 0, Math.PI * 2);
      g.fill();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({
    map,
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  return material;
}

function readStoredVolumes(): { music: number; sfx: number } {
  const migrated = localStorage.getItem("furry-front-vol50") === "1";
  const read = (key: string, oldDefault: number) => {
    const raw = localStorage.getItem(key);
    if (raw == null || raw === "") return 0.5;
    const n = Number(raw);
    if (!Number.isFinite(n)) return 0.5;
    if (!migrated && Math.abs(n - oldDefault) < 0.001) return 0.5;
    return Math.max(0, Math.min(1, n));
  };
  const music = read("furry-front-music", 0.75);
  const sfx = read("furry-front-sfx", 1);
  localStorage.setItem("furry-front-vol50", "1");
  localStorage.setItem("furry-front-music", String(music));
  localStorage.setItem("furry-front-sfx", String(sfx));
  return { music, sfx };
}
const PLAYER_R = 0.4;
const WIN_INDEX = 36;

const _aim = new THREE.Vector3();
const _shot = new THREE.Vector3();
const _origin = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _muzzleForward = new THREE.Vector3();
const _impact = new THREE.Vector3();
const _decalN = new THREE.Vector3();
const _decalZ = new THREE.Vector3(0, 0, 1);
const _poolRay = new THREE.Raycaster();
const _poolDown = new THREE.Vector3(0, -1, 0);
const _poolN = new THREE.Vector3(0, 1, 0);
const _poolO = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _bit = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _alt = new THREE.Vector3(1, 0, 0);

interface Player {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vy: number;
  kx: number;
  kz: number;
  hp: number;
  maxHp: number;
  invuln: number;
  regenDelay: number;
  slowT: number;
  slowDebuff: number;
  dashT: number;
  dashX: number;
  dashZ: number;
  weapon: WeaponId;
  mags: Record<WeaponId, number>;
  reloadT: number;
  reloadDur: number;
  shotT: number;
  cd: Record<AbilityId, number>;
}

interface LiveWindow extends WindowDef {
  boards: number;
  group: THREE.Group;
  planks: THREE.Mesh[];
  blocker: Collider;
}

interface Proj {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  life: number;
  kind: "throw" | "grenade";
  radius: number;
  bounces: number;
  slowable: boolean;
  dead: boolean;
  credit: string | null;
  mesh: THREE.Mesh;
}

interface Shock {
  x: number;
  z: number;
  r: number;
  maxR: number;
  speed: number;
  damage: number;
  fromBoss: boolean;
  hitIds: Set<string>;
  mesh: THREE.Mesh;
}

interface Coin {
  x: number;
  y: number;
  z: number;
  value: number;
  age: number;
  mesh: THREE.Mesh;
}

interface Bit {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
}

interface Tracer {
  line: THREE.Line;
  life: number;
}

const VISTAS: Record<MapId, { cam: { x: number; z: number }; mobs: { kind: EnemyKind; x: number; z: number }[]; boss: { x: number; z: number; cx: number; cz: number } }> = {
  beach: {
    cam: { x: 2, z: -8 },
    mobs: [
      { kind: "fox", x: 2.2, z: 0.4 },
      { kind: "bear", x: -1.4, z: 2.4 },
    ],
    boss: { x: 2, z: 3.2, cx: 2, cz: -1.6 },
  },
  swamp: {
    cam: { x: 0, z: -8 },
    mobs: [
      { kind: "fox", x: 0.4, z: -1 },
      { kind: "cat", x: -1.2, z: 2.2 },
    ],
    boss: { x: 0, z: 3, cx: 0, cz: -1.8 },
  },
  club: {
    cam: { x: 0, z: -7 },
    mobs: [
      { kind: "fox", x: 0.2, z: 0.6 },
      { kind: "thrower", x: 2.2, z: 2.4 },
    ],
    boss: { x: 0, z: 2.4, cx: 0, cz: -2.2 },
  },
};

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(78, 1, 0.08, 140);
  readonly input: Input;
  readonly audio: AudioBus;
  readonly hud: Hud;
  private clock = new THREE.Clock();
  private map: MapRuntime | null = null;
  private mapId: MapId | null = null;
  private build: BuildState = createBuild();
  private player: Player = this.makePlayer();
  private enemies: Enemy[] = [];
  private queue: EnemyKind[] = [];
  private projs: Proj[] = [];
  private shocks: Shock[] = [];
  private coins: Coin[] = [];
  private bits: Bit[] = [];
  private tracers: Tracer[] = [];
  private view: Viewmodel | null = null;
  private phase: "menu" | "countdown" | "playing" | "gameover" = "menu";
  private between = false;
  private breakLeft = 0;
  private autofire = false;
  private repairT = 0;
  private dprCap = 1.5;
  private repairArmed = false;
  private hostDown = false;
  private currentThreat = { id: "host", x: 0, y: 0, z: 0 };
  private reviveHeld = false;
  private keyRevive = false;
  private keyRepair = false;
  private localRevive = 0;
  private bleeds = new Map<string, number>();
  private revPct = new Map<string, number>();
  private lastPlayers: { id: string; name: string; color: number; folk: FolkId; x: number; y: number; z: number; yaw: number; down: boolean; hp: number; maxHp: number; bleed: number; revPct: number; revive?: boolean; kills?: number; earned?: number; downs?: number; revives?: number }[] = [];
  private remoteShotAt = new Map<string, number>();
  private remoteShotSeq = new Map<string, number>();
  private fxShots = 0;
  private guestHits = 0;
  private fxSeen = 0;
  private recentBangs: { id: string; shot: ShotPacket }[] = [];
  private recentSplats: { x: number; y: number; z: number; head: boolean; by: string }[] = [];
  private recentHurts: { id: string; x: number; z: number }[] = [];
  private bloodSeen = 0;
  private throwGhosts: { mesh: THREE.Mesh; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number }[] = [];
  private bangSeen = new Map<string, number>();
  private nextNid = 1;
  private netSendT = 0;
  private crew = new Map<string, FolkRig>();
  private folkId: FolkId = "dale";
  private difficulty: Difficulty = readDifficulty();
  private partySeen = 1;
  readonly session = new Session();
  private nav: NavGrid | null = null;
  private windows: LiveWindow[] = [];
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private vignette: ShaderPass | null = null;
  private overlay: "shop" | "case" | null = null;
  private wave = 0;
  private coinsN = 0;
  private kills = 0;
  private earned = 0;
  private downs = 0;
  private revives = 0;
  private traceFromGun = false;
  private downCam = 0;
  private repairing = false;
  private swingU = -1;
  private hammer: THREE.Group | null = null;
  private reviveHand: THREE.Group | null = null;
  private slaps: { mesh: THREE.Mesh; from: THREE.Vector3; rest: THREE.Vector3; t: number; dur: number; hit: boolean; x: number; y: number; z: number }[] = [];
  private dolls: { enemy: Enemy; doll: Ragdoll }[] = [];
  private readonly bloodGeo = new THREE.CircleGeometry(1, 20);
  private readonly bloodMat = bloodPoolMaterial();
  private spawnT = 0;
  private countT = 0;
  private interT = 0;
  private time = 0;
  private shake = 0;
  private kick = 0;
  private hitKick = 0;
  private hurtDir = 0;
  private flashT = 0;
  private impacts: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number }[] = [];
  private stepT = 0;
  private lookSensitivity = 1.15;
  private fireSensitivity = 0.9;
  private aim: AimSettings = loadAim();
  private adsBlend = 0;
  private toolPreview = false;
  private assistSlow = 1;
  private assistYaw = 0;
  private assistPitch = 0;
  private chatOpen = false;
  private saveAt = 0;
  private creditId: string | null = null;
  private waveBonus = { wave: 0, amount: 0 };
  private seenBonusWave = 0;
  private purseSeen = 0;
  private guestSlow = 0;
  private freeze = false;
  private god = false;
  private forced: string | null = null;
  private pending: ReturnType<typeof rollReward> | null = null;
  private applied = false;
  private lastDetail = "";
  private menuGroup: THREE.Group | null = null;
  private menuFolk: FolkRig[] = [];
  private reduced: boolean;
  private sampleRT: THREE.WebGLRenderTarget | null = null;
  private pebble = new THREE.SphereGeometry(0.14, 6, 5);
  private scorchGeo = new THREE.CircleGeometry(0.042, 16);
  private coinGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.06, 8);
  private coinMat = new THREE.MeshLambertMaterial({ color: 0xffc14d, emissive: 0x6a4510, emissiveIntensity: 0.45 });
  private ringGeo = new THREE.RingGeometry(0.82, 1, 28);
  private retryMap: MapId = "beach";

  constructor(canvas: HTMLCanvasElement, input: Input, audio: AudioBus, hud: Hud) {
    this.input = input;
    this.audio = audio;
    this.hud = hud;
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: false,
    });
    if (!this.renderer.getContext()) throw new Error("WebGL unavailable");
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x140c18, 1);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.add(this.camera);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.spawnPools();
    if (!localStorage.getItem("furry-aim")) {
      const legacyAim = Number(localStorage.getItem("furry-front-sens"));
      if (!localStorage.getItem("furry-front-fire") && Number.isFinite(legacyAim) && legacyAim > 0) {
        this.aim.fire = (legacyAim / 0.65) * 0.9;
      }
    }
    this.aim = saveAim(this.aim);
    this.lookSensitivity = this.aim.look;
    this.fireSensitivity = this.aim.fire;
    this.input.setAdsMode(this.aim.adsMode);
    this.hud.setLookSensitivity(this.aim.look);
    this.hud.setFireSensitivity(this.aim.fire);
    this.hud.syncAim(this.aim);
    this.applyCrosshair();
    const refreshAim = () => this.hud.syncAim(this.aim);
    window.matchMedia("(pointer: fine)").addEventListener("change", refreshAim);
    window.addEventListener("resize", refreshAim);
    this.folkId = folkById(localStorage.getItem("furry-front-folk")).id;
    this.session.folk = this.folkId;
    this.hud.markFolk(this.folkId);
    this.applyQuality();
    this.bindSession();
    this.session.bindLifecycle();
    const persist = () => this.saveRun();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") persist();
    });
    window.addEventListener("pagehide", persist);
    const muted = localStorage.getItem("furry-front-mute") === "1";
    this.audio.setMuted(muted);
    this.hud.setMuteLabel(muted);
    const volumes = readStoredVolumes();
    this.setMusicVolume(volumes.music);
    this.setSfxVolume(volumes.sfx);
    this.resize();
    const relayout = () => this.resize();
    window.addEventListener("resize", relayout);
    window.addEventListener("orientationchange", () => {
      relayout();
      window.setTimeout(relayout, 80);
      window.setTimeout(relayout, 400);
    });
    window.visualViewport?.addEventListener("resize", relayout);
    window.visualViewport?.addEventListener("scroll", relayout);
  }

  start(): void {
    this.clock.getDelta();
    const loop = () => {
      requestAnimationFrame(loop);
      this.frame();
    };
    loop();
  }

  startMenu(): void {
    this.clearWorld();
    this.phase = "menu";
    this.overlay = null;
    this.hud.hideHud();
    this.hud.hideOver();
    this.hud.closeShop();
    this.hud.closeCase();
    this.hud.showMenu(this.bests(), continueLabel(loadSave()));
    this.audio.setScene("menu");
    this.buildDiorama();
  }

  startMap(id: MapId, opts?: { wave?: number; coins?: number; instant?: boolean; difficulty?: Difficulty }): void {
    this.clearWorld();
    this.retryMap = id;
    this.mapId = id;
    this.map = buildMap(id, this.reduced);
    if (!wantsTouchUi()) {
      this.map.group.traverse((obj) => {
        const light = obj as THREE.DirectionalLight;
        if (light.isDirectionalLight && light.castShadow) light.shadow.mapSize.set(512, 512);
      });
    }
    dressMap(id, this.map.group);
    this.scene.add(this.map.group);
    this.scene.background = new THREE.Color(this.map.background);
    this.scene.fog = this.map.fog;
    this.buildWindows();
    this.rebuildNav();
    this.build = createBuild();
    this.player = this.makePlayer();
    const slot = this.session.role === "client" ? this.session.slot : 0;
    const off = PLAYER_SLOTS[Math.max(0, Math.min(PLAYER_SLOTS.length - 1, slot))] ?? PLAYER_SLOTS[0];
    this.player.x = this.map.start.x + off[0];
    this.player.z = this.map.start.z + off[1];
    this.player.yaw = this.map.start.yaw;
    this.player.pitch = -0.1;
    this.wave = Math.max(0, (opts?.wave ?? 1) - 1);
    this.coinsN = opts?.coins ?? 0;
    this.kills = 0;
    this.earned = 0;
    this.downs = 0;
    this.revives = 0;
    for (const remote of this.session.remotes.values()) {
      remote.kills = 0;
      remote.earned = 0;
      remote.downs = 0;
      remote.revives = 0;
    }
    this.queue = [];
    this.overlay = null;
    this.freeze = false;
    this.equip("sidearm", true);
    this.hud.hideMenu();
    this.hud.hideCoop();
    this.hud.hideOver();
    this.hud.closeShop();
    this.hud.closeCase();
    this.hud.showHud();
    this.phase = "countdown";
    this.countT = opts?.instant ? 0 : 1.6;
    this.hud.banner("GET READY");
    this.hud.layout();
    this.audio.setScene("fight");
    if (opts?.difficulty) this.difficulty = opts.difficulty;
    else if (this.session.role !== "client") this.difficulty = readDifficulty();
    if (opts?.instant) this.beginWave();
    if (this.session.role === "host") this.session.sendStart(id, this.difficulty);
    this.saveRun();
  }

  private frame(): void {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.audio.drive();
    this.hud.setChatVisible(this.phase !== "menu" && this.phase !== "gameover" && this.partyCount() >= 2);
    const edges = this.input.consumeEdges();
    if (edges.mute) this.toggleMute();
    if (edges.shop) this.tryShop();
    if (edges.close) this.onEscape();
    this.sessionTick(dt);
    this.saveAt += dt;
    if (this.saveAt > 2) {
      this.saveAt = 0;
      this.saveRun();
    }
    if (this.phase === "menu") {
      this.animateMenu(dt);
      this.render();
      return;
    }
    const settingsOn = document.getElementById("settings")?.classList.contains("on") ?? false;
    const soloPause = this.session.role === "solo" && (this.overlay !== null || settingsOn);
    const paused = soloPause || this.freeze || document.hidden || this.phase === "gameover";
    if (!paused) {
      this.simulate(dt, edges);
      this.stepDolls(dt);
      this.tickImpacts(dt);
    } else this.positionCamera();
    for (const e of this.enemies) {
      if (e.netPuppet) {
        e.hitFlash = Math.max(0, e.hitFlash - dt * 4);
        if (!e.alive) e.deadTimer += dt;
      }
      if (e.skinned && !e.limp) e.skinned.mixer.update(dt);
      syncEnemy(e, this.camera);
    }
    if (this.session.role === "client") this.updateFx(dt);
    this.hud.sync(this.hudState());
    this.render();
  }

  private simulate(dt: number, edges: { jump: boolean; reload: boolean; dash: boolean; next: boolean; ability: AbilityId | null; slot: number | null }): void {
    this.time += dt;
    if (this.map) this.map.update(this.time);
    this.applyInteract();
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, this.input.aiming() ? 1 : 0, 14, dt);
    this.hud.setAds(this.adsBlend > 0.45);
    this.measureAssist();
    const look = this.input.consumeLook();
    const fireLook = this.input.consumeFireLook();
    this.applyLook(look.x, look.y, look.touch ? 0.0046 : 0.00215, look.touch ? "touch" : "mouse");
    this.applyLook(fireLook.x, fireLook.y, 0.0042, "fire");
    this.pullAssist(dt);
    if (this.session.role === "client") {
      this.clientSim(dt, edges);
      return;
    }

    if (this.phase === "countdown") {
      this.countT -= dt;
      this.updatePlayer(dt, edges);
      this.updateRepair(dt);
      if (this.countT <= 0) this.beginWave();
      return;
    }
    if (this.phase !== "playing") return;
    if (this.between) {
      this.breakLeft -= dt;
      this.updatePlayer(dt, edges);
      this.updateWorld(dt);
      this.updateRepair(dt);
      if (this.breakLeft <= 0) {
        this.between = false;
        this.beginWave();
      }
      return;
    }
    if (edges.dash) this.useAbility("dash");
    if (edges.ability) this.useAbility(edges.ability);
    if (edges.slot === -1) this.cycleWeapon(1);
    else if (edges.slot === -2) this.cycleWeapon(-1);
    else if (edges.slot) this.selectSlot(edges.slot);
    if (edges.reload) {
      const gun = computeGun(this.build, this.player.weapon);
      if (this.player.mags[gun.id] < gun.mag) this.startReload(gun);
    }
    this.updatePlayer(dt, edges);
    this.updateRepair(dt);
    this.tryFire(dt);
    const slow = this.player.slowT > 0 || this.guestSlow > 0 ? 0.38 : 1;
    this.guestSlow = Math.max(0, this.guestSlow - dt);
    for (const e of this.enemies) updateEnemy(e, dt * slow, this.worldApi(this.nearestLiving(e.x, e.z)));
    this.reap();
    this.separate();
    this.updateWorld(dt);
    this.pumpSpawns(dt);
  }

  private updatePlayer(dt: number, edges: { jump: boolean }): void {
    const p = this.player;
    p.invuln = Math.max(0, p.invuln - dt);
    p.slowT = Math.max(0, p.slowT - dt);
    p.slowDebuff = Math.max(0, p.slowDebuff - dt);
    (Object.keys(p.cd) as AbilityId[]).forEach((id) => {
      p.cd[id] = Math.max(0, p.cd[id] - dt);
    });
    p.kx *= Math.max(0, 1 - dt * 7);
    p.kz *= Math.max(0, 1 - dt * 7);
    const cols = this.playerColliders();
    const kb = moveCircle(p.x, p.z, PLAYER_R, p.kx * dt, p.kz * dt, cols, p.y);
    p.x = kb.x;
    p.z = kb.z;

    const mv = this.input.pollMove();
    const water = this.map?.slowAt(p.x, p.z) ? 0.42 : 1;
    const debuff = p.slowDebuff > 0 ? 0.55 : 1;
    const speed = moveSpeed(this.build) * water * debuff;
    let moving = false;
    if (this.hostDown) {
      p.dashT = 0;
    } else if (p.dashT > 0) {
      p.dashT -= dt;
      const step = moveCircle(p.x, p.z, PLAYER_R, p.dashX * 16 * dt, p.dashZ * 16 * dt, cols, p.y);
      moving = true;
      p.x = step.x;
      p.z = step.z;
    } else if (!this.hostDown && (mv.x !== 0 || mv.y !== 0)) {
      const fx = -Math.sin(p.yaw);
      const fz = -Math.cos(p.yaw);
      const rx = Math.cos(p.yaw);
      const rz = -Math.sin(p.yaw);
      const step = moveCircle(p.x, p.z, PLAYER_R, (fx * mv.y + rx * mv.x) * speed * dt, (fz * mv.y + rz * mv.x) * speed * dt, cols, p.y);
      moving = true;
      p.x = step.x;
      p.z = step.z;
    }
    const floor = standHeight(p.x, p.z, PLAYER_R, cols, p.y);
    if (edges.jump && p.vy === 0 && p.y <= floor + 0.06) {
      p.vy = jumpVelocity(this.build);
      this.audio.jump();
    }
    p.vy -= GRAVITY * dt;
    p.y += p.vy * dt;
    const landed = standHeight(p.x, p.z, PLAYER_R, cols, p.y);
    if (p.y <= landed) {
      p.y = landed;
      if (p.vy < 0) p.vy = 0;
    }
    if (moving && p.y <= landed + 0.04) {
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = 0.42;
        this.audio.step();
      }
    }
    this.pushOutOfBarricades();
    p.regenDelay = Math.max(0, p.regenDelay - dt);
    if (p.hp > 0 && p.hp < p.maxHp && p.regenDelay <= 0) {
      p.hp = Math.min(p.maxHp, p.hp + this.build.regen * dt);
    }
    this.positionCamera(moving);
    this.kick = Math.max(0, this.kick - dt * 8);
    this.flashT = Math.max(0, this.flashT - dt);
    if (this.hostDown) this.downCam = Math.min(1, this.downCam + dt * 2.4);
    else this.downCam = Math.max(0, this.downCam - dt * 1.5);
    this.poseTools();
    if (this.view) {
      const gun = computeGun(this.build, this.player.weapon);
      const frac = this.player.reloadT > 0 ? this.player.reloadT / Math.max(0.01, this.player.reloadDur) : 0;
      this.view.pose(frac, gun.id === "shotgun");
      this.applyViewPose();
      const bob = moving ? 1 : 0;
      const ads = this.adsBlend;
      const idle = this.reduced ? 0 : Math.sin(this.time * 2.2) * 0.005;
      this.view.root.position.x += Math.sin(this.time * 8) * 0.012 * bob * (1 - ads);
      this.view.root.position.y += Math.abs(Math.cos(this.time * 8)) * -0.01 * bob * (1 - ads) - this.kick * 0.02 + (moving ? Math.sin(this.time * 9) * 0.012 : idle) * (1 - ads);
      this.view.root.position.z -= this.kick * 0.08;
      this.view.root.rotation.x += this.kick * 0.22;
      this.view.root.rotation.z = 0;
      this.view.flash.visible = this.flashT > 0 && frac <= 0;
      const reaching = this.reviveHeld && !this.hostDown && !!this.revivePrompt().label;
      this.view.root.visible = !this.toolPreview && !this.repairing && this.swingU < 0 && !reaching;
    }
  }

  private applyViewPose(): void {
    if (!this.view) return;
    const ads = this.adsBlend;
    const hold = this.view.hold;
    const aimed = this.view.adsHold;
    this.view.root.position.set(
      THREE.MathUtils.lerp(hold.x, aimed.x, ads),
      THREE.MathUtils.lerp(hold.y, aimed.y, ads),
      THREE.MathUtils.lerp(hold.z, aimed.z, ads),
    );
    this.view.root.rotation.order = "YXZ";
    this.view.root.rotation.y = this.view.aimYaw * (1 - ads);
    this.view.root.rotation.x = THREE.MathUtils.lerp(this.view.aimPitch, this.view.adsPitch, ads);
    this.view.root.rotation.z = 0;
    this.view.root.updateMatrixWorld(true);
  }

  /** Camera-space barrel check. Muzzle must be farther into the screen than the grip. */
  viewAudit(ads = false): Record<string, number | boolean | string> {
    if (!this.view) return { ok: false, reason: "no view" };
    const prev = this.adsBlend;
    this.adsBlend = ads ? 1 : 0;
    this.applyViewPose();
    this.adsBlend = prev;
    const pts: THREE.Vector3[] = [];
    const localPts: THREE.Vector3[] = [];
    this.view.root.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(this.view.root.matrixWorld).invert();
    this.view.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const attr = mesh.isMesh && mesh.userData.gun ? mesh.geometry?.getAttribute("position") : null;
      if (!mesh.isMesh || !attr) return;
      mesh.updateWorldMatrix(true, false);
      const step = Math.max(1, Math.floor(attr.count / 220));
      for (let i = 0; i < attr.count; i += step) {
        const world = new THREE.Vector3().fromBufferAttribute(attr as THREE.BufferAttribute, i).applyMatrix4(mesh.matrixWorld);
        localPts.push(world.clone().applyMatrix4(invRoot));
        const cam = world.clone();
        this.camera.worldToLocal(cam);
        pts.push(cam);
      }
    });
    if (pts.length < 8) return { ok: false, reason: "no gun verts", n: pts.length };
    const c = new THREE.Vector3();
    for (const p of pts) c.add(p);
    c.multiplyScalar(1 / pts.length);
    const endA = new THREE.Vector3();
    const endB = new THREE.Vector3();
    let aN = 0, bN = 0, aLow = Infinity, bLow = Infinity;
    let aSight = new THREE.Vector3();
    let bSight = new THREE.Vector3();
    let aSightY = -Infinity, bSightY = -Infinity;
    // Classify in viewmodel space, where the grip hangs in -Y. Pitch must not swap the ends.
    let minL = Infinity, maxL = -Infinity;
    const localAxis = new THREE.Vector3(0, 0, -1);
    {
      const lc = new THREE.Vector3();
      for (const p of localPts) lc.add(p);
      lc.multiplyScalar(1 / localPts.length);
      let lxx = 0, lxy = 0, lxz = 0, lyy = 0, lyz = 0, lzz = 0;
      for (const p of localPts) {
        const x = p.x - lc.x, y = p.y - lc.y, z = p.z - lc.z;
        lxx += x * x; lxy += x * y; lxz += x * z; lyy += y * y; lyz += y * z; lzz += z * z;
      }
      for (let i = 0; i < 24; i++) {
        const x = lxx * localAxis.x + lxy * localAxis.y + lxz * localAxis.z;
        const y = lxy * localAxis.x + lyy * localAxis.y + lyz * localAxis.z;
        const z = lxz * localAxis.x + lyz * localAxis.y + lzz * localAxis.z;
        localAxis.set(x, y, z).normalize();
      }
      for (const p of localPts) {
        const t = localAxis.dot(p);
        if (t < minL) minL = t;
        if (t > maxL) maxL = t;
      }
    }
    const spanL = Math.max(0.001, maxL - minL);
    for (let i = 0; i < pts.length; i++) {
      const t = localAxis.dot(localPts[i]);
      const p = pts[i];
      const ly = localPts[i].y;
      if (t < minL + spanL * 0.18) {
        endA.add(p); aN += 1; if (ly < aLow) aLow = ly;
        if (ly > aSightY) { aSightY = ly; aSight = p.clone(); }
      }
      if (t > maxL - spanL * 0.18) {
        endB.add(p); bN += 1; if (ly < bLow) bLow = ly;
        if (ly > bSightY) { bSightY = ly; bSight = p.clone(); }
      }
    }
    endA.multiplyScalar(1 / Math.max(1, aN));
    endB.multiplyScalar(1 / Math.max(1, bN));
    // The grip end hangs below the bore. The other end is the muzzle. Never swap on camera Z.
    const gripLow = aLow < bLow;
    const muzzle = gripLow ? endB : endA;
    const rear = gripLow ? endA : endB;
    const sightPt = gripLow ? aSight : bSight;
    const barrel = muzzle.clone().sub(rear).normalize();
    const dot = barrel.dot(new THREE.Vector3(0, 0, -1));
    const ndc = (p: THREE.Vector3) => {
      const v = new THREE.Vector4(p.x, p.y, p.z, 1).applyMatrix4(this.camera.projectionMatrix);
      return { x: v.x / v.w, y: v.y / v.w };
    };
    const m = ndc(muzzle);
    const r = ndc(rear);
    const s = ndc(sightPt);
    const gun = ndc(c);
    const depth = muzzle.z < rear.z - 0.15;
    const muzzleCenter = Math.abs(m.x) < 0.15 && Math.abs(m.y) < 0.18;
    const gripCorner = r.x > 0.05 && r.y < -0.12;
    const aimed = dot > (ads ? 0.98 : 0.9);
    const sightCenter = ads ? Math.abs(s.x) < 0.12 && Math.abs(s.y) < 0.12 : true;
    const lowerCenter = ads ? gun.y < -0.04 && Math.abs(gun.x) < 0.22 : true;
    const ok = depth && muzzleCenter && (ads ? sightCenter && lowerCenter && aimed : gripCorner && aimed);
    return {
      ok,
      ads,
      dot: Number(dot.toFixed(3)),
      muzzleZ: Number(muzzle.z.toFixed(3)),
      gripZ: Number(rear.z.toFixed(3)),
      depth,
      muzzleX: Number(m.x.toFixed(3)),
      muzzleY: Number(m.y.toFixed(3)),
      gripX: Number(r.x.toFixed(3)),
      gripY: Number(r.y.toFixed(3)),
      sightX: Number(s.x.toFixed(3)),
      sightY: Number(s.y.toFixed(3)),
      gunY: Number(gun.y.toFixed(3)),
      muzzleCenter,
      gripCorner,
      aimed,
    };
  }

  private positionCamera(moving = false): void {
    const p = this.player;
    const bob = Math.sin(this.time * 9) * (moving ? 0.03 : 0);
    const mag = this.reduced ? 0 : this.shake;
    const zoom = this.aim.fov + (this.aim.fov * 0.78 - this.aim.fov) * this.adsBlend;
    if (Math.abs(this.camera.fov - zoom) > 0.05) {
      this.camera.fov = zoom;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(p.x + (Math.random() - 0.5) * mag * 0.07, p.y + 1.55 - this.downCam * 0.95 + bob + (Math.random() - 0.5) * mag * 0.05, p.z);
    this.camera.rotation.order = "YXZ";
    this.camera.rotation.y = p.yaw;
    this.camera.rotation.x = p.pitch - this.hitKick * 0.2 + this.downCam * 0.35;
    this.camera.rotation.z = Math.sin(this.hurtDir) * this.hitKick * 0.08 + this.downCam * 0.4;
    this.shake = Math.max(0, this.shake - 0.016 * 2.2);
    this.hitKick = Math.max(0, this.hitKick - 0.016 * 7);
  }

  private poseTools(): void {
    this.ensureTools();
    const reaching = this.reviveHeld && !this.hostDown && !!this.revivePrompt().label;
    const fixing = this.repairing || this.swingU >= 0;
    if (this.reviveHand) {
      this.reviveHand.visible = reaching;
      if (reaching) {
        const dip = 0.5 + Math.sin(this.time * 3) * 0.03;
        this.reviveHand.position.set(0.16, -0.16 - dip * 0.02, -0.38);
        this.reviveHand.rotation.set(0.9, -0.35, 0.2);
      }
    }
    if (!this.hammer) return;
    const elbow = this.hammer.getObjectByName("elbow");
    const wrist = this.hammer.getObjectByName("wrist");
    if (this.toolPreview && elbow && wrist) {
      this.hammer.visible = true;
      elbow.rotation.x = 0.5;
      wrist.rotation.x = 0.2;
      return;
    }
    this.hammer.visible = fixing && !reaching && !!elbow && !!wrist;
    if (!this.hammer.visible || !elbow || !wrist) return;
    const u = this.swingU < 0 ? 0 : Math.min(1, this.swingU);
    const pose = (from: number, to: number, k: number) => from + (to - from) * k;
    const smooth = (k: number) => k * k * (3 - 2 * k);
    let elbowX = 0.45;
    let wristX = 0.2;
    if (u < 0.28) {
      const k = smooth(u / 0.28);
      elbowX = pose(0.45, 1.15, k);
      wristX = pose(0.2, -0.35, k);
    } else if (u < 0.5) {
      const k = smooth((u - 0.28) / 0.22);
      elbowX = pose(1.15, 0.32, k);
      wristX = pose(-0.35, 0.55, k);
    } else if (u < 0.66) {
      elbowX = 0.32;
      wristX = 0.42;
    } else {
      const k = smooth((u - 0.66) / 0.34);
      elbowX = pose(0.32, 0.45, k);
      wristX = pose(0.42, 0.2, k);
    }
    elbow.rotation.x = elbowX;
    wrist.rotation.x = wristX;
  }

  private ensureTools(): void {
    if (this.hammer && this.reviveHand && this.hammer.userData.folk === this.folkId) return;
    if (this.hammer) this.camera.remove(this.hammer);
    if (this.reviveHand) this.camera.remove(this.reviveHand);
    this.hammer = null;
    this.reviveHand = null;
    const wood = new THREE.MeshStandardMaterial({ map: woodGrainTexture(), color: 0xc48a48, roughness: 0.62, metalness: 0 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xb7c0c8, roughness: 0.28, metalness: 0.72 });
    const hammer = new THREE.Group();
    hammer.position.set(0.24, -0.16, -0.14);
    const elbow = new THREE.Group();
    elbow.name = "elbow";
    elbow.position.set(0, 0, -0.13);
    const wrist = new THREE.Group();
    wrist.name = "wrist";
    wrist.position.set(0, 0, -0.12);
    wrist.rotation.z = 1.15;
    const leather = new THREE.MeshStandardMaterial({ color: 0x6b3a22, roughness: 0.78, metalness: 0 });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.18, 14), wood);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, -0.01, -0.11);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.05, 12), leather);
    wrap.rotation.x = Math.PI / 2;
    wrap.position.set(0, -0.01, -0.08);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 16), steel);
    head.rotation.z = Math.PI / 2;
    head.position.set(0, -0.01, -0.19);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.016, 14), steel);
    face.rotation.z = Math.PI / 2;
    face.position.set(0.054, -0.01, -0.19);
    const folk = folkById(this.folkId);
    const grip = createHand(0.015, { sleeve: true, arm: true, fur: folk.skin, sleeveColor: new THREE.Color(folk.shirt).multiplyScalar(0.4).getHex() });
    grip.position.set(0, -0.01, -0.09);
    wrist.add(grip, handle, wrap, head, face);
    elbow.add(wrist);
    hammer.add(elbow);
    hammer.visible = false;
    hammer.userData.folk = this.folkId;
    this.camera.add(hammer);
    this.camera.updateMatrixWorld(true);
    const aim = new THREE.Vector3(0.1, -0.08, -0.48);
    this.camera.localToWorld(aim);
    hammer.lookAt(aim);
    hammer.rotateY(Math.PI);
    this.hammer = hammer;
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0xe9fbff,
      roughness: 0.04,
      metalness: 0,
      transmission: 0.85,
      thickness: 0.04,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const fluid = new THREE.MeshStandardMaterial({
      color: 0x7dffe0,
      emissive: 0x1ee6a0,
      emissiveIntensity: 2.4,
      roughness: 0.18,
      metalness: 0,
    });
    const stim = new THREE.Group();
    stim.scale.setScalar(1.65);
    const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.18, 20), glass);
    vial.rotation.x = Math.PI / 2;
    vial.position.set(0, 0, -0.1);
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 16), fluid);
    liquid.rotation.x = Math.PI / 2;
    liquid.position.set(0, 0, -0.09);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.018, 14), steel);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(0, 0, -0.02);
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.0015, 0.05, 8), steel);
    needle.rotation.x = Math.PI / 2;
    needle.position.set(0, 0, -0.22);
    const stimHand = createHand(0.028, { arm: false, sleeve: false, fur: folkById(this.folkId).skin, sleeveColor: folkById(this.folkId).shirt });
    stimHand.position.copy(vial.position);
    stim.add(stimHand, vial, liquid, cap, needle);
    stim.visible = false;
    this.camera.add(stim);
    this.reviveHand = stim;
  }

  private tryFire(dt: number): void {
    const gun = computeGun(this.build, this.player.weapon);
    const spreadDeg = gun.spread * (this.adsBlend > 0.55 ? 0.7 : 1);
    this.player.shotT = Math.max(0, this.player.shotT - dt);
    if (this.player.reloadT > 0) {
      this.player.reloadT -= dt;
      if (this.player.reloadT <= 0) this.player.mags[gun.id] = gun.mag;
      return;
    }
    if (!this.input.fireHeld && !this.autofire) return;
    if (this.hostDown) return;
    if (this.player.shotT > 0) return;
    if ((this.player.mags[gun.id] ?? 0) <= 0) {
      this.startReload(gun);
      return;
    }
    this.player.mags[gun.id] -= 1;
    this.player.shotT = 60 / gun.rpm;
    this.audio.shoot(gun.id);
    this.flashT = 0.09;
    this.kick = 1;
    if (gun.id === "shotgun") this.shake = Math.min(1, this.shake + 0.34);
    this.camera.getWorldDirection(_aim);
    const ox = this.camera.position.x;
    const oy = this.camera.position.y;
    const oz = this.camera.position.z;
    this.fxShots += 1;
    if (this.session.role === "client") {
      this.session.sendShot({
        ox,
        oy,
        oz,
        dx: _aim.x,
        dy: _aim.y,
        dz: _aim.z,
        damage: gun.damage,
        pellets: gun.pellets,
        spread: spreadDeg,
        range: gun.range,
        falloff: gun.falloff,
        head: headshotMul(this.build),
      });
      this.traceFromGun = true;
      const painted = this.paintShot(ox, oy, oz, _aim.x, _aim.y, _aim.z, gun.pellets, spreadDeg, gun.range);
      this.traceFromGun = false;
      if (painted !== "miss") {
        this.audio.hit();
        if (painted === "head") this.audio.headshot();
      }
      return;
    }
    const spread = THREE.MathUtils.degToRad(spreadDeg);
    this.creditId = null;
    _origin.set(ox, oy, oz);
    let landed = false;
    let headed = false;
    const mul = headshotMul(this.build);
    this.traceFromGun = true;
    const spray = gun.pellets > 1;
    for (let i = 0; i < (spray ? gun.pellets : 1); i++) {
      if (spray && i > 0) this.pelletDir(_aim, spread, _shot);
      else _shot.copy(_aim);
      const shot = this.firePellet(_origin, _shot, gun.damage, gun.range, gun.falloff, mul);
      if (shot !== "miss") landed = true;
      if (shot === "head") headed = true;
    }
    this.traceFromGun = false;
    if (landed) {
      this.audio.hit();
      if (headed) this.audio.headshot();
    }
    this.noteBang("host", {
      ox,
      oy,
      oz,
      dx: _aim.x,
      dy: _aim.y,
      dz: _aim.z,
      damage: gun.damage,
      pellets: gun.pellets,
      spread: spreadDeg,
      range: gun.range,
      falloff: gun.falloff,
      seq: this.fxShots,
    });
    if (this.player.mags[gun.id] <= 0) this.startReload(gun);
  }

  private pelletDir(dir: THREE.Vector3, spread: number, out: THREE.Vector3): void {
    if (spread < 0.0002) {
      out.copy(dir);
      return;
    }
    const up = Math.abs(dir.y) > 0.95 ? _alt : _up;
    _tan.crossVectors(up, dir).normalize();
    _bit.crossVectors(dir, _tan);
    const theta = Math.random() * Math.PI * 2;
    const phi = spread * Math.sqrt(Math.random());
    out.copy(dir);
    out.addScaledVector(_tan, Math.cos(theta) * Math.sin(phi));
    out.addScaledVector(_bit, Math.sin(theta) * Math.sin(phi));
    out.normalize();
  }

  private firePellet(origin: THREE.Vector3, dir: THREE.Vector3, damage: number, range: number, falloff: number, headMul: number): "head" | "body" | "miss" {
    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const walls = this.map?.colliders ?? [];
    let best = this.map ? firstWall(ox, oy, oz, dir.x, dir.y, dir.z, walls, range) : range;
    let hit: Enemy | null = null;
    let head = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      for (const hb of hurtboxes(e)) {
        const t = raySphere(ox, oy, oz, dir.x, dir.y, dir.z, hb.x, hb.y, hb.z, hb.r);
        if (t !== null && t < best) {
          best = t;
          hit = e;
          head = hb.head;
        }
      }
    }
    const hx = ox + dir.x * best;
    const hy = oy + dir.y * best;
    const hz = oz + dir.z * best;
    const from = this.tracerStart(ox, oy, oz);
    this.tracer(from.x, from.y, from.z, hx, hy, hz);
    if (!hit) {
      if (best < range - 0.05) this.markImpact(hx, hy, hz, dir);
      return "miss";
    }
    const mul = head ? Math.max(2.5, headMul) : 1;
    let dmg = damage * mul;
    if (falloff > 0) dmg *= 1 - Math.min(1, best / falloff) * 0.75;
    dmg *= this.shooterAura(this.creditId, ox, oz);
    hit.knockX = dir.x;
    hit.knockY = dir.y;
    hit.knockZ = dir.z;
    this.damageEnemy(hit, dmg, this.creditId);
    this.blood(hx, hy, hz, head);
    this.noteSplat(hx, hy, hz, head, this.creditId || "host");
    return head ? "head" : "body";
  }

  private paintShot(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, pellets: number, spreadDeg: number, range: number): "head" | "body" | "miss" {
    const spread = THREE.MathUtils.degToRad(spreadDeg);
    const n = Math.max(1, Math.min(16, pellets | 0));
    let touched = false;
    let head = false;
    for (let i = 0; i < n; i++) {
      _aim.set(dx, dy, dz);
      if (_aim.lengthSq() < 1e-8) _aim.set(0, 0, -1);
      _aim.normalize();
      if (n > 1 && i > 0) this.pelletDir(_aim, spread, _shot);
      else _shot.copy(_aim);
      let dist = Math.min(range, 36);
      let pelletHead = false;
      let hitThis = false;
      const walls = this.map?.colliders ?? [];
      if (walls.length) dist = Math.min(dist, firstWall(ox, oy, oz, _shot.x, _shot.y, _shot.z, walls, dist));
      for (const e of this.enemies) {
        if (!e.alive) continue;
        for (const hb of hurtboxes(e)) {
          const t = raySphere(ox, oy, oz, _shot.x, _shot.y, _shot.z, hb.x, hb.y, hb.z, hb.r);
          if (t !== null && t < dist) {
            dist = t;
            hitThis = true;
            pelletHead = hb.head;
            e.hitFlash = 1;
          }
        }
      }
      if (hitThis) {
        touched = true;
        if (pelletHead) head = true;
        this.blood(ox + _shot.x * dist, oy + _shot.y * dist, oz + _shot.z * dist, pelletHead);
      }
      if (!hitThis && dist < range - 0.05) this.markImpact(ox + _shot.x * dist, oy + _shot.y * dist, oz + _shot.z * dist, _shot);
      const from = this.tracerStart(ox, oy, oz);
      this.tracer(from.x, from.y, from.z, ox + _shot.x * dist, oy + _shot.y * dist, oz + _shot.z * dist);
    }
    if (!touched) return "miss";
    return head ? "head" : "body";
  }

  private damageEnemy(e: Enemy, dmg: number, credit: string | null = this.creditId): void {
    if (!e.alive || dmg <= 0) return;
    e.hp -= dmg;
    e.hitFlash = e.hp <= 0 ? 0 : 1;
    if (e.hp <= 0) this.killEnemy(e, credit);
  }

  private killEnemy(e: Enemy, credit: string | null = null): void {
    if (!e.alive) return;
    e.alive = false;
    e.hp = 0;
    e.state = "dead";
    e.deadTimer = 0;
    e.hitFlash = 0;
    this.dropBody(e);
    const payout = Math.max(1, Math.round(e.coins * this.coinMul()));
    const remote = credit ? this.session.remotes.get(credit) : undefined;
    if (remote) {
      remote.kills += 1;
      remote.earned += payout;
      remote.coins += payout;
    } else {
      this.kills += 1;
      this.dropCoin(e.x, e.z, payout);
    }
    this.burst(e.x, e.height * 0.6, e.z, e.boss ? 0xffb703 : 0xfff6e8, e.boss ? 16 : 8);
    this.audio.poof();
    this.checkClear();
  }

  private checkClear(): void {
    if (this.freeze || this.between || this.phase !== "playing") return;
    if (this.queue.length) return;
    if (this.enemies.some((e) => e.alive)) return;
    this.between = true;
    this.breakLeft = 15;
    this.grantWaveBonus();
    const missing = this.player.maxHp - this.player.hp;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + missing * 0.25);
    this.audio.wave();
    this.saveBest();
  }

  private beginWave(): void {
    if (this.session.role === "client") {
      this.phase = "playing";
      this.between = false;
      return;
    }
    this.wave += 1;
    this.between = false;
    this.breakLeft = 0;
    const scale = threatScale(this.partyCount());
    this.queue = planWave(this.wave, DIFFICULTY[this.difficulty].count * scale.count);
    this.gateLoads = this.windows.map(() => 0);
    this.gateCursor = 0;
    this.phase = "playing";
    this.spawnT = 0.15;
    this.audio.wave();
    this.hud.syncTally(this.wave);
    this.saveBest();
  }

  private pumpSpawns(dt: number): void {
    if (!this.map) return;
    this.spawnT -= dt;
    const alive = this.enemies.filter((e) => e.alive).length;
    const cap = threatScale(this.partyCount()).alive;
    if (this.spawnT > 0 || !this.queue.length || alive >= cap) return;
    const kind = this.queue.shift()!;
    const boss = kind === "chud" || kind === "nyx";
    if (boss || !this.windows.length) {
      const spot = boss ? this.map.bossSpawn : this.pickSpawn();
      const e = createEnemy(kind, this.wave, spot.x, spot.z, this.enemyTune());
      e.gateId = -1;
      this.addEnemy(e);
    } else {
      const gate = this.pickGate();
      const slot = (this.gateLoads[this.windows.indexOf(gate)] ?? 1) - 1;
      const along = ((slot % 3) - 1) * 0.55;
      const ox = gate.outX + (gate.axis === "x" ? along : 0);
      const oz = gate.outZ + (gate.axis === "z" ? along : 0);
      const e = createEnemy(kind, this.wave, ox, oz, this.enemyTune());
      e.outX = ox;
      e.outZ = oz;
      e.inX = gate.inX;
      e.inZ = gate.inZ;
      e.gateId = gate.id;
      e.state = "breach";
      e.y = 0;
      e.group.scale.setScalar(1);
      this.addEnemy(e);
    }
    if (boss) {
      this.audio.boss();
      this.hud.toast(kind === "chud" ? "The Chud waddles in. Jump the slam." : "Nyx dropped in. Keep your distance.");
    }
    this.spawnT = boss ? 0.4 : 0.68;
  }

  private pickSpawn(): { x: number; z: number } {
    const spots = [...(this.map?.spawns ?? [{ x: 0, z: 0 }])].sort((a, b) => {
      const da = Math.hypot(a.x - this.player.x, a.z - this.player.z);
      const db = Math.hypot(b.x - this.player.x, b.z - this.player.z);
      return db - da;
    });
    for (const s of spots) {
      if (Math.hypot(s.x - this.player.x, s.z - this.player.z) < 7) continue;
      if (this.map && overlaps(s.x, s.z, 0.7, this.map.colliders)) continue;
      return s;
    }
    return spots[0];
  }

  private separate(): void {
    const list = this.enemies.filter((e) => e.alive && e.state !== "leap");
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let d = Math.hypot(dx, dz);
        const min = (a.radius + b.radius) * 0.82;
        if (d < 0.0001) {
          a.x += 0.04;
          continue;
        }
        if (d < min) {
          const push = (min - d) * 0.5;
          dx /= d;
          dz /= d;
          const cols = this.map?.colliders ?? [];
          const ax = a.x - dx * push;
          const az = a.z - dz * push;
          const bx = b.x + dx * push;
          const bz = b.z + dz * push;
          if (!overlaps(ax, az, a.radius * 0.7, cols)) {
            a.x = ax;
            a.z = az;
          }
          if (!overlaps(bx, bz, b.radius * 0.7, cols)) {
            b.x = bx;
            b.z = bz;
          }
        }
      }
    }
    if (!this.map) return;
    for (const e of list) this.shove(e);
  }

  private shove(e: Enemy): void {
    if (!this.map || !overlaps(e.x, e.z, e.radius * 0.75, this.map.colliders)) return;
    for (let ring = 0.25; ring <= 2.2; ring += 0.25) {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const nx = e.x + Math.cos(ang) * ring;
        const nz = e.z + Math.sin(ang) * ring;
        if (!overlaps(nx, nz, e.radius * 0.75, this.map.colliders)) {
          e.x = nx;
          e.z = nz;
          return;
        }
      }
    }
  }

  private updateWorld(dt: number): void {
    this.tickSlaps(dt);
    const slow = this.player.slowT > 0 || this.guestSlow > 0 ? 0.38 : 1;
    for (const p of this.projs) {
      if (p.dead) continue;
      const sdt = p.slowable ? dt * slow : dt;
      p.vy -= 14 * sdt;
      const nx = p.x + p.vx * sdt;
      const ny = p.y + p.vy * sdt;
      const nz = p.z + p.vz * sdt;
      p.life -= sdt;
      const hitWall = this.map ? overlaps(nx, nz, 0.2, this.map.colliders) && ny < 2.4 : false;
      const hitGround = ny <= 0.16;
      if ((hitWall || hitGround || p.life <= 0) && p.kind === "grenade" && p.bounces < 1 && p.life > 0) {
        p.bounces += 1;
        p.vx *= -0.42;
        p.vz *= -0.42;
        p.vy = Math.abs(p.vy) * 0.5;
        p.y = Math.max(0.2, p.y);
      } else if (hitWall || hitGround || p.life <= 0) {
        this.detonate(p);
      } else {
        p.x = nx;
        p.y = ny;
        p.z = nz;
        if (p.kind === "throw") {
          for (const body of this.livingPlayers()) {
            const d = Math.hypot(p.x - body.x, p.z - body.z);
            if (d < 0.75 && Math.abs(p.y - (body.y + 1.05)) < 1.2) {
              this.hurtBody(body.id, p.damage, p.vx * 0.25, p.vz * 0.25);
              this.detonate(p);
              break;
            }
          }
        }
      }
      p.mesh.position.set(p.x, p.y, p.z);
    }
    this.projs = this.projs.filter((p) => {
      if (!p.dead) return true;
      p.mesh.removeFromParent();
      (p.mesh.material as THREE.Material).dispose();
      return false;
    });

    for (const c of this.coins) {
      c.age += dt;
      c.mesh.rotation.y += dt * 4;
      if (c.age > 0.28) {
        const dx = this.player.x - c.x;
        const dz = this.player.z - c.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.15) {
          this.coinsN += c.value;
          this.earned += c.value;
          this.audio.coin();
          c.age = -100;
          continue;
        }
        const sp = 8 + Math.max(0, 16 - d);
        c.x += (dx / (d || 1)) * sp * dt;
        c.z += (dz / (d || 1)) * sp * dt;
      }
      c.y = 0.45 + Math.sin(this.time * 5 + c.age) * 0.06;
      c.mesh.position.set(c.x, c.y, c.z);
    }
    this.coins = this.coins.filter((c) => {
      if (c.age > -50) return true;
      c.mesh.removeFromParent();
      return false;
    });
    this.updateFx(dt);
  }

  private updateFx(dt: number): void {
    if (this.session.role === "client") this.stepThrows(dt);
    const hurt = this.session.role === "host";
    for (const s of this.shocks) {
      s.r += s.speed * dt;
      s.mesh.position.set(s.x, 0.08, s.z);
      s.mesh.scale.setScalar(Math.max(0.2, s.r));
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - s.r / s.maxR);
      if (hurt && s.fromBoss) {
        for (const body of this.livingPlayers()) {
          if (s.hitIds.has(body.id) || body.y > 0.75) continue;
          const dx = body.x - s.x;
          const dz = body.z - s.z;
          const d = Math.hypot(dx, dz);
          if (Math.abs(d - s.r) < 0.9) {
            s.hitIds.add(body.id);
            const len = d || 1;
            this.hurtBody(body.id, s.damage, (dx / len) * 9, (dz / len) * 9);
          }
        }
      }
    }
    this.shocks = this.shocks.filter((s) => {
      if (s.r < s.maxR) return true;
      s.mesh.removeFromParent();
      (s.mesh.material as THREE.Material).dispose();
      return false;
    });
    for (const b of this.bits) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.vy -= 12 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.y < 0.05) {
        b.y = 0.05;
        b.vy *= -0.3;
      }
      b.mesh.position.set(b.x, b.y, b.z);
      const k = Math.max(0, b.life / b.max);
      b.mesh.scale.setScalar(0.15 + k * 0.25);
      b.mesh.visible = b.life > 0;
    }
    for (const t of this.tracers) {
      t.life -= dt;
      t.line.visible = t.life > 0;
    }
  }

  private detonate(p: Proj): void {
    if (p.dead) return;
    p.dead = true;
    if (p.kind === "grenade") {
      const radius = Math.max(4, p.radius || 8.4);
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.x - p.x, e.z - p.z);
        if (d < radius) {
          this.damageEnemy(e, p.damage * (1 - d / (radius + 0.01)), p.credit);
          const push = 5.5 * (1 - d / (radius + 0.01));
          const len = d || 1;
          const nx = e.x + ((e.x - p.x) / len) * push;
          const nz = e.z + ((e.z - p.z) / len) * push;
          if (!this.map || !overlaps(nx, nz, e.radius * 0.7, this.map.colliders)) {
            e.x = nx;
            e.z = nz;
          }
        }
      }
      this.audio.explode();
      this.shake = Math.min(1, this.shake + 0.9);
      this.burst(p.x, Math.max(0.4, p.y), p.z, 0xfff6d0, 10);
      this.burst(p.x, Math.max(0.4, p.y), p.z, 0xffb24a, 16);
      this.spawnShock(p.x, p.z, radius, 0xffb24a, false, 0, 28);
      if (this.session.role === "host") this.session.broadcastBoom(p.x, Math.max(0.4, p.y), p.z, radius);
    } else {
      this.burst(p.x, Math.max(0.2, p.y), p.z, 0xc47a3a, 5);
    }
  }

  private useAbility(id: AbilityId): void {
    if (this.build.abilities[id] <= 0) return;
    if (this.player.cd[id] > 0) return;
    this.player.cd[id] = abilityCooldown(this.build, id);
    if (id === "dash") {
      const mv = this.input.pollMove();
      let mx = mv.x;
      let my = mv.y;
      if (Math.hypot(mx, my) < 0.2) my = 1;
      const fx = -Math.sin(this.player.yaw);
      const fz = -Math.cos(this.player.yaw);
      const rx = Math.cos(this.player.yaw);
      const rz = -Math.sin(this.player.yaw);
      const dx = fx * my + rx * mx;
      const dz = fz * my + rz * mx;
      const len = Math.hypot(dx, dz) || 1;
      this.player.dashX = dx / len;
      this.player.dashZ = dz / len;
      this.player.dashT = 0.18;
      this.player.invuln = Math.max(this.player.invuln, 0.16);
      this.audio.dash();
    } else if (id === "grenade") {
      this.camera.getWorldDirection(_aim);
      this.spawnProj({
        x: this.camera.position.x + _aim.x * 0.5,
        y: this.camera.position.y + _aim.y * 0.5,
        z: this.camera.position.z + _aim.z * 0.5,
        vx: _aim.x * 15,
        vy: _aim.y * 15 + 3.2,
        vz: _aim.z * 15,
        damage: grenadeDamage(this.build),
        kind: "grenade",
        radius: grenadeRadius(this.build),
        slowable: false,
        life: 1.15,
      });
    } else if (id === "slow") {
      this.player.slowT = slowDuration(this.build);
      this.audio.dash();
    } else {
      this.blastShock(this.player.x, this.player.z, shockRadius(this.build), shockDamage(this.build), shockPush(this.build), null);
    }
  }

  private blastShock(x: number, z: number, radius: number, dmg: number, push: number, credit: string | null): void {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - x;
      const dz = e.z - z;
      const d = Math.hypot(dx, dz);
      if (d >= radius) continue;
      const fall = 1 - d / (radius + 0.01);
      this.damageEnemy(e, dmg * fall, credit);
      this.yeet(e, x, z, push * (0.4 + 0.6 * fall));
    }
    this.spawnShock(x, z, radius, 0x7dfff0, false, 0, 28);
    this.spawnShock(x, z, radius * 0.55, 0xf4fffb, false, 0, 18);
    this.burst(x, 0.85, z, 0xd8fff6, 14);
    this.audio.explode();
    this.shake = Math.min(1, this.shake + 0.55);
  }

  private yeet(e: Enemy, ox: number, oz: number, dist: number): void {
    const dx = e.x - ox;
    const dz = e.z - oz;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dx / len;
    const nz = dz / len;
    let left = dist;
    const walls = this.map?.colliders ?? [];
    while (left > 0.15) {
      const step = Math.min(0.4, left);
      const x = e.x + nx * step;
      const z = e.z + nz * step;
      if (walls.length && overlaps(x, z, e.radius * 0.62, walls)) break;
      e.x = x;
      e.z = z;
      left -= step;
    }
  }

  private dropBody(e: Enemy): void {
    if (!e.skinned || e.limp) return;
    const active = this.dolls.filter((row) => row.doll.sim);
    if (active.length >= 4) active[0].doll.sim = false;
    const doll = createRagdoll(e.skinned.object, e.knockX ?? Math.sin(e.yaw), e.knockY ?? 0.2, e.knockZ ?? Math.cos(e.yaw));
    if (!doll) return;
    e.limp = true;
    this.dolls.push({ enemy: e, doll });
    this.stain(e);
  }

  private stain(e: Enemy): void {
    const root = e.skinned?.object;
    if (!root) return;
    const spots = ["Head", "Spine", "Hips", "UpperLegL", "UpperArmR", "mixamorigSpine", "mixamorigHead"];
    spots.forEach((name, i) => {
      const bone = root.getObjectByName(name);
      if (!bone) return;
      const blot = new THREE.Mesh(this.bloodGeo, this.bloodMat);
      blot.scale.setScalar(i === 0 ? 0.28 : 0.16 + (i % 3) * 0.04);
      blot.position.set(i % 2 === 0 ? 0.05 : -0.04, 0.02, 0.05);
      blot.rotation.x = -0.2;
      blot.renderOrder = 2;
      bone.add(blot);
    });
    const pool = new THREE.Mesh(this.bloodGeo, this.bloodMat);
    pool.scale.setScalar(0.04);
    pool.renderOrder = 2;
    pool.userData.blood = true;
    this.scene.add(pool);
    this.placePool(pool, e.x, e.z);
    e.pool = pool;
  }

  private placePool(pool: THREE.Mesh, x: number, z: number): void {
    _poolRay.set(_poolO.set(x, 12, z), _poolDown);
    const root = this.map?.group ?? this.scene;
    const hits = _poolRay.intersectObject(root, true);
    let y = 0.04;
    const normal = _poolN.set(0, 1, 0);
    for (const hit of hits) {
      const mesh = hit.object as THREE.Mesh;
      if (!mesh.isMesh) continue;
      const material = mesh.material as THREE.Material & { opacity?: number };
      if (!Array.isArray(mesh.material) && material.transparent && (material.opacity ?? 1) < 0.45) continue;
      y = hit.point.y;
      if (hit.face) {
        normal.copy(hit.face.normal).transformDirection(mesh.matrixWorld);
        if (normal.y < 0) normal.negate();
        if (normal.y < 0.35) normal.set(0, 1, 0);
      }
      break;
    }
    pool.position.set(x, y, z).addScaledVector(normal, 0.03);
    pool.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  }

  private stepDolls(dt: number): void {
    for (const row of this.dolls) {
      if (row.doll.sim) stepRagdoll(row.doll, dt);
      const pool = row.enemy.pool;
      if (pool) {
        const next = Math.min(0.85, pool.scale.x + dt * 0.4);
        pool.scale.setScalar(next);
        this.placePool(pool, row.enemy.x, row.enemy.z);
      }
    }
  }

  private reap(): void {
    const gone = this.enemies.filter((e) => e.remove);
    if (!gone.length) return;
    const dead = new Set(gone);
    this.dolls = this.dolls.filter((row) => !dead.has(row.enemy));
    for (const e of gone) {
      e.pool?.removeFromParent();
      disposeEnemy(e);
    }
    this.enemies = this.enemies.filter((e) => !e.remove);
  }

  private blood(x: number, y: number, z: number, head: boolean): void {
    this.bloodSeen += 1;
    this.burst(x, y, z, head ? 0xff2438 : 0x8e1424, head ? 11 : 5);
    if (head) this.burst(x, y + 0.12, z, 0xffc8cc, 3);
  }

  private noteSplat(x: number, y: number, z: number, head: boolean, by: string): void {
    this.recentSplats.push({ x, y, z, head, by });
    if (this.recentSplats.length > 14) this.recentSplats.shift();
  }

  private flinch(kx: number, kz: number): void {
    this.shake = Math.min(1, this.shake + 0.9);
    this.hitKick = 1;
    const len = Math.hypot(kx, kz);
    const sx = len > 0.2 ? -kx : Math.sin(this.player.yaw);
    const sz = len > 0.2 ? -kz : Math.cos(this.player.yaw);
    this.hurtDir = Math.atan2(sx, sz) - this.player.yaw;
    this.audio.hurt();
    this.hud.hurt(this.hurtDir);
  }

  private syncThrows(list: { x: number; y: number; z: number; vx: number; vy: number; vz: number }[]): void {
    while (this.throwGhosts.length < list.length) {
      const mesh = new THREE.Mesh(this.pebble, new THREE.MeshBasicMaterial({ color: 0xd9894a }));
      mesh.scale.setScalar(1.8);
      mesh.visible = false;
      this.scene.add(mesh);
      this.throwGhosts.push({ mesh, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0 });
    }
    this.throwGhosts.forEach((ghost, i) => {
      const row = list[i];
      if (!row) {
        ghost.life = 0;
        ghost.mesh.visible = false;
        return;
      }
      ghost.x = row.x;
      ghost.y = row.y;
      ghost.z = row.z;
      ghost.vx = row.vx;
      ghost.vy = row.vy;
      ghost.vz = row.vz;
      ghost.life = 0.45;
      ghost.mesh.position.set(row.x, row.y, row.z);
      ghost.mesh.visible = true;
    });
  }

  private stepThrows(dt: number): void {
    for (const ghost of this.throwGhosts) {
      if (!ghost.mesh.visible) continue;
      ghost.life -= dt;
      ghost.vy -= 14 * dt;
      ghost.x += ghost.vx * dt;
      ghost.y += ghost.vy * dt;
      ghost.z += ghost.vz * dt;
      ghost.mesh.position.set(ghost.x, ghost.y, ghost.z);
      if (ghost.life <= 0 || ghost.y < 0.05) ghost.mesh.visible = false;
    }
  }

  private worldApi(target: { id: string; x: number; y: number; z: number }) {
    return {
      playerX: target.x,
      playerY: target.y,
      playerZ: target.z,
      time: this.time,
      colliders: this.worldColliders(),
      gapColliders: forActors(this.map?.colliders ?? []),
      damagePlayer: (amount: number, kx: number, kz: number) => this.hurtBody(target.id, amount, kx, kz),
      slowPlayer: (seconds: number) => {
        if (target.id === "host") this.player.slowDebuff = Math.max(this.player.slowDebuff, seconds);
      },
      throwProjectile: (x: number, y: number, z: number, damage: number) => {
        const dx = target.x - x;
        const dz = target.z - z;
        const dist = Math.hypot(dx, dz) || 1;
        const speed = 12;
        const t = dist / speed;
        const vy = (1.05 + target.y - y) / t + 0.5 * 14 * t;
        this.spawnProj({
          x,
          y,
          z,
          vx: (dx / dist) * speed,
          vy,
          vz: (dz / dist) * speed,
          damage,
          kind: "throw",
          slowable: true,
          life: 2.6,
        });
      },
      bossShock: (x: number, z: number, damage: number) => {
        this.spawnShock(x, z, 13.5, 0xff7a2a, true, damage, 10);
        this.audio.explode();
        this.shake = Math.min(1, this.shake + 0.5);
      },
      findPath: (x: number, z: number, tx: number, tz: number) => (this.nav ? findPath(this.nav, x, z, tx, tz) : [{ x: tx, z: tz }]),
      gateBoards: (id: number) => this.windows.find((w) => w.id === id)?.boards ?? 0,
      ripBoard: (id: number) => this.ripBoard(id),
      gateBusy: (id: number, self: Enemy) => this.enemies.some((e) => e !== self && e.alive && e.gateId === id && e.state === "tearing"),
    };
  }

  private livingPlayers(): { id: string; x: number; y: number; z: number }[] {
    const list: { id: string; x: number; y: number; z: number }[] = [];
    if (!this.hostDown) list.push({ id: "host", x: this.player.x, y: this.player.y, z: this.player.z });
    for (const remote of this.session.remotes.values()) {
      if (!remote.down) list.push({ id: remote.id, x: remote.x, y: remote.y, z: remote.z });
    }
    if (!list.length) list.push({ id: "host", x: this.player.x, y: this.player.y, z: this.player.z });
    return list;
  }

  private nearestLiving(x: number, z: number): { id: string; x: number; y: number; z: number } {
    const list = this.livingPlayers();
    list.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    return list[0];
  }

  private grantWaveBonus(): void {
    const amount = Math.round((100 + 25 * Math.max(1, this.wave)) * this.coinMul());
    this.waveBonus = { wave: this.wave, amount };
    this.coinsN += amount;
    this.earned += amount;
    this.hud.toast(`+${amount} Wave Bonus`);
    this.audio.coin();
    for (const remote of this.session.remotes.values()) {
      remote.coins += amount;
      remote.earned += amount;
    }
  }

  private hurtBody(id: string, amount: number, kx = 0, kz = 0): void {
    this.recentHurts.push({ id, x: kx, z: kz });
    if (this.recentHurts.length > 8) this.recentHurts.shift();
    if (id !== "host") {
      this.hurtRemote(id, amount);
      return;
    }
    this.damagePlayer(amount, kx, kz);
  }

  damagePlayer(amount: number, kx = 0, kz = 0): void {
    if (this.god || this.player.invuln > 0 || this.player.hp <= 0 || this.hostDown || this.phase === "gameover") return;
    this.player.hp -= amount;
    this.player.invuln = 0.48;
    this.player.regenDelay = 4.2;
    this.player.kx += kx;
    this.player.kz += kz;
    this.flinch(kx, kz);
    if (this.player.hp <= 0) {
      this.player.hp = 0;
      if (this.session.role === "host" && this.session.remotes.size > 0) {
        this.hostDown = true;
        this.downs += 1;
        this.noteDown("host");
      } else if (this.session.role !== "client") {
        this.gameOver();
      }
    }
  }

  private gameOver(): void {
    this.phase = "gameover";
    this.audio.setScene("menu");
    this.overlay = null;
    this.input.fireHeld = false;
    const fresh = this.saveBest();
    this.hud.closeShop();
    this.hud.closeCase();
    this.hud.showOver({
      wave: this.wave,
      kills: this.kills,
      coins: this.coinsN,
      best: this.mapId ? this.best(this.mapId) : this.wave,
      fresh,
    });
    this.audio.hurt();
    clearSave();
  }

  private tryShop(): void {
    if (this.overlay === "shop") {
      this.closeShop();
      return;
    }
    if (this.overlay === "case" || this.phase === "menu" || this.phase === "gameover") return;
    this.openShop();
  }

  private openShop(): void {
    if (this.phase === "menu" || this.phase === "gameover" || this.overlay === "case") return;
    this.overlay = "shop";
    this.input.fireHeld = false;
    this.hud.openShop(this.shopModel());
    this.audio.ui();
  }

  closeShop(): void {
    if (this.overlay !== "shop") return;
    this.overlay = null;
    this.hud.closeShop();
  }

  private onEscape(): void {
    if (this.overlay === "case") {
      if (this.applied) this.closeCase();
      else this.hud.skipCase();
      return;
    }
    if (this.overlay === "shop") this.closeShop();
  }

  buy(caseId: string): void {
    if (this.overlay === "case") return;
    const crate = CASES.find((c) => c.id === caseId);
    if (!crate) return;
    if (this.coinsN < crate.price) {
      this.hud.toast("Not enough coins.");
      this.audio.empty();
      return;
    }
    this.coinsN -= crate.price;
    const forced = this.forced ? rewardById(this.forced) : undefined;
    const coop = this.partyCount() >= 2;
    const reward = forced ?? rollReward(crate.id, Math.random, coop);
    this.pending = reward;
    this.applied = false;
    this.overlay = "case";
    this.input.fireHeld = false;
    const strip = rollStrip(crate.id, reward, WIN_INDEX, 48, Math.random, coop);
    this.audio.unlock();
    this.hud.playCase({
      title: crate.name,
      cards: strip.map((r) => ({ name: r.name, rarity: r.rarity, blurb: r.blurb })),
      winIndex: WIN_INDEX,
      onTick: () => this.audio.tick(),
      onDone: () => this.finishCase(),
    });
    this.hud.refreshShop(this.shopModel());
  }

  finishCase(): void {
    if (!this.pending || this.applied) return;
    this.applied = true;
    const result = applyReward(this.build, this.pending);
    this.player.maxHp = this.build.maxHp;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + result.hpGain);
    this.refillMags();
    this.lastDetail = result.detail;
    if (result.unlock) this.equip(result.unlock, false);
    this.hud.showCaseResult(result.detail, this.pending.rarity);
    this.hud.toast(result.detail);
    this.audio.fanfare(this.pending.rarity);
  }

  closeCase(): void {
    this.hud.closeCase();
    this.overlay = "shop";
    this.hud.openShop(this.shopModel());
  }

  shopNext(): void {
    if (!this.between && this.phase !== "countdown") return;
    this.closeShop();
    this.hud.closeCase();
    this.overlay = null;
    this.beginWave();
  }

  private shopModel(): ShopModel {
    const afford: Record<string, boolean> = {};
    for (const c of CASES) afford[c.id] = this.coinsN >= c.price;
    const lines = describeBuild(this.build);
    return {
      coins: this.coinsN,
      afford,
      owned: lines,
      loadout: lines.filter((l) => l.includes("dmg") || l.startsWith("Max") || l.startsWith("Pistol") || l.startsWith("SMG") || l.startsWith("Shotgun") || l.startsWith("Assault Rifle") || l.includes("level")),
      canSkip: false,
    };
  }

  private scoreRows(): { name: string; folk: string; tag: string; kills: number; coins: number; downs: number; revives: number; you: boolean }[] {
    const chip = (id: string | undefined) => {
      const look = folkById(id);
      return { folk: look.name, tag: look.tag };
    };
    if (this.session.role === "client" && this.lastPlayers.length) {
      return this.lastPlayers.slice(0, 6).map((p) => ({
        name: p.id === this.session.localId ? "You" : p.name,
        ...chip(p.folk),
        kills: p.kills ?? 0,
        coins: p.earned ?? 0,
        downs: p.downs ?? 0,
        revives: p.revives ?? 0,
        you: p.id === this.session.localId,
      }));
    }
    const mine = chip(this.folkId);
    const rows = [
      {
        name: this.session.role === "solo" ? "You" : this.session.name,
        folk: mine.folk,
        tag: mine.tag,
        kills: this.kills,
        coins: this.earned,
        downs: this.downs,
        revives: this.revives,
        you: true,
      },
    ];
    if (this.session.role === "host") {
      for (const remote of this.session.remotes.values()) {
        if (rows.length >= 6) break;
        const look = chip(remote.folk);
        rows.push({
          name: remote.name,
          folk: look.folk,
          tag: look.tag,
          kills: remote.kills,
          coins: remote.earned,
          downs: remote.downs,
          revives: remote.revives,
          you: false,
        });
      }
    }
    return rows;
  }

  private hudState(): HudState {
    const gun = computeGun(this.build, this.player.weapon);
    const boss = this.enemies.find((e) => e.alive && e.boss);
    const ids: AbilityId[] = ["dash", "grenade", "slow", "shock"];
    return {
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      wave: Math.max(1, this.wave),
      left: this.queue.length + this.enemies.filter((e) => e.alive).length,
      coins: this.coinsN,
      mag: this.player.mags[gun.id] ?? 0,
      magSize: gun.mag,
      reload: this.player.reloadT > 0 ? this.player.reloadT / Math.max(0.01, this.player.reloadDur) : 0,
      gunName: gun.name,
      guns: WEAPON_ORDER.filter((id) => this.build.guns[id].owned).map((id) => ({
        name: computeGun(this.build, id).name,
        active: id === this.player.weapon,
      })),
      boss: boss ? { name: boss.name, hp: Math.max(0, boss.hp), max: boss.maxHp } : null,
      abilities: ids.map((id) => ({
        id,
        owned: this.build.abilities[id] > 0,
        level: this.build.abilities[id],
        pct: this.build.abilities[id] > 0 ? this.player.cd[id] / abilityCooldown(this.build, id) : 0,
      })),
      prompt: this.desktopHint(),
      breakLeft: this.between ? Math.max(0, this.breakLeft) : 0,
      autofire: this.autofire,
      repairLabel: this.repairLabel(),
      reviveLabel: this.revivePrompt().label,
      revivePct: this.revivePrompt().pct,
      bleedText: this.bleedText(),
      difficulty: DIFFICULTY[this.difficulty].label,
      mates: this.mateLine(),
      intermission: null,
      slow: this.player.slowT > 0,
      score: { wave: Math.max(1, this.wave), rows: this.scoreRows() },
    };
  }

  private distToShop(): number {
    if (!this.map) return 999;
    return Math.hypot(this.player.x - this.map.shop.x, this.player.z - this.map.shop.z);
  }

  private startReload(gun: ReturnType<typeof computeGun>): void {
    if (this.player.reloadT > 0) return;
    this.player.reloadT = gun.reload;
    this.player.reloadDur = gun.reload;
    this.audio.reload();
  }

  private refillMags(): void {
    for (const id of WEAPON_ORDER) {
      if (!this.build.guns[id].owned) continue;
      this.player.mags[id] = computeGun(this.build, id).mag;
    }
  }

  private selectSlot(n: number): void {
    const id = WEAPON_ORDER[n - 1];
    if (!id) return;
    if (!this.build.guns[id].owned) {
      this.hud.toast(`${WEAPONS[id].name} is still in a crate`);
      return;
    }
    this.equip(id, false);
  }

  private cycleWeapon(dir = 1): void {
    const owned = WEAPON_ORDER.filter((id) => this.build.guns[id].owned);
    if (!owned.length) return;
    const i = Math.max(0, owned.indexOf(this.player.weapon));
    this.equip(owned[(i + dir + owned.length) % owned.length], false);
  }

  private equip(id: WeaponId, silent: boolean): void {
    if (!this.build.guns[id].owned) return;
    if (this.view) {
      this.camera.remove(this.view.root);
      this.view.dispose();
    }
    const folk = folkById(this.folkId);
    this.view = buildGun(id, { fur: folk.skin, sleeveColor: folk.shirt });
    this.camera.add(this.view.root);
    this.player.weapon = id;
    this.player.reloadT = 0;
    if ((this.player.mags[id] ?? 0) <= 0) this.player.mags[id] = computeGun(this.build, id).mag;
    if (!silent) {
      this.hud.toast(WEAPONS[id].name);
      this.audio.ui();
    }
  }

  private makePlayer(): Player {
    const mags = {} as Record<WeaponId, number>;
    for (const id of WEAPON_ORDER) mags[id] = WEAPONS[id].mag;
    return {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      pitch: -0.1,
      vy: 0,
      kx: 0,
      kz: 0,
      hp: 100,
      maxHp: 100,
      invuln: 0,
      regenDelay: 0,
      slowT: 0,
      slowDebuff: 0,
      dashT: 0,
      dashX: 0,
      dashZ: 1,
      weapon: "sidearm",
      mags,
      reloadT: 0,
      reloadDur: 1,
      shotT: 0,
      cd: { dash: 0, grenade: 0, slow: 0, shock: 0 },
    };
  }

  private addEnemy(e: Enemy): void {
    if (!e.nid) e.nid = this.nextNid++;
    this.enemies.push(e);
    this.scene.add(e.group);
    this.scene.add(e.bar);
  }

  private spawnProj(spec: Omit<Proj, "mesh" | "dead" | "bounces" | "credit" | "radius"> & { credit?: string | null; radius?: number }): void {
    const mat = new THREE.MeshBasicMaterial({ color: spec.kind === "grenade" ? 0xb6ff5c : 0xc47a3a });
    const mesh = new THREE.Mesh(this.pebble, mat);
    mesh.scale.setScalar(spec.kind === "grenade" ? 2.4 : 1);
    mesh.position.set(spec.x, spec.y, spec.z);
    this.scene.add(mesh);
    this.projs.push({
      ...spec,
      radius: spec.radius ?? (spec.kind === "grenade" ? 8.4 : 0.6),
      credit: spec.credit ?? null,
      bounces: 0,
      dead: false,
      mesh,
    });
  }

  private spawnShock(x: number, z: number, maxR: number, color: number, fromBoss: boolean, damage: number, speed: number): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, 0.08, z);
    this.scene.add(mesh);
    this.shocks.push({ x, z, r: 0.7, maxR, speed, damage, fromBoss, hitIds: new Set(), mesh });
  }

  private dropCoin(x: number, z: number, value: number): void {
    const mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
    mesh.position.set(x, 0.4, z);
    this.scene.add(mesh);
    this.coins.push({ x, y: 0.4, z, value, age: 0, mesh });
  }

  private burst(x: number, y: number, z: number, color: number, n: number): void {
    let left = n;
    for (const b of this.bits) {
      if (left <= 0) break;
      if (b.life > 0) continue;
      b.life = 0.35 + Math.random() * 0.25;
      b.max = b.life;
      b.x = x;
      b.y = y;
      b.z = z;
      const ang = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 4;
      b.vx = Math.cos(ang) * sp;
      b.vz = Math.sin(ang) * sp;
      b.vy = 2 + Math.random() * 4;
      b.mat.color.setHex(color);
      b.mesh.visible = true;
      left -= 1;
    }
  }

  private markImpact(x: number, y: number, z: number, dir: THREE.Vector3): void {
    let slot = this.impacts.find((mark) => mark.life <= 0);
    if (!slot) {
      if (this.impacts.length < 48) {
        const mat = new THREE.MeshBasicMaterial({
          map: SCORCH,
          color: 0xffffff,
          transparent: true,
          opacity: 0.46,
          depthWrite: false,
          fog: false,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        });
        const mesh = new THREE.Mesh(this.scorchGeo, mat);
        mesh.visible = false;
        mesh.renderOrder = 3;
        this.scene.add(mesh);
        slot = { mesh, mat, life: 0 };
        this.impacts.push(slot);
      } else {
        slot = this.impacts.reduce((oldest, mark) => (mark.life < oldest.life ? mark : oldest));
      }
    }
    slot.life = 8;
    slot.mat.opacity = 0.46;
    slot.mesh.visible = true;
    _decalN.copy(dir);
    if (_decalN.lengthSq() < 1e-8) _decalN.set(0, 0, -1);
    _decalN.normalize();
    slot.mesh.position.set(x, y, z).addScaledVector(_decalN, -0.012);
    _decalN.negate();
    slot.mesh.quaternion.setFromUnitVectors(_decalZ, _decalN);
  }

  private tickImpacts(dt: number): void {
    for (const mark of this.impacts) {
      if (mark.life <= 0) continue;
      mark.life -= dt;
      mark.mat.opacity = 0.46 * Math.max(0, mark.life / 8);
      if (mark.life <= 0) mark.mesh.visible = false;
    }
  }

  private aimPoint(range: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): THREE.Vector3 {
    _aim.set(dx, dy, dz);
    if (_aim.lengthSq() < 1e-8) _aim.set(0, 0, -1);
    _aim.normalize();
    let best = range;
    const walls = this.map?.colliders ?? [];
    if (walls.length) best = Math.min(best, firstWall(ox, oy, oz, _aim.x, _aim.y, _aim.z, walls, best));
    for (const e of this.enemies) {
      if (!e.alive) continue;
      for (const hb of hurtboxes(e)) {
        const t = raySphere(ox, oy, oz, _aim.x, _aim.y, _aim.z, hb.x, hb.y, hb.z, hb.r);
        if (t !== null && t < best) best = t;
      }
    }
    return _impact.set(ox, oy, oz).addScaledVector(_aim, Math.max(0.35, best));
  }

  private drawAimTracer(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, range: number): void {
    const from = this.tracerStart(ox, oy, oz);
    const to = this.aimPoint(range, ox, oy, oz, dx, dy, dz);
    this.tracer(from.x, from.y, from.z, to.x, to.y, to.z);
  }

  private tracerStart(ox: number, oy: number, oz: number): THREE.Vector3 {
    const muzzle = this.view?.root.getObjectByName("muzzle");
    if (this.traceFromGun && muzzle) {
      muzzle.updateWorldMatrix(true, false);
      muzzle.getWorldPosition(_muzzle);
      _muzzleForward.set(0, 0, -1).transformDirection(muzzle.matrixWorld);
      _muzzle.addScaledVector(_muzzleForward, 0.02);
      return _muzzle;
    }
    return _muzzle.set(ox, oy, oz);
  }

  private tracer(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): void {
    const slot = this.tracers.find((t) => t.life <= 0) ?? this.tracers[0];
    const pos = slot.line.geometry.attributes.position as THREE.BufferAttribute;
    pos.setXYZ(0, x1, y1, z1);
    pos.setXYZ(1, x2, y2, z2);
    pos.needsUpdate = true;
    slot.life = 0.12;
    slot.line.visible = true;
  }

  private spawnPools(): void {
    for (let i = 0; i < 40; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const mesh = new THREE.Mesh(this.pebble, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bits.push({ mesh, mat, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1 });
    }
    for (let i = 0; i < 48; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
      const mat = new THREE.LineBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.85 });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.scene.add(line);
      this.tracers.push({ line, life: 0 });
    }
  }

  private buildDiorama(): void {
    this.view?.root.removeFromParent();
    this.scene.background = new THREE.Color(0x241430);
    this.scene.fog = new THREE.Fog(0x241430, 8, 22);
    const g = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.35, 24), new THREE.MeshLambertMaterial({ color: 0xe6c48a }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(9.45, 0, 0.05);
    floor.userData.disposable = true;
    g.add(floor);
    this.menuFolk = FOLK.map((look, i) => {
      const rig = buildFolk(look.id);
      const span = (FOLK.length - 1) * 0.58;
      rig.group.position.set(9.45 - span / 2 + i * 0.58, 0, 0.05);
      rig.group.userData.home = rig.group.position.clone();
      rig.group.rotation.y = -0.35;
      g.add(rig.group);
      return rig;
    });
    this.highlightMenuFolk();
    const hemi = new THREE.HemisphereLight(0xfff1dc, 0x8d6248, 0.7);
    const sun = new THREE.DirectionalLight(0xfff6e8, 0.85);
    sun.position.set(4, 8, 5);
    g.add(hemi, sun);
    this.scene.add(g);
    this.menuGroup = g;
    this.camera.position.set(7.15, 1.28, 3.05);
    this.camera.lookAt(8.15, 0.78, 0.05);
  }

  private highlightMenuFolk(): void {
    for (const rig of this.menuFolk) {
      const home = rig.group.userData.home as THREE.Vector3 | undefined;
      const on = rig.folk === this.folkId;
      rig.group.scale.setScalar(on ? 1.08 : 1);
      if (home) rig.group.position.set(home.x - (on ? 0.12 : 0), home.y, home.z + (on ? 0.28 : 0));
    }
  }

  private animateMenu(dt: number): void {
    this.time += dt;
    for (const rig of this.menuFolk) poseFolk(rig, this.time + rig.group.position.x, { moving: false, airborne: false, down: false, hold: true });
    this.camera.position.set(7.15 + Math.sin(this.time * 0.2) * 0.015, 1.28, 3.05);
    this.camera.lookAt(8.15, 0.78, 0.05);
  }

  private clearWorld(): void {
    for (const e of this.enemies) {
      e.pool?.removeFromParent();
      disposeEnemy(e);
    }
    this.dolls = [];
    for (const rig of this.menuFolk) disposeFolk(rig);
    this.enemies = [];
    this.menuFolk = [];
    if (this.menuGroup) {
      this.menuGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.userData.disposable) {
          mesh.geometry.dispose();
          const mat = mesh.material as THREE.Material;
          mat.dispose();
        }
      });
      this.scene.remove(this.menuGroup);
      this.menuGroup = null;
    }
    if (this.map) {
      disposeMap(this.map);
      this.map = null;
    }
    for (const p of this.projs) {
      p.mesh.removeFromParent();
      (p.mesh.material as THREE.Material).dispose();
    }
    for (const s of this.shocks) {
      s.mesh.removeFromParent();
      (s.mesh.material as THREE.Material).dispose();
    }
    for (const c of this.coins) c.mesh.removeFromParent();
    this.projs = [];
    this.shocks = [];
    this.coins = [];
    this.queue = [];
    this.clearWindows();
    this.nav = null;
    this.between = false;
    this.mapId = null;
  }

  private clearMobs(): void {
    for (const e of this.enemies) {
      e.pool?.removeFromParent();
      disposeEnemy(e);
    }
    this.dolls = [];
    this.enemies = [];
  }

  private render(): void {
    if (this.composer && this.phase !== "menu") this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  setLookSensitivity(v: number): void {
    this.setAim({ look: v });
  }

  setFireSensitivity(v: number): void {
    this.setAim({ fire: v });
  }

  setAim(patch: Partial<AimSettings>): void {
    this.aim = saveAim({ ...this.aim, ...patch });
    this.lookSensitivity = this.aim.look;
    this.fireSensitivity = this.aim.fire;
    this.input.setAdsMode(this.aim.adsMode);
    this.hud.setLookSensitivity(this.aim.look);
    this.hud.setFireSensitivity(this.aim.fire);
    this.hud.syncAim(this.aim);
    this.applyCrosshair();
    if (this.adsBlend < 0.05) {
      this.camera.fov = this.aim.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private applyCrosshair(): void {
    const cross = document.getElementById("cross");
    if (!cross) return;
    cross.classList.remove("dot", "circle");
    if (this.aim.cross !== "cross") cross.classList.add(this.aim.cross);
    cross.style.setProperty("--cross", this.aim.crossColor);
  }

  private measureAssist(): void {
    this.assistSlow = 1;
    this.assistYaw = 0;
    this.assistPitch = 0;
    const power = (this.aim.strength / 100) * (this.adsBlend > 0.55 ? 1 : this.aim.hip / 100);
    if (!assistEnabled(this.aim.assistMode) || power <= 0 || this.phase === "menu" || this.phase === "gameover") return;
    this.camera.getWorldDirection(_aim);
    const origin = this.camera.position;
    let bestDot = 0.975;
    let yaw = 0;
    let pitch = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - origin.x;
      const dy = e.y + e.height * 0.62 - origin.y;
      const dz = e.z - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 1.5 || dist > 28) continue;
      const dot = (dx * _aim.x + dy * _aim.y + dz * _aim.z) / dist;
      if (dot <= bestDot) continue;
      bestDot = dot;
      yaw = Math.atan2(-dx, -dz) - this.player.yaw;
      while (yaw > Math.PI) yaw -= Math.PI * 2;
      while (yaw < -Math.PI) yaw += Math.PI * 2;
      const flat = Math.hypot(dx, dz) || 0.001;
      pitch = Math.atan2(dy, flat) - this.player.pitch;
    }
    if (bestDot <= 0.975) return;
    const close = bestDot > 0.993;
    this.assistSlow = 1 - power * (close ? 0.62 : 0.28);
    this.assistYaw = THREE.MathUtils.clamp(yaw, -0.45, 0.45) * power;
    this.assistPitch = THREE.MathUtils.clamp(pitch, -0.35, 0.35) * power * (close ? 0.45 : 1);
  }

  private pullAssist(dt: number): void {
    if (this.assistYaw === 0 && this.assistPitch === 0) return;
    const pull = 2.4 * dt;
    this.player.yaw += this.assistYaw * pull;
    this.player.pitch = THREE.MathUtils.clamp(this.player.pitch + this.assistPitch * pull, -1.15, 1.15);
  }

  private shapeTouch(dx: number, dy: number): { x: number; y: number } | null {
    const mag = Math.hypot(dx, dy);
    if (mag <= this.aim.deadzone) return null;
    const expo = this.aim.curve;
    const norm = (mag - this.aim.deadzone) / 42;
    const shaped = Math.pow(Math.max(0.001, norm), expo) * 42;
    const scale = shaped / mag;
    return { x: dx * scale, y: dy * scale };
  }

  toggleChat(): void {
    if (this.partyCount() < 2) return;
    this.chatOpen = this.hud.toggleChat();
  }

  postChat(text: string): void {
    if (this.session.role === "solo" || this.partyCount() < 2) return;
    if (this.session.role === "client") {
      this.session.sendChat(text);
      return;
    }
    const clean = text.replace(/[<>&]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!clean) return;
    this.session.broadcastChat("host", this.session.name, this.folkId, clean);
    this.hud.pushChat({ name: this.session.name, folk: folkById(this.folkId).name, text: clean }, this.chatOpen);
  }

  private applyLook(dx: number, dy: number, scale: number, kind: "mouse" | "touch" | "fire"): void {
    let x = dx;
    let y = dy;
    if (kind !== "mouse") {
      const shaped = this.shapeTouch(x, y);
      if (!shaped) return;
      x = shaped.x;
      y = shaped.y;
    }
    if (this.aim.invertY) y = -y;
    const sens = kind === "mouse" ? this.aim.mouse : kind === "fire" ? this.aim.fire : this.aim.look;
    const adsMul = 1 - this.adsBlend * (1 - this.aim.adsSens);
    this.player.yaw -= x * scale * sens * adsMul * this.assistSlow;
    this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - y * scale * sens * adsMul * this.assistSlow, -1.15, 1.15);
  }

  setMusicVolume(v: number): void {
    const next = THREE.MathUtils.clamp(Number.isFinite(v) ? v : 0.5, 0, 1);
    this.audio.setMusicVolume(next);
    this.hud.setMusicVolume(next);
  }

  setSfxVolume(v: number): void {
    const next = THREE.MathUtils.clamp(Number.isFinite(v) ? v : 0.5, 0, 1);
    this.audio.setSfxVolume(next);
    this.hud.setSfxVolume(next);
  }

  private audioVolume(which: "music" | "sfx"): number {
    const el = document.getElementById(which === "music" ? "music-vol" : "sfx-vol") as HTMLInputElement | null;
    const n = Number(el?.value);
    return Number.isFinite(n) ? n : 0.5;
  }

  saveRun(): void {
    if (this.phase === "gameover") return;
    const hosting = this.session.role === "host" && !!this.session.code;
    if (this.phase === "menu" && !hosting) return;
    if (!this.mapId && !hosting) return;
    const save: RunSave = {
      v: SAVE_VERSION,
      difficulty: this.difficulty,
      map: this.mapId,
      wave: Math.max(1, this.wave),
      coins: this.coinsN,
      kills: this.kills,
      between: this.between,
      breakLeft: this.breakLeft,
      build: this.build,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      weapon: this.player.weapon,
      mags: { ...this.player.mags },
      x: this.player.x,
      y: this.player.y,
      z: this.player.z,
      yaw: this.player.yaw,
      pitch: this.player.pitch,
      windows: this.windows.map((w) => ({ id: w.id, boards: w.boards })),
      folk: this.folkId,
      name: this.session.name,
      room: hosting ? this.session.code : null,
      settings: {
        aim: this.fireSensitivity,
        look: this.lookSensitivity,
        fire: this.fireSensitivity,
        muted: this.audio.muted,
        music: this.audioVolume("music"),
        sfx: this.audioVolume("sfx"),
        vol50: true,
      },
      savedAt: Date.now(),
    };
    storeSave(save);
  }

  async continueRun(): Promise<void> {
    const save = loadSave();
    if (!save) return;
    if (save.settings) {
      this.setLookSensitivity(save.settings.look);
      this.setFireSensitivity(save.settings.fire);
      this.setMusicVolume(save.settings.music);
      this.setSfxVolume(save.settings.sfx);
      localStorage.setItem("furry-front-music", String(save.settings.music));
      localStorage.setItem("furry-front-sfx", String(save.settings.sfx));
      if (save.settings.muted !== this.audio.muted) this.toggleMute();
    }
    this.setFolk(save.folk);
    if (save.room && this.session.code !== save.room) await this.hostCoop(save.name || "Host", save.room);
    if (!save.map) return;
    this.difficulty = save.difficulty;
    this.startMap(save.map, { wave: save.between ? save.wave : Math.max(1, save.wave), coins: save.coins, instant: !save.between, difficulty: save.difficulty });
    this.build = save.build;
    this.player.maxHp = save.build.maxHp;
    this.player.hp = Math.min(save.build.maxHp, Math.max(1, save.hp));
    this.player.x = save.x;
    this.player.y = save.y;
    this.player.z = save.z;
    this.player.yaw = save.yaw;
    this.player.pitch = save.pitch;
    this.kills = save.kills;
    for (const id of WEAPON_ORDER) {
      if (save.mags[id] !== undefined) this.player.mags[id] = save.mags[id] ?? this.player.mags[id];
    }
    if (save.build.guns[save.weapon]?.owned) this.equip(save.weapon, true);
    for (const gate of this.windows) {
      const next = save.windows.find((w) => w.id === gate.id);
      if (!next) continue;
      gate.boards = Math.max(0, Math.min(gate.maxBoards, next.boards));
      this.refreshBoards(gate);
    }
    this.rebuildNav();
    if (save.between) {
      this.wave = save.wave;
      this.between = true;
      this.breakLeft = save.breakLeft || 15;
      this.phase = "playing";
      this.queue = [];
      this.hud.syncTally(this.wave);
    }
    this.saveRun();
  }

  setFolk(id: string): void {
    this.folkId = folkById(id).id;
    this.session.folk = this.folkId;
    localStorage.setItem("furry-front-folk", this.folkId);
    this.hud.markFolk(this.folkId);
    if (this.phase === "menu") this.highlightMenuFolk();
    if (this.view && this.phase !== "menu") this.equip(this.player.weapon, true);
  }

  private applyQuality(): void {
    const touch = wantsTouchUi();
    const q = resolveQuality("high", false);
    this.dprCap = touch ? 1.3 : Math.min(q.dpr, 1.25);
    if (!touch) this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = q.exposure;
    if (!q.bloom && !q.vignette) {
      this.composer = null;
      this.bloom = null;
      this.vignette = null;
    } else {
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      if (q.bloom) {
        const bloom = new UnrealBloomPass(new THREE.Vector2(320, 180), q.bloomStrength, 0.2, 1.2);
        composer.addPass(bloom);
        this.bloom = bloom;
      } else this.bloom = null;
      if (q.vignette) {
        const pass = new ShaderPass({
          uniforms: { tDiffuse: { value: null }, uStrength: { value: 0.85 } },
          vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
          fragmentShader:
            "uniform sampler2D tDiffuse; uniform float uStrength; varying vec2 vUv; void main(){ vec4 c=texture2D(tDiffuse,vUv); float d=distance(vUv,vec2(0.5)); c.rgb*=smoothstep(0.9,0.25,d*uStrength); gl_FragColor=c; }",
        });
        composer.addPass(pass);
        this.vignette = pass;
      } else this.vignette = null;
      this.composer = composer;
    }
    this.resize();
  }

  private updateRepair(dt: number): void {
    const holding = this.repairArmed || this.input.repairHeld;
    if (!holding || !this.map || this.session.role === "client") {
      if (!holding) {
        this.repairT = 0;
        this.repairing = false;
      }
      return;
    }
    const gate = this.nearestRepairable();
    if (!gate) {
      this.repairArmed = false;
      this.repairT = 0;
      this.repairing = false;
      return;
    }
    this.repairing = true;
    this.repairT += dt;
    if (this.repairT >= 0.8) {
      this.repairT = 0;
      gate.boards = Math.min(gate.maxBoards, gate.boards + 1);
      this.coinsN += 10;
      this.earned += 10;
      this.audio.coin();
      this.refreshBoards(gate);
      this.rebuildNav();
      for (const e of this.enemies) e.pathCd = 0;
    }
  }

  private desktopHint(): string {
    if (document.body.classList.contains("touch-ui")) return "";
    if (this.revivePrompt().label) return "Hold E to revive";
    if (this.repairLabel()) return "Hold E to rebuild";
    return "";
  }

  private applyInteract(): void {
    if (document.body.classList.contains("touch-ui")) return;
    const key = this.input.interactHeld;
    if (key && this.revivePrompt().label) {
      if (!this.keyRevive) this.localRevive = 0;
      this.keyRevive = true;
      this.reviveHeld = true;
      return;
    }
    if (this.keyRevive) {
      this.keyRevive = false;
      this.reviveHeld = false;
    }
    if (key && this.nearestRepairable()) {
      this.keyRepair = true;
      this.repairArmed = true;
    } else if (this.keyRepair) {
      this.keyRepair = false;
      if (!this.input.repairHeld) this.repairArmed = false;
    }
  }

  private repairLabel(): string {
    if (this.hostDown) return "";
    const gate = this.nearestRepairable();
    if (!gate) {
      this.repairArmed = false;
      return "";
    }
    return this.repairArmed ? "Rebuilding…" : "Rebuild +10";
  }

  private revivePrompt(): { label: string; pct: number } {
    if (this.hostDown) return { label: "", pct: 0 };
    const rows = this.downRows().filter((row) => !row.mine && row.bleed > 0);
    let best: { row: (typeof rows)[number]; d: number } | null = null;
    const limit = this.reviveHeld ? 4.4 : 3.6;
    for (const row of rows) {
      const d = Math.hypot(row.x - this.player.x, row.z - this.player.z);
      if (d < limit && (!best || d < best.d)) best = { row, d };
    }
    if (!best) return { label: "", pct: 0 };
    const pct = this.reviveHeld ? this.localRevive : 0;
    return { label: `Revive ${Math.ceil(best.row.bleed)}s`, pct };
  }

  private mateLine(): string {
    if (this.partyCount() < 2) return "";
    const bits: string[] = [`${this.session.name} ${Math.ceil(this.player.hp)}${this.hostDown ? " down" : ""}`];
    const others = this.session.role === "client" ? this.lastPlayers.filter((p) => p.id !== this.session.localId) : [...this.session.remotes.values()];
    for (const person of others) {
      const down = "down" in person && person.down;
      const hp = Math.ceil(person.hp);
      bits.push(`${person.name} ${down ? "down" : hp}`);
    }
    return bits.join(" · ");
  }

  private bleedText(): string {
    const rows = this.downRows();
    const mine = rows.find((row) => row.mine);
    if (mine) return `Down ${Math.ceil(mine.bleed)}s`;
    if (!rows.length) return "";
    return rows.map((row) => `${row.name} ${Math.ceil(row.bleed)}s`).join("  ·  ");
  }

  private downRows(): { id: string; name: string; mine: boolean; bleed: number; revPct: number; x: number; z: number }[] {
    if (this.session.role !== "client") {
      const rows: { id: string; name: string; mine: boolean; bleed: number; revPct: number; x: number; z: number }[] = [];
      if (this.hostDown) {
        rows.push({
          id: "host",
          name: "You",
          mine: true,
          bleed: this.bleeds.get("host") ?? 30,
          revPct: this.revPct.get("host") ?? 0,
          x: this.player.x,
          z: this.player.z,
        });
      }
      for (const remote of this.session.remotes.values()) {
        if (!remote.down) continue;
        rows.push({
          id: remote.id,
          name: remote.name,
          mine: false,
          bleed: this.bleeds.get(remote.id) ?? remote.bleed ?? 30,
          revPct: this.revPct.get(remote.id) ?? remote.revPct ?? 0,
          x: remote.x,
          z: remote.z,
        });
      }
      return rows;
    }
    return this.lastPlayers
      .filter((p) => p.down)
      .map((p) => ({
        id: p.id,
        name: p.id === this.session.localId ? "You" : p.name,
        mine: p.id === this.session.localId,
        bleed: p.bleed ?? 30,
        revPct: p.revPct ?? 0,
        x: p.x,
        z: p.z,
      }));
  }

  private noteDown(id: string): void {
    if (!this.bleeds.has(id)) this.bleeds.set(id, bleedSeconds(this.build, this.partyCount(), this.bestRank(1)));
  }

  private myBleed(): number {
    if (!this.hostDown) return 0;
    if (this.session.role === "host") return this.bleeds.get("host") ?? 30;
    return this.lastPlayers.find((p) => p.id === this.session.localId)?.bleed ?? 30;
  }

  private nearestRepairable(): LiveWindow | null {
    let best: LiveWindow | null = null;
    let bestD = 2.5;
    for (const w of this.windows) {
      if (w.boards >= w.maxBoards) continue;
      const d = Math.hypot(this.player.x - w.inX, this.player.z - w.inZ);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best;
  }

  private buildWindows(): void {
    this.clearWindows();
    if (!this.map) return;
    this.windows = this.map.windows.map((def) => this.makeWindow(def));
  }

  private makeWindow(def: WindowDef): LiveWindow {
    const group = new THREE.Group();
    const planks: THREE.Mesh[] = [];
    const mat = plankMaterial();
    for (let i = 0; i < def.maxBoards; i++) {
      const alongX = def.axis === "x";
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? def.width * 0.9 : 0.16, 0.2, alongX ? 0.16 : def.width * 0.9),
        mat,
      );
      const tilt = (i - (def.maxBoards - 1) / 2) * 0.025;
      mesh.position.set(def.x, 0.42 + i * 0.36, def.z);
      mesh.rotation.y = tilt;
      mesh.rotation.z = (i % 2 === 0 ? 0.02 : -0.02);
      mesh.userData.home = mesh.position.clone();
      mesh.userData.homeRot = mesh.rotation.clone();
      group.add(mesh);
      planks.push(mesh);
    }
    this.scene.add(group);
    const half = def.width / 2;
    const blocker: Collider =
      def.axis === "x"
        ? { type: "aabb", minX: def.x - half, maxX: def.x + half, minY: 0, maxY: 2.4, minZ: def.z - 0.42, maxZ: def.z + 0.42 }
        : { type: "aabb", minX: def.x - 0.42, maxX: def.x + 0.42, minY: 0, maxY: 2.4, minZ: def.z - half, maxZ: def.z + half };
    return { ...def, boards: def.maxBoards, group, planks, blocker };
  }

  private refreshBoards(w: LiveWindow): void {
    w.planks.forEach((mesh, i) => {
      const show = i < w.boards;
      const home = mesh.userData.home as THREE.Vector3 | undefined;
      if (show && !mesh.visible && home) this.beginSlap(mesh, w);
      if (!show && home) {
        mesh.position.copy(home);
        mesh.rotation.copy(mesh.userData.homeRot as THREE.Euler);
        this.slaps = this.slaps.filter((slap) => slap.mesh !== mesh);
      }
      mesh.visible = show;
    });
  }

  private beginSlap(mesh: THREE.Mesh, w: LiveWindow): void {
    const rest = (mesh.userData.home as THREE.Vector3).clone();
    const ox = w.inX - w.x;
    const oz = w.inZ - w.z;
    const len = Math.hypot(ox, oz) || 1;
    const from = new THREE.Vector3(rest.x + (ox / len) * 1.35, rest.y + 0.95, rest.z + (oz / len) * 1.35);
    mesh.position.copy(from);
    mesh.rotation.x = 0.8;
    this.slaps.push({ mesh, from, rest, t: 0, dur: 0.8, hit: false, x: rest.x, y: rest.y, z: rest.z });
  }

  private tickSlaps(dt: number): void {
    this.slaps = this.slaps.filter((slap) => {
      slap.t += dt;
      const u = Math.min(1, slap.t / slap.dur);
      const fly = u < 0.5 ? (u / 0.5) ** 2 * 1.08 : 1.08 - Math.min(1, (u - 0.5) / 0.16) * 0.08;
      slap.mesh.position.lerpVectors(slap.from, slap.rest, Math.min(1.08, Math.max(0, fly)));
      const homeRot = slap.mesh.userData.homeRot as THREE.Euler;
      slap.mesh.rotation.x = homeRot.x * Math.min(1, u / 0.5) + (1 - Math.min(1, u / 0.5)) * 0.9;
      if (u > 0.5 && !slap.hit) {
        slap.hit = true;
        slap.mesh.position.copy(slap.rest);
        slap.mesh.rotation.copy(homeRot);
        this.burst(slap.x, slap.y, slap.z, 0xd7c4a2, 12);
        this.audio.whack();
        if (Math.hypot(this.player.x - slap.x, this.player.z - slap.z) < 6) this.shake = Math.min(1, this.shake + 0.38);
      }
      return u < 1;
    });
    let swing = -1;
    for (const slap of this.slaps) {
      if (Math.hypot(this.player.x - slap.x, this.player.z - slap.z) > 6) continue;
      swing = Math.max(swing, slap.t / slap.dur);
    }
    this.swingU = swing;
  }

  private ripBoard(id: number): void {
    const gate = this.windows.find((w) => w.id === id);
    if (!gate || gate.boards <= 0) return;
    gate.boards -= 1;
    this.refreshBoards(gate);
    this.burst(gate.x, 1, gate.z, 0xc48945, 4);
    this.audio.hit();
    this.rebuildNav();
    for (const e of this.enemies) e.pathCd = 0;
  }

  private clearWindows(): void {
    for (const w of this.windows) {
      w.group.removeFromParent();
      w.planks.forEach((m) => m.geometry.dispose());
    }
    this.windows = [];
  }

  private worldColliders(): Collider[] {
    const extra = this.windows.filter((w) => w.boards > 0).map((w) => w.blocker);
    return forActors([...(this.map?.colliders ?? []), ...extra]);
  }

  private playerColliders(): Collider[] {
    return [...(this.map?.colliders ?? []), ...this.windows.flatMap(playerSeals)];
  }

  private partyCount(): number {
    if (this.session.role === "host") return 1 + this.session.remotes.size;
    if (this.session.role === "client") return Math.max(2, this.partySeen);
    return 1;
  }

  private coopTuple(): number[] {
    const c = this.build.coop;
    return [c.revive, c.bleed, c.reviveHp, c.teamCoins, c.aura];
  }

  private rankOf(id: string | null, index: number): number {
    if (!id || id === "host") return this.coopTuple()[index] ?? 0;
    return this.session.remotes.get(id)?.coopRank?.[index] ?? 0;
  }

  private bestRank(index: number): number {
    let best = this.coopTuple()[index] ?? 0;
    for (const remote of this.session.remotes.values()) best = Math.max(best, remote.coopRank?.[index] ?? 0);
    return best;
  }

  private enemyTune(): Tune {
    const diff = DIFFICULTY[this.difficulty];
    const party = threatScale(this.partyCount());
    return { hp: diff.hp * party.hp, dmg: diff.dmg, speed: diff.speed, coins: diff.coins };
  }

  private coinMul(): number {
    return DIFFICULTY[this.difficulty].coins * teamCoinMul(this.partyCount(), this.bestRank(3));
  }

  private nearAlly(x: number, z: number, selfId: string): boolean {
    const spots: { id: string; x: number; z: number }[] = [];
    if (selfId !== "host" && !this.hostDown) spots.push({ id: "host", x: this.player.x, z: this.player.z });
    for (const remote of this.session.remotes.values()) {
      if (remote.down || remote.id === selfId) continue;
      spots.push({ id: remote.id, x: remote.x, z: remote.z });
    }
    return spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 7);
  }

  private shooterAura(credit: string | null, x: number, z: number): number {
    const id = credit ?? "host";
    return auraDamageMul(this.partyCount(), this.rankOf(id, 4), this.nearAlly(x, z, id));
  }

  private rebuildNav(): void {
    if (!this.map) {
      this.nav = null;
      return;
    }
    const b = this.map.bounds;
    this.nav = buildNav(forActors(this.worldColliders()), b.minX, b.maxX, b.minZ, b.maxZ, 0.9, 0.46);
  }

  private gateLoads: number[] = [];
  private gateCursor = 0;

  private pickGate(): LiveWindow {
    if (this.gateLoads.length !== this.windows.length) this.gateLoads = this.windows.map(() => 0);
    const pick = nextGateIndex(this.gateLoads, this.gateCursor);
    this.gateLoads[pick.index] += 1;
    this.gateCursor = pick.nextCursor;
    return this.windows[pick.index];
  }

  private pushOutOfBarricades(): void {
    const next = pushFromSeals(this.player.x, this.player.z, this.windows);
    this.player.x = next.x;
    this.player.z = next.z;
    if (this.session.role !== "host") return;
    for (const remote of this.session.remotes.values()) {
      const pushed = pushFromSeals(remote.x, remote.z, this.windows);
      remote.x = pushed.x;
      remote.z = pushed.z;
    }
  }

  private threatTarget(): { id: string; x: number; y: number; z: number } {
    const options: { id: string; x: number; y: number; z: number }[] = [];
    if (!this.hostDown) options.push({ id: "host", x: this.player.x, y: this.player.y, z: this.player.z });
    for (const remote of this.session.remotes.values()) {
      if (!remote.down) options.push({ id: remote.id, x: remote.x, y: remote.y, z: remote.z });
    }
    if (!options.length) return { id: "host", x: this.player.x, y: this.player.y, z: this.player.z };
    let cx = 0;
    let cz = 0;
    let n = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      cx += e.x;
      cz += e.z;
      n += 1;
    }
    if (!n) return options[0];
    cx /= n;
    cz /= n;
    options.sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz));
    return options[0];
  }

  private hurtRemote(id: string, amount: number): void {
    const remote = this.session.remotes.get(id);
    if (!remote || remote.down) return;
    remote.hp -= amount;
    if (remote.hp <= 0) {
      remote.hp = 0;
      remote.down = true;
      remote.downs += 1;
      this.noteDown(id);
    }
  }

  private clientSim(dt: number, edges: { jump: boolean; reload: boolean; dash: boolean; next: boolean; ability: AbilityId | null; slot: number | null }): void {
    if (this.phase === "countdown") {
      this.countT -= dt;
      if (this.countT <= 0) this.phase = "playing";
    }
    if (this.phase === "playing" || this.phase === "countdown") {
      if (edges.dash) this.useAbility("dash");
      if (edges.ability) this.guestAbility(edges.ability);
      if (edges.reload) {
        const gun = computeGun(this.build, this.player.weapon);
        if ((this.player.mags[gun.id] ?? 0) < gun.mag) this.startReload(gun);
      }
      this.updatePlayer(dt, edges);
      if (!this.hostDown) this.tryFire(dt);
      this.tickSlaps(dt);
    }
  }

  private guestAbility(id: AbilityId): void {
    if (id === "dash") {
      this.useAbility("dash");
      return;
    }
    if (this.hostDown || this.build.abilities[id] <= 0 || this.player.cd[id] > 0) return;
    this.player.cd[id] = abilityCooldown(this.build, id);
    this.camera.getWorldDirection(_aim);
    const mv = this.input.pollMove();
    this.session.sendAbility({
      id,
      x: this.player.x,
      y: this.player.y + 1.5,
      z: this.player.z,
      dx: _aim.x,
      dy: _aim.y,
      dz: _aim.z,
      mx: mv.x,
      my: mv.y,
      damage: id === "grenade" ? grenadeDamage(this.build) : shockDamage(this.build),
      radius: id === "grenade" ? grenadeRadius(this.build) : shockRadius(this.build),
      slow: slowDuration(this.build),
      push: shockPush(this.build),
    });
    if (id === "slow") this.audio.dash();
    else this.audio.explode();
  }

  private bindSession(): void {
    this.session.onStart = (map, difficulty) => {
      if (difficulty === "easy" || difficulty === "normal" || difficulty === "hard" || difficulty === "nightmare") this.difficulty = difficulty;
      if (this.mapId !== map) this.startMap(map, { instant: true, difficulty: this.difficulty });
    };
    this.session.onSnap = (snap) => this.applySnap(snap);
    this.session.onShot = (id, shot) => this.applyRemoteShot(id, shot);
    this.session.onAbility = (id, ability) => this.applyGuestAbility(id, ability);
    this.session.onBang = (id, shot) => this.showBang(id, shot);
    this.session.onChat = (id, name, folk, text) => {
      if (id === "host" && this.session.role === "host") return;
      this.hud.pushChat({ name, folk: folkById(folk).name, text }, this.chatOpen);
    };
    this.session.onBoom = (x, y, z, radius) => {
      this.spawnShock(x, z, radius, 0xffb24a, false, 0, 28);
      this.burst(x, y, z, 0xfff6d0, 10);
      this.burst(x, y, z, 0xffb24a, 14);
      this.audio.explode();
      this.shake = Math.min(1, this.shake + 0.75);
    };
    this.session.onHostLeft = () => {
      this.hud.toast("Host left. The run stays on your screen, but the link is dead.");
      this.clearCrew();
    };
    this.session.onRoster = () => this.hud.paintCoop(this.coopView());
  }

  private sessionTick(dt: number): void {
    if (this.session.role === "client") this.syncCrew(this.lastPlayers.filter((p) => p.id !== this.session.localId), dt);
    else this.syncCrew([...this.session.remotes.values()], dt);
    if (this.phase === "playing" || this.phase === "countdown") this.tickLocalRevive(dt);
    if (this.session.role === "host") {
      this.repairRemotes(dt);
      this.tickRevive(dt);
      this.netSendT -= dt;
      if (this.phase !== "menu" && this.netSendT <= 0) {
        this.netSendT = 0.09;
        this.session.broadcast(this.packSnap());
      }
    } else if (this.session.role === "client" && this.phase !== "menu" && this.phase !== "gameover") {
      this.netSendT -= dt;
      if (this.netSendT <= 0) {
        this.netSendT = 0.07;
        this.session.sendMove({
          x: this.player.x,
          y: this.player.y,
          z: this.player.z,
          yaw: this.player.yaw,
          pitch: this.player.pitch,
          repair: this.repairArmed,
          revive: this.reviveHeld,
          folk: this.folkId,
          coop: this.coopTuple(),
        });
      }
    }
  }

  private packSnap(): WorldSnap {
    const players = [
      {
        id: "host",
        name: this.session.name,
        color: Number.parseInt(folkById(this.folkId).tag.slice(1), 16),
        folk: this.folkId,
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        down: this.hostDown,
        repair: false,
        revive: this.reviveHeld,
        seen: 0,
        coins: 0,
        kills: this.kills,
        earned: this.earned,
        downs: this.downs,
        revives: this.revives,
        bleed: this.hostDown ? (this.bleeds.get("host") ?? 30) : 0,
        revPct: this.revPct.get("host") ?? 0,
        coopRank: this.coopTuple(),
      },
      ...[...this.session.remotes.values()].map((remote) => ({
        ...remote,
        bleed: remote.down ? (this.bleeds.get(remote.id) ?? 30) : 0,
        revPct: this.revPct.get(remote.id) ?? 0,
      })),
    ];
    return {
      t: "snap",
      wave: this.wave,
      breakLeft: this.between ? this.breakLeft : 0,
      between: this.between,
      over: this.phase === "gameover",
      windows: this.windows.map((w) => ({ id: w.id, boards: w.boards })),
      enemies: this.enemies
        .filter((e) => e.alive || e.state === "dead")
        .map((e) => ({
          id: e.nid,
          kind: e.kind,
          x: e.x,
          y: e.y,
          z: e.z,
          yaw: e.yaw,
          hp: Math.max(0, e.hp),
          max: e.maxHp,
          state: e.alive ? e.state : "dead",
        })),
      players,
      bonusWave: this.waveBonus.wave,
      bonus: this.waveBonus.amount,
      bangs: this.recentBangs.splice(0, this.recentBangs.length),
      difficulty: this.difficulty,
      party: this.partyCount(),
      throws: this.projs
        .filter((p) => p.kind === "throw" && p.life > 0 && !p.dead)
        .slice(0, 12)
        .map((p) => ({ x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz })),
      splats: this.recentSplats.splice(0, this.recentSplats.length),
      hurts: this.recentHurts.splice(0, this.recentHurts.length),
    };
  }

  private applySnap(snap: WorldSnap): void {
    if (this.session.role !== "client") return;
    if (snap.difficulty === "easy" || snap.difficulty === "normal" || snap.difficulty === "hard" || snap.difficulty === "nightmare") {
      this.difficulty = snap.difficulty;
    }
    if (snap.party) this.partySeen = snap.party;
    this.wave = snap.wave;
    this.between = snap.between;
    this.breakLeft = snap.breakLeft;
    this.hud.syncTally(Math.max(1, snap.wave));
    for (const w of this.windows) {
      const next = snap.windows.find((item) => item.id === w.id);
      if (!next || next.boards === w.boards) continue;
      if (this.repairArmed && next.boards > w.boards) {
        this.coinsN += 10 * (next.boards - w.boards);
        this.audio.coin();
      }
      w.boards = next.boards;
      this.refreshBoards(w);
    }
    this.applyEnemySnap(snap.enemies);
    const me = snap.players.find((p) => p.id === this.session.localId);
    if (me) {
      const prevHp = this.player.hp;
      this.player.maxHp = me.maxHp;
      this.player.hp = me.hp;
      this.hostDown = me.down;
      const hurt = (snap.hurts ?? []).find((row) => row.id === this.session.localId);
      if (hurt) this.flinch(hurt.x, hurt.z);
      else if (me.hp < prevHp - 0.4 && !me.down) this.flinch(0, 1);
      if (me.coins > this.purseSeen) {
        this.coinsN += me.coins - this.purseSeen;
        this.purseSeen = me.coins;
        this.audio.coin();
      }
    }
    if (snap.bonus > 0 && snap.bonusWave !== this.seenBonusWave) {
      this.seenBonusWave = snap.bonusWave;
      this.hud.toast(`+${snap.bonus} Wave Bonus`);
    }
    this.lastPlayers = snap.players;
    for (const bang of snap.bangs ?? []) this.showBang(bang.id, bang.shot);
    this.syncThrows(snap.throws ?? []);
    const meId = this.session.localId;
    for (const splat of snap.splats ?? []) {
      if (splat.by === meId) continue;
      this.blood(splat.x, splat.y, splat.z, splat.head);
    }
    this.syncCrew(snap.players.filter((p) => p.id !== this.session.localId), 0.016);
    if (snap.over && this.phase !== "gameover") this.gameOver();
  }

  private applyEnemySnap(list: EnemySnap[]): void {
    const seen = new Set<number>();
    for (const snap of list) {
      seen.add(snap.id);
      let enemy = this.enemies.find((e) => e.nid === snap.id);
      let fresh = false;
      if (!enemy) {
        fresh = true;
        enemy = createEnemy(snap.kind, Math.max(1, this.wave), snap.x, snap.z);
        enemy.nid = snap.id;
        enemy.netPuppet = true;
        enemy.gateId = -1;
        this.scene.add(enemy.group);
        this.scene.add(enemy.bar);
        this.enemies.push(enemy);
      }
      const prevHp = enemy.hp;
      const wasAlive = !fresh && enemy.alive;
      enemy.x = snap.x;
      enemy.y = snap.y;
      enemy.z = snap.z;
      enemy.yaw = snap.yaw;
      enemy.hp = snap.hp;
      enemy.maxHp = snap.max;
      enemy.alive = snap.state !== "dead" && snap.hp > 0;
      enemy.state = snap.state;
      if (!enemy.alive) enemy.state = "dead";
      if (wasAlive && enemy.hp < prevHp - 0.4) enemy.hitFlash = 1;
      if (wasAlive && !enemy.alive) {
        this.dropBody(enemy);
        this.burst(enemy.x, enemy.height * 0.6, enemy.z, enemy.boss ? 0xffb703 : 0xfff6e8, enemy.boss ? 16 : 8);
        this.audio.poof();
      }
    }
    this.enemies = this.enemies.filter((e) => {
      if (!e.netPuppet || seen.has(e.nid)) return true;
      disposeEnemy(e);
      return false;
    });
  }

  private applyRemoteShot(id: string, shot: ShotPacket): void {
    const remote = this.session.remotes.get(id);
    if (!remote || remote.down) return;
    const seq = shot.seq | 0;
    if (seq > 0) {
      if (seq <= (this.remoteShotSeq.get(id) ?? 0)) return;
      this.remoteShotSeq.set(id, seq);
    } else {
      const now = performance.now();
      if (now - (this.remoteShotAt.get(`s:${id}`) ?? 0) < 40) return;
      this.remoteShotAt.set(`s:${id}`, now);
    }
    const ox = shot.ox;
    const oy = shot.oy;
    const oz = shot.oz;
    remote.x = ox;
    remote.z = oz;
    remote.y = Math.max(0, oy - 1.55);
    _origin.set(ox, oy, oz);
    const damage = Math.min(240, Math.max(0, shot.damage));
    const pellets = Math.min(16, Math.max(1, shot.pellets | 0));
    const spread = THREE.MathUtils.degToRad(Math.min(22, Math.max(0, shot.spread)));
    this.creditId = id;
    let hit = false;
    for (let i = 0; i < pellets; i++) {
      _aim.set(shot.dx || 0, shot.dy || 0, shot.dz || 0);
      if (_aim.lengthSq() < 1e-8) _aim.set(-Math.sin(remote.yaw), 0, -Math.cos(remote.yaw));
      _aim.normalize();
      this.pelletDir(_aim, spread, _shot);
      const landed = this.firePellet(_origin, _shot, damage, Math.min(90, shot.range || 40), Math.max(0, shot.falloff || 0), Math.min(8, Math.max(2.5, shot.head || 2.6)));
      if (landed !== "miss") hit = true;
    }
    this.creditId = null;
    if (hit) this.guestHits += 1;
    this.markFire(id);
    this.noteBang(id, { ...shot, ox, oy, oz, seq });
  }

  private noteBang(id: string, shot: ShotPacket): void {
    this.recentBangs.push({ id, shot });
    if (this.recentBangs.length > 24) this.recentBangs.shift();
    this.session.broadcastBang(id, shot);
  }

  private showBang(id: string, shot: ShotPacket): void {
    if (id === this.session.localId) return;
    if (id === "host" && this.session.role === "host") return;
    const seq = shot.seq | 0;
    if (seq > 0 && seq <= (this.bangSeen.get(id) ?? 0)) return;
    if (seq > 0) this.bangSeen.set(id, seq);
    this.fxSeen += 1;
    this.markFire(id);
    this.paintShot(shot.ox, shot.oy, shot.oz, shot.dx, shot.dy, shot.dz, shot.pellets, shot.spread, Math.min(36, shot.range || 24));
  }

  private markFire(id: string): void {
    const rig = this.crew.get(id);
    if (rig) rig.group.userData.fireUntil = this.time + 0.16;
  }

  private applyGuestAbility(id: string, ability: AbilityPacket): void {
    const remote = this.session.remotes.get(id);
    if (!remote || remote.down) return;
    const key = `a:${id}:${ability.id}`;
    const now = performance.now();
    if (now - (this.remoteShotAt.get(key) ?? 0) < 700) return;
    this.remoteShotAt.set(key, now);
    const dx = ability.dx || 0;
    const dy = ability.dy || 0;
    const dz = ability.dz || 0;
    const len = Math.hypot(dx, dy, dz) || 1;
    if (ability.id === "grenade") {
      this.spawnProj({
        x: remote.x,
        y: remote.y + 1.5,
        z: remote.z,
        vx: (dx / len) * 15,
        vy: (dy / len) * 15 + 3.2,
        vz: (dz / len) * 15,
        damage: Math.min(420, Math.max(1, ability.damage)),
        kind: "grenade",
        radius: Math.min(16, Math.max(4, ability.radius || 8.4)),
        slowable: false,
        life: 1.15,
        credit: id,
      });
    } else if (ability.id === "shock") {
      const radius = Math.min(18, Math.max(2, ability.radius || 8.8));
      const dmg = Math.min(480, Math.max(1, ability.damage));
      const push = Math.min(22, Math.max(4, ability.push || 9));
      this.blastShock(remote.x, remote.z, radius, dmg, push, id);
    } else if (ability.id === "slow") {
      this.guestSlow = Math.max(this.guestSlow, Math.min(5, ability.slow || 3));
    }
  }

  private repairRemotes(dt: number): void {
    for (const remote of this.session.remotes.values()) {
      if (!remote.repair || remote.down) continue;
      let gate: LiveWindow | null = null;
      let best = 2.5;
      for (const w of this.windows) {
        if (w.boards >= w.maxBoards) continue;
        const d = Math.hypot(remote.x - w.inX, remote.z - w.inZ);
        if (d < best) {
          best = d;
          gate = w;
        }
      }
      if (!gate) continue;
      const key = `r:${remote.id}`;
      const t = (this.remoteShotAt.get(key) ?? 0) + dt * 1000;
      if (t >= 480) {
        this.remoteShotAt.set(key, 0);
        gate.boards += 1;
        this.refreshBoards(gate);
        this.rebuildNav();
      } else this.remoteShotAt.set(key, t);
    }
  }

  private tickLocalRevive(dt: number): void {
    const seconds = reviveSeconds(this.build, this.partyCount());
    if (this.reviveHeld && this.revivePrompt().label) this.localRevive = Math.min(1, this.localRevive + dt / seconds);
    else if (!this.reviveHeld) this.localRevive = Math.max(0, this.localRevive - dt * 1.4);
  }

  private tickRevive(dt: number): void {
    if (this.phase !== "playing" && this.phase !== "countdown") return;
    const downed: { id: string; x: number; z: number }[] = [];
    if (this.hostDown) downed.push({ id: "host", x: this.player.x, z: this.player.z });
    const holders: { id: string; x: number; z: number; holding: boolean }[] = [];
    if (!this.hostDown) holders.push({ id: "host", x: this.player.x, z: this.player.z, holding: this.reviveHeld });
    for (const remote of this.session.remotes.values()) {
      if (remote.down) downed.push({ id: remote.id, x: remote.x, z: remote.z });
      else holders.push({ id: remote.id, x: remote.x, z: remote.z, holding: remote.revive });
    }
    for (const id of downed.map((row) => row.id)) this.noteDown(id);
    for (const id of [...this.bleeds.keys()]) {
      if (!downed.some((row) => row.id === id)) this.bleeds.delete(id);
    }
    let anyoneUp = !this.hostDown;
    for (const remote of this.session.remotes.values()) if (!remote.down) anyoneUp = true;
    let anyTime = false;
    for (const row of downed) {
      const left = Math.max(0, (this.bleeds.get(row.id) ?? 30) - dt);
      this.bleeds.set(row.id, left);
      if (left > 0) anyTime = true;
    }
    if (!anyoneUp && downed.length > 0 && !anyTime) {
      this.gameOver();
      return;
    }
    const active = new Map<string, string>();
    for (const holder of holders) {
      if (!holder.holding) continue;
      let best: { id: string; d: number } | null = null;
      for (const target of downed) {
        if ((this.bleeds.get(target.id) ?? 0) <= 0) continue;
        const d = Math.hypot(holder.x - target.x, holder.z - target.z);
        if (d < 3.6 && (!best || d < best.d)) best = { id: target.id, d };
      }
      if (best && !active.has(best.id)) active.set(best.id, holder.id);
    }
    for (const target of downed) {
      if ((this.bleeds.get(target.id) ?? 0) <= 0) {
        this.revPct.delete(target.id);
        continue;
      }
      const holder = active.get(target.id);
      if (!holder) {
        const cur = this.revPct.get(target.id) ?? 0;
        this.revPct.set(target.id, Math.max(0, cur - dt * 0.35));
        continue;
      }
      const seconds = reviveSeconds(this.build, this.partyCount(), this.rankOf(holder, 0));
      const pct = Math.min(1, (this.revPct.get(target.id) ?? 0) + dt / seconds);
      this.revPct.set(target.id, pct);
      if (pct >= 1) this.completeRevive(target.id, holder);
    }
  }

  private completeRevive(id: string, holder: string): void {
    this.revPct.delete(id);
    this.bleeds.delete(id);
    const frac = reviveFraction(this.build, this.partyCount(), this.rankOf(holder, 2));
    if (id === "host") {
      this.hostDown = false;
      this.player.hp = Math.max(50, this.player.maxHp * frac);
    } else {
      const remote = this.session.remotes.get(id);
      if (!remote) return;
      remote.down = false;
      remote.hp = Math.max(50, remote.maxHp * frac);
      remote.bleed = 0;
      remote.revPct = 0;
    }
    if (holder === "host") this.revives += 1;
    else {
      const healer = this.session.remotes.get(holder);
      if (healer) healer.revives += 1;
    }
    this.audio.wave();
  }

  private syncCrew(list: { id: string; name: string; folk?: string; x: number; y: number; z: number; yaw: number; down: boolean; revive?: boolean }[], dt: number): void {
    const seen = new Set<string>();
    for (const p of list) {
      if (p.id === "host" && this.session.role === "host") continue;
      seen.add(p.id);
      const folk = folkById(p.folk).id;
      let rig = this.crew.get(p.id);
      if (!rig || rig.folk !== folk) {
        if (rig) {
          rig.group.removeFromParent();
          disposeFolk(rig);
        }
        rig = buildFolk(folk, p.name);
        this.scene.add(rig.group);
        this.crew.set(p.id, rig);
        rig.group.userData.px = p.x;
        rig.group.userData.pz = p.z;
      }
      const dx = p.x - Number(rig.group.userData.px ?? p.x);
      const dz = p.z - Number(rig.group.userData.pz ?? p.z);
      if (Math.hypot(dx, dz) > 0.02) rig.group.userData.movingUntil = this.time + 0.2;
      rig.group.userData.px = p.x;
      rig.group.userData.pz = p.z;
      const wasDown = !!rig.group.userData.wasDown;
      let rise = Number(rig.group.userData.rise ?? 0);
      if (p.down) rise = 0;
      else if (wasDown) rise = 0.7;
      else rise = Math.max(0, rise - dt);
      rig.group.userData.wasDown = p.down;
      rig.group.userData.rise = rise;
      const lie = p.down ? 1 : rise / 0.7;
      rig.group.rotation.order = "YXZ";
      rig.group.rotation.set(lie * 1.2, p.yaw, lie * 0.35);
      rig.group.position.set(p.x, lie > 0 ? 0.32 : 0, p.z);
      poseFolk(rig, this.time, {
        moving: this.time < Number(rig.group.userData.movingUntil ?? 0) && !p.down && !p.revive,
        airborne: p.y > 0.35 && !p.down,
        down: p.down,
        firing: !p.down && !p.revive && this.time < Number(rig.group.userData.fireUntil ?? 0),
        reviving: !!p.revive && !p.down,
      });
    }
    for (const [id, rig] of this.crew) {
      if (seen.has(id)) continue;
      rig.group.removeFromParent();
      disposeFolk(rig);
      this.crew.delete(id);
    }
  }

  private clearCrew(): void {
    for (const rig of this.crew.values()) {
      rig.group.removeFromParent();
      disposeFolk(rig);
    }
    this.crew.clear();
  }

  armRepair(): void {
    if (this.nearestRepairable()) this.repairArmed = true;
  }

  setReviveHeld(on: boolean): void {
    const changed = this.reviveHeld !== on;
    if (on && !this.reviveHeld) this.localRevive = 0;
    this.reviveHeld = on;
    if (!on) this.localRevive = 0;
    if (changed && this.session.role === "client" && this.phase !== "menu" && this.phase !== "gameover") {
      this.session.sendMove({
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        repair: this.repairArmed,
        revive: this.reviveHeld,
        folk: this.folkId,
        coop: this.coopTuple(),
      });
    }
  }

  coopView(): { open: boolean; title: string; status: string; link: string; peers: string[] } {
    return {
      open: true,
      title: this.session.role === "client" ? "Joining co-op" : "Host co-op",
      status: this.session.status,
      link: this.session.link,
      peers: this.session.roster(),
    };
  }

  inviteInfo(): { href: string; body: string; code: string; link: string } {
    const link = this.session.link;
    const code = this.session.code;
    const body = link && code ? inviteBody(link, code) : "";
    return { href: body ? smsInvite(body, navigator.userAgent) : "", body, code, link };
  }

  textInvite(): void {
    const info = this.inviteInfo();
    if (!info.href) return;
    const a = document.createElement("a");
    a.href = info.href;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    this.session.status = "Text opened. This room stays up when you come back.";
    this.hud.paintCoop(this.coopView());
  }

  async shareLink(): Promise<void> {
    const url = this.session.link;
    if (!url) return;
    const info = this.inviteInfo();
    if (navigator.share) {
      try {
        await navigator.share({ title: "Furry Fighters co-op", text: info.body, url });
        return;
      } catch {
        this.session.status = "Share sheet closed. The room is still open.";
        this.hud.paintCoop(this.coopView());
        return;
      }
    }
    this.session.status = "Share isn't available here. Copy the link instead.";
    this.hud.paintCoop(this.coopView());
  }

  async copyLink(): Promise<void> {
    const url = this.session.link;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      this.session.status = "Link copied.";
    } catch {
      this.session.status = url;
    }
    this.hud.paintCoop(this.coopView());
  }

  async hostCoop(name: string, existingId?: string): Promise<string> {
    const origin = shareOrigin();
    const id = await this.session.host(name, origin, existingId);
    this.hud.paintCoop(this.coopView());
    return id;
  }

  async joinCoop(code: string, name: string): Promise<void> {
    await this.session.join(code, name);
    this.hud.paintCoop(this.coopView());
    this.hud.showMenu(this.bests(), continueLabel(loadSave()));
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    const touch = document.body.classList.contains("touch-ui") || Math.min(w, h) <= 520;
    let dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    if (!touch && Math.max(w, h) * dpr > 1920) dpr = 1920 / Math.max(w, h);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
      if (!touch && this.bloom) {
        this.bloom.setSize(Math.max(320, Math.floor(w * dpr * 0.4)), Math.max(180, Math.floor(h * dpr * 0.4)));
      }
    }
    this.hud.layout();
  }

  toggleMute(): void {
    const next = !this.audio.muted;
    this.audio.setMuted(next);
    this.audio.unlock();
    localStorage.setItem("furry-front-mute", next ? "1" : "0");
    this.hud.setMuteLabel(next);
  }

  private best(map: MapId): number {
    return Number(localStorage.getItem(`furry-front-best:${map}`) || "0") || 0;
  }

  private bests(): Record<MapId, number> {
    return { beach: this.best("beach"), swamp: this.best("swamp"), club: this.best("club") };
  }

  private saveBest(): boolean {
    if (!this.mapId) return false;
    const prev = this.best(this.mapId);
    if (this.wave > prev) {
      localStorage.setItem(`furry-front-best:${this.mapId}`, String(this.wave));
      return true;
    }
    return false;
  }

  private lookAt(kind?: EnemyKind): boolean {
    const e = this.enemies.find((en) => en.alive && (!kind || en.kind === kind));
    if (!e) return false;
    const dx = e.x - this.player.x;
    const dz = e.z - this.player.z;
    this.player.yaw = Math.atan2(-dx, -dz);
    const dist = Math.hypot(dx, dz) || 1;
    const dy = e.y + e.height * 0.55 - (this.player.y + 1.55);
    this.player.pitch = THREE.MathUtils.clamp(Math.atan2(dy, dist), -1, 0.8);
    return true;
  }

  private faceAll(): void {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.yaw = Math.atan2(this.player.x - e.x, this.player.z - e.z);
      e.state = e.state === "dead" ? "dead" : "chase";
      e.y = 0;
    }
  }

  private pose(which: "vista" | "boss" | "barricade"): void {
    if (!this.map || !this.mapId) return;
    this.freeze = true;
    this.queue = [];
    this.clearMobs();
    this.overlay = null;
    this.hud.closeShop();
    this.hud.closeCase();
    this.phase = "playing";
    const vista = VISTAS[this.mapId];
    if (which === "barricade") {
      const gate = this.windows.find((w) => w.axis === "z") ?? this.windows[0];
      if (gate) {
        this.player.x = gate.inX;
        this.player.z = gate.inZ;
        this.player.y = 0;
        const dx = gate.x - gate.inX;
        const dz = gate.z - gate.inZ;
        this.player.yaw = Math.atan2(-dx, -dz);
        this.player.pitch = -0.05;
      }
      this.positionCamera(false);
      return;
    }
    if (which === "boss") {
      if (this.wave % 5 !== 0) this.wave = 5;
      this.addEnemy(createEnemy("chud", Math.max(5, this.wave), vista.boss.x, vista.boss.z));
      this.player.x = vista.boss.cx;
      this.player.z = vista.boss.cz;
      this.player.y = 0;
      this.lookAt("chud");
      this.player.pitch += 0.16;
      this.hud.clearToasts();
    } else {
      this.player.x = vista.cam.x;
      this.player.z = vista.cam.z;
      this.player.y = 0;
      for (const m of vista.mobs) this.addEnemy(createEnemy(m.kind, Math.max(1, this.wave), m.x, m.z));
      this.lookAt();
    }
    this.faceAll();
    this.positionCamera(false);
    for (const e of this.enemies) syncEnemy(e, this.camera);
  }

  sampleColor(): { r: number; g: number; b: number } {
    this.positionCamera(false);
    const rt = (this.sampleRT ??= new THREE.WebGLRenderTarget(8, 8));
    this.renderer.setRenderTarget(rt);
    this.renderer.render(this.scene, this.camera);
    const buf = new Uint8Array(4);
    this.renderer.readRenderTargetPixels(rt, 4, 4, 1, 1, buf);
    this.renderer.setRenderTarget(null);
    this.render();
    return { r: buf[0], g: buf[1], b: buf[2] };
  }

  snapshot() {
    const boss = this.enemies.filter((e) => e.alive && e.boss).map((e) => ({ kind: e.kind, hp: e.hp, max: e.maxHp }));
    return {
      phase: this.phase,
      overlay: this.overlay,
      map: this.mapId,
      wave: this.wave,
      coins: this.coinsN,
      kills: this.kills,
      left: this.queue.length + this.enemies.filter((e) => e.alive).length,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      down: this.hostDown,
      bleed: this.myBleed(),
      weapons: WEAPON_ORDER.filter((id) => this.build.guns[id].owned),
      abilities: { ...this.build.abilities },
      bosses: boss,
      enemies: this.enemies.filter((e) => e.alive).map((e) => ({ id: e.nid, kind: e.kind, hp: Math.round(e.hp), x: e.x, z: e.z, flash: e.hitFlash })),
      detail: this.lastDetail,
      calls: this.renderer.info.render.calls,
      between: this.between,
      breakLeft: this.breakLeft,
      autofire: this.autofire,
      quality: "high",
      windows: this.windows.map((w) => ({ id: w.id, boards: w.boards, max: w.maxBoards, inX: w.inX, inZ: w.inZ, x: w.x, z: w.z })),
      background: this.scene.background instanceof THREE.Color ? `#${this.scene.background.getHexString()}` : "",
    };
  }

  api() {
    const game = this;
    return {
      start: (map: MapId, opts?: { wave?: number; coins?: number }) => game.startMap(map, { ...opts, instant: true }),
      menu: () => game.startMenu(),
      snapshot: () => game.snapshot(),
      sampleColor: () => game.sampleColor(),
      teleport: (x: number, z: number, yaw?: number, pitch?: number) => {
        game.player.x = x;
        game.player.z = z;
        game.player.y = 0;
        if (yaw !== undefined) game.player.yaw = yaw;
        if (pitch !== undefined) game.player.pitch = pitch;
      },
      spawn: (kind: EnemyKind, x: number, z: number) => {
        const e = createEnemy(kind, Math.max(1, game.wave), x, z);
        e.state = "chase";
        e.y = 0;
        e.group.scale.setScalar(1);
        game.addEnemy(e);
      },
      quiet: () => {
        game.queue = [];
        game.spawnT = 1e9;
      },
      pinMobs: () => {
        for (const e of game.enemies) e.speed = 0;
      },
      fx: () => ({
        shots: game.fxShots,
        hits: game.guestHits,
        seen: game.fxSeen,
        blood: game.bloodSeen,
        throws:
          game.session.role === "client"
            ? game.throwGhosts.filter((g) => g.mesh.visible).length
            : game.projs.filter((p) => p.kind === "throw" && p.life > 0 && !p.dead).length,
      }),
      clearMobs: () => game.clearMobs(),
      freeze: (on: boolean) => {
        game.freeze = on;
      },
      fall: (t = 0.7) => {
        for (const e of game.enemies) {
          e.alive = false;
          e.state = "dead";
          e.deadTimer = t;
        }
      },
      clip: (name: string, time = 0.25) => {
        const report: { name: string; time: number; weight: number; running: string[]; hand: number[]; footL: number[]; footR: number[] }[] = [];
        for (const e of game.enemies) {
          if (!e.skinned) continue;
          const action = e.skinned.actions[name];
          if (!action) continue;
          for (const other of Object.values(e.skinned.actions)) {
            if (other !== action) other.stop();
          }
          action.enabled = true;
          action.reset().play();
          action.setEffectiveWeight(1);
          action.time = time;
          e.clip = name;
          e.skinned.mixer.update(0.016);
          const root = e.skinned.object;
          const hand = root.getObjectByName("mixamorigRightHand");
          const footL = root.getObjectByName("mixamorigLeftFoot");
          const footR = root.getObjectByName("mixamorigRightFoot");
          const p = (obj: THREE.Object3D | null | undefined) => {
            if (!obj) return [0, 0, 0];
            const v = new THREE.Vector3();
            obj.getWorldPosition(v);
            return [Math.round(v.x * 100), Math.round(v.y * 100), Math.round(v.z * 100)];
          };
          report.push({
            name,
            time: action.time,
            weight: action.getEffectiveWeight(),
            running: Object.values(e.skinned.actions).filter((a) => a.isRunning()).map((a) => a.getClip().name),
            hand: p(hand),
            footL: p(footL),
            footR: p(footR),
          });
        }
        return report;
      },
      lookAt: (kind?: EnemyKind) => game.lookAt(kind),
      equip: (id: WeaponId) => game.equip(id, true),
      viewAudit: (ads = false) => game.viewAudit(ads),
      viewDebug: () => {
        const view = game.view;
        if (!view) return null;
        const muzzle = view.root.getObjectByName("muzzle");
        const at = new THREE.Vector3();
        muzzle?.getWorldPosition(at);
        game.camera.worldToLocal(at);
        return {
          aimYaw: view.aimYaw,
          aimPitch: view.aimPitch,
          hold: view.hold.toArray(),
          ads: view.adsHold.toArray(),
          muzzleCam: at.toArray(),
        };
      },
      ads: (on: boolean) => game.input.forceAim(on),
      showHammer: (on: boolean) => {
        game.toolPreview = on;
      },
      hideGun: () => {
        game.toolPreview = false;
        if (game.view) game.view.root.visible = false;
        if (game.hammer) game.hammer.visible = false;
      },
      turnGun: () => {
        const view = game.view;
        if (!view) return;
        game.freeze = true;
        view.root.position.set(0.0, -0.02, -0.7);
        view.root.rotation.set(0.25, -0.85, 0.08);
      },
      aside: () => {
        for (const e of game.enemies) if (e.alive) e.yaw = game.player.yaw + Math.PI / 2;
      },
      facePlayer: () => game.faceAll(),
      addCoins: (n: number) => {
        game.coinsN += n;
      },
      forceReward: (id: string | null) => {
        game.forced = id;
      },
      gun: () => computeGun(game.build, game.player.weapon),
      apply: (id: string) => {
        const reward = rewardById(id);
        if (!reward) return null;
        const result = applyReward(game.build, reward);
        game.player.maxHp = game.build.maxHp;
        game.player.hp = Math.min(game.player.maxHp, game.player.hp + result.hpGain);
        game.refillMags();
        if (result.unlock) game.equip(result.unlock, true);
        game.lastDetail = result.detail;
        return result;
      },
      openShop: () => game.openShop(),
      closeShop: () => game.closeShop(),
      buy: (id: string) => game.buy(id),
      player: () => ({
        x: game.player.x,
        y: game.player.y,
        z: game.player.z,
        yaw: game.player.yaw,
        pitch: game.player.pitch,
        hp: game.player.hp,
        maxHp: game.player.maxHp,
      }),
      slayAll: () => {
        game.queue = [];
        for (const e of [...game.enemies]) if (e.alive) game.damageEnemy(e, 1e9);
      },
      pose: (which: "vista" | "boss" | "barricade") => game.pose(which),
      setAuto: (on: boolean) => {
        game.autofire = on;
      },
      setFolk: (id: string) => game.setFolk(id),
      rip: (id: number) => game.ripBoard(id),
      holdRepair: (on: boolean) => {
        game.input.repairHeld = on;
      },
      holdRevive: (on: boolean) => game.setReviveHeld(on),
      plantMate: () => {
        const id = "mate";
        game.session.remotes.set(id, {
          id,
          name: "Cam",
          color: 0x7dff6a,
          folk: "rusty",
          x: game.player.x + -Math.sin(game.player.yaw) * 1.7,
          y: 0,
          z: game.player.z + -Math.cos(game.player.yaw) * 1.7,
          yaw: game.player.yaw + Math.PI,
          pitch: 0,
          hp: 0,
          maxHp: 100,
          down: true,
          repair: false,
          revive: false,
          seen: performance.now(),
          coins: 0,
          kills: 3,
          earned: 80,
          downs: 1,
          revives: 1,
          bleed: 22,
          revPct: 0.4,
          coopRank: [0, 0, 0, 0, 0],
        });
        game.noteDown(id);
      },
      unstick: () => {
        game.pushOutOfBarricades();
        return { x: game.player.x, z: game.player.z };
      },
      showBreak: (wave: number, seconds: number) => {
        game.wave = wave;
        game.between = true;
        game.breakLeft = seconds;
        game.phase = "playing";
        game.freeze = true;
        game.hud.syncTally(wave);
      },
      path: (x: number, z: number, tx: number, tz: number) => (game.nav ? findPath(game.nav, x, z, tx, tz) : []),
      hostCoop: (name: string, existingId?: string) => game.hostCoop(name, existingId),
      invite: () => game.inviteInfo(),
      smsHref: (body: string, ua: string) => smsInvite(body, ua),
      textInvite: () => game.textInvite(),
      dropHost: () => game.session.debugDrop(),
      joinCoop: (code: string, name: string) => game.joinCoop(code, name),
      coop: () => ({
        role: game.session.role,
        code: game.session.code,
        link: game.session.link,
        peers: game.session.roster(),
        remotes: game.session.remotes.size,
        socket: game.session.socketOpen(),
        localId: game.session.localId,
        purse: [...game.session.remotes.values()].map((r) => ({ id: r.id, coins: r.coins })),
        places: [...game.session.remotes.values()].map((r) => ({ id: r.id, x: r.x, z: r.z, down: r.down, hp: r.hp })),
      }),
      debugDown: (who: "host" | "guest") => {
        if (game.session.role !== "host") return "";
        if (who === "host") {
          game.hostDown = true;
          game.player.hp = 0;
          game.noteDown("host");
          return "host";
        }
        const remote = [...game.session.remotes.values()][0];
        if (!remote) return "";
        remote.hp = 0;
        remote.down = true;
        game.noteDown(remote.id);
        return remote.id;
      },
      armRepair: () => game.armRepair(),
      saveNow: () => game.saveRun(),
      continueRun: () => game.continueRun(),
      postChat: (text: string) => game.postChat(text),
      toggleChat: () => game.toggleChat(),
    };
  }
}

const PLAYER_SLOTS: [number, number][] = [
  [0, 0],
  [1.6, 0.5],
  [-1.6, 0.5],
  [0.9, -1.3],
  [-0.9, -1.3],
  [2.3, -0.3],
];

function shareOrigin(): string {
  const url = new URL(location.href);
  url.hash = "";
  url.search = "";
  if (url.pathname.endsWith("index.html")) url.pathname = url.pathname.slice(0, -"index.html".length);
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url.origin + url.pathname;
}

function plankMaterial(): THREE.MeshStandardMaterial {
  const pbr = surfaceMaterial("wood", 1, 0.35, 0xd7b07a);
  if (pbr) return pbr;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  if (g) {
    g.fillStyle = "#c48945";
    g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 4) {
      g.strokeStyle = y % 8 === 0 ? "#8d5a32" : "#e0b36a";
      g.globalAlpha = 0.45;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(64, y + 1);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.78, metalness: 0.02 });
}

function lerpAngle(a: number, b: number, t: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

export type GameApi = ReturnType<Game["api"]>;

declare global {
  interface Window {
    __game?: GameApi;
  }
}
