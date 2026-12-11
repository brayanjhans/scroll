import * as THREE from 'three';
import { VALLEY_LOOP_LENGTH, createRng } from './math';

export interface CosmicStageWeights {
  overall: number;
  planets: number;
  stars: number;
  nebulae: number;
  meteors: number;
  galaxies: number;
}

export interface CosmicVaultController {
  group: THREE.Group;
  update: (
    cameraPos: THREE.Vector3,
    stages: CosmicStageWeights,
    elapsed: number,
    progress?: number
  ) => void;
  dispose: () => void;
}

const DEG2RAD = Math.PI / 180;

const COSMOS_PHOTO_URLS = {
  saturn: '/src/assets/images/cosmos_saturn_real_1796422963241.webp',
  earth: '/src/assets/images/cosmos_earth_real_1796422964413.webp',
  jupiter: '/src/assets/images/cosmos_jupiter_real_1796423669261.webp',
  mars: '/src/assets/images/cosmos_mars_real_1796423670569.webp',
  moon: '/src/assets/images/realistic_full_moon_1796329341390.jpg',
  milkyway: '/src/assets/images/cosmos_milkyway_pano_1796423671319.webp',
  stars: '/src/assets/images/cosmos_stars_pleiades_1796422966562.webp',
  nebulaCarina: '/src/assets/images/cosmos_nebula_carina_1796422967220.webp',
  nebulaPillars: '/src/assets/images/cosmos_nebula_pillars_1796423673373.webp',
  meteors: '/src/assets/images/cosmos_meteors_perseids_1796422969111.webp',
  comet: '/src/assets/images/cosmos_comet_real_1796423674288.webp',
  galaxyAndromeda: '/src/assets/images/cosmos_galaxy_andromeda_1796422969483.webp',
  galaxiesDeepField:
    '/src/assets/images/cosmos_galaxies_deepfield_1796423675218.webp',
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInOutQuad(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

/**
 * Computes smooth local travel [0..1] across a 100-unit cosmic station segment
 * so objects genuinely approach closer & expand in 3D parallax as the viewer scrolls forward!
 */
function stationApproach(
  loopProgress: number,
  startProg: number,
  endProg: number
): number {
  return easeInOutQuad((loopProgress - startProg) / (endProg - startProg));
}

function loadPhotoTexture(
  loader: THREE.TextureLoader,
  url: string,
  maxAnisotropy: number
): THREE.Texture {
  const tex = loader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Places a billboard/plane cleanly on the spherical sky dome around the camera
 * using exact YXZ spherical angles and optional dynamic 3D approach scale.
 */
function placeOnSkyDome(
  mesh: THREE.Object3D,
  azDeg: number,
  elDeg: number,
  radius: number,
  rollRad = 0,
  scale = 1
): void {
  const az = azDeg * DEG2RAD;
  const el = elDeg * DEG2RAD;
  const cosEl = Math.cos(el);
  mesh.position.set(
    radius * cosEl * Math.sin(az),
    radius * Math.sin(el),
    -radius * cosEl * Math.cos(az)
  );
  mesh.rotation.order = 'YXZ';
  mesh.rotation.set(el, -az, rollRad);
  mesh.scale.setScalar(scale);
}

/**
 * Builds a curved spherical sky-band segment wrapping continuously around the viewer along -Z,
 * spanning full screen width (edge-to-edge on 16:9, 16:10 & ultrawide) without flat-plane foreshortening.
 */
function createPanoramicSkyArcGeometry(
  radius: number,
  azMinDeg: number,
  azMaxDeg: number,
  elMinDeg: number,
  elMaxDeg: number,
  widthSegments = 44,
  heightSegments = 18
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
 * Full-width curved panoramic Milky Way Galactic Core & Sagittarius star clouds
 * with scroll-driven depth zoom (uZoom) and lively starlight scintillation.
 */
function createPanoramicMilkyWayMaterial(
  map: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uZoom: { value: 1.0 },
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
      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.005) discard;
        // Scroll-driven forward depth zoom + continuous cosmic drift
        vec2 centered = (vUv - 0.5) / max(0.65, uZoom);
        float driftX = sin(uTime * 0.085) * 0.022;
        float driftY = cos(uTime * 0.065) * 0.012;
        vec2 uv = clamp(centered + 0.5 + vec2(driftX, driftY), 0.005, 0.995);

        vec3 rgb = texture2D(uMap, uv).rgb;
        float luma = dot(rgb, vec3(0.299, 0.587, 0.114));

        float vFade = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
        float hFade = smoothstep(0.0, 0.09, vUv.x) * (1.0 - smoothstep(0.91, 1.0, vUv.x));
        float edgeFade = vFade * hFade;

        float twA = 0.80 + 0.30 * sin(vUv.x * 68.0 + vUv.y * 34.0 + uTime * 3.4);
        float twB = 0.84 + 0.26 * cos(vUv.x * 41.0 - vUv.y * 57.0 - uTime * 2.5);
        float shimmer = mix(1.0, twA * twB * 1.22, smoothstep(0.24, 0.80, luma));

        vec3 cleanRgb = max(vec3(0.0), rgb - vec3(0.016)) * 1.18 * shimmer * edgeFade;
        gl_FragColor = vec4(cleanRgb * uOpacity, uOpacity * edgeFade);
      }
    `,
  });
}

/**
 * Station 09 (Planetas): Real Cassini Saturn photo shader with visibly shimmering icy ring waves
 * and active equatorial atmospheric jet-stream flow + opaque dark-side occlusion.
 */
function createSaturnPhotoMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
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
      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.005) discard;
        vec2 uv = vUv;
        vec2 p = uv - vec2(0.495, 0.50);
        float sphereR = length(vec2(p.x * 1.78, p.y));
        float onGlobe = 1.0 - smoothstep(0.31, 0.36, sphereR);
        // Active visible jet-stream atmospheric drift across Saturn's golden cloud bands
        uv.x += sin(uv.y * 38.0 + uTime * 1.15) * 0.0022 * onGlobe;

        vec3 rgb = texture2D(uMap, uv).rgb;
        float peak = max(rgb.r, max(rgb.g, rgb.b));

        float bodyMask = 1.0 - smoothstep(0.31, 0.355, sphereR);
        float ringEnv = 1.0 - smoothstep(0.44, 0.49, length(vec2(p.x * 1.04, p.y * 1.32)));
        float lumaAlpha = smoothstep(0.018, 0.075, peak) * ringEnv;
        float alpha = max(bodyMask, lumaAlpha);
        if (alpha < 0.01) discard;

        // Distinct traveling sunlit ice-crystal waves orbiting through Saturn's rings
        float ringMask = clamp(lumaAlpha - bodyMask * 0.9, 0.0, 1.0);
        float ringAng = atan(p.y * 1.45, p.x);
        float ringWave = (0.5 + 0.5 * sin(ringAng * 7.0 - uTime * 1.85)) * 0.16;
        float ringSparkle = (0.5 + 0.5 * cos(length(p) * 62.0 - uTime * 2.4 + ringAng * 3.0)) * 0.12;
        vec3 col = rgb * (1.03 + (ringWave + ringSparkle) * ringMask);

        gl_FragColor = vec4(col, alpha * uOpacity);
      }
    `,
  });
}

/**
 * Station 09 (Planetas): Real NASA photographic planetary shader (Earth, Jupiter, Mars, Moon)
 * with unmistakable live internal atmospheric band/cloud circulation + sunlit limb breathing.
 */
function createOrbPhotoMaterial(
  map: THREE.Texture,
  discRadius: number,
  rimColor: THREE.Color,
  rimStrength: number,
  zonalFlow = 0.0032
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uDiscRadius: { value: discRadius },
      uRimColor: { value: rimColor },
      uRimStrength: { value: rimStrength },
      uZonalFlow: { value: zonalFlow },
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
      uniform float uDiscRadius;
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      uniform float uZonalFlow;
      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.005) discard;
        vec2 p = vUv - 0.5;
        float r = length(p);
        if (r > uDiscRadius + 0.065) discard;

        // Visible organic atmospheric cloud-band streaming & swirling inside the globe
        float inside = 1.0 - smoothstep(uDiscRadius - 0.06, uDiscRadius, r);
        vec2 driftUv = vUv;
        driftUv.x += sin(vUv.y * 20.0 + uTime * 0.95) * uZonalFlow * inside;
        driftUv.y += cos(vUv.x * 14.0 - uTime * 0.72) * (uZonalFlow * 0.55) * inside;

        vec3 rgb = texture2D(uMap, driftUv).rgb;
        float peak = max(rgb.r, max(rgb.g, rgb.b));

        float solidDisc = 1.0 - smoothstep(uDiscRadius - 0.012, uDiscRadius + 0.006, r);
        float outerHalo = (1.0 - smoothstep(uDiscRadius, uDiscRadius + 0.052, r)) * smoothstep(0.025, 0.16, peak);
        float alpha = clamp(max(solidDisc, outerHalo), 0.0, 1.0);
        if (alpha < 0.008) discard;

        float limbBand = exp(-pow((r - (uDiscRadius - 0.008)) * 30.0, 2.0));
        float sunlitSide = smoothstep(-0.18, 0.55, dot(normalize(p + 0.0001), normalize(vec2(-0.68, 0.52))));
        float breath = 0.80 + 0.22 * sin(uTime * 1.45);
        // Subtle sweeping atmospheric light sheen across the sunlit hemisphere
        float sheen = 0.05 * sin(p.x * 9.0 - uTime * 1.2 + p.y * 4.0) * inside * sunlitSide;
        vec3 col = rgb * (1.0 + sheen) + uRimColor * limbBand * sunlitSide * uRimStrength * breath;

        gl_FragColor = vec4(col, alpha * uOpacity);
      }
    `,
  });
}

/**
 * Station 10 (Estrellas): Real Pleiades M45 sapphire reflection star cluster with lively
 * starlight scintillation & smooth scroll-approach breathing.
 */
function createRealStarsPhotoMaterial(
  map: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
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
      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.005) discard;
        float zoom = 1.0 - 0.045 * sin(uTime * 0.42);
        vec2 centered = (vUv - 0.5) * zoom;
        vec2 uv = vec2(0.5 + centered.x * 0.84, 0.5 + centered.y * 0.94);

        vec3 rgb = texture2D(uMap, uv).rgb;
        float luma = dot(rgb, vec3(0.299, 0.587, 0.114));

        float edgeDist = length(vec2((vUv.x - 0.5) * 2.05, (vUv.y - 0.5) * 2.12));
        float edgeFade = 1.0 - smoothstep(0.42, 0.97, edgeDist);

        float twinkleA = 0.78 + 0.34 * sin(vUv.x * 46.0 + vUv.y * 31.0 + uTime * 3.6);
        float twinkleB = 0.82 + 0.28 * cos(vUv.x * 29.0 - vUv.y * 54.0 - uTime * 2.7);
        float starBoost = mix(1.0, twinkleA * twinkleB * 1.24, smoothstep(0.24, 0.82, luma));

        vec3 cleanRgb = max(vec3(0.0), rgb - vec3(0.02)) * 1.14;
        vec3 col = cleanRgb * starBoost * edgeFade;

        gl_FragColor = vec4(col * uOpacity, uOpacity * edgeFade);
      }
    `,
  });
}

