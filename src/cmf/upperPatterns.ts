import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from "three";
import type { CmfPatternRecipe, MaterialPreset, UpperPatternId } from "./cmfProject.ts";

export interface PbrTextureSet {
  albedo: DataTexture;
  normalMap: DataTexture;
  roughnessMap: DataTexture;
}

export interface ShoeBoundsMetrics {
  min: Vector3;
  size: Vector3;
}

export interface UpperShaderUniforms {
  uCmfEnabled: { value: number };
  uCmfPattern: { value: number };
  uCmfShoeMin: { value: Vector3 };
  uCmfShoeSize: { value: Vector3 };
  uCmfSecondaryColor: { value: Color };
  uCmfAccentColor: { value: Color };
  uCmfReflectiveColor: { value: Color };
  uCmfGradStrength: { value: number };
  uCmfRibStrength: { value: number };
  uCmfIsTongue: { value: number };
}

export interface MidsoleShaderUniforms {
  uCmfEnabled: { value: number };
  uCmfShoeMin: { value: Vector3 };
  uCmfShoeSize: { value: Vector3 };
  uCmfMidsoleGradColor: { value: Color };
  uCmfMidsoleGradStrength: { value: number };
  uCmfMidsoleRole: { value: number };
}

const PATTERN_INDEX: Readonly<Record<UpperPatternId, number>> = {
  "vein-flow": 0,
  "wave-grad": 1,
  "saddle-trim": 2,
  "cage-speed": 3,
  "minimal-knit": 4,
};

