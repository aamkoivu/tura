import * as THREE from 'three';

export interface IndustrialTextures {
  deckMap: THREE.CanvasTexture;
  deckBump: THREE.CanvasTexture;
  deckRoughness: THREE.CanvasTexture;
  hazardMap: THREE.CanvasTexture;
  brickAlbedo: THREE.CanvasTexture;
  brickEmissiveVariants: THREE.CanvasTexture[];
  brickDamagedEmissive: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  novaMap: THREE.CanvasTexture;
  novaEmissive: THREE.CanvasTexture;
  ballMap: THREE.CanvasTexture;
  ballEmissive: THREE.CanvasTexture;
  bulkheadSignMap: THREE.CanvasTexture;
  bulkheadSignEmissive: THREE.CanvasTexture;
  rimSignMap: THREE.CanvasTexture;
  rimSignEmissive: THREE.CanvasTexture;
  spotlightBeam: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  flashSprite: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  mistSprite: THREE.CanvasTexture;
  vortexMap: THREE.CanvasTexture;
}

/** World half-extents covered 1:1 by the planar elliptical deck texture */
export const DECK_TEX_HALF_W = 590;
export const DECK_TEX_HALF_H = 360;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable for procedural texture');
  return [c, ctx];
}

function toTex(
  canvas: HTMLCanvasElement,
  opts?: { repeat?: [number, number]; srgb?: boolean }
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 16;
  if (opts?.srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (opts?.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deterministic pseudo-random helper so panel shading & wear stay rock-solid across loads.
 */
function hash2d(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * 1:1 World-Space Planar Industrial Steel Deck Texture (2360 x 1440 pixels -> 2 px per world unit).
 * Eliminates oval UV stretching so orthogonal steel armor plates, corner rivets, perforated
 * ventilation grates, recessed hazard strips, and the central regular octagon hub look razor-sharp
 * and true-to-proportion just like the Cyberpunk 2 reference artwork.
 */
function createDeckTextures(): {
  deckMap: THREE.CanvasTexture;
  deckBump: THREE.CanvasTexture;
  deckRoughness: THREE.CanvasTexture;
} {
  const worldW = DECK_TEX_HALF_W * 2; // 1180
  const worldH = DECK_TEX_HALF_H * 2; // 720
  const scale = 1.75; // 2065 x 1260 crisp 2K resolution with fast upload
  const cx = DECK_TEX_HALF_W;
  const cy = DECK_TEX_HALF_H;

  const [cMap, ctx] = makeCanvas(Math.round(worldW * scale), Math.round(worldH * scale));
  const [cBump, bCtx] = makeCanvas(Math.round(worldW * scale), Math.round(worldH * scale));
  const [cRough, rCtx] = makeCanvas(Math.round(worldW * scale), Math.round(worldH * scale));
  ctx.scale(scale, scale);
  bCtx.scale(scale, scale);
  rCtx.scale(scale, scale);

  // 1. Base brushed gunmetal steel gradient
  const bgGrad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 620);
  bgGrad.addColorStop(0, '#2c3542');
  bgGrad.addColorStop(0.55, '#222934');
  bgGrad.addColorStop(0.88, '#181e27');
  bgGrad.addColorStop(1, '#10151d');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, worldW, worldH);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, worldW, worldH);

  rCtx.fillStyle = '#888888';
  rCtx.fillRect(0, 0, worldW, worldH);

  // 2. Orthogonal Rectangular Armored Deck Plates (matching Cyberpunk 2 gridded steel floor!)
  const tileW = 96;
  const tileH = 88;
  const startX = cx - Math.ceil(cx / tileW) * tileW;
  const startY = cy - Math.ceil(cy / tileH) * tileH;

  for (let gx = startX, ix = 0; gx < worldW; gx += tileW, ix++) {
    for (let gy = startY, iy = 0; gy < worldH; gy += tileH, iy++) {
      const hVal = hash2d(ix, iy);
      // Subtle tonal variation from steel plate to steel plate
      if (hVal < 0.35) {
        ctx.fillStyle = 'rgba(14, 18, 25, 0.24)';
        ctx.fillRect(gx + 1, gy + 1, tileW - 2, tileH - 2);
      } else if (hVal > 0.72) {
        ctx.fillStyle = 'rgba(195, 218, 242, 0.045)';
        ctx.fillRect(gx + 1, gy + 1, tileW - 2, tileH - 2);
      }

      // Per-plate roughness variation for realistic metallic specular breakup
      const rByte = Math.round(118 + (hVal - 0.5) * 34);
      rCtx.fillStyle = `rgb(${rByte},${rByte},${rByte})`;
      rCtx.fillRect(gx + 2, gy + 2, tileW - 4, tileH - 4);

      // Subtle beveled top/left edge highlight on each plate
      ctx.strokeStyle = 'rgba(200, 220, 245, 0.065)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx + 2, gy + tileH - 2);
      ctx.lineTo(gx + 2, gy + 2);
      ctx.lineTo(gx + tileW - 2, gy + 2);
      ctx.stroke();

      // Dark recessed expansion seam around plate
      ctx.strokeStyle = 'rgba(7, 10, 15, 0.86)';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(gx, gy, tileW, tileH);

      bCtx.strokeStyle = '#1e1e1e';
      bCtx.lineWidth = 2.6;
      bCtx.strokeRect(gx, gy, tileW, tileH);

      // 4 Corner hex rivets per floor plate
      const inset = 7.5;
      const corners = [
        [gx + inset, gy + inset],
        [gx + tileW - inset, gy + inset],
        [gx + inset, gy + tileH - inset],
        [gx + tileW - inset, gy + tileH - inset],
      ];
      for (const [rx, ry] of corners) {
        ctx.fillStyle = '#0c1017';
        ctx.beginPath();
        ctx.arc(rx, ry, 2.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(155, 175, 198, 0.5)';
        ctx.beginPath();
        ctx.arc(rx - 0.5, ry - 0.5, 1.0, 0, Math.PI * 2);
        ctx.fill();

        bCtx.fillStyle = '#cccccc';
        bCtx.beginPath();
        bCtx.arc(rx, ry, 1.9, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // 3. Subtle warm industrial rust/oil patina & brushed steel micro-scratches
  for (let i = 0; i < 28; i++) {
    const px = cx + (hash2d(i, 91) - 0.5) * 920;
    const py = cy + (hash2d(91, i) - 0.5) * 520;
    const rad = 45 + hash2d(i, i) * 95;
    const pGrad = ctx.createRadialGradient(px, py, 4, px, py, rad);
    pGrad.addColorStop(
      0,
      i % 3 === 0 ? 'rgba(135, 76, 28, 0.085)' : 'rgba(10, 14, 20, 0.14)'
    );
    pGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 2600; i++) {
    const x = hash2d(i, 17) * worldW;
    const y = hash2d(17, i) * worldH;
    const len = 10 + hash2d(i, 53) * 44;
    const horiz = hash2d(53, i) < 0.75;
    const ang = (horiz ? 0 : Math.PI / 2) + (hash2d(i, 31) - 0.5) * 0.14;
    ctx.strokeStyle =
      i % 2 === 0 ? 'rgba(220, 236, 255, 0.026)' : 'rgba(0, 0, 0, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();

    rCtx.strokeStyle = i % 2 === 0 ? '#646464' : '#a8a8a8';
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    rCtx.stroke();
  }

  // 4. Recessed Perforated Honeycomb Ventilation Grates (bottom, top, left, right — matching image!)
  const drawPerforatedGrate = (gx: number, gy: number, gw: number, gh: number) => {
    ctx.save();
    ctx.translate(gx, gy);

    // Outer steel mounting bezel
    ctx.fillStyle = '#1b222c';
    ctx.fillRect(-gw / 2 - 6, -gh / 2 - 6, gw + 12, gh + 12);
    ctx.strokeStyle = '#090d13';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-gw / 2 - 6, -gh / 2 - 6, gw + 12, gh + 12);

    // Deep dark recessed vent pit
    ctx.fillStyle = '#090c12';
    ctx.fillRect(-gw / 2, -gh / 2, gw, gh);

    // Crisp dark metallic mesh grid
    ctx.strokeStyle = '#252f3d';
    ctx.lineWidth = 1.6;
    const step = 7;
    for (let x = -gw / 2 + step; x < gw / 2; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, -gh / 2);
      ctx.lineTo(x, gh / 2);
      ctx.stroke();
    }
    for (let y = -gh / 2 + step; y < gh / 2; y += step) {
      ctx.beginPath();
      ctx.moveTo(-gw / 2, y);
      ctx.lineTo(gw / 2, y);
      ctx.stroke();
    }

    // Center reinforcing rib
    ctx.fillStyle = '#1d2530';
    if (gw > gh) {
      ctx.fillRect(-3, -gh / 2, 6, gh);
    } else {
      ctx.fillRect(-gw / 2, -3, gw, 6);
    }

    // Inner bevel shadow
    ctx.strokeStyle = '#3b4758';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(-gw / 2, -gh / 2, gw, gh);
    ctx.restore();

    bCtx.save();
    bCtx.translate(gx, gy);
    bCtx.fillStyle = '#262626';
    bCtx.fillRect(-gw / 2, -gh / 2, gw, gh);
    bCtx.strokeStyle = '#b8b8b8';
    bCtx.lineWidth = 3;
    bCtx.strokeRect(-gw / 2 - 4, -gh / 2 - 4, gw + 8, gh + 8);
    bCtx.restore();
  };

  // Bottom-center & top-center wide grates + left & right side grates
  drawPerforatedGrate(cx, cy + 236, 176, 38);
  drawPerforatedGrate(cx, cy - 236, 176, 38);
  drawPerforatedGrate(cx - 432, cy, 42, 118);
  drawPerforatedGrate(cx + 432, cy, 42, 118);

  // 5. Intermittent Recessed Yellow/Black Hazard Warning Strips along inner deck perimeter
  const drawFloorHazardStrip = (
    hx: number,
    hy: number,
    ang: number,
    sw: number,
    sh: number
  ) => {
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(ang);

    ctx.fillStyle = '#10141c';
    ctx.fillRect(-sw / 2 - 3, -sh / 2 - 3, sw + 6, sh + 6);

    ctx.beginPath();
    ctx.rect(-sw / 2, -sh / 2, sw, sh);
    ctx.clip();

    ctx.fillStyle = '#141820';
    ctx.fillRect(-sw / 2, -sh / 2, sw, sh);

    ctx.fillStyle = '#c8881e'; // weathered industrial hazard amber-yellow
    const stripe = 10;
    for (let sx = -sw - 20; sx < sw + 20; sx += stripe * 2) {
      ctx.beginPath();
      ctx.moveTo(sx, sh / 2);
      ctx.lineTo(sx + stripe, sh / 2);
      ctx.lineTo(sx + stripe + sh, -sh / 2);
      ctx.lineTo(sx + sh, -sh / 2);
      ctx.closePath();
      ctx.fill();
    }

    // Grime overlay so stripes look grounded in steel
    ctx.fillStyle = 'rgba(12, 16, 22, 0.28)';
    ctx.fillRect(-sw / 2, -sh / 2, sw, sh);
    ctx.restore();

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(ang);
    ctx.strokeStyle = '#2d3746';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-sw / 2, -sh / 2, sw, sh);
    ctx.restore();
  };

  // Place 8 perimeter floor hazard pockets matching the reference image
  const hazardAngles = [-2.08, -1.06, -0.52, 0.52, 1.06, 2.08, -2.62, 2.62];
  for (const t of hazardAngles) {
    const rx = 492;
    const ry = 272;
    const hx = cx + Math.cos(t) * rx;
    const hy = cy + Math.sin(t) * ry;
    const tang = Math.atan2(ry * Math.cos(t), -rx * Math.sin(t));
    drawFloorHazardStrip(hx, hy, tang, 76, 15);
  }

  // 6. Recessed Twin Paddle Orbit Track Groove
  for (const [rx, ry, lw, col] of [
    [531, 298, 18, 'rgba(10, 14, 20, 0.55)'],
    [524, 291, 2, 'rgba(34, 230, 242, 0.16)'],
    [538, 305, 2, 'rgba(255, 150, 38, 0.14)'],
  ] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  bCtx.strokeStyle = '#2c2c2c';
  bCtx.lineWidth = 14;
  bCtx.beginPath();
  bCtx.ellipse(cx, cy, 531, 298, 0, 0, Math.PI * 2);
  bCtx.stroke();

  // 7. Central True-Proportion Regular Octagonal Armored Reactor Hatch
  const drawOctagonPath = (targetCtx: CanvasRenderingContext2D, radius: number) => {
    targetCtx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(a) * radius;
      const py = Math.sin(a) * radius;
      if (i === 0) targetCtx.moveTo(px, py);
      else targetCtx.lineTo(px, py);
    }
    targetCtx.closePath();
  };

  ctx.save();
  ctx.translate(cx, cy);
  // Outer recessed dark moat
  drawOctagonPath(ctx, 84);
  ctx.fillStyle = '#141a23';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#080b10';
  ctx.stroke();

  // Raised steel octagon ring
  drawOctagonPath(ctx, 76);
  ctx.fillStyle = '#252e3a';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(180, 204, 230, 0.25)';
  ctx.stroke();

  // Inner brushed core hatch plate
  drawOctagonPath(ctx, 62);
  ctx.fillStyle = '#1e2631';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#0b0f16';
  ctx.stroke();

  // 8 Bolts on octagon frame
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const bx = Math.cos(a) * 68;
    const by = Math.sin(a) * 68;
    ctx.fillStyle = '#0a0e14';
    ctx.beginPath();
    ctx.arc(bx, by, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7e91a8';
    ctx.beginPath();
    ctx.arc(bx - 0.5, by - 0.5, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  bCtx.save();
  bCtx.translate(cx, cy);
  drawOctagonPath(bCtx, 83);
  bCtx.lineWidth = 6;
  bCtx.strokeStyle = '#181818';
  bCtx.stroke();
  drawOctagonPath(bCtx, 62);
  bCtx.lineWidth = 3;
  bCtx.strokeStyle = '#262626';
  bCtx.stroke();
  bCtx.restore();

  return {
    deckMap: toTex(cMap, { srgb: true }),
    deckBump: toTex(cBump),
    deckRoughness: toTex(cRough),
  };
}

function createHazardStripeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#141922';
  ctx.fillRect(0, 0, 256, 64);

  // Gritty industrial hazard amber-yellow (toned down so it blends with weathered steel)
  ctx.fillStyle = '#c9881c';
  const stripeW = 22;
  for (let x = -64; x < 320; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + stripeW, 64);
    ctx.lineTo(x + stripeW + 32, 0);
    ctx.lineTo(x + 32, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Dark steel border rails top & bottom of stripe band
  ctx.fillStyle = '#1b222e';
  ctx.fillRect(0, 0, 256, 9);
  ctx.fillRect(0, 55, 256, 9);

  // Industrial wear & oil streaks
  for (let i = 0; i < 200; i++) {
    ctx.fillStyle = `rgba(9, 12, 17, ${(Math.random() * 0.34).toFixed(2)})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 64, 4 + Math.random() * 16, 2);
  }

  return toTex(c, { repeat: [68, 2], srgb: true });
}

/**
 * Heavy 3D industrial crate albedo + bump + 3 distinct glowing circuit/core emissive patterns
 * (Variant 0: PCB Traces, Variant 1: Industrial X-Core, Variant 2: Dual Reactor Bus)
 * matching the varied glowing crates in the Cyberpunk 2 reference scene.
 */
function createBrickTextures(): {
  brickAlbedo: THREE.CanvasTexture;
  brickEmissiveVariants: THREE.CanvasTexture[];
  brickDamagedEmissive: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
} {
  const size = 256;
  const [cAlb, aCtx] = makeCanvas(size, size);
  const [cDmg, dCtx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);

  // Brushed dark gunmetal outer bevel & recessed inner plate
  const grad = aCtx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#434e5e');
  grad.addColorStop(0.5, '#27303c');
  grad.addColorStop(1, '#161b24');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  // Heavy metallic outer chamfer frame
  aCtx.strokeStyle = '#68778c';
  aCtx.lineWidth = 10;
  aCtx.strokeRect(8, 8, size - 16, size - 16);

  // Dark recessed circuit cavity
  aCtx.fillStyle = '#141922';
  aCtx.fillRect(28, 28, size - 56, size - 56);

  // Corner reinforced steel bumper plates + hex bolts
  const corners = [
    [0, 0],
    [size - 44, 0],
    [0, size - 44],
    [size - 44, size - 44],
  ];
  for (const [cx, cy] of corners) {
    aCtx.fillStyle = '#313b49';
    aCtx.fillRect(cx + 4, cy + 4, 36, 36);
    aCtx.strokeStyle = '#10141c';
    aCtx.lineWidth = 3;
    aCtx.strokeRect(cx + 4, cy + 4, 36, 36);

    aCtx.fillStyle = '#0b0e14';
    aCtx.beginPath();
    aCtx.arc(cx + 22, cy + 22, 6, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.fillStyle = '#93a4b8';
    aCtx.beginPath();
    aCtx.arc(cx + 21, cy + 21, 2.8, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Bump map for raised beveled frame & corner bumpers
  bCtx.fillStyle = '#cfcfcf';
  bCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#4c4c4c';
  bCtx.fillRect(28, 28, size - 56, size - 56);
  for (const [cx, cy] of corners) {
    bCtx.fillStyle = '#efefef';
    bCtx.fillRect(cx + 4, cy + 4, 36, 36);
  }

  // Variant 0: Classic Cyberpunk PCB Circuit Traces
  const [cV0, v0] = makeCanvas(size, size);
  const drawPcbVariant = (ctx: CanvasRenderingContext2D, damaged: boolean) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    // Chamfered inner glowing frame
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(50, 32);
    ctx.lineTo(size - 50, 32);
    ctx.lineTo(size - 32, 50);
    ctx.lineTo(size - 32, size - 50);
    ctx.lineTo(size - 50, size - 32);
    ctx.lineTo(50, size - 32);
    ctx.lineTo(32, size - 50);
    ctx.lineTo(32, 50);
    ctx.closePath();
    ctx.stroke();

    // Branching PCB circuit traces
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = '#ebebeb';
    ctx.beginPath();
    ctx.moveTo(36, 86);
    ctx.lineTo(88, 86);
    ctx.lineTo(110, 64);
    ctx.lineTo(186, 64);

    ctx.moveTo(36, 170);
    ctx.lineTo(100, 170);
    ctx.lineTo(124, 192);
    ctx.lineTo(206, 192);

    ctx.moveTo(36, 128);
    ctx.lineTo(96, 128);
    ctx.moveTo(160, 128);
    ctx.lineTo(220, 128);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    for (const [nx, ny] of [
      [186, 64],
      [206, 192],
      [74, 128],
      [182, 128],
    ]) {
      ctx.beginPath();
      ctx.arc(nx, ny, 6.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(102, 102, 52, 52);
    ctx.fillRect(117, 117, 22, 22);

    if (damaged) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(34, 42);
      ctx.lineTo(102, 112);
      ctx.lineTo(148, 128);
      ctx.lineTo(214, 214);
      ctx.moveTo(148, 128);
      ctx.lineTo(206, 58);
      ctx.stroke();
    }
  };
  drawPcbVariant(v0, false);
  drawPcbVariant(dCtx, true);

  // Variant 1: Industrial Diagonal X-Cross Core Crate (prominent in reference image!)
  const [cV1, v1] = makeCanvas(size, size);
  v1.fillStyle = '#000000';
  v1.fillRect(0, 0, size, size);
  v1.strokeStyle = '#ffffff';
  v1.lineWidth = 6.5;
  v1.strokeRect(34, 34, size - 68, size - 68);
  v1.lineWidth = 8;
  v1.beginPath();
  v1.moveTo(46, 46);
  v1.lineTo(102, 102);
  v1.moveTo(size - 46, 46);
  v1.lineTo(size - 102, 102);
  v1.moveTo(46, size - 46);
  v1.lineTo(102, size - 102);
  v1.moveTo(size - 46, size - 46);
  v1.lineTo(size - 102, size - 102);
  v1.stroke();
  // Central glowing circular reactor hub
  v1.beginPath();
  v1.arc(128, 128, 30, 0, Math.PI * 2);
  v1.stroke();
  v1.fillStyle = '#ffffff';
  v1.beginPath();
  v1.arc(128, 128, 13, 0, Math.PI * 2);
  v1.fill();

  // Variant 2: Dual Parallel Bus & Octagonal Energy Cell
  const [cV2, v2] = makeCanvas(size, size);
  v2.fillStyle = '#000000';
  v2.fillRect(0, 0, size, size);
  v2.strokeStyle = '#ffffff';
  v2.lineWidth = 6.5;
  v2.strokeRect(34, 34, size - 68, size - 68);
  // 4 Cardinal bus bars + dual parallel circuit lines
  v2.lineWidth = 5.5;
  v2.beginPath();
  v2.moveTo(112, 34);
  v2.lineTo(112, 88);
  v2.moveTo(144, 34);
  v2.lineTo(144, 88);
  v2.moveTo(112, size - 34);
  v2.lineTo(112, size - 88);
  v2.moveTo(144, size - 34);
  v2.lineTo(144, size - 88);
  v2.moveTo(34, 112);
  v2.lineTo(88, 112);
  v2.moveTo(34, 144);
  v2.lineTo(88, 144);
  v2.moveTo(size - 34, 112);
  v2.lineTo(size - 88, 112);
  v2.moveTo(size - 34, 144);
  v2.lineTo(size - 88, 144);
  v2.stroke();
  // Diamond inner core
  v2.beginPath();
  v2.moveTo(128, 84);
  v2.lineTo(172, 128);
  v2.lineTo(128, 172);
  v2.lineTo(84, 128);
  v2.closePath();
  v2.stroke();
  v2.fillStyle = '#ffffff';
  v2.fillRect(116, 116, 24, 24);

  return {
    brickAlbedo: toTex(cAlb, { srgb: true }),
    brickEmissiveVariants: [toTex(cV0), toTex(cV1), toTex(cV2)],
    brickDamagedEmissive: toTex(cDmg),
    brickBump: toTex(cBump),
  };
}

/**
 * Nova fuel canister albedo + separate emissive mask so dark steel rib cages & hazard collars
 * remain crisp dark 3D metal while only the inner plasma windows glow fiery orange!
 */
function createNovaCanisterTextures(): {
  novaMap: THREE.CanvasTexture;
  novaEmissive: THREE.CanvasTexture;
} {
  const [cAlb, ctx] = makeCanvas(256, 256);
  const [cEm, eCtx] = makeCanvas(256, 256);

  ctx.fillStyle = '#1b212b';
  ctx.fillRect(0, 0, 256, 256);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 256);

  // Top & bottom dark steel collars with subtle hazard stripes
  ctx.fillStyle = '#d48c1c';
  for (let x = -32; x < 288; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 10);
    ctx.lineTo(x + 15, 10);
    ctx.lineTo(x + 27, 46);
    ctx.lineTo(x + 12, 46);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, 210);
    ctx.lineTo(x + 15, 210);
    ctx.lineTo(x + 27, 246);
    ctx.lineTo(x + 12, 246);
    ctx.closePath();
    ctx.fill();
  }

  // Molten plasma chamber band (both albedo and emissive!)
  const grad = ctx.createLinearGradient(0, 62, 0, 194);
  grad.addColorStop(0, '#c2410c');
  grad.addColorStop(0.5, '#ffb84d');
  grad.addColorStop(1, '#c2410c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 64, 256, 128);

  const eGrad = eCtx.createLinearGradient(0, 62, 0, 194);
  eGrad.addColorStop(0, '#ff5500');
  eGrad.addColorStop(0.5, '#ffe082');
  eGrad.addColorStop(1, '#ff5500');
  eCtx.fillStyle = eGrad;
  eCtx.fillRect(0, 66, 256, 124);

  // Heavy dark gunmetal vertical containment ribs & horizontal retaining ring (blocks emissive!)
  for (const target of [ctx, eCtx]) {
    target.fillStyle = target === eCtx ? '#000000' : '#181e27';
    target.fillRect(0, 122, 256, 12);
    for (let x = 12; x < 256; x += 42.6) {
      target.fillRect(x, 56, 15, 144);
    }
  }

  return {
    novaMap: toTex(cAlb, { srgb: true }),
    novaEmissive: toTex(cEm, { srgb: true }),
  };
}

/**
 * Molten-seam dark metallic ball texture: dark brushed gunmetal-bronze armor panels
 * separated by glowing golden-amber molten energy seams so the ball's outer circular edge
 * stays razor-sharp while looking like the glowing golden core sphere in the reference artwork.
 */
function createBallTextures(): {
  ballMap: THREE.CanvasTexture;
  ballEmissive: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 128;
  const [cAlb, aCtx] = makeCanvas(w, h);
  const [cEm, eCtx] = makeCanvas(w, h);

  // Dark metallic bronze-gunmetal shell base
  const metalGrad = aCtx.createLinearGradient(0, 0, 0, h);
  metalGrad.addColorStop(0, '#4f5b6b');
  metalGrad.addColorStop(0.5, '#2b3340');
  metalGrad.addColorStop(1, '#485363');
  aCtx.fillStyle = metalGrad;
  aCtx.fillRect(0, 0, w, h);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Glowing molten core channels cutting across the metallic sphere
  const drawSeams = (ctx: CanvasRenderingContext2D, col: string, lw: number) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    // Equatorial molten channel
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    // 3 Meridional channels
    for (const x of [w * 0.18, w * 0.52, w * 0.85]) {
      ctx.moveTo(x, 6);
      ctx.lineTo(x, h - 6);
    }
    ctx.stroke();

    // Glowing intersection nodes
    ctx.fillStyle = col;
    for (const x of [w * 0.18, w * 0.52, w * 0.85]) {
      ctx.beginPath();
      ctx.arc(x, h * 0.5, lw * 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  drawSeams(aCtx, '#ffb340', 8);
  drawSeams(aCtx, '#fff3c4', 3.5);
  drawSeams(eCtx, '#ff9820', 9);
  drawSeams(eCtx, '#ffffff', 4);

  return {
    ballMap: toTex(cAlb, { srgb: true }),
    ballEmissive: toTex(cEm, { srgb: true }),
  };
}

/**
 * 1) Upper Bulkhead Monument Sign ("TURA" large warm embossed bronze-amber letters on heavy riveted steel)
 * 2) Inner Rim Tactical Sign ("TURA" flanked by glowing cyan PCB circuit wings, right on top rim!)
 */
function createBunkerSignTextures(): {
  bulkheadSignMap: THREE.CanvasTexture;
  bulkheadSignEmissive: THREE.CanvasTexture;
  rimSignMap: THREE.CanvasTexture;
  rimSignEmissive: THREE.CanvasTexture;
} {
  // --- A. Upper Bulkhead Monument Sign ---
  const bw = 512;
  const bh = 144;
  const [cBulkAlb, baCtx] = makeCanvas(bw, bh);
  const [cBulkEm, beCtx] = makeCanvas(bw, bh);

  const plateGrad = baCtx.createLinearGradient(0, 0, 0, bh);
  plateGrad.addColorStop(0, '#232b37');
  plateGrad.addColorStop(0.5, '#151b24');
  plateGrad.addColorStop(1, '#0e1219');
  baCtx.fillStyle = plateGrad;
  baCtx.fillRect(0, 0, bw, bh);

  baCtx.strokeStyle = '#3b4658';
  baCtx.lineWidth = 10;
  baCtx.strokeRect(6, 6, bw - 12, bh - 12);
  baCtx.strokeStyle = '#0a0d13';
  baCtx.lineWidth = 3;
  baCtx.strokeRect(16, 16, bw - 32, bh - 32);

  beCtx.fillStyle = '#000000';
  beCtx.fillRect(0, 0, bw, bh);

  // Heavy industrial block TURA lettering
  baCtx.font = '800 92px "Space Grotesk", system-ui, sans-serif';
  baCtx.textAlign = 'center';
  baCtx.textBaseline = 'middle';
  baCtx.fillStyle = '#090c12';
  baCtx.fillText('TURA', bw / 2 + 3, bh / 2 + 5);
  const letterGrad = baCtx.createLinearGradient(0, 26, 0, bh - 26);
  letterGrad.addColorStop(0, '#ffd494');
  letterGrad.addColorStop(0.55, '#e89838');
  letterGrad.addColorStop(1, '#9c5a18');
  baCtx.fillStyle = letterGrad;
  baCtx.fillText('TURA', bw / 2, bh / 2 + 2);

  beCtx.font = '800 92px "Space Grotesk", system-ui, sans-serif';
  beCtx.textAlign = 'center';
  beCtx.textBaseline = 'middle';
  beCtx.fillStyle = '#e08b2c';
  beCtx.fillText('TURA', bw / 2, bh / 2 + 2);

  // --- B. Inner Rim Tactical TURA Plaque with Cyan Circuit Wings ---
  const rw = 640;
  const rh = 112;
  const [cRimAlb, raCtx] = makeCanvas(rw, rh);
  const [cRimEm, reCtx] = makeCanvas(rw, rh);

  raCtx.fillStyle = '#171d27';
  raCtx.fillRect(0, 0, rw, rh);
  raCtx.strokeStyle = '#333e4f';
  raCtx.lineWidth = 6;
  raCtx.strokeRect(4, 4, rw - 8, rh - 8);

  reCtx.fillStyle = '#000000';
  reCtx.fillRect(0, 0, rw, rh);

  // Top amber accent pin-stripes left & right
  for (const [ctx, col] of [
    [raCtx, '#f59e0b'],
    [reCtx, '#ff8c1a'],
  ] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(28, 22);
    ctx.lineTo(188, 22);
    ctx.moveTo(rw - 28, 22);
    ctx.lineTo(rw - 188, 22);
    ctx.stroke();
  }

  // Cyan circuit trace wings flanking TURA (just like Cyberpunk 2 top rim!)
  const drawCircuitWing = (ctx: CanvasRenderingContext2D, dir: 1 | -1) => {
    ctx.save();
    ctx.translate(rw / 2, rh / 2);
    ctx.scale(dir, 1);
    ctx.strokeStyle = '#22e6f2';
    ctx.fillStyle = '#22e6f2';
    ctx.lineWidth = 3.5;

    ctx.beginPath();
    ctx.moveTo(118, 6);
    ctx.lineTo(164, 6);
    ctx.lineTo(182, 22);
    ctx.lineTo(284, 22);

    ctx.moveTo(108, 24);
    ctx.lineTo(154, 24);
    ctx.lineTo(168, 36);
    ctx.lineTo(256, 36);

    ctx.moveTo(128, -10);
    ctx.lineTo(212, -10);
    ctx.lineTo(226, 4);
    ctx.lineTo(292, 4);
    ctx.stroke();

    for (const [nx, ny] of [
      [284, 22],
      [256, 36],
      [292, 4],
      [118, 6],
    ]) {
      ctx.beginPath();
      ctx.arc(nx, ny, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  drawCircuitWing(raCtx, -1);
  drawCircuitWing(raCtx, 1);
  drawCircuitWing(reCtx, -1);
  drawCircuitWing(reCtx, 1);

  // Center crisp TURA typography
  for (const [ctx, col] of [
    [raCtx, '#f3c27e'],
    [reCtx, '#e89b3c'],
  ] as const) {
    ctx.font = '800 58px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = col;
    ctx.fillText('TURA', rw / 2, rh / 2 + 2);
  }

  return {
    bulkheadSignMap: toTex(cBulkAlb, { srgb: true }),
    bulkheadSignEmissive: toTex(cBulkEm, { srgb: true }),
    rimSignMap: toTex(cRimAlb, { srgb: true }),
    rimSignEmissive: toTex(cRimEm, { srgb: true }),
  };
}

/**
 * Tapered volumetric overhead spotlight beam texture (zero hard edges on any side).
 */
function createSpotlightBeamTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1); // 0 = top source, 1 = bottom fadeout
    // Cone widens smoothly from top to bottom
    const halfWidth = 0.16 + v * 0.34;
    // Smooth fade-in at very top and smooth fade-out toward bottom
    const topFade = Math.min(1, v / 0.12);
    const botFade = Math.pow(1 - v, 1.55);
    const vAlpha = topFade * botFade;

    for (let x = 0; x < w; x++) {
      const u = (x / (w - 1) - 0.5) / halfWidth; // -1..1 across cone
      const dist = Math.abs(u);
      if (dist >= 1) continue;
      const hAlpha = Math.pow(Math.cos(dist * Math.PI * 0.5), 1.7);
      const a = Math.round(vAlpha * hAlpha * 255);
      const idx = (y * w + x) * 4;
      data[idx + 0] = 215;
      data[idx + 1] = 236;
      data[idx + 2] = 255;
      data[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTex(c, { srgb: true });
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.78)');
  grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return toTex(c, { srgb: true });
}

function createFlashSpriteTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.translate(64, 64);

  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 52);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.3, 'rgba(255, 215, 140, 0.85)');
  grad.addColorStop(0.65, 'rgba(255, 140, 36, 0.25)');
  grad.addColorStop(1, 'rgba(255, 120, 20, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 250, 235, 0.95)';
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    ctx.beginPath();
    ctx.moveTo(0, -60);
    ctx.lineTo(4.2, 0);
    ctx.lineTo(0, 60);
    ctx.lineTo(-4.2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  return toTex(c, { srgb: true });
}

function createSmokeSpriteTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 58);
  grad.addColorStop(0, 'rgba(180, 195, 210, 0.45)');
  grad.addColorStop(0.45, 'rgba(120, 136, 154, 0.24)');
  grad.addColorStop(1, 'rgba(70, 82, 98, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return toTex(c, { srgb: true });
}

function createMistSpriteTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  // Multi-puff organic industrial steam cloud
  const puffs = [
    [128, 128, 118, 0.22],
    [96, 114, 78, 0.14],
    [162, 136, 82, 0.14],
    [122, 154, 72, 0.12],
  ];
  for (const [px, py, pr, alpha] of puffs) {
    const grad = ctx.createRadialGradient(px, py, 6, px, py, pr);
    grad.addColorStop(0, `rgba(176, 200, 224, ${alpha})`);
    grad.addColorStop(0.55, `rgba(120, 146, 174, ${(alpha * 0.42).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(65, 84, 108, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTex(c, { srgb: true });
}

function createVortexTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.translate(128, 128);

  const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, 124);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.35)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 124, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  for (let arm = 0; arm < 4; arm++) {
    ctx.save();
    ctx.rotate((arm * Math.PI) / 2);
    ctx.beginPath();
    for (let t = 0.2; t < 4.0; t += 0.12) {
      const r = (t / 4.0) * 116;
      const a = t * 1.45;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (t === 0.2) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  return toTex(c, { srgb: true });
}

export function createIndustrialTextures(): IndustrialTextures {
  const { deckMap, deckBump, deckRoughness } = createDeckTextures();
  const { brickAlbedo, brickEmissiveVariants, brickDamagedEmissive, brickBump } =
    createBrickTextures();
  const { novaMap, novaEmissive } = createNovaCanisterTextures();
  const { ballMap, ballEmissive } = createBallTextures();
  const {
    bulkheadSignMap,
    bulkheadSignEmissive,
    rimSignMap,
    rimSignEmissive,
  } = createBunkerSignTextures();

  return {
    deckMap,
    deckBump,
    deckRoughness,
    hazardMap: createHazardStripeTexture(),
    brickAlbedo,
    brickEmissiveVariants,
    brickDamagedEmissive,
    brickBump,
    novaMap,
    novaEmissive,
    ballMap,
    ballEmissive,
    bulkheadSignMap,
    bulkheadSignEmissive,
    rimSignMap,
    rimSignEmissive,
    spotlightBeam: createSpotlightBeamTexture(),
    glowSprite: createGlowSpriteTexture(),
    flashSprite: createFlashSpriteTexture(),
    smokeSprite: createSmokeSpriteTexture(),
    mistSprite: createMistSpriteTexture(),
    vortexMap: createVortexTexture(),
  };
}

export function createBadgeTexture(
  label: string,
  accentColor: string,
  isHazard = false
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(160, 160);
  ctx.translate(80, 80);

  ctx.fillStyle = isHazard ? 'rgba(32, 10, 12, 0.94)' : 'rgba(10, 18, 28, 0.94)';
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 8;

  if (isHazard) {
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.lineTo(64, 0);
    ctx.lineTo(0, 64);
    ctx.lineTo(-64, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 34px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 2);

  return toTex(c, { srgb: true });
}

export function createFloatingLabelTexture(
  text: string,
  color: string
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(320, 80);
  ctx.font = '700 36px "Space Grotesk", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(7, 10, 16, 0.9)';
  ctx.strokeText(text, 160, 40);
  ctx.fillStyle = color;
  ctx.fillText(text, 160, 40);
  return toTex(c, { srgb: true });
}
