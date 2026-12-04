import * as THREE from 'three';
import {
  VALLEY_LOOP_LENGTH,
  createRng,
  getLoopU,
  getPathCenterX,
  getValleyHeight,
  getWaterSurfaceY,
} from './math';
import { createIncenseSmokeMaterial } from './shaders';

export interface EcosystemController {
  group: THREE.Group;
  update: (cameraZ: number, elapsed: number) => void;
  dispose: () => void;
}

interface TexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function createBarkTextures(maxAnisotropy: number): TexturePair {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  cCtx.fillStyle = '#241a13';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  const rng = createRng(1901);
  for (let i = 0; i < 120; i++) {
    const x = rng() * size;
    const w = 2 + rng() * 6;
    const shade = Math.round(22 + rng() * 28);
    cCtx.fillStyle = `rgb(${shade + 10}, ${shade + 3}, ${shade - 4})`;
    cCtx.fillRect(x, 0, w, size);
    const bVal = Math.round(50 + rng() * 150);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(x, 0, w, size);
  }
  for (let i = 0; i < 65; i++) {
    const x = rng() * size;
    const y = rng() * size;
    cCtx.fillStyle =
      rng() > 0.35 ? 'rgba(10, 8, 6, 0.58)' : 'rgba(22, 48, 32, 0.48)';
    cCtx.fillRect(x, y, 6 + rng() * 16, 2 + rng() * 6);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 4);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 4);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

/**
 * Generates a high-detail transparent radial evergreen pine-bough foliage spray texture
 * with hundreds of layered feathery spruce needles and dark branch spines.
 */
function createPineBoughTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const rng = createRng(3319);

  ctx.clearRect(0, 0, size, size);

  // Soft dark evergreen core hub so trunk junction has organic volume
  const hubGrad = ctx.createRadialGradient(half, half, 4, half, half, half * 0.34);
  hubGrad.addColorStop(0, 'rgba(14, 28, 22, 0.98)');
  hubGrad.addColorStop(0.7, 'rgba(18, 36, 28, 0.85)');
  hubGrad.addColorStop(1, 'rgba(18, 36, 28, 0)');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.34, 0, Math.PI * 2);
  ctx.fill();

  // Draw 11 main radial pine boughs with side branchlets and dense individual feathery needles
  const boughCount = 11;
  for (let b = 0; b < boughCount; b++) {
    const baseAngle =
      (b / boughCount) * Math.PI * 2 + (rng() - 0.5) * 0.24;
    const boughLen = half * (0.76 + rng() * 0.2);

    // Dark woody twig spine
    ctx.strokeStyle = 'rgba(26, 20, 14, 0.9)';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.lineTo(
      half + Math.cos(baseAngle) * boughLen * 0.9,
      half + Math.sin(baseAngle) * boughLen * 0.9
    );
    ctx.stroke();

    // Dense needle tufts along the bough and lateral sub-twigs
    const steps = 26;
    for (let s = 2; s <= steps; s++) {
      const t = s / steps;
      const dist = t * boughLen;
      const bx = half + Math.cos(baseAngle) * dist;
      const by = half + Math.sin(baseAngle) * dist;
      const spread = (1.0 - t * 0.62) * 34 + 9;

      for (const side of [-1, 1]) {
        for (let n = 0; n < 3; n++) {
          const nAng =
            baseAngle +
            side * (0.48 + rng() * 0.58) +
            (rng() - 0.5) * 0.22;
          const nLen = spread * (0.55 + rng() * 0.65);
          // Darker inner needles, slightly moonlit spruce tips at outer edges
          const tipLift = t * 18 + rng() * 14;
          const r = Math.round(14 + tipLift * 0.55);
          const g = Math.round(34 + tipLift * 1.15);
          const bl = Math.round(28 + tipLift * 0.95);
          ctx.strokeStyle = `rgba(${r}, ${g}, ${bl}, ${0.86 + rng() * 0.14})`;
          ctx.lineWidth = 1.9 + rng() * 1.8;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(
            bx + Math.cos(nAng) * nLen,
            by + Math.sin(nAng) * nLen
          );
          ctx.stroke();
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates weathered mossy ashlar stonework for the arched stone footbridge.
 */
function createMossyBridgeStoneTextures(maxAnisotropy: number): TexturePair {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  cCtx.fillStyle = '#242b36';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  const rng = createRng(7411);
  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y0 = r * rowH;
    const cols = 4 + (r % 2);
    const colW = size / cols;
    const offset = (r % 2) * (colW * 0.5);

    for (let c = -1; c <= cols; c++) {
      const x0 = c * colW + offset;
      const tone = 30 + Math.round(rng() * 24);
      cCtx.fillStyle = `rgb(${tone}, ${tone + 5}, ${tone + 11})`;
      cCtx.fillRect(x0 + 3, y0 + 3, colW - 6, rowH - 6);

      const bv = 135 + Math.round(rng() * 65);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x0 + 3, y0 + 3, colW - 6, rowH - 6);

      for (let s = 0; s < 14; s++) {
        cCtx.fillStyle =
          rng() > 0.5 ? 'rgba(12, 16, 22, 0.42)' : 'rgba(68, 82, 98, 0.22)';
        cCtx.beginPath();
        cCtx.arc(
          x0 + 6 + rng() * (colW - 12),
          y0 + 6 + rng() * (rowH - 12),
          2 + rng() * 5,
          0,
          Math.PI * 2
        );
        cCtx.fill();
      }
    }

    cCtx.fillStyle = 'rgba(10, 14, 20, 0.88)';
    cCtx.fillRect(0, y0, size, 4);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(0, y0, size, 4);
  }

  for (let m = 0; m < 58; m++) {
    const mx = rng() * size;
    const my = rng() * size;
    const mr = 12 + rng() * 28;
    const g = cCtx.createRadialGradient(mx, my, 0, mx, my, mr);
    g.addColorStop(0, 'rgba(26, 62, 38, 0.62)');
    g.addColorStop(1, 'rgba(26, 62, 38, 0)');
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.arc(mx, my, mr, 0, Math.PI * 2);
    cCtx.fill();
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.5, 2.5);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.5, 2.5);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

/**
 * Generates organic stratified mossy basalt cliff texture (zero brick/mortar lines!)
 * for the monumental natural rock arch in the Mirror Sanctuary Lake.
 */
function createNaturalBasaltTextures(maxAnisotropy: number): TexturePair {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  cCtx.fillStyle = '#1b222e';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  const rng = createRng(9931);
  // Organic wavy sedimentary / volcanic basalt rock striations
  for (let i = 0; i < 95; i++) {
    const y = rng() * size;
    const h = 4 + rng() * 18;
    const shade = 20 + Math.round(rng() * 30);
    cCtx.strokeStyle = `rgba(${shade}, ${shade + 6}, ${shade + 14}, 0.55)`;
    cCtx.lineWidth = h;
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.bezierCurveTo(
      size * 0.3,
      y + (rng() - 0.5) * 34,
      size * 0.7,
      y + (rng() - 0.5) * 34,
      size,
      y
    );
    cCtx.stroke();

    const bv = 55 + Math.round(rng() * 145);
    bCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.45)`;
    bCtx.lineWidth = h * 0.8;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.bezierCurveTo(
      size * 0.3,
      y + (rng() - 0.5) * 28,
      size * 0.7,
      y + (rng() - 0.5) * 28,
      size,
      y
    );
    bCtx.stroke();
  }

  // Dark weathered fissures & crevices
  for (let i = 0; i < 60; i++) {
    const x = rng() * size;
    const y = rng() * size;
    cCtx.strokeStyle = 'rgba(7, 10, 15, 0.72)';
    cCtx.lineWidth = 1.5 + rng() * 3.5;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x + (rng() - 0.5) * 85, y + (rng() - 0.5) * 45);
    cCtx.stroke();

    bCtx.strokeStyle = '#181818';
    bCtx.lineWidth = 2.5;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + (rng() - 0.5) * 85, y + (rng() - 0.5) * 45);
    bCtx.stroke();
  }

  // Rich damp forest moss & emerald lichen blankets
  for (let m = 0; m < 65; m++) {
    const mx = rng() * size;
    const my = rng() * size;
    const mr = 14 + rng() * 36;
    const g = cCtx.createRadialGradient(mx, my, 0, mx, my, mr);
    g.addColorStop(0, 'rgba(24, 58, 36, 0.58)');
    g.addColorStop(1, 'rgba(24, 58, 36, 0)');
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.arc(mx, my, mr, 0, Math.PI * 2);
    cCtx.fill();
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(9.0, 3.5);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(9.0, 3.5);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createLilyPadTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;

  const g = ctx.createRadialGradient(half, half, 4, half, half, half);
  g.addColorStop(0, '#2e5938');
  g.addColorStop(0.55, '#1d442a');
  g.addColorStop(0.88, '#143220');
  g.addColorStop(1, '#224529');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(86, 138, 92, 0.30)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.lineTo(half + Math.cos(a) * half, half + Math.sin(a) * half);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWarmGlowSpriteTex(): THREE.CanvasTexture {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, 'rgba(255, 236, 186, 0.9)');
  g.addColorStop(0.32, 'rgba(255, 172, 74, 0.44)');
  g.addColorStop(1, 'rgba(255, 120, 32, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Merges an array of indexed or non-indexed BufferGeometries into one static BufferGeometry.
 */
function mergeSimpleGeometries(
  geos: THREE.BufferGeometry[]
): THREE.BufferGeometry {
  let totalVerts = 0;
  const normalized = geos.map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g.clone();
    if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
    if (!nonIdx.attributes.uv) {
      const count = nonIdx.attributes.position.count;
      nonIdx.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(count * 2), 2)
      );
    }
    totalVerts += nonIdx.attributes.position.count;
    return nonIdx;
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (const g of normalized) {
    const count = g.attributes.position.count;
    positions.set(
      (g.attributes.position as THREE.BufferAttribute).array as Float32Array,
      offset * 3
    );
    normals.set(
      (g.attributes.normal as THREE.BufferAttribute).array as Float32Array,
      offset * 3
    );
    uvs.set(
      (g.attributes.uv as THREE.BufferAttribute).array as Float32Array,
      offset * 2
    );
    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return merged;
}

/**
 * Builds a photorealistic multi-tiered feathered conifer canopy made of 11 gently drooping
 * cupped bough discs + 2 crossed crown spire cards mapped to our transparent pine-needle texture.
 */
function createFeatheredConiferCanopyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const tierCount = 15;

  for (let i = 0; i < tierCount; i++) {
    const t = i / (tierCount - 1); // 0 bottom -> 1 spire tip
    const radius = THREE.MathUtils.lerp(4.0, 0.72, Math.pow(t, 0.85));
    const yBase = 2.4 + t * 11.6;
    // Steeper conifer bough slope overlaps the tier below so level & canyon-floor views show dense evergreen boughs
    const droopDepth = radius * 0.58;

    const disc = new THREE.CircleGeometry(radius, 12);
    disc.rotateX(-Math.PI / 2);
    const pos = disc.attributes.position as THREE.BufferAttribute;
    const uvs = disc.attributes.uv as THREE.BufferAttribute;
    const rotAngle = i * 1.18;
    const cosR = Math.cos(rotAngle);
    const sinR = Math.sin(rotAngle);

    for (let v = 0; v < pos.count; v++) {
      const x0 = pos.getX(v);
      const z0 = pos.getZ(v);
      const rNorm = Math.min(1, Math.hypot(x0, z0) / radius);
      const ang = Math.atan2(z0, x0);
      const wave = Math.sin(ang * 5.0 + i * 1.7) * 0.2 * rNorm;
      const y = yBase - Math.pow(rNorm, 1.15) * droopDepth + wave;
      const xr = x0 * cosR - z0 * sinR;
      const zr = x0 * sinR + z0 * cosR;
      pos.setXYZ(v, xr, y, zr);

      uvs.setXY(v, 0.5 + x0 / (radius * 2), 0.5 + z0 / (radius * 2));
    }
    disc.computeVertexNormals();
    parts.push(disc);
  }

  // Two vertical crossed crown cards spanning upper-mid canopy to eliminate any edge-on thinness
  for (let c = 0; c < 2; c++) {
    const card = new THREE.PlaneGeometry(3.4, 8.2);
    card.rotateY((c * Math.PI) / 2 + 0.4);
    card.translate(0, 10.6, 0);
    parts.push(card);
  }

  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Creates a notched floating water-lily pad geometry resting flat on XZ plane.
 */
function createLilyPadGeometry(): THREE.BufferGeometry {
  const segs = 22;
  const geo = new THREE.CircleGeometry(0.55, segs, 0.24, Math.PI * 2 - 0.48);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const curl = Math.pow(r / 0.55, 3.0) * 0.032;
    pos.setY(i, curl);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a multi-petal moonlit lotus blossom geometry (2 cupped petal whorls).
 */
function createLotusBloomGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // 3 lush cupped petal whorls (outer reflexed, middle cupped, inner upright) + raised seedpod core
  const rings = [
    { count: 9, tilt: 1.12, scale: 1.18, yOff: 0.09 },
    { count: 7, tilt: 0.68, scale: 0.92, yOff: 0.12 },
    { count: 5, tilt: 0.34, scale: 0.64, yOff: 0.13 },
  ];
  for (let r = 0; r < rings.length; r++) {
    const cfg = rings[r];
    for (let i = 0; i < cfg.count; i++) {
      const a = (i / cfg.count) * Math.PI * 2 + r * 0.42;
      const petal = new THREE.SphereGeometry(0.088 * cfg.scale, 6, 6);
      petal.scale(0.62, 1.95, 0.3);
      petal.translate(0, cfg.yOff * cfg.scale, 0);
      petal.rotateX(cfg.tilt);
      petal.rotateY(a);
      parts.push(petal);
    }
  }
  const core = new THREE.CylinderGeometry(0.055, 0.032, 0.09, 7);
  core.translate(0, 0.06, 0);
  parts.push(core);
  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Creates an organic lakeside reed cluster geometry with softly bending blades.
 */
function createReedClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rng = createRng(6011);
  for (let i = 0; i < 6; i++) {
    const h = 1.35 + rng() * 1.1;
    const blade = new THREE.ConeGeometry(0.038, h, 4, 3);
    blade.translate(0, h * 0.5, 0);
    const pos = blade.attributes.position as THREE.BufferAttribute;
    const bendX = (rng() - 0.5) * 0.55;
    const bendZ = (rng() - 0.5) * 0.55;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      const t = y / h;
      pos.setX(v, pos.getX(v) + bendX * t * t);
      pos.setZ(v, pos.getZ(v) + bendZ * t * t);
    }
    blade.translate((rng() - 0.5) * 0.3, 0, (rng() - 0.5) * 0.3);
    blade.computeVertexNormals();
    parts.push(blade);
  }
  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Creates a sculpted multi-cap woodland mushroom cluster geometry (5 delicate curved stems + organic domed caps)
 * for subtle nocturnal bioluminescent clusters along dark mossy roots in the gorge and sanctuary lake.
 */
function createMushroomClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rng = createRng(7193);
  const specs = [
    { x: 0.0, z: 0.0, h: 0.44, r: 0.22, leanX: 0.04, leanZ: 0.02 },
    { x: 0.19, z: 0.11, h: 0.34, r: 0.16, leanX: 0.16, leanZ: 0.09 },
    { x: -0.17, z: 0.14, h: 0.29, r: 0.14, leanX: -0.14, leanZ: 0.11 },
    { x: 0.08, z: -0.18, h: 0.25, r: 0.12, leanX: 0.08, leanZ: -0.14 },
    { x: -0.14, z: -0.12, h: 0.2, r: 0.1, leanX: -0.11, leanZ: -0.09 },
  ];

  for (const s of specs) {
    const stem = new THREE.CylinderGeometry(s.r * 0.16, s.r * 0.24, s.h, 6, 3);
    stem.translate(0, s.h * 0.5, 0);
    const sPos = stem.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < sPos.count; v++) {
      const t = sPos.getY(v) / s.h;
      sPos.setX(v, sPos.getX(v) + s.leanX * t * t);
      sPos.setZ(v, sPos.getZ(v) + s.leanZ * t * t);
    }
    stem.translate(s.x, 0, s.z);
    stem.computeVertexNormals();
    parts.push(stem);

    // Organic slightly-flared domed cap
    const cap = new THREE.SphereGeometry(s.r, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62);
    cap.scale(1.0 + (rng() - 0.5) * 0.16, 0.58, 1.0 + (rng() - 0.5) * 0.16);
    cap.translate(s.x + s.leanX, s.h - s.r * 0.12, s.z + s.leanZ);
    cap.computeVertexNormals();
    parts.push(cap);
  }

  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Adds organic weeping moss & ivy vine curtains hanging along an arch underside,
 * keeping full vertical clearance over the central river channel.
 */
function addHangingArchVines(
  parent: THREE.Group,
  vineMat: THREE.MeshStandardMaterial,
  count: number,
  seed: number,
  sampleAnchor: (t: number) => { x: number; y: number; z: number; maxLen: number }
): void {
  const rng = createRng(seed);
  const parts: THREE.BufferGeometry[] = [];

  // Organic clustered weeping moss & ivy curtains (irregularly grouped drapes, never evenly spaced sticks!)
  const clusterCount = Math.max(4, Math.floor(count / 3));
  for (let c = 0; c < clusterCount; c++) {
    const baseT = Math.max(
      0.04,
      Math.min(0.96, (c + 0.5) / clusterCount + (rng() - 0.5) * 0.08)
    );
    const strandsInCluster = 2 + Math.floor(rng() * 3);
    for (let s = 0; s < strandsInCluster; s++) {
      const t = Math.max(0.02, Math.min(0.98, baseT + (rng() - 0.5) * 0.065));
      const anchor = sampleAnchor(t);
      const len = anchor.maxLen * (0.35 + rng() * 0.65);
      if (len < 0.75) continue;

      const stem = new THREE.CylinderGeometry(0.018, 0.045, len, 5, 4);
      stem.translate(0, -len * 0.5, 0);
      const pos = stem.attributes.position as THREE.BufferAttribute;
      const swayX = (rng() - 0.5) * 0.42;
      const swayZ = (rng() - 0.5) * 0.34;
      for (let v = 0; v < pos.count; v++) {
        const dropT = -pos.getY(v) / len;
        pos.setX(v, pos.getX(v) + Math.sin(dropT * Math.PI * 1.2) * swayX);
        pos.setZ(v, pos.getZ(v) + Math.sin(dropT * Math.PI) * swayZ);
      }
      stem.translate(anchor.x, anchor.y, anchor.z);
      stem.computeVertexNormals();
      parts.push(stem);

      // Rich layered foliage tufts denser near the rock root and tapering organically downward
      const leafCount = Math.max(4, Math.floor(len * 3.1));
      for (let l = 0; l < leafCount; l++) {
        const lt = (l + 0.3) / leafCount;
        const taper = 1.0 - lt * 0.52;
        const leaf = new THREE.OctahedronGeometry((0.15 + rng() * 0.12) * taper, 0);
        leaf.scale(1.3, 0.72, 1.05);
        leaf.rotateY(rng() * Math.PI * 2);
        leaf.rotateZ((rng() - 0.5) * 0.9);
        leaf.translate(
          anchor.x + Math.sin(lt * Math.PI * 1.2) * swayX + (rng() - 0.5) * 0.24 * taper,
          anchor.y - lt * len,
          anchor.z + Math.sin(lt * Math.PI) * swayZ + (rng() - 0.5) * 0.24 * taper
        );
        parts.push(leaf);
      }
    }
  }

  if (parts.length > 0) {
    const merged = mergeSimpleGeometries(parts);
    parts.forEach((p) => p.dispose());
    parent.add(new THREE.Mesh(merged, vineMat));
  }
}

/**
 * Builds a handcrafted weathered mossy stone river lantern (Tōrō-inspired carved granite pedestal,
 * warm glowing paper firebox, flaring stone pagoda roof & lotus finial).
 */
function createStoneGardenLantern(
  stoneMat: THREE.MeshStandardMaterial,
  darkStoneMat: THREE.MeshStandardMaterial,
  lanternGlassMat: THREE.MeshStandardMaterial,
  glowTex: THREE.CanvasTexture
): THREE.Group {
  const g = new THREE.Group();

  // Wide seated mossy plinth sunk slightly into the embankment
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.58, 0.65, 6),
    darkStoneMat
  );
  base.position.y = 0.22;
  g.add(base);

  // Carved tapered stone pillar
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.24, 1.18, 6),
    stoneMat
  );
  shaft.position.y = 1.08;
  g.add(shaft);

  // Middle carved platform (Chūdai)
  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.24, 0.26, 6),
    darkStoneMat
  );
  platform.position.y = 1.78;
  g.add(platform);

  // Warm candlelit paper firebox core
  const firebox = new THREE.Mesh(
    new THREE.CylinderGeometry(0.27, 0.25, 0.46, 6),
    lanternGlassMat
  );
  firebox.position.y = 2.12;
  g.add(firebox);

  // 4 slender carved corner mullions framing the glowing chamber
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const mullion = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.48, 0.06),
      darkStoneMat
    );
    mullion.position.set(Math.cos(ang) * 0.27, 2.12, Math.sin(ang) * 0.27);
    g.add(mullion);
  }

  // Flaring weathered stone pagoda roof (Kasa) + lotus finial (Hōju)
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(0.68, 0.42, 6),
    stoneMat
  );
  roof.position.y = 2.54;
  g.add(roof);

  const finial = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 7, 6),
    darkStoneMat
  );
  finial.scale.set(1, 1.35, 1);
  finial.position.y = 2.82;
  g.add(finial);

  const haloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffc670,
    transparent: true,
    opacity: 0.64,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.y = 2.14;
  halo.scale.set(2.4, 2.4, 1);
  g.add(halo);

  return g;
}

/**
 * Builds the mossy arched stone footbridge spanning the Zone 1 Moonlit Headwaters,
 * with solid spandrel masonry piers and flanking embankment walls grounded seamlessly into both hillsides.
 */
function createMossyStoneBridge(
  stoneMat: THREE.MeshStandardMaterial,
  darkStoneMat: THREE.MeshStandardMaterial,
  ironMat: THREE.MeshStandardMaterial,
  lanternGlassMat: THREE.MeshStandardMaterial,
  vineMat: THREE.MeshStandardMaterial,
  glowTex: THREE.CanvasTexture
): THREE.Group {
  const bridge = new THREE.Group();
  const halfSpan = 13.8;
  const archCrownY = 9.0;
  const deckWidth = 3.4;

  // Smooth extruded stone arch & solid spandrel masonry wall (grounded down to y = -6.5 on both banks!)
  const shape = new THREE.Shape();
  // Outer top road profile curving gracefully over the crown and running out into both mossy banks
  shape.moveTo(-24.0, 5.2);
  shape.quadraticCurveTo(-13.5, 8.2, 0.0, archCrownY + 1.55);
  shape.quadraticCurveTo(13.5, 8.2, 24.0, 5.2);
  // Right bank deep foundation
  shape.lineTo(24.0, -6.5);
  shape.lineTo(halfSpan, -6.5);
  // Inner semicircular arch opening (right bank -> crown -> left bank)
  const archSteps = 28;
  for (let i = 0; i <= archSteps; i++) {
    const ang = (i / archSteps) * Math.PI;
    const ax = Math.cos(ang) * halfSpan;
    const ay = Math.sin(ang) * archCrownY;
    shape.lineTo(ax, ay);
  }
  // Left bank deep foundation
  shape.lineTo(-halfSpan, -6.5);
  shape.lineTo(-24.0, -6.5);
  shape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: deckWidth,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.12,
    bevelSegments: 2,
  });
  bodyGeo.translate(0, 0, -deckWidth * 0.5);
  // Scale UVs cleanly so stone masonry courses tile realistically across the whole bridge face
  const bUv = bodyGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < bUv.count; i++) {
    bUv.setXY(i, bUv.getX(i) * 0.08, bUv.getY(i) * 0.08);
  }
  bridge.add(new THREE.Mesh(bodyGeo, stoneMat));

  // Decorative carved keystone & arch ring voussoirs projecting subtly from both faces
  const voussoirs = 15;
  for (let i = 0; i < voussoirs; i++) {
    const t = (i + 0.5) / voussoirs;
    const ang = Math.PI * (1 - t);
    const x = Math.cos(ang) * (halfSpan + 0.35);
    const y = Math.sin(ang) * (archCrownY + 0.35);
    const vBlock = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.92, deckWidth + 0.38),
      darkStoneMat
    );
    vBlock.position.set(x, y, 0);
    vBlock.rotation.z = ang - Math.PI / 2;
    bridge.add(vBlock);
  }

  // Low mossy stone parapet walls & stone coping along both bridge sides
  const parapetSegs = 16;
  for (let i = 0; i < parapetSegs; i++) {
    const t = (i + 0.5) / parapetSegs;
    const x = THREE.MathUtils.lerp(-22.5, 22.5, t);
    // Approximate top deck Y matching quadratic profile
    const normX = Math.abs(x) / 24.0;
    const deckY = archCrownY + 1.55 - normX * normX * (archCrownY + 1.55 - 5.2);
    const slopeZ =
      -Math.sign(x) * normX * 2.0 * ((archCrownY + 1.55 - 5.2) / 24.0);

    for (const sideZ of [-1, 1]) {
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(2.95, 1.05, 0.42),
        darkStoneMat
      );
      wall.position.set(x, deckY + 0.48, sideZ * (deckWidth * 0.5 - 0.16));
      wall.rotation.z = Math.atan(slopeZ);
      bridge.add(wall);
    }
  }

  // 2 Hanging wrought-iron bridge lanterns on left & right parapet posts casting warm amber glow
  for (const xPos of [-6.4, 6.4]) {
    const normX = Math.abs(xPos) / 24.0;
    const yBase =
      archCrownY + 1.55 - normX * normX * (archCrownY + 1.55 - 5.2) + 0.95;

    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 2.35, 8),
      ironMat
    );
    post.position.set(xPos, yBase + 1.05, deckWidth * 0.5 - 0.14);
    bridge.add(post);

    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.72),
      ironMat
    );
    arm.position.set(xPos, yBase + 2.15, deckWidth * 0.5 + 0.18);
    bridge.add(arm);

    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.14, 0.42, 6),
      lanternGlassMat
    );
    glass.position.set(xPos, yBase + 1.84, deckWidth * 0.5 + 0.48);
    bridge.add(glass);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 6), ironMat);
    cap.position.set(xPos, yBase + 2.1, deckWidth * 0.5 + 0.48);
    bridge.add(cap);

    const haloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffc670,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(xPos, yBase + 1.84, deckWidth * 0.5 + 0.48);
    halo.scale.set(2.8, 2.8, 1);
    bridge.add(halo);
  }

  const bridgeLight = new THREE.PointLight(0xffb454, 8.5, 28, 1.5);
  bridgeLight.position.set(0, archCrownY + 1.5, 1.8);
  bridge.add(bridgeLight);

  // Drape organic weeping moss & ivy vines along both outer faces of the bridge arch
  addHangingArchVines(bridge, vineMat, 22, 4111, (t) => {
    const ang = THREE.MathUtils.lerp(0.18, Math.PI - 0.18, t);
    const x = Math.cos(ang) * (halfSpan - 0.2);
    const y = Math.sin(ang) * archCrownY + 0.25;
    const zSide = (Math.floor(t * 22) % 2 === 0 ? 1 : -1) * (deckWidth * 0.5 + 0.08);
    // Shorter near the center crown so boat + camera headroom stay crisp & open
    const centerKeep = Math.abs(Math.cos(ang));
    return { x, y, z: zSide, maxLen: 1.45 + centerKeep * 2.1 };
  });

  return bridge;
}

/**
 * Builds a weathered timber lakeside lantern dock extending seamlessly from the mossy cypress gorge bank.
 */
function createWoodenLanternDock(
  woodMat: THREE.MeshStandardMaterial,
  darkWoodMat: THREE.MeshStandardMaterial,
  ironMat: THREE.MeshStandardMaterial,
  lanternGlassMat: THREE.MeshStandardMaterial,
  glowTex: THREE.CanvasTexture
): THREE.Group {
  const dock = new THREE.Group();
  const deckY = 0.72;
  const dockLength = 11.8;
  const dockWidth = 2.8;

  // Timber pilings driven deep into riverbed and rooted into the right bank
  const pilingXs = [-4.2, -1.6, 1.2, 4.0, 6.8];
  for (const px of pilingXs) {
    for (const pz of [-1.25, 1.25]) {
      const piling = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.17, 5.2, 9),
        darkWoodMat
      );
      piling.position.set(px, deckY - 1.9, pz);
      dock.add(piling);
    }
    const bearer = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.22, dockWidth + 0.2),
      darkWoodMat
    );
    bearer.position.set(px, deckY - 0.16, 0);
    dock.add(bearer);
  }

  for (const pz of [-0.95, 0, 0.95]) {
    const stringer = new THREE.Mesh(
      new THREE.BoxGeometry(dockLength, 0.16, 0.16),
      darkWoodMat
    );
    stringer.position.set(1.3, deckY - 0.08, pz);
    dock.add(stringer);
  }

  const plankCount = 30;
  for (let i = 0; i < plankCount; i++) {
    const px = -4.5 + (i + 0.5) * (dockLength / plankCount);
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.08, dockWidth + ((i % 3) - 1) * 0.08),
      woodMat
    );
    plank.position.set(px, deckY + 0.04, 0);
    dock.add(plank);
  }

  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.11, 3.2, 8),
    darkWoodMat
  );
  post.position.set(-4.2, deckY + 1.55, 1.25);
  dock.add(post);

  const arm = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.09, 0.09),
    darkWoodMat
  );
  arm.position.set(-4.52, deckY + 2.95, 1.25);
  dock.add(arm);

  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.14, 0.44, 6),
    lanternGlassMat
  );
  glass.position.set(-4.84, deckY + 2.62, 1.25);
  dock.add(glass);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.16, 6), ironMat);
  cap.position.set(-4.84, deckY + 2.9, 1.25);
  dock.add(cap);

  const haloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffc670,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(-4.84, deckY + 2.62, 1.25);
  halo.scale.set(3.2, 3.2, 1);
  dock.add(halo);

  const dockLight = new THREE.PointLight(0xffb454, 8.5, 24, 1.55);
  dockLight.position.set(-4.84, deckY + 2.55, 1.25);
  dock.add(dockLight);

  return dock;
}

/**
 * Builds a monumental sculpted natural mossy basalt rock arch spanning the Mirror Sanctuary Lake,
 * using organic stratified volcanic basalt textures (zero brick lines) and massive craggy cliff buttresses.
 */
function createNaturalBasaltArch(
  basaltMat: THREE.MeshStandardMaterial,
  darkBasaltMat: THREE.MeshStandardMaterial,
  vineMat: THREE.MeshStandardMaterial
): THREE.Group {
  const arch = new THREE.Group();

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-25.0, -7.5, 2.2),
    new THREE.Vector3(-18.5, 4.2, 0.8),
    new THREE.Vector3(-12.2, 13.6, -0.4),
    new THREE.Vector3(0.0, 18.0, -0.8),
    new THREE.Vector3(12.2, 14.0, 0.2),
    new THREE.Vector3(18.8, 4.8, 1.1),
    new THREE.Vector3(25.2, -7.5, 2.2),
  ]);

  const tubeGeo = new THREE.TubeGeometry(curve, 44, 3.3, 18, false);
  const pos = tubeGeo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const heightNorm = Math.max(0, Math.min(1, v.y / 18.5));
    const strata =
      Math.sin(v.y * 1.1 + v.x * 0.32) * 0.72 +
      Math.cos(v.x * 0.72 - v.z * 0.9) * 0.54 +
      Math.sin(v.y * 2.4 + v.z * 1.4) * 0.24;
    const baseBulge = (1.0 - heightNorm) * 2.4;
    v.x += Math.sign(v.x) * baseBulge * 0.42 + strata * 0.45;
    v.y += strata * 0.48;
    v.z += Math.sin(v.x * 0.35 + v.y * 0.8) * 0.85 + baseBulge * 0.22;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  tubeGeo.computeVertexNormals();
  arch.add(new THREE.Mesh(tubeGeo, basaltMat));

  // Massive multi-tiered mossy cliff buttresses anchoring both legs seamlessly into the dark sanctuary banks
  const rng = createRng(9317);
  for (const side of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const rockGeo = new THREE.IcosahedronGeometry(3.8 + rng() * 3.2, 2);
      const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < rPos.count; vi++) {
        const rx = rPos.getX(vi);
        const ry = rPos.getY(vi);
        const rz = rPos.getZ(vi);
        const disp =
          1.0 +
          Math.sin(rx * 1.2 + ry * 1.5) * 0.18 +
          Math.cos(rz * 1.8 - rx * 1.1) * 0.1;
        rPos.setXYZ(vi, rx * disp, ry * disp * 0.78, rz * disp);
      }
      rockGeo.computeVertexNormals();
      const rock = new THREE.Mesh(
        rockGeo,
        k % 2 === 0 ? darkBasaltMat : basaltMat
      );
      rock.position.set(
        side * (16.2 + k * 2.4 + (rng() - 0.5) * 2.2),
        -2.2 + k * 1.8,
        (rng() - 0.5) * 5.2
      );
      arch.add(rock);
    }
  }

  // Hanging curtains of ancient weeping sanctuary moss & ivy draped from the high basalt span
  addHangingArchVines(arch, vineMat, 30, 8827, (t) => {
    const pt = curve.getPoint(THREE.MathUtils.lerp(0.18, 0.82, t));
    const sideOffset = ((Math.floor(t * 30) % 2 === 0 ? 1 : -1) * 1.9);
    return {
      x: pt.x,
      y: pt.y - 2.2,
      z: pt.z + sideOffset,
      maxLen: 2.8 + (1.0 - Math.abs(t - 0.5) * 1.4) * 3.4,
    };
  });

  return arch;
}

interface CavernFirefly {
  orb: THREE.Mesh;
  halo: THREE.Sprite;
  baseX: number;
  baseY: number;
  baseZ: number;
  ampX: number;
  ampY: number;
  ampZ: number;
  speed: number;
  phase: number;
}

/**
 * Builds a monumental Firefly-Lit Crystal & Moss Basalt Cavern Grotto arching over the Zone 3 Cypress Gorge,
 * complete with multi-rib sculpted cavern vault, hanging stalactites, glowing quartz crystal clusters,
 * weeping moss curtains, soft bioluminescent PointLights, and a swirling 3D cloud of cavern fireflies.
 */
function createFireflyCavernGrotto(
  basaltMat: THREE.MeshStandardMaterial,
  darkBasaltMat: THREE.MeshStandardMaterial,
  vineMat: THREE.MeshStandardMaterial,
  cyanCrystalMat: THREE.MeshStandardMaterial,
  amberCrystalMat: THREE.MeshStandardMaterial,
  fireflyOrbMat: THREE.MeshStandardMaterial,
  glowTex: THREE.CanvasTexture
): { group: THREE.Group; fireflies: CavernFirefly[] } {
  const cavern = new THREE.Group();
  const rng = createRng(6619);

  // 1. Rugged, organically fused monolithic basalt cavern vault (3 varied craggy arches + cliff buttresses)
  const archCurves: THREE.CatmullRomCurve3[] = [];
  const ribSpecs = [
    { rz: -5.8, crownH: 14.4, halfW: 13.8, tubeR: 3.85 },
    { rz: 0.0, crownH: 15.6, halfW: 14.4, tubeR: 4.35 },
    { rz: 5.8, crownH: 14.2, halfW: 13.6, tubeR: 3.75 },
  ];

  for (let r = 0; r < ribSpecs.length; r++) {
    const spec = ribSpecs[r];
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-spec.halfW - 10.5, -7.8, spec.rz + 0.6),
      new THREE.Vector3(-spec.halfW - 1.2, 3.0, spec.rz + 0.2),
      new THREE.Vector3(-spec.halfW * 0.72, spec.crownH * 0.76, spec.rz - 0.15),
      new THREE.Vector3(0.0, spec.crownH, spec.rz),
      new THREE.Vector3(spec.halfW * 0.72, spec.crownH * 0.74, spec.rz + 0.15),
      new THREE.Vector3(spec.halfW + 1.2, 3.2, spec.rz - 0.2),
      new THREE.Vector3(spec.halfW + 10.5, -7.8, spec.rz - 0.5),
    ]);
    archCurves.push(curve);

    const tubeGeo = new THREE.TubeGeometry(curve, 40, spec.tubeR, 14, false);
    const pos = tubeGeo.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const hNorm = Math.max(0, Math.min(1, v.y / spec.crownH));
      // Craggy stratified volcanic basalt displacement so exterior reads as rough canyon cliff, not smooth tubes
      const strata =
        Math.sin(v.y * 0.95 + v.x * 0.35 + r * 2.1) * 0.92 +
        Math.cos(v.x * 0.62 - v.z * 0.55) * 0.76 +
        Math.sin(v.y * 2.2 + v.z * 1.1) * 0.34;
      const baseSpread = (1.0 - hNorm) * 2.6;
      v.x += Math.sign(v.x) * baseSpread * 0.4 + strata * 0.55;
      v.y += strata * 0.58;
      v.z += Math.sin(v.y * 0.65 + v.x * 0.38) * 1.05;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    tubeGeo.computeVertexNormals();
    cavern.add(new THREE.Mesh(tubeGeo, r === 1 ? basaltMat : darkBasaltMat));
  }

  // Massive craggy rock buttresses blending both cavern shoulders seamlessly into the deep gorge walls
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const rockGeo = new THREE.IcosahedronGeometry(4.2 + rng() * 2.6, 2);
      const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < rPos.count; vi++) {
        const rx = rPos.getX(vi);
        const ry = rPos.getY(vi);
        const rz = rPos.getZ(vi);
        const d =
          1.0 +
          Math.sin(rx * 1.1 + ry * 1.4 + k) * 0.22 +
          Math.cos(rz * 1.6 - rx * 0.9) * 0.14;
        rPos.setXYZ(vi, rx * d * 1.15, ry * d * 0.85, rz * d * 1.25);
      }
      rockGeo.computeVertexNormals();
      const rock = new THREE.Mesh(rockGeo, k % 2 === 0 ? darkBasaltMat : basaltMat);
      rock.position.set(
        side * (16.4 + k * 2.1),
        -1.8 + k * 2.4,
        (rng() - 0.5) * 9.0
      );
      cavern.add(rock);
    }
  }

  // 2. Sculpted jagged basalt stalactites anchored solidly into the arch vault ceiling (generous headroom over river!)
  const stalactiteParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 34; i++) {
    const curve = archCurves[i % archCurves.length];
    const tCurve = THREE.MathUtils.lerp(0.24, 0.76, rng());
    const pt = curve.getPoint(tCurve);
    const centerFactor = Math.abs(tCurve - 0.5) * 2.0; // 0 at crown, 1 near side walls
    const len = 1.05 + rng() * (1.1 + centerFactor * 2.2);
    const rad = 0.24 + rng() * 0.34;

    const cone = new THREE.ConeGeometry(rad, len, 6, 3);
    cone.rotateX(Math.PI);
    cone.translate(0, -len * 0.5, 0);
    const cPos = cone.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < cPos.count; vi++) {
      const cx = cPos.getX(vi);
      const cy = cPos.getY(vi);
      const cz = cPos.getZ(vi);
      const wobble = 1.0 + Math.sin(cy * 2.4 + i) * 0.18;
      cPos.setXYZ(vi, cx * wobble, cy, cz * wobble);
    }
    // Root embedded slightly UP inside the basalt vault ceiling so zero stalactites ever float
    cone.translate(
      pt.x + (rng() - 0.5) * 0.8,
      pt.y - 2.35,
      pt.z + (rng() - 0.5) * 1.8
    );
    cone.computeVertexNormals();
    stalactiteParts.push(cone);
  }
  const mergedStalactites = mergeSimpleGeometries(stalactiteParts);
  stalactiteParts.forEach((p) => p.dispose());
  cavern.add(new THREE.Mesh(mergedStalactites, darkBasaltMat));

  // 3. Bioluminescent hexagonal quartz crystal clusters EMBEDDED DIRECTLY ON THE INNER ARCH BASALT WALLS
  const cyanParts: THREE.BufferGeometry[] = [];
  const amberParts: THREE.BufferGeometry[] = [];
  for (let c = 0; c < 18; c++) {
    const curve = archCurves[c % archCurves.length];
    const side = c % 2 === 0 ? -1 : 1;
    // Sample directly along the left (0.17..0.34) or right (0.66..0.83) lower-to-mid inner cavern arch wall
    const wallT = side === -1 ? 0.17 + rng() * 0.17 : 0.66 + rng() * 0.17;
    const wallPt = curve.getPoint(wallT);
    // Point inward from the basalt rock wall toward the central channel (0, 4.5, z)
    const inwardDir = new THREE.Vector3(-wallPt.x, 4.5 - wallPt.y, 0).normalize();
    // Anchor base deeply embedded right at the inner basalt surface (~2.7u inward from curve center, tubeR ~3.8-4.3)
    const anchorX = wallPt.x + inwardDir.x * 2.55;
    const anchorY = Math.max(0.8, wallPt.y + inwardDir.y * 2.55);
    const anchorZ = wallPt.z + (rng() - 0.5) * 2.2;

    const isCyan = c % 3 !== 0;
    const targetParts = isCyan ? cyanParts : amberParts;

    const shards = 3 + Math.floor(rng() * 3);
    for (let s = 0; s < shards; s++) {
      const h = 0.62 + rng() * 0.98;
      const rad = 0.08 + rng() * 0.10;
      const prism = new THREE.CylinderGeometry(rad * 0.18, rad, h, 6, 1);
      prism.translate(0, h * 0.42, 0); // sink base 8% inside rock socket
      // Point crystals naturally inward and slightly down/up from the wet cavern rock
      const baseTiltZ = Math.atan2(-inwardDir.x, inwardDir.y);
      prism.rotateZ(baseTiltZ + (rng() - 0.5) * 0.55);
      prism.rotateX((rng() - 0.5) * 0.55);
      prism.rotateY(rng() * Math.PI * 2);
      prism.translate(
        anchorX + (rng() - 0.5) * 0.32,
        anchorY + (rng() - 0.5) * 0.28,
        anchorZ + (rng() - 0.5) * 0.36
      );
      prism.computeVertexNormals();
      targetParts.push(prism);
    }
  }
  if (cyanParts.length > 0) {
    const mergedCyan = mergeSimpleGeometries(cyanParts);
    cyanParts.forEach((p) => p.dispose());
    cavern.add(new THREE.Mesh(mergedCyan, cyanCrystalMat));
  }
  if (amberParts.length > 0) {
    const mergedAmber = mergeSimpleGeometries(amberParts);
    amberParts.forEach((p) => p.dispose());
    cavern.add(new THREE.Mesh(mergedAmber, amberCrystalMat));
  }

  // 4. Weeping moss & cavern ivy drapes anchored cleanly along entrance & exit arch rims
  addHangingArchVines(cavern, vineMat, 24, 7743, (t) => {
    const endCurve = Math.floor(t * 24) % 2 === 0 ? archCurves[2] : archCurves[0];
    const pt = endCurve.getPoint(THREE.MathUtils.lerp(0.22, 0.78, t));
    const centerKeep = Math.abs(t - 0.5) * 2.0;
    return {
      x: pt.x,
      y: pt.y - 2.6,
      z: pt.z + (Math.floor(t * 24) % 2 === 0 ? 1.8 : -1.8),
      maxLen: 1.6 + centerKeep * 2.8,
    };
  });

  // 5. Soft internal bioluminescent cavern lights illuminating wet rock walls & passing boat
  const cyanCavernLight = new THREE.PointLight(0x42c8b8, 9.0, 26, 1.5);
  cyanCavernLight.position.set(-4.5, 5.8, 1.2);
  cavern.add(cyanCavernLight);

  const warmCavernLight = new THREE.PointLight(0xffb860, 8.5, 26, 1.5);
  warmCavernLight.position.set(4.5, 5.2, -2.0);
  cavern.add(warmCavernLight);

  // 6. Swirling 3D cloud of 36 delicate golden-emerald cavern fireflies drifting beneath the vault
  const fireflies: CavernFirefly[] = [];
  const orbGeo = new THREE.SphereGeometry(0.045, 6, 5);
  for (let i = 0; i < 36; i++) {
    const orb = new THREE.Mesh(orbGeo, fireflyOrbMat);
    const isAqua = i % 3 === 0;
    const hMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: isAqua ? 0x6cecd6 : 0xffcf6a,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Sprite(hMat);
    const haloScale = 0.36 + rng() * 0.34;
    halo.scale.set(haloScale, haloScale, 1);

    const baseX = (rng() - 0.5) * 16.5;
    const baseY = 2.2 + rng() * 7.8;
    const baseZ = (rng() - 0.5) * 14.5;
    orb.position.set(baseX, baseY, baseZ);
    halo.position.set(baseX, baseY, baseZ);
    cavern.add(orb);
    cavern.add(halo);

    fireflies.push({
      orb,
      halo,
      baseX,
      baseY,
      baseZ,
      ampX: 0.55 + rng() * 1.1,
      ampY: 0.4 + rng() * 0.85,
      ampZ: 0.6 + rng() * 1.1,
      speed: 0.55 + rng() * 0.75,
      phase: rng() * Math.PI * 2,
    });
  }

  return { group: cavern, fireflies };
}

/**
 * Builds an ancient weathered wooden Sanctuary Torii / Water Gate standing serenely in the shallow
 * entrance to Zone 5 Mirror Sanctuary Lake, flanked by two hanging warm paper lanterns.
 */
function createSanctuaryWaterGate(
  woodMat: THREE.MeshStandardMaterial,
  darkWoodMat: THREE.MeshStandardMaterial,
  stoneMat: THREE.MeshStandardMaterial,
  ironMat: THREE.MeshStandardMaterial,
  lanternGlassMat: THREE.MeshStandardMaterial,
  glowTex: THREE.CanvasTexture
): THREE.Group {
  const gate = new THREE.Group();
  const halfSpan = 6.9;
  const pillarH = 12.6;

  // Twin slightly inward-canted weathered cedar columns grounded in mossy granite collars
  for (const side of [-1, 1]) {
    const colGroup = new THREE.Group();
    colGroup.position.set(side * halfSpan, 0, 0);
    colGroup.rotation.z = side * 0.045;

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.64, 0.86, 7.6, 10),
      stoneMat
    );
    collar.position.y = -2.6;
    colGroup.add(collar);

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.52, pillarH, 12),
      woodMat
    );
    pillar.position.y = pillarH * 0.5 - 1.2;
    colGroup.add(pillar);

    // Dark iron ring cap near top of pillar
    const capRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.49, 0.49, 0.34, 12),
      ironMat
    );
    capRing.position.y = pillarH - 2.3;
    colGroup.add(capRing);

    gate.add(colGroup);
  }

  // Lower horizontal tie-beam (Nuki) projecting cleanly through both pillars
  const lowerBeam = new THREE.Mesh(
    new THREE.BoxGeometry(halfSpan * 2 + 4.4, 0.58, 0.44),
    woodMat
  );
  lowerBeam.position.set(0, 9.2, 0);
  gate.add(lowerBeam);

  // Gracefully upturned curved upper lintel (Kasagi + Shimaki) sculpted via CatmullRomCurve3
  const kasagiCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-(halfSpan + 3.4), 12.15, 0),
    new THREE.Vector3(-(halfSpan + 1.1), 11.48, 0),
    new THREE.Vector3(0, 11.22, 0),
    new THREE.Vector3(halfSpan + 1.1, 11.48, 0),
    new THREE.Vector3(halfSpan + 3.4, 12.15, 0),
  ]);
  const kasagiGeo = new THREE.TubeGeometry(kasagiCurve, 28, 0.48, 8, false);
  kasagiGeo.scale(1, 0.85, 1.45);
  gate.add(new THREE.Mesh(kasagiGeo, darkWoodMat));

  const shimakiCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-(halfSpan + 2.9), 11.62, 0),
    new THREE.Vector3(-(halfSpan + 0.8), 11.06, 0),
    new THREE.Vector3(0, 10.82, 0),
    new THREE.Vector3(halfSpan + 0.8, 11.06, 0),
    new THREE.Vector3(halfSpan + 2.9, 11.62, 0),
  ]);
  const shimakiGeo = new THREE.TubeGeometry(shimakiCurve, 24, 0.32, 8, false);
  shimakiGeo.scale(1, 0.72, 1.15);
  gate.add(new THREE.Mesh(shimakiGeo, woodMat));

  // Central carved sanctuary tablet (Gakuzuka) between beams
  const tablet = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 1.65, 0.34),
    darkWoodMat
  );
  tablet.position.set(0, 10.05, 0);
  gate.add(tablet);

  // Two warm glowing paper lanterns hanging gracefully from the lower tie-beam
  for (const side of [-1, 1]) {
    const lx = side * (halfSpan - 1.55);
    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 1.35, 6),
      ironMat
    );
    cord.position.set(lx, 8.35, 0);
    gate.add(cord);

    const lamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.28, 0.68, 8),
      lanternGlassMat
    );
    lamp.position.set(lx, 7.38, 0);
    gate.add(lamp);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.24, 8), ironMat);
    roof.position.set(lx, 7.82, 0);
    gate.add(roof);

    const haloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffc872,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(lx, 7.38, 0);
    halo.scale.set(3.4, 3.4, 1);
    gate.add(halo);
  }

  const gateLight = new THREE.PointLight(0xffb454, 9.0, 26, 1.5);
  gateLight.position.set(0, 7.8, 1.2);
  gate.add(gateLight);

  return gate;
}

/**
 * Builds an organic half-submerged mossy fallen cedar driftwood log with gnarled root stub & moss cushions.
 */
function createMossyDriftwoodGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.6, 0.14, -0.22),
    new THREE.Vector3(-0.9, 0.22, 0.16),
    new THREE.Vector3(0.95, 0.12, -0.08),
    new THREE.Vector3(2.7, -0.05, 0.24),
  ]);
  const log = new THREE.TubeGeometry(curve, 16, 0.28, 9, false);
  const pos = log.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const taper = THREE.MathUtils.lerp(1.22, 0.62, (x + 2.6) / 5.3);
    const barkWave = 1.0 + Math.sin(x * 3.2 + z * 4.5) * 0.08;
    pos.setXYZ(i, x, y * taper * barkWave, z * taper * barkWave);
  }
  log.computeVertexNormals();
  parts.push(log);

  // Broken side branch snag rising naturally above the water surface
  const snag = new THREE.CylinderGeometry(0.05, 0.13, 1.35, 7);
  snag.rotateZ(-0.72);
  snag.rotateY(0.35);
  snag.translate(-0.75, 0.56, 0.26);
  snag.computeVertexNormals();
  parts.push(snag);

  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Procedural PBR cylindrical Chinese ceramic roof tile texture + bump map (tongwa / banwa).
 */
function createChineseRoofTileTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const rng = createRng(6719);

  // Dark weathered charcoal-jade ceramic base
  cCtx.fillStyle = '#18212b';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);

  const cols = 16;
  const rows = 14;
  const colW = size / cols;
  const rowH = size / rows;

  // Draw overlapping curved clay tile courses (horizontal seams + rounded cylindrical ribs)
  for (let r = 0; r < rows; r++) {
    const y0 = r * rowH;
    for (let c = 0; c < cols; c++) {
      const x0 = c * colW;
      const tone = Math.round((rng() - 0.5) * 16);
      const mossTint = rng() < 0.22 ? Math.round(rng() * 14) : 0;

      // Concave lower pan tile (banwa) + raised cylindrical cap rib (tongwa)
      const gradC = cCtx.createLinearGradient(x0, 0, x0 + colW, 0);
      gradC.addColorStop(0.0, `rgb(${16 + tone}, ${22 + tone + mossTint}, ${30 + tone})`);
      gradC.addColorStop(0.35, `rgb(${32 + tone}, ${42 + tone + mossTint}, ${54 + tone})`);
      gradC.addColorStop(0.62, `rgb(${44 + tone}, ${55 + tone + mossTint}, ${68 + tone})`);
      gradC.addColorStop(0.84, `rgb(${22 + tone}, ${30 + tone + mossTint}, ${38 + tone})`);
      gradC.addColorStop(1.0, `rgb(${12 + tone}, ${17 + tone}, ${24 + tone})`);
      cCtx.fillStyle = gradC;
      cCtx.fillRect(x0, y0, colW, rowH);

      // Matching bump gradient (high ridge on cylindrical tile crest, dark valley between ribs)
      const gradB = bCtx.createLinearGradient(x0, 0, x0 + colW, 0);
      gradB.addColorStop(0.0, '#1c1c1c');
      gradB.addColorStop(0.32, '#888888');
      gradB.addColorStop(0.56, '#eaeaea');
      gradB.addColorStop(0.82, '#707070');
      gradB.addColorStop(1.0, '#181818');
      bCtx.fillStyle = gradB;
      bCtx.fillRect(x0, y0, colW, rowH);

      // Overlapping bottom shadow lip of each clay tile course
      cCtx.fillStyle = 'rgba(5, 8, 12, 0.62)';
      cCtx.fillRect(x0, y0 + rowH - 4, colW, 4);
      bCtx.fillStyle = '#0e0e0e';
      bCtx.fillRect(x0, y0 + rowH - 3, colW, 3);
    }
  }

  // Subtle nocturnal moss & rain weathering streaks
  for (let i = 0; i < 180; i++) {
    const sx = rng() * size;
    const sy = rng() * size;
    cCtx.fillStyle =
      rng() < 0.45 ? 'rgba(26, 48, 34, 0.24)' : 'rgba(10, 14, 20, 0.28)';
    cCtx.fillRect(sx, sy, 3 + rng() * 9, 8 + rng() * 26);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 2);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

/**
 * Procedural PBR Chinese temple carved wooden lattice facade (geshan) + candlelit rice paper
 * with dedicated emissiveMap so ONLY the warm paper panes glow softly through intricate dark timber fretwork.
 */
function createChineseTimberLatticeTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const eCanvas = document.createElement('canvas');
  eCanvas.width = size;
  eCanvas.height = size;
  const eCtx = eCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rng = createRng(9127);

  // Dark weathered rosewood / aged cinnabar timber base
  cCtx.fillStyle = '#3b1512';
  cCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#a8a8a8';
  bCtx.fillRect(0, 0, size, size);

  // Subtle vertical aged woodgrain across entire timber frame
  for (let i = 0; i < 400; i++) {
    const x = rng() * size;
    cCtx.fillStyle =
      rng() < 0.5 ? 'rgba(20, 6, 4, 0.25)' : 'rgba(92, 34, 24, 0.16)';
    cCtx.fillRect(x, 0, 1 + rng() * 3, size);
    bCtx.fillStyle =
      rng() < 0.5 ? 'rgba(60, 60, 60, 0.25)' : 'rgba(210, 210, 210, 0.2)';
    bCtx.fillRect(x, 0, 1 + rng() * 2, size);
  }

  // Top 15%: dark painted palace frieze / lintel band (hexi caihua muted indigo-teal & dull gold)
  cCtx.fillStyle = '#18242b';
  cCtx.fillRect(0, 0, size, size * 0.15);
  cCtx.strokeStyle = '#6f5324';
  cCtx.lineWidth = 4;
  cCtx.strokeRect(10, 10, size - 20, size * 0.15 - 20);
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, size, size * 0.15);

  // Middle 56%: 2 traditional carved wooden lattice doors (geshan) with warm dim candlelit rice paper
  const winTop = Math.round(size * 0.17);
  const winBottom = Math.round(size * 0.72);
  const winH = winBottom - winTop;

  for (let panel = 0; panel < 2; panel++) {
    const px = panel === 0 ? 30 : size / 2 + 12;
    const pw = size / 2 - 42;

    // Warm dim handmade rice-paper glow (soft candlelight gradient, shadowed beneath top eaves!)
    const paperGrad = cCtx.createRadialGradient(
      px + pw * 0.5,
      winTop + winH * 0.62,
      12,
      px + pw * 0.5,
      winTop + winH * 0.5,
      pw * 0.85
    );
    paperGrad.addColorStop(0, '#c88034');
    paperGrad.addColorStop(0.55, '#8c4c1c');
    paperGrad.addColorStop(1, '#3e1e0c');
    cCtx.fillStyle = paperGrad;
    cCtx.fillRect(px, winTop, pw, winH);

    // Emissive map: soft atmospheric interior candle warmth (never flat neon white!)
    const emGrad = eCtx.createRadialGradient(
      px + pw * 0.5,
      winTop + winH * 0.62,
      10,
      px + pw * 0.5,
      winTop + winH * 0.52,
      pw * 0.82
    );
    emGrad.addColorStop(0, '#e8963c');
    emGrad.addColorStop(0.5, '#9e5218');
    emGrad.addColorStop(1, '#2a1004');
    eCtx.fillStyle = emGrad;
    eCtx.fillRect(px, winTop, pw, winH);

    // Recessed window pane depth in bump map
    bCtx.fillStyle = '#363636';
    bCtx.fillRect(px, winTop, pw, winH);

    // Traditional fine carved wooden lattice fretwork (muntin bars + diamond/square linghua grid)
    const drawLattice = (ctx: CanvasRenderingContext2D, stroke: string, width: number) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.strokeRect(px, winTop, pw, winH);

      // Vertical & horizontal carved mullions
      const cols = 4;
      const rows = 6;
      for (let c = 1; c < cols; c++) {
        const lx = px + (pw * c) / cols;
        ctx.beginPath();
        ctx.moveTo(lx, winTop);
        ctx.lineTo(lx, winBottom);
        ctx.stroke();
      }
      for (let r = 1; r < rows; r++) {
        const ly = winTop + (winH * r) / rows;
        ctx.beginPath();
        ctx.moveTo(px, ly);
        ctx.lineTo(px + pw, ly);
        ctx.stroke();
      }

      // Traditional decorative diagonal diamond fretwork in center pane
      ctx.lineWidth = width * 0.72;
      const cx = px + pw * 0.5;
      const cy = winTop + winH * 0.5;
      const rx = pw * 0.34;
      const ry = winH * 0.32;
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry);
      ctx.lineTo(cx + rx, cy);
      ctx.lineTo(cx, cy + ry);
      ctx.lineTo(cx - rx, cy);
      ctx.closePath();
      ctx.stroke();
    };

    drawLattice(cCtx, '#2b0f0c', 6);
    drawLattice(eCtx, '#000000', 8); // Strictly occlude candlelight behind wooden lattice bars!
    drawLattice(bCtx, '#d8d8d8', 7);
  }

  // Lower 26%: carved aged cinnabar wooden wainscot panels (qunban)
  const dadoTop = Math.round(size * 0.75);
  const dadoH = size - dadoTop - 16;
  for (let panel = 0; panel < 2; panel++) {
    const px = panel === 0 ? 30 : size / 2 + 12;
    const pw = size / 2 - 42;
    cCtx.fillStyle = '#2d0f0d';
    cCtx.fillRect(px, dadoTop, pw, dadoH);
    cCtx.strokeStyle = '#521d17';
    cCtx.lineWidth = 6;
    cCtx.strokeRect(px + 8, dadoTop + 8, pw - 16, dadoH - 16);
    bCtx.strokeStyle = '#e0e0e0';
    bCtx.lineWidth = 6;
    bCtx.strokeRect(px + 8, dadoTop + 8, pw - 16, dadoH - 16);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(8, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.repeat.set(8, 1);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.repeat.set(8, 1);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, emissiveMap, bumpMap };
}

/**
 * Procedural weathered aged Chinese cinnabar/rosewood lacquer timber texture + bump map.
 */
function createWeatheredLacquerWoodTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rng = createRng(5521);
  cCtx.fillStyle = '#471512';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 320; i++) {
    const x = rng() * size;
    const w = 1 + rng() * 3.5;
    cCtx.fillStyle =
      rng() < 0.55 ? 'rgba(24, 6, 5, 0.34)' : 'rgba(104, 34, 24, 0.22)';
    cCtx.fillRect(x, 0, w, size);
    bCtx.fillStyle =
      rng() < 0.5 ? 'rgba(42, 42, 42, 0.35)' : 'rgba(205, 205, 205, 0.25)';
    bCtx.fillRect(x, 0, w * 0.8, size);
  }

  // Subtle horizontal weathering patina near timber bases
  const patGrad = cCtx.createLinearGradient(0, 0, 0, size);
  patGrad.addColorStop(0, 'rgba(14, 5, 4, 0.45)');
  patGrad.addColorStop(0.25, 'rgba(0, 0, 0, 0)');
  patGrad.addColorStop(0.8, 'rgba(0, 0, 0, 0)');
  patGrad.addColorStop(1, 'rgba(18, 12, 8, 0.52)');
  cCtx.fillStyle = patGrad;
  cCtx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

/**
 * Procedural ribbed silk Chinese lantern texture + candle-core emissive map.
 */
function createSilkLanternTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const eCanvas = document.createElement('canvas');
  eCanvas.width = size;
  eCanvas.height = size;
  const eCtx = eCanvas.getContext('2d')!;

  // Rich crimson-burgundy silk fading toward fiery amber candle interior
  const cGrad = cCtx.createLinearGradient(0, 0, 0, size);
  cGrad.addColorStop(0.0, '#3a0906');
  cGrad.addColorStop(0.22, '#8e1c10');
  cGrad.addColorStop(0.5, '#d6441c');
  cGrad.addColorStop(0.78, '#8a1a0e');
  cGrad.addColorStop(1.0, '#360805');
  cCtx.fillStyle = cGrad;
  cCtx.fillRect(0, 0, size, size);

  const eGrad = eCtx.createLinearGradient(0, 0, 0, size);
  eGrad.addColorStop(0.0, '#180200');
  eGrad.addColorStop(0.24, '#7a1c08');
  eGrad.addColorStop(0.5, '#ff7a2a');
  eGrad.addColorStop(0.76, '#701806');
  eGrad.addColorStop(1.0, '#140200');
  eCtx.fillStyle = eGrad;
  eCtx.fillRect(0, 0, size, size);

  // Fine dark horizontal bamboo frame ribs & subtle vertical silk pleats
  for (let y = 18; y < size; y += 22) {
    cCtx.fillStyle = 'rgba(26, 4, 2, 0.65)';
    cCtx.fillRect(0, y, size, 2.5);
    eCtx.fillStyle = 'rgba(12, 2, 0, 0.72)';
    eCtx.fillRect(0, y, size, 2.5);
  }
  for (let x = 0; x < size; x += 16) {
    cCtx.fillStyle = 'rgba(20, 4, 2, 0.22)';
    cCtx.fillRect(x, 0, 2, size);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = maxAnisotropy;

  return { map, emissiveMap };
}

/**
 * Builds an authentic sweeping concave Chinese tiled roof (feiyan / flying eaves)
 * with gracefully upturned corner ridges for octagonal pagodas (8) or hexagonal pavilions (6).
 */
function createChineseCurvedRoofGeometry(
  outerRadius: number,
  innerRadius: number,
  height: number,
  sides: 4 | 6 | 8,
  upturn: number
): THREE.BufferGeometry {
  const subSegs = 5;
  const radialSegs = 7;
  const ringVerts = sides * subSegs;
  const angleOffset = Math.PI / sides;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= radialSegs; r++) {
    const t = r / radialSegs; // 0 = top ridge, 1 = outer eaves
    const baseRadius = THREE.MathUtils.lerp(innerRadius, outerRadius, t);
    const concaveY = height * Math.pow(1 - t, 1.62);

    for (let s = 0; s <= ringVerts; s++) {
      const segIdx = s % ringVerts;
      const sideIndex = Math.floor(segIdx / subSegs);
      const frac = (segIdx % subSegs) / subSegs; // 0 and 1 are hip corners

      const a0 = angleOffset + (sideIndex / sides) * Math.PI * 2;
      const a1 = angleOffset + ((sideIndex + 1) / sides) * Math.PI * 2;

      const px = THREE.MathUtils.lerp(Math.cos(a0), Math.cos(a1), frac);
      const pz = THREE.MathUtils.lerp(Math.sin(a0), Math.sin(a1), frac);

      const distFromMid = Math.abs(frac - 0.5) * 2.0; // 0 at mid-eave, 1 at corners
      const cornerFlare = Math.pow(distFromMid, 2.3);
      const eaveSpread = 1.0 + cornerFlare * 0.13 * Math.pow(t, 1.55);
      const cornerLift = upturn * Math.pow(t, 2.35) * (0.12 + 0.88 * cornerFlare);

      // Subtle ceramic roof-tile fluting wave along each side
      const tileRipple = Math.sin(frac * Math.PI * 8.0) * 0.018 * t;

      positions.push(
        px * baseRadius * eaveSpread,
        concaveY + cornerLift + tileRipple,
        pz * baseRadius * eaveSpread
      );
      uvs.push((s / subSegs) * 0.5, t);
    }
  }

  const stride = ringVerts + 1;
  for (let r = 0; r < radialSegs; r++) {
    for (let s = 0; s < ringVerts; s++) {
      const a = r * stride + s;
      const b = (r + 1) * stride + s;
      const c = (r + 1) * stride + s + 1;
      const d = r * stride + s + 1;
      indices.push(a, b, d, b, c, d);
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
 * Adds a realistic ribbed crimson-silk Chinese lantern (denglong) hanging by a slender dark chain
 * with aged bronze caps, silk tassel, and subtle warm nocturnal candle glow halo.
 */
function addChineseSilkLantern(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  scale: number,
  redLanternMat: THREE.Material,
  bronzeMat: THREE.Material,
  ironMat: THREE.Material,
  glowTex: THREE.CanvasTexture
): void {
  const lantern = new THREE.Group();
  lantern.position.set(x, y, z);

  const wire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012 * scale, 0.012 * scale, 0.56 * scale, 5),
    ironMat
  );
  wire.position.y = 0.28 * scale;
  lantern.add(wire);

  const topCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11 * scale, 0.16 * scale, 0.07 * scale, 8),
    bronzeMat
  );
  topCap.position.y = -0.01 * scale;
  lantern.add(topCap);

  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.24 * scale, 12, 10),
    redLanternMat
  );
  body.scale.set(0.92, 1.24, 0.92);
  body.position.y = -0.3 * scale;
  lantern.add(body);

  const bottomCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15 * scale, 0.1 * scale, 0.07 * scale, 8),
    bronzeMat
  );
  bottomCap.position.y = -0.59 * scale;
  lantern.add(bottomCap);

  const tassel = new THREE.Mesh(
    new THREE.ConeGeometry(0.042 * scale, 0.34 * scale, 6),
    redLanternMat
  );
  tassel.position.y = -0.78 * scale;
  lantern.add(tassel);

  const haloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xff6a28,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.y = -0.3 * scale;
  halo.scale.set(1.75 * scale, 1.75 * scale, 1);
  lantern.add(halo);

  parent.add(lantern);
}

/**
 * Helper to sculpt an irregular mossy shoreline boulder to blend masonry seamlessly into terrain.
 */
function createOrganicShoreBoulder(
  radius: number,
  seed: number,
  mat: THREE.Material
): THREE.Mesh {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const waveA = Math.sin(x * 1.15 + seed * 0.7) * Math.cos(z * 1.1 - y * 0.9);
    const waveB = Math.sin((x + z) * 2.1 + seed * 1.3) * 0.12;
    const n = 0.84 + 0.24 * waveA + waveB;
    const flatY = y < 0 ? y * 0.68 : y * (0.64 + 0.14 * Math.cos(x * 0.9 - z * 0.8 + seed));
    pos.setXYZ(i, x * n, flatY, z * n);
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

/**
 * Builds an authentic, photorealistic 3-story Octagonal Traditional Chinese Lakeside Pagoda (Ba-jiao Ta):
 * - Battered mossy dressed-stone octagonal retaining wall + natural shoreline boulders
 * - Carved granite Sumeru plinth (Xumizuo) with stone balustrade & waterfront stairs
 * - 3 tapering octagonal timber-and-lattice stories with PBR carved geshan doors & dim candlelit rice paper
 * - Weathered cinnabar-lacquer pillars on stone column bases, cantilevered dougong brackets & exposed rafters
 * - Sweeping concave 8-sided fluted clay-tile roofs (feiyan) with sculpted hip ridge beams & aged bronze finial spire
 */
function createChinesePagodaTemple(
  stoneMat: THREE.Material,
  darkStoneMat: THREE.Material,
  crimsonWoodMat: THREE.Material,
  roofTileMat: THREE.Material,
  bronzeMat: THREE.Material,
  latticeWallMat: THREE.Material,
  redLanternMat: THREE.Material,
  ironMat: THREE.Material,
  glowTex: THREE.CanvasTexture
): THREE.Group {
  const temple = new THREE.Group();
  const sides = 8;
  const angleOff = Math.PI / sides;

  // 1. Battered octagonal dressed-granite retaining foundation (replaces boxy cube!)
  const retainingWall = new THREE.Mesh(
    new THREE.CylinderGeometry(4.75, 6.45, 12.6, sides),
    stoneMat
  );
  retainingWall.rotation.y = angleOff;
  retainingWall.position.set(0, -4.85, 0);
  temple.add(retainingWall);

  // Natural mossy basalt shoreline boulders wedged around the base of the stone quay
  const boulderAngles = [0.4, 1.15, 2.0, 3.85, 4.7, 5.55];
  for (let i = 0; i < boulderAngles.length; i++) {
    const ba = boulderAngles[i];
    const br = 4.65 + (i % 2) * 0.85;
    const boulder = createOrganicShoreBoulder(
      1.35 + (i % 3) * 0.42,
      7100 + i * 37,
      darkStoneMat
    );
    boulder.position.set(Math.cos(ba) * br, 0.35 - (i % 2) * 0.65, Math.sin(ba) * br);
    temple.add(boulder);
  }

  // 2. Stepped carved granite Sumeru pedestal (Xumizuo) + octagonal stone terrace balustrade
  const plinthLower = new THREE.Mesh(
    new THREE.CylinderGeometry(4.55, 4.82, 0.56, sides),
    darkStoneMat
  );
  plinthLower.rotation.y = angleOff;
  plinthLower.position.set(0, 1.56, 0);
  temple.add(plinthLower);

  const plinthUpper = new THREE.Mesh(
    new THREE.CylinderGeometry(4.18, 4.35, 0.44, sides),
    stoneMat
  );
  plinthUpper.rotation.y = angleOff;
  plinthUpper.position.set(0, 2.04, 0);
  temple.add(plinthUpper);

  // Carved stone terrace balustrade rails & lotus corner posts on 7 sides (leave -X entrance open)
  for (let i = 0; i < sides; i++) {
    const a0 = angleOff + (i / sides) * Math.PI * 2;
    const a1 = angleOff + ((i + 1) / sides) * Math.PI * 2;
    const midA = (a0 + a1) * 0.5;
    const postR = 4.12;

    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.88, 6),
      stoneMat
    );
    post.position.set(Math.cos(a0) * postR, 2.66, Math.sin(a0) * postR);
    temple.add(post);

    const postCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 7, 6),
      stoneMat
    );
    postCap.position.set(Math.cos(a0) * postR, 3.14, Math.sin(a0) * postR);
    temple.add(postCap);

    // Skip rail facing the -X waterfront staircase
    if (Math.cos(midA) < -0.82) continue;
    const p0x = Math.cos(a0) * postR;
    const p0z = Math.sin(a0) * postR;
    const p1x = Math.cos(a1) * postR;
    const p1z = Math.sin(a1) * postR;
    const segLen = Math.hypot(p1x - p0x, p1z - p0z);
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(segLen, 0.14, 0.14),
      stoneMat
    );
    rail.position.set((p0x + p1x) * 0.5, 2.94, (p0z + p1z) * 0.5);
    rail.rotation.y = -Math.atan2(p1z - p0z, p1x - p0x);
    temple.add(rail);

    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(segLen * 0.88, 0.44, 0.08),
      darkStoneMat
    );
    panel.position.set((p0x + p1x) * 0.5, 2.54, (p0z + p1z) * 0.5);
    panel.rotation.y = rail.rotation.y;
    temple.add(panel);
  }

  // 3. Weathered granite waterfront staircase descending smoothly on -X side toward water
  for (let st = 0; st < 8; st++) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.34, 2.35),
      stoneMat
    );
    step.position.set(-4.05 - st * 0.44, 2.04 - st * 0.34, 0);
    temple.add(step);
  }
  for (const sz of [-1.26, 1.26]) {
    const stairWall = new THREE.Mesh(
      new THREE.BoxGeometry(3.85, 0.68, 0.28),
      darkStoneMat
    );
    stairWall.position.set(-5.6, 0.86, sz);
    stairWall.rotation.z = -0.64;
    temple.add(stairWall);
  }

  // 4. 3 Graceful Tapering Octagonal Stories
  const stories = [
    {
      baseY: 2.26,
      coreR: 2.92,
      pillarR: 3.38,
      wallH: 3.45,
      roofOuter: 5.55,
      roofInner: 2.45,
      roofH: 1.52,
      upturn: 0.72,
      lanterns: true,
      balcony: false,
    },
    {
      baseY: 6.12,
      coreR: 2.28,
      pillarR: 2.66,
      wallH: 2.92,
      roofOuter: 4.55,
      roofInner: 1.88,
      roofH: 1.38,
      upturn: 0.64,
      lanterns: true,
      balcony: true,
    },
    {
      baseY: 9.42,
      coreR: 1.66,
      pillarR: 1.96,
      wallH: 2.52,
      roofOuter: 3.65,
      roofInner: 0.24,
      roofH: 2.05,
      upturn: 0.58,
      lanterns: false,
      balcony: true,
    },
  ];

  for (const st of stories) {
    // Octagonal carved wooden lattice wall (geshan) with dim warm interior candlelight
    const coreWall = new THREE.Mesh(
      new THREE.CylinderGeometry(st.coreR, st.coreR, st.wallH * 0.96, sides, 1, true),
      latticeWallMat
    );
    coreWall.rotation.y = angleOff;
    coreWall.position.set(0, st.baseY + st.wallH * 0.48, 0);
    temple.add(coreWall);

    // Recessed shadowed wooden soffit & cantilevered dougong bracket cornice ring
    const dougongLower = new THREE.Mesh(
      new THREE.CylinderGeometry(st.pillarR + 0.14, st.pillarR - 0.04, 0.26, sides),
      crimsonWoodMat
    );
    dougongLower.rotation.y = angleOff;
    dougongLower.position.set(0, st.baseY + st.wallH - 0.28, 0);
    temple.add(dougongLower);

    const dougongUpper = new THREE.Mesh(
      new THREE.CylinderGeometry(st.pillarR + 0.36, st.pillarR + 0.12, 0.24, sides),
      darkStoneMat
    );
    dougongUpper.rotation.y = angleOff;
    dougongUpper.position.set(0, st.baseY + st.wallH - 0.06, 0);
    temple.add(dougongUpper);

    // 8 Weathered cinnabar-lacquer perimeter pillars on carved stone drum plinths + exposed rafters
    for (let i = 0; i < sides; i++) {
      const a = angleOff + (i / sides) * Math.PI * 2;
      const px = Math.cos(a) * st.pillarR;
      const pz = Math.sin(a) * st.pillarR;

      // Carved stone column drum base (zhuchu)
      const colBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.21, 0.24, 8),
        stoneMat
      );
      colBase.position.set(px, st.baseY + 0.12, pz);
      temple.add(colBase);

      // Aged lacquered cedar column
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.135, 0.15, st.wallH - 0.18, 8),
        crimsonWoodMat
      );
      col.position.set(px, st.baseY + 0.18 + (st.wallH - 0.18) * 0.5, pz);
      temple.add(col);

      // Cantilevered dougong corbel bracket arm projecting under each roof hip corner
      const bracketLen = st.roofOuter - st.pillarR + 0.25;
      const bracket = new THREE.Mesh(
        new THREE.BoxGeometry(bracketLen, 0.14, 0.16),
        crimsonWoodMat
      );
      const midR = st.pillarR + bracketLen * 0.35;
      bracket.position.set(
        Math.cos(a) * midR,
        st.baseY + st.wallH - 0.12,
        Math.sin(a) * midR
      );
      bracket.rotation.y = -a;
      bracket.rotation.z = 0.16;
      temple.add(bracket);

      // Sculpted dark ceramic/stone hip ridge beam (chuiji) arching cleanly along each roof corner
      const ridgeStartR = st.roofInner;
      const ridgeEndR = st.roofOuter * 1.07;
      const ridgeMidR = (ridgeStartR + ridgeEndR) * 0.5;
      const ridgeDy = st.roofH - st.upturn * 0.92;
      const ridgeDx = ridgeEndR - ridgeStartR;
      const ridgeLen = Math.hypot(ridgeDx, ridgeDy);
      const ridge = new THREE.Mesh(
        new THREE.BoxGeometry(ridgeLen, 0.14, 0.14),
        darkStoneMat
      );
      ridge.position.set(
        Math.cos(a) * ridgeMidR,
        st.baseY + st.wallH - 0.12 + st.roofH * 0.5 + st.upturn * 0.32,
        Math.sin(a) * ridgeMidR
      );
      ridge.rotation.y = -a;
      ridge.rotation.z = -Math.atan2(ridgeDy, ridgeDx);
      temple.add(ridge);

      // Subtle weathered bronze finial accent at upturned eave tip + slender red silk lantern on alternating corners
      const tipX = Math.cos(a) * st.roofOuter * 1.1;
      const tipZ = Math.sin(a) * st.roofOuter * 1.1;
      const tipY = st.baseY + st.wallH - 0.14 + st.upturn * 0.96;
      const eaveTip = new THREE.Mesh(
        new THREE.ConeGeometry(0.08, 0.24, 5),
        bronzeMat
      );
      eaveTip.position.set(tipX, tipY + 0.12, tipZ);
      temple.add(eaveTip);

      if (st.lanterns && i % 2 === 0) {
        addChineseSilkLantern(
          temple,
          tipX * 0.94,
          tipY - 0.28,
          tipZ * 0.94,
          st.baseY < 5 ? 0.88 : 0.72,
          redLanternMat,
          bronzeMat,
          ironMat,
          glowTex
        );
      }
    }

    // Carved wooden octagonal gallery balcony railing on upper stories
    if (st.balcony) {
      const balR = st.pillarR + 0.32;
      for (let i = 0; i < sides; i++) {
        const a0 = angleOff + (i / sides) * Math.PI * 2;
        const a1 = angleOff + ((i + 1) / sides) * Math.PI * 2;
        const p0x = Math.cos(a0) * balR;
        const p0z = Math.sin(a0) * balR;
        const p1x = Math.cos(a1) * balR;
        const p1z = Math.sin(a1) * balR;
        const segLen = Math.hypot(p1x - p0x, p1z - p0z);
        const topRail = new THREE.Mesh(
          new THREE.BoxGeometry(segLen, 0.1, 0.1),
          crimsonWoodMat
        );
        topRail.position.set((p0x + p1x) * 0.5, st.baseY + 0.68, (p0z + p1z) * 0.5);
        topRail.rotation.y = -Math.atan2(p1z - p0z, p1x - p0x);
        temple.add(topRail);

        const midRail = new THREE.Mesh(
          new THREE.BoxGeometry(segLen, 0.08, 0.08),
          crimsonWoodMat
        );
        midRail.position.set((p0x + p1x) * 0.5, st.baseY + 0.34, (p0z + p1z) * 0.5);
        midRail.rotation.y = topRail.rotation.y;
        temple.add(midRail);
      }
    }

    // Sweeping concave upturned 8-sided Chinese clay-tiled roof (feiyan)
    const roofGeo = createChineseCurvedRoofGeometry(
      st.roofOuter,
      st.roofInner,
      st.roofH,
      sides,
      st.upturn
    );
    const roof = new THREE.Mesh(roofGeo, roofTileMat);
    roof.position.set(0, st.baseY + st.wallH - 0.14, 0);
    temple.add(roof);
  }

  // 5. Traditional aged-bronze pagoda finial spire (Tasha / Baoding)
  const spireBaseY = 9.42 + 2.52 - 0.14 + 2.02;
  const lotusPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.52, 0.36, 8),
    bronzeMat
  );
  lotusPedestal.position.set(0, spireBaseY + 0.14, 0);
  temple.add(lotusPedestal);

  const domeBowl = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 10, 8),
    bronzeMat
  );
  domeBowl.scale.set(1.0, 0.72, 1.0);
  domeBowl.position.set(0, spireBaseY + 0.42, 0);
  temple.add(domeBowl);

  const spireShaft = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 2.5, 8),
    bronzeMat
  );
  spireShaft.position.set(0, spireBaseY + 1.65, 0);
  temple.add(spireShaft);

  for (let ring = 0; ring < 5; ring++) {
    const disc = new THREE.Mesh(
      new THREE.TorusGeometry(0.24 - ring * 0.032, 0.032, 6, 12),
      bronzeMat
    );
    disc.rotation.x = Math.PI / 2;
    disc.position.set(0, spireBaseY + 0.76 + ring * 0.24, 0);
    temple.add(disc);
  }

  // Subtle warm nocturnal candlelit glow reflecting gently onto the river & nearby stone steps
  const lowerLight = new THREE.PointLight(0xe8782c, 9.5, 30, 1.55);
  lowerLight.position.set(-4.2, 4.4, 0);
  temple.add(lowerLight);

  const upperLight = new THREE.PointLight(0xdc6e26, 6.5, 22, 1.6);
  upperLight.position.set(0, 10.6, 0);
  temple.add(upperLight);

  return temple;
}

/**
 * Builds an authentic traditional Chinese hexagonal waterside pavilion (Ting) on mossy granite piers
 * & natural boulders with weathered cinnabar pillars, carved timber benches, exposed rafters,
 * double-tiered fluted clay-tile hexagonal roofs, bronze finial, and warm ribbed silk lanterns.
 */
function createChineseWatersidePavilion(
  stoneMat: THREE.Material,
  darkStoneMat: THREE.Material,
  crimsonWoodMat: THREE.Material,
  roofTileMat: THREE.Material,
  bronzeMat: THREE.Material,
  redLanternMat: THREE.Material,
  ironMat: THREE.Material,
  glowTex: THREE.CanvasTexture
): THREE.Group {
  const pavilion = new THREE.Group();
  const radius = 2.95;
  const sides = 6;
  const angleOff = Math.PI / sides;

  // 6 Tapered mossy granite stone piers grounded deep beneath riverbed + shore boulders
  for (let i = 0; i < sides; i++) {
    const angle = angleOff + (i / sides) * Math.PI * 2;
    const sx = Math.cos(angle) * (radius - 0.22);
    const sz = Math.sin(angle) * (radius - 0.22);
    const pier = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.38, 11.4, 7),
      stoneMat
    );
    pier.position.set(sx, -4.45, sz);
    pavilion.add(pier);

    if (i % 2 === 0) {
      const boulder = createOrganicShoreBoulder(
        0.95 + (i % 3) * 0.25,
        8300 + i * 29,
        darkStoneMat
      );
      boulder.position.set(sx * 1.14, 0.05, sz * 1.14);
      pavilion.add(boulder);
    }
  }

  // Dressed hexagonal stone terrace deck
  const deck = new THREE.Mesh(
    new THREE.CylinderGeometry(radius + 0.42, radius + 0.62, 0.58, sides),
    stoneMat
  );
  deck.rotation.y = angleOff;
  deck.position.set(0, 1.25, 0);
  pavilion.add(deck);

  // 6 Weathered cinnabar timber columns on carved granite bases + carved meirenkao railings
  for (let i = 0; i < sides; i++) {
    const a0 = angleOff + (i / sides) * Math.PI * 2;
    const a1 = angleOff + ((i + 1) / sides) * Math.PI * 2;
    const px = Math.cos(a0) * (radius - 0.26);
    const pz = Math.sin(a0) * (radius - 0.26);

    const colBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.24, 8),
      stoneMat
    );
    colBase.position.set(px, 1.66, pz);
    pavilion.add(colBase);

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.16, 3.25, 8),
      crimsonWoodMat
    );
    pillar.position.set(px, 3.3, pz);
    pavilion.add(pillar);

    // Carved hip ridge beam for lower hexagonal roof
    const ridgeLen = 2.95;
    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(ridgeLen, 0.13, 0.13),
      darkStoneMat
    );
    ridge.position.set(Math.cos(a0) * 3.18, 5.42, Math.sin(a0) * 3.18);
    ridge.rotation.y = -a0;
    ridge.rotation.z = -0.34;
    pavilion.add(ridge);

    // Leave side 0 open for river overlook; add carved timber railing & seat on other 5 sides
    if (i !== 0) {
      const p1x = Math.cos(a1) * (radius - 0.26);
      const p1z = Math.sin(a1) * (radius - 0.26);
      const segLen = Math.hypot(p1x - px, p1z - pz);
      const rotY = -Math.atan2(p1z - pz, p1x - px);

      const topRail = new THREE.Mesh(
        new THREE.BoxGeometry(segLen, 0.12, 0.14),
        crimsonWoodMat
      );
      topRail.position.set((px + p1x) * 0.5, 2.38, (pz + p1z) * 0.5);
      topRail.rotation.y = rotY;
      pavilion.add(topRail);

      const bench = new THREE.Mesh(
        new THREE.BoxGeometry(segLen * 0.92, 0.1, 0.42),
        crimsonWoodMat
      );
      bench.position.set((px + p1x) * 0.46, 1.94, (pz + p1z) * 0.46);
      bench.rotation.y = rotY;
      pavilion.add(bench);
    }
  }

  // Carved upper beam fascia & dougong cornice
  const beamRing = new THREE.Mesh(
    new THREE.CylinderGeometry(radius - 0.04, radius - 0.1, 0.34, sides),
    crimsonWoodMat
  );
  beamRing.rotation.y = angleOff;
  beamRing.position.set(0, 4.82, 0);
  pavilion.add(beamRing);

  // Double-tiered curved clay-tiled hexagonal roofs
  const lowerRoofGeo = createChineseCurvedRoofGeometry(
    4.65,
    1.85,
    1.42,
    sides,
    0.66
  );
  const lowerRoof = new THREE.Mesh(lowerRoofGeo, roofTileMat);
  lowerRoof.position.set(0, 4.76, 0);
  pavilion.add(lowerRoof);

  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(1.74, 1.82, 0.58, sides),
    crimsonWoodMat
  );
  drum.rotation.y = angleOff;
  drum.position.set(0, 6.18, 0);
  pavilion.add(drum);

  const upperRoofGeo = createChineseCurvedRoofGeometry(
    2.72,
    0.2,
    1.56,
    sides,
    0.52
  );
  const upperRoof = new THREE.Mesh(upperRoofGeo, roofTileMat);
  upperRoof.position.set(0, 6.4, 0);
  pavilion.add(upperRoof);

  // Weathered bronze lotus finial (Baoding)
  const finialOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 10, 8),
    bronzeMat
  );
  finialOrb.position.set(0, 8.02, 0);
  pavilion.add(finialOrb);

  const finialTip = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 1.15, 7),
    bronzeMat
  );
  finialTip.position.set(0, 8.64, 0);
  pavilion.add(finialTip);

  // 3 Hanging ribbed silk lanterns on alternating eaves + 1 central warm lantern inside
  for (let i = 0; i < sides; i += 2) {
    const angle = angleOff + (i / sides) * Math.PI * 2;
    addChineseSilkLantern(
      pavilion,
      Math.cos(angle) * 4.45,
      5.06,
      Math.sin(angle) * 4.45,
      0.78,
      redLanternMat,
      bronzeMat,
      ironMat,
      glowTex
    );
  }
  addChineseSilkLantern(
    pavilion,
    0,
    4.58,
    0,
    1.05,
    redLanternMat,
    bronzeMat,
    ironMat,
    glowTex
  );

  const pavLight = new THREE.PointLight(0xe6722a, 8.5, 24, 1.55);
  pavLight.position.set(0, 3.8, 0);
  pavilion.add(pavLight);

  return pavilion;
}

/**
 * Procedural segmented jade-green bamboo culm texture (with internode rings & longitudinal fibers).
 */
function createBambooCulmTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#23422c');
  grad.addColorStop(0.35, '#467a4e');
  grad.addColorStop(0.68, '#3a6a42');
  grad.addColorStop(1, '#1f3a27');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical bamboo cane fibers
  for (let x = 0; x < w; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? 'rgba(130, 175, 118, 0.14)' : 'rgba(12, 26, 16, 0.16)';
    ctx.fillRect(x, 0, 1.5, h);
  }

  // Authentic segmented bamboo internode rings (5 joints along height)
  const nodes = 5;
  const segH = h / nodes;
  for (let n = 0; n < nodes; n++) {
    const ny = n * segH;
    // Pale waxy ring above joint
    ctx.fillStyle = 'rgba(182, 206, 152, 0.42)';
    ctx.fillRect(0, ny + 4, w, 5);
    // Dark recessed nodal ridge
    ctx.fillStyle = '#17291c';
    ctx.fillRect(0, ny, w, 4);
    ctx.fillStyle = 'rgba(20, 38, 22, 0.45)';
    ctx.fillRect(0, ny + 9, w, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Procedural alpha-cutout feathery bamboo leaf spray texture (lanceolate clusters).
 */
function createBambooLeafTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const rng = createRng(7319);
  // Thin branching twig spines
  ctx.strokeStyle = '#2d4a30';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.94);
  ctx.quadraticCurveTo(size * 0.48, size * 0.5, size * 0.52, size * 0.14);
  ctx.stroke();

  // Delicate lanceolate bamboo leaves fanning gracefully outward
  for (let i = 0; i < 34; i++) {
    const t = 0.15 + rng() * 0.75;
    const ox = size * (0.44 + (rng() - 0.5) * 0.24);
    const oy = size * t;
    const side = rng() < 0.5 ? -1 : 1;
    const angle = side * (0.35 + rng() * 1.15) - 0.18;
    const len = 36 + rng() * 44;
    const wid = 4.2 + rng() * 3.4;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(angle);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    const shade = Math.round(78 + rng() * 42);
    g.addColorStop(0, `rgb(${Math.round(shade * 0.56)}, ${shade}, ${Math.round(shade * 0.62)})`);
    g.addColorStop(0.65, `rgb(${Math.round(shade * 0.74)}, ${Math.min(255, shade + 24)}, ${Math.round(shade * 0.72)})`);
    g.addColorStop(1, `rgb(${Math.round(shade * 0.45)}, ${Math.round(shade * 0.78)}, ${Math.round(shade * 0.48)})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.35, -wid, len, 0);
    ctx.quadraticCurveTo(len * 0.35, wid, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Procedural weeping willow drooping frond curtain texture (delicate trailing vertical vine leaves).
 */
function createWillowCurtainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const rng = createRng(8911);
  // 14 graceful hanging willow whip stems lined with slender pendant leaves
  for (let s = 0; s < 14; s++) {
    const sx = (s + 0.5) * (w / 14) + (rng() - 0.5) * 8;
    const len = h * (0.62 + rng() * 0.34);
    const sway = (rng() - 0.5) * 16;

    ctx.strokeStyle = 'rgba(56, 78, 44, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.quadraticCurveTo(sx + sway, len * 0.5, sx + sway * 0.4, len);
    ctx.stroke();

    const leafCount = Math.floor(len / 13);
    for (let l = 0; l < leafCount; l++) {
      const t = l / leafCount;
      const lx = sx + sway * Math.sin(t * Math.PI * 0.75);
      const ly = t * len;
      const side = l % 2 === 0 ? -1 : 1;
      const lLen = 13 + (1 - t * 0.4) * 11;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(Math.PI * 0.5 + side * (0.28 + rng() * 0.25));
      const shade = Math.round(76 + rng() * 44 - t * 14);
      ctx.fillStyle = `rgba(${Math.round(shade * 0.68)}, ${shade + 18}, ${Math.round(shade * 0.52)}, 0.9)`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(lLen * 0.4, -3.2, lLen, 0);
      ctx.quadraticCurveTo(lLen * 0.4, 3.2, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Builds composite instanced bamboo grove cluster geometries (4 arching segmented stalks + upper leaf fans).
 */
function createBambooClusterGeometries(): {
  culmGeo: THREE.BufferGeometry;
  leafGeo: THREE.BufferGeometry;
} {
  const culmParts: THREE.BufferGeometry[] = [];
  const leafParts: THREE.BufferGeometry[] = [];
  const rng = createRng(5193);

  const stalkCount = 4;
  for (let s = 0; s < stalkCount; s++) {
    const h = 7.2 + rng() * 4.4;
    const rad = 0.085 + rng() * 0.035;
    const ox = (rng() - 0.5) * 1.15;
    const oz = (rng() - 0.5) * 1.15;
    const leanX = (rng() - 0.5) * 1.1;
    const leanZ = (rng() - 0.5) * 1.1;

    const stalk = new THREE.CylinderGeometry(rad * 0.46, rad, h, 6, 8);
    stalk.translate(0, h * 0.5, 0);
    const pos = stalk.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      const t = Math.max(0, y / h);
      pos.setX(v, pos.getX(v) + ox + leanX * t * t);
      pos.setZ(v, pos.getZ(v) + oz + leanZ * t * t);
    }
    stalk.computeVertexNormals();
    culmParts.push(stalk);

    // 3 crossed feathery bamboo leaf cards clustered along upper half of each stalk
    for (let c = 0; c < 3; c++) {
      const t = 0.52 + c * 0.2;
      const lx = ox + leanX * t * t;
      const ly = h * t;
      const lz = oz + leanZ * t * t;
      for (const rotOff of [0, Math.PI * 0.5]) {
        const card = new THREE.PlaneGeometry(2.15, 1.95, 1, 1);
        card.rotateY(rotOff + rng() * 0.8);
        card.rotateX((rng() - 0.5) * 0.25);
        card.translate(lx, ly, lz);
        leafParts.push(card);
      }
    }
  }

  const culmGeo = mergeSimpleGeometries(culmParts);
  const leafGeo = mergeSimpleGeometries(leafParts);
  culmParts.forEach((p) => p.dispose());
  leafParts.forEach((p) => p.dispose());
  return { culmGeo, leafGeo };
}

/**
 * Procedural botanical cherry-blossom (Sakura) spray cluster texture:
 * Renders ~28 delicate 5-petaled notched sakura blossoms, soft rose centers,
 * golden stamens, and fine dark-cherry twigs on an alpha-cutout canvas.
 */
function createSakuraBlossomTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const rng = createRng(9413);

  // Fine dark cherry branchlets beneath the blossoms
  ctx.strokeStyle = 'rgba(42, 24, 28, 0.85)';
  ctx.lineCap = 'round';
  for (let b = 0; b < 7; b++) {
    const x0 = size * (0.28 + rng() * 0.44);
    const y0 = size * (0.68 + rng() * 0.24);
    const ang = -Math.PI * 0.5 + (rng() - 0.5) * 1.35;
    const len = size * (0.28 + rng() * 0.26);
    ctx.lineWidth = 2.4 + rng() * 2.0;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(
      x0 + Math.cos(ang + 0.2) * len * 0.55,
      y0 + Math.sin(ang + 0.2) * len * 0.55,
      x0 + Math.cos(ang) * len,
      y0 + Math.sin(ang) * len
    );
    ctx.stroke();
  }

  // Tiny nascent cherry leaves tucked into the spray
  for (let l = 0; l < 10; l++) {
    const lx = size * (0.2 + rng() * 0.6);
    const ly = size * (0.22 + rng() * 0.58);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rng() * Math.PI * 2);
    ctx.fillStyle = l % 2 === 0 ? 'rgba(54, 88, 56, 0.88)' : 'rgba(72, 104, 66, 0.85)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 11 + rng() * 6, 4.5 + rng() * 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 34 layered 5-petaled cherry blossoms with characteristic Sakura petal notch
  const drawSakuraFlower = (cx: number, cy: number, rad: number, rot: number, shade: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    const rCol = Math.round(244 + shade * 11);
    const gCol = Math.round(196 + shade * 36);
    const bCol = Math.round(214 + shade * 28);

    for (let p = 0; p < 5; p++) {
      ctx.save();
      ctx.rotate((p / 5) * Math.PI * 2);
      const grad = ctx.createRadialGradient(0, -rad * 0.12, 1, 0, -rad * 0.55, rad * 0.92);
      grad.addColorStop(0, 'rgba(222, 118, 148, 0.98)');
      grad.addColorStop(0.45, `rgba(${rCol}, ${gCol}, ${bCol}, 0.98)`);
      grad.addColorStop(1, 'rgba(255, 245, 248, 0.96)');
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-rad * 0.42, -rad * 0.28, -rad * 0.46, -rad * 0.86, -rad * 0.12, -rad);
      ctx.lineTo(0, -rad * 0.84); // classic sakura tip notch
      ctx.lineTo(rad * 0.12, -rad);
      ctx.bezierCurveTo(rad * 0.46, -rad * 0.86, rad * 0.42, -rad * 0.28, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Soft crimson heart & delicate pale golden stamen dots
    ctx.fillStyle = 'rgba(186, 68, 102, 0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(252, 224, 152, 0.92)';
    for (let s = 0; s < 5; s++) {
      const sa = (s / 5) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.arc(Math.cos(sa) * rad * 0.22, Math.sin(sa) * rad * 0.22, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  for (let i = 0; i < 34; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = Math.pow(rng(), 0.72) * (size * 0.38);
    const cx = size * 0.5 + Math.cos(ang) * dist;
    const cy = size * 0.5 + Math.sin(ang) * dist;
    const rad = 12 + rng() * 14;
    drawSakuraFlower(cx, cy, rad, rng() * Math.PI * 2, rng());
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds an authentic multi-part sculpted Japanese Cherry Blossom (Sakura) tree:
 * - Gnarled, gently leaning dark-bark trunk splitting into 5 wide arching boughs & secondary twigs
 * - 38 airy, layered & softly cupped blossom spray cards draped over the branch tips (+X leans over water)
 */
function createSakuraTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  blossomGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];
  const blossomParts: THREE.BufferGeometry[] = [];
  const rng = createRng(6247);

  // Curved leaning trunk (gracefully arches toward +X over the riverbank)
  const trunkH = 5.4;
  const trunk = new THREE.CylinderGeometry(0.24, 0.44, trunkH, 7, 7);
  trunk.translate(0, trunkH * 0.5, 0);
  const tPos = trunk.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    const y = tPos.getY(i);
    const t = Math.max(0, y / trunkH);
    tPos.setX(i, tPos.getX(i) + Math.pow(t, 1.55) * 1.45 + Math.sin(t * Math.PI) * 0.28);
    tPos.setZ(i, tPos.getZ(i) + Math.sin(t * 2.4) * 0.22);
  }
  trunk.computeVertexNormals();
  trunkParts.push(trunk);

  // 5 spreading gnarled primary limbs radiating out into an iconic wide Sakura crown
  const boughSpecs = [
    { startY: 3.3, dx: 3.4, dy: 2.3, dz: 0.7, rad: 0.18 },
    { startY: 3.8, dx: 2.6, dy: 2.6, dz: -2.2, rad: 0.16 },
    { startY: 4.1, dx: 2.1, dy: 2.9, dz: 2.3, rad: 0.16 },
    { startY: 4.5, dx: -1.8, dy: 2.7, dz: 1.5, rad: 0.15 },
    { startY: 4.7, dx: -1.6, dy: 2.5, dz: -1.8, rad: 0.15 },
  ];

  const crownAnchors: Array<{ x: number; y: number; z: number; size: number }> = [];

  for (let bi = 0; bi < boughSpecs.length; bi++) {
    const b = boughSpecs[bi];
    const tStart = b.startY / trunkH;
    const sx = Math.pow(tStart, 1.55) * 1.45 + Math.sin(tStart * Math.PI) * 0.28;
    const sz = Math.sin(tStart * 2.4) * 0.22;
    const ex = sx + b.dx;
    const ey = b.startY + b.dy;
    const ez = sz + b.dz;

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, b.startY, sz),
      new THREE.Vector3(sx + b.dx * 0.48, b.startY + b.dy * 0.72, sz + b.dz * 0.5),
      new THREE.Vector3(ex, ey, ez),
    ]);
    const limbGeo = new THREE.TubeGeometry(curve, 6, b.rad * 0.72, 5, false);
    trunkParts.push(limbGeo);

    crownAnchors.push({ x: ex, y: ey, z: ez, size: 2.85 + rng() * 0.65 });
    crownAnchors.push({
      x: sx + b.dx * 0.64,
      y: b.startY + b.dy * 0.78,
      z: sz + b.dz * 0.64,
      size: 2.45 + rng() * 0.55,
    });

    // Two secondary arching fork twigs per limb
    for (let f = 0; f < 2; f++) {
      const sideSign = f === 0 ? 1 : -1;
      const tx = ex + b.dx * 0.36 + (rng() - 0.5) * 1.1;
      const ty = ey + 0.55 + rng() * 0.95 - (b.dx > 2.2 ? 0.35 : 0);
      const tz = ez + sideSign * (1.1 + rng() * 0.85);
      const twigCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(
          sx + b.dx * 0.72,
          b.startY + b.dy * 0.82,
          sz + b.dz * 0.72
        ),
        new THREE.Vector3(tx, ty, tz),
      ]);
      trunkParts.push(new THREE.TubeGeometry(twigCurve, 3, b.rad * 0.34, 4, false));
      crownAnchors.push({ x: tx, y: ty, z: tz, size: 2.35 + rng() * 0.65 });
    }
  }

  // Crown apex puff
  crownAnchors.push({ x: 1.5, y: 7.4, z: 0.0, size: 3.1 });

  // Place crossed & gently cupped botanical sakura spray cards at every branch tip
  for (let a = 0; a < crownAnchors.length; a++) {
    const anc = crownAnchors[a];
    for (let c = 0; c < 2; c++) {
      const card = new THREE.PlaneGeometry(anc.size, anc.size * 0.92, 2, 2);
      const pos = card.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < pos.count; vi++) {
        const px = pos.getX(vi);
        const py = pos.getY(vi);
        // Subtle umbrella dome curvature so canopy reads volumetric from below & side
        pos.setZ(vi, -(px * px + py * py) * 0.11);
      }
      card.rotateX(c === 0 ? -0.45 + (rng() - 0.5) * 0.35 : 0.42 + (rng() - 0.5) * 0.35);
      card.rotateY(c * Math.PI * 0.52 + rng() * 1.2);
      card.translate(
        anc.x + (rng() - 0.5) * 0.55,
        anc.y + (rng() - 0.5) * 0.42,
        anc.z + (rng() - 0.5) * 0.55
      );
      card.computeVertexNormals();
      blossomParts.push(card);
    }
  }

  const trunkGeo = mergeSimpleGeometries(trunkParts);
  const blossomGeo = mergeSimpleGeometries(blossomParts);
  trunkParts.forEach((p) => p.dispose());
  blossomParts.forEach((p) => p.dispose());
  return { trunkGeo, blossomGeo };
}

/**
 * Builds a sculpted 3D flowering woodland shrub / azalea & wildflower cluster:
 * - Layered arching mossy foliage mound (leafGeo)
 * - 14 cupped 3D woodland blossom heads nestled across the upper crown (bloomGeo)
 */
function createFloweringBushGeometries(): {
  leafGeo: THREE.BufferGeometry;
  bloomGeo: THREE.BufferGeometry;
} {
  const leafParts: THREE.BufferGeometry[] = [];
  const bloomParts: THREE.BufferGeometry[] = [];
  const rng = createRng(8419);

  // Layered 3D sculpted leaf blades radiating in a lush mound
  for (let i = 0; i < 11; i++) {
    const ang = (i / 11) * Math.PI * 2 + rng() * 0.35;
    const len = 0.85 + rng() * 0.48;
    const leaf = new THREE.PlaneGeometry(0.46, len, 2, 3);
    const pos = leaf.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < pos.count; vi++) {
      const px = pos.getX(vi);
      const py = pos.getY(vi) + len * 0.5;
      const t = py / len;
      const taper = Math.sin(Math.min(1, t * 1.05) * Math.PI);
      pos.setXYZ(
        vi,
        px * (0.35 + 0.85 * taper),
        Math.sin(t * Math.PI * 0.72) * len * 0.65,
        -t * len * 0.62
      );
    }
    leaf.rotateY(ang);
    leaf.computeVertexNormals();
    leafParts.push(leaf);
  }

  // 14 cupped 3D blossoms perched naturally across the upper leafy mound
  for (let b = 0; b < 14; b++) {
    const ang = (b / 14) * Math.PI * 2 + rng() * 0.5;
    const rad = 0.16 + Math.pow(rng(), 0.75) * 0.62;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const by = 0.42 + (1 - rad * 0.85) * 0.36 + rng() * 0.18;
    const flowerRad = 0.14 + rng() * 0.1;

    const cup = new THREE.CylinderGeometry(flowerRad, flowerRad * 0.28, flowerRad * 0.55, 5, 1, true);
    cup.rotateX((rng() - 0.5) * 0.7);
    cup.rotateZ((rng() - 0.5) * 0.7);
    cup.translate(bx, by, bz);
    cup.computeVertexNormals();
    bloomParts.push(cup);
  }

  const leafGeo = mergeSimpleGeometries(leafParts);
  const bloomGeo = mergeSimpleGeometries(bloomParts);
  leafParts.forEach((p) => p.dispose());
  bloomParts.forEach((p) => p.dispose());
  return { leafGeo, bloomGeo };
}