const PBR_TEXTURE_CACHE = new Map<string, PbrTextureSet>();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function hash2(ix: number, iy: number, seed: number): number {
  const h = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

function buildNormalFromHeight(height: Float32Array, size: number, strength: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const mask = size - 1;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;

      const tl = height[ym * size + xm];
      const t = height[ym * size + x];
      const tr = height[ym * size + xp];
      const l = height[y * size + xm];
      const r = height[y * size + xp];
      const bl = height[yp * size + xm];
      const b = height[yp * size + x];
      const br = height[yp * size + xp];

      // Periodic Sobel finite differences
      const dx = ((tr + 2 * r + br) - (tl + 2 * l + bl)) * 0.25 * strength;
      const dy = ((bl + 2 * b + br) - (tl + 2 * t + tr)) * 0.25 * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      out[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  return out;
}

function makeTexture(
  bytes: Uint8Array,
  size: number,
  colorSpace: typeof SRGBColorSpace | typeof NoColorSpace,
): DataTexture {
  const tex = new DataTexture(bytes, size, size);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.colorSpace = colorSpace;
  tex.needsUpdate = true;
  return tex;
}

function generatePbrSet(preset: MaterialPreset, refined: boolean): PbrTextureSet {
  const size = preset === "film" ? 256 : 512;
  const count = size * size;
  const height = new Float32Array(count);
  const albedoBytes = new Uint8Array(count * 4);
  const roughBytes = new Uint8Array(count * 4);

  const TAU = Math.PI * 2;

  if (preset === "openKnit") {
    // Breathable athletic engineered jacquard mesh:
    // Staggered diamond/oval micro-pores (dark sub-lining visible through pores)
    // + two-tone interlocking woven yarn bridges + monofilament fish-wire sheen.
    const cells = 3;
    for (let y = 0; y < size; y++) {
      const vn = y / size;
      const vy = vn * TAU;
      for (let x = 0; x < size; x++) {
        const un = x / size;
        const ux = un * TAU;

        // Two staggered hex/diamond pore lattices
        const gx1 = (un * cells) % 1;
        const gy1 = (vn * cells) % 1;
        const dx1 = (gx1 - 0.5) * 1.15;
        const dy1 = (gy1 - 0.5) * 1.48;
        const d1 = Math.hypot(dx1, dy1);

        const gx2 = (un * cells + 0.5) % 1;
        const gy2 = (vn * cells + 0.5) % 1;
        const dx2 = (gx2 - 0.5) * 1.15;
        const dy2 = (gy2 - 0.5) * 1.48;
        const d2 = Math.hypot(dx2, dy2);

        const dPore = Math.min(d1, d2);
        // Pore opening mask (0 inside dark hole, 1 on woven yarn bridge)
        const bridge = smoothstep(0.16, 0.34, dPore);
        const rim = smoothstep(0.24, 0.38, dPore) * (1 - smoothstep(0.38, 0.54, dPore));

        // Dual diagonal interlocking jacquard yarn strands
        const warp = 0.5 + 0.5 * Math.cos(cells * (ux + vy) + 0.45 * Math.sin(cells * (ux - vy)));
        const weft = 0.5 + 0.5 * Math.cos(cells * (ux - vy) - 0.45 * Math.sin(cells * (ux + vy)));
        const fiberTwist = 0.5 + 0.5 * Math.cos(24 * ux + 18 * vy) * Math.cos(12 * ux - 22 * vy);
        const yarnCrest = Math.max(warp, weft * 0.92);
        const monoFilament = smoothstep(0.70, 0.98, warp) * bridge;

        const h = clamp01(0.05 + bridge * (0.48 + 0.34 * yarnCrest + 0.10 * fiberTwist) + rim * 0.14);
        // Dark sub-lining peeks through breathable pores; dual-tone woven yarn contrast on top
        const twoToneYarn = 0.85 + 0.15 * warp - 0.06 * (1 - weft);
        const alb = clamp01(0.32 + bridge * (0.58 * twoToneYarn + 0.08 * fiberTwist + 0.05 * rim));
        // Matte yarn (~0.92) vs subtle monofilament fish-wire sheen (~0.66) vs deep matte pore (0.99)
        const rough = clamp01(0.98 - bridge * (0.10 + 0.20 * monoFilament + 0.06 * yarnCrest));

        const p = y * size + x;
        height[p] = h;
        const idx = p * 4;
        const aVal = Math.round(alb * 255);
        const rVal = Math.round(rough * 255);
        albedoBytes[idx] = albedoBytes[idx + 1] = albedoBytes[idx + 2] = aVal;
        albedoBytes[idx + 3] = 255;
        roughBytes[idx] = roughBytes[idx + 1] = roughBytes[idx + 2] = rVal;
        roughBytes[idx + 3] = 255;
      }
    }
    const normalBytes = buildNormalFromHeight(height, size, 3.6);
    return {
      albedo: makeTexture(albedoBytes, size, SRGBColorSpace),
      normalMap: makeTexture(normalBytes, size, NoColorSpace),
      roughnessMap: makeTexture(roughBytes, size, NoColorSpace),
    };
  }

  if (preset === "fineKnit") {
    // Midfoot diagonal micro-ribbed engineered mesh with subtle dual-yarn contrast
    const cells = 4;
    for (let y = 0; y < size; y++) {
      const vn = y / size;
      const vy = vn * TAU;
      for (let x = 0; x < size; x++) {
        const un = x / size;
        const ux = un * TAU;

        const diagonal=refined ? 3 : cells*.65;
        const diagA = 0.5 + 0.5 * Math.cos(cells * ux + diagonal * vy);
        const diagB = 0.5 + 0.5 * Math.cos(cells * ux - diagonal * vy + 0.6 * Math.sin(cells * vy));
        const knitV = 0.5 + 0.5 * Math.cos(cells * 2 * ux + 1.15 * Math.cos(cells * vy));
        const microPore = smoothstep(0.06, 0.24, Math.max(diagA, diagB));
        const strand = 0.5 + 0.5 * Math.cos(28 * ux - 16 * vy);

        const h = clamp01(0.18 + microPore * (0.44 + 0.24 * knitV + 0.10 * diagA + 0.06 * strand));
        const alb = clamp01(refined ? 0.40 + microPore * (0.37 + 0.09 * diagA + 0.10 * knitV + 0.05 * strand) : 0.56 + microPore * (0.31 + 0.11 * diagA + 0.04 * strand));
        const rough = clamp01(0.96 - microPore * (0.12 + 0.14 * knitV));

        const p = y * size + x;
        height[p] = h;
        const idx = p * 4;
        const aVal = Math.round(alb * 255);
        const rVal = Math.round(rough * 255);
        albedoBytes[idx] = albedoBytes[idx + 1] = albedoBytes[idx + 2] = aVal;
        albedoBytes[idx + 3] = 255;
        roughBytes[idx] = roughBytes[idx + 1] = roughBytes[idx + 2] = rVal;
        roughBytes[idx + 3] = 255;
      }
    }
    const normalBytes = buildNormalFromHeight(height, size, 2.9);
    return {
      albedo: makeTexture(albedoBytes, size, SRGBColorSpace),
      normalMap: makeTexture(normalBytes, size, NoColorSpace),
      roughnessMap: makeTexture(roughBytes, size, NoColorSpace),
    };
  }

  if (preset === "denseKnit") {
    // Heel dense diagonal twill / padded textile lining
    for (let y = 0; y < size; y++) {
      const vy = (y / size) * TAU;
      for (let x = 0; x < size; x++) {
        const ux = (x / size) * TAU;
        const twill = 0.5 + 0.5 * Math.cos(6 * ux + 4 * vy);
        const course = 0.5 + 0.5 * Math.cos(8 * vy + 0.4 * Math.cos(5 * ux));
        const fine = 0.5 + 0.5 * Math.cos(22 * ux - 14 * vy);

        const h = clamp01(0.28 + 0.34 * twill + 0.26 * course + 0.09 * fine);
        const alb = clamp01(0.74 + 0.16 * twill + 0.08 * course + 0.03 * fine);
        const rough = clamp01(0.98 - 0.14 * twill - 0.06 * course);

        const p = y * size + x;
        height[p] = h;
        const idx = p * 4;
        const aVal = Math.round(alb * 255);
        const rVal = Math.round(rough * 255);
        albedoBytes[idx] = albedoBytes[idx + 1] = albedoBytes[idx + 2] = aVal;
        albedoBytes[idx + 3] = 255;
        roughBytes[idx] = roughBytes[idx + 1] = roughBytes[idx + 2] = rVal;
        roughBytes[idx + 3] = 255;
      }
    }
    const normalBytes = buildNormalFromHeight(height, size, 2.5);
    return {
      albedo: makeTexture(albedoBytes, size, SRGBColorSpace),
      normalMap: makeTexture(normalBytes, size, NoColorSpace),
      roughnessMap: makeTexture(roughBytes, size, NoColorSpace),
    };
  }

  if (preset === "weave") {
    // Micro-pebble synthetic leather / ballistic 2x2 ripstop weave with satin specular contrast
    const cells = 4;
    for (let y = 0; y < size; y++) {
      const vy = (y / size) * TAU;
      for (let x = 0; x < size; x++) {
        const ux = (x / size) * TAU;
        const warp = 0.5 + 0.5 * Math.cos(cells * ux);
        const weft = 0.5 + 0.5 * Math.cos(cells * vy);
        const over = smoothstep(0.35, 0.65, 0.5 + 0.5 * Math.cos(2 * ux + 2 * vy));
        const basket = over * warp + (1 - over) * weft;
        const pebble = 0.5 + 0.5 * Math.sin(14 * ux + 0.7 * Math.cos(14 * vy)) * Math.cos(14 * vy - 0.5 * Math.sin(10 * ux));

        const h = clamp01(0.24 + 0.52 * basket + 0.18 * pebble);
        const alb = clamp01(0.80 + 0.16 * basket + 0.04 * pebble);
        // Satin specular variation between raised warp crests and recessed twill valleys
        const rough = clamp01(0.84 - 0.30 * basket - 0.06 * pebble);

        const p = y * size + x;
        height[p] = h;
        const idx = p * 4;
        const aVal = Math.round(alb * 255);
        const rVal = Math.round(rough * 255);
        albedoBytes[idx] = albedoBytes[idx + 1] = albedoBytes[idx + 2] = aVal;
        albedoBytes[idx + 3] = 255;
        roughBytes[idx] = roughBytes[idx + 1] = roughBytes[idx + 2] = rVal;
        roughBytes[idx + 3] = 255;
      }
    }
    const normalBytes = buildNormalFromHeight(height, size, 2.4);
    return {
      albedo: makeTexture(albedoBytes, size, SRGBColorSpace),
      normalMap: makeTexture(normalBytes, size, NoColorSpace),
      roughnessMap: makeTexture(roughBytes, size, NoColorSpace),
    };
  }

  if (preset === "foam") {
    // Supercritical Nitrogen / Molded ETPU cellular micro-bead grain
    const grid = 6;
    const ptsX = new Float32Array(grid * grid);
    const ptsY = new Float32Array(grid * grid);
    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        const idx = gy * grid + gx;
        ptsX[idx] = gx + 0.18 + 0.64 * hash2(gx, gy, 1.3);
        ptsY[idx] = gy + 0.18 + 0.64 * hash2(gx, gy, 7.9);
      }
    }

    for (let y = 0; y < size; y++) {
      const py = (y / size) * grid;
      const cy = Math.floor(py);
      const vy = (y / size) * TAU;
      for (let x = 0; x < size; x++) {
        const px = (x / size) * grid;
        const cx = Math.floor(px);
        const ux = (x / size) * TAU;

        let d1 = 99;
        let d2 = 99;
        for (let oy = -1; oy <= 1; oy++) {
          const ny = ((cy + oy) % grid + grid) % grid;
          const wrapY = cy + oy - ny;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = ((cx + ox) % grid + grid) % grid;
            const wrapX = cx + ox - nx;
            const idx = ny * grid + nx;
            const dx = (ptsX[idx] + wrapX) - px;
            const dy = (ptsY[idx] + wrapY) - py;
            const d = Math.hypot(dx, dy);
            if (d < d1) {
              d2 = d1;
              d1 = d;
            } else if (d < d2) {
              d2 = d;
            }
          }
        }

        // Bead edge seam (0 along fused boundary, 1 on smooth molded bead dome)
        const seam = smoothstep(0.03, 0.22, d2 - d1);
        const dome = clamp01(1 - d1 * 0.75);
        // Fine supercritical nitrogen micro-stipple
        const microCell = 0.5 + 0.5 * Math.sin(24 * ux + Math.sin(18 * vy)) * Math.cos(22 * vy - Math.cos(16 * ux));

        const h = clamp01(0.32 + 0.42 * seam + 0.16 * dome + 0.08 * microCell);
        const alb = clamp01(refined ? 0.91 + 0.055 * seam + 0.035 * microCell : 0.90 + 0.07 * seam + 0.03 * microCell);
        const rough = clamp01(0.94 - 0.18 * seam - 0.06 * dome);

        const p = y * size + x;
        height[p] = h;
        const idx = p * 4;
        const aVal = Math.round(alb * 255);
        const rVal = Math.round(rough * 255);
        albedoBytes[idx] = albedoBytes[idx + 1] = albedoBytes[idx + 2] = aVal;
        albedoBytes[idx + 3] = 255;
        roughBytes[idx] = roughBytes[idx + 1] = roughBytes[idx + 2] = rVal;
        roughBytes[idx + 3] = 255;
      }
    }
    const normalBytes = buildNormalFromHeight(height, size, 1.85);
    return {
      albedo: makeTexture(albedoBytes, size, SRGBColorSpace),
      normalMap: makeTexture(normalBytes, size, NoColorSpace),
      roughnessMap: makeTexture(roughBytes, size, NoColorSpace),
    };
  }

  if (preset === "rubber") {
    // High-abrasion matte micro-stippled outsole rubber
    for (let y = 0; y < size; y++) {
      const vy = (y / size) * TAU;
      for (let x = 0; x < size; x++) {
        const ux = (x / size) * TAU;
        const gritA = 0.5 + 0.5 * Math.sin(19 * ux + 13 * vy) * Math.cos(17 * ux - 23 * vy);
        const gritB = 0.5 + 0.5 * Math.cos(31 * ux - 29 * vy);
        const sipe = 0.5 + 0.5 * Math.cos(4 * (ux - vy));

        const h = clamp01(0.35 + 0.25 * sipe + 0.24 * gritA + 0.14 * gritB);
        const alb = clamp01(0.84 + 0.10 * sipe + 0.06 * gritA);
        const rough = clamp01(0.96 - 0.10 * gritA);

        const p = y * size + x;
        height[p] = h;
        const idx = p * 4;
        const aVal = Math.round(alb * 255);
        const rVal = Math.round(rough * 255);
        albedoBytes[idx] = albedoBytes[idx + 1] = albedoBytes[idx + 2] = aVal;
        albedoBytes[idx + 3] = 255;
        roughBytes[idx] = roughBytes[idx + 1] = roughBytes[idx + 2] = rVal;
        roughBytes[idx + 3] = 255;
      }
    }
    const normalBytes = buildNormalFromHeight(height, size, 2.0);
    return {
      albedo: makeTexture(albedoBytes, size, SRGBColorSpace),
      normalMap: makeTexture(normalBytes, size, NoColorSpace),
      roughnessMap: makeTexture(roughBytes, size, NoColorSpace),
    };
  }

  // preset === "film" — Smooth satin-gloss TPU hot-melt film
  for (let y = 0; y < size; y++) {
    const vy = (y / size) * TAU;
    for (let x = 0; x < size; x++) {
      const ux = (x / size) * TAU;
      const sheen = 0.5 + 0.5 * Math.cos(6 * ux + 2 * vy);
      const micro = 0.5 + 0.5 * Math.sin(18 * ux - 12 * vy);

      const h = clamp01(0.48 + 0.06 * sheen + 0.03 * micro);
      const alb = clamp01(0.97 + 0.03 * sheen);
      const rough = clamp01(0.56 - 0.08 * sheen);

      const p = y * size + x;
      height[p] = h;
      const idx = p * 4;
      const aVal = Math.round(alb * 255);
      const rVal = Math.round(rough * 255);
      albedoBytes[idx] = albedoBytes[idx + 1] = albedoBytes[idx + 2] = aVal;
      albedoBytes[idx + 3] = 255;
      roughBytes[idx] = roughBytes[idx + 1] = roughBytes[idx + 2] = rVal;
      roughBytes[idx + 3] = 255;
    }
  }
  const normalBytes = buildNormalFromHeight(height, size, 0.45);
  return {
    albedo: makeTexture(albedoBytes, size, SRGBColorSpace),
    normalMap: makeTexture(normalBytes, size, NoColorSpace),
    roughnessMap: makeTexture(roughBytes, size, NoColorSpace),
  };
}

