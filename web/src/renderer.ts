import type { GameEngine } from './engine';
import {
  ARENA_RX,
  ARENA_RY,
  BONUS_CATALOG,
  PADDLE_INSET,
  PADDLE_THICKNESS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type BonusCapsule,
  type Brick,
  type LevelDef,
} from './types';

export class NeonRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  private cssWidth = WORLD_WIDTH;
  private cssHeight = WORLD_HEIGHT;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context not available');
    }
    this.ctx = ctx;
    this.resize();
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cssWidth = window.innerWidth;
    this.cssHeight = window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(this.cssWidth * dpr));
    this.canvas.height = Math.max(1, Math.floor(this.cssHeight * dpr));
    this.canvas.style.width = `${this.cssWidth}px`;
    this.canvas.style.height = `${this.cssHeight}px`;

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Fit 1280x720 world cleanly inside viewport while maximizing oval size
    const padX = this.cssWidth < 760 ? 12 : 20;
    const padY = this.cssHeight < 500 ? 12 : 18;
    const availW = Math.max(200, this.cssWidth - padX * 2);
    const availH = Math.max(200, this.cssHeight - padY * 2);
    this.scale = Math.min(availW / WORLD_WIDTH, availH / WORLD_HEIGHT);
    this.offsetX = this.cssWidth * 0.5;
    this.offsetY = this.cssHeight * 0.5;
  }

  render(engine: GameEngine): void {
    const ctx = this.ctx;

    // 1. Deep cosmic background across full viewport
    const bgGrad = ctx.createRadialGradient(
      this.offsetX,
      this.offsetY,
      20,
      this.offsetX,
      this.offsetY,
      Math.max(this.cssWidth, this.cssHeight) * 0.72
    );
    bgGrad.addColorStop(0, '#0c162d');
    bgGrad.addColorStop(0.55, '#070d1d');
    bgGrad.addColorStop(1, '#040711');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

    ctx.save();

    // Screen shake offset
    let sx = 0;
    let sy = 0;
    if (engine.shakeTimer > 0) {
      const mag = engine.shakeIntensity * (engine.shakeTimer / 0.3);
      sx = (Math.random() - 0.5) * mag;
      sy = (Math.random() - 0.5) * mag;
    }

    ctx.translate(this.offsetX + sx, this.offsetY + sy);
    ctx.scale(this.scale, this.scale);

    // 2. Subtle twinkling starfield
    this.drawStars(ctx, engine);

    // 3. Arena interior & glowing cyan oval boundary
    this.drawArena(ctx, engine);

    // 4. Vortices (underneath bricks and balls)
    this.drawVortices(ctx, engine);

    // 5. Indestructible walls & bumpers
    this.drawWalls(ctx, engine);
    this.drawBumpers(ctx, engine);

    // 6. Bricks
    for (const brick of engine.bricks) {
      this.drawBrick(ctx, brick);
    }

    // 7. Shockwaves
    for (const sw of engine.shockwaves) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sw.alpha);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 8. Laser bolts
    this.drawLasers(ctx, engine);

    // 9. Bonus capsules
    for (const bonus of engine.bonuses) {
      this.drawBonus(ctx, bonus, engine.globalTime);
    }

    // 10. Curved orbiting paddle(s) + launch aim ray
    this.drawPaddle(ctx, engine, engine.paddleS, false, engine.paddleHitFlash);
    if (engine.hasTwinPaddle) {
      const twinS = engine.track.wrapS(
        engine.paddleS + engine.track.perimeter * 0.5
      );
      this.drawPaddle(ctx, engine, twinS, true, engine.twinPaddleHitFlash);
    }
    this.drawAimGuide(ctx, engine);

    // 11. Balls & glowing motion trails
    this.drawBalls(ctx, engine);

    // 12. Particles
    this.drawParticles(ctx, engine);

    // 13. Floating score & combo text
    this.drawFloatingTexts(ctx, engine);

    ctx.restore();
  }

  private drawStars(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const star of engine.bgStars) {
      const tw = 0.35 + 0.55 * Math.sin(engine.globalTime * star.speed + star.phase);
      ctx.fillStyle = `rgba(186, 230, 253, ${tw.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawArena(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    // Subtle dark interior oval floor with soft center illumination
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, ARENA_RX, ARENA_RY, 0, 0, Math.PI * 2);
    const floorGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, ARENA_RX);
    floorGrad.addColorStop(0, 'rgba(18, 34, 64, 0.72)');
    floorGrad.addColorStop(0.75, 'rgba(9, 17, 36, 0.85)');
    floorGrad.addColorStop(1, 'rgba(6, 12, 26, 0.94)');
    ctx.fillStyle = floorGrad;
    ctx.fill();

    // Faint inner guide track where the paddle orbits
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      ARENA_RX - PADDLE_INSET - PADDLE_THICKNESS * 0.5,
      ARENA_RY - PADDLE_INSET - PADDLE_THICKNESS * 0.5,
      0,
      0,
      Math.PI * 2
    );
    ctx.strokeStyle = 'rgba(56, 242, 230, 0.08)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 12]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Outer ambient bloom of the oval boundary (matching user's glowing cyan sketch!)
    const rimColor = engine.shieldAlpha > 0.2 ? '#facc15' : '#38f2e6';
    ctx.shadowColor = rimColor;
    ctx.shadowBlur = 22;
    ctx.strokeStyle =
      engine.shieldAlpha > 0.2
        ? `rgba(250, 204, 21, ${0.55 + engine.shieldAlpha * 0.45})`
        : 'rgba(56, 242, 230, 0.88)';
    ctx.lineWidth = engine.shieldAlpha > 0.2 ? 5.5 : 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, ARENA_RX, ARENA_RY, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp bright inner core stroke on the oval
    ctx.shadowBlur = 0;
    ctx.strokeStyle =
      engine.shieldAlpha > 0.2
        ? 'rgba(254, 249, 195, 0.95)'
        : 'rgba(207, 250, 254, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, ARENA_RX, ARENA_RY, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Energy shield animated pulsing wave when shield is active
    if (engine.shieldAlpha > 0.02) {
      ctx.globalAlpha = engine.shieldAlpha * 0.45;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 10;
      ctx.setLineDash([28, 18]);
      ctx.lineDashOffset = -engine.globalTime * 110;
      ctx.beginPath();
      ctx.ellipse(0, 0, ARENA_RX - 3, ARENA_RY - 3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Impact ripples along the oval perimeter
    for (const r of engine.rimRipples) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.alpha);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 5;
      ctx.shadowColor = r.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const frac = (i / steps) * 2 - 1;
        const pt = engine.track.sampleAtS(r.s + frac * r.spread, 0);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawVortices(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const v of engine.vortices) {
      const isAttract = v.strength > 0;
      const color = isAttract ? '#38bdf8' : '#fb923c';
      ctx.save();
      ctx.translate(v.x, v.y);

      // Soft influence field
      const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, v.influenceRadius);
      grad.addColorStop(
        0,
        isAttract ? 'rgba(56, 189, 248, 0.24)' : 'rgba(251, 146, 60, 0.24)'
      );
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, v.influenceRadius, 0, Math.PI * 2);
      ctx.fill();

      // Rotating spiral arms
      ctx.rotate(v.phase);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      for (let arm = 0; arm < 3; arm++) {
        ctx.save();
        ctx.rotate((arm * Math.PI * 2) / 3);
        ctx.beginPath();
        for (let t = 0.2; t < 3.6; t += 0.2) {
          const rad = (t / 3.6) * v.radius * 2.1;
          const a = isAttract ? t * 1.4 : -t * 1.4;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (t === 0.2) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.globalAlpha = 0.72;
        ctx.stroke();
        ctx.restore();
      }

      // Glowing core
      ctx.globalAlpha = 1;
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawWalls(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const wall of engine.walls) {
      ctx.save();
      ctx.translate(wall.x, wall.y);
      ctx.rotate(wall.angle);

      const hw = wall.w * 0.5;
      const hh = wall.h * 0.5;
      const r = Math.min(5, hh);

      ctx.shadowColor = wall.hitFlash > 0 ? '#ffffff' : '#64748b';
      ctx.shadowBlur = wall.hitFlash > 0 ? 18 : 8;

      const grad = ctx.createLinearGradient(0, -hh, 0, hh);
      grad.addColorStop(0, wall.hitFlash > 0.2 ? '#f8fafc' : '#cbd5e1');
      grad.addColorStop(0.5, '#64748b');
      grad.addColorStop(1, '#334155');
      ctx.fillStyle = grad;

      this.roundRect(ctx, -hw, -hh, wall.w, wall.h, r);
      ctx.fill();

      ctx.strokeStyle = wall.hitFlash > 0.2 ? '#ffffff' : '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Subtle metallic diagonal hash marks
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.lineWidth = 2;
      for (let x = -hw + 12; x < hw - 8; x += 18) {
        ctx.beginPath();
        ctx.moveTo(x - 4, hh - 2);
        ctx.lineTo(x + 4, -hh + 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawBumpers(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const b of engine.bumpers) {
      ctx.save();
      ctx.translate(b.x, b.y);
      const scale = 1 + b.hitFlash * 0.22;
      ctx.scale(scale, scale);

      ctx.shadowColor = b.color;
      ctx.shadowBlur = 16 + b.hitFlash * 16;

      // Outer glowing ring
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = b.hitFlash > 0.2 ? '#ffffff' : b.color;
      ctx.lineWidth = 4;
      ctx.stroke();

      // Inner neon core
      ctx.fillStyle = b.hitFlash > 0.2 ? '#ffffff' : b.color;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawBrick(ctx: CanvasRenderingContext2D, brick: Brick): void {
    ctx.save();
    ctx.translate(brick.x, brick.y);
    ctx.rotate(brick.angle);

    const hw = brick.w * 0.5;
    const hh = brick.h * 0.5;
    const r = Math.min(6, hh * 0.45);

    const pulse = 0.5 + 0.5 * Math.sin(brick.pulsePhase);
    let color = brick.color;
    if (brick.kind === 'prism') {
      const hue = (brick.pulsePhase * 45) % 360;
      color = `hsl(${hue}, 92%, 64%)`;
    }

    // Outer neon bloom
    ctx.shadowColor = brick.hitFlash > 0.2 ? '#ffffff' : color;
    ctx.shadowBlur =
      brick.kind === 'boss'
        ? 22 + pulse * 10
        : brick.kind === 'nova'
          ? 14 + pulse * 8
          : 11;

    // Dark tinted neon interior + bright glowing border (matches user's crisp sketch look!)
    ctx.fillStyle = brick.hitFlash > 0.25 ? '#ffffff' : color;
    this.roundRect(ctx, -hw, -hh, brick.w, brick.h, r);
    ctx.fill();

    // Inner glossy highlight core
    ctx.shadowBlur = 0;
    const innerPad = 3;
    const innerGrad = ctx.createLinearGradient(0, -hh, 0, hh);
    if (brick.hitFlash > 0.25) {
      innerGrad.addColorStop(0, '#ffffff');
      innerGrad.addColorStop(1, '#e0f2fe');
    } else {
      innerGrad.addColorStop(0, 'rgba(255, 255, 255, 0.48)');
      innerGrad.addColorStop(0.42, 'rgba(255, 255, 255, 0.14)');
      innerGrad.addColorStop(1, 'rgba(6, 12, 26, 0.35)');
    }
    ctx.fillStyle = innerGrad;
    this.roundRect(
      ctx,
      -hw + innerPad,
      -hh + innerPad,
      Math.max(2, brick.w - innerPad * 2),
      Math.max(2, brick.h - innerPad * 2),
      Math.max(2, r - 2)
    );
    ctx.fill();

    // Crisp rim
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.2;
    this.roundRect(ctx, -hw, -hh, brick.w, brick.h, r);
    ctx.stroke();

    // Special icons for Nova / Prism / Boss
    if (brick.kind === 'nova') {
      ctx.fillStyle = '#fff7ed';
      ctx.beginPath();
      const spikes = 8;
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? 7 + pulse * 1.5 : 3;
        const a = (i * Math.PI) / spikes;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else if (brick.kind === 'prism') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(7, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(-7, 0);
      ctx.closePath();
      ctx.stroke();
    } else if (brick.kind === 'boss') {
      // Reactor HP bar + pulsing core
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 14 + pulse * 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${brick.hp}`, 0, 1);
    } else if (brick.hp > 1) {
      // Subtle pip dots showing remaining hits on multi-HP bricks
      const pips = Math.min(brick.hp, 5);
      const spacing = 7;
      const startX = -((pips - 1) * spacing) / 2;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      for (let p = 0; p < pips; p++) {
        ctx.beginPath();
        ctx.arc(startX + p * spacing, 0, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Damage cracks when injured
    if (brick.hp < brick.maxHp && brick.kind !== 'boss') {
      ctx.strokeStyle = 'rgba(7, 13, 29, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-hw * 0.45, -hh);
      ctx.lineTo(-hw * 0.1, -2);
      ctx.lineTo(hw * 0.25, hh * 0.35);
      ctx.lineTo(hw * 0.4, hh);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawPaddle(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    centerS: number,
    isTwin: boolean,
    hitFlash: number
  ): void {
    const segs = 22;
    const half = engine.paddleArc * 0.5;
    const innerPts: { x: number; y: number }[] = [];
    const outerPts: { x: number; y: number }[] = [];

    for (let i = 0; i <= segs; i++) {
      const frac = i / segs;
      const offsetNorm = frac * 2 - 1;
      const s = centerS + offsetNorm * half;
      const edgeFactor = Math.max(0, Math.abs(offsetNorm) - 0.72) / 0.28;
      const innerInset =
        PADDLE_INSET + PADDLE_THICKNESS - edgeFactor * edgeFactor * 4.5;
      const outerInset = PADDLE_INSET;

      const pIn = engine.track.sampleAtS(s, innerInset);
      const pOut = engine.track.sampleAtS(s, outerInset);
      innerPts.push({ x: pIn.x, y: pIn.y });
      outerPts.push({ x: pOut.x, y: pOut.y });
    }

    const baseColor = isTwin
      ? '#38bdf8'
      : engine.effects.has('laser')
        ? '#f43f5e'
        : engine.effects.has('magnet')
          ? '#2dd4bf'
          : '#38f2e6';

    ctx.save();
    ctx.shadowColor = hitFlash > 0.2 ? '#ffffff' : baseColor;
    ctx.shadowBlur = 18 + hitFlash * 14;

    // Curved paddle body polygon
    ctx.beginPath();
    ctx.moveTo(innerPts[0].x, innerPts[0].y);
    for (let i = 1; i < innerPts.length; i++) {
      ctx.lineTo(innerPts[i].x, innerPts[i].y);
    }
    for (let i = outerPts.length - 1; i >= 0; i--) {
      ctx.lineTo(outerPts[i].x, outerPts[i].y);
    }
    ctx.closePath();

    ctx.fillStyle = hitFlash > 0.3 ? '#ffffff' : isTwin ? '#0284c7' : '#0ea5e9';
    ctx.fill();

    // Bright electric inner hitting edge
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = hitFlash > 0.2 ? '#ffffff' : baseColor;
    ctx.beginPath();
    for (let i = 0; i < innerPts.length; i++) {
      if (i === 0) ctx.moveTo(innerPts[i].x, innerPts[i].y);
      else ctx.lineTo(innerPts[i].x, innerPts[i].y);
    }
    ctx.stroke();

    // Glowing end-caps
    const endIndices = [0, segs];
    for (const idx of endIndices) {
      const mx = (innerPts[idx].x + outerPts[idx].x) * 0.5;
      const my = (innerPts[idx].y + outerPts[idx].y) * 0.5;
      ctx.fillStyle = engine.effects.has('laser') ? '#fb7185' : '#e0f2fe';
      ctx.beginPath();
      ctx.arc(mx, my, PADDLE_THICKNESS * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center white highlight core along the middle 50% of the paddle
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    const startIdx = Math.floor(segs * 0.25);
    const endIdx = Math.ceil(segs * 0.75);
    for (let i = startIdx; i <= endIdx; i++) {
      const mx = (innerPts[i].x + outerPts[i].x) * 0.5;
      const my = (innerPts[i].y + outerPts[i].y) * 0.5;
      if (i === startIdx) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.stroke();

    ctx.restore();
  }

  private drawAimGuide(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    if (engine.isAttractMode) return;
    for (const ball of engine.balls) {
      if (!ball.stuck) continue;
      const baseS =
        ball.stuckPaddle === 1
          ? engine.track.wrapS(engine.paddleS + engine.track.perimeter * 0.5)
          : engine.paddleS;
      const s = baseS + ball.stuckOffset * (engine.paddleArc * 0.5);
      const sample = engine.track.sampleAtS(s, PADDLE_INSET + 16);
      const defl = ball.stuckOffset * 0.45;
      const cos = Math.cos(defl);
      const sin = Math.sin(defl);
      const dx = sample.nx * cos - sample.ny * sin;
      const dy = sample.nx * sin + sample.ny * cos;

      ctx.save();
      ctx.strokeStyle = 'rgba(56, 242, 230, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -engine.globalTime * 45;
      ctx.beginPath();
      ctx.moveTo(ball.x, ball.y);
      ctx.lineTo(ball.x + dx * 135, ball.y + dy * 135);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  private drawBalls(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const isFireball = engine.effects.has('fireball');
    const isPower = engine.effects.has('power');

    for (const ball of engine.balls) {
      const color = isFireball
        ? '#ff6b2b'
        : isPower
          ? '#fb7185'
          : '#38f2e6';

      // Motion trail
      for (let i = 0; i < ball.trail.length; i++) {
        const pt = ball.trail[i];
        const frac = (i + 1) / (ball.trail.length + 1);
        ctx.fillStyle = color;
        ctx.globalAlpha = frac * 0.38;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ball.radius * (0.35 + frac * 0.65), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Glowing outer aura
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = isFireball ? 22 : 16;

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius + 1, 0, Math.PI * 2);
      ctx.fill();

      // White-hot center core
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawLasers(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const bolt of engine.lasers) {
      const len = 18;
      const spd = Math.hypot(bolt.vx, bolt.vy) || 1;
      const dx = (bolt.vx / spd) * len;
      const dy = (bolt.vy / spd) * len;

      ctx.save();
      ctx.shadowColor = bolt.color;
      ctx.shadowBlur = 12;
      ctx.strokeStyle = bolt.color;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bolt.x, bolt.y);
      ctx.lineTo(bolt.x - dx, bolt.y - dy);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBonus(
    ctx: CanvasRenderingContext2D,
    bonus: BonusCapsule,
    time: number
  ): void {
    const meta = BONUS_CATALOG[bonus.type];
    const pulse = 1 + 0.08 * Math.sin(time * 7 + bonus.id);

    ctx.save();
    ctx.translate(bonus.x, bonus.y);
    ctx.scale(pulse, pulse);

    ctx.shadowColor = meta.color;
    ctx.shadowBlur = 16;

    // Capsule shape (diamond for hazards, glowing circle pill for positive power-ups)
    if (meta.isHazard) {
      ctx.save();
      ctx.rotate(bonus.rotation * 0.5);
      ctx.fillStyle = 'rgba(24, 10, 18, 0.92)';
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -bonus.radius - 2);
      ctx.lineTo(bonus.radius + 2, 0);
      ctx.lineTo(0, bonus.radius + 2);
      ctx.lineTo(-bonus.radius - 2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(8, 16, 34, 0.92)';
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, bonus.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Crisp short text icon inside capsule
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.short, 0, 0.5);

    ctx.restore();
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine
  ): void {
    for (const p of engine.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      if (p.shape === 'shard') {
        ctx.fillRect(-p.size * 0.6, -p.size * 0.3, p.size * 1.2, p.size * 0.6);
      } else if (p.shape === 'spark') {
        ctx.fillRect(-p.size * 1.1, -1, p.size * 2.2, 2);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine
  ): void {
    for (const ft of engine.floatingTexts) {
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `700 ${Math.round(15 * ft.scale)}px "Space Grotesk", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = ft.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

/**
 * Renders a crisp miniature level preview inside a tiny neon oval for the Level Select screen.
 */
export function renderLevelMiniPreview(
  canvas: HTMLCanvasElement,
  def: LevelDef
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  const scale = Math.min((w - 10) / (ARENA_RX * 2), (h - 10) / (ARENA_RY * 2));
  ctx.scale(scale, scale);

  // Mini oval outline
  ctx.fillStyle = 'rgba(7, 13, 29, 0.85)';
  ctx.beginPath();
  ctx.ellipse(0, 0, ARENA_RX, ARENA_RY, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = def.accentColor;
  ctx.lineWidth = 10;
  ctx.stroke();

  // Mini walls
  if (def.walls) {
    ctx.fillStyle = '#94a3b8';
    for (const wall of def.walls) {
      ctx.save();
      ctx.translate(wall.x, wall.y);
      ctx.rotate(wall.angle ?? 0);
      ctx.fillRect(-wall.w * 0.5, -wall.h * 0.5, wall.w, wall.h);
      ctx.restore();
    }
  }

  // Mini vortices
  if (def.vortices) {
    for (const v of def.vortices) {
      ctx.strokeStyle = v.strength > 0 ? '#38bdf8' : '#fb923c';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(v.x, v.y, 34, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Mini bumpers
  if (def.bumpers) {
    for (const b of def.bumpers) {
      ctx.fillStyle = b.color ?? '#38f2e6';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Mini bricks
  for (const b of def.bricks) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle ?? 0);
    ctx.fillStyle =
      b.kind === 'nova'
        ? '#ff6b2b'
        : b.kind === 'prism'
          ? '#facc15'
          : b.kind === 'boss'
            ? '#f43f5e'
            : b.hp >= 4
              ? '#f472b6'
              : b.hp === 3
                ? '#fbbf24'
                : b.hp === 2
                  ? '#39e58c'
                  : '#38f2e6';
    const bw = b.w ?? 42;
    const bh = b.h ?? 24;
    ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
    ctx.restore();
  }

  ctx.restore();
}