/**
 * Delicate cluster of 7 curved floating cherry-blossom petals riding the calm river surface.
 */
function createFloatingPetalClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rng = createRng(4831);
  for (let i = 0; i < 7; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * 0.78;
    const petal = new THREE.CircleGeometry(0.11 + rng() * 0.06, 5);
    petal.scale(1.0, 1.35, 1.0);
    petal.rotateX(-Math.PI / 2);
    petal.rotateY(rng() * Math.PI * 2);
    petal.translate(Math.cos(ang) * dist, 0.015 + i * 0.002, Math.sin(ang) * dist);
    parts.push(petal);
  }
  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Builds an authentic lakeside Weeping Willow with gnarled leaning dark-bark trunk,
 * arching boughs reaching gracefully over the water, and swaying drooping leaf curtains.
 */
function createWeepingWillow(
  barkMat: THREE.Material,
  willowMat: THREE.Material,
  seed: number
): { group: THREE.Group; canopy: THREE.Group } {
  const rng = createRng(seed);
  const group = new THREE.Group();

  // Leaning gnarled trunk curving gently toward the river (+X local leans riverward)
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -1.2, 0),
    new THREE.Vector3(0.35, 1.6, (rng() - 0.5) * 0.4),
    new THREE.Vector3(1.15, 4.2, (rng() - 0.5) * 0.5),
    new THREE.Vector3(1.95, 6.2, (rng() - 0.5) * 0.4),
  ]);
  const trunkMesh = new THREE.Mesh(
    new THREE.TubeGeometry(trunkCurve, 14, 0.36, 8, false),
    barkMat
  );
  group.add(trunkMesh);

  // Tapered flared root buttress seated cleanly into the bank
  const rootBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.72, 1.9, 8),
    barkMat
  );
  rootBase.position.set(0.08, 0.1, 0);
  group.add(rootBase);

  const canopy = new THREE.Group();
  canopy.position.set(1.85, 6.0, 0);
  group.add(canopy);

  // 5 spreading arching boughs with hanging translucent willow frond curtains
  const boughCount = 5;
  for (let b = 0; b < boughCount; b++) {
    const a = (b / boughCount) * Math.PI * 2 + rng() * 0.4;
    const reach = 2.6 + rng() * 1.4;
    const bx = Math.cos(a) * reach;
    const bz = Math.sin(a) * reach;
    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.1, 0),
      new THREE.Vector3(bx * 0.55, 1.15 + rng() * 0.45, bz * 0.55),
      new THREE.Vector3(bx, 0.25 + rng() * 0.35, bz),
    ]);
    const bough = new THREE.Mesh(
      new THREE.TubeGeometry(bCurve, 10, 0.13, 6, false),
      barkMat
    );
    canopy.add(bough);

    // 2 crossed vertical hanging frond curtains descending from each arching bough tip
    const dropH = 4.6 + rng() * 1.6;
    for (const cross of [0, Math.PI * 0.5]) {
      const curtain = new THREE.Mesh(
        new THREE.PlaneGeometry(2.5, dropH, 1, 1),
        willowMat
      );
      curtain.position.set(bx * 0.88, 0.35 - dropH * 0.46, bz * 0.88);
      curtain.rotation.y = a + cross;
      canopy.add(curtain);
    }
  }

  return { group, canopy };
}