function cloneTexture(base: DataTexture): DataTexture {
  const clone = base.clone();
  clone.wrapS = RepeatWrapping;
  clone.wrapT = RepeatWrapping;
  clone.magFilter = LinearFilter;
  clone.minFilter = LinearMipmapLinearFilter;
  clone.generateMipmaps = true;
  clone.anisotropy = base.anisotropy;
  clone.colorSpace = base.colorSpace;
  return clone;
}

export function getPbrTextureSet(preset: MaterialPreset, refined=false): PbrTextureSet {
  const key=refined && (preset==="fineKnit"||preset==="foam") ? preset+"-studio" : preset;
  let cached = PBR_TEXTURE_CACHE.get(key);
  if (!cached) {
    cached = generatePbrSet(preset,refined);
    PBR_TEXTURE_CACHE.set(key, cached);
  }
  return {
    albedo: cloneTexture(cached.albedo),
    normalMap: cloneTexture(cached.normalMap),
    roughnessMap: cloneTexture(cached.roughnessMap),
  };
}

export function normalStrengthForMaterial(preset: MaterialPreset, knitRelief = 1, foldMaterials = true): number {
  const base =
    preset === "openKnit" ? 1.38
      : preset === "fineKnit" ? 1.08
      : preset === "denseKnit" ? 0.94
      : preset === "weave" ? 0.82
      : preset === "foam" ? 0.68
      : preset === "rubber" ? 0.82
      : 0.16;
  const reliefScale = preset === "openKnit" || preset === "fineKnit" || preset === "denseKnit" || preset === "weave"
    ? (0.45 + 0.85 * knitRelief) * (foldMaterials ? 1.15 : 1.0)
    : 1.0;
  return base * reliefScale;
}

