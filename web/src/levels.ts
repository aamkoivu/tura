import type { LevelBrickSpec, LevelDef } from './types';

export const HP_COLORS: Record<number, string> = {
  1: '#24e6f5', // Electric Cyan-Teal
  2: '#f5a623', // Industrial Amber-Gold
  3: '#ff731c', // Molten Copper-Orange
  4: '#ff4733', // Reactor Vermilion
  5: '#ff2b4a', // Core Crimson
};

export function colorForHp(hp: number): string {
  if (hp <= 1) return HP_COLORS[1];
  if (hp === 2) return HP_COLORS[2];
  if (hp === 3) return HP_COLORS[3];
  if (hp === 4) return HP_COLORS[4];
  return HP_COLORS[5];
}

function makeOvalRing(
  count: number,
  rx: number,
  ry: number,
  hp: number,
  w = 40,
  h = 24,
  opts?: {
    phase?: number;
    orbitSpeed?: number;
    novaEvery?: number;
    prismEvery?: number;
  }
): LevelBrickSpec[] {
  const bricks: LevelBrickSpec[] = [];
  const phase = opts?.phase ?? 0;
  for (let i = 0; i < count; i++) {
    const t = phase + (i / count) * Math.PI * 2;
    const x = Math.cos(t) * rx;
    const y = Math.sin(t) * ry;
    const tangentAngle = Math.atan2(ry * Math.cos(t), -rx * Math.sin(t));

    let kind: LevelBrickSpec['kind'] = 'normal';
    if (opts?.novaEvery && i % opts.novaEvery === 0) kind = 'nova';
    else if (opts?.prismEvery && i % opts.prismEvery === 0) kind = 'prism';

    bricks.push({
      x,
      y,
      w,
      h,
      angle: tangentAngle,
      hp,
      kind,
      motion: opts?.orbitSpeed
        ? {
            type: 'orbit',
            cx: 0,
            cy: 0,
            orbitRx: rx,
            orbitRy: ry,
            orbitSpeed: opts.orbitSpeed,
            orbitAngle: t,
            rotateWithOrbit: true,
          }
        : undefined,
    });
  }
  return bricks;
}

function makeGrid(
  cols: number,
  rows: number,
  gapX: number,
  gapY: number,
  w: number,
  h: number,
  offsetX: number,
  offsetY: number,
  hpFn: (col: number, row: number) => number,
  kindFn?: (col: number, row: number) => LevelBrickSpec['kind'] | null,
  colorFn?: (col: number, row: number) => string | undefined
): LevelBrickSpec[] {
  const bricks: LevelBrickSpec[] = [];
  const startX = offsetX - ((cols - 1) * gapX) / 2;
  const startY = offsetY - ((rows - 1) * gapY) / 2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hp = hpFn(c, r);
      if (hp <= 0) continue;
      const kind = kindFn ? (kindFn(c, r) ?? 'normal') : 'normal';
      bricks.push({
        x: startX + c * gapX,
        y: startY + r * gapY,
        w,
        h,
        hp,
        kind,
        color: colorFn ? colorFn(c, r) : undefined,
      });
    }
  }
  return bricks;
}

