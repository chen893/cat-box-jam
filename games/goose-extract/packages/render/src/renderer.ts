import {
  ACESFilmicToneMapping,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Euler,
  FogExp2,
  FrontSide,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OrthographicCamera,
  PCFShadowMap,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Raycaster,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  castAimRay,
  ITEM_DEFS,
  WEAPON_SPECS,
  type MapDef,
  type MapId,
  type SimEvent,
  type Vec2,
  type WeaponId,
  type WorldSnapshot,
} from '@goose-extract/core';
import {
  createGroundMapTexture,
  createPixelTextureBank,
  createSoftwarePixelCanvas,
  createStaticWorldAtlas,
  setDefaultCanvasFactory,
  type OffscreenCanvasLike,
  type PixelTextureBank,
} from './pixel-textures.ts';
import {
  buildCompanionGoslingMesh,
  buildDoorRig,
  buildEnemyRig,
  buildExplosiveBarrelGeometry,
  buildGrenadeGeometry,
  buildHideoutStations,
  buildPlayerGooseRig,
  buildRoofRigs,
  buildStaticWorld,
  buildUnifiedContainerGeometries,
  CONTAINER_VISUAL_SPECS,
  mergeGeometries,
  type CompanionGoslingRig,
  type DoorRig,
  type EnemyRig,
  type HideoutStationRigs,
  type PlayerGooseRig,
  type RoofRig,
  type StaticWorldBuild,
} from './models.ts';
import { FovMaskSystem } from './fov-mask.ts';

export interface ViewportMetrics {
  width: number;
  height: number;
  dpr: number;
  offsetLeft?: number;
  offsetTop?: number;
}

export interface RenderPlatformAdapter {
  createOffscreenCanvas(width: number, height: number): OffscreenCanvasLike;
  getViewportMetrics(): ViewportMetrics;
  now(): number;
}

export interface RenderHost {
  canvas: HTMLCanvasElement | OffscreenCanvasLike;
  width: number;
  height: number;
  dpr: number;
  platform?: RenderPlatformAdapter;
}

export interface FrameStats {
  drawCalls: number;
  triangles: number;
  fps: number;
}

export interface MemoryStats {
  geometries: number;
  textures: number;
  drawCalls: number;
  triangles: number;
}

export interface TouchAimGuideState {
  active: boolean;
  firing: boolean;
  dirX: number;
  dirZ: number;
  lockedEnemyId: string | null;
  cancelled?: boolean;
  weaponId?: WeaponId;
  spreadDeg?: number;
}

export interface AimGuideOptions {
  cancelled?: boolean;
  weaponId?: WeaponId;
  spreadDeg?: number;
  firing?: boolean;
  dirX?: number;
  dirZ?: number;
  lockedEnemyId?: string | null;
}

type OuterFloorTextureKey = 'forestFloor' | 'harborWater' | 'desertSand' | 'snowFloor';

interface MapVisualTheme {
  bgHex: number;
  sunHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  exposure: number;
  fovShadowHex: number;
  fovShadowOpacity: number;
  outerFloorKey: OuterFloorTextureKey;
}

const MAP_VISUAL_THEMES: Record<MapId, MapVisualTheme> = {
  hideout_yard: {
    bgHex: 0x1b241b,
    sunHex: 0xffcfa0,
    sunIntensity: 1.92,
    hemiSkyHex: 0xa8bfe0,
    hemiGroundHex: 0x6b5440,
    hemiIntensity: 0.98,
    exposure: 1.05,
    fovShadowHex: 0x161422,
    fovShadowOpacity: 0.50,
    outerFloorKey: 'forestFloor',
  },
  bus_alley: {
    bgHex: 0x1b241b,
    sunHex: 0xffd294,
    sunIntensity: 1.88,
    hemiSkyHex: 0x9cb8de,
    hemiGroundHex: 0x5c4b3c,
    hemiIntensity: 0.94,
    exposure: 1.05,
    fovShadowHex: 0x161422,
    fovShadowOpacity: 0.50,
    outerFloorKey: 'forestFloor',
  },
  freight_yard: {
    bgHex: 0x10243a,
    sunHex: 0xdbeeff,
    sunIntensity: 1.92,
    hemiSkyHex: 0x7cb2e6,
    hemiGroundHex: 0x46586b,
    hemiIntensity: 1.02,
    exposure: 1.04,
    fovShadowHex: 0x0d1b2e,
    fovShadowOpacity: 0.46,
    outerFloorKey: 'harborWater',
  },
  desert_depot: {
    bgHex: 0x4a2a19,
    sunHex: 0xffb066,
    sunIntensity: 2.0,
    hemiSkyHex: 0xffcfa0,
    hemiGroundHex: 0x8a5432,
    hemiIntensity: 0.96,
    exposure: 1.05,
    fovShadowHex: 0x221318,
    fovShadowOpacity: 0.45,
    outerFloorKey: 'desertSand',
  },
  snow_outpost: {
    bgHex: 0x5f7b94,
    sunHex: 0xf0f7ff,
    sunIntensity: 1.68,
    hemiSkyHex: 0x8ec0f0,
    hemiGroundHex: 0x7b92a8,
    hemiIntensity: 0.96,
    exposure: 0.96,
    fovShadowHex: 0x101c30,
    fovShadowOpacity: 0.47,
    outerFloorKey: 'snowFloor',
  },
};

const MAX_AIM_GUIDE_DIST = 7.5;

type CubeParticleKind = 'default' | 'spark';

interface ExtractSmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  baseSize: number;
  spin: number;
  roll: number;
  age: number;
  maxAge: number;
  r: number;
  g: number;
  b: number;
}

interface CubeParticle {
  active: boolean;
  kind: CubeParticleKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  sx: number;
  sy: number;
  sz: number;
  gravity: number;
  bounce: number;
  age: number;
  maxAge: number;
  r: number;
  g: number;
  b: number;
}

interface FeatherParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
  spin: number;
  age: number;
  maxAge: number;
  r: number;
  g: number;
  b: number;
}

interface ExtractZoneVisual {
  id: string;
  x: number;
  z: number;
  radius: number;
  rotY: number;
}

interface TransientBlast {
  active: boolean;
  x: number;
  z: number;
  radius: number;
  age: number;
  maxAge: number;
}

interface CampfirePos {
  x: number;
  z: number;
}

const MAX_CONTAINERS = 64;
const BARREL_BLAST_RADIUS = 4.2;
const MAX_TRACERS = 64;
const MAX_CUBE_PARTICLES = 256;
const MAX_EXTRACT_SMOKE = 48;
const MAX_EXTRACT_ZONES = 4;
const MAX_FEATHERS = 64;
const MAX_MUZZLE_FLASH_BOXES = 2;
const MAX_CUBE_INSTANCES = MAX_CUBE_PARTICLES + MAX_FEATHERS + MAX_TRACERS + MAX_MUZZLE_FLASH_BOXES;
const MAX_RIPPLES = 24;
const MAX_DYNAMIC_SHADOWS = 48;
const MAX_BULLET_HOLES = 24;
const MAX_BARRELS = 16;
const MAX_GRENADES = 12;
const MAX_TACTICAL_RINGS = 56;
const MAX_BLAST_BALLS = 12;
const MAX_CAMPFIRE_FLAMES = 16;
const FAN_RAY_SEGMENTS = 12;
const GRASS_TUFT_COUNT = 650;
const STATION_PROXIMITY_DIST = 2.3;
const ROOF_DOOR_PEEK_DIST = 2.4;
const BASE_HELMET_ROLL = 0.244; // 14 degrees signature jaunty tilt (T-P1-4)
const BASE_HELMET_PITCH = 0.12;

export type RenderQualityTier = 'high' | 'balanced';
export const ADAPTIVE_QUALITY_FPS_THRESHOLD = 46;
export const ADAPTIVE_QUALITY_HOLD_SEC = 3.0;

export const STORM_SUN_INTENSITY_FACTOR = 0.62;
export const STORM_SUN_INTENSITY_FLOOR = 1.02;
export const STORM_HEMI_INTENSITY_FACTOR = 0.74;
export const STORM_HEMI_INTENSITY_FLOOR = 0.70;
export const STORM_EXPOSURE_FACTOR = 0.98;
export const STORM_FOV_SHADOW_OPACITY_MAX = 0.58;

export interface StormLightingResult {
  sunIntensity: number;
  hemiIntensity: number;
  exposure: number;
  fovShadowOpacity: number;
  rimEmissiveIntensity: number;
}

export function computeStormLighting(
  mapId: MapId,
  stormIntensity: number,
  sandstormIntensity = 0,
): StormLightingResult {
  const theme = MAP_VISUAL_THEMES[mapId] ?? MAP_VISUAL_THEMES.bus_alley;
  const storm = clamp(stormIntensity, 0, 1);
  const sand = mapId === 'desert_depot' ? clamp(sandstormIntensity, 0, 1) : 0;

  const rawSun =
    theme.sunIntensity * lerp(1.0, STORM_SUN_INTENSITY_FACTOR, storm) * lerp(1.0, 0.86, sand);
  const rawHemi =
    theme.hemiIntensity * lerp(1.0, STORM_HEMI_INTENSITY_FACTOR, storm) * lerp(1.0, 1.06, sand);

  return {
    sunIntensity: Math.max(STORM_SUN_INTENSITY_FLOOR, rawSun),
    hemiIntensity: Math.max(STORM_HEMI_INTENSITY_FLOOR, rawHemi),
    exposure: theme.exposure * lerp(1.0, STORM_EXPOSURE_FACTOR, storm),
    fovShadowOpacity: lerp(theme.fovShadowOpacity, STORM_FOV_SHADOW_OPACITY_MAX, storm),
    rimEmissiveIntensity: storm * 0.24,
  };
}

const _dummy = new Object3D();
const _mat = new Matrix4();
const _zeroMat = new Matrix4().makeScale(0, 0, 0);
const _pos = new Vector3();
const _quat = new Quaternion();
const _euler = new Euler();
const _scale = new Vector3();
const _color = new Color();
const _tmpColorA = new Color();
const _tmpColorB = new Color();
const _stormBgColor = new Color(0x16203a);
const _stormSunColor = new Color(0xa8c2f7);
const _stormHemiSkyColor = new Color(0x7c96d8);
const _stormHemiGroundColor = new Color(0x525e82);
const _stormFovColor = new Color(0x0f162e);
const _sandBgColor = new Color(0x8f5d32);
const _sandSunColor = new Color(0xffc680);
const _sandHemiSkyColor = new Color(0xe6ad6d);
const _sandHemiGroundColor = new Color(0x8a5934);
const _ndc = new Vector2();
const _groundPlane = new Plane(new Vector3(0, 1, 0), 0);
const _rayHit = new Vector3();
const _projVec = new Vector3();
const _muzzleWorld = new Vector3();
const _zAxis = new Vector3(0, 0, 1);
const _holeNormal = new Vector3();

type CanvasWithRect = {
  getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
};

function createDefaultRenderPlatform(host: RenderHost): RenderPlatformAdapter {
  const g = globalThis as Record<string, unknown>;
  return {
    createOffscreenCanvas(width: number, height: number): OffscreenCanvasLike {
      const OffscreenCtor = g['OffscreenCanvas'] as
        | (new (w: number, h: number) => OffscreenCanvasLike)
        | undefined;
      if (typeof OffscreenCtor === 'function') {
        return new OffscreenCtor(width, height);
      }
      return createSoftwarePixelCanvas(width, height);
    },
    getViewportMetrics(): ViewportMetrics {
      const maybeRectCanvas = host.canvas as unknown as CanvasWithRect;
      if (typeof maybeRectCanvas.getBoundingClientRect === 'function') {
        const rect = maybeRectCanvas.getBoundingClientRect();
        return {
          width: rect.width || host.width || 1,
          height: rect.height || host.height || 1,
          dpr: host.dpr || 1,
          offsetLeft: rect.left,
          offsetTop: rect.top,
        };
      }
      return {
        width: host.width || 1,
        height: host.height || 1,
        dpr: host.dpr || 1,
        offsetLeft: 0,
        offsetTop: 0,
      };
    },
    now(): number {
      return typeof performance !== 'undefined' ? performance.now() : 0;
    },
  };
}