const UPPER_VERTEX_HEADER = /* glsl */ `
varying vec3 vCmfShoePos;
varying vec3 vCmfWorldNormal;
`;

const UPPER_VERTEX_BODY = /* glsl */ `
vec4 cmfWPos = modelMatrix * vec4( transformed, 1.0 );
vCmfShoePos = cmfWPos.xyz;
vCmfWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );
`;

export const UPPER_FRAGMENT_HEADER = /* glsl */ `
varying vec3 vCmfShoePos;
varying vec3 vCmfWorldNormal;

uniform float uCmfEnabled;
uniform float uCmfPattern;
uniform vec3 uCmfShoeMin;
uniform vec3 uCmfShoeSize;
uniform vec3 uCmfSecondaryColor;
uniform vec3 uCmfAccentColor;
uniform vec3 uCmfReflectiveColor;
uniform float uCmfGradStrength;
uniform float uCmfRibStrength;
uniform float uCmfIsTongue;

float cmfRibArc( float u, float vUp, float uStart, float uEnd, float yA, float yB, float power, float halfWidth ) {
  float t = clamp( ( u - uStart ) / max( 0.001, uEnd - uStart ), 0.0, 1.0 );
  float curveY = mix( yA, yB, pow( t, power ) );
  float taper = sin( t * 3.14159265 );
  float w = halfWidth * ( 0.28 + 0.72 * pow( max( taper, 0.0 ), 0.55 ) );
  float inRange = smoothstep( uStart - 0.02, uStart + 0.025, u ) * ( 1.0 - smoothstep( uEnd - 0.025, uEnd + 0.02, u ) );
  float dist = abs( vUp - curveY );
  return ( 1.0 - smoothstep( w * 0.55, w + 0.009, dist ) ) * inRange;
}

float cmfRibEdgeSign( float u, float vUp, float uStart, float uEnd, float yA, float yB, float power ) {
  float t = clamp( ( u - uStart ) / max( 0.001, uEnd - uStart ), 0.0, 1.0 );
  float curveY = mix( yA, yB, pow( t, power ) );
  return vUp - curveY;
}

float cmfSegmentMask( vec2 p, vec2 a, vec2 b, float width ) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp( dot( pa, ba ) / max( 0.0001, dot( ba, ba ) ), 0.0, 1.0 );
  float d = length( pa - ba * h );
  float taper = 0.52 + 0.48 * sin( h * 3.14159265 );
  float hw = width * taper;
  return 1.0 - smoothstep( hw * 0.78, hw + 0.0028, d );
}
`;

