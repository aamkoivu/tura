export interface Vec2 {
  x: number;
  y: number;
}

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;

// Horizontal ellipse semi-axes centered at (0, 0) in logical world coords
export const ARENA_RX = 545;
export const ARENA_RY = 312;

// Paddle rides just inside the glowing oval rim
export const PADDLE_INSET = 14;
export const PADDLE_THICKNESS = 14;
export const BASE_PADDLE_ARC = 165; // physical world units along the oval

export type GameMode = 'arcade' | 'level';

export type ScreenState =
  | 'menu'
  | 'levels'
  | 'leaderboard'
  | 'settings'
  | 'playing'
  | 'paused'
  | 'level_complete'
  | 'game_over'
  | 'victory';

export type BrickKind = 'normal' | 'nova' | 'prism' | 'boss';

export type BonusType =
  | 'multiball'
  | 'fireball'
  | 'wide'
  | 'twin'
  | 'shield'
  | 'score2x'
  | 'score3x'
  | 'score4x'
  | 'power'
  | 'slow'
  | 'laser'
  | 'life'
  | 'magnet'
  | 'shrink'
  | 'fast';

export interface BonusMeta {
  type: BonusType;
  label: string;
  short: string;
  color: string;
  glow: string;
  duration: number; // 0 = instant/permanent
  isHazard?: boolean;
}

export const BONUS_CATALOG: Record<BonusType, BonusMeta> = {
  multiball: {
    type: 'multiball',
    label: '+2 Palloa',
    short: '+2',
    color: '#38f2e6',
    glow: 'rgba(56, 242, 230, 0.75)',
    duration: 0,
  },
  fireball: {
    type: 'fireball',
    label: 'Tulipallo',
    short: 'TULI',
    color: '#ff6b2b',
    glow: 'rgba(255, 107, 43, 0.85)',
    duration: 10,
  },
  wide: {
    type: 'wide',
    label: 'Leveä maila',
    short: 'LEV',
    color: '#39e58c',
    glow: 'rgba(57, 229, 140, 0.75)',
    duration: 14,
  },
  twin: {
    type: 'twin',
    label: 'Kaksoismaila',
    short: '2X M',
    color: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.85)',
    duration: 12,
  },
  shield: {
    type: 'shield',
    label: 'Kehäsuoja',
    short: 'SUOJA',
    color: '#facc15',
    glow: 'rgba(250, 204, 21, 0.8)',
    duration: 11,
  },
  score2x: {
    type: 'score2x',
    label: '2x Pisteet',
    short: '2X',
    color: '#22d3ee',
    glow: 'rgba(34, 211, 238, 0.75)',
    duration: 0,
  },
  score3x: {
    type: 'score3x',
    label: '3x Pisteet',
    short: '3X',
    color: '#fbbf24',
    glow: 'rgba(251, 191, 36, 0.8)',
    duration: 0,
  },
  score4x: {
    type: 'score4x',
    label: '4x Pisteet',
    short: '4X',
    color: '#f472b6',
    glow: 'rgba(244, 114, 182, 0.85)',
    duration: 0,
  },
  power: {
    type: 'power',
    label: 'Voimapallo',
    short: 'PWR',
    color: '#fb7185',
    glow: 'rgba(251, 113, 133, 0.8)',
    duration: 12,
  },
  slow: {
    type: 'slow',
    label: 'Hidastus',
    short: 'SLOW',
    color: '#60a5fa',
    glow: 'rgba(96, 165, 250, 0.75)',
    duration: 10,
  },
  laser: {
    type: 'laser',
    label: 'Laserit',
    short: 'LASER',
    color: '#f43f5e',
    glow: 'rgba(244, 63, 94, 0.85)',
    duration: 10,
  },
  life: {
    type: 'life',
    label: '+1 Elämä',
    short: '+1♥',
    color: '#4ade80',
    glow: 'rgba(74, 222, 128, 0.85)',
    duration: 0,
  },
  magnet: {
    type: 'magnet',
    label: 'Magneetti',
    short: 'MAG',
    color: '#2dd4bf',
    glow: 'rgba(45, 212, 191, 0.8)',
    duration: 12,
  },
  shrink: {
    type: 'shrink',
    label: 'Kapea (+50% pts)',
    short: 'KAP',
    color: '#ef4444',
    glow: 'rgba(239, 68, 68, 0.85)',
    duration: 9,
    isHazard: true,
  },
  fast: {
    type: 'fast',
    label: 'Turbo (+50% pts)',
    short: 'FAST',
    color: '#f97316',
    glow: 'rgba(249, 115, 22, 0.85)',
    duration: 9,
    isHazard: true,
  },
};