/**
 * Station 11 (Nebulosas): Full-width curved panoramic JWST/Hubble nebula shader with
 * vivid multi-octave fluid cosmic gas billowing, ionized light waves & scroll-driven 3D depth zoom!
 */
function createPanoramicNebulaMaterial(
  map: THREE.Texture,
  flowSpeed: number,
  flowScale: number,
  leftFeather: number,
  rightFeather: number,
  uvCropBottom = 0.04,
  uvCropTop = 0.96
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uZoom: { value: 1.0 },
      uFlowSpeed: { value: flowSpeed },
      uFlowScale: { value: flowScale },
      uLeftFeather: { value: leftFeather },
      uRightFeather: { value: rightFeather },
      uCropY: { value: new THREE.Vector2(uvCropBottom, uvCropTop) },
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
      uniform float uFlowSpeed;
      uniform float uFlowScale;
      uniform float uLeftFeather;
      uniform float uRightFeather;
      uniform vec2 uCropY;
      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.005) discard;
        float t = uTime * uFlowSpeed;

        // Scroll-driven depth fly-into zoom + organic fluid nebula gas advection
        vec2 zoomedUv = (vUv - 0.5) / max(0.70, uZoom) + 0.5;
        vec2 mappedUv = vec2(mix(0.06, 0.94, zoomedUv.x), mix(uCropY.x, uCropY.y, zoomedUv.y));
        vec2 warp = vec2(
          sin(mappedUv.y * 7.2 + t * 1.15) * cos(mappedUv.x * 5.0 - t * 0.72),
          cos(mappedUv.x * 6.5 - t * 1.05) * sin(mappedUv.y * 4.6 + t * 0.85)
        ) * uFlowScale;
        vec2 fineWarp = vec2(
          sin(mappedUv.y * 15.5 - t * 1.85 + mappedUv.x * 8.8),
          cos(mappedUv.x * 14.5 + t * 1.65 - mappedUv.y * 7.6)
        ) * (uFlowScale * 0.42);

        vec2 uv1 = clamp(mappedUv + warp + fineWarp, 0.02, 0.98);
        vec3 rgb1 = texture2D(uMap, uv1).rgb;

        vec2 uv2 = clamp(mappedUv - warp * 0.8 + vec2(sin(t * 0.45) * 0.012, cos(t * 0.38) * 0.008), 0.02, 0.98);
        vec3 rgb2 = texture2D(uMap, uv2).rgb;
        vec3 blended = mix(rgb1, rgb2, 0.34);

        float vFade = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
        float hFade = smoothstep(0.0, uLeftFeather, vUv.x) * (1.0 - smoothstep(1.0 - uRightFeather, 1.0, vUv.x));
        float edgeFade = vFade * hFade;

        // Living ionized cosmic radiation waves rippling across the gas pillars
        float ionWave = 0.88 + 0.22 * sin(uTime * 1.25 + vUv.x * 6.0 - vUv.y * 4.2);
        vec3 cleanCol = max(vec3(0.0), blended - vec3(0.018)) * 1.16 * ionWave * edgeFade;

        gl_FragColor = vec4(cleanCol * uOpacity, uOpacity * edgeFade);
      }
    `,
  });
}

/**
 * Real Great Comet (NEOWISE / Hale-Bopp) astrophotograph shader with energetic solar-wind
 * plasma waves racing rapidly down its sapphire ion tail and golden-ivory dust tail.
 */
function createRealCometMaterial(
  map: THREE.Texture,
  flipX = false
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uFlipX: { value: flipX ? 1.0 : 0.0 },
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
      uniform float uFlipX;
      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.005) discard;
        vec2 uv = vec2(mix(vUv.x, 1.0 - vUv.x, uFlipX), vUv.y);

        // Exact coma nucleus in the real comet astrophotograph (upper-left at 0.168, 0.732)
        vec2 comaPos = vec2(0.168, 0.732);
        vec2 fromComa = uv - comaPos;
        float dComa = length(fromComa);

        // Smooth directional fan mask aligned strictly with the real comet's coma + twin ion/dust tails
        // so stray background stars outside the comet cone never form a floating rectangular patch!
        vec2 tailAxis = normalize(vec2(0.84, -0.54));
        float alongTail = dot(fromComa, tailAxis);
        float perpTail = abs(dot(fromComa, vec2(-tailAxis.y, tailAxis.x)));
        float coneWidth = 0.088 + max(0.0, alongTail) * 0.36;
        float comaHaloMask = exp(-dComa * dComa * 48.0);
        float tailConeMask = smoothstep(-0.08, 0.06, alongTail) *
          (1.0 - smoothstep(coneWidth * 0.52, coneWidth * 1.18, perpTail)) *
          (1.0 - smoothstep(0.62, 0.96, dComa));
        float cometShapeMask = clamp(max(comaHaloMask, tailConeMask), 0.0, 1.0);

        // Gentle outer UV border fade so the tails taper seamlessly into space with zero hard box edge
        float borderFade = smoothstep(0.0, 0.07, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x)) *
          smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));

        vec3 rgb = texture2D(uMap, uv).rgb;
        float luma = dot(rgb, vec3(0.299, 0.587, 0.114));

        // Cleanly suppress dark sky noise while preserving delicate cyan ion & golden dust filaments
        float tailMask = smoothstep(0.05, 0.24, dComa);
        float plasmaPulse = 0.88 + 0.20 * sin(dComa * 14.0 - uTime * 3.1) * tailMask;
        float comaBreath = 1.0 + 0.16 * sin(uTime * 2.3) * exp(-dComa * dComa * 55.0);

        vec3 cleanCol = max(vec3(0.0), rgb - vec3(0.048)) * 1.24;
        float cometSignal = smoothstep(0.04, 0.38, luma);
        float mask = cometShapeMask * borderFade * cometSignal;
        if (mask < 0.004) discard;

        vec3 finalCol = cleanCol * plasmaPulse * comaBreath * mask * uOpacity;
        gl_FragColor = vec4(finalCol, clamp(mask * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

/**
 * Station 13 (Galaxias): Isolates an individual real Hubble/JWST galaxy from a sub-rectangle
 * of the extragalactic deep-field photograph (e.g. Whirlpool M51 or Sombrero M104) onto its own
 * independent 3D moving/rotating/approaching mesh — completely breaking any flat horizontal row!
 */
function createCroppedGalaxyMaterial(
  map: THREE.Texture,
  uMin: number,
  uMax: number,
  vMin: number,
  vMax: number,
  swirlSpeed = 0.45
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uBounds: { value: new THREE.Vector4(uMin, uMax, vMin, vMax) },
      uSwirlSpeed: { value: swirlSpeed },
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
      uniform vec4 uBounds;
      uniform float uSwirlSpeed;
      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.005) discard;
        vec2 p = vUv - 0.5;
        float r = length(p);

        // Differential spiral flow shimmering through arms
        float twist = sin(uTime * uSwirlSpeed) * 0.14 * exp(-r * 2.2);
        float c = cos(twist);
        float s = sin(twist);
        vec2 rotP = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + 0.5;

        vec2 uv = vec2(
          mix(uBounds.x, uBounds.y, clamp(rotP.x, 0.01, 0.99)),
          mix(uBounds.z, uBounds.w, clamp(rotP.y, 0.01, 0.99))
        );
        vec3 rgb = texture2D(uMap, uv).rgb;
        float luma = dot(rgb, vec3(0.299, 0.587, 0.114));

        float edgeDist = length(vec2(p.x * 2.08, p.y * 2.08));
        float edgeFade = 1.0 - smoothstep(0.42, 0.98, edgeDist);

        float corePulse = 1.0 + 0.14 * sin(uTime * 1.35) * exp(-r * r * 12.0);
        float starShimmer = 1.0 + 0.22 * sin(vUv.x * 42.0 + vUv.y * 34.0 + uTime * 2.8) * smoothstep(0.35, 0.85, luma);

        vec3 cleanCol = max(vec3(0.0), rgb - vec3(0.022)) * 1.24 * corePulse * starShimmer * edgeFade;
        gl_FragColor = vec4(cleanCol * uOpacity, uOpacity * edgeFade);
      }
    `,
  });
}

/**
 * Station 13 (Galaxias): Hero Hubble Andromeda Galaxy (M31) driven by visible lively
 * differential spiral rotation + pulsing golden galactic core + starlight shimmer.
 */
