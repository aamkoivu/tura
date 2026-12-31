import { sound } from './audio';
import {
  circleVsObb,
  clamp,
  closestPointOnSegment,
  EllipseTrack,
} from './ellipse';
import { colorForHp, LEVELS } from './levels';
import { storage } from './storage';
import {
  ARENA_RX,
  ARENA_RY,
  BASE_PADDLE_ARC,
  BONUS_CATALOG,
  PADDLE_INSET,
  PADDLE_THICKNESS,
  type ActiveEffect,
  type Ball,
  type BonusCapsule,
  type BonusType,
  type Brick,
  type Bumper,
  type FloatingText,
  type GameMode,
  type GameSettings,
  type HudSnapshot,
  type LaserBolt,
  type LevelDef,
  type LevelSummary,
  type Particle,
  type RimRipple,
  type Shockwave,
  type Vortex,
  type Wall,
} from './types';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onLevelComplete: (summary: LevelSummary) => void;
  onGameOver: (summary: LevelSummary) => void;
  onVictory: (summary: LevelSummary) => void;
}

const WEIGHTED_BONUSES: { type: BonusType; weight: number }[] = [
  { type: 'multiball', weight: 14 },
  { type: 'wide', weight: 12 },
  { type: 'fireball', weight: 10 },
  { type: 'twin', weight: 10 },
  { type: 'shield', weight: 10 },
  { type: 'laser', weight: 9 },
  { type: 'power', weight: 9 },
  { type: 'magnet', weight: 8 },
  { type: 'slow', weight: 8 },
  { type: 'score2x', weight: 8 },
  { type: 'score3x', weight: 5 },
  { type: 'score4x', weight: 3 },
  { type: 'life', weight: 4 },
  { type: 'shrink', weight: 5 },
  { type: 'fast', weight: 5 },
];

export class GameEngine {
  readonly track = new EllipseTrack(ARENA_RX, ARENA_RY, 1024);

  // Live renderable state
  bricks: Brick[] = [];
  walls: Wall[] = [];
  bumpers: Bumper[] = [];
  vortices: Vortex[] = [];
  balls: Ball[] = [];
  bonuses: BonusCapsule[] = [];
  lasers: LaserBolt[] = [];
  particles: Particle[] = [];
  shockwaves: Shockwave[] = [];
  rimRipples: RimRipple[] = [];
  floatingTexts: FloatingText[] = [];

  // Paddle state
  paddleS = 0;
  paddleArc = BASE_PADDLE_ARC;
  targetPaddleArc = BASE_PADDLE_ARC;
  paddleVelocity = 0; // world units / sec along track
  paddleHitFlash = 0;
  twinPaddleHitFlash = 0;
  hasTwinPaddle = false;

  // Arena visual state
  accentColor = '#38f2e6';
  shieldAlpha = 0;
  shakeTimer = 0;
  shakeIntensity = 0;
  levelTime = 0;
  globalTime = 0;
  bgStars: { x: number; y: number; r: number; phase: number; speed: number }[] =
    [];

  // Game progress
  mode: GameMode = 'arcade';
  currentLevelIndex = 0;
  currentLevelDef: LevelDef = LEVELS[0];
  isRunning = false;
  isPaused = false;
  isAttractMode = true;
  pointerLocked = false;
  private levelStarted = false;

  // Input flags
  inputLeft = false;
  inputRight = false;

  // Scoring & stats
  score = 0; // campaign total score (or single level score in level mode)
  levelScore = 0; // score earned in current level
  lives = 3;
  scoreMultiplier = 1;
  combo = 0;
  maxCombo = 0;
  bricksTotal = 0;
  bricksDestroyed = 0;
  bonusesCollected = 0;
  campaignElapsedSec = 0;
  nextExtraLifeScore = 25000;

  // Active timed effects
  effects = new Map<BonusType, ActiveEffect>();

  // Internals
  private settings: GameSettings;
  private callbacks: EngineCallbacks;
  private nextId = 1;
  private laserCooldown = 0;
  private hudTimer = 0;
  private pendingMouseDelta = 0;
  private pendingTouchDelta = 0;

  constructor(callbacks: EngineCallbacks) {
    this.callbacks = callbacks;
    this.settings = storage.getSettings();
    sound.setPreferences(this.settings.sfxEnabled, this.settings.musicEnabled);

    // Generate ambient twinkling starfield
    for (let i = 0; i < 95; i++) {
      this.bgStars.push({
        x: (Math.random() - 0.5) * 1260,
        y: (Math.random() - 0.5) * 700,
        r: 0.7 + Math.random() * 1.7,
        phase: Math.random() * Math.PI * 2,
        speed: 0.8 + Math.random() * 2.2,
      });
    }

    this.startAttractMode();
  }

  refreshSettings(settings: GameSettings): void {
    this.settings = settings;
    sound.setPreferences(settings.sfxEnabled, settings.musicEnabled);
    if (this.isRunning && !this.isPaused && settings.musicEnabled) {
      sound.startMusic();
    } else if (!settings.musicEnabled) {
      sound.stopMusic();
    }
  }

  startAttractMode(): void {
    this.isAttractMode = true;
    this.isRunning = false;
    this.isPaused = false;
    sound.stopMusic();
    this.loadLevelDef(LEVELS[1], true);
    this.launchStuckBalls();
    // Add a second ball for lively attract demo
    if (this.balls.length === 1) {
      this.spawnExtraBalls(1);
    }
  }

  startArcade(): void {
    this.isAttractMode = false;
    this.mode = 'arcade';
    this.currentLevelIndex = 0;
    this.score = 0;
    this.lives = 3;
    this.campaignElapsedSec = 0;
    this.nextExtraLifeScore = 25000;
    this.isRunning = true;
    this.isPaused = false;
    this.loadLevelDef(LEVELS[0], false);
    if (this.settings.musicEnabled) sound.startMusic();
    this.emitHud();
  }

  startSingleLevel(levelId: number): void {
    const idx = LEVELS.findIndex((l) => l.id === levelId);
    this.isAttractMode = false;
    this.mode = 'level';
    this.currentLevelIndex = idx >= 0 ? idx : 0;
    this.score = 0;
    this.lives = 3;
    this.campaignElapsedSec = 0;
    this.nextExtraLifeScore = 25000;
    this.isRunning = true;
    this.isPaused = false;
    this.loadLevelDef(LEVELS[this.currentLevelIndex], false);
    if (this.settings.musicEnabled) sound.startMusic();
    this.emitHud();
  }

  startNextLevel(): void {
    if (this.currentLevelIndex + 1 < LEVELS.length) {
      this.currentLevelIndex++;
      this.isRunning = true;
      this.isPaused = false;
      this.loadLevelDef(LEVELS[this.currentLevelIndex], false);
      if (this.settings.musicEnabled) sound.startMusic();
      this.emitHud();
    }
  }

  retryCurrentLevel(): void {
    if (this.mode === 'arcade') {
      this.startArcade();
    } else {
      this.startSingleLevel(LEVELS[this.currentLevelIndex].id);
    }
  }

  setPaused(paused: boolean): void {
    if (!this.isRunning) return;
    this.isPaused = paused;
    this.inputLeft = false;
    this.inputRight = false;
    if (paused) {
      sound.stopMusic();
    } else if (this.settings.musicEnabled) {
      sound.startMusic();
    }
    this.emitHud();
  }

  setPointerLocked(locked: boolean): void {
    this.pointerLocked = locked;
    this.emitHud();
  }

  queueMouseMove(dx: number): void {
    if (!this.isRunning || this.isPaused) return;
    this.pendingMouseDelta += dx;
  }

  queueTouchMove(dx: number): void {
    if (!this.isRunning || this.isPaused) return;
    this.pendingTouchDelta += dx;
  }

