import * as THREE from 'three';
import { createRng, getPathCenterX, getWaterSurfaceY } from './math';
import realWhaleSkinUrl from '../assets/images/real_whale_skin.webp';
import realKoiSkinUrl from '../assets/images/real_koi_skin.webp';

export interface CosmicSeaController {
  group: THREE.Group;
  update: (
    cameraZ: number,
    cosmosFactor: number,
    elapsed: number
  ) => void;
  dispose: () => void;
}

const CORRIDOR_SPAN = 48;
const CORRIDOR_NEAR_Z = 13;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

interface SplashEffect {
  ringMesh: THREE.Mesh;
  ringMat: THREE.ShaderMaterial;
  sprayPoints: THREE.Points;
  sprayMat: THREE.ShaderMaterial;
  active: boolean;
  startTime: number;
}

interface HumpbackWhaleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  midBodyPivot: THREE.Group;
  pedunclePivot: THREE.Group;
  flukePivot: THREE.Group;
  leftFlipperPivot: THREE.Group;
  rightFlipperPivot: THREE.Group;
  materials: THREE.ShaderMaterial[];
  glowPoolMesh: THREE.Mesh;
  glowPoolMat: THREE.ShaderMaterial;
  runoffPoints: THREE.Points;
  runoffMat: THREE.ShaderMaterial;
  baseDz: number;
  baseCenterX: number;
  radiusX: number;
  radiusZ: number;
  orbitSpeed: number;
  swimSpeedZ: number;
  phase: number;
  scale: number;
  canBreach: boolean;
  breachPeriod: number;
  breachOffset: number;
  breachDuration: number;
  breachHeight: number;
  rollDir: number;
  lastInBreach: boolean;
}

interface BiolumFishRig {
  root: THREE.Group;
  midBody: THREE.Group;
  tailGroup: THREE.Group;
  leftFin: THREE.Mesh;
  rightFin: THREE.Mesh;
  materials: THREE.ShaderMaterial[];
  baseDz: number;
  schoolCenterX: number;
  radiusX: number;
  radiusZ: number;
  swimSpeed: number;
  driftSpeedZ: number;
  phase: number;
  depthY: number;
  isFlyingFish: boolean;
  leapPeriod: number;
  leapOffset: number;
  leapDuration: number;
  leapHeight: number;
}

interface JellyfishRig {
  root: THREE.Group;
  bellMesh: THREE.Mesh;
  tentacles: THREE.Mesh[];
  material: THREE.ShaderMaterial;
  baseDz: number;
  baseX: number;
  radiusX: number;
  radiusZ: number;
  driftSpeed: number;
  phase: number;
  depthY: number;
}

/**
 * Seamless anatomical Humpback Whale PBR skin + Life of Pi bioluminescent plankton texture
 * mapped along u = rostrum(0) -> tail(1), v = ventral belly(0) -> dorsal spine(0.5) -> ventral belly(1).
 * Prevents any dark corner artifacts and renders authentic Humpback ventral throat pleats, mottled cetacean hide,
 * barnacle speckles, and glowing cyan-turquoise bioluminescent plankton veins!
 */
function createRealisticWhaleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rng = createRng(7741);

  // 1. Realistic countershaded cetacean hide: deep charcoal slate-navy dorsal back (v = 0.5) -> pearlescent white & turquoise ventral belly (v = 0 / 1)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#d8f8fc');
  bg.addColorStop(0.14, '#88d8e8');
  bg.addColorStop(0.26, '#234a68');
  bg.addColorStop(0.38, '#0e2236');
  bg.addColorStop(0.50, '#07121e');
  bg.addColorStop(0.62, '#0e2236');
  bg.addColorStop(0.74, '#234a68');
  bg.addColorStop(0.86, '#88d8e8');
  bg.addColorStop(1.0, '#d8f8fc');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 2. Organic mottled whale hide & natural white ventral/flank pigmentation patches
  for (let i = 0; i < 210; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const distFromDorsal = Math.abs(py - h * 0.5) / (h * 0.5);
    const rx = 12 + rng() * 44;
    const ry = 7 + rng() * 22;
    const g = ctx.createRadialGradient(px, py, 1, px, py, rx);
    if (distFromDorsal > 0.58 && rng() < 0.65) {
      g.addColorStop(0, 'rgba(215, 248, 255, 0.34)');
      g.addColorStop(1, 'rgba(215, 248, 255, 0)');
    } else if (rng() < 0.52) {
      g.addColorStop(0, 'rgba(34, 96, 128, 0.24)');
      g.addColorStop(1, 'rgba(34, 96, 128, 0)');
    } else {
      g.addColorStop(0, 'rgba(6, 16, 28, 0.36)');
      g.addColorStop(1, 'rgba(6, 16, 28, 0)');
    }
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Iconic Humpback Whale longitudinal rorqual ventral throat pleats (u = 0.04..0.54, v near 0..0.28 and 0.72..1.0)
  for (let row = 0; row < 28; row++) {
    const frac = row / 27;
    const pyTop = frac * h * 0.27;
    const pyBot = h - frac * h * 0.27;
    for (const py of [pyTop, pyBot]) {
      ctx.strokeStyle = 'rgba(7, 24, 38, 0.78)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(w * 0.03, py);
      ctx.quadraticCurveTo(w * 0.27, py + (py < h * 0.5 ? 7 : -7), w * 0.54, py);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(135, 248, 255, 0.62)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(w * 0.03, py + 1.9);
      ctx.quadraticCurveTo(w * 0.27, py + (py < h * 0.5 ? 8.9 : -5.1), w * 0.54, py + 1.9);
      ctx.stroke();
    }
  }

  // 4. Fine natural dinoflagellate bioluminescence & barnacle clusters along rostrum tubercles and lateral flanks
  for (let i = 0; i < 460; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const r = 1.0 + rng() * 3.2;
    const g = ctx.createRadialGradient(px, py, 0, px, py, r * 2.2);
    g.addColorStop(0, 'rgba(185, 255, 255, 0.90)');
    g.addColorStop(0.45, 'rgba(38, 226, 245, 0.44)');
    g.addColorStop(1, 'rgba(14, 130, 175, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Procedural photorealistic Koi-style overlapping fish scales texture for Life of Pi Dorado & Flying Fish
 * mapped with u = head(0) -> tail(1), v = belly(0) -> dorsal spine(0.5) -> belly(1).
 */
function createBiolumFishTexture(
  isFlyingFish: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rng = createRng(isFlyingFish ? 9103 : 9209);

  // 1. Dorsal-to-ventral countershading (v = 0.5 is dorsal back, v = 0/1 is luminous belly)
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  if (isFlyingFish) {
    baseGrad.addColorStop(0.0, '#74f6ff');
    baseGrad.addColorStop(0.26, '#1cb8e8');
    baseGrad.addColorStop(0.50, '#0d4a8a');
    baseGrad.addColorStop(0.74, '#1cb8e8');
    baseGrad.addColorStop(1.0, '#74f6ff');
  } else {
    // Dorado (Mahi-Mahi): electric emerald-turquoise & golden-lime dorsal crest
    baseGrad.addColorStop(0.0, '#88f8e4');
    baseGrad.addColorStop(0.25, '#18d6c4');
    baseGrad.addColorStop(0.50, '#a8e838');
    baseGrad.addColorStop(0.75, '#18d6c4');
    baseGrad.addColorStop(1.0, '#88f8e4');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Individual overlapping scalloped fish scales (identical to Koi scales in wildlife.ts!)
  const scaleStepX = 14;
  const scaleStepY = 12;
  for (let row = 0; row < h / scaleStepY + 1; row++) {
    const sy = row * scaleStepY;
    const xOff = (row % 2) * (scaleStepX * 0.5);
    for (let sx = Math.round(w * 0.21) + xOff; sx < w * 0.97; sx += scaleStepX) {
      ctx.strokeStyle = 'rgba(8, 28, 44, 0.32)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, 6.4, -0.68, 0.68);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(180, 255, 252, 0.34)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(sx - 1.5, sy, 5.2, -0.55, 0.55);
      ctx.stroke();
    }
  }

  // 3. Anatomical curved gill plate (operculum) crease at u ~ 0.22 + bioluminescent lateral speckles
  ctx.strokeStyle = 'rgba(8, 24, 38, 0.55)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.21, h * 0.12);
  ctx.quadraticCurveTo(w * 0.25, h * 0.5, w * 0.21, h * 0.88);
  ctx.stroke();

  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = isFlyingFish
      ? 'rgba(170, 252, 255, 0.75)'
      : 'rgba(255, 244, 140, 0.78)';
    ctx.beginPath();
    ctx.arc(
      w * (0.24 + rng() * 0.68),
      h * (0.22 + rng() * 0.56),
      1.5 + rng() * 2.5,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Procedural gossamer semi-translucent fin membrane texture with delicate branching cartilage rays (from wildlife.ts Koi!).
 */
function createBiolumFinTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  const memGrad = ctx.createRadialGradient(
    14,
    size * 0.5,
    4,
    size * 0.45,
    size * 0.5,
    size * 0.52
  );
  memGrad.addColorStop(0.0, 'rgba(92, 248, 255, 0.86)');
  memGrad.addColorStop(0.55, 'rgba(42, 212, 240, 0.54)');
  memGrad.addColorStop(0.88, 'rgba(24, 160, 215, 0.18)');
  memGrad.addColorStop(1.0, 'rgba(24, 160, 215, 0.0)');
  ctx.fillStyle = memGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(195, 255, 255, 0.72)';
  for (let i = 0; i < 15; i++) {
    const frac = (i / 14) * 2 - 1;
    ctx.lineWidth = 1.4 - Math.abs(frac) * 0.4;
    ctx.beginPath();
    ctx.moveTo(6, size * 0.5);
    ctx.quadraticCurveTo(
      size * 0.52,
      size * (0.5 + frac * 0.26),
      size * 0.94,
      size * (0.5 + frac * 0.46)
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Lofts a continuous, seamless anatomical 3D Humpback Whale body segment along u in [uStart, uEnd]
 * (0 = rounded rostrum tip, 0.34 = broad pectoral shoulders & capacious throat pleats, 1.0 = narrow tail stock).
 * Because adjacent segments evaluate the exact same cross-section profile at their shared boundary u,
 * there is ZERO pinching or ball-joint artifact between segments!
 */
function buildLoftedHumpbackSegmentGeometry(
  uStart: number,
  uEnd: number,
  lengthSegs: number,
  radialSegs: number,
  totalLen: number,
  zOrigin: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const sampleWhaleProfile = (u: number) => {
    const s = Math.max(0.001, Math.min(0.999, u));
    // Broad rounded baleen rostrum -> wide shoulders around u = 0.32 -> sleek muscular peduncle
    const frontEnv = Math.pow(
      Math.sin(Math.min(1, s / 0.32) * Math.PI * 0.5),
      0.62
    );
    const tailTaper = Math.pow(
      Math.max(0.07, 1.0 - Math.max(0, (s - 0.28) / 0.72)),
      1.28
    );
    const halfW = 0.88 * frontEnv * (s < 0.28 ? 1.0 : tailTaper);

    // Flattened upper rostrum ahead of blowhole (s < 0.22), rising smoothly into arched dorsal back
    const rostrumFlat = s < 0.24 ? 0.52 + (s / 0.24) * 0.48 : 1.0;
    const dorsalH =
      0.74 *
      frontEnv *
      rostrumFlat *
      (s < 0.30 ? 1.0 : Math.pow(tailTaper, 0.88));

    // Capacious Humpback ventral throat pouch (s in 0.08..0.46) tapering toward tail
    const throatPouch =
      s < 0.48 ? Math.sin((s / 0.48) * Math.PI) * 0.26 : 0.0;
    const ventralH =
      (0.76 + throatPouch) *
      frontEnv *
      (s < 0.28 ? 1.0 : Math.pow(tailTaper, 1.08));

    const spineY = Math.sin(s * Math.PI) * 0.08;
    return { halfW, dorsalH, ventralH, spineY };
  };

  for (let i = 0; i <= lengthSegs; i++) {
    const frac = i / lengthSegs;
    const u = THREE.MathUtils.lerp(uStart, uEnd, frac);
    const z = (u - 0.36) * totalLen - zOrigin;
    const { halfW, dorsalH, ventralH, spineY } = sampleWhaleProfile(u);

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2 - Math.PI * 0.5;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const ry = sinT >= 0 ? dorsalH : ventralH;
      const x = cosT * halfW;
      const y = spineY + sinT * ry;

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + j + 1;
      const d = i * stride + j + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Lofts an anatomically accurate continuous fusiform fish body segment along u in [uStart, uEnd]
 * (identical to buildLoftedFishSegmentGeometry in wildlife.ts for the Koi fish!).
 */
function buildLoftedFishSegmentGeometry(
  uStart: number,
  uEnd: number,
  lengthSegs: number,
  radialSegs: number,
  totalLen: number,
  zOrigin: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const sampleProfile = (u: number) => {
    const s = Math.max(0.001, Math.min(0.999, u));
    const frontEnv = Math.pow(
      Math.sin(Math.min(1, s / 0.34) * Math.PI * 0.5),
      0.72
    );
    const tailTaper = Math.pow(
      Math.max(0.04, 1.0 - Math.max(0, (s - 0.26) / 0.74)),
      1.38
    );
    const beamScale = 0.118;
    const depthScale = 0.132;
    const halfW = beamScale * frontEnv * (s < 0.26 ? 1.0 : tailTaper);
    const dorsalH =
      depthScale * frontEnv * (s < 0.28 ? 1.0 : Math.pow(tailTaper, 0.92));
    const ventralH =
      depthScale *
      0.84 *
      frontEnv *
      (s < 0.26 ? 1.0 : Math.pow(tailTaper, 1.06));
    const spineY = Math.sin(s * Math.PI) * 0.014;
    return { halfW, dorsalH, ventralH, spineY };
  };

  for (let i = 0; i <= lengthSegs; i++) {
    const frac = i / lengthSegs;
    const u = THREE.MathUtils.lerp(uStart, uEnd, frac);
    const z = (u - 0.5) * totalLen - zOrigin;
    const { halfW, dorsalH, ventralH, spineY } = sampleProfile(u);

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2 - Math.PI * 0.5;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const ry = sinT >= 0 ? dorsalH : ventralH;
      const x = cosT * halfW;
      const y = spineY + sinT * ry;

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + j + 1;
      const d = i * stride + j + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Custom 3D shader for articulated Life of Pi marine creatures:
 * - Preserves seamless anatomical UV mapping (u = head->tail, v = belly->dorsal->belly)
 * - Highlights waterline foam ring where breaching whales or leaping fish pierce uWaterY
 */
function createArticulatedBioMarineMaterial(
  skinMap: THREE.Texture,
  photoSkinMap: THREE.Texture,
  primaryBioColor: THREE.Color,
  secondaryBioColor: THREE.Color,
  speciesType: 'whale' | 'fish' | 'fin' | 'jellyfish',
  phaseOffset: number
): THREE.ShaderMaterial {
  const typeId =
    speciesType === 'whale'
      ? 0.0
      : speciesType === 'fish'
        ? 1.0
        : speciesType === 'fin'
          ? 2.0
          : 3.0;

  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: speciesType === 'whale' || speciesType === 'fish',
    depthTest: true,
    side:
      speciesType === 'fin' || speciesType === 'jellyfish'
        ? THREE.DoubleSide
        : THREE.FrontSide,
    blending:
      speciesType === 'jellyfish'
        ? THREE.AdditiveBlending
        : THREE.NormalBlending,
    uniforms: {
      uSkinMap: { value: skinMap },
      uPhotoSkinMap: { value: photoSkinMap },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uWaterY: { value: 0 },
      uBioColA: { value: primaryBioColor.clone() },
      uBioColB: { value: secondaryBioColor.clone() },
      uTypeId: { value: typeId },
      uPhase: { value: phaseOffset },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uSkinMap;
      uniform sampler2D uPhotoSkinMap;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uWaterY;
      uniform vec3 uBioColA;
      uniform vec3 uBioColB;
      uniform float uTypeId;
      uniform float uPhase;

      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      void main() {
        if (uOpacity < 0.005) discard;

        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float NdotV = max(0.0, dot(N, V));
        float fresnel = pow(1.0 - NdotV, 2.25);

        vec3 lightDir = normalize(vec3(0.22, 0.82, -0.52));
        float wrapDiff = max(0.0, (dot(N, lightDir) + 0.45) / 1.45);
        vec3 H = normalize(lightDir + V);
        float spec = pow(max(0.0, dot(N, H)), 54.0);

        float hAbove = vWorldPos.y - uWaterY;
        float submergedMask = 1.0 - smoothstep(-0.10, 0.10, hAbove);
        float depthMeters = max(0.0, -hAbove);
        float beerLambertTrans = exp(-depthMeters * 0.58);
        float depthFade = smoothstep(-3.8, -0.08, hAbove);
        float waterSurfaceRing = exp(-pow(hAbove * 7.8, 2.0)) * smoothstep(-0.32, 0.32, hAbove);

        if (uTypeId > 2.5) {
          // 3D Translucent Pulsing Jellyfish
          float pulseWave = 0.78 + 0.22 * sin(uTime * 2.6 + uPhase - vLocalPos.y * 3.5);
          float radialBands = 0.5 + 0.5 * sin(atan(vLocalPos.x, vLocalPos.z) * 8.0);
          vec3 jellyCol = mix(uBioColA, uBioColB, clamp(fresnel * 0.8 + radialBands * 0.25, 0.0, 1.0));
          float alpha = clamp((0.26 + fresnel * 0.68) * pulseWave * depthFade * uOpacity, 0.0, 0.92);
          gl_FragColor = vec4(jellyCol * (1.22 + fresnel * 0.82) * alpha, alpha);
          return;
        }

        if (uTypeId > 1.5) {
          // Gossamer veined fish fin membrane (from wildlife.ts Koi fins!)
          vec4 finSample = texture2D(uSkinMap, vUv);
          float finAlpha = finSample.a * clamp(mix(depthFade * 0.92, 0.96, 1.0 - submergedMask) * uOpacity, 0.0, 0.95);
          if (finAlpha < 0.01) discard;
          vec3 finCol = mix(finSample.rgb, uBioColA, 0.42) * (0.85 + 0.45 * wrapDiff) + uBioColB * fresnel * 0.42;
          gl_FragColor = vec4(finCol, finAlpha);
          return;
        }

        // Sample anatomical UV skin map + real photographic skin detail (center crop to avoid image borders)
        vec3 baseSkin = texture2D(uSkinMap, vUv).rgb;
        vec2 photoUv = vec2(
          0.14 + fract(vUv.x * 1.35) * 0.72,
          0.14 + abs(vUv.y - 0.5) * 1.44
        );
        vec3 photoSample = texture2D(uPhotoSkinMap, photoUv).rgb;
        float photoLuma = dot(photoSample, vec3(0.299, 0.587, 0.114));

        // Modulate anatomical countershaded skin with authentic photographic pore/scale micro-detail
        vec3 skinTex = mix(
          baseSkin * (0.72 + photoLuma * 0.62),
          photoSample * 0.95,
          uTypeId < 0.5 ? 0.34 : 0.28
        );
        float skinLuma = dot(skinTex, vec3(0.299, 0.587, 0.114));

        // Animated underwater caustic refraction ripples across 3D body
        float c1 = sin(vWorldPos.x * 1.55 + vWorldPos.z * 1.25 + uTime * 2.2);
        float c2 = cos(vWorldPos.x * 2.25 - vWorldPos.z * 1.75 - uTime * 1.8);
        float caustics = smoothstep(0.20, 0.96, 0.5 + 0.5 * (c1 * c2));

        // Ventral mask: 1.0 on belly/pleats (vUv.y near 0 or 1), 0.0 on dark dorsal ridge (vUv.y near 0.5)
        float ventralMask = smoothstep(0.18, 0.46, abs(vUv.y - 0.5));
        float pulse = 0.88 + 0.12 * sin(uTime * 2.2 + uPhase - vUv.x * 4.5);

        // Realistic physical lighting: dark wet slate dorsal hide vs luminous bioluminescent ventral pleats & rim
        vec3 ambientCol = mix(vec3(0.26, 0.42, 0.58), vec3(0.14, 0.32, 0.48), submergedMask);
        vec3 litSkin = skinTex * (ambientCol + vec3(0.82, 0.94, 1.0) * wrapDiff);

        // Bioluminescence concentrated on ventral throat grooves, pectoral edges, caustics, and grazing Fresnel rim
        float bioPattern = ventralMask * 0.52 + skinLuma * 0.38 + caustics * (0.18 + 0.22 * submergedMask);
        vec3 bioCol = mix(uBioColA, uBioColB, clamp(fresnel * 0.65 + ventralMask * 0.35, 0.0, 1.0));
        vec3 bioEmission = bioCol * (fresnel * 0.58 + bioPattern * 0.52) * pulse * 0.72;

        // Sharp wet specular sheen on glistening whale hide emerging into moonlight/starlight above uWaterY
        vec3 wetSpec = vec3(0.82, 0.98, 1.0) * spec * (0.32 + (1.0 - submergedMask) * 0.88);

        // Frothy bioluminescent water-surface collar where the 3D body pierces uWaterY
        vec3 waterlineFoam = vec3(0.68, 0.99, 1.0) * waterSurfaceRing * 0.92;

        vec3 aboveWaterCol = litSkin + bioEmission + wetSpec + waterlineFoam;
        vec3 submergedCol = (litSkin * beerLambertTrans + bioEmission * (0.75 + 0.25 * beerLambertTrans))
          * vec3(0.62, 0.94, 1.0) + vec3(0.015, 0.11, 0.19) * (1.0 - beerLambertTrans);

        vec3 finalCol = mix(aboveWaterCol, submergedCol, submergedMask * 0.72) + waterlineFoam * 0.45;

        float visAlpha = clamp(mix(depthFade * 0.94, 1.0, 1.0 - submergedMask) * uOpacity, 0.0, 0.99);
        if (visAlpha < 0.008) discard;
        gl_FragColor = vec4(finalCol, visAlpha);
      }
    `,
  });
}

/**
 * Cascading bioluminescent water runoff droplets streaming off a breaching Humpback Whale's
 * pectoral flippers, rostrum, and tail flukes while airborne.
 */
function createWhaleWaterRunoffSystem(): {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  geometry: THREE.BufferGeometry;
} {
  const count = 96;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);

  let s = 61523;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    // Anchor droplets along pectoral flippers, ventral pleats, and tail flukes
    const region = rnd();
    if (region < 0.48) {
      // Left & right pectoral flippers
      const side = rnd() < 0.5 ? -1 : 1;
      const span = 0.6 + rnd() * 2.1;
      positions[i * 3] = side * span;
      positions[i * 3 + 1] = -0.22 - rnd() * 0.18;
      positions[i * 3 + 2] = -0.25 + span * 0.35 + (rnd() - 0.5) * 0.35;
    } else if (region < 0.80) {
      // Ventral throat pleats & torso flanks
      positions[i * 3] = (rnd() - 0.5) * 1.45;
      positions[i * 3 + 1] = -0.45 - rnd() * 0.25;
      positions[i * 3 + 2] = -1.6 + rnd() * 3.4;
    } else {
      // Caudal peduncle & butterfly tail flukes
      positions[i * 3] = (rnd() - 0.5) * 2.8;
      positions[i * 3 + 1] = -0.10 - rnd() * 0.15;
      positions[i * 3 + 2] = 2.4 + rnd() * 1.4;
    }
    seeds[i] = rnd();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uBreachIntensity: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform float uBreachIntensity;
      varying float vAlpha;

      void main() {
        float cycle = fract(uTime * (1.8 + aSeed * 1.2) + aSeed * 17.0);
        vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
        // Gravity-driven vertical water cascade in world space below the airborne whale
        wp.y -= cycle * cycle * 2.8;
        wp.x += sin(uTime * 3.5 + aSeed * 25.0) * 0.12 * cycle;
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = max(3.0, -mv.z);
        gl_PointSize = clamp(((1.0 + aSeed * 1.5) * 58.0) / dist, 1.5, 11.0);
        vAlpha = sin(cycle * 3.14159265) * uBreachIntensity;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vAlpha;

      void main() {
        float a = vAlpha * uOpacity;
        if (a < 0.008) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float glow = exp(-d * d * 3.8);
        vec3 col = mix(vec3(0.28, 0.94, 0.98), vec3(0.92, 0.99, 1.0), glow);
        gl_FragColor = vec4(col * glow * a * 1.35, glow * a);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return { points, material, geometry };
}

/**
 * Builds a seamless, anatomically lofted 3D Humpback Whale rig with zero pinching at joints.
 */
function createSculpted3DHumpbackWhale(
  whaleSkinTex: THREE.Texture,
  photoWhaleTex: THREE.Texture,
  phaseOffset: number,
  disposables: Array<{ dispose: () => void }>
): {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  midBodyPivot: THREE.Group;
  pedunclePivot: THREE.Group;
  flukePivot: THREE.Group;
  leftFlipperPivot: THREE.Group;
  rightFlipperPivot: THREE.Group;
  materials: THREE.ShaderMaterial[];
  runoffPoints: THREE.Points;
  runoffMat: THREE.ShaderMaterial;
} {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const runoffSys = createWhaleWaterRunoffSystem();
  bodyGroup.add(runoffSys.points);
  disposables.push(runoffSys.geometry, runoffSys.material);

  const whaleMat = createArticulatedBioMarineMaterial(
    whaleSkinTex,
    photoWhaleTex,
    new THREE.Color('#18f0e8'),
    new THREE.Color('#48a8ff'),
    'whale',
    phaseOffset
  );
  disposables.push(whaleMat);

  const totalLen = 6.2;
  const split1 = 0.46;
  const split2 = 0.74;
  const zSplit1 = (split1 - 0.36) * totalLen;
  const zSplit2 = (split2 - 0.36) * totalLen;

  // 1. Continuous Lofted Front Torso & Head (u: 0.0 -> 0.49)
  const frontGeo = buildLoftedHumpbackSegmentGeometry(
    0.0,
    split1 + 0.03,
    14,
    20,
    totalLen,
    0
  );
  disposables.push(frontGeo);
  const frontMesh = new THREE.Mesh(frontGeo, whaleMat);
  bodyGroup.add(frontMesh);

  // 2. Articulated Long Scalloped Humpback Pectoral Flippers
  const flipperGeo = new THREE.SphereGeometry(0.5, 20, 12);
  const flPos = flipperGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < flPos.count; i++) {
    let x = flPos.getX(i);
    let y = flPos.getY(i);
    let z = flPos.getZ(i);
    const uSpan = x + 0.5;
    x = uSpan * 2.45;
    const chord = (1.0 - Math.pow(uSpan, 1.35) * 0.72) * 0.56;
    const scallop = Math.sin(uSpan * 18.0) * 0.04 * (1.0 - uSpan * 0.5);
    z = z * chord + Math.pow(uSpan, 1.25) * 0.85 + (z < 0 ? scallop : 0);
    y *= 0.13 * (1.0 - uSpan * 0.65);
    flPos.setXYZ(i, x, y, z);
  }
  flipperGeo.computeVertexNormals();
  disposables.push(flipperGeo);

  const leftFlipperPivot = new THREE.Group();
  leftFlipperPivot.position.set(-0.76, -0.22, -0.25);
  const leftFlipperMesh = new THREE.Mesh(flipperGeo, whaleMat);
  leftFlipperMesh.scale.x = -1;
  leftFlipperMesh.rotation.z = 0.26;
  leftFlipperMesh.rotation.y = -0.15;
  leftFlipperPivot.add(leftFlipperMesh);
  bodyGroup.add(leftFlipperPivot);

  const rightFlipperPivot = new THREE.Group();
  rightFlipperPivot.position.set(0.76, -0.22, -0.25);
  const rightFlipperMesh = new THREE.Mesh(flipperGeo, whaleMat);
  rightFlipperMesh.rotation.z = -0.26;
  rightFlipperMesh.rotation.y = 0.15;
  rightFlipperPivot.add(rightFlipperMesh);
  bodyGroup.add(rightFlipperPivot);

  // 3. Continuous Lofted Mid-Body Segment (u: 0.43 -> 0.77, overlapping seamlessly at split1!)
  const midBodyPivot = new THREE.Group();
  midBodyPivot.position.set(0, 0, zSplit1);
  bodyGroup.add(midBodyPivot);

  const midGeo = buildLoftedHumpbackSegmentGeometry(
    split1 - 0.03,
    split2 + 0.03,
    10,
    20,
    totalLen,
    zSplit1
  );
  disposables.push(midGeo);
  const midMesh = new THREE.Mesh(midGeo, whaleMat);
  midBodyPivot.add(midMesh);

  // Sculpted Humpback dorsal fin
  const dorsalGeo = new THREE.ConeGeometry(0.18, 0.52, 10);
  dorsalGeo.scale(0.32, 1.0, 1.55);
  dorsalGeo.rotateX(-0.62);
  disposables.push(dorsalGeo);
  const dorsalMesh = new THREE.Mesh(dorsalGeo, whaleMat);
  dorsalMesh.position.set(0, 0.52, 0.95);
  midBodyPivot.add(dorsalMesh);

  // 4. Continuous Lofted Caudal Peduncle (u: 0.71 -> 1.0, overlapping seamlessly at split2!)
  const pedunclePivot = new THREE.Group();
  pedunclePivot.position.set(0, 0, zSplit2 - zSplit1);
  midBodyPivot.add(pedunclePivot);

  const pedGeo = buildLoftedHumpbackSegmentGeometry(
    split2 - 0.03,
    1.0,
    10,
    18,
    totalLen,
    zSplit2
  );
  disposables.push(pedGeo);
  const pedMesh = new THREE.Mesh(pedGeo, whaleMat);
  pedunclePivot.add(pedMesh);

  // 5. Horizontal Butterfly-Wing Humpback Tail Flukes
  const flukePivot = new THREE.Group();
  flukePivot.position.set(0, 0.02, (1.0 - 0.36) * totalLen - zSplit2 - 0.08);
  pedunclePivot.add(flukePivot);

  const flukeLobeGeo = new THREE.SphereGeometry(0.42, 18, 12);
  const flkPos = flukeLobeGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < flkPos.count; i++) {
    let x = flkPos.getX(i);
    let y = flkPos.getY(i);
    let z = flkPos.getZ(i);
    const uSpan = (x + 0.42) / 0.84;
    x = uSpan * 1.75;
    const chord = (1.0 - Math.pow(uSpan, 1.4) * 0.72) * 0.72;
    const sweepZ = Math.pow(uSpan, 1.35) * 0.68;
    z = z * chord + sweepZ;
    y *= 0.11 * (1.0 - uSpan * 0.65);
    flkPos.setXYZ(i, x, y, z);
  }
  flukeLobeGeo.computeVertexNormals();
  disposables.push(flukeLobeGeo);

  const leftFluke = new THREE.Mesh(flukeLobeGeo, whaleMat);
  leftFluke.scale.x = -1;
  flukePivot.add(leftFluke);

  const rightFluke = new THREE.Mesh(flukeLobeGeo, whaleMat);
  flukePivot.add(rightFluke);

  return {
    root,
    bodyGroup,
    midBodyPivot,
    pedunclePivot,
    flukePivot,
    leftFlipperPivot,
    rightFlipperPivot,
    materials: [whaleMat],
    runoffPoints: runoffSys.points,
    runoffMat: runoffSys.material,
  };
}

/**
 * Shared lofted Koi-style fish geometries (from wildlife.ts!) for Dorado & Flying Fish.
 */
interface SharedBiolumFishGeos {
  frontBody: THREE.BufferGeometry;
  rearBody: THREE.BufferGeometry;
  pectoralFin: THREE.BufferGeometry;
  flyingWingFin: THREE.BufferGeometry;
  dorsalFin: THREE.BufferGeometry;
  caudalFin: THREE.BufferGeometry;
}

function buildSharedBiolumFishGeos(
  disposables: Array<{ dispose: () => void }>
): SharedBiolumFishGeos {
  const totalLen = 0.82;
  const splitU = 0.44;
  const splitZ = (splitU - 0.5) * totalLen;

  const frontBody = buildLoftedFishSegmentGeometry(
    0.0,
    splitU + 0.04,
    8,
    12,
    totalLen,
    0
  );
  const rearBody = buildLoftedFishSegmentGeometry(
    splitU - 0.02,
    1.0,
    8,
    12,
    totalLen,
    splitZ
  );

  // Swept gossamer pectoral fin plane (exact wildlife.ts Koi pectoral fin!)
  const makePectoral = (span: number, chord: number) => {
    const geo = new THREE.PlaneGeometry(span, chord, 3, 2);
    geo.translate(span * 0.46, 0, 0);
    geo.rotateX(-Math.PI / 2);
    const pPos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pPos.count; i++) {
      const px = pPos.getX(i);
      const pz = pPos.getZ(i);
      pPos.setZ(i, pz + px * 0.45);
      pPos.setY(i, -Math.sin((px / span) * Math.PI) * 0.022);
    }
    geo.computeVertexNormals();
    return geo;
  };

  const pectoralFin = makePectoral(0.24, 0.14);
  const flyingWingFin = makePectoral(0.46, 0.18);

  const dorsalFin = new THREE.PlaneGeometry(0.28, 0.13, 4, 2);
  dorsalFin.rotateY(Math.PI / 2);
  dorsalFin.translate(0, 0.055, 0.08);

  // Organic curved forked caudal tail fin (exact wildlife.ts Koi tail fin!)
  const caudalFin = new THREE.PlaneGeometry(0.28, 0.24, 4, 4);
  const cPos = caudalFin.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    const y = cPos.getY(i);
    const t = (x + 0.14) / 0.28;
    const forkIndent = (1 - Math.abs(y / 0.12)) * 0.075 * t * t;
    const spreadY = y * (0.28 + 0.92 * t);
    cPos.setXYZ(i, x + 0.14 - forkIndent, spreadY, 0);
  }
  caudalFin.rotateY(-Math.PI / 2);
  caudalFin.computeVertexNormals();

  disposables.push(
    frontBody,
    rearBody,
    pectoralFin,
    flyingWingFin,
    dorsalFin,
    caudalFin
  );

  return {
    frontBody,
    rearBody,
    pectoralFin,
    flyingWingFin,
    dorsalFin,
    caudalFin,
  };
}

/**
 * Assembles an anatomically sculpted Koi-rigged Bioluminescent Dorado or Flying Fish.
 */
function createSculpted3DBiolumFish(
  geos: SharedBiolumFishGeos,
  fishScaleTex: THREE.Texture,
  photoFishTex: THREE.Texture,
  finMembraneTex: THREE.Texture,
  isFlyingFish: boolean,
  phaseOffset: number,
  disposables: Array<{ dispose: () => void }>
): {
  root: THREE.Group;
  midBody: THREE.Group;
  tailGroup: THREE.Group;
  leftFin: THREE.Mesh;
  rightFin: THREE.Mesh;
  materials: THREE.ShaderMaterial[];
} {
  const root = new THREE.Group();

  const colA = isFlyingFish
    ? new THREE.Color('#28f6ff')
    : new THREE.Color('#18f2c8');
  const colB = isFlyingFish
    ? new THREE.Color('#6498ff')
    : new THREE.Color('#ffd84a');

  const bodyMat = createArticulatedBioMarineMaterial(
    fishScaleTex,
    photoFishTex,
    colA,
    colB,
    'fish',
    phaseOffset
  );
  const finMat = createArticulatedBioMarineMaterial(
    finMembraneTex,
    photoFishTex,
    colA,
    colB,
    'fin',
    phaseOffset
  );
  disposables.push(bodyMat, finMat);

  const frontMesh = new THREE.Mesh(geos.frontBody, bodyMat);
  root.add(frontMesh);

  const pGeo = isFlyingFish ? geos.flyingWingFin : geos.pectoralFin;
  const leftFin = new THREE.Mesh(pGeo, finMat);
  leftFin.position.set(-0.088, -0.028, -0.16);
  leftFin.rotation.y = Math.PI - 0.35;
  root.add(leftFin);

  const rightFin = new THREE.Mesh(pGeo, finMat);
  rightFin.position.set(0.088, -0.028, -0.16);
  rightFin.rotation.y = 0.35;
  root.add(rightFin);

  const midBody = new THREE.Group();
  midBody.position.set(0, 0, -0.049);

  const rearMesh = new THREE.Mesh(geos.rearBody, bodyMat);
  midBody.add(rearMesh);

  const dorsal = new THREE.Mesh(geos.dorsalFin, finMat);
  dorsal.position.set(0, 0.072, 0.06);
  midBody.add(dorsal);

  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.005, 0.445);
  const tailMesh = new THREE.Mesh(geos.caudalFin, finMat);
  tailGroup.add(tailMesh);

  midBody.add(tailGroup);
  root.add(midBody);

  return {
    root,
    midBody,
    tailGroup,
    leftFin,
    rightFin,
    materials: [bodyMat, finMat],
  };
}

function createSculpted3DJellyfish(
  skinMap: THREE.Texture,
  isVioletRose: boolean,
  phaseOffset: number,
  disposables: Array<{ dispose: () => void }>
): {
  root: THREE.Group;
  bellMesh: THREE.Mesh;
  tentacles: THREE.Mesh[];
  material: THREE.ShaderMaterial;
} {
  const root = new THREE.Group();

  const colA = isVioletRose
    ? new THREE.Color('#c858ff')
    : new THREE.Color('#1cf0ff');
  const colB = isVioletRose
    ? new THREE.Color('#38b6ff')
    : new THREE.Color('#6478ff');

  const mat = createArticulatedBioMarineMaterial(
    skinMap,
    skinMap,
    colA,
    colB,
    'jellyfish',
    phaseOffset
  );
  disposables.push(mat);

  const bellGeo = new THREE.SphereGeometry(
    0.42,
    20,
    14,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.64
  );
  const bPos = bellGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    let y = bPos.getY(i);
    const z = bPos.getZ(i);
    const ang = Math.atan2(z, x);
    const rimFactor = clamp01((0.25 - y) / 0.35);
    y += Math.sin(ang * 8.0) * 0.028 * rimFactor;
    bPos.setY(i, y);
  }
  bellGeo.computeVertexNormals();
  disposables.push(bellGeo);

  const bellMesh = new THREE.Mesh(bellGeo, mat);
  root.add(bellMesh);

  const tentacles: THREE.Mesh[] = [];
  const tentGeo = new THREE.CylinderGeometry(0.014, 0.003, 0.95, 6, 10);
  tentGeo.translate(0, -0.475, 0);
  disposables.push(tentGeo);

  for (let t = 0; t < 8; t++) {
    const a = (t / 8) * Math.PI * 2;
    const rad = t % 2 === 0 ? 0.24 : 0.14;
    const tentMesh = new THREE.Mesh(tentGeo, mat);
    tentMesh.position.set(Math.cos(a) * rad, 0.05, Math.sin(a) * rad);
    root.add(tentMesh);
    tentacles.push(tentMesh);
  }

  return { root, bellMesh, tentacles, material: mat };
}

function createWaterGlowPoolMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        if (uIntensity < 0.005) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ripples = 0.72 + 0.28 * sin(r * 16.0 - uTime * 3.8 + atan(p.y, p.x) * 2.0);
        float core = exp(-r * r * 3.4) * ripples;
        float outer = exp(-r * r * 1.55) * 0.42;
        float a = clamp((core + outer) * uIntensity, 0.0, 0.85);
        vec3 col = mix(vec3(0.06, 0.56, 0.68), vec3(0.42, 0.98, 0.96), clamp(core * 1.2, 0.0, 1.0));
        gl_FragColor = vec4(col * a * 1.15, a);
      }
    `,
  });
}

function createSplashRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uAge: { value: 10 },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uAge;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.005) discard;
        float r = length((vUv - 0.5) * 2.0);
        if (r > 1.0) discard;
        float t = clamp(uAge / 2.8, 0.0, 1.0);
        float ring1 = exp(-pow((r - t * 0.90) * 13.0, 2.0));
        float ring2 = exp(-pow((r - max(0.0, t - 0.14) * 0.82) * 15.0, 2.0)) * 0.75;
        float foamCore = exp(-r * r * 10.0) * (1.0 - smoothstep(0.0, 0.50, t));
        float life = (1.0 - t) * smoothstep(0.0, 0.05, t);
        float intensity = (ring1 + ring2 + foamCore * 1.05) * life * uOpacity;
        if (intensity < 0.005) discard;
        vec3 col = mix(vec3(0.16, 0.86, 0.92), vec3(0.88, 0.99, 1.0), clamp(foamCore + ring1 * 0.5, 0.0, 1.0));
        gl_FragColor = vec4(col * intensity * 1.55, clamp(intensity, 0.0, 1.0));
      }
    `,
  });
}

function createSplashSpraySystem(): {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  geometry: THREE.BufferGeometry;
} {
  const count = 132;
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const seeds = new Float32Array(count);

  let s = 48151;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const ang = rnd() * Math.PI * 2;
    const rad = 0.4 + rnd() * 2.1;
    positions[i * 3] = Math.cos(ang) * rad;
    positions[i * 3 + 1] = 0.08;
    positions[i * 3 + 2] = Math.sin(ang) * rad;

    const outSpeed = 1.8 + rnd() * 4.4;
    velocities[i * 3] = Math.cos(ang) * outSpeed;
    velocities[i * 3 + 1] = 3.8 + rnd() * 6.4;
    velocities[i * 3 + 2] = Math.sin(ang) * outSpeed;
    seeds[i] = rnd();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aVel', new THREE.BufferAttribute(velocities, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uAge: { value: 10 },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      attribute vec3 aVel;
      attribute float aSeed;
      uniform float uAge;
      varying float vAlpha;

      void main() {
        float t = max(0.0, uAge);
        vec3 p = position + aVel * t;
        p.y -= 0.5 * 8.4 * t * t;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = max(3.0, -mv.z);
        gl_PointSize = clamp(((1.15 + aSeed * 1.95) * 68.0) / dist, 1.5, 14.0);
        float life = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.85, 1.95, t));
        vAlpha = life * step(-0.35, p.y);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vAlpha;

      void main() {
        float a = vAlpha * uOpacity;
        if (a < 0.005) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float glow = exp(-d * d * 3.6);
        vec3 col = mix(vec3(0.24, 0.92, 0.96), vec3(0.94, 0.99, 1.0), glow);
        gl_FragColor = vec4(col * glow * a * 1.45, glow * a);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return { points, material, geometry };
}

function createUnderwaterPlanktonField(): {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  geometry: THREE.BufferGeometry;
} {
  const count = 240;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const scales = new Float32Array(count);

  let s = 90210;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rnd() - 0.5) * 42;
    positions[i * 3 + 1] = -0.18 - rnd() * 0.72;
    positions[i * 3 + 2] = -rnd() * CORRIDOR_SPAN;
    seeds[i] = rnd();
    scales[i] = 0.55 + rnd() * 1.5;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      attribute float aSeed;
      attribute float aScale;
      uniform float uTime;
      varying float vTwinkle;
      varying float vHue;

      void main() {
        vec3 pos = position;
        pos.x += sin(uTime * (0.4 + aSeed * 0.5) + aSeed * 25.0) * 0.9;
        pos.z += cos(uTime * (0.35 + aSeed * 0.4) + aSeed * 19.0) * 0.7;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = max(3.5, -mv.z);
        gl_PointSize = clamp((aScale * 54.0) / dist, 1.5, 11.0);
        vTwinkle = 0.45 + 0.55 * sin(uTime * (1.8 + aSeed * 2.6) + aSeed * 44.0);
        vHue = aSeed;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vTwinkle;
      varying float vHue;

      void main() {
        if (uOpacity < 0.005) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float glow = exp(-d * d * 4.5);
        vec3 col = mix(vec3(0.14, 0.94, 0.92), vec3(0.36, 0.72, 1.0), smoothstep(0.35, 0.88, vHue));
        float a = glow * vTwinkle * uOpacity;
        gl_FragColor = vec4(col * a * 1.35, a);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 0;
  return { points, material, geometry };
}

export function createCosmicSeaLife(maxAnisotropy = 4): CosmicSeaController {
  const group = new THREE.Group();
  group.visible = false;

  const texLoader = new THREE.TextureLoader();
  const photoWhaleTex = texLoader.load(realWhaleSkinUrl);
  photoWhaleTex.colorSpace = THREE.SRGBColorSpace;
  photoWhaleTex.wrapS = THREE.MirroredRepeatWrapping;
  photoWhaleTex.wrapT = THREE.MirroredRepeatWrapping;
  photoWhaleTex.anisotropy = maxAnisotropy;

  const photoKoiTex = texLoader.load(realKoiSkinUrl);
  photoKoiTex.colorSpace = THREE.SRGBColorSpace;
  photoKoiTex.wrapS = THREE.MirroredRepeatWrapping;
  photoKoiTex.wrapT = THREE.MirroredRepeatWrapping;
  photoKoiTex.anisotropy = maxAnisotropy;

  // Seamless anatomical Humpback Whale skin & Koi-style fish scale + gossamer fin textures
  const whaleSkinTex = createRealisticWhaleTexture(maxAnisotropy);
  const doradoScaleTex = createBiolumFishTexture(false, maxAnisotropy);
  const flyingFishScaleTex = createBiolumFishTexture(true, maxAnisotropy);
  const finMembraneTex = createBiolumFinTexture(maxAnisotropy);

  const disposables: Array<{ dispose: () => void }> = [
    photoWhaleTex,
    photoKoiTex,
    whaleSkinTex,
    doradoScaleTex,
    flyingFishScaleTex,
    finMembraneTex,
  ];

  const glowPoolGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  glowPoolGeo.rotateX(-Math.PI / 2);
  disposables.push(glowPoolGeo);

  // ============================================================================
  // 1. 3 SEAMLESS ANATOMICALLY LOFTED 3D BIOLUMINESCENT HUMPBACK WHALES
  // ============================================================================
  const whales: HumpbackWhaleRig[] = [];
  const whaleSpecs = [
    {
      baseDz: 17,
      baseCenterX: -3.2,
      radiusX: 5.4,
      radiusZ: 3.8,
      orbitSpeed: 0.28,
      swimSpeedZ: 1.55,
      phase: 0.4,
      scale: 1.98,
      canBreach: true,
      breachPeriod: 5.8,
      breachOffset: 0.9,
      breachDuration: 3.3,
      breachHeight: 3.6,
      rollDir: 1,
    },
    {
      baseDz: 26,
      baseCenterX: 4.4,
      radiusX: 5.8,
      radiusZ: 4.2,
      orbitSpeed: 0.25,
      swimSpeedZ: -1.45,
      phase: 2.7,
      scale: 1.88,
      canBreach: true,
      breachPeriod: 6.4,
      breachOffset: 3.7,
      breachDuration: 3.4,
      breachHeight: 3.4,
      rollDir: -1,
    },
    {
      baseDz: 20,
      baseCenterX: 0.6,
      radiusX: 5.2,
      radiusZ: 3.5,
      orbitSpeed: 0.31,
      swimSpeedZ: 1.35,
      phase: 4.5,
      scale: 1.72,
      canBreach: false,
      breachPeriod: 12.0,
      breachOffset: 0.0,
      breachDuration: 3.4,
      breachHeight: 0.0,
      rollDir: 1,
    },
  ];

  for (const ws of whaleSpecs) {
    const built = createSculpted3DHumpbackWhale(
      whaleSkinTex,
      photoWhaleTex,
      ws.phase,
      disposables
    );
    built.root.scale.setScalar(ws.scale);
    built.root.renderOrder = 2;
    group.add(built.root);

    const glowPoolMat = createWaterGlowPoolMaterial();
    const glowPoolMesh = new THREE.Mesh(glowPoolGeo, glowPoolMat);
    glowPoolMesh.scale.set(13.0 * ws.scale, 1, 16.0 * ws.scale);
    glowPoolMesh.renderOrder = 1;
    group.add(glowPoolMesh);
    disposables.push(glowPoolMat);

    whales.push({
      ...built,
      glowPoolMesh,
      glowPoolMat,
      baseDz: ws.baseDz,
      baseCenterX: ws.baseCenterX,
      radiusX: ws.radiusX,
      radiusZ: ws.radiusZ,
      orbitSpeed: ws.orbitSpeed,
      swimSpeedZ: ws.swimSpeedZ,
      phase: ws.phase,
      scale: ws.scale,
      canBreach: ws.canBreach,
      breachPeriod: ws.breachPeriod,
      breachOffset: ws.breachOffset,
      breachDuration: ws.breachDuration,
      breachHeight: ws.breachHeight,
      rollDir: ws.rollDir,
      lastInBreach: false,
    });
  }

  // ============================================================================
  // 2. 10 ANATOMICALLY LOFTED KOI-RIGGED 3D BIOLUMINESCENT DORADO & FLYING FISH
  // ============================================================================
  const sharedFishGeos = buildSharedBiolumFishGeos(disposables);
  const biolumFishes: BiolumFishRig[] = [];
  const fishSpecs = [
    { baseDz: 14, schoolCenterX: -3.6, radiusX: 3.0, radiusZ: 2.2, swimSpeed: 0.82, driftSpeedZ: 1.9, phase: 0.2, depthY: -0.20, isFlyingFish: false, scale: 2.15, leapPeriod: 5.4, leapOffset: 0.8 },
    { baseDz: 17, schoolCenterX: -4.2, radiusX: 3.4, radiusZ: 2.5, swimSpeed: 0.78, driftSpeedZ: 1.9, phase: 0.9, depthY: -0.24, isFlyingFish: false, scale: 2.02, leapPeriod: 6.0, leapOffset: 3.1 },
    { baseDz: 20, schoolCenterX: -3.0, radiusX: 2.8, radiusZ: 2.1, swimSpeed: 0.85, driftSpeedZ: 1.8, phase: 1.7, depthY: -0.21, isFlyingFish: true, scale: 1.96, leapPeriod: 4.6, leapOffset: 1.9 },
    { baseDz: 16, schoolCenterX: 3.8, radiusX: 3.2, radiusZ: 2.4, swimSpeed: 0.80, driftSpeedZ: -1.8, phase: 2.3, depthY: -0.20, isFlyingFish: false, scale: 2.18, leapPeriod: 5.2, leapOffset: 2.4 },
    { baseDz: 19, schoolCenterX: 4.5, radiusX: 3.5, radiusZ: 2.6, swimSpeed: 0.76, driftSpeedZ: -1.8, phase: 3.1, depthY: -0.23, isFlyingFish: true, scale: 1.98, leapPeriod: 4.4, leapOffset: 0.4 },
    { baseDz: 22, schoolCenterX: 3.3, radiusX: 2.9, radiusZ: 2.1, swimSpeed: 0.84, driftSpeedZ: -1.7, phase: 3.9, depthY: -0.25, isFlyingFish: false, scale: 2.05, leapPeriod: 6.2, leapOffset: 4.6 },
    { baseDz: 27, schoolCenterX: -1.4, radiusX: 3.6, radiusZ: 2.8, swimSpeed: 0.74, driftSpeedZ: 1.7, phase: 4.6, depthY: -0.21, isFlyingFish: true, scale: 2.04, leapPeriod: 4.8, leapOffset: 2.8 },
    { baseDz: 30, schoolCenterX: 1.6, radiusX: 3.8, radiusZ: 2.9, swimSpeed: 0.72, driftSpeedZ: 1.6, phase: 5.3, depthY: -0.24, isFlyingFish: false, scale: 2.12, leapPeriod: 5.8, leapOffset: 5.1 },
    { baseDz: 34, schoolCenterX: -4.6, radiusX: 3.4, radiusZ: 2.5, swimSpeed: 0.79, driftSpeedZ: -1.6, phase: 1.2, depthY: -0.22, isFlyingFish: false, scale: 2.08, leapPeriod: 5.5, leapOffset: 1.5 },
    { baseDz: 38, schoolCenterX: 4.8, radiusX: 3.5, radiusZ: 2.7, swimSpeed: 0.77, driftSpeedZ: 1.6, phase: 2.9, depthY: -0.20, isFlyingFish: true, scale: 1.98, leapPeriod: 4.5, leapOffset: 3.7 },
  ];

  for (const fs of fishSpecs) {
    const built = createSculpted3DBiolumFish(
      sharedFishGeos,
      fs.isFlyingFish ? flyingFishScaleTex : doradoScaleTex,
      photoKoiTex,
      finMembraneTex,
      fs.isFlyingFish,
      fs.phase,
      disposables
    );
    built.root.scale.setScalar(fs.scale);
    built.root.renderOrder = 2;
    group.add(built.root);

    biolumFishes.push({
      ...built,
      baseDz: fs.baseDz,
      schoolCenterX: fs.schoolCenterX,
      radiusX: fs.radiusX,
      radiusZ: fs.radiusZ,
      swimSpeed: fs.swimSpeed,
      driftSpeedZ: fs.driftSpeedZ,
      phase: fs.phase,
      depthY: fs.depthY,
      isFlyingFish: fs.isFlyingFish,
      leapPeriod: fs.leapPeriod,
      leapOffset: fs.leapOffset,
      leapDuration: fs.isFlyingFish ? 1.55 : 1.25,
      leapHeight: fs.isFlyingFish ? 1.35 : 0.95,
    });
  }

  // ============================================================================
  // 3. 4 ARTICULATED 3D PULSING BIOLUMINESCENT JELLYFISH
  // ============================================================================
  const jellyfishes: JellyfishRig[] = [];
  const jellySpecs = [
    { baseDz: 16, baseX: -5.8, radiusX: 1.5, radiusZ: 1.3, driftSpeed: 0.35, phase: 0.5, depthY: -0.36, isViolet: false, scale: 1.48 },
    { baseDz: 24, baseX: 6.2, radiusX: 1.6, radiusZ: 1.4, driftSpeed: 0.32, phase: 2.1, depthY: -0.40, isViolet: true, scale: 1.54 },
    { baseDz: 32, baseX: -5.4, radiusX: 1.5, radiusZ: 1.3, driftSpeed: 0.38, phase: 3.8, depthY: -0.38, isViolet: true, scale: 1.44 },
    { baseDz: 40, baseX: 5.8, radiusX: 1.7, radiusZ: 1.5, driftSpeed: 0.30, phase: 5.2, depthY: -0.38, isViolet: false, scale: 1.50 },
  ];

  for (const js of jellySpecs) {
    const built = createSculpted3DJellyfish(
      whaleSkinTex,
      js.isViolet,
      js.phase,
      disposables
    );
    built.root.scale.setScalar(js.scale);
    built.root.renderOrder = 2;
    group.add(built.root);

    jellyfishes.push({
      ...built,
      baseDz: js.baseDz,
      baseX: js.baseX,
      radiusX: js.radiusX,
      radiusZ: js.radiusZ,
      driftSpeed: js.driftSpeed,
      phase: js.phase,
      depthY: js.depthY,
    });
  }

  // ============================================================================
  // 4. EXPANDING WATER SPLASH RINGS & SPRAY DROPLETS FOR WHALE BREACHES
  // ============================================================================
  const splashGeo = new THREE.PlaneGeometry(17.5, 17.5, 1, 1);
  splashGeo.rotateX(-Math.PI / 2);
  disposables.push(splashGeo);

  const splashes: SplashEffect[] = [];
  for (let i = 0; i < 4; i++) {
    const ringMat = createSplashRingMaterial();
    const ringMesh = new THREE.Mesh(splashGeo, ringMat);
    ringMesh.visible = false;
    ringMesh.renderOrder = 3;
    group.add(ringMesh);

    const spraySys = createSplashSpraySystem();
    spraySys.points.visible = false;
    group.add(spraySys.points);

    disposables.push(ringMat, spraySys.geometry, spraySys.material);
    splashes.push({
      ringMesh,
      ringMat,
      sprayPoints: spraySys.points,
      sprayMat: spraySys.material,
      active: false,
      startTime: -10,
    });
  }

  let nextSplashIdx = 0;
  const triggerSplash = (
    x: number,
    y: number,
    z: number,
    elapsed: number,
    scaleMultiplier = 1.0
  ) => {
    const sp = splashes[nextSplashIdx];
    nextSplashIdx = (nextSplashIdx + 1) % splashes.length;
    sp.active = true;
    sp.startTime = elapsed;
    sp.ringMesh.position.set(x, y + 0.05, z);
    sp.ringMesh.scale.setScalar(scaleMultiplier);
    sp.ringMesh.visible = true;
    sp.sprayPoints.position.set(x, y + 0.06, z);
    sp.sprayPoints.scale.setScalar(scaleMultiplier);
    sp.sprayPoints.visible = true;
  };

  // ============================================================================
  // 5. SUBSURFACE BIOLUMINESCENT PLANKTON FIELD
  // ============================================================================
  const plankton = createUnderwaterPlanktonField();
  group.add(plankton.points);
  disposables.push(plankton.geometry, plankton.material);

  const sampleCorridorDz = (baseDz: number, speedZ: number, elapsed: number) => {
    const shifted =
      (((baseDz - elapsed * speedZ) % CORRIDOR_SPAN) + CORRIDOR_SPAN) %
      CORRIDOR_SPAN;
    return CORRIDOR_NEAR_Z + shifted;
  };

  const update = (
    cameraZ: number,
    cosmosFactor: number,
    elapsed: number
  ) => {
    const vis = smoothstep(0.05, 0.35, cosmosFactor);
    group.visible = vis > 0.005;
    if (!group.visible) return;

    const baseWaterY = getWaterSurfaceY(cameraZ - 26);
    const centerCamX = getPathCenterX(cameraZ - 32);

    plankton.points.position.set(centerCamX, baseWaterY, cameraZ - 8);
    plankton.material.uniforms.uTime.value = elapsed;
    plankton.material.uniforms.uOpacity.value = vis * 0.90;

    // ------------------------------------------------------------------------
    // A. UPDATE 3D ARTICULATED BIOLUMINESCENT HUMPBACK WHALES
    // ------------------------------------------------------------------------
    const dt = 0.08;
    for (let i = 0; i < whales.length; i++) {
      const w = whales[i];

      const evalWhalePos = (timeVal: number) => {
        const dz = sampleCorridorDz(w.baseDz, w.swimSpeedZ, timeVal);
        const worldZ = cameraZ - dz;
        const riverCx = getPathCenterX(worldZ);
        const orbitT = timeVal * w.orbitSpeed + w.phase;
        const ox =
          Math.cos(orbitT) * w.radiusX +
          Math.sin(orbitT * 1.7) * (w.radiusX * 0.22);
        const oz =
          Math.sin(orbitT * 0.75) * w.radiusZ +
          Math.cos(orbitT * 1.3) * (w.radiusZ * 0.18);
        return {
          x: riverCx + w.baseCenterX + ox,
          z: worldZ + oz,
          dz,
        };
      };

      const pNow = evalWhalePos(elapsed);
      const pNext = evalWhalePos(elapsed + dt);
      const pLater = evalWhalePos(elapsed + dt * 2.0);

      const corridorFade =
        smoothstep(CORRIDOR_NEAR_Z - 1.5, CORRIDOR_NEAR_Z + 4.5, pNow.dz) *
        (1.0 -
          smoothstep(
            CORRIDOR_NEAR_Z + CORRIDOR_SPAN - 9.0,
            CORRIDOR_NEAR_Z + CORRIDOR_SPAN,
            pNow.dz
          ));

      const waterY = getWaterSurfaceY(pNow.z);

      let dx = pNext.x - pNow.x;
      let dzStep = pNext.z - pNow.z;
      if (Math.abs(dzStep) > CORRIDOR_SPAN * 0.4) {
        dzStep = -w.swimSpeedZ * dt;
      }
      const yawNow = Math.atan2(-dx, -dzStep);

      let dx2 = pLater.x - pNext.x;
      let dzStep2 = pLater.z - pNext.z;
      if (Math.abs(dzStep2) > CORRIDOR_SPAN * 0.4) {
        dzStep2 = -w.swimSpeedZ * dt;
      }
      const yawNext = Math.atan2(-dx2, -dzStep2);
      let yawDelta = yawNext - yawNow;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      const turnRate = Math.max(-0.8, Math.min(0.8, yawDelta / dt));

      // Natural shallow surface-skimming cruise so dorsal ridge & blowhole periodically break the water surface
      let breachY = -0.34 + Math.sin(elapsed * 0.85 + w.phase) * 0.16;
      let breachPitch = Math.cos(elapsed * 0.85 + w.phase) * 0.06;
      let breachRoll = 0;
      let breachIntensity = 0;
      let dorsalArch = 0;
      let flipperSpread = 0;

      if (w.canBreach) {
        const cycleT =
          (((elapsed + w.breachOffset) % w.breachPeriod) + w.breachPeriod) %
          w.breachPeriod;
        const inBreach = cycleT < w.breachDuration;

        if (inBreach) {
          const j = cycleT / w.breachDuration;
          // 3-phase ballistic Humpback Whale breach:
          // Phase 1 (j: 0 -> 0.18): Deep dive gather & powerful tail-fluke thrust
          // Phase 2 (j: 0.18 -> 0.56): Explosive 68-degree steep breakout & soaring ballistic apex
          // Phase 3 (j: 0.56 -> 1.0): Mid-air barrel roll, dorsal spine arch & heavy lateral/back splash-down
          if (j < 0.16) {
            const prep = Math.sin((j / 0.16) * Math.PI);
            breachY = -0.34 - prep * 0.55;
            breachPitch = -prep * 0.22 + (j / 0.16) * 0.48;
            breachIntensity = (j / 0.16) * 0.25;
          } else {
            const uAir = (j - 0.16) / 0.84;
            // Asymmetric ballistic trajectory: rapid thrust upward, graceful hang-time near apex, heavy gravity descent
            const ballisticArc = Math.sin(Math.pow(uAir, 0.84) * Math.PI);
            breachIntensity = ballisticArc;
            breachY = -0.42 + ballisticArc * (w.breachHeight + 0.42);

            // Pitch transitions from steep +1.16 rad (66.5 deg nose-up breakout) -> arched apex -> -0.52 rad back/flank entry
            breachPitch = THREE.MathUtils.lerp(1.16, -0.54, Math.pow(uAir, 1.08));

            // Authentic Humpback mid-air axial twist (110-degree barrel roll onto flank/back)
            const rollCurve = smoothstep(0.12, 0.88, uAir);
            breachRoll = rollCurve * 1.85 * w.rollDir * Math.sin(uAir * Math.PI * 0.92);

            // Mid-air dorsal spine arch & wide pectoral wing spread
            dorsalArch = Math.sin(uAir * Math.PI) * 0.36;
            flipperSpread = Math.sin(uAir * Math.PI) * 0.58;
          }

          if (!w.lastInBreach && vis > 0.20 && corridorFade > 0.20) {
            triggerSplash(pNow.x, waterY, pNow.z, elapsed, 1.25);
          }
          if (
            j > 0.73 &&
            j - 0.022 <= 0.73 &&
            vis > 0.20 &&
            corridorFade > 0.20
          ) {
            triggerSplash(pNow.x, waterY, pNow.z, elapsed, 1.55);
          }
        }
        w.lastInBreach = inBreach;
      }

      w.root.position.set(pNow.x, waterY + breachY, pNow.z);
      const bankRoll = -turnRate * 0.35 + breachRoll;
      w.root.rotation.set(breachPitch, yawNow, bankRoll, 'YXZ');

      const swimFreq = 2.15 + breachIntensity * 1.25;
      const swimWave = elapsed * swimFreq + w.phase * 3.0;
      const flukeAmp = 0.24 + breachIntensity * 0.16;

      w.midBodyPivot.rotation.x =
        Math.sin(swimWave) * (flukeAmp * 0.52) - dorsalArch * 0.65;
      w.midBodyPivot.rotation.y = -turnRate * 0.28;

      w.pedunclePivot.rotation.x =
        Math.sin(swimWave - 0.85) * (flukeAmp * 0.78) - dorsalArch * 0.85;
      w.pedunclePivot.rotation.y = -turnRate * 0.34;

      w.flukePivot.rotation.x =
        Math.sin(swimWave - 1.65) * (flukeAmp * 1.12) - dorsalArch * 0.45;

      const flipperSweep =
        Math.sin(swimWave - 0.4) * 0.22 + flipperSpread;
      w.leftFlipperPivot.rotation.z = -flipperSweep;
      w.leftFlipperPivot.rotation.y = Math.cos(swimWave) * 0.12 - flipperSpread * 0.25;
      w.rightFlipperPivot.rotation.z = flipperSweep;
      w.rightFlipperPivot.rotation.y = -Math.cos(swimWave) * 0.12 + flipperSpread * 0.25;

      const actorAlpha = vis * corridorFade;
      for (const mat of w.materials) {
        mat.uniforms.uTime.value = elapsed;
        mat.uniforms.uOpacity.value = actorAlpha;
        mat.uniforms.uWaterY.value = waterY;
      }

      w.runoffPoints.visible = breachIntensity > 0.08;
      w.runoffMat.uniforms.uTime.value = elapsed;
      w.runoffMat.uniforms.uBreachIntensity.value = smoothstep(0.08, 0.45, breachIntensity);
      w.runoffMat.uniforms.uOpacity.value = actorAlpha;

      w.glowPoolMesh.position.set(pNow.x, waterY + 0.03, pNow.z);
      w.glowPoolMat.uniforms.uTime.value = elapsed + w.phase;
      w.glowPoolMat.uniforms.uIntensity.value =
        actorAlpha * (0.52 + breachIntensity * 0.46);
    }

    // ------------------------------------------------------------------------
    // B. UPDATE 3D KOI-RIGGED BIOLUMINESCENT DORADO & FLYING FISH
    // ------------------------------------------------------------------------
    for (let i = 0; i < biolumFishes.length; i++) {
      const f = biolumFishes[i];

      const evalFishPos = (timeVal: number) => {
        const dz = sampleCorridorDz(f.baseDz, f.driftSpeedZ, timeVal);
        const worldZ = cameraZ - dz;
        const riverCx = getPathCenterX(worldZ);
        const t = timeVal * f.swimSpeed + f.phase;
        const ox =
          Math.cos(t) * f.radiusX + Math.sin(t * 1.7) * (f.radiusX * 0.28);
        const oz =
          Math.sin(t * 0.75) * f.radiusZ +
          Math.cos(t * 1.4) * (f.radiusZ * 0.24);
        return {
          x: riverCx + f.schoolCenterX + ox,
          z: worldZ + oz,
          dz,
        };
      };

      const pNow = evalFishPos(elapsed);
      const pNext = evalFishPos(elapsed + 0.05);

      const corridorFade =
        smoothstep(CORRIDOR_NEAR_Z, CORRIDOR_NEAR_Z + 7.0, pNow.dz) *
        (1.0 -
          smoothstep(
            CORRIDOR_NEAR_Z + CORRIDOR_SPAN - 12.0,
            CORRIDOR_NEAR_Z + CORRIDOR_SPAN,
            pNow.dz
          ));

      const waterY = getWaterSurfaceY(pNow.z);

      let dx = pNext.x - pNow.x;
      let dzStep = pNext.z - pNow.z;
      if (Math.abs(dzStep) > CORRIDOR_SPAN * 0.4) {
        dzStep = -f.driftSpeedZ * 0.05;
      }
      const yaw = Math.atan2(-dx, -dzStep);

      const leapCycle =
        (((elapsed + f.leapOffset) % f.leapPeriod) + f.leapPeriod) %
        f.leapPeriod;
      let jumpY = 0;
      let jumpPitch = 0;
      let jumpRoll = 0;
      let isLeaping = false;

      if (leapCycle < f.leapDuration) {
        isLeaping = true;
        const j = leapCycle / f.leapDuration;
        const jumpArc = Math.sin(j * Math.PI);
        jumpY = jumpArc * f.leapHeight;
        jumpPitch = Math.cos(j * Math.PI) * 0.62;
        jumpRoll = Math.sin(j * Math.PI * 2.0) * 0.16;
      }

      const cruiseBob = Math.sin(elapsed * 2.4 + f.phase) * 0.04;
      f.root.position.set(pNow.x, waterY + f.depthY + cruiseBob + jumpY, pNow.z);
      f.root.rotation.set(jumpPitch, yaw, jumpRoll, 'YXZ');

      const wFreq = isLeaping ? 15.0 : 8.8;
      const wPhase = elapsed * wFreq + f.phase * 5.0;
      f.midBody.rotation.y = Math.sin(wPhase) * 0.24;
      f.tailGroup.rotation.y = Math.sin(wPhase - 1.1) * 0.42;

      const finPaddle = isLeaping && f.isFlyingFish
        ? Math.sin(elapsed * 24.0 + f.phase) * 0.10
        : Math.sin(wPhase * 0.6) * 0.22;
      f.leftFin.rotation.z = finPaddle;
      f.rightFin.rotation.z = -finPaddle;

      const fishAlpha = vis * corridorFade;
      for (const mat of f.materials) {
        mat.uniforms.uTime.value = elapsed;
        mat.uniforms.uOpacity.value = fishAlpha;
        mat.uniforms.uWaterY.value = waterY;
      }
    }

    // ------------------------------------------------------------------------
    // C. UPDATE 3D PULSING BIOLUMINESCENT JELLYFISH
    // ------------------------------------------------------------------------
    for (let i = 0; i < jellyfishes.length; i++) {
      const jf = jellyfishes[i];
      const dz = sampleCorridorDz(jf.baseDz, jf.driftSpeed, elapsed);
      const worldZ = cameraZ - dz;
      const riverCx = getPathCenterX(worldZ);

      const corridorFade =
        smoothstep(CORRIDOR_NEAR_Z, CORRIDOR_NEAR_Z + 8.0, dz) *
        (1.0 -
          smoothstep(
            CORRIDOR_NEAR_Z + CORRIDOR_SPAN - 12.0,
            CORRIDOR_NEAR_Z + CORRIDOR_SPAN,
            dz
          ));

      const t = elapsed * 0.45 + jf.phase;
      const wx = riverCx + jf.baseX + Math.cos(t) * jf.radiusX;
      const wz = worldZ + Math.sin(t * 0.8) * jf.radiusZ;
      const waterY = getWaterSurfaceY(wz);

      const pulsePhase = elapsed * 2.2 + jf.phase;
      const pulse = Math.sin(pulsePhase);
      const propSurge = Math.cos(pulsePhase - 0.5) * 0.12;

      jf.root.position.set(wx, waterY + jf.depthY + propSurge, wz);
      jf.root.rotation.set(
        Math.sin(t * 1.3) * 0.18,
        t * 0.4,
        Math.cos(t * 1.1) * 0.16
      );

      const radialScale = 1.0 - pulse * 0.13;
      const verticalScale = 1.0 + pulse * 0.16;
      jf.bellMesh.scale.set(radialScale, verticalScale, radialScale);

      for (let ti = 0; ti < jf.tentacles.length; ti++) {
        const tent = jf.tentacles[ti];
        tent.rotation.x =
          Math.sin(pulsePhase - 0.8 + ti * 0.4) * 0.24 + pulse * 0.12;
        tent.rotation.z = Math.cos(pulsePhase - 0.6 + ti * 0.5) * 0.18;
      }

      jf.material.uniforms.uTime.value = elapsed;
      jf.material.uniforms.uOpacity.value = vis * corridorFade * 0.92;
      jf.material.uniforms.uWaterY.value = waterY;
    }

    // ------------------------------------------------------------------------
    // D. UPDATE EXPANDING SPLASH RINGS & DROPLET FOUNTAINS
    // ------------------------------------------------------------------------
    for (let i = 0; i < splashes.length; i++) {
      const sp = splashes[i];
      if (!sp.active) continue;
      const age = elapsed - sp.startTime;
      if (age > 2.8) {
        sp.active = false;
        sp.ringMesh.visible = false;
        sp.sprayPoints.visible = false;
      } else {
        sp.ringMat.uniforms.uAge.value = age;
        sp.ringMat.uniforms.uOpacity.value = vis * 0.95;
        sp.sprayMat.uniforms.uAge.value = age;
        sp.sprayMat.uniforms.uOpacity.value = vis * 0.96;
      }
    }
  };

  const dispose = () => {
    for (const d of disposables) {
      d.dispose();
    }
  };

  return { group, update, dispose };
}