function createRealGalaxyPhotoMaterial(
  map: THREE.Texture,
  spinSpeed: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uSpinSpeed: { value: spinSpeed },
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
      uniform float uSpinSpeed;
      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.005) discard;
        vec2 p = vUv - 0.5;
        float r = length(p);

        // Living spiral wave & orbital flow around Andromeda's golden core
        float twistAngle = sin(uTime * uSpinSpeed) * 0.16 * exp(-r * 2.0);
        float c = cos(twistAngle);
        float s = sin(twistAngle);
        vec2 rotP = vec2(p.x * c - p.y * s, p.x * s + p.y * c);

        float zoom = 1.0 - 0.035 * sin(uTime * 0.45);
        vec2 uv = vec2(0.5 + rotP.x * 0.84 * zoom, 0.5 + rotP.y * 0.94 * zoom);
        vec3 rgb = texture2D(uMap, clamp(uv, 0.02, 0.98)).rgb;

        float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
        // Visible spiral luminosity wave flowing gently along the inclined spiral arms
        float armAngle = atan(p.y * 2.1, p.x);
        float armWave = 0.92 + 0.16 * sin(armAngle * 2.0 - r * 14.0 - uTime * 1.45) * smoothstep(0.06, 0.35, r);
        float corePulse = 1.0 + 0.14 * sin(uTime * 1.3) * exp(-r * r * 14.0);
        float starShimmer = 1.0 + 0.22 * sin(vUv.x * 52.0 + vUv.y * 38.0 + uTime * 3.1) * smoothstep(0.42, 0.9, luma);

        float edgeDist = length(vec2((vUv.x - 0.5) * 2.08, (vUv.y - 0.5) * 2.14));
        float edgeFade = 1.0 - smoothstep(0.44, 0.98, edgeDist);

        vec3 cleanCol = max(vec3(0.0), rgb - vec3(0.020)) * 1.18 * armWave * corePulse * starShimmer * edgeFade;
        gl_FragColor = vec4(cleanCol * uOpacity, uOpacity * edgeFade);
      }
    `,
  });
}

/**
 * Station 13 (Galaxias): Physically-inspired Relativistic Black Hole (Gargantua / M87*)
 * with pitch-black event horizon, razor-sharp Einstein photon ring, gravitationally lensed arches,
 * and fast swirling Doppler-beamed golden-amber plasma accretion disk.
 */
function createBlackHoleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.005) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 0.98) discard;

        float horizonR = 0.24;
        float shadow = 1.0 - smoothstep(horizonR - 0.015, horizonR + 0.018, r);
        float photonRing = exp(-pow((r - (horizonR + 0.024)) * 34.0, 2.0));

        vec2 lensP = vec2(p.x * 1.02, p.y * 1.08);
        float lensR = length(lensP);
        float lensAngle = atan(lensP.y, lensP.x);
        float lensSwirl = 0.58 + 0.42 * sin(lensAngle * 5.0 - uTime * 3.8 + lensR * 18.0);
        float lensedArch = exp(-pow((lensR - 0.31) * 14.0, 2.0)) * smoothstep(0.05, 0.38, abs(p.y)) * lensSwirl;

        vec2 diskP = vec2(p.x * 1.05, p.y * 5.4);
        float diskR = length(diskP);
        float diskAngle = atan(p.y * 4.0, p.x);
        float filament1 = 0.50 + 0.50 * sin(diskR * 28.0 - uTime * 5.2 + diskAngle * 3.0);
        float filament2 = 0.55 + 0.45 * cos(diskR * 46.0 - uTime * 6.8 - diskAngle * 5.0);
        float diskBand = exp(-pow(p.y * 13.5, 2.0)) * smoothstep(horizonR * 0.92, horizonR + 0.08, abs(p.x)) * (1.0 - smoothstep(0.45, 0.94, abs(p.x)));
        float frontDisk = exp(-pow((p.y + 0.02) * 18.0, 2.0)) * (1.0 - smoothstep(0.32, 0.92, abs(p.x)));
        float doppler = 0.70 + 0.52 * smoothstep(-0.6, 0.5, -p.x);
        float diskGlow = (diskBand * 0.85 + frontDisk * 0.98) * filament1 * filament2 * doppler;

        float totalGlow = photonRing * 1.38 + lensedArch * 0.82 + diskGlow * 1.50;
        vec3 hotCol = vec3(1.0, 0.96, 0.86);
        vec3 midCol = vec3(1.0, 0.62, 0.24);
        vec3 outerCol = vec3(0.72, 0.26, 0.12);
        vec3 glowCol = mix(outerCol, midCol, clamp(totalGlow * 0.7, 0.0, 1.0));
        glowCol = mix(glowCol, hotCol, clamp(pow(totalGlow, 1.6) * 0.58, 0.0, 1.0));

        float shadowAlpha = shadow * (1.0 - clamp(frontDisk * 1.2, 0.0, 1.0));
        float radialEnv = 1.0 - smoothstep(0.68, 0.98, r);
        float alpha = clamp(max(shadowAlpha, clamp(totalGlow * 0.82, 0.0, 1.0)) * radialEnv, 0.0, 1.0);
        if (alpha < 0.01) discard;

        vec3 finalCol = mix(glowCol * clamp(totalGlow, 0.0, 1.8), vec3(0.005, 0.004, 0.008), shadowAlpha * 0.92);
        gl_FragColor = vec4(finalCol, alpha * uOpacity);
      }
    `,
  });
}

function createSmallMoonMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: {
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        if (uOpacity < 0.005) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float core = 1.0 - smoothstep(0.28, 0.42, r);
        float halo = exp(-r * r * 6.0) * 0.55;
        float shade = 0.65 + 0.35 * smoothstep(-0.4, 0.5, dot(normalize(p + 0.001), normalize(vec2(-0.65, 0.5))));
        vec3 col = mix(uColor * shade, vec3(1.0, 0.98, 0.92), core * 0.45);
        gl_FragColor = vec4(col, clamp(core + halo, 0.0, 1.0) * uOpacity);
      }
    `,
  });
}

/**
 * True 3D Forward-Flying Deep-Space Starfield Volume!
 * Stars genuinely advance toward the viewer in 3D space (growing brighter & larger as they approach!)
 * driven by BOTH continuous elapsed time AND live user scroll progress!
 */
function createFlyingStarVolume(
  count: number,
  seed: number,
  withDiffractionSpikes: boolean
): {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
} {
  const rng = createRng(seed);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const mags = new Float32Array(count);

  const spectral = [
    new THREE.Color('#9ec4ff'),
    new THREE.Color('#d2e4ff'),
    new THREE.Color('#fffaf2'),
    new THREE.Color('#ffe0b0'),
    new THREE.Color('#ffad84'),
  ];

  // Spread across a wide 3D sky volume ahead of the camera so stars visibly stream past you!
  for (let i = 0; i < count; i++) {
    const x = (rng() * 2 - 1) * 240;
    const y = 18 + rng() * 195;
    const z = -rng() * 220; // wraps continuously across [-220 .. 0] in vertex shader
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const col = spectral[Math.floor(rng() * spectral.length)];
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;

    const brightRoll = rng();
    const mag =
      withDiffractionSpikes && brightRoll > 0.968
        ? 0.88 + rng() * 0.12
        : brightRoll > 0.82
          ? 0.46 + rng() * 0.36
          : Math.pow(rng(), 2.1) * 0.42;
    mags[i] = mag;
    sizes[i] = withDiffractionSpikes
      ? 1.8 + Math.pow(mag, 1.8) * 11.5
      : 1.4 + Math.pow(rng(), 2.6) * 4.4;
    phases[i] = rng() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aMag', new THREE.BufferAttribute(mags, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uTravelZ: { value: 0 },
      uSpikes: { value: withDiffractionSpikes ? 1.0 : 0.0 },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aMag;
      uniform float uTime;
      uniform float uTravelZ;
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vMag;
      varying float vDepthAlpha;

      void main() {
        vColor = aColor;
        vMag = aMag;
        vTwinkle = 0.65 + 0.35 * sin(uTime * (2.4 + aMag * 1.8) + aPhase);

        // Seamless forward 3D fly-through motion (z advances toward 0 and wraps back to -220)
        float wrappedZ = -mod(-(position.z) - uTravelZ + 22000.0, 220.0);
        // Keep stars well beyond the valley terrain while smoothly approaching from -220 -> -42
        float zPos = -42.0 + (wrappedZ / 220.0) * 178.0;
        // Fade gently at far entry (-220) and near exit (-42) so stars never pop
        float nearFade = smoothstep(-42.0, -76.0, zPos);
        float farFade = smoothstep(-220.0, -185.0, zPos);
        vDepthAlpha = nearFade * farFade;

        vec3 flyPos = vec3(position.x, position.y, zPos);
        vec4 mvPos = modelViewMatrix * vec4(flyPos, 1.0);
        gl_Position = projectionMatrix * mvPos;
        // Genuine perspective size growth as stars get closer!
        float perspBoost = clamp(150.0 / max(42.0, -mvPos.z), 0.72, 2.35);
        gl_PointSize = aSize * perspBoost;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uSpikes;
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vMag;
      varying float vDepthAlpha;
      void main() {
        float vis = uOpacity * vDepthAlpha;
        if (vis < 0.005) discard;
        vec2 uv = (gl_PointCoord - 0.5) * 2.0;
        float d = length(uv);
        if (d > 1.0) discard;
        float core = exp(-d * d * 18.0);
        float halo = exp(-d * d * 4.2) * (0.28 + vMag * 0.36);
        float spikeMask = uSpikes * smoothstep(0.84, 0.96, vMag);
        float sH = exp(-abs(uv.y) * 20.0) * exp(-abs(uv.x) * 2.8);
        float sV = exp(-abs(uv.x) * 20.0) * exp(-abs(uv.y) * 2.8);
        float spikes = (sH + sV) * spikeMask * 0.78;
        float energy = clamp(core * 1.48 + halo + spikes, 0.0, 1.85);
        vec3 col = mix(vColor, vec3(1.0, 0.99, 0.97), clamp(core * 0.75, 0.0, 1.0));
        gl_FragColor = vec4(col * energy * vTwinkle, vis * clamp(energy, 0.0, 1.0));
      }
    `,
  });

  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = -11;
  return { points, material };
}

/**
 * Station 12 (Meteoros y Cometas): 84 live 3D GPU-animated streaking Perseid meteors &
 * incandescent bolide fireballs across the full spherical sky width (-54° to +54°).
 */
