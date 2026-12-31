import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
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
  centerCore: THREE.Mesh;
  ribs: THREE.Mesh[];
  leftCap: THREE.Mesh;
  rightCap: THREE.Mesh;
  leftThruster: THREE.Sprite;
  rightThruster: THREE.Sprite;
  leftThrusterCore: THREE.Sprite;
  rightThrusterCore: THREE.Sprite;
  leftLaser: THREE.Mesh;
  rightLaser: THREE.Mesh;
}

const PADDLE_SEGS = 18;
const BALL_TRAIL_LEN = 12;
const MAX_SPARKS = 320;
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
  private readonly sphereGeo = new THREE.SphereGeometry(1, 20, 16);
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
    this.renderer.toneMappingExposure = 0.96;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#070a10');
    this.scene.fog = new THREE.FogExp2('#070a10', 0.00028);

    // Subtle dark industrial PBR environment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.34;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 20, 3200);
    this.textures = createIndustrialTextures();

    // Full-DPI EffectComposer (native screen resolution, no low-res upscaling)
    // paired with fast half-resolution UnrealBloomPass for smooth 60/120 FPS everywhere!
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(dpr);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(1, Math.floor(window.innerWidth * 0.5)),
        Math.max(1, Math.floor(window.innerHeight * 0.5))
      ),
      0.14, // subtle refined bloom so ball & paddle stay crisp
      0.18, // tight local glow halo
      1.32  // only brightest HDR sparks & energy rails bloom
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
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
    const hemi = new THREE.HemisphereLight('#6b8eb0', '#120f0c', 0.55);
    this.scene.add(hemi);

    // Overhead industrial key spotlight casting crisp shadows
    const keyLight = new THREE.DirectionalLight('#d4e6fa', 1.35);
    keyLight.position.set(-150, 780, -230);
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

    // Moody warm hazard-amber side bunker lights (subtle metallic gleam, no whiteout)
    const amberLeft = new THREE.PointLight('#ff8010', 48000, 780, 1.8);
    amberLeft.position.set(-580, 125, -20);
    this.scene.add(amberLeft);

    const amberRight = new THREE.PointLight('#ff8010', 48000, 780, 1.8);
    amberRight.position.set(580, 125, 20);
    this.scene.add(amberRight);

    // Subtle cool steel-teal fill lights near top & bottom rim
    const tealBack = new THREE.PointLight('#14d8e8', 32000, 720, 1.8);
    tealBack.position.set(0, 145, -355);
    this.scene.add(tealBack);

    const tealFront = new THREE.PointLight('#14d8e8', 24000, 680, 1.8);
    tealFront.position.set(0, 130, 345);
    this.scene.add(tealFront);

    // Dynamic molten-orange light following ball #0
    this.ballLight = new THREE.PointLight('#ff9626', 38000, 360, 1.75);
    this.ballLight.position.set(0, 34, 0);
    this.scene.add(this.ballLight);

    // Dynamic flash light for explosions
    this.explosionLight = new THREE.PointLight('#ff8010', 0, 440, 1.65);
    this.explosionLight.position.set(0, 48, 0);
    this.scene.add(this.explosionLight);
  }

  private buildIndustrialArena(): void {
    // 1. Deep dark bunker pit substructure
    const pitMat = new THREE.MeshStandardMaterial({
      color: '#0a0e14',
      metalness: 0.76,
      roughness: 0.62,
    });
    const pitFloor = new THREE.Mesh(new THREE.PlaneGeometry(2900, 2000), pitMat);
    pitFloor.rotation.x = -Math.PI / 2;
    pitFloor.position.y = -26;
    this.scene.add(pitFloor);

    // Heavy structural steel I-beams & conduit pipes surrounding the arena pit
    const beamMat = new THREE.MeshStandardMaterial({
      color: '#1b222d',
      metalness: 0.84,
      roughness: 0.42,
    });
    for (let i = -3; i <= 3; i++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(28, 18, 1500), beamMat);
      beam.position.set(i * 290, -15, 0);
      this.scene.add(beam);
    }
    for (let j = -2; j <= 2; j++) {
      const pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(11, 11, 2100, 12),
        beamMat
      );
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(0, -13, j * 255);
      this.scene.add(pipe);
    }

    // 2. Back Bunker Bulkhead Wall + Illuminated TURA Industrial Marquee Signboard!
    const bulkheadGroup = new THREE.Group();
    bulkheadGroup.position.set(0, 0, -ARENA_RY - 82);

    const wallBack = new THREE.Mesh(
      new THREE.BoxGeometry(740, 86, 36),
      new THREE.MeshStandardMaterial({
        color: '#151b24',
        metalness: 0.82,
        roughness: 0.45,
      })
    );
    wallBack.position.y = 32;
    bulkheadGroup.add(wallBack);

    // Heavy flanking vertical pipes along bulkhead
    for (const px of [-260, -230, -200, 200, 230, 260]) {
      const vPipe = new THREE.Mesh(
        new THREE.CylinderGeometry(9, 9, 94, 12),
        beamMat
      );
      vPipe.position.set(px, 34, 18);
      bulkheadGroup.add(vPipe);
    }

    // Backlit TURA industrial marquee plaque tilted slightly toward overhead camera
    const signPlaque = new THREE.Mesh(
      new THREE.BoxGeometry(245, 58, 10),
      new THREE.MeshStandardMaterial({
        map: this.textures.bunkerSignMap,
        emissiveMap: this.textures.bunkerSignEmissive,
        emissive: '#ffffff',
        emissiveIntensity: 0.92,
        metalness: 0.65,
        roughness: 0.35,
      })
    );
    signPlaque.position.set(0, 44, 24);
    signPlaque.rotation.x = -0.52;
    bulkheadGroup.add(signPlaque);
    this.scene.add(bulkheadGroup);

    // Two soft feathered overhead bunker spotlight glows (no hard cone edges!)
    const makeSoftShaft = (x: number, rotZ: number) => {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.textures.glowSprite,
          color: '#b8dcff',
          transparent: true,
          opacity: 0.14,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sp.position.set(x, 120, -355);
      sp.scale.set(220, 460, 1);
      sp.material.rotation = rotZ;
      this.scene.add(sp);
    };
    makeSoftShaft(-330, -0.35);
    makeSoftShaft(330, 0.35);

    // 3. Radial brushed gunmetal steel deck with recessed grates
    const deckMat = new THREE.MeshStandardMaterial({
      map: this.textures.deckMap,
      bumpMap: this.textures.deckBump,
      bumpScale: 2.6,
      roughnessMap: this.textures.deckRoughness,
      metalness: 0.56,
      roughness: 0.58,
    });
    const deckGeo = new THREE.CylinderGeometry(1, 1, 14, 96);
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.scale.set(ARENA_RX + 38, 1, ARENA_RY + 38);
    deckMesh.position.y = -7;
    deckMesh.receiveShadow = true;
    this.scene.add(deckMesh);

    // Recessed paddle guide channel ring
    const guideCurve = createOvalCurve(
      ARENA_RX - PADDLE_INSET - PADDLE_THICKNESS * 0.5,
      ARENA_RY - PADDLE_INSET - PADDLE_THICKNESS * 0.5,
      0.8,
      96
    );
    const guideTube = new THREE.Mesh(
      new THREE.TubeGeometry(guideCurve, 120, 1.6, 6, true),
      new THREE.MeshBasicMaterial({
        color: '#22e6f2',
        transparent: true,
        opacity: 0.22,
      })
    );
    this.scene.add(guideTube);

    // 4. Sculpted Multi-Layered Armored Oval Containment Wall
    const gunmetalMat = new THREE.MeshStandardMaterial({
      color: '#262e3a',
      metalness: 0.86,
      roughness: 0.36,
    });
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: '#151b24',
      metalness: 0.88,
      roughness: 0.44,
    });

    const outerWallCurve = createOvalCurve(ARENA_RX + 22, ARENA_RY + 22, 12, 96);
    const outerWall = new THREE.Mesh(
      new THREE.TubeGeometry(outerWallCurve, 128, 22, 12, true),
      gunmetalMat
    );
    outerWall.scale.set(1, 0.84, 1);
    outerWall.castShadow = true;
    outerWall.receiveShadow = true;
    this.scene.add(outerWall);

    // Outer hazard-stripe industrial collar ring
    const hazardCurve = createOvalCurve(ARENA_RX + 43, ARENA_RY + 43, 8, 96);
    const hazardRing = new THREE.Mesh(
      new THREE.TubeGeometry(hazardCurve, 128, 12, 8, true),
      new THREE.MeshStandardMaterial({
        map: this.textures.hazardMap,
        metalness: 0.35,
        roughness: 0.62,
      })
    );
    hazardRing.scale.set(1, 0.45, 1);
    hazardRing.receiveShadow = true;
    this.scene.add(hazardRing);

    // Glowing Electric-Teal inner containment rail (rich saturated cyan!)
    this.innerRailMat = new THREE.MeshStandardMaterial({
      color: '#0ecfe0',
      emissive: '#0ecfe0',
      emissiveIntensity: 1.35,
      metalness: 0.2,
      roughness: 0.2,
    });
    const innerRailCurve = createOvalCurve(ARENA_RX + 1, ARENA_RY + 1, 15, 96);
    const innerRail = new THREE.Mesh(
      new THREE.TubeGeometry(innerRailCurve, 128, 3.4, 8, true),
      this.innerRailMat
    );
    this.scene.add(innerRail);

    // Glowing Fiery Hazard-Amber outer energy rail atop armored rim (deep amber-orange!)
    this.outerRailMat = new THREE.MeshStandardMaterial({
      color: '#ff8014',
      emissive: '#ff7008',
      emissiveIntensity: 1.4,
      metalness: 0.2,
      roughness: 0.2,
    });
    const outerRailCurve = createOvalCurve(ARENA_RX + 22, ARENA_RY + 22, 28, 96);
    const outerRail = new THREE.Mesh(
      new THREE.TubeGeometry(outerRailCurve, 128, 3.2, 8, true),
      this.outerRailMat
    );
    this.scene.add(outerRail);

    // 10 chunky riveted steel structural clamps straddling the oval containment rim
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
      clampGroup.position.set(cx, 17, cz);
      clampGroup.rotation.y = -normalAngle;

      const clampBody = new THREE.Mesh(
        new THREE.BoxGeometry(50, 28, 30),
        darkArmorMat
      );
      clampBody.castShadow = true;
      clampBody.receiveShadow = true;
      clampGroup.add(clampBody);

      const clampCap = new THREE.Mesh(
        new THREE.BoxGeometry(36, 7, 18),
        gunmetalMat
      );
      clampCap.position.y = 16;
      clampGroup.add(clampCap);

      const led = new THREE.Mesh(
        new THREE.BoxGeometry(6, 3.5, 11),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? '#ff9f2e' : '#22e6f2',
          toneMapped: false,
        })
      );
      led.position.set(-16, 16, 0);
      clampGroup.add(led);

      this.scene.add(clampGroup);
    }

    // 5. Energy Shield barrier wall (visible when Shield power-up is active)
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

    // 6. Atmospheric industrial bunker steam/mist around perimeter
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const distX = ARENA_RX + 115 + Math.random() * 65;
      const distZ = ARENA_RY + 82 + Math.random() * 48;
      const mat = new THREE.SpriteMaterial({
        map: this.textures.mistSprite,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const bx = Math.cos(ang) * distX;
      const bz = Math.sin(ang) * distZ;
      sp.position.set(bx, 18 + Math.random() * 24, bz);
      const sz = 230 + Math.random() * 145;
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
      color: isTwin ? '#1e3a5f' : '#353f4f',
      emissive: isTwin ? '#0ea5e9' : '#18202c',
      emissiveIntensity: isTwin ? 0.65 : 0.2,
      metalness: 0.88,
      roughness: 0.28,
      transparent: isTwin,
      opacity: isTwin ? 0.82 : 1,
    });

    const railMat = new THREE.MeshStandardMaterial({
      color: isTwin ? '#38bdf8' : '#18d4e4',
      emissive: isTwin ? '#38bdf8' : '#18d4e4',
      emissiveIntensity: 1.0,
      metalness: 0.25,
      roughness: 0.2,
    });

    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    const railMesh = new THREE.Mesh(railGeo, railMat);
    group.add(railMesh);

    // Armored mechanical ribs & central glowing sensor core (Cyberpunk 2 robotic paddle!)
    const ribMat = new THREE.MeshStandardMaterial({
      color: '#1b222d',
      metalness: 0.9,
      roughness: 0.32,
    });
    const ribs: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(this.boxGeo, ribMat);
      rib.scale.set(6, 17, 17);
      rib.castShadow = true;
      group.add(rib);
      ribs.push(rib);
    }

    const centerCore = new THREE.Mesh(
      this.cylGeo,
      new THREE.MeshStandardMaterial({
        color: '#18d4e4',
        emissive: '#18d4e4',
        emissiveIntensity: 0.95,
        metalness: 0.3,
        roughness: 0.2,
      })
    );
    centerCore.scale.set(7.5, 4, 7.5);
    group.add(centerCore);

    // Armored amber end-cap pods (metallic silhouette, crisp subtle glow)
    const capMat = new THREE.MeshStandardMaterial({
      color: '#d97b1e',
      emissive: '#ff7a10',
      emissiveIntensity: 0.52,
      metalness: 0.78,
      roughness: 0.28,
    });
    const leftCap = new THREE.Mesh(this.cylGeo, capMat);
    leftCap.scale.set(9, 19, 9);
    leftCap.castShadow = true;
    const rightCap = new THREE.Mesh(this.cylGeo, capMat);
    rightCap.scale.set(9, 19, 9);
    rightCap.castShadow = true;
    group.add(leftCap, rightCap);

    // Dual plasma thruster plumes (tone-mapped so they glow cleanly without blinding glare)
    const thrusterOuterMat = new THREE.SpriteMaterial({
      map: this.textures.glowSprite,
      color: '#22e6f2',
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const thrusterCoreMat = new THREE.SpriteMaterial({
      map: this.textures.glowSprite,
      color: '#e0f7ff',
      transparent: true,
      opacity: 0.62,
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
      emissiveIntensity: 2.2,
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
      centerCore,
      ribs,
      leftCap,
      rightCap,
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
    // 1. Velocity-stretched HDR blooming welding sparks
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
      metalness: 0.82,
      roughness: 0.34,
    });
    this.shardMesh = new THREE.InstancedMesh(this.boxGeo, shardMat, MAX_SHARDS);
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardMesh.castShadow = true;
    this.shardMesh.count = 0;
    this.scene.add(this.shardMesh);

    // 3. Incandescent impact starburst flashes (HDR additive sprites!)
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
        m.baseX + Math.sin(engine.globalTime * m.speed + m.phase) * 30;
      m.sprite.position.z =
        m.baseZ + Math.cos(engine.globalTime * m.speed * 0.8 + m.phase) * 22;
    }

    if (engine.shieldAlpha > 0.02) {
      this.shieldMesh.visible = true;
      this.shieldMat.opacity =
        engine.shieldAlpha * (0.2 + 0.08 * Math.sin(engine.globalTime * 10));
      this.innerRailMat.color.set('#facc15');
      this.innerRailMat.emissive.set('#fbbf24');
      this.innerRailMat.emissiveIntensity = 1.9;
    } else {
      this.shieldMesh.visible = false;
      this.innerRailMat.color.set('#0ecfe0');
      this.innerRailMat.emissive.set('#0ecfe0');
      this.innerRailMat.emissiveIntensity =
        1.25 + 0.18 * Math.sin(engine.globalTime * 3);
    }
    this.outerRailMat.emissiveIntensity =
      1.35 + 0.2 * Math.sin(engine.globalTime * 2.2 + 1);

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
      this.explosionLight.intensity *= 0.84;
    } else {
      this.explosionLight.intensity = 0;
    }

    this.composer.render();
  }

  private updateCameraPose(shakeX: number, shakeZ: number): void {
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanV = Math.tan(fovRad * 0.5);
    const tanH = tanV * this.camera.aspect;

    const padX = this.cssWidth < 760 ? 650 : 675;
    const padZ = this.cssHeight < 500 ? 415 : 435;
    const distH = padZ / tanV;
    const distW = padX / tanH;
    const dist = Math.max(distH, distW);

    const tilt = this.currentCamTilt;
    const camZ = dist * (0.015 + tilt * 0.365);
    const camY = dist * (1.0 - tilt * 0.072);
    const lookZ = tilt * 6;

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

    // Indestructible armored bunker deflectors with glowing cyan/amber light strips
    for (let wi = 0; wi < engine.walls.length; wi++) {
      const wall = engine.walls[wi];
      const group = new THREE.Group();
      group.position.set(wall.x, 0, wall.y);
      group.rotation.y = -wall.angle;

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(wall.w, 22, wall.h),
        new THREE.MeshStandardMaterial({
          color: '#323b4a',
          metalness: 0.9,
          roughness: 0.3,
        })
      );
      body.position.y = 11;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const accent = wi % 2 === 0 ? '#22e6f2' : '#ff9626';
      const stripMat = new THREE.MeshStandardMaterial({
        color: accent,
        emissive: accent,
        emissiveIntensity: 2.2,
        metalness: 0.2,
        roughness: 0.15,
      });
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(wall.w - 10, 4, Math.max(4.5, wall.h * 0.38)),
        stripMat
      );
      strip.position.y = 23;
      group.add(strip);

      const boltGeo = new THREE.CylinderGeometry(
        wall.h * 0.58,
        wall.h * 0.65,
        26,
        10
      );
      const boltMat = new THREE.MeshStandardMaterial({
        color: '#1b222d',
        metalness: 0.92,
        roughness: 0.34,
      });
      const bL = new THREE.Mesh(boltGeo, boltMat);
      bL.position.set(-wall.w * 0.5 + 4, 13, 0);
      const bR = new THREE.Mesh(boltGeo, boltMat);
      bR.position.set(wall.w * 0.5 - 4, 13, 0);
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
        emissiveIntensity: 2.3,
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
      wm.stripMat.emissiveIntensity = 1.25 + w.hitFlash * 2.2;
    }

    for (let i = 0; i < engine.bumpers.length && i < this.bumperMeshes.length; i++) {
      const b = engine.bumpers[i];
      const bm = this.bumperMeshes[i];
      const s = 1 + b.hitFlash * 0.24;
      bm.group.scale.set(s, 1 + b.hitFlash * 0.3, s);
      bm.ringMat.emissiveIntensity = 2.2 + b.hitFlash * 3.2;
    }

    for (let i = 0; i < engine.vortices.length && i < this.vortexMeshes.length; i++) {
      const v = engine.vortices[i];
      const vm = this.vortexMeshes[i];
      vm.mesh.rotation.z = -v.phase;
    }
  }

  private createBrickVisual(brick: Brick): BrickVisual {
    const group = new THREE.Group();
    const height = brick.kind === 'boss' ? 32 : brick.kind === 'nova' ? 26 : 20;

    if (brick.kind === 'nova') {
      const radius = Math.min(brick.w, brick.h) * 0.52;
      const bodyMat = new THREE.MeshStandardMaterial({
        map: this.textures.novaMap,
        emissive: '#ff6600',
        emissiveIntensity: 1.35,
        metalness: 0.6,
        roughness: 0.32,
      });
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius * 1.06, height, 18),
        bodyMat
      );
      cyl.position.y = height * 0.5;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      group.add(cyl);

      const coreMat = new THREE.MeshStandardMaterial({
        color: '#ffd059',
        emissive: '#ff7b00',
        emissiveIntensity: 2.6,
      });
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, 3.5, 14),
        coreMat
      );
      cap.position.y = height + 1.2;
      group.add(cap);

      this.scene.add(group);
      return { group, bodyMat, coreMat, lastHp: brick.hp, lastDamaged: false };
    }

    if (brick.kind === 'boss') {
      const bodyMat = new THREE.MeshStandardMaterial({
        map: this.textures.brickAlbedo,
        emissiveMap: this.textures.brickEmissive,
        emissive: '#ff3b5c',
        emissiveIntensity: 2.3,
        metalness: 0.88,
        roughness: 0.26,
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
        emissiveIntensity: 3.0,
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
          emissiveIntensity: 2.4,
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
        bodyMat,
        coreMat,
        ringMesh,
        hpSprite,
        lastHp: brick.hp,
        lastDamaged: false,
      };
    }

    const isPrism = brick.kind === 'prism';
    const bodyMat = new THREE.MeshStandardMaterial({
      map: this.textures.brickAlbedo,
      bumpMap: this.textures.brickBump,
      bumpScale: 1.8,
      emissiveMap: this.textures.brickEmissive,
      emissive: new THREE.Color(brick.color),
      emissiveIntensity: isPrism ? 2.5 : 1.95,
      metalness: 0.86,
      roughness: 0.3,
    });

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
          emissiveIntensity: 2.8,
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

      const flash = brick.hitFlash;
      vis.group.position.y = flash * 3.8;

      const damaged = brick.hp < brick.maxHp;
      if (brick.kind === 'normal' && damaged !== vis.lastDamaged) {
        vis.bodyMat.emissiveMap = damaged
          ? this.textures.brickDamagedEmissive
          : this.textures.brickEmissive;
        vis.bodyMat.needsUpdate = true;
        vis.lastDamaged = damaged;
      }

      if (brick.kind === 'prism') {
        const hue = (((engine.globalTime * 0.22 + brick.pulsePhase * 0.1) % 1) + 1) % 1;
        this.tmpColor.setHSL(hue, 0.94, 0.58);
        vis.bodyMat.emissive.copy(this.tmpColor);
        vis.bodyMat.emissiveIntensity = 2.2 + flash * 2.5;
        if (vis.ringMesh) {
          vis.ringMesh.rotation.y = engine.globalTime * 2.4 + brick.pulsePhase;
          vis.ringMesh.rotation.x = engine.globalTime * 1.4;
        }
      } else if (brick.kind === 'nova') {
        const pulse = 0.5 + 0.5 * Math.sin(brick.pulsePhase * 1.6);
        vis.bodyMat.emissiveIntensity = 0.72 + pulse * 0.45 + flash * 2.2;
        if (vis.coreMat) {
          vis.coreMat.emissiveIntensity = 1.25 + pulse * 0.75 + flash * 2.0;
        }
      } else if (brick.kind === 'boss') {
        const pulse = 0.5 + 0.5 * Math.sin(brick.pulsePhase * 1.4);
        vis.bodyMat.emissiveIntensity = 1.35 + pulse * 0.55 + flash * 2.2;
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
          vis.bodyMat.emissive.set('#ffffff');
          vis.bodyMat.emissiveIntensity = 2.4;
        } else {
          vis.bodyMat.emissive.set(brick.color);
          vis.bodyMat.emissiveIntensity = 1.35 + (brick.hp > 1 ? 0.2 : 0);
        }
      }
    }

    for (const [id, vis] of this.brickVisuals.entries()) {
      if (!aliveIds.has(id)) {
        this.explosionLight.position.set(
          vis.group.position.x,
          48,
          vis.group.position.z
        );
        this.explosionLight.intensity = 220000;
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

    const topY = 18;
    const botY = 2;
    const railTopY = 19.5;
    const railBotY = 6;

    for (let i = 0; i <= PADDLE_SEGS; i++) {
      const frac = i / PADDLE_SEGS;
      const offsetNorm = frac * 2 - 1;
      const s = centerS + offsetNorm * half;
      const edgeFactor = Math.max(0, Math.abs(offsetNorm) - 0.72) / 0.28;
      const innerInset =
        PADDLE_INSET + PADDLE_THICKNESS - edgeFactor * edgeFactor * 4.5;
      const outerInset = PADDLE_INSET - 3;

      const pIn = engine.track.sampleAtS(s, innerInset);
      const pOut = engine.track.sampleAtS(s, outerInset);
      const pRailOut = engine.track.sampleAtS(s, innerInset - 4.4);

      const baseIdx = i * 4;
      bodyPos.setXYZ(baseIdx + 0, pIn.x, topY, pIn.y);
      bodyPos.setXYZ(baseIdx + 1, pOut.x, topY - 2, pOut.y);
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
        cap.position.set(mx, 10.5, mz);
      }
    }

    bodyPos.needsUpdate = true;
    railPos.needsUpdate = true;
    pv.bodyGeo.computeVertexNormals();
    pv.railGeo.computeVertexNormals();

    // Position armored mechanical ribs & central sensor core along the curved spine
    const ribFracs = [-0.62, -0.24, 0.24, 0.62];
    for (let r = 0; r < pv.ribs.length; r++) {
      const sample = engine.track.sampleAtS(
        centerS + ribFracs[r] * half,
        PADDLE_INSET + PADDLE_THICKNESS * 0.45
      );
      pv.ribs[r].position.set(sample.x, 11.5, sample.y);
      pv.ribs[r].rotation.y = Math.atan2(sample.nx, sample.ny);
    }

    const centerSample = engine.track.sampleAtS(
      centerS,
      PADDLE_INSET + PADDLE_THICKNESS * 0.46
    );
    pv.centerCore.position.set(centerSample.x, 18.2, centerSample.y);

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
    pv.railMat.emissiveIntensity = 1.0 + hitFlash * 1.4;

    // Subtle plasma thruster plumes
    const speedFactor = Math.min(1, Math.abs(engine.paddleVelocity) / 1450);
    const tLeft = engine.track.sampleAtS(centerS - half * 0.52, PADDLE_INSET - 11);
    const tRight = engine.track.sampleAtS(centerS + half * 0.52, PADDLE_INSET - 11);
    const flameSize = 15 + speedFactor * 24 + Math.sin(engine.globalTime * 30) * 2;
    const coreSize = flameSize * 0.44;
    const flameColor = speedFactor > 0.35 ? '#ff9626' : '#22e6f2';

    pv.leftThruster.position.set(tLeft.x, 9.5, tLeft.y);
    pv.rightThruster.position.set(tRight.x, 9.5, tRight.y);
    pv.leftThruster.scale.set(flameSize, flameSize, 1);
    pv.rightThruster.scale.set(flameSize, flameSize, 1);
    pv.leftThruster.material.color.set(flameColor);
    pv.rightThruster.material.color.set(flameColor);

    pv.leftThrusterCore.position.set(tLeft.x, 9.8, tLeft.y);
    pv.rightThrusterCore.position.set(tRight.x, 9.8, tRight.y);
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
      pv.leftLaser.position.set(lSample.x, 14.5, lSample.y);
      pv.leftLaser.rotation.y = Math.atan2(lSample.nx, lSample.ny);
      pv.rightLaser.position.set(rSample.x, 14.5, rSample.y);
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
      color: '#cfdbe8',
      emissive: '#ff8c24',
      emissiveIntensity: 0.36,
      metalness: 0.82,
      roughness: 0.22,
    });
    const coreMesh = new THREE.Mesh(this.sphereGeo, coreMat);
    coreMesh.castShadow = true;
    group.add(coreMesh);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.textures.glowSprite,
        color: '#ff9626',
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.scale.set(18, 18, 1);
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

    return { group, coreMesh, coreMat, halo, trailMeshes };
  }

  private syncBalls(engine: GameEngine): void {
    const isFireball = engine.effects.has('fireball');
    const isPower = engine.effects.has('power');
    // Crisp brushed-metal sphere with unmistakable circular silhouette & subtle rim aura
    const ballColor = isFireball
      ? '#ff5514'
      : isPower
        ? '#f43f5e'
        : '#ff8c24';

    const aliveIds = new Set<number>();

    for (let bi = 0; bi < engine.balls.length; bi++) {
      const ball = engine.balls[bi];
      aliveIds.add(ball.id);
      let vis = this.ballVisuals.get(ball.id);
      if (!vis) {
        vis = this.createBallVisual();
        this.ballVisuals.set(ball.id, vis);
      }

      vis.group.position.set(ball.x, 12.5, ball.y);
      vis.coreMesh.scale.setScalar(ball.radius * 1.04);
      vis.coreMat.color.set(isFireball ? '#ffd6a5' : '#cfdbe8');
      vis.coreMat.emissive.set(ballColor);
      vis.coreMat.emissiveIntensity = isFireball ? 0.8 : isPower ? 0.58 : 0.36;
      vis.halo.material.color.set(ballColor);
      vis.halo.material.opacity = isFireball ? 0.28 : 0.14;
      const haloSize = isFireball ? 26 : 18;
      vis.halo.scale.set(haloSize, haloSize, 1);

      if (bi === 0) {
        this.ballLight.position.set(ball.x, 36, ball.y);
        this.ballLight.color.set(ballColor);
        this.ballLight.intensity = isFireball ? 42000 : 22000;
      }

      const tLen = ball.trail.length;
      for (let i = 0; i < BALL_TRAIL_LEN; i++) {
        const tm = vis.trailMeshes[i];
        if (i < tLen) {
          const pt = ball.trail[tLen - 1 - i];
          const frac = 1 - i / BALL_TRAIL_LEN;
          tm.visible = true;
          tm.position.set(pt.x, 12.5, pt.y);
          tm.scale.setScalar(ball.radius * (0.16 + frac * 0.46));
          const mat = tm.material as THREE.MeshBasicMaterial;
          mat.color.set(ballColor);
          mat.opacity = frac * (isFireball ? 0.32 : 0.18);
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
            emissiveIntensity: 1.9,
            metalness: 0.75,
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
        // Velocity in 3D world space: (vx, vz, vy)
        const spd = Math.hypot(p.vx, p.vz, p.vy);
        if (spd > 5) {
          this.tmpDir.set(p.vx / spd, p.vz / spd, p.vy / spd);
          this.tmpQuat.setFromUnitVectors(this.upVec, this.tmpDir);
          this.dummyObj.quaternion.copy(this.tmpQuat);
        } else {
          this.dummyObj.quaternion.identity();
        }
        const streakLen = Math.max(5.5, Math.min(34, spd * 0.068)) * (0.45 + lifeRatio * 0.65);
        const thickness = p.size * (0.55 + lifeRatio * 0.55);
        this.dummyObj.scale.set(thickness, streakLen, thickness);
        this.dummyObj.updateMatrix();
        this.sparkMesh.setMatrixAt(sparkCount, this.dummyObj.matrix);

        // HDR boost so bright welding sparks trigger crisp Unreal Bloom!
        this.tmpColor.set(p.color).multiplyScalar(1.35 + lifeRatio * 0.9);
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
        mat.opacity = Math.max(0, sw.alpha * 0.9);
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
