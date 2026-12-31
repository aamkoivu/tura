import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameEngine } from './engine';
import {
  createBadgeTexture,
  createFloatingLabelTexture,
  createIndustrialTextures,
  DECK_TEX_HALF_H,
  DECK_TEX_HALF_W,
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
  topMat: THREE.MeshStandardMaterial;
  coreMat?: THREE.MeshStandardMaterial;
  ringMesh?: THREE.Mesh;
  hpSprite?: THREE.Sprite;
  variantTex: THREE.CanvasTexture;
  lastHp: number;
  lastDamaged: boolean;
}

interface BallVisual {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  halo: THREE.Sprite;
  trailMeshes: THREE.Mesh[];
  lastX: number;
  lastZ: number;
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
  centerBezel: THREE.Mesh;
  centerCore: THREE.Mesh;
  ribs: THREE.Mesh[];
  leftCap: THREE.Mesh;
  rightCap: THREE.Mesh;
  leftNozzle: THREE.Mesh;
  rightNozzle: THREE.Mesh;
  leftThruster: THREE.Sprite;
  rightThruster: THREE.Sprite;
  leftThrusterCore: THREE.Sprite;
  rightThrusterCore: THREE.Sprite;
  leftLaser: THREE.Mesh;
  rightLaser: THREE.Mesh;
}

const PADDLE_SEGS = 20;
const BALL_TRAIL_LEN = 10;
const MAX_SPARKS = 360;
const MAX_SHARDS = 180;
const MAX_FLASHES = 28;
const MAX_SMOKES = 48;
const MAX_LASERS = 40;
const MAX_SHOCKWAVES = 28;
const MAX_RIPPLES = 16;

function createOvalCurve(
  rx: number,
  ry: number,
  y: number,
  segments = 96
): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(t) * rx, y, Math.sin(t) * ry));
  }
  return new THREE.CatmullRomCurve3(pts, true);
}

/**
 * Planar 1:1 world-UV elliptical deck surface geometry in the XZ plane (+Y normal).
 * Maps world (x, z) directly onto DECK_TEX_HALF_W x DECK_TEX_HALF_H with zero stretching.
 */