export const LEVELS: LevelDef[] = [
  // 1. Classic starter cluster with chunky industrial teal & amber crates
  {
    id: 1,
    name: 'Herääminen',
    subtitle: 'Klassinen ydinklusteri — löydä soikion rytmi',
    difficulty: 1,
    accentColor: '#24e6f5',
    ballSpeed: 200,
    parTimeSec: 65,
    star2Score: 2200,
    star3Score: 3400,
    bonusChance: 0.3,
    bricks: [
      ...makeGrid(
        5,
        3,
        54,
        42,
        46,
        34,
        0,
        0,
        (c, r) => (r === 1 && c === 2 ? 2 : 1),
        (c, r) => (r === 1 && c === 2 ? 'prism' : 'normal'),
        (c, r) => ((c + r) % 2 === 1 ? '#f5a623' : '#24e6f5')
      ),
      { x: -182, y: 0, w: 38, h: 38, angle: Math.PI / 4, hp: 1, kind: 'nova' },
      { x: 182, y: 0, w: 38, h: 38, angle: Math.PI / 4, hp: 1, kind: 'nova' },
    ],
  },

  // 2. Concentric oval rings
  {
    id: 2,
    name: 'Kaksoiskehä',
    subtitle: 'Kaksi soikeaa tiilikehää ja räjähtävät kulmat',
    difficulty: 1,
    accentColor: '#39e58c',
    ballSpeed: 215,
    parTimeSec: 75,
    star2Score: 3600,
    star3Score: 5400,
    bonusChance: 0.28,
    bricks: [
      ...makeOvalRing(14, 215, 118, 1, 44, 20, { novaEvery: 7 }),
      ...makeOvalRing(8, 108, 58, 2, 42, 20, { prismEvery: 4 }),
      { x: 0, y: 0, w: 40, h: 40, angle: Math.PI / 4, hp: 2, kind: 'prism' },
    ],
  },

  // 3. Twin Islands
  {
    id: 3,
    name: 'Kaksossaaret',
    subtitle: 'Kaksi peilattua saareketta — hyödynnä poikittaiskimpoamiset',
    difficulty: 2,
    accentColor: '#38bdf8',
    ballSpeed: 230,
    parTimeSec: 80,
    star2Score: 4200,
    star3Score: 6200,
    bonusChance: 0.28,
    bricks: [
      ...makeGrid(
        3,
        4,
        48,
        34,
        40,
        24,
        -155,
        0,
        (c, r) => (c === 1 && (r === 1 || r === 2) ? 2 : 1),
        (c, r) => (c === 1 && r === 1 ? 'nova' : 'normal')
      ),
      ...makeGrid(
        3,
        4,
        48,
        34,
        40,
        24,
        155,
        0,
        (c, r) => (c === 1 && (r === 1 || r === 2) ? 2 : 1),
        (c, r) => (c === 1 && r === 2 ? 'nova' : 'normal')
      ),
      { x: 0, y: -62, w: 36, h: 24, hp: 2, kind: 'prism' },
      { x: 0, y: 62, w: 36, h: 24, hp: 2, kind: 'prism' },
    ],
    bumpers: [{ x: 0, y: 0, radius: 22, color: '#38bdf8', points: 75 }],
  },

  // 4. The Prism Cross
  {
    id: 4,
    name: 'Prismaristi',
    subtitle: 'Kallistetut linjat suojaavat arvokasta ydintä',
    difficulty: 2,
    accentColor: '#f472b6',
    ballSpeed: 245,
    parTimeSec: 85,
    star2Score: 4800,
    star3Score: 7200,
    bonusChance: 0.27,
    bricks: [
      ...[-3, -2, -1, 1, 2, 3].map(
        (i): LevelBrickSpec => ({
          x: i * 54,
          y: i * 31,
          w: 44,
          h: 22,
          angle: Math.atan2(31, 54),
          hp: Math.abs(i) === 1 ? 3 : Math.abs(i) === 2 ? 2 : 1,
          kind: Math.abs(i) === 2 ? 'nova' : 'normal',
        })
      ),
      ...[-3, -2, -1, 1, 2, 3].map(
        (i): LevelBrickSpec => ({
          x: i * 54,
          y: -i * 31,
          w: 44,
          h: 22,
          angle: -Math.atan2(31, 54),
          hp: Math.abs(i) === 1 ? 3 : Math.abs(i) === 2 ? 2 : 1,
          kind: Math.abs(i) === 3 ? 'prism' : 'normal',
        })
      ),
      { x: 0, y: 0, w: 46, h: 46, angle: Math.PI / 4, hp: 4, kind: 'prism' },
      { x: -165, y: 0, w: 38, h: 24, hp: 2 },
      { x: 165, y: 0, w: 38, h: 24, hp: 2 },
      { x: 0, y: -105, w: 46, h: 22, hp: 2 },
      { x: 0, y: 105, w: 46, h: 22, hp: 2 },
    ],
  },

  // 5. Ricochet Corridor (Walls introduced!)
  {
    id: 5,
    name: 'Kimmokekäytävä',
    subtitle: 'Tuhoutumattomat neon-seinät luovat flipperikäytävän',
    difficulty: 2,
    accentColor: '#fbbf24',
    ballSpeed: 260,
    parTimeSec: 90,
    star2Score: 5200,
    star3Score: 7600,
    bonusChance: 0.28,
    walls: [
      { x: 0, y: -104, w: 220, h: 14, angle: 0, color: '#94a3b8' },
      { x: 0, y: 104, w: 220, h: 14, angle: 0, color: '#94a3b8' },
    ],
    bricks: [
      ...makeGrid(
        5,
        3,
        48,
        38,
        40,
        24,
        0,
        0,
        (c, r) => (r === 1 ? 3 : c === 2 ? 2 : 1),
        (c, r) => {
          if (r === 1 && (c === 0 || c === 4)) return 'nova';
          if (r === 1 && c === 2) return 'prism';
          return 'normal';
        }
      ),
      ...makeGrid(2, 3, 44, 38, 36, 24, -225, 0, () => 2),
      ...makeGrid(2, 3, 44, 38, 36, 24, 225, 0, () => 2),
    ],
  },

  // 6. Solar Orbit (Moving orbiting bricks!)
  {
    id: 6,
    name: 'Aurinkorata',
    subtitle: 'Tiilikehä kiertää hitaasti kultaisen ytimen ympärillä',
    difficulty: 3,
    accentColor: '#f59e0b',
    ballSpeed: 272,
    parTimeSec: 90,
    star2Score: 5800,
    star3Score: 8400,
    bonusChance: 0.28,
    bricks: [
      ...makeOvalRing(14, 235, 130, 2, 42, 20, {
        orbitSpeed: 0.42,
        novaEvery: 7,
      }),
      ...makeOvalRing(8, 120, 68, 2, 38, 20, {
        orbitSpeed: -0.65,
        prismEvery: 4,
      }),
      { x: 0, y: 0, w: 48, h: 48, angle: Math.PI / 4, hp: 4, kind: 'nova' },
    ],
  },

  // 7. Gravity Well (Repeller vortex inspired by original Tura hypno!)
  {
    id: 7,
    name: 'Painovoimakaivo',
    subtitle: 'Keskipyörre kaareuttaa pallojen lentorataa',
    difficulty: 3,
    accentColor: '#2dd4bf',
    ballSpeed: 284,
    parTimeSec: 95,
    star2Score: 6000,
    star3Score: 8800,
    bonusChance: 0.27,
    vortices: [
      { x: 0, y: 0, radius: 26, influenceRadius: 215, strength: -520 },
    ],
    bricks: [
      ...makeOvalRing(12, 160, 96, 2, 42, 22, { prismEvery: 6 }),
      ...makeOvalRing(16, 265, 148, 1, 40, 20, {
        phase: Math.PI / 16,
        novaEvery: 4,
      }),
    ],
  },

  // 8. Honeycomb Fortress
  {
    id: 8,
    name: 'Hunajakennolinna',
    subtitle: 'Tiivis kenno täynnä ketjureaktio-novia',
    difficulty: 3,
    accentColor: '#fb7185',
    ballSpeed: 296,
    parTimeSec: 95,
    star2Score: 6800,
    star3Score: 9800,
    bonusChance: 0.26,
    bricks: (() => {
      const list: LevelBrickSpec[] = [];
      const rows = 5;
      const cols = 7;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const offset = r % 2 === 1 ? 26 : 0;
          const x = (c - (cols - 1) / 2) * 52 + offset - (r % 2 === 1 ? 13 : 0);
          const y = (r - (rows - 1) / 2) * 34;
          const norm = (x / 230) ** 2 + (y / 120) ** 2;
          if (norm > 1.05) continue;
          const dist = Math.hypot(x / 180, y / 100);
          const hp = dist < 0.45 ? 3 : dist < 0.8 ? 2 : 1;
          const isNova = (r === 1 || r === 3) && (c === 2 || c === 4);
          const isPrism = r === 2 && c === 3;
          list.push({
            x,
            y,
            w: 44,
            h: 26,
            hp,
            kind: isPrism ? 'prism' : isNova ? 'nova' : 'normal',
          });
        }
      }
      return list;
    })(),
  },

  // 9. Bumper Pinball
  {
    id: 9,
    name: 'Flipperiareena',
    subtitle: 'Neljä puskuria sinkoaa pallot vauhdilla tiiliholveihin',
    difficulty: 3,
    accentColor: '#38f2e6',
    ballSpeed: 308,
    parTimeSec: 100,
    star2Score: 7000,
    star3Score: 10200,
    bonusChance: 0.28,
    bumpers: [
      { x: -165, y: -78, radius: 22, color: '#38f2e6', points: 100 },
      { x: 165, y: -78, radius: 22, color: '#f472b6', points: 100 },
      { x: -165, y: 78, radius: 22, color: '#fbbf24', points: 100 },
      { x: 165, y: 78, radius: 22, color: '#39e58c', points: 100 },
    ],
    bricks: [
      ...makeGrid(
        5,
        3,
        48,
        34,
        40,
        24,
        0,
        0,
        (c, r) => (c === 2 && r === 1 ? 4 : 2),
        (c, r) => (c === 2 && r === 1 ? 'prism' : 'normal')
      ),
      ...makeGrid(2, 2, 46, 36, 38, 24, -270, 0, () => 2, (_c, r) => (r === 0 ? 'nova' : 'normal')),
      ...makeGrid(2, 2, 46, 36, 38, 24, 270, 0, () => 2, (_c, r) => (r === 1 ? 'nova' : 'normal')),
      { x: 0, y: -125, w: 68, h: 22, hp: 3 },
      { x: 0, y: 125, w: 68, h: 22, hp: 3 },
    ],
  },

  // 10. Twin Vortices
  {
    id: 10,
    name: 'Kaksoispyörre',
    subtitle: 'Imu- ja hylkimispyörre vääntävät kenttää vastakkaisiin suuntiin',
    difficulty: 4,
    accentColor: '#38bdf8',
    ballSpeed: 320,
    parTimeSec: 105,
    star2Score: 7600,
    star3Score: 11200,
    bonusChance: 0.27,
    vortices: [
      { x: -170, y: 0, radius: 22, influenceRadius: 175, strength: 460 },
      { x: 170, y: 0, radius: 22, influenceRadius: 175, strength: -480 },
    ],
    bricks: [
      ...makeGrid(
        3,
        5,
        44,
        34,
        36,
        24,
        0,
        0,
        (c, r) => (c === 1 && r === 2 ? 4 : c === 1 ? 3 : 2),
        (c, r) => {
          if (c === 1 && r === 2) return 'prism';
          if (c === 1 && (r === 0 || r === 4)) return 'nova';
          return 'normal';
        }
      ),
      ...makeOvalRing(8, 86, 86, 2, 36, 20, { orbitSpeed: 0.55 }).map((b) => ({
        ...b,
        x: b.x - 170,
        motion: b.motion ? { ...b.motion, cx: -170 } : undefined,
      })),
      ...makeOvalRing(8, 86, 86, 2, 36, 20, { orbitSpeed: -0.55 }).map((b) => ({
        ...b,
        x: b.x + 170,
        motion: b.motion ? { ...b.motion, cx: 170 } : undefined,
      })),
    ],
  },

  // 11. Clockwork Gears
  {
    id: 11,
    name: 'Kellokoneisto',
    subtitle: 'Kaksi vastakkain pyörivää hammasratasta',
    difficulty: 4,
    accentColor: '#facc15',
    ballSpeed: 332,
    parTimeSec: 105,
    star2Score: 8200,
    star3Score: 12000,
    bonusChance: 0.28,
    bricks: [
      ...makeOvalRing(10, 108, 108, 2, 40, 22, {
        orbitSpeed: 0.62,
        novaEvery: 5,
      }).map((b) => ({
        ...b,
        x: b.x - 135,
        motion: b.motion ? { ...b.motion, cx: -135 } : undefined,
      })),
      ...makeOvalRing(10, 108, 108, 2, 40, 22, {
        orbitSpeed: -0.62,
        prismEvery: 5,
      }).map((b) => ({
        ...b,
        x: b.x + 135,
        motion: b.motion ? { ...b.motion, cx: 135 } : undefined,
      })),
      { x: -135, y: 0, w: 42, h: 42, angle: Math.PI / 4, hp: 4, kind: 'prism' },
      { x: 135, y: 0, w: 42, h: 42, angle: Math.PI / 4, hp: 4, kind: 'prism' },
      { x: 0, y: -115, w: 54, h: 24, hp: 3, kind: 'nova' },
      { x: 0, y: 115, w: 54, h: 24, hp: 3, kind: 'nova' },
    ],
  },

  // 12. The Labyrinth
  {
    id: 12,
    name: 'Labyrintti',
    subtitle: 'Tähtää tarkasti seinäaukkojen läpi sisäkammioihin',
    difficulty: 4,
    accentColor: '#39e58c',
    ballSpeed: 345,
    parTimeSec: 110,
    star2Score: 8600,
    star3Score: 12600,
    bonusChance: 0.28,
    walls: [
      { x: -155, y: -88, w: 125, h: 13, angle: 0.28, color: '#94a3b8' },
      { x: 155, y: -88, w: 125, h: 13, angle: -0.28, color: '#94a3b8' },
      { x: -155, y: 88, w: 125, h: 13, angle: -0.28, color: '#94a3b8' },
      { x: 155, y: 88, w: 125, h: 13, angle: 0.28, color: '#94a3b8' },
    ],
    bricks: [
      ...makeGrid(
        5,
        3,
        46,
        36,
        38,
        24,
        0,
        0,
        (c, r) => (r === 1 && c === 2 ? 5 : r === 1 ? 3 : 2),
        (c, r) => {
          if (r === 1 && c === 2) return 'prism';
          if (r === 1 && (c === 1 || c === 3)) return 'nova';
          return 'normal';
        }
      ),
      ...makeGrid(2, 3, 42, 34, 34, 22, -265, 0, () => 2),
      ...makeGrid(2, 3, 42, 34, 34, 22, 265, 0, () => 2),
      { x: 0, y: -135, w: 58, h: 22, hp: 3, kind: 'prism' },
      { x: 0, y: 135, w: 58, h: 22, hp: 3, kind: 'prism' },
    ],
  },

  // 13. Supernova Spiral
  {
    id: 13,
    name: 'Supernovaspiraali',
    subtitle: 'Kaartuva tähtispiraali täynnä räjähtävää energiaa',
    difficulty: 4,
    accentColor: '#f472b6',
    ballSpeed: 358,
    parTimeSec: 110,
    star2Score: 9500,
    star3Score: 13800,
    bonusChance: 0.28,
    bricks: (() => {
      const list: LevelBrickSpec[] = [];
      for (let arm = 0; arm < 2; arm++) {
        const baseAngle = arm * Math.PI;
        for (let i = 0; i < 14; i++) {
          const frac = i / 13;
          const theta = baseAngle + frac * Math.PI * 2.15;
          const rx = 55 + frac * 270;
          const ry = 34 + frac * 128;
          const x = Math.cos(theta) * rx;
          const y = Math.sin(theta) * ry;
          const hp = frac < 0.35 ? 4 : frac < 0.7 ? 3 : 2;
          const kind =
            i === 4 || i === 10
              ? 'nova'
              : i === 7
                ? 'prism'
                : 'normal';
          list.push({
            x,
            y,
            w: 40,
            h: 22,
            angle: theta + Math.PI / 2,
            hp,
            kind,
          });
        }
      }
      list.push({
        x: 0,
        y: 0,
        w: 42,
        h: 42,
        angle: Math.PI / 4,
        hp: 5,
        kind: 'nova',
      });
      return list;
    })(),
  },

  // 14. Orbital Bastion
  {
    id: 14,
    name: 'Kiertoratalinnake',
    subtitle: 'Panssaroitu kehä, liikkuvat vartijat ja kaksoispuskurit',
    difficulty: 5,
    accentColor: '#fb7185',
    ballSpeed: 372,
    parTimeSec: 115,
    star2Score: 10500,
    star3Score: 15200,
    bonusChance: 0.3,
    bumpers: [
      { x: -245, y: 0, radius: 22, color: '#fb7185', points: 120 },
      { x: 245, y: 0, radius: 22, color: '#fb7185', points: 120 },
    ],
    walls: [
      { x: 0, y: -146, w: 120, h: 12, angle: 0, color: '#cbd5e1' },
      { x: 0, y: 146, w: 120, h: 12, angle: 0, color: '#cbd5e1' },
    ],
    bricks: [
      ...makeOvalRing(16, 200, 108, 3, 40, 20, {
        orbitSpeed: 0.38,
        novaEvery: 4,
      }),
      ...makeGrid(
        3,
        3,
        46,
        36,
        38,
        26,
        0,
        0,
        (c, r) => (c === 1 && r === 1 ? 5 : 3),
        (c, r) => (c === 1 && r === 1 ? 'prism' : 'normal')
      ),
      {
        x: -315,
        y: 0,
        w: 36,
        h: 36,
        angle: Math.PI / 4,
        hp: 3,
        kind: 'prism',
        motion: { type: 'oscillate', ampX: 0, ampY: 65, freq: 1.5, phase: 0 },
      },
      {
        x: 315,
        y: 0,
        w: 36,
        h: 36,
        angle: Math.PI / 4,
        hp: 3,
        kind: 'prism',
        motion: {
          type: 'oscillate',
          ampX: 0,
          ampY: 65,
          freq: 1.5,
          phase: Math.PI,
        },
      },
    ],
  },

  // 15. TURA CORE (Final Boss Arena)
  {
    id: 15,
    name: 'TURA YDIN',
    subtitle: 'Lopputaistelu — murra kiertävät suojakehät ja tuhoa 14-HP reaktori!',
    difficulty: 5,
    accentColor: '#38f2e6',
    ballSpeed: 385,
    parTimeSec: 130,
    star2Score: 12500,
    star3Score: 18000,
    bonusChance: 0.34,
    vortices: [
      { x: 0, y: 0, radius: 46, influenceRadius: 195, strength: -290 },
    ],
    bumpers: [
      { x: -295, y: -65, radius: 19, color: '#38f2e6', points: 150 },
      { x: 295, y: -65, radius: 19, color: '#38f2e6', points: 150 },
      { x: -295, y: 65, radius: 19, color: '#f472b6', points: 150 },
      { x: 295, y: 65, radius: 19, color: '#f472b6', points: 150 },
    ],
    bricks: [
      // Giant central Boss Core!
      {
        x: 0,
        y: 0,
        w: 88,
        h: 64,
        angle: 0,
        hp: 14,
        kind: 'boss',
        color: '#f43f5e',
      },
      // Inner counter-rotating shield ring
      ...makeOvalRing(10, 142, 84, 3, 40, 20, {
        orbitSpeed: -0.7,
        prismEvery: 5,
      }),
      // Outer rotating ring with Nova bombs
      ...makeOvalRing(16, 245, 142, 2, 42, 20, {
        orbitSpeed: 0.45,
        novaEvery: 4,
      }),
    ],
  },
];
