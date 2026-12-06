import * as THREE from 'three';
import { BoatPose, getPathCenterX, getWaterSurfaceY } from './math';
import { createOarSplashMaterial } from './shaders';

export interface RowboatController {
  group: THREE.Group;
  update: (pose: BoatPose, elapsed: number, glacierFactor?: number) => void;
  dispose: () => void;
}

interface ProceduralWoodMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function createWoodPlankTextures(maxAnisotropy: number): ProceduralWoodMaps {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Rich aged cedar / walnut timber base
  cCtx.fillStyle = '#4a3122';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const plankCount = 8;
  const plankH = size / plankCount;

  let seed = 4192;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const toneShift = (rand() - 0.5) * 24;
    const r = Math.min(255, Math.max(20, Math.round(78 + toneShift)));
    const g = Math.min(255, Math.max(15, Math.round(52 + toneShift * 0.72)));
    const b = Math.min(255, Math.max(10, Math.round(36 + toneShift * 0.5)));

    const grad = cCtx.createLinearGradient(0, y0, 0, y0 + plankH);
    grad.addColorStop(0, `rgb(${r - 12},${g - 9},${b - 6})`);
    grad.addColorStop(0.25, `rgb(${r + 8},${g + 5},${b + 3})`);
    grad.addColorStop(0.85, `rgb(${r},${g},${b})`);
    grad.addColorStop(1, `rgb(${r - 18},${g - 13},${b - 9})`);
    cCtx.fillStyle = grad;
    cCtx.fillRect(0, y0, size, plankH);

    // Clinker overlap bevel on bump map
    const bGrad = bCtx.createLinearGradient(0, y0, 0, y0 + plankH);
    bGrad.addColorStop(0, '#363636');
    bGrad.addColorStop(0.14, '#c4c4c4');
    bGrad.addColorStop(0.9, '#8c8c8c');
    bGrad.addColorStop(1, '#262626');
    bCtx.fillStyle = bGrad;
    bCtx.fillRect(0, y0, size, plankH);

    // Fine organic wood grain fibers
    for (let s = 0; s < 34; s++) {
      const sy = y0 + 3 + rand() * (plankH - 6);
      const dark = rand() > 0.45;
      cCtx.strokeStyle = dark
        ? `rgba(22, 12, 7, ${0.14 + rand() * 0.18})`
        : `rgba(128, 88, 58, ${0.1 + rand() * 0.12})`;
      cCtx.lineWidth = 0.7 + rand() * 1.4;
      cCtx.beginPath();
      cCtx.moveTo(0, sy);
      const wave = (rand() - 0.5) * 4;
      cCtx.bezierCurveTo(
        size * 0.33,
        sy + wave,
        size * 0.66,
        sy - wave,
        size,
        sy
      );
      cCtx.stroke();

      bCtx.strokeStyle = dark
        ? 'rgba(40,40,40,0.22)'
        : 'rgba(185,185,185,0.16)';
      bCtx.lineWidth = 1;
      bCtx.beginPath();
      bCtx.moveTo(0, sy);
      bCtx.lineTo(size, sy);
      bCtx.stroke();
    }

    // Dark caulked plank seam
    cCtx.fillStyle = 'rgba(14, 9, 6, 0.82)';
    cCtx.fillRect(0, y0, size, 2.2);

