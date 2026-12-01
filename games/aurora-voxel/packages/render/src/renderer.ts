import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  ABYSS_DESCENT_DURATION,
  BOSS_EXTRACT_DURATION,
  CHEST_LOCKPICK_DURATION,
  HOLDOUT_EXTRACTION_DURATION,
  RARITY_META,
  VALUABLE_IDS,
  VALUABLE_META,
  WEAPON_IDS,
  type AuroraWorld,
  type AutoTargetInfo,
  type BossId,
  type EnemyKind,
  type PickupKind,
  type PropKind,
  type SimEvent,
  type ValuableKind,
} from '@aurora-voxel/core';
import { createArchipelagoScene, type ArchipelagoScene } from './archipelago-mesh.ts';
import { FxSystem } from './fx.ts';
import {
  createPlayerVisual,
  getBakedModelLibrary,
  mergePlacedVoxelGeometries,
  type PlacedVoxelSlice,
  type PlayerVisual,
} from './models.ts';
import { createContactShadowTexture, createSkyBackdrop, createSoftGlowTexture, type SkyBackdrop } from './sky.ts';
import { createStylizedVoxelMaterial } from './voxel-baker.ts';

export interface RenderCanvasSurface {
  width: number;
  height: number;
  style?: { width?: string; height?: string };
  getContext?(contextId: string, options?: unknown): unknown;
}

export interface RenderHost {
  canvas: RenderCanvasSurface;
  getWidth(): number;
  getHeight(): number;
  getDpr(): number;
  getViewportRect?(): { left: number; top: number; width: number; height: number };
}

export interface FrameStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export interface RenderStats {
  calls: number;
  triangles: number;
  activeDebris: number;
  pixelRatio: number;
  geometries: number;
  textures: number;
}

export type CameraViewMode = 'lobby' | 'armory' | 'combat';

export interface DragPreviewState {
  kind: 'none' | 'aim' | 'slash' | 'grenade';
  dirX: number;
  dirZ: number;
  targetX: number;
  targetZ: number;
}

interface PropWobbleState {
  wobbleAngleX: number;
  wobbleAngleZ: number;
  wobbleVelX: number;
  wobbleVelZ: number;
  baseTiltX: number;
  baseTiltZ: number;
}

const MAX_ENEMIES_PER_KIND = 20;
const MAX_PROPS_PER_KIND = 64;
const MAX_PROJ_PER_KIND = 72;
const MAX_BOLT_INST = 320;
const MAX_ORB_INST = 192;
const MAX_GROUND_RINGS = 224;
const REGULAR_ENEMY_KINDS: readonly Exclude<EnemyKind, 'boss'>[] = [
  'roller',
  'prism',
  'sentinel',
  'sniper',
  'bomber',
];
const PROP_KINDS: readonly PropKind[] = ['jar', 'pillar', 'parapet', 'brazier', 'vault_seal'];
const PICKUP_KINDS: readonly PickupKind[] = ['stardust', 'heal', 'chest', 'loot'];

interface CampPedestalSpot {
  kind: ValuableKind;
  x: number;
  z: number;
  rotY: number;
}

function buildCampPedestalSpots(): readonly CampPedestalSpot[] {
  const spots: CampPedestalSpot[] = [];
  // Front Crescent (7 pedestals: Ch1..Ch2 + Ch3 Vault) on dry central-east courtyard
  for (let i = 0; i < 7; i++) {
    const deg = -52 + i * 16;
    const rad = (deg * Math.PI) / 180;
    const x = -0.6 + Math.sin(rad) * 5.4;
    const z = 3.2 - Math.cos(rad) * 5.4;
    const kind = VALUABLE_IDS[i]!;
    spots.push({
      kind,
      x,
      z,
      rotY: Math.atan2(1.2 - x, 6.2 - z),
    });
  }
  // Back Grand Crescent (8 pedestals: Ch3 Boss/Depth + Ch4..Ch5) on dry north plaza
  for (let j = 0; j < 8; j++) {
    const deg = -56 + j * 14;
    const rad = (deg * Math.PI) / 180;
    const x = -1.2 + Math.sin(rad) * 8.4;
    const z = 1.2 - Math.cos(rad) * 8.4;
    const kind = VALUABLE_IDS[7 + j]!;
    spots.push({
      kind,
      x,
      z,
      rotY: Math.atan2(1.2 - x, 6.2 - z),
    });
  }
  return spots;
}

const CAMP_PEDESTAL_SPOTS: readonly CampPedestalSpot[] = buildCampPedestalSpots();

export class AuroraRenderer {
  private readonly host: RenderHost;
  private readonly renderer: WebGLRenderer;
  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;
  private readonly keyLight: DirectionalLight;
  private readonly sky: SkyBackdrop;
  private archipelago: ArchipelagoScene;
  private readonly fx: FxSystem;
  private readonly playerVisual: PlayerVisual;
  private readonly shadowTex = createContactShadowTexture();
  private readonly glowTex = createSoftGlowTexture();

  // Batched InstancedMeshes for Props across ALL 4 islands
  private readonly propInst: Record<PropKind, InstancedMesh>;
  private readonly propWobbles = new Map<number, PropWobbleState>();

  // Unified Ground Contact Shadow & Ground Tactical Ring Batches (saves 7+ Draw Calls per frame!)
  private readonly groundShadowInst: InstancedMesh;
  private readonly groundRingInst: InstancedMesh;

  // Batched InstancedMeshes for all regular Enemy kinds + Dedicated Multi-Part Micro-Voxel Boss Rig!
  private readonly enemyInst: Record<Exclude<EnemyKind, 'boss'>, InstancedMesh>;
  private readonly bossVisualGroup: Group;
  private readonly bossBodyMesh: Mesh;
  private readonly bossSubMesh: Mesh;
  private readonly bossVoxelMat: ReturnType<typeof createStylizedVoxelMaterial>;
  private currentBossId: BossId = 'bronze_colossus';
  private windParticleTimer = 0;
  private inhaleParticleTimer = 0;
  private readonly enemyHpBarInst: InstancedMesh;

  // Batched InstancedMeshes for Projectiles (Box bolts + Sphere orbs + 2 Voxel specials = max 4 DC!)
  private readonly boltProjInst: InstancedMesh;
  private readonly orbProjInst: InstancedMesh;
  private readonly missileProjInst: InstancedMesh;
  private readonly parryOrbProjInst: InstancedMesh;

  // Batched Sculpted Voxel Floor Pickups (Stardust Crystal, Emerald Heal Vial, Ornate Star Chest, Rarity Loot!)
  private readonly pickupInst: Record<PickupKind, InstancedMesh>;
  private readonly lootBeamInst: InstancedMesh;
  private readonly heroOccPos = new Vector3(0, 0, 999);

  // Sovereign Boss Astrolabe Halo!
  private readonly bossHaloGroup: Group;
  private readonly bossHaloOuter: Mesh;
  private readonly bossHaloInner: Mesh;
  private readonly bossHaloOuterMat: MeshBasicMaterial;
  private readonly bossHaloInnerMat: MeshBasicMaterial;

  // Auto-target reticle
  private readonly targetReticle: Mesh;
  private readonly targetReticleMat: MeshBasicMaterial;

  // Pre-allocated scratch objects
  private readonly dummy = new Object3D();
  private readonly tmpCol = new Color();
  private readonly tmpVec = new Vector3();
  private readonly unitScale = new Vector3(1, 1, 1);

  // Seamless 3-Mode Cinematic Follow-Camera ('lobby' | 'armory' 3D Turntable | 'combat' 38deg Isometric!)
  private readonly camLookAt = new Vector3(0, 0.85, 3.5);
  private readonly camCurOffset = new Vector3(0, 9.2, 13.8);
  private readonly camDesiredOffset = new Vector3(0, 14.5, 18.4);
  private readonly armoryTurntable: Group;
  private readonly armoryTurntableRing: Mesh;
  private readonly campPedestalInst: InstancedMesh;
  private readonly campTrophyMesh: Mesh;
  private campTrophyGeo: BufferGeometry | null = null;
  private discoveredSignature = '__uninitialized__';
  private readonly unlockedValuableSet = new Set<ValuableKind>();
  private armoryYaw = 0.88;
  private baseFov = 29.0;
  private trauma = 0;
  private camKickX = 0;
  private camKickZ = 0;
  private fovOffset = 0;
  private gunRecoil = 0;
  private dashGhostTimer = 0;
  private onStardustArrived?: () => void;

  constructor(host: RenderHost, world: AuroraWorld, onStardustArrived?: () => void) {
    this.host = host;
    this.onStardustArrived = onStardustArrived;

    type WebGLCanvasParam = NonNullable<ConstructorParameters<typeof WebGLRenderer>[0]>['canvas'];
    this.renderer = new WebGLRenderer({
      canvas: host.canvas as unknown as WebGLCanvasParam,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.info.autoReset = false;
    const dpr = Math.min(host.getDpr(), 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(host.getWidth(), host.getHeight(), false);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = false;

    this.scene = new Scene();
    this.scene.background = new Color(0x0b1020);

    this.camera = new PerspectiveCamera(28.5, host.getWidth() / Math.max(1, host.getHeight()), 2.0, 520);
    this.camera.position.set(0, 34.5, 30.5);
    this.camera.lookAt(0, 0, 2.5);

    const hemi = new HemisphereLight(0xc2d8ff, 0x263252, 0.94);
    this.scene.add(hemi);

    this.keyLight = new DirectionalLight(0xfff1d6, 1.38);
    this.keyLight.position.set(-16, 28, 15);
    this.keyLight.castShadow = false;
    const shadowRes = host.getWidth() < 900 ? 512 : 1024;
    this.keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.keyLight.shadow.camera.left = -26;
    this.keyLight.shadow.camera.right = 26;
    this.keyLight.shadow.camera.top = 26;
    this.keyLight.shadow.camera.bottom = -26;
    this.keyLight.shadow.camera.near = 6;
    this.keyLight.shadow.camera.far = 75;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.045;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const rimLight = new DirectionalLight(0x4df0e6, 0.45);
    rimLight.position.set(20, 14, -22);
    this.scene.add(rimLight);

    this.sky = createSkyBackdrop(world.getActiveZone().theme, world.chapter);
    (this.scene.background as Color).setHex(this.sky.getFogColor());
    this.scene.add(this.sky.group);

    this.archipelago = createArchipelagoScene(world.map, this.heroOccPos);
    this.scene.add(this.archipelago.group);

    this.fx = new FxSystem(world.map, this.glowTex);
    this.scene.add(this.fx.group);

    this.playerVisual = createPlayerVisual(this.shadowTex);
    this.playerVisual.root.scale.setScalar(1.18);
    this.scene.add(this.playerVisual.root);
    this.updateResponsiveCameraProfile();

    const lib = getBakedModelLibrary();
    const sharedVoxelMat = createStylizedVoxelMaterial();
    const occVoxelMat = createStylizedVoxelMaterial({ occlusionTarget: this.heroOccPos });

    // 1. Batched Props (tall pillars use Bayer screen-door occlusion dithering when blocking hero!)
    const makePropInst = (kind: PropKind): InstancedMesh => {
      const mat = kind === 'pillar' ? occVoxelMat : sharedVoxelMat;
      const inst = new InstancedMesh(lib.props[kind], mat, MAX_PROPS_PER_KIND);
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      inst.count = 0;
      inst.visible = false;
      inst.instanceMatrix.setUsage(DynamicDrawUsage);
      this.scene.add(inst);
      return inst;
    };
    this.propInst = {
      jar: makePropInst('jar'),
      pillar: makePropInst('pillar'),
      parapet: makePropInst('parapet'),
      brazier: makePropInst('brazier'),
      vault_seal: makePropInst('vault_seal'),
    };

    const totalShadowSlots = 480;
    this.groundShadowInst = new InstancedMesh(
      new PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.56 }),
      totalShadowSlots,
    );
    this.groundShadowInst.frustumCulled = false;
    this.groundShadowInst.count = 0;
    this.groundShadowInst.visible = false;
    this.groundShadowInst.instanceMatrix.setUsage(DynamicDrawUsage);
    this.scene.add(this.groundShadowInst);

    this.groundRingInst = new InstancedMesh(
      new RingGeometry(0.84, 1.0, 28).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        side: DoubleSide,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      MAX_GROUND_RINGS,
    );
    this.groundRingInst.frustumCulled = false;
    this.groundRingInst.count = 0;
    this.groundRingInst.visible = false;
    this.groundRingInst.instanceMatrix.setUsage(DynamicDrawUsage);
    this.scene.add(this.groundRingInst);

    // 2. Batched Regular Enemies + Dedicated Multi-Part Micro-Voxel Boss Rig (5 distinct Boss silhouettes!)
    const makeEnemyInst = (kind: Exclude<EnemyKind, 'boss'>): InstancedMesh => {
      const inst = new InstancedMesh(lib.enemies[kind], sharedVoxelMat, MAX_ENEMIES_PER_KIND);
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      inst.count = 0;
      inst.visible = false;
      inst.instanceMatrix.setUsage(DynamicDrawUsage);
      this.scene.add(inst);
      return inst;
    };
    this.enemyInst = {
      roller: makeEnemyInst('roller'),
      prism: makeEnemyInst('prism'),
      sentinel: makeEnemyInst('sentinel'),
      sniper: makeEnemyInst('sniper'),
      bomber: makeEnemyInst('bomber'),
    };

    this.bossVoxelMat = createStylizedVoxelMaterial({ withFlashUniform: true });
    this.bossVisualGroup = new Group();
    this.bossVisualGroup.visible = false;
    this.bossBodyMesh = new Mesh(lib.bossBodies.bronze_colossus, this.bossVoxelMat);
    this.bossBodyMesh.castShadow = true;
    this.bossBodyMesh.receiveShadow = true;
    this.bossSubMesh = new Mesh(lib.bossSubParts.bronze_colossus, this.bossVoxelMat);
    this.bossSubMesh.castShadow = true;
    this.bossSubMesh.receiveShadow = true;
    this.bossVisualGroup.add(this.bossBodyMesh, this.bossSubMesh);
    this.scene.add(this.bossVisualGroup);

    const totalEnemySlots = MAX_ENEMIES_PER_KIND * 5 + 2;
    this.enemyHpBarInst = new InstancedMesh(
      new PlaneGeometry(1.0, 0.13),
      new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide }),
      totalEnemySlots * 2,
    );
    this.enemyHpBarInst.frustumCulled = false;
    this.enemyHpBarInst.count = 0;
    this.enemyHpBarInst.visible = false;
    this.enemyHpBarInst.instanceMatrix.setUsage(DynamicDrawUsage);
    this.scene.add(this.enemyHpBarInst);