export const UPPER_FRAGMENT_COLOR = /* glsl */ `
float cmfRibMask = 0.0;
float cmfMudguardMask = 0.0;
float cmfReflectiveMask = 0.0;
float cmfSealMask = 0.0;

if ( uCmfEnabled > 0.5 ) {
  vec3 cmfBaseSolid = diffuse;
  float cmfU = clamp( ( vCmfShoePos.x - uCmfShoeMin.x ) / max( 0.001, uCmfShoeSize.x ), 0.0, 1.0 );
  float cmfV = clamp( ( vCmfShoePos.y - uCmfShoeMin.y ) / max( 0.001, uCmfShoeSize.y ), 0.0, 1.0 );
  float cmfZ = ( vCmfShoePos.z - ( uCmfShoeMin.z + 0.5 * uCmfShoeSize.z ) ) / max( 0.001, 0.5 * uCmfShoeSize.z );
  float cmfSideAbs = clamp( abs( cmfZ ), 0.0, 1.0 );
  float cmfFlank = smoothstep( 0.16, 0.46, cmfSideAbs ) * ( 1.0 - uCmfIsTongue );

  // Natural curved midsole-to-upper junction profile (heel 0 -> toe 1)
  float cmfSoleSeam = 0.285 - 0.105 * smoothstep( 0.16, 0.78, cmfU ) + 0.072 * smoothstep( 0.82, 1.0, cmfU );
  float cmfVUp = clamp( ( cmfV - cmfSoleSeam ) / max( 0.22, 0.88 - cmfSoleSeam ), 0.0, 1.0 );

  float pat = floor( uCmfPattern + 0.5 );
  float gStr = clamp( uCmfGradStrength, 0.0, 1.0 );
  float rStr = clamp( uCmfRibStrength, 0.0, 1.0 );

  // Subtle knitted pore brightness retained for mesh regions (safe even for very dark base colors)
  float baseLum = dot( cmfBaseSolid, vec3( 0.299, 0.587, 0.114 ) );
  float diffLum = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
  float meshLuma = baseLum > 0.0008 ? clamp( diffLum / baseLum, 0.24, 1.08 ) : 1.0;
  vec3 meshLumaScale = vec3( meshLuma );
  vec3 cleanTint = diffuseColor.rgb;

  // Shared toe bumper + sole-seam protective mudguard curve
  float toeLift = 0.125 * smoothstep( 0.78, 0.96, cmfU );
  float mudLine = 0.105 + toeLift + 0.03 * smoothstep( 0.25, 0.04, cmfU );
  float baseMud = ( 1.0 - smoothstep( mudLine - 0.016, mudLine + 0.014, cmfVUp ) ) * ( 1.0 - uCmfIsTongue );
  float mudLip = smoothstep( mudLine - 0.022, mudLine - 0.002, cmfVUp ) * ( 1.0 - smoothstep( mudLine - 0.002, mudLine + 0.016, cmfVUp ) );

  if ( pat < 0.5 ) {
    // 0: VEIN-FLOW (ANTAFOLD H2/infinity style: sweeping aerodynamic TPU ribs + two-tone heel gradient)
    float flowCoord = ( 1.0 - cmfU ) * 0.76 + ( 1.0 - cmfVUp ) * 0.24 - 0.08 * sin( cmfU * 4.2 );
    float grad = smoothstep( 0.34, 0.88, flowCoord ) * gStr * ( 0.45 + 0.55 * cmfFlank );
    cleanTint = mix( cleanTint, uCmfSecondaryColor * meshLumaScale, grad * 0.72 );

    // 3 graceful tapered aerodynamic TPU structural ribs sweeping from eyestay back toward heel/midfoot
    float r1 = cmfRibArc( cmfU, cmfVUp, 0.12, 0.67, 0.29, 0.68, 1.15, 0.018 );
    float r2 = cmfRibArc( cmfU, cmfVUp, 0.18, 0.75, 0.17, 0.52, 1.10, 0.016 );
    float r3 = cmfRibArc( cmfU, cmfVUp, 0.24, 0.82, 0.09, 0.34, 1.05, 0.014 );
    // Secondary heel-lock swooping counter rib
    float rHeel = cmfRibArc( cmfU, cmfVUp, 0.06, 0.36, 0.62, 0.22, 0.88, 0.015 );

    float ribs = clamp( max( max( r1, r2 ), max( r3, rHeel ) ), 0.0, 1.0 ) * cmfFlank * rStr;
    float bevelSign = cmfRibEdgeSign( cmfU, cmfVUp, 0.12, 0.67, 0.29, 0.68, 1.15 );
    float bevelLift = clamp( bevelSign * 26.0, -1.0, 1.0 ) * ribs;

    // Hairline 3M reflective speed strip tracing cleanly above upper rib
    float refl = cmfRibArc( cmfU, cmfVUp, 0.16, 0.62, 0.335, 0.715, 1.15, 0.0055 ) * cmfFlank * ( 0.55 + 0.45 * rStr );

    // Subtle tonal matte-leather mudguard + toe bumper
    cmfMudguardMask = baseMud * ( 0.45 + 0.40 * rStr );
    vec3 mudColor = mix( cmfBaseSolid * 0.92, uCmfSecondaryColor, 0.28 );
    cleanTint = mix( cleanTint, mudColor * ( 0.86 + 0.14 * meshLumaScale ), cmfMudguardMask );
    cleanTint += vec3( 0.05 ) * mudLip * cmfMudguardMask;

    // Heat-welded TPU ribs seal the mesh pores & catch bevel highlight
    cmfRibMask = ribs;
    vec3 ribColor = mix( uCmfAccentColor, mix( uCmfSecondaryColor, uCmfAccentColor, 0.75 ), 0.5 );
    ribColor = ribColor * ( 1.0 + bevelLift * 0.14 );
    cleanTint = mix( cleanTint, ribColor, cmfRibMask * 0.92 );

    cmfReflectiveMask = refl;
    cleanTint = mix( cleanTint, uCmfReflectiveColor, cmfReflectiveMask * 0.92 );
  } else if ( pat < 1.5 ) {
    // 1: WAVE-GRAD (ANTAFOLD H2/Sigma-Bridge style: sweeping S-wave royal gradient + diagonal knit dark-pattern)
    float waveY = 0.64 - 0.54 * smoothstep( 0.10, 0.78, cmfU ) + 0.065 * sin( ( cmfU - 0.20 ) * 6.8 );
    float belowWave = ( 1.0 - smoothstep( waveY - 0.12, waveY + 0.08, cmfVUp ) ) * ( 0.35 + 0.65 * cmfFlank );
    float heelDepth = smoothstep( 0.74, 0.12, cmfU );
    float waveGrad = clamp( belowWave * ( 0.42 + 0.58 * heelDepth ), 0.0, 1.0 ) * gStr;

    // Restrained diagonal engineered-knit micro-stripes (dark pattern) following wave flow
    float stripePhase = ( cmfU * 26.0 + cmfVUp * 15.0 + 0.7 * sin( cmfU * 7.0 ) ) * 3.14159265;
    float darkPattern = ( 0.5 + 0.5 * sin( stripePhase ) ) * belowWave * cmfFlank * ( 0.06 + 0.08 * rStr );

    vec3 waveHue = mix( uCmfSecondaryColor, uCmfAccentColor, smoothstep( 0.18, 0.72, cmfVUp / max( 0.2, waveY ) ) );
    cleanTint = mix( cleanTint, waveHue * meshLumaScale, waveGrad * 0.86 );
    cleanTint *= ( 1.0 - darkPattern );

    // Crisp satin TPU contour band along wave crest
    float waveBand = ( 1.0 - smoothstep( 0.008, 0.026, abs( cmfVUp - waveY ) ) )
      * smoothstep( 0.08, 0.18, cmfU ) * ( 1.0 - smoothstep( 0.68, 0.80, cmfU ) ) * cmfFlank * rStr;
    float waveRefl = ( 1.0 - smoothstep( 0.002, 0.008, abs( cmfVUp - ( waveY + 0.022 ) ) ) )
      * smoothstep( 0.12, 0.22, cmfU ) * ( 1.0 - smoothstep( 0.62, 0.74, cmfU ) ) * cmfFlank * ( 0.5 + 0.5 * rStr );

    // Clean protective toe-cap mudguard
    float toeGuard = smoothstep( 0.80, 0.90, cmfU ) * ( 1.0 - smoothstep( 0.18, 0.28, cmfVUp ) ) * ( 1.0 - uCmfIsTongue );
    cmfMudguardMask = clamp( max( baseMud * 0.55, toeGuard * 0.85 ), 0.0, 1.0 ) * ( 0.5 + 0.5 * rStr );
    cleanTint = mix( cleanTint, mix( cmfBaseSolid * 0.94, uCmfSecondaryColor, 0.18 ), cmfMudguardMask * 0.75 );

    cmfRibMask = waveBand;
    cleanTint = mix( cleanTint, uCmfAccentColor * ( 1.04 - 0.08 * smoothstep( waveY - 0.015, waveY + 0.015, cmfVUp ) ), cmfRibMask * 0.92 );

    cmfReflectiveMask = waveRefl;
    cleanTint = mix( cleanTint, uCmfReflectiveColor, cmfReflectiveMask * 0.90 );
  } else if ( pat < 2.5 ) {
    // 2: SADDLE-TRIM (White + mint-jade tailored synthetic leather saddle & curved mudguard trim)
    float saddleLine = 0.12 + 0.56 * smoothstep( 0.56, 0.18, cmfU ) + 0.04 * sin( cmfU * 9.0 );
    float saddleZone = ( 1.0 - smoothstep( saddleLine - 0.016, saddleLine + 0.016, cmfVUp ) )
      * smoothstep( 0.04, 0.14, cmfU ) * ( 1.0 - smoothstep( 0.50, 0.64, cmfU ) ) * cmfFlank;
    float heelSaddle = smoothstep( 0.28, 0.14, cmfU ) * ( 1.0 - smoothstep( 0.68, 0.78, cmfVUp ) ) * cmfFlank;
    float mudTrim = baseMud * ( 0.75 + 0.25 * smoothstep( 0.52, 0.88, cmfU ) );

    float combinedTrim = clamp( max( mudTrim, max( saddleZone, heelSaddle * 0.78 ) ), 0.0, 1.0 ) * ( 0.45 + 0.55 * rStr );
    // Stitched recessed weld groove just inside saddle edge
    float edgeGroove = ( 1.0 - smoothstep( 0.004, 0.016, abs( cmfVUp - saddleLine ) ) )
      * smoothstep( 0.14, 0.24, cmfU ) * ( 1.0 - smoothstep( 0.48, 0.58, cmfU ) ) * cmfFlank * rStr;

    // Subtle tonal shading inside upper vamp mesh
    float vampGrad = smoothstep( 0.40, 0.06, cmfU ) * gStr * 0.35;
    cleanTint = mix( cleanTint, uCmfSecondaryColor * meshLumaScale, vampGrad );

    // Tailored satin synthetic leather mudguard & saddle
    cmfMudguardMask = combinedTrim;
    vec3 saddleColor = mix( uCmfAccentColor, uCmfSecondaryColor, smoothstep( 0.55, 0.15, cmfU ) * 0.45 );
    cleanTint = mix( cleanTint, saddleColor * ( 0.90 + 0.10 * meshLumaScale ), cmfMudguardMask * 0.94 );
    cleanTint *= ( 1.0 - 0.14 * edgeGroove );

    // Crisp reflective micro-line bordering the upper saddle edge
    float reflEdge = ( 1.0 - smoothstep( 0.002, 0.008, abs( cmfVUp - ( saddleLine + 0.018 ) ) ) )
      * smoothstep( 0.16, 0.26, cmfU ) * ( 1.0 - smoothstep( 0.48, 0.58, cmfU ) ) * cmfFlank * ( 0.6 + 0.4 * rStr );
    cmfReflectiveMask = reflEdge;
    cleanTint = mix( cleanTint, uCmfReflectiveColor, cmfReflectiveMask * 0.92 );
  } else if ( pat < 3.5 ) {
    // 3: CAGE-SPEED (C10 Ultra style: crisp diagonal TPU eyestay cage ribs + sleek tapered speed wing)
    vec2 p = vec2( cmfU, cmfVUp );
    // Subtle dark heel gradient for aggressive athletic contrast
    float cageGrad = smoothstep( 0.56, 0.08, cmfU ) * gStr * 0.38;
    cleanTint = mix( cleanTint, uCmfSecondaryColor * meshLumaScale, cageGrad );

    // 5 crisp structural diagonal TPU cage ribs radiating from lace eyelets down to midfoot sole
    float c1 = cmfSegmentMask( p, vec2( 0.37, 0.78 ), vec2( 0.22, 0.11 ), 0.0095 );
    float c2 = cmfSegmentMask( p, vec2( 0.45, 0.76 ), vec2( 0.33, 0.11 ), 0.0100 );
    float c3 = cmfSegmentMask( p, vec2( 0.53, 0.73 ), vec2( 0.45, 0.11 ), 0.0095 );
    float c4 = cmfSegmentMask( p, vec2( 0.61, 0.68 ), vec2( 0.57, 0.12 ), 0.0090 );
    float c5 = cmfSegmentMask( p, vec2( 0.33, 0.70 ), vec2( 0.52, 0.24 ), 0.0080 );
    float cage = clamp( max( max( c1, c2 ), max( max( c3, c4 ), c5 ) ), 0.0, 1.0 ) * cmfFlank * rStr;

    // Sleek, crisp-edged aerodynamic speed-wing stripe (C10 Ultra neon-volt wing) + slim toe bumper
    float wingT = clamp( ( cmfU - 0.30 ) / 0.52, 0.0, 1.0 );
    float wingCenter = 0.27 + 0.11 * sin( wingT * 3.14159265 ) - 0.15 * pow( wingT, 1.65 );
    float wingHalfH = ( 0.008 + 0.036 * pow( sin( wingT * 3.14159265 ), 0.72 ) ) * ( 1.0 - 0.35 * smoothstep( 0.65, 1.0, wingT ) );
    float wingInX = smoothstep( 0.29, 0.325, cmfU ) * ( 1.0 - smoothstep( 0.80, 0.84, cmfU ) );
    float wingBody = ( 1.0 - smoothstep( wingHalfH * 0.72, wingHalfH + 0.004, abs( cmfVUp - wingCenter ) ) )
      * wingInX * cmfFlank;
    float wingTail = cmfSegmentMask( p, vec2( 0.27, 0.275 ), vec2( 0.48, 0.335 ), 0.009 ) * cmfFlank;
    float toeWrap = smoothstep( 0.87, 0.905, cmfU ) * ( 1.0 - smoothstep( 0.11, 0.145, cmfVUp ) ) * ( 1.0 - uCmfIsTongue );
    float speedWing = clamp( max( max( wingBody, wingTail ), toeWrap ), 0.0, 1.0 ) * ( 0.55 + 0.45 * rStr );

    // Dark matte mudguard base
    cmfMudguardMask = baseMud * ( 0.55 + 0.40 * rStr );
    cleanTint = mix( cleanTint, uCmfSecondaryColor * 0.90, cmfMudguardMask * 0.82 );

    // Structural cage ribs (crisp dark satin-gloss TPU)
    cleanTint = mix( cleanTint, uCmfSecondaryColor, cage * 0.92 );

    // Sleek speed wing overlay on top of cage (crisp accent tint with subtle upper bevel)
    float wingBevel = smoothstep( wingCenter - 0.01, wingCenter + wingHalfH, cmfVUp );
    cleanTint = mix( cleanTint, uCmfAccentColor * ( 0.96 + 0.08 * wingBevel ), speedWing * 0.95 );
    cmfRibMask = clamp( max( cage, speedWing ), 0.0, 1.0 );

    // Crisp reflective speed dash at heel counter
    float heelRefl = cmfSegmentMask( p, vec2( 0.08, 0.38 ), vec2( 0.20, 0.50 ), 0.0055 ) * cmfFlank;
    cmfReflectiveMask = heelRefl;
    cleanTint = mix( cleanTint, uCmfReflectiveColor, cmfReflectiveMask * 0.92 );
  } else {
#ifdef SUPER_A_JACQUARD
    // The side-view knit on pp.25,28,30 changes density rather than
    // carrying a printed side stripe.  Filter the courses below pixel size.
    // A denser knitted perimeter surrounds the oval ventilation pad on p.30.
    // Reuse the existing yarn sample, filtering it without an extra sampler.
    vec2 ventPos = vec2((cmfU-.785)*9.3,(cmfZ+.005)*1.49);
    float vent=1.-smoothstep(.46,1.14,dot(ventPos,ventPos));
    float support=smoothstep(.64,.695,cmfU)*(1.-vent);
    #if defined(USE_COLOR_ALPHA) || defined(USE_COLOR)
      cleanTint=mix(cleanTint,cmfBaseSolid*vColor.rgb, .67*support);
      meshLumaScale=mix(meshLumaScale,vColor.rgb, .67*support);
    #endif
    float panelHeight = vCmfShoePos.y * 1000.0;
    float seam = 36.0 + 10.5 * (1.0 - smoothstep(0.38,0.68,cmfU))
                      + 11.0 * smoothstep(0.83,1.0,cmfU);
    float rise = panelHeight - seam;
    float depth = (1.0 - smoothstep(1.4,42.0,rise)) * cmfFlank;
    float c = (rise + 23.0*cmfU) * .55;
    #ifdef SUPER_A_BAKE
      float fw = 1.;
    #else
      float fw = fwidth(c);
    #endif
    float course = cos(6.2831853 * c);
    float yarn = course * (1.0-smoothstep(.21,.65,fw));
    float laceLine = 29.0 + 17.0*(1.0-smoothstep(.30,.58,cmfU));
    float ribs = cmfFlank * (.68+.32*smoothstep(0.09,0.26,cmfU)) * (1.0-smoothstep(.89,1.,cmfU));
    float binding = (1.0 - smoothstep(1.0,9.0,abs(rise-laceLine))) * ribs;
    cleanTint = mix(cleanTint,uCmfSecondaryColor*meshLumaScale, depth*gStr*.98);
    cleanTint = mix(cleanTint,uCmfAccentColor*meshLumaScale, (binding*.53+.10*(1.-depth))*rStr);
    float stay = smoothstep(29.,42.,rise)*cmfFlank * (1.-smoothstep(.47,.69,cmfU));
    // The heel binding and collar use a denser gauged knit. Let the film
    // remain independently tintable above these rows.
    float toeWall= smoothstep(.78, .96,cmfU)*(1.-smoothstep(15.,26.,rise));
    float dryBand=(1.-smoothstep(6.5,9.,rise))*cmfFlank*(1.-smoothstep(.17,.30,cmfU));
    cleanTint=mix(cleanTint,uCmfAccentColor*meshLumaScale,stay*.24*rStr+toeWall*.36*rStr);
    cleanTint=mix(cleanTint,uCmfSecondaryColor*.69,dryBand*.66*gStr);
    cleanTint *= 1.0 + yarn * (.078 + .32*ribs) * rStr;
    cleanTint = mix(cleanTint,uCmfSecondaryColor*meshLumaScale,vent*.23*gStr);
    cmfSealMask = support*.63;
    cmfMudguardMask=cmfFlank*(1.-smoothstep(5.,9.,rise))*.24;
    cmfRibMask=ribs*max(0.,yarn)*.14*rStr;
#else
    // 4: MINIMAL-KNIT (Super A commuter stealth: refined tonal knit zoning + matte film + hairline reflective bar)
    float zoneBlend = smoothstep( 0.62, 0.34, cmfU ) * gStr * 0.55;
    // Restrained tonal architectural micro-chevron dark pattern
    float chev = 0.5 + 0.5 * sin( ( cmfU * 34.0 + abs( cmfVUp - 0.42 ) * 22.0 ) * 3.14159265 );
    float tonalPattern = ( chev - 0.5 ) * 0.075 * smoothstep( 0.14, 0.70, cmfU ) * cmfFlank * ( 0.4 + 0.6 * rStr );

    cleanTint = mix( cleanTint, uCmfSecondaryColor * meshLumaScale, zoneBlend );
    cleanTint *= ( 1.0 + tonalPattern );

    // Clean tonal semi-matte toe & mudguard film
    cmfMudguardMask = baseMud * ( 0.5 + 0.45 * rStr );
    vec3 stealthMud = mix( cmfBaseSolid * 0.86, uCmfAccentColor, 0.32 );
    cleanTint = mix( cleanTint, stealthMud * ( 0.88 + 0.12 * meshLumaScale ), cmfMudguardMask * 0.86 );
    cleanTint += vec3( 0.035 ) * mudLip * cmfMudguardMask;

    // One refined subtle structural contour weld near heel lock
    float heelWeld = cmfRibArc( cmfU, cmfVUp, 0.08, 0.34, 0.22, 0.58, 1.05, 0.011 ) * cmfFlank * rStr;
    cmfRibMask = heelWeld * 0.72;
    cleanTint = mix( cleanTint, mix( uCmfSecondaryColor, uCmfAccentColor, 0.55 ), cmfRibMask * 0.78 );

    // Razor-thin 3M reflective accent bar at heel collar
    float heelBar = cmfSegmentMask( vec2( cmfU, cmfVUp ), vec2( 0.07, 0.46 ), vec2( 0.21, 0.54 ), 0.0055 ) * cmfFlank;
    cmfReflectiveMask = heelBar * ( 0.65 + 0.35 * rStr );
    cleanTint = mix( cleanTint, uCmfReflectiveColor, cmfReflectiveMask * 0.90 );
#endif
  }

  cmfSealMask = clamp( max( max( max(cmfSealMask,cmfRibMask), cmfMudguardMask * 0.85 ), cmfReflectiveMask ), 0.0, 1.0 );
  diffuseColor.rgb = cleanTint;
}
`;