/**
 * Builds an authentic Traditional Chinese Arched Stone-and-Vermilion Moon Bridge (Gongqiao)
 * spanning cleanly above the navigable river channel with crimson balustrades, lotus finials & silk lanterns.
 */
function createChineseMoonBridge(
  stoneMat: THREE.Material,
  darkStoneMat: THREE.Material,
  crimsonWoodMat: THREE.Material,
  bronzeMat: THREE.Material,
  redLanternMat: THREE.Material,
  ironMat: THREE.Material,
  glowTex: THREE.CanvasTexture
): THREE.Group {
  const bridge = new THREE.Group();
  const halfSpan = 13.6;
  const deckHalfW = 2.1;
  const deckY = (x: number) => {
    const t = Math.min(1, Math.abs(x) / halfSpan);
    return 1.05 + Math.pow(Math.cos(t * Math.PI * 0.5), 1.25) * 4.95;
  };

  // Solid dressed-granite shore abutments rooted deep into both banks
  for (const side of [-1, 1]) {
    const abut = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 5.2, deckHalfW * 2 + 1.1),
      darkStoneMat
    );
    abut.position.set(side * (halfSpan + 0.6), -0.6, 0);
    bridge.add(abut);
  }

  // Semicircular mossy granite arch voussoirs + stepped stone bridge roadway
  const segs = 22;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const x0 = -halfSpan + t0 * halfSpan * 2;
    const x1 = -halfSpan + t1 * halfSpan * 2;
    const xm = (x0 + x1) * 0.5;
    const y0 = deckY(x0);
    const y1 = deckY(x1);
    const ym = (y0 + y1) * 0.5;
    const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.14;
    const slope = Math.atan2(y1 - y0, x1 - x0);

    const archBlock = new THREE.Mesh(
      new THREE.BoxGeometry(segLen, 0.72, deckHalfW * 2),
      stoneMat
    );
    archBlock.position.set(xm, ym - 0.28, 0);
    archBlock.rotation.z = slope;
    bridge.add(archBlock);

    // Side granite spandrel curb & crimson timber fascia beam
    for (const zSide of [-1, 1]) {
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(segLen, 0.28, 0.28),
        darkStoneMat
      );
      curb.position.set(xm, ym + 0.16, zSide * (deckHalfW - 0.1));
      curb.rotation.z = slope;
      bridge.add(curb);

      const railTop = new THREE.Mesh(
        new THREE.BoxGeometry(segLen + 0.04, 0.13, 0.14),
        crimsonWoodMat
      );
      railTop.position.set(xm, ym + 1.24, zSide * (deckHalfW - 0.1));
      railTop.rotation.z = slope;
      bridge.add(railTop);

      const railMid = new THREE.Mesh(
        new THREE.BoxGeometry(segLen + 0.04, 0.09, 0.1),
        crimsonWoodMat
      );
      railMid.position.set(xm, ym + 0.74, zSide * (deckHalfW - 0.1));
      railMid.rotation.z = slope;
      bridge.add(railMid);
    }
  }

  // Carved crimson balustrade posts with bronze lotus-bud finials (Wangzhu) & 4 glowing silk lanterns
  for (let p = 0; p <= 8; p++) {
    const px = -halfSpan + (p / 8) * halfSpan * 2;
    const py = deckY(px);
    for (const zSide of [-1, 1]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 1.38, 0.16),
        crimsonWoodMat
      );
      post.position.set(px, py + 0.78, zSide * (deckHalfW - 0.1));
      bridge.add(post);

      const finial = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 6),
        bronzeMat
      );
      finial.scale.set(1, 1.35, 1);
      finial.position.set(px, py + 1.54, zSide * (deckHalfW - 0.1));
      bridge.add(finial);

      // Hang warm red silk lanterns on the inner arch crown posts (facing camera & river)
      if ((p === 3 || p === 5) && zSide === 1) {
        const bracket = new THREE.Mesh(
          new THREE.BoxGeometry(0.1, 0.1, 0.95),
          crimsonWoodMat
        );
        bracket.position.set(px, py + 1.48, zSide * (deckHalfW + 0.28));
        bridge.add(bracket);
        addChineseSilkLantern(
          bridge,
          px,
          py + 1.45,
          zSide * (deckHalfW + 0.65),
          0.95,
          redLanternMat,
          bronzeMat,
          ironMat,
          glowTex
        );
      }
    }
  }

  const bridgeLight = new THREE.PointLight(0xe87b30, 8.5, 26, 1.55);
  bridgeLight.position.set(0, 5.2, 2.2);
  bridge.add(bridgeLight);

  return bridge;
}

/**
 * Builds a monumental 3-Bay Traditional Chinese Ceremonial Paifang Archway Gate
 * spanning the entrance to Mirror Sanctuary Lake with granite drum plinths, crimson pillars,
 * 3 staggered curved clay-tile roofs, gilded central calligraphy plaque & hanging silk lanterns.
 */
