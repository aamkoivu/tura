import type { Vec2 } from './types';

export interface EllipseSample {
  theta: number;
  x: number;
  y: number;
  tx: number; // unit tangent (increasing theta / clockwise in canvas Y-down coords)
  ty: number;
  nx: number; // inward unit normal
  ny: number;
}

/**
 * Arc-length parameterized horizontal ellipse so the paddle maintains constant
 * physical length and moves at constant linear speed everywhere around the oval.
 */
export class EllipseTrack {
  readonly rx: number;
  readonly ry: number;
  readonly perimeter: number;

  private readonly samples: number;
  private readonly cumLen: Float64Array;
  private readonly thetas: Float64Array;

  constructor(rx: number, ry: number, samples = 1024) {
    this.rx = rx;
    this.ry = ry;
    this.samples = samples;
    this.cumLen = new Float64Array(samples + 1);
    this.thetas = new Float64Array(samples + 1);

    let total = 0;
    let prevX = rx;
    let prevY = 0;
    this.cumLen[0] = 0;
    this.thetas[0] = 0;

    for (let i = 1; i <= samples; i++) {
      const t = (i / samples) * Math.PI * 2;
      const x = rx * Math.cos(t);
      const y = ry * Math.sin(t);
      total += Math.hypot(x - prevX, y - prevY);
      this.cumLen[i] = total;
      this.thetas[i] = t;
      prevX = x;
      prevY = y;
    }

    this.perimeter = total;
  }

  wrapS(s: number): number {
    const p = this.perimeter;
    let r = s % p;
    if (r < 0) r += p;
    return r;
  }

  /**
   * Convert arc length s in [0, perimeter) to parametric angle theta via binary search.
   */
  sToTheta(s: number): number {
    const ws = this.wrapS(s);
    let lo = 0;
    let hi = this.samples;

    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cumLen[mid] <= ws) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const s0 = this.cumLen[lo];
    const s1 = this.cumLen[hi];
    const span = s1 - s0 || 1;
    const f = (ws - s0) / span;
    return this.thetas[lo] + (this.thetas[hi] - this.thetas[lo]) * f;
  }

  /**
   * Sample point, unit tangent, and inward unit normal at arc length s,
   * optionally inset inward along the normal by `inset` pixels.
   */
  sampleAtS(s: number, inset = 0): EllipseSample {
    const theta = this.sToTheta(s);
    return this.sampleAtTheta(theta, inset);
  }

  sampleAtTheta(theta: number, inset = 0): EllipseSample {
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const ex = this.rx * cosT;
    const ey = this.ry * sinT;

    // Derivative wrt theta: (-rx sin t, ry cos t)
    const dxdt = -this.rx * sinT;
    const dydt = this.ry * cosT;
    const tLen = Math.hypot(dxdt, dydt) || 1;
    const tx = dxdt / tLen;
    const ty = dydt / tLen;

    // Outward normal is proportional to (cos t / rx, sin t / ry)
    // Inward normal points toward interior: (-cos t / rx, -sin t / ry)
    const inxRaw = -cosT / this.rx;
    const inyRaw = -sinT / this.ry;
    const nLen = Math.hypot(inxRaw, inyRaw) || 1;
    const nx = inxRaw / nLen;
    const ny = inyRaw / nLen;

    return {
      theta,
      x: ex + nx * inset,
      y: ey + ny * inset,
      tx,
      ty,
      nx,
      ny,
    };
  }

  /**
   * Approximate arc length s closest to an arbitrary point (x, y) near the ellipse.
   */
  pointToS(x: number, y: number): number {
    let theta = Math.atan2(y / this.ry, x / this.rx);
    if (theta < 0) theta += Math.PI * 2;
    const idxFloat = (theta / (Math.PI * 2)) * this.samples;
    const i0 = Math.floor(idxFloat) % this.samples;
    const i1 = i0 + 1;
    const frac = idxFloat - Math.floor(idxFloat);
    return this.cumLen[i0] + (this.cumLen[i1] - this.cumLen[i0]) * frac;
  }

  /**
   * Returns normalized radial value: < 1 inside, = 1 on rim, > 1 outside.
   */
  normalizedRadiusSq(x: number, y: number, margin = 0): number {
    const rx = this.rx + margin;
    const ry = this.ry + margin;
    const nx = x / rx;
    const ny = y / ry;
    return nx * nx + ny * ny;
  }

  /**
   * Inward unit normal at point (x, y) projected onto the ellipse.
   */
  inwardNormalAtPoint(x: number, y: number): Vec2 {
    const gx = -x / (this.rx * this.rx);
    const gy = -y / (this.ry * this.ry);
    const len = Math.hypot(gx, gy) || 1;
    return { x: gx / len, y: gy / len };
  }

  /**
   * Build polyline points along the inner face of a curved paddle centered at arc-length `centerS`.
   */
  buildPaddleArc(
    centerS: number,
    arcLength: number,
    inset: number,
    segments = 14
  ): { pts: Vec2[]; normals: Vec2[]; tValues: number[] } {
    const pts: Vec2[] = [];
    const normals: Vec2[] = [];
    const tValues: number[] = [];
    const half = arcLength * 0.5;

    for (let i = 0; i <= segments; i++) {
      const frac = i / segments; // 0..1
      const offsetNorm = frac * 2 - 1; // -1..1
      const s = centerS + offsetNorm * half;
      // Subtle inward bevel near paddle ends like original Tura Paddle.ts
      const edgeFactor = Math.max(0, Math.abs(offsetNorm) - 0.72) / 0.28;
      const localInset = inset - edgeFactor * edgeFactor * 4.5;
      const sample = this.sampleAtS(s, localInset);
      pts.push({ x: sample.x, y: sample.y });
      normals.push({ x: sample.nx, y: sample.ny });
      tValues.push(offsetNorm);
    }

    return { pts, normals, tValues };
  }
}

