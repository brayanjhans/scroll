import * as THREE from 'three';
import { VALLEY_LOOP_LENGTH } from './math';

export interface AlpineSnowVaultController {
  group: THREE.Group;
  update: (
    cameraPos: THREE.Vector3,
    glacierFactor: number,
    elapsed: number,
    progress: number
  ) => void;
  dispose: () => void;
}

const DEG2RAD = Math.PI / 180;

const AURORA_SNOW_PANO_URL = '/src/assets/images/aurora_snow_pano.webp';
const SNOW_RIDGE_FLANK_URL = '/src/assets/images/snow_ridge_flank.webp';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInOutQuad(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

/**
 * Builds a curved panoramic horizon-hugging arc around the camera along -Z so real photographic
 * snow-capped alpine mountains & dancing aurora curtains span full screen width seamlessly.
 */
function createAlpineHorizonArcGeometry(
  radius: number,
  azMinDeg: number,
  azMaxDeg: number,
  elMinDeg: number,
  elMaxDeg: number,
  widthSegments = 56,
  heightSegments = 22
): THREE.BufferGeometry {
  const vertCount = (widthSegments + 1) * (heightSegments + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const azMin = azMinDeg * DEG2RAD;
  const azMax = azMaxDeg * DEG2RAD;
  const elMin = elMinDeg * DEG2RAD;
  const elMax = elMaxDeg * DEG2RAD;

  let ptr = 0;
  let uvPtr = 0;
  for (let iy = 0; iy <= heightSegments; iy++) {
    const v = iy / heightSegments;
    const el = elMin + v * (elMax - elMin);
    const cosEl = Math.cos(el);
    const sinEl = Math.sin(el);
    for (let ix = 0; ix <= widthSegments; ix++) {
      const u = ix / widthSegments;
      const az = azMin + u * (azMax - azMin);
      positions[ptr++] = radius * cosEl * Math.sin(az);
      positions[ptr++] = radius * sinEl;
      positions[ptr++] = -radius * cosEl * Math.cos(az);
      uvs[uvPtr++] = u;
      uvs[uvPtr++] = v;
    }
  }

  const row = widthSegments + 1;
  for (let iy = 0; iy < heightSegments; iy++) {
    for (let ix = 0; ix < widthSegments; ix++) {
      const a = iy * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Photorealistic alpine snow-peak panorama shader:
 * - Cleanly keys out the pitch-black night sky above the real snowy summits so our live 3D
 *   Aurora Borealis curtains, 3D stars, and single real Moon shine directly behind the peaks!
 * - Subtle emerald-cyan Aurora Borealis bounce light kisses the snowy summits & ski faces!
 */
function createAlpinePeakMaterial(
  map: THREE.Texture,
  options: {
    flipX?: boolean;
    skyCutStart: number;
    skyCutEnd: number;
    brightness?: number;
    mistTint?: THREE.Color;
  }
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uZoom: { value: 1.0 },
      uFlipX: { value: options.flipX ? 1.0 : 0.0 },
      uSkyCutStart: { value: options.skyCutStart },
      uSkyCutEnd: { value: options.skyCutEnd },
      uBrightness: { value: options.brightness ?? 1.0 },
      uMistTint: {
        value: (options.mistTint ?? new THREE.Color('#0c1b2e')).clone(),
      },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uZoom;
      uniform float uFlipX;
      uniform float uSkyCutStart;
      uniform float uSkyCutEnd;
      uniform float uBrightness;
      uniform vec3 uMistTint;

      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.004) discard;

        float rawX = mix(vUv.x, 1.0 - vUv.x, uFlipX);
        vec2 uv = vec2(
          (rawX - 0.5) / uZoom + 0.5,
          vUv.y / uZoom
        );
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;

        vec3 tex = texture2D(uMap, uv).rgb;
        float lum = dot(tex, vec3(0.299, 0.587, 0.114));
        float sat = max(tex.r, max(tex.g, tex.b)) - min(tex.r, min(tex.g, tex.b));

        // Cleanly separate crisp moonlit snowy ridges from the pitch-black starry sky above
        float upperZone = smoothstep(uSkyCutStart, uSkyCutEnd, uv.y);
        float hardSkyCap = 1.0 - smoothstep(uSkyCutEnd + 0.06, min(0.96, uSkyCutEnd + 0.16), uv.y);
        float snowOrRockMask = smoothstep(0.06, 0.19, lum + (1.0 - sat) * 0.03);
        float skyCut = mix(1.0, snowOrRockMask, upperZone) * hardSkyCap;

        float edgeX = smoothstep(0.0, 0.06, vUv.x) * (1.0 - smoothstep(0.94, 1.0, vUv.x));
        float bottomFade = smoothstep(0.0, 0.06, vUv.y);
        float alpha = skyCut * edgeX * bottomFade * uOpacity;
        if (alpha < 0.008) discard;

        // Subtle animated Aurora Borealis emerald-cyan sky reflection tinting the snow ridges
        float auroraWave = 0.5 + 0.5 * sin(uv.x * 8.5 + uTime * 0.65);
        vec3 auroraTint = vec3(0.18, 0.85, 0.64) * smoothstep(0.24, 0.78, lum) * (0.075 + 0.045 * auroraWave);

        float valleyHaze = (1.0 - smoothstep(0.02, 0.22, vUv.y)) * 0.24;
        float snowGlint = pow(max(0.0, lum), 3.0) * (0.045 + 0.025 * sin(uv.x * 46.0 + uTime * 1.4));
        vec3 col = tex * uBrightness + auroraTint + vec3(0.80, 0.92, 1.0) * snowGlint;
        col = mix(col, uMistTint, valleyHaze);

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
}

/**
 * Live 3D GPU-animated Aurora Borealis ("Auroras Boreales") silk-curtain shader:
 * Physically modeled geomagnetic oxygen (emerald-green 557.7nm lower arc + crimson-violet 630nm upper fringe)
 * and ionized nitrogen (cyan-indigo vertical rays) undulating fluidly across the starry Arctic sky!
 */
function createAuroraCurtainMaterial(
  seedOffset: number,
  speedScale: number,
  intensity: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uSeed: { value: seedOffset },
      uSpeed: { value: speedScale },
      uIntensity: { value: intensity },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uSpeed;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;
        // Organic horizontal solar-wind fold waving softly across the curved Arctic sky curtain
        float fold1 = sin(uv.x * 11.5 + uTime * 0.34 * uSpeed + uSeed) * 8.5;
        float fold2 = cos(uv.x * 21.0 - uTime * 0.26 * uSpeed + uSeed * 1.7) * 4.2;
        float verticalDrift = sin(uv.x * 6.0 + uTime * 0.22 * uSpeed + uSeed) * 3.0;
        pos.z += (fold1 + fold2) * (0.35 + uv.y * 0.65);
        pos.y += verticalDrift * smoothstep(0.0, 0.6, uv.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uSeed;
      uniform float uSpeed;
      uniform float uIntensity;

      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.53);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbmAurora(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = p * vec2(2.04, 1.88) + vec2(4.7, 9.3);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        if (uOpacity < 0.004) discard;
        float t = uTime * uSpeed;

        // Sweeping sinuous curtain path waving gracefully across the sky
        float ribbonCurve =
          0.22 +
          0.14 * sin(vUv.x * 5.2 + t * 0.28 + uSeed) +
          0.08 * cos(vUv.x * 9.8 - t * 0.21 + uSeed * 1.9);

        // Sharp lower luminous ionization edge + tall gossamer fading vertical rays upward
        float h = vUv.y - ribbonCurve;
        float lowerEdge = smoothstep(-0.07, 0.06, h);
        float upperTail = exp(-max(0.0, h) * 3.15) * (1.0 - smoothstep(0.68, 0.98, vUv.y));
        float verticalEnvelope = lowerEdge * upperTail;
        if (verticalEnvelope < 0.005) discard;

        // Vertical magnetic-field-line ray striations shimmering laterally like real Norwegian auroras!
        float xWarp = vUv.x + 0.045 * sin(vUv.x * 7.5 + t * 0.42 + uSeed) + 0.025 * fbmAurora(vec2(vUv.x * 4.5 + t * 0.18, vUv.y * 1.4));
        float rayA = fbmAurora(vec2(xWarp * 15.0 + uSeed, vUv.y * 1.6 - t * 0.14));
        float rayB = fbmAurora(vec2(xWarp * 31.0 - t * 0.26 + uSeed * 2.1, vUv.y * 2.2 - t * 0.20));
        float finePillars = smoothstep(0.28, 0.84, rayA * 0.58 + rayB * 0.48);
        float brightCore = pow(smoothstep(0.42, 0.90, rayB), 1.6) * exp(-max(0.0, h) * 6.5);

        // Authentic geomagnetic altitude spectrum:
        // Intense neon-emerald oxygen green at the lower curtain border -> arctic turquoise -> royal violet-magenta high aloft
        vec3 colGreen = vec3(0.10, 0.98, 0.56);
        vec3 colCyan = vec3(0.10, 0.84, 0.96);
        vec3 colViolet = vec3(0.56, 0.24, 0.96);
        vec3 colRose = vec3(0.84, 0.26, 0.72);

        float altT = clamp(max(0.0, h) * 2.1, 0.0, 1.0);
        vec3 col = mix(colGreen, colCyan, smoothstep(0.10, 0.46, altT));
        col = mix(col, colViolet, smoothstep(0.38, 0.78, altT));
        col = mix(col, colRose, smoothstep(0.66, 1.0, altT) * 0.65);

        // Crisp electric-mint highlight along the dancing bottom rim of the aurora curtain
        col += vec3(0.34, 1.0, 0.72) * brightCore * 0.85;

        float edgeX = smoothstep(0.0, 0.11, vUv.x) * (1.0 - smoothstep(0.89, 1.0, vUv.x));
        float shimmer = 0.78 + 0.22 * sin(vUv.x * 16.0 - t * 0.95 + uSeed);
        float energy = verticalEnvelope * (0.28 + finePillars * 1.08 + brightCore * 0.65) * edgeX * shimmer * uIntensity;

        gl_FragColor = vec4(col * energy * uOpacity, clamp(energy * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

/**
 * Builds the Station 07 Photorealistic Alpine Snow Peaks + Live Aurora Borealis Vault:
 * - Full-width photorealistic snow-capped Alpine/Norwegian peaks (`aurora_snow_pano.webp` + flanking ski ridges)
 * - 3 layered GPU-animated 3D Aurora Borealis curtains undulating across the starry sky directly above the peaks
 */
export function createAlpineSnowVault(
  maxAnisotropy: number
): AlpineSnowVaultController {
  const group = new THREE.Group();
  const loader = new THREE.TextureLoader();

  const loadTex = (url: string) => {
    const tex = loader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = maxAnisotropy;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  };

  const panoTex = loadTex(AURORA_SNOW_PANO_URL);
  const ridgeTex = loadTex(SNOW_RIDGE_FLANK_URL);

  // 1. Live 3D Aurora Borealis curtains shimmering boldly across the Arctic sky above the snow peaks
  const auroraBackGeo = createAlpineHorizonArcGeometry(214, -74, 74, 15.0, 52.0, 68, 22);
  const auroraBackMat = createAuroraCurtainMaterial(0.8, 0.85, 1.48);
  const auroraBackMesh = new THREE.Mesh(auroraBackGeo, auroraBackMat);
  auroraBackMesh.frustumCulled = false;
  auroraBackMesh.renderOrder = -9;
  group.add(auroraBackMesh);

  const auroraMidGeo = createAlpineHorizonArcGeometry(202, -64, 64, 17.5, 54.0, 68, 22);
  const auroraMidMat = createAuroraCurtainMaterial(3.4, 1.08, 1.62);
  const auroraMidMesh = new THREE.Mesh(auroraMidGeo, auroraMidMat);
  auroraMidMesh.frustumCulled = false;
  auroraMidMesh.renderOrder = -8;
  group.add(auroraMidMesh);

  const auroraFrontGeo = createAlpineHorizonArcGeometry(194, -52, 56, 20.0, 56.0, 56, 18);
  const auroraFrontMat = createAuroraCurtainMaterial(6.1, 1.24, 1.28);
  const auroraFrontMesh = new THREE.Mesh(auroraFrontGeo, auroraFrontMat);
  auroraFrontMesh.frustumCulled = false;
  auroraFrontMesh.renderOrder = -8;
  group.add(auroraFrontMesh);

  // 2. Grand photorealistic snow-capped mountain range filling the horizon cleanly above the snowy valley
  const mainPanoGeo = createAlpineHorizonArcGeometry(184, -74, 74, 6.0, 50.0, 60, 22);
  const mainPanoMat = createAlpinePeakMaterial(panoTex, {
    skyCutStart: 0.48,
    skyCutEnd: 0.68,
    brightness: 1.08,
    mistTint: new THREE.Color('#0c1b2e'),
  });
  const mainPanoMesh = new THREE.Mesh(mainPanoGeo, mainPanoMat);
  mainPanoMesh.frustumCulled = false;
  mainPanoMesh.renderOrder = -7;
  group.add(mainPanoMesh);

  // 3. Left & right closer photographic alpine ski-slope ridges framing the snowy corridor
  const leftRidgeGeo = createAlpineHorizonArcGeometry(142, -80, -8, 1.5, 44.0, 36, 18);
  const leftRidgeMat = createAlpinePeakMaterial(ridgeTex, {
    flipX: false,
    skyCutStart: 0.54,
    skyCutEnd: 0.70,
    brightness: 1.02,
    mistTint: new THREE.Color('#0b182c'),
  });
  const leftRidgeMesh = new THREE.Mesh(leftRidgeGeo, leftRidgeMat);
  leftRidgeMesh.frustumCulled = false;
  leftRidgeMesh.renderOrder = -6;
  group.add(leftRidgeMesh);

  const rightRidgeGeo = createAlpineHorizonArcGeometry(146, 8, 80, 1.5, 44.0, 36, 18);
  const rightRidgeMat = createAlpinePeakMaterial(ridgeTex, {
    flipX: true,
    skyCutStart: 0.54,
    skyCutEnd: 0.70,
    brightness: 1.0,
    mistTint: new THREE.Color('#0b182c'),
  });
  const rightRidgeMesh = new THREE.Mesh(rightRidgeGeo, rightRidgeMat);
  rightRidgeMesh.frustumCulled = false;
  rightRidgeMesh.renderOrder = -6;
  group.add(rightRidgeMesh);

  group.visible = false;

  const update = (
    cameraPos: THREE.Vector3,
    glacierFactor: number,
    elapsed: number,
    progress: number
  ) => {
    const vis = clamp01(glacierFactor);
    group.visible = vis > 0.008;
    if (!group.visible) return;

    group.position.copy(cameraPos);

    // Local travel [0..1] across Station 07 (progress ~ 576..686) so the real snow peaks loom closer!
    const loopProg =
      ((progress % VALLEY_LOOP_LENGTH) + VALLEY_LOOP_LENGTH) % VALLEY_LOOP_LENGTH;
    const approach = easeInOutQuad((loopProg - 576) / 110);

    // Subtle high-altitude polar glow in Station 07 (foreshadowing the grand Station 08 Aurora Borealis Fjord ahead!)
    auroraBackMat.uniforms.uTime.value = elapsed;
    auroraBackMat.uniforms.uOpacity.value = vis * 0.36;
    auroraMidMat.uniforms.uTime.value = elapsed;
    auroraMidMat.uniforms.uOpacity.value = vis * 0.34;
    auroraFrontMat.uniforms.uTime.value = elapsed;
    auroraFrontMat.uniforms.uOpacity.value = vis * 0.28;

    mainPanoMat.uniforms.uOpacity.value = vis * 0.98;
    mainPanoMat.uniforms.uTime.value = elapsed;
    mainPanoMat.uniforms.uZoom.value = 1.0 + approach * 0.16;

    leftRidgeMat.uniforms.uOpacity.value = vis * 0.90;
    leftRidgeMat.uniforms.uTime.value = elapsed;
    leftRidgeMat.uniforms.uZoom.value = 1.0 + approach * 0.22;

    rightRidgeMat.uniforms.uOpacity.value = vis * 0.90;
    rightRidgeMat.uniforms.uTime.value = elapsed;
    rightRidgeMat.uniforms.uZoom.value = 1.0 + approach * 0.22;

    leftRidgeMesh.position.x = -approach * 9.0;
    rightRidgeMesh.position.x = approach * 9.0;
  };

  const dispose = () => {
    auroraBackGeo.dispose();
    auroraBackMat.dispose();
    auroraMidGeo.dispose();
    auroraMidMat.dispose();
    auroraFrontGeo.dispose();
    auroraFrontMat.dispose();
    mainPanoGeo.dispose();
    mainPanoMat.dispose();
    leftRidgeGeo.dispose();
    leftRidgeMat.dispose();
    rightRidgeGeo.dispose();
    rightRidgeMat.dispose();
    panoTex.dispose();
    ridgeTex.dispose();
  };

  return { group, update, dispose };
}
