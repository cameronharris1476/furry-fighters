import Peer, { type DataConnection } from "peerjs";
import type { AbilityId, EnemyKind, MapId } from "./balance";
import { folkById, type FolkId } from "./folk";

export interface ShotPacket {
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
  damage: number;
  pellets: number;
  spread: number;
  range: number;
  falloff: number;
  seq: number;
  head?: number;
}

export interface AbilityPacket {
  id: AbilityId;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  mx: number;
  my: number;
  damage: number;
  radius: number;
  slow: number;
  push?: number;
}

export interface RemoteState {
  id: string;
  name: string;
  color: number;
  folk: FolkId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  down: boolean;
  repair: boolean;
  revive: boolean;
  seen: number;
  coins: number;
  kills: number;
  earned: number;
  downs: number;
  revives: number;
  bleed: number;
  revPct: number;
  coopRank: number[];
  seenChat?: number;
}

export interface EnemySnap {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  max: number;
  state: string;
}

export interface WorldSnap {
  t: "snap";
  wave: number;
  breakLeft: number;
  between: boolean;
  over: boolean;
  windows: { id: number; boards: number }[];
  enemies: EnemySnap[];
  players: RemoteState[];
  bonusWave: number;
  bonus: number;
  bangs: { id: string; shot: ShotPacket }[];
  difficulty?: string;
  party?: number;
  throws?: { x: number; y: number; z: number; vx: number; vy: number; vz: number }[];
  splats?: { x: number; y: number; z: number; head: boolean; by: string }[];
  hurts?: { id: string; x: number; z: number }[];
}

type ClientMsg =
  | { t: "hello"; name: string; folk?: string }
  | { t: "move"; x: number; y: number; z: number; yaw: number; pitch: number; repair: boolean; revive: boolean; folk?: string; shot?: ShotPacket; coop?: number[] }
  | { t: "shot"; shot: ShotPacket }
  | { t: "ability"; ability: AbilityPacket }
  | { t: "chat"; text: string };

type HostMsg =
  | { t: "start"; map: MapId; difficulty?: string }
  | { t: "full" }
  | { t: "welcome"; color: number; slot: number }
  | { t: "bang"; id: string; shot: ShotPacket }
  | { t: "boom"; x: number; y: number; z: number; radius: number }
  | { t: "chat"; id: string; name: string; folk: string; text: string }
  | WorldSnap;

