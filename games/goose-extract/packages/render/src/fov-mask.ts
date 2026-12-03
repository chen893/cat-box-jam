import {
  AlwaysStencilFunc,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  EqualStencilFunc,
  Group,
  KeepStencilOp,
  Mesh,
  MeshBasicMaterial,
  NotEqualStencilFunc,
  PlaneGeometry,
  ReplaceStencilOp,
  ShaderMaterial,
  Vector2,
} from 'three';
import type { MapDef, VisibilityPolygon } from '@goose-extract/core';

const MAX_FAN_TRIS = 1024;
const MASK_STENCIL_Y = 0.032;
const MASK_SHADE_Y = 0.036;
const SHADOW_COLOR_HEX = 0x161422;
const SHADOW_OPACITY = 0.50;

const INNER_VERT_SHADER = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const INNER_FRAG_SHADER = /* glsl */ `
uniform vec2 uOrigin;
uniform vec2 uAimDir;
uniform float uCosHalfCone;
uniform float uCosFeatherOuter;
uniform float uFootAuraRadius;
uniform float uSightRange;
uniform vec3 uShadowColor;
uniform float uShadowOpacity;

varying vec3 vWorldPos;

float smax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}

void main() {
  vec2 delta = vWorldPos.xz - uOrigin;
  float dist = length(delta);

  // Soft warm circular aura directly beneath the goose
  float footLit = 1.0 - smoothstep(uFootAuraRadius * 0.58, uFootAuraRadius * 1.08, dist);

  // Pull cone apex 0.85m behind goose along -uAimDir so cone shoulders flow tangentially
  // into the foot aura with zero hourglass pinch at any 360-deg aim angle (T-P0-2)
  vec2 coneDelta = vWorldPos.xz - (uOrigin - uAimDir * 0.85);
  float coneDist = length(coneDelta);
  vec2 coneDir = coneDist > 0.0001 ? coneDelta / coneDist : uAimDir;
  float cosAng = dot(coneDir, uAimDir);
  float coneLit = smoothstep(uCosFeatherOuter, uCosHalfCone, cosAng);

  // Keep rear edge purely driven by the round foot aura without projecting backward tail
  float fwdProj = dot(delta, uAimDir);
  float fwdGate = smoothstep(-uFootAuraRadius * 0.65, 0.28, fwdProj);

  // Smooth range falloff near max sight distance
  float rangeLit = 1.0 - smoothstep(uSightRange * 0.78, uSightRange * 1.03, dist);

  float lit = clamp(smax(footLit, coneLit * fwdGate * rangeLit, 0.45), 0.0, 1.0);
  float alpha = (1.0 - lit) * uShadowOpacity;

  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uShadowColor, alpha);
}
`;

/**
 * Exact 2D Visibility Polygon + Stencil Soft-Shadow Overlay.
 *
 * Strictly obeys Astra's V2/V3 occlusion rules:
 * - Zero 180-ray 1D distance table; directly consumes core's exact corner-ray polygon vertices.
 * - Pass 1 (renderOrder 10): Stamps exact obstacle-occluded visibility polygon into Stencil = 1.
 * - Pass 2 (renderOrder 11): Shades everywhere outside Stencil = 1 (behind walls/thin-wall backs = 0 light bleed).
 * - Pass 3 (renderOrder 12): Inside Stencil = 1, feathers the forward vision cone & foot aura cleanly.
 * - Depth-tested at ground level (y = 0.036) so wall tops & player-facing facades stay crisp with zero black-band jitter.
 */
export class FovMaskSystem {
  readonly group: Group;

  private readonly fanGeo: BufferGeometry;
  private readonly fanPositions: Float32Array;
  private readonly fanPosAttr: BufferAttribute;
  private readonly stencilMat: MeshBasicMaterial;
  private readonly stencilMesh: Mesh;

  private planeGeo: PlaneGeometry;
  private readonly outerDarkMat: MeshBasicMaterial;
  private readonly outerDarkMesh: Mesh;

  private readonly innerConeMat: ShaderMaterial;
  private readonly innerConeMesh: Mesh;

  private readonly uOrigin: Vector2;
  private readonly uAimDir: Vector2;
  private enabled = true;

