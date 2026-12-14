import { CosmicAudio } from '../audio/soundEngine';
import { PlayerSettings } from '../sdk/sdkManager';
import { CosmicRenderer } from './renderer';
import {
  ARENA_HALF_H,
  ARENA_HALF_W,
  BlackHole,
  CelestialFood,
  FloatingCallout,
  FoodKind,
  HudState,
  Particle,
  RunSummary,
  SolarFlare,
  SpaceMine,
  Vec2,
  WormEntity,
  WormPalette,
} from './types';

const PLAYER_PALETTE: WormPalette = {
  id: 'player',
  name: 'Starwyrm',
  head: '#38bdf8',
  bodyA: '#0ea5e9',
  bodyB: '#22d3ee',
  glow: 'rgba(56, 189, 248, 0.85)',
  eye: '#0f172a',
};

const RIVAL_PALETTES: WormPalette[] = [
  {
    id: 'crimson',
    name: 'Vipera',
    head: '#fb7185',
    bodyA: '#e11d48',
    bodyB: '#f43f5e',
    glow: 'rgba(244, 63, 94, 0.78)',
    eye: '#1f0713',
  },
  {
    id: 'amber',
    name: 'Solarix',
    head: '#fbbf24',
    bodyA: '#d97706',
    bodyB: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.78)',
    eye: '#1c1917',
  },
  {
    id: 'violet',
    name: 'Nebulor',
    head: '#c084fc',
    bodyA: '#9333ea',
    bodyB: '#a855f7',
    glow: 'rgba(168, 85, 247, 0.78)',
    eye: '#1e1b4b',
  },
  {
    id: 'emerald',
    name: 'Quasar',
    head: '#34d399',
    bodyA: '#059669',
    bodyB: '#10b981',
    glow: 'rgba(16, 185, 129, 0.78)',
    eye: '#022c22',
  },
  {
    id: 'magenta',
    name: 'Pulsar',
    head: '#f472b6',
    bodyA: '#db2777',
    bodyB: '#ec4899',
    glow: 'rgba(236, 72, 153, 0.78)',
    eye: '#2e0820',
  },
];

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function moveAngleToward(current: number, target: number, maxStep: number): number {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return wrapAngle(current + Math.sign(diff) * maxStep);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class StarwyrmEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new CosmicRenderer();
  public audio = new CosmicAudio();

  private settings: PlayerSettings;
  private onHud: (state: HudState) => void;
  private onRunEnd: (summary: RunSummary) => void;
  private onFirstFrame: () => void;
  private onTogglePause: () => void;

  private phase: HudState['phase'] = 'TITLE';
  private bestScore = 0;
  private playerPalette: WormPalette = PLAYER_PALETTE;
  private skinUpgradeLevel = 1;
  private runGoldEarned = 0;
  private revivedThisRun = false;

  private worms: WormEntity[] = [];
  private player: WormEntity | null = null;
  private foods: CelestialFood[] = [];
  private mines: SpaceMine[] = [];
  private flares: SolarFlare[] = [];
  private blackHoles: BlackHole[] = [];
  private particles: Particle[] = [];
  private callouts: FloatingCallout[] = [];

  private nextId = 1;
  private time = 0;
  private runTime = 0;
  private hitStopTimer = 0;
  private shakeMag = 0;
  private camX = 0;
  private camY = 0;
  private zoom = 1;

  // Run telemetry
  private bountiesCollected = 0;
  private crownHoldSec = 0;
  private hazardsSurvived = 0;
  private nearMisses = 0;
  private comboCount = 0;
  private comboTimer = 0;
  private nextLengthMilestoneIdx = 0;
  private readonly lengthMilestones = [22, 35, 55, 80, 115, 160];

  // Timers
  private flareCooldown = 11;
  private blackHoleCooldown = 16;
  private cometCooldown = 4.5;
  private rivalSpawnCooldown = 2.0;
  private bannerText = '';
  private bannerColor = '#38bdf8';
  private bannerTimer = 0;
  private lastCrownHolderId = -1;
  private lastAnnouncedAiLevel = 1;
  private lastSummary: RunSummary | null = null;

  // Inputs
  private keysDown = new Set<string>();
  private mouseActive = false;
  private mouseDown = false;
  private mouseScreenX = 0;
  private mouseScreenY = 0;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchBoostHeld = false;
  private prevGamepadPause = false;

  private lastFrameTs = 0;
  private firstFrameFired = false;
  private hudEmitAccum = 0;

  constructor(
    canvas: HTMLCanvasElement,
    settings: PlayerSettings,
    callbacks: {
      onHud: (state: HudState) => void;
      onRunEnd: (summary: RunSummary) => void;
      onFirstFrame: () => void;
      onTogglePause: () => void;
    }
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D Canvas context unavailable');
    this.ctx = ctx;
    this.settings = settings;
    this.onHud = callbacks.onHud;
    this.onRunEnd = callbacks.onRunEnd;
    this.onFirstFrame = callbacks.onFirstFrame;
    this.onTogglePause = callbacks.onTogglePause;

    this.audio.setVolumes(settings.bgmVolume, settings.sfxVolume);
    this.bindInputs();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);

    this.seedTitleDemo();
    this.lastFrameTs = performance.now();
    requestAnimationFrame(this.loop);
  }

  public setBestScore(best: number): void {
    this.bestScore = best;
  }

  public setPlayerSkin(palette: WormPalette, upgradeLevel: number): void {
    this.playerPalette = palette;
    this.skinUpgradeLevel = Math.max(1, Math.min(5, upgradeLevel));
    if (this.player) {
      this.player.palette = palette;
      this.player.maxBoostEnergy = 100 + (this.skinUpgradeLevel - 1) * 10;
    }
  }

  public reviveKeepScore(): void {
    if (!this.player || this.phase !== 'GAMEOVER' || this.revivedThisRun) return;
    this.revivedThisRun = true;
    this.audio.unlock();
    this.audio.setPaused(false);

    // Respawn player safely inside arena with 100% of Score, Length, Mass & Stats preserved!
    const safeX = clamp(this.player.x, -ARENA_HALF_W + 320, ARENA_HALF_W - 320);
    const safeY = clamp(this.player.y, -ARENA_HALF_H + 260, ARENA_HALF_H - 260);
    this.player.x = safeX;
    this.player.y = safeY;
    this.player.angle = Math.atan2(-safeY, -safeX);
    this.player.targetAngle = this.player.angle;
    this.player.alive = true;
    this.player.invulnTimer = 3.5;
    this.player.boostEnergy = this.player.maxBoostEnergy;
    this.player.boostExhausted = false;
    this.player.boosting = false;

    const spacing = this.player.radius * 0.64;
    const segs: Vec2[] = [];
    const trail: Vec2[] = [];
    for (let i = 0; i < this.player.length; i++) {
      const px = safeX - Math.cos(this.player.angle) * spacing * i;
      const py = safeY - Math.sin(this.player.angle) * spacing * i;
      segs.push({ x: px, y: py });
      trail.push({ x: px, y: py });
    }
    this.player.segments = segs;
    this.player.trailHistory = trail;

    // Clear immediate lethal beams so revive is always 100% fair
    this.flares = this.flares.filter((f) => f.phase !== 'ACTIVE');
    this.phase = 'PLAYING';
    this.lastFrameTs = performance.now();
    this.audio.playCrownSteal();
    this.spawnBurst(safeX, safeY, '#fde047', 26, 280, true);
    this.showBanner('🛡️ REVIVED! SCORE PRESERVED + 3.5s SHIELD!', '#4ade80', 3.0);
    this.emitHud();
  }

  public applySettings(next: PlayerSettings): void {
    this.settings = next;
    this.audio.setVolumes(next.bgmVolume, next.sfxVolume);
  }

  public getPhase(): HudState['phase'] {
    return this.phase;
  }

  public setTouchMove(nx: number, ny: number): void {
    this.touchMoveX = nx;
    this.touchMoveY = ny;
    if (Math.hypot(nx, ny) > 0.1) this.mouseActive = false;
  }

  public setTouchBoost(held: boolean): void {
    this.touchBoostHeld = held;
  }

  public startRun(): void {
    this.audio.unlock();
    this.audio.startBGM();
    this.audio.setPaused(false);
    this.resetWorld(true);
    this.phase = 'PLAYING';
    this.showBanner('SECTOR 1 • CONSUME & GROW!', '#38bdf8', 2.4);
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (paused && this.phase === 'PLAYING') {
      this.phase = 'PAUSED';
      this.audio.setPaused(true);
      this.emitHud();
    } else if (!paused && this.phase === 'PAUSED') {
      this.phase = 'PLAYING';
      this.audio.setPaused(false);
      this.lastFrameTs = performance.now();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.phase = 'TITLE';
    this.audio.setPaused(false);
    this.seedTitleDemo();
    this.emitHud();
  }

  private handleResize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        return;
      }
      this.keysDown.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === this.settings.keyBindings.pause || e.code === 'KeyP') {
        if (this.phase === 'PLAYING' || this.phase === 'PAUSED') {
          this.onTogglePause();
        }
      }
      if (
        e.code === this.settings.keyBindings.up ||
        e.code === this.settings.keyBindings.down ||
        e.code === this.settings.keyBindings.left ||
        e.code === this.settings.keyBindings.right ||
        e.code.startsWith('Arrow')
      ) {
        this.mouseActive = false;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.mouseScreenX = e.clientX;
      this.mouseScreenY = e.clientY;
      if (this.settings.controlScheme !== 'KEYBOARD') {
        this.mouseActive = true;
      }
    });

    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, input, select, .modal-card, .title-card')) return;
      this.audio.unlock();
      if (e.button === 0) {
        this.mouseDown = true;
        if (this.settings.controlScheme !== 'KEYBOARD') {
          this.mouseActive = true;
          this.mouseScreenX = e.clientX;
          this.mouseScreenY = e.clientY;
        }
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse' && e.button === 0) {
        this.mouseDown = false;
      }
    });
  }

  private seedTitleDemo(): void {
    this.resetWorld(false);
    this.camX = 0;
    this.camY = 0;
  }

  private resetWorld(withPlayer: boolean): void {
    this.worms = [];
    this.foods = [];
    this.mines = [];
    this.flares = [];
    this.blackHoles = [];
    this.particles = [];
    this.callouts = [];

    this.runTime = 0;
    this.hitStopTimer = 0;
    this.shakeMag = 0;
    this.bountiesCollected = 0;
    this.crownHoldSec = 0;
    this.hazardsSurvived = 0;
    this.nearMisses = 0;
    this.runGoldEarned = 0;
    this.revivedThisRun = false;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.nextLengthMilestoneIdx = 0;
    this.flareCooldown = 9.5;
    this.blackHoleCooldown = 14.5;
    this.cometCooldown = 3.5;
    this.rivalSpawnCooldown = 1.5;
    this.lastCrownHolderId = -1;
    this.lastAnnouncedAiLevel = 1;
    this.lastSummary = null;

    if (withPlayer) {
      this.player = this.spawnWorm(true, this.playerPalette.name, this.playerPalette, 0, 120, 26, -Math.PI / 2);
      this.player.maxBoostEnergy = 100 + (this.skinUpgradeLevel - 1) * 10;
      this.player.boostEnergy = this.player.maxBoostEnergy;
      this.player.invulnTimer = 2.2;
      this.camX = this.player.x;
      this.camY = this.player.y;
    } else {
      this.player = null;
    }

    // Spawn balanced starting rivals (some smaller to bite immediately, some larger threats!)
    const startMasses = [14, 18, 22, 34, 48, 66];
    for (let i = 0; i < startMasses.length; i++) {
      this.spawnRivalWorm(startMasses[i]);
    }

    // Populate rich cosmic food lanes (rare gold-bearing celestials kept scarce!)
    for (let i = 0; i < 110; i++) this.spawnFood('MOTE');
    for (let i = 0; i < 16; i++) this.spawnFood('ASTEROID');
    for (let i = 0; i < 4; i++) this.spawnFood('MOON');
    for (let i = 0; i < 2; i++) this.spawnFood('NEBULA_CORE');
  }

  private computeLength(mass: number): number {
    return Math.min(180, Math.max(8, Math.floor(8 + Math.pow(mass, 0.66) * 1.45)));
  }

  private computeRadius(mass: number): number {
    return Math.min(34, 11.5 + Math.pow(mass, 0.36) * 2.15);
  }

  private spawnWorm(
    isPlayer: boolean,
    name: string,
    palette: WormPalette,
    x: number,
    y: number,
    mass: number,
    angle: number
  ): WormEntity {
    const length = this.computeLength(mass);
    const radius = this.computeRadius(mass);
    const spacing = radius * 0.64;
    const segments: Vec2[] = [];
    const trailHistory: Vec2[] = [];
    for (let i = 0; i < length; i++) {
      const px = x - Math.cos(angle) * spacing * i;
      const py = y - Math.sin(angle) * spacing * i;
      segments.push({ x: px, y: py });
      trailHistory.push({ x: px, y: py });
    }
    const worm: WormEntity = {
      id: this.nextId++,
      name,
      isPlayer,
      alive: true,
      palette,
      x,
      y,
      angle,
      targetAngle: angle,
      speed: 230,
      baseSpeed: 230,
      boosting: false,
      boostEnergy: 100,
      maxBoostEnergy: 100,
      boostExhausted: false,
      mass,
      score: Math.round(mass * 8),
      length,
      radius,
      segments,
      trailHistory,
      biteAnimTimer: 0,
      invulnTimer: isPlayer ? 2.2 : 1.0,
      hasCrown: false,
      crownPulse: 0,
      aiState: 'FORAGE',
      aiTier: this.getAiLevel(),
      aiDecisionTimer: 0.2 + Math.random() * 0.6,
      aiWanderAngle: angle,
      aiTrapPhase: 0,
      aiCoilDir: Math.random() < 0.5 ? 1 : -1,
    };
    this.worms.push(worm);
    return worm;
  }

  private spawnRivalWorm(forcedMass?: number): void {
    const pal = RIVAL_PALETTES[Math.floor(Math.random() * RIVAL_PALETTES.length)];
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 20; tries++) {
      x = (Math.random() - 0.5) * (ARENA_HALF_W * 1.75);
      y = (Math.random() - 0.5) * (ARENA_HALF_H * 1.75);
      if (!this.player || Math.hypot(x - this.player.x, y - this.player.y) > 420) break;
    }
    const playerMass = this.player?.mass ?? 30;
    const threat = this.getThreatLevel();
    const mass =
      forcedMass ??
      clamp(
        playerMass * (0.45 + Math.random() * (0.95 + threat * 0.12)),
        12,
        140 + threat * 30
      );
    this.spawnWorm(false, pal.name, pal, x, y, mass, Math.random() * Math.PI * 2);
  }

  private spawnFood(kind: FoodKind, fx?: number, fy?: number): void {
    let x = fx ?? (Math.random() - 0.5) * (ARENA_HALF_W * 1.88);
    let y = fy ?? (Math.random() - 0.5) * (ARENA_HALF_H * 1.88);
    let vx = 0;
    let vy = 0;
    let radius = 7;
    let massValue = 1.3;
    let scoreValue = 12;
    let boostRefill = 5;
    let color = '#38bdf8';
    let glowColor = 'rgba(56, 189, 248, 0.25)';

    if (kind === 'MOTE') {
      const cols = [
        ['#38bdf8', 'rgba(56,189,248,0.24)'],
        ['#a7f3d0', 'rgba(52,211,153,0.24)'],
        ['#f5d0fe', 'rgba(232,121,249,0.24)'],
        ['#fde68a', 'rgba(250,204,21,0.24)'],
      ];
      const pick = cols[Math.floor(Math.random() * cols.length)];
      color = pick[0];
      glowColor = pick[1];
      radius = 5.5 + Math.random() * 2.5;
      vx = (Math.random() - 0.5) * 14;
      vy = (Math.random() - 0.5) * 14;
    } else if (kind === 'COMET') {
      const fromLeft = Math.random() < 0.5;
      x = fx ?? (fromLeft ? -ARENA_HALF_W + 40 : ARENA_HALF_W - 40);
      y = fy ?? (Math.random() - 0.5) * (ARENA_HALF_H * 1.6);
      const ang = (fromLeft ? 0 : Math.PI) + (Math.random() - 0.5) * 0.55;
      vx = Math.cos(ang) * 210;
      vy = Math.sin(ang) * 210;
      radius = 10.5;
      massValue = 4.2;
      scoreValue = 65;
      boostRefill = 22;
      color = '#bae6fd';
      glowColor = 'rgba(56, 189, 248, 0.34)';
    } else if (kind === 'ASTEROID') {
      radius = 13 + Math.random() * 3;
      massValue = 3.5;
      scoreValue = 45;
      boostRefill = 14;
      color = '#fb923c';
      glowColor = 'rgba(251, 146, 60, 0.24)';
      vx = (Math.random() - 0.5) * 28;
      vy = (Math.random() - 0.5) * 28;
    } else if (kind === 'MOON') {
      // Risk-reward: moons often appear near middle ring
      const ang = Math.random() * Math.PI * 2;
      const dist = 160 + Math.random() * 440;
      x = fx ?? Math.cos(ang) * dist;
      y = fy ?? Math.sin(ang) * dist;
      radius = 17;
      massValue = 7.5;
      scoreValue = 110;
      boostRefill = 28;
      color = '#a78bfa';
      glowColor = 'rgba(167, 139, 250, 0.3)';
      vx = (Math.random() - 0.5) * 16;
      vy = (Math.random() - 0.5) * 16;
    } else if (kind === 'NEBULA_CORE') {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * 270;
      x = fx ?? Math.cos(ang) * dist;
      y = fy ?? Math.sin(ang) * dist;
      radius = 20;
      massValue = 11;
      scoreValue = 175;
      boostRefill = 45;
      color = '#facc15';
      glowColor = 'rgba(250, 204, 21, 0.36)';
    } else if (kind === 'BOUNTY_ORB') {
      radius = 10;
      massValue = 3.2;
      scoreValue = 55;
      boostRefill = 16;
      color = '#fde047';
      glowColor = 'rgba(253, 224, 71, 0.42)';
      const ang = Math.random() * Math.PI * 2;
      vx = Math.cos(ang) * (40 + Math.random() * 65);
      vy = Math.sin(ang) * (40 + Math.random() * 65);
    }

    this.foods.push({
      id: this.nextId++,
      kind,
      x,
      y,
      vx,
      vy,
      radius,
      massValue,
      scoreValue,
      boostRefill,
      color,
      glowColor,
      pulsePhase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 1.8,
      ttl: kind === 'BOUNTY_ORB' ? 18 : kind === 'COMET' ? 14 : undefined,
    });
  }

  private spawnSolarFlare(): void {
    const axis: 'H' | 'V' = Math.random() < 0.5 ? 'H' : 'V';
    let pos = 0;
    if (this.player && this.player.alive && Math.random() < 0.65) {
      // Aim near player lane with fair dodge room
      const base = axis === 'H' ? this.player.y : this.player.x;
      pos = base + (Math.random() - 0.5) * 260;
    } else {
      pos = (Math.random() - 0.5) * (axis === 'H' ? ARENA_HALF_H * 1.5 : ARENA_HALF_W * 1.5);
    }
    const maxLim = (axis === 'H' ? ARENA_HALF_H : ARENA_HALF_W) - 120;
    pos = clamp(pos, -maxLim, maxLim);

    this.flares.push({
      id: this.nextId++,
      axis,
      pos,
      width: 96 + this.getThreatLevel() * 8,
      phase: 'TELEGRAPH',
      timer: 2.0,
      maxTimer: 2.0,
      survivedCounted: false,
      nearMissAwarded: false,
    });
    if (this.phase === 'PLAYING') {
      this.audio.playWarning();
      this.showBanner('⚠ SOLAR FLARE INCOMING!', '#fb923c', 1.8);
    }
  }

  private spawnBlackHole(): void {
    let x = 0;
    let y = 0;
    for (let i = 0; i < 20; i++) {
      x = (Math.random() - 0.5) * (ARENA_HALF_W * 1.5);
      y = (Math.random() - 0.5) * (ARENA_HALF_H * 1.5);
      if (!this.player || Math.hypot(x - this.player.x, y - this.player.y) > 340) break;
    }
    this.blackHoles.push({
      id: this.nextId++,
      x,
      y,
      coreRadius: 34,
      pullRadius: 215,
      spin: 0,
      life: 14,
      maxLife: 14,
      armTimer: 1.8,
      nearMissCooldown: 0,
      survivedCounted: false,
    });
    if (this.phase === 'PLAYING') {
      this.audio.playWarning();
      this.showBanner('🌀 VOID VORTEX FORMING!', '#c084fc', 1.9);
    }
  }

  private getThreatLevel(): number {
    const scoreTier = this.player ? Math.floor(this.player.score / 900) : 0;
    const timeTier = Math.floor(this.runTime / 26);
    return Math.min(5, 1 + Math.max(scoreTier, timeTier));
  }

  private getAiLevel(): number {
    return this.getThreatLevel();
  }

  private getThreatLabel(level: number): string {
    const labels = ['SECTOR 1', 'COMET DRIFT', 'SOLAR STORM', 'VOID SURGE', 'SUPERNOVA'];
    return labels[Math.min(labels.length - 1, Math.max(0, level - 1))];
  }

  private showBanner(text: string, color: string, dur = 2.2): void {
    this.bannerText = text;
    this.bannerColor = color;
    this.bannerTimer = dur;
  }

  private addShake(amount: number): void {
    if (this.settings.reducedShake) return;
    this.shakeMag = Math.min(20, Math.max(this.shakeMag, amount));
  }

  private spawnBurst(x: number, y: number, color: string, count = 12, speed = 220, ring = false): void {
    if (ring) {
      this.particles.push({
        x,
        y,
        vx: 0,
        vy: 0,
        size: 36,
        color,
        alpha: 0.9,
        life: 0.34,
        maxLife: 0.34,
        drag: 1,
        ring: true,
      });
    }
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3 + Math.random() * 4.5,
        color,
        alpha: 1,
        life: 0.32 + Math.random() * 0.38,
        maxLife: 0.7,
        drag: 0.92,
      });
    }
  }

  private addCallout(x: number, y: number, text: string, color: string, scale = 1): void {
    this.callouts.push({
      x,
      y,
      vy: -56,
      text,
      color,
      scale,
      life: 1.05,
      maxLife: 1.05,
    });
  }

  // ==================== MAIN LOOP ====================
  private loop = (ts: number): void => {
    requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastFrameTs) / 1000));
    this.lastFrameTs = ts;

    this.pollGamepadPause();

    if (this.phase === 'PLAYING' || this.phase === 'TITLE') {
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
        this.updateParticlesAndCallouts(rawDt * 0.35);
      } else {
        this.stepSimulation(rawDt);
      }
    }

    const w = window.innerWidth;
    const h = window.innerHeight;
    const shakeX = this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag : 0;
    const shakeY = this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag : 0;
    this.shakeMag = Math.max(0, this.shakeMag - rawDt * 42);

    const crownHolder = this.worms.find((wm) => wm.alive && wm.hasCrown) || null;
    this.renderer.render(this.ctx, w, h, {
      camX: this.camX,
      camY: this.camY,
      zoom: this.zoom,
      shakeX,
      shakeY,
      time: this.time,
      worms: this.worms,
      foods: this.foods,
      mines: this.mines,
      flares: this.flares,
      blackHoles: this.blackHoles,
      particles: this.particles,
      callouts: this.callouts,
      player: this.player,
      crownHolder,
    });

    if (!this.firstFrameFired) {
      this.firstFrameFired = true;
      this.onFirstFrame();
    }

    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.06) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  };

  private pollGamepadPause(): void {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads[0];
    if (!pad) return;
    const pausePressed = Boolean(pad.buttons[9]?.pressed);
    if (pausePressed && !this.prevGamepadPause) {
      if (this.phase === 'PLAYING' || this.phase === 'PAUSED') {
        this.onTogglePause();
      }
    }
    this.prevGamepadPause = pausePressed;
  }

  private readPlayerInput(): { steerAngle: number | null; boostHeld: boolean } {
    const kb = this.settings.keyBindings;
    let dx = 0;
    let dy = 0;

    if (this.keysDown.has(kb.up) || this.keysDown.has('ArrowUp')) dy -= 1;
    if (this.keysDown.has(kb.down) || this.keysDown.has('ArrowDown')) dy += 1;
    if (this.keysDown.has(kb.left) || this.keysDown.has('ArrowLeft')) dx -= 1;
    if (this.keysDown.has(kb.right) || this.keysDown.has('ArrowRight')) dx += 1;

    let boostHeld =
      this.keysDown.has(kb.boost) ||
      this.keysDown.has('ShiftLeft') ||
      this.keysDown.has('ShiftRight') ||
      this.touchBoostHeld;

    // Touch joystick
    if (Math.hypot(this.touchMoveX, this.touchMoveY) > 0.12) {
      dx = this.touchMoveX;
      dy = this.touchMoveY;
    }

    // Gamepad Left Stick + A / RT Boost
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads[0];
    if (pad) {
      const gx = pad.axes[0] || 0;
      const gy = pad.axes[1] || 0;
      if (Math.hypot(gx, gy) > 0.18) {
        dx = gx;
        dy = gy;
        this.mouseActive = false;
      }
      if (pad.buttons[0]?.pressed || pad.buttons[7]?.pressed) {
        boostHeld = true;
      }
    }

    if (Math.hypot(dx, dy) > 0.08) {
      return { steerAngle: Math.atan2(dy, dx), boostHeld };
    }

    if (
      this.settings.controlScheme !== 'KEYBOARD' &&
      (this.mouseActive || this.settings.controlScheme === 'MOUSE')
    ) {
      const cx = window.innerWidth * 0.5;
      const cy = window.innerHeight * 0.5;
      const mx = this.mouseScreenX - cx;
      const my = this.mouseScreenY - cy;
      if (Math.hypot(mx, my) > 14) {
        return { steerAngle: Math.atan2(my, mx), boostHeld: boostHeld || this.mouseDown };
      }
    }

    return { steerAngle: null, boostHeld: boostHeld || this.mouseDown };
  }

  private stepSimulation(dt: number): void {
    this.time += dt;
    if (this.phase === 'PLAYING') {
      this.runTime += dt;
      if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.comboCount = 0;
      }
    }

    const threat = this.getThreatLevel();
    this.audio.setIntensity((threat - 1) / 4);
    if (this.phase === 'PLAYING' && threat > this.lastAnnouncedAiLevel) {
      this.lastAnnouncedAiLevel = threat;
      const aiNotices = [
        '',
        '',
        '🧠 AI LV.2 • EVASIVE DODGERS!',
        '🧠 AI LV.3 • PREDICTIVE HUNTERS!',
        '🧠 AI LV.4 • CUTOFF & COIL TRAPS!',
        '🧠 AI LV.5 • APEX TACTICIANS!',
      ];
      if (aiNotices[threat]) {
        this.audio.playMilestone();
        this.showBanner(aiNotices[threat], '#f472b6', 2.8);
      }
    }

    // 1. Update player input
    if (this.player && this.player.alive && this.phase === 'PLAYING') {
      const inp = this.readPlayerInput();
      if (inp.steerAngle !== null) {
        this.player.targetAngle = inp.steerAngle;
      }
      const wasBoosting = this.player.boosting;
      this.applyBoostLogic(this.player, inp.boostHeld, dt);
      if (this.player.boosting && !wasBoosting) {
        this.audio.playBoostStart();
      }
    }

    // 2. Update AI worms
    for (const w of this.worms) {
      if (!w.alive || w.isPlayer) continue;
      this.updateRivalAI(w, dt);
    }

    // 3. Move all worms & apply black hole gravity
    for (const w of this.worms) {
      if (!w.alive) continue;
      this.updateWormKinematics(w, dt);
    }

    // 4. Update celestial food & consumption
    this.updateFoods(dt);

    // 5. Update hazards (mines, solar flares, black holes)
    this.updateHazards(dt, threat);

    // 6. Worm-vs-worm biting & collision
    this.resolveWormCombat();

    // 7. Bounty Crown assignment & tracking
    this.updateBountyCrown(dt);

    // 8. Respawn ecosystem
    this.maintainEcosystem(dt, threat);

    // 9. Particles & callouts
    this.updateParticlesAndCallouts(dt);

    // 10. Camera follow & dynamic scale-out zoom
    if (this.player && this.player.alive) {
      const leadDist = this.player.boosting ? 75 : 42;
      const targetX = this.player.x + Math.cos(this.player.angle) * leadDist;
      const targetY = this.player.y + Math.sin(this.player.angle) * leadDist;
      this.camX += (targetX - this.camX) * Math.min(1, dt * 6.5);
      this.camY += (targetY - this.camY) * Math.min(1, dt * 6.5);

      const minDim = Math.min(window.innerWidth, window.innerHeight);
      const baseViewportScale = clamp(minDim / 740, 0.56, 1.15);
      const sizeZoom = clamp(1.04 - (this.player.radius - 14) * 0.015, 0.68, 1.04);
      const targetZoom = baseViewportScale * sizeZoom;
      this.zoom += (targetZoom - this.zoom) * Math.min(1, dt * 3.5);
    } else if (this.phase === 'TITLE') {
      this.camX = Math.cos(this.time * 0.22) * 260;
      this.camY = Math.sin(this.time * 0.18) * 180;
      this.zoom = clamp(Math.min(window.innerWidth, window.innerHeight) / 860, 0.55, 1.0);
    }
  }

  private applyBoostLogic(w: WormEntity, wantBoost: boolean, dt: number): void {
    if (w.boostExhausted) {
      w.boosting = false;
      w.boostEnergy = Math.min(w.maxBoostEnergy, w.boostEnergy + 20 * dt);
      if (w.boostEnergy >= 24) w.boostExhausted = false;
      return;
    }

    if (wantBoost && w.boostEnergy > 1) {
      w.boosting = true;
      w.boostEnergy = Math.max(0, w.boostEnergy - 36 * dt);
      if (w.boostEnergy <= 0.5) {
        w.boostExhausted = true;
        w.boosting = false;
      }
      if (Math.random() < 0.45) {
        const tail = w.segments[w.segments.length - 1] || { x: w.x, y: w.y };
        this.particles.push({
          x: tail.x + (Math.random() - 0.5) * 10,
          y: tail.y + (Math.random() - 0.5) * 10,
          vx: -Math.cos(w.angle) * 60,
          vy: -Math.sin(w.angle) * 60,
          size: 4.5,
          color: w.palette.head,
          alpha: 0.75,
          life: 0.28,
          maxLife: 0.28,
          drag: 0.9,
        });
      }
    } else {
      w.boosting = false;
      w.boostEnergy = Math.min(w.maxBoostEnergy, w.boostEnergy + 15 * dt);
    }
  }

  private updateRivalAI(w: WormEntity, dt: number): void {
    const aiLv = this.getAiLevel();
    w.aiTier = aiLv;
    w.aiDecisionTimer -= dt;
    let wantBoost = false;

    // 1. Smart Arena Boundary Avoidance (tighter margin at higher AI levels so they can herd near rim!)
    const margin = aiLv >= 3 ? 145 : 195;
    if (Math.abs(w.x) > ARENA_HALF_W - margin || Math.abs(w.y) > ARENA_HALF_H - margin) {
      w.targetAngle = Math.atan2(-w.y, -w.x);
      this.applyBoostLogic(w, aiLv >= 3 && (Math.abs(w.x) > ARENA_HALF_W - 85 || Math.abs(w.y) > ARENA_HALF_H - 85), dt);
      return;
    }

    // 2. Proactive Solar Flare Telegraph & Active Beam Dodging (AI Lv.2+)
    if (aiLv >= 2) {
      for (const fl of this.flares) {
        if (fl.phase === 'FADING') continue;
        const distToLine = fl.axis === 'H' ? w.y - fl.pos : w.x - fl.pos;
        const dangerHalf = fl.width * 0.56 + w.radius + (aiLv >= 4 ? 55 : 28);
        if (Math.abs(distToLine) < dangerHalf) {
          const escapeDir = distToLine >= 0 ? 1 : -1;
          w.targetAngle = fl.axis === 'H' ? (escapeDir > 0 ? Math.PI / 2 : -Math.PI / 2) : (escapeDir > 0 ? 0 : Math.PI);
          w.aiState = 'FLEE';
          this.applyBoostLogic(w, fl.timer < 1.1 && w.boostEnergy > 18, dt);
          return;
        }
      }
    }

    // 3. Space Mine & Black Hole Predictive Evasion (stronger lookahead at higher AI levels)
    const lookAhead = 0.25 + aiLv * 0.14;
    const futureX = w.x + Math.cos(w.angle) * w.speed * lookAhead;
    const futureY = w.y + Math.sin(w.angle) * w.speed * lookAhead;

    for (const m of this.mines) {
      const dNow = Math.hypot(w.x - m.x, w.y - m.y);
      const dFut = Math.hypot(futureX - m.x, futureY - m.y);
      const safeR = m.radius + w.radius + (aiLv >= 3 ? 88 : 65);
      if (dNow < safeR || (aiLv >= 2 && dFut < safeR * 0.9)) {
        const away = Math.atan2(w.y - m.y, w.x - m.x);
        // Smooth tangent sidestep at higher AI levels instead of clumsy 180 flip
        w.targetAngle = aiLv >= 3 ? wrapAngle(away + w.aiCoilDir * 0.42) : away;
        this.applyBoostLogic(w, dNow < m.radius + w.radius + 42 && w.boostEnergy > 20, dt);
        return;
      }
    }

    for (const bh of this.blackHoles) {
      const d = Math.hypot(w.x - bh.x, w.y - bh.y);
      if (d < bh.pullRadius + (aiLv >= 3 ? 55 : 25)) {
        const away = Math.atan2(w.y - bh.y, w.x - bh.x);
        w.targetAngle = wrapAngle(away + w.aiCoilDir * (aiLv >= 3 ? 0.35 : 0));
        this.applyBoostLogic(w, d < bh.pullRadius * 0.85 && w.boostEnergy > 15, dt);
        return;
      }
    }

    // 4. Body-Segment Collision Avoidance vs Larger/Equal Rivals (AI Lv.2+)
    if (aiLv >= 2) {
      let dangerX = 0;
      let dangerY = 0;
      let nearestSegDist = aiLv >= 4 ? 175 : 130;
      let foundDanger = false;

      for (const other of this.worms) {
        if (!other.alive || other.id === w.id) continue;
        // Avoid body of any rival we CANNOT cleanly bite
        if (w.mass >= other.mass * 1.1) continue;
        const step = Math.max(1, Math.floor(other.segments.length / 16));
        for (let i = 0; i < other.segments.length; i += step) {
          const seg = other.segments[i];
          const d = Math.hypot(futureX - seg.x, futureY - seg.y);
          if (d < nearestSegDist) {
            nearestSegDist = d;
            dangerX = seg.x;
            dangerY = seg.y;
            foundDanger = true;
          }
        }
      }

      if (foundDanger) {
        w.aiState = 'FLEE';
        w.targetAngle = Math.atan2(w.y - dangerY, w.x - dangerX);
        this.applyBoostLogic(w, nearestSegDist < 95 && w.boostEnergy > 25, dt);
        return;
      }
    }

    // 5. High-Level Tactical Decision Brain (faster thinking at higher levels!)
    if (w.aiDecisionTimer <= 0) {
      w.aiDecisionTimer = Math.max(0.11, 0.42 - aiLv * 0.065) + Math.random() * 0.14;

      let nearestThreat: WormEntity | null = null;
      let threatDist = 300 + aiLv * 30;
      let bestPrey: WormEntity | null = null;
      let bestPreyDist = 420 + aiLv * 55;
      let trapTarget: WormEntity | null = null;

      for (const other of this.worms) {
        if (!other.alive || other.id === w.id) continue;
        const d = Math.hypot(other.x - w.x, other.y - w.y);
        if (other.mass >= w.mass * 1.1 && d < threatDist) {
          threatDist = d;
          nearestThreat = other;
        } else if (w.mass >= other.mass * 1.08 && d < bestPreyDist) {
          // Prioritize Crown holder or player when hunting!
          const bonus = other.hasCrown ? 160 : other.isPlayer && aiLv >= 3 ? 85 : 0;
          if (!bestPrey || d - bonus < bestPreyDist) {
            bestPreyDist = d - bonus;
            bestPrey = other;
          }
        }
        // AI Lv.4+: Can set a Cutoff / Coil Trap against player or equal/slightly larger rivals!
        if (
          aiLv >= 4 &&
          other.isPlayer &&
          w.length >= 16 &&
          d < 440 &&
          w.mass >= other.mass * 0.88
        ) {
          trapTarget = other;
        }
      }

      if (nearestThreat && threatDist < 240) {
        // Evasive juke: sidestep perpendicular if threat is charging fast!
        w.aiState = 'FLEE';
        const away = Math.atan2(w.y - nearestThreat.y, w.x - nearestThreat.x);
        const juke = aiLv >= 3 ? w.aiCoilDir * 0.55 : 0;
        w.targetAngle = wrapAngle(away + juke);
        wantBoost = threatDist < 195 && w.boostEnergy > 28;
      } else if (trapTarget && (aiLv >= 5 || (aiLv === 4 && Math.random() < 0.65))) {
        // TRAP TACTIC (AI Lv.4-5):
        // Phase A: Boost ahead of target's nose to CUT OFF their path!
        // Phase B: Once ahead/close, SWERVE ACROSS / COIL around them!
        w.aiState = 'TRAP';
        const dTarget = Math.hypot(trapTarget.x - w.x, trapTarget.y - w.y);
        const leadDist = clamp(dTarget * 0.62, 75, 220);
        const interceptX = trapTarget.x + Math.cos(trapTarget.angle) * leadDist;
        const interceptY = trapTarget.y + Math.sin(trapTarget.angle) * leadDist;

        const angToTarget = Math.atan2(trapTarget.y - w.y, trapTarget.x - w.x);
        const isAhead = Math.cos(wrapAngle(angToTarget - trapTarget.angle)) < -0.25;

        if (isAhead && dTarget < 180) {
          // Swerve sharply across the player's nose to spring the trap!
          w.targetAngle = wrapAngle(trapTarget.angle + w.aiCoilDir * (Math.PI * 0.62));
          wantBoost = w.boostEnergy > 22;
        } else {
          // Sprint parallel/ahead to cut off their lane (or herd toward rim/mine)
          const flankX = interceptX + Math.cos(trapTarget.angle + w.aiCoilDir * 1.2) * 58;
          const flankY = interceptY + Math.sin(trapTarget.angle + w.aiCoilDir * 1.2) * 58;
          w.targetAngle = Math.atan2(flankY - w.y, flankX - w.x);
          wantBoost = dTarget > 110 && dTarget < 360 && w.boostEnergy > 32;
        }
      } else if (bestPrey) {
        w.aiState = bestPrey.hasCrown ? 'CROWN_CHASE' : 'HUNT';
        if (aiLv >= 3) {
          // Predictive intercept ahead of prey's movement!
          const d = Math.hypot(bestPrey.x - w.x, bestPrey.y - w.y);
          const lead = clamp(d * 0.45, 35, 165);
          const px = bestPrey.x + Math.cos(bestPrey.angle) * lead;
          const py = bestPrey.y + Math.sin(bestPrey.angle) * lead;
          w.targetAngle = Math.atan2(py - w.y, px - w.x);
          wantBoost = d < 280 && w.boostEnergy > 30;
        } else {
          w.targetAngle = Math.atan2(bestPrey.y - w.y, bestPrey.x - w.x);
          wantBoost = Math.hypot(bestPrey.x - w.x, bestPrey.y - w.y) < 220 && w.boostEnergy > 45;
        }
      } else {
        // Smart foraging: prioritize Bounty Orbs & Nebula Cores
        w.aiState = 'FORAGE';
        let bestFood: CelestialFood | null = null;
        let bestScore = -Infinity;
        for (const f of this.foods) {
          const d = Math.hypot(f.x - w.x, f.y - w.y);
          if (d > 560) continue;
          const val = f.scoreValue * (aiLv >= 3 ? 3.2 : 2.2) - d * 0.45;
          if (val > bestScore) {
            bestScore = val;
            bestFood = f;
          }
        }
        if (bestFood) {
          w.targetAngle = Math.atan2(bestFood.y - w.y, bestFood.x - w.x);
          wantBoost =
            aiLv >= 3 &&
            (bestFood.kind === 'BOUNTY_ORB' || bestFood.kind === 'NEBULA_CORE') &&
            Math.hypot(bestFood.x - w.x, bestFood.y - w.y) < 220 &&
            w.boostEnergy > 55;
        } else {
          w.aiWanderAngle += (Math.random() - 0.5) * 1.1;
          w.targetAngle = w.aiWanderAngle;
        }
      }
    } else if (w.aiState === 'TRAP' && w.boostEnergy > 24) {
      wantBoost = true;
    }

    this.applyBoostLogic(w, wantBoost, dt);
  }

  private updateWormKinematics(w: WormEntity, dt: number): void {
    if (w.invulnTimer > 0) w.invulnTimer = Math.max(0, w.invulnTimer - dt);
    if (w.biteAnimTimer > 0) w.biteAnimTimer = Math.max(0, w.biteAnimTimer - dt);

    w.length = this.computeLength(w.mass);
    w.radius = this.computeRadius(w.mass);

    // Larger worms feel slightly heavier yet faster when boosting
    const sizeSpeedPenalty = clamp(1 - (w.radius - 14) * 0.009, 0.8, 1.0);
    const aiSpeedBoost = w.isPlayer ? 1 : 1 + (w.aiTier - 1) * 0.032;
    w.baseSpeed = (w.isPlayer ? 245 : 212 * aiSpeedBoost) * sizeSpeedPenalty;
    const targetSpeed = w.boosting ? w.baseSpeed * 1.66 : w.baseSpeed;
    w.speed += (targetSpeed - w.speed) * Math.min(1, dt * 10);

    const aiTurnMul = w.isPlayer ? 1 : 0.88 + w.aiTier * 0.06;
    const turnRate = (w.boosting ? 4.3 : 5.4) * aiTurnMul * clamp(1 - (w.radius - 14) * 0.012, 0.68, 1.0);
    w.angle = moveAngleToward(w.angle, w.targetAngle, turnRate * dt);

    let vx = Math.cos(w.angle) * w.speed;
    let vy = Math.sin(w.angle) * w.speed;

    // Gravity pull from active black holes
    for (const bh of this.blackHoles) {
      if (bh.armTimer > 0) continue;
      const dx = bh.x - w.x;
      const dy = bh.y - w.y;
      const d = Math.hypot(dx, dy);
      if (d > 1 && d < bh.pullRadius) {
        const pull = Math.pow(1 - d / bh.pullRadius, 1.45) * 210;
        vx += (dx / d) * pull;
        vy += (dy / d) * pull;
      }
    }

    w.x += vx * dt;
    w.y += vy * dt;

    // Boundary check
    const limX = ARENA_HALF_W - w.radius;
    const limY = ARENA_HALF_H - w.radius;
    if (Math.abs(w.x) >= limX || Math.abs(w.y) >= limY) {
      if (w.isPlayer) {
        if (w.invulnTimer <= 0) {
          this.killWorm(w, 'Collided with the Cosmic Arena Rim');
          return;
        }
      }
      w.x = clamp(w.x, -limX + 2, limX - 2);
      w.y = clamp(w.y, -limY + 2, limY - 2);
      w.angle = Math.atan2(-w.y, -w.x);
      w.targetAngle = w.angle;
    }

    // Record head position into dense trail history and sample evenly spaced segments
    w.trailHistory.unshift({ x: w.x, y: w.y });
    const spacing = w.radius * 0.64;
    const segs: Vec2[] = [{ x: w.x, y: w.y }];

    let accDist = 0;
    let lastPt = w.trailHistory[0];
    let histIdx = 1;
    while (segs.length < w.length && histIdx < w.trailHistory.length) {
      const pt = w.trailHistory[histIdx];
      const segD = Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y);
      if (accDist + segD >= spacing) {
        const remain = spacing - accDist;
        const t = segD > 0.0001 ? remain / segD : 0;
        const nx = lastPt.x + (pt.x - lastPt.x) * t;
        const ny = lastPt.y + (pt.y - lastPt.y) * t;
        segs.push({ x: nx, y: ny });
        lastPt = { x: nx, y: ny };
        accDist = 0;
      } else {
        accDist += segD;
        lastPt = pt;
        histIdx++;
      }
    }

    // Pad tail if worm just grew
    while (segs.length < w.length) {
      const tail = segs[segs.length - 1];
      segs.push({ x: tail.x, y: tail.y });
    }
    w.segments = segs;

    // Trim unused trail history
    if (histIdx + 24 < w.trailHistory.length) {
      w.trailHistory.length = histIdx + 24;
    }
  }

  private updateFoods(dt: number): void {
    const kept: CelestialFood[] = [];
    for (const f of this.foods) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.rotSpeed * dt;
      if (f.kind === 'BOUNTY_ORB') {
        f.vx *= Math.pow(0.2, dt);
        f.vy *= Math.pow(0.2, dt);
      }
      if (f.ttl !== undefined) {
        f.ttl -= dt;
        if (f.ttl <= 0) continue;
      }

      // Bounce non-comets softly off arena rim
      if (f.kind !== 'COMET') {
        if (Math.abs(f.x) > ARENA_HALF_W - 28) f.vx = -f.vx;
        if (Math.abs(f.y) > ARENA_HALF_H - 28) f.vy = -f.vy;
        f.x = clamp(f.x, -ARENA_HALF_W + 24, ARENA_HALF_W - 24);
        f.y = clamp(f.y, -ARENA_HALF_H + 24, ARENA_HALF_H - 24);
      } else if (Math.abs(f.x) > ARENA_HALF_W + 120 || Math.abs(f.y) > ARENA_HALF_H + 120) {
        continue;
      }

      let eaten = false;
      for (const w of this.worms) {
        if (!w.alive) continue;
        const d = Math.hypot(w.x - f.x, w.y - f.y);
        const magnetRange = w.radius + f.radius + (w.isPlayer ? 24 : 10);
        if (d < magnetRange && d > w.radius + f.radius) {
          // Gentle magnetic pull toward mouth for crisp arcade pickup feel
          f.x += ((w.x - f.x) / d) * 260 * dt;
          f.y += ((w.y - f.y) / d) * 260 * dt;
        }
        if (d <= w.radius + f.radius + 4) {
          this.consumeFood(w, f);
          eaten = true;
          break;
        }
      }
      if (!eaten) kept.push(f);
    }
    this.foods = kept;
  }

  private consumeFood(w: WormEntity, f: CelestialFood): void {
    const crownMul = w.hasCrown ? 1.5 : 1.0;
    w.mass += f.massValue;
    const pts = Math.round(f.scoreValue * crownMul);
    w.score += pts;
    w.boostEnergy = Math.min(w.maxBoostEnergy, w.boostEnergy + f.boostRefill);
    if (f.kind !== 'MOTE') {
      w.biteAnimTimer = 0.2;
    }

    if (w.isPlayer && this.phase === 'PLAYING') {
      this.comboCount = Math.min(25, this.comboCount + 1);
      this.comboTimer = 2.0;
      const goldMul = 1 + (this.skinUpgradeLevel - 1) * 0.1;
      if (f.kind === 'BOUNTY_ORB') {
        this.bountiesCollected++;
        if (Math.random() < 0.35) {
          this.runGoldEarned += Math.round(1 * goldMul);
        }
      } else if (f.kind === 'NEBULA_CORE') {
        this.runGoldEarned += Math.round(3 * goldMul);
      } else if (f.kind === 'MOON') {
        this.runGoldEarned += Math.round(1 * goldMul);
      }
      if (f.kind === 'MOTE') {
        this.audio.playEat(this.comboCount);
        this.spawnBurst(f.x, f.y, f.color, 4, 95);
      } else {
        this.audio.playBigEat();
        this.spawnBurst(f.x, f.y, f.color, 10, 175, f.kind === 'NEBULA_CORE' || f.kind === 'MOON');
        this.addCallout(
          f.x,
          f.y - 12,
          f.kind === 'BOUNTY_ORB' ? `+${pts} BOUNTY` : `+${pts}`,
          f.color,
          f.kind === 'NEBULA_CORE' ? 1.25 : 1.0
        );
      }
      this.checkPlayerMilestones();
    }
  }

  private checkPlayerMilestones(): void {
    if (!this.player) return;
    const len = this.computeLength(this.player.mass);
    if (
      this.nextLengthMilestoneIdx < this.lengthMilestones.length &&
      len >= this.lengthMilestones[this.nextLengthMilestoneIdx]
    ) {
      const m = this.lengthMilestones[this.nextLengthMilestoneIdx++];
      this.player.score += 150;
      this.audio.playMilestone();
      this.showBanner(`★ MILESTONE: ${m} SEGMENTS! +150`, '#fde047', 2.4);
      this.spawnBurst(this.player.x, this.player.y, '#fde047', 18, 250, true);
    }
  }

  private updateHazards(dt: number, threat: number): void {
    // 1. Space Mines
    for (const m of this.mines) {
      if (m.armTimer > 0) m.armTimer = Math.max(0, m.armTimer - dt);
      if (m.nearMissCooldown > 0) m.nearMissCooldown = Math.max(0, m.nearMissCooldown - dt);
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (Math.abs(m.x) > ARENA_HALF_W - 60) m.vx = -m.vx;
      if (Math.abs(m.y) > ARENA_HALF_H - 60) m.vy = -m.vy;

      if (m.armTimer > 0) continue;
      for (const w of this.worms) {
        if (!w.alive || w.invulnTimer > 0) continue;
        const d = Math.hypot(w.x - m.x, w.y - m.y);
        if (d < w.radius * 0.8 + m.radius * 0.82) {
          this.spawnBurst(m.x, m.y, '#fb7185', 22, 290, true);
          this.killWorm(w, 'Detonated a Proximity Space Mine');
          // Relocate mine after blast
          m.armTimer = 2.0;
          m.x = (Math.random() - 0.5) * (ARENA_HALF_W * 1.6);
          m.y = (Math.random() - 0.5) * (ARENA_HALF_H * 1.6);
        } else if (
          w.isPlayer &&
          this.phase === 'PLAYING' &&
          m.nearMissCooldown <= 0 &&
          d < w.radius + m.radius + 36
        ) {
          m.nearMissCooldown = 3.0;
          this.awardNearMiss(w.x, w.y - 24, 50);
        }
      }
    }

    // 2. Solar Flares
    this.flareCooldown -= dt;
    if (this.flareCooldown <= 0 && this.flares.length < 1 + Math.floor(threat / 2)) {
      this.flareCooldown = Math.max(5.5, 11.5 - threat * 1.2);
      this.spawnSolarFlare();
    }

    const keptFlares: SolarFlare[] = [];
    for (const fl of this.flares) {
      fl.timer -= dt;
      if (fl.phase === 'TELEGRAPH' && fl.timer <= 0) {
        fl.phase = 'ACTIVE';
        fl.timer = 1.15;
        fl.maxTimer = 1.15;
        if (this.phase === 'PLAYING') {
          this.audio.playSolarSweep();
          this.addShake(7);
        }
      } else if (fl.phase === 'ACTIVE' && fl.timer <= 0) {
        fl.phase = 'FADING';
        fl.timer = 0.45;
        fl.maxTimer = 0.45;
        if (!fl.survivedCounted && this.player?.alive && this.phase === 'PLAYING') {
          fl.survivedCounted = true;
          this.hazardsSurvived++;
        }
      } else if (fl.phase === 'FADING' && fl.timer <= 0) {
        continue;
      }

      if (fl.phase === 'ACTIVE') {
        for (const w of this.worms) {
          if (!w.alive || w.invulnTimer > 0) continue;
          const distToBeam = fl.axis === 'H' ? Math.abs(w.y - fl.pos) : Math.abs(w.x - fl.pos);
          if (distToBeam < fl.width * 0.46 + w.radius * 0.65) {
            this.killWorm(w, 'Vaporized by a Solar Flare');
          } else if (
            w.isPlayer &&
            this.phase === 'PLAYING' &&
            !fl.nearMissAwarded &&
            distToBeam < fl.width * 0.5 + w.radius + 46
          ) {
            fl.nearMissAwarded = true;
            this.awardNearMiss(w.x, w.y - 26, 75);
          }
        }
      }

      keptFlares.push(fl);
    }
    this.flares = keptFlares;

    // 3. Black Hole Vortices
    this.blackHoleCooldown -= dt;
    if (this.blackHoleCooldown <= 0 && this.blackHoles.length < Math.min(2, Math.ceil(threat / 2))) {
      this.blackHoleCooldown = Math.max(9, 16 - threat * 1.4);
      this.spawnBlackHole();
    }

    const keptHoles: BlackHole[] = [];
    for (const bh of this.blackHoles) {
      bh.spin += dt * 3.2;
      if (bh.armTimer > 0) bh.armTimer = Math.max(0, bh.armTimer - dt);
      if (bh.nearMissCooldown > 0) bh.nearMissCooldown = Math.max(0, bh.nearMissCooldown - dt);
      bh.life -= dt;

      if (bh.armTimer <= 0) {
        for (const w of this.worms) {
          if (!w.alive || w.invulnTimer > 0) continue;
          const d = Math.hypot(w.x - bh.x, w.y - bh.y);
          if (d < bh.coreRadius + w.radius * 0.55) {
            this.killWorm(w, 'Swallowed by a Black Hole Vortex');
          } else if (
            w.isPlayer &&
            this.phase === 'PLAYING' &&
            bh.nearMissCooldown <= 0 &&
            d < bh.coreRadius + w.radius + 54
          ) {
            bh.nearMissCooldown = 3.5;
            this.awardNearMiss(w.x, w.y - 24, 65);
          }
        }
      }

      if (bh.life <= 0) {
        if (!bh.survivedCounted && this.player?.alive && this.phase === 'PLAYING') {
          bh.survivedCounted = true;
          this.hazardsSurvived++;
        }
        this.spawnBurst(bh.x, bh.y, '#c084fc', 16, 200, true);
        continue;
      }
      keptHoles.push(bh);
    }
    this.blackHoles = keptHoles;
  }

  private awardNearMiss(x: number, y: number, pts: number): void {
    if (!this.player || !this.player.alive) return;
    this.nearMisses++;
    this.player.score += pts;
    this.player.boostEnergy = Math.min(this.player.maxBoostEnergy, this.player.boostEnergy + 18);
    this.audio.playNearMiss();
    this.addCallout(x, y, `NEAR MISS! +${pts}`, '#38bdf8', 1.15);
    this.spawnBurst(x, y, '#38bdf8', 8, 160);
  }

  private resolveWormCombat(): void {
    for (const attacker of this.worms) {
      if (!attacker.alive || attacker.invulnTimer > 0) continue;
      for (const target of this.worms) {
        if (!target.alive || target.id === attacker.id || target.invulnTimer > 0) continue;

        const canBite = attacker.isPlayer
          ? attacker.mass >= target.mass * 0.95
          : attacker.mass >= target.mass * 1.08;
        const isSmaller = attacker.isPlayer
          ? target.mass >= attacker.mass * 1.12
          : target.mass >= attacker.mass * 1.08;

        // Check attacker head against target segments
        for (let i = 0; i < target.segments.length; i++) {
          const seg = target.segments[i];
          const hitDist = attacker.radius * 0.85 + target.radius * (i === 0 ? 0.85 : 0.72);
          const d = Math.hypot(attacker.x - seg.x, attacker.y - seg.y);
          if (d >= hitDist) continue;

          if (canBite) {
            // BITE IN HALF! Slice smaller rival from segment `i` onward!
            this.biteRivalInHalf(attacker, target, i);
            break;
          } else if (isSmaller || i > 0) {
            // Crashing into a larger rival or equal rival's body kills attacker!
            this.killWorm(attacker, `Collided with giant rival ${target.name}`);
            break;
          } else {
            // Equal head-on clash: larger mass wins, slight tie favors player
            if (attacker.mass >= target.mass) {
              this.biteRivalInHalf(attacker, target, 0);
            } else {
              this.killWorm(attacker, `Head-on clash with ${target.name}`);
            }
            break;
          }
        }
        if (!attacker.alive) break;
      }
    }
  }

  private biteRivalInHalf(attacker: WormEntity, victim: WormEntity, cutIndex: number): void {
    attacker.biteAnimTimer = 0.24;
    const isFullKill = cutIndex <= 2 || victim.segments.length - cutIndex >= victim.segments.length * 0.65 || victim.mass < 16;

    const cutSegs = isFullKill ? victim.segments : victim.segments.slice(cutIndex);
    const orbCount = Math.min(18, Math.max(4, Math.floor(cutSegs.length * 0.65)));

    for (let k = 0; k < orbCount; k++) {
      const seg = cutSegs[Math.floor((k / orbCount) * cutSegs.length)] || { x: victim.x, y: victim.y };
      this.spawnFood('BOUNTY_ORB', seg.x, seg.y);
    }

    const hitPt = victim.segments[Math.min(cutIndex, victim.segments.length - 1)] || { x: victim.x, y: victim.y };
    this.spawnBurst(hitPt.x, hitPt.y, victim.palette.head, 20, 260, true);

    const stoleCrown = victim.hasCrown && isFullKill;

    if (isFullKill) {
      victim.alive = false;
      attacker.score += 180;
      attacker.mass += Math.min(8, victim.mass * 0.18);
    } else {
      // Literally slice the victim in half — they lose half their mass & recoil away!
      const lostMass = Math.max(8, victim.mass * 0.48);
      victim.mass = Math.max(10, victim.mass - lostMass);
      victim.length = this.computeLength(victim.mass);
      victim.segments.length = Math.min(victim.segments.length, victim.length);
      victim.invulnTimer = 0.9;
      attacker.score += 120;
      attacker.mass += 4;
    }

    if (attacker.isPlayer && this.phase === 'PLAYING') {
      this.audio.playBiteSlice();
      this.hitStopTimer = 0.055;
      this.addShake(11);
      this.bountiesCollected++;
      if (stoleCrown) {
        attacker.score += 300;
        this.audio.playCrownSteal();
        this.showBanner('👑 CROWN STOLEN! +300 BONUS!', '#facc15', 2.8);
      } else {
        this.addCallout(
          hitPt.x,
          hitPt.y - 18,
          isFullKill ? `DEVOURED ${victim.name.toUpperCase()}! +180` : 'SLICED IN HALF! +120',
          '#4ade80',
          1.25
        );
      }
      this.checkPlayerMilestones();
    }
  }

  private killWorm(w: WormEntity, cause: string): void {
    if (!w.alive) return;
    w.alive = false;
    this.spawnBurst(w.x, w.y, w.palette.head, 26, 300, true);

    // Drop bounty orbs along dead worm body
    const dropCount = Math.min(16, Math.max(5, Math.floor(w.segments.length * 0.4)));
    for (let i = 0; i < dropCount; i++) {
      const seg = w.segments[Math.floor((i / dropCount) * w.segments.length)] || { x: w.x, y: w.y };
      this.spawnFood('BOUNTY_ORB', seg.x, seg.y);
    }

    if (w.isPlayer && this.phase === 'PLAYING') {
      this.audio.playDeath();
      this.addShake(16);
      this.phase = 'GAMEOVER';

      const finalScore = Math.round(w.score);
      const isNewBest = finalScore > this.bestScore;
      if (isNewBest) this.bestScore = finalScore;
      const goldMul = 1 + (this.skinUpgradeLevel - 1) * 0.1;
      const scoreBonusGold = Math.floor((finalScore / 80) * goldMul);
      const totalRunGold = Math.max(finalScore >= 100 ? 2 : 0, Math.round(this.runGoldEarned + scoreBonusGold));

      const summary: RunSummary = {
        score: finalScore,
        bestScore: this.bestScore,
        isNewBest,
        length: w.length,
        mass: Math.round(w.mass),
        bountiesCollected: this.bountiesCollected,
        crownHoldSec: Math.round(this.crownHoldSec * 10) / 10,
        hazardsSurvived: this.hazardsSurvived,
        nearMisses: this.nearMisses,
        goldEarned: totalRunGold,
        canRevive: !this.revivedThisRun,
        timeSurvivedSec: Math.round(this.runTime),
        causeOfDeath: cause,
      };
      this.lastSummary = summary;
      this.onRunEnd(summary);
      this.emitHud();
    }
  }

  private updateBountyCrown(dt: number): void {
    let leader: WormEntity | null = null;
    for (const w of this.worms) {
      w.hasCrown = false;
      if (!w.alive) continue;
      if (!leader || w.score > leader.score) {
        leader = w;
      }
    }
    if (leader) {
      leader.hasCrown = true;
      leader.crownPulse += dt * 4;
      if (leader.isPlayer && this.phase === 'PLAYING') {
        this.crownHoldSec += dt;
        leader.score += dt * 8; // Passive crown prestige points
        if (this.lastCrownHolderId !== leader.id && this.lastCrownHolderId !== -1) {
          this.audio.playCrownSteal();
          this.showBanner('👑 YOU CLAIMED THE COSMIC CROWN! (1.5x SCORE)', '#facc15', 2.6);
        }
      }
      this.lastCrownHolderId = leader.id;
    }
  }

  private maintainEcosystem(dt: number, threat: number): void {
    // Clean dead non-player worms
    this.worms = this.worms.filter((w) => w.alive || w.isPlayer);

    // Keep lively rival count
    const desiredRivals = Math.min(8, 5 + Math.floor(threat / 2));
    this.rivalSpawnCooldown -= dt;
    const rivalCount = this.worms.filter((w) => !w.isPlayer && w.alive).length;
    if (rivalCount < desiredRivals && this.rivalSpawnCooldown <= 0) {
      this.rivalSpawnCooldown = 2.4;
      this.spawnRivalWorm();
    }

    // Refill celestial bodies
    let motes = 0;
    let asteroids = 0;
    let moons = 0;
    let cores = 0;
    for (const f of this.foods) {
      if (f.kind === 'MOTE') motes++;
      else if (f.kind === 'ASTEROID') asteroids++;
      else if (f.kind === 'MOON') moons++;
      else if (f.kind === 'NEBULA_CORE') cores++;
    }
    if (motes < 105) this.spawnFood('MOTE');
    if (asteroids < 15) this.spawnFood('ASTEROID');
    if (moons < 4 && Math.random() < dt * 0.35) this.spawnFood('MOON');
    if (cores < 2 && Math.random() < dt * 0.22) this.spawnFood('NEBULA_CORE');

    this.cometCooldown -= dt;
    if (this.cometCooldown <= 0) {
      this.cometCooldown = Math.max(2.4, 5.2 - threat * 0.5);
      this.spawnFood('COMET');
    }
  }

  private updateParticlesAndCallouts(dt: number): void {
    const keptP: Particle[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      keptP.push(p);
    }
    this.particles = keptP;

    const keptC: FloatingCallout[] = [];
    for (const c of this.callouts) {
      c.life -= dt;
      if (c.life <= 0) continue;
      c.y += c.vy * dt;
      keptC.push(c);
    }
    this.callouts = keptC;
  }

  private emitHud(): void {
    const p = this.player;
    const crownHolder = this.worms.find((w) => w.alive && w.hasCrown);
    const threat = this.getThreatLevel();
    this.onHud({
      phase: this.phase,
      score: p ? Math.round(p.score) : 0,
      bestScore: this.bestScore,
      length: p ? p.length : 0,
      mass: p ? Math.round(p.mass) : 0,
      goldEarned: Math.round(this.runGoldEarned),
      boostEnergy: p ? Math.round((p.boostEnergy / p.maxBoostEnergy) * 100) : 100,
      boostExhausted: Boolean(p?.boostExhausted),
      isBoosting: Boolean(p?.boosting),
      hasCrown: Boolean(p?.hasCrown),
      crownHolderName: crownHolder ? (crownHolder.isPlayer ? 'YOU' : crownHolder.name) : '—',
      crownHoldSec: Math.round(this.crownHoldSec * 10) / 10,
      bountiesCollected: this.bountiesCollected,
      hazardsSurvived: this.hazardsSurvived,
      threatLevel: threat,
      threatLabel: this.getThreatLabel(threat),
      aiLevel: this.getAiLevel(),
      bannerText: this.bannerTimer > 0 ? this.bannerText : '',
      bannerColor: this.bannerColor,
      comboCount: this.comboCount,
      summary: this.lastSummary,
    });
  }
}