function createEllipticalDeckGeometry(
  rx: number,
  rz: number,
  segments = 128
): THREE.BufferGeometry {
  const positions = new Float32Array((segments + 1) * 3);
  const normals = new Float32Array((segments + 1) * 3);
  const uvs = new Float32Array((segments + 1) * 2);
  const indices: number[] = [];

  // Center vertex
  positions[0] = 0;
  positions[1] = 0;
  positions[2] = 0;
  normals[0] = 0;
  normals[1] = 1;
  normals[2] = 0;
  uvs[0] = 0.5;
  uvs[1] = 0.5;

  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    const x = Math.cos(t) * rx;
    const z = Math.sin(t) * rz;
    const vi = i + 1;
    positions[vi * 3 + 0] = x;
    positions[vi * 3 + 1] = 0;
    positions[vi * 3 + 2] = z;

    normals[vi * 3 + 0] = 0;
    normals[vi * 3 + 1] = 1;
    normals[vi * 3 + 2] = 0;

    uvs[vi * 2 + 0] = 0.5 + x / (DECK_TEX_HALF_W * 2);
    uvs[vi * 2 + 1] = 0.5 - z / (DECK_TEX_HALF_H * 2);
  }

  for (let i = 0; i < segments; i++) {
    const curr = i + 1;
    const next = ((i + 1) % segments) + 1;
    // Winding (0, next, curr) yields +Y upward normal in right-handed XZ space
    indices.push(0, next, curr);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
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
    indices.push(a + 0, a + 1, b + 1, a + 0, b + 1, b + 0);
    indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    indices.push(a + 2, a + 3, b + 3, a + 2, b + 3, b + 2);
    indices.push(a + 3, a + 0, b + 0, a + 3, b + 0, b + 3);
  }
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
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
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
  private mistSprites: {
    sprite: THREE.Sprite;
    baseX: number;
    baseZ: number;
    phase: number;
    speed: number;
  }[] = [];

  // Dynamic entity visual pools/maps
  private mainPaddle!: PaddleVisual;
  private twinPaddle!: PaddleVisual;
  private aimLine!: THREE.Line;
  private aimGeo!: THREE.BufferGeometry;

  private brickVisuals = new Map<number, BrickVisual>();
  private ballVisuals = new Map<number, BallVisual>();
  private bonusVisuals = new Map<number, BonusVisual>();
  private wallMeshes: {
    group: THREE.Group;
    stripMat: THREE.MeshStandardMaterial;
  }[] = [];
  private bumperMeshes: {
    group: THREE.Group;
    ringMat: THREE.MeshStandardMaterial;
  }[] = [];
  private vortexMeshes: { mesh: THREE.Mesh; ring: THREE.Mesh }[] = [];
  private lastLevelSignature = '';

  // Upgraded multi-layer 3D particle pools
  private sparkMesh!: THREE.InstancedMesh;
  private shardMesh!: THREE.InstancedMesh;
  private flashSprites: THREE.Sprite[] = [];
  private smokeSprites: THREE.Sprite[] = [];
  private laserMeshes: THREE.Mesh[] = [];
  private shockwaveMeshes: THREE.Mesh[] = [];
  private rippleMeshes: {
    line: THREE.Line;
    geo: THREE.BufferGeometry;
    mat: THREE.LineBasicMaterial;
  }[] = [];
  private floatingSprites: THREE.Sprite[] = [];

  // Shared geometries & caches
  private readonly sphereGeo = new THREE.SphereGeometry(1, 22, 18);
  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly cylGeo = new THREE.CylinderGeometry(1, 1, 1, 18);
  private readonly octGeo = new THREE.OctahedronGeometry(1, 0);
  private readonly ringGeo = new THREE.RingGeometry(0.84, 1.0, 40);
  private readonly badgeCache = new Map<BonusType, THREE.CanvasTexture>();
  private readonly labelCache = new Map<string, THREE.CanvasTexture>();
  private readonly dummyObj = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpDir = new THREE.Vector3();
  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly tmpQuat = new THREE.Quaternion();

  private readonly isSoftwareRenderer: boolean;
  private readonly crateHullMat = new THREE.MeshStandardMaterial({
    color: '#28313e',
    metalness: 0.86,
    roughness: 0.34,
  });

  constructor(canvas: HTMLCanvasElement, initialCameraMode: CameraMode = 'angled') {
    this.cameraMode = initialCameraMode;
    this.currentCamTilt = initialCameraMode === 'angled' ? 1 : 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });

    // Detect CPU software rasterizers (e.g. headless SwiftShader / llvmpipe)
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererInfo = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    this.isSoftwareRenderer = /SwiftShader|llvmpipe|Software/i.test(rendererInfo);

    const maxDpr = this.isSoftwareRenderer ? 1 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = !this.isSoftwareRenderer;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#090d14');
    this.scene.fog = new THREE.FogExp2('#090d14', 0.00022);

    // Metallic industrial PBR reflections so brushed steel plates & armor ribs catch rim light
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.48;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 20, 3200);
    this.textures = createIndustrialTextures();

    // Full-DPI EffectComposer paired with restrained half-res UnrealBloomPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(dpr);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(1, Math.floor(window.innerWidth * 0.5)),
        Math.max(1, Math.floor(window.innerHeight * 0.5))
      ),
      0.12, // subtle cinematic gleam — keeps ball & paddle edges razor-sharp
      0.16,
      1.36
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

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
    const maxDpr = this.isSoftwareRenderer ? 1 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.cssWidth = window.innerWidth;
    this.cssHeight = window.innerHeight;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.cssWidth, this.cssHeight, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.cssWidth, this.cssHeight);
    this.bloomPass.resolution.set(
      Math.max(1, Math.floor(this.cssWidth * 0.5)),
      Math.max(1, Math.floor(this.cssHeight * 0.5))
    );
    this.camera.aspect = this.cssWidth / Math.max(1, this.cssHeight);
    this.camera.updateProjectionMatrix();
    this.updateCameraPose(0, 0);
  }

  private setupLights(): void {
    // Rich cool-steel sky / warm-bunker ground hemisphere fill
    const hemi = new THREE.HemisphereLight('#7fa8cf', '#1c1510', 0.86);
    this.scene.add(hemi);

    // Overhead cool-steel industrial key spotlight casting crisp shadows across crates & clamps
    const keyLight = new THREE.DirectionalLight('#e0eeff', 1.55);
    keyLight.position.set(-125, 820, -220);
    keyLight.castShadow = true;
    const shadowRes = this.isSoftwareRenderer ? 1024 : 2048;
    keyLight.shadow.mapSize.width = shadowRes;
    keyLight.shadow.mapSize.height = shadowRes;
    keyLight.shadow.camera.near = 150;
    keyLight.shadow.camera.far = 1450;
    keyLight.shadow.camera.left = -660;
    keyLight.shadow.camera.right = 660;
    keyLight.shadow.camera.top = 420;
    keyLight.shadow.camera.bottom = -420;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    // Warm hazard-amber side bunker lights illuminating left/right machinery & armored rim shoulders
    const amberLeft = new THREE.PointLight('#ff881c', 56000, 880, 1.8);
    amberLeft.position.set(-600, 140, -35);
    this.scene.add(amberLeft);

    const amberRight = new THREE.PointLight('#ff881c', 56000, 880, 1.8);
    amberRight.position.set(600, 140, -35);
    this.scene.add(amberRight);

    // Subtle localized warm glow following ball #0 (restrained so no floor hotspot glare!)
    this.ballLight = new THREE.PointLight('#ff9a2e', 9500, 220, 1.85);
    this.ballLight.position.set(0, 28, 0);
    this.scene.add(this.ballLight);

    // Dynamic flash light for brick explosions
    this.explosionLight = new THREE.PointLight('#ff8818', 0, 340, 1.75);
    this.explosionLight.position.set(0, 44, 0);
    this.scene.add(this.explosionLight);
  }

  private buildIndustrialArena(): void {
    const pitMat = new THREE.MeshStandardMaterial({
      color: '#10151e',
      metalness: 0.78,
      roughness: 0.56,
    });
    const steelWallMat = new THREE.MeshStandardMaterial({
      color: '#1d2531',
      metalness: 0.84,
      roughness: 0.44,
    });
    const gunmetalMat = new THREE.MeshStandardMaterial({
      color: '#384353',
      metalness: 0.86,
      roughness: 0.34,
    });
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: '#171d27',
      metalness: 0.88,
      roughness: 0.42,
    });
    const pipeMat = new THREE.MeshStandardMaterial({
      color: '#293342',
      metalness: 0.86,
      roughness: 0.36,
    });
    const amberSlitMat = new THREE.MeshBasicMaterial({
      color: '#ff9626',
      toneMapped: false,
    });
    const cyanLedMat = new THREE.MeshBasicMaterial({
      color: '#22e6f2',
      toneMapped: false,
    });

    // Geometry batching buckets (collapses ~230 static meshes into 7 single-pass draw calls!)
    const steelWallGeos: THREE.BufferGeometry[] = [];
    const darkArmorBunkerGeos: THREE.BufferGeometry[] = [];
    const gunmetalBunkerGeos: THREE.BufferGeometry[] = [];
    const pipeGeos: THREE.BufferGeometry[] = [];
    const gunmetalRimGeos: THREE.BufferGeometry[] = [];
    const darkArmorRimGeos: THREE.BufferGeometry[] = [];
    const amberLedGeos: THREE.BufferGeometry[] = [];
    const cyanLedGeos: THREE.BufferGeometry[] = [];

    const tmpMat4 = new THREE.Matrix4();
    const tmpPos = new THREE.Vector3();
    const tmpEuler = new THREE.Euler();
    const tmpQ = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3(1, 1, 1);

    const pushGeo = (
      bucket: THREE.BufferGeometry[],
      rawGeo: THREE.BufferGeometry,
      matrix: THREE.Matrix4
    ) => {
      const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
      rawGeo.dispose();
      g.deleteAttribute('uv');
      g.applyMatrix4(matrix);
      bucket.push(g);
    };

    const pushPlaced = (
      bucket: THREE.BufferGeometry[],
      rawGeo: THREE.BufferGeometry,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0
    ) => {
      tmpPos.set(x, y, z);
      tmpEuler.set(rx, ry, rz);
      tmpQ.setFromEuler(tmpEuler);
      tmpMat4.compose(tmpPos, tmpQ, tmpScale);
      pushGeo(bucket, rawGeo, tmpMat4);
    };

    const flushBucket = (
      bucket: THREE.BufferGeometry[],
      mat: THREE.Material,
      castShadow = false,
      receiveShadow = false
    ) => {
      if (bucket.length === 0) return;
      const merged = mergeGeometries(bucket, false);
      for (const g of bucket) g.dispose();
      if (!merged) return;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      this.scene.add(mesh);
    };

    // =========================================================================
    // 1. ENCLOSED CYBER-BUNKER ROOM ARCHITECTURE (Surrounding the oval pit)
    // =========================================================================
    const pitFloor = new THREE.Mesh(new THREE.PlaneGeometry(2600, 1800), pitMat);
    pitFloor.rotation.x = -Math.PI / 2;
    pitFloor.position.y = -24;
    this.scene.add(pitFloor);

    // Sub-pit structural steel girder grid
    for (let i = -3; i <= 3; i++) {
      pushPlaced(steelWallGeos, new THREE.BoxGeometry(24, 16, 1300), i * 235, -16, 0);
    }
    for (let j = -2; j <= 2; j++) {
      pushPlaced(steelWallGeos, new THREE.BoxGeometry(1750, 12, 20), 0, -18, j * 205);
    }

    // Helper: Build X-braced industrial steel truss column into static buckets
    const addTrussColumn = (x: number, z: number, rotY = 0) => {
      const parentMat = new THREE.Matrix4().makeRotationY(rotY).setPosition(x, 0, z);
      const addPart = (
        bucket: THREE.BufferGeometry[],
        geo: THREE.BufferGeometry,
        lx: number,
        ly: number,
        lz: number,
        rz = 0
      ) => {
        tmpPos.set(lx, ly, lz);
        tmpEuler.set(0, 0, rz);
        tmpQ.setFromEuler(tmpEuler);
        tmpMat4.compose(tmpPos, tmpQ, tmpScale).premultiply(parentMat);
        pushGeo(bucket, geo, tmpMat4);
      };

      addPart(gunmetalBunkerGeos, new THREE.BoxGeometry(10, 130, 16), -16, 42, 0);
      addPart(gunmetalBunkerGeos, new THREE.BoxGeometry(10, 130, 16), 16, 42, 0);
      for (let k = 0; k < 3; k++) {
        const y = 18 + k * 38;
        addPart(darkArmorBunkerGeos, new THREE.BoxGeometry(38, 5, 6), 0, y, 2, 0.68);
        addPart(darkArmorBunkerGeos, new THREE.BoxGeometry(38, 5, 6), 0, y, -2, -0.68);
      }
    };

    // Helper: Build heavy conduit pipe run with bolted flange collars
    const addFlangedPipe = (
      x1: number,
      y1: number,
      z1: number,
      x2: number,
      y2: number,
      z2: number,
      radius = 12
    ) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dy, dz);
      const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
      const quat = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        dir
      );

      tmpPos.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
      tmpMat4.compose(tmpPos, quat, tmpScale);
      pushGeo(pipeGeos, new THREE.CylinderGeometry(radius, radius, len, 12), tmpMat4);

      for (const f of [0.18, 0.5, 0.82]) {
        tmpPos.set(x1 + dx * f, y1 + dy * f, z1 + dz * f);
        tmpMat4.compose(tmpPos, quat, tmpScale);
        pushGeo(
          gunmetalBunkerGeos,
          new THREE.CylinderGeometry(radius * 1.28, radius * 1.28, 7, 12),
          tmpMat4
        );
      }
    };

    // --- Back Bunker Bulkhead Wall + Center Monument Bay ("TURA") + Flanking Vent Bays ---
    const backZ = -ARENA_RY - 96; // -408
    pushPlaced(steelWallGeos, new THREE.BoxGeometry(1760, 125, 34), 0, 38, backZ - 14);
    pushPlaced(darkArmorBunkerGeos, new THREE.BoxGeometry(1760, 26, 75), 0, -10, backZ + 22);
    pushPlaced(darkArmorBunkerGeos, new THREE.BoxGeometry(330, 102, 32), 0, 44, backZ + 6);

    const bulkheadPlaque = new THREE.Mesh(
      new THREE.BoxGeometry(276, 76, 10),
      new THREE.MeshStandardMaterial({
        map: this.textures.bulkheadSignMap,
        emissiveMap: this.textures.bulkheadSignEmissive,
        emissive: '#ffffff',
        emissiveIntensity: 0.78,
        metalness: 0.72,
        roughness: 0.32,
      })
    );
    bulkheadPlaque.position.set(0, 48, backZ + 25);
    bulkheadPlaque.rotation.x = -0.38;
    this.scene.add(bulkheadPlaque);

    for (const side of [-1, 1]) {
      for (const offset of [158, 178, 198]) {
        pushPlaced(
          pipeGeos,
          new THREE.CylinderGeometry(8.5, 8.5, 110, 10),
          side * offset,
          40,
          backZ + 12
        );
      }
      addTrussColumn(side * 238, backZ + 12);
      addTrussColumn(side * 585, backZ + 26, side * 0.22);

      // Flanking industrial wall bays with glowing warm amber vertical vents
      const bayX = side * 410;
      pushPlaced(darkArmorBunkerGeos, new THREE.BoxGeometry(118, 48, 18), bayX, 58, backZ + 8);
      for (const sx of [-28, 0, 28]) {
        pushPlaced(amberLedGeos, new THREE.BoxGeometry(9, 26, 4), bayX + sx, 58, backZ + 18);
      }

      // Twin heavy conduit pipes sweeping from back wall around upper & lower corners + elbow joints
      addFlangedPipe(side * 265, 16, backZ + 36, side * 535, 12, backZ + 72, 13);
      addFlangedPipe(side * 265, -2, backZ + 48, side * 545, -4, backZ + 86, 10);
      addFlangedPipe(side * 535, 12, backZ + 72, side * 695, 8, -165, 13);
      pushPlaced(
        gunmetalBunkerGeos,
        new THREE.SphereGeometry(16.5, 12, 10),
        side * 535,
        12,
        backZ + 72
      );

      addFlangedPipe(side * 530, 6, 290, side * 700, 10, 155, 13);
      addFlangedPipe(side * 370, -4, 355, side * 545, 4, 292, 11);
      pushPlaced(
        gunmetalBunkerGeos,
        new THREE.SphereGeometry(16.5, 12, 10),
        side * 535,
        5,
        291
      );

      pushPlaced(
        gunmetalBunkerGeos,
        new THREE.BoxGeometry(74, 46, 52),
        side * 605,
        12,
        315,
        0,
        -side * 0.55,
        0
      );
      pushPlaced(
        amberLedGeos,
        new THREE.BoxGeometry(18, 5, 4),
        side * 585,
        26,
        295,
        0,
        -side * 0.55,
        0
      );

      // Left & Right Side Bunker Bulkheads + Steel Catwalk Bridges
      pushPlaced(steelWallGeos, new THREE.BoxGeometry(44, 135, 680), side * 755, 42, 0);
      pushPlaced(darkArmorBunkerGeos, new THREE.BoxGeometry(26, 86, 126), side * 732, 36, -15);
      pushPlaced(amberLedGeos, new THREE.BoxGeometry(6, 7, 68), side * 718, 70, -15);
      pushPlaced(darkArmorBunkerGeos, new THREE.BoxGeometry(130, 8, 56), side * 662, 18, 0);
      for (const rz of [-25, 25]) {
        pushPlaced(gunmetalBunkerGeos, new THREE.BoxGeometry(130, 14, 4), side * 662, 28, rz);
      }
    }

    // Two diagonal overhead volumetric spotlight beams (top-left & top-right, zero hard edges!)
    const makeSpotlightBeam = (x: number, tiltZ: number) => {
      const mat = new THREE.MeshBasicMaterial({
        map: this.textures.spotlightBeam,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(250, 440), mat);
      beam.position.set(x, 118, -285);
      beam.rotation.x = -0.68;
      beam.rotation.z = tiltZ;
      this.scene.add(beam);
    };
    makeSpotlightBeam(-315, -0.32);
    makeSpotlightBeam(315, 0.32);

    // =========================================================================
    // 2. 1:1 PLANAR RECTANGULAR-PLATE STEEL ARENA DECK
    // =========================================================================
    const deckBaseGeo = new THREE.CylinderGeometry(1, 1, 16, 96);
    deckBaseGeo.scale(ARENA_RX + 38, 1, ARENA_RY + 38);
    deckBaseGeo.translate(0, -8.2, 0);
    pushGeo(darkArmorBunkerGeos, deckBaseGeo, new THREE.Matrix4());

    const deckMat = new THREE.MeshStandardMaterial({
      map: this.textures.deckMap,
      bumpMap: this.textures.deckBump,
      bumpScale: 2.2,
      roughnessMap: this.textures.deckRoughness,
      metalness: 0.62,
      roughness: 0.52,
    });
    const deckSurface = new THREE.Mesh(
      createEllipticalDeckGeometry(ARENA_RX + 34, ARENA_RY + 34, 128),
      deckMat
    );
    deckSurface.position.y = 0;
    deckSurface.receiveShadow = true;
    this.scene.add(deckSurface);

    // Subtle recessed paddle track guide ring
    const guideCurve = createOvalCurve(
      ARENA_RX - PADDLE_INSET - PADDLE_THICKNESS * 0.5,
      ARENA_RY - PADDLE_INSET - PADDLE_THICKNESS * 0.5,
      0.5,
      96
    );
    const guideTube = new THREE.Mesh(
      new THREE.TubeGeometry(guideCurve, 120, 1.3, 6, true),
      new THREE.MeshBasicMaterial({
        color: '#22e6f2',
        transparent: true,
        opacity: 0.16,
      })
    );
    this.scene.add(guideTube);

    // =========================================================================
    // 3. MULTI-LAYERED SEGMENTED ARMORED OVAL CONTAINMENT WALL
    // =========================================================================
    const chassisCurve = createOvalCurve(ARENA_RX + 22, ARENA_RY + 22, 11, 96);
    const chassisGeo = new THREE.TubeGeometry(chassisCurve, 128, 22, 10, true);
    chassisGeo.scale(1, 0.72, 1);
    pushGeo(darkArmorRimGeos, chassisGeo, new THREE.Matrix4());

    // 44 Individual Beveled Brushed-Gunmetal Armor Plates encircling the track!
    const segCount = 44;
    const armorRx = ARENA_RX + 20;
    const armorRy = ARENA_RY + 20;
    for (let i = 0; i < segCount; i++) {
      const t = (i / segCount) * Math.PI * 2;
      const dt = (Math.PI * 2) / segCount;
      const x = Math.cos(t) * armorRx;
      const z = Math.sin(t) * armorRy;
      const dx = (Math.cos(t + dt * 0.5) - Math.cos(t - dt * 0.5)) * armorRx;
      const dz = (Math.sin(t + dt * 0.5) - Math.sin(t - dt * 0.5)) * armorRy;
      const chord = Math.hypot(dx, dz);
      const normalAngle = Math.atan2(
        armorRx * Math.sin(t),
        armorRy * Math.cos(t)
      );

      const segMat = new THREE.Matrix4()
        .makeRotationY(-normalAngle)
        .setPosition(x, 15.5, z);

      pushGeo(
        gunmetalRimGeos,
        new THREE.BoxGeometry(27, 17, chord * 0.87),
        segMat
      );

      // Leave clean recessed saddle at top-center (z < -310, |x| < 140) where the Rim TURA Plaque mounts!
      const isUnderRimSign = z < -310 && Math.abs(x) < 140;
      if (!isUnderRimSign) {
        const capMat4 = new THREE.Matrix4()
          .makeTranslation(-1.5, 10, 0)
          .premultiply(segMat);
        pushGeo(
          steelWallGeos,
          new THREE.BoxGeometry(17, 4.5, chord * 0.82),
          capMat4
        );
      }

      if (i % 4 === 2 && !isUnderRimSign) {
        const ledMat4 = new THREE.Matrix4()
          .makeTranslation(12.5, 8.8, 0)
          .premultiply(segMat);
        pushGeo(amberLedGeos, new THREE.BoxGeometry(3.2, 2.6, 8), ledMat4);
      }
    }

    // Inner Glowing Electric-Teal Containment Rail
    this.innerRailMat = new THREE.MeshStandardMaterial({
      color: '#12d8ea',
      emissive: '#0ecfe0',
      emissiveIntensity: 1.32,
      metalness: 0.2,
      roughness: 0.2,
    });
    const innerRailCurve = createOvalCurve(ARENA_RX + 1.5, ARENA_RY + 1.5, 14.5, 96);
    const innerRail = new THREE.Mesh(
      new THREE.TubeGeometry(innerRailCurve, 128, 3.3, 8, true),
      this.innerRailMat
    );
    this.scene.add(innerRail);

    // Outer Glowing Fiery Amber-Orange Containment Rail
    this.outerRailMat = new THREE.MeshStandardMaterial({
      color: '#ff881c',
      emissive: '#ff740c',
      emissiveIntensity: 1.38,
      metalness: 0.2,
      roughness: 0.2,
    });
    const outerRailCurve = createOvalCurve(ARENA_RX + 35, ARENA_RY + 35, 21.5, 96);
    const outerRail = new THREE.Mesh(
      new THREE.TubeGeometry(outerRailCurve, 128, 3.1, 8, true),
      this.outerRailMat
    );
    this.scene.add(outerRail);

    // Recessed Outer Hazard-Stripe Industrial Apron + Dark Steel Outer Framing Curb
    const hazardCurve = createOvalCurve(ARENA_RX + 48, ARENA_RY + 48, 8.5, 96);
    const hazardRing = new THREE.Mesh(
      new THREE.TubeGeometry(hazardCurve, 128, 10.5, 8, true),
      new THREE.MeshStandardMaterial({
        map: this.textures.hazardMap,
        metalness: 0.42,
        roughness: 0.6,
      })
    );
    hazardRing.scale.set(1, 0.38, 1);
    hazardRing.receiveShadow = true;
    this.scene.add(hazardRing);

    const outerCurbCurve = createOvalCurve(ARENA_RX + 58, ARENA_RY + 58, 8, 96);
    const outerCurbGeo = new THREE.TubeGeometry(outerCurbCurve, 128, 5.5, 8, true);
    outerCurbGeo.scale(1, 0.95, 1);
    pushGeo(darkArmorBunkerGeos, outerCurbGeo, new THREE.Matrix4());

    // Second Tactical "TURA" Plaque with Cyan Circuit Wings mounted cleanly on top-center rim!
    pushPlaced(
      darkArmorRimGeos,
      new THREE.BoxGeometry(244, 42, 8),
      0,
      27.5,
      -(ARENA_RY + 19),
      -0.84,
      0,
      0
    );

    const rimSignFace = new THREE.Mesh(
      new THREE.BoxGeometry(236, 38, 3),
      new THREE.MeshStandardMaterial({
        map: this.textures.rimSignMap,
        emissiveMap: this.textures.rimSignEmissive,
        emissive: '#ffffff',
        emissiveIntensity: 0.95,
        metalness: 0.68,
        roughness: 0.3,
      })
    );
    rimSignFace.position.set(0, 30.8, -(ARENA_RY + 16));
    rimSignFace.rotation.x = -0.84;
    this.scene.add(rimSignFace);

    // 10 Symmetrical Heavy Twin-Ribbed Steel Arch Clamps straddling the entire containment rim
    const clampAngles = [
      -Math.PI / 2 - 0.33, // Top-left framing TURA rim plaque
      -Math.PI / 2 + 0.33, // Top-right framing TURA rim plaque
      -Math.PI / 2 - 0.95, // Upper-left curve
      -Math.PI / 2 + 0.95, // Upper-right curve
      Math.PI,             // Mid-left (9 o'clock catwalk anchor)
      0,                   // Mid-right (3 o'clock catwalk anchor)
      Math.PI / 2 + 0.95,  // Lower-left curve
      Math.PI / 2 - 0.95,  // Lower-right curve
      Math.PI / 2 + 0.33,  // Bottom-left framing front paddle zone
      Math.PI / 2 - 0.33,  // Bottom-right framing front paddle zone
    ];

    for (let i = 0; i < clampAngles.length; i++) {
      const t = clampAngles[i];
      const cx = Math.cos(t) * (ARENA_RX + 28);
      const cz = Math.sin(t) * (ARENA_RY + 28);
      const normalAngle = Math.atan2(
        (ARENA_RX + 28) * Math.sin(t),
        (ARENA_RY + 28) * Math.cos(t)
      );

      const clampMat = new THREE.Matrix4()
        .makeRotationY(-normalAngle)
        .setPosition(cx, 15, cz);

      const addClampPart = (
        bucket: THREE.BufferGeometry[],
        geo: THREE.BufferGeometry,
        lx: number,
        ly: number,
        lz: number
      ) => {
        const m = new THREE.Matrix4()
          .makeTranslation(lx, ly, lz)
          .premultiply(clampMat);
        pushGeo(bucket, geo, m);
      };

      addClampPart(darkArmorRimGeos, new THREE.BoxGeometry(62, 24, 34), 0, 0, 0);
      for (const rz of [-11.5, 11.5]) {
        addClampPart(gunmetalRimGeos, new THREE.BoxGeometry(58, 30, 8.5), -1, 2.5, rz);
      }
      addClampPart(steelWallGeos, new THREE.BoxGeometry(20, 34, 38), 28, -9, 0);
      addClampPart(
        i % 3 === 0 ? cyanLedGeos : amberLedGeos,
        new THREE.BoxGeometry(5, 3, 12),
        -25,
        13.5,
        0
      );
      addClampPart(amberLedGeos, new THREE.BoxGeometry(5, 3.5, 14), 22, 13.5, 0);
    }

    // Flush all static geometry buckets into 8 single-call batched meshes!
    flushBucket(steelWallGeos, steelWallMat, false, false);
    flushBucket(darkArmorBunkerGeos, darkArmorMat, false, false);
    flushBucket(gunmetalBunkerGeos, gunmetalMat, false, false);
    flushBucket(pipeGeos, pipeMat, false, false);
    flushBucket(darkArmorRimGeos, darkArmorMat, true, true);
    flushBucket(gunmetalRimGeos, gunmetalMat, true, true);
    flushBucket(amberLedGeos, amberSlitMat, false, false);
    flushBucket(cyanLedGeos, cyanLedMat, false, false);

    // 4. Energy Shield barrier wall (visible when Shield power-up is active)
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shieldGeo = new THREE.CylinderGeometry(1, 1, 38, 96, 1, true);
    this.shieldMesh = new THREE.Mesh(shieldGeo, this.shieldMat);
    this.shieldMesh.scale.set(ARENA_RX - 2, 1, ARENA_RY - 2);
    this.shieldMesh.position.y = 19;
    this.shieldMesh.visible = false;
    this.scene.add(this.shieldMesh);

    // 5. Atmospheric industrial bunker steam/mist drifting over corners & side pipes
    const mistAngles = [
      -2.75, -2.35, -0.78, -0.38, 0.05, 0.45, 0.85, 2.28, 2.68, 3.1, -1.9, 1.9,
      -0.15, 3.25,
    ];
    for (let i = 0; i < mistAngles.length; i++) {
      const ang = mistAngles[i];
      const distX = ARENA_RX + 78 + (i % 3) * 32;
      const distZ = ARENA_RY + 62 + (i % 2) * 26;
      const mat = new THREE.SpriteMaterial({
        map: this.textures.mistSprite,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const bx = Math.cos(ang) * distX;
      const bz = Math.sin(ang) * distZ;
      sp.position.set(bx, 22 + (i % 3) * 8, bz);
      const sz = 240 + (i % 4) * 42;
      sp.scale.set(sz, sz, 1);
      this.scene.add(sp);
      this.mistSprites.push({
        sprite: sp,
        baseX: bx,
        baseZ: bz,
        phase: i * 1.1,
        speed: 0.24 + (i % 4) * 0.07,
      });
    }
  }

  private createPaddleVisual(isTwin: boolean): PaddleVisual {
    const group = new THREE.Group();

    const bodyGeo = createCurvedStripGeometry(PADDLE_SEGS);
    const railGeo = createCurvedStripGeometry(PADDLE_SEGS);

    // Chunky brushed gunmetal-bronze hover-pod carapace
    const bodyMat = new THREE.MeshStandardMaterial({
      color: isTwin ? '#203c60' : '#3d4756',
      emissive: isTwin ? '#0ea5e9' : '#1b222c',
      emissiveIntensity: isTwin ? 0.55 : 0.16,
      metalness: 0.88,
      roughness: 0.28,
      transparent: isTwin,
      opacity: isTwin ? 0.84 : 1,
    });

    // Crisp electric-cyan bumper energy edge (below bloom threshold so it never washes out)
    const railMat = new THREE.MeshStandardMaterial({
      color: isTwin ? '#38bdf8' : '#1ad4e6',
      emissive: isTwin ? '#38bdf8' : '#14c8da',
      emissiveIntensity: 0.92,
      metalness: 0.25,
      roughness: 0.2,
    });

    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    const railMesh = new THREE.Mesh(railGeo, railMat);
    group.add(railMesh);

    // 4 Articulated dark armor saddle ribs across the curved pod hull
    const ribMat = new THREE.MeshStandardMaterial({
      color: '#1b222d',
      metalness: 0.9,
      roughness: 0.32,
    });
    const ribs: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(this.boxGeo, ribMat);
      rib.scale.set(7.5, 20, 22);
      rib.castShadow = true;
      group.add(rib);
      ribs.push(rib);
    }

    // Central armored turret bezel + glowing cyan reactor eye (matching reference paddle!)
    const centerBezel = new THREE.Mesh(
      this.cylGeo,
      new THREE.MeshStandardMaterial({
        color: '#252e3b',
        metalness: 0.9,
        roughness: 0.28,
      })
    );
    centerBezel.scale.set(13, 6, 13);
    centerBezel.castShadow = true;
    group.add(centerBezel);

    const centerCore = new THREE.Mesh(
      this.cylGeo,
      new THREE.MeshStandardMaterial({
        color: '#22e6f2',
        emissive: '#18d4e6',
        emissiveIntensity: 0.95,
        metalness: 0.25,
        roughness: 0.2,
      })
    );
    centerCore.scale.set(8, 7.2, 8);
    group.add(centerCore);

    // Sculpted dark gunmetal-bronze end-shoulders (subtle warm metallic rim, not glowing orange discs!)
    const capMat = new THREE.MeshStandardMaterial({
      color: '#3c4554',
      emissive: '#d97218',
      emissiveIntensity: 0.14,
      metalness: 0.86,
      roughness: 0.3,
    });
    const leftCap = new THREE.Mesh(this.cylGeo, capMat);
    leftCap.scale.set(9.5, 19, 9.5);
    leftCap.castShadow = true;
    const rightCap = new THREE.Mesh(this.cylGeo, capMat);
    rightCap.scale.set(9.5, 19, 9.5);
    rightCap.castShadow = true;
    group.add(leftCap, rightCap);

    // Twin physical rear thruster nozzles sticking out the back of the pod
    const nozzleMat = new THREE.MeshStandardMaterial({
      color: '#1b222d',
      emissive: '#14c8e6',
      emissiveIntensity: 0.65,
      metalness: 0.9,
      roughness: 0.28,
    });
    const leftNozzle = new THREE.Mesh(this.cylGeo, nozzleMat);
    leftNozzle.scale.set(6.5, 12, 6.5);
    const rightNozzle = new THREE.Mesh(this.cylGeo, nozzleMat);
    rightNozzle.scale.set(6.5, 12, 6.5);
    group.add(leftNozzle, rightNozzle);

    // Dual cyan-blue plasma thruster exhaust plumes (clearly visible behind hover-pod!)
    const thrusterOuterMat = new THREE.SpriteMaterial({
      map: this.textures.glowSprite,
      color: '#1ad8f2',
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const thrusterCoreMat = new THREE.SpriteMaterial({
      map: this.textures.glowSprite,
      color: '#f0fcff',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const leftThruster = new THREE.Sprite(thrusterOuterMat);
    const rightThruster = new THREE.Sprite(thrusterOuterMat.clone());
    const leftThrusterCore = new THREE.Sprite(thrusterCoreMat);
    const rightThrusterCore = new THREE.Sprite(thrusterCoreMat.clone());
    group.add(leftThruster, rightThruster, leftThrusterCore, rightThrusterCore);

    // Twin laser emitter barrels
    const laserMat = new THREE.MeshStandardMaterial({
      color: '#f43f5e',
      emissive: '#f43f5e',
      emissiveIntensity: 1.9,
      metalness: 0.6,
      roughness: 0.2,
    });
    const leftLaser = new THREE.Mesh(this.boxGeo, laserMat);
    leftLaser.scale.set(5.5, 6.5, 18);
    leftLaser.visible = false;
    const rightLaser = new THREE.Mesh(this.boxGeo, laserMat);
    rightLaser.scale.set(5.5, 6.5, 18);
    rightLaser.visible = false;
    group.add(leftLaser, rightLaser);

    this.scene.add(group);
    return {
      group,
      bodyGeo,
      railGeo,
      bodyMat,
      railMat,
      centerBezel,
      centerCore,
      ribs,
      leftCap,
      rightCap,
      leftNozzle,
      rightNozzle,
      leftThruster,
      rightThruster,
      leftThrusterCore,
      rightThrusterCore,
      leftLaser,
      rightLaser,
    };
  }

  private buildAimGuide(): void {
    this.aimGeo = new THREE.BufferGeometry();
    const pts = new Float32Array(2 * 3);
    this.aimGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const mat = new THREE.LineDashedMaterial({
      color: '#ff9f2e',
      dashSize: 10,
      gapSize: 7,
      transparent: true,
      opacity: 0.8,
    });
    this.aimLine = new THREE.Line(this.aimGeo, mat);
    this.aimLine.visible = false;
    this.scene.add(this.aimLine);
  }

  private buildEffectPools(): void {
    // 1. Velocity-stretched HDR welding sparks
    const sparkMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      toneMapped: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(this.boxGeo, sparkMat, MAX_SPARKS);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.count = 0;
    this.scene.add(this.sparkMesh);

    // 2. Tumbling 3D shaded gunmetal & glowing armor debris shards
    const shardMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      metalness: 0.84,
      roughness: 0.32,
    });
    this.shardMesh = new THREE.InstancedMesh(this.boxGeo, shardMat, MAX_SHARDS);
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardMesh.castShadow = true;
    this.shardMesh.count = 0;
    this.scene.add(this.shardMesh);

    // 3. Incandescent impact starburst flashes
    for (let i = 0; i < MAX_FLASHES; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.textures.flashSprite,
          color: '#ffd080',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      );
      sp.visible = false;
      this.scene.add(sp);
      this.flashSprites.push(sp);
    }

    // 4. Rising industrial smoke puffs
    for (let i = 0; i < MAX_SMOKES; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.textures.smokeSprite,
          color: '#94a3b8',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      sp.visible = false;
      this.scene.add(sp);
      this.smokeSprites.push(sp);
    }

    // 5. Pooled HDR 3D laser bolts
    for (let i = 0; i < MAX_LASERS; i++) {
      const m = new THREE.Mesh(
        this.boxGeo,
        new THREE.MeshBasicMaterial({ color: '#ff4d6d', toneMapped: false })
      );
      m.visible = false;
      this.scene.add(m);
      this.laserMeshes.push(m);
    }

    // 6. Pooled expanding 3D shockwave rings on deck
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
          toneMapped: false,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      this.scene.add(m);
      this.shockwaveMeshes.push(m);
    }

    // 7. Pooled glowing rim impact ripple arcs
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(17 * 3), 3)
      );
      const mat = new THREE.LineBasicMaterial({
        color: '#22e6f2',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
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
      const mag = engine.shakeIntensity * (engine.shakeTimer / 0.3) * 1.45;
      shakeX = (Math.random() - 0.5) * mag;
      shakeZ = (Math.random() - 0.5) * mag;
    }
    this.updateCameraPose(shakeX, shakeZ);

    // 2. Animate perimeter steam mist & containment rails
    for (const m of this.mistSprites) {
      m.sprite.position.x =
        m.baseX + Math.sin(engine.globalTime * m.speed + m.phase) * 26;
      m.sprite.position.z =
        m.baseZ + Math.cos(engine.globalTime * m.speed * 0.8 + m.phase) * 18;
    }

    if (engine.shieldAlpha > 0.02) {
      this.shieldMesh.visible = true;
      this.shieldMat.opacity =
        engine.shieldAlpha * (0.2 + 0.08 * Math.sin(engine.globalTime * 10));
      this.innerRailMat.color.set('#facc15');
      this.innerRailMat.emissive.set('#fbbf24');
      this.innerRailMat.emissiveIntensity = 1.8;
    } else {
      this.shieldMesh.visible = false;
      this.innerRailMat.color.set('#12d8ea');
      this.innerRailMat.emissive.set('#0ecfe0');
      this.innerRailMat.emissiveIntensity =
        1.24 + 0.14 * Math.sin(engine.globalTime * 3);
    }
    this.outerRailMat.emissiveIntensity =
      1.32 + 0.16 * Math.sin(engine.globalTime * 2.2 + 1);

    // 3. Rebuild static level structures when level changes
    const levelSig = `${engine.currentLevelDef.id}-${engine.walls.length}-${engine.bumpers.length}-${engine.vortices.length}`;
    if (levelSig !== this.lastLevelSignature) {
      this.rebuildLevelStatics(engine);
      this.lastLevelSignature = levelSig;
    }
    this.updateLevelStatics(engine);

    // 4. Sync all dynamic entities & upgraded particle systems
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
      const twinS = engine.track.wrapS(
        engine.paddleS + engine.track.perimeter * 0.5
      );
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

    if (this.explosionLight.intensity > 600) {
      this.explosionLight.intensity *= 0.82;
    } else {
      this.explosionLight.intensity = 0;
    }

    this.composer.render();
  }

  private updateCameraPose(shakeX: number, shakeZ: number): void {
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanV = Math.tan(fovRad * 0.5);
    const tanH = tanV * this.camera.aspect;

    const padX = this.cssWidth < 760 ? 655 : 682;
    const padZ = this.cssHeight < 500 ? 418 : 438;
    const distH = padZ / tanV;
    const distW = padX / tanH;
    const dist = Math.max(distH, distW);

    const tilt = this.currentCamTilt;
    const camZ = dist * (0.015 + tilt * 0.375);
    const camY = dist * (1.0 - tilt * 0.075);
    const lookZ = tilt * 4;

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

    // Sculpted Armored Bunker Deflector Pylons (matching angled cyan/amber barriers in reference image!)
    for (let wi = 0; wi < engine.walls.length; wi++) {
      const wall = engine.walls[wi];
      const group = new THREE.Group();
      group.position.set(wall.x, 0, wall.y);
      group.rotation.y = -wall.angle;

      const armorMat = new THREE.MeshStandardMaterial({
        color: '#343e4e',
        metalness: 0.88,
        roughness: 0.3,
      });
      const darkBaseMat = new THREE.MeshStandardMaterial({
        color: '#181f2a',
        metalness: 0.9,
        roughness: 0.38,
      });

      // Lower dark plinth
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(wall.w, 8, wall.h + 3),
        darkBaseMat
      );
      plinth.position.y = 4;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      group.add(plinth);

      // Upper beveled steel beam
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(8, wall.w - 8), 16, wall.h),
        armorMat
      );
      body.position.y = 15;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      // Glowing recessed lower flank energy channels (top stays crisp brushed gunmetal steel!)
      const accent = wi % 2 === 0 ? '#22e6f2' : '#ff9626';
      const stripMat = new THREE.MeshStandardMaterial({
        color: accent,
        emissive: accent,
        emissiveIntensity: 1.25,
        metalness: 0.2,
        roughness: 0.2,
      });

      const sideGlow = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(6, wall.w - 16), 4.0, wall.h + 1.8),
        stripMat
      );
      sideGlow.position.y = 8.5;
      group.add(sideGlow);

      const topRidge = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(6, wall.w - 18), 3.0, Math.max(4, wall.h * 0.48)),
        darkBaseMat
      );
      topRidge.position.y = 23.8;
      group.add(topRidge);

      // Rounded cylindrical end-turrets with bolt caps
      const postRadius = Math.max(7, wall.h * 0.62);
      const postGeo = new THREE.CylinderGeometry(
        postRadius * 0.92,
        postRadius,
        24,
        14
      );
      const bL = new THREE.Mesh(postGeo, armorMat);
      bL.position.set(-wall.w * 0.5 + 3, 12, 0);
      bL.castShadow = true;
      const bR = new THREE.Mesh(postGeo, armorMat);
      bR.position.set(wall.w * 0.5 - 3, 12, 0);
      bR.castShadow = true;
      group.add(bL, bR);

      this.scene.add(group);
      this.wallMeshes.push({ group, stripMat });
    }

    // Industrial 3D pinball bumpers
    for (const bumper of engine.bumpers) {
      const group = new THREE.Group();
      group.position.set(bumper.x, 0, bumper.y);

      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(
          bumper.radius * 1.05,
          bumper.radius * 1.15,
          14,
          24
        ),
        new THREE.MeshStandardMaterial({
          color: '#1e2531',
          metalness: 0.9,
          roughness: 0.3,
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
        metalness: 0.25,
        roughness: 0.15,
      });
      const coil = new THREE.Mesh(
        new THREE.TorusGeometry(bumper.radius * 0.72, 4.2, 10, 28),
        ringMat
      );
      coil.rotation.x = Math.PI / 2;
      coil.position.y = 16.5;
      group.add(coil);

      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(
          bumper.radius * 0.52,
          bumper.radius * 0.65,
          22,
          20
        ),
        new THREE.MeshStandardMaterial({
          color: '#424e61',
          metalness: 0.9,
          roughness: 0.24,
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
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(v.x, 1.5, v.y);
      this.scene.add(mesh);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(v.influenceRadius * 0.94, v.influenceRadius, 48),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(v.x, 1.2, v.y);
      this.scene.add(ring);

      this.vortexMeshes.push({ mesh, ring });
    }
  }

  private updateLevelStatics(engine: GameEngine): void {
    for (let i = 0; i < engine.walls.length && i < this.wallMeshes.length; i++) {
      const w = engine.walls[i];
      const wm = this.wallMeshes[i];
      wm.stripMat.emissiveIntensity = 1.4 + w.hitFlash * 2.0;
    }

    for (let i = 0; i < engine.bumpers.length && i < this.bumperMeshes.length; i++) {
      const b = engine.bumpers[i];
      const bm = this.bumperMeshes[i];
      const s = 1 + b.hitFlash * 0.24;
      bm.group.scale.set(s, 1 + b.hitFlash * 0.3, s);
      bm.ringMat.emissiveIntensity = 1.7 + b.hitFlash * 2.6;
    }

    for (let i = 0; i < engine.vortices.length && i < this.vortexMeshes.length; i++) {
      const v = engine.vortices[i];
      const vm = this.vortexMeshes[i];
      vm.mesh.rotation.z = -v.phase;
    }
  }

  private createBrickVisual(brick: Brick): BrickVisual {
    const group = new THREE.Group();
    const height = brick.kind === 'boss' ? 34 : brick.kind === 'nova' ? 29 : 23;
    const defaultVariant = this.textures.brickEmissiveVariants[0];

    // --- NOVA PLASMA CANISTER (Dark gunmetal rib-cage + glowing molten core windows) ---
    if (brick.kind === 'nova') {
      const radius = Math.min(brick.w, brick.h) * 0.52;
      const bodyMat = new THREE.MeshStandardMaterial({
        map: this.textures.novaMap,
        emissiveMap: this.textures.novaEmissive,
        emissive: '#ffffff',
        emissiveIntensity: 1.3,
        metalness: 0.72,
        roughness: 0.32,
      });
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.96, radius * 1.02, height, 20),
        bodyMat
      );
      cyl.position.y = height * 0.5;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      group.add(cyl);

      // Heavy dark steel top & bottom retaining rims
      const capRimMat = new THREE.MeshStandardMaterial({
        color: '#252e3b',
        metalness: 0.88,
        roughness: 0.3,
      });
      const topRim = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 4, 20),
        capRimMat
      );
      topRim.position.y = height - 1.5;
      topRim.castShadow = true;
      group.add(topRim);

      const botRim = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.06, radius * 1.06, 4.5, 20),
        capRimMat
      );
      botRim.position.y = 2.2;
      group.add(botRim);

      // Recessed glowing orange plasma ring on top cap
      const coreMat = new THREE.MeshStandardMaterial({
        color: '#ffb84d',
        emissive: '#ff7300',
        emissiveIntensity: 1.45,
        metalness: 0.3,
        roughness: 0.2,
      });
      const topCoreRing = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.56, 2.2, 8, 20),
        coreMat
      );
      topCoreRing.rotation.x = Math.PI / 2;
      topCoreRing.position.y = height + 0.8;
      group.add(topCoreRing);

      this.scene.add(group);
      return {
        group,
        topMat: bodyMat,
        coreMat,
        variantTex: defaultVariant,
        lastHp: brick.hp,
        lastDamaged: false,
      };
    }

    // --- BOSS REACTOR CORE ---
    if (brick.kind === 'boss') {
      const topMat = new THREE.MeshStandardMaterial({
        map: this.textures.brickAlbedo,
        emissiveMap: this.textures.brickEmissiveVariants[1],
        emissive: '#ff3b5c',
        emissiveIntensity: 1.9,
        metalness: 0.88,
        roughness: 0.26,
      });
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(brick.w, height, brick.h),
        topMat
      );
      base.position.y = height * 0.5;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const coreMat = new THREE.MeshStandardMaterial({
        color: '#ff4d6d',
        emissive: '#ff2a4b',
        emissiveIntensity: 2.2,
        metalness: 0.25,
        roughness: 0.15,
      });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(19, 20, 14), coreMat);
      dome.position.y = height;
      group.add(dome);

      const ringMesh = new THREE.Mesh(
        new THREE.TorusGeometry(28, 3.2, 8, 28),
        new THREE.MeshStandardMaterial({
          color: '#ff9f2e',
          emissive: '#ff8814',
          emissiveIntensity: 1.8,
          metalness: 0.65,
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
        topMat,
        coreMat,
        ringMesh,
        hpSprite,
        variantTex: this.textures.brickEmissiveVariants[1],
        lastHp: brick.hp,
        lastDamaged: false,
      };
    }

    // --- CHUNKY 3D INDUSTRIAL ARMORED CRATE (Dark beveled steel chassis + glowing circuit top + base LED) ---
    const isPrism = brick.kind === 'prism';
    const variantIdx =
      Math.abs(Math.round(brick.baseX * 0.09 + brick.baseY * 0.13) + brick.id) %
      this.textures.brickEmissiveVariants.length;
    const variantTex = this.textures.brickEmissiveVariants[variantIdx];

    // 1. Non-emissive dark gunmetal outer crate hull for crisp 3D silhouette & crate-to-crate separation
    const lowerHull = new THREE.Mesh(this.boxGeo, this.crateHullMat);
    lowerHull.scale.set(brick.w - 1, height * 0.78, brick.h - 1);
    lowerHull.position.y = height * 0.39;
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;
    group.add(lowerHull);

    // 2. Stepped top circuit armor plate with crisp glowing PCB / X-Core traces
    const topMat = new THREE.MeshStandardMaterial({
      map: this.textures.brickAlbedo,
      bumpMap: this.textures.brickBump,
      bumpScale: 2.0,
      emissiveMap: variantTex,
      emissive: new THREE.Color(brick.color),
      emissiveIntensity: isPrism ? 1.9 : 1.45,
      metalness: 0.84,
      roughness: 0.3,
    });
    const topPlate = new THREE.Mesh(this.boxGeo, topMat);
    topPlate.scale.set(brick.w * 0.91, height * 0.26, brick.h * 0.89);
    topPlate.position.y = height * 0.87;
    group.add(topPlate);

    // 3. Recessed glowing base indicator LED slot at front/back bottom edge
    const baseLedMat = new THREE.MeshStandardMaterial({
      color: brick.color,
      emissive: new THREE.Color(brick.color),
      emissiveIntensity: 1.35,
      metalness: 0.2,
      roughness: 0.2,
    });
    const baseLed = new THREE.Mesh(this.boxGeo, baseLedMat);
    baseLed.scale.set(brick.w * 0.44, 3.0, brick.h + 0.6);
    baseLed.position.y = 3.4;
    group.add(baseLed);

    let ringMesh: THREE.Mesh | undefined;
    if (isPrism) {
      const crystal = new THREE.Mesh(
        this.octGeo,
        new THREE.MeshStandardMaterial({
          color: '#e0f2fe',
          emissive: '#38f2e6',
          emissiveIntensity: 1.9,
          metalness: 0.2,
          roughness: 0.1,
        })
      );
      crystal.scale.set(8.5, 8.5, 8.5);
      crystal.position.y = height + 8.5;
      group.add(crystal);
      ringMesh = crystal;
    }

    this.scene.add(group);
    return {
      group,
      topMat,
      coreMat: baseLedMat,
      ringMesh,
      variantTex,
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

      const flash = brick.hitFlash;
      vis.group.position.y = flash * 3.8;

      const damaged = brick.hp < brick.maxHp;
      if (brick.kind === 'normal' && damaged !== vis.lastDamaged) {
        vis.topMat.emissiveMap = damaged
          ? this.textures.brickDamagedEmissive
          : vis.variantTex;
        vis.topMat.needsUpdate = true;
        vis.lastDamaged = damaged;
      }

      if (brick.kind === 'prism') {
        const hue = (((engine.globalTime * 0.22 + brick.pulsePhase * 0.1) % 1) + 1) % 1;
        this.tmpColor.setHSL(hue, 0.92, 0.56);
        vis.topMat.emissive.copy(this.tmpColor);
        vis.topMat.emissiveIntensity = 1.7 + flash * 2.0;
        if (vis.coreMat) vis.coreMat.emissive.copy(this.tmpColor);
        if (vis.ringMesh) {
          vis.ringMesh.rotation.y = engine.globalTime * 2.4 + brick.pulsePhase;
          vis.ringMesh.rotation.x = engine.globalTime * 1.4;
        }
      } else if (brick.kind === 'nova') {
        const pulse = 0.5 + 0.5 * Math.sin(brick.pulsePhase * 1.6);
        vis.topMat.emissiveIntensity = 1.15 + pulse * 0.5 + flash * 2.0;
        if (vis.coreMat) {
          vis.coreMat.emissiveIntensity = 1.25 + pulse * 0.65 + flash * 1.8;
        }
      } else if (brick.kind === 'boss') {
        const pulse = 0.5 + 0.5 * Math.sin(brick.pulsePhase * 1.4);
        vis.topMat.emissiveIntensity = 1.35 + pulse * 0.55 + flash * 2.2;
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
        if (flash > 0.25) {
          vis.topMat.emissive.set('#ffffff');
          vis.topMat.emissiveIntensity = 2.1;
        } else {
          vis.topMat.emissive.set(brick.color);
          vis.topMat.emissiveIntensity = 1.4 + (brick.hp > 1 ? 0.18 : 0);
          if (vis.coreMat) {
            vis.coreMat.emissive.set(brick.color);
          }
        }
      }
    }

    for (const [id, vis] of this.brickVisuals.entries()) {
      if (!aliveIds.has(id)) {
        this.explosionLight.position.set(
          vis.group.position.x,
          44,
          vis.group.position.z
        );
        this.explosionLight.intensity = 90000;
        this.scene.remove(vis.group);
        vis.topMat.dispose();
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

    const topY = 20.5;
    const botY = 2;
    const railTopY = 21.5;
    const railBotY = 6;

    for (let i = 0; i <= PADDLE_SEGS; i++) {
      const frac = i / PADDLE_SEGS;
      const offsetNorm = frac * 2 - 1;
      const s = centerS + offsetNorm * half;
      const edgeFactor = Math.max(0, Math.abs(offsetNorm) - 0.68) / 0.32;
      // Sculpted thicker center pod tapering cleanly into end-caps
      const podBulge = (1 - offsetNorm * offsetNorm) * 4.5;
      const innerInset =
        PADDLE_INSET + PADDLE_THICKNESS - edgeFactor * edgeFactor * 4.5;
      const outerInset = PADDLE_INSET - 5 - podBulge;

      const pIn = engine.track.sampleAtS(s, innerInset);
      const pOut = engine.track.sampleAtS(s, outerInset);
      const pRailOut = engine.track.sampleAtS(s, innerInset - 4.2);

      const baseIdx = i * 4;
      bodyPos.setXYZ(baseIdx + 0, pIn.x, topY, pIn.y);
      bodyPos.setXYZ(baseIdx + 1, pOut.x, topY - 2.5, pOut.y);
      bodyPos.setXYZ(baseIdx + 2, pOut.x, botY, pOut.y);
      bodyPos.setXYZ(baseIdx + 3, pIn.x, botY, pIn.y);

      railPos.setXYZ(
        baseIdx + 0,
        pIn.x + pIn.nx * 1.4,
        railTopY,
        pIn.y + pIn.ny * 1.4
      );
      railPos.setXYZ(baseIdx + 1, pRailOut.x, railTopY, pRailOut.y);
      railPos.setXYZ(baseIdx + 2, pRailOut.x, railBotY, pRailOut.y);
      railPos.setXYZ(
        baseIdx + 3,
        pIn.x + pIn.nx * 1.4,
        railBotY,
        pIn.y + pIn.ny * 1.4
      );

      if (i === 0 || i === PADDLE_SEGS) {
        const cap = i === 0 ? pv.leftCap : pv.rightCap;
        const mx = (pIn.x + pOut.x) * 0.5;
        const mz = (pIn.y + pOut.y) * 0.5;
        cap.position.set(mx, 11, mz);
      }
    }

    bodyPos.needsUpdate = true;
    railPos.needsUpdate = true;
    pv.bodyGeo.computeVertexNormals();
    pv.railGeo.computeVertexNormals();

    // Articulated dark armor ribs across the curved pod
    const ribFracs = [-0.6, -0.26, 0.26, 0.6];
    for (let r = 0; r < pv.ribs.length; r++) {
      const sample = engine.track.sampleAtS(
        centerS + ribFracs[r] * half,
        PADDLE_INSET + PADDLE_THICKNESS * 0.28
      );
      pv.ribs[r].position.set(sample.x, 12.2, sample.y);
      pv.ribs[r].rotation.y = Math.atan2(sample.nx, sample.ny);
    }

    // Central armored turret bezel + glowing cyan core sensor
    const centerSample = engine.track.sampleAtS(
      centerS,
      PADDLE_INSET + PADDLE_THICKNESS * 0.24
    );
    pv.centerBezel.position.set(centerSample.x, 19.5, centerSample.y);
    pv.centerCore.position.set(centerSample.x, 20.2, centerSample.y);

    // Rail & core color reactive to active bonus
    const railColor = isTwin
      ? '#38bdf8'
      : engine.effects.has('laser')
        ? '#f43f5e'
        : engine.effects.has('magnet')
          ? '#2dd4bf'
          : '#22e6f2';
    pv.railMat.color.set(hitFlash > 0.25 ? '#ffffff' : railColor);
    pv.railMat.emissive.set(hitFlash > 0.25 ? '#ffffff' : railColor);
    pv.railMat.emissiveIntensity = 0.92 + hitFlash * 1.2;

    // Twin physical rear thruster nozzles + cyan plasma exhaust plumes (elevated clear of inner rim!)
    const speedFactor = Math.min(1, Math.abs(engine.paddleVelocity) / 1450);
    const nLeft = engine.track.sampleAtS(centerS - half * 0.42, PADDLE_INSET - 6);
    const nRight = engine.track.sampleAtS(centerS + half * 0.42, PADDLE_INSET - 6);

    // Aim cylinder nozzles outward along (-nx, 0, -ny)
    this.tmpDir.set(-nLeft.nx, 0, -nLeft.ny).normalize();
    pv.leftNozzle.position.set(nLeft.x, 16.5, nLeft.y);
    pv.leftNozzle.quaternion.setFromUnitVectors(this.upVec, this.tmpDir);

    this.tmpDir.set(-nRight.nx, 0, -nRight.ny).normalize();
    pv.rightNozzle.position.set(nRight.x, 16.5, nRight.y);
    pv.rightNozzle.quaternion.setFromUnitVectors(this.upVec, this.tmpDir);

    const tLeft = engine.track.sampleAtS(centerS - half * 0.42, PADDLE_INSET - 13);
    const tRight = engine.track.sampleAtS(centerS + half * 0.42, PADDLE_INSET - 13);
    const flameSize = 24 + speedFactor * 22 + Math.sin(engine.globalTime * 32) * 2;
    const coreSize = flameSize * 0.48;
    const flameColor = speedFactor > 0.55 ? '#66e6ff' : '#1ee2f5';

    pv.leftThruster.position.set(tLeft.x, 18.5, tLeft.y);
    pv.rightThruster.position.set(tRight.x, 18.5, tRight.y);
    pv.leftThruster.scale.set(flameSize, flameSize, 1);
    pv.rightThruster.scale.set(flameSize, flameSize, 1);
    pv.leftThruster.material.color.set(flameColor);
    pv.rightThruster.material.color.set(flameColor);

    pv.leftThrusterCore.position.set(tLeft.x, 19.0, tLeft.y);
    pv.rightThrusterCore.position.set(tRight.x, 19.0, tRight.y);
    pv.leftThrusterCore.scale.set(coreSize, coreSize, 1);
    pv.rightThrusterCore.scale.set(coreSize, coreSize, 1);

    // Laser emitter barrels
    const hasLaser = engine.effects.has('laser');
    pv.leftLaser.visible = hasLaser;
    pv.rightLaser.visible = hasLaser;
    if (hasLaser) {
      const lSample = engine.track.sampleAtS(
        centerS - half * 0.84,
        PADDLE_INSET + PADDLE_THICKNESS + 3
      );
      const rSample = engine.track.sampleAtS(
        centerS + half * 0.84,
        PADDLE_INSET + PADDLE_THICKNESS + 3
      );
      pv.leftLaser.position.set(lSample.x, 15, lSample.y);
      pv.leftLaser.rotation.y = Math.atan2(lSample.nx, lSample.ny);
      pv.rightLaser.position.set(rSample.x, 15, rSample.y);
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
    // Dark brushed metallic sphere with glowing golden-amber molten energy seams
    // Keeps outer circular silhouette 100% crisp while looking molten & industrial!
    const coreMat = new THREE.MeshStandardMaterial({
      map: this.textures.ballMap,
      emissiveMap: this.textures.ballEmissive,
      color: '#d8e2ec',
      emissive: '#ff9824',
      emissiveIntensity: 0.72,
      metalness: 0.84,
      roughness: 0.24,
    });
    const coreMesh = new THREE.Mesh(this.sphereGeo, coreMat);
    coreMesh.castShadow = true;
    group.add(coreMesh);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.textures.glowSprite,
        color: '#ff9626',
        transparent: true,
        opacity: 0.13,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.scale.set(17, 17, 1);
    group.add(halo);
    this.scene.add(group);

    const trailMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < BALL_TRAIL_LEN; i++) {
      const m = new THREE.Mesh(
        this.sphereGeo,
        new THREE.MeshBasicMaterial({
          color: '#ff9626',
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

    return {
      group,
      coreMesh,
      coreMat,
      halo,
      trailMeshes,
      lastX: 0,
      lastZ: 0,
    };
  }

  private syncBalls(engine: GameEngine): void {
    const isFireball = engine.effects.has('fireball');
    const isPower = engine.effects.has('power');
    const ballColor = isFireball
      ? '#ff5814'
      : isPower
        ? '#f43f5e'
        : '#ff9824';

    const aliveIds = new Set<number>();

    for (let bi = 0; bi < engine.balls.length; bi++) {
      const ball = engine.balls[bi];
      aliveIds.add(ball.id);
      let vis = this.ballVisuals.get(ball.id);
      if (!vis) {
        vis = this.createBallVisual();
        vis.lastX = ball.x;
        vis.lastZ = ball.y;
        this.ballVisuals.set(ball.id, vis);
      }

      // Physical rolling rotation of the molten-seam sphere
      const dx = ball.x - vis.lastX;
      const dz = ball.y - vis.lastZ;
      vis.lastX = ball.x;
      vis.lastZ = ball.y;
      const r = Math.max(4, ball.radius);
      vis.coreMesh.rotation.x += dz / r;
      vis.coreMesh.rotation.z -= dx / r;

      vis.group.position.set(ball.x, 12.5, ball.y);
      vis.coreMesh.scale.setScalar(ball.radius * 1.05);
      vis.coreMat.color.set(isFireball ? '#ffd8a8' : '#d8e2ec');
      vis.coreMat.emissive.set(ballColor);
      vis.coreMat.emissiveIntensity = isFireball ? 1.05 : isPower ? 0.85 : 0.72;
      vis.halo.material.color.set(ballColor);
      vis.halo.material.opacity = isFireball ? 0.24 : 0.13;
      const haloSize = isFireball ? 24 : 17;
      vis.halo.scale.set(haloSize, haloSize, 1);

      if (bi === 0) {
        this.ballLight.position.set(ball.x, 30, ball.y);
        this.ballLight.color.set(ballColor);
        this.ballLight.intensity = isFireball ? 18000 : 9500;
      }

      const tLen = ball.trail.length;
      for (let i = 0; i < BALL_TRAIL_LEN; i++) {
        const tm = vis.trailMeshes[i];
        if (i < tLen) {
          const pt = ball.trail[tLen - 1 - i];
          const frac = 1 - i / BALL_TRAIL_LEN;
          tm.visible = true;
          tm.position.set(pt.x, 11.5, pt.y);
          tm.scale.setScalar(ball.radius * (0.12 + frac * 0.36));
          const mat = tm.material as THREE.MeshBasicMaterial;
          mat.color.set(ballColor);
          mat.opacity = frac * frac * (isFireball ? 0.32 : 0.2);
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
            color: '#18202c',
            emissive: meta.color,
            emissiveIntensity: 1.5,
            metalness: 0.78,
            roughness: 0.24,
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
        m.scale.set(3.5, 3.5, 24);
      } else {
        m.visible = false;
      }
    }
  }

  private syncParticles(engine: GameEngine): void {
    let sparkCount = 0;
    let shardCount = 0;
    let flashCount = 0;
    let smokeCount = 0;

    for (const p of engine.particles) {
      const lifeRatio = Math.max(0.01, p.life / p.maxLife);

      if (p.shape === 'flash') {
        if (flashCount < MAX_FLASHES) {
          const sp = this.flashSprites[flashCount++];
          sp.visible = true;
          sp.position.set(p.x, p.z, p.y);
          const sz = p.size * (0.65 + (1 - lifeRatio) * 0.9);
          sp.scale.set(sz, sz, 1);
          sp.material.color.set(p.color);
          sp.material.opacity = Math.pow(lifeRatio, 0.7);
          sp.material.rotation = p.rotation;
        }
        continue;
      }

      if (p.shape === 'smoke') {
        if (smokeCount < MAX_SMOKES) {
          const sp = this.smokeSprites[smokeCount++];
          sp.visible = true;
          sp.position.set(p.x, p.z, p.y);
          const grow = p.size * (0.7 + (1 - lifeRatio) * 1.45);
          sp.scale.set(grow, grow, 1);
          sp.material.color.set(p.color);
          sp.material.opacity = lifeRatio * 0.42;
          sp.material.rotation = p.rotation;
        }
        continue;
      }

      if (p.shape === 'shard') {
        if (shardCount < MAX_SHARDS) {
          this.dummyObj.position.set(p.x, p.z, p.y);
          this.dummyObj.rotation.set(
            p.rotation,
            p.rotation * 1.4,
            p.rotation * 0.75
          );
          const s = p.size * (0.55 + lifeRatio * 0.75);
          this.dummyObj.scale.set(s * 1.35, s * 0.45, s * 0.95);
          this.dummyObj.updateMatrix();
          this.shardMesh.setMatrixAt(shardCount, this.dummyObj.matrix);
          this.tmpColor.set(p.color);
          this.shardMesh.setColorAt(shardCount, this.tmpColor);
          shardCount++;
        }
        continue;
      }

      // Velocity-stretched glowing welding spark streaks!
      if (sparkCount < MAX_SPARKS) {
        this.dummyObj.position.set(p.x, p.z, p.y);
        const spd = Math.hypot(p.vx, p.vz, p.vy);
        if (spd > 5) {
          this.tmpDir.set(p.vx / spd, p.vz / spd, p.vy / spd);
          this.tmpQuat.setFromUnitVectors(this.upVec, this.tmpDir);
          this.dummyObj.quaternion.copy(this.tmpQuat);
        } else {
          this.dummyObj.quaternion.identity();
        }
        const streakLen =
          Math.max(5.5, Math.min(34, spd * 0.068)) * (0.45 + lifeRatio * 0.65);
        const thickness = p.size * (0.52 + lifeRatio * 0.52);
        this.dummyObj.scale.set(thickness, streakLen, thickness);
        this.dummyObj.updateMatrix();
        this.sparkMesh.setMatrixAt(sparkCount, this.dummyObj.matrix);

        this.tmpColor.set(p.color).multiplyScalar(1.3 + lifeRatio * 0.85);
        this.sparkMesh.setColorAt(sparkCount, this.tmpColor);
        sparkCount++;
      }
    }

    this.sparkMesh.count = sparkCount;
    if (sparkCount > 0) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) {
        this.sparkMesh.instanceColor.needsUpdate = true;
      }
    }

    this.shardMesh.count = shardCount;
    if (shardCount > 0) {
      this.shardMesh.instanceMatrix.needsUpdate = true;
      if (this.shardMesh.instanceColor) {
        this.shardMesh.instanceColor.needsUpdate = true;
      }
    }

    for (let i = flashCount; i < MAX_FLASHES; i++) {
      this.flashSprites[i].visible = false;
    }
    for (let i = smokeCount; i < MAX_SMOKES; i++) {
      this.smokeSprites[i].visible = false;
    }
  }

  private syncShockwavesAndRipples(engine: GameEngine): void {
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const m = this.shockwaveMeshes[i];
      if (i < engine.shockwaves.length) {
        const sw = engine.shockwaves[i];
        m.visible = true;
        m.position.set(sw.x, 3.5, sw.y);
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
      b.color ??
      (b.kind === 'nova'
        ? '#ff7a14'
        : b.kind === 'prism'
          ? '#38f2e6'
          : b.kind === 'boss'
            ? '#ff3d4d'
            : b.hp >= 4
              ? '#ff4d36'
              : b.hp === 3
                ? '#ff7b1c'
                : b.hp === 2
                  ? '#f5a623'
                  : '#24e6f5');
    const bw = b.w ?? 42;
    const bh = b.h ?? 24;
    ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
    ctx.restore();
  }

  ctx.restore();
}