/** Deterministic tiny hash for visual scatter (grass / particle jitter) */
function detRand(seed: number): number {
  let n = Math.imul(seed | 0, 1597334677);
  n = (n ^ (n >>> 15)) >>> 0;
  n = Math.imul(n, 2246822519) >>> 0;
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class GooseRenderer {
  private readonly host: RenderHost;
  private readonly platform: RenderPlatformAdapter;
  private readonly renderer: WebGLRenderer;
  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;
  private readonly raycaster: Raycaster;

  private readonly textures: PixelTextureBank;
  private readonly sunLight: DirectionalLight;
  private readonly hemiLight: HemisphereLight;
  private readonly muzzleLight: PointLight;
  private readonly fovMask: FovMaskSystem;

  // Map-scoped resources (rebuilt in rebuildMap)
  private currentMapDef: MapDef;
  private currentTheme: MapVisualTheme = MAP_VISUAL_THEMES.bus_alley;
  private readonly atmosphereFog = new FogExp2(0xc48a4c, 0);
  private campfires: CampfirePos[] = [];
  private sandstormDustTimer = 0;
  private campfireEmberTimer = 0;
  private groundMesh: Mesh | null = null;
  private skirtMesh: Mesh | null = null;
  private mapStaticAtlas: CanvasTexture | null = null;
  private staticWorld: StaticWorldBuild | null = null;
  private hideoutStations: HideoutStationRigs | null = null;
  private roofRigs: RoofRig[] = [];
  private doorRigs = new Map<string, DoorRig>();
  private grassMesh: InstancedMesh | null = null;
  private grassUniforms = {
    uTime: { value: 0 },
    uPlayerPos: { value: new Vector3(0, 0, 0) },
  };
  private peekCamPosUniform = {
    value: new Vector3(0, 18.4, 15.4),
  };
  private extractVisuals: ExtractZoneVisual[] = [];
  private readonly extractDiscMat: MeshBasicMaterial;
  private readonly extractDiscInst: InstancedMesh;
  private readonly extractSmokeInst: InstancedMesh;
  private readonly extractSmokes: ExtractSmokeParticle[] = [];
  private extractSmokeCursor = 0;

  // Optional 2D Offscreen HUD Overlay Quad (WeChat zero-DOM shell, +1 DC when set)
  private hudScene: Scene | null = null;
  private hudCamera: OrthographicCamera | null = null;
  private hudOverlayMesh: Mesh | null = null;
  private hudOverlayTex: CanvasTexture | null = null;

  // Unified 2-DC Loot Containers (1 Base InstancedMesh + 1 Lid InstancedMesh tinted via instanceColor!)
  private readonly containerMat: MeshStandardMaterial;
  private readonly containerBaseInst: InstancedMesh;
  private readonly containerLidInst: InstancedMesh;

  // Hero, companion safebox gosling (+1 DC, shared material) & enemies
  private readonly playerRig: PlayerGooseRig;
  private readonly companionGosling: CompanionGoslingRig;
  private readonly enemyRigs = new Map<string, EnemyRig>();
  private readonly enemyHitFreeze = new Map<string, number>();

  // Companion safebox gosling spring-follow, celebrate & gunfire-flinch states
  private petInitialized = false;
  private petX = 0;
  private petZ = 0;
  private petVx = 0;
  private petVz = 0;
  private petYaw = 0;
  private petWalkCycle = 0;
  private petCelebrateTimer = 0;
  private petFlinchTimer = 0;
  private petLastSafeboxCount = -1;
  private petLastGoldGlow = -1;

  // Pooled combat & environment VFX (P1-07: unified cubeInst handles cubes + feathers + tracers + 3D muzzle flash in 1 DC!)
  private readonly muzzleFlashPos = new Vector3();
  private muzzleFlashYaw = 0;
  private muzzleFlashScale = 1;
  private muzzleFlashTimer = 0;
  private muzzleLightTimer = 0;
  private muzzleLightPeak = 5.8;
  private muzzleLightMaxTimer = 0.055;

  private readonly cubeInst: InstancedMesh;
  private readonly dynShadowInst: InstancedMesh;
  private readonly bulletHoleInst: InstancedMesh;
  private bulletHoleCursor = 0;
  private bulletHoleCount = 0;

  // Iter 4 Pooled Dynamic Entities (barrels, grenades, tactical rings, blast fireballs, campfire flames, boss laser)
  private readonly propPaletteMat: MeshStandardMaterial;
  private readonly barrelInst: InstancedMesh;
  private readonly grenadeInst: InstancedMesh;
  private readonly tacticalRingInst: InstancedMesh;
  private readonly blastBallInst: InstancedMesh;
  private readonly campfireFlameInst: InstancedMesh;
  private readonly bossLaserMat: MeshBasicMaterial;
  private readonly bossLaserMesh: Mesh;
  private readonly transientBlasts: TransientBlast[] = [];
  private transientBlastCursor = 0;
  private tacticalRingCount = 0;
  private blastBallCount = 0;

  // Mobile Touch 3D Ground Aim Guide Beam + Shotgun Fan + Orange-Red Diamond Auto-Aim Lock Reticle (0 DC when inactive!)
  private touchAimGuide: TouchAimGuideState | null = null;
  private readonly aimGuideMat: MeshBasicMaterial;
  private readonly aimGuideMesh: Mesh;
  private readonly shotgunFanPositions: Float32Array;
  private readonly shotgunFanPosAttr: BufferAttribute;
  private readonly shotgunFanMat: MeshBasicMaterial;
  private readonly shotgunFanMesh: Mesh;
  private readonly lockReticleMat: MeshBasicMaterial;
  private readonly lockReticleMesh: Mesh;

  private readonly cubeParticles: CubeParticle[] = [];
  private readonly feathers: FeatherParticle[] = [];
  private cubeCursor = 0;
  private featherCursor = 0;
  private vfxSeed = 1337;

  // Camera & Juice states
  private camFocusX = 0;
  private camFocusZ = 0;
  private camZoomScale = 1.0;
  private camKickX = 0;
  private camKickZ = 0;
  private camInitialized = false;

  // Hero 2nd-order damped neck + delayed helmet spring physics (V10 signature!)
  private prevVx = 0;
  private prevVz = 0;
  private prevAimYaw = 0;
  private neckPitch = 0;
  private neckPitchVel = 0;
  private neckRoll = 0;
  private neckRollVel = 0;
  private helmetPitch = 0;
  private helmetPitchVel = 0;
  private helmetRoll = 0;
  private helmetRollVel = 0;
  private walkCycle = 0;
  private peckPhase = 0;
  private extractSmokeTimer = 0;
  private lastRenderTimeMs = 0;
  private fpsSmooth = 60;
  private qualityTier: RenderQualityTier = 'high';
  private lowFpsAccumSec = 0;
  private inActiveRaid = false;
  private externalQualityDriven = false;
  private lastDrawCalls = 0;
  private lastTriangles = 0;
  private disposed = false;

  constructor(host: RenderHost, map: MapDef) {
    this.host = { ...host };
    this.platform = host.platform ?? createDefaultRenderPlatform(this.host);
    if (host.platform) {
      setDefaultCanvasFactory((w, h) => this.platform.createOffscreenCanvas(w, h));
    }
    this.currentMapDef = map;

    this.renderer = new WebGLRenderer({
      canvas: host.canvas as unknown as HTMLCanvasElement,
      antialias: true,
      alpha: false,
      stencil: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(host.dpr || 1, 1.5));
    this.renderer.setSize(host.width, host.height, false);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.info.autoReset = false;

    this.scene = new Scene();
    this.scene.background = new Color(0x1b241b);

    // Miniature telephoto tilt-shift feel: FOV 28°, pitch ~50°, distance ~24m
    this.camera = new PerspectiveCamera(28, Math.max(1, host.width) / Math.max(1, host.height), 1.0, 140);
    this.raycaster = new Raycaster();

    // Warm Dusk Sun + Cool Sky Hemisphere Lighting (Zero full-screen post-processing!)
    this.hemiLight = new HemisphereLight(0x9cb8de, 0x5c4b3c, 0.94);
    this.scene.add(this.hemiLight);

    this.sunLight = new DirectionalLight(0xffd9a6, 1.85);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2.0;
    this.sunLight.shadow.camera.far = 58.0;
    this.sunLight.shadow.camera.left = -13;
    this.sunLight.shadow.camera.right = 13;
    this.sunLight.shadow.camera.top = 13;
    this.sunLight.shadow.camera.bottom = -13;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Single reusable muzzle flash PointLight (illuminates nearby bus & containers for 0.055s!)
    this.muzzleLight = new PointLight(0xffb85c, 0, 8.0, 2.0);
    this.scene.add(this.muzzleLight);

    // Unified anti-flicker pixel texture bank (via platform adapter => zero DOM!)
    this.textures = createPixelTextureBank((w, h) => this.platform.createOffscreenCanvas(w, h));

    // Exact 2D Visibility Polygon Stencil FOV Mask
    this.fovMask = new FovMaskSystem(map);
    this.scene.add(this.fovMask.group);

    // Unified 2-DC Instanced Container Pools (wood_crate / toolbox / military_box / safe via instanceColor, 0 Shadow DC!)
    this.containerMat = new MeshStandardMaterial({
      map: this.textures.containerNeutral,
      roughness: 0.78,
      metalness: 0.14,
    });
    const unifiedContainers = buildUnifiedContainerGeometries();
    this.containerBaseInst = new InstancedMesh(unifiedContainers.baseGeo, this.containerMat, MAX_CONTAINERS);
    this.containerBaseInst.name = 'containers_base';
    this.containerBaseInst.frustumCulled = false;
    this.containerBaseInst.castShadow = false;
    this.containerBaseInst.receiveShadow = true;
    this.containerBaseInst.renderOrder = 1;
    this.containerBaseInst.setColorAt(0, _color.setRGB(1, 1, 1));
    this.containerBaseInst.count = 0;
    this.containerBaseInst.visible = false;
    this.scene.add(this.containerBaseInst);

    this.containerLidInst = new InstancedMesh(unifiedContainers.lidGeo, this.containerMat, MAX_CONTAINERS);
    this.containerLidInst.name = 'containers_lid';
    this.containerLidInst.frustumCulled = false;
    this.containerLidInst.castShadow = false;
    this.containerLidInst.receiveShadow = true;
    this.containerLidInst.renderOrder = 1;
    this.containerLidInst.setColorAt(0, _color.setRGB(1, 1, 1));
    this.containerLidInst.count = 0;
    this.containerLidInst.visible = false;
    this.scene.add(this.containerLidInst);

    // Extraction zone unified glowing emerald disc + crisp ring InstancedMesh (1 DC total for any zone count, 0 in hideout!)
    const extractDiscGeo = new PlaneGeometry(2.08, 2.08);
    extractDiscGeo.rotateX(-Math.PI * 0.5);
    this.extractDiscMat = new MeshBasicMaterial({
      map: this.textures.extractGlow,
      color: 0x7ef7ac,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: FrontSide,
    });
    this.extractDiscInst = new InstancedMesh(extractDiscGeo, this.extractDiscMat, MAX_EXTRACT_ZONES);
    this.extractDiscInst.name = 'extract_zone_discs';
    this.extractDiscInst.frustumCulled = false;
    this.extractDiscInst.renderOrder = 13;
    this.extractDiscInst.count = 0;
    this.extractDiscInst.visible = false;
    this.scene.add(this.extractDiscInst);

    // Dedicated translucent soft-pixel extraction smoke puff InstancedMesh (+1 DC only when extraction zones exist, T-P0-2)
    const smokeGeo = new PlaneGeometry(1, 1);
    const smokeMat = new MeshBasicMaterial({
      map: this.textures.smokePuff,
      color: 0xffffff,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      side: FrontSide,
    });
    this.extractSmokeInst = new InstancedMesh(smokeGeo, smokeMat, MAX_EXTRACT_SMOKE);
    this.extractSmokeInst.name = 'extract_smoke_puffs';
    this.extractSmokeInst.frustumCulled = false;
    this.extractSmokeInst.renderOrder = 15;
    this.extractSmokeInst.setColorAt(0, _color.setRGB(1, 1, 1));
    this.extractSmokeInst.count = 0;
    this.extractSmokeInst.visible = false;
    this.scene.add(this.extractSmokeInst);
    for (let i = 0; i < MAX_EXTRACT_SMOKE; i++) {
      this.extractSmokes.push({
        active: false,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        baseSize: 0.45,
        spin: 0,
        roll: 0,
        age: 0, maxAge: 1.5,
        r: 0.42, g: 0.90, b: 0.62,
      });
    }

    // Hero Grumpy Goose + Companion Safebox Gosling (reuses playerRig.material => +1 DC, 0 extra materials!)
    this.playerRig = buildPlayerGooseRig(this.textures);
    this.scene.add(this.playerRig.root);

    this.companionGosling = buildCompanionGoslingMesh(this.playerRig.material);
    this.scene.add(this.companionGosling.mesh);

    // Unified 1-DC Unlit Voxel FX Pool: brass casings, sparks, brick/roll dust, slow-floating feathers,
    // projectile tracers, and crossed 3D pixel muzzle flash (saves 3 DC & zero transparent DoubleSide!)
    const cubeGeo = new BoxGeometry(1, 1, 1);
    const cubeMat = new MeshBasicMaterial({ color: 0xffffff });
    this.cubeInst = new InstancedMesh(cubeGeo, cubeMat, MAX_CUBE_INSTANCES);
    this.cubeInst.name = 'unified_combat_fx_cubes';
    this.cubeInst.frustumCulled = false;
    this.cubeInst.renderOrder = 15;
    this.cubeInst.setColorAt(0, _color.setRGB(1, 1, 1));
    this.cubeInst.count = 0;
    this.cubeInst.visible = false;
    this.scene.add(this.cubeInst);
    for (let i = 0; i < MAX_CUBE_PARTICLES; i++) {
      this.cubeParticles.push({
        active: false,
        kind: 'default',
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        rx: 0, ry: 0, rz: 0,
        vrx: 0, vry: 0, vrz: 0,
        sx: 0.1, sy: 0.1, sz: 0.1,
        gravity: 14, bounce: 0.4,
        age: 0, maxAge: 1,
        r: 1, g: 1, b: 1,
      });
    }
    for (let i = 0; i < MAX_FEATHERS; i++) {
      this.feathers.push({
        active: false,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        phase: 0, spin: 0,
        age: 0, maxAge: 1.4,
        r: 0.96, g: 0.94, b: 0.89,
      });
    }

    // Pooled Dynamic Ground Contact Shadows for Player + Visible Enemies (1 DC, warm deep-brown AO!)
    const shGeo = new PlaneGeometry(1, 1);
    shGeo.rotateX(-Math.PI * 0.5);
    const shMat = new MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.dynShadowInst = new InstancedMesh(shGeo, shMat, MAX_DYNAMIC_SHADOWS);
    this.dynShadowInst.frustumCulled = false;
    this.dynShadowInst.renderOrder = 2;
    this.dynShadowInst.count = 0;
    this.dynShadowInst.visible = false;
    this.scene.add(this.dynShadowInst);

    // 24-slot Pooled Wall/Container Bullet-Hole Decal InstancedMesh (0.26m crisp scorch mark, T-P0-4)
    const holeGeo = new PlaneGeometry(0.26, 0.26);
    const holeMat = new MeshBasicMaterial({
      map: this.textures.bulletHole,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.bulletHoleInst = new InstancedMesh(holeGeo, holeMat, MAX_BULLET_HOLES);
    this.bulletHoleInst.frustumCulled = false;
    this.bulletHoleInst.renderOrder = 3;
    this.bulletHoleInst.count = 0;
    this.bulletHoleInst.visible = false;
    this.scene.add(this.bulletHoleInst);

    // Iter 4: Shared charPalette material for explosive red oil barrels & thrown grenades (0 extra textures!)
    this.propPaletteMat = new MeshStandardMaterial({
      map: this.textures.charPalette,
      roughness: 0.62,
      metalness: 0.24,
    });

    // Pooled Explosive Red Barrels (max 16, 0 DC when empty)
    const barrelGeo = buildExplosiveBarrelGeometry();
    this.barrelInst = new InstancedMesh(barrelGeo, this.propPaletteMat, MAX_BARRELS);
    this.barrelInst.name = 'explosive_barrels';
    this.barrelInst.frustumCulled = false;
    this.barrelInst.castShadow = false;
    this.barrelInst.receiveShadow = true;
    this.barrelInst.renderOrder = 1;
    this.barrelInst.count = 0;
    this.barrelInst.visible = false;
    this.scene.add(this.barrelInst);

    // Pooled Thrown Grenades (max 12, 0 DC when none airborne/ticking)
    const grenadeGeo = buildGrenadeGeometry();
    this.grenadeInst = new InstancedMesh(grenadeGeo, this.propPaletteMat, MAX_GRENADES);
    this.grenadeInst.name = 'thrown_grenades';
    this.grenadeInst.frustumCulled = false;
    this.grenadeInst.castShadow = false;
    this.grenadeInst.receiveShadow = true;
    this.grenadeInst.renderOrder = 14;
    this.grenadeInst.count = 0;
    this.grenadeInst.visible = false;
    this.scene.add(this.grenadeInst);

    // Unified Tactical Warning, Shockwave & Sound-Ripple Ring Pool (barrels, grenades, boss aura/telegraphs, container highlight & occluded threat ripples => 1 DC, FrontSide upward!)
    const tacRingGeo = new RingGeometry(0.84, 1.0, 28);
    tacRingGeo.rotateX(-Math.PI * 0.5);
    const tacRingMat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: FrontSide,
    });
    this.tacticalRingInst = new InstancedMesh(tacRingGeo, tacRingMat, MAX_TACTICAL_RINGS);
    this.tacticalRingInst.name = 'tactical_warning_rings';
    this.tacticalRingInst.frustumCulled = false;
    this.tacticalRingInst.renderOrder = 16;
    this.tacticalRingInst.setColorAt(0, _color.setRGB(1, 1, 1));
    this.tacticalRingInst.count = 0;
    this.tacticalRingInst.visible = false;
    this.scene.add(this.tacticalRingInst);

    // Pooled Expanding Fireball Blast Spheres (barrels & grenades, 0 DC when idle)
    const blastBallGeo = new IcosahedronGeometry(1, 1);
    const blastBallMat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.blastBallInst = new InstancedMesh(blastBallGeo, blastBallMat, MAX_BLAST_BALLS);
    this.blastBallInst.name = 'explosion_fireballs';
    this.blastBallInst.frustumCulled = false;
    this.blastBallInst.renderOrder = 17;
    this.blastBallInst.setColorAt(0, _color.setRGB(1, 0.5, 0.15));
    this.blastBallInst.count = 0;
    this.blastBallInst.visible = false;
    this.scene.add(this.blastBallInst);
    for (let i = 0; i < MAX_BLAST_BALLS; i++) {
      this.transientBlasts.push({
        active: false,
        x: 0,
        z: 0,
        radius: 3.5,
        age: 0,
        maxAge: 0.45,
      });
    }

    // Pooled Flickering Snow Campfire Flames (0 DC on maps without campfires)
    const flamePartA = new BoxGeometry(0.32, 0.56, 0.14);
    flamePartA.translate(0, 0.28, 0);
    const flamePartB = new BoxGeometry(0.14, 0.48, 0.32);
    flamePartB.translate(0, 0.24, 0);
    const flameGeo = mergeGeometries([flamePartA, flamePartB]);
    const flameMat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.campfireFlameInst = new InstancedMesh(flameGeo, flameMat, MAX_CAMPFIRE_FLAMES);
    this.campfireFlameInst.name = 'campfire_flames';
    this.campfireFlameInst.frustumCulled = false;
    this.campfireFlameInst.renderOrder = 14;
    this.campfireFlameInst.setColorAt(0, _color.setRGB(1.0, 0.62, 0.16));
    this.campfireFlameInst.count = 0;
    this.campfireFlameInst.visible = false;
    this.scene.add(this.campfireFlameInst);

    // Boss Sniper Laser Sight / Charge Corridor Beam (+1 DC only during active boss telegraph, FrontSide upward!)
    const bossLaserGeo = new PlaneGeometry(1, 1);
    bossLaserGeo.rotateX(-Math.PI * 0.5);
    bossLaserGeo.translate(0.5, 0, 0);
    this.bossLaserMat = new MeshBasicMaterial({
      color: 0xff2222,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: FrontSide,
    });
    this.bossLaserMesh = new Mesh(bossLaserGeo, this.bossLaserMat);
    this.bossLaserMesh.name = 'boss_telegraph_laser';
    this.bossLaserMesh.frustumCulled = false;
    this.bossLaserMesh.renderOrder = 17;
    this.bossLaserMesh.visible = false;
    this.scene.add(this.bossLaserMesh);

    // Mobile Touch 3D Ground Aim Guide Beam (+1 DC only when touch aiming, FrontSide upward!)
    const aimGuideGeo = new PlaneGeometry(1, 0.38);
    aimGuideGeo.rotateX(-Math.PI * 0.5);
    aimGuideGeo.translate(0.5, 0, 0);
    this.aimGuideMat = new MeshBasicMaterial({
      map: this.textures.aimGuideBeam,
      color: 0xf4faff,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      side: FrontSide,
    });
    this.aimGuideMesh = new Mesh(aimGuideGeo, this.aimGuideMat);
    this.aimGuideMesh.name = 'touch_aim_guide_beam';
    this.aimGuideMesh.position.y = 0.08;
    this.aimGuideMesh.frustumCulled = false;
    this.aimGuideMesh.renderOrder = 16;
    this.aimGuideMesh.visible = false;
    this.scene.add(this.aimGuideMesh);

    // Pre-allocated Shotgun Translucent Fan Coverage Mesh (uses Core castAimRay per ray, 0 wall bleed, FrontSide upward winding!)
    this.shotgunFanPositions = new Float32Array(FAN_RAY_SEGMENTS * 3 * 3);
    const shotgunFanGeo = new BufferGeometry();
    this.shotgunFanPosAttr = new BufferAttribute(this.shotgunFanPositions, 3);
    shotgunFanGeo.setAttribute('position', this.shotgunFanPosAttr);
    shotgunFanGeo.setDrawRange(0, 0);
    this.shotgunFanMat = new MeshBasicMaterial({
      color: 0xf4faff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: FrontSide,
    });
    this.shotgunFanMesh = new Mesh(shotgunFanGeo, this.shotgunFanMat);
    this.shotgunFanMesh.name = 'shotgun_aim_fan';
    this.shotgunFanMesh.frustumCulled = false;
    this.shotgunFanMesh.renderOrder = 16;
    this.shotgunFanMesh.visible = false;
    this.scene.add(this.shotgunFanMesh);

    // Mobile Touch Orange-Red Diamond Lock-On Reticle (+1 DC only when enemy locked & visible, FrontSide upward!)
    const lockReticleGeo = new PlaneGeometry(1.56, 1.56);
    lockReticleGeo.rotateX(-Math.PI * 0.5);
    this.lockReticleMat = new MeshBasicMaterial({
      map: this.textures.lockReticle,
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      side: FrontSide,
    });
    this.lockReticleMesh = new Mesh(lockReticleGeo, this.lockReticleMat);
    this.lockReticleMesh.name = 'touch_lock_reticle';
    this.lockReticleMesh.position.y = 0.09;
    this.lockReticleMesh.frustumCulled = false;
    this.lockReticleMesh.renderOrder = 17;
    this.lockReticleMesh.visible = false;
    this.scene.add(this.lockReticleMesh);

    // Build initial map geometry, ground, roofs, doors, grass & extract zones
    this.rebuildMap(map);
  }

  resize(width: number, height: number, dpr: number): void {
    if (this.disposed) return;
    this.host.width = Math.max(1, width);
    this.host.height = Math.max(1, height);
    this.host.dpr = dpr || 1;
    this.camera.aspect = this.host.width / this.host.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.getEffectivePixelRatio());
    this.renderer.setSize(this.host.width, this.host.height, false);
  }

  getQualityTier(): RenderQualityTier {
    return this.qualityTier;
  }

  getEffectivePixelRatio(): number {
    return this.qualityTier === 'balanced' ? 1 : Math.min(this.host.dpr || 1, 1.5);
  }

  getShadowMapType(): unknown {
    return this.renderer.shadowMap.type;
  }

  setQualityTier(tier: RenderQualityTier): void {
    if (this.disposed || this.qualityTier === tier) return;
    this.qualityTier = tier;
    this.renderer.shadowMap.type = tier === 'balanced' ? PCFShadowMap : PCFSoftShadowMap;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.setPixelRatio(this.getEffectivePixelRatio());
    this.renderer.setSize(this.host.width, this.host.height, false);
    this.scene.traverse((obj) => {
      const maybeMesh = obj as Mesh;
      const mat = maybeMesh.material;
      if (Array.isArray(mat)) {
        for (let i = 0; i < mat.length; i += 1) {
          mat[i]!.needsUpdate = true;
        }
      } else if (mat) {
        mat.needsUpdate = true;
      }
    });
  }

  updateAdaptiveQuality(
    dtSec: number,
    activeRaid: boolean,
    measuredFps = this.fpsSmooth,
    fromExternalHost = true,
  ): RenderQualityTier {
    if (fromExternalHost) {
      this.externalQualityDriven = true;
    }
    if (this.disposed || this.qualityTier === 'balanced') {
      return this.qualityTier;
    }
    if (!activeRaid) {
      this.lowFpsAccumSec = 0;
      return this.qualityTier;
    }
    if (measuredFps < ADAPTIVE_QUALITY_FPS_THRESHOLD) {
      this.lowFpsAccumSec += clamp(dtSec, 0, 0.25);
      if (this.lowFpsAccumSec >= ADAPTIVE_QUALITY_HOLD_SEC) {
        this.setQualityTier('balanced');
      }
    } else {
      this.lowFpsAccumSec = Math.max(0, this.lowFpsAccumSec - Math.max(0, dtSec) * 2);
    }
    return this.qualityTier;
  }

  /**
   * Projects screen/canvas logical coordinates to world ground plane (y = 0).
   * Single-pass offset subtraction via platform.getViewportMetrics() prevents double-offset bugs.
   */
  screenToWorld(clientX: number, clientY: number): Vec2 {
    const metrics = this.platform.getViewportMetrics();
    const w = Math.max(1, metrics.width || this.host.width || 1);
    const h = Math.max(1, metrics.height || this.host.height || 1);
    const ox = metrics.offsetLeft ?? 0;
    const oy = metrics.offsetTop ?? 0;
    _ndc.set(
      ((clientX - ox) / w) * 2 - 1,
      -(((clientY - oy) / h) * 2 - 1),
    );
    this.raycaster.setFromCamera(_ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(_groundPlane, _rayHit);
    if (!hit || !Number.isFinite(hit.x) || !Number.isFinite(hit.z)) {
      return { x: this.camFocusX, z: this.camFocusZ };
    }
    return { x: hit.x, z: hit.z };
  }

  /**
   * Projects a 3D world point to logical canvas coordinates (used for crit red-gold X on touch & PC).
   */
  worldToScreen(wx: number, wy: number, wz: number): { x: number; y: number; visible: boolean } {
    const metrics = this.platform.getViewportMetrics();
    const w = Math.max(1, metrics.width || this.host.width || 1);
    const h = Math.max(1, metrics.height || this.host.height || 1);
    _projVec.set(wx, wy, wz).project(this.camera);
    const visible =
      _projVec.z >= -1 &&
      _projVec.z <= 1 &&
      _projVec.x >= -1.15 &&
      _projVec.x <= 1.15 &&
      _projVec.y >= -1.15 &&
      _projVec.y <= 1.15;
    const x = (_projVec.x * 0.5 + 0.5) * w;
    const y = (-_projVec.y * 0.5 + 0.5) * h;
    return { x, y, visible };
  }

  /**
   * Attaches or detaches a 2D offscreen HUD canvas composited as a single orthographic fullscreen Quad (+1 DC).
   * Designed for WeChat MiniGame zero-DOM HUD rendering.
   */
  setHudOverlayCanvas(canvas: OffscreenCanvasLike | null): void {
    if (this.disposed) return;

    if (this.hudOverlayTex) {
      this.hudOverlayTex.dispose();
      this.hudOverlayTex = null;
    }

    if (!canvas) {
      if (this.hudOverlayMesh && this.hudScene) {
        this.hudScene.remove(this.hudOverlayMesh);
        this.hudOverlayMesh.geometry.dispose();
        (this.hudOverlayMesh.material as MeshBasicMaterial).dispose();
        this.hudOverlayMesh = null;
      }
      return;
    }

    const tex = new CanvasTexture(canvas as unknown as HTMLCanvasElement);
    tex.magFilter = LinearFilter;
    tex.minFilter = LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = SRGBColorSpace;
    tex.needsUpdate = true;
    this.hudOverlayTex = tex;

    if (!this.hudScene) {
      this.hudScene = new Scene();
      this.hudCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    }

    if (!this.hudOverlayMesh) {
      const quadGeo = new PlaneGeometry(2, 2);
      const quadMat = new MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      this.hudOverlayMesh = new Mesh(quadGeo, quadMat);
      this.hudOverlayMesh.name = 'wechat_hud_overlay_quad';
      this.hudOverlayMesh.frustumCulled = false;
      this.hudScene.add(this.hudOverlayMesh);
    } else {
      const mat = this.hudOverlayMesh.material as MeshBasicMaterial;
      mat.map = tex;
      mat.needsUpdate = true;
    }
  }

  markHudOverlayDirty(): void {
    if (this.hudOverlayTex) {
      this.hudOverlayTex.needsUpdate = true;
    }
  }

  /**
   * Configures Brawl-Stars style mobile 3D ground aim guide beam / shotgun fan & diamond lock-on reticle.
   * Pass null or active=false to hide completely (0 extra Draw Calls when inactive).
   */
  setTouchAimGuide(state: TouchAimGuideState | null): void {
    if (this.disposed) return;
    if (!state || !state.active) {
      this.touchAimGuide = null;
      this.aimGuideMesh.visible = false;
      this.shotgunFanMesh.visible = false;
      this.lockReticleMesh.visible = false;
      return;
    }
    this.touchAimGuide = {
      active: state.active,
      firing: state.firing,
      dirX: state.dirX,
      dirZ: state.dirZ,
      lockedEnemyId: state.lockedEnemyId,
      cancelled: state.cancelled,
      weaponId: state.weaponId,
      spreadDeg: state.spreadDeg,
    };
  }

  /**
   * Ergonomic aim guide toggle supporting shotgun fan spread & right-stick cancel gray state.
   * Backward-compatible: callers may pass just `setAimGuide(true)` or `setAimGuide(false)`.
   */
  setAimGuide(enabled: boolean, options?: AimGuideOptions): void {
    if (this.disposed) return;
    if (!enabled) {
      this.touchAimGuide = null;
      this.aimGuideMesh.visible = false;
      this.shotgunFanMesh.visible = false;
      this.lockReticleMesh.visible = false;
      return;
    }
    const prev = this.touchAimGuide;
    this.touchAimGuide = {
      active: true,
      firing: options?.firing ?? prev?.firing ?? false,
      dirX: options?.dirX ?? prev?.dirX ?? 0,
      dirZ: options?.dirZ ?? prev?.dirZ ?? 0,
      lockedEnemyId: options?.lockedEnemyId !== undefined ? options.lockedEnemyId : (prev?.lockedEnemyId ?? null),
      cancelled: options?.cancelled ?? false,
      weaponId: options?.weaponId,
      spreadDeg: options?.spreadDeg,
    };
  }

  rebuildMap(map: MapDef): void {
    this.disposeMapResources();
    this.currentMapDef = map;
    this.fovMask.rebuildBounds(map);

    const isHideout = map.mode === 'hideout';
    const theme = MAP_VISUAL_THEMES[map.id] ?? MAP_VISUAL_THEMES.bus_alley;
    this.currentTheme = theme;
    this.scene.fog = null;

    // Collect snow campfire coordinates for lightweight animated flame instancing
    this.campfires = [];
    for (let i = 0; i < map.obstacles.length && this.campfires.length < MAX_CAMPFIRE_FLAMES; i++) {
      const o = map.obstacles[i]!;
      if (o.kind === 'campfire') {
        this.campfires.push({ x: o.x, z: o.z });
      }
    }

    // Distinct per-biome sun temperature, sky/ground bounce, exposure & FOV dark-zone hue
    (this.scene.background as Color).setHex(theme.bgHex);
    this.sunLight.color.setHex(theme.sunHex);
    this.sunLight.intensity = theme.sunIntensity;
    this.hemiLight.color.setHex(theme.hemiSkyHex);
    this.hemiLight.groundColor.setHex(theme.hemiGroundHex);
    this.hemiLight.intensity = theme.hemiIntensity;
    this.renderer.toneMappingExposure = theme.exposure;
    this.fovMask.setTheme(theme.fovShadowHex, theme.fovShadowOpacity);
    this.containerMat.emissive.setRGB(0, 0, 0);
    this.containerMat.emissiveIntensity = 0;

    // 1. Unified POT low-frequency pixel ground mesh with feathered biome AO (1 DC)
    const groundTex = createGroundMapTexture(map, (w, h) => this.platform.createOffscreenCanvas(w, h));
    const groundGeo = new PlaneGeometry(map.width, map.depth);
    groundGeo.rotateX(-Math.PI * 0.5);
    const groundMat = new MeshStandardMaterial({
      map: groundTex,
      roughness: 0.94,
      metalness: 0.0,
    });
    this.groundMesh = new Mesh(groundGeo, groundMat);
    this.groundMesh.name = 'ground_plane';
    this.groundMesh.receiveShadow = true;
    this.groundMesh.renderOrder = 0;
    this.scene.add(this.groundMesh);

    // Outer biome perimeter skirt (64x64 POT tiled texture at y = -0.015, scaled generously for 88x64m maps!)
    const skirtW = Math.max(map.width + 96, map.width * 2.1);
    const skirtD = Math.max(map.depth + 96, map.depth * 2.1);
    const skirtGeo = new PlaneGeometry(skirtW, skirtD);
    skirtGeo.rotateX(-Math.PI * 0.5);
    const outerTex = this.textures[theme.outerFloorKey];
    outerTex.repeat.set(Math.max(10, Math.round(skirtW / 4)), Math.max(10, Math.round(skirtD / 4)));
    outerTex.needsUpdate = true;
    const skirtMat = new MeshStandardMaterial({
      map: outerTex,
      roughness: map.id === 'freight_yard' ? 0.62 : 0.96,
      metalness: map.id === 'freight_yard' ? 0.12 : 0.0,
    });
    const skirtMesh = new Mesh(skirtGeo, skirtMat);
    skirtMesh.name = 'outer_forest_skirt';
    skirtMesh.position.y = -0.015;
    skirtMesh.receiveShadow = true;
    skirtMesh.renderOrder = -1;
    this.skirtMesh = skirtMesh;
    this.groundMesh.add(skirtMesh);

    // 2. Material-batched biome-specific static obstacles (256x256 POT atlas per MapId, +0 extra DC!)
    this.mapStaticAtlas = createStaticWorldAtlas(map.id, (w, h) => this.platform.createOffscreenCanvas(w, h));
    this.staticWorld = buildStaticWorld(
      map,
      this.textures,
      this.grassUniforms.uPlayerPos,
      this.peekCamPosUniform,
      this.mapStaticAtlas,
    );
    this.scene.add(this.staticWorld.group);

    // 2b. Compact 4-station hideout miniature props (stash w/ peek-dither canopy, workbench, deploy gate, old wood mirror)
    if (isHideout && map.stations.length > 0) {
      this.hideoutStations = buildHideoutStations(
        map.stations,
        this.textures,
        this.grassUniforms.uPlayerPos,
        this.peekCamPosUniform,
      );
      this.scene.add(this.hideoutStations.group);
    }

    // 3. 4x4 Bayer dither-fade roofs (biome-skinned per MapId, +0 extra DC!)
    this.roofRigs = buildRoofRigs(map.roofZones, this.textures, map.id);
    for (let i = 0; i < this.roofRigs.length; i++) {
      this.scene.add(this.roofRigs[i]!.mesh);
    }

    // 4. Swingable industrial iron doors
    for (let i = 0; i < map.doors.length; i++) {
      const rig = buildDoorRig(map.doors[i]!, this.textures);
      this.doorRigs.set(rig.id, rig);
      this.scene.add(rig.root);
    }

    // 5. Wind-swaying & player-parting pixel grass InstancedMesh with root-dark -> tip-warm gradient (1 DC!)
    this.grassMesh = this.buildGrassField(map);
    if (this.grassMesh) {
      this.scene.add(this.grassMesh);
    }

    // 6. Extraction zone glowing soft discs + rotating emerald rings
    for (let i = 0; i < map.extractionZones.length && i < MAX_EXTRACT_ZONES; i++) {
      const ez = map.extractionZones[i]!;
      this.extractVisuals.push({
        id: ez.id,
        x: ez.x,
        z: ez.z,
        radius: ez.radius,
        rotY: i * 1.1,
      });
    }
    this.extractDiscInst.count = this.extractVisuals.length;
    this.extractDiscInst.visible = this.extractVisuals.length > 0;

    // Reset camera, companion gosling (teleport cleanly beside spawn), dynamic rigs, particles & wall bullet holes
    this.camInitialized = false;
    this.petInitialized = false;
    this.petCelebrateTimer = 0;
    this.petFlinchTimer = 0;
    this.petLastSafeboxCount = -1;
    this.petLastGoldGlow = -1;
    this.petVx = 0;
    this.petVz = 0;
    this.petYaw = 0;
    this.petX = map.playerSpawn.x - 0.98;
    this.petZ = map.playerSpawn.z - 0.93;
    this.companionGosling.mesh.visible = true;
    this.companionGosling.mesh.position.set(this.petX, 0, this.petZ);
    this.companionGosling.mesh.rotation.set(0, 0, 0);
    this.companionGosling.mesh.scale.set(1, 1, 1);
    this.companionGosling.setGoldGlow(0);
    this.clearEnemies();
    this.clearParticles();
    this.clearBulletHoles();
  }

  private buildGrassField(map: MapDef): InstancedMesh | null {
    // South Port (concrete harbor) & Desert Depot (red-earth sand) have ZERO green grass => skip entirely (-1 DC!)
    if (map.id === 'freight_yard' || map.id === 'desert_depot') {
      return null;
    }

    const isSnowMap = map.id === 'snow_outpost';
    // 3 solid low-poly tapered blades merged into 1 tuft (ZERO alpha-mipmap black fringe!)
    const blade1 = new BoxGeometry(0.08, 0.28, 0.08);
    blade1.translate(-0.08, 0.14, 0.02);
    blade1.rotateZ(0.18);
    const blade2 = new BoxGeometry(0.09, 0.34, 0.09);
    blade2.translate(0.0, 0.17, -0.03);
    blade2.rotateX(-0.12);
    const blade3 = new BoxGeometry(0.08, 0.24, 0.08);
    blade3.translate(0.09, 0.12, 0.04);
    blade3.rotateZ(-0.22);
    const tuftGeo = mergeGeometries([blade1, blade2, blade3]);
    // Point grass normals upward so all blades catch biome light cleanly
    const nAttr = tuftGeo.getAttribute('normal');
    if (nAttr) {
      for (let i = 0; i < nAttr.count; i++) {
        nAttr.setXYZ(i, 0, 1, 0);
      }
      nAttr.needsUpdate = true;
    }

    const grassMat = new MeshStandardMaterial({
      color: isSnowMap ? 0x8fa0ad : 0x6f8f46,
      roughness: 0.94,
      metalness: 0.0,
      depthWrite: false, // Allows exact ground FOV mask (renderOrder 11-12) to shade dark-zone grass cleanly!
    });

    const uTime = this.grassUniforms.uTime;
    const uPlayerPos = this.grassUniforms.uPlayerPos;
    const rootTint = isSnowMap ? 'vec3(0.54, 0.62, 0.70)' : 'vec3(0.42, 0.48, 0.34)';
    const tipTint = isSnowMap ? 'vec3(1.06, 1.12, 1.18)' : 'vec3(1.12, 1.08, 0.88)';

    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.uniforms.uPlayerPos = uPlayerPos;
      shader.vertexShader =
        `uniform float uTime;\nuniform vec3 uPlayerPos;\nvarying float vGrassTip;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n` +
            `float tipFactor = clamp(position.y / 0.34, 0.0, 1.0);\n` +
            `vGrassTip = tipFactor;\n` +
            `vec4 instWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);\n` +
            `float wind = sin(uTime * 2.1 + instWorld.x * 0.65 + instWorld.z * 0.48) * 0.085;\n` +
            `transformed.x += wind * tipFactor * tipFactor;\n` +
            `vec2 fromPlayer = instWorld.xz - uPlayerPos.xz;\n` +
            `float pDist = length(fromPlayer);\n` +
            `float push = (1.0 - smoothstep(0.18, 1.2, pDist)) * tipFactor;\n` +
            `vec2 pushDir = pDist > 0.001 ? fromPlayer / pDist : vec2(1.0, 0.0);\n` +
            `transformed.x += pushDir.x * push * 0.28;\n` +
            `transformed.z += pushDir.y * push * 0.28;\n` +
            `transformed.y -= push * 0.11;\n`,
        );
      shader.fragmentShader =
        `varying float vGrassTip;\n` +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>\n` +
            `diffuseColor.rgb *= mix(${rootTint}, ${tipTint}, vGrassTip);\n`,
        );
    };
    grassMat.customProgramCacheKey = () => (isSnowMap ? 'goose-wind-part-grass-snow-v2' : 'goose-wind-part-grass-v2');

    // Cap instance counts strictly <= GRASS_TUFT_COUNT even on 88m x 64m large maps; snow_outpost uses ultra-sparse frosted reeds
    const maxTufts = map.mode === 'hideout' ? 110 : isSnowMap ? 110 : GRASS_TUFT_COUNT;
    const inst = new InstancedMesh(tuftGeo, grassMat, maxTufts);
    inst.name = 'wind_grass_field';
    inst.frustumCulled = false;
    inst.receiveShadow = true;
    inst.castShadow = false;
    inst.renderOrder = 2;

    const halfW = map.width * 0.5 - 1.0;
    const halfD = map.depth * 0.5 - 1.0;
    let placed = 0;
    let attempt = 1;

    while (placed < maxTufts && attempt < maxTufts * 16) {
      const rx = detRand(attempt * 3 + 11);
      const rz = detRand(attempt * 5 + 29);
      const rr = detRand(attempt * 7 + 47);
      const rs = detRand(attempt * 11 + 61);
      attempt++;

      const wx = -halfW + rx * halfW * 2;
      const wz = -halfD + rz * halfD * 2;

      if (map.getSurfaceAt(wx, wz) !== 'grass') {
        continue;
      }

      // Skip obstacle footprints (keep grass tucked organically right around obstacle bases)
      let blocked = false;
      for (let i = 0; i < map.obstacles.length; i++) {
        const o = map.obstacles[i]!;
        const pad = o.kind === 'pine_tree' ? 0.15 : 0.35;
        if (
          Math.abs(wx - o.x) < o.halfW + pad &&
          Math.abs(wz - o.z) < o.halfD + pad
        ) {
          blocked = true;
          break;
        }
      }
      if (!blocked && map.stations.length > 0) {
        for (let i = 0; i < map.stations.length; i++) {
          const st = map.stations[i]!;
          if (Math.hypot(wx - st.x, wz - st.z) < 1.6) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) continue;

      _dummy.position.set(wx, 0, wz);
      _dummy.rotation.set(0, rr * Math.PI, 0);
      const s = (isSnowMap ? 0.62 : 0.78) + rs * (isSnowMap ? 0.36 : 0.52);
      _dummy.scale.set(s, s * (0.85 + rx * 0.35), s);
      _dummy.updateMatrix();
      inst.setMatrixAt(placed, _dummy.matrix);

      // Subtle biome-matched tint variation per tuft
      if (isSnowMap) {
        _color.setRGB(0.84 + rs * 0.14, 0.90 + rr * 0.1, 0.94 + rx * 0.08);
      } else {
        _color.setRGB(0.92 + rs * 0.16, 0.94 + rr * 0.12, 0.88 + rx * 0.1);
      }
      inst.setColorAt(placed, _color);
      placed++;
    }

    inst.count = placed;
    inst.visible = placed > 0;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) {
      inst.instanceColor.needsUpdate = true;
    }
    return inst;
  }

  sync(snapshot: WorldSnapshot, events: readonly SimEvent[], dt: number): void {
    if (this.disposed) return;
    const safeDt = clamp(dt, 0, 0.05);
    this.inActiveRaid =
      this.currentMapDef.mode === 'raid' && snapshot.phase === 'playing' && dt > 0;
    const p = snapshot.player;

    this.grassUniforms.uTime.value = snapshot.timeSec;
    this.grassUniforms.uPlayerPos.value.set(p.x, 0, p.z);

    // 1. Update exact 2D Visibility Polygon Stencil FOV mask (disabled automatically in hideout)
    this.fovMask.update(snapshot.visibility);

    // 2. Process deterministic combat & foley visual events
    this.consumeEvents(snapshot, events);

    // 3. Update Hero Grumpy Goose + 2nd-order damped neck + delayed helmet spring physics
    this.updatePlayerGoose(snapshot, safeDt);

    // 3a. Update 3D Companion Safebox Gosling (spring-damped left-rear follow, celebration & gold shimmer)
    this.updateCompanionGosling(snapshot, safeDt);

    // 3b. Update Hideout 3-Station Proximity Micro-Animations (within 2.3m, zero sky beams)
    this.updateHideoutStations(snapshot, safeDt);

    // 4. Update Doors (including golden vault lock visibility)
    for (let i = 0; i < snapshot.doors.length; i++) {
      const d = snapshot.doors[i]!;
      const rig = this.doorRigs.get(d.id);
      if (rig) {
        const swing = d.openAnim * 1.65; // ~95 degrees open
        rig.hinge.rotation.y = rig.axis === 'z' ? -swing : swing;
        if (rig.lockBadge) {
          rig.lockBadge.visible = Boolean(d.lockedKeyId && !d.unlocked && !d.open);
        }
      }
    }

    // 5. Update 4x4 Bayer Dither-Fade Roofs (T-P0-5: early smooth 0.24s fade when inside OR <= 2.4m of an open door!)
    for (let i = 0; i < this.roofRigs.length; i++) {
      const roof = this.roofRigs[i]!;
      let nearOpenDoor = false;
      if (p.insideRoofZoneId !== roof.id) {
        for (let di = 0; di < snapshot.doors.length; di++) {
          const d = snapshot.doors[di]!;
          if (!d.open && d.openAnim <= 0.18) continue;
          // Match doors belonging to or abutting this roof footprint (within 1.8m of roof AABB)
          const clampedX = clamp(d.x, roof.minX, roof.maxX);
          const clampedZ = clamp(d.z, roof.minZ, roof.maxZ);
          if (Math.hypot(d.x - clampedX, d.z - clampedZ) <= 1.8) {
            if (Math.hypot(p.x - d.x, p.z - d.z) <= ROOF_DOOR_PEEK_DIST) {
              nearOpenDoor = true;
              break;
            }
          }
        }
      }
      const targetFade = p.insideRoofZoneId === roof.id || nearOpenDoor ? 0.99 : 0.0;
      const step = safeDt / 0.24; // Smooth 0.24s 4x4 Bayer dissolve & return
      if (roof.currentFade < targetFade) {
        roof.currentFade = Math.min(targetFade, roof.currentFade + step);
      } else {
        roof.currentFade = Math.max(targetFade, roof.currentFade - step);
      }
      roof.uniforms.uFade.value = roof.currentFade;
    }

    // 6. Update Instanced Loot Containers (base + hinged lid)
    this.updateContainers(snapshot);

    // Reset per-frame unified tactical ring & fireball pools before highlights, enemies, barrels & grenades populate them
    this.tacticalRingCount = 0;
    this.blastBallCount = 0;
    this.bossLaserMesh.visible = false;

    // 6b. Wave 4 Interactable Container Warm-Gold Proximity Highlight Ring (+0 extra DC, reuses tacticalRingInst!)
    if (p.alive && snapshot.interactPrompt?.kind === 'container') {
      const breath = 0.5 + 0.5 * Math.sin(snapshot.timeSec * 4.2);
      const ringRadius = 1.08 + breath * 0.14; // Softly breathes around ~1.15m
      const glow = 0.80 + breath * 0.20;
      this.pushTacticalRing(
        snapshot.interactPrompt.x,
        0.055,
        snapshot.interactPrompt.z,
        ringRadius,
        1.0 * glow,
        0.80 * glow,
        0.24 * glow,
      );
    }

    // 7. Update Enemies, Bosses, Boss Telegraphs & Dynamic Shadows (STRICT anti-leak!)
    this.updateEnemiesAndShadows(snapshot, safeDt);

    // 7b. Update Explosive Barrels, Thrown Grenades, Blast Fireballs, Threat Sound Ripples & Campfire Flames
    this.updateBarrelsAndGrenades(snapshot, safeDt);
    this.updateRipples(snapshot);
    this.flushTacticalPools();
    this.updateCampfireFlames(snapshot, safeDt);

    // 8. Update Extraction Zones, Muzzle Flash, Touch Aim Guide, Unified Combat Particles/Tracers/Feathers & Storm Atmosphere
    this.updateExtractionVisuals(snapshot, safeDt);
    this.updateMuzzleEffects(safeDt);
    this.updateTouchAimGuide(snapshot);
    this.updateParticles(snapshot, safeDt);
    this.updateAtmosphere(snapshot, safeDt);

    // 9. Update Miniature Telephoto Camera, Snapped Shadow Frustum & Foreground Peek Ray Camera Pos
    this.updateCameraAndSun(snapshot, safeDt);
  }

  private updateHideoutStations(snapshot: WorldSnapshot, dt: number): void {
    if (!this.hideoutStations) return;
    const p = snapshot.player;
    const items = this.hideoutStations.items;
    const blendSpeed = clamp(dt * 7.5, 0, 1);

    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      const dist = Math.hypot(p.x - item.x, p.z - item.z);
      const target = dist < STATION_PROXIMITY_DIST ? 1.0 : 0.0;
      item.proximity = lerp(item.proximity, target, blendSpeed);

      if (item.kind === 'stash' && item.animPivot) {
        // Stash upper lid gently lifts 18 deg (0.314 rad) when player walks near
        item.animPivot.rotation.x = -item.proximity * 0.314;
      } else if (item.kind === 'workbench' && item.glowMat) {
        // Desk lamp breathes warmly when player approaches
        const breath = 0.5 + 0.5 * Math.sin(snapshot.timeSec * 3.6);
        item.glowMat.emissiveIntensity = 0.72 + item.proximity * (0.48 + breath * 0.32);
      } else if (item.kind === 'mirror' && item.glowMat) {
        // Old Wooden Mirror softly glints sky-blue sheen when goose approaches < 2.3m (T-P1-4)
        const glint = 0.5 + 0.5 * Math.sin(snapshot.timeSec * 4.2);
        item.glowMat.emissiveIntensity = 0.16 + item.proximity * (0.36 + glint * 0.28);
      } else if (item.kind === 'merchant') {
        // Cool sunglasses Black-Market Merchant Goose nods & turns subtly toward player + lantern breathes
        if (item.animPivot) {
          const idleBob = Math.sin(snapshot.timeSec * 2.6) * 0.03;
          item.animPivot.position.y = 0.22 + idleBob + item.proximity * 0.04;
          item.animPivot.rotation.y = 0.72 + Math.sin(snapshot.timeSec * 3.1) * 0.06 * item.proximity;
        }
        if (item.glowMat) {
          const pulse = 0.5 + 0.5 * Math.sin(snapshot.timeSec * 3.4);
          item.glowMat.emissiveIntensity = 0.76 + pulse * 0.22 + item.proximity * 0.45;
        }
      } else if (item.kind === 'deploy_gate') {
        // Right steel gate leaf swings gently ajar 22 deg (0.384 rad) + emerald signal breathes
        if (item.animPivot) {
          item.animPivot.rotation.y = item.proximity * 0.384;
        }
        if (item.glowMat) {
          const pulse = 0.5 + 0.5 * Math.sin(snapshot.timeSec * 3.2);
          item.glowMat.emissiveIntensity = 0.78 + pulse * 0.25 + item.proximity * 0.55;
        }
      }
    }
  }

  private consumeEvents(snapshot: WorldSnapshot, events: readonly SimEvent[]): void {
    const p = snapshot.player;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      switch (ev.type) {
        case 'shot_fired': {
          const nearPlayer = Math.hypot(ev.x - p.x, ev.z - p.z) < 22;
          const nearPet = Math.hypot(ev.x - this.petX, ev.z - this.petZ) < 18;
          if (ev.isPlayer || nearPet) {
            this.petFlinchTimer = Math.max(this.petFlinchTimer, ev.isPlayer ? 0.18 : 0.24);
          }
          if (ev.isPlayer || (!ev.occluded && nearPlayer)) {
            const cos = Math.cos(ev.yaw);
            const sin = Math.sin(ev.yaw);
            const mx = ev.x + cos * 0.85 - sin * 0.25;
            const mz = ev.z + sin * 0.85 + cos * 0.25;

            const isShotgun = ev.weaponId === 'pump_shotgun';
            const isDmr = ev.weaponId === 'dmr';
            const isSmg = ev.weaponId === 'smg';
            const silenced = Boolean(ev.silenced);
            if (ev.isPlayer) {
              this.muzzleFlashPos.set(mx, 0.72, mz);
              this.muzzleFlashYaw = ev.yaw;
              this.muzzleFlashScale = silenced ? 0.45 : isShotgun ? 1.38 : isDmr ? 1.24 : isSmg ? 0.82 : 1.0;
              this.muzzleFlashTimer = silenced ? 0.028 : isShotgun ? 0.055 : 0.045;

              // Reusable single PointLight flashes nearby bus & yellow container (muted when silenced)
              this.triggerMuzzleLight(
                mx,
                0.95,
                mz,
                0xffb85c,
                silenced ? 1.6 : isShotgun ? 7.2 : isDmr ? 6.6 : 5.8,
                silenced ? 0.032 : 0.055,
              );

              // Crisp opposite camera kick + neck kickback scaled per weapon class
              const kick = isShotgun ? 0.21 : isDmr ? 0.19 : isSmg ? 0.08 : 0.14;
              this.camKickX -= cos * kick;
              this.camKickZ -= sin * kick;
              this.neckPitchVel -= isShotgun ? 3.4 : isDmr ? 3.0 : isSmg ? 1.4 : 2.4;
            } else {
              this.triggerMuzzleLight(mx, 0.9, mz, 0xffb85c, silenced ? 1.2 : 3.6, 0.045);
            }

            // Eject spinning brass rifle casing OR crimson 12-gauge shotgun hull to the right side!
            const rightX = -sin;
            const rightZ = cos;
            this.spawnCubeParticle({
              x: ev.x + cos * 0.35 + rightX * 0.28,
              y: 0.76,
              z: ev.z + sin * 0.35 + rightZ * 0.28,
              vx: rightX * (1.9 + this.nextRand() * 1.1) - cos * 0.5,
              vy: 2.3 + this.nextRand() * 0.9,
              vz: rightZ * (1.9 + this.nextRand() * 1.1) - sin * 0.5,
              sx: isShotgun ? 0.11 : 0.09,
              sy: isShotgun ? 0.055 : 0.04,
              sz: isShotgun ? 0.055 : 0.04,
              gravity: 15.5,
              bounce: 0.45,
              maxAge: 0.85,
              r: isShotgun ? 0.86 : 0.93,
              g: isShotgun ? 0.22 : 0.76,
              b: isShotgun ? 0.18 : 0.32,
            });
          }
          break;
        }

        case 'hit_wall': {
          // Stamp persistent wall/crate bullet-hole decal into 24-slot pool (+1 DC, V6 / F3)
          this.stampBulletHole(ev.x, ev.z, ev.nx, ev.nz);

          // Crisp unmistakable material sparks vs brick/wood debris (V10 first-shot clarity!)
          const count = ev.material === 'metal' ? 8 : 6;
          for (let k = 0; k < count; k++) {
            const spreadA = (this.nextRand() - 0.5) * 1.5;
            const baseAng = Math.atan2(ev.nz, ev.nx) + spreadA;
            const spd = ev.material === 'metal' ? 3.2 + this.nextRand() * 3.8 : 1.6 + this.nextRand() * 2.4;
            const isMetal = ev.material === 'metal';
            const isWood = ev.material === 'wood';
            this.spawnCubeParticle({
              kind: isMetal ? 'spark' : 'default',
              x: ev.x + ev.nx * 0.06,
              y: 0.7 + (this.nextRand() - 0.5) * 0.22,
              z: ev.z + ev.nz * 0.06,
              vx: Math.cos(baseAng) * spd,
              vy: isMetal ? 2.1 + this.nextRand() * 2.6 : 1.5 + this.nextRand() * 1.8,
              vz: Math.sin(baseAng) * spd,
              sx: isMetal ? 0.07 : 0.09,
              sy: isMetal ? 0.07 : 0.09,
              sz: isMetal ? 0.14 : 0.09,
              gravity: isMetal ? 12.0 : 14.0,
              bounce: isMetal ? 0.55 : 0.25,
              maxAge: isMetal ? 0.32 + this.nextRand() * 0.18 : 0.42 + this.nextRand() * 0.22,
              r: isMetal ? 1.0 : isWood ? 0.74 : 0.72,
              g: isMetal ? 0.82 : isWood ? 0.55 : 0.66,
              b: isMetal ? 0.34 : isWood ? 0.34 : 0.58,
            });
          }
          break;
        }

        case 'hit_enemy': {
          const rig = this.enemyRigs.get(ev.enemyId);
          const faction = ev.faction ?? rig?.faction;
          const isDog = faction === 'stray_dog';
          // 28ms local crit hit-freeze + crisp white/gold impact burst
          if (ev.crit) {
            this.enemyHitFreeze.set(ev.enemyId, 0.028);
          }

          const featherCount = ev.killed ? 10 : ev.crit ? 7 : 4;
          for (let k = 0; k < featherCount; k++) {
            const ang = this.nextRand() * Math.PI * 2;
            const spd = 1.0 + this.nextRand() * 2.2;
            // Stray dog sheds warm brown fur tufts; guard goose bursts white feathers (F5 / V10)
            this.spawnFeather({
              x: ev.x,
              y: 0.75 + this.nextRand() * 0.35,
              z: ev.z,
              vx: Math.cos(ang) * spd,
              vy: 1.5 + this.nextRand() * 1.4,
              vz: Math.sin(ang) * spd,
              r: isDog ? 0.72 : 0.98,
              g: isDog ? 0.49 : 0.96,
              b: isDog ? 0.27 : 0.91,
            });
          }

          if (ev.crit) {
            for (let k = 0; k < 6; k++) {
              const ang = this.nextRand() * Math.PI * 2;
              const spd = 2.6 + this.nextRand() * 2.5;
              this.spawnCubeParticle({
                kind: 'spark',
                x: ev.x,
                y: 0.88,
                z: ev.z,
                vx: Math.cos(ang) * spd,
                vy: 2.2 + this.nextRand() * 1.8,
                vz: Math.sin(ang) * spd,
                sx: 0.09,
                sy: 0.09,
                sz: 0.09,
                gravity: 11,
                bounce: 0.3,
                maxAge: 0.32,
                r: 1.0,
                g: 0.86,
                b: 0.38,
              });
            }
          }
          break;
        }

        case 'hit_player': {
          for (let k = 0; k < 4; k++) {
            const ang = this.nextRand() * Math.PI * 2;
            this.spawnFeather({
              x: ev.x,
              y: 0.78,
              z: ev.z,
              vx: Math.cos(ang) * (1.1 + this.nextRand() * 1.4),
              vy: 1.6 + this.nextRand() * 0.9,
              vz: Math.sin(ang) * (1.1 + this.nextRand() * 1.4),
              r: 0.98,
              g: 0.96,
              b: 0.91,
            });
          }
          this.camKickX += (this.nextRand() - 0.5) * 0.22;
          this.camKickZ += (this.nextRand() - 0.5) * 0.22;
          break;
        }

        case 'player_roll': {
          for (let k = 0; k < 7; k++) {
            const ang = this.nextRand() * Math.PI * 2;
            const spd = 0.8 + this.nextRand() * 1.6;
            this.spawnCubeParticle({
              x: ev.x,
              y: 0.14,
              z: ev.z,
              vx: Math.cos(ang) * spd - ev.dirX * 1.2,
              vy: 0.8 + this.nextRand() * 0.9,
              vz: Math.sin(ang) * spd - ev.dirZ * 1.2,
              sx: 0.18,
              sy: 0.14,
              sz: 0.18,
              gravity: 3.5,
              bounce: 0.1,
              maxAge: 0.38 + this.nextRand() * 0.16,
              r: 0.78,
              g: 0.74,
              b: 0.66,
            });
          }
          for (let k = 0; k < 2; k++) {
            this.spawnFeather({
              x: ev.x,
              y: 0.55,
              z: ev.z,
              vx: -ev.dirX * 1.1 + (this.nextRand() - 0.5),
              vy: 1.3,
              vz: -ev.dirZ * 1.1 + (this.nextRand() - 0.5),
              r: 0.98,
              g: 0.96,
              b: 0.92,
            });
          }
          break;
        }

        case 'barrel_exploded':
        case 'grenade_exploded': {
          const isBarrel = ev.type === 'barrel_exploded';
          // Register transient expanding blast fireball/ring for grenades (barrels also drive via explodeAnim)
          if (!isBarrel) {
            const tb = this.transientBlasts[this.transientBlastCursor]!;
            this.transientBlastCursor = (this.transientBlastCursor + 1) % MAX_BLAST_BALLS;
            tb.active = true;
            tb.x = ev.x;
            tb.z = ev.z;
            tb.radius = Math.max(2.2, ev.radius);
            tb.age = 0;
            tb.maxAge = 0.45;
          }
          // Dramatic orange-fire + dark smoke + shrapnel particle burst
          const burstCount = isBarrel ? 26 : 20;
          for (let k = 0; k < burstCount; k++) {
            const ang = this.nextRand() * Math.PI * 2;
            const spd = 2.4 + this.nextRand() * 6.4;
            const isFire = k < burstCount * 0.55;
            const isSmoke = !isFire && k < burstCount * 0.82;
            this.spawnCubeParticle({
              kind: isFire ? 'spark' : 'default',
              x: ev.x + (this.nextRand() - 0.5) * 0.45,
              y: 0.42 + this.nextRand() * 0.55,
              z: ev.z + (this.nextRand() - 0.5) * 0.45,
              vx: Math.cos(ang) * spd,
              vy: isSmoke ? 2.6 + this.nextRand() * 2.4 : 3.2 + this.nextRand() * 4.4,
              vz: Math.sin(ang) * spd,
              sx: isSmoke ? 0.34 : isFire ? 0.22 : 0.11,
              sy: isSmoke ? 0.34 : isFire ? 0.22 : 0.11,
              sz: isSmoke ? 0.34 : isFire ? 0.22 : 0.11,
              gravity: isSmoke ? 2.2 : 13.5,
              bounce: isSmoke ? 0.05 : 0.42,
              maxAge: isSmoke ? 0.72 + this.nextRand() * 0.35 : 0.38 + this.nextRand() * 0.28,
              r: isFire ? 1.0 : isSmoke ? 0.22 : 0.75,
              g: isFire ? 0.42 + this.nextRand() * 0.45 : isSmoke ? 0.20 : 0.36,
              b: isFire ? 0.10 : isSmoke ? 0.19 : 0.20,
            });
          }
          // Proximity-weighted camera blast shake + warm explosion light flash
          const dist = Math.hypot(ev.x - p.x, ev.z - p.z);
          if (dist < 24) {
            const shake = clamp((1 - dist / 24) * (isBarrel ? 0.52 : 0.42), 0.08, 0.55);
            this.camKickX += (this.nextRand() - 0.5) * shake * 2;
            this.camKickZ += (this.nextRand() - 0.5) * shake * 2;
            this.triggerMuzzleLight(ev.x, 1.4, ev.z, 0xff7a26, isBarrel ? 10.0 : 8.5, 0.09);
          }
          break;
        }

        case 'armor_broken': {
          // Burst metallic ceramic armor plate shards around player
          for (let k = 0; k < 12; k++) {
            const ang = this.nextRand() * Math.PI * 2;
            const spd = 2.0 + this.nextRand() * 3.2;
            this.spawnCubeParticle({
              kind: 'spark',
              x: ev.x,
              y: 0.78,
              z: ev.z,
              vx: Math.cos(ang) * spd,
              vy: 2.2 + this.nextRand() * 2.2,
              vz: Math.sin(ang) * spd,
              sx: 0.11,
              sy: 0.06,
              sz: 0.11,
              gravity: 14.5,
              bounce: 0.5,
              maxAge: 0.52,
              r: 0.72,
              g: 0.84,
              b: 0.96,
            });
          }
          break;
        }

        case 'door_unlocked': {
          // Celebratory golden sparks when unlocking a key vault door
          for (let k = 0; k < 10; k++) {
            const ang = this.nextRand() * Math.PI * 2;
            const spd = 1.4 + this.nextRand() * 2.2;
            this.spawnCubeParticle({
              kind: 'spark',
              x: ev.x,
              y: 1.25,
              z: ev.z,
              vx: Math.cos(ang) * spd,
              vy: 1.8 + this.nextRand() * 1.8,
              vz: Math.sin(ang) * spd,
              sx: 0.09,
              sy: 0.09,
              sz: 0.09,
              gravity: 9.5,
              bounce: 0.35,
              maxAge: 0.45,
              r: 1.0,
              g: 0.84,
              b: 0.28,
            });
          }
          break;
        }

        case 'boss_defeated': {
          // Dramatic gold-and-feather boss kill celebration burst
          for (let k = 0; k < 16; k++) {
            const ang = this.nextRand() * Math.PI * 2;
            const spd = 2.2 + this.nextRand() * 3.8;
            this.spawnCubeParticle({
              kind: 'spark',
              x: ev.x,
              y: 1.0,
              z: ev.z,
              vx: Math.cos(ang) * spd,
              vy: 2.8 + this.nextRand() * 2.5,
              vz: Math.sin(ang) * spd,
              sx: 0.12,
              sy: 0.12,
              sz: 0.12,
              gravity: 10.5,
              bounce: 0.45,
              maxAge: 0.65,
              r: 1.0,
              g: 0.82,
              b: 0.24,
            });
          }
          for (let k = 0; k < 10; k++) {
            const ang = this.nextRand() * Math.PI * 2;
            this.spawnFeather({
              x: ev.x,
              y: 1.05,
              z: ev.z,
              vx: Math.cos(ang) * (1.8 + this.nextRand() * 2.2),
              vy: 2.2 + this.nextRand() * 1.4,
              vz: Math.sin(ang) * (1.8 + this.nextRand() * 2.2),
              r: 1.0,
              g: 0.92,
              b: 0.56,
            });
          }
          break;
        }

        default:
          break;
      }
    }
  }

  private updatePlayerGoose(snapshot: WorldSnapshot, dt: number): void {
    const p = snapshot.player;
    const rig = this.playerRig;

    rig.root.visible = p.alive;
    rig.root.position.set(p.x, 0, p.z);
    rig.root.rotation.set(0, -p.aimYaw, 0);

    // Live cosmetic (3 feather dyes / 3 helmets), weapon & tier 1..3 armor vest swap (0 rebuild cost, T-P1-4)
    rig.applyAppearance(p.cosmetic, p.weaponId, p.armorTier);

    // Hit flash emissive pulse (or subtle moonlit storm rim contrast for silhouette readability!)
    if (p.hitFlashTimer > 0) {
      const intensity = clamp(p.hitFlashTimer * 6, 0.25, 0.95);
      rig.material.emissive.setRGB(0.95, 0.35, 0.28);
      rig.material.emissiveIntensity = intensity;
    } else {
      const stormRim = this.currentMapDef.mode === 'hideout' ? 0 : clamp(snapshot.stormIntensity ?? 0, 0, 1);
      if (stormRim > 0.01) {
        rig.material.emissive.setHex(0x384c76);
        rig.material.emissiveIntensity = stormRim * 0.20;
      } else {
        rig.material.emissive.setRGB(0, 0, 0);
        rig.material.emissiveIntensity = 0;
      }
    }

    const speed = Math.hypot(p.vx, p.vz);
    const cosYaw = Math.cos(p.aimYaw);
    const sinYaw = Math.sin(p.aimYaw);

    // --- 2nd-Order Damped Spring for Long Neck + Delayed Bounce for 8° Helmet (V10 / F4) ---
    // Project deceleration & explicit stopImpulse into local forward (+X) & right (+Z)
    const invDt = dt > 0.0005 ? 1 / dt : 60;
    const ax = (p.vx - this.prevVx) * invDt;
    const az = (p.vz - this.prevVz) * invDt;
    const decelX = -ax + p.stopImpulseX * 9.0;
    const decelZ = -az + p.stopImpulseZ * 9.0;

    const localFwdImpulse = decelX * cosYaw + decelZ * sinYaw;
    const localRightImpulse = -decelX * sinYaw + decelZ * cosYaw;

    // Angular yaw turn whip
    let dyaw = p.aimYaw - this.prevAimYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const yawRate = clamp(dyaw * invDt, -12, 12);

    // Anti-saturation braking impulse: produces crisp 12°~18° (0.21~0.32 rad) overshoot without pinning hard!
    const clampedFwd = clamp(localFwdImpulse, -18, 22);
    const clampedSide = clamp(localRightImpulse + yawRate * 1.05, -16, 16);

    // Underdamped 2nd-order spring for long neck: k = 185, c = 13.8 (elastic, never rigid)
    const stiffness = 185;
    const damping = 13.8;

    // Target equilibrium: slight lean forward when running; peck ONLY while open crate still has unrevealed slots! (F4)
    let targetPitch = clamp(speed * 0.018, 0, 0.1);
    let activelySearching = false;
    if (p.openContainerId !== null) {
      for (let i = 0; i < snapshot.containers.length; i++) {
        const ct = snapshot.containers[i]!;
        if (ct.id === p.openContainerId) {
          activelySearching = ct.slots.some((s) => !s.taken && !s.revealed);
          break;
        }
      }
    }
    if (activelySearching) {
      this.peckPhase += dt * 14.5;
      targetPitch = 0.42 + Math.sin(this.peckPhase) * 0.15;
    } else {
      this.peckPhase = 0;
    }

    const pitchForce =
      (targetPitch - this.neckPitch) * stiffness -
      this.neckPitchVel * damping +
      clampedFwd * 1.75;
    this.neckPitchVel = clamp(this.neckPitchVel + pitchForce * dt, -9.5, 9.5);
    this.neckPitch = clamp(this.neckPitch + this.neckPitchVel * dt, -0.32, 0.56);

    const rollForce =
      (0 - this.neckRoll) * stiffness -
      this.neckRollVel * damping +
      clampedSide * 1.35;
    this.neckRollVel = clamp(this.neckRollVel + rollForce * dt, -8.5, 8.5);
    this.neckRoll = clamp(this.neckRoll + this.neckRollVel * dt, -0.34, 0.34);

    // Secondary delayed 2nd-order spring for the tilted helmet (lags behind neck whip & rebounds lightly!)
    const helmetStiff = 125;
    const helmetDamp = 9.4;
    const hPitchForce =
      (this.neckPitch * 0.38 - this.helmetPitch) * helmetStiff -
      this.helmetPitchVel * helmetDamp +
      this.neckPitchVel * 1.35;
    this.helmetPitchVel = clamp(this.helmetPitchVel + hPitchForce * dt, -6.5, 6.5);
    this.helmetPitch = clamp(this.helmetPitch + this.helmetPitchVel * dt, -0.22, 0.24);

    const hRollForce =
      (this.neckRoll * 0.35 - this.helmetRoll) * helmetStiff -
      this.helmetRollVel * helmetDamp +
      this.neckRollVel * 1.25;
    this.helmetRollVel = clamp(this.helmetRollVel + hRollForce * dt, -6.5, 6.5);
    this.helmetRoll = clamp(this.helmetRoll + this.helmetRollVel * dt, -0.22, 0.22);

    // Remember: local forward is +X, so pitching nose DOWN/FORWARD is negative rotation.z!
    rig.neckPivot.rotation.set(this.neckRoll, 0, -this.neckPitch);
    rig.helmetPivot.rotation.set(
      BASE_HELMET_ROLL + this.helmetRoll,
      0,
      BASE_HELMET_PITCH - this.helmetPitch,
    );

    // --- Dodge Roll Squash & 360° Forward Tumble ---
    if (p.rolling) {
      const progress = p.rollDuration > 0 ? clamp(1 - p.rollTimer / p.rollDuration, 0, 1) : 0;
      rig.bodyPivot.scale.set(1.25, 0.72, 1.25);
      rig.bodyPivot.position.set(0, 0.28 + Math.sin(progress * Math.PI) * 0.16, 0);
      rig.bodyPivot.rotation.set(0, 0, -progress * Math.PI * 2);
      rig.feetMesh.position.set(0, 0.08, 0);
      rig.feetMesh.rotation.set(0, 0, 0);
    } else {
      // Smooth elastic recovery of body scale
      rig.bodyPivot.scale.set(
        lerp(rig.bodyPivot.scale.x, 1, clamp(dt * 18, 0, 1)),
        lerp(rig.bodyPivot.scale.y, 1, clamp(dt * 18, 0, 1)),
        lerp(rig.bodyPivot.scale.z, 1, clamp(dt * 18, 0, 1)),
      );

      if (speed > 0.25) {
        this.walkCycle += speed * dt * 3.6;
        const swing = Math.sin(this.walkCycle);
        const hop = Math.abs(Math.cos(this.walkCycle));

        // Signature goose waddle: ±6° (0.105 rad) side-to-side body sway + cheerful hop
        rig.bodyPivot.position.set(0, 0.24 + hop * 0.055, 0);
        rig.bodyPivot.rotation.set(swing * 0.105, 0, -clamp(speed * 0.015, 0, 0.08));

        // Rapid alternating orange webbed feet waddle (single merged feetMesh = 1 DC!)
        rig.feetMesh.position.set(0, hop * 0.045, 0);
        rig.feetMesh.rotation.set(swing * 0.22, swing * 0.24, -swing * 0.14);
      } else {
        // Sudden brake: webbed feet IMMEDIATELY plant flat onto ground!
        const plantT = clamp(dt * 28, 0, 1);
        const idleBreath = Math.sin(snapshot.timeSec * 3.1) * 0.012;
        rig.bodyPivot.position.set(0, 0.24 + idleBreath, 0);
        rig.bodyPivot.rotation.set(
          lerp(rig.bodyPivot.rotation.x, 0, plantT),
          0,
          lerp(rig.bodyPivot.rotation.z, -clamp(this.neckPitch * 0.22, -0.07, 0.09), plantT),
        );
        rig.feetMesh.position.set(0, lerp(rig.feetMesh.position.y, 0, plantT), 0);
        rig.feetMesh.rotation.set(
          lerp(rig.feetMesh.rotation.x, 0, plantT),
          lerp(rig.feetMesh.rotation.y, 0, plantT),
          lerp(rig.feetMesh.rotation.z, 0, plantT),
        );
      }
    }

    this.prevVx = p.vx;
    this.prevVz = p.vz;
    this.prevAimYaw = p.aimYaw;
  }

  /**
   * 3D Companion Safebox Gosling (`pet_gosling`):
   * - Visible in both hideout yard and all 4 raid maps (+1 DC, 0 shadow DC, never blocks player or bullets).
   * - Spring-damped follow ~1.35m to the player's left-rear with playful waddle & hop steps.
   * - Celebrates with 0.85s triple-hop + 3 pooled golden star sparks whenever a new item enters safebox.
   * - Mini iron safebox emits a warm-gold breathing highlight while carrying any gold treasure.
   * - Cute micro-flinch crouch when gunshots crack nearby.
   */
  private updateCompanionGosling(snapshot: WorldSnapshot, dt: number): void {
    const p = snapshot.player;
    const mesh = this.companionGosling.mesh;
    mesh.visible = true;

    const cosYaw = Math.cos(p.aimYaw);
    const sinYaw = Math.sin(p.aimYaw);
    // Target ~1.35m to player's left-rear: back 0.98m + left 0.93m => hypot ≈ 1.351m
    const boundX = Math.max(1.0, this.currentMapDef.width * 0.5 - 0.8);
    const boundZ = Math.max(1.0, this.currentMapDef.depth * 0.5 - 0.8);
    const targetX = clamp(p.x - cosYaw * 0.98 + sinYaw * 0.93, -boundX, boundX);
    const targetZ = clamp(p.z - sinYaw * 0.98 - cosYaw * 0.93, -boundZ, boundZ);

    const distToTarget = Math.hypot(targetX - this.petX, targetZ - this.petZ);
    if (!this.petInitialized || distToTarget > 9.5) {
      // Teleport cleanly beside player on map load / respawn (never flies across the screen!)
      this.petInitialized = true;
      this.petX = targetX;
      this.petZ = targetZ;
      this.petVx = 0;
      this.petVz = 0;
      this.petYaw = p.aimYaw;
      this.petLastSafeboxCount = p.safebox.length;
    } else {
      // Smooth 2nd-order damped spring follow (stiffness 36, damping 10.5)
      const ax = (targetX - this.petX) * 36 - this.petVx * 10.5;
      const az = (targetZ - this.petZ) * 36 - this.petVz * 10.5;
      this.petVx += ax * dt;
      this.petVz += az * dt;
      const spd = Math.hypot(this.petVx, this.petVz);
      const maxSpd = 10.5;
      if (spd > maxSpd) {
        const s = maxSpd / spd;
        this.petVx *= s;
        this.petVz *= s;
      }
      this.petX = clamp(this.petX + this.petVx * dt, -boundX, boundX);
      this.petZ = clamp(this.petZ + this.petVz * dt, -boundZ, boundZ);
    }

    // Detect newly stowed safebox item -> 0.85s excited multi-hop celebration + 3 golden pixel star sparks (+0 DC!)
    const safeboxCount = p.safebox.length;
    if (this.petLastSafeboxCount >= 0 && safeboxCount > this.petLastSafeboxCount) {
      this.petCelebrateTimer = 0.85;
      for (let k = 0; k < 3; k++) {
        const ang = (k / 3) * Math.PI * 2 + this.nextRand() * 0.9;
        const spd = 1.15 + this.nextRand() * 0.85;
        this.spawnCubeParticle({
          kind: 'spark',
          x: this.petX + Math.cos(ang) * 0.12,
          y: 0.64 + k * 0.06,
          z: this.petZ + Math.sin(ang) * 0.12,
          vx: Math.cos(ang) * spd,
          vy: 2.35 + this.nextRand() * 0.95,
          vz: Math.sin(ang) * spd,
          sx: 0.10,
          sy: 0.10,
          sz: 0.10,
          gravity: 7.2,
          bounce: 0.35,
          maxAge: 0.56 + this.nextRand() * 0.16,
          r: 1.0,
          g: 0.86,
          b: 0.24,
        });
      }
    }
    this.petLastSafeboxCount = safeboxCount;

    // Warm golden breathing highlight on mini iron safebox whenever safebox carries gold loot
    let hasGoldInSafebox = false;
    for (let i = 0; i < safeboxCount; i++) {
      const slot = p.safebox[i]!;
      if (ITEM_DEFS[slot.itemId]?.rarity === 'gold') {
        hasGoldInSafebox = true;
        break;
      }
    }
    const goldGlow = hasGoldInSafebox
      ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(snapshot.timeSec * 4.2))
      : 0;
    if (Math.abs(goldGlow - this.petLastGoldGlow) > 0.02 || (goldGlow === 0 && this.petLastGoldGlow !== 0)) {
      this.petLastGoldGlow = goldGlow;
      this.companionGosling.setGoldGlow(goldGlow);
    }

    // Advance timers
    if (this.petCelebrateTimer > 0) {
      this.petCelebrateTimer = Math.max(0, this.petCelebrateTimer - dt);
    }
    if (this.petFlinchTimer > 0) {
      this.petFlinchTimer = Math.max(0, this.petFlinchTimer - dt);
    }

    // Smooth yaw orientation: face travel direction when hustling, otherwise face along with player
    const petSpeed = Math.hypot(this.petVx, this.petVz);
    const desiredYaw =
      petSpeed > 0.45 ? Math.atan2(this.petVz, this.petVx) : p.aimYaw;
    let dyaw = desiredYaw - this.petYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    this.petYaw += dyaw * clamp(dt * 9.5, 0, 1);

    // Playful waddle & hop while moving
    let hopY = 0;
    let rollX = 0;
    let pitchZ = 0;
    let scaleX = 1;
    let scaleY = 1;
    let scaleZ = 1;

    if (petSpeed > 0.22) {
      this.petWalkCycle += petSpeed * dt * 5.2;
      const waddle = Math.sin(this.petWalkCycle);
      hopY += Math.abs(Math.cos(this.petWalkCycle)) * 0.085;
      rollX += waddle * 0.16;
      pitchZ -= clamp(petSpeed * 0.024, 0, 0.12);
    } else {
      // Gentle idle breathing bob
      hopY += Math.sin(snapshot.timeSec * 3.8 + 0.7) * 0.014;
    }

    // Excited triple-hop celebration when safebox receives a new item
    if (this.petCelebrateTimer > 0) {
      const prog = clamp(1 - this.petCelebrateTimer / 0.85, 0, 1);
      const bounce = Math.abs(Math.sin(prog * Math.PI * 3));
      hopY += bounce * 0.34;
      rollX += Math.sin(prog * Math.PI * 6) * 0.22;
      scaleX *= 1 - bounce * 0.14;
      scaleY *= 1 + bounce * 0.22;
      scaleZ *= 1 - bounce * 0.14;
    }

    // Cute crouch & micro-shiver when gunshots crack nearby
    if (this.petFlinchTimer > 0) {
      const flinch = clamp(this.petFlinchTimer / 0.22, 0, 1);
      scaleY *= 1 - flinch * 0.22;
      scaleX *= 1 + flinch * 0.12;
      scaleZ *= 1 + flinch * 0.12;
      rollX += Math.sin(snapshot.timeSec * 68) * 0.11 * flinch;
      pitchZ += 0.10 * flinch;
    }

    mesh.position.set(this.petX, hopY, this.petZ);
    mesh.rotation.set(rollX, -this.petYaw, pitchZ);
    mesh.scale.set(scaleX, scaleY, scaleZ);
  }

  private updateContainers(snapshot: WorldSnapshot): void {
    let count = 0;

    for (let i = 0; i < snapshot.containers.length && count < MAX_CONTAINERS; i++) {
      const ct = snapshot.containers[i]!;
      const spec = CONTAINER_VISUAL_SPECS[ct.kind];
      const idx = count++;

      // Base matrix + per-kind scale & instanceColor (wood / toolbox / military / safe in 1 DC!)
      _pos.set(ct.x, 0, ct.z);
      _euler.set(0, -ct.yaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(spec.sx, spec.sy, spec.sz);
      _mat.compose(_pos, _quat, _scale);
      this.containerBaseInst.setMatrixAt(idx, _mat);
      _color.setHex(spec.baseHex);
      this.containerBaseInst.setColorAt(idx, _color);

      // Hinged lid matrix pivoted cleanly around container's back top edge (1 DC!)
      const openAngle = clamp(ct.lidOpenAnim, 0, 1) * spec.maxOpenRad;
      const cos = Math.cos(-ct.yaw);
      const sin = Math.sin(-ct.yaw);
      const hx = spec.hingeZ * sin;
      const hz = spec.hingeZ * cos;

      _pos.set(ct.x + hx, spec.hingeY, ct.z + hz);
      _euler.set(openAngle, -ct.yaw, 0, 'YXZ');
      _quat.setFromEuler(_euler);
      _scale.set(spec.sx, spec.lidSy, spec.sz);
      _mat.compose(_pos, _quat, _scale);
      this.containerLidInst.setMatrixAt(idx, _mat);
      _color.setHex(spec.lidHex);
      this.containerLidInst.setColorAt(idx, _color);
    }

    this.containerBaseInst.count = count;
    this.containerLidInst.count = count;
    this.containerBaseInst.visible = count > 0;
    this.containerLidInst.visible = count > 0;
    if (count > 0) {
      this.containerBaseInst.instanceMatrix.needsUpdate = true;
      this.containerLidInst.instanceMatrix.needsUpdate = true;
      if (this.containerBaseInst.instanceColor) {
        this.containerBaseInst.instanceColor.needsUpdate = true;
      }
      if (this.containerLidInst.instanceColor) {
        this.containerLidInst.instanceColor.needsUpdate = true;
      }
    }
  }

  private updateEnemiesAndShadows(snapshot: WorldSnapshot, dt: number): void {
    let shadowCount = 0;
    const p = snapshot.player;

    // 1. Player grounded contact shadow (firmly seated under goose)
    if (p.alive && shadowCount < MAX_DYNAMIC_SHADOWS) {
      _dummy.position.set(p.x, 0.016, p.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1.18, 1, 1.18);
      _dummy.updateMatrix();
      this.dynShadowInst.setMatrixAt(shadowCount++, _dummy.matrix);
    }

    // 1b. Companion gosling grounded contact shadow (+0 DC, reuses dynShadowInst!)
    if (this.companionGosling.mesh.visible && shadowCount < MAX_DYNAMIC_SHADOWS) {
      _dummy.position.set(this.petX, 0.015, this.petZ);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(0.68, 1, 0.68);
      _dummy.updateMatrix();
      this.dynShadowInst.setMatrixAt(shadowCount++, _dummy.matrix);
    }

    // Track active enemy IDs so stale rigs can be disposed cleanly
    const seenIds = new Set<string>();

    for (let i = 0; i < snapshot.enemies.length; i++) {
      const en = snapshot.enemies[i]!;
      seenIds.add(en.id);

      let rig = this.enemyRigs.get(en.id);
      const wantBossKind = en.isBoss ? en.bossKind : undefined;
      if (!rig || rig.bossKind !== wantBossKind) {
        if (rig) {
          this.scene.remove(rig.root);
          rig.dispose();
        }
        rig = buildEnemyRig(en.faction, this.textures, wantBossKind);
        this.enemyRigs.set(en.id, rig);
        this.scene.add(rig.root);
      }

      if (!en.alive) {
        rig.root.visible = false;
        continue;
      }

      // P1-7 / LL-028 Fairness Redline: Render active Boss sniper laser & charge/grenade target warnings
      // BEFORE visibleToPlayer culling so off-FOV rear sniper locks & rushes ALWAYS telegraph clearly!
      if (en.isBoss) {
        const telType = en.telegraphType;
        const telTimer = en.telegraphTimer ?? 0;
        if (telType && telTimer > 0) {
          const maxTel = Math.max(0.05, en.telegraphMaxTimer ?? 0.85);
          const prog = clamp(1 - telTimer / maxTel, 0, 1);
          const tx = en.telegraphTargetX ?? en.x;
          const tz = en.telegraphTargetZ ?? en.z;

          if (telType === 'sniper') {
            // Snow Sniper 0.85s flickering bright-red laser sight directly from Boss to target!
            const dx = tx - en.x;
            const dz = tz - en.z;
            const dist = Math.hypot(dx, dz);
            if (dist > 0.25) {
              const yaw = Math.atan2(dz, dx);
              const blinkFreq = 16 + prog * 34;
              const blink = 0.55 + 0.45 * Math.sin(snapshot.timeSec * blinkFreq);
              const laserW = 0.06 + (1 - prog) * 0.06;
              this.bossLaserMesh.visible = true;
              this.bossLaserMesh.position.set(en.x, 0.78, en.z);
              this.bossLaserMesh.rotation.set(0, -yaw, 0);
              this.bossLaserMesh.scale.set(dist, 1, laserW);
              this.bossLaserMat.color.setHex(prog > 0.72 ? 0xff6b6b : 0xff1e1e);
              this.bossLaserMat.opacity = clamp(0.45 + blink * 0.52, 0.25, 0.98);
            }
            // Contracting sniper crosshair lock ring at target point
            this.pushTacticalRing(tx, 0.082, tz, lerp(1.15, 0.36, prog), 1.0, 0.18, 0.16);
          } else if (telType === 'charge') {
            // Boss Rush / Charge corridor beam + crimson landing circle
            const dx = tx - en.x;
            const dz = tz - en.z;
            const dist = Math.hypot(dx, dz);
            if (dist > 0.3) {
              const yaw = Math.atan2(dz, dx);
              this.bossLaserMesh.visible = true;
              this.bossLaserMesh.position.set(en.x, 0.072, en.z);
              this.bossLaserMesh.rotation.set(0, -yaw, 0);
              this.bossLaserMesh.scale.set(dist, 1, 0.95);
              this.bossLaserMat.color.setHex(0xff3824);
              this.bossLaserMat.opacity = 0.34 + 0.20 * Math.sin(snapshot.timeSec * 18);
            }
            this.pushTacticalRing(tx, 0.076, tz, 1.35, 1.0, 0.24, 0.16);
            this.pushTacticalRing(tx, 0.078, tz, lerp(1.35, 0.32, prog), 1.0, 0.52, 0.22);
          } else if (telType === 'grenade') {
            // Pre-throw grenade landing warning ring at boss target
            this.pushTacticalRing(tx, 0.076, tz, 2.2, 1.0, 0.22, 0.16);
            this.pushTacticalRing(tx, 0.078, tz, lerp(2.2, 0.35, prog), 1.0, 0.45, 0.2);
          }
        }
      }

      // STRICT ANTI-LEAK (V2 / V3): Hidden behind wall or outside FOV => ZERO model, ZERO shadow, ZERO gun barrel!
      if (!en.visibleToPlayer) {
        rig.root.visible = false;
        continue;
      }

      rig.root.visible = true;

      // Local 28ms crit hit-freeze timer
      const freezeLeft = this.enemyHitFreeze.get(en.id) ?? 0;
      const frozen = freezeLeft > 0;
      if (frozen) {
        this.enemyHitFreeze.set(en.id, Math.max(0, freezeLeft - dt));
      }

      if (!frozen) {
        rig.root.position.set(en.x, 0, en.z);
        rig.root.rotation.set(0, -en.yaw, 0);

        const spd = Math.hypot(en.vx, en.vz);
        if (spd > 0.2) {
          const w = Math.sin(snapshot.timeSec * (en.faction === 'stray_dog' ? 14 : 11) + i * 2.1);
          const baseY = en.faction === 'stray_dog' ? 0.18 : 0.22;
          rig.bodyPivot.position.y = baseY + Math.abs(w) * 0.05;
          rig.bodyPivot.rotation.set(w * 0.09, 0, 0);
          rig.headPivot.rotation.set(-w * 0.05, 0, -0.04);
        } else {
          const baseY = en.faction === 'stray_dog' ? 0.18 : 0.22;
          rig.bodyPivot.position.y = baseY;
          rig.bodyPivot.rotation.set(0, 0, 0);
          rig.headPivot.rotation.set(0, 0, 0);
        }
      }

      // Crisp white/gold hit flash (or subtle cool moonlit rim during storm-night for silhouette readability!)
      if (en.hitFlashTimer > 0 || frozen) {
        if (frozen) {
          rig.material.emissive.setRGB(1.0, 0.96, 0.82);
          rig.material.emissiveIntensity = 1.2;
        } else {
          rig.material.emissive.setRGB(1.0, 1.0, 1.0);
          rig.material.emissiveIntensity = clamp(en.hitFlashTimer * 8, 0.35, 1.0);
        }
      } else {
        const stormRim = this.currentMapDef.mode === 'hideout' ? 0 : clamp(snapshot.stormIntensity ?? 0, 0, 1);
        if (stormRim > 0.01) {
          rig.material.emissive.setHex(0x3c4f78);
          rig.material.emissiveIntensity = stormRim * 0.20;
        } else {
          rig.material.emissive.setRGB(0, 0, 0);
          rig.material.emissiveIntensity = 0;
        }
      }

      // Ground contact shadow ONLY for visible live enemies
      if (shadowCount < MAX_DYNAMIC_SHADOWS) {
        const bossMult = en.isBoss ? 1.36 : 1.0;
        const s = (en.faction === 'stray_dog' ? 1.24 : 1.12) * bossMult;
        _dummy.position.set(en.x, 0.016, en.z);
        _dummy.rotation.set(0, -en.yaw, 0);
        _dummy.scale.set(s, 1, (en.faction === 'stray_dog' ? 0.92 : 1.12) * bossMult);
        _dummy.updateMatrix();
        this.dynShadowInst.setMatrixAt(shadowCount++, _dummy.matrix);
      }

      // Named Boss visual authority: pulsing dark-crimson underfoot warning aura (only when Boss is visible!)
      if (en.isBoss) {
        const auraPulse = 1.05 + Math.sin(snapshot.timeSec * 5.2) * 0.08;
        this.pushTacticalRing(en.x, 0.064, en.z, auraPulse, 0.82, 0.12, 0.14);
      }
    }

    // Add charred scorch decals under exploded explosive barrels into dynShadowInst (0 extra DC!)
    const barrels = snapshot.barrels ?? [];
    for (let i = 0; i < barrels.length && shadowCount < MAX_DYNAMIC_SHADOWS; i++) {
      const b = barrels[i]!;
      if (!b.exploded) continue;
      const sc = Math.max(1.8, b.radius * 0.72);
      _dummy.position.set(b.x, 0.018, b.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(sc, 1, sc);
      _dummy.updateMatrix();
      this.dynShadowInst.setMatrixAt(shadowCount++, _dummy.matrix);
    }

    // Dispose removed enemies if any
    for (const [id, rig] of this.enemyRigs) {
      if (!seenIds.has(id)) {
        this.scene.remove(rig.root);
        rig.dispose();
        this.enemyRigs.delete(id);
        this.enemyHitFreeze.delete(id);
      }
    }

    this.dynShadowInst.count = shadowCount;
    this.dynShadowInst.visible = shadowCount > 0;
    if (shadowCount > 0) {
      this.dynShadowInst.instanceMatrix.needsUpdate = true;
    }
  }

  private pushTacticalRing(
    x: number,
    y: number,
    z: number,
    radius: number,
    r: number,
    g: number,
    b: number,
  ): void {
    if (this.tacticalRingCount >= MAX_TACTICAL_RINGS) return;
    const idx = this.tacticalRingCount++;
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(Math.max(0.12, radius), 1, Math.max(0.12, radius));
    _dummy.updateMatrix();
    this.tacticalRingInst.setMatrixAt(idx, _dummy.matrix);
    _color.setRGB(r, g, b);
    this.tacticalRingInst.setColorAt(idx, _color);
  }

  private pushBlastBall(
    x: number,
    y: number,
    z: number,
    radius: number,
    r: number,
    g: number,
    b: number,
  ): void {
    if (this.blastBallCount >= MAX_BLAST_BALLS) return;
    const idx = this.blastBallCount++;
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, y * 1.7, 0);
    const s = Math.max(0.1, radius);
    _dummy.scale.set(s, s * 0.78, s);
    _dummy.updateMatrix();
    this.blastBallInst.setMatrixAt(idx, _dummy.matrix);
    _color.setRGB(r, g, b);
    this.blastBallInst.setColorAt(idx, _color);
  }

  private updateBarrelsAndGrenades(snapshot: WorldSnapshot, dt: number): void {
    // 1. Explosive Red Barrels + Active Explosion Fireball & Shockwave Ring
    const barrels = snapshot.barrels ?? [];
    let liveBarrels = 0;
    for (let i = 0; i < barrels.length; i++) {
      const b = barrels[i]!;
      if (!b.exploded) {
        if (liveBarrels < MAX_BARRELS) {
          const damaged = b.hp < b.maxHp;
          const shake = damaged ? Math.sin(snapshot.timeSec * 36 + i) * 0.04 : 0;
          _dummy.position.set(b.x + shake, 0, b.z);
          _dummy.rotation.set(0, i * 0.7, shake * 1.5);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.barrelInst.setMatrixAt(liveBarrels++, _dummy.matrix);
        }
      } else if (b.explodeAnim > 0) {
        // P1-6: Core decrements explodeAnim 1.0 -> 0.0, so progress = 1 - explodeAnim expands outward 0 -> 1!
        // Max shockwave radius strictly matches core BARREL_BLAST_RADIUS (4.2m).
        const progress = 1 - clamp(b.explodeAnim, 0, 1);
        const fade = 1 - progress;
        const blastRad = Math.max(BARREL_BLAST_RADIUS, b.radius);
        const shockRad = lerp(0.55, blastRad, Math.pow(progress, 0.55));
        this.pushTacticalRing(b.x, 0.088, b.z, shockRad, 1.0 * fade, 0.42 * fade, 0.12 * fade);
        const ballRad = Math.max(0.2, Math.sin(progress * Math.PI) * (blastRad * 0.46));
        this.pushBlastBall(
          b.x,
          0.55 + progress * 0.55,
          b.z,
          ballRad,
          1.0,
          lerp(0.78, 0.22, progress),
          lerp(0.28, 0.06, progress),
        );
      }
    }
    this.barrelInst.count = liveBarrels;
    this.barrelInst.visible = liveBarrels > 0;
    if (liveBarrels > 0) {
      this.barrelInst.instanceMatrix.needsUpdate = true;
    }

    // 2. Thrown Grenades (Parabolic arc + Pulsing Red Countdown Shrinking Warning Ring)
    const grenades = snapshot.grenades ?? [];
    let liveGrenades = 0;
    for (let i = 0; i < grenades.length; i++) {
      const g = grenades[i]!;
      if (g.exploded) continue;

      const maxFuse = Math.max(0.1, g.maxFuse);
      const fuseRatio = clamp(g.fuseTimer / maxFuse, 0, 1);
      const totalDist = Math.hypot(g.targetX - g.startX, g.targetZ - g.startZ);
      const remDist = Math.hypot(g.targetX - g.x, g.targetZ - g.z);
      const flightFrac = totalDist > 0.15 ? clamp(1 - remDist / totalDist, 0, 1) : 1;
      const arcY = flightFrac < 0.99 ? 0.32 + Math.sin(flightFrac * Math.PI) * Math.min(2.6, 1.1 + totalDist * 0.14) : 0.16;

      if (liveGrenades < MAX_GRENADES) {
        _dummy.position.set(g.x, arcY, g.z);
        _dummy.rotation.set(
          flightFrac < 0.99 ? snapshot.timeSec * 9.5 + i : 0.45,
          snapshot.timeSec * 5.2 + i,
          flightFrac < 0.99 ? snapshot.timeSec * 7.2 : 0.35,
        );
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.grenadeInst.setMatrixAt(liveGrenades++, _dummy.matrix);
      }

      // Outer crimson blast radius ring + pulsing shrinking fuse countdown ring at landing spot
      const pulse = 0.72 + 0.28 * Math.sin(snapshot.timeSec * (10 + (1 - fuseRatio) * 18));
      const blastRad = Math.max(1.2, g.radius);
      this.pushTacticalRing(g.targetX, 0.072, g.targetZ, blastRad, 1.0 * pulse, 0.18 * pulse, 0.14 * pulse);
      this.pushTacticalRing(
        g.targetX,
        0.076,
        g.targetZ,
        Math.max(0.22, blastRad * fuseRatio),
        1.0,
        0.52 * fuseRatio + 0.16,
        0.16,
      );
    }
    this.grenadeInst.count = liveGrenades;
    this.grenadeInst.visible = liveGrenades > 0;
    if (liveGrenades > 0) {
      this.grenadeInst.instanceMatrix.needsUpdate = true;
    }

    // 3. Transient Grenade Explosion Fireballs & Shockwave Rings
    for (let i = 0; i < MAX_BLAST_BALLS; i++) {
      const tb = this.transientBlasts[i]!;
      if (!tb.active) continue;
      tb.age += dt;
      if (tb.age >= tb.maxAge) {
        tb.active = false;
        continue;
      }
      const t = clamp(tb.age / tb.maxAge, 0, 1);
      const fade = 1 - t;
      this.pushTacticalRing(tb.x, 0.088, tb.z, lerp(0.5, tb.radius, Math.pow(t, 0.5)), 1.0 * fade, 0.38 * fade, 0.12 * fade);
      const ballRad = Math.max(0.2, Math.sin(t * Math.PI) * tb.radius * 0.48);
      this.pushBlastBall(tb.x, 0.48 + t * 0.45, tb.z, ballRad, 1.0, lerp(0.78, 0.24, t), lerp(0.32, 0.08, t));
    }
  }

  private flushTacticalPools(): void {
    this.tacticalRingInst.count = this.tacticalRingCount;
    this.tacticalRingInst.visible = this.tacticalRingCount > 0;
    if (this.tacticalRingCount > 0) {
      this.tacticalRingInst.instanceMatrix.needsUpdate = true;
      if (this.tacticalRingInst.instanceColor) {
        this.tacticalRingInst.instanceColor.needsUpdate = true;
      }
    }

    this.blastBallInst.count = this.blastBallCount;
    this.blastBallInst.visible = this.blastBallCount > 0;
    if (this.blastBallCount > 0) {
      this.blastBallInst.instanceMatrix.needsUpdate = true;
      if (this.blastBallInst.instanceColor) {
        this.blastBallInst.instanceColor.needsUpdate = true;
      }
    }
  }

  private updateCampfireFlames(snapshot: WorldSnapshot, dt: number): void {
    const count = this.campfires.length;
    if (count === 0) {
      this.campfireFlameInst.count = 0;
      this.campfireFlameInst.visible = false;
      return;
    }

    this.campfireEmberTimer -= dt;
    const emitEmber = this.campfireEmberTimer <= 0;
    if (emitEmber) {
      this.campfireEmberTimer = 0.22;
    }

    for (let i = 0; i < count; i++) {
      const cf = this.campfires[i]!;
      const flickA = Math.sin(snapshot.timeSec * 12.5 + i * 2.1);
      const flickB = Math.cos(snapshot.timeSec * 17.2 + i * 3.7);
      const sy = 0.85 + flickA * 0.24 + flickB * 0.12;
      const sx = 0.92 + flickB * 0.14;
      _dummy.position.set(cf.x, 0.16, cf.z);
      _dummy.rotation.set(0, snapshot.timeSec * 1.4 + i, flickA * 0.08);
      _dummy.scale.set(sx, sy, sx);
      _dummy.updateMatrix();
      this.campfireFlameInst.setMatrixAt(i, _dummy.matrix);
      _color.setRGB(1.0, clamp(0.46 + flickA * 0.22, 0.28, 0.82), clamp(0.10 + flickB * 0.08, 0.04, 0.26));
      this.campfireFlameInst.setColorAt(i, _color);

      if (emitEmber) {
        this.spawnCubeParticle({
          kind: 'spark',
          x: cf.x + (this.nextRand() - 0.5) * 0.32,
          y: 0.45,
          z: cf.z + (this.nextRand() - 0.5) * 0.32,
          vx: (this.nextRand() - 0.5) * 0.45,
          vy: 1.3 + this.nextRand() * 0.85,
          vz: (this.nextRand() - 0.5) * 0.45,
          sx: 0.06,
          sy: 0.06,
          sz: 0.06,
          gravity: -0.6,
          bounce: 0,
          maxAge: 0.65 + this.nextRand() * 0.35,
          r: 1.0,
          g: 0.64,
          b: 0.18,
        });
      }
    }

    this.campfireFlameInst.count = count;
    this.campfireFlameInst.visible = true;
    this.campfireFlameInst.instanceMatrix.needsUpdate = true;
    if (this.campfireFlameInst.instanceColor) {
      this.campfireFlameInst.instanceColor.needsUpdate = true;
    }
  }

  /**
   * 2.5-Minute Storm Night Raid + Desert Periodic Sandstorm Atmosphere (ZERO fullscreen post-processing!).
   * Smoothly blends sun/hemi lights into crisp moonlit-indigo storm night with a strict mobile readability floor
   * (P2-03: hemi >= 0.58, sun >= 0.84, subtle crate/character rim contrast) so silhouettes & cover edges stay clear.
   */
  private updateAtmosphere(snapshot: WorldSnapshot, dt: number): void {
    if (this.currentMapDef.mode === 'hideout') {
      if (this.scene.fog !== null) {
        this.scene.fog = null;
      }
      this.containerMat.emissive.setRGB(0, 0, 0);
      this.containerMat.emissiveIntensity = 0;
      return;
    }

    const theme = this.currentTheme;
    const storm = clamp(snapshot.stormIntensity ?? 0, 0, 1);
    const sand = this.currentMapDef.id === 'desert_depot' ? clamp(snapshot.sandstormIntensity ?? 0, 0, 1) : 0;
    const lighting = computeStormLighting(this.currentMapDef.id, storm, sand);

    // 1. Background & Light Color Blending (Theme -> Crisp Moonlit-Indigo Storm Night -> Desert Ochre Sand)
    _tmpColorA.setHex(theme.bgHex).lerp(_stormBgColor, storm);
    if (sand > 0.001) _tmpColorA.lerp(_sandBgColor, sand * 0.72);
    (this.scene.background as Color).copy(_tmpColorA);

    _tmpColorA.setHex(theme.sunHex).lerp(_stormSunColor, storm);
    if (sand > 0.001) _tmpColorA.lerp(_sandSunColor, sand * 0.65);
    this.sunLight.color.copy(_tmpColorA);
    this.sunLight.intensity = lighting.sunIntensity;

    _tmpColorA.setHex(theme.hemiSkyHex).lerp(_stormHemiSkyColor, storm);
    if (sand > 0.001) _tmpColorA.lerp(_sandHemiSkyColor, sand * 0.68);
    this.hemiLight.color.copy(_tmpColorA);

    _tmpColorA.setHex(theme.hemiGroundHex).lerp(_stormHemiGroundColor, storm);
    if (sand > 0.001) _tmpColorA.lerp(_sandHemiGroundColor, sand * 0.65);
    this.hemiLight.groundColor.copy(_tmpColorA);
    this.hemiLight.intensity = lighting.hemiIntensity;

    this.renderer.toneMappingExposure = lighting.exposure;

    // Subtle moonlit crate rim lift during storm night so lootable containers stay unmistakably legible
    if (lighting.rimEmissiveIntensity > 0.001) {
      this.containerMat.emissive.setHex(0x3b4f7a);
      this.containerMat.emissiveIntensity = lighting.rimEmissiveIntensity;
    } else {
      this.containerMat.emissive.setRGB(0, 0, 0);
      this.containerMat.emissiveIntensity = 0;
    }

    // 2. Boost player flashlight FOV cone contrast during Storm Night while keeping cover edges readable
    _tmpColorB.setHex(theme.fovShadowHex).lerp(_stormFovColor, storm);
    this.fovMask.setTheme(_tmpColorB.getHex(), lighting.fovShadowOpacity);

    // 3. Lightweight Built-In FogExp2 (0 extra DC, zero fullscreen pass!)
    if (sand > 0.01) {
      this.atmosphereFog.color.setHex(0xc88d4e).lerp(_stormBgColor, storm * 0.45);
      this.atmosphereFog.density = sand * 0.022;
      if (this.scene.fog !== this.atmosphereFog) {
        this.scene.fog = this.atmosphereFog;
      }
    } else if (storm > 0.01) {
      this.atmosphereFog.color.setHex(0x17213d);
      this.atmosphereFog.density = storm * 0.0085;
      if (this.scene.fog !== this.atmosphereFog) {
        this.scene.fog = this.atmosphereFog;
      }
    } else if (this.scene.fog !== null) {
      this.scene.fog = null;
    }

    // 4. Lightweight wind-blown desert sandstorm dust streaks via existing cubeInst (0 extra DC!)
    if (sand > 0.08) {
      this.sandstormDustTimer -= dt;
      if (this.sandstormDustTimer <= 0) {
        this.sandstormDustTimer = lerp(0.14, 0.045, sand);
        const p = snapshot.player;
        const gusts = sand > 0.55 ? 2 : 1;
        for (let k = 0; k < gusts; k++) {
          this.spawnCubeParticle({
            x: p.x - 10 + (this.nextRand() - 0.5) * 14,
            y: 0.45 + this.nextRand() * 2.4,
            z: p.z + (this.nextRand() - 0.5) * 16,
            vx: 11.5 + this.nextRand() * 5.0,
            vy: (this.nextRand() - 0.5) * 0.4,
            vz: 2.8 + (this.nextRand() - 0.5) * 2.2,
            sx: 0.48,
            sy: 0.06,
            sz: 0.09,
            gravity: 0,
            bounce: 0,
            maxAge: 0.72 + this.nextRand() * 0.25,
            r: 0.90,
            g: 0.70,
            b: 0.44,
          });
        }
      }
    }
  }

  private updateRipples(snapshot: WorldSnapshot): void {
    let emitted = 0;
    // Dynamically derive bounds from current map definition so ripples never spill into outer void (F5)
    const boundX = Math.max(1.0, this.currentMapDef.width * 0.5 - 1.5);
    const boundZ = Math.max(1.0, this.currentMapDef.depth * 0.5 - 1.5);
    for (let i = 0; i < snapshot.ripples.length && emitted < MAX_RIPPLES; i++) {
      const rp = snapshot.ripples[i]!;
      // T-P0-4 (Astra P0 fix): Render 100% of wall-occluded OR out-of-FOV behind-player threat ripples!
      if (rp.faction === 'player' || (!rp.occludedFromPlayer && !rp.outsidePlayerFov)) continue;
      const frac = clamp(rp.age / Math.max(0.01, rp.maxAge), 0, 1);
      const maxVisualRad = rp.kind === 'gunshot' ? 2.35 : 1.55;
      const rad = Math.max(0.24, maxVisualRad * (0.2 + 0.8 * frac));
      const fade = Math.pow(1 - frac, 0.82);
      if (fade <= 0.03) continue;

      const rx = clamp(rp.x, -boundX, boundX);
      const rz = clamp(rp.z, -boundZ, boundZ);
      // P1-07: Emit directly into unified tacticalRingInst (renderOrder 16 above FOV dark mask => -1 DC!)
      if (rp.kind === 'gunshot') {
        this.pushTacticalRing(rx, 0.058, rz, rad, 1.0 * fade, 0.38 * fade, 0.18 * fade);
      } else {
        this.pushTacticalRing(rx, 0.058, rz, rad, 1.0 * fade, 0.72 * fade, 0.22 * fade);
      }
      emitted++;
    }
  }

  private updateExtractionVisuals(snapshot: WorldSnapshot, dt: number): void {
    const zoneCount = this.extractVisuals.length;
    if (zoneCount === 0) {
      this.extractDiscInst.count = 0;
      this.extractDiscInst.visible = false;
      return;
    }

    const p = snapshot.player;
    const extracting = p.extractTimer > 0 && p.extractZoneId !== null;

    this.extractSmokeTimer -= dt;
    const emitSmoke = this.extractSmokeTimer <= 0;
    if (emitSmoke) {
      this.extractSmokeTimer = extracting ? 0.085 : 0.16;
    }

    const globalBreath = 0.5 + 0.5 * Math.sin(snapshot.timeSec * (extracting ? 5.6 : 2.5));
    this.extractDiscMat.opacity = 0.58 + globalBreath * (extracting ? 0.30 : 0.20);

    for (let i = 0; i < zoneCount; i++) {
      const vis = this.extractVisuals[i]!;
      const isPlayerHere = extracting && p.extractZoneId === vis.id;
      const rotSpeed = isPlayerHere ? 2.2 : 0.75;
      vis.rotY += rotSpeed * dt;
      const pulse = 1 + Math.sin(snapshot.timeSec * (isPlayerHere ? 6.5 : 2.5) + i) * 0.045;

      // Unified rotating emerald ring + soft translucent breathing glow disc (1 DC!)
      _dummy.position.set(vis.x, 0.048, vis.z);
      _dummy.rotation.set(0, vis.rotY, 0);
      _dummy.scale.set(vis.radius * pulse, 1, vis.radius * pulse);
      _dummy.updateMatrix();
      this.extractDiscInst.setMatrixAt(i, _dummy.matrix);

      if (emitSmoke) {
        const ang = this.nextRand() * Math.PI * 2;
        const r = this.nextRand() * vis.radius * 0.46;
        this.spawnExtractSmoke({
          x: vis.x + Math.cos(ang) * r,
          y: 0.16,
          z: vis.z + Math.sin(ang) * r,
          vx: (this.nextRand() - 0.5) * 0.34,
          vy: isPlayerHere ? 1.25 + this.nextRand() * 0.48 : 0.78 + this.nextRand() * 0.34,
          vz: (this.nextRand() - 0.5) * 0.34,
          baseSize: isPlayerHere ? 0.62 + this.nextRand() * 0.24 : 0.52 + this.nextRand() * 0.22,
          maxAge: 1.35 + this.nextRand() * 0.55,
          r: 0.42 + this.nextRand() * 0.12,
          g: 0.92,
          b: 0.60 + this.nextRand() * 0.10,
        });
      }
    }

    this.extractDiscInst.count = zoneCount;
    this.extractDiscInst.visible = true;
    this.extractDiscInst.instanceMatrix.needsUpdate = true;
  }

  private triggerMuzzleLight(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    peak: number,
    duration: number,
  ): void {
    this.muzzleLight.position.set(x, y, z);
    this.muzzleLight.color.setHex(colorHex);
    this.muzzleLightPeak = peak;
    this.muzzleLightMaxTimer = Math.max(0.001, duration);
    this.muzzleLightTimer = this.muzzleLightMaxTimer;
    this.muzzleLight.intensity = peak;
  }

  private updateMuzzleEffects(dt: number): void {
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlashTimer = 0;
      } else {
        // Keep muzzle flash pinned tightly to player's rifle tip
        _muzzleWorld.copy(this.playerRig.muzzleLocal);
        this.playerRig.bodyPivot.localToWorld(_muzzleWorld);
        this.muzzleFlashPos.copy(_muzzleWorld);
      }
    }

    if (this.muzzleLightTimer > 0) {
      this.muzzleLightTimer -= dt;
      if (this.muzzleLightTimer <= 0) {
        this.muzzleLightTimer = 0;
        this.muzzleLight.intensity = 0;
      } else {
        // P2-3: Decay monotonically from recorded peak over recorded duration (no silenced frame-2 rebound!)
        this.muzzleLight.intensity =
          this.muzzleLightPeak * (this.muzzleLightTimer / this.muzzleLightMaxTimer);
      }
    }
  }

  /**
   * 3D Ground Aim Guide strictly backed by Core's single source of truth `castAimRay`:
   * - Never pierces closed doors and cleanly passes through see-through `chain_fence`.
   * - Switches to a pre-allocated obstacle-clipped translucent fan for `pump_shotgun`.
   * - Switches beam/fan & reticle to muted translucent gray-white when `cancelled === true` (drag-to-center).
   */
  private updateTouchAimGuide(snapshot: WorldSnapshot): void {
    const guide = this.touchAimGuide;
    const p = snapshot.player;
    if (!guide || !guide.active || !p.alive) {
      this.aimGuideMesh.visible = false;
      this.shotgunFanMesh.visible = false;
      this.lockReticleMesh.visible = false;
      return;
    }

    // Normalize aim direction, falling back to player aimYaw if near-zero
    const len = Math.hypot(guide.dirX, guide.dirZ);
    const ux = len > 1e-4 ? guide.dirX / len : Math.cos(p.aimYaw);
    const uz = len > 1e-4 ? guide.dirZ / len : Math.sin(p.aimYaw);
    const aimYaw = Math.atan2(uz, ux);
    const activeWeaponId: WeaponId = guide.weaponId ?? p.weaponId;
    const cancelled = Boolean(guide.cancelled);

    const startOffset = 0.55;
    const startX = p.x + ux * startOffset;
    const startZ = p.z + uz * startOffset;

    const specRange = WEAPON_SPECS[activeWeaponId]?.range ?? MAX_AIM_GUIDE_DIST;
    const maxGuideRange = activeWeaponId === 'pump_shotgun'
      ? Math.min(8.5, specRange * 0.72)
      : MAX_AIM_GUIDE_DIST;

    // Single source of truth raycast via Core `castAimRay` (respects closed doors & chain_fence!)
    const centerHit = castAimRay(
      this.currentMapDef,
      snapshot.doors,
      startX,
      startZ,
      ux,
      uz,
      maxGuideRange,
    );
    let beamLen = centerHit.distance;

    // Orange-red rotating diamond reticle beneath locked, alive AND player-visible enemy (strict anti-leak!)
    let lockedVisible = false;
    if (guide.lockedEnemyId !== null) {
      for (let i = 0; i < snapshot.enemies.length; i++) {
        const en = snapshot.enemies[i]!;
        if (en.id !== guide.lockedEnemyId) continue;
        if (en.alive && en.visibleToPlayer) {
          lockedVisible = true;
          this.lockReticleMesh.visible = true;
          this.lockReticleMesh.position.set(en.x, 0.09, en.z);
          this.lockReticleMesh.rotation.set(0, snapshot.timeSec * 1.85, 0);
          const baseScale = guide.firing && !cancelled ? 0.94 : 1.02;
          const pulse = baseScale + Math.sin(snapshot.timeSec * 7.5) * 0.055;
          this.lockReticleMesh.scale.set(pulse, 1, pulse);

          if (cancelled) {
            this.lockReticleMat.color.setHex(0x9ea8b4);
            this.lockReticleMat.opacity = 0.42;
          } else {
            this.lockReticleMat.color.setHex(0xffffff);
            this.lockReticleMat.opacity = 0.94;
          }

          // Gently trim beam end at locked enemy feet if along aim corridor
          const toEnX = en.x - startX;
          const toEnZ = en.z - startZ;
          const proj = toEnX * ux + toEnZ * uz;
          if (proj > 0.45 && proj < beamLen) {
            beamLen = proj;
          }
        }
        break;
      }
    }
    if (!lockedVisible) {
      this.lockReticleMesh.visible = false;
    }

    if (activeWeaponId === 'pump_shotgun') {
      // Translucent wide shotgun fan clipped per-ray against obstacles & closed doors via Core castAimRay!
      this.aimGuideMesh.visible = false;
      const spreadDeg = guide.spreadDeg ?? p.spreadDeg ?? WEAPON_SPECS.pump_shotgun.baseSpreadDeg;
      const halfSpreadRad = clamp((spreadDeg * Math.PI) / 180, 0.17, 0.44);
      const fanY = 0.082;
      const arr = this.shotgunFanPositions;
      let ptr = 0;

      // Cast FAN_RAY_SEGMENTS + 1 rays from player origin so fan hugs walls cleanly
      let prevHitX = p.x;
      let prevHitZ = p.z;
      for (let i = 0; i <= FAN_RAY_SEGMENTS; i++) {
        const frac = i / FAN_RAY_SEGMENTS;
        const ang = aimYaw - halfSpreadRad + halfSpreadRad * 2 * frac;
        const rdx = Math.cos(ang);
        const rdz = Math.sin(ang);
        const hit = castAimRay(
          this.currentMapDef,
          snapshot.doors,
          p.x,
          p.z,
          rdx,
          rdz,
          maxGuideRange,
        );
        if (i > 0) {
          // Upward-facing (+Y) CCW winding for FrontSide rendering without DoubleSide double-submission!
          arr[ptr++] = p.x;
          arr[ptr++] = fanY;
          arr[ptr++] = p.z;

          arr[ptr++] = hit.hitX;
          arr[ptr++] = fanY;
          arr[ptr++] = hit.hitZ;

          arr[ptr++] = prevHitX;
          arr[ptr++] = fanY;
          arr[ptr++] = prevHitZ;
        }
        prevHitX = hit.hitX;
        prevHitZ = hit.hitZ;
      }

      this.shotgunFanMesh.geometry.setDrawRange(0, FAN_RAY_SEGMENTS * 3);
      this.shotgunFanPosAttr.needsUpdate = true;
      this.shotgunFanMesh.visible = true;

      if (cancelled) {
        this.shotgunFanMat.color.setHex(0xb4bcc6);
        this.shotgunFanMat.opacity = 0.20;
      } else if (guide.firing) {
        this.shotgunFanMat.color.setHex(0xffc64d);
        this.shotgunFanMat.opacity = 0.42 + Math.sin(snapshot.timeSec * 16) * 0.05;
      } else {
        this.shotgunFanMat.color.setHex(0xf4faff);
        this.shotgunFanMat.opacity = 0.34;
      }
      return;
    }

    // Standard single-corridor tactical aim beam (short_rifle / smg / dmr)
    this.shotgunFanMesh.visible = false;
    if (beamLen < 0.35) {
      this.aimGuideMesh.visible = false;
      return;
    }

    this.aimGuideMesh.visible = true;
    this.aimGuideMesh.position.set(startX, 0.08, startZ);
    this.aimGuideMesh.rotation.set(0, -aimYaw, 0);
    this.aimGuideMesh.scale.set(beamLen, 1, guide.firing && !cancelled ? 1.14 : 1.0);

    if (cancelled) {
      // Muted translucent gray-white cancel state ("release will NOT fire")
      this.aimGuideMat.color.setHex(0xb4bcc6);
      this.aimGuideMat.opacity = 0.34;
    } else if (guide.firing) {
      // Bright warm amber-gold firing beam
      this.aimGuideMat.color.setHex(0xffc64d);
      this.aimGuideMat.opacity = 0.84 + Math.sin(snapshot.timeSec * 16) * 0.06;
    } else {
      // Clean translucent snow-white aiming guide
      this.aimGuideMat.color.setHex(0xf4faff);
      this.aimGuideMat.opacity = 0.66;
    }
  }

  private updateParticles(snapshot: WorldSnapshot, dt: number): void {
    // 1. Unified 1-DC cubeInst: casings/sparks/dust + slow-floating feathers + projectile tracers + 3D crossed muzzle flash
    let cubeActive = 0;
    for (let i = 0; i < MAX_CUBE_PARTICLES; i++) {
      const pt = this.cubeParticles[i]!;
      if (!pt.active) continue;
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        pt.active = false;
        continue;
      }
      pt.vy -= pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.rx += pt.vrx * dt;
      pt.ry += pt.vry * dt;
      pt.rz += pt.vrz * dt;

      if (pt.y < 0.03 && pt.gravity > 0) {
        pt.y = 0.03;
        pt.vy = -pt.vy * pt.bounce;
        pt.vx *= 0.65;
        pt.vz *= 0.65;
        pt.vrx *= 0.6;
        pt.vry *= 0.6;
      }

      const lifeFrac = clamp(1 - pt.age / pt.maxAge, 0, 1);
      let scaleFade: number;
      let cr = pt.r;
      let cg = pt.g;
      let cb = pt.b;

      if (pt.kind === 'spark') {
        // Sparks dim and taper smoothly with remaining lifeFrac
        scaleFade = clamp(lifeFrac * 1.25, 0.08, 1.0);
        const glow = clamp(0.28 + lifeFrac * 0.72, 0, 1);
        cr = pt.r * glow;
        cg = pt.g * glow;
        cb = pt.b * glow;
      } else {
        scaleFade = clamp(lifeFrac * 1.4, 0.12, 1.0);
      }

      _dummy.position.set(pt.x, pt.y, pt.z);
      _dummy.rotation.set(pt.rx, pt.ry, pt.rz);
      _dummy.scale.set(pt.sx * scaleFade, pt.sy * scaleFade, pt.sz * scaleFade);
      _dummy.updateMatrix();
      this.cubeInst.setMatrixAt(cubeActive, _dummy.matrix);
      _color.setRGB(cr, cg, cb);
      this.cubeInst.setColorAt(cubeActive, _color);
      cubeActive++;
    }

    // 1a. Slow-floating pixel white goose feathers & dog fur tufts (batched into cubeInst => -1 DC!)
    for (let i = 0; i < MAX_FEATHERS; i++) {
      const f = this.feathers[i]!;
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.maxAge) {
        f.active = false;
        continue;
      }
      f.vx *= 1 - clamp(dt * 2.8, 0, 0.5);
      f.vz *= 1 - clamp(dt * 2.8, 0, 0.5);
      f.vy = lerp(f.vy, -0.58, clamp(dt * 4.5, 0, 1));
      const flutter = Math.sin(f.age * 7.5 + f.phase) * 0.42;
      f.x += (f.vx + flutter) * dt;
      f.y = Math.max(0.03, f.y + f.vy * dt);
      f.z += (f.vz + Math.cos(f.age * 6.0 + f.phase) * 0.25) * dt;

      if (cubeActive < MAX_CUBE_INSTANCES) {
        const s = clamp((1 - f.age / f.maxAge) * 1.6, 0.15, 1.0);
        _dummy.position.set(f.x, f.y, f.z);
        _dummy.rotation.set(Math.sin(f.age * 6 + f.phase) * 0.5, f.age * f.spin, flutter * 0.8);
        _dummy.scale.set(0.18 * s, 0.025 * s, 0.08 * s);
        _dummy.updateMatrix();
        this.cubeInst.setMatrixAt(cubeActive, _dummy.matrix);
        _color.setRGB(f.r, f.g, f.b);
        this.cubeInst.setColorAt(cubeActive, _color);
        cubeActive++;
      }
    }

    // 1b. Active projectile tracers (batched into cubeInst => -1 DC!)
    let tracerEmitted = 0;
    for (let i = 0; i < snapshot.projectiles.length && tracerEmitted < MAX_TRACERS && cubeActive < MAX_CUBE_INSTANCES; i++) {
      const pr = snapshot.projectiles[i]!;
      if (!pr.alive) continue;
      const yaw = Math.atan2(pr.vz, pr.vx);
      _dummy.position.set(pr.x, 0.72, pr.z);
      _dummy.rotation.set(0, -yaw, 0);
      _dummy.scale.set(0.95, 0.055, 0.055);
      _dummy.updateMatrix();
      this.cubeInst.setMatrixAt(cubeActive, _dummy.matrix);
      if (pr.faction === 'player') {
        _color.setRGB(1.0, 0.87, 0.36);
      } else if (pr.faction === 'guard_goose') {
        _color.setRGB(1.0, 0.52, 0.24);
      } else {
        _color.setRGB(1.0, 0.66, 0.20);
      }
      this.cubeInst.setColorAt(cubeActive, _color);
      cubeActive++;
      tracerEmitted++;
    }

    // 1c. Crossed 3D pixel muzzle flash (2 thin crossed solid boxes in cubeInst => -1 DC & zero DoubleSide!)
    if (this.muzzleFlashTimer > 0 && cubeActive + 1 < MAX_CUBE_INSTANCES) {
      const mfScale = this.muzzleFlashScale;
      const cos = Math.cos(this.muzzleFlashYaw);
      const sin = Math.sin(this.muzzleFlashYaw);
      const fx = this.muzzleFlashPos.x + cos * 0.22 * mfScale;
      const fy = this.muzzleFlashPos.y;
      const fz = this.muzzleFlashPos.z + sin * 0.22 * mfScale;
      _color.setHex(0xffe488);

      _dummy.position.set(fx, fy, fz);
      _dummy.rotation.set(0, -this.muzzleFlashYaw, 0);
      _dummy.scale.set(0.55 * mfScale, 0.04 * mfScale, 0.24 * mfScale);
      _dummy.updateMatrix();
      this.cubeInst.setMatrixAt(cubeActive, _dummy.matrix);
      this.cubeInst.setColorAt(cubeActive, _color);
      cubeActive++;

      _dummy.scale.set(0.55 * mfScale, 0.24 * mfScale, 0.04 * mfScale);
      _dummy.updateMatrix();
      this.cubeInst.setMatrixAt(cubeActive, _dummy.matrix);
      this.cubeInst.setColorAt(cubeActive, _color);
      cubeActive++;
    }

    this.cubeInst.count = cubeActive;
    this.cubeInst.visible = cubeActive > 0;
    if (cubeActive > 0) {
      this.cubeInst.instanceMatrix.needsUpdate = true;
      if (this.cubeInst.instanceColor) {
        this.cubeInst.instanceColor.needsUpdate = true;
      }
    }

    // 2. Dedicated translucent soft pixel-puff extraction smoke (T-P0-2: expands gently then shrinks to 0!)
    let smokeActive = 0;
    for (let i = 0; i < MAX_EXTRACT_SMOKE; i++) {
      const sp = this.extractSmokes[i]!;
      if (!sp.active) continue;
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        sp.active = false;
        continue;
      }
      const prog = clamp(sp.age / sp.maxAge, 0, 1);
      // Gentle upward drift with soft lateral breeze swell
      sp.x += (sp.vx + Math.sin(sp.age * 2.4 + sp.roll) * 0.14) * dt;
      sp.y += sp.vy * dt;
      sp.z += sp.vz * dt;
      sp.vy *= 1 - clamp(dt * 0.45, 0, 0.2);
      sp.roll += sp.spin * dt;

      // Smooth billow curve: rises smoothly from 0.25x -> 1.15x mid-life -> tapers to 0 cleanly at end
      const sizeBell = prog < 0.35
        ? lerp(0.24, 1.12, prog / 0.35)
        : Math.max(0.01, Math.cos(((prog - 0.35) / 0.65) * Math.PI * 0.5) * 1.12);
      const sz = sp.baseSize * sizeBell;
      const envBlend = clamp(prog * 0.85, 0, 1);

      _dummy.position.set(sp.x, sp.y, sp.z);
      _dummy.quaternion.copy(this.camera.quaternion);
      _euler.set(0, 0, sp.roll);
      _quat.setFromEuler(_euler);
      _dummy.quaternion.multiply(_quat);
      _dummy.scale.set(sz, sz, 1);
      _dummy.updateMatrix();
      this.extractSmokeInst.setMatrixAt(smokeActive, _dummy.matrix);
      _color.setRGB(
        lerp(sp.r, 0.24, envBlend),
        lerp(sp.g, 0.48, envBlend),
        lerp(sp.b, 0.34, envBlend),
      );
      this.extractSmokeInst.setColorAt(smokeActive, _color);
      smokeActive++;
    }
    this.extractSmokeInst.count = smokeActive;
    this.extractSmokeInst.visible = smokeActive > 0;
    if (smokeActive > 0) {
      this.extractSmokeInst.instanceMatrix.needsUpdate = true;
      if (this.extractSmokeInst.instanceColor) {
        this.extractSmokeInst.instanceColor.needsUpdate = true;
      }
    }
  }

  private updateCameraAndSun(snapshot: WorldSnapshot, dt: number): void {
    const p = snapshot.player;
    const isHideout = this.currentMapDef.mode === 'hideout';
    let targetX = isHideout ? p.x * 0.35 : p.x + Math.cos(p.aimYaw) * 0.85;
    let targetZ = isHideout ? p.z * 0.35 : p.z + Math.sin(p.aimYaw) * 0.85;
    let targetZoom = isHideout ? 0.92 : 1.0;

    // Looting state: smoothly nudge +6% closer & center goose + open crate in the 35% clear viewport!
    if (p.openContainerId !== null) {
      targetZoom = 0.94;
      for (let i = 0; i < snapshot.containers.length; i++) {
        const ct = snapshot.containers[i]!;
        if (ct.id === p.openContainerId) {
          targetX = p.x * 0.55 + ct.x * 0.45;
          targetZ = p.z * 0.55 + ct.z * 0.45;
          break;
        }
      }
    } else if (p.extractTimer > 0 && p.extractDuration > 0) {
      // Final 3s extraction tension: smoothly pull camera higher by +10%
      const extFrac = clamp(p.extractTimer / p.extractDuration, 0, 1);
      targetZoom = 1.0 + extFrac * 0.10;
    }

    if (!this.camInitialized) {
      this.camFocusX = targetX;
      this.camFocusZ = targetZ;
      this.camZoomScale = targetZoom;
      this.camInitialized = true;
    } else {
      const followT = clamp(dt * 7.2, 0, 1);
      this.camFocusX = lerp(this.camFocusX, targetX, followT);
      this.camFocusZ = lerp(this.camFocusZ, targetZ, followT);
      this.camZoomScale = lerp(this.camZoomScale, targetZoom, clamp(dt * 4.5, 0, 1));
    }

    // Exponentially decay recoil kick
    const kickDecay = Math.exp(-dt * 18);
    this.camKickX *= kickDecay;
    this.camKickZ *= kickDecay;

    const fx = this.camFocusX + this.camKickX;
    const fz = this.camFocusZ + this.camKickZ;

    // Base telephoto rig: ~50° pitch, 24m distance -> (0, 18.4, 15.4)
    const camY = 18.4 * this.camZoomScale;
    const camZOff = 15.4 * this.camZoomScale;
    this.camera.position.set(fx, camY, fz + camZOff);
    this.camera.lookAt(fx, 0.35, fz);

    // Sync world camera position into foreground wall capsule-ray Bayer dither shader (V5)
    this.peekCamPosUniform.value.copy(this.camera.position);

    // Keep 26m x 26m 1024px PCFSoft shadow frustum centered on player with texel snapping (zero shadow crawl!)
    const texelWorld = 26 / 1024;
    const snapX = Math.round(p.x / texelWorld) * texelWorld;
    const snapZ = Math.round(p.z / texelWorld) * texelWorld;
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.position.set(snapX - 11, 18.5, snapZ + 10);
    this.sunLight.target.updateMatrixWorld();
  }

  private stampBulletHole(x: number, z: number, nx: number, nz: number): void {
    const len = Math.hypot(nx, nz);
    const ux = len > 0.001 ? nx / len : 0;
    const uz = len > 0.001 ? nz / len : 1;

    // Orient plane's +Z normal along wall impact normal (nx, 0, nz), with slight organic spin
    _holeNormal.set(ux, 0, uz);
    _quat.setFromUnitVectors(_zAxis, _holeNormal);
    _euler.set(0, 0, this.nextRand() * Math.PI * 2);
    _dummy.quaternion.copy(_quat).multiply(_quat.setFromEuler(_euler));
    // Push decal 0.068m along surface normal so it clears 0.055m corrugated container ribs cleanly (T-P0-4)
    _dummy.position.set(
      x + ux * 0.068,
      0.70 + (this.nextRand() - 0.5) * 0.24,
      z + uz * 0.068,
    );
    const sc = 0.90 + this.nextRand() * 0.30;
    _dummy.scale.set(sc, sc, 1);
    _dummy.updateMatrix();

    const slot = this.bulletHoleCursor;
    this.bulletHoleCursor = (this.bulletHoleCursor + 1) % MAX_BULLET_HOLES;
    this.bulletHoleCount = Math.min(MAX_BULLET_HOLES, this.bulletHoleCount + 1);
    this.bulletHoleInst.setMatrixAt(slot, _dummy.matrix);
    this.bulletHoleInst.count = this.bulletHoleCount;
    this.bulletHoleInst.visible = this.bulletHoleCount > 0;
    this.bulletHoleInst.instanceMatrix.needsUpdate = true;
  }

  private clearBulletHoles(): void {
    this.bulletHoleCursor = 0;
    this.bulletHoleCount = 0;
    this.bulletHoleInst.count = 0;
    this.bulletHoleInst.visible = false;
    this.bulletHoleInst.setMatrixAt(0, _zeroMat);
    this.bulletHoleInst.instanceMatrix.needsUpdate = true;
  }

  private spawnExtractSmoke(cfg: {
    x: number; y: number; z: number;
    vx: number; vy: number; vz: number;
    baseSize: number; maxAge: number;
    r: number; g: number; b: number;
  }): void {
    const sp = this.extractSmokes[this.extractSmokeCursor]!;
    this.extractSmokeCursor = (this.extractSmokeCursor + 1) % MAX_EXTRACT_SMOKE;
    sp.active = true;
    sp.x = cfg.x; sp.y = cfg.y; sp.z = cfg.z;
    sp.vx = cfg.vx; sp.vy = cfg.vy; sp.vz = cfg.vz;
    sp.baseSize = cfg.baseSize;
    sp.roll = this.nextRand() * Math.PI * 2;
    sp.spin = (this.nextRand() - 0.5) * 1.4;
    sp.age = 0;
    sp.maxAge = cfg.maxAge;
    sp.r = cfg.r; sp.g = cfg.g; sp.b = cfg.b;
  }

  private nextRand(): number {
    this.vfxSeed = (this.vfxSeed + 1) | 0;
    return detRand(this.vfxSeed);
  }

  private spawnCubeParticle(cfg: {
    kind?: CubeParticleKind;
    x: number; y: number; z: number;
    vx: number; vy: number; vz: number;
    sx: number; sy: number; sz: number;
    gravity: number; bounce: number; maxAge: number;
    r: number; g: number; b: number;
  }): void {
    const pt = this.cubeParticles[this.cubeCursor]!;
    this.cubeCursor = (this.cubeCursor + 1) % MAX_CUBE_PARTICLES;
    pt.active = true;
    pt.kind = cfg.kind ?? 'default';
    pt.x = cfg.x; pt.y = cfg.y; pt.z = cfg.z;
    pt.vx = cfg.vx; pt.vy = cfg.vy; pt.vz = cfg.vz;
    pt.rx = this.nextRand() * 6.28;
    pt.ry = this.nextRand() * 6.28;
    pt.rz = this.nextRand() * 6.28;
    pt.vrx = (this.nextRand() - 0.5) * 14;
    pt.vry = (this.nextRand() - 0.5) * 14;
    pt.vrz = (this.nextRand() - 0.5) * 14;
    pt.sx = cfg.sx; pt.sy = cfg.sy; pt.sz = cfg.sz;
    pt.gravity = cfg.gravity;
    pt.bounce = cfg.bounce;
    pt.age = 0;
    pt.maxAge = cfg.maxAge;
    pt.r = cfg.r; pt.g = cfg.g; pt.b = cfg.b;
  }

  private spawnFeather(cfg: {
    x: number; y: number; z: number;
    vx: number; vy: number; vz: number;
    r: number; g: number; b: number;
  }): void {
    const f = this.feathers[this.featherCursor]!;
    this.featherCursor = (this.featherCursor + 1) % MAX_FEATHERS;
    f.active = true;
    f.x = cfg.x; f.y = cfg.y; f.z = cfg.z;
    f.vx = cfg.vx; f.vy = cfg.vy; f.vz = cfg.vz;
    f.phase = this.nextRand() * Math.PI * 2;
    f.spin = (this.nextRand() - 0.5) * 5.0;
    f.age = 0;
    f.maxAge = 1.2 + this.nextRand() * 0.65;
    f.r = cfg.r; f.g = cfg.g; f.b = cfg.b;
  }

  private clearParticles(): void {
    for (let i = 0; i < MAX_CUBE_PARTICLES; i++) {
      this.cubeParticles[i]!.active = false;
    }
    for (let i = 0; i < MAX_EXTRACT_SMOKE; i++) {
      this.extractSmokes[i]!.active = false;
    }
    for (let i = 0; i < MAX_FEATHERS; i++) {
      this.feathers[i]!.active = false;
    }
    for (let i = 0; i < MAX_BLAST_BALLS; i++) {
      this.transientBlasts[i]!.active = false;
    }
    this.cubeInst.count = 0;
    this.cubeInst.visible = false;
    this.extractSmokeInst.count = 0;
    this.extractSmokeInst.visible = false;
    this.barrelInst.count = 0;
    this.barrelInst.visible = false;
    this.grenadeInst.count = 0;
    this.grenadeInst.visible = false;
    this.tacticalRingInst.count = 0;
    this.tacticalRingInst.visible = false;
    this.blastBallInst.count = 0;
    this.blastBallInst.visible = false;
    this.campfireFlameInst.count = 0;
    this.campfireFlameInst.visible = false;
    this.bossLaserMesh.visible = false;
    this.muzzleFlashTimer = 0;
    this.muzzleLight.intensity = 0;
    // Clear unused matrices cleanly
    this.cubeInst.setMatrixAt(0, _zeroMat);
    this.extractSmokeInst.setMatrixAt(0, _zeroMat);
  }

  private clearEnemies(): void {
    for (const rig of this.enemyRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.enemyRigs.clear();
    this.enemyHitFreeze.clear();
  }

  private disposeMapResources(): void {
    if (this.skirtMesh) {
      this.skirtMesh.parent?.remove(this.skirtMesh);
      this.skirtMesh.geometry.dispose();
      const skirtMat = this.skirtMesh.material as MeshStandardMaterial;
      skirtMat.map = null; // Release shared texture ref without disposing PixelTextureBank asset
      skirtMat.dispose();
      this.skirtMesh = null;
    }
    if (this.groundMesh) {
      this.scene.remove(this.groundMesh);
      this.groundMesh.geometry.dispose();
      const mat = this.groundMesh.material as MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
      this.groundMesh = null;
    }
    if (this.staticWorld) {
      this.scene.remove(this.staticWorld.group);
      this.staticWorld.dispose();
      this.staticWorld = null;
    }
    if (this.mapStaticAtlas) {
      this.mapStaticAtlas.dispose();
      this.mapStaticAtlas = null;
    }
    if (this.hideoutStations) {
      this.scene.remove(this.hideoutStations.group);
      this.hideoutStations.dispose();
      this.hideoutStations = null;
    }
    for (let i = 0; i < this.roofRigs.length; i++) {
      const r = this.roofRigs[i]!;
      this.scene.remove(r.mesh);
      r.dispose();
    }
    this.roofRigs = [];

    for (const rig of this.doorRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.doorRigs.clear();

    if (this.grassMesh) {
      this.scene.remove(this.grassMesh);
      this.grassMesh.geometry.dispose();
      (this.grassMesh.material as MeshStandardMaterial).dispose();
      this.grassMesh.dispose();
      this.grassMesh = null;
    }

    this.extractVisuals = [];
    this.campfires = [];
    this.scene.fog = null;
    this.extractDiscInst.count = 0;
    this.extractDiscInst.visible = false;
    this.extractSmokeInst.count = 0;
    this.extractSmokeInst.visible = false;
    this.campfireFlameInst.count = 0;
    this.campfireFlameInst.visible = false;
    this.barrelInst.count = 0;
    this.barrelInst.visible = false;
    this.grenadeInst.count = 0;
    this.grenadeInst.visible = false;
    this.tacticalRingInst.count = 0;
    this.tacticalRingInst.visible = false;
    this.blastBallInst.count = 0;
    this.blastBallInst.visible = false;
    this.bossLaserMesh.visible = false;
  }

  render(): void {
    if (this.disposed) return;

    const nowMs = this.platform.now();
    if (this.lastRenderTimeMs > 0 && nowMs > this.lastRenderTimeMs) {
      const deltaMs = nowMs - this.lastRenderTimeMs;
      if (deltaMs <= 250) {
        const instFps = 1000 / Math.max(1, deltaMs);
        this.fpsSmooth = lerp(this.fpsSmooth, clamp(instFps, 1, 144), 0.12);
        if (!this.externalQualityDriven) {
          this.updateAdaptiveQuality(deltaMs / 1000, this.inActiveRaid, this.fpsSmooth, false);
        }
      } else if (!this.externalQualityDriven) {
        this.lowFpsAccumSec = 0;
      }
    }
    this.lastRenderTimeMs = nowMs;

    // Exact per-frame telemetry with autoReset = false
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);

    // Optional WeChat 2D HUD offscreen canvas composite pass (+1 DC only when active)
    if (this.hudOverlayMesh && this.hudScene && this.hudCamera) {
      const prevAutoClear = this.renderer.autoClear;
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.hudScene, this.hudCamera);
      this.renderer.autoClear = prevAutoClear;
    }

    this.lastDrawCalls = this.renderer.info.render.calls;
    this.lastTriangles = this.renderer.info.render.triangles;
  }

  getFrameStats(): FrameStats {
    return {
      drawCalls: this.lastDrawCalls,
      triangles: this.lastTriangles,
      fps: Math.round(this.fpsSmooth),
    };
  }

  getMemoryStats(): MemoryStats {
    return {
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      drawCalls: this.lastDrawCalls,
      triangles: this.lastTriangles,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.disposeMapResources();
    this.clearEnemies();

    if (this.hudOverlayTex) {
      this.hudOverlayTex.dispose();
      this.hudOverlayTex = null;
    }
    if (this.hudOverlayMesh && this.hudScene) {
      this.hudScene.remove(this.hudOverlayMesh);
      this.hudOverlayMesh.geometry.dispose();
      (this.hudOverlayMesh.material as MeshBasicMaterial).dispose();
      this.hudOverlayMesh = null;
    }

    this.fovMask.dispose();
    this.scene.remove(this.companionGosling.mesh);
    this.companionGosling.dispose();
    this.playerRig.dispose();

    this.scene.remove(this.containerBaseInst);
    this.scene.remove(this.containerLidInst);
    this.containerBaseInst.geometry.dispose();
    this.containerLidInst.geometry.dispose();
    this.containerBaseInst.dispose();
    this.containerLidInst.dispose();
    this.containerMat.dispose();

    this.scene.remove(this.extractDiscInst);
    this.extractDiscInst.geometry.dispose();
    this.extractDiscMat.dispose();
    this.extractDiscInst.dispose();

    this.scene.remove(this.extractSmokeInst);
    this.extractSmokeInst.geometry.dispose();
    (this.extractSmokeInst.material as MeshBasicMaterial).dispose();
    this.extractSmokeInst.dispose();

    this.scene.remove(this.cubeInst);
    this.cubeInst.geometry.dispose();
    (this.cubeInst.material as MeshBasicMaterial).dispose();
    this.cubeInst.dispose();

    this.scene.remove(this.dynShadowInst);
    this.dynShadowInst.geometry.dispose();
    (this.dynShadowInst.material as MeshBasicMaterial).dispose();
    this.dynShadowInst.dispose();

    this.scene.remove(this.bulletHoleInst);
    this.bulletHoleInst.geometry.dispose();
    (this.bulletHoleInst.material as MeshBasicMaterial).dispose();
    this.bulletHoleInst.dispose();

    this.scene.remove(this.barrelInst);
    this.barrelInst.geometry.dispose();
    this.barrelInst.dispose();

    this.scene.remove(this.grenadeInst);
    this.grenadeInst.geometry.dispose();
    this.grenadeInst.dispose();
    this.propPaletteMat.dispose();

    this.scene.remove(this.tacticalRingInst);
    this.tacticalRingInst.geometry.dispose();
    (this.tacticalRingInst.material as MeshBasicMaterial).dispose();
    this.tacticalRingInst.dispose();

    this.scene.remove(this.blastBallInst);
    this.blastBallInst.geometry.dispose();
    (this.blastBallInst.material as MeshBasicMaterial).dispose();
    this.blastBallInst.dispose();

    this.scene.remove(this.campfireFlameInst);
    this.campfireFlameInst.geometry.dispose();
    (this.campfireFlameInst.material as MeshBasicMaterial).dispose();
    this.campfireFlameInst.dispose();

    this.scene.remove(this.bossLaserMesh);
    this.bossLaserMesh.geometry.dispose();
    this.bossLaserMat.dispose();

    this.scene.remove(this.aimGuideMesh);
    this.aimGuideMesh.geometry.dispose();
    this.aimGuideMat.dispose();

    this.scene.remove(this.shotgunFanMesh);
    this.shotgunFanMesh.geometry.dispose();
    this.shotgunFanMat.dispose();

    this.scene.remove(this.lockReticleMesh);
    this.lockReticleMesh.geometry.dispose();
    this.lockReticleMat.dispose();

    this.textures.dispose();
    this.renderer.dispose();
  }
}