function createChinesePaifangGate(
  stoneMat: THREE.Material,
  darkStoneMat: THREE.Material,
  crimsonWoodMat: THREE.Material,
  roofTileMat: THREE.Material,
  bronzeMat: THREE.Material,
  redLanternMat: THREE.Material,
  ironMat: THREE.Material,
  glowTex: THREE.CanvasTexture
): THREE.Group {
  const gate = new THREE.Group();

  // 4 towering crimson columns (2 inner central bay @ +-7.4, 2 outer side bays @ +-13.0)
  const colSpecs = [
    { x: -13.0, h: 8.6, r: 0.38, outer: true },
    { x: -7.4, h: 11.2, r: 0.46, outer: false },
    { x: 7.4, h: 11.2, r: 0.46, outer: false },
    { x: 13.0, h: 8.6, r: 0.38, outer: true },
  ];
  for (const c of colSpecs) {
    // Deep mossy granite pier descending generously into the sloped riverbanks + carved drum stone (Baogushi)
    const pierH = c.outer ? 8.2 : 5.4;
    const pier = new THREE.Mesh(
      new THREE.CylinderGeometry(c.r * 2.1, c.r * 2.9, pierH, 8),
      darkStoneMat
    );
    pier.position.set(c.x, 1.0 - pierH * 0.5, 0);
    gate.add(pier);

    const drum = new THREE.Mesh(
      new THREE.BoxGeometry(c.r * 2.6, 1.35, c.r * 4.4),
      stoneMat
    );
    drum.position.set(c.x, 1.15, 0);
    gate.add(drum);

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(c.r * 0.88, c.r, c.h, 12),
      crimsonWoodMat
    );
    pillar.position.set(c.x, 1.35 + c.h * 0.5, 0);
    gate.add(pillar);
  }

  // Central grand crossbeams (E-fang) & ornate open-work transom above navigable river channel
  const lowerCentralBeam = new THREE.Mesh(
    new THREE.BoxGeometry(15.6, 0.68, 0.76),
    crimsonWoodMat
  );
  lowerCentralBeam.position.set(0, 8.85, 0);
  gate.add(lowerCentralBeam);

  const upperCentralBeam = new THREE.Mesh(
    new THREE.BoxGeometry(16.4, 0.78, 0.86),
    crimsonWoodMat
  );
  upperCentralBeam.position.set(0, 11.35, 0);
  gate.add(upperCentralBeam);

  // Carved gilded central calligraphy plaque (Bian-e) framed in crimson lacquer
  const plaqueFrame = new THREE.Mesh(
    new THREE.BoxGeometry(5.4, 1.85, 0.34),
    crimsonWoodMat
  );
  plaqueFrame.position.set(0, 10.1, 0);
  gate.add(plaqueFrame);

  const plaqueFace = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 1.36, 0.38),
    bronzeMat
  );
  plaqueFace.position.set(0, 10.1, 0);
  gate.add(plaqueFace);

  // Grand central sweeping 4-sided fluted clay-tile roof (with curved feiyan eaves)
  const mainRoofGeo = createChineseCurvedRoofGeometry(10.6, 4.2, 2.25, 4, 0.85);
  mainRoofGeo.scale(1.18, 1.0, 0.36);
  const mainRoof = new THREE.Mesh(mainRoofGeo, roofTileMat);
  mainRoof.position.set(0, 12.05, 0);
  gate.add(mainRoof);

  const mainRidge = new THREE.Mesh(
    new THREE.BoxGeometry(10.2, 0.42, 0.5),
    bronzeMat
  );
  mainRidge.position.set(0, 14.35, 0);
  gate.add(mainRidge);

  // Two lower flanking side-bay beams & curved clay-tile roofs
  for (const side of [-1, 1]) {
    const cx = side * 10.2;
    const sideBeam = new THREE.Mesh(
      new THREE.BoxGeometry(6.2, 0.58, 0.66),
      crimsonWoodMat
    );
    sideBeam.position.set(cx, 8.55, 0);
    gate.add(sideBeam);

    const sideRoofGeo = createChineseCurvedRoofGeometry(4.4, 1.8, 1.55, 4, 0.55);
    sideRoofGeo.scale(1.14, 1.0, 0.44);
    const sideRoof = new THREE.Mesh(sideRoofGeo, roofTileMat);
    sideRoof.position.set(cx, 9.15, 0);
    gate.add(sideRoof);
  }

  // 4 glowing ribbed silk lanterns suspended beneath the grand central & flanking lintels
  for (const lx of [-10.2, -4.4, 4.4, 10.2]) {
    const ly = Math.abs(lx) > 6 ? 8.2 : 8.5;
    addChineseSilkLantern(
      gate,
      lx,
      ly,
      0.28,
      Math.abs(lx) > 6 ? 0.95 : 1.15,
      redLanternMat,
      bronzeMat,
      ironMat,
      glowTex
    );
  }

  const gateLight = new THREE.PointLight(0xe67228, 9.5, 32, 1.5);
  gateLight.position.set(0, 8.2, 1.5);
  gate.add(gateLight);

  return gate;
}

/**
 * Builds an illuminated mossy mountain granite stairway embedded solidly into the hillside
 * behind each lakeside Chinese pagoda, sampling exact terrain height so zero steps ever float.
 */
function createMountainStoneStairway(
  stoneMat: THREE.Material,
  darkStoneMat: THREE.Material,
  lanternGlassMat: THREE.Material,
  glowTex: THREE.CanvasTexture,
  pagodaWorldZ: number,
  pagodaLateralX: number,
  pagodaRotY: number
): THREE.Group {
  const stairs = new THREE.Group();
  const stepCount = 14;
  const hillSign = Math.sign(pagodaLateralX) || 1;
  const centerX0 = getPathCenterX(pagodaWorldZ);
  const baseWorldX = centerX0 + pagodaLateralX;
  const baseGroundY = Math.max(
    getWaterSurfaceY(pagodaWorldZ) + 0.15,
    getValleyHeight(baseWorldX, pagodaWorldZ) - 0.12
  );

  // Inverse of pagoda's Y rotation to convert exact world offsets into pagoda local space
  const cosInv = Math.cos(-pagodaRotY);
  const sinInv = Math.sin(-pagodaRotY);

  for (let i = 0; i < stepCount; i++) {
    // Climb outward into the rising mountain slope & slightly behind the pagoda
    const worldDx = hillSign * (4.6 + i * 0.95);
    const worldDz = -1.6 - i * 0.62;
    const wx = baseWorldX + worldDx;
    const wz = pagodaWorldZ + worldDz;
    const terrainY = getValleyHeight(wx, wz);

    // Local coordinates inside pagoda group (accounting for pagodaRotY)
    const lx = worldDx * cosInv + worldDz * sinInv;
    const lz = -worldDx * sinInv + worldDz * cosInv;
    const topY = terrainY - baseGroundY + 0.24;

    // Tall solid granite riser block descending deeply into the mossy hillside (zero floating gaps!)
    const stepH = 2.6;
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, stepH, 2.35),
      i % 2 === 0 ? stoneMat : darkStoneMat
    );
    step.position.set(lx, topY - stepH * 0.5, lz);
    step.rotation.y = -pagodaRotY + hillSign * 0.42;
    stairs.add(step);

    // Every 3rd step: carved mossy stone bollard lantern illuminating the misty hillside ascent!
    if (i % 3 === 1) {
      const postY = topY + 0.36;
      const sideOffsetZ = 1.15;
      const postLx = lx + sideOffsetZ * sinInv;
      const postLz = lz + sideOffsetZ * cosInv;

      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.15, 0.72, 6),
        darkStoneMat
      );
      post.position.set(postLx, postY, postLz);
      stairs.add(post);

      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.24, 6),
        lanternGlassMat
      );
      glass.position.set(postLx, postY + 0.44, postLz);
      stairs.add(glass);

      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.16, 6),
        stoneMat
      );
      cap.position.set(postLx, postY + 0.62, postLz);
      stairs.add(cap);

      const haloMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xffbc64,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(postLx, postY + 0.44, postLz);
      halo.scale.set(1.45, 1.45, 1);
      stairs.add(halo);
    }
  }

  return stairs;
}

/**
 * Builds handcrafted floating Chinese Lotus & Cedar Water Lantern geometries (Tōrō Nagashi)
 * replacing plain square boxes with octagonal cedar floating trays, corner timber posts & cupped lotus shades.
 */
function createFloatingWaterLanternGeometries(): {
  baseGeo: THREE.BufferGeometry;
  shadeGeo: THREE.BufferGeometry;
} {
  const baseParts: THREE.BufferGeometry[] = [];
  // Octagonal beveled cedar tray
  const tray = new THREE.CylinderGeometry(0.32, 0.26, 0.06, 8);
  baseParts.push(tray);
  // 4 slender dark-wood corner frame ribs rising around the paper lantern
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const rib = new THREE.CylinderGeometry(0.014, 0.016, 0.42, 5);
    rib.translate(Math.cos(a) * 0.17, 0.23, Math.sin(a) * 0.17);
    baseParts.push(rib);
  }
  const topRim = new THREE.TorusGeometry(0.18, 0.015, 5, 8);
  topRim.rotateX(Math.PI / 2);
  topRim.translate(0, 0.43, 0);
  baseParts.push(topRim);

  const shadeParts: THREE.BufferGeometry[] = [];
  // Softly tapered octagonal warm rice-paper lantern body
  const shade = new THREE.CylinderGeometry(0.165, 0.135, 0.36, 8, 1, false);
  shade.translate(0, 0.23, 0);
  shadeParts.push(shade);
  // Subtle cupped lotus petal collar around lantern base
  for (let p = 0; p < 6; p++) {
    const a = (p / 6) * Math.PI * 2;
    const pet = new THREE.SphereGeometry(0.075, 5, 5);
    pet.scale(0.68, 1.45, 0.28);
    pet.translate(0, 0.09, 0);
    pet.rotateX(0.95);
    pet.rotateY(a);
    pet.translate(Math.cos(a) * 0.12, 0.04, Math.sin(a) * 0.12);
    shadeParts.push(pet);
  }

  const baseGeo = mergeSimpleGeometries(baseParts);
  const shadeGeo = mergeSimpleGeometries(shadeParts);
  baseParts.forEach((p) => p.dispose());
  shadeParts.forEach((p) => p.dispose());
  return { baseGeo, shadeGeo };
}

/**
 * Procedural 5-lobed Japanese Autumn Maple (Momiji) foliage cluster texture (crimson, vermilion, amber-gold).
 */
function createAutumnMapleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = createRng(7823);

  ctx.clearRect(0, 0, size, size);

  const palette = [
    '#9e1e26', // Deep crimson maple
    '#c63022', // Scarlet autumn momiji
    '#d95a22', // Burnt vermilion-orange
    '#e48c2c', // Warm golden amber
    '#7c1a2c', // Shaded burgundy maple
  ];

  // Organic bouquet of 5-lobed palmate maple leaves radiating around the cluster
  for (let i = 0; i < 62; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = Math.pow(rng(), 0.72) * (size * 0.36);
    const cx = size * 0.5 + Math.cos(ang) * dist;
    const cy = size * 0.5 + Math.sin(ang) * dist;
    const leafR = 11 + rng() * 16;
    const rot = rng() * Math.PI * 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
    ctx.beginPath();
    // 5-pointed palmate Japanese maple leaf silhouette
    const lobes = 5;
    for (let k = 0; k < lobes * 2; k++) {
      const a = (k / (lobes * 2)) * Math.PI * 2 - Math.PI * 0.5;
      const isTip = k % 2 === 0;
      const r = isTip ? leafR * (k === 0 ? 1.15 : 0.92) : leafR * 0.34;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Subtle bright vein highlight
    ctx.strokeStyle = 'rgba(255, 200, 130, 0.25)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -leafR * 0.85);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
/**
 * Generates high-resolution procedural PBR maps for photorealistic glacial icebergs & sea-ice floes:
 * - Albedo: stratified blue-turquoise glacial core veins, fractured white frost fissures & compressed snow firn.
 * - Bump: conchoidal ice fracture planes, wind-scoured melt-scalloped flutes & crystalline cleavage steps.
 * - Roughness: glassy wet blue-ice facets (0.09-0.20) contrasting with powdery matte snow-crust (0.76-0.92).
 */
function createGlacialIceTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rng = createRng(94107);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  // Base compacted glacier ice gradient (stratified compressed blue-white ice layers)
  const baseGrad = cCtx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0.0, '#eef7fc');
  baseGrad.addColorStop(0.28, '#cfe8f6');
  baseGrad.addColorStop(0.62, '#8ac6e4');
  baseGrad.addColorStop(0.86, '#4c99c4');
  baseGrad.addColorStop(1.0, '#2a6f99');
  cCtx.fillStyle = baseGrad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Mid-gloss icy base roughness
  rCtx.fillStyle = '#484848';
  rCtx.fillRect(0, 0, size, size);

  // 1. Annual glacial compression strata bands (horizontal/gently wavy sedimentary ice layers)
  for (let i = 0; i < 42; i++) {
    const y = (i / 42) * size + (rng() - 0.5) * 8;
    const thickness = 3 + rng() * 14;
    const isSnowLayer = rng() > 0.44;
    cCtx.fillStyle = isSnowLayer
      ? `rgba(235, 247, 255, ${0.14 + rng() * 0.24})`
      : `rgba(24, 96, 146, ${0.10 + rng() * 0.20})`;
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    for (let x = 0; x <= size; x += 32) {
      cCtx.lineTo(x, y + Math.sin(x * 0.022 + i * 0.8) * (3 + rng() * 4));
    }
    cCtx.lineTo(size, y + thickness);
    cCtx.lineTo(0, y + thickness);
    cCtx.closePath();
    cCtx.fill();

    // Snow layers are rougher/matte; pure blue ice layers are glassy smooth!
    rCtx.fillStyle = isSnowLayer
      ? `rgba(218, 218, 218, ${0.22 + rng() * 0.28})`
      : `rgba(26, 26, 26, ${0.25 + rng() * 0.30})`;
    rCtx.fillRect(0, y, size, thickness);
  }

  // 2. Wind-scoured & melt-scalloped glacial dimples / ablation flutes (signature texture of real icebergs!)
  for (let i = 0; i < 240; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rx = 10 + rng() * 34;
    const ry = 7 + rng() * 22;
    const rot = (rng() - 0.5) * 0.9;

    const gradB = bCtx.createRadialGradient(cx, cy, 1, cx, cy, rx);
    gradB.addColorStop(0.0, 'rgba(42, 42, 42, 0.34)');
    gradB.addColorStop(0.75, 'rgba(135, 135, 135, 0.14)');
    gradB.addColorStop(1.0, 'rgba(205, 205, 205, 0.0)');
    bCtx.save();
    bCtx.translate(cx, cy);
    bCtx.rotate(rot);
    bCtx.scale(1, ry / rx);
    bCtx.fillStyle = gradB;
    bCtx.beginPath();
    bCtx.arc(0, 0, rx, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();

    cCtx.save();
    cCtx.translate(cx, cy);
    cCtx.rotate(rot);
    cCtx.scale(1, ry / rx);
    cCtx.fillStyle =
      rng() > 0.5
        ? `rgba(255, 255, 255, ${0.05 + rng() * 0.09})`
        : `rgba(18, 86, 134, ${0.06 + rng() * 0.11})`;
    cCtx.beginPath();
    cCtx.arc(0, 0, rx, 0, Math.PI * 2);
    cCtx.fill();
    cCtx.restore();
  }

  // 3. Sharp internal crystalline fractures, tension cracks & compressed air-bubble veins
  for (let i = 0; i < 65; i++) {
    let x = rng() * size;
    let y = rng() * size;
    const segs = 3 + Math.floor(rng() * 5);
    const angleBase = (rng() - 0.5) * Math.PI;
    const isBrightCrack = rng() > 0.38;

    cCtx.strokeStyle = isBrightCrack
      ? `rgba(244, 252, 255, ${0.28 + rng() * 0.42})`
      : `rgba(12, 62, 108, ${0.26 + rng() * 0.36})`;
    cCtx.lineWidth = 0.8 + rng() * 1.9;
    bCtx.strokeStyle = isBrightCrack
      ? 'rgba(230, 230, 230, 0.55)'
      : 'rgba(24, 24, 24, 0.62)';
    bCtx.lineWidth = cCtx.lineWidth + 0.6;

    cCtx.beginPath();
    bCtx.beginPath();
    cCtx.moveTo(x, y);
    bCtx.moveTo(x, y);
    for (let s = 0; s < segs; s++) {
      const len = 14 + rng() * 34;
      const a = angleBase + (rng() - 0.5) * 0.85;
      x += Math.cos(a) * len;
      y += Math.sin(a) * len;
      cCtx.lineTo(x, y);
      bCtx.lineTo(x, y);
    }
    cCtx.stroke();
    bCtx.stroke();
  }

  // 4. Fine sparkling frost crystal & trapped micro-bubble stipple
  for (let i = 0; i < 900; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.7 + rng() * 2.1;
    cCtx.fillStyle = `rgba(240, 250, 255, ${0.08 + rng() * 0.16})`;
    cCtx.fillRect(x, y, r, r);
    bCtx.fillStyle = rng() > 0.5 ? 'rgba(210,210,210,0.22)' : 'rgba(60,60,60,0.22)';
    bCtx.fillRect(x, y, r, r);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.2, 2.2);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.2, 2.2);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2.2, 2.2);
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, bumpMap, roughnessMap };
}

/**
 * Applies physical glacial vertex shading + clean triplanar-style UVs to an iceberg geometry:
 * - Wet wave-eroded waterline base: deep saturated Arctic teal-sapphire (#14567c)
 * - Steep fractured vertical crystal cliffs: translucent glacial cerulean (#64b7e2 -> #a8dcf4)
 * - Wind-packed flat upper ledges & ridges: crisp natural alpine snow-firn (#e8f4fc -> #ffffff)
 */
function applyGlacialVertexShading(
  geo: THREE.BufferGeometry,
  maxHeight: number,
  snowThreshold = 0.56
): void {
  geo.computeVertexNormals();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const uvs = new Float32Array(pos.count * 2);
  const colors = new Float32Array(pos.count * 3);

  const deepWaterIce = new THREE.Color('#134f78');
  const coreGlacierBlue = new THREE.Color('#4fa4d4');
  const brightCrystalIce = new THREE.Color('#a8dcf5');
  const snowWhite = new THREE.Color('#eff7fc');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);

    // Seamless triplanar-like projection so glacial strata wrap horizontally without stretching
    const u = Math.abs(nx) > Math.abs(nz) ? z * 0.28 : x * 0.28;
    const v = y * 0.28 + Math.sin(x * 0.6 + z * 0.5) * 0.04;
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;

    const hNorm = Math.max(0, Math.min(1, (y + 0.35) / Math.max(0.5, maxHeight)));
    const cavityNoise =
      0.5 + 0.5 * Math.sin(x * 2.3 + y * 1.7) * Math.cos(z * 2.1 - y * 1.4);

    // Base vertical ice absorption gradient: dense deep blue near water -> translucent ice higher up
    tmp.copy(deepWaterIce).lerp(coreGlacierBlue, Math.min(1, hNorm * 1.45));
    tmp.lerp(brightCrystalIce, Math.max(0, hNorm - 0.32) * 0.85 * (0.65 + 0.35 * cavityNoise));

    // Compressed snow & frost accumulates naturally on upward-facing ledges and windward crests
    const snowMask = Math.max(
      0,
      Math.min(
        1,
        (ny - snowThreshold) / (1.0 - snowThreshold) * 1.35 +
          (hNorm > 0.72 ? (hNorm - 0.72) * 1.1 : 0) -
          (hNorm < 0.16 ? 0.85 : 0)
      )
    );
    tmp.lerp(snowWhite, snowMask * 0.92);

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/**
 * Builds Archetype A: Towering Sculpted Patagonian / Arctic Glacial Iceberg (serac cliff massif)
 * with realistic fractured vertical cleavage walls, melt-scalloped wave-cut notches, overhanging
 * crystalline ridges, and wind-packed snow upper shelves (zero low-poly plastic cones!).
 */
function createGlacialPinnacleIcebergGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const masses = [
    // Primary jagged glacial cliff massif
    { x: 0.0, y: 0.0, z: 0.0, sx: 2.35, sy: 3.15, sz: 1.95, ry: 0.25, rz: -0.08, seed: 1.3 },
    // Secondary terraced shoulder ridge
    { x: 1.65, y: -0.15, z: 0.55, sx: 1.75, sy: 1.85, sz: 1.55, ry: 1.32, rz: 0.12, seed: 3.1 },
    // Fractured calving prow jutting toward the water
    { x: -1.55, y: -0.25, z: -0.45, sx: 1.68, sy: 1.52, sz: 1.38, ry: -0.88, rz: -0.11, seed: 5.4 },
    // Broad snow-drifted glacial skirt base anchored solidly below waterline
    { x: 0.15, y: -0.42, z: 0.15, sx: 3.10, sy: 0.85, sz: 2.55, ry: 0.62, rz: 0.02, seed: 7.2 },
  ];

  for (const m of masses) {
    const geo = new THREE.SphereGeometry(1.0, 22, 16);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);

      const ang = Math.atan2(vz, vx);
      // Angular cleaved fracture planes (real icebergs break along sharp tectonic shear faces!)
      const shearA = Math.abs(Math.sin(ang * 2.0 + m.seed)) * 0.24;
      const shearB = Math.cos(ang * 3.0 - m.seed * 1.3) * 0.18;
      const scallop = Math.sin(vx * 4.5 + vy * 5.2 + m.seed) * Math.cos(vz * 4.2 - m.seed) * 0.10;

      // Natural terraced horizontal ice shelves & slight wave-cut notch near waterline
      const yNorm = (vy + 1.0) * 0.5;
      const waveNotch = 1.0 - 0.16 * Math.exp(-Math.pow((yNorm - 0.22) * 8.5, 2.0));
      const cliffTaper = yNorm > 0.35 ? 1.0 - Math.pow((yNorm - 0.35) / 0.65, 1.45) * 0.44 : 1.06;
      const shelfStep = 0.06 * Math.sin(yNorm * Math.PI * 5.0 + m.seed);

      const radMod = (0.86 + shearA + shearB + scallop + shelfStep) * waveNotch * cliffTaper;
      vx *= m.sx * radMod;
      vz *= m.sz * radMod;

      // Flatten top slightly into a natural wind-carved snow ridge rather than a needle point
      const topFlatten = vy > 0.55 ? 0.55 + (vy - 0.55) * 0.48 : vy;
      vy = (topFlatten + 0.72) * m.sy * (0.90 + 0.14 * Math.cos(ang * 2.0 + m.seed));
      if (vy < -0.55) vy = -0.55;

      pos.setXYZ(i, vx, vy, vz);
    }
    geo.rotateY(m.ry);
    geo.rotateZ(m.rz);
    geo.translate(m.x, m.y, m.z);
    const nonIdx = geo.toNonIndexed();
    geo.dispose();
    parts.push(nonIdx);
  }

  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  applyGlacialVertexShading(merged, 4.4, 0.52);
  return merged;
}

/**
 * Builds Archetype B: Wide Stratified Antarctic Tabular Iceberg with steep cleaved glacial walls,
 * horizontal snow-covered plateau, and deep wave-eroded waterline undercut.
 */
function createTabularIcebergGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(2.45, 2.85, 2.15, 28, 10, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);

    const ang = Math.atan2(vz, vx);
    const r = Math.hypot(vx, vz);
    const yNorm = (vy + 1.075) / 2.15; // 0..1

    // Irregular fractured polygonal perimeter (sharp vertical calving facets)
    const perim =
      0.84 +
      0.22 * Math.sin(ang * 2.0 + 0.5) +
      0.14 * Math.cos(ang * 3.0 - 1.1) +
      0.09 * Math.sin(ang * 5.0 + 2.3) +
      0.05 * Math.cos(ang * 7.0 - 0.4);

    // Classic Antarctic waterline wave-cut undercut shelf!
    const waterlineCut = 1.0 - 0.17 * Math.exp(-Math.pow((yNorm - 0.24) * 9.0, 2.0));
    const wallFlute = 0.06 * Math.sin(ang * 11.0 + yNorm * 4.5);

    if (r > 0.05) {
      vx *= (perim + wallFlute) * waterlineCut;
      vz *= (perim + wallFlute) * waterlineCut * 0.78;
    }

    // Gently sculpted undulating snow plateau on top with carved wind-drift ridge
    if (yNorm > 0.88) {
      const snowDrift =
        0.24 * Math.sin(vx * 0.75 + 0.6) * Math.cos(vz * 0.85 - 0.4) +
        0.12 * Math.cos(vx * 1.6 - vz * 1.2);
      vy += snowDrift;
    }
    vy += 0.55; // seat waterline cleanly around y=0

    pos.setXYZ(i, vx, vy, vz);
  }

  const nonIdx = geo.toNonIndexed();
  geo.dispose();
  applyGlacialVertexShading(nonIdx, 2.25, 0.58);
  return nonIdx;
}

/**
 * Builds a photorealistic fractured floating sea-ice / river-ice floe with:
 * - Jagged cleaved upper snow-covered ice slab with snow-drift hummocks
 * - Submerged translucent deep-turquoise "ice foot" shelf protruding slightly wider underwater!
 */
function createIceFloeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Above-water jagged fractured ice slab with snow crust
  const topSlab = new THREE.CylinderGeometry(1.52, 1.68, 0.28, 22, 3, false);
  const tPos = topSlab.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    let vx = tPos.getX(i);
    let vy = tPos.getY(i);
    let vz = tPos.getZ(i);
    const ang = Math.atan2(vz, vx);
    const jag =
      0.78 +
      0.24 * Math.sin(ang * 2.0 + 1.1) +
      0.16 * Math.cos(ang * 4.0 - 0.6) +
      0.09 * Math.sin(ang * 7.0 + 0.4);
    const ridge =
      vy > 0.05
        ? 0.09 * Math.sin(vx * 1.9 + 0.7) * Math.cos(vz * 1.7 - 0.5) +
          0.04 * Math.cos(vx * 3.8 + vz * 3.1)
        : 0;
    vx *= jag;
    vz *= jag * 0.76;
    vy = vy + 0.06 + ridge;
    tPos.setXYZ(i, vx, vy, vz);
  }
  parts.push(topSlab.toNonIndexed());
  topSlab.dispose();

  // 2. Submerged translucent turquoise underwater "ice foot" shelf visible just beneath the water surface
  const subShelf = new THREE.CylinderGeometry(1.88, 1.42, 0.34, 20, 2, false);
  const sPos = subShelf.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    let vx = sPos.getX(i);
    let vy = sPos.getY(i);
    let vz = sPos.getZ(i);
    const ang = Math.atan2(vz, vx);
    const jag =
      0.80 +
      0.22 * Math.sin(ang * 2.0 + 1.1) +
      0.15 * Math.cos(ang * 4.0 - 0.6) +
      0.07 * Math.sin(ang * 6.0 - 1.2);
    vx *= jag;
    vz *= jag * 0.78;
    vy = vy - 0.22;
    sPos.setXYZ(i, vx, vy, vz);
  }
  parts.push(subShelf.toNonIndexed());
  subShelf.dispose();

  // 3. Small fractured ice hummock resting on one edge of the floe for natural asymmetry
  const hummock = new THREE.DodecahedronGeometry(0.46, 1);
  const hPos = hummock.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < hPos.count; i++) {
    const vx = hPos.getX(i);
    const vy = hPos.getY(i);
    const vz = hPos.getZ(i);
    hPos.setXYZ(i, vx * 1.25, vy * 0.58 + 0.24, vz * 0.92);
  }
  hummock.translate(0.42, 0.02, -0.18);
  parts.push(hummock.toNonIndexed());
  hummock.dispose();

  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  applyGlacialVertexShading(merged, 0.55, 0.64);
  return merged;
}

interface TreePlacement {
  baseZ: number;
  lateralX: number;
  scaleY: number;
  scaleXZ: number;
  rotY: number;
}

interface WaterPropPlacement {
  baseZ: number;
  lateralX: number;
  scale: number;
  rotY: number;
  phase: number;
}

/**
 * Builds the expansive 720-unit 6-biome nocturnal ecosystem:
 * - Feathered ancient conifer & redwood forest (~210 alpha-cutout evergreen trees wrapping over 720u)
 * - Grounded mossy arched stone footbridge with hanging lanterns (Zone 1 Headwaters)
 * - Weathered timber lakeside lantern dock (Zone 3 Deep Cypress Gorge)
 * - Monumental organic basalt rock arch (Zone 5 Mirror Sanctuary Lake)
 * - Velvety nocturnal water lilies, moonlit lotus blossoms, lakeside reeds & warm drifting paper river lanterns
 */