    // 3. Batched Projectiles (Unified Box Bolts + Unified Sphere Orbs + 2 Voxel Specials = max 4 DC!)
    this.boltProjInst = new InstancedMesh(
      new BoxGeometry(1, 1, 1),
      new MeshBasicMaterial({ color: 0xffffff }),
      MAX_BOLT_INST,
    );
    this.boltProjInst.frustumCulled = false;
    this.boltProjInst.count = 0;
    this.boltProjInst.visible = false;
    this.boltProjInst.instanceMatrix.setUsage(DynamicDrawUsage);
    this.scene.add(this.boltProjInst);

    this.orbProjInst = new InstancedMesh(
      new SphereGeometry(1, 10, 10),
      new MeshBasicMaterial({ color: 0xffffff }),
      MAX_ORB_INST,
    );
    this.orbProjInst.frustumCulled = false;
    this.orbProjInst.count = 0;
    this.orbProjInst.visible = false;
    this.orbProjInst.instanceMatrix.setUsage(DynamicDrawUsage);
    this.scene.add(this.orbProjInst);

    this.missileProjInst = new InstancedMesh(lib.missile, sharedVoxelMat, MAX_PROJ_PER_KIND);
    this.missileProjInst.frustumCulled = false;
    this.missileProjInst.count = 0;
    this.missileProjInst.visible = false;
    this.missileProjInst.instanceMatrix.setUsage(DynamicDrawUsage);
    this.scene.add(this.missileProjInst);

    this.parryOrbProjInst = new InstancedMesh(lib.parryOrb, sharedVoxelMat, MAX_PROJ_PER_KIND);
    this.parryOrbProjInst.frustumCulled = false;
    this.parryOrbProjInst.count = 0;
    this.parryOrbProjInst.visible = false;
    this.parryOrbProjInst.instanceMatrix.setUsage(DynamicDrawUsage);
    this.scene.add(this.parryOrbProjInst);