  triggerAction(): void {
    if (!this.isRunning || this.isPaused) return;
    sound.unlock();
    const hadStuck = this.balls.some((b) => b.stuck);
    if (hadStuck) {
      this.launchStuckBalls();
    } else if (this.effects.has('laser') && this.laserCooldown <= 0) {
      this.fireLasers();
    }
  }

  private loadLevelDef(def: LevelDef, isDemo: boolean): void {
    this.currentLevelDef = def;
    this.accentColor = def.accentColor;
    this.bricks = [];
    this.walls = [];
    this.bumpers = [];
    this.vortices = [];
    this.balls = [];
    this.bonuses = [];
    this.lasers = [];
    this.particles = [];
    this.shockwaves = [];
    this.rimRipples = [];
    this.floatingTexts = [];
    this.effects.clear();

    this.paddleS = this.track.perimeter * 0.25; // bottom center of oval
    this.paddleArc = BASE_PADDLE_ARC;
    this.targetPaddleArc = BASE_PADDLE_ARC;
    this.paddleVelocity = 0;
    this.hasTwinPaddle = false;
    this.shieldAlpha = 0;
    this.levelTime = 0;
    this.levelStarted = false;
    this.levelScore = 0;
    this.scoreMultiplier = 1;
    this.combo = 0;
    this.maxCombo = 0;
    this.bricksDestroyed = 0;
    this.bonusesCollected = 0;
    this.laserCooldown = 0;

    for (const spec of def.bricks) {
      const kind = spec.kind ?? 'normal';
      const color =
        spec.color ??
        (kind === 'nova'
          ? '#ff6b2b'
          : kind === 'prism'
            ? '#38f2e6'
            : kind === 'boss'
              ? '#f43f5e'
              : colorForHp(spec.hp));

      this.bricks.push({
        id: this.nextId++,
        x: spec.x,
        y: spec.y,
        baseX: spec.x,
        baseY: spec.y,
        w: spec.w ?? 42,
        h: spec.h ?? 24,
        angle: spec.angle ?? 0,
        hp: spec.hp,
        maxHp: spec.hp,
        kind,
        color,
        hitFlash: 0,
        pulsePhase: Math.random() * Math.PI * 2,
        motion: spec.motion ? { ...spec.motion } : undefined,
        bonusDrop: spec.bonusDrop,
      });
    }

    this.bricksTotal = this.bricks.length;

    if (def.walls) {
      for (const w of def.walls) {
        this.walls.push({
          x: w.x,
          y: w.y,
          w: w.w,
          h: w.h,
          angle: w.angle ?? 0,
          color: w.color ?? '#94a3b8',
          hitFlash: 0,
        });
      }
    }

    if (def.bumpers) {
      for (const b of def.bumpers) {
        this.bumpers.push({
          x: b.x,
          y: b.y,
          radius: b.radius,
          color: b.color ?? '#38f2e6',
          hitFlash: 0,
          points: b.points ?? 100,
        });
      }
    }

    if (def.vortices) {
      for (const v of def.vortices) {
        this.vortices.push({
          x: v.x,
          y: v.y,
          radius: v.radius ?? 22,
          influenceRadius: v.influenceRadius ?? 190,
          strength: v.strength,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }

    this.spawnStuckBall(isDemo);
  }

  private spawnStuckBall(autoReady = false): void {
    const sample = this.track.sampleAtS(this.paddleS, PADDLE_INSET + 17);
    const speed = this.getEffectiveBallSpeed();
    this.balls.push({
      id: this.nextId++,
      x: sample.x,
      y: sample.y,
      vx: sample.nx * speed,
      vy: sample.ny * speed,
      radius: 8.5,
      speed,
      stuck: !autoReady,
      stuckOffset: 0,
      stuckPaddle: 0,
      trail: [],
      timeSinceHit: 0,
      hitFlash: 0,
    });
  }

  private launchStuckBalls(): void {
    let launched = false;
    for (const ball of this.balls) {
      if (!ball.stuck) continue;
      const baseS =
        ball.stuckPaddle === 1
          ? this.track.wrapS(this.paddleS + this.track.perimeter * 0.5)
          : this.paddleS;
      const s = baseS + ball.stuckOffset * (this.paddleArc * 0.5);
      const sample = this.track.sampleAtS(s, PADDLE_INSET + 16);
      const defl = ball.stuckOffset * 0.45;
      const cos = Math.cos(defl);
      const sin = Math.sin(defl);
      const dx = sample.nx * cos - sample.ny * sin;
      const dy = sample.nx * sin + sample.ny * cos;
      const speed = this.getEffectiveBallSpeed();
      ball.vx = dx * speed;
      ball.vy = dy * speed;
      ball.stuck = false;
      ball.timeSinceHit = 0;
      launched = true;
    }
    if (launched && !this.isAttractMode) {
      this.levelStarted = true;
      sound.playPaddleHit(0);
    }
  }

  private getEffectiveBallSpeed(): number {
    let speed = this.currentLevelDef.ballSpeed;
    if (this.effects.has('slow')) speed *= 0.72;
    if (this.effects.has('fast')) speed *= 1.3;
    return speed;
  }

  private getHazardScoreFactor(): number {
    let factor = 1;
    if (this.effects.has('shrink')) factor += 0.5;
    if (this.effects.has('fast')) factor += 0.5;
    return factor;
  }

  update(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.globalTime += dt;

    if (!this.isAttractMode && (!this.isRunning || this.isPaused)) {
      return;
    }

    if (this.isAttractMode) {
      this.updateAttractAI(dt);
    } else if (this.isRunning) {
      if (this.levelStarted) {
        this.levelTime += dt;
        if (this.mode === 'arcade') {
          this.campaignElapsedSec += dt;
        }
      }
      this.updatePlayerPaddle(dt);
    }

    // Smoothly interpolate paddle arc size
    this.targetPaddleArc = BASE_PADDLE_ARC;
    if (this.effects.has('wide')) this.targetPaddleArc *= 1.42;
    if (this.effects.has('shrink')) this.targetPaddleArc *= 0.68;
    this.paddleArc += (this.targetPaddleArc - this.paddleArc) * Math.min(1, dt * 10);
    this.hasTwinPaddle = this.effects.has('twin');

    // Update shield visual alpha
    const targetShield = this.effects.has('shield') ? 1 : 0;
    this.shieldAlpha += (targetShield - this.shieldAlpha) * Math.min(1, dt * 7);

    // Update active effects timers
    for (const [type, eff] of this.effects.entries()) {
      eff.remaining -= dt;
      if (eff.remaining <= 0) {
        this.effects.delete(type);
        if (type === 'magnet') {
          this.launchStuckBalls();
        }
      }
    }

    // Auto-pulse lasers while active (plus player can click to fire faster)
    if (this.laserCooldown > 0) this.laserCooldown -= dt;
    if (this.effects.has('laser') && this.laserCooldown <= 0 && !this.isAttractMode) {
      this.fireLasers();
    }

    // Update moving bricks & decay hit flashes
    for (const brick of this.bricks) {
      brick.pulsePhase += dt * 3.2;
      if (brick.hitFlash > 0) brick.hitFlash = Math.max(0, brick.hitFlash - dt * 5);
      if (brick.motion) {
        if (brick.motion.type === 'orbit') {
          const speed = brick.motion.orbitSpeed ?? 0.5;
          const nextAngle = (brick.motion.orbitAngle ?? 0) + speed * dt;
          brick.motion.orbitAngle = nextAngle;
          const cx = brick.motion.cx ?? 0;
          const cy = brick.motion.cy ?? 0;
          const rx = brick.motion.orbitRx ?? 120;
          const ry = brick.motion.orbitRy ?? 80;
          brick.x = cx + Math.cos(nextAngle) * rx;
          brick.y = cy + Math.sin(nextAngle) * ry;
          if (brick.motion.rotateWithOrbit) {
            brick.angle = Math.atan2(
              ry * Math.cos(nextAngle),
              -rx * Math.sin(nextAngle)
            );
          }
        } else if (brick.motion.type === 'oscillate') {
          const freq = brick.motion.freq ?? 1.2;
          const phase = brick.motion.phase ?? 0;
          const s = Math.sin(this.levelTime * freq + phase);
          brick.x = brick.baseX + (brick.motion.ampX ?? 0) * s;
          brick.y = brick.baseY + (brick.motion.ampY ?? 0) * s;
        }
      }
    }

    for (const wall of this.walls) {
      if (wall.hitFlash > 0) wall.hitFlash = Math.max(0, wall.hitFlash - dt * 5);
    }
    for (const bumper of this.bumpers) {
      if (bumper.hitFlash > 0) bumper.hitFlash = Math.max(0, bumper.hitFlash - dt * 5);
    }
    for (const vortex of this.vortices) {
      vortex.phase += dt * (vortex.strength > 0 ? 3.2 : -3.6);
    }

    if (this.paddleHitFlash > 0)
      this.paddleHitFlash = Math.max(0, this.paddleHitFlash - dt * 5);
    if (this.twinPaddleHitFlash > 0)
      this.twinPaddleHitFlash = Math.max(0, this.twinPaddleHitFlash - dt * 5);

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    // Sub-stepped ball & laser simulation to guarantee zero tunneling
    const substeps = 5;
    const subDt = dt / substeps;
    for (let s = 0; s < substeps; s++) {
      this.stepBalls(subDt);
      if (!this.isAttractMode && (!this.isRunning || this.bricks.length === 0)) {
        break;
      }
      this.stepLasers(subDt);
      if (!this.isAttractMode && (!this.isRunning || this.bricks.length === 0)) {
        break;
      }
    }

    // Check level complete immediately before updating bonuses or anything else
    if (!this.isAttractMode && this.isRunning && this.bricks.length === 0) {
      this.handleLevelCleared();
      return;
    }

    this.updateBonuses(dt);
    this.updateEffectsVisuals(dt);

    // Check attract mode loop reset
    if (this.isAttractMode) {
      if (this.bricks.length <= 2 || this.balls.length === 0) {
        const nextIdx = (this.currentLevelIndex + 1) % 6;
        this.currentLevelIndex = nextIdx;
        this.loadLevelDef(LEVELS[nextIdx], true);
        this.launchStuckBalls();
        this.spawnExtraBalls(1);
      }
      return;
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private updatePlayerPaddle(dt: number): void {
    // Default: moving Right moves paddle right along bottom of oval (counter-clockwise => negative s)
    const dirSign = this.settings.invertDirection ? 1 : -1;

    // Paddle mass scales gently with paddle length (wider = slightly heavier, narrower = nimbler)
    const mass = 0.72 + 0.28 * (this.paddleArc / BASE_PADDLE_ARC);
    // Viscous damping rate (1/s): smooth physical glide that settles cleanly without drifting forever
    const damping = 8.5;
    const maxSpeed = 3600;

    // Non-linear flick boost: slow precision movements stay at exact 1.0x feel,
    // while fast flicks scale progressively up to 2.6x for crisp cross-oval saves.
    const computeFlickBoost = (delta: number): number => {
      const rate = Math.abs(delta) / Math.max(dt, 0.004); // input px / sec
      const excess = Math.max(0, rate - 220);
      return 1 + Math.min(1.6, Math.pow(excess / 1150, 1.15));
    };

    // Mouse & touch movement act as tangential impulses/forces on the paddle mass
    let impulse = 0;
    if (this.pendingMouseDelta !== 0) {
      const boost = computeFlickBoost(this.pendingMouseDelta);
      impulse +=
        this.pendingMouseDelta *
        13.5 *
        boost *
        this.settings.mouseSensitivity *
        dirSign;
      this.pendingMouseDelta = 0;
    }
    if (this.pendingTouchDelta !== 0) {
      const boost = computeFlickBoost(this.pendingTouchDelta);
      impulse +=
        this.pendingTouchDelta *
        16.5 *
        boost *
        this.settings.mouseSensitivity *
        dirSign;
      this.pendingTouchDelta = 0;
    }

    if (impulse !== 0) {
      // Extra braking authority when actively reversing direction for crisp stops & flick-turns
      const reversing =
        Math.abs(this.paddleVelocity) > 40 &&
        Math.sign(impulse) !== Math.sign(this.paddleVelocity);
      const effectiveImpulse = reversing ? impulse * 1.45 : impulse;
      this.paddleVelocity = clamp(
        this.paddleVelocity + effectiveImpulse / mass,
        -maxSpeed,
        maxSpeed
      );
    }

    // Keyboard & on-screen touch buttons apply continuous tangential thrust force
    const keyDir = (this.inputRight ? 1 : 0) - (this.inputLeft ? 1 : 0);
    let accel = 0;
    if (keyDir !== 0) {
      const thrustDir = keyDir * dirSign;
      const reversing =
        Math.abs(this.paddleVelocity) > 40 &&
        Math.sign(thrustDir) !== Math.sign(this.paddleVelocity);
      const force = thrustDir * (reversing ? 14200 : 9400);
      accel = force / mass;
    }

    // Exact frame-rate-independent integration of dv/dt = accel - damping * v
    const decay = Math.exp(-damping * dt);
    const v0 = this.paddleVelocity;
    const vInf = accel / damping;
    const vNext = clamp(vInf + (v0 - vInf) * decay, -maxSpeed, maxSpeed);
    const ds = vInf * dt + ((v0 - vInf) / damping) * (1 - decay);

    this.paddleVelocity = Math.abs(vNext) < 1.5 && accel === 0 ? 0 : vNext;

    if (Math.abs(ds) > 1e-4) {
      this.paddleS = this.track.wrapS(this.paddleS + ds);

      // Thruster embers & occasional rail welding sparks when gliding swiftly
      if (Math.abs(this.paddleVelocity) > 420 && Math.random() < 0.72) {
        const edgeSign = this.paddleVelocity > 0 ? -1 : 1;
        const edgeSample = this.track.sampleAtS(
          this.paddleS + edgeSign * this.paddleArc * 0.48,
          PADDLE_INSET + 2
        );
        const fastFlick = Math.abs(this.paddleVelocity) > 1050;
        const spd = 75 + Math.random() * 140;
        const spread = (Math.random() - 0.5) * 0.55;
        const bx = -edgeSample.tx * Math.sign(this.paddleVelocity);
        const by = -edgeSample.ty * Math.sign(this.paddleVelocity);
        const cos = Math.cos(spread);
        const sin = Math.sin(spread);
        this.particles.push({
          x: edgeSample.x,
          y: edgeSample.y,
          z: 8 + Math.random() * 6,
          vx: (bx * cos - by * sin) * spd,
          vy: (bx * sin + by * cos) * spd,
          vz: 40 + Math.random() * 90,
          gravity: 420,
          size: fastFlick ? 2.4 : 1.9,
          color: fastFlick && Math.random() < 0.65 ? '#ff9f2e' : '#22e6f2',
          alpha: 0.95,
          life: 0.24 + Math.random() * 0.16,
          maxLife: 0.4,
          drag: 0.94,
          shape: 'spark',
          rotation: 0,
          rotSpeed: 0,
        });
      }
    }
  }

  private updateAttractAI(dt: number): void {
    // Track whichever ball is closest to escaping the oval
    let targetBall: Ball | null = null;
    let bestNorm = -1;
    for (const ball of this.balls) {
      const n = this.track.normalizedRadiusSq(ball.x, ball.y);
      if (n > bestNorm) {
        bestNorm = n;
        targetBall = ball;
      }
    }
    if (!targetBall) return;

    const targetS = this.track.pointToS(
      targetBall.x + targetBall.vx * 0.14,
      targetBall.y + targetBall.vy * 0.14
    );
    let diff = targetS - this.paddleS;
    const halfP = this.track.perimeter * 0.5;
    if (diff > halfP) diff -= this.track.perimeter;
    if (diff < -halfP) diff += this.track.perimeter;

    const maxStep = 640 * dt;
    const step = clamp(diff * 6 * dt, -maxStep, maxStep);
    this.paddleS = this.track.wrapS(this.paddleS + step);
    this.paddleVelocity = step / Math.max(dt, 0.001);
  }

  private stepBalls(dt: number): void {
    const targetSpeed = this.getEffectiveBallSpeed();
    const isFireball = this.effects.has('fireball');
    const isPower = this.effects.has('power');
    const isMagnet = this.effects.has('magnet');
    const isShield = this.effects.has('shield');

    const mainPaddle = this.track.buildPaddleArc(
      this.paddleS,
      this.paddleArc,
      PADDLE_INSET + PADDLE_THICKNESS * 0.5,
      14
    );
    const twinPaddle = this.hasTwinPaddle
      ? this.track.buildPaddleArc(
          this.track.wrapS(this.paddleS + this.track.perimeter * 0.5),
          this.paddleArc,
          PADDLE_INSET + PADDLE_THICKNESS * 0.5,
          14
        )
      : null;

    const lostBalls: Ball[] = [];

    for (const ball of this.balls) {
      if (ball.hitFlash > 0) ball.hitFlash = Math.max(0, ball.hitFlash - dt * 6);

      if (ball.stuck) {
        const baseS =
          ball.stuckPaddle === 1
            ? this.track.wrapS(this.paddleS + this.track.perimeter * 0.5)
            : this.paddleS;
        const s = baseS + ball.stuckOffset * (this.paddleArc * 0.5);
        const sample = this.track.sampleAtS(
          s,
          PADDLE_INSET + PADDLE_THICKNESS + ball.radius + 3
        );
        ball.x = sample.x;
        ball.y = sample.y;
        ball.trail.length = 0;
        continue;
      }

      // Apply vortex forces
      for (const v of this.vortices) {
        const dx = v.x - ball.x;
        const dy = v.y - ball.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 8 && dist < v.influenceRadius) {
          const falloff = 1 - dist / v.influenceRadius;
          const force = v.strength * falloff * falloff;
          // Radial pull/push + slight swirl tangent
          const rx = dx / dist;
          const ry = dy / dist;
          const swx = -ry * 0.25;
          const swy = rx * 0.25;
          ball.vx += (rx * force + swx * Math.abs(force)) * dt;
          ball.vy += (ry * force + swy * Math.abs(force)) * dt;
        }
      }

      // Normalize speed smoothly toward targetSpeed
      const curSpd = Math.hypot(ball.vx, ball.vy) || 1;
      const newSpd = curSpd + (targetSpeed - curSpd) * Math.min(1, dt * 8);
      ball.vx = (ball.vx / curSpd) * newSpd;
      ball.vy = (ball.vy / curSpd) * newSpd;
      ball.speed = newSpd;

      // Move
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.timeSinceHit += dt;

      // Record trail
      if (
        ball.trail.length === 0 ||
        Math.hypot(
          ball.x - ball.trail[ball.trail.length - 1].x,
          ball.y - ball.trail[ball.trail.length - 1].y
        ) > 5
      ) {
        ball.trail.push({ x: ball.x, y: ball.y });
        if (ball.trail.length > 14) ball.trail.shift();
      }

      // Continuous molten welding-spark comet tail (crisp directional spark shower!)
      const sparkProb = isFireball ? 0.52 : 0.28;
      if (Math.random() < sparkProb && this.particles.length < 420) {
        const spread = (Math.random() - 0.5) * (isFireball ? 0.85 : 0.44);
        const backAng = Math.atan2(-ball.vy, -ball.vx) + spread;
        const spd = 65 + Math.random() * (isFireball ? 170 : 120);
        const life = isFireball
          ? 0.22 + Math.random() * 0.24
          : 0.16 + Math.random() * 0.2;
        this.particles.push({
          x: ball.x + (Math.random() - 0.5) * 5,
          y: ball.y + (Math.random() - 0.5) * 5,
          z: 10 + Math.random() * 5,
          vx: Math.cos(backAng) * spd,
          vy: Math.sin(backAng) * spd,
          vz: 22 + Math.random() * 75,
          gravity: 480,
          size: isFireball ? 2.4 + Math.random() * 2.0 : 1.4 + Math.random() * 1.3,
          color:
            Math.random() < 0.32
              ? '#fff6cc'
              : isFireball
                ? '#ff5e14'
                : isPower
                  ? '#fb7185'
                  : '#ffa12e',
          alpha: 1,
          life,
          maxLife: life,
          drag: 0.94,
          shape: 'spark',
          rotation: backAng,
          rotSpeed: 0,
        });
      }

      // 1. Paddle collision (main + twin)
      this.checkPaddleCollision(ball, mainPaddle, 0, isMagnet);
      if (twinPaddle && !ball.stuck) {
        this.checkPaddleCollision(ball, twinPaddle, 1, isMagnet);
      }
      if (ball.stuck) continue;

      // 2. Indestructible walls
      for (const wall of this.walls) {
        const hit = circleVsObb(
          ball.x,
          ball.y,
          ball.radius,
          wall.x,
          wall.y,
          wall.w,
          wall.h,
          wall.angle
        );
        if (hit) {
          ball.x += hit.nx * (hit.penetration + 0.5);
          ball.y += hit.ny * (hit.penetration + 0.5);
          const dot = ball.vx * hit.nx + ball.vy * hit.ny;
          if (dot < 0) {
            ball.vx -= 2 * dot * hit.nx;
            ball.vy -= 2 * dot * hit.ny;
          }
          wall.hitFlash = 1;
          ball.hitFlash = 0.7;
          this.spawnSparks(hit.contactX, hit.contactY, '#cbd5e1', 7);
          if (!this.isAttractMode) sound.playWallHit();
        }
      }

      // 3. Pinball bumpers
      for (const bumper of this.bumpers) {
        const dx = ball.x - bumper.x;
        const dy = ball.y - bumper.y;
        const dist = Math.hypot(dx, dy);
        const minDist = ball.radius + bumper.radius;
        if (dist < minDist && dist > 1e-5) {
          const nx = dx / dist;
          const ny = dy / dist;
          ball.x = bumper.x + nx * (minDist + 1);
          ball.y = bumper.y + ny * (minDist + 1);
          const boostSpeed = ball.speed * 1.12;
          ball.vx = nx * boostSpeed;
          ball.vy = ny * boostSpeed;
          bumper.hitFlash = 1;
          ball.hitFlash = 1;
          ball.timeSinceHit = 0;
          this.shockwaves.push({
            x: bumper.x,
            y: bumper.y,
            radius: bumper.radius,
            maxRadius: bumper.radius + 32,
            color: bumper.color,
            alpha: 0.9,
            lineWidth: 3,
          });
          this.spawnSparks(bumper.x + nx * bumper.radius, bumper.y + ny * bumper.radius, bumper.color, 10);
          if (!this.isAttractMode) {
            sound.playBumper();
            this.addScore(bumper.points, bumper.x, bumper.y - 16, bumper.color, false);
          }
        }
      }

      // 4. Bricks collision (iterate over snapshot because Nova explosions can remove multiple bricks mid-loop)
      for (const brick of [...this.bricks]) {
        if (brick.hp <= 0 || !this.bricks.includes(brick)) continue;
        const hit = circleVsObb(
          ball.x,
          ball.y,
          ball.radius,
          brick.x,
          brick.y,
          brick.w,
          brick.h,
          brick.angle
        );
        if (!hit) continue;

        const dmg = isFireball ? 3 : isPower ? 2 : 1;
        const willDestroy = brick.hp <= dmg;

        // Fireball pierces straight through destroyed bricks!
        if (!(isFireball && willDestroy)) {
          ball.x += hit.nx * (hit.penetration + 0.5);
          ball.y += hit.ny * (hit.penetration + 0.5);
          const dot = ball.vx * hit.nx + ball.vy * hit.ny;
          if (dot < 0) {
            ball.vx -= 2 * dot * hit.nx;
            ball.vy -= 2 * dot * hit.ny;
          }
        }

        ball.timeSinceHit = 0;
        ball.hitFlash = 1;
        this.damageBrick(brick, dmg, hit.contactX, hit.contactY);

        if (!isFireball) break; // only one brick bounce per substep for normal ball
      }

      // 5. Anti-stuck gentle nudge if ball loops without hitting bricks/paddle
      if (ball.timeSinceHit > 8.5) {
        ball.timeSinceHit = 4;
        const toCenterX = -ball.x;
        const toCenterY = -ball.y;
        const len = Math.hypot(toCenterX, toCenterY) || 1;
        ball.vx += (toCenterX / len) * 90;
        ball.vy += (toCenterY / len) * 90;
      }

      // 6. Outer oval boundary check
      const rimNormSq = this.track.normalizedRadiusSq(
        ball.x,
        ball.y,
        -ball.radius * 0.4
      );
      if (rimNormSq >= 1.0) {
        const hitS = this.track.pointToS(ball.x, ball.y);
        if (isShield) {
          // Bounce cleanly off the golden shield rim!
          const n = this.track.inwardNormalAtPoint(ball.x, ball.y);
          const dot = ball.vx * n.x + ball.vy * n.y;
          if (dot < 0) {
            ball.vx -= 2 * dot * n.x;
            ball.vy -= 2 * dot * n.y;
          }
          // Pull ball slightly inside
          const rimPt = this.track.sampleAtS(hitS, ball.radius + 4);
          ball.x = rimPt.x;
          ball.y = rimPt.y;
          this.rimRipples.push({
            s: hitS,
            spread: 14,
            maxSpread: 120,
            color: '#facc15',
            alpha: 1,
          });
          this.spawnSparks(ball.x, ball.y, '#facc15', 10);
          if (!this.isAttractMode) sound.playShieldBounce();
        } else if (
          this.track.normalizedRadiusSq(ball.x, ball.y, ball.radius + 10) >= 1.0
        ) {
          lostBalls.push(ball);
          this.rimRipples.push({
            s: hitS,
            spread: 18,
            maxSpread: 160,
            color: '#ef4444',
            alpha: 1,
          });
          this.spawnSparks(ball.x, ball.y, '#ef4444', 18);
        }
      }
    }

    if (lostBalls.length > 0) {
      for (const lb of lostBalls) {
        const idx = this.balls.indexOf(lb);
        if (idx >= 0) this.balls.splice(idx, 1);
      }

      if (!this.isAttractMode && this.balls.length === 0) {
        this.handleLastBallLost();
      }
    }
  }

  private checkPaddleCollision(
    ball: Ball,
    paddle: {
      pts: { x: number; y: number }[];
      normals: { x: number; y: number }[];
      tValues: number[];
    },
    paddleIdx: 0 | 1,
    isMagnet: boolean
  ): void {
    let bestDistSq = Infinity;
    let bestX = 0;
    let bestY = 0;
    let bestSeg = 0;
    let bestT = 0;

    for (let i = 0; i < paddle.pts.length - 1; i++) {
      const a = paddle.pts[i];
      const b = paddle.pts[i + 1];
      const res = closestPointOnSegment(ball.x, ball.y, a.x, a.y, b.x, b.y);
      if (res.distSq < bestDistSq) {
        bestDistSq = res.distSq;
        bestX = res.x;
        bestY = res.y;
        bestSeg = i;
        bestT = res.t;
      }
    }

    const hitRadius = ball.radius + PADDLE_THICKNESS * 0.55;
    if (bestDistSq > hitRadius * hitRadius) return;

    const nA = paddle.normals[bestSeg];
    const nB = paddle.normals[bestSeg + 1];
    let nx = nA.x + (nB.x - nA.x) * bestT;
    let ny = nA.y + (nB.y - nA.y) * bestT;
    const nLen = Math.hypot(nx, ny) || 1;
    nx /= nLen;
    ny /= nLen;

    // Only bounce if ball is approaching the paddle from inside (moving outward)
    const dot = ball.vx * nx + ball.vy * ny;
    if (dot > 40) return;

    const offsetNorm =
      paddle.tValues[bestSeg] +
      (paddle.tValues[bestSeg + 1] - paddle.tValues[bestSeg]) * bestT;

    // Compute inward tangent along increasing s
    const tx = -ny;
    const ty = nx;

    // Blend reflection with intentional paddle-edge aiming & subtle paddle spin
    const aimAngle = offsetNorm * 0.72 + clamp(this.paddleVelocity * 0.00028, -0.22, 0.22);
    const cos = Math.cos(aimAngle);
    const sin = Math.sin(aimAngle);
    let outX = nx * cos + tx * sin;
    let outY = ny * cos + ty * sin;

    // Mix 30% natural specular reflection with 70% crisp paddle-aimed vector
    const refX = (ball.vx - 2 * dot * nx) / (ball.speed || 1);
    const refY = (ball.vy - 2 * dot * ny) / (ball.speed || 1);
    outX = outX * 0.74 + refX * 0.26;
    outY = outY * 0.74 + refY * 0.26;

    // Guarantee strongly inward component so ball never skims out the oval
    const outDotN = outX * nx + outY * ny;
    if (outDotN < 0.42) {
      outX += nx * (0.42 - outDotN);
      outY += ny * (0.42 - outDotN);
    }
    const outLen = Math.hypot(outX, outY) || 1;
    outX /= outLen;
    outY /= outLen;

    // Reposition ball cleanly inside paddle
    ball.x = bestX + nx * (hitRadius + 1.5);
    ball.y = bestY + ny * (hitRadius + 1.5);
    ball.vx = outX * ball.speed;
    ball.vy = outY * ball.speed;
    ball.timeSinceHit = 0;
    ball.hitFlash = 1;

    if (paddleIdx === 0) this.paddleHitFlash = 1;
    else this.twinPaddleHitFlash = 1;

    this.combo = 0;

    const hitS = this.track.pointToS(bestX, bestY);
    this.rimRipples.push({
      s: hitS,
      spread: 12,
      maxSpread: 90,
      color: paddleIdx === 0 ? '#38f2e6' : '#38bdf8',
      alpha: 0.75,
    });
    this.spawnSparks(bestX, bestY, '#38f2e6', 8);

    if (!this.isAttractMode) {
      sound.playPaddleHit(offsetNorm);
      if (isMagnet) {
        ball.stuck = true;
        ball.stuckOffset = clamp(offsetNorm, -0.65, 0.65);
        ball.stuckPaddle = paddleIdx;
      }
    }
  }

  private fireLasers(): void {
    this.laserCooldown = 0.34;
    const tips = [-0.42, 0.42];
    const paddleCenters = this.hasTwinPaddle
      ? [this.paddleS, this.track.wrapS(this.paddleS + this.track.perimeter * 0.5)]
      : [this.paddleS];

    for (const centerS of paddleCenters) {
      for (const tip of tips) {
        const sample = this.track.sampleAtS(
          centerS + tip * this.paddleArc,
          PADDLE_INSET + PADDLE_THICKNESS + 6
        );
        this.lasers.push({
          x: sample.x,
          y: sample.y,
          vx: sample.nx * 780,
          vy: sample.ny * 780,
          life: 1.4,
          color: '#f43f5e',
        });
      }
    }
    sound.playLaser();
  }

  private stepLasers(dt: number): void {
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const bolt = this.lasers[i];
      bolt.x += bolt.vx * dt;
      bolt.y += bolt.vy * dt;
      bolt.life -= dt;

      if (
        bolt.life <= 0 ||
        this.track.normalizedRadiusSq(bolt.x, bolt.y, -4) >= 1.0
      ) {
        this.lasers.splice(i, 1);
        continue;
      }

      // Check walls
      let hitSolid = false;
      for (const wall of this.walls) {
        if (circleVsObb(bolt.x, bolt.y, 4, wall.x, wall.y, wall.w, wall.h, wall.angle)) {
          wall.hitFlash = 0.8;
          this.spawnSparks(bolt.x, bolt.y, '#f43f5e', 5);
          hitSolid = true;
          break;
        }
      }
      if (hitSolid) {
        this.lasers.splice(i, 1);
        continue;
      }

      // Check bricks (safe snapshot in case of chain explosions)
      for (const brick of [...this.bricks]) {
        if (brick.hp <= 0 || !this.bricks.includes(brick)) continue;
        const hit = circleVsObb(
          bolt.x,
          bolt.y,
          5,
          brick.x,
          brick.y,
          brick.w,
          brick.h,
          brick.angle
        );
        if (hit) {
          this.damageBrick(brick, 1, bolt.x, bolt.y);
          this.lasers.splice(i, 1);
          break;
        }
      }
    }
  }

  private damageBrick(
    brick: Brick,
    damage: number,
    contactX: number,
    contactY: number
  ): void {
    brick.hp -= damage;
    brick.hitFlash = 1;

    if (brick.hp > 0) {
      if (brick.kind === 'normal') {
        brick.color = colorForHp(brick.hp);
      }
      this.spawnSparks(contactX, contactY, brick.color, 6);
      if (!this.isAttractMode) {
        sound.playBrickHit(this.combo, false);
        this.addScore(25, contactX, contactY, brick.color, false);
      }
      return;
    }

    // Brick destroyed!
    const idx = this.bricks.indexOf(brick);
    if (idx < 0) return;
    this.bricks.splice(idx, 1);
    this.bricksDestroyed++;
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const basePts =
      brick.kind === 'boss'
        ? 1500
        : brick.kind === 'nova'
          ? 220
          : brick.kind === 'prism'
            ? 250
            : 80 + brick.maxHp * 35;

    const comboFactor = 1 + Math.min(this.combo - 1, 12) * 0.12;
    const pts = Math.round(basePts * comboFactor);

    this.spawnBrickDebris(brick);
    this.shockwaves.push({
      x: brick.x,
      y: brick.y,
      radius: 10,
      maxRadius: brick.kind === 'boss' ? 170 : brick.kind === 'nova' ? 128 : 48,
      color: brick.color,
      alpha: 0.95,
      lineWidth: brick.kind === 'nova' || brick.kind === 'boss' ? 4 : 2,
    });

    if (!this.isAttractMode) {
      sound.playBrickHit(this.combo, true);
      this.addScore(pts, brick.x, brick.y, brick.color, true);
      if (this.combo >= 3 && this.combo % 3 === 0) {
        this.floatingTexts.push({
          x: brick.x,
          y: brick.y - 24,
          vy: -48,
          text: `COMBO x${this.combo}!`,
          color: '#facc15',
          scale: 1.15,
          life: 0.95,
          maxLife: 0.95,
        });
      }
    }

    if (brick.kind === 'boss') {
      this.triggerShake(12, 0.35);
      if (!this.isAttractMode) sound.playExplosion();
    }

    // Nova chain-reaction explosion!
    if (brick.kind === 'nova') {
      this.triggerShake(8, 0.24);
      if (!this.isAttractMode) sound.playExplosion();
      const blastRadius = 122;
      const victims = this.bricks.filter(
        (other) => Math.hypot(other.x - brick.x, other.y - brick.y) <= blastRadius
      );
      for (const victim of victims) {
        if (this.bricks.includes(victim)) {
          this.damageBrick(victim, 2, victim.x, victim.y);
        }
      }
    }

    // Bonus capsule drop
    if (!this.isAttractMode) {
      if (brick.bonusDrop) {
        this.spawnBonus(brick.x, brick.y, brick.bonusDrop);
      } else if (brick.kind === 'prism') {
        this.spawnBonus(brick.x, brick.y, this.rollBonus(false));
      } else if (Math.random() < this.currentLevelDef.bonusChance) {
        this.spawnBonus(brick.x, brick.y, this.rollBonus(true));
      }
    }
  }

  private rollBonus(allowHazard: boolean): BonusType {
    const pool = allowHazard
      ? WEIGHTED_BONUSES
      : WEIGHTED_BONUSES.filter((b) => !BONUS_CATALOG[b.type].isHazard);
    const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
    let r = Math.random() * totalWeight;
    for (const item of pool) {
      r -= item.weight;
      if (r <= 0) return item.type;
    }
    return 'multiball';
  }

  private spawnBonus(x: number, y: number, type: BonusType): void {
    // Drift outward from brick toward the oval rim
    let angle = Math.atan2(y, x);
    if (Math.hypot(x, y) < 20) {
      angle = Math.random() * Math.PI * 2;
    } else {
      angle += (Math.random() - 0.5) * 0.7;
    }
    const speed = 118 + Math.random() * 28;
    this.bonuses.push({
      id: this.nextId++,
      type,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 15,
      age: 0,
      rotation: 0,
    });
  }

  private updateBonuses(dt: number): void {
    const isMagnet = this.effects.has('magnet');
    const mainSample = this.track.sampleAtS(this.paddleS, PADDLE_INSET + 8);
    const mainPaddle = this.track.buildPaddleArc(
      this.paddleS,
      this.paddleArc + 14,
      PADDLE_INSET + PADDLE_THICKNESS * 0.5,
      10
    );
    const twinPaddle = this.hasTwinPaddle
      ? this.track.buildPaddleArc(
          this.track.wrapS(this.paddleS + this.track.perimeter * 0.5),
          this.paddleArc + 14,
          PADDLE_INSET + PADDLE_THICKNESS * 0.5,
          10
        )
      : null;

    for (let i = this.bonuses.length - 1; i >= 0; i--) {
      const bonus = this.bonuses[i];
      bonus.age += dt;
      bonus.rotation += dt * 2.2;

      // Magnet pulls nearby good bonuses toward paddle!
      if (isMagnet && !BONUS_CATALOG[bonus.type].isHazard) {
        const dx = mainSample.x - bonus.x;
        const dy = mainSample.y - bonus.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 10 && dist < 260) {
          bonus.vx += (dx / dist) * 420 * dt;
          bonus.vy += (dy / dist) * 420 * dt;
        }
      }

      bonus.x += bonus.vx * dt;
      bonus.y += bonus.vy * dt;

      // Check paddle catch
      const caught =
        this.circleHitsPolyline(
          bonus.x,
          bonus.y,
          bonus.radius + 10,
          mainPaddle.pts
        ) ||
        (twinPaddle !== null &&
          this.circleHitsPolyline(
            bonus.x,
            bonus.y,
            bonus.radius + 10,
            twinPaddle.pts
          ));

      if (caught) {
        this.applyBonus(bonus);
        this.bonuses.splice(i, 1);
        continue;
      }

      // Remove if drifted outside oval
      if (this.track.normalizedRadiusSq(bonus.x, bonus.y, 28) >= 1.0) {
        this.bonuses.splice(i, 1);
      }
    }
  }

  private circleHitsPolyline(
    x: number,
    y: number,
    radius: number,
    pts: { x: number; y: number }[]
  ): boolean {
    const rSq = radius * radius;
    for (let i = 0; i < pts.length - 1; i++) {
      const res = closestPointOnSegment(
        x,
        y,
        pts[i].x,
        pts[i].y,
        pts[i + 1].x,
        pts[i + 1].y
      );
      if (res.distSq <= rSq) return true;
    }
    return false;
  }

  private applyBonus(bonus: BonusCapsule): void {
    const meta = BONUS_CATALOG[bonus.type];
    this.bonusesCollected++;

    sound.playBonus(Boolean(meta.isHazard));
    this.spawnSparks(bonus.x, bonus.y, meta.color, 16);
    this.shockwaves.push({
      x: bonus.x,
      y: bonus.y,
      radius: 10,
      maxRadius: 64,
      color: meta.color,
      alpha: 0.9,
      lineWidth: 2.5,
    });
    this.floatingTexts.push({
      x: bonus.x,
      y: bonus.y - 12,
      vy: -42,
      text: meta.label,
      color: meta.color,
      scale: 1.15,
      life: 1.25,
      maxLife: 1.25,
    });

    if (meta.duration > 0) {
      // Opposite effects cancel cleanly
      if (bonus.type === 'wide') this.effects.delete('shrink');
      if (bonus.type === 'shrink') this.effects.delete('wide');
      if (bonus.type === 'slow') this.effects.delete('fast');
      if (bonus.type === 'fast') this.effects.delete('slow');

      this.effects.set(bonus.type, {
        type: bonus.type,
        remaining: meta.duration,
        duration: meta.duration,
      });
    }

    switch (bonus.type) {
      case 'multiball':
        this.spawnExtraBalls(2);
        break;
      case 'score2x':
        this.scoreMultiplier = Math.max(this.scoreMultiplier, 2);
        break;
      case 'score3x':
        this.scoreMultiplier = Math.max(this.scoreMultiplier, 3);
        break;
      case 'score4x':
        this.scoreMultiplier = 4;
        break;
      case 'life':
        this.lives = Math.min(6, this.lives + 1);
        break;
      default:
        break;
    }

    this.addScore(150, bonus.x, bonus.y + 16, meta.color, false);
    this.emitHud();
  }

  private spawnExtraBalls(count: number): void {
    const source = this.balls[0];
    const baseSpeed = this.getEffectiveBallSpeed();

    for (let i = 0; i < count; i++) {
      if (this.balls.length >= 10) break;
      if (source && !source.stuck) {
        const baseAngle = Math.atan2(source.vy, source.vx);
        const spread = (i % 2 === 0 ? 1 : -1) * (0.38 + Math.floor(i / 2) * 0.25);
        const angle = baseAngle + spread;
        this.balls.push({
          id: this.nextId++,
          x: source.x,
          y: source.y,
          vx: Math.cos(angle) * baseSpeed,
          vy: Math.sin(angle) * baseSpeed,
          radius: 8.5,
          speed: baseSpeed,
          stuck: false,
          stuckOffset: 0,
          stuckPaddle: 0,
          trail: [],
          timeSinceHit: 0,
          hitFlash: 0.8,
        });
      } else {
        const sample = this.track.sampleAtS(this.paddleS, PADDLE_INSET + 32);
        const angle =
          Math.atan2(sample.ny, sample.nx) + (i === 0 ? -0.35 : 0.35);
        this.balls.push({
          id: this.nextId++,
          x: sample.x,
          y: sample.y,
          vx: Math.cos(angle) * baseSpeed,
          vy: Math.sin(angle) * baseSpeed,
          radius: 8.5,
          speed: baseSpeed,
          stuck: false,
          stuckOffset: 0,
          stuckPaddle: 0,
          trail: [],
          timeSinceHit: 0,
          hitFlash: 0.8,
        });
      }
    }
  }

  private addScore(
    basePoints: number,
    x: number,
    y: number,
    color: string,
    showPopup: boolean
  ): void {
    const earned = Math.round(
      basePoints * this.scoreMultiplier * this.getHazardScoreFactor()
    );
    this.levelScore += earned;
    this.score += earned;

    if (this.mode === 'arcade' && this.score >= this.nextExtraLifeScore) {
      this.nextExtraLifeScore += 25000;
      if (this.lives < 6) {
        this.lives++;
        sound.playBonus(false);
        this.floatingTexts.push({
          x: 0,
          y: -180,
          vy: -30,
          text: '+1 LISÄELÄMÄ!',
          color: '#4ade80',
          scale: 1.35,
          life: 1.6,
          maxLife: 1.6,
        });
      }
    }

    if (showPopup) {
      this.floatingTexts.push({
        x,
        y,
        vy: -38,
        text: `+${earned}`,
        color,
        scale: earned >= 300 ? 1.15 : 0.92,
        life: 0.78,
        maxLife: 0.78,
      });
    }
  }

  private handleLastBallLost(): void {
    if (!this.isRunning || this.bricks.length === 0) return;
    sound.playBallLost();
    this.triggerShake(10, 0.28);
    this.lives--;
    this.combo = 0;
    this.scoreMultiplier = 1;
    this.effects.clear();

    if (this.lives <= 0) {
      this.isRunning = false;
      this.isPaused = true;
      this.inputLeft = false;
      this.inputRight = false;
      sound.stopMusic();
      storage.recordRunStats(this.bricksDestroyed, this.maxCombo);
      const summary = this.buildSummary(false);
      this.emitHud();
      this.callbacks.onGameOver(summary);
    } else {
      this.spawnStuckBall(false);
      this.emitHud();
    }
  }

  private handleLevelCleared(): void {
    this.isRunning = false;
    this.isPaused = true;
    this.inputLeft = false;
    this.inputRight = false;
    sound.stopMusic();
    sound.playLevelClear();
    storage.recordRunStats(this.bricksDestroyed, this.maxCombo);

    const summary = this.buildSummary(true);
    this.emitHud();

    if (this.mode === 'arcade' && this.currentLevelIndex + 1 >= LEVELS.length) {
      this.callbacks.onVictory(summary);
    } else {
      this.callbacks.onLevelComplete(summary);
    }
  }

  private buildSummary(completed: boolean): LevelSummary {
    const def = this.currentLevelDef;
    const timeBonus = completed
      ? Math.max(0, Math.round((def.parTimeSec * 2 - this.levelTime) * 18))
      : 0;
    const livesBonus = completed ? this.lives * 300 : 0;
    const comboBonus = this.maxCombo * 60;

    const totalLevelScore = this.levelScore + timeBonus + livesBonus + comboBonus;
    if (completed) {
      this.score += timeBonus + livesBonus + comboBonus;
    }

    let stars = 0;
    if (completed) {
      stars = 1;
      if (totalLevelScore >= def.star2Score) stars = 2;
      if (totalLevelScore >= def.star3Score) stars = 3;
    }

    const { isNewBestScore, isNewBestTime } = storage.saveLevelResult(
      def.id,
      completed,
      totalLevelScore,
      this.levelTime,
      stars
    );

    return {
      levelId: def.id,
      levelName: def.name,
      mode: this.mode,
      completed,
      baseScore: this.levelScore,
      timeBonus,
      livesBonus,
      comboBonus,
      totalLevelScore,
      campaignTotalScore: this.score,
      elapsedSec: this.levelTime,
      campaignElapsedSec: this.campaignElapsedSec,
      maxCombo: this.maxCombo,
      bonusesCollected: this.bonusesCollected,
      bricksDestroyed: this.bricksDestroyed,
      stars,
      isNewBestScore,
      isNewBestTime,
    };
  }

  private triggerShake(intensity: number, duration: number): void {
    if (!this.settings.screenShake || this.isAttractMode) return;
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  private spawnSparks(x: number, y: number, color: string, count: number): void {
    // Bright instantaneous starburst flash at impact point
    this.particles.push({
      x,
      y,
      z: 14,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 0,
      size: 26 + count * 1.4,
      color: '#ffd180',
      alpha: 1,
      life: 0.13,
      maxLife: 0.13,
      drag: 1,
      shape: 'flash',
      rotation: Math.random() * Math.PI,
      rotSpeed: 0,
    });

    const total = Math.min(count * 2, 34);
    for (let i = 0; i < total; i++) {
      if (this.particles.length >= 420) break;
      const a = Math.random() * Math.PI * 2;
      const spd = 95 + Math.random() * 290;
      const life = 0.24 + Math.random() * 0.34;
      const hotRoll = Math.random();
      const sparkColor =
        hotRoll < 0.25 ? '#ffffff' : hotRoll < 0.72 ? '#ff9f2e' : color;
      this.particles.push({
        x,
        y,
        z: 10 + Math.random() * 8,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        vz: 85 + Math.random() * 190,
        gravity: 620,
        size: 1.8 + Math.random() * 2.2,
        color: sparkColor,
        alpha: 1,
        life,
        maxLife: life,
        drag: 0.94,
        shape: 'spark',
        rotation: a,
        rotSpeed: 0,
      });
    }
  }

  private spawnBrickDebris(brick: Brick): void {
    const isBig = brick.kind === 'boss' || brick.kind === 'nova';

    // 1. Intense incandescent starburst flash
    this.particles.push({
      x: brick.x,
      y: brick.y,
      z: 18,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 0,
      size: brick.kind === 'boss' ? 125 : brick.kind === 'nova' ? 92 : 52,
      color: isBig ? '#ff8c24' : '#ffe0a3',
      alpha: 1,
      life: isBig ? 0.24 : 0.16,
      maxLife: isBig ? 0.24 : 0.16,
      drag: 1,
      shape: 'flash',
      rotation: Math.random() * Math.PI,
      rotSpeed: 0,
    });

    // 2. Tumbling 3D gunmetal & emissive armor shards bouncing off the steel deck
    const shardCount = brick.kind === 'boss' ? 28 : brick.kind === 'nova' ? 18 : 10;
    for (let i = 0; i < shardCount; i++) {
      if (this.particles.length >= 420) break;
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * (isBig ? 280 : 185);
      const life = 0.55 + Math.random() * 0.55;
      const darkMetal = Math.random() < 0.62;
      this.particles.push({
        x: brick.x + (Math.random() - 0.5) * brick.w * 0.65,
        y: brick.y + (Math.random() - 0.5) * brick.h * 0.65,
        z: 10 + Math.random() * 14,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        vz: 140 + Math.random() * (isBig ? 240 : 165),
        gravity: 760,
        size: 3.4 + Math.random() * 4.2,
        color: darkMetal ? (Math.random() < 0.5 ? '#3b4657' : '#1e2530') : brick.color,
        alpha: 1,
        life,
        maxLife: life,
        drag: 0.96,
        shape: 'shard',
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 14,
      });
    }

    // 3. Blazing fiery welding-spark shower
    const sparkCount = brick.kind === 'boss' ? 46 : brick.kind === 'nova' ? 32 : 16;
    for (let i = 0; i < sparkCount; i++) {
      if (this.particles.length >= 420) break;
      const a = Math.random() * Math.PI * 2;
      const spd = 110 + Math.random() * (isBig ? 380 : 260);
      const life = 0.28 + Math.random() * 0.42;
      const r = Math.random();
      this.particles.push({
        x: brick.x + (Math.random() - 0.5) * 14,
        y: brick.y + (Math.random() - 0.5) * 14,
        z: 12 + Math.random() * 12,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        vz: 90 + Math.random() * 230,
        gravity: 640,
        size: 2.0 + Math.random() * 2.2,
        color: r < 0.24 ? '#ffffff' : r < 0.72 ? '#ff9f2e' : brick.color,
        alpha: 1,
        life,
        maxLife: life,
        drag: 0.93,
        shape: 'spark',
        rotation: a,
        rotSpeed: 0,
      });
    }

    // 4. Rising industrial smoke puffs
    const smokeCount = brick.kind === 'boss' ? 10 : brick.kind === 'nova' ? 7 : 3;
    for (let i = 0; i < smokeCount; i++) {
      if (this.particles.length >= 420) break;
      const a = Math.random() * Math.PI * 2;
      const spd = 15 + Math.random() * 45;
      const life = 0.55 + Math.random() * 0.5;
      this.particles.push({
        x: brick.x + (Math.random() - 0.5) * 18,
        y: brick.y + (Math.random() - 0.5) * 18,
        z: 16 + Math.random() * 10,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        vz: 28 + Math.random() * 42,
        gravity: -18, // gentle buoyancy lift
        size: isBig ? 34 + Math.random() * 26 : 22 + Math.random() * 16,
        color: isBig ? '#6b7280' : '#475569',
        alpha: 0.55,
        life,
        maxLife: life,
        drag: 0.95,
        shape: 'smoke',
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 1.2,
      });
    }
  }

  private updateEffectsVisuals(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vz -= p.gravity * dt;

      // Bounce physical shards and welding sparks off the steel deck floor!
      if (p.gravity > 0 && p.z < 2.5) {
        p.z = 2.5;
        p.vz = -p.vz * (p.shape === 'shard' ? 0.42 : 0.55);
        p.vx *= 0.82;
        p.vy *= 0.82;
        p.rotSpeed *= 0.72;
      }

      const dragPow = Math.pow(p.drag, dt * 60);
      p.vx *= dragPow;
      p.vy *= dragPow;
      p.rotation += p.rotSpeed * dt;
      p.alpha = p.life / p.maxLife;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.radius += (s.maxRadius - s.radius) * Math.min(1, dt * 9) + 45 * dt;
      s.alpha -= dt * 2.4;
      if (s.alpha <= 0 || s.radius >= s.maxRadius) {
        this.shockwaves.splice(i, 1);
      }
    }

    for (let i = this.rimRipples.length - 1; i >= 0; i--) {
      const r = this.rimRipples[i];
      r.spread += (r.maxSpread - r.spread) * Math.min(1, dt * 8) + 30 * dt;
      r.alpha -= dt * 2.1;
      if (r.alpha <= 0) {
        this.rimRipples.splice(i, 1);
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.95, dt * 60);
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  emitHud(): void {
    const activeEffects: ActiveEffect[] = [];
    for (const eff of this.effects.values()) {
      activeEffects.push({ ...eff });
    }
    activeEffects.sort((a, b) => a.remaining - b.remaining);

    this.callbacks.onHudUpdate({
      mode: this.mode,
      levelId: this.currentLevelDef.id,
      levelName: this.currentLevelDef.name,
      totalLevels: LEVELS.length,
      score: this.score,
      lives: this.lives,
      multiplier: this.scoreMultiplier,
      combo: this.combo,
      elapsedSec: this.mode === 'arcade' ? this.campaignElapsedSec : this.levelTime,
      bricksLeft: this.bricks.length,
      bricksTotal: this.bricksTotal,
      activeEffects,
      pointerLocked: this.pointerLocked,
      hasStuckBall: this.balls.some((b) => b.stuck),
      hasLaser: this.effects.has('laser'),
    });
  }
}
