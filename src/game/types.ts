export interface Vec2 {
  x: number;
  y: number;
}

export type FoodKind = 'MOTE' | 'COMET' | 'ASTEROID' | 'MOON' | 'NEBULA_CORE' | 'BOUNTY_ORB';

export interface CelestialFood {
  id: number;
  kind: FoodKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  massValue: number;
  scoreValue: number;
  boostRefill: number;
  color: string;
  glowColor: string;
  pulsePhase: number;
  rot: number;
  rotSpeed: number;
  ttl?: number;
}

export interface WormPalette {
  id: string;
  name: string;
  head: string;
  bodyA: string;
  bodyB: string;
  glow: string;
  eye: string;
}

export interface WormEntity {
  id: number;
  name: string;
  isPlayer: boolean;
  alive: boolean;
  palette: WormPalette;
  x: number;
  y: number;
  angle: number;
  targetAngle: number;
  speed: number;
  baseSpeed: number;
  boosting: boolean;
  boostEnergy: number; // 0..100
  maxBoostEnergy: number;
  boostExhausted: boolean;
  mass: number;
  score: number;
  length: number; // segment count
  radius: number;
  segments: Vec2[];
  trailHistory: Vec2[];
  biteAnimTimer: number;
  invulnTimer: number;
  hasCrown: boolean;
  crownPulse: number;
  // AI fields
  aiState: 'FORAGE' | 'HUNT' | 'FLEE' | 'CROWN_CHASE' | 'TRAP';
  aiTier: number; // 1..5 scales with level & score
  aiDecisionTimer: number;
  aiWanderAngle: number;
  aiTrapPhase: number;
  aiCoilDir: 1 | -1;
}

export interface SpaceMine {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  pulse: number;
  armTimer: number; // >0 = telegraphing spawn, 0 = active
  nearMissCooldown: number;
}

export interface SolarFlare {
  id: number;
  axis: 'H' | 'V';
  pos: number; // y if H, x if V
  width: number;
  phase: 'TELEGRAPH' | 'ACTIVE' | 'FADING';
  timer: number;
  maxTimer: number;
  survivedCounted: boolean;
  nearMissAwarded: boolean;
}

export interface BlackHole {
  id: number;
  x: number;
  y: number;
  coreRadius: number;
  pullRadius: number;
  spin: number;
  life: number;
  maxLife: number;
  armTimer: number;
  nearMissCooldown: number;
  survivedCounted: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  drag: number;
  ring?: boolean;
}

export interface FloatingCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface RunSummary {
  score: number;
  bestScore: number;
  isNewBest: boolean;
  length: number;
  mass: number;
  bountiesCollected: number;
  crownHoldSec: number;
  hazardsSurvived: number;
  nearMisses: number;
  goldEarned: number;
  canRevive: boolean;
  timeSurvivedSec: number;
  causeOfDeath: string;
}

export interface HudState {
  phase: 'TITLE' | 'PLAYING' | 'PAUSED' | 'GAMEOVER';
  score: number;
  bestScore: number;
  length: number;
  mass: number;
  goldEarned: number;
  boostEnergy: number;
  boostExhausted: boolean;
  isBoosting: boolean;
  hasCrown: boolean;
  crownHolderName: string;
  crownHoldSec: number;
  bountiesCollected: number;
  hazardsSurvived: number;
  threatLevel: number;
  threatLabel: string;
  aiLevel: number;
  bannerText: string;
  bannerColor: string;
  comboCount: number;
  summary: RunSummary | null;
}

export const ARENA_W = 2400;
export const ARENA_H = 1600;
export const ARENA_HALF_W = ARENA_W / 2;
export const ARENA_HALF_H = ARENA_H / 2;
