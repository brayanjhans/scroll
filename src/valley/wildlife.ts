import * as THREE from 'three';
import {
  VALLEY_LOOP_LENGTH,
  createRng,
  getPathCenterX,
  getValleyHeight,
  getWaterSurfaceY,
} from './math';

export interface WildlifeController {
  group: THREE.Group;
  update: (cameraZ: number, elapsed: number, boatZ?: number) => void;
  dispose: () => void;
}

/**
 * Procedural photorealistic Koi & River Trout PBR texture suite (albedo + scale bumpMap)
 * mapped with u = head(0) -> tail(1), v = belly(0) -> dorsal spine(0.5) -> belly(1).
 */
function createRealisticFishTextures(
  variant: 'kohaku' | 'sanke' | 'gold' | 'showa' | 'trout',
  maxAnisotropy: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = w;
  cCanvas.height = h;
  const ctx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = w;
  bCanvas.height = h;
  const bCtx = bCanvas.getContext('2d')!;

  const seedMap = {
    kohaku: 8101,
    sanke: 8203,
    gold: 8307,
    showa: 8419,
    trout: 8527,
  };
  const rng = createRng(seedMap[variant]);

  // 1. Organic dorsal-to-ventral countershading base coat (v = 0.5 is dorsal back, v = 0/1 is pale belly)
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  if (variant === 'gold') {
    baseGrad.addColorStop(0.0, '#c8a662');
    baseGrad.addColorStop(0.28, '#c89228');
    baseGrad.addColorStop(0.5, '#a87018');
    baseGrad.addColorStop(0.72, '#c89228');
    baseGrad.addColorStop(1.0, '#c8a662');
  } else if (variant === 'trout') {
    baseGrad.addColorStop(0.0, '#adb8be');
    baseGrad.addColorStop(0.26, '#6e7e78');
    baseGrad.addColorStop(0.5, '#2b3830');
    baseGrad.addColorStop(0.74, '#6e7e78');
    baseGrad.addColorStop(1.0, '#adb8be');
  } else if (variant === 'showa') {
    baseGrad.addColorStop(0.0, '#6a6668');
    baseGrad.addColorStop(0.3, '#222126');
    baseGrad.addColorStop(0.5, '#151418');
    baseGrad.addColorStop(0.7, '#222126');
    baseGrad.addColorStop(1.0, '#6a6668');
  } else {
    // Kohaku & Sanke: muted pearl-ivory (not harsh blinding white!)
    baseGrad.addColorStop(0.0, '#c4bdb2');
    baseGrad.addColorStop(0.25, '#d2cac0');
    baseGrad.addColorStop(0.5, '#c6bdb2');
    baseGrad.addColorStop(0.75, '#d2cac0');
    baseGrad.addColorStop(1.0, '#c4bdb2');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, w, h);

  // Soft-edged organic pigment patch helper (blends like real biological chromatophores)
  const paintSoftPatch = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    innerColor: string,
    outerColor: string
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.25, 0, 0, rx);
    g.addColorStop(0, innerColor);
    g.addColorStop(0.72, innerColor);
    g.addColorStop(1, outerColor);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // 2. Authentic organic species markings centered along dorsal spine (y ~ h * 0.5)
  if (variant === 'kohaku' || variant === 'sanke') {
    const hiColor = variant === 'kohaku' ? 'rgba(186, 56, 20, 0.96)' : 'rgba(168, 42, 18, 0.96)';
    const hiFade = 'rgba(168, 42, 18, 0.0)';
    // Traditional Tancho / dorsal saddle blotches along back (u: 0.12..0.82)
    const patchCenters = [
      { x: w * 0.18, y: h * 0.5, rx: 46, ry: 52 },
      { x: w * 0.44, y: h * 0.48, rx: 78, ry: 68 },
      { x: w * 0.72, y: h * 0.52, rx: 56, ry: 54 },
    ];
    for (const p of patchCenters) {
      paintSoftPatch(
        p.x + (rng() - 0.5) * 26,
        p.y + (rng() - 0.5) * 18,
        p.rx + (rng() - 0.5) * 14,
        p.ry + (rng() - 0.5) * 14,
        hiColor,
        hiFade
      );
    }
    if (variant === 'sanke') {
      for (let i = 0; i < 10; i++) {
        paintSoftPatch(
          w * (0.22 + rng() * 0.62),
          h * (0.32 + rng() * 0.36),
          10 + rng() * 14,
          8 + rng() * 11,
          'rgba(20, 19, 24, 0.92)',
          'rgba(20, 19, 24, 0.0)'
        );
      }
    }
  } else if (variant === 'showa') {
    for (let i = 0; i < 4; i++) {
      paintSoftPatch(
        w * (0.16 + i * 0.21 + (rng() - 0.5) * 0.05),
        h * (0.48 + (rng() - 0.5) * 0.14),
        48 + rng() * 26,
        46 + rng() * 20,
        'rgba(182, 48, 18, 0.95)',
        'rgba(182, 48, 18, 0.0)'
      );
    }
    for (let i = 0; i < 3; i++) {
      paintSoftPatch(
        w * (0.26 + i * 0.24 + (rng() - 0.5) * 0.06),
        h * (0.5 + (rng() - 0.5) * 0.16),
        34 + rng() * 20,
        36 + rng() * 18,
        'rgba(204, 198, 188, 0.9)',
        'rgba(204, 198, 188, 0.0)'
      );
    }
  } else if (variant === 'trout') {
    // Iridescent rose-silver lateral band & natural dark dorsal river-trout spots
    for (const flankY of [h * 0.28, h * 0.72]) {
      const band = ctx.createLinearGradient(0, flankY - 18, 0, flankY + 18);
      band.addColorStop(0, 'rgba(176, 114, 118, 0)');
      band.addColorStop(0.5, 'rgba(176, 114, 118, 0.34)');
      band.addColorStop(1, 'rgba(176, 114, 118, 0)');
      ctx.fillStyle = band;
      ctx.fillRect(w * 0.18, flankY - 18, w * 0.72, 36);
    }
    for (let i = 0; i < 55; i++) {
      ctx.fillStyle = 'rgba(16, 20, 18, 0.78)';
      ctx.beginPath();
      ctx.ellipse(
        w * (0.2 + rng() * 0.74),
        h * (0.28 + rng() * 0.44),
        2.5 + rng() * 4.0,
        2.0 + rng() * 3.0,
        rng() * Math.PI,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }

  // 3. Individual overlapping scalloped fish scales (u from gill 0.22 to tail 0.96) + matching bumpMap
  const scaleStepX = 14;
  const scaleStepY = 12;
  for (let row = 0; row < h / scaleStepY + 1; row++) {
    const sy = row * scaleStepY;
    const xOff = (row % 2) * (scaleStepX * 0.5);
    for (let sx = Math.round(w * 0.21) + xOff; sx < w * 0.97; sx += scaleStepX) {
      // Subtle dark scale pocket edge (stronger reticulation on gold Matsuba & trout)
      const rimAlpha = variant === 'gold' ? 0.34 : variant === 'trout' ? 0.26 : 0.22;
      ctx.strokeStyle = `rgba(18, 14, 12, ${rimAlpha})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, 6.4, -0.68, 0.68);
      ctx.stroke();

      // Delicate wet specular crescent on each overlapping scale
      ctx.strokeStyle = 'rgba(255, 250, 240, 0.16)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(sx - 1.5, sy, 5.2, -0.55, 0.55);
      ctx.stroke();

      // Tactile bumpMap scale ridge
      bCtx.fillStyle = '#a8a8a8';
      bCtx.beginPath();
      bCtx.arc(sx - 1, sy, 5.5, -0.7, 0.7);
      bCtx.fill();
      bCtx.strokeStyle = '#303030';
      bCtx.lineWidth = 1.8;
      bCtx.beginPath();
      bCtx.arc(sx, sy, 6.4, -0.72, 0.72);
      bCtx.stroke();
    }
  }

  // 4. Anatomical curved gill plate (operculum) crease at u ~ 0.22
  ctx.strokeStyle = 'rgba(16, 12, 10, 0.52)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.21, h * 0.12);
  ctx.quadraticCurveTo(w * 0.25, h * 0.5, w * 0.21, h * 0.88);
  ctx.stroke();

  bCtx.strokeStyle = '#181818';
  bCtx.lineWidth = 4.0;
  bCtx.beginPath();
  bCtx.moveTo(w * 0.21, h * 0.12);
  bCtx.quadraticCurveTo(w * 0.25, h * 0.5, w * 0.21, h * 0.88);
  bCtx.stroke();

  // Subtle dorsal median shadow line for crisp 3D volume read from above
  const dorsalLine = ctx.createLinearGradient(0, h * 0.44, 0, h * 0.56);
  dorsalLine.addColorStop(0, 'rgba(0,0,0,0)');
  dorsalLine.addColorStop(0.5, 'rgba(10, 12, 16, 0.24)');
  dorsalLine.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = dorsalLine;
  ctx.fillRect(0, h * 0.44, w, h * 0.12);

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

/**
 * Procedural gossamer semi-translucent fin membrane texture with delicate branching cartilage rays.
 */
function createTranslucentFinTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  // Soft translucent membrane fading organically to gossamer edges (zero hard plastic outline!)
  const memGrad = ctx.createRadialGradient(14, size * 0.5, 4, size * 0.45, size * 0.5, size * 0.52);
  memGrad.addColorStop(0.0, 'rgba(215, 206, 192, 0.74)');
  memGrad.addColorStop(0.55, 'rgba(202, 194, 182, 0.46)');
  memGrad.addColorStop(0.88, 'rgba(195, 188, 178, 0.16)');
  memGrad.addColorStop(1.0, 'rgba(195, 188, 178, 0.0)');
  ctx.fillStyle = memGrad;
  ctx.fillRect(0, 0, size, size);

  // Delicate fanning cartilage fin rays (lepidotrichia)
  ctx.strokeStyle = 'rgba(232, 224, 210, 0.55)';
  for (let i = 0; i < 15; i++) {
    const frac = (i / 14) * 2 - 1; // -1..1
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

interface AnimatedOwl {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  leftOuterWing: THREE.Group;
  rightOuterWing: THREE.Group;
  tail: THREE.Mesh;
  baseZ: number;
  orbitRadiusX: number;
  orbitRadiusZ: number;
  altitude: number;
  speed: number;
  phase: number;
  wingFreq: number;
}

/**
 * Sculpted multi-part nocturnal woodland owl with articulated two-segment wings,
 * feathered facial disc, warm amber nocturnal eyes, tiny curved beak & fanned tail.
 */
function createSculptedOwl(
  bodyMat: THREE.MeshStandardMaterial,
  breastMat: THREE.MeshStandardMaterial,
  wingTipMat: THREE.MeshStandardMaterial,
  eyeMat: THREE.MeshStandardMaterial,
  beakMat: THREE.MeshStandardMaterial
): Omit<
  AnimatedOwl,
  'baseZ' | 'orbitRadiusX' | 'orbitRadiusZ' | 'altitude' | 'speed' | 'phase' | 'wingFreq'
> {
  const root = new THREE.Group();

  // 1. Streamlined aerodynamic torso
  const torsoGeo = new THREE.SphereGeometry(0.24, 12, 10);
  torsoGeo.scale(0.86, 0.72, 1.55);
  const torso = new THREE.Mesh(torsoGeo, bodyMat);
  root.add(torso);

  // Soft pale chest plumage underside
  const breastGeo = new THREE.SphereGeometry(0.21, 10, 8);
  breastGeo.scale(0.76, 0.52, 1.25);
  const breast = new THREE.Mesh(breastGeo, breastMat);
  breast.position.set(0, -0.07, -0.04);
  root.add(breast);

  // 2. Broad owl head + subtle ear tufts + amber eyes + beak (facing -Z)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 11, 9), bodyMat);
  head.scale.set(1.06, 0.92, 0.96);
  head.position.set(0, 0.06, -0.36);
  root.add(head);

  const faceDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.135, 12),
    breastMat
  );
  faceDisc.position.set(0, 0.05, -0.51);
  faceDisc.rotation.y = Math.PI;
  root.add(faceDisc);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), eyeMat);
    eye.position.set(side * 0.062, 0.08, -0.5);
    root.add(eye);

    // Subtle ear feather tuft
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.1, 5), wingTipMat);
    tuft.position.set(side * 0.1, 0.19, -0.35);
    tuft.rotation.z = -side * 0.35;
    tuft.rotation.x = 0.25;
    root.add(tuft);
  }

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 5), beakMat);
  beak.rotation.x = -Math.PI * 0.56;
  beak.position.set(0, 0.025, -0.54);
  root.add(beak);

  // 3. Fanned tail feathers extending toward +Z
  const tailGeo = new THREE.ConeGeometry(0.22, 0.48, 5);
  tailGeo.rotateX(Math.PI * 0.5);
  tailGeo.scale(1.15, 0.12, 1.0);
  const tail = new THREE.Mesh(tailGeo, wingTipMat);
  tail.position.set(0, 0.01, 0.46);
  root.add(tail);

  // 4. Articulated inner + outer swept owl wings
  const buildWing = (side: -1 | 1) => {
    const innerGroup = new THREE.Group();
    innerGroup.position.set(side * 0.14, 0.04, -0.06);

    const innerShape = new THREE.Shape();
    innerShape.moveTo(0, 0.22);
    innerShape.quadraticCurveTo(0.42, 0.28, 0.72, 0.16);
    innerShape.lineTo(0.72, -0.24);
    innerShape.quadraticCurveTo(0.36, -0.34, 0, -0.22);
    innerShape.closePath();
    const innerGeo = new THREE.ExtrudeGeometry(innerShape, {
      depth: 0.032,
      bevelEnabled: false,
    });
    innerGeo.rotateX(Math.PI / 2);
    if (side === -1) innerGeo.scale(-1, 1, 1);
    const innerMesh = new THREE.Mesh(innerGeo, bodyMat);
    innerGroup.add(innerMesh);

    const outerGroup = new THREE.Group();
    outerGroup.position.set(side * 0.68, 0, 0.02);

    const outerShape = new THREE.Shape();
    outerShape.moveTo(0, 0.16);
    outerShape.quadraticCurveTo(0.45, 0.12, 0.84, -0.14);
    outerShape.quadraticCurveTo(0.42, -0.34, 0, -0.24);
    outerShape.closePath();
    const outerGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: 0.022,
      bevelEnabled: false,
    });
    outerGeo.rotateX(Math.PI / 2);
    if (side === -1) outerGeo.scale(-1, 1, 1);
    const outerMesh = new THREE.Mesh(outerGeo, wingTipMat);
    outerGroup.add(outerMesh);

    innerGroup.add(outerGroup);
    root.add(innerGroup);
    return { innerGroup, outerGroup };
  };

  const left = buildWing(-1);
  const right = buildWing(1);

  return {
    root,
    leftWing: left.innerGroup,
    rightWing: right.innerGroup,
    leftOuterWing: left.outerGroup,
    rightOuterWing: right.outerGroup,
    tail,
  };
}

interface AnimatedKoi {
  root: THREE.Group;
  midBody: THREE.Group;
  tailGroup: THREE.Group;
  leftFin: THREE.Mesh;
  rightFin: THREE.Mesh;
  baseZ: number;
  centerLatX: number;
  swimRadiusX: number;
  swimRadiusZ: number;
  depthOffset: number;
  speed: number;
  phase: number;
  scale: number;
  canJump: boolean;
  jumpPeriod: number;
  jumpOffset: number;
  jumpHeight: number;
}

/**
 * Lofts an anatomically accurate continuous fusiform fish body segment along a range of
 * longitudinal stations u in [uStart, uEnd] (0 = rounded snout, 1 = narrow caudal peduncle).
 * UVs map cleanly: u = longitudinal (head->tail), v = belly(0)->dorsal(0.5)->belly(1).
 */
function buildLoftedFishSegmentGeometry(
  uStart: number,
  uEnd: number,
  lengthSegs: number,
  radialSegs: number,
  totalLen: number,
  zOrigin: number,
  isTrout = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Organic anatomical cross-section profile (width half-beam, dorsal height, ventral depth)
  const sampleProfile = (u: number) => {
    const s = Math.max(0.001, Math.min(0.999, u));
    // Rounded snout -> muscular broad shoulders around u = 0.28 -> sleek tapering peduncle
    const frontEnv = Math.pow(Math.sin(Math.min(1, s / 0.34) * Math.PI * 0.5), 0.72);
    const tailTaper = Math.pow(Math.max(0.04, 1.0 - Math.max(0, (s - 0.26) / 0.74)), 1.38);
    const beamScale = isTrout ? 0.088 : 0.118;
    const depthScale = isTrout ? 0.112 : 0.132;
    const halfW = beamScale * frontEnv * (s < 0.26 ? 1.0 : tailTaper);
    const dorsalH = depthScale * frontEnv * (s < 0.28 ? 1.0 : Math.pow(tailTaper, 0.92));
    const ventralH = depthScale * 0.84 * frontEnv * (s < 0.26 ? 1.0 : Math.pow(tailTaper, 1.06));
    // Slight realistic dorsal arch
    const spineY = Math.sin(s * Math.PI) * 0.014;
    return { halfW, dorsalH, ventralH, spineY };
  };

  for (let i = 0; i <= lengthSegs; i++) {
    const frac = i / lengthSegs;
    const u = THREE.MathUtils.lerp(uStart, uEnd, frac);
    const z = (u - 0.5) * totalLen - zOrigin;
    const { halfW, dorsalH, ventralH, spineY } = sampleProfile(u);

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs; // 0 = ventral belly, 0.5 = dorsal spine, 1 = ventral belly
      const theta = v * Math.PI * 2 - Math.PI * 0.5; // -PI/2 (bottom) -> +PI/2 (top) -> 3PI/2 (bottom)
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const ry = sinT >= 0 ? dorsalH : ventralH;
      // Slightly keel-shaped belly & gently rounded back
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
 * Shared sculpted anatomical Koi meshes (lofted 2-part fusiform torso, veined gossamer fins,
 * glossy dark eyes & curved forked caudal tail) so 64 Koi render cleanly with zero geometry bloat.
 */
interface SharedFishGeometries {
  frontBody: THREE.BufferGeometry;
  rearBody: THREE.BufferGeometry;
  pectoralFin: THREE.BufferGeometry;
  dorsalFin: THREE.BufferGeometry;
  caudalFin: THREE.BufferGeometry;
  eyeGeo: THREE.BufferGeometry;
  troutFullBody: THREE.BufferGeometry;
}

function buildSharedFishGeometries(): SharedFishGeometries {
  const totalLen = 0.78;
  const splitU = 0.44;
  const splitZ = (splitU - 0.5) * totalLen;

  const frontBody = buildLoftedFishSegmentGeometry(0.0, splitU + 0.04, 8, 12, totalLen, 0, false);
  const rearBody = buildLoftedFishSegmentGeometry(splitU - 0.02, 1.0, 8, 12, totalLen, splitZ, false);

  // Swept gossamer pectoral fin plane (UV 0->1 along fin ray length)
  const pectoralFin = new THREE.PlaneGeometry(0.24, 0.14, 3, 2);
  pectoralFin.translate(0.11, 0, 0);
  pectoralFin.rotateX(-Math.PI / 2);
  const pPos = pectoralFin.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pPos.count; i++) {
    const px = pPos.getX(i);
    const pz = pPos.getZ(i);
    pPos.setZ(i, pz + px * 0.45); // Natural swept-back pectoral fin curve
    pPos.setY(i, -Math.sin((px / 0.24) * Math.PI) * 0.022);
  }
  pectoralFin.computeVertexNormals();

  // Flowing dorsal ridge fin
  const dorsalFin = new THREE.PlaneGeometry(0.26, 0.12, 4, 2);
  dorsalFin.rotateY(Math.PI / 2);
  dorsalFin.translate(0, 0.055, 0.08);

  // Organic curved forked caudal tail fin (UV-mapped radially so cartilage rays fan cleanly!)
  const caudalFin = new THREE.PlaneGeometry(0.28, 0.24, 4, 4);
  const cPos = caudalFin.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i); // -0.14..+0.14 -> map to tail length 0..0.28
    const y = cPos.getY(i); // -0.12..+0.12 -> vertical fork spread
    const t = (x + 0.14) / 0.28;
    const forkIndent = (1 - Math.abs(y / 0.12)) * 0.075 * t * t;
    const spreadY = y * (0.28 + 0.92 * t);
    cPos.setXYZ(i, x + 0.14 - forkIndent, spreadY, 0);
  }
  caudalFin.rotateY(-Math.PI / 2);
  caudalFin.computeVertexNormals();

  const eyeGeo = new THREE.SphereGeometry(0.019, 7, 6);

  // Continuous sleek river trout full body for instanced schooling shoals
  const troutFullBody = buildLoftedFishSegmentGeometry(0.0, 1.0, 10, 10, 0.56, 0, true);

  return {
    frontBody,
    rearBody,
    pectoralFin,
    dorsalFin,
    caudalFin,
    eyeGeo,
    troutFullBody,
  };
}

/**
 * Assembles an anatomically sculpted realistic Koi fish using shared lofted geometries,
 * dark glossy eyes, subtle barbels, and gossamer veined translucent fins.
 */
function createSculptedKoi(
  geos: SharedFishGeometries,
  bodyMat: THREE.MeshStandardMaterial,
  finMat: THREE.MeshStandardMaterial,
  eyeMat: THREE.MeshStandardMaterial
): Omit<
  AnimatedKoi,
  | 'baseZ'
  | 'centerLatX'
  | 'swimRadiusX'
  | 'swimRadiusZ'
  | 'depthOffset'
  | 'speed'
  | 'phase'
  | 'scale'
  | 'canJump'
  | 'jumpPeriod'
  | 'jumpOffset'
  | 'jumpHeight'
> {
  const root = new THREE.Group();

  // Continuous anatomically lofted head & forward shoulder torso (facing -Z)
  const frontMesh = new THREE.Mesh(geos.frontBody, bodyMat);
  root.add(frontMesh);

  // Realistic glossy dark fish eyes nestled flush into the head sides
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(geos.eyeGeo, eyeMat);
    eye.position.set(side * 0.068, 0.022, -0.275);
    root.add(eye);
  }

  // Paired sweeping semi-translucent veined pectoral fins
  const leftFin = new THREE.Mesh(geos.pectoralFin, finMat);
  leftFin.position.set(-0.088, -0.028, -0.16);
  leftFin.rotation.y = Math.PI - 0.35;
  leftFin.renderOrder = -4;
  root.add(leftFin);

  const rightFin = new THREE.Mesh(geos.pectoralFin, finMat);
  rightFin.position.set(0.088, -0.028, -0.16);
  rightFin.rotation.y = 0.35;
  rightFin.renderOrder = -4;
  root.add(rightFin);

  // Articulated flexing rear torso & caudal peduncle
  const midBody = new THREE.Group();
  midBody.position.set(0, 0, -0.047);

  const rearMesh = new THREE.Mesh(geos.rearBody, bodyMat);
  midBody.add(rearMesh);

  const dorsal = new THREE.Mesh(geos.dorsalFin, finMat);
  dorsal.position.set(0, 0.072, 0.06);
  dorsal.renderOrder = -4;
  midBody.add(dorsal);

  // Flowing gossamer forked caudal tail fin
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.005, 0.425);
  const tailMesh = new THREE.Mesh(geos.caudalFin, finMat);
  tailMesh.renderOrder = -4;
  tailGroup.add(tailMesh);

  midBody.add(tailGroup);
  root.add(midBody);

  return { root, midBody, tailGroup, leftFin, rightFin };
}

interface LanternMoth {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  baseZ: number;
  anchorLatX: number;
  heightOffset: number;
  radius: number;
  speed: number;
  phase: number;
}

interface AnimatedCrane {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  neckPivot: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  legsGroup: THREE.Group;
  baseZ: number;
  bankSide: -1 | 1;
  bankLatX: number;
  takeoffT: number;
  phase: number;
  scale: number;
}

/**
 * Anatomically sculpted Red-Crowned Crane / Night Heron standing on mossy riverbanks
 * that spreads its wings and gracefully takes flight when the rowboat draws near.
 */
function createSculptedCrane(
  ivoryMat: THREE.MeshStandardMaterial,
  slateMat: THREE.MeshStandardMaterial,
  crownMat: THREE.MeshStandardMaterial,
  beakMat: THREE.MeshStandardMaterial
): Omit<
  AnimatedCrane,
  'baseZ' | 'bankSide' | 'bankLatX' | 'takeoffT' | 'phase' | 'scale'
> {
  const root = new THREE.Group();

  // Slender wading legs (tuck gracefully back toward tail during flight)
  const legsGroup = new THREE.Group();
  legsGroup.position.set(0, 0.78, 0);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.012, 0.78, 6),
      slateMat
    );
    leg.position.set(side * 0.085, -0.39, 0);
    legsGroup.add(leg);

    const foot = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.14, 3),
      slateMat
    );
    foot.rotation.x = -Math.PI / 2;
    foot.scale.set(1, 1, 0.15);
    foot.position.set(side * 0.085, -0.77, -0.04);
    legsGroup.add(foot);
  }
  root.add(legsGroup);

  // Elegant upright-to-horizontal crane torso
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.86, 0);
  root.add(bodyGroup);

  const torsoGeo = new THREE.SphereGeometry(0.24, 12, 10);
  torsoGeo.scale(0.76, 0.84, 1.52);
  const torso = new THREE.Mesh(torsoGeo, ivoryMat);
  torso.rotation.x = 0.22;
  bodyGroup.add(torso);

  // Dark secondary plumage / bustle feathers at rear
  const tailCovertGeo = new THREE.ConeGeometry(0.18, 0.48, 8);
  tailCovertGeo.rotateX(Math.PI * 0.62);
  tailCovertGeo.scale(0.85, 0.65, 1.0);
  const tailCoverts = new THREE.Mesh(tailCovertGeo, slateMat);
  tailCoverts.position.set(0, -0.04, 0.36);
  bodyGroup.add(tailCoverts);

  // Graceful S-curved neck + head + crimson crown + tapered ochre beak
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.14, -0.26);
  bodyGroup.add(neckPivot);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.24, -0.11),
    new THREE.Vector3(0, 0.54, -0.04),
    new THREE.Vector3(0, 0.72, -0.09),
  ]);
  const neckMesh = new THREE.Mesh(
    new THREE.TubeGeometry(neckCurve, 12, 0.048, 8, false),
    ivoryMat
  );
  neckPivot.add(neckMesh);

  // Characteristic black throat band of the Red-Crowned Crane
  const throatBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.052, 0.24, 8),
    slateMat
  );
  throatBand.position.set(0, 0.42, -0.075);
  throatBand.rotation.x = -0.14;
  neckPivot.add(throatBand);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), ivoryMat);
  head.scale.set(0.85, 0.9, 1.25);
  head.position.set(0, 0.74, -0.12);
  neckPivot.add(head);

  const crown = new THREE.Mesh(
    new THREE.SphereGeometry(0.046, 8, 6),
    crownMat
  );
  crown.scale.set(0.85, 0.48, 1.1);
  crown.position.set(0, 0.805, -0.11);
  neckPivot.add(crown);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.26, 6), beakMat);
  beak.rotation.x = -Math.PI * 0.46;
  beak.position.set(0, 0.72, -0.31);
  neckPivot.add(beak);

  // Broad articulated crane wings (folded cleanly when perched, sweeping wide during takeoff)
  const buildCraneWing = (side: -1 | 1) => {
    const wing = new THREE.Group();
    wing.position.set(side * 0.14, 0.08, -0.04);

    const innerShape = new THREE.Shape();
    innerShape.moveTo(0, 0.24);
    innerShape.quadraticCurveTo(0.46, 0.28, 0.88, 0.12);
    innerShape.lineTo(1.24, -0.18);
    innerShape.quadraticCurveTo(0.64, -0.32, 0, -0.22);
    innerShape.closePath();

    const wingGeo = new THREE.ExtrudeGeometry(innerShape, {
      depth: 0.026,
      bevelEnabled: false,
    });
    wingGeo.rotateX(Math.PI / 2);
    if (side === -1) wingGeo.scale(-1, 1, 1);
    const wingMesh = new THREE.Mesh(wingGeo, ivoryMat);
    wing.add(wingMesh);

    const tipGeo = new THREE.BoxGeometry(0.42, 0.024, 0.22);
    const tipMesh = new THREE.Mesh(tipGeo, slateMat);
    tipMesh.position.set(side * 0.98, -0.005, 0.08);
    tipMesh.rotation.y = side * -0.25;
    wing.add(tipMesh);

    bodyGroup.add(wing);
    return wing;
  };

  const leftWing = buildCraneWing(-1);
  const rightWing = buildCraneWing(1);

  return { root, bodyGroup, neckPivot, leftWing, rightWing, legsGroup };
}

interface AnimatedSwan {
  root: THREE.Group;
  neckPivot: THREE.Group;
  baseZ: number;
  centerLatX: number;
  radiusX: number;
  radiusZ: number;
  speed: number;
  phase: number;
}

/**
 * Graceful sculpted nocturnal white Swan floating peacefully across Mirror Sanctuary Lake.
 */
function createSculptedSwan(
  ivoryMat: THREE.MeshStandardMaterial,
  slateMat: THREE.MeshStandardMaterial,
  beakMat: THREE.MeshStandardMaterial
): Omit<
  AnimatedSwan,
  'baseZ' | 'centerLatX' | 'radiusX' | 'radiusZ' | 'speed' | 'phase'
> {
  const root = new THREE.Group();

  // Buoyant oval plumage body & layered folded wing shells
  const bodyGeo = new THREE.SphereGeometry(0.28, 12, 10);
  bodyGeo.scale(0.84, 0.62, 1.48);
  const body = new THREE.Mesh(bodyGeo, ivoryMat);
  body.position.set(0, 0.14, 0);
  root.add(body);

  for (const side of [-1, 1]) {
    const wingShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 8),
      ivoryMat
    );
    wingShell.scale.set(0.42, 0.56, 1.38);
    wingShell.position.set(side * 0.18, 0.22, 0.08);
    wingShell.rotation.z = side * -0.22;
    wingShell.rotation.x = 0.14;
    root.add(wingShell);
  }

  // Graceful uplifted swan tail feather tuft
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 6), ivoryMat);
  tail.rotation.x = Math.PI * 0.32;
  tail.position.set(0, 0.28, 0.44);
  root.add(tail);

  // Iconic S-curved swan neck, slender head & warm amber-orange bill
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.22, -0.32);
  root.add(neckPivot);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.22, -0.06),
    new THREE.Vector3(0, 0.46, 0.04),
    new THREE.Vector3(0, 0.62, -0.06),
  ]);
  const neck = new THREE.Mesh(
    new THREE.TubeGeometry(neckCurve, 12, 0.044, 7, false),
    ivoryMat
  );
  neckPivot.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.068, 9, 8), ivoryMat);
  head.scale.set(0.85, 0.85, 1.25);
  head.position.set(0, 0.62, -0.10);
  neckPivot.add(head);

  const mask = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), slateMat);
  mask.position.set(0, 0.615, -0.17);
  neckPivot.add(mask);

  const bill = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.13, 6), beakMat);
  bill.rotation.x = -Math.PI * 0.44;
  bill.position.set(0, 0.60, -0.23);
  neckPivot.add(bill);

  return { root, neckPivot };
}

/**
 * Creates living nocturnal wildlife across the 720-unit Fernhollow ecosystem:
 * - 6 majestic gliding woodland owls soaring on moonlit thermals above headwaters, gorge, sanctuary & redwoods
 * - 24 swimming Kohaku, Sanke & Yamabuki gold koi gliding gracefully beneath the translucent river & sanctuary lake
 * - 18 luminous nocturnal luna moths fluttering gently above water lilies & glowing coves
 */
export function createValleyWildlife(
  maxAnisotropy = 4
): WildlifeController {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const texLoader = new THREE.TextureLoader();

  // Real photorealistic wildlife feather plumage texture (nocturnal owls, cranes & swans!)
  const realFeatherTex = texLoader.load('/src/assets/images/real_feather_plumage.webp');
  realFeatherTex.colorSpace = THREE.SRGBColorSpace;
  realFeatherTex.wrapS = THREE.RepeatWrapping;
  realFeatherTex.wrapT = THREE.RepeatWrapping;
  realFeatherTex.repeat.set(1.4, 1.4);
  realFeatherTex.anisotropy = maxAnisotropy;

  // Real photorealistic wet Nishikigoi Japanese Koi scales texture (authentic iridescent scales!)
  const realKoiPhotoTex = texLoader.load('/src/assets/images/real_koi_skin.webp');
  realKoiPhotoTex.colorSpace = THREE.SRGBColorSpace;
  realKoiPhotoTex.wrapS = THREE.RepeatWrapping;
  realKoiPhotoTex.wrapT = THREE.RepeatWrapping;
  realKoiPhotoTex.anisotropy = maxAnisotropy;

  const kohakuMaps = createRealisticFishTextures('kohaku', maxAnisotropy);
  const sankeMaps = createRealisticFishTextures('sanke', maxAnisotropy);
  const goldMaps = createRealisticFishTextures('gold', maxAnisotropy);
  const showaMaps = createRealisticFishTextures('showa', maxAnisotropy);
  const troutMaps = createRealisticFishTextures('trout', maxAnisotropy);
  const finTex = createTranslucentFinTexture(maxAnisotropy);
  const fishGeos = buildSharedFishGeometries();

  disposables.push(
    realFeatherTex,
    realKoiPhotoTex,
    kohakuMaps.map,
    kohakuMaps.bumpMap,
    sankeMaps.map,
    sankeMaps.bumpMap,
    goldMaps.map,
    goldMaps.bumpMap,
    showaMaps.map,
    showaMaps.bumpMap,
    troutMaps.map,
    troutMaps.bumpMap,
    finTex,
    fishGeos.frontBody,
    fishGeos.rearBody,
    fishGeos.pectoralFin,
    fishGeos.dorsalFin,
    fishGeos.caudalFin,
    fishGeos.eyeGeo,
    fishGeos.troutFullBody
  );

  // Owl materials using real photographic nocturnal bird plumage texture + natural feather bump relief
  const owlBodyMat = new THREE.MeshStandardMaterial({
    map: realFeatherTex,
    bumpMap: realFeatherTex,
    bumpScale: 0.035,
    color: 0xa69b8e,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  const owlBreastMat = new THREE.MeshStandardMaterial({
    map: realFeatherTex,
    bumpMap: realFeatherTex,
    bumpScale: 0.025,
    color: 0xd8cfc2,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  const owlWingTipMat = new THREE.MeshStandardMaterial({
    map: realFeatherTex,
    bumpMap: realFeatherTex,
    bumpScale: 0.035,
    color: 0x62584f,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const owlEyeMat = new THREE.MeshStandardMaterial({
    color: 0xffd26a,
    emissive: new THREE.Color(0xff9e2c),
    emissiveIntensity: 1.5,
    roughness: 0.18,
    metalness: 0.0,
  });
  const owlBeakMat = new THREE.MeshStandardMaterial({
    color: 0x2c2622,
    roughness: 0.55,
    metalness: 0.1,
  });

  // Photorealistic real-scale submerged Japanese Koi & River Trout materials
  // Mapped to real macro Nishikigoi fish scales photography with authentic wet clearcoat sheen & scale bump relief
  const koiMapList = [kohakuMaps, sankeMaps, goldMaps, showaMaps, troutMaps];
  const koiSubmergedTint = [0xffeedd, 0xf2f4f8, 0xffdf94, 0xe8d4d2, 0xc2dae6];
  const koiScatterEmissive = [0xe8d6c8, 0xd8e0e6, 0xf4cf7a, 0xd8bec0, 0x9ec0d0];
  const koiMats = koiMapList.map((maps, idx) => {
    const usePhoto = idx < 4; // All 4 Koi varieties use real macro Koi scale photography!
    const activeMap = usePhoto ? realKoiPhotoTex : maps.map;
    return new THREE.MeshStandardMaterial({
      map: activeMap,
      emissiveMap: activeMap,
      bumpMap: usePhoto ? realKoiPhotoTex : maps.bumpMap,
      bumpScale: usePhoto ? 0.042 : 0.05,
      color: koiSubmergedTint[idx],
      emissive: new THREE.Color(koiScatterEmissive[idx]),
      emissiveIntensity: idx === 4 ? 0.42 : 0.52,
      roughness: 0.14,
      metalness: 0.16,
      envMapIntensity: 0.72,
    });
  });
  const koiFinMat = new THREE.MeshStandardMaterial({
    map: finTex,
    emissiveMap: finTex,
    color: 0xd8e2ea,
    emissive: new THREE.Color(0x9cb2c2),
    emissiveIntensity: 0.34,
    roughness: 0.24,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const fishEyeMat = new THREE.MeshStandardMaterial({
    color: 0x0c0e12,
    roughness: 0.06,
    metalness: 0.28,
    envMapIntensity: 0.9,
  });
  const minnowMat = new THREE.MeshStandardMaterial({
    map: troutMaps.map,
    emissiveMap: troutMaps.map,
    bumpMap: troutMaps.bumpMap,
    bumpScale: 0.038,
    color: 0xcce0e8,
    emissive: new THREE.Color(0x9ec0ce),
    emissiveIntensity: 0.46,
    roughness: 0.16,
    metalness: 0.24,
    envMapIntensity: 0.65,
  });

  // Luminous pale moonlit luna moth material
  const mothMat = new THREE.MeshStandardMaterial({
    color: 0xd8f5e6,
    emissive: new THREE.Color(0x7be0c2),
    emissiveIntensity: 0.85,
    roughness: 0.5,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });

  disposables.push(
    owlBodyMat,
    owlBreastMat,
    owlWingTipMat,
    owlEyeMat,
    owlBeakMat,
    ...koiMats,
    koiFinMat,
    fishEyeMat,
    minnowMat,
    mothMat
  );

  // =========================================================================
  // 1. 6 GLIDING NOCTURNAL WOODLAND OWLS
  // =========================================================================
  const owlSpecs = [
    { u: 0.028, rx: 11.5, rz: 14.0, alt: 9.2, speed: 0.34, phase: 0.4, scale: 1.25 },
    { u: 0.072, rx: 10.0, rz: 12.0, alt: 10.5, speed: 0.31, phase: 2.1, scale: 1.15 },
    { u: 0.152, rx: 12.5, rz: 15.0, alt: 11.8, speed: 0.28, phase: 3.7, scale: 1.3 },
    { u: 0.262, rx: 15.0, rz: 18.0, alt: 10.6, speed: 0.26, phase: 1.3, scale: 1.35 },
    { u: 0.392, rx: 14.0, rz: 16.0, alt: 12.4, speed: 0.29, phase: 4.9, scale: 1.25 },
    { u: 0.598, rx: 11.0, rz: 14.0, alt: 11.2, speed: 0.32, phase: 5.5, scale: 1.2 },
  ];

  const owls: AnimatedOwl[] = owlSpecs.map((spec) => {
    const parts = createSculptedOwl(
      owlBodyMat,
      owlBreastMat,
      owlWingTipMat,
      owlEyeMat,
      owlBeakMat
    );
    parts.root.scale.setScalar(spec.scale);
    root.add(parts.root);
    return {
      ...parts,
      baseZ: VALLEY_LOOP_LENGTH * (1 - spec.u),
      orbitRadiusX: spec.rx,
      orbitRadiusZ: spec.rz,
      altitude: spec.alt,
      speed: spec.speed,
      phase: spec.phase,
      wingFreq: 2.3 + (spec.phase % 0.7),
    };
  });

  // =========================================================================
  // 2. 64 ANATOMICALLY SCULPTED SUBMERGED KOI & RIVER TROUT ACROSS CALM BIOMES
  // =========================================================================
  const koiRng = createRng(9271);
  const kois: AnimatedKoi[] = [];
  for (let i = 0; i < 64; i++) {
    let u: number;
    let latRange: [number, number];
    if (i < 16) {
      u = 0.008 + (i / 16) * 0.068;
      latRange = [1.1, 4.6];
    } else if (i < 30) {
      u = 0.116 + ((i - 16) / 14) * 0.064;
      latRange = [1.4, 6.2];
    } else if (i < 52) {
      u = 0.228 + ((i - 30) / 22) * 0.114;
      latRange = [1.2, 8.8];
    } else {
      u = 0.352 + ((i - 52) / 12) * 0.082;
      latRange = [1.2, 5.2];
    }
    const side = i % 2 === 0 ? -1 : 1;
    const mat = koiMats[i % koiMats.length];
    const parts = createSculptedKoi(fishGeos, mat, koiFinMat, fishEyeMat);
    const scale = 0.88 + koiRng() * 0.44;
    parts.root.scale.setScalar(scale);
    root.add(parts.root);

    const canJump = i % 6 === 1;
    kois.push({
      ...parts,
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      centerLatX: side * (latRange[0] + koiRng() * (latRange[1] - latRange[0])),
      swimRadiusX: 1.2 + koiRng() * 2.1,
      swimRadiusZ: 1.8 + koiRng() * 3.2,
      depthOffset: 0.09 + koiRng() * 0.11,
      speed: 0.42 + koiRng() * 0.34,
      phase: koiRng() * Math.PI * 2,
      scale,
      canJump,
      jumpPeriod: 7.4 + koiRng() * 4.2,
      jumpOffset: koiRng() * 9.0,
      jumpHeight: 0.78 + koiRng() * 0.36,
    });
  }

  // =========================================================================
  // 2c. 6 SHORELINE RED-CROWNED CRANES THAT TAKE FLIGHT AS THE BOAT APPROACHES
  // =========================================================================
  const craneIvoryMat = new THREE.MeshStandardMaterial({
    map: realFeatherTex,
    bumpMap: realFeatherTex,
    bumpScale: 0.022,
    color: 0xedeae2,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.24,
  });
  const craneSlateMat = new THREE.MeshStandardMaterial({
    map: realFeatherTex,
    bumpMap: realFeatherTex,
    bumpScale: 0.024,
    color: 0x262b34,
    roughness: 0.78,
    metalness: 0.05,
    envMapIntensity: 0.22,
  });
  const craneCrownMat = new THREE.MeshStandardMaterial({
    color: 0xb82824,
    roughness: 0.65,
    metalness: 0.0,
  });
  const craneBeakMat = new THREE.MeshStandardMaterial({
    color: 0xb8964e,
    roughness: 0.45,
    metalness: 0.08,
  });
  disposables.push(craneIvoryMat, craneSlateMat, craneCrownMat, craneBeakMat);

  const craneSpecs: Array<{
    u: number;
    side: -1 | 1;
    latDist: number;
    scale: number;
    phase: number;
  }> = [
    { u: 0.020, side: 1, latDist: 5.5, scale: 1.05, phase: 0.3 },
    { u: 0.052, side: -1, latDist: 5.8, scale: 1.12, phase: 1.4 },
    { u: 0.136, side: 1, latDist: 6.4, scale: 1.08, phase: 2.5 },
    { u: 0.252, side: 1, latDist: 9.2, scale: 1.15, phase: 3.8 },
    { u: 0.302, side: -1, latDist: 10.4, scale: 1.1, phase: 4.9 },
    { u: 0.376, side: 1, latDist: 7.4, scale: 1.06, phase: 5.7 },
  ];

  const cranes: AnimatedCrane[] = craneSpecs.map((spec) => {
    const parts = createSculptedCrane(
      craneIvoryMat,
      craneSlateMat,
      craneCrownMat,
      craneBeakMat
    );
    parts.root.scale.setScalar(spec.scale);
    root.add(parts.root);
    return {
      ...parts,
      baseZ: VALLEY_LOOP_LENGTH * (1 - spec.u),
      bankSide: spec.side,
      bankLatX: spec.side * spec.latDist,
      takeoffT: 0,
      phase: spec.phase,
      scale: spec.scale,
    };
  });

  // =========================================================================
  // 2d. 4 FLOATING MIRROR SANCTUARY SWANS & 2 DISTANT V-FORMATION BIRD FLOCKS
  // =========================================================================
  const swanBillMat = new THREE.MeshStandardMaterial({
    color: 0xd97d28,
    roughness: 0.42,
    metalness: 0.06,
  });
  disposables.push(swanBillMat);

  const swanSpecs = [
    { u: 0.254, latX: -4.2, rx: 2.8, rz: 3.6, speed: 0.24, phase: 0.4, scale: 1.12 },
    { u: 0.284, latX: 5.4, rx: 3.4, rz: 4.2, speed: 0.21, phase: 2.1, scale: 1.08 },
    { u: 0.312, latX: -5.8, rx: 3.2, rz: 4.0, speed: 0.23, phase: 3.9, scale: 1.15 },
    { u: 0.336, latX: 4.6, rx: 2.9, rz: 3.8, speed: 0.22, phase: 5.1, scale: 1.06 },
  ];
  const swans: AnimatedSwan[] = swanSpecs.map((spec) => {
    const parts = createSculptedSwan(craneIvoryMat, craneSlateMat, swanBillMat);
    parts.root.scale.setScalar(spec.scale);
    root.add(parts.root);
    return {
      ...parts,
      baseZ: VALLEY_LOOP_LENGTH * (1 - spec.u),
      centerLatX: spec.latX,
      radiusX: spec.rx,
      radiusZ: spec.rz,
      speed: spec.speed,
      phase: spec.phase,
    };
  });

  // Lightweight instanced distant V-formation bird flocks crossing the high dawn & sanctuary sky (1 draw call!)
  const birdShape = new THREE.Shape();
  birdShape.moveTo(0, 0.14);
  birdShape.quadraticCurveTo(0.45, 0.22, 0.92, -0.10);
  birdShape.quadraticCurveTo(0.42, 0.0, 0, -0.18);
  birdShape.quadraticCurveTo(-0.42, 0.0, -0.92, -0.10);
  birdShape.quadraticCurveTo(-0.45, 0.22, 0, 0.14);
  const flockBirdGeo = new THREE.ShapeGeometry(birdShape);
  flockBirdGeo.rotateX(Math.PI / 2);
  const flockBirdMat = new THREE.MeshBasicMaterial({
    color: 0x1b222e,
    side: THREE.DoubleSide,
  });
  disposables.push(flockBirdGeo, flockBirdMat);

  interface FlockBird {
    baseZ: number;
    vRank: number;
    vSide: number;
    flockOffsetX: number;
    altitude: number;
    phase: number;
  }
  const flockBirds: FlockBird[] = [];
  for (const flockSpec of [
    { u: 0.305, alt: 24.0, latX: -6.0, phase: 0.0 },
    { u: 0.598, alt: 22.0, latX: 5.0, phase: 2.4 },
  ]) {
    for (let b = 0; b < 7; b++) {
      const rank = Math.ceil(b / 2);
      const side = b === 0 ? 0 : b % 2 === 1 ? -1 : 1;
      flockBirds.push({
        baseZ: VALLEY_LOOP_LENGTH * (1 - flockSpec.u),
        vRank: rank,
        vSide: side,
        flockOffsetX: flockSpec.latX,
        altitude: flockSpec.alt,
        phase: flockSpec.phase + b * 0.45,
      });
    }
  }
  const flockInst = new THREE.InstancedMesh(
    flockBirdGeo,
    flockBirdMat,
    flockBirds.length
  );
  flockInst.frustumCulled = false;
  root.add(flockInst);
  const _flockDummy = new THREE.Object3D();

  // =========================================================================
  // 2b. 42 SCHOOLING LOFTED RIVER TROUT (7 SHOALS OF 6 FISH)
  // =========================================================================
  interface SchoolMinnow {
    baseZ: number;
    schoolLatX: number;
    offsetX: number;
    offsetZ: number;
    depthOffset: number;
    speed: number;
    phase: number;
    scale: number;
  }
  const shoalCenters = [
    { u: 0.018, latX: 2.6 },
    { u: 0.048, latX: -2.8 },
    { u: 0.070, latX: 3.1 },
    { u: 0.140, latX: 3.4 },
    { u: 0.252, latX: -3.6 },
    { u: 0.286, latX: 3.2 },
    { u: 0.386, latX: 3.4 },
  ];
  const minnows: SchoolMinnow[] = [];
  for (let s = 0; s < shoalCenters.length; s++) {
    const sc = shoalCenters[s];
    const schoolPhase = s * 1.45;
    for (let m = 0; m < 6; m++) {
      minnows.push({
        baseZ: VALLEY_LOOP_LENGTH * (1 - sc.u),
        schoolLatX: sc.latX,
        offsetX: (koiRng() - 0.5) * 1.75,
        offsetZ: (koiRng() - 0.5) * 2.3,
        depthOffset: 0.10 + koiRng() * 0.10,
        speed: 0.78 + s * 0.07,
        phase: schoolPhase + m * 0.18,
        scale: 0.78 + koiRng() * 0.34,
      });
    }
  }
  const minnowInst = new THREE.InstancedMesh(fishGeos.troutFullBody, minnowMat, minnows.length);
  minnowInst.frustumCulled = false;
  root.add(minnowInst);
  const _minnowDummy = new THREE.Object3D();

  // =========================================================================
  // 3. 18 LUMINOUS NOCTURNAL LUNA MOTHS NEAR LILIES & SANCTUARY COVES
  // =========================================================================
  const mothWingGeo = new THREE.CircleGeometry(0.11, 6);
  mothWingGeo.scale(1.35, 0.85, 1);
  mothWingGeo.translate(0.11, 0, 0);
  disposables.push(mothWingGeo);

  const moths: LanternMoth[] = [];
  for (let i = 0; i < 18; i++) {
    const u =
      i < 4
        ? 0.015 + (i / 4) * 0.060
        : i < 8
          ? 0.122 + ((i - 4) / 4) * 0.056
          : i < 14
            ? 0.236 + ((i - 8) / 6) * 0.106
            : 0.362 + ((i - 14) / 4) * 0.070;
    const group = new THREE.Group();
    const leftWing = new THREE.Mesh(mothWingGeo, mothMat);
    leftWing.scale.x = -1;
    const rightWing = new THREE.Mesh(mothWingGeo, mothMat);
    group.add(leftWing, rightWing);
    root.add(group);

    const side = i % 2 === 0 ? -1 : 1;
    moths.push({
      group,
      leftWing,
      rightWing,
      baseZ: VALLEY_LOOP_LENGTH * (1 - u),
      anchorLatX: side * (3.4 + koiRng() * 7.5),
      heightOffset: 0.85 + koiRng() * 2.2,
      radius: 1.1 + koiRng() * 1.6,
      speed: 1.15 + koiRng() * 0.85,
      phase: koiRng() * Math.PI * 2,
    });
  }

  const wrapZ = (baseZ: number, minZ: number): number => {
    const wrapped =
      (((baseZ - minZ) % VALLEY_LOOP_LENGTH) + VALLEY_LOOP_LENGTH) %
      VALLEY_LOOP_LENGTH;
    return minZ + wrapped;
  };

  const update = (cameraZ: number, elapsed: number, boatZ?: number) => {
    const minZ = cameraZ - (VALLEY_LOOP_LENGTH - 22);
    const maxVisibleAhead = 115;
    const maxBehind = 22;
    const refBoatZ = boatZ ?? cameraZ - 6.8;

    // 1. Update gliding nocturnal owls (figure-eight / lazy soaring arcs + alternating wingbeats & silent glides)
    for (let i = 0; i < owls.length; i++) {
      const owl = owls[i];
      const anchorZ = wrapZ(owl.baseZ, minZ);
      const dist = cameraZ - anchorZ;
      owl.root.visible = dist > -maxBehind - 16 && dist < maxVisibleAhead + 18;
      if (!owl.root.visible) continue;

      const t = elapsed * owl.speed + owl.phase;
      const dtLook = 0.08;
      // Graceful lemniscate / soaring thermal loop across the river canyon
      const ox = Math.sin(t) * owl.orbitRadiusX;
      const oz = Math.sin(t * 2.0) * owl.orbitRadiusZ * 0.5;
      const oxNext = Math.sin(t + dtLook) * owl.orbitRadiusX;
      const ozNext = Math.sin((t + dtLook) * 2.0) * owl.orbitRadiusZ * 0.5;

      const wz = anchorZ + oz;
      const wx = getPathCenterX(wz) + ox;
      const wy =
        getWaterSurfaceY(wz) +
        owl.altitude +
        Math.sin(t * 1.5 + 0.6) * 1.45;

      const wzNext = anchorZ + ozNext;
      const wxNext = getPathCenterX(wzNext) + oxNext;
      const wyNext =
        getWaterSurfaceY(wzNext) +
        owl.altitude +
        Math.sin((t + dtLook) * 1.5 + 0.6) * 1.45;

      const vx = wxNext - wx;
      const vy = wyNext - wy;
      const vz = wzNext - wz;

      owl.root.position.set(wx, wy, wz);
      // Orient owl along flight velocity (head faces -Z)
      const yaw = Math.atan2(-vx, -vz);
      const horiz = Math.max(0.001, Math.hypot(vx, vz));
      const pitch = Math.atan2(vy, horiz);
      // Natural aerodynamic bank into turns
      const turnRate = Math.cos(t) * 0.34;
      owl.root.rotation.order = 'YXZ';
      owl.root.rotation.set(pitch * 0.75, yaw, turnRate);

      // Authentic owl flight cadence: 3 slow majestic flaps followed by a serene outstretched glide!
      const glideCycle = Math.sin(elapsed * 0.55 + owl.phase);
      const flapEnvelope = THREE.MathUtils.smoothstep(glideCycle, -0.15, 0.55);
      const flap = Math.sin(elapsed * owl.wingFreq + owl.phase) * 0.44 * flapEnvelope;
      const outerLag =
        Math.sin(elapsed * owl.wingFreq + owl.phase - 0.65) * 0.34 * flapEnvelope;
      const glideDihedral = 0.08 * (1 - flapEnvelope);

      owl.leftWing.rotation.z = -(flap + glideDihedral);
      owl.rightWing.rotation.z = flap + glideDihedral;
      owl.leftOuterWing.rotation.z = -outerLag;
      owl.rightOuterWing.rotation.z = outerLag;
      owl.tail.rotation.x = -pitch * 0.45 + Math.sin(elapsed * 1.2 + owl.phase) * 0.05;
    }

    // 2. Update swimming underwater Koi fish
    for (let i = 0; i < kois.length; i++) {
      const koi = kois[i];
      const anchorZ = wrapZ(koi.baseZ, minZ);
      const dist = cameraZ - anchorZ;
      koi.root.visible = dist > -maxBehind && dist < 86;
      if (!koi.root.visible) continue;

      const t = elapsed * koi.speed + koi.phase;
      const dtStep = 0.06;
      const ox = Math.cos(t) * koi.swimRadiusX;
      const oz = Math.sin(t * 0.7 + koi.phase) * koi.swimRadiusZ;
      const oxN = Math.cos(t + dtStep) * koi.swimRadiusX;
      const ozN = Math.sin((t + dtStep) * 0.7 + koi.phase) * koi.swimRadiusZ;

      const wz = anchorZ + oz;
      const wx = getPathCenterX(wz) + koi.centerLatX + ox;
      const baseWaterY = getWaterSurfaceY(wz);

      // Periodic graceful parabolic surface leap out of calm water for selected Koi!
      let jumpY = 0;
      let jumpPitch = 0;
      let wagBoost = 1.0;
      if (koi.canJump) {
        const cycle = (elapsed + koi.jumpOffset) % koi.jumpPeriod;
        const jumpDur = 1.15;
        if (cycle < jumpDur) {
          const j = cycle / jumpDur; // 0..1
          jumpY = Math.sin(j * Math.PI) * koi.jumpHeight;
          jumpPitch = Math.cos(j * Math.PI) * 0.72;
          wagBoost = 1.65;
        }
      }

      const wy =
        baseWaterY -
        koi.depthOffset * (jumpY > 0.02 ? 0.25 : 1.0) +
        jumpY +
        Math.sin(elapsed * 1.4 + koi.phase) * 0.04;

      const wzN = anchorZ + ozN;
      const wxN = getPathCenterX(wzN) + koi.centerLatX + oxN;
      const yaw = Math.atan2(-(wxN - wx), -(wzN - wz));

      koi.root.position.set(wx, wy, wz);
      koi.root.rotation.order = 'YXZ';
      koi.root.rotation.set(jumpPitch, yaw, 0);

      // Fluid sinusoidal koi body & forked-tail undulation
      const wagFreq = (5.8 + koi.speed * 2.5) * wagBoost;
      const wag = Math.sin(elapsed * wagFreq + koi.phase);
      const wagLag = Math.sin(elapsed * wagFreq + koi.phase - 0.85);
      koi.midBody.rotation.y = wag * 0.24 * (jumpY > 0.05 ? 1.25 : 1.0);
      koi.tailGroup.rotation.y = wagLag * 0.42;
      koi.leftFin.rotation.y = Math.PI - 0.35 - wag * 0.14;
      koi.rightFin.rotation.y = 0.35 + wag * 0.14;
    }

    // 2c. Update shoreline Red-Crowned Cranes (poised on banks, taking flight as rowboat nears!)
    for (let i = 0; i < cranes.length; i++) {
      const cr = cranes[i];
      const anchorZ = wrapZ(cr.baseZ, minZ);
      const dist = cameraZ - anchorZ;
      cr.root.visible = dist > -maxBehind - 12 && dist < maxVisibleAhead;
      if (!cr.root.visible) {
        if (dist < -maxBehind || dist > 95) {
          cr.takeoffT = 0;
        }
        continue;
      }

      // Boat approach distance (+ means crane is ahead of the boat)
      const boatAhead = refBoatZ - anchorZ;
      const triggerFlight = boatAhead < 22 && boatAhead > -26;
      if (triggerFlight) {
        cr.takeoffT = Math.min(1, cr.takeoffT + 0.014);
      } else if (boatAhead > 34) {
        cr.takeoffT = Math.max(0, cr.takeoffT - 0.025);
      }

      const bankX = getPathCenterX(anchorZ) + cr.bankLatX;
      const groundY = Math.max(
        getWaterSurfaceY(anchorZ) - 0.04,
        getValleyHeight(bankX, anchorZ) - 0.06
      );

      const flight = THREE.MathUtils.smoothstep(cr.takeoffT, 0.0, 1.0);
      if (flight < 0.005) {
        // Poised serene wading / foraging posture facing slightly toward the water
        cr.root.position.set(bankX, groundY, anchorZ);
        cr.root.rotation.order = 'YXZ';
        cr.root.rotation.set(
          0,
          cr.bankSide > 0 ? 0.95 + Math.sin(cr.phase) * 0.3 : -0.95 + Math.sin(cr.phase) * 0.3,
          0
        );
        cr.bodyGroup.rotation.x = 0.06;
        cr.legsGroup.rotation.x = 0;
        cr.neckPivot.rotation.x = 0.14 + Math.sin(elapsed * 0.9 + cr.phase) * 0.12;
        cr.neckPivot.rotation.y = Math.sin(elapsed * 0.55 + cr.phase) * 0.35;
        // Wings neatly tucked along body sides
        cr.leftWing.rotation.set(0.18, 0.25, 1.25);
        cr.rightWing.rotation.set(0.18, -0.25, -1.25);
      } else {
        // Graceful ascending takeoff curving across & ahead over the moonlit river
        const arcX = -cr.bankSide * (flight * 11.5) + Math.sin(flight * Math.PI) * cr.bankSide * 2.2;
        const arcY = Math.pow(flight, 1.25) * 11.8;
        const arcZ = -flight * 26.0;
        cr.root.position.set(bankX + arcX, groundY + arcY, anchorZ + arcZ);

        const climbPitch = 0.32 * (1 - flight * 0.55);
        const headingYaw = cr.bankSide > 0 ? 0.38 : -0.38;
        cr.root.rotation.order = 'YXZ';
        cr.root.rotation.set(climbPitch, headingYaw, -cr.bankSide * 0.18 * flight);

        // Streamline neck forward and trail slender legs cleanly behind during flight
        cr.bodyGroup.rotation.x = -0.25 * flight;
        cr.neckPivot.rotation.x = -0.68 * flight;
        cr.neckPivot.rotation.y = 0;
        cr.legsGroup.rotation.x = 1.42 * flight;

        // Powerful rhythmic crane wingbeats
        const flap = Math.sin(elapsed * 5.6 + cr.phase) * 0.58;
        const spreadZ = THREE.MathUtils.lerp(1.25, 0.0, Math.min(1, flight * 3.5));
        cr.leftWing.rotation.set(0.05, 0.06, spreadZ - flap);
        cr.rightWing.rotation.set(0.05, -0.06, -spreadZ + flap);
      }
    }

    // 2d. Update serene floating Sanctuary Swans & distant V-formation dawn bird flocks
    for (let i = 0; i < swans.length; i++) {
      const sw = swans[i];
      const anchorZ = wrapZ(sw.baseZ, minZ);
      const dist = cameraZ - anchorZ;
      sw.root.visible = dist > -maxBehind && dist < 105;
      if (!sw.root.visible) continue;

      const t = elapsed * sw.speed + sw.phase;
      const dtS = 0.06;
      const ox = Math.sin(t) * sw.radiusX;
      const oz = Math.cos(t * 0.8) * sw.radiusZ;
      const oxN = Math.sin(t + dtS) * sw.radiusX;
      const ozN = Math.cos((t + dtS) * 0.8) * sw.radiusZ;
      const wz = anchorZ + oz;
      const wx = getPathCenterX(wz) + sw.centerLatX + ox;
      const wy =
        getWaterSurfaceY(wz) + Math.sin(elapsed * 1.8 + sw.phase) * 0.025;
      const yaw = Math.atan2(
        -(getPathCenterX(anchorZ + ozN) + sw.centerLatX + oxN - wx),
        -(anchorZ + ozN - wz)
      );
      sw.root.position.set(wx, wy, wz);
      sw.root.rotation.set(0, yaw, Math.sin(elapsed * 1.4 + sw.phase) * 0.03);
      sw.neckPivot.rotation.x = Math.sin(elapsed * 0.85 + sw.phase) * 0.08;
      sw.neckPivot.rotation.y = Math.cos(elapsed * 0.55 + sw.phase) * 0.16;
    }

    for (let i = 0; i < flockBirds.length; i++) {
      const fb = flockBirds[i];
      const anchorZ = wrapZ(fb.baseZ, minZ);
      const dist = cameraZ - anchorZ;
      if (dist < -maxBehind || dist > 155) {
        _flockDummy.scale.set(0, 0, 0);
        _flockDummy.updateMatrix();
        flockInst.setMatrixAt(i, _flockDummy.matrix);
        continue;
      }
      const glideX = Math.sin(elapsed * 0.18 + fb.phase * 0.1) * 14.0;
      const wz = anchorZ + fb.vRank * 2.1;
      const wx = getPathCenterX(wz) + fb.flockOffsetX + glideX + fb.vSide * fb.vRank * 1.85;
      const wy =
        getWaterSurfaceY(wz) +
        fb.altitude +
        Math.sin(elapsed * 5.2 + fb.phase) * 0.24;
      const wingTilt = Math.sin(elapsed * 6.4 + fb.phase) * 0.35;
      _flockDummy.position.set(wx, wy, wz);
      _flockDummy.rotation.set(wingTilt * 0.25, 0.22, wingTilt);
      _flockDummy.scale.set(0.85, 0.85, 0.85);
      _flockDummy.updateMatrix();
      flockInst.setMatrixAt(i, _flockDummy.matrix);
    }
    flockInst.instanceMatrix.needsUpdate = true;

    // 2b. Update schooling silver river minnows / trout
    for (let i = 0; i < minnows.length; i++) {
      const mn = minnows[i];
      const anchorZ = wrapZ(mn.baseZ, minZ);
      const dist = cameraZ - anchorZ;
      if (dist < -maxBehind || dist > 84) {
        _minnowDummy.scale.set(0, 0, 0);
        _minnowDummy.updateMatrix();
        minnowInst.setMatrixAt(i, _minnowDummy.matrix);
        continue;
      }

      const t = elapsed * mn.speed + mn.phase;
      const dtStep = 0.05;
      const sx = Math.sin(t) * 2.4 + mn.offsetX;
      const sz = Math.cos(t * 0.85) * 3.6 + mn.offsetZ;
      const sxN = Math.sin(t + dtStep) * 2.4 + mn.offsetX;
      const szN = Math.cos((t + dtStep) * 0.85) * 3.6 + mn.offsetZ;

      const wz = anchorZ + sz;
      const wx = getPathCenterX(wz) + mn.schoolLatX + sx;
      const wy =
        getWaterSurfaceY(wz) -
        mn.depthOffset +
        Math.sin(elapsed * 2.4 + mn.phase * 3.0) * 0.03;

      const wzN = anchorZ + szN;
      const wxN = getPathCenterX(wzN) + mn.schoolLatX + sxN;
      const yaw = Math.atan2(-(wxN - wx), -(wzN - wz));

      _minnowDummy.position.set(wx, wy, wz);
      _minnowDummy.rotation.set(0, yaw + Math.sin(elapsed * 11.0 + i) * 0.09, 0);
      _minnowDummy.scale.setScalar(mn.scale);
      _minnowDummy.updateMatrix();
      minnowInst.setMatrixAt(i, _minnowDummy.matrix);
    }
    minnowInst.instanceMatrix.needsUpdate = true;

    // 3. Update fluttering nocturnal luna moths
    for (let i = 0; i < moths.length; i++) {
      const m = moths[i];
      const anchorZ = wrapZ(m.baseZ, minZ);
      const dist = cameraZ - anchorZ;
      m.group.visible = dist > -maxBehind && dist < 76;
      if (!m.group.visible) continue;

      const t = elapsed * m.speed + m.phase;
      const wx =
        getPathCenterX(anchorZ) +
        m.anchorLatX +
        Math.cos(t) * m.radius;
      const wz = anchorZ + Math.sin(t * 1.3) * m.radius;
      const wy =
        getWaterSurfaceY(wz) +
        m.heightOffset +
        Math.sin(t * 2.4) * 0.35;

      m.group.position.set(wx, wy, wz);
      m.group.rotation.y = -t + Math.PI * 0.5;
      const flutter = Math.sin(elapsed * 16.0 + m.phase * 5.0) * 0.78;
      m.leftWing.rotation.y = flutter;
      m.rightWing.rotation.y = -flutter;
    }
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