    // Subtle brass/iron rivet dots along strake edge
    for (let rx = 24; rx < size; rx += 64) {
      cCtx.fillStyle = 'rgba(26, 18, 12, 0.75)';
      cCtx.beginPath();
      cCtx.arc(rx + (p % 2) * 32, y0 + plankH - 7, 1.8, 0, Math.PI * 2);
      cCtx.fill();
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.2, 1.4);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.2, 1.4);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createWoolFabricTextures(maxAnisotropy: number): ProceduralWoodMaps {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Rich nocturnal indigo-slate wool coat fabric
  cCtx.fillStyle = '#253244';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7e7e7e';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      const diag = ((x + y) >> 2) % 2 === 0;
      cCtx.fillStyle = diag
        ? 'rgba(54, 72, 96, 0.34)'
        : 'rgba(18, 25, 36, 0.32)';
      cCtx.fillRect(x, y, 2, 3);
      bCtx.fillStyle = diag ? '#9a9a9a' : '#646464';
      bCtx.fillRect(x, y, 2, 2);
    }
  }

  // Soft vertical drapery crease shading
  for (let i = 0; i < 6; i++) {
    const cx = (i + 0.5) * (size / 6);
    const g = cCtx.createLinearGradient(cx - 18, 0, cx + 18, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(10,14,22,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    cCtx.fillStyle = g;
    cCtx.fillRect(cx - 18, 0, 36, size);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.5, 2.5);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.5, 2.5);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createLanternGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, 'rgba(255, 240, 198, 0.92)');
  g.addColorStop(0.24, 'rgba(255, 184, 88, 0.52)');
  g.addColorStop(0.58, 'rgba(220, 118, 36, 0.16)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Evaluates a point on the classic double-ended wooden rowboat hull surface.
 * u in [0, 1]: bow (-Z, u=0) to stern (+Z, u=1)
 * v in [-1, 1]: port gunwale (-1) -> keel (0) -> starboard gunwale (+1)
 */
function sampleHullPoint(
  u: number,
  v: number,
  inset = 0
): THREE.Vector3 {
  const halfLen = 2.02 - inset * 1.1;
  const z = (u * 2 - 1) * halfLen;
  // Smooth symmetric double-ended beam envelope (full midships, pointed prow & graceful stern)
  const taper = Math.pow(Math.max(0, Math.sin(u * Math.PI)), 0.72);
  const maxHalfBeam = 0.74 - inset;
  const halfBeam = maxHalfBeam * taper;

  // Classic curved sheer line rising gracefully toward bow & stern
  const sheerRise = Math.pow(Math.abs(u * 2 - 1), 2.15) * 0.24;
  const keelRocker = Math.pow(Math.abs(u * 2 - 1), 2.8) * 0.16;

  const absV = Math.abs(v);
  // Gently flared clinker side profile
  const xFrac = Math.pow(absV, 0.68);
  const x = Math.sign(v) * halfBeam * xFrac;

  const keelY = -0.15 + keelRocker + inset * 0.85;
  const gunwaleY = 0.44 + sheerRise - inset * 0.15;
  const yFrac = Math.pow(absV, 1.55);
  const y = keelY + (gunwaleY - keelY) * yFrac;

  return new THREE.Vector3(x, y, z);
}

function createLoftedHullGeometry(
  inset: number,
  flipWinding: boolean
): THREE.BufferGeometry {
  const uSegs = 26;
  const vSegs = 18;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iu = 0; iu <= uSegs; iu++) {
    const u = iu / uSegs;
    for (let iv = 0; iv <= vSegs; iv++) {
      const v = (iv / vSegs) * 2 - 1;
      const pt = sampleHullPoint(u, v, inset);
      positions.push(pt.x, pt.y, pt.z);
      uvs.push(u * 2.0, (v + 1) * 0.5);
    }
  }

  const stride = vSegs + 1;
  for (let iu = 0; iu < uSegs; iu++) {
    for (let iv = 0; iv < vSegs; iv++) {
      const a = iu * stride + iv;
      const b = (iu + 1) * stride + iv;
      const c = (iu + 1) * stride + (iv + 1);
      const d = iu * stride + (iv + 1);
      if (flipWinding) {
        indices.push(a, c, b, a, d, c);
      } else {
        indices.push(a, b, c, a, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createWakeShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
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
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        // vUv.y: 0 near stern -> 1 far behind stern
        float y = vUv.y;
        float x = (vUv.x - 0.5) * 2.0;
        float spread = mix(0.18, 0.92, pow(y, 0.78));
        float distFromArm = abs(abs(x) - spread);

        float armLine = exp(-distFromArm * distFromArm * 95.0);
        float innerRipples = (0.5 + 0.5 * sin(y * 28.0 - uTime * 5.2 + abs(x) * 10.0))
          * smoothstep(spread + 0.04, spread * 0.45, abs(x)) * 0.18;
        float waveBreak = 0.65 + 0.35 * sin(y * 16.0 - uTime * 4.4 + x * 6.0);

        float fadeFront = smoothstep(0.0, 0.16, y);
        float fadeBack = 1.0 - smoothstep(0.35, 1.0, y);
        float alpha = (armLine * 0.52 + innerRipples) * waveBreak * fadeFront * fadeBack * uOpacity * 0.28;
        if (alpha < 0.008) discard;

        vec3 col = mix(vec3(0.38, 0.48, 0.62), vec3(0.62, 0.72, 0.86), armLine);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createCarvedOar(
  woodMat: THREE.MeshStandardMaterial,
  darkWoodMat: THREE.MeshStandardMaterial
): THREE.Group {
  const oar = new THREE.Group();
  // Origin at oarlock pivot; +X extends inboard toward traveler's hand, -X extends outboard to blade
  const shaftGeo = new THREE.CylinderGeometry(0.022, 0.026, 2.35, 10);
  shaftGeo.rotateZ(Math.PI / 2);
  const shaft = new THREE.Mesh(shaftGeo, woodMat);
  shaft.position.set(-0.56, 0, 0);
  oar.add(shaft);

  // Leather oarlock sleeve collar
  const sleeveGeo = new THREE.CylinderGeometry(0.031, 0.031, 0.24, 10);
  sleeveGeo.rotateZ(Math.PI / 2);
  const sleeve = new THREE.Mesh(sleeveGeo, darkWoodMat);
  oar.add(sleeve);

  // Carved narrow grip at inboard end
  const gripGeo = new THREE.CylinderGeometry(0.019, 0.022, 0.28, 10);
  gripGeo.rotateZ(Math.PI / 2);
  const grip = new THREE.Mesh(gripGeo, darkWoodMat);
  grip.position.set(0.58, 0, 0);
  oar.add(grip);

  // Sculpted paddle blade at outboard tip
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.022);
  bladeShape.quadraticCurveTo(-0.34, -0.088, -0.68, -0.072);
  bladeShape.quadraticCurveTo(-0.76, 0, -0.68, 0.072);
  bladeShape.quadraticCurveTo(-0.34, 0.088, 0, 0.022);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  bladeGeo.translate(0, 0, -0.009);
  bladeGeo.rotateX(Math.PI / 2);
  const blade = new THREE.Mesh(bladeGeo, woodMat);
  blade.position.set(-1.62, 0, 0);
  oar.add(blade);

  return oar;
}

/**
 * Builds the handcrafted wooden clinker rowboat, curved bow ship lantern, animated wake,
 * and anatomically proportioned seated traveler rowing through the nocturnal valley.
 */
export function createRowboatWithTraveler(
  maxAnisotropy = 4
): RowboatController {
  const root = new THREE.Group();
  const boatPivot = new THREE.Group();
  root.add(boatPivot);

  const woodMaps = createWoodPlankTextures(maxAnisotropy);
  const woolMaps = createWoolFabricTextures(maxAnisotropy);
  const lanternGlowTex = createLanternGlowTexture();

  const disposables: { dispose: () => void }[] = [
    woodMaps.map,
    woodMaps.bumpMap,
    woolMaps.map,
    woolMaps.bumpMap,
    lanternGlowTex,
  ];

  // Shared calibrated PBR materials (low envMapIntensity keeps midnight realism authentic)
  const hullWoodMat = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    bumpMap: woodMaps.bumpMap,
    bumpScale: 0.032,
    color: 0xb88b68,
    roughness: 0.72,
    metalness: 0.04,
    envMapIntensity: 0.34,
  });
  const innerWoodMat = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    bumpMap: woodMaps.bumpMap,
    bumpScale: 0.028,
    color: 0x7b583e,
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });
  const trimWoodMat = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    color: 0x5c3c27,
    roughness: 0.65,
    metalness: 0.05,
    envMapIntensity: 0.35,
  });
  const oarWoodMat = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    color: 0xc29872,
    roughness: 0.68,
    metalness: 0.03,
    envMapIntensity: 0.34,
  });
  const wroughtIronMat = new THREE.MeshStandardMaterial({
    color: 0x1c2026,
    roughness: 0.56,
    metalness: 0.72,
    envMapIntensity: 0.42,
  });
  const warmBrassMat = new THREE.MeshStandardMaterial({
    color: 0xb88c44,
    roughness: 0.34,
    metalness: 0.86,
    envMapIntensity: 0.65,
  });
  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffe4aa,
    emissive: new THREE.Color(0xffa63d),
    emissiveIntensity: 2.3,
    roughness: 0.18,
    metalness: 0.0,
    transparent: true,
    opacity: 0.94,
  });

  // Traveler PBR materials
  const cloakMat = new THREE.MeshStandardMaterial({
    map: woolMaps.map,
    bumpMap: woolMaps.bumpMap,
    bumpScale: 0.018,
    color: 0x7e94b4,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.3,
  });
  const shawlMat = new THREE.MeshStandardMaterial({
    map: woolMaps.map,
    bumpMap: woolMaps.bumpMap,
    bumpScale: 0.02,
    color: 0x8f5b4a, // Subtle warm weathered russet-umber shawl contrasting cleanly against dark water & night sky!
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.32,
  });
  const trousersMat = new THREE.MeshStandardMaterial({
    color: 0x262c36,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.22,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x3b2619,
    roughness: 0.62,
    metalness: 0.08,
    envMapIntensity: 0.32,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd4a486,
    roughness: 0.64,
    metalness: 0.0,
    envMapIntensity: 0.3,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x1b1614,
    roughness: 0.72,
    metalness: 0.06,
    envMapIntensity: 0.34,
  });

  disposables.push(
    hullWoodMat,
    innerWoodMat,
    trimWoodMat,
    oarWoodMat,
    wroughtIronMat,
    warmBrassMat,
    lanternGlassMat,
    cloakMat,
    shawlMat,
    trousersMat,
    leatherMat,
    skinMat,
    hairMat
  );

  // =========================================================================
  // 1. HANDCRAFTED CLINKER WOODEN ROWBOAT (wrapped in boatHullGroup for smooth sled morph)
  // =========================================================================
  const boatHullGroup = new THREE.Group();
  boatPivot.add(boatHullGroup);

  const outerHullGeo = createLoftedHullGeometry(0, false);
  const outerHull = new THREE.Mesh(outerHullGeo, hullWoodMat);
  boatHullGroup.add(outerHull);

  const innerHullGeo = createLoftedHullGeometry(0.048, true);
  const innerHull = new THREE.Mesh(innerHullGeo, innerWoodMat);
  boatHullGroup.add(innerHull);

  // Curved keel & stem posts along center spine (u: 0 -> 1)
  const keelPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const p = sampleHullPoint(u, 0, -0.02);
    keelPts.push(p);
  }
  const keelGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(keelPts),
    24,
    0.042,
    8,
    false
  );
  boatHullGroup.add(new THREE.Mesh(keelGeo, trimWoodMat));

  // Port & Starboard curved walnut gunwale rails
  for (const side of [-1, 1]) {
    const railPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) {
      railPts.push(sampleHullPoint(i / 20, side, 0.015));
    }
    const railGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(railPts),
      28,
      0.036,
      8,
      false
    );
    boatHullGroup.add(new THREE.Mesh(railGeo, trimWoodMat));
  }

  // 6 bent interior wooden hull ribs
  for (const uRib of [0.22, 0.34, 0.46, 0.58, 0.7, 0.8]) {
    const ribPts: THREE.Vector3[] = [];
    for (let iv = 0; iv <= 12; iv++) {
      const v = (iv / 12) * 1.9 - 0.95;
      ribPts.push(sampleHullPoint(uRib, v, 0.056));
    }
    const ribGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(ribPts),
      16,
      0.018,
      6,
      false
    );
    boatHullGroup.add(new THREE.Mesh(ribGeo, trimWoodMat));
  }

  // Slatted timber floorboards (duckboards) inside bilge
  for (let i = -2; i <= 2; i++) {
    const len = 2.38 - Math.abs(i) * 0.28;
    const boardGeo = new THREE.BoxGeometry(0.095, 0.026, len);
    const board = new THREE.Mesh(boardGeo, innerWoodMat);
    board.position.set(i * 0.115, 0.04, 0.04);
    boatHullGroup.add(board);
  }

  // 3 Thwart benches (bow seat, center rowing bench, stern seat)
  const benchSpecs = [
    { z: -1.06, width: 0.98, depth: 0.28, y: 0.36 },
    { z: 0.14, width: 1.32, depth: 0.32, y: 0.35 },
    { z: 1.12, width: 0.96, depth: 0.28, y: 0.37 },
  ];
  for (const b of benchSpecs) {
    const benchGeo = new THREE.BoxGeometry(b.width, 0.042, b.depth);
    const bench = new THREE.Mesh(benchGeo, hullWoodMat);
    bench.position.set(0, b.y, b.z);
    boatHullGroup.add(bench);
  }

  // Small triangular bow & stern deck caps
  for (const dir of [-1, 1]) {
    const capGeo = new THREE.ConeGeometry(0.32, 0.56, 3);
    capGeo.rotateX(dir < 0 ? -Math.PI / 2 : Math.PI / 2);
    capGeo.scale(1.0, 0.16, 1.0);
    const cap = new THREE.Mesh(capGeo, trimWoodMat);
    cap.position.set(0, 0.54, dir * 1.66);
    boatHullGroup.add(cap);
  }

  // Coiled hemp mooring rope resting neatly on the bow thwart seat
  const ropeMat = new THREE.MeshStandardMaterial({
    color: 0x9c8260,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  disposables.push(ropeMat);
  for (let r = 0; r < 3; r++) {
    const coil = new THREE.Mesh(
      new THREE.TorusGeometry(0.11 + r * 0.032, 0.017, 7, 16),
      ropeMat
    );
    coil.rotation.x = Math.PI / 2;
    coil.position.set(-0.22, 0.39 + r * 0.008, -1.04);
    boatHullGroup.add(coil);
  }

  // Weathered leather traveler's satchel resting beside the rower on the bench
  const satchel = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.18, 0.14),
    leatherMat
  );
  satchel.position.set(0.42, 0.45, 0.16);
  satchel.rotation.y = -0.22;
  boatHullGroup.add(satchel);
  const satchelBuckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.05, 0.02),
    warmBrassMat
  );
  satchelBuckle.position.set(0.42, 0.45, 0.235);
  boatHullGroup.add(satchelBuckle);

  // Twin brass oarlocks mounted on gunwales
  const oarlockZ = -0.18;
  const oarlockX = 0.69;
  const oarlockY = 0.49;
  for (const side of [-1, 1]) {
    const lockGroup = new THREE.Group();
    lockGroup.position.set(side * oarlockX, oarlockY, oarlockZ);
    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.09, 8),
      warmBrassMat
    );
    lockGroup.add(pin);
    const horn = new THREE.Mesh(
      new THREE.TorusGeometry(0.036, 0.011, 8, 14, Math.PI * 1.15),
      warmBrassMat
    );
    horn.rotation.z = Math.PI * 0.92;
    horn.position.y = 0.055;
    lockGroup.add(horn);
    boatHullGroup.add(lockGroup);
  }

  // =========================================================================
  // 1B. HANDCRAFTED NORDIC WOODEN SLEIGH + 2 HARNESSED ANIMATED REINDEER
  // =========================================================================
  const sledGroup = new THREE.Group();
  sledGroup.visible = false;
  boatPivot.add(sledGroup);

  const texLoader = new THREE.TextureLoader();
  const reindeerFurTex = texLoader.load('/src/assets/images/real_reindeer_fur.webp');
  reindeerFurTex.colorSpace = THREE.SRGBColorSpace;
  reindeerFurTex.wrapS = THREE.RepeatWrapping;
  reindeerFurTex.wrapT = THREE.RepeatWrapping;
  reindeerFurTex.repeat.set(2.0, 2.0);
  reindeerFurTex.anisotropy = maxAnisotropy;

  const forgedSteelMat = new THREE.MeshStandardMaterial({
    color: 0xd0dce8,
    roughness: 0.22,
    metalness: 0.9,
    envMapIntensity: 0.95,
  });
  const sleighLacquerMat = new THREE.MeshPhysicalMaterial({
    map: woodMaps.map,
    bumpMap: woodMaps.bumpMap,
    bumpScale: 0.022,
    color: 0x76241e, // Classic deep varnished crimson-mahogany Nordic sleigh coach wood
    roughness: 0.42,
    metalness: 0.06,
    clearcoat: 0.55,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.52,
  });
  const sleighWalnutMat = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    bumpMap: woodMaps.bumpMap,
    bumpScale: 0.028,
    color: 0x52311f,
    roughness: 0.58,
    metalness: 0.05,
    envMapIntensity: 0.38,
  });
  const sledVelvetMat = new THREE.MeshStandardMaterial({
    map: woolMaps.map,
    color: 0x6b1d20,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });
  const furPeltMat = new THREE.MeshStandardMaterial({
    map: reindeerFurTex,
    bumpMap: reindeerFurTex,
    bumpScale: 0.028,
    color: 0xcab9a4,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.26,
  });
  const reindeerCoatMat = new THREE.MeshStandardMaterial({
    map: reindeerFurTex,
    bumpMap: reindeerFurTex,
    bumpScale: 0.032,
    color: 0x9e8068,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.28,
  });
  const reindeerManeMat = new THREE.MeshStandardMaterial({
    map: reindeerFurTex,
    bumpMap: reindeerFurTex,
    bumpScale: 0.034,
    color: 0xd9cfc1, // Iconic pale frosted winter caribou neck ruff & chest mane
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.3,
  });
  const reindeerMuzzleMat = new THREE.MeshStandardMaterial({
    color: 0x3b2e28,
    roughness: 0.72,
    metalness: 0.04,
    envMapIntensity: 0.24,
  });
  const antlerMat = new THREE.MeshStandardMaterial({
    color: 0xc4b59a,
    roughness: 0.64,
    metalness: 0.04,
    envMapIntensity: 0.34,
  });
  const hoofMat = new THREE.MeshStandardMaterial({
    color: 0x1a1716,
    roughness: 0.42,
    metalness: 0.14,
    envMapIntensity: 0.4,
  });
  const harnessRedMat = new THREE.MeshStandardMaterial({
    color: 0x5c1816,
    roughness: 0.56,
    metalness: 0.08,
    envMapIntensity: 0.34,
  });
  const eyeGlossMat = new THREE.MeshStandardMaterial({
    color: 0x100e0e,
    roughness: 0.12,
    metalness: 0.1,
    envMapIntensity: 0.95,
  });
  const coachLampGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffe8b6,
    emissive: new THREE.Color(0xffaa44),
    emissiveIntensity: 2.2,
    roughness: 0.16,
    metalness: 0.0,
  });

  disposables.push(
    reindeerFurTex,
    forgedSteelMat,
    sleighLacquerMat,
    sleighWalnutMat,
    sledVelvetMat,
    furPeltMat,
    reindeerCoatMat,
    reindeerManeMat,
    reindeerMuzzleMat,
    antlerMat,
    hoofMat,
    harnessRedMat,
    eyeGlossMat,
    coachLampGlassMat
  );

  // --- 1B-i. CLASSIC CURVED FORGED-STEEL RUNNERS & SCROLLED IRON STANCHIONS ---
  for (const side of [-1, 1]) {
    const rx = side * 0.54;
    const runnerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(rx, 0.07, 1.66),
      new THREE.Vector3(rx, 0.02, 0.92),
      new THREE.Vector3(rx, 0.02, -0.78),
      new THREE.Vector3(rx, 0.08, -1.42),
      new THREE.Vector3(rx, 0.30, -1.86),
      new THREE.Vector3(rx, 0.62, -2.06),
      new THREE.Vector3(rx, 0.74, -1.86),
      new THREE.Vector3(rx, 0.64, -1.72),
    ]);
    const steelRunner = new THREE.Mesh(
      new THREE.TubeGeometry(runnerCurve, 40, 0.032, 8, false),
      forgedSteelMat
    );
    steelRunner.scale.set(1.22, 0.66, 1.0);
    sledGroup.add(steelRunner);

    // Laminated dark walnut runner cheek resting atop the steel blade
    const cheekCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(rx, 0.10, 1.56),
      new THREE.Vector3(rx, 0.065, 0.80),
      new THREE.Vector3(rx, 0.065, -0.78),
      new THREE.Vector3(rx, 0.14, -1.40),
      new THREE.Vector3(rx, 0.35, -1.80),
      new THREE.Vector3(rx, 0.62, -1.99),
    ]);
    sledGroup.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(cheekCurve, 30, 0.026, 7, false),
        sleighWalnutMat
      )
    );

    // 3 gracefully scrolled wrought-iron S-curve support stanchions lifting the coach body
    for (const sz of [-1.06, -0.02, 0.98]) {
      const sCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(rx, 0.08, sz),
        new THREE.Vector3(rx * 0.96, 0.17, sz - 0.07),
        new THREE.Vector3(rx * 0.92, 0.25, sz + 0.05),
        new THREE.Vector3(rx * 0.95, 0.34, sz),
      ]);
      sledGroup.add(
        new THREE.Mesh(
          new THREE.TubeGeometry(sCurve, 12, 0.022, 7, false),
          wroughtIronMat
        )
      );
      const collarRing = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 0.036, 0.075),
        warmBrassMat
      );
      collarRing.position.set(rx * 0.96, 0.09, sz);
      sledGroup.add(collarRing);
    }

    // Sweeping sculpted Nordic sleigh coach side wall (ExtrudeGeometry silhouette)
    // Shape X maps to local -Z (front = +1.52, rear = -1.16) after rotateY(PI/2)!
    const wallShape = new THREE.Shape();
    wallShape.moveTo(-1.14, 0.33); // rear bottom
    wallShape.lineTo(1.36, 0.33); // front bottom
    wallShape.bezierCurveTo(1.58, 0.36, 1.66, 0.62, 1.54, 0.92); // curved front dashboard prow
    wallShape.bezierCurveTo(1.34, 0.96, 1.06, 0.72, 0.74, 0.64); // dash dip
    wallShape.bezierCurveTo(0.28, 0.56, -0.26, 0.56, -0.62, 0.74); // low waist cutout for stepping in
    wallShape.bezierCurveTo(-0.92, 0.90, -1.14, 1.04, -1.24, 0.98); // high graceful curled rear crest
    wallShape.bezierCurveTo(-1.26, 0.72, -1.20, 0.48, -1.14, 0.33);
    wallShape.closePath();

    const wallGeo = new THREE.ExtrudeGeometry(wallShape, {
      depth: 0.044,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    wallGeo.rotateY(Math.PI / 2); // Maps shape +X -> -Z (forward), shape +Y -> +Y
    const sideWall = new THREE.Mesh(wallGeo, sleighLacquerMat);
    sideWall.position.set(side * 0.52 - 0.022, 0, 0);
    sledGroup.add(sideWall);

    // Gleaming curved solid-brass trim molding tracing the entire swooping upper sleigh rim!
    const trimCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.55, 0.98, 1.24),
      new THREE.Vector3(side * 0.55, 0.90, 0.94),
      new THREE.Vector3(side * 0.54, 0.72, 0.56),
      new THREE.Vector3(side * 0.53, 0.59, 0.06),
      new THREE.Vector3(side * 0.54, 0.64, -0.72),
      new THREE.Vector3(side * 0.55, 0.84, -1.22),
      new THREE.Vector3(side * 0.55, 0.92, -1.54),
    ]);
    sledGroup.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(trimCurve, 32, 0.022, 8, false),
        warmBrassMat
      )
    );

    // Lower golden brass coach filigree rail along outer side panel
    const lowerTrimCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.56, 0.44, 1.08),
      new THREE.Vector3(side * 0.56, 0.42, 0.0),
      new THREE.Vector3(side * 0.56, 0.44, -1.28),
    ]);
    sledGroup.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(lowerTrimCurve, 16, 0.014, 6, false),
        warmBrassMat
      )
    );

    // Turned brass scroll finial at each upturned swan-neck runner tip
    const finial = new THREE.Mesh(
      new THREE.SphereGeometry(0.048, 10, 8),
      warmBrassMat
    );
    finial.position.set(rx, 0.64, -1.72);
    sledGroup.add(finial);

    // Twin warm brass coach side lamps flanking the sculpted sleigh dashboard
    const lampGroup = new THREE.Group();
    lampGroup.position.set(side * 0.61, 0.89, -1.26);
    const lampBracket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, 0.12, 6),
      wroughtIronMat
    );
    lampBracket.rotation.z = side * 0.85;
    lampBracket.position.set(-side * 0.04, -0.05, 0);
    lampGroup.add(lampBracket);
    const lampGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.036, 0.11, 6),
      coachLampGlassMat
    );
    lampGroup.add(lampGlass);
    const lampCap = new THREE.Mesh(
      new THREE.ConeGeometry(0.058, 0.055, 6),
      warmBrassMat
    );
    lampCap.position.y = 0.075;
    lampGroup.add(lampCap);
    const lampBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.036, 0.03, 6),
      warmBrassMat
    );
    lampBase.position.y = -0.068;
    lampGroup.add(lampBase);
    sledGroup.add(lampGroup);
  }

  // --- 1B-ii. SLEIGH FLOORBOARD, CURVED FRONT DASHBOARD, HIGH BACKREST & FUR BLANKET ---
  // Under-deck wooden crossbeams + solid timber cabin floor
  for (const sz of [-1.06, -0.02, 0.98]) {
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.055, 0.09),
      sleighWalnutMat
    );
    beam.position.set(0, 0.31, sz);
    sledGroup.add(beam);
  }
  const sledFloor = new THREE.Mesh(
    new THREE.BoxGeometry(1.04, 0.042, 2.52),
    sleighWalnutMat
  );
  sledFloor.position.set(0, 0.34, -0.08);
  sledGroup.add(sledFloor);

  // Gracefully curved front mahogany snow-shield dashboard cowling
  const dashGeo = new THREE.CylinderGeometry(
    0.55,
    0.55,
    0.64,
    18,
    1,
    true,
    Math.PI * 0.72,
    Math.PI * 0.56
  );
  dashGeo.rotateZ(Math.PI / 2);
  const frontDash = new THREE.Mesh(dashGeo, sleighLacquerMat);
  frontDash.material.side = THREE.DoubleSide;
  frontDash.position.set(0, 0.62, -1.04);
  frontDash.scale.set(1.62, 0.92, 0.96);
  sledGroup.add(frontDash);

  // Brass upper dashboard rim bar
  const dashRimCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.55, 0.92, -1.54),
    new THREE.Vector3(-0.30, 0.97, -1.58),
    new THREE.Vector3(0, 0.99, -1.60),
    new THREE.Vector3(0.30, 0.97, -1.58),
    new THREE.Vector3(0.55, 0.92, -1.54),
  ]);
  sledGroup.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(dashRimCurve, 18, 0.024, 8, false),
      warmBrassMat
    )
  );

  // High curved mahogany rear coach backrest panel + brass crest rail
  const rearPanel = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.62, 0.055),
    sleighLacquerMat
  );
  rearPanel.position.set(0, 0.68, 1.06);
  rearPanel.rotation.x = 0.24;
  sledGroup.add(rearPanel);

  const rearCrestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.55, 0.98, 1.24),
    new THREE.Vector3(-0.26, 1.04, 1.20),
    new THREE.Vector3(0, 1.06, 1.18),
    new THREE.Vector3(0.26, 1.04, 1.20),
    new THREE.Vector3(0.55, 0.98, 1.24),
  ]);
  sledGroup.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(rearCrestCurve, 18, 0.026, 8, false),
      warmBrassMat
    )
  );

  // Plush crimson velvet bench cushion + draped realistic reindeer-fur pelt throw blanket!
  const seatBenchBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.02, 0.22, 0.56),
    sleighWalnutMat
  );
  seatBenchBase.position.set(0, 0.44, 0.24);
  sledGroup.add(seatBenchBase);

  const seatCushion = new THREE.Mesh(
    new THREE.BoxGeometry(0.96, 0.085, 0.52),
    sledVelvetMat
  );
  seatCushion.position.set(0, 0.56, 0.22);
  sledGroup.add(seatCushion);

  const furThrowSeat = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.045, 0.54),
    furPeltMat
  );
  furThrowSeat.position.set(0, 0.59, 0.24);
  sledGroup.add(furThrowSeat);

  const furThrowBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 0.46, 0.055),
    furPeltMat
  );
  furThrowBack.position.set(0, 0.76, 0.96);
  furThrowBack.rotation.x = 0.24;
  sledGroup.add(furThrowBack);

  // Rolled winter wool travel blanket & strapped leather expedition chest on rear boot deck
  const rearTrunk = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.26, 0.34),
    leatherMat
  );
  rearTrunk.position.set(0, 0.49, 1.38);
  sledGroup.add(rearTrunk);
  for (const bx of [-0.20, 0.20]) {
    const brassBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.275, 0.355),
      warmBrassMat
    );
    brassBand.position.set(bx, 0.49, 1.38);
    sledGroup.add(brassBand);
  }
  const rolledBlanket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.72, 12),
    shawlMat
  );
  rolledBlanket.rotation.z = Math.PI / 2;
  rolledBlanket.position.set(0, 0.68, 1.34);
  sledGroup.add(rolledBlanket);

  // Front wooden evener / singletree pulling yoke bar + wrought iron clevis rings
  const evenerBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.036, 2.28, 10),
    sleighWalnutMat
  );
  evenerBar.rotation.z = Math.PI / 2;
  evenerBar.position.set(0, 0.50, -2.14);
  sledGroup.add(evenerBar);

  for (const side of [-1, 1]) {
    const shaftBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.024, 0.42, 8),
      wroughtIronMat
    );
    shaftBar.rotation.x = Math.PI / 2;
    shaftBar.position.set(side * 0.54, 0.50, -1.94);
    sledGroup.add(shaftBar);

    // Brass singletree hook rings for each reindeer's outer & inner pulling traces
    for (const dx of [-0.26, 0.26]) {
      const hookRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.036, 0.009, 6, 12),
        warmBrassMat
      );
      hookRing.position.set(side * 0.84 + dx, 0.50, -2.18);
      sledGroup.add(hookRing);
    }
  }

  // Front bow lantern mount on the sleigh prow
  const sledPostMount = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.10, 0.24),
    wroughtIronMat
  );
  sledPostMount.position.set(0, 0.50, -1.72);
  sledGroup.add(sledPostMount);

  // Warm coach-lamp fill light illuminating the 2 harnessed reindeer ahead!
  const reindeerLampLight = new THREE.PointLight(0xffbe6a, 0, 14, 1.45);
  reindeerLampLight.position.set(0, 1.15, -2.65);
  sledGroup.add(reindeerLampLight);

  // --- 1B-iii. TWO ANATOMICALLY SCULPTED, FUR-TEXTURED, ANIMATED ARCTIC REINDEER ---
  interface ReindeerLegRig {
    hipPivot: THREE.Group;
    kneePivot: THREE.Group;
    isFront: boolean;
    side: -1 | 1;
  }
  interface ReindeerRig {
    root: THREE.Group;
    bodyPivot: THREE.Group;
    neckPivot: THREE.Group;
    headPivot: THREE.Group;
    tailMesh: THREE.Mesh;
    legs: ReindeerLegRig[];
    harnessLeftAnchor: THREE.Object3D;
    harnessRightAnchor: THREE.Object3D;
    bridleAnchor: THREE.Object3D;
    traceLeftMesh: THREE.Mesh;
    traceRightMesh: THREE.Mesh;
    sleighTraceLeftAnchor: THREE.Vector3;
    sleighTraceRightAnchor: THREE.Vector3;
    breathMat: THREE.ShaderMaterial;
    side: -1 | 1;
    phaseOffset: number;
  }

  // Helper to loft smooth organic anatomical torso / neck / head geometry along local Z
  const buildOrganicLoft = (
    length: number,
    segsZ: number,
    segsR: number,
    profile: (t: number) => { rx: number; ryTop: number; ryBot: number; yC: number }
  ): THREE.BufferGeometry => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let iz = 0; iz <= segsZ; iz++) {
      const t = iz / segsZ;
      const z = (t - 0.5) * length;
      const p = profile(t);
      for (let ir = 0; ir <= segsR; ir++) {
        const a = (ir / segsR) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        pos.push(ca * p.rx, p.yC + sa * (sa >= 0 ? p.ryTop : p.ryBot), z);
        uv.push(t * 1.4, ir / segsR);
      }
    }
    const stride = segsR + 1;
    for (let iz = 0; iz < segsZ; iz++) {
      for (let ir = 0; ir < segsR; ir++) {
        const a = iz * stride + ir;
        const b = a + 1;
        const c = (iz + 1) * stride + ir;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  // Shared anatomical lofted reindeer torso (facing -Z, ~1.48u long)
  const reindeerTorsoGeo = buildOrganicLoft(1.48, 22, 16, (t) => {
    // t=0 front chest (-Z) -> t=0.28 muscular withers -> t=0.62 taut waist -> t=0.84 rounded rump -> t=1 tail base
    const env = Math.pow(Math.sin(Math.max(0.01, Math.min(0.99, t)) * Math.PI), 0.52);
    const chestBulge = Math.exp(-Math.pow((t - 0.22) * 4.4, 2)) * 0.11;
    const rumpBulge = Math.exp(-Math.pow((t - 0.80) * 5.0, 2)) * 0.08;
    const waistDip = Math.exp(-Math.pow((t - 0.56) * 5.2, 2)) * 0.045;
    const rx = Math.max(0.04, 0.27 * env + chestBulge * 0.45 + rumpBulge * 0.5 - waistDip);
    const ryTop = Math.max(0.04, 0.26 * env + chestBulge * 0.72 + rumpBulge * 0.45);
    const ryBot = Math.max(0.04, 0.29 * env + chestBulge * 0.52 - waistDip * 1.3);
    const yC = Math.sin(t * Math.PI) * 0.04;
    return { rx, ryTop, ryBot, yC };
  });

  // Shared arched winter caribou neck rising seamlessly from muscular chest (t=1, +Z) up into head (t=0, -Z)
  const reindeerNeckGeo = buildOrganicLoft(0.76, 16, 14, (t) => {
    // t=0 is head end (-Z), t=1 is chest/withers end (+Z)
    const thickness = 0.58 + Math.pow(t, 0.85) * 0.62;
    const throatMane = Math.sin(t * Math.PI) * 0.055;
    return {
      rx: 0.165 * thickness,
      ryTop: 0.155 * thickness,
      ryBot: 0.215 * thickness + throatMane,
      yC: (1.0 - t) * 0.38,
    };
  });
  reindeerNeckGeo.translate(0, 0.0, -0.22);

  // Sculpted tapered reindeer head (brow -> tapered bridge -> velvety muzzle)
  const reindeerHeadGeo = buildOrganicLoft(0.50, 14, 12, (t) => {
    // t=0 nose tip (-Z) -> t=0.62 brow -> t=1 occiput (+Z)
    const snout = Math.pow(Math.sin(Math.max(0.02, Math.min(0.98, t)) * Math.PI), 0.65);
    const brow = Math.exp(-Math.pow((t - 0.64) * 4.5, 2)) * 0.055;
    return {
      rx: Math.max(0.028, 0.095 * snout + brow * 0.7),
      ryTop: Math.max(0.028, 0.085 * snout + brow),
      ryBot: Math.max(0.025, 0.082 * snout),
      yC: (t - 0.5) * 0.08,
    };
  });

  const buildBranchingAntler = (side: -1 | 1): THREE.Group => {
    const ag = new THREE.Group();
    const s = side;
    // Main sweeping caribou antler beam (sweeps backward, outward, then forward & upward!)
    const mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.045, 0.0, 0.0),
      new THREE.Vector3(s * 0.12, 0.18, 0.11),
      new THREE.Vector3(s * 0.24, 0.38, 0.18),
      new THREE.Vector3(s * 0.32, 0.58, 0.08),
      new THREE.Vector3(s * 0.28, 0.74, -0.09),
    ]);
    ag.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(mainCurve, 18, 0.017, 6, false),
        antlerMat
      )
    );
    // Iconic forward-sweeping reindeer brow tine (over forehead)
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.08, 0.10, 0.06),
      new THREE.Vector3(s * 0.09, 0.16, -0.08),
      new THREE.Vector3(s * 0.05, 0.19, -0.22),
    ]);
    ag.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(browCurve, 10, 0.011, 5, false),
        antlerMat
      )
    );
    // Mid forward bez-tine
    const midCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.19, 0.30, 0.16),
      new THREE.Vector3(s * 0.22, 0.42, -0.02),
      new THREE.Vector3(s * 0.18, 0.51, -0.15),
    ]);
    ag.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(midCurve, 10, 0.011, 5, false),
        antlerMat
      )
    );
    // Upper palmated crown forks (2 tines)
    const crownA = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.30, 0.52, 0.11),
      new THREE.Vector3(s * 0.38, 0.68, 0.14),
      new THREE.Vector3(s * 0.41, 0.78, 0.07),
    ]);
    ag.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(crownA, 8, 0.009, 5, false),
        antlerMat
      )
    );
    const crownB = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.31, 0.62, 0.02),
      new THREE.Vector3(s * 0.36, 0.75, -0.06),
    ]);
    ag.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(crownB, 6, 0.008, 5, false),
        antlerMat
      )
    );
    return ag;
  };

  const buildReindeer = (side: -1 | 1, phaseOffset: number): ReindeerRig => {
    const rRoot = new THREE.Group();
    rRoot.position.set(side * 0.92, 0, -3.85);
    rRoot.scale.setScalar(1.26);
    sledGroup.add(rRoot);

    // Body pivot at shoulder/chest height (~0.98u above snow)
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.98, 0);
    rRoot.add(bodyPivot);

    // Sculpted fur torso
    const torso = new THREE.Mesh(reindeerTorsoGeo, reindeerCoatMat);
    bodyPivot.add(torso);

    // Frosted pale winter caribou rump patch & fluffy short lifted tail
    const rumpPatch = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 12, 10),
      reindeerManeMat
    );
    rumpPatch.scale.set(0.92, 0.88, 0.65);
    rumpPatch.position.set(0, 0.02, 0.68);
    bodyPivot.add(rumpPatch);

    const tailMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.22, 8),
      reindeerManeMat
    );
    tailMesh.rotation.x = Math.PI * 0.68;
    tailMesh.position.set(0, 0.09, 0.78);
    bodyPivot.add(tailMesh);

    // Softly feathered radial snow contact shadow grounded directly beneath the galloping reindeer
    const deerShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 1.9),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vUv;
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r2 = dot(p, p);
            if (r2 > 1.0) discard;
            float a = exp(-r2 * 4.2) * (1.0 - r2) * 0.13;
            gl_FragColor = vec4(0.05, 0.10, 0.19, a);
          }
        `,
      })
    );
    deerShadow.rotation.x = -Math.PI / 2;
    deerShadow.position.set(0, 0.025, 0.0);
    rRoot.add(deerShadow);

    // Arched winter neck + thick pale frosted caribou throat mane ruff
    const neckPivot = new THREE.Group();
    neckPivot.position.set(0, 0.10, -0.50);
    bodyPivot.add(neckPivot);

    const neckMesh = new THREE.Mesh(reindeerNeckGeo, reindeerManeMat);
    neckPivot.add(neckMesh);

    const chestRuff = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 10),
      reindeerManeMat
    );
    chestRuff.scale.set(0.90, 1.12, 1.08);
    chestRuff.position.set(0, -0.02, -0.04);
    neckPivot.add(chestRuff);

    // Sculpted reindeer head, dark velvety muzzle, eyes, pointed ears & branching antlers
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.38, -0.52);
    neckPivot.add(headPivot);

    const headMesh = new THREE.Mesh(reindeerHeadGeo, reindeerCoatMat);
    headMesh.position.set(0, -0.02, -0.18);
    headMesh.rotation.x = 0.22;
    headPivot.add(headMesh);

    const muzzle = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 10, 8),
      reindeerMuzzleMat
    );
    muzzle.scale.set(0.95, 0.82, 1.15);
    muzzle.position.set(0, -0.08, -0.40);
    headPivot.add(muzzle);

    // Rhythmic warm frost-breath vapor plumes puffing from both nostrils in the sub-zero alpine air!
    const breathMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPulse: { value: 0.5 },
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
        uniform float uPulse;
        varying vec2 vUv;
        void main() {
          // vUv.y = 0 at nostril -> 1 at expanding vapor tip
          float along = vUv.y;
          float radial = abs(vUv.x - 0.5) * 2.0;
          float coneWidth = mix(0.22, 0.98, pow(along, 0.65));
          if (radial > coneWidth) discard;
          float rNorm = radial / max(0.001, coneWidth);
          float billow = 0.65 + 0.35 * sin(along * 11.0 - uTime * 6.5 + rNorm * 3.2);
          float env = smoothstep(0.0, 0.22, along) * (1.0 - smoothstep(0.38, 1.0, along));
          float radialFade = exp(-rNorm * rNorm * 2.8) * (1.0 - rNorm * rNorm);
          float alpha = env * radialFade * billow * (0.14 + 0.34 * uPulse);
          if (alpha < 0.004) discard;
          // Warm lantern-lit golden-ivory frost mist near nostrils cooling into moonlit ice-blue vapor
          vec3 col = mix(vec3(0.96, 0.86, 0.72), vec3(0.74, 0.88, 1.0), along);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const breathGeo = new THREE.PlaneGeometry(0.28, 0.52);
    breathGeo.translate(0, 0.26, 0);
    for (const ns of [-1, 1] as const) {
      const plumeH = new THREE.Mesh(breathGeo, breathMat);
      plumeH.position.set(ns * 0.036, -0.095, -0.44);
      plumeH.rotation.x = -Math.PI * 0.44;
      plumeH.rotation.z = -ns * 0.26;
      headPivot.add(plumeH);

      const plumeV = new THREE.Mesh(breathGeo, breathMat);
      plumeV.position.set(ns * 0.036, -0.095, -0.44);
      plumeV.rotation.x = -Math.PI * 0.44;
      plumeV.rotation.y = Math.PI * 0.5;
      plumeV.rotation.z = -ns * 0.26;
      headPivot.add(plumeV);
    }

    for (const es of [-1, 1] as const) {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 8, 6),
        eyeGlossMat
      );
      eye.position.set(es * 0.085, 0.025, -0.14);
      headPivot.add(eye);

      // Alert pointed reindeer ears
      const ear = new THREE.Mesh(
        new THREE.ConeGeometry(0.036, 0.17, 7),
        reindeerCoatMat
      );
      ear.scale.set(0.65, 1.0, 0.85);
      ear.position.set(es * 0.11, 0.12, 0.04);
      ear.rotation.z = -es * 0.72;
      ear.rotation.x = -0.18;
      headPivot.add(ear);

      // Majestic multi-tine branching antlers!
      const antler = buildBranchingAntler(es);
      antler.position.set(es * 0.03, 0.11, -0.02);
      headPivot.add(antler);
    }

    // Leather headstall bridle + brass bit rings & rein anchor point
    const bridleNoseband = new THREE.Mesh(
      new THREE.TorusGeometry(0.072, 0.011, 6, 14),
      harnessRedMat
    );
    bridleNoseband.position.set(0, -0.055, -0.32);
    headPivot.add(bridleNoseband);

    const bridleAnchor = new THREE.Object3D();
    bridleAnchor.position.set(-side * 0.08, -0.055, -0.29);
    headPivot.add(bridleAnchor);

    // Crimson leather chest collar + saddle girth + gleaming golden brass sleigh jingle bells!
    const chestCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.245, 0.028, 8, 18),
      harnessRedMat
    );
    chestCollar.scale.set(0.92, 1.16, 1.0);
    chestCollar.rotation.x = 0.42;
    chestCollar.position.set(0, 0.04, -0.54);
    bodyPivot.add(chestCollar);

    const saddleGirth = new THREE.Mesh(
      new THREE.TorusGeometry(0.285, 0.026, 8, 20),
      harnessRedMat
    );
    saddleGirth.scale.set(0.96, 1.08, 1.0);
    saddleGirth.position.set(0, 0.01, -0.14);
    bodyPivot.add(saddleGirth);

    // 7 gleaming solid-brass jingle bells ringing around each reindeer's leather collar!
    for (let b = 0; b < 7; b++) {
      const ba = -Math.PI * 0.72 + (b / 6) * Math.PI * 1.44;
      const bell = new THREE.Mesh(
        new THREE.SphereGeometry(0.026, 8, 6),
        warmBrassMat
      );
      bell.position.set(
        Math.sin(ba) * 0.245,
        0.04 + Math.cos(ba) * 0.285,
        -0.54 + Math.cos(ba) * 0.11
      );
      bodyPivot.add(bell);
    }

    // Trace harness ring anchors on left & right shoulders
    const harnessLeftAnchor = new THREE.Object3D();
    harnessLeftAnchor.position.set(-0.26, -0.02, -0.36);
    bodyPivot.add(harnessLeftAnchor);

    const harnessRightAnchor = new THREE.Object3D();
    harnessRightAnchor.position.set(0.26, -0.02, -0.36);
    bodyPivot.add(harnessRightAnchor);

    // 4 Articulated Legs (upper muscular thigh/shoulder + knee/hock joint + slender shin + cloven hoof)
    const legs: ReindeerLegRig[] = [];
    const legSpecs: Array<{ isFront: boolean; ls: -1 | 1; x: number; y: number; z: number }> = [
      { isFront: true, ls: -1, x: -0.17, y: -0.10, z: -0.46 },
      { isFront: true, ls: 1, x: 0.17, y: -0.10, z: -0.46 },
      { isFront: false, ls: -1, x: -0.18, y: -0.08, z: 0.50 },
      { isFront: false, ls: 1, x: 0.18, y: -0.08, z: 0.50 },
    ];
    for (const sp of legSpecs) {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(sp.x, sp.y, sp.z);
      bodyPivot.add(hipPivot);

      const upperLen = sp.isFront ? 0.42 : 0.45;
      const upperLeg = new THREE.Mesh(
        new THREE.CapsuleGeometry(sp.isFront ? 0.068 : 0.082, upperLen - 0.10, 6, 10),
        reindeerCoatMat
      );
      upperLeg.position.set(0, -upperLen * 0.5, 0);
      hipPivot.add(upperLeg);

      const kneePivot = new THREE.Group();
      kneePivot.position.set(0, -upperLen, 0);
      hipPivot.add(kneePivot);

      const lowerLen = 0.44;
      const lowerShin = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.042, lowerLen - 0.08, 5, 8),
        reindeerCoatMat
      );
      lowerShin.position.set(0, -lowerLen * 0.5, 0);
      kneePivot.add(lowerShin);

      // Pale winter fur fetlock tuft right above the dark cloven hoof
      const fetlock = new THREE.Mesh(
        new THREE.SphereGeometry(0.048, 8, 6),
        reindeerManeMat
      );
      fetlock.position.set(0, -lowerLen + 0.03, 0);
      kneePivot.add(fetlock);

      const hoof = new THREE.Mesh(
        new THREE.CylinderGeometry(0.038, 0.052, 0.065, 8),
        hoofMat
      );
      hoof.position.set(0, -lowerLen - 0.02, -0.015);
      kneePivot.add(hoof);

      legs.push({ hipPivot, kneePivot, isFront: sp.isFront, side: sp.ls });
    }

    // Dynamic leather pulling trace straps connecting this reindeer's collar back to the sleigh evener bar!
    const traceLeftMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 1.0, 6),
      leatherMat
    );
    const traceRightMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 1.0, 6),
      leatherMat
    );
    sledGroup.add(traceLeftMesh, traceRightMesh);

    return {
      root: rRoot,
      bodyPivot,
      neckPivot,
      headPivot,
      tailMesh,
      legs,
      harnessLeftAnchor,
      harnessRightAnchor,
      bridleAnchor,
      traceLeftMesh,
      traceRightMesh,
      sleighTraceLeftAnchor: new THREE.Vector3(side * 0.84 - 0.26, 0.50, -2.18),
      sleighTraceRightAnchor: new THREE.Vector3(side * 0.84 + 0.26, 0.50, -2.18),
      breathMat,
      side,
      phaseOffset,
    };
  };

  // Left & Right harnessed Arctic Reindeer pulling the Nordic wooden sleigh (natural offset gallop cadence!)
  const reindeerTeam: ReindeerRig[] = [
    buildReindeer(-1, 0.0),
    buildReindeer(1, 1.48),
  ];

  // Dynamic leather steering reins running all the way from the traveler's hands forward to the 2 reindeer bridles!
  const reinMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const rein = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 1.0, 6),
      leatherMat
    );
    sledGroup.add(rein);
    reinMeshes.push(rein);
  }

  // Subtle low-luminance powdery snow wisps behind the twin steel ski runners (zero glare or bloom blowout!)
  const snowSprayGeo = new THREE.PlaneGeometry(2.4, 4.2, 1, 1);
  snowSprayGeo.rotateX(-Math.PI / 2);
  const snowSprayMat = new THREE.ShaderMaterial({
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

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      void main() {
        if (uIntensity < 0.01) discard;
        // Delicate moonlit snow-dust wisps behind the two steel runners only (never bright white beams!)
        float trail = vUv.y;
        float spread = 0.22 + trail * 0.06;
        float dLeft = abs(vUv.x - (0.5 - spread));
        float dRight = abs(vUv.x - (0.5 + spread));
        float runnerPlume = exp(-dLeft * dLeft * 260.0) + exp(-dRight * dRight * 260.0);
        float cloud = noise(vec2(vUv.x * 11.0, vUv.y * 9.5 - uTime * 3.8)) * 0.65
          + noise(vec2(vUv.x * 24.0, vUv.y * 19.0 - uTime * 6.4)) * 0.35;
        float wispMask = smoothstep(0.38, 0.82, cloud);
        float fadeLen = smoothstep(0.18, 0.36, trail) * (1.0 - smoothstep(0.62, 0.96, trail));
        float alpha = clamp(runnerPlume * wispMask * fadeLen * uIntensity * 0.14, 0.0, 0.14);
        if (alpha < 0.008) discard;
        vec3 col = mix(vec3(0.28, 0.38, 0.52), vec3(0.44, 0.56, 0.70), cloud);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const snowSprayMesh = new THREE.Mesh(snowSprayGeo, snowSprayMat);
  snowSprayMesh.position.set(0, 0.04, 1.85);
  snowSprayMesh.renderOrder = 2;
  sledGroup.add(snowSprayMesh);

  // Silky sparkling frost-mist halo enveloping the craft right during the boat <-> sleigh morph!
  const morphMistGeo = new THREE.PlaneGeometry(4.4, 7.2, 1, 1);
  morphMistGeo.rotateX(-Math.PI / 2);
  const morphMistMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uStrength: { value: 0 },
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
      uniform float uStrength;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      void main() {
        if (uStrength < 0.005) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float ring = exp(-pow((r - 0.52) * 3.1, 2.0)) + exp(-r * r * 3.8) * 0.55;
        float swirl = 0.55 + 0.45 * sin(atan(p.y, p.x) * 5.0 + uTime * 3.6 - r * 5.0);
        float spark = smoothstep(0.92, 0.995, hash(floor(vUv * 42.0 + vec2(0.0, floor(uTime * 6.0)))));
        float alpha = clamp((ring * swirl * 0.52 + spark * ring * 0.45) * uStrength, 0.0, 0.85);
        if (alpha < 0.008) discard;
        vec3 col = mix(vec3(0.68, 0.86, 1.0), vec3(0.96, 0.99, 1.0), spark);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const morphMistMesh = new THREE.Mesh(morphMistGeo, morphMistMat);
  morphMistMesh.position.set(0, 0.24, -1.35);
  morphMistMesh.renderOrder = 3;
  boatPivot.add(morphMistMesh);
  disposables.push(
    reindeerTorsoGeo,
    reindeerNeckGeo,
    reindeerHeadGeo,
    snowSprayGeo,
    snowSprayMat,
    morphMistGeo,
    morphMistMat
  );

  // =========================================================================
  // 2. CURVED BOW LANTERN POST + WARM SHIP LANTERN + REAL POINTLIGHT
  // =========================================================================
  const postCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.46, -1.72),
    new THREE.Vector3(0, 0.88, -1.78),
    new THREE.Vector3(0, 1.24, -1.9),
    new THREE.Vector3(0, 1.28, -2.06),
    new THREE.Vector3(0, 1.16, -2.1),
  ]);
  const postMesh = new THREE.Mesh(
    new THREE.TubeGeometry(postCurve, 18, 0.02, 8, false),
    wroughtIronMat
  );
  boatPivot.add(postMesh);

  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(0, 1.02, -2.1);
  boatPivot.add(lanternGroup);

  const lanternTopCap = new THREE.Mesh(
    new THREE.ConeGeometry(0.115, 0.09, 6),
    warmBrassMat
  );
  lanternTopCap.position.y = 0.135;
  lanternGroup.add(lanternTopCap);

  const lanternBaseCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.085, 0.045, 6),
    warmBrassMat
  );
  lanternBaseCap.position.y = -0.11;
  lanternGroup.add(lanternBaseCap);

  const lanternGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.075, 0.21, 6),
    lanternGlassMat
  );
  lanternGroup.add(lanternGlass);

  // Subtle brass protective ribs around glass
  for (let r = 0; r < 4; r++) {
    const a = (r / 4) * Math.PI * 2;
    const rib = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, 0.23, 5),
      wroughtIronMat
    );
    rib.position.set(Math.cos(a) * 0.09, 0.01, Math.sin(a) * 0.09);
    lanternGroup.add(rib);
  }

  // Delicate warm halo sprite around the ship lantern
  const lanternHaloMat = new THREE.SpriteMaterial({
    map: lanternGlowTex,
    color: 0xffc878,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lanternHalo = new THREE.Sprite(lanternHaloMat);
  lanternHalo.scale.set(1.35, 1.35, 1);
  lanternGroup.add(lanternHalo);
  disposables.push(lanternHaloMat);

  // Real warm amber candle-glow PointLight casting authentic golden illumination onto boat, traveler & water ahead!
  const lanternLight = new THREE.PointLight(0xffb452, 10.8, 26, 1.45);
  lanternLight.position.set(0, -0.02, 0.14);
  lanternGroup.add(lanternLight);

  // Warm interior timber & traveler bounce light from the bow lantern glow
  const interiorGlowLight = new THREE.PointLight(0xff9e42, 2.5, 6.5, 1.6);
  interiorGlowLight.position.set(0, 0.72, -0.78);
  boatPivot.add(interiorGlowLight);

  // =========================================================================
  // 3. TWIN ARTICULATED WOODEN OARS (inside boatHullGroup so they retract smoothly for sled!)
  // =========================================================================
  const leftOarPivot = new THREE.Group();
  leftOarPivot.position.set(-oarlockX, oarlockY + 0.055, oarlockZ);
  const leftOar = createCarvedOar(oarWoodMat, trimWoodMat);
  leftOarPivot.add(leftOar);
  boatHullGroup.add(leftOarPivot);

  const rightOarPivot = new THREE.Group();
  rightOarPivot.position.set(oarlockX, oarlockY + 0.055, oarlockZ);
  const rightOar = createCarvedOar(oarWoodMat, trimWoodMat);
  rightOar.scale.x = -1; // Mirror cleanly for starboard side
  rightOarPivot.add(rightOar);
  boatHullGroup.add(rightOarPivot);

  // =========================================================================
  // 4. REALISTIC SEATED HUMAN TRAVELER (FACING FORWARD ALONG -Z)
  // =========================================================================
  const traveler = new THREE.Group();
  traveler.position.set(0, 0.37, 0.16);
  boatPivot.add(traveler);

  // Seated hips & draped wool coat skirt resting naturally over the bench
  const hipsMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.25, 0.24, 14),
    cloakMat
  );
  hipsMesh.scale.set(1.12, 1.0, 0.88);
  hipsMesh.position.set(0, 0.09, 0.02);
  traveler.add(hipsMesh);

  // Draped coat tail cascading softly behind the wooden bench
  const coatTailGeo = new THREE.CylinderGeometry(
    0.2,
    0.27,
    0.34,
    14,
    1,
    true,
    -Math.PI * 0.62,
    Math.PI * 1.24
  );
  const coatTail = new THREE.Mesh(coatTailGeo, cloakMat);
  coatTail.material.side = THREE.DoubleSide;
  coatTail.position.set(0, -0.04, 0.06);
  coatTail.rotation.x = 0.18;
  traveler.add(coatTail);

  // Seated legs & dark leather boots planted firmly on floorboards
  for (const side of [-1, 1]) {
    const xLeg = side * 0.13;
    // Upper thigh extending forward toward bow (-Z)
    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.072, 0.3, 6, 10),
      trousersMat
    );
    thigh.rotation.x = Math.PI / 2 - 0.12;
    thigh.rotation.z = side * -0.06;
    thigh.position.set(xLeg, 0.04, -0.22);
    traveler.add(thigh);

    // Lower leg / shin descending to floorboards
    const shin = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.056, 0.3, 6, 10),
      trousersMat
    );
    shin.rotation.x = 0.14;
    shin.position.set(xLeg * 1.06, -0.15, -0.44);
    traveler.add(shin);

    // Sculpted leather boot resting on floorboards
    const boot = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.052, 0.13, 6, 10),
      leatherMat
    );
    boot.rotation.x = Math.PI / 2;
    boot.scale.set(1.0, 1.0, 0.85);
    boot.position.set(xLeg * 1.08, -0.28, -0.52);
    traveler.add(boot);
  }

  // Articulated upper torso pivot (leans subtly with calm rowing cadence)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.16, 0.0);
  traveler.add(torsoPivot);

  // Sculpted upper torso & wool coat
  const torsoMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.17, 0.48, 16),
    cloakMat
  );
  torsoMesh.scale.set(1.14, 1.0, 0.78);
  torsoMesh.position.set(0, 0.25, 0);
  torsoPivot.add(torsoMesh);

  // Draped russet-umber wool shoulder capelet / mantle (distinct silhouette & warm nocturnal palette)
  const mantleGeo = new THREE.CylinderGeometry(0.14, 0.29, 0.27, 16);
  mantleGeo.scale(1.12, 1.0, 0.82);
  const mantle = new THREE.Mesh(mantleGeo, shawlMat);
  mantle.position.set(0, 0.4, 0.015);
  torsoPivot.add(mantle);

  // Rounded shoulder caps for natural anatomical contour
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 12, 10),
      shawlMat
    );
    shoulder.scale.set(1.05, 0.9, 0.95);
    shoulder.position.set(side * 0.23, 0.45, -0.01);
    torsoPivot.add(shoulder);
  }

  // Folded traveler's hood / warm scarf collar resting naturally around the nape
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.105, 0.044, 10, 16),
    shawlMat
  );
  collar.rotation.x = Math.PI / 2 + 0.18;
  collar.position.set(0, 0.52, 0.025);
  torsoPivot.add(collar);

  // Diagonal leather satchel strap across back/chest
  const strap = new THREE.Mesh(
    new THREE.TorusGeometry(0.26, 0.016, 6, 20),
    leatherMat
  );
  strap.scale.set(0.84, 1.15, 0.72);
  strap.rotation.y = Math.PI / 2;
  strap.rotation.x = 0.55;
  strap.position.set(0.01, 0.26, 0.0);
  torsoPivot.add(strap);

  // Neck, sculpted head & dark wavy hair (tilts gently to admire canyon & waterfalls)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.55, -0.01);
  torsoPivot.add(headPivot);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.068, 0.1, 10),
    skinMat
  );
  neck.position.set(0, 0.04, 0);
  headPivot.add(neck);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.118, 16, 14),
    skinMat
  );
  head.scale.set(0.92, 1.1, 1.0);
  head.position.set(0, 0.16, -0.015);
  headPivot.add(head);

  // Layered dark wavy hair crown & back locks so the human silhouette reads unmistakably from behind
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.128, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.72),
    hairMat
  );
  hairCrown.scale.set(0.95, 1.08, 1.06);
  hairCrown.position.set(0, 0.175, 0.005);
  hairCrown.rotation.x = -0.22;
  headPivot.add(hairCrown);

  const hairBack = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.088, 0.1, 8, 12),
    hairMat
  );
  hairBack.scale.set(1.12, 1.0, 0.72);
  hairBack.position.set(0, 0.1, 0.07);
  hairBack.rotation.x = 0.25;
  headPivot.add(hairBack);

  // Articulated left & right arms (shoulder -> elbow -> forearm -> hand gripping oar handles!)
  interface ArmRig {
    side: number;
    shoulder: THREE.Vector3;
    upperArm: THREE.Mesh;
    forearm: THREE.Mesh;
    hand: THREE.Mesh;
  }
  const arms: ArmRig[] = [];
  for (const side of [-1, 1]) {
    const upperGeo = new THREE.CapsuleGeometry(0.052, 0.24, 6, 10);
    const upperArm = new THREE.Mesh(upperGeo, cloakMat);
    torsoPivot.add(upperArm);

    const foreGeo = new THREE.CapsuleGeometry(0.042, 0.24, 6, 10);
    const forearm = new THREE.Mesh(foreGeo, cloakMat);
    torsoPivot.add(forearm);

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 10, 8),
      skinMat
    );
    torsoPivot.add(hand);

    arms.push({
      side,
      shoulder: new THREE.Vector3(side * 0.23, 0.44, -0.01),
      upperArm,
      forearm,
      hand,
    });
  }

  // =========================================================================
  // 5. ANIMATED V-SHAPED MOONLIT WATER WAKE & OAR-ENTRY SPLASH RIPPLES
  // =========================================================================
  const wakeGeo = new THREE.PlaneGeometry(2.6, 4.6, 1, 1);
  wakeGeo.rotateX(-Math.PI / 2);
  const wakeMat = createWakeShaderMaterial();
  const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
  wakeMesh.position.set(0, -0.01, 4.1);
  wakeMesh.renderOrder = -2;
  boatPivot.add(wakeMesh);

  const oarSplashGeo = new THREE.PlaneGeometry(1.65, 1.65, 1, 1);
  oarSplashGeo.rotateX(-Math.PI / 2);
  const oarSplashMat = createOarSplashMaterial();
  const leftOarSplash = new THREE.Mesh(oarSplashGeo, oarSplashMat);
  leftOarSplash.position.set(-2.02, 0.02, -0.16);
  leftOarSplash.renderOrder = -1;
  const rightOarSplash = new THREE.Mesh(oarSplashGeo, oarSplashMat);
  rightOarSplash.position.set(2.02, 0.02, -0.16);
  rightOarSplash.renderOrder = -1;
  boatPivot.add(leftOarSplash, rightOarSplash);
  disposables.push(wakeGeo, wakeMat, oarSplashGeo, oarSplashMat);

  // Scratch vectors & quaternions for zero-GC arm IK, reindeer gallop & leather traces/reins
  const _upY = new THREE.Vector3(0, 1, 0);
  const _gripLocal = new THREE.Vector3();
  const _gripInTorso = new THREE.Vector3();
  const _sledGripInTorso = new THREE.Vector3();
  const _handInSled = new THREE.Vector3();
  const _anchorInSled = new THREE.Vector3();
  const _deerWorldPos = new THREE.Vector3();
  const _elbowPos = new THREE.Vector3();
  const _segMid = new THREE.Vector3();
  const _segDir = new THREE.Vector3();
  const _quat = new THREE.Quaternion();

  const orientSegment = (
    mesh: THREE.Mesh,
    a: THREE.Vector3,
    b: THREE.Vector3,
    scaleLength = false
  ) => {
    _segMid.addVectors(a, b).multiplyScalar(0.5);
    _segDir.subVectors(b, a);
    const len = _segDir.length();
    if (len > 0.0001) {
      _segDir.divideScalar(len);
      _quat.setFromUnitVectors(_upY, _segDir);
      mesh.position.copy(_segMid);
      mesh.quaternion.copy(_quat);
      if (scaleLength) {
        mesh.scale.set(1, len, 1);
      }
    }
  };

  const update = (pose: BoatPose, elapsed: number, glacierFactor = 0) => {
    root.visible = pose.visibleAlpha > 0.02;
    if (!root.visible) return;

    // Smooth cross-morph factor [0 = wooden rowboat on water, 1 = Nordic wooden sleigh + 2 reindeer on snow]
    const sledBlend = THREE.MathUtils.smoothstep(glacierFactor, 0.14, 0.72);
    const boatWeight = 1 - THREE.MathUtils.smoothstep(sledBlend, 0.0, 0.76);
    const sledWeight = THREE.MathUtils.smoothstep(sledBlend, 0.22, 1.0);
    const morphSparkle = Math.pow(Math.sin(sledBlend * Math.PI), 1.45);

    // Subtle lift when resting on steel ski runners above packed snow
    root.position.set(pose.x, pose.y + sledBlend * 0.06, pose.z);
    // Align sleigh pitch directly with the true alpine snow hill slope so runners never clip into uphill snow!
    const snowSlopePitch = Math.atan2(
      getWaterSurfaceY(pose.z - 1.35) - getWaterSurfaceY(pose.z + 1.35),
      2.7
    );
    const sledCarveRoll = Math.sin(elapsed * 0.95) * 0.028 * sledBlend;
    root.rotation.set(
      THREE.MathUtils.lerp(pose.pitch, snowSlopePitch, sledBlend),
      pose.yaw,
      pose.roll * (1 - sledBlend * 0.5) + sledCarveRoll,
      'YXZ'
    );

    // Raise traveler smoothly onto the plush fur-covered sleigh seat bench during morph
    traveler.position.set(0, 0.37 + sledBlend * 0.20, 0.16 + sledBlend * 0.06);

    // Smooth boat hull dissolve / retraction <-> Nordic wooden sleigh & 2 reindeer emergence
    boatHullGroup.visible = boatWeight > 0.015;
    if (boatHullGroup.visible) {
      boatHullGroup.position.y = -(1 - boatWeight) * 0.24;
      boatHullGroup.scale.set(
        0.72 + 0.28 * boatWeight,
        0.18 + 0.82 * boatWeight,
        0.84 + 0.16 * boatWeight
      );
    }

    sledGroup.visible = sledWeight > 0.015;
    if (sledGroup.visible) {
      sledGroup.position.y = -(1 - sledWeight) * 0.18;
      sledGroup.scale.set(
        0.82 + 0.18 * sledWeight,
        0.28 + 0.72 * sledWeight,
        0.86 + 0.14 * sledWeight
      );
    }

    // Silky crystalline snow-mist burst wrapping the craft smoothly mid-morph
    morphMistMesh.visible = morphSparkle > 0.01;
    morphMistMat.uniforms.uTime.value = elapsed;
    morphMistMat.uniforms.uStrength.value = morphSparkle * pose.visibleAlpha;

    // Warm subtle candle-flame flicker inside the bow lantern & sleigh coach lamps
    const flicker =
      1.0 +
      Math.sin(elapsed * 7.4) * 0.055 +
      Math.cos(elapsed * 13.1) * 0.035;
    lanternLight.intensity = 10.8 * flicker * pose.visibleAlpha;
    interiorGlowLight.intensity = 2.5 * flicker * pose.visibleAlpha;
    reindeerLampLight.intensity = 9.5 * sledWeight * flicker * pose.visibleAlpha;
    lanternGlassMat.emissiveIntensity = 2.45 * flicker;
    coachLampGlassMat.emissiveIntensity = 2.25 * flicker;
    lanternHalo.scale.setScalar(1.42 + (flicker - 1.0) * 0.65);

    // Gentle lantern pendulum swing responding to craft roll & forward momentum
    lanternGroup.rotation.z = -pose.roll * 1.35 + Math.sin(elapsed * 2.3) * 0.04;
    lanternGroup.rotation.x = -pose.pitch * 0.8 + Math.cos(elapsed * 1.9) * 0.03;

    // Realistic asymmetric rowing cadence smoothly yielding to stowed oars during sleigh transition
    const pFactor = pose.plungeFactor;
    const stowFactor = Math.max(pFactor, sledBlend);
    const phase = pose.rowingPhase;
    const warpedPhase = phase - 0.22 * Math.sin(phase);
    const sweep = Math.sin(warpedPhase) * (1 - stowFactor * 0.92);
    const dip = Math.cos(warpedPhase) * (1 - stowFactor * 0.92);
    const featherRoll =
      THREE.MathUtils.smoothstep(-dip, -0.15, 0.45) * 0.72 * (1 - stowFactor);

    const leftYaw = sweep * 0.38 - stowFactor * 0.88;
    const leftRoll = 0.25 - dip * 0.17 - stowFactor * 0.24;
    leftOarPivot.rotation.set(featherRoll, leftYaw, leftRoll);
    rightOarPivot.rotation.set(featherRoll, -leftYaw, -leftRoll);

    // Ground & animate the 2 harnessed Arctic Reindeer directly atop the real alpine snow surface ahead of the sleigh!
    if (sledGroup.visible) {
      root.updateMatrixWorld(true);
      const gallopSpeed = 6.4;
      const leadDist = 3.85;
      const deerWorldZ = pose.z - leadDist;
      const deerCenterX = getPathCenterX(deerWorldZ);
      const deerGroundY = getWaterSurfaceY(deerWorldZ);
      const deerTrackYaw = Math.atan2(
        getPathCenterX(deerWorldZ + 0.9) - getPathCenterX(deerWorldZ - 0.9),
        1.8
      );
      const deerSlopePitch = Math.atan2(
        getWaterSurfaceY(deerWorldZ - 0.9) - getWaterSurfaceY(deerWorldZ + 0.9),
        1.8
      );

      // Position warm reindeer rim light right above & behind the galloping pair on the actual climbed hill!
      _deerWorldPos.set(deerCenterX, deerGroundY + 1.55, deerWorldZ + 1.25);
      sledGroup.worldToLocal(_deerWorldPos);
      reindeerLampLight.position.copy(_deerWorldPos);

      for (let r = 0; r < reindeerTeam.length; r++) {
        const deer = reindeerTeam[r];
        const gPhase = elapsed * gallopSpeed + deer.phaseOffset;

        // Place each reindeer flush on top of the exact snow elevation & track centerline!
        _deerWorldPos.set(
          deerCenterX + deer.side * 0.96,
          deerGroundY + 0.06,
          deerWorldZ
        );
        sledGroup.worldToLocal(_deerWorldPos);
        deer.root.position.copy(_deerWorldPos);
        deer.root.rotation.set(
          deerSlopePitch - snowSlopePitch,
          deerTrackYaw - pose.yaw,
          0,
          'YXZ'
        );

        // Vertical stride spring & forward-back body pitch as the reindeer charges up the snow slope
        const strideLift = Math.abs(Math.sin(gPhase)) * 0.085;
        deer.bodyPivot.position.y = 0.96 + strideLift;
        deer.bodyPivot.rotation.x = Math.sin(gPhase + 0.45) * 0.075;
        deer.bodyPivot.rotation.y = Math.sin(elapsed * 0.95 + r * 0.6) * 0.045;
        deer.bodyPivot.rotation.z = -sledCarveRoll * 0.8 + Math.cos(gPhase) * 0.025;

        // Arched neck bob & alert head nod responding to each bound
        deer.neckPivot.rotation.x = -0.05 + Math.sin(gPhase - 0.6) * 0.07;
        deer.headPivot.rotation.x = 0.06 - Math.sin(gPhase - 0.8) * 0.08;
        deer.headPivot.rotation.y = Math.sin(elapsed * 0.75 + r * 1.9) * 0.09;
        deer.tailMesh.rotation.z = Math.sin(gPhase * 2.0) * 0.14;
        deer.breathMat.uniforms.uTime.value = elapsed + r * 1.7;
        deer.breathMat.uniforms.uPulse.value = Math.pow(
          0.5 + 0.5 * Math.sin(gPhase - 0.35),
          1.6
        );

        // Articulated 4-leg gallop kinematics (front pair reaches together with slight lead; hind pair drives!)
        for (let l = 0; l < deer.legs.length; l++) {
          const leg = deer.legs[l];
          const pairShift = leg.isFront ? 0.0 : Math.PI * 0.86;
          const sideLead = leg.side < 0 ? 0.0 : 0.42;
          const lp = gPhase + pairShift + sideLead;

          const hipSwing = Math.sin(lp) * (leg.isFront ? 0.56 : 0.52);
          leg.hipPivot.rotation.x = hipSwing;

          // Knee bends cleanly backward on front legs during swing-forward; hock flexes on hind legs
          const fold = Math.max(0, Math.cos(lp));
          leg.kneePivot.rotation.x = leg.isFront
            ? -0.14 - fold * 0.78
            : 0.16 + fold * 0.58;
        }
      }
    }

    // Smooth posture blend: rhythmic rowing drive <-> poised sleigh driver gripping reindeer reins!
    const rowingTorsoPitch = -0.05 - sweep * 0.115 + pFactor * 0.26;
    const sledTorsoPitch = -0.10 + Math.sin(elapsed * 1.6) * 0.02;
    torsoPivot.rotation.x = THREE.MathUtils.lerp(
      rowingTorsoPitch,
      sledTorsoPitch,
      sledBlend
    );
    torsoPivot.rotation.z = sledCarveRoll * 1.4;
    headPivot.rotation.y =
      Math.sin(elapsed * 0.38) * 0.22 * (1 - pFactor * 0.75);
    headPivot.rotation.x =
      0.04 + Math.sin(elapsed * 0.55) * 0.05 - pFactor * 0.22 + sledBlend * 0.04;

    // Smooth arm IK transition: gripping moving wooden oars <-> firmly holding twin reindeer steering reins!
    boatPivot.updateMatrixWorld(true);

    // Update all 4 dynamic leather pulling traces from the sleigh evener bar to each reindeer's harness rings!
    if (sledGroup.visible) {
      for (let r = 0; r < reindeerTeam.length; r++) {
        const deer = reindeerTeam[r];
        deer.harnessLeftAnchor.getWorldPosition(_anchorInSled);
        sledGroup.worldToLocal(_anchorInSled);
        orientSegment(deer.traceLeftMesh, deer.sleighTraceLeftAnchor, _anchorInSled, true);

        deer.harnessRightAnchor.getWorldPosition(_anchorInSled);
        sledGroup.worldToLocal(_anchorInSled);
        orientSegment(deer.traceRightMesh, deer.sleighTraceRightAnchor, _anchorInSled, true);
      }
    }

    for (let idx = 0; idx < arms.length; idx++) {
      const arm = arms[idx];
      const oarPivot = arm.side < 0 ? leftOarPivot : rightOarPivot;
      _gripLocal.set(arm.side < 0 ? 0.52 : -0.52, 0, 0);
      oarPivot.localToWorld(_gripLocal);
      _gripInTorso.copy(_gripLocal);
      torsoPivot.worldToLocal(_gripInTorso);

      // Sleigh driver hand grip: hands held confidently forward driving the twin reindeer team
      const steerShift = Math.sin(elapsed * 0.95) * 0.032 * arm.side;
      _sledGripInTorso.set(
        arm.side * 0.24,
        0.28 + steerShift * 0.4,
        -0.46 + steerShift
      );
      _gripInTorso.lerp(_sledGripInTorso, sledBlend);

      // Natural slightly-dropped elbow bend outward & downward
      _elbowPos
        .addVectors(arm.shoulder, _gripInTorso)
        .multiplyScalar(0.5);
      _elbowPos.x += arm.side * (0.09 - sledBlend * 0.02);
      _elbowPos.y -= 0.11;
      _elbowPos.z += 0.06 - sledBlend * 0.02;

      orientSegment(arm.upperArm, arm.shoulder, _elbowPos);
      orientSegment(arm.forearm, _elbowPos, _gripInTorso);
      arm.hand.position.copy(_gripInTorso);

      // Keep both leather steering reins taut from the traveler's hands straight to each reindeer's bridle!
      if (sledGroup.visible) {
        _handInSled.copy(_gripInTorso);
        torsoPivot.localToWorld(_handInSled);
        sledGroup.worldToLocal(_handInSled);

        reindeerTeam[idx].bridleAnchor.getWorldPosition(_anchorInSled);
        sledGroup.worldToLocal(_anchorInSled);
        orientSegment(reinMeshes[idx], _anchorInSled, _handInSled, true);
      }
    }

    // Fade liquid water wake & oar splashes smoothly to 0 as snow ski-spray fades in!
    const waterAlpha = (1 - sledBlend) * pose.visibleAlpha;
    wakeMesh.visible = waterAlpha > 0.015;
    wakeMat.uniforms.uTime.value = elapsed;
    wakeMat.uniforms.uOpacity.value = waterAlpha;

    const splashCycle = (((warpedPhase / (Math.PI * 2)) % 1) + 1) % 1;
    const dipStrength = Math.max(0, dip) * (1 - stowFactor) * waterAlpha;
    oarSplashMat.uniforms.uPhase.value = splashCycle;
    oarSplashMat.uniforms.uIntensity.value =
      dipStrength * 0.85 + (1 - stowFactor) * 0.18 * waterAlpha;
    const splashZ = -0.18 + sweep * 0.58;
    leftOarSplash.position.z = splashZ;
    rightOarSplash.position.z = splashZ;
    leftOarSplash.visible = waterAlpha > 0.02;
    rightOarSplash.visible = waterAlpha > 0.02;

    snowSprayMesh.visible = sledWeight > 0.04;
    snowSprayMat.uniforms.uTime.value = elapsed;
    snowSprayMat.uniforms.uIntensity.value = sledWeight * pose.visibleAlpha;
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