export interface BrickMotion {
  type: 'orbit' | 'oscillate';
  cx?: number;
  cy?: number;
  orbitRx?: number;
  orbitRy?: number;
  orbitSpeed?: number; // rad/s
  orbitAngle?: number;
  rotateWithOrbit?: boolean;
  ampX?: number;
  ampY?: number;
  freq?: number;
  phase?: number;
}

export interface Brick {
  id: number;
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  w: number;
  h: number;
  angle: number;
  hp: number;
  maxHp: number;
  kind: BrickKind;
  color: string;
  hitFlash: number;
  pulsePhase: number;
  motion?: BrickMotion;
  bonusDrop?: BonusType;
}

export interface Wall {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  color: string;
  hitFlash: number;
}

export interface Bumper {
  x: number;
  y: number;
  radius: number;
  color: string;
  hitFlash: number;
  points: number;
}

export interface Vortex {
  x: number;
  y: number;
  radius: number;
  influenceRadius: number;
  strength: number; // positive = attract, negative = repel
  phase: number;
}

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  speed: number;
  stuck: boolean;
  stuckOffset: number; // -0.6..0.6 along paddle
  stuckPaddle: 0 | 1; // 0 = main, 1 = twin
  trail: { x: number; y: number }[];
  timeSinceHit: number;
  hitFlash: number;
}

export interface BonusCapsule {
  id: number;
  type: BonusType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  age: number;
  rotation: number;
}

export interface LaserBolt {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

export interface Particle {
  x: number;
  y: number;
  z: number; // height above deck
  vx: number;
  vy: number;
  vz: number; // vertical velocity
  gravity: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  drag: number;
  shape: 'circle' | 'shard' | 'spark' | 'smoke' | 'flash';
  rotation: number;
  rotSpeed: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

export interface RimRipple {
  s: number; // arc position on ellipse
  spread: number;
  maxSpread: number;
  color: string;
  alpha: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface LevelBrickSpec {
  x: number;
  y: number;
  w?: number;
  h?: number;
  angle?: number;
  hp: number;
  kind?: BrickKind;
  color?: string;
  motion?: BrickMotion;
  bonusDrop?: BonusType;
}

export interface LevelWallSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  angle?: number;
  color?: string;
}

export interface LevelBumperSpec {
  x: number;
  y: number;
  radius: number;
  color?: string;
  points?: number;
}

export interface LevelVortexSpec {
  x: number;
  y: number;
  radius?: number;
  influenceRadius?: number;
  strength: number;
}

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  accentColor: string;
  ballSpeed: number;
  parTimeSec: number;
  star2Score: number;
  star3Score: number;
  bonusChance: number;
  bricks: LevelBrickSpec[];
  walls?: LevelWallSpec[];
  bumpers?: LevelBumperSpec[];
  vortices?: LevelVortexSpec[];
}

export interface ActiveEffect {
  type: BonusType;
  remaining: number;
  duration: number;
}

export interface LevelSummary {
  levelId: number;
  levelName: string;
  mode: GameMode;
  completed: boolean;
  baseScore: number;
  timeBonus: number;
  livesBonus: number;
  comboBonus: number;
  totalLevelScore: number;
  campaignTotalScore: number;
  elapsedSec: number;
  campaignElapsedSec: number;
  maxCombo: number;
  bonusesCollected: number;
  bricksDestroyed: number;
  stars: number;
  isNewBestScore: boolean;
  isNewBestTime: boolean;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  timeSec: number;
  levelReached: number;
  completed: boolean;
  date: string;
}

export interface LevelRecord {
  bestScore: number;
  bestTimeSec: number | null;
  stars: number;
  completed: boolean;
}

export type CameraMode = 'angled' | 'top';

export interface GameSettings {
  mouseSensitivity: number; // 0.4 .. 2.5
  invertDirection: boolean;
  cameraMode: CameraMode;
  touchButtons: 'auto' | 'on' | 'off';
  sfxEnabled: boolean;
  musicEnabled: boolean;
  screenShake: boolean;
  playerName: string;
}

export interface HudSnapshot {
  mode: GameMode;
  levelId: number;
  levelName: string;
  totalLevels: number;
  score: number;
  lives: number;
  multiplier: number;
  combo: number;
  elapsedSec: number;
  bricksLeft: number;
  bricksTotal: number;
  activeEffects: ActiveEffect[];
  pointerLocked: boolean;
  hasStuckBall: boolean;
  hasLaser: boolean;
}