  constructor(map: MapDef) {
    this.group = new Group();
    this.group.name = 'fov_mask_system';

    // --- Pass 1: Dynamic Triangle-Fan Stencil Writer ---
    this.fanPositions = new Float32Array(MAX_FAN_TRIS * 3 * 3);
    this.fanGeo = new BufferGeometry();
    this.fanPosAttr = new BufferAttribute(this.fanPositions, 3);
    this.fanGeo.setAttribute('position', this.fanPosAttr);
    this.fanGeo.setDrawRange(0, 0);

    this.stencilMat = new MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      depthTest: true,
      side: DoubleSide,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: AlwaysStencilFunc,
      stencilFail: KeepStencilOp,
      stencilZFail: KeepStencilOp,
      stencilZPass: ReplaceStencilOp,
    });

    this.stencilMesh = new Mesh(this.fanGeo, this.stencilMat);
    this.stencilMesh.name = 'fov_stencil_fan';
    this.stencilMesh.frustumCulled = false;
    this.stencilMesh.renderOrder = 10;
    this.group.add(this.stencilMesh);

    // --- Shared Full-Map Ground Shade Plane ---
    this.planeGeo = this.createPlaneGeometry(map);

    // --- Pass 2: Occluded Shadow Region (Stencil != 1) ---
    this.outerDarkMat = new MeshBasicMaterial({
      color: SHADOW_COLOR_HEX,
      transparent: true,
      opacity: SHADOW_OPACITY,
      depthTest: true,
      depthWrite: false,
      stencilWrite: true,
      stencilWriteMask: 0x00,
      stencilRef: 1,
      stencilFunc: NotEqualStencilFunc,
      stencilFail: KeepStencilOp,
      stencilZFail: KeepStencilOp,
      stencilZPass: KeepStencilOp,
    });

    this.outerDarkMesh = new Mesh(this.planeGeo, this.outerDarkMat);
    this.outerDarkMesh.name = 'fov_outer_dark';
    this.outerDarkMesh.position.y = MASK_SHADE_Y;
    this.outerDarkMesh.frustumCulled = false;
    this.outerDarkMesh.renderOrder = 11;
    this.group.add(this.outerDarkMesh);

    // --- Pass 3: Unoccluded Soft Cone & Foot Aura Region (Stencil == 1) ---
    this.uOrigin = new Vector2(0, 0);
    this.uAimDir = new Vector2(1, 0);

    this.innerConeMat = new ShaderMaterial({
      vertexShader: INNER_VERT_SHADER,
      fragmentShader: INNER_FRAG_SHADER,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      stencilWrite: true,
      stencilWriteMask: 0x00,
      stencilRef: 1,
      stencilFunc: EqualStencilFunc,
      stencilFail: KeepStencilOp,
      stencilZFail: KeepStencilOp,
      stencilZPass: KeepStencilOp,
      uniforms: {
        uOrigin: { value: this.uOrigin },
        uAimDir: { value: this.uAimDir },
        uCosHalfCone: { value: Math.cos(0.84) },
        uCosFeatherOuter: { value: Math.cos(1.0) },
        uFootAuraRadius: { value: 2.8 },
        uSightRange: { value: 18.0 },
        uShadowColor: { value: new Color(SHADOW_COLOR_HEX) },
        uShadowOpacity: { value: SHADOW_OPACITY },
      },
    });

    this.innerConeMesh = new Mesh(this.planeGeo, this.innerConeMat);
    this.innerConeMesh.name = 'fov_inner_cone';
    this.innerConeMesh.position.y = MASK_SHADE_Y;
    this.innerConeMesh.frustumCulled = false;
    this.innerConeMesh.renderOrder = 12;
    this.group.add(this.innerConeMesh);

    this.setEnabled(map.mode !== 'hideout');
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  /**
   * Switches FOV dark-zone shadow tint & opacity per map biome so each raid map
   * has unmistakable atmosphere (warm dusk indigo / deep harbor navy / desert plum / glacial blue).
   */
  setTheme(shadowColorHex: number, shadowOpacity: number): void {
    this.outerDarkMat.color.setHex(shadowColorHex);
    this.outerDarkMat.opacity = shadowOpacity;
    const uColor = this.innerConeMat.uniforms.uShadowColor?.value as Color | undefined;
    if (uColor) {
      uColor.setHex(shadowColorHex);
    }
    if (this.innerConeMat.uniforms.uShadowOpacity) {
      this.innerConeMat.uniforms.uShadowOpacity.value = shadowOpacity;
    }
  }

  private createPlaneGeometry(map: MapDef): PlaneGeometry {
    const geo = new PlaneGeometry(map.width + 96, map.depth + 96);
    geo.rotateX(-Math.PI * 0.5);
    return geo;
  }

  rebuildBounds(map: MapDef): void {
    const nextGeo = this.createPlaneGeometry(map);
    this.outerDarkMesh.geometry = nextGeo;
    this.innerConeMesh.geometry = nextGeo;
    this.planeGeo.dispose();
    this.planeGeo = nextGeo;
    this.setEnabled(map.mode !== 'hideout');
  }

  update(vis: VisibilityPolygon): void {
    if (!this.enabled) {
      return;
    }
    const verts = vis.vertices;
    const count = Math.min(verts.length, MAX_FAN_TRIS);
    const ox = vis.originX;
    const oz = vis.originZ;

    if (count >= 3) {
      const arr = this.fanPositions;
      let ptr = 0;
      for (let i = 0; i < count; i++) {
        const a = verts[i]!;
        const b = verts[(i + 1) % count]!;

        arr[ptr++] = ox;
        arr[ptr++] = MASK_STENCIL_Y;
        arr[ptr++] = oz;

        arr[ptr++] = a.x;
        arr[ptr++] = MASK_STENCIL_Y;
        arr[ptr++] = a.z;

        arr[ptr++] = b.x;
        arr[ptr++] = MASK_STENCIL_Y;
        arr[ptr++] = b.z;
      }
      this.fanGeo.setDrawRange(0, count * 3);
      this.fanPosAttr.needsUpdate = true;
    } else {
      this.fanGeo.setDrawRange(0, 0);
    }

    this.uOrigin.set(ox, oz);
    this.uAimDir.set(Math.cos(vis.aimYaw), Math.sin(vis.aimYaw));

    // Inner bright edge sits slightly inside halfConeRad, feathering softly out by ~11 deg
    const innerEdge = Math.max(0.05, vis.halfConeRad - 0.04);
    const outerEdge = Math.min(Math.PI - 0.01, vis.halfConeRad + 0.19);
    this.innerConeMat.uniforms.uCosHalfCone!.value = Math.cos(innerEdge);
    this.innerConeMat.uniforms.uCosFeatherOuter!.value = Math.cos(outerEdge);
    this.innerConeMat.uniforms.uFootAuraRadius!.value = vis.footAuraRadius;
    this.innerConeMat.uniforms.uSightRange!.value = vis.sightRange;
  }

  dispose(): void {
    this.fanGeo.dispose();
    this.stencilMat.dispose();
    this.planeGeo.dispose();
    this.outerDarkMat.dispose();
    this.innerConeMat.dispose();
  }
}