const UPPER_FRAGMENT_ROUGHNESS = /* glsl */ `
if ( uCmfEnabled > 0.5 ) {
  // Material contrast: matte breathable mesh vs matte-satin leather mudguard vs glossy TPU ribs vs metallic 3M reflective
  roughnessFactor = mix( roughnessFactor, 0.40, cmfMudguardMask );
  roughnessFactor = mix( roughnessFactor, 0.22, cmfRibMask );
  roughnessFactor = mix( roughnessFactor, 0.14, cmfReflectiveMask );
}
`;

const UPPER_FRAGMENT_METALNESS = /* glsl */ `
if ( uCmfEnabled > 0.5 ) {
  metalnessFactor = mix( metalnessFactor, 0.06, cmfRibMask );
  metalnessFactor = mix( metalnessFactor, 0.84, cmfReflectiveMask );
}
`;

const UPPER_FRAGMENT_NORMAL = /* glsl */ `
if ( uCmfEnabled > 0.5 && cmfSealMask > 0.01 ) {
  // Smooth out woven mesh micro-normals underneath heat-welded TPU ribs, leather mudguard & reflective tape
  normal = normalize( mix( normal, nonPerturbedNormal, cmfSealMask * 0.76 ) );
}
`;

const UPPER_FRAGMENT_EMISSIVE = /* glsl */ `
if ( uCmfEnabled > 0.5 && cmfReflectiveMask > 0.01 ) {
  // Subtle 3M retro-reflective gleam facing viewer
  float cmfRetro = pow( max( dot( normal, normalize( vViewPosition ) ), 0.0 ), 2.6 );
  totalEmissiveRadiance += uCmfReflectiveColor * cmfReflectiveMask * ( 0.08 + 0.36 * cmfRetro );
}
`;

