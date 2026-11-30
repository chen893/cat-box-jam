import {
  BufferAttribute,
  BufferGeometry,
  Color,
  MeshLambertMaterial,
} from 'three';

/**
 * Lightweight true-voxel geometry baker with hidden-face culling,
 * 4-neighbor per-vertex AO (with quad diagonal flip to remove interpolation artifacts),
 * and unit-face UVs for procedural shader micro-bevel catchlights.
 */
export class VoxelGridBuilder {
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  private readonly data: Int32Array; // -1 = empty, >=0 = 0xRRGGBB hex color

  constructor(sx: number, sy: number, sz: number) {
    this.sx = sx;
    this.sy = sy;
    this.sz = sz;
    this.data = new Int32Array(sx * sy * sz).fill(-1);
  }

  private idx(x: number, y: number, z: number): number {
    return x + this.sx * (z + this.sz * y);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && x < this.sx && y >= 0 && y < this.sy && z >= 0 && z < this.sz;
  }

  set(x: number, y: number, z: number, hex: number): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (this.inBounds(ix, iy, iz)) {
      this.data[this.idx(ix, iy, iz)] = hex;
    }
  }

  clear(x: number, y: number, z: number): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (this.inBounds(ix, iy, iz)) {
      this.data[this.idx(ix, iy, iz)] = -1;
    }
  }

  isSolid(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return 0;
    return this.data[this.idx(x, y, z)]! >= 0 ? 1 : 0;
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number): void {
    for (let y = Math.floor(y0); y <= Math.floor(y1); y++) {
      for (let z = Math.floor(z0); z <= Math.floor(z1); z++) {
        for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
          this.set(x, y, z, hex);
        }
      }
    }
  }

  ellipsoid(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, hex: number): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          const dz = (z - cz) / rz;
          if (dx * dx + dy * dy + dz * dz <= 1.0) {
            this.set(x, y, z, hex);
          }
        }
      }
    }
  }

  bake(voxelSize: number, centerX = true, centerZ = true, offsetY = 0): BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const aos: number[] = [];
    const indices: number[] = [];

    const ox = centerX ? -this.sx * 0.5 : 0;
    const oz = centerZ ? -this.sz * 0.5 : 0;
    const tmpCol = new Color();

    // 6 cardinal faces with CCW corner offsets and tangent axes for 4-neighbor AO sampling
    const faces: Array<{
      n: [number, number, number];
      u: [number, number, number];
      v: [number, number, number];
      corners: Array<[number, number, number, number, number]>; // [dx, dy, dz, su, sv]
    }> = [
      {
        n: [0, 1, 0],
        u: [1, 0, 0],
        v: [0, 0, 1],
        corners: [
          [0, 1, 1, -1, 1],
          [1, 1, 1, 1, 1],
          [1, 1, 0, 1, -1],
          [0, 1, 0, -1, -1],
        ],
      },
      {
        n: [0, -1, 0],
        u: [1, 0, 0],
        v: [0, 0, 1],
        corners: [
          [0, 0, 0, -1, -1],
          [1, 0, 0, 1, -1],
          [1, 0, 1, 1, 1],
          [0, 0, 1, -1, 1],
        ],
      },
      {
        n: [1, 0, 0],
        u: [0, 1, 0],
        v: [0, 0, 1],
        corners: [
          [1, 0, 1, -1, 1],
          [1, 0, 0, -1, -1],
          [1, 1, 0, 1, -1],
          [1, 1, 1, 1, 1],
        ],
      },
      {
        n: [-1, 0, 0],
        u: [0, 1, 0],
        v: [0, 0, 1],
        corners: [
          [0, 0, 0, -1, -1],
          [0, 0, 1, -1, 1],
          [0, 1, 1, 1, 1],
          [0, 1, 0, 1, -1],
        ],
      },
      {
        n: [0, 0, 1],
        u: [1, 0, 0],
        v: [0, 1, 0],
        corners: [
          [0, 0, 1, -1, -1],
          [1, 0, 1, 1, -1],
          [1, 1, 1, 1, 1],
          [0, 1, 1, -1, 1],
        ],
      },
      {
        n: [0, 0, -1],
        u: [1, 0, 0],
        v: [0, 1, 0],
        corners: [
          [1, 0, 0, 1, -1],
          [0, 0, 0, -1, -1],
          [0, 1, 0, -1, 1],
          [1, 1, 0, 1, 1],
        ],
      },
    ];

    const cornerUvs: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];

    for (let y = 0; y < this.sy; y++) {
      for (let z = 0; z < this.sz; z++) {
        for (let x = 0; x < this.sx; x++) {
          const hex = this.data[this.idx(x, y, z)]!;
          if (hex < 0) continue;
          tmpCol.setHex(hex);

          for (let f = 0; f < 6; f++) {
            const face = faces[f]!;
            const nx = x + face.n[0];
            const ny = y + face.n[1];
            const nz = z + face.n[2];
            if (this.isSolid(nx, ny, nz)) continue;

            const baseVert = positions.length / 3;
            const faceAos: [number, number, number, number] = [1, 1, 1, 1];

            for (let c = 0; c < 4; c++) {
              const [dx, dy, dz, su, sv] = face.corners[c]!;
              positions.push(
                (x + dx + ox) * voxelSize,
                (y + dy) * voxelSize + offsetY,
                (z + dz + oz) * voxelSize,
              );
              normals.push(face.n[0], face.n[1], face.n[2]);
              colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
              uvs.push(cornerUvs[c]![0], cornerUvs[c]![1]);

              // 4-neighbor voxel AO sampled on the adjacent air plane
              const s1 = this.isSolid(nx + face.u[0] * su, ny + face.u[1] * su, nz + face.u[2] * su);
              const s2 = this.isSolid(nx + face.v[0] * sv, ny + face.v[1] * sv, nz + face.v[2] * sv);
              const cr = this.isSolid(
                nx + face.u[0] * su + face.v[0] * sv,
                ny + face.u[1] * su + face.v[1] * sv,
                nz + face.u[2] * su + face.v[2] * sv,
              );
              const ao = s1 && s2 ? 0.12 : (3 - (s1 + s2 + cr)) / 3;
              // Slightly darken bottom contact faces near y=0 so every voxel sits firmly grounded
              const groundOcc = y === 0 && dy === 0 ? 0.82 : 1.0;
              const finalAo = ao * groundOcc;
              faceAos[c] = finalAo;
              aos.push(finalAo);
            }

            // Flip quad diagonal according to AO gradient to eliminate jagged interpolation artifacts
            if (faceAos[0] + faceAos[2] > faceAos[1] + faceAos[3]) {
              indices.push(baseVert, baseVert + 1, baseVert + 2, baseVert, baseVert + 2, baseVert + 3);
            } else {
              indices.push(baseVert + 1, baseVert + 2, baseVert + 3, baseVert + 1, baseVert + 3, baseVert);
            }
          }
        }
      }
    }

    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geo.setAttribute('aAo', new BufferAttribute(new Float32Array(aos), 1));
    geo.setIndex(indices);
    return geo;
  }
}

