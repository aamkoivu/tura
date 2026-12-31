import * as THREE from 'three';

export interface IndustrialTextures {
  deckMap: THREE.CanvasTexture;
  deckBump: THREE.CanvasTexture;
  deckRoughness: THREE.CanvasTexture;
  hazardMap: THREE.CanvasTexture;
  brickAlbedo: THREE.CanvasTexture;
  brickEmissive: THREE.CanvasTexture;
  brickDamagedEmissive: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  novaMap: THREE.CanvasTexture;
  bunkerSignMap: THREE.CanvasTexture;
  bunkerSignEmissive: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  flashSprite: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  mistSprite: THREE.CanvasTexture;
  vortexMap: THREE.CanvasTexture;
}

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
 * Radial steel bunker deck plates with recessed ventilation grates, octagonal center hub,
 * brushed scratches, and perimeter hazard markings rendered at crisp 2048x2048.
 */
function createDeckTextures(): {
  deckMap: THREE.CanvasTexture;
  deckBump: THREE.CanvasTexture;
  deckRoughness: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;
  const scale = 2; // 2048x2048 native crispness!
  const cx = w / 2;
  const cy = h / 2;
  const [cMap, ctx] = makeCanvas(w * scale, h * scale);
  const [cBump, bCtx] = makeCanvas(w * scale, h * scale);
  const [cRough, rCtx] = makeCanvas(w * scale, h * scale);
  ctx.scale(scale, scale);
  bCtx.scale(scale, scale);
  rCtx.scale(scale, scale);

  // Deep brushed gunmetal base
  const bgGrad = ctx.createRadialGradient(cx, cy, 30, cx, cy, w * 0.52);
  bgGrad.addColorStop(0, '#2a323e');
  bgGrad.addColorStop(0.45, '#1f2630');
  bgGrad.addColorStop(0.85, '#151b23');
  bgGrad.addColorStop(1, '#0d1118');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  rCtx.fillStyle = '#868686';
  rCtx.fillRect(0, 0, w, h);

  // Brushed directional metallic grain & subtle oil/wear patches
  for (let i = 0; i < 2200; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const len = 10 + Math.random() * 52;
    const ang = Math.atan2(y - cy, x - cx) + (Math.random() < 0.5 ? 0 : Math.PI / 2);
    ctx.strokeStyle =
      Math.random() < 0.45
        ? 'rgba(215, 232, 250, 0.028)'
        : 'rgba(0, 0, 0, 0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();

    rCtx.strokeStyle = Math.random() < 0.5 ? '#5c5c5c' : '#ababab';
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    rCtx.stroke();
  }

  // Concentric deck plate rings
  const ringRadii = [118, 228, 342, 446];
  for (const r of ringRadii) {
    ctx.strokeStyle = 'rgba(6, 9, 14, 0.8)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(190, 215, 240, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
    ctx.stroke();

    bCtx.strokeStyle = '#1d1d1d';
    bCtx.lineWidth = 5;
    bCtx.beginPath();
    bCtx.arc(cx, cy, r, 0, Math.PI * 2);
    bCtx.stroke();
  }

  // 16 radial steel plate seams + rivets flanking each seam
  const spokes = 16;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const innerR = i % 2 === 0 ? 118 : 228;

    ctx.strokeStyle = 'rgba(6, 9, 14, 0.78)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx + cos * innerR, cy + sin * innerR);
    ctx.lineTo(cx + cos * 510, cy + sin * 510);
    ctx.stroke();

    bCtx.strokeStyle = '#202020';
    bCtx.lineWidth = 4;
    bCtx.beginPath();
    bCtx.moveTo(cx + cos * innerR, cy + sin * innerR);
    bCtx.lineTo(cx + cos * 510, cy + sin * 510);
    bCtx.stroke();

    // Rivets along radial seams
    const perpX = -sin;
    const perpY = cos;
    for (const rr of [145, 206, 255, 318, 368, 422]) {
      if (rr < innerR + 12) continue;
      for (const side of [-10, 10]) {
        const bx = cx + cos * rr + perpX * side;
        const by = cy + sin * rr + perpY * side;
        ctx.fillStyle = '#0a0d13';
        ctx.beginPath();
        ctx.arc(bx, by, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#58667a';
        ctx.beginPath();
        ctx.arc(bx - 0.6, by - 0.6, 1.5, 0, Math.PI * 2);
        ctx.fill();

        bCtx.fillStyle = '#d8d8d8';
        bCtx.beginPath();
        bCtx.arc(bx, by, 2.8, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Recessed dark industrial floor grates (top & bottom of center zone)
  const drawGrate = (gx: number, gy: number, gw: number, gh: number) => {
    ctx.save();
    ctx.translate(gx, gy);
    ctx.fillStyle = '#0c1017';
    ctx.fillRect(-gw / 2, -gh / 2, gw, gh);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.strokeRect(-gw / 2, -gh / 2, gw, gh);

    // Crosshatch grate bars
    ctx.strokeStyle = '#252f3d';
    ctx.lineWidth = 2;
    for (let x = -gw / 2 + 8; x < gw / 2; x += 10) {
      ctx.beginPath();
      ctx.moveTo(x, -gh / 2);
      ctx.lineTo(x, gh / 2);
      ctx.stroke();
    }
    for (let y = -gh / 2 + 8; y < gh / 2; y += 10) {
      ctx.beginPath();
      ctx.moveTo(-gw / 2, y);
      ctx.lineTo(gw / 2, y);
      ctx.stroke();
    }
    ctx.restore();

    bCtx.save();
    bCtx.translate(gx, gy);
    bCtx.fillStyle = '#242424';
    bCtx.fillRect(-gw / 2, -gh / 2, gw, gh);
    bCtx.restore();
  };

  drawGrate(cx, cy - 285, 190, 44);
  drawGrate(cx, cy + 285, 190, 44);

  // Heavy central octagonal recessed armored hub
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const r = 104;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#1b222c';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#090c11';
  ctx.stroke();

  // Inner chamfer bevel ring
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const r = 90;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.stroke();

  // Subtle recessed inner amber/cyan caution markers around rim
  ctx.strokeStyle = 'rgba(34, 230, 242, 0.12)';
  ctx.lineWidth = 2;
  ctx.setLineDash([18, 14]);
  ctx.beginPath();
  ctx.arc(0, 0, 396, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  return {
    deckMap: toTex(cMap, { srgb: true }),
    deckBump: toTex(cBump),
    deckRoughness: toTex(cRough),
  };
}

function createHazardStripeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#11151c';
  ctx.fillRect(0, 0, 256, 64);

  ctx.fillStyle = '#e08b1a';
  const stripeW = 24;
  for (let x = -64; x < 320; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + stripeW, 64);
    ctx.lineTo(x + stripeW + 34, 0);
    ctx.lineTo(x + 34, 0);
    ctx.closePath();
    ctx.fill();
  }

  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = `rgba(8, 10, 14, ${(Math.random() * 0.26).toFixed(2)})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 64, 4 + Math.random() * 14, 2);
  }

  return toTex(c, { repeat: [22, 1], srgb: true });
}

function createBrickTextures(): {
  brickAlbedo: THREE.CanvasTexture;
  brickEmissive: THREE.CanvasTexture;
  brickDamagedEmissive: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
} {
  const size = 256;
  const [cAlb, aCtx] = makeCanvas(size, size);
  const [cEm, eCtx] = makeCanvas(size, size);
  const [cDmg, dCtx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);

  // Heavy dark gunmetal armor crate casing (high contrast against glowing circuits!)
  const grad = aCtx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#323a47');
  grad.addColorStop(0.5, '#1d232d');
  grad.addColorStop(1, '#10141c');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  // Thick metallic chamfer border
  aCtx.strokeStyle = '#556275';
  aCtx.lineWidth = 12;
  aCtx.strokeRect(10, 10, size - 20, size - 20);

  // Dark recessed core panel
  aCtx.fillStyle = '#11161f';
  aCtx.fillRect(28, 28, size - 56, size - 56);

  // Corner hex bolts
  const boltPts = [
    [22, 22],
    [size - 22, 22],
    [22, size - 22],
    [size - 22, size - 22],
  ];
  for (const [bx, by] of boltPts) {
    aCtx.fillStyle = '#090c11';
    aCtx.beginPath();
    aCtx.arc(bx, by, 7.5, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.fillStyle = '#8fa0b5';
    aCtx.beginPath();
    aCtx.arc(bx - 1, by - 1, 3.5, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Bump map for raised beveled armor border and recessed circuit channels
  bCtx.fillStyle = '#d0d0d0';
  bCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#555555';
  bCtx.fillRect(24, 24, size - 48, size - 48);

  const drawCircuits = (ctx: CanvasRenderingContext2D, damaged: boolean) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    // Razor-sharp glowing inner frame
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(30, 30, size - 60, size - 60);

    // Intricate cyberpunk PCB traces
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = '#e5e5e5';
    ctx.beginPath();
    ctx.moveTo(42, 86);
    ctx.lineTo(94, 86);
    ctx.lineTo(116, 64);
    ctx.lineTo(188, 64);

    ctx.moveTo(42, 170);
    ctx.lineTo(106, 170);
    ctx.lineTo(132, 192);
    ctx.lineTo(212, 192);

    ctx.moveTo(156, 128);
    ctx.lineTo(212, 128);
    ctx.moveTo(42, 128);
    ctx.lineTo(96, 128);
    ctx.stroke();

    // Glowing circuit nodes
    ctx.fillStyle = '#ffffff';
    for (const [nx, ny] of [
      [188, 64],
      [212, 128],
      [212, 192],
      [42, 86],
      [42, 170],
    ]) {
      ctx.beginPath();
      ctx.arc(nx, ny, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center diamond/square energy core
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(104, 104, 48, 48);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(118, 118, 20, 20);

    if (damaged) {
      // Blazing armor crack leaking core energy
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(26, 36);
      ctx.lineTo(98, 108);
      ctx.lineTo(142, 124);
      ctx.lineTo(194, 200);
      ctx.lineTo(230, 228);
      ctx.moveTo(142, 124);
      ctx.lineTo(202, 56);
      ctx.stroke();
    }
  };

  drawCircuits(eCtx, false);
  drawCircuits(dCtx, true);

  return {
    brickAlbedo: toTex(cAlb, { srgb: true }),
    brickEmissive: toTex(cEm),
    brickDamagedEmissive: toTex(cDmg),
    brickBump: toTex(cBump),
  };
}

function createNovaCanisterTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#f59e0b';
  for (let x = -32; x < 288; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 30, 52);
    ctx.lineTo(x + 14, 52);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, 204);
    ctx.lineTo(x + 16, 204);
    ctx.lineTo(x + 30, 256);
    ctx.lineTo(x + 14, 256);
    ctx.closePath();
    ctx.fill();
  }

  const grad = ctx.createLinearGradient(0, 62, 0, 194);
  grad.addColorStop(0, '#ff4500');
  grad.addColorStop(0.5, '#ffd059');
  grad.addColorStop(1, '#ff4500');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 66, 256, 124);

  ctx.fillStyle = '#11151d';
  for (let x = 20; x < 256; x += 64) {
    ctx.fillRect(x, 60, 14, 136);
  }

  return toTex(c, { srgb: true });
}

function createBunkerSignTextures(): {
  bunkerSignMap: THREE.CanvasTexture;
  bunkerSignEmissive: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 128;
  const [cAlb, aCtx] = makeCanvas(w, h);
  const [cEm, eCtx] = makeCanvas(w, h);

  // Dark steel plaque background
  aCtx.fillStyle = '#161c26';
  aCtx.fillRect(0, 0, w, h);
  aCtx.strokeStyle = '#3c4759';
  aCtx.lineWidth = 8;
  aCtx.strokeRect(6, 6, w - 12, h - 12);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Bold industrial TURA lettering
  for (const [ctx, color] of [
    [aCtx, '#f59e0b'],
    [eCtx, '#ff9626'],
  ] as const) {
    ctx.fillStyle = color;
    ctx.font = '700 72px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('T U R A', w / 2, h / 2 - 4);
  }

  // Cyan tactical circuit underlines left & right (just like Cyberpunk 2 header!)
  for (const [ctx, color] of [
    [aCtx, '#22e6f2'],
    [eCtx, '#22e6f2'],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(32, h - 22);
    ctx.lineTo(155, h - 22);
    ctx.lineTo(175, h - 34);
    ctx.moveTo(w - 32, h - 22);
    ctx.lineTo(w - 155, h - 22);
    ctx.lineTo(w - 175, h - 34);
    ctx.stroke();
  }

  return {
    bunkerSignMap: toTex(cAlb, { srgb: true }),
    bunkerSignEmissive: toTex(cEm, { srgb: true }),
  };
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

  // Soft hot core
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 52);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.3, 'rgba(255, 215, 140, 0.85)');
  grad.addColorStop(0.65, 'rgba(255, 140, 36, 0.25)');
  grad.addColorStop(1, 'rgba(255, 120, 20, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.fill();

  // Sharp welding starburst rays
  ctx.fillStyle = 'rgba(255, 250, 235, 0.95)';
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    ctx.beginPath();
    ctx.moveTo(0, -60);
    ctx.lineTo(4.5, 0);
    ctx.lineTo(0, 60);
    ctx.lineTo(-4.5, 0);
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
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 122);
  grad.addColorStop(0, 'rgba(165, 195, 220, 0.26)');
  grad.addColorStop(0.5, 'rgba(115, 145, 175, 0.1)');
  grad.addColorStop(1, 'rgba(70, 90, 115, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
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
  const { brickAlbedo, brickEmissive, brickDamagedEmissive, brickBump } =
    createBrickTextures();
  const { bunkerSignMap, bunkerSignEmissive } = createBunkerSignTextures();

  return {
    deckMap,
    deckBump,
    deckRoughness,
    hazardMap: createHazardStripeTexture(),
    brickAlbedo,
    brickEmissive,
    brickDamagedEmissive,
    brickBump,
    novaMap: createNovaCanisterTexture(),
    bunkerSignMap,
    bunkerSignEmissive,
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
