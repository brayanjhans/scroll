import * as THREE from 'three';
import { BoatPose } from './math';
import { createOarSplashMaterial } from './shaders';

export interface RowboatController {
  group: THREE.Group;
  update: (pose: BoatPose, elapsed: number) => void;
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
  // 1. HANDCRAFTED CLINKER WOODEN ROWBOAT
  // =========================================================================
  const outerHullGeo = createLoftedHullGeometry(0, false);
  const outerHull = new THREE.Mesh(outerHullGeo, hullWoodMat);
  boatPivot.add(outerHull);

  const innerHullGeo = createLoftedHullGeometry(0.048, true);
  const innerHull = new THREE.Mesh(innerHullGeo, innerWoodMat);
  boatPivot.add(innerHull);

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
  boatPivot.add(new THREE.Mesh(keelGeo, trimWoodMat));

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
    boatPivot.add(new THREE.Mesh(railGeo, trimWoodMat));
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
    boatPivot.add(new THREE.Mesh(ribGeo, trimWoodMat));
  }

  // Slatted timber floorboards (duckboards) inside bilge
  for (let i = -2; i <= 2; i++) {
    const len = 2.38 - Math.abs(i) * 0.28;
    const boardGeo = new THREE.BoxGeometry(0.095, 0.026, len);
    const board = new THREE.Mesh(boardGeo, innerWoodMat);
    board.position.set(i * 0.115, 0.04, 0.04);
    boatPivot.add(board);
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
    boatPivot.add(bench);
  }

  // Small triangular bow & stern deck caps
  for (const dir of [-1, 1]) {
    const capGeo = new THREE.ConeGeometry(0.32, 0.56, 3);
    capGeo.rotateX(dir < 0 ? -Math.PI / 2 : Math.PI / 2);
    capGeo.scale(1.0, 0.16, 1.0);
    const cap = new THREE.Mesh(capGeo, trimWoodMat);
    cap.position.set(0, 0.54, dir * 1.66);
    boatPivot.add(cap);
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
    boatPivot.add(coil);
  }

  // Weathered leather traveler's satchel resting beside the rower on the bench
  const satchel = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.18, 0.14),
    leatherMat
  );
  satchel.position.set(0.42, 0.45, 0.16);
  satchel.rotation.y = -0.22;
  boatPivot.add(satchel);
  const satchelBuckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.05, 0.02),
    warmBrassMat
  );
  satchelBuckle.position.set(0.42, 0.45, 0.235);
  boatPivot.add(satchelBuckle);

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
    boatPivot.add(lockGroup);
  }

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
  // 3. TWIN ARTICULATED WOODEN OARS
  // =========================================================================
  const leftOarPivot = new THREE.Group();
  leftOarPivot.position.set(-oarlockX, oarlockY + 0.055, oarlockZ);
  const leftOar = createCarvedOar(oarWoodMat, trimWoodMat);
  leftOarPivot.add(leftOar);
  boatPivot.add(leftOarPivot);

  const rightOarPivot = new THREE.Group();
  rightOarPivot.position.set(oarlockX, oarlockY + 0.055, oarlockZ);
  const rightOar = createCarvedOar(oarWoodMat, trimWoodMat);
  rightOar.scale.x = -1; // Mirror cleanly for starboard side
  rightOarPivot.add(rightOar);
  boatPivot.add(rightOarPivot);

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

  // Scratch vectors & quaternions for zero-GC arm IK every frame
  const _upY = new THREE.Vector3(0, 1, 0);
  const _gripLocal = new THREE.Vector3();
  const _gripInTorso = new THREE.Vector3();
  const _elbowPos = new THREE.Vector3();
  const _segMid = new THREE.Vector3();
  const _segDir = new THREE.Vector3();
  const _quat = new THREE.Quaternion();

  const orientSegment = (
    mesh: THREE.Mesh,
    a: THREE.Vector3,
    b: THREE.Vector3
  ) => {
    _segMid.addVectors(a, b).multiplyScalar(0.5);
    _segDir.subVectors(b, a);
    const len = _segDir.length();
    if (len > 0.0001) {
      _segDir.divideScalar(len);
      _quat.setFromUnitVectors(_upY, _segDir);
      mesh.position.copy(_segMid);
      mesh.quaternion.copy(_quat);
    }
  };

  const update = (pose: BoatPose, elapsed: number) => {
    root.visible = pose.visibleAlpha > 0.02;
    if (!root.visible) return;

    root.position.set(pose.x, pose.y, pose.z);
    // Align yaw cleanly with river direction, pitch with swells/waterfalls, roll with rowing rhythm
    root.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ');

    // Warm subtle candle-flame flicker inside the bow lantern
    const flicker =
      1.0 +
      Math.sin(elapsed * 7.4) * 0.055 +
      Math.cos(elapsed * 13.1) * 0.035;
    lanternLight.intensity = 10.8 * flicker * pose.visibleAlpha;
    interiorGlowLight.intensity = 2.5 * flicker * pose.visibleAlpha;
    lanternGlassMat.emissiveIntensity = 2.45 * flicker;
    lanternHalo.scale.setScalar(1.42 + (flicker - 1.0) * 0.65);

    // Gentle lantern pendulum swing responding to boat roll & forward momentum
    lanternGroup.rotation.z = -pose.roll * 1.35 + Math.sin(elapsed * 2.3) * 0.04;
    lanternGroup.rotation.x = -pose.pitch * 0.8 + Math.cos(elapsed * 1.9) * 0.03;

    // Realistic asymmetric rowing cadence: deeper power-stroke pull vs lifted feathered recovery;
    // during a waterfall plunge, cleanly tuck & raise both oars while the traveler braces back!
    const pFactor = pose.plungeFactor;
    const phase = pose.rowingPhase;
    // Skew phase slightly so the water-pull half-stroke feels fuller and deliberate
    const warpedPhase = phase - 0.22 * Math.sin(phase);
    const sweep = Math.sin(warpedPhase) * (1 - pFactor * 0.9);
    const dip = Math.cos(warpedPhase) * (1 - pFactor * 0.9);
    // Feather the oar blade flat during recovery (dip < 0), square it vertically in the water on pull (dip > 0)
    const featherRoll =
      THREE.MathUtils.smoothstep(-dip, -0.15, 0.45) * 0.72 * (1 - pFactor);

    const leftYaw = sweep * 0.38 - pFactor * 0.72;
    const leftRoll = 0.25 - dip * 0.17 - pFactor * 0.22;
    leftOarPivot.rotation.set(featherRoll, leftYaw, leftRoll);
    rightOarPivot.rotation.set(featherRoll, -leftYaw, -leftRoll);

    // Authentic rowing torso drive (lean forward on catch/recovery, lean confidently back on power pull)
    torsoPivot.rotation.x = -0.05 - sweep * 0.115 + pFactor * 0.26;
    headPivot.rotation.y = Math.sin(elapsed * 0.38) * 0.24 * (1 - pFactor * 0.75);
    headPivot.rotation.x =
      0.04 + Math.sin(elapsed * 0.55) * 0.06 - pFactor * 0.22;

    // Keep both hands & forearms naturally gripping the moving wooden oar handles!
    boatPivot.updateMatrixWorld(true);
    for (const arm of arms) {
      const oarPivot = arm.side < 0 ? leftOarPivot : rightOarPivot;
      // Handle grip sits 0.54u inboard from the oarlock pivot
      _gripLocal.set(arm.side < 0 ? 0.52 : -0.52, 0, 0);
      oarPivot.localToWorld(_gripLocal);
      _gripInTorso.copy(_gripLocal);
      torsoPivot.worldToLocal(_gripInTorso);

      // Natural slightly-dropped elbow bend outward & downward
      _elbowPos
        .addVectors(arm.shoulder, _gripInTorso)
        .multiplyScalar(0.5);
      _elbowPos.x += arm.side * 0.09;
      _elbowPos.y -= 0.11;
      _elbowPos.z += 0.06;

      orientSegment(arm.upperArm, arm.shoulder, _elbowPos);
      orientSegment(arm.forearm, _elbowPos, _gripInTorso);
      arm.hand.position.copy(_gripInTorso);
    }

    wakeMat.uniforms.uTime.value = elapsed;
    wakeMat.uniforms.uOpacity.value = pose.visibleAlpha;

    // Live expanding water splash ripples whenever the wooden oar blades dip & pull through the river!
    const splashCycle = (((warpedPhase / (Math.PI * 2)) % 1) + 1) % 1;
    const dipStrength = Math.max(0, dip) * (1 - pFactor) * pose.visibleAlpha;
    oarSplashMat.uniforms.uPhase.value = splashCycle;
    oarSplashMat.uniforms.uIntensity.value =
      dipStrength * 0.85 + (1 - pFactor) * 0.18 * pose.visibleAlpha;
    const splashZ = -0.18 + sweep * 0.58;
    leftOarSplash.position.z = splashZ;
    rightOarSplash.position.z = splashZ;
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
