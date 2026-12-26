import type { Level } from "../levels";
import { sfx } from "./audio";

export type Outcome = "won" | "lost" | "quit";

export interface HudState {
  score: number;
  coins: number;
  tasks: number;
  tasksTotal: number;
  lives: number;
  livesMax: number;
  timeLeft: number;
  taskSeconds: number;
  chainNext: number;
  chainLength: number;
  multiplier: number;
}

export interface RoundResult extends HudState {
  outcome: Outcome;
}

export interface GameHooks {
  onHud(hud: HudState): void;
  onCoin(): void;
  onTask(): void;
  onAnnounce(text: string): void;
  onEnd(result: RoundResult): void;
}

interface Node { x: number; y: number; r: number; n: number; popped: boolean; wobble: number }
interface Coin { x: number; y: number; r: number; life: number; spin: number }
interface Hazard { x: number; y: number; vx: number; vy: number; r: number; warm: number; spin: number }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number }
interface Floater { x: number; y: number; text: string; life: number; color: string }
interface Ring { x: number; y: number; r: number; grow: number; life: number; max: number; color: string }

const TOP_BAND = 72; // px kept clear for the HUD
const COIN_LIFE = 7;
const BG_BLEED = 24; // px of background beyond each edge so the drift never shows a seam
const PLAYER_SPEED = 85; // arena units per second, 100 units = the short side
const KEY_DIRS: Record<string, [number, number]> = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

export class Game {
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private raf = 0;
  private last = 0;
  private running = false;
  private paused = false;
  private over = false;
  private elapsed = 0;

  private px = 0;
  private py = 0;
  private trail: { x: number; y: number }[] = [];
  private target: { x: number; y: number } | null = null;
  private keys = new Set<string>();
  private invuln = 0;

  private nodes: Node[] = [];
  private chainNext = 1;
  private chainGap = 0;
  private timeLeft = 0;
  private lastTick = 0;
  private coins: Coin[] = [];
  private coinBudget = 0;
  private coinCooldown = 0;
  private hazards: Hazard[] = [];
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private rings: Ring[] = [];
  private shake = 0;
  private flash = 0;
  private wrongCooldown = 0;

  private score = 0;
  private coinCount = 0;
  private taskCount = 0;
  private lives = 0;
  private combo = 0;
  private comboTimer = 0;
  private hudTimer = 0;