const MIDSOLE_FRAGMENT_HEADER = /* glsl */ `
varying vec3 vCmfShoePos;
varying vec3 vCmfWorldNormal;

uniform float uCmfEnabled;
uniform vec3 uCmfShoeMin;
uniform vec3 uCmfShoeSize;
uniform vec3 uCmfMidsoleGradColor;
uniform float uCmfMidsoleGradStrength;
uniform float uCmfMidsoleRole;
`;

const MIDSOLE_FRAGMENT_COLOR = /* glsl */ `
if ( uCmfEnabled > 0.5 ) {
  float cmfU = clamp( ( vCmfShoePos.x - uCmfShoeMin.x ) / max( 0.001, uCmfShoeSize.x ), 0.0, 1.0 );
  float cmfV = clamp( ( vCmfShoePos.y - uCmfShoeMin.y ) / max( 0.001, uCmfShoeSize.y ), 0.0, 1.0 );

  // Smooth heel-to-midfoot two-tone midsole gradient on shell/folds/heel
  if ( uCmfMidsoleRole < 1.5 && uCmfMidsoleGradStrength > 0.01 ) {
    float heelSpan = uCmfMidsoleRole > 0.5
      ? smoothstep( 0.66, 0.10, cmfU )
      : smoothstep( 0.48, 0.04, cmfU ) * 0.78;
    float gradMix = heelSpan * clamp( uCmfMidsoleGradStrength, 0.0, 1.0 );
    float baseLum = dot( diffuse, vec3( 0.299, 0.587, 0.114 ) );
    float diffLum = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
    float foamLuma = baseLum > 0.0008 ? clamp( diffLum / baseLum, 0.72, 1.08 ) : 1.0;
    diffuseColor.rgb = mix( diffuseColor.rgb, uCmfMidsoleGradColor * foamLuma, gradMix );
  }

  // Sculptural origami facet depth & cavity AO (deepens downward crevices, lifts facet ridges)
  float ny = clamp( vCmfWorldNormal.y, -1.0, 1.0 );
  float foldCavity = mix( 0.86, 1.04, smoothstep( -0.68, 0.72, ny ) );
  float groundBounce = mix( 0.94, 1.02, smoothstep( 0.02, 0.24, cmfV ) );
  diffuseColor.rgb *= foldCavity * groundBounce;
}
`;

