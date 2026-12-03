import * as THREE from 'three';
import {
  VALLEY_LOOP_LENGTH,
  createRng,
  getLoopU,
  getPathCenterX,
  getValleyHeight,
  getWaterSurfaceY,
} from './math';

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
  for (let ring = 0; ring < 2; ring++) {
    const count = ring === 0 ? 7 : 5;
    const tilt = ring === 0 ? 0.95 : 0.48;
    const scale = ring === 0 ? 1.0 : 0.72;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + ring * 0.45;
      const petal = new THREE.SphereGeometry(0.085 * scale, 6, 6);
      petal.scale(0.65, 1.8, 0.35);
      petal.translate(0, 0.11 * scale, 0);
      petal.rotateX(tilt);
      petal.rotateY(a);
      parts.push(petal);
    }
  }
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
    mushroomMat
  );

  // =========================================================================
  // 1. FEATHERED ANCIENT CONIFER / PINE & REDWOOD FOREST (~210 INSTANCED TREES)
  // =========================================================================
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.42, 12.2, 8);
  trunkGeo.translate(0, 6.1, 0);

  const foliageGeo = createFeatheredConiferCanopyGeometry();

  const treeRng = createRng(4831);
  const treePlacements: TreePlacement[] = [];
  const treeCount = 210;

  let attempts = 0;
  while (treePlacements.length < treeCount && attempts < 2000) {
    attempts++;
    const u = treeRng();
    if ((u > 0.150 && u < 0.204) || (u > 0.344 && u < 0.408)) continue;
    if (Math.abs(u - 0.068) < 0.015) continue;

    const side = treeRng() < 0.5 ? -1 : 1;
    const isSanctuary = u > 0.39 && u < 0.68;
    const isHighlandRedwood = u > 0.68;
    const minLat = isSanctuary ? 19.0 : 12.0;
    const maxLat = isSanctuary ? 37.5 : 33.0;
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
    if (uTree > 0.68) {
      // Zone 6 Highland Redwoods: deeper warm evergreen-cedar & russet-tinted needles
      tmpColor.setHSL(
        0.34 + (treeRng() - 0.5) * 0.055,
        0.36 + treeRng() * 0.16,
        0.36 + treeRng() * 0.18
      );
    } else if (uTree > 0.19 && uTree < 0.36) {
      // Zone 3 Deep Cypress Gorge: cool blue-slate alpine spruce needles
      tmpColor.setHSL(
        0.47 + (treeRng() - 0.5) * 0.045,
        0.34 + treeRng() * 0.16,
        0.35 + treeRng() * 0.18
      );
    } else {
      // Zone 1 Headwaters & Zone 5 Mirror Sanctuary: rich nocturnal emerald pine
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
  // 2. ARCHITECTURAL & GEOLOGICAL LANDMARKS (BRIDGE, DOCK, ROCK ARCH, STONE LANTERNS)
  // =========================================================================
  const stoneBridge = createMossyStoneBridge(
    bridgeStoneMat,
    darkBridgeStoneMat,
    ironMat,
    lanternGlassMat,
    vineMat,
    glowTex
  );
  root.add(stoneBridge);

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

  // 10 Ancient mossy stone riverbank lanterns (Tōrō) illuminating scenic coves across the 6 biomes
  const stoneLanternSpecs = [
    { u: 0.032, lateralX: -9.8, rotY: 0.45 },
    { u: 0.108, lateralX: 10.2, rotY: -0.6 },
    { u: 0.228, lateralX: -12.4, rotY: 0.3 },
    { u: 0.312, lateralX: 12.6, rotY: -0.5 },
    { u: 0.435, lateralX: -16.8, rotY: 0.7 },
    { u: 0.478, lateralX: 17.5, rotY: -0.35 },
    { u: 0.558, lateralX: -17.2, rotY: 0.25 },
    { u: 0.618, lateralX: 16.4, rotY: -0.7 },
    { u: 0.742, lateralX: -10.8, rotY: 0.5 },
    { u: 0.875, lateralX: 10.5, rotY: -0.45 },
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

  const bridgeBaseZ = VALLEY_LOOP_LENGTH * (1 - 0.068);
  const dockBaseZ = VALLEY_LOOP_LENGTH * (1 - 0.278);
  const archBaseZ = VALLEY_LOOP_LENGTH * (1 - 0.515);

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

  for (let i = 0; i < 240; i++) {
    const roll = floraRng();
    let u: number;
    let latRange: [number, number];
    if (roll < 0.24) {
      u = 0.01 + floraRng() * 0.135;
      latRange = [3.6, 8.2];
    } else if (roll < 0.42) {
      u = 0.205 + floraRng() * 0.13;
      latRange = [4.4, 10.0];
    } else {
      u = 0.405 + floraRng() * 0.25;
      latRange = [4.2, 16.5];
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

    if (floraRng() < 0.36) {
      lotusPlacements.push({
        baseZ: item.baseZ,
        lateralX: item.lateralX,
        scale: 0.72 + floraRng() * 0.55,
        rotY: floraRng() * Math.PI * 2,
        phase: item.phase,
      });
    }
  }

  for (let i = 0; i < 240; i++) {
    const roll = floraRng();
    let u: number;
    let latMin: number;
    let latMax: number;
    if (roll < 0.28) {
      u = 0.005 + floraRng() * 0.145;
      latMin = 6.2;
      latMax = 9.8;
    } else if (roll < 0.48) {
      u = 0.2 + floraRng() * 0.14;
      latMin = 8.4;
      latMax = 12.2;
    } else {
      u = 0.4 + floraRng() * 0.26;
      latMin = 12.5;
      latMax = 18.2;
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
  // 3b. BIOLUMINESCENT NOCTURNAL MUSHROOM CLUSTERS ALONG GORGE, SANCTUARY & REDWOOD ROOTS
  // =========================================================================
  const mushroomGeo = createMushroomClusterGeometry();
  disposables.push(mushroomGeo);
  const mushroomPlacements: WaterPropPlacement[] = [];
  for (let i = 0; i < 96; i++) {
    const roll = floraRng();
    let u: number;
    let latMin: number;
    let latMax: number;
    if (roll < 0.28) {
      // Zone 3 Deep Cypress Gorge mossy banks
      u = 0.205 + floraRng() * 0.135;
      latMin = 10.0;
      latMax = 16.0;
    } else if (roll < 0.74) {
      // Zone 5 Mirror Sanctuary Lake bioluminescent coves
      u = 0.405 + floraRng() * 0.255;
      latMin = 14.5;
      latMax = 21.5;
    } else {
      // Zone 6 Highland Redwoods amber-lit forest floor
      u = 0.70 + floraRng() * 0.26;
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
    if (uMush > 0.68) {
      // Subtle warm amber woodland fungi in Zone 6 Highland Redwoods
      tmpColor.setRGB(0.86, 0.54, 0.24);
    } else {
      // Delicate bioluminescent moss-teal fungi in Zone 3 Gorge & Zone 5 Sanctuary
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
  // 4. WARM DRIFTING PAPER RIVER LANTERNS (ZONE 5 SANCTUARY + ZONE 1/3 COVES)
  // =========================================================================
  const lanternBaseGeo = new THREE.BoxGeometry(0.46, 0.06, 0.46);
  const lanternShadeGeo = new THREE.BoxGeometry(0.32, 0.42, 0.32);
  lanternShadeGeo.translate(0, 0.24, 0);
  disposables.push(lanternBaseGeo, lanternShadeGeo);

  const riverLanternPlacements: WaterPropPlacement[] = [];
  for (let i = 0; i < 36; i++) {
    let u: number;
    let latMin: number;
    let latMax: number;
    if (i < 6) {
      u = 0.035 + (i / 6) * 0.09;
      latMin = 3.4;
      latMax = 6.5;
    } else if (i < 12) {
      u = 0.24 + ((i - 6) / 6) * 0.095;
      latMin = 3.8;
      latMax = 8.4;
    } else {
      u = 0.415 + ((i - 12) / 24) * 0.22;
      latMin = 3.6;
      latMax = 15.2;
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
        (u > 0.150 && u < 0.204) || (u > 0.344 && u < 0.408);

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