function createLiveMeteorShower(): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
} {
  const count = 84;
  const rng = createRng(12082026);
  const quadPositions = new Float32Array(count * 4 * 3);
  const quadUvs = new Float32Array(count * 4 * 2);
  const aStart = new Float32Array(count * 4 * 3);
  const aDir = new Float32Array(count * 4 * 3);
  const aParams = new Float32Array(count * 4 * 4);
  const aStyle = new Float32Array(count * 4 * 3);
  const indices: number[] = [];

  const radiant = new THREE.Vector3(78, 162, -182);
  const startVec = new THREE.Vector3();
  const dirVec = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const az = (rng() * 2 - 1) * 54 * DEG2RAD;
    const el = (12 + rng() * 32) * DEG2RAD;
    const r = 174 + rng() * 18;
    startVec.set(
      r * Math.cos(el) * Math.sin(az),
      r * Math.sin(el),
      -r * Math.cos(el) * Math.cos(az)
    );

    dirVec.subVectors(startVec, radiant);
    dirVec.y -= 28 + rng() * 24;
    dirVec.x += (rng() - 0.5) * 32 - 20;
    dirVec.z *= 0.25;
    dirVec.normalize();

    const isBolide = i < 16;
    const period = isBolide ? 2.6 + rng() * 1.5 : 1.9 + rng() * 1.7;
    const phaseOffset = (i / count) * period + rng() * 0.25;
    const duration = isBolide ? 1.10 + rng() * 0.28 : 0.82 + rng() * 0.32;
    const trailLen = isBolide ? 42 + rng() * 24 : 24 + rng() * 18;
    const width = isBolide ? 0.98 + rng() * 0.36 : 0.46 + rng() * 0.26;
    const travelDist = isBolide ? 74 + rng() * 28 : 52 + rng() * 26;
    const tintRoll = rng();
    const colorTint = isBolide ? 2.0 : tintRoll < 0.42 ? 1.0 : 0.0;

    const baseV = i * 4;
    const corners: [number, number][] = [
      [0, -1],
      [1, -1],
      [1, 1],
      [0, 1],
    ];
    for (let c = 0; c < 4; c++) {
      const vi = baseV + c;
      quadPositions[vi * 3] = startVec.x;
      quadPositions[vi * 3 + 1] = startVec.y;
      quadPositions[vi * 3 + 2] = startVec.z;

      quadUvs[vi * 2] = corners[c][0];
      quadUvs[vi * 2 + 1] = corners[c][1];

      aStart[vi * 3] = startVec.x;
      aStart[vi * 3 + 1] = startVec.y;
      aStart[vi * 3 + 2] = startVec.z;

      aDir[vi * 3] = dirVec.x;
      aDir[vi * 3 + 1] = dirVec.y;
      aDir[vi * 3 + 2] = dirVec.z;

      aParams[vi * 4] = period;
      aParams[vi * 4 + 1] = phaseOffset;
      aParams[vi * 4 + 2] = duration;
      aParams[vi * 4 + 3] = trailLen;

      aStyle[vi * 3] = width;
      aStyle[vi * 3 + 1] = travelDist;
      aStyle[vi * 3 + 2] = colorTint;
    }

    indices.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(quadPositions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(quadUvs, 2));
  geo.setAttribute('aStart', new THREE.BufferAttribute(aStart, 3));
  geo.setAttribute('aDir', new THREE.BufferAttribute(aDir, 3));
  geo.setAttribute('aParams', new THREE.BufferAttribute(aParams, 4));
  geo.setAttribute('aStyle', new THREE.BufferAttribute(aStyle, 3));
  geo.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      attribute vec3 aStart;
      attribute vec3 aDir;
      attribute vec4 aParams;
      attribute vec3 aStyle;

      uniform float uTime;

      varying vec2 vUv;
      varying float vLife;
      varying float vTint;

      void main() {
        float period = aParams.x;
        float offset = aParams.y;
        float duration = aParams.z;
        float trailLen = aParams.w;

        float width = aStyle.x;
        float travelDist = aStyle.y;
        vTint = aStyle.z;

        float cycle = mod(uTime + offset, period);
        float t = clamp(cycle / duration, 0.0, 1.0);
        float isAlive = step(cycle, duration);

        vLife = isAlive * pow(sin(t * 3.14159265), 0.78);
        vUv = uv;

        vec3 dir = normalize(aDir);
        float headDist = t * travelDist;
        float curTrail = trailLen * (0.32 + 0.68 * sin(t * 3.14159265));
        vec3 headPos = aStart + dir * headDist;
        vec3 tailPos = headPos - dir * curTrail;

        vec3 basePos = mix(tailPos, headPos, uv.x);
        vec3 toViewer = normalize(-basePos);
        vec3 rawCross = cross(dir, toViewer);
        vec3 sideVec = length(rawCross) > 0.002 ? normalize(rawCross) : vec3(0.0, 1.0, 0.0);

        float taper = mix(0.08, 1.0, pow(uv.x, 1.25));
        vec3 finalPos = basePos + sideVec * (uv.y * width * taper * isAlive);

        gl_Position = projectionMatrix * modelViewMatrix * vec4(finalPos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vLife;
      varying float vTint;

      void main() {
        float vis = vLife * uOpacity;
        if (vis < 0.008) discard;

        float along = vUv.x;
        float across = abs(vUv.y);

        float coreLine = exp(-across * across * 24.0);
        float glowSheath = exp(-across * across * 4.8) * 0.42;
        float tailFade = smoothstep(0.0, 0.92, along) * pow(along, 2.0) * (1.0 - smoothstep(0.96, 1.0, along) * 0.45);

        float headDist = length(vec2((along - 0.955) * 14.0, across * 1.9));
        float comaHead = exp(-headDist * headDist * 2.8) * 1.85;

        vec3 tailCol = vec3(0.76, 0.86, 1.0);
        if (vTint > 1.5) {
          tailCol = mix(vec3(1.0, 0.58, 0.26), vec3(1.0, 0.92, 0.68), along);
        } else if (vTint > 0.5) {
          tailCol = mix(vec3(0.28, 0.92, 0.84), vec3(0.78, 1.0, 0.98), along);
        } else {
          tailCol = mix(vec3(0.60, 0.78, 1.0), vec3(1.0, 0.97, 0.92), along);
        }

        vec3 headCol = vec3(1.0, 0.99, 0.96);
        float intensity = (coreLine + glowSheath) * tailFade + comaHead;
        vec3 col = mix(tailCol, headCol, clamp(coreLine * along * 0.78 + comaHead * 0.72, 0.0, 1.0));

        gl_FragColor = vec4(col * intensity * vis, clamp(intensity * vis, 0.0, 1.0));
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -3;
  return { mesh, material };
}

export function createCosmicVault(
  maxAnisotropy: number
): CosmicVaultController {
  const group = new THREE.Group();
  group.visible = false;

  const loader = new THREE.TextureLoader();
  const texturesToDispose: THREE.Texture[] = [];
  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  const milkyWayTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.milkyway,
    maxAnisotropy
  );
  const saturnTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.saturn,
    maxAnisotropy
  );
  const earthTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.earth,
    maxAnisotropy
  );
  const jupiterTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.jupiter,
    maxAnisotropy
  );
  const marsTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.mars,
    maxAnisotropy
  );
  const moonTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.moon,
    maxAnisotropy
  );
  const starsPhotoTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.stars,
    maxAnisotropy
  );
  const nebulaCarinaTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.nebulaCarina,
    maxAnisotropy
  );
  const nebulaPillarsTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.nebulaPillars,
    maxAnisotropy
  );
  const cometTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.comet,
    maxAnisotropy
  );
  const galaxyAndromedaTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.galaxyAndromeda,
    maxAnisotropy
  );
  const galaxiesDeepFieldTex = loadPhotoTexture(
    loader,
    COSMOS_PHOTO_URLS.galaxiesDeepField,
    maxAnisotropy
  );

  texturesToDispose.push(
    milkyWayTex,
    saturnTex,
    earthTex,
    jupiterTex,
    marsTex,
    moonTex,
    starsPhotoTex,
    nebulaCarinaTex,
    nebulaPillarsTex,
    cometTex,
    galaxyAndromedaTex,
    galaxiesDeepFieldTex
  );

  // =========================================================================
  // GLOBAL 3D FLY-THROUGH STAR VOLUME + 118° PANORAMIC MILKY WAY BACKBONE
  // =========================================================================
  const flyingAmbientStars = createFlyingStarVolume(3200, 55821, false);
  group.add(flyingAmbientStars.points);
  geosToDispose.push(flyingAmbientStars.points.geometry);
  matsToDispose.push(flyingAmbientStars.material);

  const milkyWayGeo = createPanoramicSkyArcGeometry(210, -59, 59, 3, 47, 48, 18);
  const milkyWayMat = createPanoramicMilkyWayMaterial(milkyWayTex);
  const milkyWayMesh = new THREE.Mesh(milkyWayGeo, milkyWayMat);
  milkyWayMesh.renderOrder = -10;
  group.add(milkyWayMesh);
  geosToDispose.push(milkyWayGeo);
  matsToDispose.push(milkyWayMat);

  // =========================================================================
  // STATION 09: PLANETAS — Organic Staggered 3D Depth Flyby (ZERO flat horizontal row!)
  // =========================================================================
  const planetsGroup = new THREE.Group();
  group.add(planetsGroup);

  // Distant Far-Lower-Left Mars (small & deep for real 3D scale contrast!)
  const marsMat = createOrbPhotoMaterial(
    marsTex,
    0.425,
    new THREE.Color('#ff9d6b'),
    0.44,
    0.0014
  );
  const marsGeo = new THREE.PlaneGeometry(25, 25);
  const marsMesh = new THREE.Mesh(marsGeo, marsMat);
  marsMesh.renderOrder = -7;
  planetsGroup.add(marsMesh);

  // Mid-Foreground High-Left Earth + Actively Orbiting Real Full Moon
  const earthMat = createOrbPhotoMaterial(
    earthTex,
    0.445,
    new THREE.Color('#6ec0ff'),
    0.62,
    0.0032
  );
  const earthGeo = new THREE.PlaneGeometry(54, 54);
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  earthMesh.renderOrder = -6;
  planetsGroup.add(earthMesh);

  const moonMat = createOrbPhotoMaterial(
    moonTex,
    0.435,
    new THREE.Color('#e6dfd2'),
    0.24,
    0.0005
  );
  const moonGeo = new THREE.PlaneGeometry(14, 14);
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.renderOrder = -5;
  planetsGroup.add(moonMesh);

  // Deep Upper-Center-Right Jupiter + 2 Actively Orbiting Galilean Moons (Io & Europa)
  const jupiterMat = createOrbPhotoMaterial(
    jupiterTex,
    0.455,
    new THREE.Color('#f4c78d'),
    0.36,
    0.0044
  );
  const jupiterGeo = new THREE.PlaneGeometry(46, 46);
  const jupiterMesh = new THREE.Mesh(jupiterGeo, jupiterMat);
  jupiterMesh.renderOrder = -7;
  planetsGroup.add(jupiterMesh);

  const ioMat = createSmallMoonMaterial('#ffe28a');
  const europaMat = createSmallMoonMaterial('#cfe5ff');
  const galMoonGeo = new THREE.PlaneGeometry(4.6, 4.6);
  const ioMesh = new THREE.Mesh(galMoonGeo, ioMat);
  const europaMesh = new THREE.Mesh(galMoonGeo, europaMat);
  ioMesh.renderOrder = -6;
  europaMesh.renderOrder = -6;
  planetsGroup.add(ioMesh, europaMesh);

  // Hero Foreground Lower-Right Giant Saturn (huge, tilted, looming closer as you scroll!)
  const saturnMat = createSaturnPhotoMaterial(saturnTex);
  const saturnGeo = new THREE.PlaneGeometry(118, 66.4);
  const saturnMesh = new THREE.Mesh(saturnGeo, saturnMat);
  saturnMesh.renderOrder = -5;
  planetsGroup.add(saturnMesh);

  // Active Great Comet sweeping continuously diagonally across the planetary sky!
  const planetCometMat = createRealCometMaterial(cometTex, false);
  const planetCometGeo = new THREE.PlaneGeometry(78, 43.8);
  const planetCometMesh = new THREE.Mesh(planetCometGeo, planetCometMat);
  planetCometMesh.renderOrder = -8;
  planetsGroup.add(planetCometMesh);

  geosToDispose.push(
    marsGeo,
    earthGeo,
    moonGeo,
    jupiterGeo,
    galMoonGeo,
    saturnGeo,
    planetCometGeo
  );
  matsToDispose.push(
    marsMat,
    earthMat,
    moonMat,
    jupiterMat,
    ioMat,
    europaMat,
    saturnMat,
    planetCometMat
  );

  // =========================================================================
  // STATION 10: ESTRELLAS — 3D Forward-Flying Spectral Starfield + Zooming Milky Way & Pleiades
  // =========================================================================
  const starsGroup = new THREE.Group();
  group.add(starsGroup);

  const stellarField = createFlyingStarVolume(4600, 91042, true);
  starsGroup.add(stellarField.points);
  geosToDispose.push(stellarField.points.geometry);
  matsToDispose.push(stellarField.material);

  const starsPhotoMatLeft = createRealStarsPhotoMaterial(starsPhotoTex);
  const starsPhotoGeoLeft = new THREE.PlaneGeometry(168, 94.5);
  const starsPhotoMeshLeft = new THREE.Mesh(
    starsPhotoGeoLeft,
    starsPhotoMatLeft
  );
  starsPhotoMeshLeft.renderOrder = -7;
  starsGroup.add(starsPhotoMeshLeft);

  const starsPhotoMatRight = createRealStarsPhotoMaterial(starsPhotoTex);
  const starsPhotoGeoRight = new THREE.PlaneGeometry(132, 74.2);
  const starsPhotoMeshRight = new THREE.Mesh(
    starsPhotoGeoRight,
    starsPhotoMatRight
  );
  starsPhotoMeshRight.renderOrder = -7;
  starsGroup.add(starsPhotoMeshRight);

  geosToDispose.push(starsPhotoGeoLeft, starsPhotoGeoRight);
  matsToDispose.push(starsPhotoMatLeft, starsPhotoMatRight);

  // 6 Iconic Real-Sky Astronomical Constellations (Orion, Ursa Major, Cassiopeia, Cygnus, Scorpius, Crux)
  // with luminous star-chart connection lines and true spectral-colored principal stars (Betelgeuse, Rigel, Antares, Deneb, Albireo, Acrux)
  const constellationStarPositions: number[] = [];
  const constellationStarColors: number[] = [];
  const constellationStarMags: number[] = [];
  const constellationStarOrder: number[] = [];
  const constellationLinePositions: number[] = [];
  const constellationLineEnds: number[] = [];
  const constellationLineOrder: number[] = [];

  const skyVec = (azDeg: number, elDeg: number, r = 186): THREE.Vector3 => {
    const az = azDeg * DEG2RAD;
    const el = elDeg * DEG2RAD;
    const cosEl = Math.cos(el);
    return new THREE.Vector3(
      r * cosEl * Math.sin(az),
      r * Math.sin(el),
      -r * cosEl * Math.cos(az)
    );
  };

  interface ConstellationSpec {
    order: number;
    stars: Array<{ az: number; el: number; color: string; mag: number }>;
    edges: Array<[number, number]>;
  }

  const constellationSpecs: ConstellationSpec[] = [
    // 1. ORIÓN (El Cazador + Cinturón de las Tres Marías: Alnitak, Alnilam, Mintaka, Betelgeuse, Rigel, Bellatrix, Saiph)
    {
      order: 0.0,
      stars: [
        { az: -13.5, el: 31.5, color: '#ff8a4c', mag: 1.0 }, // 0: Betelgeuse (red supergiant)
        { az: -20.5, el: 30.2, color: '#a8d0ff', mag: 0.88 }, // 1: Bellatrix (blue-white giant)
        { az: -17.0, el: 34.4, color: '#cce4ff', mag: 0.72 }, // 2: Meissa (head)
        { az: -15.4, el: 24.4, color: '#9ecaff', mag: 0.94 }, // 3: Alnitak (Belt East)
        { az: -17.1, el: 25.0, color: '#a4ceff', mag: 0.96 }, // 4: Alnilam (Belt Center)
        { az: -18.8, el: 25.6, color: '#aad2ff', mag: 0.92 }, // 5: Mintaka (Belt West)
        { az: -14.2, el: 17.8, color: '#b4d6ff', mag: 0.84 }, // 6: Saiph
        { az: -21.2, el: 18.6, color: '#8ec0ff', mag: 1.0 }, // 7: Rigel (blue supergiant)
        { az: -24.5, el: 26.8, color: '#d6e8ff', mag: 0.68 }, // 8: Pi3 Orionis (Bow mid)
        { az: -23.8, el: 30.4, color: '#cfe4ff', mag: 0.64 }, // 9: Pi2 Orionis (Bow top)
        { az: -23.9, el: 23.2, color: '#cfe4ff', mag: 0.64 }, // 10: Pi4 Orionis (Bow bottom)
      ],
      edges: [
        [0, 2], [2, 1], [0, 1],
        [0, 3], [1, 5],
        [3, 4], [4, 5],
        [3, 6], [5, 7], [6, 7],
        [1, 8], [9, 8], [8, 10],
      ],
    },
    // 2. OSA MAYOR / URSA MAJOR (El Carro / Big Dipper: Dubhe, Merak, Phecda, Megrez, Alioth, Mizar, Alkaid)
    {
      order: 0.16,
      stars: [
        { az: -41.5, el: 37.5, color: '#ffd088', mag: 0.95 }, // 0: Dubhe
        { az: -40.2, el: 32.8, color: '#d8e8ff', mag: 0.88 }, // 1: Merak
        { az: -34.6, el: 31.8, color: '#dceaff', mag: 0.86 }, // 2: Phecda
        { az: -34.2, el: 36.2, color: '#e4efff', mag: 0.78 }, // 3: Megrez
        { az: -30.5, el: 37.8, color: '#eaf2ff', mag: 0.94 }, // 4: Alioth
        { az: -27.2, el: 38.6, color: '#d6e6ff', mag: 0.92 }, // 5: Mizar
        { az: -23.4, el: 36.4, color: '#9ec8ff', mag: 0.94 }, // 6: Alkaid
      ],
      edges: [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [3, 4], [4, 5], [5, 6],
      ],
    },
    // 3. CASIOPEA (La Reina / W-Asterism: Schedar, Caph, Gamma Cas, Ruchbah, Segin)
    {
      order: 0.34,
      stars: [
        { az: -6.8, el: 39.5, color: '#ffc478', mag: 0.92 }, // 0: Schedar
        { az: -9.8, el: 42.8, color: '#fff0d2', mag: 0.88 }, // 1: Caph
        { az: -2.4, el: 41.6, color: '#94c4ff', mag: 0.95 }, // 2: Gamma Cas
        { az: 1.4, el: 38.4, color: '#d8e8ff', mag: 0.84 }, // 3: Ruchbah
        { az: 5.2, el: 41.2, color: '#b4d4ff', mag: 0.80 }, // 4: Segin
      ],
      edges: [
        [1, 0], [0, 2], [2, 3], [3, 4],
      ],
    },
    // 4. CISNE / CYGNUS (Cruz del Norte: Deneb, Sadr, Gienah, Delta Cygni, Albireo)
    {
      order: 0.52,
      stars: [
        { az: 16.5, el: 38.0, color: '#c4deff', mag: 1.0 }, // 0: Deneb (Alpha Cygni)
        { az: 14.8, el: 32.5, color: '#ffefc2', mag: 0.90 }, // 1: Sadr (Center)
        { az: 11.4, el: 24.8, color: '#ffbe62', mag: 0.88 }, // 2: Albireo (Beak)
        { az: 9.2, el: 34.2, color: '#cbe2ff', mag: 0.84 }, // 3: Delta Cygni (Left wing)
        { az: 20.6, el: 30.4, color: '#ffd086', mag: 0.86 }, // 4: Gienah (Right wing)
      ],
      edges: [
        [0, 1], [1, 2],
        [3, 1], [1, 4],
      ],
    },
    // 5. ESCORPIO / SCORPIUS (Antares, Graffias, Dschubba, Sargas, Shaula)
    {
      order: 0.68,
      stars: [
        { az: 27.5, el: 27.5, color: '#b2d4ff', mag: 0.84 }, // 0: Graffias
        { az: 26.8, el: 24.5, color: '#b8d6ff', mag: 0.86 }, // 1: Dschubba
        { az: 27.8, el: 21.2, color: '#cbe2ff', mag: 0.80 }, // 2: Pi Scorpii
        { az: 30.6, el: 23.8, color: '#ff6e3e', mag: 1.0 }, // 3: Antares (Alpha Scorpii heart)
        { az: 33.8, el: 19.6, color: '#d8e8ff', mag: 0.82 }, // 4: Epsilon Scorpii
        { az: 36.6, el: 15.2, color: '#ffe0a2', mag: 0.88 }, // 5: Sargas
        { az: 40.4, el: 16.4, color: '#cae0ff', mag: 0.82 }, // 6: Girtab
        { az: 41.2, el: 19.8, color: '#96c6ff', mag: 0.96 }, // 7: Shaula (Stinger)
      ],
      edges: [
        [0, 1], [1, 2], [1, 3],
        [3, 4], [4, 5], [5, 6], [6, 7],
      ],
    },
    // 6. CRUZ DEL SUR / CRUX (Acrux, Mimosa, Gacrux, Imai)
    {
      order: 0.84,
      stars: [
        { az: -1.8, el: 24.2, color: '#ff9256', mag: 0.92 }, // 0: Gacrux (Top red giant)
        { az: -1.2, el: 15.6, color: '#94c4ff', mag: 0.98 }, // 1: Acrux (Bottom blue giant)
        { az: -4.6, el: 20.4, color: '#9ec8ff', mag: 0.94 }, // 2: Mimosa (Left)
        { az: 1.8, el: 19.8, color: '#c8e0ff', mag: 0.82 }, // 3: Imai (Right)
      ],
      edges: [
        [0, 1], [2, 3],
      ],
    },
  ];

  const tmpCol = new THREE.Color();
  for (const cSpec of constellationSpecs) {
    const pts = cSpec.stars.map((s) => skyVec(s.az, s.el, 186));
    for (let i = 0; i < cSpec.stars.length; i++) {
      const s = cSpec.stars[i];
      const p = pts[i];
      constellationStarPositions.push(p.x, p.y, p.z);
      tmpCol.set(s.color);
      constellationStarColors.push(tmpCol.r, tmpCol.g, tmpCol.b);
      constellationStarMags.push(s.mag);
      constellationStarOrder.push(cSpec.order);
    }
    for (const [ia, ib] of cSpec.edges) {
      const pa = pts[ia];
      const pb = pts[ib];
      constellationLinePositions.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
      constellationLineEnds.push(0.0, 1.0);
      constellationLineOrder.push(cSpec.order, cSpec.order);
    }
  }

  const constellationLinesGeo = new THREE.BufferGeometry();
  constellationLinesGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(constellationLinePositions, 3)
  );
  constellationLinesGeo.setAttribute(
    'aEnd',
    new THREE.Float32BufferAttribute(constellationLineEnds, 1)
  );
  constellationLinesGeo.setAttribute(
    'aOrder',
    new THREE.Float32BufferAttribute(constellationLineOrder, 1)
  );

  const constellationLinesMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uApproach: { value: 0 },
    },
    vertexShader: `
      attribute float aEnd;
      attribute float aOrder;
      varying float vEnd;
      varying float vOrder;
      void main() {
        vEnd = aEnd;
        vOrder = aOrder;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uTime;
      uniform float uApproach;
      varying float vEnd;
      varying float vOrder;

      void main() {
        if (uOpacity < 0.005) discard;
        // Progressive constellation chart illumination as the traveler sails through Station 10
        float reveal = smoothstep(vOrder * 0.45 - 0.15, vOrder * 0.45 + 0.35, uApproach + 0.35);
        // Leave a subtle astronomical chart gap right around each star vertex (vEnd near 0 or 1)
        float starGap = smoothstep(0.04, 0.16, vEnd) * (1.0 - smoothstep(0.84, 0.96, vEnd));
        float shimmer = 0.76 + 0.24 * sin(uTime * 2.1 + vOrder * 12.0 + vEnd * 3.14159);
        float alpha = uOpacity * reveal * starGap * shimmer * 0.56;
        if (alpha < 0.005) discard;
        vec3 lineCol = mix(vec3(0.38, 0.74, 1.0), vec3(0.76, 0.92, 1.0), sin(vEnd * 3.14159));
        gl_FragColor = vec4(lineCol * alpha * 1.25, alpha);
      }
    `,
  });
  const constellationLinesMesh = new THREE.LineSegments(
    constellationLinesGeo,
    constellationLinesMat
  );
  constellationLinesMesh.frustumCulled = false;
  constellationLinesMesh.renderOrder = -6;
  starsGroup.add(constellationLinesMesh);

  const constellationStarsGeo = new THREE.BufferGeometry();
  constellationStarsGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(constellationStarPositions, 3)
  );
  constellationStarsGeo.setAttribute(
    'aColor',
    new THREE.Float32BufferAttribute(constellationStarColors, 3)
  );
  constellationStarsGeo.setAttribute(
    'aMag',
    new THREE.Float32BufferAttribute(constellationStarMags, 1)
  );
  constellationStarsGeo.setAttribute(
    'aOrder',
    new THREE.Float32BufferAttribute(constellationStarOrder, 1)
  );

  const constellationStarsMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uApproach: { value: 0 },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aMag;
      attribute float aOrder;
      uniform float uTime;
      uniform float uApproach;
      varying vec3 vColor;
      varying float vMag;
      varying float vReveal;

      void main() {
        vColor = aColor;
        vMag = aMag;
        vReveal = smoothstep(aOrder * 0.42 - 0.20, aOrder * 0.42 + 0.30, uApproach + 0.38);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float pulse = 0.92 + 0.08 * sin(uTime * 2.8 + aOrder * 19.0 + aMag * 11.0);
        gl_PointSize = (11.0 + aMag * 15.0) * pulse * (0.88 + uApproach * 0.24);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vMag;
      varying float vReveal;

      void main() {
        float a = uOpacity * vReveal;
        if (a < 0.005) discard;
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Brilliant Airy star core + spectral corona + razor-sharp 4-point telescopic diffraction spikes
        float core = exp(-r * r * 16.0);
        float halo = exp(-r * r * 3.8) * 0.58;
        float spikeH = exp(-abs(p.y) * 24.0) * exp(-abs(p.x) * 3.2);
        float spikeV = exp(-abs(p.x) * 24.0) * exp(-abs(p.y) * 3.2);
        float spikes = (spikeH + spikeV) * (0.45 + vMag * 0.48);

        float intensity = (core * 1.65 + halo + spikes) * a;
        vec3 col = mix(vColor, vec3(1.0, 0.99, 0.96), clamp(core * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(col * intensity, clamp(intensity, 0.0, 1.0));
      }
    `,
  });
  const constellationStarsPoints = new THREE.Points(
    constellationStarsGeo,
    constellationStarsMat
  );
  constellationStarsPoints.frustumCulled = false;
  constellationStarsPoints.renderOrder = -5;
  starsGroup.add(constellationStarsPoints);

  geosToDispose.push(constellationLinesGeo, constellationStarsGeo);
  matsToDispose.push(constellationLinesMat, constellationStarsMat);

  // =========================================================================
  // STATION 11: NEBULOSAS — Volumetric 3-Depth Fly-Into Nebulae (Billowing Gas + Scroll Expansion!)
  // =========================================================================
  const nebulaeGroup = new THREE.Group();
  group.add(nebulaeGroup);

  // Depth Layer 1 (Background): Wide Pillars of Creation & Cyan/Magenta Veil Nebula
  const nebulaPillarsGeo = createPanoramicSkyArcGeometry(
    204,
    -58,
    28,
    3,
    46,
    40,
    18
  );
  const nebulaPillarsMat = createPanoramicNebulaMaterial(
    nebulaPillarsTex,
    0.58,
    0.022,
    0.10,
    0.26,
    0.11,
    0.94
  );
  const nebulaPillarsMesh = new THREE.Mesh(nebulaPillarsGeo, nebulaPillarsMat);
  nebulaPillarsMesh.renderOrder = -8;
  nebulaeGroup.add(nebulaPillarsMesh);

  // Depth Layer 2 (Mid-Foreground): Carina Cosmic Cliffs & Orion Nebula flowing in counter-current
  const nebulaCarinaGeo = createPanoramicSkyArcGeometry(
    196,
    -26,
    58,
    3,
    46,
    40,
    18
  );
  const nebulaCarinaMat = createPanoramicNebulaMaterial(
    nebulaCarinaTex,
    -0.52,
    0.025,
    0.26,
    0.10,
    0.04,
    0.96
  );
  const nebulaCarinaMesh = new THREE.Mesh(nebulaCarinaGeo, nebulaCarinaMat);
  nebulaCarinaMesh.renderOrder = -7;
  nebulaeGroup.add(nebulaCarinaMesh);

  // Depth Layer 3 (Foreground Translucent Gas Wisps): Expands fastest on scroll so you fly INSIDE the nebula!
  const nebulaForegroundGeo = createPanoramicSkyArcGeometry(
    184,
    -56,
    56,
    5,
    46,
    36,
    14
  );
  const nebulaForegroundMat = createPanoramicNebulaMaterial(
    nebulaPillarsTex,
    0.78,
    0.032,
    0.18,
    0.18,
    0.12,
    0.92
  );
  const nebulaForegroundMesh = new THREE.Mesh(
    nebulaForegroundGeo,
    nebulaForegroundMat
  );
  nebulaForegroundMesh.renderOrder = -6;
  nebulaeGroup.add(nebulaForegroundMesh);

  geosToDispose.push(nebulaPillarsGeo, nebulaCarinaGeo, nebulaForegroundGeo);
  matsToDispose.push(nebulaPillarsMat, nebulaCarinaMat, nebulaForegroundMat);

  // =========================================================================
  // STATION 12: METEOROS Y COMETAS — 3 Clean Photorealistic Comets + 84 Crisp Live 3D Shooting Stars
  // (No static spindle-flash backdrop — pure crisp night sky & Milky Way!)
  // =========================================================================
  const meteorsGroup = new THREE.Group();
  group.add(meteorsGroup);

  const cometHeroMat = createRealCometMaterial(cometTex, false);
  const cometHeroGeo = new THREE.PlaneGeometry(132, 74.2);
  const cometHeroMesh = new THREE.Mesh(cometHeroGeo, cometHeroMat);
  cometHeroMesh.renderOrder = -6;
  meteorsGroup.add(cometHeroMesh);

  const cometRightMat = createRealCometMaterial(cometTex, true);
  const cometRightGeo = new THREE.PlaneGeometry(92, 51.8);
  const cometRightMesh = new THREE.Mesh(cometRightGeo, cometRightMat);
  cometRightMesh.renderOrder = -6;
  meteorsGroup.add(cometRightMesh);

  const cometHighMat = createRealCometMaterial(cometTex, false);
  const cometHighGeo = new THREE.PlaneGeometry(66, 37.2);
  const cometHighMesh = new THREE.Mesh(cometHighGeo, cometHighMat);
  cometHighMesh.renderOrder = -7;
  meteorsGroup.add(cometHighMesh);

  const liveMeteorShower = createLiveMeteorShower();
  meteorsGroup.add(liveMeteorShower.mesh);

  geosToDispose.push(
    cometHeroGeo,
    cometRightGeo,
    cometHighGeo,
    liveMeteorShower.mesh.geometry
  );
  matsToDispose.push(
    cometHeroMat,
    cometRightMat,
    cometHighMat,
    liveMeteorShower.material
  );

  // =========================================================================
  // STATION 13: GALAXIAS — Organic Diagonal 3D Deep-Space Vista (NO horizontal row!)
  // =========================================================================
  const galaxiesGroup = new THREE.Group();
  group.add(galaxiesGroup);

  // Subtle deep-field center galaxy cluster arc behind the hero galaxies
  const deepFieldCenterGeo = createPanoramicSkyArcGeometry(
    208,
    -58,
    58,
    3,
    46,
    42,
    16
  );
  const deepFieldCenterMat = createCroppedGalaxyMaterial(
    galaxiesDeepFieldTex,
    0.26,
    0.74,
    0.14,
    0.86,
    0.22
  );
  const deepFieldCenterMesh = new THREE.Mesh(
    deepFieldCenterGeo,
    deepFieldCenterMat
  );
  deepFieldCenterMesh.renderOrder = -9;
  galaxiesGroup.add(deepFieldCenterMesh);

  // Far Upper-Left: Independently Spinning Face-On Whirlpool Galaxy (M51) + Companion NGC 5195!
  const whirlpoolMat = createCroppedGalaxyMaterial(
    galaxiesDeepFieldTex,
    0.0,
    0.34,
    0.12,
    0.88,
    0.65
  );
  const whirlpoolGeo = new THREE.PlaneGeometry(78, 78);
  const whirlpoolMesh = new THREE.Mesh(whirlpoolGeo, whirlpoolMat);
  whirlpoolMesh.renderOrder = -7;
  galaxiesGroup.add(whirlpoolMesh);

  // Hero Upper-Center-Diagonal: Monumental Hubble Andromeda Galaxy (M31) visibly swirling & approaching!
  const galaxyAndromedaMat = createRealGalaxyPhotoMaterial(
    galaxyAndromedaTex,
    0.58
  );
  const galaxyAndromedaGeo = new THREE.PlaneGeometry(176, 99);
  const galaxyAndromedaMesh = new THREE.Mesh(
    galaxyAndromedaGeo,
    galaxyAndromedaMat
  );
  galaxyAndromedaMesh.renderOrder = -6;
  galaxiesGroup.add(galaxyAndromedaMesh);

  // Foreground Lower-Right: Tilted Iconic Edge-On Sombrero Galaxy (M104) approaching close on the right!
  const sombreroMat = createCroppedGalaxyMaterial(
    galaxiesDeepFieldTex,
    0.66,
    1.0,
    0.12,
    0.88,
    0.35
  );
  const sombreroGeo = new THREE.PlaneGeometry(108, 74);
  const sombreroMesh = new THREE.Mesh(sombreroGeo, sombreroMat);
  sombreroMesh.renderOrder = -5;
  galaxiesGroup.add(sombreroMesh);

  // High Upper-Right: Relativistic Gravitational-Lensed Black Hole (Gargantua) rapidly swirling!
  const blackHoleMat = createBlackHoleMaterial();
  const blackHoleGeo = new THREE.PlaneGeometry(44, 44);
  const blackHoleMesh = new THREE.Mesh(blackHoleGeo, blackHoleMat);
  blackHoleMesh.renderOrder = -6;
  galaxiesGroup.add(blackHoleMesh);

  geosToDispose.push(
    deepFieldCenterGeo,
    whirlpoolGeo,
    galaxyAndromedaGeo,
    sombreroGeo,
    blackHoleGeo
  );
  matsToDispose.push(
    deepFieldCenterMat,
    whirlpoolMat,
    galaxyAndromedaMat,
    sombreroMat,
    blackHoleMat
  );

  return {
    group,
    update: (
      cameraPos: THREE.Vector3,
      stages: CosmicStageWeights,
      elapsed: number,
      progress = 0
    ) => {
      const overall = clamp01(stages.overall);
      const visible = overall > 0.004;
      group.visible = visible;
      if (!visible) return;

      group.position.copy(cameraPos);

      const planetsW = clamp01(stages.planets);
      const starsW = clamp01(stages.stars);
      const nebulaeW = clamp01(stages.nebulae);
      const meteorsW = clamp01(stages.meteors);
      const galaxiesW = clamp01(stages.galaxies);

      // Compute loop-normalized scroll position [0..1300) for smooth scroll-driven 3D approach!
      const loopProg =
        ((progress % VALLEY_LOOP_LENGTH) + VALLEY_LOOP_LENGTH) %
        VALLEY_LOOP_LENGTH;

      // Station 10 (876..986): Starry Night & Real Constellations right after the Sunset hides!
      // Station 11 (976..1086): Planets slowly emerging out of the starry night!
      const starsT = stationApproach(loopProg, 876, 986);
      const planetsT = stationApproach(loopProg, 976, 1086);
      const nebulaeT = stationApproach(loopProg, 1076, 1186);
      const meteorsT = stationApproach(loopProg, 1176, 1286);
      const galaxiesT = stationApproach(loopProg, 1276, 1386);

      // 3D Forward-Flying Ambient Star Volume driven by BOTH elapsed time AND live user scroll!
      const starTravel = elapsed * 14.0 + progress * 2.4;
      flyingAmbientStars.material.uniforms.uOpacity.value =
        overall * Math.min(1.0, 0.68 + starsW * 0.32 + planetsW * 0.24);
      flyingAmbientStars.material.uniforms.uTime.value = elapsed;
      flyingAmbientStars.material.uniforms.uTravelZ.value = starTravel;

      const milkyWayOpacity =
        overall *
        Math.min(
          1.0,
          0.34 +
            starsW * 0.66 +
            planetsW * 0.36 +
            nebulaeW * 0.14 +
            meteorsW * 0.22 +
            galaxiesW * 0.16
        );
      milkyWayMesh.visible = milkyWayOpacity > 0.005;
      milkyWayMat.uniforms.uOpacity.value = milkyWayOpacity;
      milkyWayMat.uniforms.uTime.value = elapsed;
      // Subtle scroll zoom on Milky Way backdrop across stations
      const mwZoom =
        0.96 +
        starsT * starsW * 0.34 +
        planetsT * planetsW * 0.16 +
        galaxiesT * galaxiesW * 0.20;
      milkyWayMat.uniforms.uZoom.value = mwZoom;

      // =====================================================================
      // STATION 10: PLANETAS — Slow, Graceful Reveal Out of the Starry Night + 3D Flyby!
      // =====================================================================
      // Smooth ease-in curve so the planets appear slowly and majestically as you enter Station 10 from the starry night
      const slowPlanetsW = Math.pow(planetsW, 1.38);
      planetsGroup.visible = slowPlanetsW > 0.004;
      if (planetsGroup.visible) {
        marsMat.uniforms.uOpacity.value = slowPlanetsW;
        marsMat.uniforms.uTime.value = elapsed;
        earthMat.uniforms.uOpacity.value = slowPlanetsW;
        earthMat.uniforms.uTime.value = elapsed;
        moonMat.uniforms.uOpacity.value = slowPlanetsW;
        moonMat.uniforms.uTime.value = elapsed;
        jupiterMat.uniforms.uOpacity.value = slowPlanetsW;
        jupiterMat.uniforms.uTime.value = elapsed;
        ioMat.uniforms.uOpacity.value = slowPlanetsW * 0.96;
        europaMat.uniforms.uOpacity.value = slowPlanetsW * 0.92;
        saturnMat.uniforms.uOpacity.value = slowPlanetsW;
        saturnMat.uniforms.uTime.value = elapsed;
        planetCometMat.uniforms.uOpacity.value = slowPlanetsW * 0.78;
        planetCometMat.uniforms.uTime.value = elapsed;

        // 1. Distant Far-Lower-Left Mars (deep horizon scale -> gently grows on scroll)
        const marsScale = 0.78 + planetsT * 0.46;
        placeOnSkyDome(
          marsMesh,
          -34 - planetsT * 7.5 + Math.sin(elapsed * 0.32) * 1.4,
          15.5 - planetsT * 1.2 + Math.cos(elapsed * 0.26) * 0.9,
          202,
          Math.sin(elapsed * 0.24) * 0.09,
          marsScale
        );

        // 2. Mid-Foreground High-Left Earth (looms dramatically closer & larger on scroll!)
        const earthScale = 0.74 + planetsT * 0.72;
        const earthAz = -17.5 - planetsT * 8.5 + Math.cos(elapsed * 0.28) * 1.3;
        const earthEl = 29.0 + planetsT * 3.8 + Math.sin(elapsed * 0.30) * 1.1;
        placeOnSkyDome(
          earthMesh,
          earthAz,
          earthEl,
          176,
          Math.sin(elapsed * 0.22) * 0.08,
          earthScale
        );

        // Real Full Moon visibly orbiting in a lively inclined elliptical path around Earth!
        const moonAngle = elapsed * 0.58 + 0.55 + planetsT * 1.4;
        const moonOrbitScale = earthScale * (0.94 + Math.sin(moonAngle) * 0.16);
        placeOnSkyDome(
          moonMesh,
          earthAz + Math.cos(moonAngle) * 10.8 * earthScale,
          earthEl + Math.sin(moonAngle) * 5.6 * earthScale + 2.2,
          171 + Math.sin(moonAngle) * 6.5,
          0,
          moonOrbitScale
        );

        // 3. Deep Upper-Center-Right Jupiter (high elevation, clearly deeper than Saturn/Earth!)
        const jupScale = 0.76 + planetsT * 0.54;
        const jupAz = 4.5 + planetsT * 5.0 + Math.sin(elapsed * 0.25) * 1.2;
        const jupEl = 34.0 + planetsT * 3.2 + Math.cos(elapsed * 0.27) * 0.9;
        placeOnSkyDome(
          jupiterMesh,
          jupAz,
          jupEl,
          196,
          -0.11 + Math.sin(elapsed * 0.20) * 0.06,
          jupScale
        );

        const ioAngle = elapsed * 0.95 + 0.9;
        placeOnSkyDome(
          ioMesh,
          jupAz + Math.cos(ioAngle) * 9.5 * jupScale,
          jupEl + Math.sin(ioAngle) * 3.0 * jupScale - 0.8,
          191 + Math.sin(ioAngle) * 4.0,
          0,
          jupScale
        );
        const europaAngle = elapsed * 0.58 + 3.6;
        placeOnSkyDome(
          europaMesh,
          jupAz + Math.cos(europaAngle) * 12.6 * jupScale,
          jupEl + Math.sin(europaAngle) * 3.8 * jupScale + 0.8,
          192 + Math.sin(europaAngle) * 4.0,
          0,
          jupScale
        );

        // 4. Hero Foreground Lower-Right Giant Saturn (dramatically closer & sweeping past right flank as you scroll!)
        const saturnScale = 0.76 + planetsT * 0.78;
        placeOnSkyDome(
          saturnMesh,
          24.0 + planetsT * 11.5 + Math.cos(elapsed * 0.30) * 1.5,
          20.5 - planetsT * 3.2 + Math.sin(elapsed * 0.26) * 1.1,
          168,
          -0.30 + Math.sin(elapsed * 0.38) * 0.09,
          saturnScale
        );

        // 5. Active Great Comet gliding accurately HEAD-FIRST (upper-left) across the planetary sky!
        const cometCycle = ((elapsed * 0.042 + planetsT * 0.35) % 1 + 1) % 1;
        const cometAz = 24 - cometCycle * 48;
        const cometEl = 27.5 + cometCycle * 13.5;
        const cometFade = Math.sin(cometCycle * Math.PI);
        planetCometMat.uniforms.uOpacity.value = slowPlanetsW * 0.88 * cometFade;
        placeOnSkyDome(
          planetCometMesh,
          cometAz,
          cometEl,
          194,
          0.0,
          0.84 + planetsT * 0.42
        );
      }

      // =====================================================================
      // STATION 09: NOCHE ESTRELLADA Y CONSTELACIONES REALES (with soft carryover into Station 10!)
      // =====================================================================
      const starryNightCarry = Math.max(starsW, planetsW * 0.28);
      starsGroup.visible = starryNightCarry > 0.004;
      if (starsGroup.visible) {
        stellarField.material.uniforms.uOpacity.value = starryNightCarry * 0.98;
        stellarField.material.uniforms.uTime.value = elapsed;
        stellarField.material.uniforms.uTravelZ.value =
          elapsed * 26.0 + progress * 4.2;

        const pleiadesScaleL = 0.78 + starsT * 0.62;
        starsPhotoMatLeft.uniforms.uOpacity.value = starsW * 0.94;
        starsPhotoMatLeft.uniforms.uTime.value = elapsed;
        placeOnSkyDome(
          starsPhotoMeshLeft,
          -14 - starsT * 9.0 + Math.sin(elapsed * 0.24) * 1.6,
          25.5 + starsT * 4.0 + Math.cos(elapsed * 0.20) * 1.0,
          194,
          0.10 + Math.sin(elapsed * 0.18) * 0.07,
          pleiadesScaleL
        );

        const pleiadesScaleR = 0.74 + starsT * 0.58;
        starsPhotoMatRight.uniforms.uOpacity.value = starsW * 0.82;
        starsPhotoMatRight.uniforms.uTime.value = elapsed + 7.5;
        placeOnSkyDome(
          starsPhotoMeshRight,
          21 + starsT * 8.5 + Math.cos(elapsed * 0.22) * 1.5,
          30.5 - starsT * 3.5 + Math.sin(elapsed * 0.19) * 1.0,
          198,
          -0.46 + Math.cos(elapsed * 0.16) * 0.07,
          pleiadesScaleR
        );

        // Animate 6 Real-Sky Astronomical Constellations & star-chart lines zooming gently on scroll
        const constelApproach = starsW > 0.05 ? starsT : 1.0;
        constellationLinesMat.uniforms.uOpacity.value = Math.max(starsW, planetsW * 0.22);
        constellationLinesMat.uniforms.uTime.value = elapsed;
        constellationLinesMat.uniforms.uApproach.value = constelApproach;
        constellationStarsMat.uniforms.uOpacity.value = Math.max(starsW, planetsW * 0.30);
        constellationStarsMat.uniforms.uTime.value = elapsed;
        constellationStarsMat.uniforms.uApproach.value = constelApproach;
        const constelScale = 0.94 + constelApproach * 0.14;
        constellationLinesMesh.scale.setScalar(constelScale);
        constellationStarsPoints.scale.setScalar(constelScale);
      }

      // =====================================================================
      // STATION 11: NEBULOSAS — Volumetric 3-Layer Fly-Into Nebulae (Billowing + Scroll Zoom!)
      // =====================================================================
      const nebVis = Math.max(nebulaeW, overall * 0.06);
      nebulaeGroup.visible = nebVis > 0.004;
      if (nebulaeGroup.visible) {
        nebulaPillarsMat.uniforms.uOpacity.value =
          nebulaeW * 0.96 + overall * 0.04;
        nebulaPillarsMat.uniforms.uTime.value = elapsed;
        nebulaPillarsMat.uniforms.uZoom.value = 0.88 + nebulaeT * 0.46;

        nebulaCarinaMat.uniforms.uOpacity.value =
          nebulaeW * 0.96 + overall * 0.04;
        nebulaCarinaMat.uniforms.uTime.value = elapsed;
        nebulaCarinaMat.uniforms.uZoom.value = 0.86 + nebulaeT * 0.56;

        // Foreground translucent wisps expand fastest on scroll for authentic 3D fly-through depth!
        nebulaForegroundMat.uniforms.uOpacity.value = nebulaeW * 0.36;
        nebulaForegroundMat.uniforms.uTime.value = elapsed;
        nebulaForegroundMat.uniforms.uZoom.value = 0.80 + nebulaeT * 0.78;

        nebulaPillarsMesh.rotation.y =
          -nebulaeT * 0.045 + Math.sin(elapsed * 0.16) * 0.032;
        nebulaCarinaMesh.rotation.y =
          nebulaeT * 0.055 - Math.sin(elapsed * 0.14) * 0.032;
        nebulaForegroundMesh.rotation.y =
          Math.cos(elapsed * 0.12) * 0.045;
      }

      // =====================================================================
      // STATION 12: METEOROS Y COMETAS — 3 Clean Photorealistic Comets + Live 3D Shooting Stars
      // =====================================================================
      meteorsGroup.visible = meteorsW > 0.004;
      if (meteorsGroup.visible) {
        // Hero Great Comet gliding HEAD-FIRST (toward upper-left) cleanly inside the sky frame
        const comet1Drift = ((elapsed * 0.024) % 1 + 1) % 1;
        const comet1Scale = 0.62 + meteorsT * 0.24;
        cometHeroMat.uniforms.uOpacity.value = meteorsW * 0.96 * (0.68 + 0.32 * Math.sin(comet1Drift * Math.PI));
        cometHeroMat.uniforms.uTime.value = elapsed;
        placeOnSkyDome(
          cometHeroMesh,
          -12 - meteorsT * 6.5 - comet1Drift * 6.0,
          17.5 + meteorsT * 3.0 + comet1Drift * 3.2,
          192,
          0.02,
          comet1Scale
        );

        // Second Great Comet gliding HEAD-FIRST (toward upper-right, flipX=true) inside the right sky frame
        const comet2Drift = ((elapsed * 0.022 + 0.45) % 1 + 1) % 1;
        const comet2Scale = 0.56 + meteorsT * 0.22;
        cometRightMat.uniforms.uOpacity.value = meteorsW * 0.90 * (0.68 + 0.32 * Math.sin(comet2Drift * Math.PI));
        cometRightMat.uniforms.uTime.value = elapsed + 4.2;
        placeOnSkyDome(
          cometRightMesh,
          15 + meteorsT * 6.0 + comet2Drift * 5.5,
          16.5 + meteorsT * 2.8 + comet2Drift * 3.0,
          196,
          -0.02,
          comet2Scale
        );

        // Third Distant High-Altitude Comet gliding gracefully across the upper sky vault
        const comet3Drift = ((elapsed * 0.018 + 0.72) % 1 + 1) % 1;
        const comet3Scale = 0.52 + meteorsT * 0.18;
        cometHighMat.uniforms.uOpacity.value = meteorsW * 0.76 * (0.60 + 0.40 * Math.sin(comet3Drift * Math.PI));
        cometHighMat.uniforms.uTime.value = elapsed + 8.5;
        placeOnSkyDome(
          cometHighMesh,
          3 - meteorsT * 5.0 - comet3Drift * 5.2,
          31.5 + meteorsT * 2.2 + comet3Drift * 2.4,
          202,
          -0.06,
          comet3Scale
        );

        liveMeteorShower.material.uniforms.uTime.value = elapsed;
        liveMeteorShower.material.uniforms.uOpacity.value = meteorsW;
      }

      // =====================================================================
      // STATION 13: GALAXIAS — Diagonal Multi-Depth Spinning Galaxies + Scroll Approach!
      // =====================================================================
      galaxiesGroup.visible = galaxiesW > 0.004;
      if (galaxiesGroup.visible) {
        deepFieldCenterMat.uniforms.uOpacity.value = galaxiesW * 0.68;
        deepFieldCenterMat.uniforms.uTime.value = elapsed;
        deepFieldCenterMesh.rotation.y = Math.sin(elapsed * 0.12) * 0.025;

        // 1. Far Upper-Left: Face-on Whirlpool Galaxy (M51) VISIBLY SPINNING continuously & approaching!
        const whirlScale = 0.72 + galaxiesT * 0.66;
        whirlpoolMat.uniforms.uOpacity.value = galaxiesW * 0.96;
        whirlpoolMat.uniforms.uTime.value = elapsed;
        placeOnSkyDome(
          whirlpoolMesh,
          -29 - galaxiesT * 8.0 + Math.sin(elapsed * 0.22) * 1.2,
          33.5 + galaxiesT * 3.0 + Math.cos(elapsed * 0.18) * 0.8,
          194,
          elapsed * 0.11,
          whirlScale
        );

        // 2. Hero Center-Diagonal: Monumental Hubble Andromeda (M31) looming closer on scroll!
        const androScale = 0.74 + galaxiesT * 0.78;
        galaxyAndromedaMat.uniforms.uOpacity.value = galaxiesW * 0.98;
        galaxyAndromedaMat.uniforms.uTime.value = elapsed;
        placeOnSkyDome(
          galaxyAndromedaMesh,
          -3.5 - galaxiesT * 2.5 + Math.sin(elapsed * 0.20) * 1.4,
          24.0 + galaxiesT * 2.5 + Math.cos(elapsed * 0.18) * 0.9,
          188,
          0.16 + Math.sin(elapsed * 0.22) * 0.08,
          androScale
        );

        // 3. Foreground Lower-Right: Tilted Iconic Sombrero Galaxy (M104) sweeping closer past the right flank!
        const sombScale = 0.72 + galaxiesT * 0.82;
        sombreroMat.uniforms.uOpacity.value = galaxiesW * 0.96;
        sombreroMat.uniforms.uTime.value = elapsed;
        placeOnSkyDome(
          sombreroMesh,
          28.5 + galaxiesT * 9.5 + Math.cos(elapsed * 0.24) * 1.4,
          17.0 - galaxiesT * 2.5 + Math.sin(elapsed * 0.20) * 0.9,
          176,
          -0.26 + Math.sin(elapsed * 0.18) * 0.06,
          sombScale
        );

        // 4. High Upper-Right: Relativistic Gravitational-Lensed Black Hole rapidly whirling & approaching!
        const bhScale = 0.74 + galaxiesT * 0.72;
        blackHoleMat.uniforms.uOpacity.value = galaxiesW * 0.98;
        blackHoleMat.uniforms.uTime.value = elapsed;
        placeOnSkyDome(
          blackHoleMesh,
          20.5 + galaxiesT * 6.5 + Math.sin(elapsed * 0.26) * 1.1,
          35.0 + galaxiesT * 2.5 + Math.cos(elapsed * 0.22) * 0.8,
          190,
          -0.18 + Math.sin(elapsed * 0.24) * 0.07,
          bhScale
        );
      }
    },
    dispose: () => {
      for (const t of texturesToDispose) t.dispose();
      for (const g of geosToDispose) g.dispose();
      for (const m of matsToDispose) m.dispose();
    },
  };
}