export function applyShoeCmfShader(
  material: MeshPhysicalMaterial,
  bounds: ShoeBoundsMetrics,
  isTongue = false,
  jacquard = false,
): UpperShaderUniforms {
  const uniforms: UpperShaderUniforms = {
    uCmfEnabled: { value: 1.0 },
    uCmfPattern: { value: 0 },
    uCmfShoeMin: { value: bounds.min.clone() },
    uCmfShoeSize: { value: bounds.size.clone() },
    uCmfSecondaryColor: { value: new Color("#48818c") },
    uCmfAccentColor: { value: new Color("#2f7480") },
    uCmfReflectiveColor: { value: new Color("#dff3f6") },
    uCmfGradStrength: { value: 0.62 },
    uCmfRibStrength: { value: 0.76 },
    uCmfIsTongue: { value: isTongue ? 1.0 : 0.0 },
  };

  if(jacquard)material.defines={...material.defines,SUPER_A_JACQUARD:1};
  material.customProgramCacheKey = () => jacquard?"super-a-jacquard-07":"super-a-upper-cmf-v1";
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${UPPER_VERTEX_HEADER}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${UPPER_VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${UPPER_FRAGMENT_HEADER}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${UPPER_FRAGMENT_COLOR}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${UPPER_FRAGMENT_ROUGHNESS}`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\n${UPPER_FRAGMENT_METALNESS}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${UPPER_FRAGMENT_NORMAL}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${UPPER_FRAGMENT_EMISSIVE}`);
  };

  return uniforms;
}

export function applyMidsoleCmfShader(
  material: MeshPhysicalMaterial,
  bounds: ShoeBoundsMetrics,
  region: string,
): MidsoleShaderUniforms {
  const role =
    region === "midsole.folds" || region === "midsole.heel" ? 1.0
      : region === "midsole.bridge" ? 2.0
      : region === "midsole.window" ? 3.0
      : 0.0;

  const uniforms: MidsoleShaderUniforms = {
    uCmfEnabled: { value: 1.0 },
    uCmfShoeMin: { value: bounds.min.clone() },
    uCmfShoeSize: { value: bounds.size.clone() },
    uCmfMidsoleGradColor: { value: new Color("#5e92ad") },
    uCmfMidsoleGradStrength: { value: 0.44 },
    uCmfMidsoleRole: { value: role },
  };

  material.customProgramCacheKey = () => "super-a-midsole-cmf-v1";
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${UPPER_VERTEX_HEADER}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${UPPER_VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${MIDSOLE_FRAGMENT_HEADER}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${MIDSOLE_FRAGMENT_COLOR}`);
  };

  return uniforms;
}

export function syncUpperShaderUniforms(
  uniforms: UpperShaderUniforms,
  recipe: CmfPatternRecipe,
  enabled: boolean,
): void {
  uniforms.uCmfEnabled.value = enabled ? 1.0 : 0.0;
  uniforms.uCmfPattern.value = PATTERN_INDEX[recipe.pattern] ?? 0;
  uniforms.uCmfSecondaryColor.value.set(recipe.secondaryColor);
  uniforms.uCmfAccentColor.value.set(recipe.accentColor);
  uniforms.uCmfReflectiveColor.value.set(recipe.reflectiveColor);
  uniforms.uCmfGradStrength.value = recipe.gradientStrength;
  uniforms.uCmfRibStrength.value = recipe.ribStrength;
}

export function syncMidsoleShaderUniforms(
  uniforms: MidsoleShaderUniforms,
  recipe: CmfPatternRecipe,
  enabled: boolean,
): void {
  uniforms.uCmfEnabled.value = enabled ? 1.0 : 0.0;
  uniforms.uCmfMidsoleGradColor.value.set(recipe.midsoleGradientColor);
  uniforms.uCmfMidsoleGradStrength.value = recipe.midsoleGradientStrength;
}