    this.targetReticleMat = new MeshBasicMaterial({
      color: 0x4df0e6,
      transparent: true,
      opacity: 0.85,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.targetReticle = new Mesh(new RingGeometry(0.75, 0.92, 4).rotateX(-Math.PI / 2), this.targetReticleMat);
    this.targetReticle.position.y = 0.06;
    this.targetReticle.visible = false;
    this.scene.add(this.targetReticle);

    // 4. Batched Sculpted Voxel Floor Pickups (selective per-voxel emissive keeps obsidian & brass ultra-crisp!)
    const makePickupInst = (kind: PickupKind): InstancedMesh => {
      const inst = new InstancedMesh(lib.pickups[kind], sharedVoxelMat, kind === 'chest' ? 12 : 36);
      inst.castShadow = false;
      inst.receiveShadow = kind === 'chest';
      inst.frustumCulled = false;
      inst.count = 0;
      inst.visible = false;
      inst.instanceMatrix.setUsage(DynamicDrawUsage);
      this.scene.add(inst);
      return inst;
    };
    this.pickupInst = {
      stardust: makePickupInst('stardust'),
      heal: makePickupInst('heal'),
      chest: makePickupInst('chest'),
      loot: makePickupInst('loot'),
    };

    // Batched Vertical Rarity Loot & Star-Chest Beacons!
    this.lootBeamInst = new InstancedMesh(
      new CylinderGeometry(0.16, 0.44, 5.4, 10, 1, true),
      new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.24,
        side: DoubleSide,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      24,
    );
    this.lootBeamInst.frustumCulled = false;
    this.lootBeamInst.count = 0;
    this.lootBeamInst.visible = false;
    this.lootBeamInst.instanceMatrix.setUsage(DynamicDrawUsage);
    this.scene.add(this.lootBeamInst);

    // 5b. Sovereign Boss Imperial Ground Aura & Crown Astrolabe Halo (smooth 36-seg rings — zero shoulder clipping!)
    this.bossHaloGroup = new Group();
    this.bossHaloOuterMat = new MeshBasicMaterial({
      color: 0xf5c676,
      transparent: true,
      opacity: 0.78,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.bossHaloInnerMat = new MeshBasicMaterial({
      color: 0xff3e6c,
      transparent: true,
      opacity: 0.68,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.bossHaloOuter = new Mesh(new RingGeometry(2.45, 2.74, 36).rotateX(-Math.PI / 2), this.bossHaloOuterMat);
    this.bossHaloOuter.position.y = 0.14;
    this.bossHaloInner = new Mesh(new RingGeometry(1.42, 1.62, 32).rotateX(-Math.PI / 2), this.bossHaloInnerMat);
    this.bossHaloInner.position.y = 4.15;
    this.bossHaloInner.rotation.x = 0.18;
    this.bossHaloGroup.add(this.bossHaloOuter, this.bossHaloInner);
    this.bossHaloGroup.visible = false;
    this.scene.add(this.bossHaloGroup);

    // 6. Sculpted 3D Armory Showcase Turntable Ring (visible in Lobby & Armory Close-Up!)
    this.armoryTurntable = new Group();
    const ttOuter = new Mesh(
      new RingGeometry(1.38, 1.56, 32).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: 0xf5c676,
        transparent: true,
        opacity: 0.78,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    const ttInner = new Mesh(
      new RingGeometry(1.02, 1.14, 6).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: 0x4df0e6,
        transparent: true,
        opacity: 0.56,
        side: DoubleSide,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    const ttDisc = new Mesh(
      new CircleGeometry(1.42, 24).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: 0x1e384a,
        transparent: true,
        opacity: 0.28,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    ttOuter.position.y = 0.06;
    ttInner.position.y = 0.07;
    ttDisc.position.y = 0.04;
    this.armoryTurntableRing = ttInner;
    this.armoryTurntable.add(ttDisc, ttOuter, ttInner);
    this.armoryTurntable.visible = false;
    this.scene.add(this.armoryTurntable);

    // 7. Batched 15-Pedestal Star-Reliquary Gallery + 1 Merged Trophy Mesh (Camp ONLY -> 0 DC in Combat!)
    this.campPedestalInst = new InstancedMesh(
      lib.antiquePedestal,
      sharedVoxelMat,
      CAMP_PEDESTAL_SPOTS.length,
    );
    this.campPedestalInst.frustumCulled = false;
    this.campPedestalInst.count = CAMP_PEDESTAL_SPOTS.length;
    this.campPedestalInst.visible = false;
    this.scene.add(this.campPedestalInst);

    this.campTrophyMesh = new Mesh(new BufferGeometry(), sharedVoxelMat);
    this.campTrophyMesh.frustumCulled = false;
    this.campTrophyMesh.visible = false;
    this.scene.add(this.campTrophyMesh);
    this.setDiscoveredValuables([]);

    this.syncPropWobbleMap(world);
  }

  /**
   * Updates the 15 Camp Display Pedestals & rebuilds the single merged 3D Trophy sculpture mesh
   * ONLY when the unlocked `discoveredValuables` signature changes (disposing old geometry cleanly).
   */
  setDiscoveredValuables(kinds: readonly ValuableKind[]): void {
    const validSorted: ValuableKind[] = [];
    for (let i = 0; i < kinds.length; i++) {
      const k = kinds[i]!;
      if (VALUABLE_IDS.indexOf(k) >= 0 && validSorted.indexOf(k) < 0) {
        validSorted.push(k);
      }
    }
    validSorted.sort();
    const sig = validSorted.join(',');
    if (sig === this.discoveredSignature) {
      return;
    }
    this.discoveredSignature = sig;
    this.unlockedValuableSet.clear();
    for (let i = 0; i < validSorted.length; i++) {
      this.unlockedValuableSet.add(validSorted[i]!);
    }

    const lib = getBakedModelLibrary();
    const trophySlices: PlacedVoxelSlice[] = [];
    for (let i = 0; i < CAMP_PEDESTAL_SPOTS.length; i++) {
      const spot = CAMP_PEDESTAL_SPOTS[i]!;
      const unlocked = this.unlockedValuableSet.has(spot.kind);
      this.dummy.position.set(spot.x, 0, spot.z);
      this.dummy.rotation.set(0, spot.rotY, 0);
      this.dummy.scale.setScalar(unlocked ? 1.04 : 0.96);
      this.dummy.updateMatrix();
      this.campPedestalInst.setMatrixAt(i, this.dummy.matrix);
      if (unlocked) {
        this.tmpCol.setRGB(1.06, 1.01, 0.92);
        trophySlices.push({
          geo: lib.antiqueTrophies[spot.kind],
          x: spot.x,
          y: 1.16,
          z: spot.z,
          rotY: spot.rotY,
          scale: 1.16,
        });
      } else {
        this.tmpCol.setRGB(0.42, 0.48, 0.6);
      }
      this.campPedestalInst.setColorAt(i, this.tmpCol);
    }
    this.campPedestalInst.instanceMatrix.needsUpdate = true;
    if (this.campPedestalInst.instanceColor) {
      this.campPedestalInst.instanceColor.needsUpdate = true;
    }

    const prevGeo = this.campTrophyMesh.geometry;
    if (trophySlices.length > 0) {
      const nextGeo = mergePlacedVoxelGeometries(trophySlices);
      this.campTrophyGeo = nextGeo;
      this.campTrophyMesh.geometry = nextGeo;
    } else {
      this.campTrophyGeo = null;
      this.campTrophyMesh.geometry = new BufferGeometry();
    }
    prevGeo.dispose();
  }

  /** Rebuild archipelago cleanly on run restart or Depth Tier +1 descent (never recreates WebGLRenderer!) */
  rebuildWorld(world: AuroraWorld): void {
    this.scene.remove(this.archipelago.group);
    this.archipelago.dispose();

    this.archipelago = createArchipelagoScene(world.map, this.heroOccPos);
    this.scene.add(this.archipelago.group);

    this.sky.setTheme(world.getActiveZone().theme, world.chapter);
    (this.scene.background as Color).setHex(this.sky.getFogColor());
    this.fx.setMap(world.map, world.unlockedStage);

    this.syncPropWobbleMap(world);
    this.camLookAt.set(world.player.x, 0.72, world.player.z);
    this.trauma = 0;
    this.camKickX = 0;
    this.camKickZ = 0;
    this.fovOffset = 0;
    this.gunRecoil = 0;
    this.dashGhostTimer = 0;
    this.playerVisual.bodyMat.userData.uFlash.value = 0;
    this.bossVoxelMat.userData.uFlash.value = 0;
    this.bossVisualGroup.visible = false;
    this.bossHaloGroup.visible = false;
  }

  private syncPropWobbleMap(world: AuroraWorld): void {
    this.propWobbles.clear();
    for (let i = 0; i < world.props.length; i++) {
      const prop = world.props[i]!;
      this.propWobbles.set(prop.id, {
        wobbleAngleX: 0,
        wobbleAngleZ: 0,
        wobbleVelX: 0,
        wobbleVelZ: 0,
        baseTiltX: 0,
        baseTiltZ: 0,
      });
    }
  }

  private updateResponsiveCameraProfile(): void {
    const w = this.host.getWidth();
    const h = Math.max(1, this.host.getHeight());
    const isPortrait = h > w;
    const isMobile = Math.min(w, h) < 560 || w < 960;

    if (isPortrait) {
      // Mobile Portrait: 39deg Brawl-Stars isometric relief
      this.camDesiredOffset.set(0, 18.5, 21.8);
      this.baseFov = 32.0;
    } else if (isMobile) {
      // Mobile Landscape: 38deg Golden Isometric Camera (releases full 3D hero, pillar & Boss verticality!)
      this.camDesiredOffset.set(0, 14.5, 18.4);
      this.baseFov = 29.0;
    } else {
      // Desktop: lush 38.5deg architectural diorama framing
      this.camDesiredOffset.set(0, 18.2, 22.8);
      this.baseFov = 28.0;
    }
  }

  rotateArmoryHero(deltaRad: number): void {
    this.armoryYaw += deltaRad;
  }

  resetArmoryYaw(): void {
    this.armoryYaw = 0.88;
  }

  triggerShowcaseSwap(world: AuroraWorld, colorHex = 0xffe066): void {
    const p = world.player;
    this.gunRecoil = 1.65;
    this.fx.spawnParryStarburst(p.x, 1.15, p.z, colorHex);
    this.fx.spawnShockRing(p.x, 0.14, p.z, colorHex, 2.8, 0.34);
  }

  resize(): void {
    const w = this.host.getWidth();
    const h = Math.max(1, this.host.getHeight());
    this.updateResponsiveCameraProfile();
    this.camera.aspect = w / h;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(this.host.getDpr(), 1.5));
    this.renderer.setSize(w, h, false);
  }

  projectToScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    this.tmpVec.set(x, y, z).project(this.camera);
    const w = this.host.getWidth();
    const h = this.host.getHeight();
    return {
      x: (this.tmpVec.x * 0.5 + 0.5) * w,
      y: (-this.tmpVec.y * 0.5 + 0.5) * h,
      visible: this.tmpVec.z >= -1 && this.tmpVec.z <= 1,
    };
  }

  screenToGroundDirection(clientX: number, clientY: number, playerX: number, playerZ: number): { x: number; y: number } {
    const rect = this.host.getViewportRect
      ? this.host.getViewportRect()
      : { left: 0, top: 0, width: this.host.getWidth(), height: this.host.getHeight() };
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    const rayOrigin = this.camera.position;
    this.tmpVec.set(ndcX, ndcY, 0.5).unproject(this.camera).sub(rayOrigin).normalize();
    if (Math.abs(this.tmpVec.y) < 0.0001) return { x: 0, y: -1 };
    const t = (0.75 - rayOrigin.y) / this.tmpVec.y;
    const gx = rayOrigin.x + this.tmpVec.x * t;
    const gz = rayOrigin.z + this.tmpVec.z * t;
    const dx = gx - playerX;
    const dz = gz - playerZ;
    const len = Math.hypot(dx, dz) || 1;
    return { x: dx / len, y: dz / len };
  }

  private addTrauma(amount: number, kickX = 0, kickZ = 0): void {
    this.trauma = Math.min(1.0, this.trauma + amount);
    this.camKickX += kickX;
    this.camKickZ += kickZ;
  }

  consumeEvents(events: readonly SimEvent[], world: AuroraWorld): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      if (ev.type === 'depth_descended') {
        this.rebuildWorld(world);
      } else if (ev.type === 'zone_entered') {
        this.sky.setTheme(ev.theme, world.chapter);
      } else if (ev.type === 'bridge_unlocked') {
        this.fx.setUnlockedStage(world.unlockedStage);
        const col = ev.routeKind === 'treasure' ? 0xffe066 : 0x4df0e6;
        this.fx.spawnParryStarburst(ev.x, 1.3, ev.z, col);
        this.addTrauma(0.24, 0, 0);
      } else if (ev.type === 'route_committed') {
        for (let si = 0; si < ev.sealedBridgeIds.length; si++) {
          const sb = world.map.bridges.find((b) => b.id === ev.sealedBridgeIds[si]);
          if (sb) {
            this.fx.spawnShockRing(sb.gateX, 0.22, sb.gateZ, 0xff4769, 3.8, 0.34);
            this.fx.spawnDirectionalSparks(sb.gateX, 1.1, sb.gateZ, 0, 0, 0xf5b952, 12, 3.14);
          }
        }
        this.addTrauma(0.22, 0, 0);
      } else if (ev.type === 'side_vault_unlocked') {
        this.fx.spawnParryStarburst(ev.x, 1.35, ev.z, 0xd896ff);
        this.fx.spawnShockRing(ev.x, 0.22, ev.z, 0xd896ff, 5.2, 0.4);
        this.fx.spawnShockRing(ev.x, 0.28, ev.z, 0xffe066, 3.6, 0.3);
        this.fx.spawnDirectionalSparks(ev.x, 0.85, ev.z, 0, 0, 0xffe066, 16, 3.14);
        this.addTrauma(0.36, 0, 0.08);
      } else if (ev.type === 'side_vault_expired') {
        this.fx.spawnShockRing(ev.x, 0.2, ev.z, 0x6b728e, 2.8, 0.28);
      } else if (ev.type === 'weapon_evolved') {
        this.fx.spawnParryStarburst(world.player.x, 1.2, world.player.z, 0xffe066);
        this.fx.spawnShockRing(world.player.x, 0.18, world.player.z, 0x4df0e6, 3.8, 0.32);
        this.addTrauma(0.22, 0, 0);
      } else if (ev.type === 'synergy_awakened') {
        const sx = ev.x ?? world.player.x;
        const sz = ev.z ?? world.player.z;
        this.fx.spawnParryStarburst(sx, 1.38, sz, 0xffe066);
        this.fx.spawnShockRing(sx, 0.2, sz, 0xffe066, 5.8, 0.44);
        this.fx.spawnShockRing(sx, 0.28, sz, 0x4df0e6, 4.2, 0.32);
        this.fx.spawnDirectionalSparks(sx, 0.9, sz, 0, 0, 0xffe066, 20, 3.14);
        this.addTrauma(0.32, 0, 0);
      } else if (ev.type === 'chakram_slapshot') {
        this.fx.spawnParryStarburst(ev.x, 0.92, ev.z, 0xffe066);
        this.fx.spawnShockRing(ev.x, 0.22, ev.z, 0x64fff6, 3.4, 0.28);
        this.fx.spawnDirectionalSparks(ev.x, 0.85, ev.z, ev.dirX, ev.dirZ, 0xffe066, 12, 0.9);
      } else if (ev.type === 'tether_snapped') {
        this.fx.spawnParryStarburst(ev.x, 0.95, ev.z, 0xc278ff);
        this.fx.spawnShockRing(ev.x, 0.2, ev.z, 0xc278ff, 3.6, 0.3);
        this.fx.spawnDirectionalSparks(ev.x, 0.85, ev.z, 0, 0, 0x64fff6, 14, 3.14);
        this.addTrauma(0.22, 0, 0);
      } else if (ev.type === 'shot') {
        // CIVILIZED MOBILE CAMERA BUDGET: ZERO full-screen shake on regular shots!
        // Sell impact via local gun recoil + crisp muzzle flash + tiny directional kick only on heavy weapons!
        const isHeavyGun =
          ev.weapon === 'shotgun' || ev.weapon === 'railgun' || ev.weapon === 'mortar';
        this.gunRecoil = isHeavyGun
          ? 1.55
          : ev.weapon === 'chakram' || ev.weapon === 'tether' || ev.overcharge
            ? 1.25
            : 0.92;
        this.fx.spawnMuzzleFlash(ev.x, ev.y, ev.z, ev.dirX, ev.dirZ, ev.overcharge);
        if (isHeavyGun) {
          this.camKickX = Math.max(-0.08, Math.min(0.08, this.camKickX - ev.dirX * 0.05));
          this.camKickZ = Math.max(-0.08, Math.min(0.08, this.camKickZ - ev.dirZ * 0.05));
        }
      } else if (ev.type === 'slash') {
        this.fx.spawnSweepingSlash(ev.x, ev.z, ev.angle, ev.heavy, ev.range);
        const dx = Math.cos(ev.angle);
        const dz = Math.sin(ev.angle);
        if (ev.heavy) {
          this.camKickX = Math.max(-0.1, Math.min(0.1, this.camKickX + dx * 0.07));
          this.camKickZ = Math.max(-0.1, Math.min(0.1, this.camKickZ + dz * 0.07));
        }
      } else if (ev.type === 'lightning_arc') {
        this.fx.spawnLightningArc(ev.x1, ev.y1, ev.z1, ev.x2, ev.y2, ev.z2);
      } else if (ev.type === 'rail_beam') {
        this.fx.spawnRailBeam(ev.x1, ev.y1, ev.z1, ev.x2, ev.y2, ev.z2, ev.colorHex);
      } else if (ev.type === 'pickup_collected') {
        const col = ev.kind === 'heal' ? 0x3df5b0 : 0xffe066;
        this.fx.spawnShockRing(ev.x, 0.25, ev.z, col, 1.35, 0.2);
        this.fx.spawnDirectionalSparks(ev.x, 0.65, ev.z, 0, 0, col, 6, 3.14);
        if (ev.kind === 'stardust') this.onStardustArrived?.();
      } else if (ev.type === 'overdrive_triggered') {
        this.fx.spawnParryStarburst(ev.x, 1.0, ev.z, 0xffe066);
        this.fx.spawnShockRing(ev.x, 0.22, ev.z, 0xffe066, 4.8, 0.34);
        this.addTrauma(0.28, 0, 0);
      } else if (ev.type === 'chest_lockpick_interrupted') {
        if (ev.reason === 'damaged') {
          this.fx.spawnShockRing(ev.x, 0.22, ev.z, 0xff3e6c, 2.1, 0.24);
        }
      } else if (ev.type === 'chest_opened') {
        const isGrand = ev.chestVariant === 'side_vault';
        this.fx.spawnParryStarburst(ev.x, 1.18, ev.z, 0xffe066);
        this.fx.spawnShockRing(ev.x, 0.2, ev.z, 0xffe066, isGrand ? 4.8 : 3.8, 0.34);
        this.fx.spawnShockRing(ev.x, 0.26, ev.z, isGrand ? 0xd896ff : 0xffae34, isGrand ? 3.6 : 2.7, 0.26);
        this.fx.spawnDirectionalSparks(ev.x, 0.82, ev.z, 0, 0, 0xffe066, isGrand ? 22 : 16, 3.14);
        this.addTrauma(isGrand ? 0.3 : 0.22, 0, 0);
      } else if (ev.type === 'chest_double_appraised') {
        const col = RARITY_META[ev.item.rarity].colorInt;
        this.fx.spawnParryStarburst(ev.x, 1.25, ev.z, 0xffe066);
        this.fx.spawnShockRing(ev.x, 0.22, ev.z, col, 3.4, 0.3);
        this.fx.spawnDirectionalSparks(ev.x, 0.85, ev.z, 0, 0, col, 14, 3.14);
      } else if (ev.type === 'prop_hit') {
        this.fx.spawnPropDebris(ev.x, ev.z, ev.kind, ev.dirX, ev.dirZ, 4, 0.78);
        this.fx.spawnDirectionalSparks(ev.x, 0.7, ev.z, -ev.dirX, -ev.dirZ, 0xf5c676, 4);
        const pw = this.propWobbles.get(ev.propId);
        if (pw) {
          pw.wobbleVelZ -= ev.dirX * 9.5;
          pw.wobbleVelX += ev.dirZ * 9.5;
          const tiltMag = ev.stage === 2 ? 0.18 : ev.stage === 1 ? 0.09 : 0;
          pw.baseTiltZ = -ev.dirX * tiltMag;
          pw.baseTiltX = ev.dirZ * tiltMag;
        }
      } else if (ev.type === 'prop_shattered') {
        const count = ev.kind === 'pillar' || ev.kind === 'parapet' ? 18 : 13;
        this.fx.spawnPropDebris(ev.x, ev.z, ev.kind, ev.dirX, ev.dirZ, count, ev.power);
        this.fx.spawnShockRing(ev.x, 0.16, ev.z, 0xf5c676, 1.9, 0.2);
      } else if (ev.type === 'enemy_hit') {
        this.fx.spawnDirectionalSparks(
          ev.x,
          ev.y,
          ev.z,
          -ev.dirX,
          -ev.dirZ,
          ev.crit ? 0xffe066 : 0x4df0e6,
          ev.heavy ? 9 : 5,
        );
      } else if (ev.type === 'wall_slam') {
        this.fx.spawnShockRing(ev.x, ev.y, ev.z, 0xffae34, 2.4, 0.22, { x: ev.nx, z: ev.nz });
        this.fx.spawnDirectionalSparks(ev.x, ev.y, ev.z, ev.nx, ev.nz, 0xffe066, 10, 1.1);
        this.addTrauma(0.18, -ev.nx * 0.08, -ev.nz * 0.08);
      } else if (ev.type === 'parry_success') {
        this.fx.spawnParryStarburst(ev.x, ev.y, ev.z, 0xffe066);
        this.addTrauma(0.42, -ev.dirX * 0.14, -ev.dirZ * 0.14);
        this.fovOffset = -1.3;
      } else if (ev.type === 'enemy_knocked_off') {
        this.fx.spawnShockRing(ev.x, 0.2, ev.z, 0x4df0e6, 2.7, 0.28);
      } else if (ev.type === 'abyss_kill') {
        this.fx.spawnAbyssFirework(ev.x, ev.y, ev.z, world.player.x, world.player.z, this.onStardustArrived);
        this.addTrauma(0.24, 0, 0.06);
      } else if (ev.type === 'enemy_killed') {
        this.fx.spawnEnemyGibs(ev.x, ev.y, ev.z, ev.kind, ev.dirX, ev.dirZ);
        this.fx.spawnShockRing(ev.x, 0.16, ev.z, ev.kind === 'boss' ? 0xffe066 : 0xf5c676, ev.kind === 'boss' ? 6.5 : 2.2, 0.28);
        if (ev.kind === 'boss') this.addTrauma(0.55, 0, 0.12);
      } else if (ev.type === 'grenade_explode') {
        this.fx.spawnShockRing(ev.x, 0.2, ev.z, 0xf5b952, ev.radius * 1.15, 0.32);
        this.fx.spawnShockRing(ev.x, 0.26, ev.z, 0x4df0e6, ev.radius * 0.82, 0.24);
        this.fx.spawnDirectionalSparks(ev.x, 0.65, ev.z, 1, 0, 0xffe066, 18, 3.14);
        this.addTrauma(0.42, 0, 0.1);
      } else if (ev.type === 'black_hole_open') {
        this.fx.spawnShockRing(ev.x, 0.22, ev.z, 0x9b5cff, ev.radius * 0.8, 0.26);
        this.addTrauma(0.18, 0, 0.04);
      } else if (ev.type === 'boss_slam') {
        this.fx.spawnShockRing(ev.x, 0.2, ev.z, 0xff3e6c, ev.radius * 1.15, 0.36);
        this.fx.spawnShockRing(ev.x, 0.26, ev.z, 0xffe066, ev.radius * 0.78, 0.26);
        this.fx.spawnDirectionalSparks(ev.x, 0.6, ev.z, 1, 0, 0xffae34, 22, 3.14);
        this.addTrauma(0.55, 0, 0.14);
      } else if (ev.type === 'player_damaged') {
        if (!ev.shielded) this.addTrauma(0.32, 0, 0.08);
      } else if (ev.type === 'boss_phase2' || ev.type === 'boss_stunned' || ev.type === 'revive_triggered') {
        const col = ev.type === 'boss_phase2' ? 0xff3e6c : ev.type === 'revive_triggered' ? 0x4df0e6 : 0xffe066;
        this.fx.spawnParryStarburst(ev.x, 1.2, ev.z, col);
        this.addTrauma(0.38, 0, 0.08);
      } else if (ev.type === 'loot_dropped') {
        const col = RARITY_META[ev.item.rarity].colorInt;
        this.fx.spawnDirectionalSparks(ev.x, 0.7, ev.z, 0, 0, col, ev.item.rarity === 'legendary' ? 14 : 7, 3.14);
      } else if (ev.type === 'loot_collected') {
        const col = RARITY_META[ev.item.rarity].colorInt;
        this.fx.spawnShockRing(ev.x, 0.16, ev.z, col, 2.2, 0.24);
      } else if (ev.type === 'portal_activated') {
        this.fx.spawnParryStarburst(ev.x, 1.4, ev.z, 0x3df5b0);
        this.fx.spawnShockRing(ev.x, 0.2, ev.z, 0x3df5b0, 4.8, 0.42);
      } else if (ev.type === 'emergency_revive_used') {
        this.fx.spawnParryStarburst(ev.x, 1.4, ev.z, 0xffe066);
        this.fx.spawnShockRing(ev.x, 0.2, ev.z, 0xffe066, 6.2, 0.36);
        this.addTrauma(0.32, 0, 0.06);
      } else if (ev.type === 'fuse_ignited') {
        this.fx.spawnDirectionalSparks(ev.x1, 0.36, ev.z1, ev.x2 - ev.x1, ev.z2 - ev.z1, 0xff9436, 9, 0.65);
        this.fx.spawnShockRing(ev.x1, 0.16, ev.z1, 0xffae38, 2.2, 0.24);
      } else if (ev.type === 'mirror_reflected') {
        this.fx.spawnRailBeam(ev.x, 0.88, ev.z, ev.x + ev.dirX * 15.5, 0.88, ev.z + ev.dirZ * 15.5);
        this.fx.spawnParryStarburst(ev.x, 0.88, ev.z, 0xc985ff);
      } else if (ev.type === 'balance_plate_triggered') {
        this.fx.spawnShockRing(ev.x, 0.18, ev.z, 0xffe066, 3.8, 0.32);
        this.fx.spawnShockRing(ev.targetX, 0.22, ev.targetZ, 0xff6b4a, 6.2, 0.4);
        this.fx.spawnDirectionalSparks(ev.targetX, 0.7, ev.targetZ, 1, 0, 0xffe066, 16, 3.14);
        this.addTrauma(0.34, 0, 0.08);
      } else if (ev.type === 'wind_gust_warn') {
        this.fx.spawnShockRing(ev.x, 0.18, ev.z, 0x5ef7e2, 3.4, 0.32);
      } else if (ev.type === 'extraction_alarm_started') {
        this.fx.spawnShockRing(ev.x, 0.22, ev.z, 0xffe066, 5.6, 0.42);
        this.addTrauma(0.24, 0, 0);
      } else if (ev.type === 'chapter_boss_cleared') {
        this.fx.spawnParryStarburst(world.player.x, 1.35, world.player.z, 0xffe066);
        this.fx.spawnShockRing(world.player.x, 0.22, world.player.z, 0x3df5b0, 6.8, 0.48);
      }
    }
  }

  render(
    world: AuroraWorld,
    dt: number,
    autoTarget: AutoTargetInfo | null = null,
    dragPreview: DragPreviewState | null = null,
    viewMode: CameraViewMode = 'combat',
  ): void {
    const isTitlePreview = viewMode !== 'combat';
    const isArmoryShowcase = viewMode === 'armory';
    const t = world.simTime;
    const p = world.player;
    if (isTitlePreview) {
      this.heroOccPos.set(0, 0, 999);
    } else {
      this.heroOccPos.set(p.x, p.y, p.z);
    }
    const hitstopped = world.isHitstopped();
    const fxDt = hitstopped ? dt * 0.12 : dt;

    const extDuration =
      world.extractingPortalStage === 4 ? BOSS_EXTRACT_DURATION : HOLDOUT_EXTRACTION_DURATION;
    const extProgress =
      world.extractingPortalStage > 0 ? Math.min(1, world.extractionTimer / extDuration) : 0;
    const descProgress = Math.min(1, world.descentTimer / ABYSS_DESCENT_DURATION);
    const windStates =
      world.chapter === 3 ? world.map.windLanes.map((sp) => world.getWindLaneState(sp)) : [];

    this.archipelago.update(
      t,
      world.unlockedStage,
      world.craters,
      world.map,
      world.extractingPortalStage,
      extProgress,
      p.x,
      p.z,
      descProgress,
      world.glazePulses,
      windStates,
      world.extractingPortalZoneId,
    );
    (this.scene.background as Color).lerp(this.tmpCol.setHex(this.sky.getFogColor()), 0.08);
    this.fx.setUnlockedStage(world.unlockedStage);
    this.fx.syncBlackHoles(world.blackHoles, t);
    this.fx.syncSniperLasers(world.enemies, t);
    if (!isTitlePreview && windStates.length > 0) {
      this.windParticleTimer -= fxDt;
      if (this.windParticleTimer <= 0) {
        this.windParticleTimer = 0.065;
        for (let wi = 0; wi < windStates.length; wi++) {
          const ws = windStates[wi]!;
          if (ws.phase === 'calm') continue;
          const sp = ws.spec;
          if (Math.abs(sp.cx - p.x) > 38 || Math.abs(sp.cz - p.z) > 36) continue;
          const perpX = -sp.dirZ;
          const perpZ = sp.dirX;
          const count = ws.phase === 'active' ? 3 : 1;
          for (let k = 0; k < count; k++) {
            const laneOff = (((Math.sin(t * 17.3 + k * 2.4 + wi) * 0.5 + 0.5) * 2) - 1) * sp.halfWidth * 0.88;
            const sx = sp.cx - sp.dirX * sp.halfLength * 0.85 + perpX * laneOff;
            const sz = sp.cz - sp.dirZ * sp.halfLength * 0.85 + perpZ * laneOff;
            this.fx.spawnWindStream(
              sx,
              0.42 + (k % 2) * 0.35,
              sz,
              sp.dirX * (ws.phase === 'active' ? 18 : 9.5),
              sp.dirZ * (ws.phase === 'active' ? 18 : 9.5),
              ws.phase === 'active' ? 0xbafff5 : 0xffd257,
            );
          }
        }
      }
    }
    this.fx.update(fxDt, p.x, p.z);

    this.targetReticle.visible = false;

    // 1. Player Visual + 3D Showcase Turntable
    this.playerVisual.root.position.set(p.x, p.y, p.z);
    const faceAngle = isArmoryShowcase
      ? this.armoryYaw + Math.sin(t * 0.7) * 0.08
      : isTitlePreview
        ? 0.42 + Math.sin(t * 0.55) * 0.14
        : Math.atan2(p.facingX, p.facingZ);
    this.playerVisual.body.rotation.y = faceAngle;
    this.playerVisual.body.position.y = isTitlePreview
      ? Math.sin(t * 2.2) * 0.035
      : Math.abs(Math.sin(p.walkCycle)) * 0.11;

    this.armoryTurntable.visible = isTitlePreview;
    this.campPedestalInst.visible = isTitlePreview;
    this.campTrophyMesh.visible = isTitlePreview && this.campTrophyGeo !== null;
    this.playerVisual.shadow.visible = false;
    if (isTitlePreview) {
      this.armoryTurntable.position.set(p.x, 0, p.z);
      this.armoryTurntableRing.rotation.y = t * (isArmoryShowcase ? 0.9 : 0.45);
      if (this.campTrophyGeo !== null) {
        this.campTrophyMesh.position.y = Math.sin(t * 2.2) * 0.045;
      }
    }
    this.playerVisual.aimRing.visible = !isTitlePreview;

    this.gunRecoil *= Math.pow(0.00015, dt);
    this.playerVisual.gunPivot.position.z = 0.22 - this.gunRecoil * 0.26;
    this.playerVisual.gunPivot.rotation.x = -this.gunRecoil * 0.32;
    this.playerVisual.body.rotation.x = -this.gunRecoil * 0.05;

    // Sync REAL 3D Weapon Model + Rarity-Colored Evolution Gem in hero's hand!
    const activeWpn = p.weapon;
    const wpnTier = p.weaponOverclockTiers[activeWpn];
    const wpnRarity = p.weaponPermanentRarities[activeWpn] ?? 'common';
    for (let i = 0; i < WEAPON_IDS.length; i++) {
      const wid = WEAPON_IDS[i]!;
      this.playerVisual.gunMeshes[wid].visible = wid === activeWpn;
    }
    const wpnScale = (wpnTier >= 3 ? 1.24 : wpnTier === 2 ? 1.15 : 1.08) * (isArmoryShowcase ? 1.12 : 1.0);
    this.playerVisual.gunPivot.scale.setScalar(wpnScale);
    const showGem = isTitlePreview && (wpnTier >= 2 || wpnRarity !== 'common');
    if (showGem) {
      this.playerVisual.gunTierGem.visible = true;
      this.playerVisual.gunTierGem.rotation.set(t * 2.4, t * 4.2, 0);
      this.playerVisual.gunTierGem.position.y = 0.31 + Math.sin(t * 5.5) * 0.035;
      this.playerVisual.gunTierGemMat.color.setHex(RARITY_META[wpnRarity].colorInt);
      this.playerVisual.gunTierGem.scale.setScalar(
        wpnRarity === 'legendary' ? 0.85 : wpnRarity === 'epic' ? 0.72 : wpnTier >= 2 ? 0.62 : 0.5,
      );
    } else {
      this.playerVisual.gunTierGem.visible = false;
    }

    if (p.dashTimer > 0) {
      this.playerVisual.body.scale.set(0.84, 1.2, 0.84);
      this.playerVisual.body.rotation.z = 0.22;
      this.dashGhostTimer -= dt;
      if (this.dashGhostTimer <= 0) {
        this.dashGhostTimer = 0.032;
        this.fx.spawnAfterimage(p.x, p.y, p.z, faceAngle);
      }
    } else {
      this.playerVisual.body.scale.lerp(this.unitScale, Math.min(1, dt * 15));
      this.playerVisual.body.rotation.z *= Math.pow(0.01, dt);
    }
    this.playerVisual.bodyMat.userData.uFlash.value = !isTitlePreview && p.hitFlash > 0 ? 0.9 : 0;

    if (isTitlePreview) {
      // Showcase pose: strap crystal blade diagonally across hero's back so the equipped firearm owns the spotlight!
      this.playerVisual.swordPivot.visible = true;
      this.playerVisual.swordPivot.position.set(0.24, 1.18, -0.32);
      this.playerVisual.swordPivot.rotation.set(-0.92, 0.22, -0.78);
      this.playerVisual.swordPivot.scale.setScalar(0.76);
    } else if (p.slashAnimTimer > 0) {
      this.playerVisual.swordPivot.visible = true;
      this.playerVisual.swordPivot.position.set(0.56, 0.72, 0.08);
      const dur = p.slashHeavy ? 0.24 : 0.2;
      const prog = Math.min(1, 1 - p.slashAnimTimer / dur);
      const ease = 1 - Math.pow(2, -10 * prog);
      this.playerVisual.swordPivot.rotation.set(0, -2.1 + ease * 4.0, 0);
      this.playerVisual.swordPivot.scale.setScalar(p.slashHeavy ? 1.48 : 1.24);
    } else {
      this.playerVisual.swordPivot.visible = false;
    }

    // Manual Drag Previews (Attack aim laser OR Dash-Slash cone!)
    const isDragAim = dragPreview?.kind === 'aim';
    const isDragSlash = dragPreview?.kind === 'slash';
    if (isDragAim || isDragSlash) {
      this.playerVisual.aimRing.rotation.y = Math.atan2(dragPreview.dirX, dragPreview.dirZ);
    } else {
      this.playerVisual.aimRing.rotation.y = Math.atan2(p.aimX, p.aimZ);
    }
    this.playerVisual.aimLine.visible = isDragAim;
    this.playerVisual.chargeOuter.visible = isDragSlash;
    this.playerVisual.chargeFill.visible = isDragSlash;

    // 3D Foot Compass Pointer orbiting hero directly toward the nearest Unlocked Bridge or Extraction Portal!
    const activeZone = world.getActiveZone();
    if (activeZone.isSideVault && activeZone.sideBridgeId !== undefined) {
      const sb = world.map.bridges.find((b) => b.id === activeZone.sideBridgeId);
      if (sb) {
        this.playerVisual.bridgeCompass.visible = true;
        this.playerVisual.bridgeCompass.rotation.y = Math.atan2(sb.x1 - p.x, sb.z1 - p.z);
        this.playerVisual.bridgeCompass.scale.setScalar(1.0 + Math.sin(t * 7.5) * 0.12);
      } else {
        this.playerVisual.bridgeCompass.visible = false;
      }
    } else if (world.phase === 'bridge_open') {
      let bestBridge: (typeof world.map.bridges)[number] | null = null;
      let bestDist = Infinity;
      for (let i = 0; i < world.map.bridges.length; i++) {
        const b = world.map.bridges[i]!;
        if (b.fromZoneId !== world.mainZoneId || b.routeKind === 'side_vault' || b.sealedByChoice) continue;
        if (!b.unlocked && world.unlockedStage < b.toStage) continue;
        const d = Math.hypot(p.x - b.gateX, p.z - b.gateZ);
        if (d < bestDist) {
          bestDist = d;
          bestBridge = b;
        }
      }
      if (bestBridge) {
        const bdx = bestBridge.x1 + (bestBridge.x2 - bestBridge.x1) * 0.35 - p.x;
        const bdz = bestBridge.z1 + (bestBridge.z2 - bestBridge.z1) * 0.35 - p.z;
        this.playerVisual.bridgeCompass.visible = true;
        this.playerVisual.bridgeCompass.rotation.y = Math.atan2(bdx, bdz);
        const pulse = 1.0 + Math.sin(t * 7.5) * 0.14;
        this.playerVisual.bridgeCompass.scale.setScalar(pulse);
      } else {
        const portal = world.getMainActiveZone().portal;
        if (portal.active) {
          this.playerVisual.bridgeCompass.visible = true;
          this.playerVisual.bridgeCompass.rotation.y = Math.atan2(portal.x - p.x, portal.z - p.z);
          this.playerVisual.bridgeCompass.scale.setScalar(1.0 + Math.sin(t * 8.0) * 0.16);
        } else {
          this.playerVisual.bridgeCompass.visible = false;
        }
      }
    } else {
      this.playerVisual.bridgeCompass.visible = false;
    }

    let groundShadowCount = 0;
    let groundRingCount = 0;

    if (
      autoTarget &&
      viewMode === 'combat' &&
      (world.phase === 'combat' || world.phase === 'bridge_open') &&
      groundRingCount < MAX_GROUND_RINGS
    ) {
      this.dummy.position.set(autoTarget.x, 0.08, autoTarget.z);
      this.dummy.rotation.set(0, t * 2.8, 0);
      this.dummy.scale.setScalar(0.92);
      this.dummy.updateMatrix();
      this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
      this.groundRingInst.setColorAt(
        groundRingCount,
        this.tmpCol.setHex(autoTarget.kind === 'brazier' ? 0xffae34 : 0x4df0e6),
      );
      groundRingCount++;
    }

    if (p.y >= -0.2 && groundShadowCount < 480) {
      this.dummy.position.set(p.x, 0.024, p.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1.12, 1, 1.12);
      this.dummy.updateMatrix();
      this.groundShadowInst.setMatrixAt(groundShadowCount++, this.dummy.matrix);
    }

    if (p.parryWindowTimer > 0) {
      this.dummy.position.set(p.x, 0.1, p.z);
      this.dummy.rotation.set(0, t * 10, 0);
      this.dummy.scale.setScalar(2.45);
      this.dummy.updateMatrix();
      this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
      this.groundRingInst.setColorAt(groundRingCount, this.tmpCol.setHex(0x4df0e6));
      groundRingCount++;
    } else if (p.overdriveTimer > 0) {
      this.dummy.position.set(p.x, 0.09, p.z);
      this.dummy.rotation.set(0, t * 6.5, 0);
      this.dummy.scale.setScalar(1.75 + Math.sin(t * 18) * 0.14);
      this.dummy.updateMatrix();
      this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
      this.groundRingInst.setColorAt(groundRingCount, this.tmpCol.setHex(0xffe066));
      groundRingCount++;
    }

    if (isTitlePreview) {
      for (let i = 0; i < CAMP_PEDESTAL_SPOTS.length; i++) {
        const spot = CAMP_PEDESTAL_SPOTS[i]!;
        if (groundShadowCount < 480) {
          this.dummy.position.set(spot.x, 0.022, spot.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(0.88, 1, 0.88);
          this.dummy.updateMatrix();
          this.groundShadowInst.setMatrixAt(groundShadowCount++, this.dummy.matrix);
        }
        if (this.unlockedValuableSet.has(spot.kind) && groundRingCount < MAX_GROUND_RINGS) {
          const vm = VALUABLE_META[spot.kind];
          const ringHex =
            vm.sourceKind === 'depth'
              ? 0xffd866
              : vm.sourceKind === 'boss'
                ? 0xd896ff
                : 0x4df0e6;
          this.dummy.position.set(spot.x, 0.055, spot.z);
          this.dummy.rotation.set(0, t * 1.4 + i * 0.5, 0);
          this.dummy.scale.setScalar(0.68 + Math.sin(t * 3.5 + i) * 0.035);
          this.dummy.updateMatrix();
          this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
          this.groundRingInst.setColorAt(groundRingCount, this.tmpCol.setHex(ringHex));
          groundRingCount++;
        }
      }
    }

    // 2. Batched Props (2D inFrustumXZ-culled around active island so off-branch islands cost zero render work!)
    const propCounts: Record<PropKind, number> = {
      jar: 0,
      pillar: 0,
      parapet: 0,
      brazier: 0,
      vault_seal: 0,
    };

    const inFrustumXZ = (x: number, z: number): boolean =>
      Math.abs(x - p.x) <= 35 && z >= p.z - 34 && z <= p.z + 20;
    for (let i = 0; i < world.props.length; i++) {
      const prop = world.props[i]!;
      if (!prop.alive) continue;
      if (!inFrustumXZ(prop.x, prop.z)) continue;
      if (isTitlePreview) {
        let overlapsPedestal = false;
        for (let ps = 0; ps < CAMP_PEDESTAL_SPOTS.length; ps++) {
          const spot = CAMP_PEDESTAL_SPOTS[ps]!;
          if (Math.hypot(prop.x - spot.x, prop.z - spot.z) < 1.65) {
            overlapsPedestal = true;
            break;
          }
        }
        if (overlapsPedestal) continue;
      }
      const kind = prop.kind;
      const idx = propCounts[kind];
      if (idx >= MAX_PROPS_PER_KIND) continue;
      propCounts[kind]++;

      let pw = this.propWobbles.get(prop.id);
      if (!pw) {
        pw = { wobbleAngleX: 0, wobbleAngleZ: 0, wobbleVelX: 0, wobbleVelZ: 0, baseTiltX: 0, baseTiltZ: 0 };
        this.propWobbles.set(prop.id, pw);
      }
      pw.wobbleVelX += (-190 * pw.wobbleAngleX - 14 * pw.wobbleVelX) * dt;
      pw.wobbleVelZ += (-190 * pw.wobbleAngleZ - 14 * pw.wobbleVelZ) * dt;
      pw.wobbleAngleX += pw.wobbleVelX * dt;
      pw.wobbleAngleZ += pw.wobbleVelZ * dt;

      let jx = 0;
      let jz = 0;
      if (hitstopped && prop.hitFlash > 0) {
        const j = Math.sin(t * 280 + prop.id) * 0.09;
        jx = -prop.hitDirZ * j;
        jz = prop.hitDirX * j;
      }

      const dmgSquash = prop.damageStage === 2 ? 0.92 : prop.damageStage === 1 ? 0.96 : 1.0;
      this.dummy.position.set(prop.x + jx, 0, prop.z + jz);
      this.dummy.rotation.set(
        pw.baseTiltX + pw.wobbleAngleX,
        kind === 'vault_seal' && !prop.sealExpired ? t * 0.55 : prop.rotationY,
        pw.baseTiltZ + pw.wobbleAngleZ,
      );
      this.dummy.scale.set(1 / Math.sqrt(dmgSquash), dmgSquash, 1 / Math.sqrt(dmgSquash));
      this.dummy.updateMatrix();
      this.propInst[kind].setMatrixAt(idx, this.dummy.matrix);

      const criticalPulse =
        prop.damageStage === 2 && (kind === 'brazier' || kind === 'parapet' || kind === 'vault_seal') && Math.sin(t * 24) > 0;
      if (prop.hitFlash > 0) this.tmpCol.setRGB(2.4, 2.35, 2.2);
      else if (kind === 'vault_seal' && prop.sealExpired) this.tmpCol.setRGB(0.38, 0.36, 0.45);
      else if (kind === 'vault_seal') {
        const vp = 1.04 + Math.sin(t * 6.5) * 0.14;
        this.tmpCol.setRGB(vp * 1.15, vp * 0.96, vp * 1.24);
      } else if (criticalPulse) this.tmpCol.setRGB(1.7, 1.18, 0.88);
      else if (prop.damageStage === 2) this.tmpCol.setRGB(0.86, 0.82, 0.78);
      else this.tmpCol.setRGB(1, 1, 1);
      this.propInst[kind].setColorAt(idx, this.tmpCol);

      if (kind === 'vault_seal' && !prop.sealExpired && groundRingCount < MAX_GROUND_RINGS) {
        this.dummy.position.set(prop.x, 0.07, prop.z);
        this.dummy.rotation.set(0, t * 3.0, 0);
        this.dummy.scale.setScalar(1.45 + Math.sin(t * 8.0) * 0.1);
        this.dummy.updateMatrix();
        this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
        this.groundRingInst.setColorAt(groundRingCount, this.tmpCol.setHex(0xd896ff));
        groundRingCount++;
      }

      if (groundShadowCount < 480) {
        const shScale = kind === 'pillar' || kind === 'vault_seal' ? 1.26 : kind === 'parapet' ? 1.16 : 0.96;
        this.dummy.position.set(prop.x, 0.02, prop.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(shScale, 1, shScale);
        this.dummy.updateMatrix();
        this.groundShadowInst.setMatrixAt(groundShadowCount++, this.dummy.matrix);
      }
    }

    for (let i = 0; i < PROP_KINDS.length; i++) {
      const kind = PROP_KINDS[i]!;
      const inst = this.propInst[kind];
      inst.count = propCounts[kind];
      inst.visible = propCounts[kind] > 0;
      if (propCounts[kind] > 0) {
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      }
    }

    // 3. Batched Regular Enemies + Multi-Part 5-Boss Rig!
    const enemyCounts: Record<Exclude<EnemyKind, 'boss'>, number> = {
      roller: 0,
      prism: 0,
      sentinel: 0,
      sniper: 0,
      bomber: 0,
    };
    let hpInstCount = 0;
    let bossSlamActive = false;
    let bossConeActive = false;
    let liveBossVis: { x: number; y: number; z: number; phase2: boolean; stunned: boolean; bossId: BossId } | null = null;
    const lib = getBakedModelLibrary();

    for (let i = 0; i < world.enemies.length; i++) {
      if (isTitlePreview) break; // Clean diorama title stage: never freeze purple spawn rings over props!
      const e = world.enemies[i]!;
      if (!e.alive) continue;
      if (!inFrustumXZ(e.x, e.z) && e.kind !== 'boss') continue;

      let jx = 0;
      let jz = 0;
      if (hitstopped && e.hitFlash > 0) {
        const j = Math.sin(t * 310 + e.id * 7) * 0.16;
        jx = -e.hitDirZ * j;
        jz = e.hitDirX * j;
      }

      if (e.kind === 'boss') {
        const bId: BossId = e.bossId ?? 'bronze_colossus';
        liveBossVis = {
          x: e.x,
          y: e.y,
          z: e.z,
          phase2: e.bossPhase2Triggered,
          stunned: e.stunTimer > 0,
          bossId: bId,
        };
        if (this.currentBossId !== bId) {
          this.currentBossId = bId;
          this.bossBodyMesh.geometry = lib.bossBodies[bId];
          this.bossSubMesh.geometry = lib.bossSubParts[bId];
        }

        const hoverY =
          bId === 'gale_manta' && e.bossAirborne && e.stunTimer <= 0
            ? 1.12 + Math.sin(t * 3.2) * 0.18
            : 0;
        const bob =
          e.falling || e.y > 0.05 || e.spawnTimer > 0 || hoverY > 0
            ? hoverY
            : Math.abs(Math.sin(e.walkCycle)) * 0.15;
        const spawnProg =
          e.spawnTimer > 0 ? Math.max(0.15, 1 - e.spawnTimer / Math.max(0.05, e.spawnDuration)) : 1.0;

        this.bossVisualGroup.visible = true;
        this.bossVisualGroup.position.set(e.x + jx, e.y + bob, e.z + jz);
        this.bossVisualGroup.rotation.set(0, Math.atan2(e.facingX, e.facingZ), 0);
        this.bossVisualGroup.scale.setScalar(1.12 * spawnProg);
        this.bossVoxelMat.userData.uFlash.value = e.hitFlash > 0 ? 0.92 : e.stunTimer > 0 && Math.sin(t * 18) > 0 ? 0.25 : 0;

        // Reset defaults before applying Boss-specific body & sub-part choreography
        this.bossBodyMesh.position.set(0, 0, 0);
        this.bossBodyMesh.rotation.set(0, 0, 0);
        this.bossBodyMesh.scale.set(1, 1, 1);
        this.bossSubMesh.position.set(0, 0, 0);
        this.bossSubMesh.rotation.set(0, 0, 0);
        this.bossSubMesh.scale.set(1, 1, 1);

        if (bId === 'bronze_colossus') {
          if (e.stunTimer > 0) {
            this.bossBodyMesh.rotation.x = 0.28;
            this.bossBodyMesh.scale.set(1.06, 0.82, 1.06);
          }
          this.bossSubMesh.visible = Boolean(e.bossShieldIntact);
          const lunge = e.chargeState === 'dashing' || e.bossTelegraphKind === 'shield_charge' ? 0.34 : 0;
          this.bossSubMesh.position.set(0, 0.58, 1.38 + lunge);
        } else if (bId === 'glaze_toad') {
          if (e.stunTimer > 0) {
            // Swallowed fire -> Belly-up backfire stun!
            this.bossBodyMesh.position.y = 2.05 + Math.sin(t * 16) * 0.08;
            this.bossBodyMesh.rotation.z = Math.PI + Math.sin(t * 14) * 0.08;
            this.bossSubMesh.visible = false;
          } else {
            this.bossSubMesh.visible = true;
            const inhaling = e.bossTelegraphKind === 'inhale' && e.telegraphTimer > 0;
            const sacScale = inhaling ? 1.24 + Math.sin(t * 22) * 0.28 : 0.86 + Math.sin(t * 4) * 0.06;
            this.bossSubMesh.position.set(0, 0.42, 1.52);
            this.bossSubMesh.scale.setScalar(sacScale);
          }
        } else if (bId === 'gale_manta') {
          if (e.bossAirborne && e.stunTimer <= 0) {
            this.bossBodyMesh.rotation.z = Math.sin(t * 2.8) * 0.16;
            this.bossSubMesh.visible = true;
            const balRatio = (e.bossBallastHp ?? 1) / Math.max(1, e.bossBallastMaxHp ?? 1);
            this.bossSubMesh.position.set(0, 0.22, 0.04);
            this.bossSubMesh.scale.setScalar(0.75 + balRatio * 0.35);
          } else {
            this.bossBodyMesh.rotation.set(0.18, 0, 0.24);
            this.bossSubMesh.visible = false;
          }
        } else if (bId === 'mirror_crane') {
          if (e.stunTimer > 0) {
            this.bossBodyMesh.rotation.x = 0.28;
            this.bossBodyMesh.scale.set(1.08, 0.76, 1.08);
          }
          const locks = e.bossMirrorLocks ?? 0;
          this.bossSubMesh.visible = locks > 0;
          if (locks > 0) {
            this.bossSubMesh.position.set(0, 1.15, 0);
            this.bossSubMesh.rotation.y = t * (2.4 + (3 - locks) * 0.8);
            this.bossSubMesh.scale.setScalar(0.84 + locks * 0.08);
          }
        } else if (bId === 'celestial_kiln_lord') {
          this.bossSubMesh.visible = true;
          const tilted = (e.bossBeamTiltedTimer ?? 0) > 0 || e.stunTimer > 0;
          this.bossSubMesh.position.set(0, tilted ? 1.28 : 1.92, 0.06);
          this.bossSubMesh.rotation.z = tilted ? 0.42 : Math.sin(t * 1.6) * 0.07;
          if (e.stunTimer > 0) {
            this.bossBodyMesh.scale.set(1.05, 0.86, 1.05);
          }
        }

        // Boss ground shadow & telegraphs
        if (groundShadowCount < 480) {
          const shScale = 3.2 * Math.max(0.45, 1 - (e.y + hoverY) * 0.14);
          this.dummy.position.set(e.x, 0.025, e.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(shScale, 1, shScale);
          this.dummy.updateMatrix();
          this.groundShadowInst.setMatrixAt(groundShadowCount++, this.dummy.matrix);
        }

        if (e.telegraphTimer > 0) {
          const prog = 1 - e.telegraphTimer / Math.max(0.01, e.telegraphDuration);
          if (e.bossTelegraphKind === 'slam' || e.bossTelegraphKind === 'mortar_lob') {
            bossSlamActive = true;
            const tx = e.bossTelegraphKind === 'mortar_lob' ? p.x : e.x;
            const tz = e.bossTelegraphKind === 'mortar_lob' ? p.z : e.z;
            const rad = e.bossTelegraphKind === 'mortar_lob' ? 4.2 : 6.2;
            this.fx.syncBossSlamWarning(tx, tz, rad, prog, true);
          } else if (e.bossTelegraphKind === 'inhale') {
            bossConeActive = true;
            const faceAng = Math.atan2(e.facingX, e.facingZ);
            this.fx.syncBossConeWarning(e.x, e.z, e.facingX, e.facingZ, 0.62, 11.5, 0xff842b, prog, true);
            this.inhaleParticleTimer -= fxDt;
            if (this.inhaleParticleTimer <= 0) {
              this.inhaleParticleTimer = 0.045;
              for (let k = 0; k < 2; k++) {
                const spread = (Math.sin(t * 23 + k * 3.1) * 0.85) * 0.58;
                const dist = 5.5 + ((k + prog * 3) % 1) * 5.5;
                const sx = e.x + Math.sin(faceAng + spread) * dist;
                const sz = e.z + Math.cos(faceAng + spread) * dist;
                this.fx.spawnWindStream(
                  sx,
                  0.65,
                  sz,
                  (e.x - sx) * 2.4,
                  (e.z - sz) * 2.4,
                  0xffb84d,
                );
              }
            }
          } else if (
            e.bossTelegraphKind === 'shield_charge' ||
            e.bossTelegraphKind === 'glide_sweep' ||
            e.bossTelegraphKind === 'judgment_sweep'
          ) {
            bossConeActive = true;
            const halfArc = e.bossTelegraphKind === 'judgment_sweep' ? 0.72 : 0.24;
            const col = e.bossTelegraphKind === 'glide_sweep' ? 0x5ef7e2 : 0xff3e6c;
            this.fx.syncBossConeWarning(e.x, e.z, e.facingX, e.facingZ, halfArc, 13.5, col, prog, true);
          } else if (groundRingCount < MAX_GROUND_RINGS) {
            const ringScale = 2.8 * (1.0 + Math.sin(t * 28) * 0.16);
            this.dummy.position.set(e.x, 0.08, e.z);
            this.dummy.rotation.set(0, 0, 0);
            this.dummy.scale.setScalar(ringScale);
            this.dummy.updateMatrix();
            this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
            this.groundRingInst.setColorAt(groundRingCount, this.tmpCol.setHex(0xff3e6c));
            groundRingCount++;
          }
        }
        continue;
      }

      const kind = e.kind;
      const idx = enemyCounts[kind];
      if (idx >= MAX_ENEMIES_PER_KIND) continue;
      enemyCounts[kind]++;

      const bob = e.falling || e.y > 0.05 || e.spawnTimer > 0 ? 0 : Math.abs(Math.sin(e.walkCycle)) * 0.1;
      const baseScale = e.isElite ? 1.3 : 1.0;
      const spawnProg = e.spawnTimer > 0 ? Math.max(0.12, 1 - e.spawnTimer / Math.max(0.05, e.spawnDuration)) : 1.0;
      this.dummy.position.set(e.x + jx, e.y + bob, e.z + jz);

      if (e.falling) {
        this.dummy.rotation.set(e.fallTimer * e.fallSpinX, Math.atan2(e.facingX, e.facingZ), e.fallTimer * e.fallSpinZ);
        this.dummy.scale.setScalar(baseScale * Math.max(0.26, 1 - e.fallTimer * 0.72));
        if (Math.floor(e.fallTimer * 24) !== Math.floor((e.fallTimer - dt) * 24)) {
          this.fx.spawnDirectionalSparks(e.x, e.y + 0.3, e.z, 0, 0, 0x4df0e6, 1, 3.14);
        }
      } else if (e.spawnTimer > 0) {
        this.dummy.rotation.set(0, Math.atan2(e.facingX, e.facingZ) + (1 - spawnProg) * 3.1, 0);
        this.dummy.scale.set(baseScale * spawnProg, baseScale * (0.25 + spawnProg * 0.75), baseScale * spawnProg);
      } else {
        const airTilt = e.y > 0.05 ? Math.min(0.45, e.y * 0.25) : 0;
        const windupCrouch = e.chargeState === 'windup';
        const bomberSwell = kind === 'bomber' && e.bomberFuse > 0 ? 1 + (1 - e.bomberFuse / 0.56) * 0.38 : 1.0;
        const sx = baseScale * bomberSwell * (e.hitFlash > 0 ? 1.14 : windupCrouch ? 1.18 : 1.0);
        const sy = baseScale * bomberSwell * (windupCrouch ? 0.78 : e.hitFlash > 0 ? 0.88 : 1.0);
        const sz = baseScale * bomberSwell * (e.hitFlash > 0 ? 1.14 : windupCrouch ? 1.18 : 1.0);
        this.dummy.rotation.set(-airTilt, Math.atan2(e.facingX, e.facingZ), 0);
        this.dummy.scale.set(sx, sy, sz);
      }
      this.dummy.updateMatrix();
      this.enemyInst[kind].setMatrixAt(idx, this.dummy.matrix);

      if (e.spawnTimer > 0) {
        this.tmpCol.setRGB(1.4, 2.2, 2.6);
      } else if (e.hitFlash > 0) {
        this.tmpCol.setRGB(3.0, 2.95, 2.8);
      } else if (kind === 'bomber' && e.bomberFuse > 0) {
        const fl = Math.sin(t * 48) > 0 ? 2.8 : 1.4;
        this.tmpCol.setRGB(fl, fl * 0.75, 0.45);
      } else if (e.chargeState === 'windup') {
        const pFlash = Math.sin(t * 36) > 0 ? 2.1 : 1.35;
        this.tmpCol.setRGB(pFlash, 0.65, 0.72);
      } else if (e.isElite) {
        this.tmpCol.setRGB(1.22, 1.12, 0.85);
      } else {
        this.tmpCol.setRGB(1, 1, 1);
      }
      this.enemyInst[kind].setColorAt(idx, this.tmpCol);

      if (!e.falling) {
        if (groundShadowCount < 480) {
          const shScale =
            (e.isElite ? 1.55 : kind === 'sentinel' ? 1.28 : 0.94) * Math.max(0.35, 1 - e.y * 0.18);
          this.dummy.position.set(e.x, 0.025, e.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(shScale, 1, shScale);
          this.dummy.updateMatrix();
          this.groundShadowInst.setMatrixAt(groundShadowCount++, this.dummy.matrix);
        }

        if (e.spawnTimer > 0 && groundRingCount < MAX_GROUND_RINGS) {
          const prog = 1 - e.spawnTimer / Math.max(0.05, e.spawnDuration);
          const ringScale = 1.45 * (1.35 - prog * 0.45);
          this.dummy.position.set(e.x, 0.08, e.z);
          this.dummy.rotation.set(0, t * 4, 0);
          this.dummy.scale.setScalar(ringScale);
          this.dummy.updateMatrix();
          this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
          this.groundRingInst.setColorAt(groundRingCount, this.tmpCol.setHex(0xb68aff));
          groundRingCount++;
        } else if (e.telegraphTimer > 0 && kind !== 'sniper' && groundRingCount < MAX_GROUND_RINGS) {
          const ringScale =
            (kind === 'bomber' ? 3.2 : e.isElite ? 1.45 : 1.05) * (1.0 + Math.sin(t * 28) * 0.16);
          this.dummy.position.set(e.x, 0.08, e.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.setScalar(ringScale);
          this.dummy.updateMatrix();
          this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
          const teleCol = e.chargeState === 'windup' || kind === 'bomber' ? 0xff3e6c : 0xffe066;
          this.groundRingInst.setColorAt(groundRingCount, this.tmpCol.setHex(teleCol));
          groundRingCount++;
        }

        if (e.hp < e.maxHp && hpInstCount + 1 < (MAX_ENEMIES_PER_KIND * 5 + 2) * 2) {
          const barY = e.y + (e.isElite ? 2.5 : kind === 'sniper' ? 2.3 : kind === 'sentinel' ? 2.15 : 1.55);
          const ratio = Math.max(0.03, e.hp / e.maxHp);
          const barW = e.isElite ? 1.5 : kind === 'sentinel' ? 1.25 : 0.95;
          this.dummy.position.set(e.x, barY, e.z);
          this.dummy.rotation.set(-0.82, 0, 0);
          this.dummy.scale.set(barW, 1, 1);
          this.dummy.updateMatrix();
          this.enemyHpBarInst.setMatrixAt(hpInstCount, this.dummy.matrix);
          this.enemyHpBarInst.setColorAt(hpInstCount, this.tmpCol.setHex(0x0b1020));
          hpInstCount++;

          const leftShift = -barW * 0.92 * (1 - ratio) * 0.5;
          this.dummy.position.set(e.x + leftShift, barY + 0.01, e.z + 0.012);
          this.dummy.scale.set(barW * 0.92 * ratio, 0.58, 1);
          this.dummy.updateMatrix();
          this.enemyHpBarInst.setMatrixAt(hpInstCount, this.dummy.matrix);
          this.enemyHpBarInst.setColorAt(
            hpInstCount,
            this.tmpCol.setHex(kind === 'sentinel' ? 0xf5c676 : kind === 'sniper' ? 0xb68aff : 0xff3e6c),
          );
          hpInstCount++;
        }
      }
    }

    if (!bossSlamActive) {
      this.fx.syncBossSlamWarning(0, 0, 6.2, 0, false);
    }
    if (!bossConeActive) {
      this.fx.syncBossConeWarning(0, 0, 1, 0, 0.5, 10, 0xff842b, 0, false);
    }

    this.bossHaloGroup.visible = false;
    if (liveBossVis) {
      const spin = liveBossVis.phase2 ? 2.6 : 1.1;
      if (groundRingCount + 1 < MAX_GROUND_RINGS) {
        this.dummy.position.set(liveBossVis.x, liveBossVis.y + 0.14, liveBossVis.z);
        this.dummy.rotation.set(0, t * spin, 0);
        this.dummy.scale.setScalar(2.74);
        this.dummy.updateMatrix();
        this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
        this.groundRingInst.setColorAt(
          groundRingCount,
          this.tmpCol.setHex(liveBossVis.stunned ? 0x4df0e6 : liveBossVis.phase2 ? 0xff3e6c : 0xf5c676),
        );
        groundRingCount++;

        this.dummy.position.set(liveBossVis.x, liveBossVis.y + 4.15, liveBossVis.z);
        this.dummy.rotation.set(0.18, -t * spin * 1.45, 0);
        this.dummy.scale.setScalar(1.62);
        this.dummy.updateMatrix();
        this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
        this.groundRingInst.setColorAt(
          groundRingCount,
          this.tmpCol.setHex(liveBossVis.phase2 ? 0xffe066 : 0xff3e6c),
        );
        groundRingCount++;
      }
    } else {
      this.bossVisualGroup.visible = false;
    }

    for (let i = 0; i < REGULAR_ENEMY_KINDS.length; i++) {
      const kind = REGULAR_ENEMY_KINDS[i]!;
      const inst = this.enemyInst[kind];
      inst.count = enemyCounts[kind];
      inst.visible = enemyCounts[kind] > 0;
      if (enemyCounts[kind] > 0) {
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      }
    }
    this.enemyHpBarInst.count = hpInstCount;
    this.enemyHpBarInst.visible = hpInstCount > 0;
    if (hpInstCount > 0) {
      this.enemyHpBarInst.instanceMatrix.needsUpdate = true;
      if (this.enemyHpBarInst.instanceColor) this.enemyHpBarInst.instanceColor.needsUpdate = true;
    }

    // 4. Batched Projectiles (Unified Box Bolts + Unified Sphere Orbs + 2 Voxel Specials = max 4 DC!)
    let boltCount = 0;
    let orbCount = 0;
    let missileCount = 0;
    let parryOrbCount = 0;
    let activeGrenadeX = 0;
    let activeGrenadeZ = 0;
    let hasActiveGrenade = false;

    for (let i = 0; i < world.projectiles.length; i++) {
      if (isTitlePreview) break;
      const proj = world.projectiles[i]!;
      if (!proj.alive) continue;
      if (!inFrustumXZ(proj.x, proj.z)) continue;
      const kind = proj.kind;
      if (kind === 'grenade' && proj.targetX !== undefined && proj.targetZ !== undefined) {
        hasActiveGrenade = true;
        activeGrenadeX = proj.targetX;
        activeGrenadeZ = proj.targetZ;
      }

      this.dummy.position.set(proj.x, proj.y, proj.z);
      if (
        kind === 'player_spark' ||
        kind === 'player_overcharge' ||
        kind === 'player_rail' ||
        kind === 'player_tether' ||
        kind === 'player_astral_spear' ||
        kind === 'enemy_sniper'
      ) {
        if (boltCount < MAX_BOLT_INST) {
          this.dummy.rotation.set(0, Math.atan2(proj.vx, proj.vz), 0);
          if (kind === 'player_spark') {
            this.dummy.scale.set(0.16, 0.16, 1.45);
            this.tmpCol.setHex(0x6df7f0);
          } else if (kind === 'player_overcharge') {
            this.dummy.scale.set(0.24, 0.24, 1.9);
            this.tmpCol.setHex(0xffe066);
          } else if (kind === 'player_rail') {
            this.dummy.scale.set(0.22, 0.22, 3.6);
            this.tmpCol.setHex(0x9ffffc);
          } else if (kind === 'player_tether') {
            this.dummy.scale.set(0.24, 0.24, 2.35);
            this.tmpCol.setHex(0xc278ff);
          } else if (kind === 'player_astral_spear') {
            this.dummy.scale.set(0.34, 0.34, 4.4);
            this.tmpCol.setHex(0xffe066);
          } else {
            this.dummy.scale.set(0.18, 0.18, 3.2);
            this.tmpCol.setHex(0xff2a5f);
          }
          this.dummy.updateMatrix();
          this.boltProjInst.setMatrixAt(boltCount, this.dummy.matrix);
          this.boltProjInst.setColorAt(boltCount, this.tmpCol);
          boltCount++;
        }
      } else if (kind === 'player_chakram') {
        const bladeCol = proj.chakramSlapshot
          ? 0xffe066
          : proj.chakramReturning
            ? 0x98fff8
            : 0x4df0e6;
        const bSpan = Math.max(0.95, proj.radius * 2.15);
        for (let bIdx = 0; bIdx < 2 && boltCount < MAX_BOLT_INST; bIdx++) {
          this.dummy.position.set(proj.x, proj.y, proj.z);
          this.dummy.rotation.set(0, t * 18 + proj.id + bIdx * (Math.PI * 0.5), 0);
          this.dummy.scale.set(bSpan, 0.14, bSpan * 0.24);
          this.dummy.updateMatrix();
          this.boltProjInst.setMatrixAt(boltCount, this.dummy.matrix);
          this.boltProjInst.setColorAt(boltCount, this.tmpCol.setHex(bladeCol));
          boltCount++;
        }
        if (groundRingCount < MAX_GROUND_RINGS) {
          const vortexActive =
            Boolean(proj.chakramReturning) && world.hasPermanentWeaponTrait('chakram', 'epic');
          this.dummy.position.set(proj.x, vortexActive ? 0.12 : proj.y, proj.z);
          this.dummy.rotation.set(0, -t * 14, 0);
          this.dummy.scale.setScalar(vortexActive ? 2.65 : proj.radius * 1.65);
          this.dummy.updateMatrix();
          this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
          this.groundRingInst.setColorAt(
            groundRingCount,
            this.tmpCol.setHex(proj.chakramSlapshot ? 0xffe066 : vortexActive ? 0xc278ff : 0x4df0e6),
          );
          groundRingCount++;
        }
      } else if (kind === 'player_mortar') {
        if (orbCount < MAX_ORB_INST) {
          const mRad = proj.isClusterMini ? 0.3 : 0.44;
          this.dummy.position.set(proj.x, proj.y, proj.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.setScalar(mRad);
          this.dummy.updateMatrix();
          this.orbProjInst.setMatrixAt(orbCount, this.dummy.matrix);
          this.orbProjInst.setColorAt(
            orbCount,
            this.tmpCol.setHex(proj.isClusterMini ? 0xffe066 : 0xff9c36),
          );
          orbCount++;
        }
        if (
          proj.targetX !== undefined &&
          proj.targetZ !== undefined &&
          groundRingCount < MAX_GROUND_RINGS
        ) {
          const ringR = (proj.blastRadius ?? 3.1) * (0.94 + Math.sin(t * 20 + proj.id) * 0.06);
          this.dummy.position.set(proj.targetX, 0.08, proj.targetZ);
          this.dummy.rotation.set(0, t * 3.5, 0);
          this.dummy.scale.setScalar(ringR);
          this.dummy.updateMatrix();
          this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
          this.groundRingInst.setColorAt(
            groundRingCount,
            this.tmpCol.setHex(proj.isClusterMini ? 0xffe066 : 0xff8c2b),
          );
          groundRingCount++;
        }
      } else if (kind === 'player_missile') {
        if (missileCount < MAX_PROJ_PER_KIND) {
          this.dummy.rotation.set(0, Math.atan2(proj.vx, proj.vz), 0);
          this.dummy.scale.setScalar(1.0);
          this.dummy.updateMatrix();
          this.missileProjInst.setMatrixAt(missileCount++, this.dummy.matrix);
        }
      } else if (kind === 'enemy_parryable') {
        if (parryOrbCount < MAX_PROJ_PER_KIND) {
          this.dummy.rotation.set(t * 4, t * 7.5 + proj.id, 0);
          this.dummy.scale.setScalar(1.0 + Math.sin(t * 22) * 0.12);
          this.dummy.updateMatrix();
          this.parryOrbProjInst.setMatrixAt(parryOrbCount++, this.dummy.matrix);
        }
      } else if (boltCount < MAX_BOLT_INST) {
        this.dummy.rotation.set(t * 4, t * 7.5 + proj.id, 0);
        const rad = kind === 'reflected_siege' ? 0.92 : kind === 'grenade' ? 0.48 : 0.44;
        const col = kind === 'reflected_siege' ? 0x4df0e6 : kind === 'grenade' ? 0xf5b952 : 0xff3e6c;
        this.dummy.scale.setScalar(rad);
        this.dummy.updateMatrix();
        this.boltProjInst.setMatrixAt(boltCount, this.dummy.matrix);
        this.boltProjInst.setColorAt(boltCount, this.tmpCol.setHex(col));
        boltCount++;
      }

      if (groundShadowCount < 480) {
        const shS = Math.max(0.32, proj.radius * 1.15);
        this.dummy.position.set(proj.x, 0.04, proj.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(shS, 1, shS);
        this.dummy.updateMatrix();
        this.groundShadowInst.setMatrixAt(groundShadowCount++, this.dummy.matrix);
      }

      if ((kind === 'enemy_parryable' || kind === 'reflected_siege') && groundRingCount < MAX_GROUND_RINGS) {
        const rS = (kind === 'reflected_siege' ? 1.05 : 0.85) + Math.sin(t * 20) * 0.08;
        this.dummy.position.set(proj.x, 0.08, proj.z);
        this.dummy.rotation.set(0, t * 4, 0);
        this.dummy.scale.setScalar(rS);
        this.dummy.updateMatrix();
        this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
        const colHex = kind === 'reflected_siege' ? 0x4df0e6 : 0xffc94d;
        this.groundRingInst.setColorAt(groundRingCount, this.tmpCol.setHex(colHex));
        groundRingCount++;
      }
    }

    // 4a. Batched Active TetherLinks (+ Epic Tripwires), RailArcZones & GlazePoolZones (0 extra Draw Calls!)
    if (!isTitlePreview) {
      for (let i = 0; i < world.tetherLinks.length; i++) {
        const lk = world.tetherLinks[i]!;
        const dx = lk.anchorX - p.x;
        const dz = lk.anchorZ - p.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen > 0.15 && boltCount < MAX_BOLT_INST) {
          this.dummy.position.set((p.x + lk.anchorX) * 0.5, 0.82, (p.z + lk.anchorZ) * 0.5);
          this.dummy.rotation.set(0, Math.atan2(dx, dz), 0);
          const pulseW = 0.13 + Math.sin(t * 28 + lk.id) * 0.03;
          this.dummy.scale.set(pulseW, pulseW, segLen);
          this.dummy.updateMatrix();
          this.boltProjInst.setMatrixAt(boltCount, this.dummy.matrix);
          this.boltProjInst.setColorAt(
            boltCount,
            this.tmpCol.setHex(Math.sin(t * 24 + lk.id) > 0 ? 0x64fff6 : 0xc278ff),
          );
          boltCount++;
        }
        if (groundRingCount < MAX_GROUND_RINGS) {
          this.dummy.position.set(lk.anchorX, 0.09, lk.anchorZ);
          this.dummy.rotation.set(0, -t * 6, 0);
          this.dummy.scale.setScalar(1.22 + Math.sin(t * 16 + lk.id) * 0.08);
          this.dummy.updateMatrix();
          this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
          this.groundRingInst.setColorAt(groundRingCount, this.tmpCol.setHex(0xc278ff));
          groundRingCount++;
        }
      }

      if (world.hasPermanentWeaponTrait('tether', 'epic') && world.tetherLinks.length >= 2) {
        for (let a = 0; a < world.tetherLinks.length; a++) {
          for (let b = a + 1; b < world.tetherLinks.length; b++) {
            const la = world.tetherLinks[a]!;
            const lb = world.tetherLinks[b]!;
            const sdx = lb.anchorX - la.anchorX;
            const sdz = lb.anchorZ - la.anchorZ;
            const sLen = Math.hypot(sdx, sdz);
            if (sLen > 0.25 && sLen <= 10.0 && boltCount < MAX_BOLT_INST) {
              this.dummy.position.set(
                (la.anchorX + lb.anchorX) * 0.5,
                0.76,
                (la.anchorZ + lb.anchorZ) * 0.5,
              );
              this.dummy.rotation.set(0, Math.atan2(sdx, sdz), 0);
              this.dummy.scale.set(0.18, 0.14, sLen);
              this.dummy.updateMatrix();
              this.boltProjInst.setMatrixAt(boltCount, this.dummy.matrix);
              this.boltProjInst.setColorAt(
                boltCount,
                this.tmpCol.setHex(Math.sin(t * 32 + a) > 0 ? 0xffe066 : 0x64fff6),
              );
              boltCount++;
            }
          }
        }
      }

      for (let i = 0; i < world.railArcZones.length; i++) {
        const rz = world.railArcZones[i]!;
        const sdx = rz.x2 - rz.x1;
        const sdz = rz.z2 - rz.z1;
        const sLen = Math.hypot(sdx, sdz);
        if (sLen > 0.2 && boltCount < MAX_BOLT_INST) {
          this.dummy.position.set((rz.x1 + rz.x2) * 0.5, 0.14, (rz.z1 + rz.z2) * 0.5);
          this.dummy.rotation.set(0, Math.atan2(sdx, sdz), 0);
          this.dummy.scale.set(0.28, 0.09, sLen);
          this.dummy.updateMatrix();
          this.boltProjInst.setMatrixAt(boltCount, this.dummy.matrix);
          this.boltProjInst.setColorAt(
            boltCount,
            this.tmpCol.setHex(Math.sin(t * 30 + rz.id) > 0 ? 0xc278ff : 0x64fff6),
          );
          boltCount++;
        }
      }

      for (let i = 0; i < world.blackHoles.length; i++) {
        const bh = world.blackHoles[i]!;
        const lifeRatio = Math.min(1, bh.life / Math.max(0.01, bh.maxLife));
        const pulse = 1 + Math.sin(t * 24 + bh.id) * 0.08;
        if (orbCount < MAX_ORB_INST) {
          const coreScale = 0.54 + lifeRatio * 0.4;
          this.dummy.position.set(bh.x, 0.76, bh.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.setScalar(coreScale);
          this.dummy.updateMatrix();
          this.orbProjInst.setMatrixAt(orbCount, this.dummy.matrix);
          this.orbProjInst.setColorAt(orbCount, this.tmpCol.setHex(0x12082a));
          orbCount++;
        }
        if (groundRingCount + 1 < MAX_GROUND_RINGS) {
          const outerScale = bh.radius * (0.94 - lifeRatio * 0.18) * pulse;
          this.dummy.position.set(bh.x, 0.14, bh.z);
          this.dummy.rotation.set(0, t * 4.5, 0);
          this.dummy.scale.setScalar(outerScale);
          this.dummy.updateMatrix();
          this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
          this.groundRingInst.setColorAt(groundRingCount, this.tmpCol.setHex(0x9b5cff));
          groundRingCount++;

          const innerScale = bh.radius * 0.55 * (1 - lifeRatio * 0.35);
          this.dummy.position.set(bh.x, 0.28, bh.z);
          this.dummy.rotation.set(0, -t * 7.5, 0);
          this.dummy.scale.setScalar(innerScale);
          this.dummy.updateMatrix();
          this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
          this.groundRingInst.setColorAt(groundRingCount, this.tmpCol.setHex(0x4df0e6));
          groundRingCount++;
        }
      }

      for (let i = 0; i < world.glazePools.length; i++) {
        const gp = world.glazePools[i]!;
        if (groundRingCount + 1 < MAX_GROUND_RINGS) {
          const fade = Math.max(0.35, 1 - gp.life / Math.max(0.1, gp.maxLife));
          this.dummy.position.set(gp.x, 0.075, gp.z);
          this.dummy.rotation.set(0, t * 2.4 + gp.id, 0);
          this.dummy.scale.setScalar(gp.radius * (0.96 + Math.sin(t * 12 + gp.id) * 0.04));
          this.dummy.updateMatrix();
          this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
          this.groundRingInst.setColorAt(
            groundRingCount,
            this.tmpCol.setRGB(1.0 * fade, 0.48 * fade, 0.16 * fade),
          );
          groundRingCount++;

          this.dummy.position.set(gp.x, 0.085, gp.z);
          this.dummy.rotation.set(0, -t * 4.0 + gp.id, 0);
          this.dummy.scale.setScalar(gp.radius * 0.55);
          this.dummy.updateMatrix();
          this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
          this.groundRingInst.setColorAt(
            groundRingCount,
            this.tmpCol.setRGB(1.0 * fade, 0.84 * fade, 0.34 * fade),
          );
          groundRingCount++;
        }
      }
    }

    this.boltProjInst.count = boltCount;
    this.boltProjInst.visible = boltCount > 0;
    if (boltCount > 0) {
      this.boltProjInst.instanceMatrix.needsUpdate = true;
      if (this.boltProjInst.instanceColor) this.boltProjInst.instanceColor.needsUpdate = true;
    }
    this.orbProjInst.count = orbCount;
    this.orbProjInst.visible = orbCount > 0;
    if (orbCount > 0) {
      this.orbProjInst.instanceMatrix.needsUpdate = true;
      if (this.orbProjInst.instanceColor) this.orbProjInst.instanceColor.needsUpdate = true;
    }
    this.missileProjInst.count = missileCount;
    this.missileProjInst.visible = missileCount > 0;
    if (missileCount > 0) this.missileProjInst.instanceMatrix.needsUpdate = true;
    this.parryOrbProjInst.count = parryOrbCount;
    this.parryOrbProjInst.visible = parryOrbCount > 0;
    if (parryOrbCount > 0) this.parryOrbProjInst.instanceMatrix.needsUpdate = true;

    // 4b. Grenade Ground Blast Ring (live drag preview OR flying grenade landing point!)
    if ((dragPreview?.kind === 'grenade' || hasActiveGrenade) && groundRingCount < MAX_GROUND_RINGS) {
      const gx = dragPreview?.kind === 'grenade' ? dragPreview.targetX : activeGrenadeX;
      const gz = dragPreview?.kind === 'grenade' ? dragPreview.targetZ : activeGrenadeZ;
      const pulse = 4.4 + Math.sin(t * 20) * 0.16;
      this.dummy.position.set(gx, 0.08, gz);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(pulse, 1, pulse);
      this.dummy.updateMatrix();
      this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
      this.groundRingInst.setColorAt(
        groundRingCount,
        this.tmpCol.setHex(world.hasUpgrade('black_hole_grenade') ? 0x9b5cff : 0xf5b952),
      );
      groundRingCount++;
    }

    // 4c. Batched Sculpted Voxel Pickups (Stardust, Heal, Supply Chest + Rarity Loot Drops & Pillars!)
    const pickupCounts: Record<PickupKind, number> = { stardust: 0, heal: 0, chest: 0, loot: 0 };
    let lootBeamCount = 0;

    for (let i = 0; i < world.pickups.length; i++) {
      if (isTitlePreview) break;
      const item = world.pickups[i]!;
      if (!item.alive) continue;
      if (!inFrustumXZ(item.x, item.z)) continue;
      const k = item.kind;
      const limit = k === 'chest' ? 12 : 36;
      const idx = pickupCounts[k];
      if (idx >= limit) continue;
      pickupCounts[k]++;

      const isChest = k === 'chest';
      const isGrandChest = isChest && item.chestVariant === 'side_vault';
      const lockProg = isChest
        ? Math.min(1, (item.lockpickProgress ?? 0) / Math.max(0.1, item.lockpickDuration ?? CHEST_LOCKPICK_DURATION))
        : 0;
      const isHeal = k === 'heal';
      const isLoot = k === 'loot';
      const hover = isChest
        ? Math.max(0.05, item.y - 0.35) + Math.sin(t * 3.5) * 0.08 + lockProg * 0.14
        : item.y + Math.sin(t * 5.2 + item.id) * 0.12;
      const rarityInt = item.rarity ? RARITY_META[item.rarity].colorInt : 0xffe066;
      const sc = isChest
        ? (isGrandChest ? 1.36 : 1.18) * (1 + lockProg * 0.09)
        : isLoot
          ? item.rarity === 'legendary'
            ? 1.38
            : item.rarity === 'epic'
              ? 1.24
              : 1.08
          : isHeal
            ? 1.12
            : 1.05;
      const chestShakeX = lockProg > 0 ? Math.sin(t * 42) * 0.045 * lockProg : 0;
      const chestShakeZ = lockProg > 0 ? Math.cos(t * 38) * 0.045 * lockProg : 0;
      this.dummy.position.set(item.x + chestShakeX, hover, item.z + chestShakeZ);
      this.dummy.rotation.set(0, t * (isChest ? (lockProg > 0 ? 3.8 : 1.1) : 3.2) + item.id, 0);
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.pickupInst[k].setMatrixAt(idx, this.dummy.matrix);
      if (isLoot) {
        this.pickupInst.loot.setColorAt(idx, this.tmpCol.setHex(rarityInt));
      }

      if (isChest && lootBeamCount < 24) {
        this.dummy.position.set(item.x, 2.75, item.z);
        this.dummy.rotation.set(0, t * 1.4 + item.id, 0);
        const beamW = isGrandChest ? 1.65 : 1.38;
        this.dummy.scale.set(beamW, isGrandChest ? 1.22 : 1.02, beamW);
        this.dummy.updateMatrix();
        this.lootBeamInst.setMatrixAt(lootBeamCount, this.dummy.matrix);
        if (isGrandChest) {
          this.lootBeamInst.setColorAt(lootBeamCount, this.tmpCol.setRGB(0.84, 0.58, 0.96));
        } else {
          this.lootBeamInst.setColorAt(lootBeamCount, this.tmpCol.setRGB(0.62, 0.52, 0.24));
        }
        lootBeamCount++;
      }

      if (isLoot && item.rarity && item.rarity !== 'common' && lootBeamCount < 24) {
        const beamH =
          item.rarity === 'legendary' ? 1.35 : item.rarity === 'epic' ? 1.08 : item.rarity === 'rare' ? 0.78 : 0.45;
        this.dummy.position.set(item.x, 2.7 * beamH, item.z);
        this.dummy.rotation.set(0, t * 1.8 + item.id, 0);
        this.dummy.scale.set(item.rarity === 'legendary' ? 1.3 : 1.0, beamH, item.rarity === 'legendary' ? 1.3 : 1.0);
        this.dummy.updateMatrix();
        this.lootBeamInst.setMatrixAt(lootBeamCount, this.dummy.matrix);
        this.lootBeamInst.setColorAt(lootBeamCount, this.tmpCol.setHex(rarityInt));
        lootBeamCount++;
      }

      if ((isHeal || isChest || isLoot) && groundRingCount < MAX_GROUND_RINGS) {
        const rs = (isChest ? (isGrandChest ? 2.15 : 1.95) : isLoot ? 1.0 : 0.76) + Math.sin(t * 7 + item.id) * 0.07;
        this.dummy.position.set(item.x, 0.06, item.z);
        this.dummy.rotation.set(0, t * 2.2, 0);
        this.dummy.scale.setScalar(rs);
        this.dummy.updateMatrix();
        this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
        this.groundRingInst.setColorAt(
          groundRingCount,
          this.tmpCol.setHex(
            isChest ? (isGrandChest ? 0xd896ff : 0xffe066) : isLoot ? rarityInt : 0x3df5b0,
          ),
        );
        groundRingCount++;
      }

      if (isChest && lockProg > 0 && groundRingCount < MAX_GROUND_RINGS) {
        const chargeR = 0.42 + lockProg * (isGrandChest ? 1.72 : 1.52);
        this.dummy.position.set(item.x, 0.095, item.z);
        this.dummy.rotation.set(0, -t * 6.5, 0);
        this.dummy.scale.setScalar(chargeR);
        this.dummy.updateMatrix();
        this.groundRingInst.setMatrixAt(groundRingCount, this.dummy.matrix);
        this.groundRingInst.setColorAt(
          groundRingCount,
          this.tmpCol.setHex(lockProg > 0.72 ? 0xffe066 : 0x64fff6),
        );
        groundRingCount++;
      }
    }
    for (let i = 0; i < PICKUP_KINDS.length; i++) {
      const k = PICKUP_KINDS[i]!;
      const inst = this.pickupInst[k];
      inst.count = pickupCounts[k];
      inst.visible = pickupCounts[k] > 0;
      if (pickupCounts[k] > 0) {
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      }
    }
    this.lootBeamInst.count = lootBeamCount;
    this.lootBeamInst.visible = lootBeamCount > 0;
    if (lootBeamCount > 0) {
      this.lootBeamInst.instanceMatrix.needsUpdate = true;
      if (this.lootBeamInst.instanceColor) this.lootBeamInst.instanceColor.needsUpdate = true;
    }

    this.groundShadowInst.count = groundShadowCount;
    this.groundShadowInst.visible = groundShadowCount > 0;
    if (groundShadowCount > 0) this.groundShadowInst.instanceMatrix.needsUpdate = true;

    this.groundRingInst.count = groundRingCount;
    this.groundRingInst.visible = groundRingCount > 0;
    if (groundRingCount > 0) {
      this.groundRingInst.instanceMatrix.needsUpdate = true;
      if (this.groundRingInst.instanceColor) this.groundRingInst.instanceColor.needsUpdate = true;
    }

    // 5. Seamless 3-Mode Cinematic Camera: Lobby Hero Courtyard <-> 3D Armory Close-Up Turntable <-> 38deg Combat!
    const isPortrait = this.host.getHeight() > this.host.getWidth();
    let targetLookX = p.x;
    let targetLookY = 0;
    let targetLookZ = p.z;
    let targetOffX = this.camDesiredOffset.x;
    let targetOffY = this.camDesiredOffset.y;
    let targetOffZ = this.camDesiredOffset.z;
    let modeFov = this.baseFov;

    if (isArmoryShowcase) {
      // Flattering Full-Body 3/4 3D Hero Turntable Showcase (gun side-profile clear, full turntable visible!)
      if (isPortrait) {
        targetLookX = p.x;
        targetLookY = 0.65;
        targetLookZ = p.z + 1.0;
        targetOffX = 0;
        targetOffY = 4.2;
        targetOffZ = 9.2;
      } else {
        targetLookX = p.x + 2.02;
        targetLookY = 0.54;
        targetLookZ = p.z;
        targetOffX = -0.35;
        targetOffY = 3.72;
        targetOffZ = 9.15;
      }
      modeFov = 27.5;
    } else if (isTitlePreview) {
      // Iconic Floating-Island Diorama Framing: reveals astrolabe plaza, cliff edge, cosmic aurora & hero in one shot!
      targetLookX = p.x - 2.6;
      targetLookY = 0.65;
      targetLookZ = p.z - 5.2;
      targetOffX = isPortrait ? 2.4 : 6.4;
      targetOffY = isPortrait ? 13.6 : 11.2;
      targetOffZ = isPortrait ? 19.2 : 19.0;
      modeFov = isPortrait ? 32.2 : 30.8;
    } else {
      const velMag = Math.hypot(p.vx, p.vz);
      const lookBiasX = velMag > 0.4 ? (p.vx / Math.max(9.4, velMag)) * 0.62 : 0;
      const lookBiasZ = velMag > 0.4 ? (p.vz / Math.max(9.4, velMag)) * 0.52 : 0;
      targetLookX = p.x + lookBiasX;
      targetLookY = 0;
      targetLookZ = p.z + lookBiasZ;

      // Smart Boss Arena Framing: keep towering Boss + Crown Halo majestically visible in upper frame (zero head clipping!)
      let liveBoss: { x: number; z: number } | null = null;
      for (let i = 0; i < world.enemies.length; i++) {
        const e = world.enemies[i]!;
        if (e.alive && e.kind === 'boss') {
          liveBoss = e;
          break;
        }
      }
      if (liveBoss) {
        const distToBoss = Math.hypot(liveBoss.x - p.x, liveBoss.z - p.z);
        const bossPull = Math.min(0.5, Math.max(0.38, distToBoss * 0.025));
        targetLookX = targetLookX * (1 - bossPull) + liveBoss.x * bossPull;
        targetLookY = 1.18;
        targetLookZ = targetLookZ * (1 - bossPull) + (liveBoss.z - 1.6) * bossPull;
        const zoomOut = 1.38 + Math.min(0.2, Math.max(0, (distToBoss - 10) * 0.016));
        targetOffY *= zoomOut;
        targetOffZ *= zoomOut;
      }
    }

    const camBlend = Math.min(1, dt * (isTitlePreview ? 6.5 : 7.8));
    this.camLookAt.x += (targetLookX - this.camLookAt.x) * camBlend;
    this.camLookAt.y += (targetLookY - this.camLookAt.y) * camBlend;
    this.camLookAt.z += (targetLookZ - this.camLookAt.z) * camBlend;
    this.camCurOffset.x += (targetOffX - this.camCurOffset.x) * camBlend;
    this.camCurOffset.y += (targetOffY - this.camCurOffset.y) * camBlend;
    this.camCurOffset.z += (targetOffZ - this.camCurOffset.z) * camBlend;

    this.sky.update(t, this.camLookAt.x, this.camLookAt.z);

    // Move directional shadow light smoothly with player so shadows stay crisp on ALL 4 islands & bridges!
    this.keyLight.position.set(this.camLookAt.x - 16, 28, this.camLookAt.z + 15);
    this.keyLight.target.position.set(this.camLookAt.x, 0, this.camLookAt.z);

    // Smooth low-frequency damped micro-shake, strictly capped <= 0.24m (NO 62Hz full-screen nausea!)
    this.trauma = Math.max(0, this.trauma - dt * 3.4);
    this.camKickX *= Math.pow(0.0002, dt);
    this.camKickZ *= Math.pow(0.0002, dt);

    const shakeMag = isTitlePreview ? 0 : Math.min(0.24, this.trauma * this.trauma * 0.28);
    const nX = (Math.sin(t * 19.5) * 0.65 + Math.sin(t * 31.0 + 1.4) * 0.35) * shakeMag;
    const nZ = (Math.cos(t * 21.0 + 0.7) * 0.65 + Math.cos(t * 29.0 + 2.1) * 0.35) * shakeMag;
    const totalOffX = nX + (isTitlePreview ? 0 : this.camKickX);
    const totalOffZ = nZ + (isTitlePreview ? 0 : this.camKickZ);

    const desiredFov = modeFov + (isTitlePreview ? 0 : this.fovOffset);
    this.fovOffset *= Math.pow(0.004, dt);
    if (Math.abs(this.camera.fov - desiredFov) > 0.02) {
      this.camera.fov += (desiredFov - this.camera.fov) * Math.min(1, dt * 10);
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(
      this.camLookAt.x + this.camCurOffset.x + totalOffX,
      this.camLookAt.y + this.camCurOffset.y,
      this.camLookAt.z + this.camCurOffset.z + totalOffZ,
    );
    this.camera.lookAt(this.camLookAt.x + totalOffX, this.camLookAt.y, this.camLookAt.z + totalOffZ);

    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }

  getFrameStats(): FrameStats {
    return {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    };
  }

  getStats(): RenderStats {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      activeDebris: this.fx.getActiveDebrisCount(),
      pixelRatio: this.renderer.getPixelRatio(),
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    };
  }

  dispose(): void {
    this.sky.dispose();
    this.archipelago.dispose();
    this.fx.dispose();
    for (const k of PROP_KINDS) this.propInst[k].dispose();
    this.groundShadowInst.geometry.dispose();
    (this.groundShadowInst.material as MeshBasicMaterial).dispose();
    this.groundShadowInst.dispose();
    this.groundRingInst.geometry.dispose();
    (this.groundRingInst.material as MeshBasicMaterial).dispose();
    this.groundRingInst.dispose();
    for (const k of REGULAR_ENEMY_KINDS) this.enemyInst[k].dispose();
    this.bossVoxelMat.dispose();
    this.enemyHpBarInst.geometry.dispose();
    (this.enemyHpBarInst.material as MeshBasicMaterial).dispose();
    this.enemyHpBarInst.dispose();
    this.boltProjInst.geometry.dispose();
    (this.boltProjInst.material as MeshBasicMaterial).dispose();
    this.boltProjInst.dispose();
    this.orbProjInst.geometry.dispose();
    (this.orbProjInst.material as MeshBasicMaterial).dispose();
    this.orbProjInst.dispose();
    this.missileProjInst.dispose();
    this.parryOrbProjInst.dispose();
    this.targetReticle.geometry.dispose();
    this.targetReticleMat.dispose();
    for (const k of PICKUP_KINDS) {
      this.pickupInst[k].dispose();
    }
    this.lootBeamInst.geometry.dispose();
    (this.lootBeamInst.material as MeshBasicMaterial).dispose();
    this.lootBeamInst.dispose();
    this.campPedestalInst.dispose();
    this.campTrophyMesh.geometry.dispose();
    this.campTrophyGeo = null;
    this.bossHaloOuter.geometry.dispose();
    this.bossHaloOuterMat.dispose();
    this.bossHaloInner.geometry.dispose();
    this.bossHaloInnerMat.dispose();
    this.shadowTex.dispose();
    this.glowTex.dispose();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
  }
}
