import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { GameEngine } from './engine';
import {
  createBadgeTexture,
  createFloatingLabelTexture,
  createIndustrialTextures,
  type IndustrialTextures,
} from './textures3d';
import {
  ARENA_RX,
  ARENA_RY,
  BONUS_CATALOG,
  PADDLE_INSET,
  PADDLE_THICKNESS,
  type BonusType,
  type Brick,
  type CameraMode,
  type LevelDef,
} from './types';

interface BrickVisual {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  coreMat?: THREE.MeshStandardMaterial;
  ringMesh?: THREE.Mesh;
  hpSprite?: THREE.Sprite;
  lastHp: number;
  lastDamaged: boolean;
}

interface BallVisual {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  halo: THREE.Sprite;
  trailMeshes: THREE.Mesh[];
}

interface BonusVisual {
  group: THREE.Group;
  pod: THREE.Mesh;
  badge: THREE.Sprite;
}

interface PaddleVisual {
  group: THREE.Group;
  bodyGeo: THREE.BufferGeometry;
  railGeo: THREE.BufferGeometry;
  bodyMat: THREE.MeshStandardMaterial;
  railMat: THREE.MeshStandardMaterial;
  leftCap: THREE.Mesh;
  rightCap: THREE.Mesh;
  leftThruster: THREE.Sprite;
  rightThruster: THREE.Sprite;
  leftLaser: THREE.Mesh;
  rightLaser: THREE.Mesh;
}

const PADDLE_SEGS = 18;
const BALL_TRAIL_LEN = 12;
const MAX_PARTICLES = 260;
const MAX_LASERS = 40;
const MAX_SHOCKWAVES = 28;
const MAX_RIPPLES = 16;

function createOvalCurve(rx: number, ry: number, y: number, segments = 96): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(t) * rx, y, Math.sin(t) * ry));
  }
  return new THREE.CatmullRomCurve3(pts, true);
}

/**
 * Builds a pre-allocated curved 3D ribbon box geometry along the ellipse track
 * so the paddle hugs the exact oval curvature everywhere with zero GC per frame.
 */