export interface CircleObbHit {
  hit: boolean;
  nx: number;
  ny: number;
  penetration: number;
  contactX: number;
  contactY: number;
}

/**
 * Exact Circle vs Oriented Bounding Box (rotated rectangle) collision test.
 */
export function circleVsObb(
  cx: number,
  cy: number,
  radius: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  angle: number
): CircleObbHit | null {
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const dx = cx - bx;
  const dy = cy - by;

  // Transform circle center to OBB local space
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;

  const hw = bw * 0.5;
  const hh = bh * 0.5;

  const clampedX = Math.max(-hw, Math.min(hw, lx));
  const clampedY = Math.max(-hh, Math.min(hh, ly));

  const diffX = lx - clampedX;
  const diffY = ly - clampedY;
  const distSq = diffX * diffX + diffY * diffY;

  if (distSq >= radius * radius) {
    return null;
  }

  let lnx = 0;
  let lny = 0;
  let penetration = 0;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    lnx = diffX / dist;
    lny = diffY / dist;
    penetration = radius - dist;
  } else {
    // Center is inside the box; push out along minimum overlap axis
    const overlapX = hw - Math.abs(lx);
    const overlapY = hh - Math.abs(ly);
    if (overlapX < overlapY) {
      lnx = lx >= 0 ? 1 : -1;
      lny = 0;
      penetration = overlapX + radius;
    } else {
      lnx = 0;
      lny = ly >= 0 ? 1 : -1;
      penetration = overlapY + radius;
    }
  }

  // Transform normal and contact point back to world space
  const wCos = Math.cos(angle);
  const wSin = Math.sin(angle);
  const nx = lnx * wCos - lny * wSin;
  const ny = lnx * wSin + lny * wCos;

  const contactX = bx + (clampedX * wCos - clampedY * wSin);
  const contactY = by + (clampedX * wSin + clampedY * wCos);

  return {
    hit: true,
    nx,
    ny,
    penetration,
    contactX,
    contactY,
  };
}

/**
 * Closest point on segment AB to point P. Returns t in [0, 1], closest point, and squared distance.
 */
export function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { x: number; y: number; t: number; distSq: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;
  let t = 0;
  if (abLenSq > 1e-8) {
    t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
    t = Math.max(0, Math.min(1, t));
  }
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return { x: cx, y: cy, t, distSq: dx * dx + dy * dy };
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  const mStr = mins < 10 ? `0${mins}` : `${mins}`;
  const sStr = secs < 10 ? `0${secs}` : `${secs}`;
  return `${mStr}:${sStr}.${tenths}`;
}