export function createValleyEcosystem(
  maxAnisotropy = 4
): EcosystemController {
  const root = new THREE.Group();

  const barkMaps = createBarkTextures(maxAnisotropy);
  const pineBoughTex = createPineBoughTexture(maxAnisotropy);
  const bridgeStoneMaps = createMossyBridgeStoneTextures(maxAnisotropy);
  const naturalBasaltMaps = createNaturalBasaltTextures(maxAnisotropy);
  const chineseRoofMaps = createChineseRoofTileTextures(maxAnisotropy);
  const chineseLatticeMaps = createChineseTimberLatticeTextures(maxAnisotropy);
  const lacquerWoodMaps = createWeatheredLacquerWoodTextures(maxAnisotropy);
  const silkLanternMaps = createSilkLanternTextures(maxAnisotropy);
  const bambooCulmTex = createBambooCulmTexture(maxAnisotropy);
  const bambooLeafTex = createBambooLeafTexture(maxAnisotropy);
  const willowCurtainTex = createWillowCurtainTexture(maxAnisotropy);
  const lilyTex = createLilyPadTexture();
  const glowTex = createWarmGlowSpriteTex();

  const disposables: { dispose: () => void }[] = [
    barkMaps.map,
    barkMaps.bumpMap,
    pineBoughTex,
    bridgeStoneMaps.map,
    bridgeStoneMaps.bumpMap,
    naturalBasaltMaps.map,
    naturalBasaltMaps.bumpMap,
    chineseRoofMaps.map,
    chineseRoofMaps.bumpMap,
    chineseLatticeMaps.map,
    chineseLatticeMaps.emissiveMap,
    chineseLatticeMaps.bumpMap,
    lacquerWoodMaps.map,
    lacquerWoodMaps.bumpMap,
    silkLanternMaps.map,
    silkLanternMaps.emissiveMap,
    bambooCulmTex,
    bambooLeafTex,
    willowCurtainTex,
    lilyTex,
    glowTex,
  ];

  // Calibrated deep nocturnal PBR materials (low envMapIntensity keeps midnight realism authentic, never flat grey!)
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkMaps.map,
    bumpMap: barkMaps.bumpMap,
    bumpScale: 0.08,
    color: 0x543e30,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const pineMat = new THREE.MeshStandardMaterial({
    map: pineBoughTex,
    color: 0x2a4f3d,
    alphaTest: 0.34,
    roughness: 0.97,
    metalness: 0.0,
    envMapIntensity: 0.06,
    side: THREE.DoubleSide,
  });
  const bridgeStoneMat = new THREE.MeshStandardMaterial({
    map: bridgeStoneMaps.map,
    bumpMap: bridgeStoneMaps.bumpMap,
    bumpScale: 0.16,
    color: 0x455060,
    roughness: 0.92,
    metalness: 0.03,
    envMapIntensity: 0.16,
  });
  const darkBridgeStoneMat = new THREE.MeshStandardMaterial({
    map: bridgeStoneMaps.map,
    bumpMap: bridgeStoneMaps.bumpMap,
    bumpScale: 0.18,
    color: 0x313a47,
    roughness: 0.94,
    metalness: 0.03,
    envMapIntensity: 0.12,
  });
  const basaltArchMat = new THREE.MeshStandardMaterial({
    map: naturalBasaltMaps.map,
    bumpMap: naturalBasaltMaps.bumpMap,
    bumpScale: 0.42,
    color: 0x354354,
    roughness: 0.89,
    metalness: 0.05,
    envMapIntensity: 0.18,
  });
  const darkBasaltArchMat = new THREE.MeshStandardMaterial({
    map: naturalBasaltMaps.map,
    bumpMap: naturalBasaltMaps.bumpMap,
    bumpScale: 0.46,
    color: 0x222c3a,
    roughness: 0.93,
    metalness: 0.05,
    envMapIntensity: 0.12,
  });
  const dockWoodMat = new THREE.MeshStandardMaterial({
    map: barkMaps.map,
    bumpMap: barkMaps.bumpMap,
    bumpScale: 0.05,
    color: 0x866348,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.24,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: barkMaps.map,
    color: 0x453224,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x1b2028,
    roughness: 0.58,
    metalness: 0.72,
    envMapIntensity: 0.32,
  });
  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffe4ad,
    emissive: new THREE.Color(0xffa43c),
    emissiveIntensity: 2.15,
    roughness: 0.22,
    metalness: 0.0,
  });
  const lilyMat = new THREE.MeshStandardMaterial({
    map: lilyTex,
    color: 0x3e744c,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.14,
    side: THREE.DoubleSide,
  });
  const lotusMat = new THREE.MeshStandardMaterial({
    color: 0xf4e4ea,
    emissive: new THREE.Color(0x36222e),
    emissiveIntensity: 0.42,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.24,
  });
  const reedMat = new THREE.MeshStandardMaterial({
    color: 0x1e3829,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const paperLanternMat = new THREE.MeshStandardMaterial({
    color: 0xffe8c0,
    emissive: new THREE.Color(0xff9c38),
    emissiveIntensity: 1.95,
    roughness: 0.55,
    metalness: 0.0,
  });
  const vineMat = new THREE.MeshStandardMaterial({
    color: 0x162f1f,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });
  const mushroomMat = new THREE.MeshStandardMaterial({
    color: 0x38887a,
    emissive: new THREE.Color(0x16786a),
    emissiveIntensity: 0.34,
    roughness: 0.68,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const cyanCrystalMat = new THREE.MeshStandardMaterial({
    color: 0x2a787e,
    emissive: new THREE.Color(0x16807c),
    emissiveIntensity: 0.72,
    roughness: 0.18,
    metalness: 0.12,
    envMapIntensity: 0.45,
  });
  const amberCrystalMat = new THREE.MeshStandardMaterial({
    color: 0x825a2b,
    emissive: new THREE.Color(0xb06820),
    emissiveIntensity: 0.68,
    roughness: 0.22,
    metalness: 0.1,
    envMapIntensity: 0.4,
  });
  const fireflyOrbMat = new THREE.MeshStandardMaterial({
    color: 0xfff4c2,
    emissive: new THREE.Color(0xffd268),
    emissiveIntensity: 2.0,
    roughness: 0.18,
    metalness: 0.0,
  });
  const crimsonTempleMat = new THREE.MeshStandardMaterial({
    map: lacquerWoodMaps.map,
    bumpMap: lacquerWoodMaps.bumpMap,
    bumpScale: 0.09,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.04,
    envMapIntensity: 0.14,
  });
  const chineseRoofTileMat = new THREE.MeshStandardMaterial({
    map: chineseRoofMaps.map,
    bumpMap: chineseRoofMaps.bumpMap,
    bumpScale: 0.28,
    color: 0xd0d8e0,
    roughness: 0.74,
    metalness: 0.08,
    envMapIntensity: 0.16,
    side: THREE.DoubleSide,
  });
  const templeGoldMat = new THREE.MeshStandardMaterial({
    color: 0x8f6b32,
    emissive: new THREE.Color(0x1f1404),
    emissiveIntensity: 0.18,
    roughness: 0.44,
    metalness: 0.76,
    envMapIntensity: 0.34,
  });
  const shojiGlowMat = new THREE.MeshStandardMaterial({
    map: chineseLatticeMaps.map,
    emissiveMap: chineseLatticeMaps.emissiveMap,
    bumpMap: chineseLatticeMaps.bumpMap,
    bumpScale: 0.12,
    color: 0xffffff,
    emissive: new THREE.Color(0xffb45c),
    emissiveIntensity: 0.92,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.12,
    side: THREE.DoubleSide,
  });
  const redSilkLanternMat = new THREE.MeshStandardMaterial({
    map: silkLanternMaps.map,
    emissiveMap: silkLanternMaps.emissiveMap,
    color: 0xffffff,
    emissive: new THREE.Color(0xff7228),
    emissiveIntensity: 1.35,
    roughness: 0.56,
    metalness: 0.0,
  });
  const bambooCulmMat = new THREE.MeshStandardMaterial({
    map: bambooCulmTex,
    color: 0xaad4b0,
    roughness: 0.58,
    metalness: 0.02,
    envMapIntensity: 0.16,
  });
  const bambooLeafMat = new THREE.MeshStandardMaterial({
    map: bambooLeafTex,
    color: 0x86ba8c,
    alphaTest: 0.28,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.1,
    side: THREE.DoubleSide,
  });
  const willowCurtainMat = new THREE.MeshStandardMaterial({
    map: willowCurtainTex,
    color: 0x7eb07c,
    alphaTest: 0.22,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.1,
    side: THREE.DoubleSide,
  });

  disposables.push(
    barkMat,
    pineMat,
    bridgeStoneMat,
    darkBridgeStoneMat,
    basaltArchMat,
    darkBasaltArchMat,
    dockWoodMat,
    darkWoodMat,
    ironMat,
    lanternGlassMat,
    lilyMat,
    lotusMat,
    reedMat,
    paperLanternMat,
    vineMat,
    mushroomMat,
    cyanCrystalMat,
    amberCrystalMat,
    fireflyOrbMat,
    crimsonTempleMat,
    chineseRoofTileMat,
    templeGoldMat,
    shojiGlowMat,
    redSilkLanternMat,
    bambooCulmMat,
    bambooLeafMat,
    willowCurtainMat
  );

  // =========================================================================
  // 1. FEATHERED ANCIENT CONIFER / PINE & REDWOOD FOREST (~210 INSTANCED TREES)
  // =========================================================================
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.42, 12.2, 8);
  trunkGeo.translate(0, 6.1, 0);

  const foliageGeo = createFeatheredConiferCanopyGeometry();

  const treeRng = createRng(4831);
  const treePlacements: TreePlacement[] = [];
  const treeCount = 260;

  let attempts = 0;
  while (treePlacements.length < treeCount && attempts < 3400) {
    attempts++;
    const u = treeRng() * 0.612;
    // Skip both waterfalls, Moon Bridge 1, AND keep Stations 09..13 Cosmic Observatory horizon completely unobstructed!
    if ((u > 0.080 && u < 0.114) || (u > 0.182 && u < 0.226)) continue;
    if (u > 0.606) continue;
    if (Math.abs(u - 0.038) < 0.009) continue;

    const side = treeRng() < 0.5 ? -1 : 1;
    // Keep clearings around the 2 Chinese Pagoda Temples & 2 Waterside Pavilions so trees never pierce roofs
    if (Math.abs(u - 0.066) < 0.014 && side > 0) continue;
    if (Math.abs(u - 0.276) < 0.016 && side < 0) continue;
    if (Math.abs(u - 0.130) < 0.012 && side < 0) continue;
    if (Math.abs(u - 0.556) < 0.012 && side > 0) continue;
    const isSanctuary = u > 0.220 && u < 0.348;
    const isHighlandRedwood = u > 0.525 && u <= 0.606;
    const minLat = isSanctuary ? 19.0 : 12.2;
    const maxLat = isSanctuary ? 37.5 : 33.5;
    const lateralX =
      side * (minLat + Math.pow(treeRng(), 0.85) * (maxLat - minLat));
    const baseZ = VALLEY_LOOP_LENGTH * (1 - u);

    const redwoodBoost = isHighlandRedwood ? 1.28 : 1.0;
    const scaleY = (0.78 + treeRng() * 0.92) * redwoodBoost;
    const scaleXZ = (0.76 + treeRng() * 0.65) * (isHighlandRedwood ? 1.15 : 1.0);

    treePlacements.push({
      baseZ,
      lateralX,
      scaleY,
      scaleXZ,
      rotY: treeRng() * Math.PI * 2,
    });
  }

  const trunkInst = new THREE.InstancedMesh(
    trunkGeo,
    barkMat,
    treePlacements.length
  );
  const foliageInst = new THREE.InstancedMesh(
    foliageGeo,
    pineMat,
    treePlacements.length
  );
  trunkInst.frustumCulled = false;
  foliageInst.frustumCulled = false;

  const tmpColor = new THREE.Color();
  for (let i = 0; i < treePlacements.length; i++) {
    const uTree = 1 - treePlacements[i].baseZ / VALLEY_LOOP_LENGTH;
    if (uTree > 0.526) {
      // Station 08 Golden Dawn Highlands: tall warm evergreen-cedar & russet-tinted redwood needles
      tmpColor.setHSL(
        0.34 + (treeRng() - 0.5) * 0.055,
        0.36 + treeRng() * 0.16,
        0.36 + treeRng() * 0.18
      );
    } else if (uTree > 0.436) {
      // Station 07 Glacial Frost Valley: snow-dusted alpine frost pines (silvery blue-white needles!)
      tmpColor.setHSL(
        0.56 + (treeRng() - 0.5) * 0.035,
        0.24 + treeRng() * 0.12,
        0.64 + treeRng() * 0.18
      );
    } else if (uTree > 0.346) {
      // Station 06 Autumn Maple & Lavender Valley: warm russet-plum conifers framing the scarlet maples
      tmpColor.setHSL(
        0.07 + (treeRng() - 0.5) * 0.06,
        0.44 + treeRng() * 0.18,
        0.34 + treeRng() * 0.16
      );
    } else if (uTree > 0.108 && uTree < 0.190) {
      // Station 03 Deep Cypress Gorge: cool blue-slate alpine spruce needles
      tmpColor.setHSL(
        0.47 + (treeRng() - 0.5) * 0.045,
        0.34 + treeRng() * 0.16,
        0.35 + treeRng() * 0.18
      );
    } else {
      // Station 01 Headwaters & Station 05 Mirror Sanctuary: rich nocturnal emerald pine
      tmpColor.setHSL(
        0.41 + (treeRng() - 0.5) * 0.055,
        0.35 + treeRng() * 0.18,
        0.38 + treeRng() * 0.2
      );
    }
    foliageInst.setColorAt(i, tmpColor);
  }
  if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;

  root.add(trunkInst);
  root.add(foliageInst);
  disposables.push(trunkGeo, foliageGeo);

  // =========================================================================
  // 1b. SWAYING BAMBOO GROVES (96 INSTANCED CLUSTERS) & 8 LAKESIDE WEEPING WILLOWS
  // =========================================================================
  const bambooGeos = createBambooClusterGeometries();
  disposables.push(bambooGeos.culmGeo, bambooGeos.leafGeo);

  const bambooRng = createRng(6719);
  const bambooPlacements: WaterPropPlacement[] = [];
  for (let i = 0; i < 96; i++) {
    const zoneRoll = bambooRng();
    let u: number;
    let latRange: [number, number];
    if (zoneRoll < 0.32) {
      u = 0.006 + bambooRng() * 0.072;
      latRange = [8.2, 16.5];
    } else if (zoneRoll < 0.54) {
      u = 0.114 + bambooRng() * 0.068;
      latRange = [10.4, 17.5];
    } else if (zoneRoll < 0.82) {
      u = 0.226 + bambooRng() * 0.114;
      latRange = [14.5, 22.5];
    } else {
      u = 0.532 + bambooRng() * 0.070;
      latRange = [9.2, 16.2];
    }
    const side = bambooRng() < 0.5 ? -1 : 1;
    if (Math.abs(u - 0.066) < 0.011 && side > 0) continue;
    if (Math.abs(u - 0.276) < 0.013 && side < 0) continue;
    if (Math.abs(u - 0.038) < 0.008 || Math.abs(u - 0.328) < 0.008) continue;

    bambooPlacements.push({
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX: side * (latRange[0] + bambooRng() * (latRange[1] - latRange[0])),
      scale: 0.78 + bambooRng() * 0.52,
      rotY: bambooRng() * Math.PI * 2,
      phase: bambooRng() * Math.PI * 2,
    });
  }

  const bambooCulmInst = new THREE.InstancedMesh(
    bambooGeos.culmGeo,
    bambooCulmMat,
    bambooPlacements.length
  );
  const bambooLeafInst = new THREE.InstancedMesh(
    bambooGeos.leafGeo,
    bambooLeafMat,
    bambooPlacements.length
  );
  bambooCulmInst.frustumCulled = false;
  bambooLeafInst.frustumCulled = false;
  root.add(bambooCulmInst);
  root.add(bambooLeafInst);

  // 8 Sculpted Lakeside Weeping Willows arching gracefully over the water & swaying in the night breeze
  const willowSpecs = [
    { u: 0.025, lateralX: -9.0, rotY: 0.15, scale: 1.05 },
    { u: 0.052, lateralX: -9.4, rotY: -0.2, scale: 1.12 },
    { u: 0.074, lateralX: 9.6, rotY: Math.PI + 0.25, scale: 0.96 },
    { u: 0.142, lateralX: 10.6, rotY: Math.PI - 0.18, scale: 1.08 },
    { u: 0.236, lateralX: -14.2, rotY: 0.22, scale: 1.18 },
    { u: 0.288, lateralX: 14.8, rotY: Math.PI - 0.2, scale: 1.15 },
    { u: 0.316, lateralX: -14.8, rotY: -0.16, scale: 1.12 },
    { u: 0.342, lateralX: 14.2, rotY: Math.PI + 0.15, scale: 1.08 },
  ];
  const weepingWillows = willowSpecs.map((spec, idx) => {
    const built = createWeepingWillow(barkMat, willowCurtainMat, 9100 + idx * 37);
    built.group.scale.setScalar(spec.scale);
    root.add(built.group);
    return {
      ...built,
      baseZ: VALLEY_LOOP_LENGTH * (1 - spec.u),
      lateralX: spec.lateralX,
      rotY: spec.rotY,
      phase: idx * 1.17,
    };
  });

  // =========================================================================
  // 2. ARCHITECTURAL & GEOLOGICAL LANDMARKS (MOON BRIDGES, PAIFANG GATE, PAGODAS, STAIRS)
  // =========================================================================
  const stoneBridge = createChineseMoonBridge(
    bridgeStoneMat,
    darkBridgeStoneMat,
    crimsonTempleMat,
    templeGoldMat,
    redSilkLanternMat,
    ironMat,
    glowTex
  );
  root.add(stoneBridge);

  const sanctuaryMoonBridge = createChineseMoonBridge(
    bridgeStoneMat,
    darkBridgeStoneMat,
    crimsonTempleMat,
    templeGoldMat,
    redSilkLanternMat,
    ironMat,
    glowTex
  );
  sanctuaryMoonBridge.scale.set(1.18, 1.08, 1.05);
  root.add(sanctuaryMoonBridge);

  const woodenDock = createWoodenLanternDock(
    dockWoodMat,
    darkWoodMat,
    ironMat,
    lanternGlassMat,
    glowTex
  );
  root.add(woodenDock);

  const basaltArch = createNaturalBasaltArch(
    basaltArchMat,
    darkBasaltArchMat,
    vineMat
  );
  root.add(basaltArch);

  const fireflyCavern = createFireflyCavernGrotto(
    basaltArchMat,
    darkBasaltArchMat,
    vineMat,
    cyanCrystalMat,
    amberCrystalMat,
    fireflyOrbMat,
    glowTex
  );
  root.add(fireflyCavern.group);

  const sanctuaryGate = createChinesePaifangGate(
    bridgeStoneMat,
    darkBridgeStoneMat,
    crimsonTempleMat,
    chineseRoofTileMat,
    templeGoldMat,
    redSilkLanternMat,
    ironMat,
    glowTex
  );
  root.add(sanctuaryGate);

  // 2 Monumental 3-Story Traditional Chinese Pagoda Temples + hillside stairways, timber docks, incense censers & fluttering silk banners!
  const incenseSmokeMat = createIncenseSmokeMaterial();
  const bannerSilkMat = new THREE.MeshStandardMaterial({
    color: 0xa4241c,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
    envMapIntensity: 0.24,
  });
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0xff9842,
    emissive: new THREE.Color(0xff5a18),
    emissiveIntensity: 2.0,
    roughness: 0.4,
  });
  disposables.push(incenseSmokeMat, bannerSilkMat, emberMat);

  const silkBanners: Array<{ mesh: THREE.Mesh; phase: number }> = [];

  const chinesePagodaSpecs = [
    { u: 0.066, lateralX: 9.8, rotY: 0.1 },
    { u: 0.276, lateralX: -12.6, rotY: Math.PI - 0.12 },
  ];
  const chinesePagodas = chinesePagodaSpecs.map((spec, idx) => {
    const baseZ = VALLEY_LOOP_LENGTH * (1 - spec.u);
    const group = createChinesePagodaTemple(
      bridgeStoneMat,
      darkBasaltArchMat,
      crimsonTempleMat,
      chineseRoofTileMat,
      templeGoldMat,
      shojiGlowMat,
      redSilkLanternMat,
      ironMat,
      glowTex
    );
    const stairs = createMountainStoneStairway(
      bridgeStoneMat,
      darkBridgeStoneMat,
      lanternGlassMat,
      glowTex,
      baseZ,
      spec.lateralX,
      spec.rotY
    );
    group.add(stairs);

    // 1. Cast-bronze tripod incense censer (Ding) on terrace + rising translucent smoke wisps
    const censerGroup = new THREE.Group();
    censerGroup.position.set(-3.4, 1.55, 2.2);
    for (let leg = 0; leg < 3; leg++) {
      const a = (leg / 3) * Math.PI * 2;
      const legMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.04, 0.42, 6),
        templeGoldMat
      );
      legMesh.position.set(Math.cos(a) * 0.24, 0.2, Math.sin(a) * 0.24);
      censerGroup.add(legMesh);
    }
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.3, 0.44, 10),
      templeGoldMat
    );
    bowl.position.y = 0.56;
    censerGroup.add(bowl);
    const embers = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 10),
      emberMat
    );
    embers.rotation.x = -Math.PI / 2;
    embers.position.y = 0.79;
    censerGroup.add(embers);
    for (const rotY of [0, Math.PI * 0.5]) {
      const smokePlane = new THREE.Mesh(
        new THREE.PlaneGeometry(1.45, 4.6, 2, 12),
        incenseSmokeMat
      );
      smokePlane.position.y = 3.05;
      smokePlane.rotation.y = rotY;
      smokePlane.renderOrder = 4;
      censerGroup.add(smokePlane);
    }
    group.add(censerGroup);

    // 2. Pair of fluttering crimson-and-gold silk prayer banners on lacquered timber poles
    for (const bSide of [-1, 1]) {
      const poleX = -3.85;
      const poleZ = bSide * 3.15;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.065, 4.2, 6),
        crimsonTempleMat
      );
      pole.position.set(poleX, 3.55, poleZ);
      group.add(pole);
      const crossbar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.85, 6),
        templeGoldMat
      );
      crossbar.rotation.x = Math.PI / 2;
      crossbar.position.set(poleX, 5.45, poleZ);
      group.add(crossbar);

      const clothGeo = new THREE.PlaneGeometry(0.68, 2.25, 2, 6);
      clothGeo.translate(0, -1.12, 0);
      const bannerMesh = new THREE.Mesh(clothGeo, bannerSilkMat);
      bannerMesh.position.set(poleX, 5.42, poleZ);
      bannerMesh.rotation.y = Math.PI / 2;
      group.add(bannerMesh);
      silkBanners.push({ mesh: bannerMesh, phase: idx * 2.1 + bSide * 0.9 });
    }

    // 3. Handcrafted timber waterside jetty jutting gracefully from the pagoda terrace toward the water
    const jetty = new THREE.Group();
    jetty.position.set(-4.9, 0.28, 0.0);
    const jettyDeck = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.16, 2.2),
      darkWoodMat
    );
    jettyDeck.position.set(-1.1, 0.1, 0);
    jetty.add(jettyDeck);
    for (const pz of [-0.92, 0.92]) {
      for (const px of [-2.75, -0.45]) {
        const piling = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.13, 3.6, 7),
          barkMat
        );
        piling.position.set(px, -1.25, pz);
        jetty.add(piling);
      }
    }
    const dockLampPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.07, 1.95, 6),
      crimsonTempleMat
    );
    dockLampPost.position.set(-2.75, 1.05, 0.92);
    jetty.add(dockLampPost);
    addChineseSilkLantern(
      jetty,
      -2.75,
      1.95,
      0.92,
      0.58,
      redSilkLanternMat,
      templeGoldMat,
      ironMat,
      glowTex
    );
    group.add(jetty);

    root.add(group);
    return {
      group,
      baseZ,
      lateralX: spec.lateralX,
      rotY: spec.rotY,
    };
  });

  // 4 Wet Dark Basalt Waterfall Cliff Buttresses & Protruding Mid-Fall Rock Ledges with splash mist
  const wetBasaltMat = new THREE.MeshStandardMaterial({
    map: naturalBasaltMaps.map,
    bumpMap: naturalBasaltMaps.bumpMap,
    bumpScale: 0.28,
    color: 0x1d2630,
    roughness: 0.56,
    metalness: 0.06,
    envMapIntensity: 0.34,
  });
  disposables.push(wetBasaltMat);

  const cascadeOutcropSpecs = [
    { u: 0.088, lateralX: -15.8, scaleX: 4.4, scaleY: 9.8, scaleZ: 4.2, rotY: 0.35 },
    { u: 0.101, lateralX: 16.2, scaleX: 4.6, scaleY: 11.6, scaleZ: 4.4, rotY: -0.45 },
    { u: 0.196, lateralX: -17.4, scaleX: 5.2, scaleY: 14.5, scaleZ: 4.8, rotY: 0.28 },
    { u: 0.210, lateralX: 17.6, scaleX: 5.4, scaleY: 15.8, scaleZ: 5.0, rotY: -0.38 },
  ];
  const cascadeOutcrops = cascadeOutcropSpecs.map((spec) => {
    const grp = new THREE.Group();
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
    const rock = new THREE.Mesh(rockGeo, wetBasaltMat);
    rock.scale.set(spec.scaleX, spec.scaleY, spec.scaleZ);
    grp.add(rock);

    const ledge = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.62, 0),
      wetBasaltMat
    );
    ledge.scale.set(spec.scaleX * 0.68, spec.scaleY * 0.34, spec.scaleZ * 0.76);
    ledge.position.set(-Math.sign(spec.lateralX) * spec.scaleX * 0.42, spec.scaleY * 0.14, 0.8);
    grp.add(ledge);

    const splashSpriteMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xaad2ec,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    disposables.push(splashSpriteMat);
    const splashSprite = new THREE.Sprite(splashSpriteMat);
    splashSprite.scale.set(9.0, 9.0, 1);
    splashSprite.position.set(-Math.sign(spec.lateralX) * spec.scaleX * 0.56, spec.scaleY * 0.22, 1.4);
    grp.add(splashSprite);

    grp.rotation.y = spec.rotY;
    root.add(grp);
    return {
      group: grp,
      baseZ: VALLEY_LOOP_LENGTH * (1 - spec.u),
      lateralX: spec.lateralX,
    };
  });

  // 260 Instanced Sculpted 3D Arching Woodland Fern Rosettes blanketing mossy banks (1 draw call!)
  const fernFronds: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 7; f++) {
    const angle = (f / 7) * Math.PI * 2 + (f % 2) * 0.18;
    const len = 1.18 + (f % 3) * 0.22;
    const frond = new THREE.PlaneGeometry(0.36, len, 2, 5);
    const pos = frond.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < pos.count; vi++) {
      const px = pos.getX(vi);
      const py = pos.getY(vi) + len * 0.5; // 0..len
      const t = py / len;
      const taper = Math.sin(Math.min(1, t * 1.06) * Math.PI);
      const archZ = -t * len * 0.68;
      const archY = Math.sin(t * Math.PI * 0.76) * len * 0.52;
      const midCrease = Math.abs(px) * 0.18;
      pos.setXYZ(vi, px * (0.28 + 0.92 * taper), archY - midCrease, archZ);
    }
    frond.rotateY(angle);
    frond.computeVertexNormals();
    fernFronds.push(frond);
  }
  const fern3DGeo = mergeSimpleGeometries(fernFronds);
  fernFronds.forEach((fg) => fg.dispose());
  const fern3DMat = new THREE.MeshStandardMaterial({
    color: 0x20422c,
    roughness: 0.84,
    metalness: 0.0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.20,
  });
  disposables.push(fern3DGeo, fern3DMat);

  const fernRng = createRng(7319);
  const fernPlacements: WaterPropPlacement[] = [];
  for (let i = 0; i < 520; i++) {
    const u = fernRng() * 0.610;
    // Avoid steep waterfall chutes, icy Glacier Station 07, and Cosmic Observatory Stations 09..13
    if ((u > 0.080 && u < 0.114) || (u > 0.182 && u < 0.226)) continue;
    if (u > 0.436 && u < 0.526) continue;
    if (u > 0.606) continue;
    const side = fernRng() < 0.5 ? -1 : 1;
    const isLake = u > 0.222 && u < 0.350;
    const minLat = isLake ? 10.6 : 5.0;
    const maxLat = isLake ? 22.8 : 19.2;
    fernPlacements.push({
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX: side * (minLat + Math.pow(fernRng(), 1.15) * (maxLat - minLat)),
      scale: 0.78 + fernRng() * 0.96,
      rotY: fernRng() * Math.PI * 2,
      phase: fernRng() * Math.PI * 2,
    });
  }
  const fern3DInst = new THREE.InstancedMesh(
    fern3DGeo,
    fern3DMat,
    fernPlacements.length
  );
  fern3DInst.frustumCulled = false;
  root.add(fern3DInst);

  // =========================================================================
  // 2b. 60 SCULPTED SAKURA TREES, 54 AUTUMN MAPLE (MOMIJI) TREES, GLACIAL ICE SPIRES & ICE FLOES
  // =========================================================================
  const sakuraTex = createSakuraBlossomTexture(maxAnisotropy);
  const sakuraBlossomMat = new THREE.MeshStandardMaterial({
    map: sakuraTex,
    color: 0xfbe2ea,
    emissive: new THREE.Color(0x28101a),
    emissiveIntensity: 0.42,
    alphaTest: 0.32,
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.28,
  });
  const sakuraGeos = createSakuraTreeGeometries();
  disposables.push(sakuraTex, sakuraBlossomMat, sakuraGeos.trunkGeo, sakuraGeos.blossomGeo);

  const sakuraRng = createRng(9371);
  const sakuraPlacements: WaterPropPlacement[] = [];
  // Hero Sakura trees purposefully framing Pagodas, Moon Bridges, Sanctuary Lake & Dawn Highlands
  const heroSakuraSpots: Array<{ u: number; side: number; lat: number; scale: number }> = [
    { u: 0.018, side: -1, lat: 9.2, scale: 1.12 },
    { u: 0.032, side: 1, lat: 9.4, scale: 1.08 },
    { u: 0.048, side: -1, lat: 9.6, scale: 1.18 },
    { u: 0.060, side: 1, lat: 12.6, scale: 1.15 },
    { u: 0.072, side: 1, lat: 10.6, scale: 1.10 },
    { u: 0.078, side: -1, lat: 9.5, scale: 1.04 },
    { u: 0.124, side: 1, lat: 11.4, scale: 1.12 },
    { u: 0.142, side: -1, lat: 11.6, scale: 1.16 },
    { u: 0.168, side: 1, lat: 11.2, scale: 1.08 },
    { u: 0.240, side: 1, lat: 14.2, scale: 1.24 },
    { u: 0.260, side: -1, lat: 15.2, scale: 1.22 },
    { u: 0.268, side: 1, lat: 14.6, scale: 1.18 },
    { u: 0.290, side: -1, lat: 14.8, scale: 1.25 },
    { u: 0.312, side: 1, lat: 15.0, scale: 1.20 },
    { u: 0.336, side: -1, lat: 14.4, scale: 1.18 },
    { u: 0.342, side: 1, lat: 14.2, scale: 1.16 },
    { u: 0.536, side: -1, lat: 9.8, scale: 1.14 },
    { u: 0.564, side: 1, lat: 10.2, scale: 1.18 },
    { u: 0.584, side: -1, lat: 10.4, scale: 1.12 },
    { u: 0.598, side: 1, lat: 9.8, scale: 1.10 },
  ];
  for (const hs of heroSakuraSpots) {
    sakuraPlacements.push({
      baseZ: VALLEY_LOOP_LENGTH * (1 - hs.u),
      lateralX: hs.side * hs.lat,
      scale: hs.scale,
      rotY: hs.side > 0 ? Math.PI + (sakuraRng() - 0.5) * 0.45 : (sakuraRng() - 0.5) * 0.45,
      phase: sakuraRng() * Math.PI * 2,
    });
  }
  // 42 additional procedural Sakura trees across Headwaters, Gorge, Sanctuary & Dawn Highlands
  for (let i = 0; i < 42; i++) {
    const u = sakuraRng() * 0.606;
    if ((u > 0.080 && u < 0.114) || (u > 0.182 && u < 0.226)) continue;
    if (u > 0.344 && u < 0.528) continue; // Autumn Maple & Glacier biomes have their own signature trees!
    if (u > 0.604) continue; // Keep Stations 09..13 Cosmic Observatory open
    if (Math.abs(u - 0.038) < 0.008 || Math.abs(u - 0.328) < 0.008 || Math.abs(u - 0.248) < 0.008) continue;
    const side = sakuraRng() < 0.5 ? -1 : 1;
    if (Math.abs(u - 0.066) < 0.010 && side > 0) continue;
    if (Math.abs(u - 0.276) < 0.012 && side < 0) continue;
    const isLake = u > 0.222 && u < 0.346;
    const minLat = isLake ? 13.8 : 8.4;
    const maxLat = isLake ? 22.0 : 16.5;
    sakuraPlacements.push({
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX: side * (minLat + sakuraRng() * (maxLat - minLat)),
      scale: 0.84 + sakuraRng() * 0.48,
      rotY: side > 0 ? Math.PI + (sakuraRng() - 0.5) * 0.65 : (sakuraRng() - 0.5) * 0.65,
      phase: sakuraRng() * Math.PI * 2,
    });
  }

  const sakuraTrunkInst = new THREE.InstancedMesh(
    sakuraGeos.trunkGeo,
    barkMat,
    sakuraPlacements.length
  );
  const sakuraBlossomInst = new THREE.InstancedMesh(
    sakuraGeos.blossomGeo,
    sakuraBlossomMat,
    sakuraPlacements.length
  );
  sakuraTrunkInst.frustumCulled = false;
  sakuraBlossomInst.frustumCulled = false;
  const sakuraTints = [
    new THREE.Color('#ffdce7'),
    new THREE.Color('#f6bdd0'),
    new THREE.Color('#fff0f5'),
    new THREE.Color('#ec9fb9'),
    new THREE.Color('#fbe4eb'),
  ];
  for (let i = 0; i < sakuraPlacements.length; i++) {
    sakuraBlossomInst.setColorAt(i, sakuraTints[i % sakuraTints.length]);
  }
  if (sakuraBlossomInst.instanceColor) sakuraBlossomInst.instanceColor.needsUpdate = true;
  root.add(sakuraTrunkInst);
  root.add(sakuraBlossomInst);

  // BIOME 6 (NEW): 54 Sculpted Japanese Autumn Maple (Momiji) Trees across u = 0.486..0.612 (2 draw calls!)
  const mapleTex = createAutumnMapleTexture(maxAnisotropy);
  const mapleLeafMat = new THREE.MeshStandardMaterial({
    map: mapleTex,
    color: 0xffd2b8,
    emissive: new THREE.Color(0x3a100c),
    emissiveIntensity: 0.45,
    alphaTest: 0.30,
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.28,
  });
  disposables.push(mapleTex, mapleLeafMat);

  const mapleRng = createRng(8429);
  const maplePlacements: WaterPropPlacement[] = [];
  for (let i = 0; i < 54; i++) {
    const u = 0.348 + (i / 54) * 0.088 + (mapleRng() - 0.5) * 0.003;
    const side = i % 2 === 0 ? -1 : 1;
    const lat = 8.4 + Math.pow(mapleRng(), 0.9) * 11.5;
    maplePlacements.push({
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX: side * lat,
      scale: 0.92 + mapleRng() * 0.54,
      rotY: side > 0 ? Math.PI + (mapleRng() - 0.5) * 0.7 : (mapleRng() - 0.5) * 0.7,
      phase: mapleRng() * Math.PI * 2,
    });
  }
  const mapleTrunkInst = new THREE.InstancedMesh(
    sakuraGeos.trunkGeo,
    barkMat,
    maplePlacements.length
  );
  const mapleLeafInst = new THREE.InstancedMesh(
    sakuraGeos.blossomGeo,
    mapleLeafMat,
    maplePlacements.length
  );
  mapleTrunkInst.frustumCulled = false;
  mapleLeafInst.frustumCulled = false;
  const mapleTints = [
    new THREE.Color('#ff5e3a'), // Scarlet momiji
    new THREE.Color('#e63832'), // Deep crimson
    new THREE.Color('#ff9438'), // Golden autumn amber
    new THREE.Color('#d42c44'), // Ruby twilight maple
    new THREE.Color('#f47228'), // Burnt vermilion
  ];
  for (let i = 0; i < maplePlacements.length; i++) {
    mapleLeafInst.setColorAt(i, mapleTints[i % mapleTints.length]);
  }
  if (mapleLeafInst.instanceColor) mapleLeafInst.instanceColor.needsUpdate = true;
  root.add(mapleTrunkInst);
  root.add(mapleLeafInst);

  // BIOME 7: Photorealistic Sculpted Glacial Icebergs (Pinnacled Seracs + Wave-Eroded Tabular Bergs) & Floating Sea-Ice Floes
  const glacierIceMaps = createGlacialIceTextures(maxAnisotropy);
  const glacierSpireGeo = createGlacialPinnacleIcebergGeometry();
  const glacierTabularGeo = createTabularIcebergGeometry();

  const glacierIceMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: glacierIceMaps.map,
    bumpMap: glacierIceMaps.bumpMap,
    bumpScale: 0.28,
    roughnessMap: glacierIceMaps.roughnessMap,
    roughness: 0.72,
    metalness: 0.02,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
    vertexColors: true,
    envMapIntensity: 0.95,
  });
  // Physical glacial subsurface cyan-turquoise light scattering + crisp moonlit icy rim highlight
  glacierIceMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 iceViewDir = normalize(vViewPosition);
      float iceNdotV = clamp(abs(dot(normal, iceViewDir)), 0.0, 1.0);
      float iceFresnel = pow(1.0 - iceNdotV, 2.8);
      // Deep translucent glacial turquoise glow scattering through fractured crystal walls
      vec3 iceSubsurface = vec3(0.055, 0.21, 0.34) * (0.28 + 0.72 * iceFresnel);
      vec3 iceRim = vec3(0.58, 0.84, 0.98) * pow(1.0 - iceNdotV, 4.2) * 0.32;
      gl_FragColor.rgb += iceSubsurface + iceRim;
      #include <dithering_fragment>
      `
    );
  };

  const iceFloeGeo = createIceFloeGeometry();
  const iceFloeMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: glacierIceMaps.map,
    bumpMap: glacierIceMaps.bumpMap,
    bumpScale: 0.16,
    roughnessMap: glacierIceMaps.roughnessMap,
    roughness: 0.78,
    metalness: 0.02,
    clearcoat: 0.42,
    clearcoatRoughness: 0.28,
    vertexColors: true,
    envMapIntensity: 0.88,
  });
  iceFloeMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 floeViewDir = normalize(vViewPosition);
      float floeFresnel = pow(1.0 - clamp(abs(dot(normal, floeViewDir)), 0.0, 1.0), 3.0);
      gl_FragColor.rgb += vec3(0.06, 0.22, 0.35) * (0.18 + 0.52 * floeFresnel);
      #include <dithering_fragment>
      `
    );
  };

  disposables.push(
    glacierIceMaps.map,
    glacierIceMaps.bumpMap,
    glacierIceMaps.roughnessMap,
    glacierSpireGeo,
    glacierTabularGeo,
    glacierIceMat,
    iceFloeGeo,
    iceFloeMat
  );

  const glacierRng = createRng(7193);
  const glacierSpirePlacements: WaterPropPlacement[] = [];
  const glacierTabularPlacements: WaterPropPlacement[] = [];
  for (let i = 0; i < 42; i++) {
    const u = 0.438 + (i / 42) * 0.090 + (glacierRng() - 0.5) * 0.003;
    const side = i % 2 === 0 ? -1 : 1;
    const lat = 8.6 + glacierRng() * 12.2;
    const placement: WaterPropPlacement = {
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX: side * lat,
      scale: 0.82 + glacierRng() * 0.92,
      rotY: glacierRng() * Math.PI * 2,
      phase: glacierRng() * Math.PI * 2,
    };
    if (i % 2 === 0) {
      glacierSpirePlacements.push(placement);
    } else {
      glacierTabularPlacements.push(placement);
    }
  }
  const glacierSpireInst = new THREE.InstancedMesh(
    glacierSpireGeo,
    glacierIceMat,
    glacierSpirePlacements.length
  );
  glacierSpireInst.frustumCulled = false;
  root.add(glacierSpireInst);

  const glacierTabularInst = new THREE.InstancedMesh(
    glacierTabularGeo,
    glacierIceMat,
    glacierTabularPlacements.length
  );
  glacierTabularInst.frustumCulled = false;
  root.add(glacierTabularInst);

  const iceFloePlacements: WaterPropPlacement[] = [];
  for (let i = 0; i < 64; i++) {
    const u = 0.440 + (i / 64) * 0.088 + (glacierRng() - 0.5) * 0.003;
    const side = i % 2 === 0 ? -1 : 1;
    // Keep central boat channel clear (|lat| >= 2.9) while scattering realistic floes & smaller brash ice chunks!
    const isSmallBrash = i % 3 === 0;
    const lat = isSmallBrash
      ? 2.9 + glacierRng() * 6.4
      : 3.6 + glacierRng() * 5.6;
    iceFloePlacements.push({
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX: side * lat,
      scale: isSmallBrash
        ? 0.28 + glacierRng() * 0.34
        : 0.62 + glacierRng() * 0.86,
      rotY: glacierRng() * Math.PI * 2,
      phase: glacierRng() * Math.PI * 2,
    });
  }
  const iceFloeInst = new THREE.InstancedMesh(
    iceFloeGeo,
    iceFloeMat,
    iceFloePlacements.length
  );
  iceFloeInst.frustumCulled = false;
  root.add(iceFloeInst);

  // 380 Instanced Sculpted 3D Flowering Woodland Bushes & Twilight Lavender Clumps (Biome 6!)
  const bushGeos = createFloweringBushGeometries();
  const bushLeafMat = new THREE.MeshStandardMaterial({
    color: 0x1d3f2b,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.18,
  });
  const bushBloomMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0x22101a),
    emissiveIntensity: 0.34,
    roughness: 0.62,
    metalness: 0.0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.24,
  });
  disposables.push(bushGeos.leafGeo, bushGeos.bloomGeo, bushLeafMat, bushBloomMat);

  const bushRng = createRng(6133);
  const bushPlacements: WaterPropPlacement[] = [];
  for (let i = 0; i < 380; i++) {
    const u = bushRng() * 0.610;
    if ((u > 0.080 && u < 0.114) || (u > 0.182 && u < 0.226)) continue;
    if (u > 0.436 && u < 0.526) continue; // Snow & ice in Glacier valley
    if (u > 0.606) continue; // Open Cosmic Observatory Stations 09..13
    const side = bushRng() < 0.5 ? -1 : 1;
    const isLake = u > 0.222 && u < 0.348;
    const minLat = isLake ? 10.8 : 5.4;
    const maxLat = isLake ? 23.0 : 19.6;
    bushPlacements.push({
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX: side * (minLat + Math.pow(bushRng(), 1.1) * (maxLat - minLat)),
      scale: 0.72 + bushRng() * 0.86,
      rotY: bushRng() * Math.PI * 2,
      phase: bushRng() * Math.PI * 2,
    });
  }
  const bushLeafInst = new THREE.InstancedMesh(
    bushGeos.leafGeo,
    bushLeafMat,
    bushPlacements.length
  );
  const bushBloomInst = new THREE.InstancedMesh(
    bushGeos.bloomGeo,
    bushBloomMat,
    bushPlacements.length
  );
  bushLeafInst.frustumCulled = false;
  bushBloomInst.frustumCulled = false;
  const bushFlowerPalette = [
    new THREE.Color('#f4b4ca'), // Sakura blush
    new THREE.Color('#d85a7c'), // Wild mountain camellia rose
    new THREE.Color('#f8ece2'), // Moonlit white hydrangea
    new THREE.Color('#c6a4e4'), // Twilight mountain iris / lavender
    new THREE.Color('#f0c890'), // Soft golden meadow flower
    new THREE.Color('#e888a8'), // Cherry rose azalea
  ];
  const autumnLavenderPalette = [
    new THREE.Color('#b67ef0'), // Deep twilight lavender
    new THREE.Color('#9c68de'), // Velvet violet heather
    new THREE.Color('#e8685a'), // Crimson autumn rose
    new THREE.Color('#f0a458'), // Warm marigold amber
  ];
  for (let i = 0; i < bushPlacements.length; i++) {
    const uBush = 1 - bushPlacements[i].baseZ / VALLEY_LOOP_LENGTH;
    if (uBush > 0.346 && uBush < 0.438) {
      bushBloomInst.setColorAt(i, autumnLavenderPalette[i % autumnLavenderPalette.length]);
    } else {
      bushBloomInst.setColorAt(i, bushFlowerPalette[i % bushFlowerPalette.length]);
    }
  }
  if (bushBloomInst.instanceColor) bushBloomInst.instanceColor.needsUpdate = true;
  root.add(bushLeafInst);
  root.add(bushBloomInst);

  // 260 Instanced Floating Cherry-Blossom Petals & Crimson Autumn Maple Leaves drifting across the water surface
  const floatingPetalGeo = createFloatingPetalClusterGeometry();
  const floatingPetalMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0x2e121c),
    emissiveIntensity: 0.42,
    roughness: 0.52,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  disposables.push(floatingPetalGeo, floatingPetalMat);

  const floatPetalRng = createRng(5521);
  const floatingPetalPlacements: WaterPropPlacement[] = [];
  for (let i = 0; i < 260; i++) {
    const roll = floatPetalRng();
    let u: number;
    let maxLat: number;
    if (roll < 0.28) {
      u = 0.006 + floatPetalRng() * 0.072;
      maxLat = 7.4;
    } else if (roll < 0.44) {
      u = 0.114 + floatPetalRng() * 0.068;
      maxLat = 8.8;
    } else if (roll < 0.72) {
      u = 0.226 + floatPetalRng() * 0.116;
      maxLat = 15.0;
    } else if (roll < 0.90) {
      // Station 06 Autumn Maple floating scarlet leaf drifts!
      u = 0.348 + floatPetalRng() * 0.086;
      maxLat = 8.0;
    } else {
      u = 0.530 + floatPetalRng() * 0.072;
      maxLat = 6.8;
    }
    floatingPetalPlacements.push({
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX: (floatPetalRng() * 2 - 1) * maxLat,
      scale: 0.72 + floatPetalRng() * 0.92,
      rotY: floatPetalRng() * Math.PI * 2,
      phase: floatPetalRng() * Math.PI * 2,
    });
  }
  const floatingPetalInst = new THREE.InstancedMesh(
    floatingPetalGeo,
    floatingPetalMat,
    floatingPetalPlacements.length
  );
  floatingPetalInst.frustumCulled = false;
  for (let i = 0; i < floatingPetalPlacements.length; i++) {
    const uPetal = 1 - floatingPetalPlacements[i].baseZ / VALLEY_LOOP_LENGTH;
    if (uPetal > 0.346 && uPetal < 0.438) {
      floatingPetalInst.setColorAt(i, mapleTints[i % mapleTints.length]);
    } else {
      floatingPetalInst.setColorAt(i, sakuraTints[i % sakuraTints.length]);
    }
  }
  if (floatingPetalInst.instanceColor) floatingPetalInst.instanceColor.needsUpdate = true;
  root.add(floatingPetalInst);

  // 2 Traditional Chinese Hexagonal Waterside Pavilions (Ting) perched over calm coves in Station 03 Gorge & Station 08 Dawn Highlands
  const chinesePavilionSpecs = [
    { u: 0.130, lateralX: -10.8, rotY: 0.45 },
    { u: 0.556, lateralX: 10.4, rotY: Math.PI - 0.35 },
  ];
  const chinesePavilions = chinesePavilionSpecs.map((spec) => {
    const group = createChineseWatersidePavilion(
      bridgeStoneMat,
      darkBasaltArchMat,
      crimsonTempleMat,
      chineseRoofTileMat,
      templeGoldMat,
      redSilkLanternMat,
      ironMat,
      glowTex
    );
    root.add(group);
    return {
      group,
      baseZ: VALLEY_LOOP_LENGTH * (1 - spec.u),
      lateralX: spec.lateralX,
      rotY: spec.rotY,
    };
  });

  // 8 Half-Submerged Mossy Fallen Driftwood Logs resting naturally along calm shoreline coves
  const driftwoodGeo = createMossyDriftwoodGeometry();
  disposables.push(driftwoodGeo);
  const driftwoodSpecs = [
    { u: 0.025, lateralX: -6.2, rotY: 0.52, scale: 1.08 },
    { u: 0.068, lateralX: 6.4, rotY: -0.68, scale: 0.95 },
    { u: 0.125, lateralX: -8.2, rotY: 0.36, scale: 1.18 },
    { u: 0.174, lateralX: 8.6, rotY: -0.44, scale: 1.1 },
    { u: 0.238, lateralX: -11.4, rotY: 0.74, scale: 1.25 },
    { u: 0.286, lateralX: 12.2, rotY: -0.58, scale: 1.15 },
    { u: 0.334, lateralX: -12.6, rotY: 0.42, scale: 1.22 },
    { u: 0.392, lateralX: 8.2, rotY: -0.78, scale: 1.05 },
  ];
  const driftwoodInst = new THREE.InstancedMesh(
    driftwoodGeo,
    barkMat,
    driftwoodSpecs.length
  );
  driftwoodInst.frustumCulled = false;
  root.add(driftwoodInst);

  // 10 Ancient mossy stone riverbank lanterns (Tōrō) illuminating scenic coves across the biomes
  const stoneLanternSpecs = [
    { u: 0.018, lateralX: -9.8, rotY: 0.45 },
    { u: 0.060, lateralX: 10.2, rotY: -0.6 },
    { u: 0.138, lateralX: -12.4, rotY: 0.3 },
    { u: 0.178, lateralX: 12.6, rotY: -0.5 },
    { u: 0.242, lateralX: -16.8, rotY: 0.7 },
    { u: 0.274, lateralX: 17.5, rotY: -0.35 },
    { u: 0.322, lateralX: -17.2, rotY: 0.25 },
    { u: 0.386, lateralX: 10.8, rotY: -0.7 },
    { u: 0.550, lateralX: -10.8, rotY: 0.5 },
    { u: 0.606, lateralX: 12.8, rotY: -0.45 },
  ];
  const stoneLanterns = stoneLanternSpecs.map((spec) => {
    const mesh = createStoneGardenLantern(
      bridgeStoneMat,
      darkBridgeStoneMat,
      lanternGlassMat,
      glowTex
    );
    root.add(mesh);
    return {
      group: mesh,
      baseZ: VALLEY_LOOP_LENGTH * (1 - spec.u),
      lateralX: spec.lateralX,
      rotY: spec.rotY,
    };
  });

  const bridgeBaseZ = VALLEY_LOOP_LENGTH * (1 - 0.038);
  const cavernBaseZ = VALLEY_LOOP_LENGTH * (1 - 0.152);
  const dockBaseZ = VALLEY_LOOP_LENGTH * (1 - 0.172);
  const gateBaseZ = VALLEY_LOOP_LENGTH * (1 - 0.248);
  const archBaseZ = VALLEY_LOOP_LENGTH * (1 - 0.302);
  const sanctuaryBridgeBaseZ = VALLEY_LOOP_LENGTH * (1 - 0.328);

  // =========================================================================
  // 3. WATER LILIES, MOONLIT LOTUS BLOSSOMS & LAKESIDE REEDS
  // =========================================================================
  const lilyGeo = createLilyPadGeometry();
  const lotusGeo = createLotusBloomGeometry();
  const reedGeo = createReedClusterGeometry();
  disposables.push(lilyGeo, lotusGeo, reedGeo);

  const floraRng = createRng(8243);
  const lilyPlacements: WaterPropPlacement[] = [];
  const lotusPlacements: WaterPropPlacement[] = [];
  const reedPlacements: WaterPropPlacement[] = [];

  for (let i = 0; i < 340; i++) {
    const roll = floraRng();
    let u: number;
    let latRange: [number, number];
    if (roll < 0.26) {
      u = 0.006 + floraRng() * 0.072;
      latRange = [3.4, 8.2];
    } else if (roll < 0.44) {
      u = 0.114 + floraRng() * 0.068;
      latRange = [4.2, 10.0];
    } else if (roll < 0.86) {
      u = 0.226 + floraRng() * 0.116;
      latRange = [3.8, 16.5];
    } else {
      u = 0.350 + floraRng() * 0.084;
      latRange = [3.6, 8.2];
    }
    const side = floraRng() < 0.5 ? -1 : 1;
    const lateralX =
      side * (latRange[0] + floraRng() * (latRange[1] - latRange[0]));
    const scale = 0.55 + floraRng() * 0.95;
    const item: WaterPropPlacement = {
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX,
      scale,
      rotY: floraRng() * Math.PI * 2,
      phase: floraRng() * Math.PI * 2,
    };
    lilyPlacements.push(item);

    if (floraRng() < 0.44) {
      lotusPlacements.push({
        baseZ: item.baseZ,
        lateralX: item.lateralX,
        scale: 0.72 + floraRng() * 0.55,
        rotY: floraRng() * Math.PI * 2,
        phase: item.phase,
      });
    }
  }

  for (let i = 0; i < 360; i++) {
    const roll = floraRng();
    let u: number;
    let latMin: number;
    let latMax: number;
    if (roll < 0.26) {
      u = 0.004 + floraRng() * 0.074;
      latMin = 6.2;
      latMax = 9.8;
    } else if (roll < 0.46) {
      u = 0.112 + floraRng() * 0.070;
      latMin = 8.4;
      latMax = 12.2;
    } else if (roll < 0.84) {
      u = 0.224 + floraRng() * 0.120;
      latMin = 12.5;
      latMax = 18.2;
    } else {
      u = 0.348 + floraRng() * 0.086;
      latMin = 6.8;
      latMax = 10.6;
    }
    const side = floraRng() < 0.5 ? -1 : 1;
    reedPlacements.push({
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX: side * (latMin + floraRng() * (latMax - latMin)),
      scale: 0.78 + floraRng() * 0.82,
      rotY: floraRng() * Math.PI * 2,
      phase: floraRng() * Math.PI * 2,
    });
  }

  const lilyInst = new THREE.InstancedMesh(
    lilyGeo,
    lilyMat,
    lilyPlacements.length
  );
  const lotusInst = new THREE.InstancedMesh(
    lotusGeo,
    lotusMat,
    lotusPlacements.length
  );
  const reedInst = new THREE.InstancedMesh(
    reedGeo,
    reedMat,
    reedPlacements.length
  );
  lilyInst.frustumCulled = false;
  lotusInst.frustumCulled = false;
  reedInst.frustumCulled = false;

  root.add(lilyInst);
  root.add(lotusInst);
  root.add(reedInst);

  // =========================================================================
  // 3b. BIOLUMINESCENT NOCTURNAL MUSHROOM CLUSTERS ALONG GORGE, SANCTUARY & AUTUMN ROOTS
  // =========================================================================
  const mushroomGeo = createMushroomClusterGeometry();
  disposables.push(mushroomGeo);
  const mushroomPlacements: WaterPropPlacement[] = [];
  for (let i = 0; i < 96; i++) {
    const roll = floraRng();
    let u: number;
    let latMin: number;
    let latMax: number;
    if (roll < 0.25) {
      u = 0.114 + floraRng() * 0.068;
      latMin = 10.0;
      latMax = 16.0;
    } else if (roll < 0.65) {
      u = 0.226 + floraRng() * 0.116;
      latMin = 14.5;
      latMax = 21.5;
    } else if (roll < 0.84) {
      u = 0.348 + floraRng() * 0.086;
      latMin = 8.6;
      latMax = 14.8;
    } else {
      u = 0.530 + floraRng() * 0.072;
      latMin = 8.8;
      latMax = 15.2;
    }
    const side = floraRng() < 0.5 ? -1 : 1;
    mushroomPlacements.push({
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX: side * (latMin + floraRng() * (latMax - latMin)),
      scale: 0.36 + floraRng() * 0.32,
      rotY: floraRng() * Math.PI * 2,
      phase: floraRng() * Math.PI * 2,
    });
  }
  const mushroomInst = new THREE.InstancedMesh(
    mushroomGeo,
    mushroomMat,
    mushroomPlacements.length
  );
  mushroomInst.frustumCulled = false;
  for (let i = 0; i < mushroomPlacements.length; i++) {
    const uMush = 1 - mushroomPlacements[i].baseZ / VALLEY_LOOP_LENGTH;
    if (uMush > 0.346) {
      tmpColor.setRGB(0.86, 0.54, 0.24);
    } else {
      tmpColor.setRGB(
        0.34 + floraRng() * 0.16,
        0.74,
        0.66 + floraRng() * 0.14
      );
    }
    mushroomInst.setColorAt(i, tmpColor);
  }
  if (mushroomInst.instanceColor) mushroomInst.instanceColor.needsUpdate = true;
  root.add(mushroomInst);

  // =========================================================================
  // 4. HANDCRAFTED DRIFTING LOTUS & CEDAR FLOATING WATER LANTERNS (TŌRŌ NAGASHI)
  // =========================================================================
  const waterLanternGeos = createFloatingWaterLanternGeometries();
  const lanternBaseGeo = waterLanternGeos.baseGeo;
  const lanternShadeGeo = waterLanternGeos.shadeGeo;
  disposables.push(lanternBaseGeo, lanternShadeGeo);

  const riverLanternPlacements: WaterPropPlacement[] = [];
  for (let i = 0; i < 42; i++) {
    let u: number;
    let latMin: number;
    let latMax: number;
    if (i < 10) {
      u = 0.012 + (i / 10) * 0.066;
      latMin = 2.8;
      latMax = 6.2;
    } else if (i < 18) {
      u = 0.120 + ((i - 10) / 8) * 0.060;
      latMin = 3.4;
      latMax = 8.4;
    } else if (i < 36) {
      u = 0.232 + ((i - 18) / 18) * 0.110;
      latMin = 3.2;
      latMax = 14.5;
    } else {
      u = 0.358 + ((i - 36) / 6) * 0.072;
      latMin = 3.0;
      latMax = 7.4;
    }
    const side = i % 2 === 0 ? -1 : 1;
    riverLanternPlacements.push({
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      lateralX: side * (latMin + floraRng() * (latMax - latMin)),
      scale: 0.85 + floraRng() * 0.45,
      rotY: floraRng() * Math.PI * 2,
      phase: floraRng() * Math.PI * 2,
    });
  }

  const riverLanternBaseInst = new THREE.InstancedMesh(
    lanternBaseGeo,
    darkWoodMat,
    riverLanternPlacements.length
  );
  const riverLanternShadeInst = new THREE.InstancedMesh(
    lanternShadeGeo,
    paperLanternMat,
    riverLanternPlacements.length
  );
  riverLanternBaseInst.frustumCulled = false;
  riverLanternShadeInst.frustumCulled = false;
  root.add(riverLanternBaseInst);
  root.add(riverLanternShadeInst);

  const lanternHalos: THREE.Sprite[] = [];
  for (let i = 0; i < riverLanternPlacements.length; i++) {
    const hMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffc068,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sp = new THREE.Sprite(hMat);
    sp.scale.set(1.75, 1.75, 1);
    root.add(sp);
    lanternHalos.push(sp);
    disposables.push(hMat);
  }

  const _dummy = new THREE.Object3D();
  const wrapZ = (baseZ: number, minZ: number): number => {
    const wrapped =
      (((baseZ - minZ) % VALLEY_LOOP_LENGTH) + VALLEY_LOOP_LENGTH) %
      VALLEY_LOOP_LENGTH;
    return minZ + wrapped;
  };

  let lastStaticCameraZ = Number.NaN;

  const update = (cameraZ: number, elapsed: number) => {
    const minZ = cameraZ - (VALLEY_LOOP_LENGTH - 22);
    const maxVisibleAhead = 112;
    const maxBehind = 22;

    // 1. Place the 3 monumental landmarks cleanly along the river
    {
      const wz = wrapZ(bridgeBaseZ, minZ);
      const dist = cameraZ - wz;
      stoneBridge.visible = dist > -maxBehind && dist < maxVisibleAhead + 18;
      if (stoneBridge.visible) {
        const cx = getPathCenterX(wz);
        const cxAhead = getPathCenterX(wz - 4.0);
        const wy = getWaterSurfaceY(wz);
        stoneBridge.position.set(cx, wy, wz);
        stoneBridge.rotation.y = Math.atan2(-(cxAhead - cx), 4.0);
      }
    }

    {
      const wz = wrapZ(dockBaseZ, minZ);
      const dist = cameraZ - wz;
      woodenDock.visible = dist > -maxBehind && dist < maxVisibleAhead + 12;
      if (woodenDock.visible) {
        const cx = getPathCenterX(wz);
        const wy = getWaterSurfaceY(wz);
        woodenDock.position.set(cx + 8.6, wy, wz);
        woodenDock.rotation.y = -0.14;
      }
    }

    {
      const wz = wrapZ(archBaseZ, minZ);
      const dist = cameraZ - wz;
      basaltArch.visible = dist > -maxBehind && dist < maxVisibleAhead + 24;
      if (basaltArch.visible) {
        const cx = getPathCenterX(wz);
        const cxAhead = getPathCenterX(wz - 5.0);
        const wy = getWaterSurfaceY(wz);
        basaltArch.position.set(cx, wy, wz);
        basaltArch.rotation.y = Math.atan2(-(cxAhead - cx), 5.0);
      }
    }

    {
      const wz = wrapZ(cavernBaseZ, minZ);
      const dist = cameraZ - wz;
      fireflyCavern.group.visible = dist > -maxBehind - 10 && dist < 56;
      if (fireflyCavern.group.visible) {
        const cx = getPathCenterX(wz);
        const cxAhead = getPathCenterX(wz - 6.0);
        const wy = getWaterSurfaceY(wz);
        fireflyCavern.group.position.set(cx, wy, wz);
        fireflyCavern.group.rotation.y = Math.atan2(-(cxAhead - cx), 6.0);

        // Animate swirling golden-emerald cavern fireflies lazily under the crystal vault
        for (let i = 0; i < fireflyCavern.fireflies.length; i++) {
          const ff = fireflyCavern.fireflies[i];
          const t = elapsed * ff.speed + ff.phase;
          const fx = ff.baseX + Math.sin(t) * ff.ampX;
          const fy = ff.baseY + Math.sin(t * 1.35 + 0.8) * ff.ampY;
          const fz = ff.baseZ + Math.cos(t * 0.82) * ff.ampZ;
          ff.orb.position.set(fx, fy, fz);
          ff.halo.position.set(fx, fy, fz);
          const pulse = 0.52 + 0.48 * Math.sin(elapsed * 2.4 + ff.phase * 2.3);
          (ff.halo.material as THREE.SpriteMaterial).opacity = 0.78 * pulse;
        }
      }
    }

    {
      const wz = wrapZ(gateBaseZ, minZ);
      const dist = cameraZ - wz;
      sanctuaryGate.visible = dist > -maxBehind && dist < maxVisibleAhead + 22;
      if (sanctuaryGate.visible) {
        const cx = getPathCenterX(wz);
        const cxAhead = getPathCenterX(wz - 5.0);
        const wy = getWaterSurfaceY(wz);
        sanctuaryGate.position.set(cx, wy, wz);
        sanctuaryGate.rotation.y = Math.atan2(-(cxAhead - cx), 5.0);
      }
    }

    {
      const wz = wrapZ(sanctuaryBridgeBaseZ, minZ);
      const dist = cameraZ - wz;
      sanctuaryMoonBridge.visible = dist > -maxBehind && dist < maxVisibleAhead + 22;
      if (sanctuaryMoonBridge.visible) {
        const cx = getPathCenterX(wz);
        const cxAhead = getPathCenterX(wz - 4.0);
        const wy = getWaterSurfaceY(wz);
        sanctuaryMoonBridge.position.set(cx, wy, wz);
        sanctuaryMoonBridge.rotation.y = Math.atan2(-(cxAhead - cx), 4.0);
      }
    }

    // Place & gently wind-sway lakeside weeping willows along calm coves
    for (let i = 0; i < weepingWillows.length; i++) {
      const w = weepingWillows[i];
      const wz = wrapZ(w.baseZ, minZ);
      const dist = cameraZ - wz;
      w.group.visible = dist > -maxBehind - 8 && dist < maxVisibleAhead + 12;
      if (w.group.visible) {
        const wx = getPathCenterX(wz) + w.lateralX;
        const gy = getValleyHeight(wx, wz);
        const wy = getWaterSurfaceY(wz);
        w.group.position.set(wx, Math.max(wy + 0.15, gy - 0.35), wz);
        w.group.rotation.y = w.rotY;
        const windSway = Math.sin(elapsed * 0.95 + w.phase) * 0.045;
        w.canopy.rotation.z = windSway;
        w.canopy.rotation.x = Math.cos(elapsed * 0.72 + w.phase) * 0.032;
      }
    }

    // Place monumental Chinese Pagoda Temples & Waterside Pavilions grounded seamlessly above shoreline terrain
    for (let i = 0; i < chinesePagodas.length; i++) {
      const pg = chinesePagodas[i];
      const wz = wrapZ(pg.baseZ, minZ);
      const dist = cameraZ - wz;
      pg.group.visible = dist > -maxBehind - 10 && dist < maxVisibleAhead + 26;
      if (pg.group.visible) {
        const wx = getPathCenterX(wz) + pg.lateralX;
        const wy = getWaterSurfaceY(wz);
        const gy = getValleyHeight(wx, wz);
        const bankY = Math.max(wy + 0.35, gy - 0.55);
        pg.group.position.set(wx, bankY, wz);
        pg.group.rotation.y = pg.rotY;
      }
    }

    for (let i = 0; i < chinesePavilions.length; i++) {
      const pv = chinesePavilions[i];
      const wz = wrapZ(pv.baseZ, minZ);
      const dist = cameraZ - wz;
      pv.group.visible = dist > -maxBehind - 8 && dist < maxVisibleAhead + 20;
      if (pv.group.visible) {
        const wx = getPathCenterX(wz) + pv.lateralX;
        const wy = getWaterSurfaceY(wz);
        const gy = getValleyHeight(wx, wz);
        const bankY = Math.max(wy + 0.1, gy - 0.45);
        pv.group.position.set(wx, bankY, wz);
        pv.group.rotation.y = pv.rotY;
      }
    }

    // 1b. Place weathered mossy stone garden lanterns grounded on scenic riverbanks
    for (let i = 0; i < stoneLanterns.length; i++) {
      const sl = stoneLanterns[i];
      const wz = wrapZ(sl.baseZ, minZ);
      const dist = cameraZ - wz;
      sl.group.visible = dist > -maxBehind && dist < maxVisibleAhead;
      if (sl.group.visible) {
        const wx = getPathCenterX(wz) + sl.lateralX;
        const gy = getValleyHeight(wx, wz);
        const wy = getWaterSurfaceY(wz);
        sl.group.position.set(wx, Math.max(gy - 0.18, wy + 0.25), wz);
        sl.group.rotation.y = sl.rotY;
      }
    }

    // 2. Refresh static grounded forest trees, lily pads, lotus blooms & reeds
    if (
      Number.isNaN(lastStaticCameraZ) ||
      Math.abs(cameraZ - lastStaticCameraZ) > 1.2
    ) {
      lastStaticCameraZ = cameraZ;

      for (let i = 0; i < treePlacements.length; i++) {
        const t = treePlacements[i];
        const wz = wrapZ(t.baseZ, minZ);
        const dist = cameraZ - wz;
        if (dist < -maxBehind || dist > maxVisibleAhead) {
          _dummy.position.set(0, -999, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          trunkInst.setMatrixAt(i, _dummy.matrix);
          foliageInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const wx = getPathCenterX(wz) + t.lateralX;
        const gy = getValleyHeight(wx, wz);
        const wy = getWaterSurfaceY(wz);
        if (gy < wy + 0.35) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          trunkInst.setMatrixAt(i, _dummy.matrix);
          foliageInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const farScale =
          dist > 96 ? Math.max(0.01, 1.0 - (dist - 96) / 16) : 1.0;
        _dummy.position.set(wx, gy - 1.15, wz);
        _dummy.rotation.set(0, t.rotY, 0);
        _dummy.scale.set(
          t.scaleXZ * farScale,
          t.scaleY * farScale,
          t.scaleXZ * farScale
        );
        _dummy.updateMatrix();
        trunkInst.setMatrixAt(i, _dummy.matrix);
        foliageInst.setMatrixAt(i, _dummy.matrix);
      }
      trunkInst.instanceMatrix.needsUpdate = true;
      foliageInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < lilyPlacements.length; i++) {
        const l = lilyPlacements[i];
        const wz = wrapZ(l.baseZ, minZ);
        const dist = cameraZ - wz;
        if (dist < -maxBehind || dist > 98) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          lilyInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const wx = getPathCenterX(wz) + l.lateralX;
        const wy = getWaterSurfaceY(wz);
        const gy = getValleyHeight(wx, wz);
        if (gy > wy - 0.08) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          lilyInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        _dummy.position.set(wx, wy + 0.035, wz);
        _dummy.rotation.set(0, l.rotY, 0);
        _dummy.scale.setScalar(l.scale);
        _dummy.updateMatrix();
        lilyInst.setMatrixAt(i, _dummy.matrix);
      }
      lilyInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < lotusPlacements.length; i++) {
        const l = lotusPlacements[i];
        const wz = wrapZ(l.baseZ, minZ);
        const dist = cameraZ - wz;
        if (dist < -maxBehind || dist > 92) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          lotusInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const wx = getPathCenterX(wz) + l.lateralX;
        const wy = getWaterSurfaceY(wz);
        const gy = getValleyHeight(wx, wz);
        if (gy > wy - 0.08) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          lotusInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        _dummy.position.set(wx, wy + 0.05, wz);
        _dummy.rotation.set(0, l.rotY, 0);
        _dummy.scale.setScalar(l.scale);
        _dummy.updateMatrix();
        lotusInst.setMatrixAt(i, _dummy.matrix);
      }
      lotusInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < reedPlacements.length; i++) {
        const r = reedPlacements[i];
        const wz = wrapZ(r.baseZ, minZ);
        const dist = cameraZ - wz;
        if (dist < -maxBehind || dist > 96) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          reedInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const wx = getPathCenterX(wz) + r.lateralX;
        const wy = getWaterSurfaceY(wz);
        const gy = getValleyHeight(wx, wz);
        const depth = wy - gy;
        if (depth < -1.1 || depth > 1.4) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          reedInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        _dummy.position.set(wx, Math.min(gy, wy) - 0.15, wz);
        _dummy.rotation.set(0, r.rotY, 0);
        _dummy.scale.setScalar(r.scale);
        _dummy.updateMatrix();
        reedInst.setMatrixAt(i, _dummy.matrix);
      }
      reedInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < mushroomPlacements.length; i++) {
        const m = mushroomPlacements[i];
        const wz = wrapZ(m.baseZ, minZ);
        const dist = cameraZ - wz;
        if (dist < -maxBehind || dist > 92) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          mushroomInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const wx = getPathCenterX(wz) + m.lateralX;
        const gy = getValleyHeight(wx, wz);
        const wy = getWaterSurfaceY(wz);
        if (gy < wy + 0.18) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          mushroomInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        _dummy.position.set(wx, gy - 0.04, wz);
        _dummy.rotation.set(0, m.rotY, 0);
        _dummy.scale.setScalar(m.scale);
        _dummy.updateMatrix();
        mushroomInst.setMatrixAt(i, _dummy.matrix);
      }
      mushroomInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < driftwoodSpecs.length; i++) {
        const dw = driftwoodSpecs[i];
        const baseZ = VALLEY_LOOP_LENGTH * (1 - dw.u);
        const wz = wrapZ(baseZ, minZ);
        const dist = cameraZ - wz;
        if (dist < -maxBehind || dist > 98) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          driftwoodInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const wx = getPathCenterX(wz) + dw.lateralX;
        const wy = getWaterSurfaceY(wz);
        _dummy.position.set(wx, wy - 0.04, wz);
        _dummy.rotation.set(0.06, dw.rotY, -0.04);
        _dummy.scale.setScalar(dw.scale);
        _dummy.updateMatrix();
        driftwoodInst.setMatrixAt(i, _dummy.matrix);
      }
      driftwoodInst.instanceMatrix.needsUpdate = true;
    }

    // 3. Smoothly animate bobbing & drifting warm paper river lanterns
    for (let i = 0; i < riverLanternPlacements.length; i++) {
      const l = riverLanternPlacements[i];
      const wz = wrapZ(l.baseZ, minZ);
      const dist = cameraZ - wz;
      const halo = lanternHalos[i];

      if (dist < -maxBehind || dist > 106) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        riverLanternBaseInst.setMatrixAt(i, _dummy.matrix);
        riverLanternShadeInst.setMatrixAt(i, _dummy.matrix);
        halo.visible = false;
        continue;
      }

      const driftX = Math.sin(elapsed * 0.45 + l.phase) * 0.42;
      const wx = getPathCenterX(wz) + l.lateralX + driftX;
      const wy = getWaterSurfaceY(wz);
      const gy = getValleyHeight(wx, wz);
      const u = getLoopU(wz);
      const inWaterfall =
        (u > 0.080 && u < 0.114) || (u > 0.182 && u < 0.226);

      if (gy > wy - 0.06 || inWaterfall) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        riverLanternBaseInst.setMatrixAt(i, _dummy.matrix);
        riverLanternShadeInst.setMatrixAt(i, _dummy.matrix);
        halo.visible = false;
        continue;
      }

      const bob = Math.sin(elapsed * 2.1 + l.phase) * 0.04;
      const tiltX = Math.cos(elapsed * 1.6 + l.phase) * 0.05;
      const tiltZ = Math.sin(elapsed * 1.4 + l.phase * 1.3) * 0.05;

      _dummy.position.set(wx, wy + 0.04 + bob, wz);
      _dummy.rotation.set(tiltX, l.rotY + elapsed * 0.12, tiltZ);
      _dummy.scale.setScalar(l.scale);
      _dummy.updateMatrix();
      riverLanternBaseInst.setMatrixAt(i, _dummy.matrix);
      riverLanternShadeInst.setMatrixAt(i, _dummy.matrix);

      halo.visible = true;
      halo.position.set(wx, wy + 0.32 + bob, wz);
      const flicker = 0.92 + Math.sin(elapsed * 6.5 + l.phase * 3.0) * 0.1;
      const farFade = dist > 78 ? Math.max(0, 1 - (dist - 78) / 28) : 1;
      (halo.material as THREE.SpriteMaterial).opacity =
        0.54 * flicker * farFade;
    }
    // 3b. Gently wind-sway instanced bamboo groves along the valley banks
    for (let i = 0; i < bambooPlacements.length; i++) {
      const b = bambooPlacements[i];
      const wz = wrapZ(b.baseZ, minZ);
      const dist = cameraZ - wz;
      if (dist < -maxBehind || dist > maxVisibleAhead) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        bambooCulmInst.setMatrixAt(i, _dummy.matrix);
        bambooLeafInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const wx = getPathCenterX(wz) + b.lateralX;
      const gy = getValleyHeight(wx, wz);
      const wy = getWaterSurfaceY(wz);
      if (gy < wy + 0.12) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        bambooCulmInst.setMatrixAt(i, _dummy.matrix);
        bambooLeafInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const swayX = Math.sin(elapsed * 1.15 + b.phase) * 0.055;
      const swayZ = Math.cos(elapsed * 0.88 + b.phase * 1.3) * 0.042;
      _dummy.position.set(wx, gy - 0.35, wz);
      _dummy.rotation.set(swayX, b.rotY, swayZ);
      _dummy.scale.setScalar(b.scale);
      _dummy.updateMatrix();
      bambooCulmInst.setMatrixAt(i, _dummy.matrix);
      bambooLeafInst.setMatrixAt(i, _dummy.matrix);
    }
    bambooCulmInst.instanceMatrix.needsUpdate = true;
    bambooLeafInst.instanceMatrix.needsUpdate = true;

    // 3c. Update temple incense smoke wisps, fluttering silk prayer banners & waterfall rock outcrops
    incenseSmokeMat.uniforms.uTime.value = elapsed;
    for (let i = 0; i < silkBanners.length; i++) {
      const b = silkBanners[i];
      b.mesh.rotation.z = Math.sin(elapsed * 2.1 + b.phase) * 0.14;
      b.mesh.rotation.x = Math.cos(elapsed * 1.45 + b.phase) * 0.08;
    }
    for (let i = 0; i < cascadeOutcrops.length; i++) {
      const co = cascadeOutcrops[i];
      const wz = wrapZ(co.baseZ, minZ);
      const dist = cameraZ - wz;
      co.group.visible = dist > -maxBehind - 24 && dist < maxVisibleAhead + 36;
      if (co.group.visible) {
        const wx = getPathCenterX(wz) + co.lateralX;
        const wy = getWaterSurfaceY(wz);
        co.group.position.set(wx, wy - 2.5, wz);
      }
    }

    // 3d. Update 500 instanced 3D woodland fern rosettes along mossy slopes
    for (let i = 0; i < fernPlacements.length; i++) {
      const f = fernPlacements[i];
      const wz = wrapZ(f.baseZ, minZ);
      const dist = cameraZ - wz;
      if (dist < -maxBehind || dist > 98) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        fern3DInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const wx = getPathCenterX(wz) + f.lateralX;
      const gy = getValleyHeight(wx, wz);
      const wy = getWaterSurfaceY(wz);
      if (gy < wy + 0.08) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        fern3DInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const windSway = Math.sin(elapsed * 1.3 + f.phase) * 0.04;
      _dummy.position.set(wx, gy - 0.06, wz);
      _dummy.rotation.set(windSway, f.rotY, windSway * 0.7);
      _dummy.scale.setScalar(f.scale);
      _dummy.updateMatrix();
      fern3DInst.setMatrixAt(i, _dummy.matrix);
    }
    fern3DInst.instanceMatrix.needsUpdate = true;

    // 3e. Update 60 sculpted Japanese Cherry Blossom (Sakura) trees leaning over the riverbanks
    for (let i = 0; i < sakuraPlacements.length; i++) {
      const s = sakuraPlacements[i];
      const wz = wrapZ(s.baseZ, minZ);
      const dist = cameraZ - wz;
      if (dist < -maxBehind - 12 || dist > maxVisibleAhead + 18) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        sakuraTrunkInst.setMatrixAt(i, _dummy.matrix);
        sakuraBlossomInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const wx = getPathCenterX(wz) + s.lateralX;
      const gy = getValleyHeight(wx, wz);
      const wy = getWaterSurfaceY(wz);
      if (gy < wy - 0.15) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        sakuraTrunkInst.setMatrixAt(i, _dummy.matrix);
        sakuraBlossomInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const swayX = Math.sin(elapsed * 0.72 + s.phase) * 0.028;
      const swayZ = Math.cos(elapsed * 0.58 + s.phase * 1.2) * 0.022;
      _dummy.position.set(wx, gy - 0.55, wz);
      _dummy.rotation.set(swayX, s.rotY, swayZ);
      _dummy.scale.setScalar(s.scale);
      _dummy.updateMatrix();
      sakuraTrunkInst.setMatrixAt(i, _dummy.matrix);
      sakuraBlossomInst.setMatrixAt(i, _dummy.matrix);
    }
    sakuraTrunkInst.instanceMatrix.needsUpdate = true;
    sakuraBlossomInst.instanceMatrix.needsUpdate = true;

    // 3f. Update 320 sculpted 3D flowering woodland bushes across mossy hillsides
    for (let i = 0; i < bushPlacements.length; i++) {
      const b = bushPlacements[i];
      const wz = wrapZ(b.baseZ, minZ);
      const dist = cameraZ - wz;
      if (dist < -maxBehind || dist > 106) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        bushLeafInst.setMatrixAt(i, _dummy.matrix);
        bushBloomInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const wx = getPathCenterX(wz) + b.lateralX;
      const gy = getValleyHeight(wx, wz);
      const wy = getWaterSurfaceY(wz);
      if (gy < wy + 0.06) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        bushLeafInst.setMatrixAt(i, _dummy.matrix);
        bushBloomInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const sway = Math.sin(elapsed * 1.1 + b.phase) * 0.032;
      _dummy.position.set(wx, gy - 0.08, wz);
      _dummy.rotation.set(sway, b.rotY, sway * 0.6);
      _dummy.scale.setScalar(b.scale);
      _dummy.updateMatrix();
      bushLeafInst.setMatrixAt(i, _dummy.matrix);
      bushBloomInst.setMatrixAt(i, _dummy.matrix);
    }
    bushLeafInst.instanceMatrix.needsUpdate = true;
    bushBloomInst.instanceMatrix.needsUpdate = true;

    // 3g. Update 240 floating cherry-blossom petal clusters gently drifting across the water surface
    for (let i = 0; i < floatingPetalPlacements.length; i++) {
      const fp = floatingPetalPlacements[i];
      const wz = wrapZ(fp.baseZ - elapsed * 0.45, minZ);
      const dist = cameraZ - wz;
      if (dist < -maxBehind || dist > 92) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        floatingPetalInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const driftX = Math.sin(elapsed * 0.48 + fp.phase) * 0.36;
      const wx = getPathCenterX(wz) + fp.lateralX + driftX;
      const wy = getWaterSurfaceY(wz);
      const gy = getValleyHeight(wx, wz);
      const u = getLoopU(wz);
      const inWaterfall = (u > 0.080 && u < 0.114) || (u > 0.182 && u < 0.226);
      if (gy > wy - 0.08 || inWaterfall) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        floatingPetalInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      _dummy.position.set(wx, wy + 0.025, wz);
      _dummy.rotation.set(0, fp.rotY + elapsed * 0.22, 0);
      _dummy.scale.setScalar(fp.scale);
      _dummy.updateMatrix();
      floatingPetalInst.setMatrixAt(i, _dummy.matrix);
    }
    floatingPetalInst.instanceMatrix.needsUpdate = true;

    // 3h. Update 54 Biome 6 Autumn Maple (Momiji) trees swaying gently in the twilight breeze
    for (let i = 0; i < maplePlacements.length; i++) {
      const mp = maplePlacements[i];
      const wz = wrapZ(mp.baseZ, minZ);
      const dist = cameraZ - wz;
      if (dist < -maxBehind - 12 || dist > maxVisibleAhead + 18) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        mapleTrunkInst.setMatrixAt(i, _dummy.matrix);
        mapleLeafInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const wx = getPathCenterX(wz) + mp.lateralX;
      const gy = getValleyHeight(wx, wz);
      const wy = getWaterSurfaceY(wz);
      if (gy < wy - 0.15) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        mapleTrunkInst.setMatrixAt(i, _dummy.matrix);
        mapleLeafInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const swayX = Math.sin(elapsed * 0.78 + mp.phase) * 0.032;
      const swayZ = Math.cos(elapsed * 0.62 + mp.phase * 1.1) * 0.025;
      _dummy.position.set(wx, gy - 0.55, wz);
      _dummy.rotation.set(swayX, mp.rotY, swayZ);
      _dummy.scale.setScalar(mp.scale);
      _dummy.updateMatrix();
      mapleTrunkInst.setMatrixAt(i, _dummy.matrix);
      mapleLeafInst.setMatrixAt(i, _dummy.matrix);
    }
    mapleTrunkInst.instanceMatrix.needsUpdate = true;
    mapleLeafInst.instanceMatrix.needsUpdate = true;

    // 3i. Update Biome 7 Photorealistic Pinnacled & Tabular Glacial Icebergs along the snowy alpine banks
    for (let i = 0; i < glacierSpirePlacements.length; i++) {
      const gs = glacierSpirePlacements[i];
      const wz = wrapZ(gs.baseZ, minZ);
      const dist = cameraZ - wz;
      if (dist < -maxBehind - 12 || dist > maxVisibleAhead + 22) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        glacierSpireInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const wx = getPathCenterX(wz) + gs.lateralX;
      const gy = getValleyHeight(wx, wz);
      const wy = getWaterSurfaceY(wz);
      _dummy.position.set(wx, Math.max(wy - 0.18, gy - 0.52), wz);
      _dummy.rotation.set(0, gs.rotY, 0);
      _dummy.scale.setScalar(gs.scale);
      _dummy.updateMatrix();
      glacierSpireInst.setMatrixAt(i, _dummy.matrix);
    }
    glacierSpireInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < glacierTabularPlacements.length; i++) {
      const gt = glacierTabularPlacements[i];
      const wz = wrapZ(gt.baseZ, minZ);
      const dist = cameraZ - wz;
      if (dist < -maxBehind - 12 || dist > maxVisibleAhead + 22) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        glacierTabularInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const wx = getPathCenterX(wz) + gt.lateralX;
      const gy = getValleyHeight(wx, wz);
      const wy = getWaterSurfaceY(wz);
      _dummy.position.set(wx, Math.max(wy - 0.14, gy - 0.42), wz);
      _dummy.rotation.set(0, gt.rotY, 0);
      _dummy.scale.setScalar(gt.scale);
      _dummy.updateMatrix();
      glacierTabularInst.setMatrixAt(i, _dummy.matrix);
    }
    glacierTabularInst.instanceMatrix.needsUpdate = true;

    // 3j. Update 52 Biome 7 Floating Glacial Ice Floes gently bobbing along the cold sapphire river
    for (let i = 0; i < iceFloePlacements.length; i++) {
      const floe = iceFloePlacements[i];
      const wz = wrapZ(floe.baseZ, minZ);
      const dist = cameraZ - wz;
      if (dist < -maxBehind - 6 || dist > maxVisibleAhead + 10) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        iceFloeInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const driftX = Math.sin(elapsed * 0.25 + floe.phase) * 0.35;
      const wx = getPathCenterX(wz) + floe.lateralX + driftX;
      const wy = getWaterSurfaceY(wz);
      const gy = getValleyHeight(wx, wz);
      if (gy > wy - 0.12) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        iceFloeInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const bob = Math.sin(elapsed * 1.4 + floe.phase) * 0.032;
      _dummy.position.set(wx, wy + 0.02 + bob, wz);
      _dummy.rotation.set(
        Math.cos(elapsed * 1.1 + floe.phase) * 0.03,
        floe.rotY + elapsed * 0.04,
        Math.sin(elapsed * 0.9 + floe.phase) * 0.03
      );
      _dummy.scale.setScalar(floe.scale);
      _dummy.updateMatrix();
      iceFloeInst.setMatrixAt(i, _dummy.matrix);
    }
    iceFloeInst.instanceMatrix.needsUpdate = true;

    riverLanternBaseInst.instanceMatrix.needsUpdate = true;
    riverLanternShadeInst.instanceMatrix.needsUpdate = true;
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry.dispose();
      }
    });
    for (const d of disposables) {
      d.dispose();
    }
  };

  return { group: root, update, dispose };
}
