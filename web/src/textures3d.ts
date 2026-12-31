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
  glowSprite: THREE.CanvasTexture;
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
  tex.anisotropy = 4;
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

function createDeckTextures(): {
  deckMap: THREE.CanvasTexture;
  deckBump: THREE.CanvasTexture;
  deckRoughness: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cBump, bCtx] = makeCanvas(w, h);
  const [cRough, rCtx] = makeCanvas(w, h);

  // Base dark brushed gunmetal
  const bgGrad = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.52);
  bgGrad.addColorStop(0, '#2a333f');
  bgGrad.addColorStop(0.55, '#1d242e');
  bgGrad.addColorStop(1, '#10141b');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  rCtx.fillStyle = '#929292';
  rCtx.fillRect(0, 0, w, h);

  // Subtle metallic micro-grain & weathered scratches
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const len = 8 + Math.random() * 44;
    const ang = (Math.random() - 0.5) * 0.4 + (i % 2 === 0 ? 0 : Math.PI / 2);
    ctx.strokeStyle =
      Math.random() < 0.5
        ? 'rgba(255, 255, 255, 0.028)'
        : 'rgba(0, 0, 0, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();

    rCtx.strokeStyle = Math.random() < 0.5 ? '#666666' : '#b4b4b4';
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    rCtx.stroke();
  }

  // Heavy riveted steel floor panel grid seams
  const step = 128;
  ctx.strokeStyle = 'rgba(6, 9, 14, 0.72)';
  ctx.lineWidth = 3;
  bCtx.strokeStyle = '#202020';
  bCtx.lineWidth = 4;

  for (let x = 0; x <= w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, h);
    bCtx.stroke();

    // Subtle specular highlight beside seam
    ctx.strokeStyle = 'rgba(180, 205, 230, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 2, 0);
    ctx.lineTo(x + 2, h);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(6, 9, 14, 0.72)';
    ctx.lineWidth = 3;
  }

  for (let y = 0; y <= h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(w, y);
    bCtx.stroke();
  }

  // Corner bolts on every steel deck panel
  for (let px = 0; px < w; px += step) {
    for (let py = 0; py < h; py += step) {
      const offsets = [
        [12, 12],
        [step - 12, 12],
        [12, step - 12],
        [step - 12, step - 12],
      ];
      for (const [ox, oy] of offsets) {
        ctx.fillStyle = '#0c1016';
        ctx.beginPath();
        ctx.arc(px + ox, py + oy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(px + ox - 0.6, py + oy - 0.6, 1.8, 0, Math.PI * 2);
        ctx.fill();

        bCtx.fillStyle = '#d4d4d4';
        bCtx.beginPath();
        bCtx.arc(px + ox, py + oy, 3, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Central octagonal recessed deck platform
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const r = 92;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(12, 17, 25, 0.45)';
  ctx.fill();
  ctx.stroke();

  // Subtle concentric tactical range rings
  ctx.strokeStyle = 'rgba(34, 230, 242, 0.08)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  for (const r of [190, 320, 445]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Subtle stenciled TURA bunker deck watermark near top
  ctx.fillStyle = 'rgba(255, 159, 46, 0.14)';
  ctx.font = '700 44px "Space Grotesk", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TURA // SECTOR 07', 0, -370);
  ctx.restore();

  return {
    deckMap: toTex(cMap, { srgb: true }),
    deckBump: toTex(cBump),
    deckRoughness: toTex(cRough),
  };
}

function createHazardStripeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#14181f';
  ctx.fillRect(0, 0, 256, 64);

  ctx.fillStyle = '#d98218';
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

  // Subtle industrial grime overlay
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = `rgba(10, 12, 16, ${(Math.random() * 0.22).toFixed(2)})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 64, 4 + Math.random() * 14, 2);
  }

  return toTex(c, { repeat: [18, 1], srgb: true });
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

  // Dark metallic armored crate casing
  const grad = aCtx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#3e4756');
  grad.addColorStop(0.5, '#252c37');
  grad.addColorStop(1, '#151a22');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  // Outer chamfer frame
  aCtx.strokeStyle = '#64748b';
  aCtx.lineWidth = 10;
  aCtx.strokeRect(10, 10, size - 20, size - 20);

  // Inner dark recessed plate
  aCtx.fillStyle = '#181e28';
  aCtx.fillRect(26, 26, size - 52, size - 52);

  // Corner bolts
  const boltPts = [
    [22, 22],
    [size - 22, 22],
    [22, size - 22],
    [size - 22, size - 22],
  ];
  for (const [bx, by] of boltPts) {
    aCtx.fillStyle = '#0d1117';
    aCtx.beginPath();
    aCtx.arc(bx, by, 7, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.fillStyle = '#94a3b8';
    aCtx.beginPath();
    aCtx.arc(bx - 1, by - 1, 3.5, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Bump map for chamfer & recessed circuit channel
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#686868';
  bCtx.fillRect(24, 24, size - 48, size - 48);

  // Glowing cyber-circuit traces (white mask tinted by material.emissive!)
  const drawCircuits = (ctx: CanvasRenderingContext2D, damaged: boolean) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    // Glowing outer perimeter seam
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(28, 28, size - 56, size - 56);

    // Crisp inner cyber-circuit traces
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#d8d8d8';
    ctx.beginPath();
    ctx.moveTo(46, 92);
    ctx.lineTo(94, 92);
    ctx.lineTo(118, 68);
    ctx.lineTo(176, 68);

    ctx.moveTo(46, 164);
    ctx.lineTo(106, 164);
    ctx.lineTo(134, 188);
    ctx.lineTo(208, 188);

    ctx.moveTo(160, 128);
    ctx.lineTo(208, 128);
    ctx.stroke();

    // Central luminous core node
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(102, 102, 52, 52);
    ctx.fillStyle = '#303030';
    ctx.fillRect(114, 114, 28, 28);

    if (damaged) {
      // Fracture crack glowing intensely through damaged armor
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(30, 38);
      ctx.lineTo(96, 104);
      ctx.lineTo(140, 120);
      ctx.lineTo(192, 198);
      ctx.lineTo(226, 224);
      ctx.moveTo(140, 120);
      ctx.lineTo(196, 62);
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
  ctx.fillStyle = '#1b1d24';
  ctx.fillRect(0, 0, 256, 256);

  // Hazard bands top & bottom
  ctx.fillStyle = '#f59e0b';
  for (let x = -32; x < 288; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 30, 56);
    ctx.lineTo(x + 14, 56);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, 200);
    ctx.lineTo(x + 16, 200);
    ctx.lineTo(x + 30, 256);
    ctx.lineTo(x + 14, 256);
    ctx.closePath();
    ctx.fill();
  }

  // Molten glowing plasma window in middle
  const grad = ctx.createLinearGradient(0, 66, 0, 190);
  grad.addColorStop(0, '#ff4500');
  grad.addColorStop(0.5, '#ffbe3b');
  grad.addColorStop(1, '#ff4500');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 70, 256, 116);

  // Vertical armored cage bars
  ctx.fillStyle = '#11151d';
  for (let x = 20; x < 256; x += 64) {
    ctx.fillRect(x, 64, 14, 128);
  }

  return toTex(c, { srgb: true });
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.2)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return toTex(c, { srgb: true });
}

function createMistSpriteTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 122);
  grad.addColorStop(0, 'rgba(160, 190, 215, 0.22)');
  grad.addColorStop(0.5, 'rgba(120, 150, 180, 0.08)');
  grad.addColorStop(1, 'rgba(80, 100, 125, 0)');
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
    glowSprite: createGlowSpriteTexture(),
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