  private resizeObserver: ResizeObserver;
  private bgLayer: HTMLCanvasElement | null = null;
  private dotLayer: HTMLCanvasElement | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private level: Level,
    private hooks: GameHooks,
    private reducedMotion: boolean
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is not available");
    this.ctx = ctx;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
  }

  /** Arena unit: 1/100 of the short side, so every screen gets the same game. */
  private get u() {
    return Math.min(this.w, this.h - TOP_BAND) / 100;
  }

  private bounds(margin: number) {
    return { x0: margin, x1: this.w - margin, y0: TOP_BAND + margin, y1: this.h - margin };
  }

  private resize() {
    const rect = this.canvas.getBoundingClientRect();
    // A frame hidden by its host measures 0; keep the last arena until it shows again.
    if (this.w && (rect.width === 0 || rect.height === 0)) return;
    const oldW = this.w || rect.width;
    const oldH = this.h || rect.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, rect.width);
    this.h = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.bgLayer = null;
    this.dotLayer = null;
    const sx = this.w / oldW;
    const sy = this.h / oldH;
    const move = (o: { x: number; y: number }) => {
      o.x *= sx;
      o.y = TOP_BAND + (o.y - TOP_BAND) * ((this.h - TOP_BAND) / Math.max(1, oldH - TOP_BAND));
    };
    if (sx !== 1 || sy !== 1) {
      // Sizes and speeds follow the new unit at once, like the spark's own.
      this.nodes.forEach((n) => (n.r = this.nodeRadius()));
      this.coins.forEach((c) => (c.r = this.coinRadius()));
      this.hazards.forEach((hz) => (hz.r = this.hazardRadius()));
      this.matchHazardSpeed();
      for (const o of [...this.nodes, ...this.coins, ...this.hazards]) {
        move(o);
        const b = this.bounds(o.r);
        o.x = Math.min(b.x1, Math.max(b.x0, o.x));
        o.y = Math.min(b.y1, Math.max(b.y0, o.y));
      }
      if (this.target) move(this.target);
      const p = { x: this.px, y: this.py };
      move(p);
      this.px = p.x;
      this.py = p.y;
      this.trail = [];
    }
    if (!this.running) this.draw();
  }

  start() {
    const L = this.level;
    this.score = 0;
    this.coinCount = 0;
    this.taskCount = 0;
    this.lives = L.lives;
    this.combo = 0;
    this.comboTimer = 0;
    this.coinBudget = L.coins;
    this.coinCooldown = 1.2;
    this.coins = [];
    this.hazards = [];
    this.particles = [];
    this.floaters = [];
    this.rings = [];
    this.invuln = 1.2;
    this.px = this.w / 2;
    this.py = TOP_BAND + (this.h - TOP_BAND) / 2;
    this.trail = [];
    this.target = null;
    this.keys.clear();
    this.over = false;
    this.paused = false;
    this.elapsed = 0;
    this.syncHazards();
    this.newChain();
    sfx.start();
    this.hooks.onAnnounce(`Chain 1 of ${L.tasks}. Touch the bubbles from 1 to ${this.chainLength()}.`);
    this.emitHud();
    this.running = true;
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.frame);
  }

  pause() {
    if (!this.running || this.over) return;
    this.paused = true;
    this.keys.clear();
    this.draw();
  }

  resume() {
    if (!this.running || this.over) return;
    this.paused = false;
    this.last = performance.now();
  }

  get isPaused() {
    return this.paused;
  }

  quit() {
    if (this.running && !this.over) this.finish("quit");
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
  }

  // ---- input ----

  private toLocal(e: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private onPointerDown = (e: PointerEvent) => {
    this.target = this.toLocal(e);
    if (e.pointerType !== "mouse") this.canvas.setPointerCapture?.(e.pointerId);
  };

  // The spark glides to the last point the pointer touched, so a tap works like a drag.
  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === "mouse" || e.buttons > 0) this.target = this.toLocal(e);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.canvas.hasPointerCapture?.(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // browser shortcuts
    if (KEY_DIRS[e.code] && this.running && !this.paused && !this.over) {
      this.keys.add(e.code);
      this.target = null;
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onBlur = () => this.keys.clear();

  // ---- rules ----

  private chainLength() {
    return Math.min(this.level.chainMax, this.level.chainStart + this.taskCount);
  }

  private nodeRadius() {
    return Math.max(20, 5.5 * this.u);
  }

  private coinRadius() {
    return Math.max(9, 2.4 * this.u);
  }

  private hazardRadius() {
    return Math.max(12, 4 * this.u);
  }

  private hazardSpeed() {
    return this.level.hazardSpeed * this.u * (1 + this.level.speedGrowth * this.taskCount);
  }

  private matchHazardSpeed() {
    const speed = this.hazardSpeed();
    for (const hz of this.hazards) {
      const m = Math.hypot(hz.vx, hz.vy) || 1;
      hz.vx = (hz.vx / m) * speed;
      hz.vy = (hz.vy / m) * speed;
    }
  }

  private syncHazards() {
    const want = Math.floor(this.level.hazardsStart + this.level.hazardsPerTask * this.taskCount);
    const speed = this.hazardSpeed();
    this.matchHazardSpeed();
    while (this.hazards.length < want) {
      const r = this.hazardRadius();
      const spot = this.freeSpot(r, 32 * this.u, []);
      const a = rand(0, Math.PI * 2);
      this.hazards.push({ x: spot.x, y: spot.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, warm: 1.1, spin: rand(0, 6) });
    }
  }

  /** A random point inside the arena, away from the player and from the given points. */
  private freeSpot(r: number, fromPlayer: number, others: { x: number; y: number; r: number }[], gap = 0) {
    const b = this.bounds(r + 8);
    let best = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
    let bestScore = -Infinity;
    for (let i = 0; i < 40; i++) {
      const x = rand(b.x0, Math.max(b.x0, b.x1));
      const y = rand(b.y0, Math.max(b.y0, b.y1));
      let score = Math.min(dist(x, y, this.px, this.py) - fromPlayer, 0) * 2;
      for (const o of others) score += Math.min(dist(x, y, o.x, o.y) - (o.r + r + gap), 0);
      if (score === 0) return { x, y };
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
    return best;
  }

  private newChain() {
    const len = this.chainLength();
    const r = this.nodeRadius();
    this.nodes = [];
    for (let n = 1; n <= len; n++) {
      const spot = this.freeSpot(r, 16 * this.u, this.nodes, 6 * this.u);
      this.nodes.push({ x: spot.x, y: spot.y, r, n, popped: false, wobble: 0 });
    }
    this.chainNext = 1;
    this.timeLeft = this.level.taskSeconds;
    this.lastTick = Math.ceil(this.timeLeft);
    this.chainGap = 0;
  }

  private spawnCoins() {
    if (this.coinBudget <= 0 || this.coins.length >= 3 || this.coinCooldown > 0) return;
    const size = Math.min(this.coinBudget, 3 + Math.floor(rand(0, 3)));
    const r = this.coinRadius();
    const step = r * 3.2;
    const span = step * (size - 1);
    const start = this.freeSpot(span / 2 + r, 24 * this.u, this.nodes);
    const a = rand(0, Math.PI);
    for (let i = 0; i < size; i++) {
      const off = i * step - span / 2;
      const b = this.bounds(r + 4);
      const x = Math.min(b.x1, Math.max(b.x0, start.x + Math.cos(a) * off));
      const y = Math.min(b.y1, Math.max(b.y0, start.y + Math.sin(a) * off));
      this.coins.push({ x, y, r, life: COIN_LIFE + i * 0.15, spin: i * 0.7 });
    }
    this.coinBudget -= size;
    this.coinCooldown = 1.4;
  }

  private burst(x: number, y: number, color: string, count: number, speed: number) {
    const n = this.reducedMotion ? Math.ceil(count / 3) : count;
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(0.3, 1) * speed * this.u;
      const life = rand(0.35, 0.8);
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, color, size: rand(1.5, 3.5) });
    }
  }

  private ring(x: number, y: number, color: string, r: number, grow: number, life: number) {
    this.rings.push({ x, y, r, grow, life, max: life, color });
  }

  private float(x: number, y: number, text: string, color: string) {
    this.floaters.push({ x, y, text, life: 0.9, color });
  }

  private multiplier() {
    return 1 + Math.min(4, Math.floor(this.combo / 3));
  }

  private collectCoin(c: Coin) {
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 0;
    this.comboTimer = 1.8;
    const m = this.multiplier();
    const points = 10 * m;
    this.score += points;
    this.coinCount++;
    sfx.coin(Math.min(this.combo, 10));
    this.burst(c.x, c.y, "#ffd23f", 10, 40);
    this.ring(c.x, c.y, "#ffd23f", c.r, 60 * this.u, 0.35);
    this.float(c.x, c.y - c.r * 1.5, m > 1 ? `+${points} x${m}` : `+${points}`, "#ffe58a");
    this.hooks.onCoin();
  }

  private popNode(node: Node) {
    node.popped = true;
    this.score += 20;
    sfx.node(node.n - 1);
    this.burst(node.x, node.y, this.hue(70, 75), 16, 55);
    this.ring(node.x, node.y, this.hue(80, 70), node.r, 90 * this.u, 0.45);
    this.chainNext++;
    if (this.chainNext > this.nodes.length) this.completeTask();
  }

  private completeTask() {
    const bonus = 100 + Math.ceil(this.timeLeft) * 10;
    this.score += bonus;
    this.taskCount++;
    this.flash = this.reducedMotion ? 0.15 : 0.35;
    sfx.task();
    this.float(this.px, this.py - 40, `Chain done +${bonus}`, "#ffffff");
    this.hooks.onTask();
    if (this.taskCount >= this.level.tasks) {
      this.finish("won");
      return;
    }
    this.hooks.onAnnounce(`Chain ${this.taskCount} of ${this.level.tasks} done. Next chain has ${this.chainLength()} bubbles.`);
    this.nodes = [];
    this.chainGap = 0.7;
    this.syncHazards();
  }

  private loseLife(reason: "hit" | "time") {
    this.lives--;
    this.combo = 0;
    this.comboTimer = 0;
    this.invuln = 1.6;
    this.shake = this.reducedMotion ? 0 : 0.35;
    if (reason === "hit") {
      sfx.hit();
      this.burst(this.px, this.py, "#ff4f7b", 24, 70);
    } else {
      sfx.timeout();
    }
    this.float(this.px, this.py - 34, reason === "hit" ? "Zapped" : "Out of time", "#ff8fa8");
    if (this.lives <= 0) {
      this.finish("lost");
      return;
    }
    this.hooks.onAnnounce(`${reason === "hit" ? "Zapped by static" : "Time ran out"}. ${this.lives} ${this.lives === 1 ? "life" : "lives"} left.`);
  }

  private finish(outcome: Outcome) {
    this.over = true;
    this.running = false;
    cancelAnimationFrame(this.raf);
    if (outcome === "won") sfx.win();
    if (outcome === "lost") sfx.lose();
    this.draw();
    this.hooks.onEnd({ ...this.hud(), outcome });
  }

  private hud(): HudState {
    return {
      score: this.score,
      coins: this.coinCount,
      tasks: this.taskCount,
      tasksTotal: this.level.tasks,
      lives: Math.max(0, this.lives),
      livesMax: this.level.lives,
      timeLeft: Math.max(0, this.timeLeft),
      taskSeconds: this.level.taskSeconds,
      chainNext: this.chainNext,
      chainLength: this.nodes.length || this.chainLength(),
      multiplier: this.multiplier(),
    };
  }

  private emitHud() {
    this.hooks.onHud(this.hud());
  }

  private hue(l: number, c: number, alpha = 1) {
    return `oklch(${l}% ${c / 1000} ${this.level.hue} / ${alpha})`;
  }

  // ---- loop ----

  private frame = (now: number) => {
    if (!this.running) return;
    const dt = Math.min(0.033, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused) this.update(dt);
    if (!this.running) return;
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  private update(dt: number) {
    const u = this.u;
    this.elapsed += dt;

    // Player movement: keys first, otherwise glide toward the pointer.
    let vx = 0;
    let vy = 0;
    for (const k of this.keys) {
      vx += KEY_DIRS[k][0];
      vy += KEY_DIRS[k][1];
    }
    const max = PLAYER_SPEED * u;
    if (vx || vy) {
      const m = Math.hypot(vx, vy);
      this.px += (vx / m) * max * dt;
      this.py += (vy / m) * max * dt;
    } else if (this.target) {
      const dx = this.target.x - this.px;
      const dy = this.target.y - this.py;
      const d = Math.hypot(dx, dy);
      if (d > 0.5) {
        const step = Math.min(d, Math.min(max, d * 10) * dt);
        this.px += (dx / d) * step;
        this.py += (dy / d) * step;
      }
    }
    const pr = Math.max(12, 3.2 * u);
    const b = this.bounds(pr);
    this.px = Math.min(b.x1, Math.max(b.x0, this.px));
    this.py = Math.min(b.y1, Math.max(b.y0, this.py));
    this.trail.push({ x: this.px, y: this.py });
    if (this.trail.length > 14) this.trail.shift();

    this.invuln = Math.max(0, this.invuln - dt);
    this.shake = Math.max(0, this.shake - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.wrongCooldown = Math.max(0, this.wrongCooldown - dt);
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (this.comboTimer === 0) this.combo = 0;

    // Chain and its clock.
    if (this.chainGap > 0) {
      this.chainGap -= dt;
      if (this.chainGap <= 0) this.newChain();
    } else {
      this.timeLeft -= dt;
      const sec = Math.ceil(this.timeLeft);
      if (sec < this.lastTick) {
        this.lastTick = sec;
        if (sec <= 3 && sec > 0) sfx.tick();
      }
      if (this.timeLeft <= 0) {
        this.loseLife("time");
        if (this.over) return;
        this.newChain();
      }
      for (const node of this.nodes) {
        node.wobble = Math.max(0, node.wobble - dt);
        if (node.popped || dist(node.x, node.y, this.px, this.py) > node.r + pr) continue;
        if (node.n === this.chainNext) {
          this.popNode(node);
          if (this.over) return;
          break;
        } else if (this.wrongCooldown === 0) {
          node.wobble = 0.3;
          this.wrongCooldown = 0.5;
          sfx.wrong();
        }
      }
    }

    // Coins.
    this.coinCooldown -= dt;
    this.spawnCoins();
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.life -= dt;
      c.spin += dt * 5;
      if (dist(c.x, c.y, this.px, this.py) < c.r + pr) {
        this.coins.splice(i, 1);
        this.collectCoin(c);
      } else if (c.life <= 0) {
        this.coins.splice(i, 1);
      }
    }

    // Static hazards.
    const hb = this.bounds(0);
    for (const hz of this.hazards) {
      hz.spin += dt * 3;
      if (hz.warm > 0) {
        hz.warm -= dt;
        continue;
      }
      hz.x += hz.vx * dt;
      hz.y += hz.vy * dt;
      if (hz.x < hb.x0 + hz.r) { hz.x = hb.x0 + hz.r; hz.vx = Math.abs(hz.vx); }
      if (hz.x > hb.x1 - hz.r) { hz.x = hb.x1 - hz.r; hz.vx = -Math.abs(hz.vx); }
      if (hz.y < hb.y0 + hz.r) { hz.y = hb.y0 + hz.r; hz.vy = Math.abs(hz.vy); }
      if (hz.y > hb.y1 - hz.r) { hz.y = hb.y1 - hz.r; hz.vy = -Math.abs(hz.vy); }
      if (this.invuln === 0 && dist(hz.x, hz.y, this.px, this.py) < hz.r * 0.8 + pr * 0.8) {
        this.loseLife("hit");
        if (this.over) return;
      }
    }

    // Effects.
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      r.r += r.grow * dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      f.y -= 30 * dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.emitHud();
    }
  }

  // ---- drawing ----

  private buildLayers() {
    const { w, h, u } = this;
    const scale = Math.min(this.dpr, 1.5);
    const bg = document.createElement("canvas");
    const bw = w + BG_BLEED * 2;
    const bh = h + BG_BLEED * 2;
    bg.width = Math.round(bw * scale);
    bg.height = Math.round(bh * scale);
    const b = bg.getContext("2d")!;
    b.scale(scale, scale);
    b.fillStyle = "#0d0b1e";
    b.fillRect(0, 0, bw, bh);
    const blobs: [number, number, number][] = [
      [0.25, 0.35, this.level.hue],
      [0.75, 0.7, (this.level.hue + 140) % 360],
    ];
    for (const [bx, by, hue] of blobs) {
      const g = b.createRadialGradient(bx * bw, by * bh, 0, bx * bw, by * bh, Math.max(bw, bh) * 0.55);
      g.addColorStop(0, `oklch(40% 0.12 ${hue} / 0.45)`);
      g.addColorStop(1, `oklch(20% 0.05 ${hue} / 0)`);
      b.fillStyle = g;
      b.fillRect(0, 0, bw, bh);
    }
    const dots = document.createElement("canvas");
    dots.width = Math.round(w * this.dpr);
    dots.height = Math.round(h * this.dpr);
    const d = dots.getContext("2d")!;
    d.scale(this.dpr, this.dpr);
    d.fillStyle = "rgba(255,255,255,0.16)";
    const gap = Math.max(22, 7 * u);
    for (let x = gap / 2; x < w; x += gap) for (let y = TOP_BAND + gap / 2; y < h; y += gap) d.fillRect(x - 1, y - 1, 2, 2);
    this.bgLayer = bg;
    this.dotLayer = dots;
  }

  private draw() {
    const { ctx, w, h, u } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const t = this.elapsed;

    // Background light, pre-rendered once per size and drifted slowly.
    if (!this.bgLayer || !this.dotLayer) this.buildLayers();
    const drift = this.reducedMotion ? 0 : t * 0.3;
    ctx.drawImage(this.bgLayer!, -BG_BLEED + Math.sin(drift) * BG_BLEED, -BG_BLEED + Math.cos(drift * 0.8) * BG_BLEED, w + BG_BLEED * 2, h + BG_BLEED * 2);

    ctx.save();
    if (this.shake > 0) ctx.translate(rand(-1, 1) * this.shake * 14, rand(-1, 1) * this.shake * 14);

    // Dot grid that brightens with the combo.
    ctx.globalAlpha = Math.min(1, 0.4 + Math.min(this.combo, 8) * 0.075);
    ctx.drawImage(this.dotLayer!, 0, 0, w, h);
    ctx.globalAlpha = 1;

    // Chain bubbles and the line that hints the order.
    const live = this.nodes.filter((n) => !n.popped);
    if (live.length > 1) {
      ctx.strokeStyle = this.hue(80, 60, 0.18);
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      live.forEach((n, i) => (i ? ctx.lineTo(n.x, n.y) : ctx.moveTo(n.x, n.y)));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const node of live) {
      const isNext = node.n === this.chainNext;
      const wob = node.wobble > 0 ? Math.sin(node.wobble * 60) * 4 : 0;
      const pulse = isNext && !this.reducedMotion ? Math.sin(t * 8) * 0.08 : 0;
      const r = node.r * (1 + pulse);
      ctx.beginPath();
      ctx.arc(node.x + wob, node.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isNext ? this.hue(72, 160) : this.hue(38, 90, 0.85);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = isNext ? "#ffffff" : this.hue(70, 90, 0.8);
      ctx.stroke();
      if (isNext) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, r + 7 + (this.reducedMotion ? 0 : (t * 20) % 10), 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.fillStyle = isNext ? "#120f24" : "#ffffff";
      ctx.font = `700 ${Math.round(r * 0.95)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(node.n), node.x + wob, node.y + 1);
    }

    // Coins: spinning gold diamonds that blink before they fade.
    for (const c of this.coins) {
      if (c.life < 1.5 && Math.floor(c.life * 8) % 2 === 0) continue;
      const sx = Math.abs(Math.cos(c.spin)) * 0.75 + 0.25;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.beginPath();
      ctx.arc(0, 0, c.r * 1.9, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,210,63,0.14)";
      ctx.fill();
      ctx.scale(sx, 1);
      ctx.beginPath();
      ctx.moveTo(0, -c.r * 1.2);
      ctx.lineTo(c.r, 0);
      ctx.lineTo(0, c.r * 1.2);
      ctx.lineTo(-c.r, 0);
      ctx.closePath();
      ctx.fillStyle = "#ffd23f";
      ctx.fill();
      ctx.strokeStyle = "#fff4c2";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Static hazards: spiky rotating stars; a dashed ghost while they warm up.
    for (const hz of this.hazards) {
      ctx.save();
      ctx.translate(hz.x, hz.y);
      ctx.rotate(this.reducedMotion ? 0 : hz.spin);
      ctx.beginPath();
      const spikes = 7;
      for (let i = 0; i <= spikes * 2; i++) {
        const a = (i / (spikes * 2)) * Math.PI * 2;
        const rr = i % 2 === 0 ? hz.r * 1.15 : hz.r * 0.6;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      if (hz.warm > 0) {
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(255,79,123,0.8)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = "#ff4f7b";
        ctx.fill();
        ctx.strokeStyle = "#ffc2d1";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Player spark with a fading trail.
    const pr = Math.max(12, 3.2 * u);
    this.trail.forEach((p, i) => {
      const k = (i + 1) / this.trail.length;
      ctx.beginPath();
      ctx.arc(p.x, p.y, pr * k * 0.8, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(124,243,255,${k * 0.22})`;
      ctx.fill();
    });
    const blink = this.invuln > 0 && Math.floor(this.invuln * 10) % 2 === 0;
    if (!blink) {
      ctx.beginPath();
      ctx.arc(this.px, this.py, pr * 1.8, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(124,243,255,0.16)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(this.px, this.py, pr, 0, Math.PI * 2);
      ctx.fillStyle = "#7cf3ff";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(this.px - pr * 0.3, this.py - pr * 0.3, pr * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    }

    // Effects on top.
    for (const r of this.rings) {
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = r.life / r.max;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    for (const p of this.particles) {
      ctx.globalAlpha = p.life / p.max;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 16px system-ui, sans-serif";
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.min(1, f.life * 2);
      ctx.fillStyle = f.color;
      // Kept whole inside the canvas and below the top bar, wherever the spark is.
      const half = ctx.measureText(f.text).width / 2 + 8;
      ctx.fillText(f.text, Math.min(w - half, Math.max(half, f.x)), Math.max(TOP_BAND + 12, f.y));
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    if (this.flash > 0) {
      ctx.fillStyle = this.hue(85, 80, this.flash * 0.6);
      ctx.fillRect(0, 0, w, h);
    }
  }
}