function createCurvedStripGeometry(segments: number): THREE.BufferGeometry {
  const vertsPerSlice = 4; // 0: inTop, 1: outTop, 2: outBot, 3: inBot
  const vertCount = (segments + 1) * vertsPerSlice;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  for (let i = 0; i < segments; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    // Top face (0, 1)
    indices.push(a + 0, a + 1, b + 1, a + 0, b + 1, b + 0);
    // Outer wall (1, 2)
    indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    // Bottom face (2, 3)
    indices.push(a + 2, a + 3, b + 3, a + 2, b + 3, b + 2);
    // Inner hitting face (3, 0)
    indices.push(a + 3, a + 0, b + 0, a + 3, b + 0, b + 3);
  }
  // End caps
  indices.push(0, 3, 2, 0, 2, 1);
  const last = segments * 4;
  indices.push(last + 0, last + 1, last + 2, last + 0, last + 2, last + 3);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

export class Industrial3DRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures: IndustrialTextures;

  // Camera state
  private cameraMode: CameraMode = 'angled';
  private currentCamTilt = 1; // 1 = angled 3D, 0 = top-down
  private cssWidth = window.innerWidth;
  private cssHeight = window.innerHeight;

  // Static arena elements & dynamic lights
  private shieldMesh!: THREE.Mesh;
  private shieldMat!: THREE.MeshBasicMaterial;
  private innerRailMat!: THREE.MeshStandardMaterial;
  private outerRailMat!: THREE.MeshStandardMaterial;
  private ballLight!: THREE.PointLight;
  private explosionLight!: THREE.PointLight;
  private mistSprites: { sprite: THREE.Sprite; baseX: number; baseZ: number; phase: number; speed: number }[] = [];

  // Dynamic entity visual pools/maps
  private mainPaddle!: PaddleVisual;
  private twinPaddle!: PaddleVisual;
  private aimLine!: THREE.Line;
  private aimGeo!: THREE.BufferGeometry;

  private brickVisuals = new Map<number, BrickVisual>();
  private ballVisuals = new Map<number, BallVisual>();
  private bonusVisuals = new Map<number, BonusVisual>();
  private wallMeshes: { group: THREE.Group; stripMat: THREE.MeshStandardMaterial }[] = [];
  private bumperMeshes: { group: THREE.Group; ringMat: THREE.MeshStandardMaterial }[] = [];
  private vortexMeshes: { mesh: THREE.Mesh; ring: THREE.Mesh }[] = [];
  private lastLevelSignature = '';

  // Pooled effects
  private particleMesh!: THREE.InstancedMesh;
  private laserMeshes: THREE.Mesh[] = [];
  private shockwaveMeshes: THREE.Mesh[] = [];
  private rippleMeshes: { line: THREE.Line; geo: THREE.BufferGeometry; mat: THREE.LineBasicMaterial }[] = [];
  private floatingSprites: THREE.Sprite[] = [];

  // Shared geometries & caches
  private readonly sphereGeo = new THREE.SphereGeometry(1, 20, 16);
  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly cylGeo = new THREE.CylinderGeometry(1, 1, 1, 18);
  private readonly octGeo = new THREE.OctahedronGeometry(1, 0);
  private readonly ringGeo = new THREE.RingGeometry(0.84, 1.0, 40);
  private readonly badgeCache = new Map<BonusType, THREE.CanvasTexture>();
  private readonly labelCache = new Map<string, THREE.CanvasTexture>();
  private readonly dummyObj = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();

  constructor(canvas: HTMLCanvasElement, initialCameraMode: CameraMode = 'angled') {
    this.cameraMode = initialCameraMode;
    this.currentCamTilt = initialCameraMode === 'angled' ? 1 : 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#080b11');
    this.scene.fog = new THREE.FogExp2('#080b11', 0.00038);

    // Subtle dark industrial PBR environment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 20, 3200);
    this.textures = createIndustrialTextures();

    this.setupLights();
    this.buildIndustrialArena();
    this.mainPaddle = this.createPaddleVisual(false);
    this.twinPaddle = this.createPaddleVisual(true);
    this.twinPaddle.group.visible = false;
    this.buildAimGuide();
    this.buildEffectPools();

    this.resize();
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  resize(): void {
    this.cssWidth = window.innerWidth;
    this.cssHeight = window.innerHeight;
    this.renderer.setSize(this.cssWidth, this.cssHeight, false);
    this.camera.aspect = this.cssWidth / Math.max(1, this.cssHeight);
    this.camera.updateProjectionMatrix();
    this.updateCameraPose(0, 0, 0);
  }

  private setupLights(): void {
    // Cool steel hemisphere fill
    const hemi = new THREE.HemisphereLight('#7aa6cc', '#1a1410', 0.72);
    this.scene.add(hemi);

    // Overhead industrial key spotlight with crisp real-time shadows
    const keyLight = new THREE.DirectionalLight('#d8ecff', 1.65);
    keyLight.position.set(-140, 780, -220);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 150;
    keyLight.shadow.camera.far = 1400;
    keyLight.shadow.camera.left = -660;
    keyLight.shadow.camera.right = 660;
    keyLight.shadow.camera.top = 420;
    keyLight.shadow.camera.bottom = -420;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    // Moody industrial warm-amber rim accent lights on left & right bunker walls
    const amberLeft = new THREE.PointLight('#ff8c24', 180000, 950, 1.7);
    amberLeft.position.set(-590, 150, -40);
    this.scene.add(amberLeft);

    const amberRight = new THREE.PointLight('#ff8c24', 180000, 950, 1.7);
    amberRight.position.set(590, 150, 40);
    this.scene.add(amberRight);

    // Cool electric teal overhead bounce near front & back
    const tealBack = new THREE.PointLight('#22e6f2', 130000, 900, 1.7);
    tealBack.position.set(0, 170, -370);
    this.scene.add(tealBack);

    // Dynamic light tracking the active ball
    this.ballLight = new THREE.PointLight('#22e6f2', 55000, 420, 1.7);
    this.ballLight.position.set(0, 35, 0);
    this.scene.add(this.ballLight);

    // Dynamic flash light for Nova explosions
    this.explosionLight = new THREE.PointLight('#ff7a1a', 0, 520, 1.6);
    this.explosionLight.position.set(0, 50, 0);
    this.scene.add(this.explosionLight);
  }

  private buildIndustrialArena(): void {
    // 1. Deep outer bunker substructure floor
    const pitMat = new THREE.MeshStandardMaterial({
      color: '#0c1016',
      metalness: 0.72,
      roughness: 0.65,
    });
    const pitFloor = new THREE.Mesh(new THREE.PlaneGeometry(2800, 1900), pitMat);
    pitFloor.rotation.x = -Math.PI / 2;
    pitFloor.position.y = -24;
    this.scene.add(pitFloor);

    // Structural dark steel I-beams & industrial conduit pipes outside the oval
    const beamMat = new THREE.MeshStandardMaterial({
      color: '#1b222c',
      metalness: 0.82,
      roughness: 0.44,
    });
    for (let i = -3; i <= 3; i++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(28, 18, 1400), beamMat);
      beam.position.set(i * 290, -14, 0);
      this.scene.add(beam);
    }
    for (let j = -2; j <= 2; j++) {
      const pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(11, 11, 2000, 12),
        beamMat
      );
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(0, -12, j * 255);
      this.scene.add(pipe);
    }

    // 2. Main oval brushed gunmetal steel deck
    const deckMat = new THREE.MeshStandardMaterial({
      map: this.textures.deckMap,
      bumpMap: this.textures.deckBump,
      bumpScale: 2.2,
      roughnessMap: this.textures.deckRoughness,
      metalness: 0.62,
      roughness: 0.52,
    });
    const deckGeo = new THREE.CylinderGeometry(1, 1, 14, 96);
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.scale.set(ARENA_RX + 38, 1, ARENA_RY + 38);
    deckMesh.rotation.y = -Math.PI / 2;
    deckMesh.position.y = -7;
    deckMesh.receiveShadow = true;
    this.scene.add(deckMesh);

    // Subtle recessed circular paddle guide channel on deck
    const guideCurve = createOvalCurve(
      ARENA_RX - PADDLE_INSET - PADDLE_THICKNESS * 0.5,
      ARENA_RY - PADDLE_INSET - PADDLE_THICKNESS * 0.5,
      0.6,
      96
    );
    const guideTube = new THREE.Mesh(
      new THREE.TubeGeometry(guideCurve, 120, 1.5, 6, true),
      new THREE.MeshBasicMaterial({
        color: '#22e6f2',
        transparent: true,
        opacity: 0.2,
      })
    );
    this.scene.add(guideTube);

    // 3. Heavy sculpted 3D armored containment rim around the oval
    const gunmetalMat = new THREE.MeshStandardMaterial({
      color: '#2b3340',
      metalness: 0.86,
      roughness: 0.34,
    });
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: '#19202a',
      metalness: 0.88,
      roughness: 0.42,
    });

    // Main outer steel casing tube
    const outerWallCurve = createOvalCurve(ARENA_RX + 22, ARENA_RY + 22, 12, 96);
    const outerWall = new THREE.Mesh(
      new THREE.TubeGeometry(outerWallCurve, 128, 22, 12, true),
      gunmetalMat
    );
    outerWall.scale.set(1, 0.82, 1);
    outerWall.castShadow = true;
    outerWall.receiveShadow = true;
    this.scene.add(outerWall);

    // Outer hazard-stripe industrial collar ring
    const hazardCurve = createOvalCurve(ARENA_RX + 42, ARENA_RY + 42, 6, 96);
    const hazardRing = new THREE.Mesh(
      new THREE.TubeGeometry(hazardCurve, 128, 12, 8, true),
      new THREE.MeshStandardMaterial({
        map: this.textures.hazardMap,
        metalness: 0.4,
        roughness: 0.6,
      })
    );
    hazardRing.scale.set(1, 0.45, 1);
    hazardRing.receiveShadow = true;
    this.scene.add(hazardRing);

    // Glowing Electric-Teal inner containment rail (sits cleanly along inner lip)
    this.innerRailMat = new THREE.MeshStandardMaterial({
      color: '#22e6f2',
      emissive: '#22e6f2',
      emissiveIntensity: 2.1,
      metalness: 0.25,
      roughness: 0.15,
    });
    const innerRailCurve = createOvalCurve(ARENA_RX + 1, ARENA_RY + 1, 15, 96);
    const innerRail = new THREE.Mesh(
      new THREE.TubeGeometry(innerRailCurve, 128, 3.8, 8, true),
      this.innerRailMat
    );
    this.scene.add(innerRail);

    // Glowing Hazard-Amber outer energy rail (rides cleanly atop armored rim)
    this.outerRailMat = new THREE.MeshStandardMaterial({
      color: '#ff9f2e',
      emissive: '#ff8814',
      emissiveIntensity: 2.1,
      metalness: 0.25,
      roughness: 0.15,
    });
    const outerRailCurve = createOvalCurve(ARENA_RX + 22, ARENA_RY + 22, 28, 96);
    const outerRail = new THREE.Mesh(
      new THREE.TubeGeometry(outerRailCurve, 128, 3.6, 8, true),
      this.outerRailMat
    );
    this.scene.add(outerRail);

    // 10 heavy armored structural clamps bolting the containment rim together
    const clampCount = 10;
    for (let i = 0; i < clampCount; i++) {
      const t = (i / clampCount) * Math.PI * 2 + Math.PI / 10;
      const cx = Math.cos(t) * (ARENA_RX + 24);
      const cz = Math.sin(t) * (ARENA_RY + 24);
      const normalAngle = Math.atan2(
        Math.sin(t) / ARENA_RY,
        Math.cos(t) / ARENA_RX
      );

      const clampGroup = new THREE.Group();
      clampGroup.position.set(cx, 16, cz);
      clampGroup.rotation.y = -normalAngle;

      const clampBody = new THREE.Mesh(
        new THREE.BoxGeometry(46, 26, 28),
        darkArmorMat
      );
      clampBody.castShadow = true;
      clampBody.receiveShadow = true;
      clampGroup.add(clampBody);

      const clampCap = new THREE.Mesh(
        new THREE.BoxGeometry(34, 6, 16),
        gunmetalMat
      );
      clampCap.position.y = 15;
      clampGroup.add(clampCap);

      // Tiny amber indicator light on each clamp
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(6, 3, 10),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? '#ff9f2e' : '#22e6f2' })
      );
      led.position.set(-14, 15, 0);
      clampGroup.add(led);

      this.scene.add(clampGroup);
    }

    // 4. Translucent Energy Shield barrier (visible when Shield power-up is active)
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shieldGeo = new THREE.CylinderGeometry(1, 1, 36, 96, 1, true);
    this.shieldMesh = new THREE.Mesh(shieldGeo, this.shieldMat);
    this.shieldMesh.scale.set(ARENA_RX - 2, 1, ARENA_RY - 2);
    this.shieldMesh.position.y = 18;
    this.shieldMesh.visible = false;
    this.scene.add(this.shieldMesh);

    // 5. Subtle drifting industrial steam/mist around the bunker perimeter
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const distX = ARENA_RX + 115 + Math.random() * 60;
      const distZ = ARENA_RY + 85 + Math.random() * 45;
      const mat = new THREE.SpriteMaterial({
        map: this.textures.mistSprite,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const bx = Math.cos(ang) * distX;
      const bz = Math.sin(ang) * distZ;
      sp.position.set(bx, 18 + Math.random() * 25, bz);
      const sz = 210 + Math.random() * 140;
      sp.scale.set(sz, sz, 1);
      this.scene.add(sp);
      this.mistSprites.push({
        sprite: sp,
        baseX: bx,
        baseZ: bz,
        phase: Math.random() * Math.PI * 2,
        speed: 0.25 + Math.random() * 0.35,
      });
    }
  }

  private createPaddleVisual(isTwin: boolean): PaddleVisual {
    const group = new THREE.Group();

    const bodyGeo = createCurvedStripGeometry(PADDLE_SEGS);
    const railGeo = createCurvedStripGeometry(PADDLE_SEGS);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: isTwin ? '#1e3a5f' : '#3a4556',
      emissive: isTwin ? '#0ea5e9' : '#1e293b',
      emissiveIntensity: isTwin ? 0.55 : 0.2,
      metalness: 0.85,
      roughness: 0.28,
      transparent: isTwin,
      opacity: isTwin ? 0.82 : 1,
    });

    const railMat = new THREE.MeshStandardMaterial({
      color: isTwin ? '#38bdf8' : '#22e6f2',
      emissive: isTwin ? '#38bdf8' : '#22e6f2',
      emissiveIntensity: 1.9,
      metalness: 0.2,
      roughness: 0.15,
    });

    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    const railMesh = new THREE.Mesh(railGeo, railMat);
    group.add(railMesh);

    // Armored cylindrical end-cap pods
    const capMat = new THREE.MeshStandardMaterial({
      color: '#ff9626',
      emissive: '#ff7a14',
      emissiveIntensity: 0.9,
      metalness: 0.75,
      roughness: 0.3,
    });
    const leftCap = new THREE.Mesh(this.cylGeo, capMat);
    leftCap.scale.set(8.5, 18, 8.5);
    leftCap.castShadow = true;
    const rightCap = new THREE.Mesh(this.cylGeo, capMat);
    rightCap.scale.set(8.5, 18, 8.5);
    rightCap.castShadow = true;
    group.add(leftCap, rightCap);

    // Dual glowing thruster plume sprites
    const thrusterMat = new THREE.SpriteMaterial({
      map: this.textures.glowSprite,
      color: '#22e6f2',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const leftThruster = new THREE.Sprite(thrusterMat);
    const rightThruster = new THREE.Sprite(thrusterMat.clone());
    leftThruster.scale.set(28, 28, 1);
    rightThruster.scale.set(28, 28, 1);
    group.add(leftThruster, rightThruster);

    // Twin laser emitter barrels (shown only when Laser bonus is active)
    const laserMat = new THREE.MeshStandardMaterial({
      color: '#f43f5e',
      emissive: '#f43f5e',
      emissiveIntensity: 1.8,
      metalness: 0.6,
      roughness: 0.2,
    });
    const leftLaser = new THREE.Mesh(this.boxGeo, laserMat);
    leftLaser.scale.set(5, 6, 16);
    leftLaser.visible = false;
    const rightLaser = new THREE.Mesh(this.boxGeo, laserMat);
    rightLaser.scale.set(5, 6, 16);
    rightLaser.visible = false;
    group.add(leftLaser, rightLaser);

    this.scene.add(group);
    return {
      group,
      bodyGeo,
      railGeo,
      bodyMat,
      railMat,
      leftCap,
      rightCap,
      leftThruster,
      rightThruster,
      leftLaser,
      rightLaser,
    };
  }

  private buildAimGuide(): void {
    this.aimGeo = new THREE.BufferGeometry();
    const pts = new Float32Array(2 * 3);
    this.aimGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const mat = new THREE.LineDashedMaterial({
      color: '#22e6f2',
      dashSize: 10,
      gapSize: 7,
      transparent: true,
      opacity: 0.72,
    });
    this.aimLine = new THREE.Line(this.aimGeo, mat);
    this.aimLine.visible = false;
    this.scene.add(this.aimLine);
  }

  private buildEffectPools(): void {
    // Instanced 3D particles (metallic shards & sparks)
    const pMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.particleMesh = new THREE.InstancedMesh(this.boxGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.count = 0;
    this.scene.add(this.particleMesh);

    // Pooled 3D laser bolts
    for (let i = 0; i < MAX_LASERS; i++) {
      const m = new THREE.Mesh(
        this.boxGeo,
        new THREE.MeshBasicMaterial({ color: '#ff4d6d' })
      );
      m.visible = false;
      this.scene.add(m);
      this.laserMeshes.push(m);
    }

    // Pooled expanding 3D shockwave rings on deck
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const m = new THREE.Mesh(
        this.ringGeo,
        new THREE.MeshBasicMaterial({
          color: '#ff9626',
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      this.scene.add(m);
      this.shockwaveMeshes.push(m);
    }

    // Pooled glowing rim impact ripple arcs
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(17 * 3), 3));
      const mat = new THREE.LineBasicMaterial({
        color: '#22e6f2',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      this.scene.add(line);
      this.rippleMeshes.push({ line, geo, mat });
    }
  }

  render(engine: GameEngine): void {
    // 1. Update camera smooth tilt + explosion screen-shake
    const targetTilt = this.cameraMode === 'angled' ? 1 : 0;
    this.currentCamTilt += (targetTilt - this.currentCamTilt) * 0.12;

    let shakeX = 0;
    let shakeZ = 0;
    if (engine.shakeTimer > 0) {
      const mag = engine.shakeIntensity * (engine.shakeTimer / 0.3) * 1.4;
      shakeX = (Math.random() - 0.5) * mag;
      shakeZ = (Math.random() - 0.5) * mag;
    }
    this.updateCameraPose(shakeX, shakeZ, engine.globalTime);

    // 2. Animate subtle bunker perimeter mist & containment rails
    for (const m of this.mistSprites) {
      m.sprite.position.x = m.baseX + Math.sin(engine.globalTime * m.speed + m.phase) * 28;
      m.sprite.position.z = m.baseZ + Math.cos(engine.globalTime * m.speed * 0.8 + m.phase) * 20;
    }

    // Shield dome & rim glow reactivity
    if (engine.shieldAlpha > 0.02) {
      this.shieldMesh.visible = true;
      this.shieldMat.opacity = engine.shieldAlpha * (0.18 + 0.08 * Math.sin(engine.globalTime * 10));
      this.innerRailMat.color.set('#facc15');
      this.innerRailMat.emissive.set('#fbbf24');
      this.innerRailMat.emissiveIntensity = 2.4;
    } else {
      this.shieldMesh.visible = false;
      this.innerRailMat.color.set('#22e6f2');
      this.innerRailMat.emissive.set('#22e6f2');
      this.innerRailMat.emissiveIntensity = 1.5 + 0.2 * Math.sin(engine.globalTime * 3);
    }
    this.outerRailMat.emissiveIntensity = 1.45 + 0.25 * Math.sin(engine.globalTime * 2.2 + 1);

    // 3. Rebuild static level structures (walls, bumpers, vortices) when level changes
    const levelSig = `${engine.currentLevelDef.id}-${engine.walls.length}-${engine.bumpers.length}-${engine.vortices.length}`;
    if (levelSig !== this.lastLevelSignature) {
      this.rebuildLevelStatics(engine);
      this.lastLevelSignature = levelSig;
    }
    this.updateLevelStatics(engine);

    // 4. Sync bricks, paddles, balls, bonuses, lasers, particles, shockwaves, floating text
    this.syncBricks(engine);
    this.updatePaddleMesh(
      this.mainPaddle,
      engine,
      engine.paddleS,
      false,
      engine.paddleHitFlash
    );
    if (engine.hasTwinPaddle) {
      this.twinPaddle.group.visible = true;
      const twinS = engine.track.wrapS(engine.paddleS + engine.track.perimeter * 0.5);
      this.updatePaddleMesh(
        this.twinPaddle,
        engine,
        twinS,
        true,
        engine.twinPaddleHitFlash
      );
    } else {
      this.twinPaddle.group.visible = false;
    }
    this.updateAimGuide(engine);
    this.syncBalls(engine);
    this.syncBonuses(engine);
    this.syncLasers(engine);
    this.syncParticles(engine);
    this.syncShockwavesAndRipples(engine);
    this.syncFloatingTexts(engine);

    // Explosion light decay
    if (this.explosionLight.intensity > 500) {
      this.explosionLight.intensity *= 0.85;
    } else {
      this.explosionLight.intensity = 0;
    }

    this.renderer.render(this.scene, this.camera);
  }

  private updateCameraPose(shakeX: number, shakeZ: number, _time: number): void {
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanV = Math.tan(fovRad * 0.5);
    const tanH = tanV * this.camera.aspect;

    // Fit full sculpted oval rim + clamps comfortably inside any landscape/portrait viewport
    const padX = this.cssWidth < 760 ? 645 : 665;
    const padZ = this.cssHeight < 500 ? 410 : 425;
    const distH = padZ / tanV;
    const distW = padX / tanH;
    const dist = Math.max(distH, distW);

    const tilt = this.currentCamTilt;
    // Angled 3D camera (~22 deg from vertical) vs straight top-down (~1 deg)
    const camZ = dist * (0.015 + tilt * 0.355);
    const camY = dist * (1.0 - tilt * 0.068);
    const lookZ = tilt * 14;

    this.camera.position.set(shakeX, camY, camZ + shakeZ);
    this.camera.lookAt(shakeX * 0.4, -8, lookZ + shakeZ * 0.4);
  }

  private rebuildLevelStatics(engine: GameEngine): void {
    for (const w of this.wallMeshes) this.scene.remove(w.group);
    for (const b of this.bumperMeshes) this.scene.remove(b.group);
    for (const v of this.vortexMeshes) {
      this.scene.remove(v.mesh);
      this.scene.remove(v.ring);
    }
    this.wallMeshes = [];
    this.bumperMeshes = [];
    this.vortexMeshes = [];

    // Indestructible armored bunker walls with glowing top strip
    for (const wall of engine.walls) {
      const group = new THREE.Group();
      group.position.set(wall.x, 0, wall.y);
      group.rotation.y = -wall.angle;

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(wall.w, 22, wall.h),
        new THREE.MeshStandardMaterial({
          color: '#3c4657',
          metalness: 0.88,
          roughness: 0.32,
        })
      );
      body.position.y = 11;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const stripMat = new THREE.MeshStandardMaterial({
        color: '#ff9f2e',
        emissive: '#ff8814',
        emissiveIntensity: 1.5,
        metalness: 0.2,
        roughness: 0.2,
      });
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(wall.w - 10, 3.5, Math.max(4, wall.h * 0.36)),
        stripMat
      );
      strip.position.y = 22.8;
      group.add(strip);

      // End bolts
      const boltGeo = new THREE.CylinderGeometry(wall.h * 0.58, wall.h * 0.65, 25, 10);
      const boltMat = new THREE.MeshStandardMaterial({
        color: '#1e2530',
        metalness: 0.9,
        roughness: 0.35,
      });
      const bL = new THREE.Mesh(boltGeo, boltMat);
      bL.position.set(-wall.w * 0.5 + 4, 12.5, 0);
      const bR = new THREE.Mesh(boltGeo, boltMat);
      bR.position.set(wall.w * 0.5 - 4, 12.5, 0);
      group.add(bL, bR);

      this.scene.add(group);
      this.wallMeshes.push({ group, stripMat });
    }

    // Industrial 3D pinball bumpers
    for (const bumper of engine.bumpers) {
      const group = new THREE.Group();
      group.position.set(bumper.x, 0, bumper.y);

      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(bumper.radius * 1.05, bumper.radius * 1.15, 14, 24),
        new THREE.MeshStandardMaterial({
          color: '#222a36',
          metalness: 0.88,
          roughness: 0.32,
        })
      );
      base.position.y = 7;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const ringMat = new THREE.MeshStandardMaterial({
        color: bumper.color,
        emissive: bumper.color,
        emissiveIntensity: 1.7,
        metalness: 0.3,
        roughness: 0.2,
      });
      const coil = new THREE.Mesh(
        new THREE.TorusGeometry(bumper.radius * 0.72, 4, 10, 28),
        ringMat
      );
      coil.rotation.x = Math.PI / 2;
      coil.position.y = 16;
      group.add(coil);

      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(bumper.radius * 0.52, bumper.radius * 0.65, 22, 20),
        new THREE.MeshStandardMaterial({
          color: '#475569',
          metalness: 0.9,
          roughness: 0.25,
        })
      );
      cap.position.y = 11;
      cap.castShadow = true;
      group.add(cap);

      this.scene.add(group);
      this.bumperMeshes.push({ group, ringMat });
    }

    // Recessed electromagnetic vortex turbines
    for (const v of engine.vortices) {
      const isAttract = v.strength > 0;
      const col = isAttract ? '#22e6f2' : '#ff8c24';
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(v.radius * 4.2, v.radius * 4.2),
        new THREE.MeshBasicMaterial({
          map: this.textures.vortexMap,
          color: col,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(v.x, 1.4, v.y);
      this.scene.add(mesh);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(v.influenceRadius * 0.94, v.influenceRadius, 48),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(v.x, 1.1, v.y);
      this.scene.add(ring);

      this.vortexMeshes.push({ mesh, ring });
    }
  }

  private updateLevelStatics(engine: GameEngine): void {
    for (let i = 0; i < engine.walls.length && i < this.wallMeshes.length; i++) {
      const w = engine.walls[i];
      const wm = this.wallMeshes[i];
      wm.stripMat.emissiveIntensity = 1.4 + w.hitFlash * 2.5;
    }

    for (let i = 0; i < engine.bumpers.length && i < this.bumperMeshes.length; i++) {
      const b = engine.bumpers[i];
      const bm = this.bumperMeshes[i];
      const s = 1 + b.hitFlash * 0.24;
      bm.group.scale.set(s, 1 + b.hitFlash * 0.3, s);
      bm.ringMat.emissiveIntensity = 1.6 + b.hitFlash * 2.8;
    }

    for (let i = 0; i < engine.vortices.length && i < this.vortexMeshes.length; i++) {
      const v = engine.vortices[i];
      const vm = this.vortexMeshes[i];
      vm.mesh.rotation.z = -v.phase;
    }
  }

  private createBrickVisual(brick: Brick): BrickVisual {
    const group = new THREE.Group();
    const height = brick.kind === 'boss' ? 32 : brick.kind === 'nova' ? 26 : 19;

    if (brick.kind === 'nova') {
      // Cylindrical explosive hazard canister!
      const radius = Math.min(brick.w, brick.h) * 0.52;
      const bodyMat = new THREE.MeshStandardMaterial({
        map: this.textures.novaMap,
        emissive: '#ff5e00',
        emissiveIntensity: 0.75,
        metalness: 0.55,
        roughness: 0.35,
      });
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius * 1.05, height, 18),
        bodyMat
      );
      cyl.position.y = height * 0.5;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      group.add(cyl);

      const coreMat = new THREE.MeshStandardMaterial({
        color: '#ffb703',
        emissive: '#ff6b00',
        emissiveIntensity: 2.0,
      });
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.65, radius * 0.65, 3, 14),
        coreMat
      );
      cap.position.y = height + 1;
      group.add(cap);

      this.scene.add(group);
      return { group, bodyMat, coreMat, lastHp: brick.hp, lastDamaged: false };
    }

    if (brick.kind === 'boss') {
      // Massive octagonal armored industrial reactor core
      const bodyMat = new THREE.MeshStandardMaterial({
        map: this.textures.brickAlbedo,
        emissiveMap: this.textures.brickEmissive,
        emissive: '#ff3b5c',
        emissiveIntensity: 1.9,
        metalness: 0.85,
        roughness: 0.28,
      });
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(brick.w, height, brick.h),
        bodyMat
      );
      base.position.y = height * 0.5;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const coreMat = new THREE.MeshStandardMaterial({
        color: '#ff4d6d',
        emissive: '#ff2a4b',
        emissiveIntensity: 2.4,
        metalness: 0.3,
        roughness: 0.15,
      });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(19, 20, 14), coreMat);
      dome.position.y = height;
      group.add(dome);

      const ringMesh = new THREE.Mesh(
        new THREE.TorusGeometry(28, 3, 8, 28),
        new THREE.MeshStandardMaterial({
          color: '#ff9626',
          emissive: '#ff8814',
          emissiveIntensity: 1.6,
          metalness: 0.7,
          roughness: 0.25,
        })
      );
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.y = height + 3;
      group.add(ringMesh);

      const hpTex = createFloatingLabelTexture(`${brick.hp}`, '#ffffff');
      const hpSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: hpTex, transparent: true, depthTest: false })
      );
      hpSprite.position.y = height + 28;
      hpSprite.scale.set(92, 24, 1);
      group.add(hpSprite);

      this.scene.add(group);
      return {
        group,
        bodyMat,
        coreMat,
        ringMesh,
        hpSprite,
        lastHp: brick.hp,
        lastDamaged: false,
      };
    }

    // Standard armored cyber-crate & Prism energy relay
    const isPrism = brick.kind === 'prism';
    const bodyMat = new THREE.MeshStandardMaterial({
      map: this.textures.brickAlbedo,
      bumpMap: this.textures.brickBump,
      bumpScale: 1.5,
      emissiveMap: this.textures.brickEmissive,
      emissive: new THREE.Color(brick.color),
      emissiveIntensity: isPrism ? 2.1 : 1.45,
      metalness: 0.82,
      roughness: 0.32,
    });

    // Main beveled armored block (base + slightly inset top cap for crisp 3D chamfer)
    const lower = new THREE.Mesh(
      new THREE.BoxGeometry(brick.w, height * 0.78, brick.h),
      bodyMat
    );
    lower.position.y = height * 0.39;
    lower.castShadow = true;
    lower.receiveShadow = true;
    group.add(lower);

    const upper = new THREE.Mesh(
      new THREE.BoxGeometry(brick.w * 0.88, height * 0.28, brick.h * 0.86),
      bodyMat
    );
    upper.position.y = height * 0.88;
    upper.castShadow = true;
    group.add(upper);

    let ringMesh: THREE.Mesh | undefined;
    if (isPrism) {
      const crystal = new THREE.Mesh(
        this.octGeo,
        new THREE.MeshStandardMaterial({
          color: '#e0f2fe',
          emissive: '#38f2e6',
          emissiveIntensity: 2.2,
          metalness: 0.2,
          roughness: 0.1,
        })
      );
      crystal.scale.set(9, 9, 9);
      crystal.position.y = height + 9;
      group.add(crystal);
      ringMesh = crystal;
    }

    this.scene.add(group);
    return {
      group,
      bodyMat,
      ringMesh,
      lastHp: brick.hp,
      lastDamaged: false,
    };
  }

  private syncBricks(engine: GameEngine): void {
    const aliveIds = new Set<number>();

    for (const brick of engine.bricks) {
      aliveIds.add(brick.id);
      let vis = this.brickVisuals.get(brick.id);
      if (!vis) {
        vis = this.createBrickVisual(brick);
        this.brickVisuals.set(brick.id, vis);
      }

      vis.group.position.set(brick.x, 0, brick.y);
      vis.group.rotation.y = -brick.angle;

      // Hit recoil & flash
      const flash = brick.hitFlash;
      vis.group.position.y = flash * 3.5;

      const damaged = brick.hp < brick.maxHp;
      if (brick.kind === 'normal' && damaged !== vis.lastDamaged) {
        vis.bodyMat.emissiveMap = damaged
          ? this.textures.brickDamagedEmissive
          : this.textures.brickEmissive;
        vis.bodyMat.needsUpdate = true;
        vis.lastDamaged = damaged;
      }

      if (brick.kind === 'prism') {
        const hue = ((engine.globalTime * 0.22 + brick.pulsePhase * 0.1) % 1 + 1) % 1;
        this.tmpColor.setHSL(hue, 0.92, 0.58);
        vis.bodyMat.emissive.copy(this.tmpColor);
        vis.bodyMat.emissiveIntensity = 1.9 + flash * 2.2;
        if (vis.ringMesh) {
          vis.ringMesh.rotation.y = engine.globalTime * 2.4 + brick.pulsePhase;
          vis.ringMesh.rotation.x = engine.globalTime * 1.4;
        }
      } else if (brick.kind === 'nova') {
        const pulse = 0.5 + 0.5 * Math.sin(brick.pulsePhase * 1.6);
        vis.bodyMat.emissiveIntensity = 0.65 + pulse * 0.6 + flash * 2.5;
        if (vis.coreMat) {
          vis.coreMat.emissiveIntensity = 1.5 + pulse * 1.4 + flash * 2;
        }
      } else if (brick.kind === 'boss') {
        const pulse = 0.5 + 0.5 * Math.sin(brick.pulsePhase * 1.4);
        vis.bodyMat.emissiveIntensity = 1.5 + pulse * 0.7 + flash * 2.5;
        if (vis.ringMesh) {
          vis.ringMesh.rotation.z = engine.globalTime * 1.8;
        }
        if (vis.hpSprite && vis.lastHp !== brick.hp) {
          vis.lastHp = brick.hp;
          const oldMap = vis.hpSprite.material.map;
          vis.hpSprite.material.map = createFloatingLabelTexture(
            `${brick.hp}`,
            '#ffffff'
          );
          vis.hpSprite.material.needsUpdate = true;
          oldMap?.dispose();
        }
      } else {
        // Normal cyber-brick color reflects current HP tier
        if (flash > 0.25) {
          vis.bodyMat.emissive.set('#ffffff');
          vis.bodyMat.emissiveIntensity = 2.8;
        } else {
          vis.bodyMat.emissive.set(brick.color);
          vis.bodyMat.emissiveIntensity = 1.35 + (brick.hp > 1 ? 0.25 : 0);
        }
      }
    }

    // Remove destroyed brick meshes & trigger explosion flash
    for (const [id, vis] of this.brickVisuals.entries()) {
      if (!aliveIds.has(id)) {
        this.explosionLight.position.set(
          vis.group.position.x,
          45,
          vis.group.position.z
        );
        this.explosionLight.intensity = 160000;
        this.scene.remove(vis.group);
        vis.bodyMat.dispose();
        vis.coreMat?.dispose();
        this.brickVisuals.delete(id);
      }
    }
  }

  private updatePaddleMesh(
    pv: PaddleVisual,
    engine: GameEngine,
    centerS: number,
    isTwin: boolean,
    hitFlash: number
  ): void {
    const half = engine.paddleArc * 0.5;
    const bodyPos = pv.bodyGeo.getAttribute('position') as THREE.BufferAttribute;
    const railPos = pv.railGeo.getAttribute('position') as THREE.BufferAttribute;

    const topY = 17;
    const botY = 2;
    const railTopY = 18.5;
    const railBotY = 6;

    for (let i = 0; i <= PADDLE_SEGS; i++) {
      const frac = i / PADDLE_SEGS;
      const offsetNorm = frac * 2 - 1;
      const s = centerS + offsetNorm * half;
      const edgeFactor = Math.max(0, Math.abs(offsetNorm) - 0.72) / 0.28;
      const innerInset =
        PADDLE_INSET + PADDLE_THICKNESS - edgeFactor * edgeFactor * 4.5;
      const outerInset = PADDLE_INSET - 2;

      const pIn = engine.track.sampleAtS(s, innerInset);
      const pOut = engine.track.sampleAtS(s, outerInset);
      const pRailOut = engine.track.sampleAtS(s, innerInset - 4.2);

      const baseIdx = i * 4;
      bodyPos.setXYZ(baseIdx + 0, pIn.x, topY, pIn.y);
      bodyPos.setXYZ(baseIdx + 1, pOut.x, topY - 2, pOut.y);
      bodyPos.setXYZ(baseIdx + 2, pOut.x, botY, pOut.y);
      bodyPos.setXYZ(baseIdx + 3, pIn.x, botY, pIn.y);

      railPos.setXYZ(baseIdx + 0, pIn.x + pIn.nx * 1.4, railTopY, pIn.y + pIn.ny * 1.4);
      railPos.setXYZ(baseIdx + 1, pRailOut.x, railTopY, pRailOut.y);
      railPos.setXYZ(baseIdx + 2, pRailOut.x, railBotY, pRailOut.y);
      railPos.setXYZ(baseIdx + 3, pIn.x + pIn.nx * 1.4, railBotY, pIn.y + pIn.ny * 1.4);

      if (i === 0 || i === PADDLE_SEGS) {
        const cap = i === 0 ? pv.leftCap : pv.rightCap;
        const mx = (pIn.x + pOut.x) * 0.5;
        const mz = (pIn.y + pOut.y) * 0.5;
        cap.position.set(mx, 10, mz);
      }
    }

    bodyPos.needsUpdate = true;
    railPos.needsUpdate = true;
    pv.bodyGeo.computeVertexNormals();
    pv.railGeo.computeVertexNormals();

    // Update rail color based on active power-up (Laser / Magnet / Twin / Default)
    const railColor = isTwin
      ? '#38bdf8'
      : engine.effects.has('laser')
        ? '#f43f5e'
        : engine.effects.has('magnet')
          ? '#2dd4bf'
          : '#22e6f2';
    pv.railMat.color.set(hitFlash > 0.25 ? '#ffffff' : railColor);
    pv.railMat.emissive.set(hitFlash > 0.25 ? '#ffffff' : railColor);
    pv.railMat.emissiveIntensity = 1.85 + hitFlash * 2.5;

    // Thruster flames at rear/outer edge of the armored paddle
    const speedFactor = Math.min(1, Math.abs(engine.paddleVelocity) / 1450);
    const tLeft = engine.track.sampleAtS(centerS - half * 0.52, PADDLE_INSET - 11);
    const tRight = engine.track.sampleAtS(centerS + half * 0.52, PADDLE_INSET - 11);
    const flameSize = 20 + speedFactor * 34 + Math.sin(engine.globalTime * 28) * 3;
    pv.leftThruster.position.set(tLeft.x, 9, tLeft.y);
    pv.rightThruster.position.set(tRight.x, 9, tRight.y);
    pv.leftThruster.scale.set(flameSize, flameSize, 1);
    pv.rightThruster.scale.set(flameSize, flameSize, 1);
    pv.leftThruster.material.color.set(speedFactor > 0.35 ? '#ff9626' : '#22e6f2');
    pv.rightThruster.material.color.set(speedFactor > 0.35 ? '#ff9626' : '#22e6f2');

    // Laser pods visibility & placement
    const hasLaser = engine.effects.has('laser');
    pv.leftLaser.visible = hasLaser;
    pv.rightLaser.visible = hasLaser;
    if (hasLaser) {
      const lSample = engine.track.sampleAtS(centerS - half * 0.84, PADDLE_INSET + PADDLE_THICKNESS + 3);
      const rSample = engine.track.sampleAtS(centerS + half * 0.84, PADDLE_INSET + PADDLE_THICKNESS + 3);
      pv.leftLaser.position.set(lSample.x, 14, lSample.y);
      pv.leftLaser.rotation.y = Math.atan2(lSample.nx, lSample.ny);
      pv.rightLaser.position.set(rSample.x, 14, rSample.y);
      pv.rightLaser.rotation.y = Math.atan2(rSample.nx, rSample.ny);
    }
  }

  private updateAimGuide(engine: GameEngine): void {
    const stuckBall = !engine.isAttractMode
      ? engine.balls.find((b) => b.stuck)
      : undefined;
    if (!stuckBall) {
      this.aimLine.visible = false;
      return;
    }

    const baseS =
      stuckBall.stuckPaddle === 1
        ? engine.track.wrapS(engine.paddleS + engine.track.perimeter * 0.5)
        : engine.paddleS;
    const s = baseS + stuckBall.stuckOffset * (engine.paddleArc * 0.5);
    const sample = engine.track.sampleAtS(s, PADDLE_INSET + 16);
    const defl = stuckBall.stuckOffset * 0.45;
    const cos = Math.cos(defl);
    const sin = Math.sin(defl);
    const dx = sample.nx * cos - sample.ny * sin;
    const dy = sample.nx * sin + sample.ny * cos;

    const pos = this.aimGeo.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, stuckBall.x, 12, stuckBall.y);
    pos.setXYZ(1, stuckBall.x + dx * 155, 12, stuckBall.y + dy * 155);
    pos.needsUpdate = true;
    this.aimLine.computeLineDistances();
    this.aimLine.visible = true;
  }

  private createBallVisual(): BallVisual {
    const group = new THREE.Group();
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#22e6f2',
      emissiveIntensity: 2.5,
      metalness: 0.1,
      roughness: 0.1,
    });
    const coreMesh = new THREE.Mesh(this.sphereGeo, coreMat);
    coreMesh.castShadow = true;
    group.add(coreMesh);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.textures.glowSprite,
        color: '#22e6f2',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.scale.set(42, 42, 1);
    group.add(halo);
    this.scene.add(group);

    const trailMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < BALL_TRAIL_LEN; i++) {
      const m = new THREE.Mesh(
        this.sphereGeo,
        new THREE.MeshBasicMaterial({
          color: '#22e6f2',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      m.visible = false;
      this.scene.add(m);
      trailMeshes.push(m);
    }

    return { group, coreMesh, coreMat, halo, trailMeshes };
  }

  private syncBalls(engine: GameEngine): void {
    const isFireball = engine.effects.has('fireball');
    const isPower = engine.effects.has('power');
    const ballColor = isFireball
      ? '#ff6b2b'
      : isPower
        ? '#fb7185'
        : '#38f2e6';

    const aliveIds = new Set<number>();

    for (let bi = 0; bi < engine.balls.length; bi++) {
      const ball = engine.balls[bi];
      aliveIds.add(ball.id);
      let vis = this.ballVisuals.get(ball.id);
      if (!vis) {
        vis = this.createBallVisual();
        this.ballVisuals.set(ball.id, vis);
      }

      vis.group.position.set(ball.x, 12, ball.y);
      vis.coreMesh.scale.setScalar(ball.radius * 1.05);
      vis.coreMat.emissive.set(ballColor);
      vis.halo.material.color.set(ballColor);
      const haloSize = isFireball ? 56 : 40;
      vis.halo.scale.set(haloSize, haloSize, 1);

      if (bi === 0) {
        this.ballLight.position.set(ball.x, 42, ball.y);
        this.ballLight.color.set(ballColor);
        this.ballLight.intensity = isFireball ? 95000 : 58000;
      }

      // Update glowing 3D motion trail
      const tLen = ball.trail.length;
      for (let i = 0; i < BALL_TRAIL_LEN; i++) {
        const tm = vis.trailMeshes[i];
        if (i < tLen) {
          const pt = ball.trail[tLen - 1 - i];
          const frac = 1 - i / BALL_TRAIL_LEN;
          tm.visible = true;
          tm.position.set(pt.x, 12, pt.y);
          tm.scale.setScalar(ball.radius * (0.25 + frac * 0.65));
          const mat = tm.material as THREE.MeshBasicMaterial;
          mat.color.set(ballColor);
          mat.opacity = frac * (isFireball ? 0.62 : 0.44);
        } else {
          tm.visible = false;
        }
      }
    }

    if (engine.balls.length === 0) {
      this.ballLight.intensity = 0;
    }

    for (const [id, vis] of this.ballVisuals.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(vis.group);
        for (const tm of vis.trailMeshes) {
          this.scene.remove(tm);
          (tm.material as THREE.Material).dispose();
        }
        vis.coreMat.dispose();
        vis.halo.material.dispose();
        this.ballVisuals.delete(id);
      }
    }
  }

  private getBadgeTexture(type: BonusType): THREE.CanvasTexture {
    let tex = this.badgeCache.get(type);
    if (!tex) {
      const meta = BONUS_CATALOG[type];
      tex = createBadgeTexture(meta.short, meta.color, Boolean(meta.isHazard));
      this.badgeCache.set(type, tex);
    }
    return tex;
  }

  private syncBonuses(engine: GameEngine): void {
    const aliveIds = new Set<number>();

    for (const bonus of engine.bonuses) {
      aliveIds.add(bonus.id);
      let vis = this.bonusVisuals.get(bonus.id);
      if (!vis) {
        const meta = BONUS_CATALOG[bonus.type];
        const group = new THREE.Group();
        const pod = new THREE.Mesh(
          meta.isHazard ? this.octGeo : this.cylGeo,
          new THREE.MeshStandardMaterial({
            color: '#1b2330',
            emissive: meta.color,
            emissiveIntensity: 1.4,
            metalness: 0.7,
            roughness: 0.25,
          })
        );
        pod.scale.set(13, meta.isHazard ? 13 : 10, 13);
        pod.castShadow = true;
        group.add(pod);

        const badge = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.getBadgeTexture(bonus.type),
            transparent: true,
            depthTest: false,
          })
        );
        badge.position.y = 22;
        badge.scale.set(36, 36, 1);
        group.add(badge);

        this.scene.add(group);
        vis = { group, pod, badge };
        this.bonusVisuals.set(bonus.id, vis);
      }

      const hoverY = 14 + Math.sin(engine.globalTime * 5 + bonus.id) * 3;
      vis.group.position.set(bonus.x, hoverY, bonus.y);
      vis.pod.rotation.y = bonus.rotation;
      vis.pod.rotation.x = bonus.rotation * 0.5;
    }

    for (const [id, vis] of this.bonusVisuals.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(vis.group);
        (vis.pod.material as THREE.Material).dispose();
        vis.badge.material.dispose();
        this.bonusVisuals.delete(id);
      }
    }
  }

  private syncLasers(engine: GameEngine): void {
    for (let i = 0; i < MAX_LASERS; i++) {
      const m = this.laserMeshes[i];
      if (i < engine.lasers.length) {
        const bolt = engine.lasers[i];
        m.visible = true;
        m.position.set(bolt.x, 14, bolt.y);
        m.rotation.y = Math.atan2(bolt.vx, bolt.vy);
        m.scale.set(3.5, 3.5, 22);
      } else {
        m.visible = false;
      }
    }
  }

  private syncParticles(engine: GameEngine): void {
    const count = Math.min(engine.particles.length, MAX_PARTICLES);
    this.particleMesh.count = count;

    for (let i = 0; i < count; i++) {
      const p = engine.particles[i];
      const lifeRatio = Math.max(0.01, p.life / p.maxLife);
      const yLift = p.shape === 'shard' ? 12 + (1 - lifeRatio) * 26 : 13;

      this.dummyObj.position.set(p.x, yLift, p.y);
      this.dummyObj.rotation.set(p.rotation, p.rotation * 1.3, p.rotation * 0.7);
      if (p.shape === 'spark') {
        this.dummyObj.scale.set(p.size * 2.2 * lifeRatio, 2, 2);
      } else {
        const s = p.size * 1.45 * lifeRatio;
        this.dummyObj.scale.set(s, s, s);
      }
      this.dummyObj.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummyObj.matrix);

      this.tmpColor.set(p.color);
      this.particleMesh.setColorAt(i, this.tmpColor);
    }

    if (count > 0) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private syncShockwavesAndRipples(engine: GameEngine): void {
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const m = this.shockwaveMeshes[i];
      if (i < engine.shockwaves.length) {
        const sw = engine.shockwaves[i];
        m.visible = true;
        m.position.set(sw.x, 3, sw.y);
        m.scale.setScalar(Math.max(1, sw.radius));
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.color.set(sw.color);
        mat.opacity = Math.max(0, sw.alpha * 0.85);
      } else {
        m.visible = false;
      }
    }

    for (let i = 0; i < MAX_RIPPLES; i++) {
      const rm = this.rippleMeshes[i];
      if (i < engine.rimRipples.length) {
        const r = engine.rimRipples[i];
        rm.line.visible = true;
        rm.mat.color.set(r.color);
        rm.mat.opacity = Math.max(0, r.alpha);
        const pos = rm.geo.getAttribute('position') as THREE.BufferAttribute;
        for (let k = 0; k <= 16; k++) {
          const frac = (k / 16) * 2 - 1;
          const pt = engine.track.sampleAtS(r.s + frac * r.spread, -3);
          pos.setXYZ(k, pt.x, 16, pt.y);
        }
        pos.needsUpdate = true;
      } else {
        rm.line.visible = false;
      }
    }
  }

  private syncFloatingTexts(engine: GameEngine): void {
    const needed = engine.floatingTexts.length;
    while (this.floatingSprites.length < needed) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ transparent: true, depthTest: false })
      );
      sp.visible = false;
      this.scene.add(sp);
      this.floatingSprites.push(sp);
    }

    for (let i = 0; i < this.floatingSprites.length; i++) {
      const sp = this.floatingSprites[i];
      if (i < needed) {
        const ft = engine.floatingTexts[i];
        const key = `${ft.text}|${ft.color}`;
        let tex = this.labelCache.get(key);
        if (!tex) {
          tex = createFloatingLabelTexture(ft.text, ft.color);
          if (this.labelCache.size > 90) {
            const firstKey = this.labelCache.keys().next().value;
            if (firstKey !== undefined) {
              this.labelCache.get(firstKey)?.dispose();
              this.labelCache.delete(firstKey);
            }
          }
          this.labelCache.set(key, tex);
        }

        const mat = sp.material as THREE.SpriteMaterial;
        if (mat.map !== tex) {
          mat.map = tex;
          mat.needsUpdate = true;
        }
        mat.opacity = Math.min(1, (ft.life / ft.maxLife) * 1.4);
        sp.visible = true;
        sp.position.set(ft.x, 38 + (1 - ft.life / ft.maxLife) * 28, ft.y);
        sp.scale.set(118 * ft.scale, 30 * ft.scale, 1);
      } else {
        sp.visible = false;
      }
    }
  }
}