export function cleanChat(raw: string): string {
  return raw.replace(/[<>&]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function tagColor(id: FolkId): number {
  return Number.parseInt(folkById(id).tag.slice(1), 16);
}

function code(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let out = "ff";
  for (let i = 0; i < 4; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

export function inviteBody(link: string, room: string): string {
  return `Join my Furry Fighters game! ${link} Room ${room}.`;
}

export function smsInvite(body: string, userAgent: string): string {
  const encoded = encodeURIComponent(body);
  return /Android/i.test(userAgent) ? `sms:?body=${encoded}` : `sms:&body=${encoded}`;
}

export class Session {
  role: "solo" | "host" | "client" = "solo";
  localId = "";
  code = "";
  name = "Player";
  folk: FolkId = "dale";
  status = "";
  link = "";
  remotes = new Map<string, RemoteState>();
  private peer: Peer | null = null;
  private conns = new Map<string, DataConnection>();
  private origin = "";
  private reviving = false;
  private reopenTimer = 0;
  private shotSeq = 1;
  private echo: { shot: ShotPacket; left: number } | null = null;
  private placed = new Set<string>();
  slot = 0;
  onStart: ((map: MapId, difficulty?: string) => void) | null = null;
  onSnap: ((snap: WorldSnap) => void) | null = null;
  onRoster: (() => void) | null = null;
  onHostLeft: (() => void) | null = null;
  onShot: ((id: string, shot: ShotPacket) => void) | null = null;
  onAbility: ((id: string, ability: AbilityPacket) => void) | null = null;
  onBang: ((id: string, shot: ShotPacket) => void) | null = null;
  onBoom: ((x: number, y: number, z: number, radius: number) => void) | null = null;
  onChat: ((id: string, name: string, folk: string, text: string) => void) | null = null;

  destroy(): void {
    window.clearTimeout(this.reopenTimer);
    this.peer?.removeAllListeners();
    this.peer?.destroy();
    this.peer = null;
    this.conns.clear();
    this.remotes.clear();
    this.placed.clear();
    this.echo = null;
    this.role = "solo";
    this.reviving = false;
    this.localId = "";
  }

  bindLifecycle(): void {
    const resume = () => {
      if (document.visibilityState === "hidden") return;
      this.ensureHost();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
  }

  host(name: string, origin: string, existingId?: string): Promise<string> {
    this.name = name.slice(0, 16) || "Host";
    this.origin = origin;
    this.destroy();
    const id = existingId || code();
    this.code = id;
    this.link = `${origin}?join=${id}`;
    this.status = "Opening a room…";
    this.role = "host";
    return new Promise((resolve, reject) => {
      let settled = false;
      this.spawn(id, (opened) => {
        if (settled) return;
        settled = true;
        resolve(opened);
      }, (err) => {
        if (settled) return;
        settled = true;
        this.status = "Could not open a room. Try again.";
        reject(err);
      });
    });
  }

  socketOpen(): boolean {
    return this.role === "host" && !!this.peer && !this.peer.destroyed && !this.peer.disconnected;
  }

  debugDrop(): void {
    this.peer?.disconnect();
  }

  private ensureHost(): void {
    if (this.role !== "host" || !this.code || this.reviving) return;
    const peer = this.peer;
    if (peer && !peer.destroyed && !peer.disconnected) return;
    if (peer && !peer.destroyed && peer.disconnected) {
      this.reviving = true;
      try {
        peer.reconnect();
        this.status = "Room is back. The same link still works.";
        this.onRoster?.();
      } catch {
        this.reviving = false;
        this.reopen();
        return;
      }
      window.setTimeout(() => {
        if (this.peer !== peer) return;
        if (peer.destroyed || peer.disconnected) {
          this.reviving = false;
          this.reopen();
          return;
        }
        this.reviving = false;
      }, 1500);
      return;
    }
    this.reopen();
  }

  private reopen(): void {
    if (!this.code || !this.origin) return;
    const id = this.code;
    window.clearTimeout(this.reopenTimer);
    this.spawn(id, () => undefined, () => {
      this.reopenTimer = window.setTimeout(() => this.reopen(), 800);
    });
  }

  private spawn(id: string, onOpen: (id: string) => void, onFail: (err: unknown) => void): void {
    this.reviving = true;
    this.peer?.removeAllListeners();
    try {
      this.peer?.destroy();
    } catch {
      /* already gone */
    }
    const peer = new Peer(id, { debug: 0 });
    this.peer = peer;
    peer.on("open", (opened) => {
      this.reviving = false;
      this.localId = opened;
      this.role = "host";
      this.code = opened;
      this.link = `${this.origin}?join=${opened}`;
      this.status = "Text the link. This room stays up if Messages opens.";
      try {
        sessionStorage.setItem("furry-front-room", JSON.stringify({ id: opened, name: this.name }));
      } catch {
        /* private mode */
      }
      this.onRoster?.();
      onOpen(opened);
    });
    peer.on("connection", (conn) => this.accept(conn));
    peer.on("disconnected", () => {
      this.reviving = false;
      if (document.visibilityState === "hidden") return;
      this.ensureHost();
    });
    peer.on("error", (err) => {
      const type = (err as { type?: string }).type ?? "";
      if (!this.localId) {
        this.reviving = false;
        onFail(err);
        return;
      }
      if (type === "unavailable-id" || type === "network" || type === "server-error" || type === "socket-error" || type === "socket-closed") {
        this.reviving = false;
        this.status = "Reconnecting the room…";
        this.onRoster?.();
        this.reopenTimer = window.setTimeout(() => this.reopen(), 800);
      }
    });
  }

  join(room: string, name: string): Promise<void> {
    this.name = name.slice(0, 16) || "Guest";
    this.destroy();
    this.status = `Joining ${room}…`;
    return new Promise((resolve, reject) => {
      const peer = new Peer({ debug: 0 });
      this.peer = peer;
      peer.on("error", (err) => {
        this.status = "Could not reach the room.";
        reject(err);
      });
      peer.on("open", (opened) => {
        this.localId = opened;
        const conn = peer.connect(room, { reliable: true });
        const timer = window.setTimeout(() => {
          this.status = "Room did not answer.";
          reject(new Error("timeout"));
        }, 12000);
        conn.on("open", () => {
          window.clearTimeout(timer);
          this.role = "client";
          this.code = room;
          this.conns.set("host", conn);
          conn.send({ t: "hello", name: this.name, folk: this.folk } satisfies ClientMsg);
          conn.on("data", (data) => this.onHostPacket(data as HostMsg));
          conn.on("close", () => {
            this.status = "Host left the game.";
            this.role = "solo";
            this.onHostLeft?.();
          });
          this.status = "Waiting for the host to pick a map.";
          resolve();
        });
        conn.on("error", () => {
          window.clearTimeout(timer);
          this.status = "Could not reach the room.";
          reject(new Error("connect"));
        });
      });
    });
  }

  private accept(conn: DataConnection): void {
    if (this.remotes.size >= 5) {
      conn.on("open", () => {
        conn.send({ t: "full" });
        conn.close();
      });
      return;
    }
    conn.on("open", () => {
      this.conns.set(conn.peer, conn);
    });
    conn.on("data", (data) => {
      const msg = data as ClientMsg;
      if (msg.t === "hello") {
        const folk = folkById(msg.folk).id;
        const remote: RemoteState = {
          id: conn.peer,
          name: (msg.name || "Guest").slice(0, 16),
          color: tagColor(folk),
          folk,
          x: 0,
          y: 0,
          z: 0,
          yaw: 0,
          pitch: 0,
          hp: 100,
          maxHp: 100,
          down: false,
          repair: false,
          revive: false,
          seen: performance.now(),
          coins: 0,
          kills: 0,
          earned: 0,
          downs: 0,
          revives: 0,
          bleed: 0,
          revPct: 0,
          coopRank: [0, 0, 0, 0, 0],
        };
        this.remotes.set(conn.peer, remote);
        const slot = this.remotes.size;
        conn.send({ t: "welcome", color: remote.color, slot });
        this.onRoster?.();
        this.status = `${remote.name} joined.`;
      } else if (msg.t === "move") {
        const remote = this.remotes.get(conn.peer);
        if (!remote) return;
        const dx = msg.x - remote.x;
        const dz = msg.z - remote.z;
        const step = Math.hypot(dx, dz);
        if (!this.placed.has(conn.peer) || step < 18) {
          remote.x = msg.x;
          remote.z = msg.z;
          this.placed.add(conn.peer);
        }
        remote.y = msg.y;
        remote.yaw = msg.yaw;
        remote.pitch = msg.pitch;
        remote.repair = msg.repair;
        remote.revive = msg.revive;
        if (msg.folk) {
          remote.folk = folkById(msg.folk).id;
          remote.color = tagColor(remote.folk);
        }
        remote.seen = performance.now();
        if (Array.isArray(msg.coop)) remote.coopRank = msg.coop.slice(0, 5).map((n) => Math.max(0, Math.round(Number(n) || 0)));
        if (msg.shot) this.onShot?.(conn.peer, msg.shot);
      } else if (msg.t === "shot") {
        this.onShot?.(conn.peer, msg.shot);
      } else if (msg.t === "ability") {
        this.onAbility?.(conn.peer, msg.ability);
      } else if (msg.t === "chat") {
        const remote = this.remotes.get(conn.peer);
        if (!remote) return;
        const text = cleanChat(msg.text);
        if (!text) return;
        const now = performance.now();
        if (now - (remote.seenChat ?? 0) < 350) return;
        remote.seenChat = now;
        this.broadcastChat(conn.peer, remote.name, remote.folk, text);
        this.onChat?.(conn.peer, remote.name, remote.folk, text);
      }
    });
    conn.on("close", () => {
      const remote = this.remotes.get(conn.peer);
      this.remotes.delete(conn.peer);
      this.conns.delete(conn.peer);
      this.placed.delete(conn.peer);
      if (remote) this.status = `${remote.name} left.`;
      this.onRoster?.();
    });
  }

  sendMove(body: Omit<Extract<ClientMsg, { t: "move" }>, "t" | "shot">): void {
    const conn = this.conns.get("host");
    const shot = this.echo?.shot;
    if (this.echo) {
      this.echo.left -= 1;
      if (this.echo.left <= 0) this.echo = null;
    }
    try {
      conn?.send(shot ? { t: "move", ...body, shot } : { t: "move", ...body });
    } catch {
      /* the next move resends the shot while echo is still set */
    }
  }

  sendShot(shot: Omit<ShotPacket, "seq"> & { seq?: number }): void {
    const full: ShotPacket = { ...shot, seq: shot.seq && shot.seq > 0 ? shot.seq : this.shotSeq++ };
    this.echo = { shot: full, left: 4 };
    try {
      this.conns.get("host")?.send({ t: "shot", shot: full });
    } catch {
      /* move packets carry the same seq until one lands */
    }
  }

  sendAbility(ability: AbilityPacket): void {
    this.conns.get("host")?.send({ t: "ability", ability });
  }

  sendChat(text: string): void {
    const clean = cleanChat(text);
    if (!clean) return;
    try {
      this.conns.get("host")?.send({ t: "chat", text: clean });
    } catch {
      /* the next line can be typed again */
    }
  }

  broadcastChat(id: string, name: string, folk: string, text: string): void {
    const msg: HostMsg = { t: "chat", id, name: name.slice(0, 16), folk, text };
    for (const conn of this.conns.values()) {
      try {
        conn.send(msg);
      } catch {
        /* chat can be retyped */
      }
    }
  }

  sendStart(map: MapId, difficulty?: string): void {
    const msg: HostMsg = { t: "start", map, difficulty };
    for (const conn of this.conns.values()) conn.send(msg);
  }

  broadcast(snap: WorldSnap): void {
    for (const conn of this.conns.values()) conn.send(snap);
  }

  broadcastBang(id: string, shot: ShotPacket): void {
    const msg: HostMsg = { t: "bang", id, shot };
    for (const conn of this.conns.values()) {
      try {
        conn.send(msg);
      } catch {
        /* muzzle flash is cosmetic */
      }
    }
  }

  broadcastBoom(x: number, y: number, z: number, radius: number): void {
    const msg: HostMsg = { t: "boom", x, y, z, radius };
    for (const conn of this.conns.values()) {
      try {
        conn.send(msg);
      } catch {
        /* explosion ring is cosmetic */
      }
    }
  }

  private onHostPacket(msg: HostMsg): void {
    if (msg.t === "full") {
      this.status = "That room is full (6 players).";
      return;
    }
    if (msg.t === "welcome") {
      this.slot = Math.max(0, Math.min(5, msg.slot || 0));
      return;
    }
    if (msg.t === "start") {
      this.status = "Match starting.";
      this.onStart?.(msg.map, msg.difficulty);
      return;
    }
    if (msg.t === "bang") {
      this.onBang?.(msg.id, msg.shot);
      return;
    }
    if (msg.t === "boom") {
      this.onBoom?.(msg.x, msg.y, msg.z, msg.radius);
      return;
    }
    if (msg.t === "chat") {
      this.onChat?.(msg.id, msg.name, msg.folk, msg.text);
      return;
    }
    if (msg.t === "snap") this.onSnap?.(msg);
  }

  roster(): string[] {
    const names = [this.role === "host" ? `${this.name} (you)` : this.name];
    for (const remote of this.remotes.values()) names.push(remote.name);
    return names;
  }
}