/**
 * Unified stylized micro-voxel material inheriting full Three.js PCFSoftShadowMap,
 * injected with colored deep-indigo AO, procedural stone/ceramic micro-grain,
 * micro-bevel edge catchlights, aurora Fresnel rim, and zero-switch uFlash hit flash!
 */
export function createStylizedVoxelMaterial(opts?: {
  emissiveHex?: number;
  emissiveIntensity?: number;
  withFlashUniform?: boolean;
}): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({
    vertexColors: true,
    emissive: opts?.emissiveHex ?? 0x000000,
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
  });

  const flashUniform = { value: 0 };
  mat.userData.uFlash = flashUniform;
  mat.customProgramCacheKey = () => 'aurora-stylized-voxel-v2';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlash = flashUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute float aAo;
        varying float vVoxelAo;
        varying vec2 vVoxelUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vVoxelAo = aAo;
        vVoxelUv = uv;
        vec4 wPos = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wPos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          vWorldNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        #else
          vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
        #endif
        vWorldPos = wPos.xyz;
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uFlash;
        varying float vVoxelAo;
        varying vec2 vVoxelUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;

        float voxelGrainHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        // Colored deep-indigo AO (warm ivory ceramics stay luminous, corners turn rich twilight indigo!)
        vec3 aoTint = mix(vec3(0.36, 0.40, 0.58), vec3(1.0), smoothstep(0.0, 1.0, vVoxelAo));
        diffuseColor.rgb *= aoTint;

        // Subtle tactile matte porcelain / travertine surface grain (zero external texture!)
        float grain = (voxelGrainHash(floor(vWorldPos * 18.0)) - 0.5) * 0.055;
        diffuseColor.rgb *= (1.0 + grain);

        // Micro-bevel catchlight along each voxel face rim
        float edgeD = min(min(vVoxelUv.x, 1.0 - vVoxelUv.x), min(vVoxelUv.y, 1.0 - vVoxelUv.y));
        float bevel = smoothstep(0.0, 0.11, edgeD);
        float rimBoost = (1.0 - bevel) * (vWorldNorm.y > 0.5 ? 0.09 : -0.05);
        diffuseColor.rgb *= (1.0 + rimBoost);
        `,
      )
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `
        // Gentle aurora jade back-rim separating voxels cleanly against cosmic backdrop
        vec3 viewDirW = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - max(0.0, dot(normalize(vWorldNorm), viewDirW)), 3.2);
        gl_FragColor.rgb += vec3(0.18, 0.68, 0.66) * fres * 0.16;

        // Crisp white hit-flash without swapping materials
        if (uFlash > 0.01) {
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.98, 0.92), clamp(uFlash, 0.0, 1.0));
        }
        #include <dithering_fragment>
        `,
      );
  };

  return mat;
}