/**
 * Miniature 2D level preview inside the Level Select grid cards (industrial cyber-bunker palette).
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

  // Industrial oval deck + dual amber/cyan rails
  ctx.fillStyle = '#151b24';
  ctx.beginPath();
  ctx.ellipse(0, 0, ARENA_RX, ARENA_RY, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ff9626';
  ctx.lineWidth = 14;
  ctx.stroke();
  ctx.strokeStyle = '#22e6f2';
  ctx.lineWidth = 6;
  ctx.stroke();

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

  if (def.vortices) {
    for (const v of def.vortices) {
      ctx.strokeStyle = v.strength > 0 ? '#22e6f2' : '#ff8c24';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(v.x, v.y, 34, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if (def.bumpers) {
    for (const b of def.bumpers) {
      ctx.fillStyle = b.color ?? '#22e6f2';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const b of def.bricks) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle ?? 0);
    ctx.fillStyle =
      b.kind === 'nova'
        ? '#ff7a14'
        : b.kind === 'prism'
          ? '#fbbf24'
          : b.kind === 'boss'
            ? '#f43f5e'
            : b.hp >= 4
              ? '#fb7185'
              : b.hp === 3
                ? '#fbbf24'
                : b.hp === 2
                  ? '#34d399'
                  : '#22e6f2';
    const bw = b.w ?? 42;
    const bh = b.h ?? 24;
    ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
    ctx.restore();
  }

  ctx.restore();
}
