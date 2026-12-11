import * as THREE from 'three';

export interface AuroraBorealisVaultController {
  group: THREE.Group;
  update: (
    cameraPos: THREE.Vector3,
    auroraFactor: number,
    elapsed: number,
    progress: number
  ) => void;
  dispose: () => void;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

interface CurtainCurvePoint {
  x: number;
  z: number;
  baseY: number;
  height: number;
  tiltX: number;
  tiltZ: number;
}

/**
 * Builds a high-resolution 3D folded vertical auroral curtain ribbon geometry
 * extruded along magnetic field lines (slight perspective convergence toward the upper sky),
 * with smooth analytic vertex normals so tangential folds naturally brighten in optical depth.
 */
function createFoldedAuroraCurtainGeometry(
  curveFn: (u: number) => CurtainCurvePoint,
  uSegs = 136,
  vSegs = 26
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const vertCount = (uSegs + 1) * (vSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    // Slight non-linear vertical spacing packs extra vertices near the crisp undulating lower rim
    const vCurve = Math.pow(v, 1.15);
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const pt = curveFn(u);
      const idx = iv * (uSegs + 1) + iu;

      // Extrude upward along local geomagnetic field line (gentle inward convergence toward zenith)
      const px = pt.x + pt.tiltX * vCurve * pt.height;
      const py = pt.baseY + vCurve * pt.height;
      const pz = pt.z + pt.tiltZ * vCurve * pt.height;

      positions[idx * 3] = px;
      positions[idx * 3 + 1] = py;
      positions[idx * 3 + 2] = pz;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * (uSegs + 1) + iu;
      const b = a + 1;
      const c = a + (uSegs + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface AuroraCurtainStyle {
  lowerColor: THREE.Color;
  midColor: THREE.Color;
  upperColor: THREE.Color;
  rayDensity: number;
  flowSpeed: number;
  waveAmp: number;
  waveFreq: number;
  seed: number;
  brightness: number;
  magentaMix: number;
  foldBoost: number;
}

/**
 * Photorealistic 3D volumetric Aurora Borealis curtain shader:
 * - Sharp undulating 557.7 nm atomic-oxygen lower ionization border (incandescent mint-chartreuse)
 * - Hundreds of crisp, hair-thin vertical geomagnetic-field-line ray pillars sweeping horizontally
 * - Authentic upper-altitude 630.0 nm rose-magenta & royal-violet plumes fading seamlessly into starlit space
 * - Physically-inspired optical fold brightening where 3D S-curves and horseshoe loops align edge-on to the viewer
 * - Additive translucent blending so stars shine crisply straight through every veil
 */
function createPhotorealAuroraMaterial(
  style: AuroraCurtainStyle
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uScrollPhase: { value: 0 },
      uLowerColor: { value: style.lowerColor.clone() },
      uMidColor: { value: style.midColor.clone() },
      uUpperColor: { value: style.upperColor.clone() },
      uRayDensity: { value: style.rayDensity },
      uFlowSpeed: { value: style.flowSpeed },
      uWaveAmp: { value: style.waveAmp },
      uWaveFreq: { value: style.waveFreq },
      uSeed: { value: style.seed },
      uBrightness: { value: style.brightness },
      uMagentaMix: { value: style.magentaMix },
      uFoldBoost: { value: style.foldBoost },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uScrollPhase;
      uniform float uWaveAmp;
      uniform float uWaveFreq;
      uniform float uSeed;

      varying vec2 vUv;
      varying float vFold;
      varying float vRipple;

      void main() {
        vUv = uv;
        vec3 pos = position;

        // Smooth multi-harmonic geomagnetic silk curtain undulation in 3D space
        float t = uTime * 0.24 + uSeed * 6.2831 + uScrollPhase * 0.55;
        float w1 = sin(uv.x * uWaveFreq + t) * uWaveAmp;
        float w2 = cos(uv.x * (uWaveFreq * 2.15) - t * 1.28 + uSeed * 4.1) * (uWaveAmp * 0.44);
        float w3 = sin(uv.x * (uWaveFreq * 3.7) + t * 1.75 + uv.y * 1.4) * (uWaveAmp * 0.18);
        float verticalWeight = 0.65 + 0.55 * sin(uv.y * 2.4 + 0.35);

        // Displace gently perpendicular to the curtain ribbon using vertex normal
        vec3 nLocal = normalize(normal);
        pos += nLocal * (w1 + w2 + w3) * verticalWeight;
        // Subtle vertical breathing of the lower ionization border
        pos.y += sin(uv.x * (uWaveFreq * 1.35) - t * 0.85 + uSeed * 3.3) * (uWaveAmp * 0.38) * (1.0 - uv.y * 0.45);

        vRipple = (w1 + w2) / max(0.001, uWaveAmp);

        // View-space grazing optical depth: folded/turned sections of the 3D ribbon glow brighter like real aurora sheets!
        vec3 viewPos = (modelViewMatrix * vec4(pos, 1.0)).xyz;
        vec3 viewN = normalize(normalMatrix * nLocal);
        vec3 viewDir = normalize(-viewPos);
        float ndv = abs(dot(viewN, viewDir));
        vFold = pow(clamp(1.0 - ndv, 0.0, 1.0), 1.35);

        gl_Position = projectionMatrix * vec4(viewPos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uScrollPhase;
      uniform vec3 uLowerColor;
      uniform vec3 uMidColor;
      uniform vec3 uUpperColor;
      uniform float uRayDensity;
      uniform float uFlowSpeed;
      uniform float uSeed;
      uniform float uBrightness;
      uniform float uMagentaMix;
      uniform float uFoldBoost;

      varying vec2 vUv;
      varying float vFold;
      varying float vRipple;

      float hash11(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
      }

      float noise1D(float x) {
        float i = floor(x);
        float f = fract(x);
        float u = f * f * (3.0 - 2.0 * f);
        return mix(hash11(i), hash11(i + 1.0), u);
      }

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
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

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = p * 2.04 + vec2(7.3, 13.1);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        if (uOpacity < 0.004) discard;

        float t = uTime * uFlowSpeed + uSeed * 17.3;
        float xCoord = vUv.x + uScrollPhase * 0.035;

        // 1. Soft horizontal ends so ribbons emerge organically out of the starry night
        float horizEnv = smoothstep(0.0, 0.15, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));

        // 2. Undulating lower ionization edge (real auroras have a sharp, wavy bottom edge around ~100km altitude)
        float edgeWave =
          (noise1D(xCoord * 6.5 + t * 0.35) - 0.5) * 0.10 +
          (noise1D(xCoord * 15.0 - t * 0.52 + 4.2) - 0.5) * 0.048 +
          sin(xCoord * 18.0 + t * 0.72) * 0.022;
        float baseH = 0.09 + edgeWave;
        float h = vUv.y - baseH;

        // Crisp rapid rise from below the ionization floor + tall silky vertical ray plume fade upward
        float lowerCut = smoothstep(-0.032, 0.038, h);
        float upperPlumeFade = exp(-max(0.0, h) * 1.48) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
        // Razor-crisp undulating lower border ribbon (atomic oxygen 557.7 nm peak concentration)
        float lowerRimGlow = exp(-pow((h - 0.030) * 19.5, 2.0)) * 0.78;

        // 3. Photorealistic multi-scale vertical magnetic-field-line ray pillars!
        // Fine fluted vertical shafts (like silk organ pipes / astrophotography rays) streaming upward
        float rayWarp = (fbm(vec2(xCoord * 4.8 + t * 0.16, vUv.y * 0.45 - t * 0.06)) - 0.5) * 0.035;
        float rx = xCoord + rayWarp;

        float broadCurtains = fbm(vec2(rx * (uRayDensity * 0.36) + t * 0.12, vUv.y * 0.35 - t * 0.04));
        float midRays = fbm(vec2(rx * (uRayDensity * 1.35) - t * 0.20 + 3.1, vUv.y * 0.55 - t * 0.07));
        float finePillarsA = noise1D(rx * (uRayDensity * 4.2) + t * 0.38 + uSeed * 9.0);
        float finePillarsB = noise1D(rx * (uRayDensity * 8.4) - t * 0.52 + uSeed * 19.0);
        float flutedShafts = 0.5 + 0.5 * sin(rx * (uRayDensity * 14.5) + finePillarsA * 5.2 - t * 0.9);
        float hairRays = pow(clamp(finePillarsA * 0.45 + finePillarsB * 0.35 + flutedShafts * 0.20, 0.0, 1.0), 1.65);

        // Tall luminous vertical ray shafts shoot high into the rose-magenta & royal-violet upper sky!
        float tallPillarMask = smoothstep(0.28, 0.80, broadCurtains * 0.45 + midRays * 0.55);
        float verticalReach = mix(
          upperPlumeFade,
          exp(-max(0.0, h) * 0.86) * (1.0 - smoothstep(0.88, 1.0, vUv.y)),
          tallPillarMask * 0.78
        );

        // Travelling shimmer waves racing smoothly along the magnetic curtain
        float pulseWave = 0.66 + 0.34 * sin(rx * 15.0 - t * 1.35 + broadCurtains * 4.2);
        // Stronger contrast between bright vertical shafts and translucent starry gaps between rays
        float rayStructure = (0.16 + 0.84 * pow(midRays, 1.15)) * (0.28 + 1.12 * hairRays) * pulseWave;

        // Optical depth fold brightening: curved horseshoe/S-fold turns glow vividly incandescent
        float foldDepth = 1.0 + vFold * uFoldBoost;

        float intensity =
          horizEnv *
          lowerCut *
          (verticalReach * rayStructure * 1.18 + lowerRimGlow * (0.36 + 0.74 * midRays) * (0.58 + 0.52 * hairRays)) *
          foldDepth;

        // Soft macro gap modulation so curtains break into realistic drifting arcs with dark starry sky breathing between them
        float arcBreak = smoothstep(0.20, 0.78, broadCurtains + vFold * 0.32 + lowerRimGlow * 0.22);
        intensity *= (0.26 + 0.74 * arcBreak);

        // 4. Physically authentic auroral altitude emission spectrum (matching all 3 Reference Photos!):
        // Bottom rim: luminous lime-emerald / mint (557.7 nm atomic oxygen)
        // Mid curtain: vivid emerald -> arctic turquoise-cyan
        // Upper rays: vivid 630.0 nm rose-magenta, fuchsia-crimson & royal-violet plumes!
        float altT = clamp(h / 0.72, 0.0, 1.0);
        vec3 col = mix(uLowerColor, uMidColor, smoothstep(0.04, 0.34, altT));

        // Rich rose-magenta & royal-violet high-altitude vertical ray plumes (clearly visible in mid-upper sky!)
        float upperPlumeZone = smoothstep(0.15, 0.54, altT + (midRays - 0.5) * 0.14);
        float highVioletTip = smoothstep(0.42, 0.86, altT);
        vec3 roseMagenta = vec3(0.94, 0.18, 0.68);
        vec3 royalViolet = vec3(0.56, 0.16, 0.92);
        vec3 upperBlendCol = mix(uUpperColor, roseMagenta, clamp(uMagentaMix * 0.78, 0.0, 1.0));
        upperBlendCol = mix(upperBlendCol, royalViolet, highVioletTip * 0.48);
        col = mix(col, upperBlendCol, upperPlumeZone * (0.48 + uMagentaMix * 0.52));
        // Keep upper rose-magenta / violet vertical plumes glowing clearly as they rise into the starry sky
        intensity *= (1.0 + upperPlumeZone * uMagentaMix * 0.52);

        // Crisp incandescent mint-white core ONLY along the thin intensely folded bottom ionization rim
        float hotFoldCore = clamp(lowerRimGlow * (0.38 + vFold * 0.85) * rayStructure, 0.0, 1.0);
        col = mix(col, vec3(0.76, 1.0, 0.86), hotFoldCore * 0.52);

        // Delicate nitrogen crimson-pink whisper right beneath the lowest folded ionization edge
        float lowerFringe = exp(-pow((h - 0.004) * 30.0, 2.0)) * (0.35 + vFold * 0.85) * uMagentaMix * 0.48;
        col += vec3(0.86, 0.18, 0.68) * lowerFringe;

        vec3 finalRgb = col * intensity * uBrightness * uOpacity;
        float lum = max(finalRgb.r, max(finalRgb.g, finalRgb.b));
        if (lum < 0.003) discard;

        gl_FragColor = vec4(finalRgb, clamp(intensity * uOpacity, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
}

/**
 * Creates a wide, photorealistic multi-layered 3D Aurora Borealis dome vault for Station 08
 * ("Lago de las Auroras Boreales"), inspired directly by real Nordic astrophotography:
 * - Hero horseshoe / spiral folded emerald-cyan curtain hovering directly above the mirror fjord
 * - Sweeping overhead S-curve emerald-to-magenta ribbon arching across the zenith
 * - Translucent rose-magenta & violet high-altitude vertical-ray plumes letting stars shine through
 * - Flanking east/west boreal arcs and distant northern horizon glow band
 */
export function createAuroraBorealisVault(): AuroraBorealisVaultController {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const materials: THREE.ShaderMaterial[] = [];

  const addCurtain = (
    curveFn: (u: number) => CurtainCurvePoint,
    style: AuroraCurtainStyle,
    renderOrder: number,
    uSegs = 136,
    vSegs = 26
  ) => {
    const geo = createFoldedAuroraCurtainGeometry(curveFn, uSegs, vSegs);
    const mat = createPhotorealAuroraMaterial(style);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    group.add(mesh);
    materials.push(mat);
    disposables.push(geo, mat);
  };

  // 1. HERO HORSESHOE / SPIRAL FOLDED CURTAIN (Center-Ahead over the Boreal Lake — Reference Photo 3!)
  // Sculpted horseshoe/spiral loop hovering gracefully over the calm dark lake with razor-sharp vertical emerald rays
  // and subtle teal-violet upper tips so stars breathe cleanly above and inside the curl.
  addCurtain(
    (u) => {
      const a = (u - 0.5) * Math.PI * 1.48;
      const radiusX = 70 + Math.sin(u * Math.PI * 2.2) * 18;
      const x = Math.sin(a) * radiusX + Math.sin(u * Math.PI * 3.0) * 14 - 4;
      const z = -158 + Math.cos(a) * 38 - Math.sin(u * Math.PI) * 16;
      const baseY = 24 + Math.sin(u * Math.PI * 2.4 + 0.5) * 7.5 + (1 - Math.sin(u * Math.PI)) * 10;
      const height = 98 + Math.sin(u * Math.PI) * 32;
      return {
        x,
        z,
        baseY,
        height,
        tiltX: -x * 0.0014,
        tiltZ: 0.14,
      };
    },
    {
      lowerColor: new THREE.Color('#2cff80'),
      midColor: new THREE.Color('#12d8aa'),
      upperColor: new THREE.Color('#4268b8'),
      rayDensity: 28.0,
      flowSpeed: 0.24,
      waveAmp: 4.6,
      waveFreq: 7.5,
      seed: 1.13,
      brightness: 1.05,
      magentaMix: 0.36,
      foldBoost: 1.38,
    },
    -3,
    152,
    28
  );

  // 2. GRAND OVERHEAD S-CURVE EMERALD-CYAN-MAGENTA RIBBON (Reference Photo 2!)
  // Sweeps dramatically from upper-left across the sky to lower-right with turquoise-emerald core & glowing rose-magenta plumes
  addCurtain(
    (u) => {
      const s = u * 2 - 1; // -1..1
      const x = s * 142 + Math.sin(s * 3.1) * 26;
      const z = -134 - Math.cos(s * 2.2) * 24 + s * 18;
      const baseY = 46 - s * 12 + Math.sin(s * 2.6 + 0.8) * 9;
      const height = 108 + Math.cos(s * 1.6) * 24;
      return {
        x,
        z,
        baseY,
        height,
        tiltX: -s * 0.12,
        tiltZ: 0.24,
      };
    },
    {
      lowerColor: new THREE.Color('#1efca0'),
      midColor: new THREE.Color('#14c8c8'),
      upperColor: new THREE.Color('#d62a94'),
      rayDensity: 24.0,
      flowSpeed: 0.19,
      waveAmp: 6.0,
      waveFreq: 6.2,
      seed: 2.71,
      brightness: 1.02,
      magentaMix: 0.92,
      foldBoost: 1.32,
    },
    -4,
    144,
    26
  );

  // 3. ROSE-MAGENTA & ROYAL VIOLET HIGH-ALTITUDE VERTICAL-RAY CURTAIN (Reference Photo 1!)
  // Towering translucent pink-magenta & violet rays rising from a bright lime-emerald lower edge across center-left sky
  addCurtain(
    (u) => {
      const s = u * 2 - 1;
      const x = -22 + s * 124 + Math.cos(s * 2.5) * 18;
      const z = -170 + Math.sin(s * 2.1) * 24;
      const baseY = 26 + Math.cos(s * 2.2) * 8;
      const height = 132 + Math.sin(u * Math.PI) * 28;
      return {
        x,
        z,
        baseY,
        height,
        tiltX: 0.08 - s * 0.06,
        tiltZ: 0.18,
      };
    },
    {
      lowerColor: new THREE.Color('#64ff82'),
      midColor: new THREE.Color('#b6309a'),
      upperColor: new THREE.Color('#e22c96'),
      rayDensity: 32.0,
      flowSpeed: 0.16,
      waveAmp: 5.2,
      waveFreq: 5.8,
      seed: 4.37,
      brightness: 1.12,
      magentaMix: 1.0,
      foldBoost: 1.15,
    },
    -5,
    136,
    26
  );

  // 4. EASTERN SWEEPING EMERALD-VIOLET ARC (Right boreal sky cascading toward right pine horizon)
  addCurtain(
    (u) => {
      const s = u * 2 - 1;
      const x = 68 + s * 86 + Math.sin(s * 2.8) * 14;
      const z = -156 + s * 36 + Math.cos(s * 2.0) * 18;
      const baseY = 20 + (1 - u) * 24 + Math.sin(u * Math.PI * 2) * 5;
      const height = 98 + Math.sin(u * Math.PI) * 24;
      return {
        x,
        z,
        baseY,
        height,
        tiltX: -0.14,
        tiltZ: 0.12,
      };
    },
    {
      lowerColor: new THREE.Color('#30ff8a'),
      midColor: new THREE.Color('#18c8b0'),
      upperColor: new THREE.Color('#c42c98'),
      rayDensity: 26.0,
      flowSpeed: 0.21,
      waveAmp: 4.2,
      waveFreq: 6.8,
      seed: 6.19,
      brightness: 0.96,
      magentaMix: 0.82,
      foldBoost: 1.22,
    },
    -5,
    116,
    24
  );

  // 5. WESTERN EMERALD-MAGENTA ARCH CURTAIN (Left boreal sky framing the tall dark pine silhouettes)
  addCurtain(
    (u) => {
      const s = u * 2 - 1;
      const x = -74 + s * 88 + Math.cos(s * 2.4) * 16;
      const z = -150 - s * 34 + Math.sin(s * 2.2) * 16;
      const baseY = 18 + u * 22 + Math.cos(u * Math.PI * 2) * 5;
      const height = 104 + Math.sin(u * Math.PI) * 24;
      return {
        x,
        z,
        baseY,
        height,
        tiltX: 0.14,
        tiltZ: 0.14,
      };
    },
    {
      lowerColor: new THREE.Color('#42ff84'),
      midColor: new THREE.Color('#22cca6'),
      upperColor: new THREE.Color('#d22892'),
      rayDensity: 28.0,
      flowSpeed: 0.18,
      waveAmp: 4.4,
      waveFreq: 6.4,
      seed: 8.53,
      brightness: 0.98,
      magentaMix: 0.94,
      foldBoost: 1.20,
    },
    -5,
    116,
    24
  );

  // 6. HIGH ZENITH CORONA PLUME VEIL (Overhead soft royal-violet & rose-magenta converging rays)
  addCurtain(
    (u) => {
      const s = u * 2 - 1;
      const x = s * 114 + Math.sin(s * 2.2) * 18;
      const z = -98 - Math.cos(s * 1.9) * 24;
      const baseY = 70 + Math.cos(s * 1.8) * 10;
      const height = 84;
      return {
        x,
        z,
        baseY,
        height,
        tiltX: -s * 0.18,
        tiltZ: 0.36,
      };
    },
    {
      lowerColor: new THREE.Color('#1cf0a4'),
      midColor: new THREE.Color('#962cb8'),
      upperColor: new THREE.Color('#e03094'),
      rayDensity: 22.0,
      flowSpeed: 0.14,
      waveAmp: 5.2,
      waveFreq: 4.8,
      seed: 10.91,
      brightness: 0.84,
      magentaMix: 1.0,
      foldBoost: 0.95,
    },
    -6,
    104,
    20
  );

  // 7. NORTHERN HORIZON LOWER IONIZATION ARC (Glowing chartreuse-emerald rim hugging just above the treeline — Reference Photo 1!)
  addCurtain(
    (u) => {
      const s = u * 2 - 1;
      const x = s * 145;
      const z = -192 + Math.cos(s * 1.6) * 24;
      const baseY = 9.5 + Math.sin(s * 3.0 + 0.4) * 3.8;
      const height = 56 + Math.cos(s * 2.0) * 10;
      return {
        x,
        z,
        baseY,
        height,
        tiltX: 0,
        tiltZ: 0.08,
      };
    },
    {
      lowerColor: new THREE.Color('#74ff76'),
      midColor: new THREE.Color('#22e888'),
      upperColor: new THREE.Color('#c82890'),
      rayDensity: 34.0,
      flowSpeed: 0.15,
      waveAmp: 3.0,
      waveFreq: 5.2,
      seed: 13.37,
      brightness: 0.78,
      magentaMix: 0.78,
      foldBoost: 0.85,
    },
    -6,
    120,
    20
  );

  group.visible = false;

  const update = (
    cameraPos: THREE.Vector3,
    auroraFactor: number,
    elapsed: number,
    progress: number
  ) => {
    const vis = clamp01(auroraFactor);
    group.visible = vis > 0.004;
    if (!group.visible) return;

    group.position.copy(cameraPos);

    // Subtle organic 3D drift parallax as the traveler glides across Station 08
    const scrollPhase = progress * 0.025;
    for (let i = 0; i < materials.length; i++) {
      const mat = materials[i];
      mat.uniforms.uTime.value = elapsed;
      mat.uniforms.uOpacity.value = vis;
      mat.uniforms.uScrollPhase.value = scrollPhase;
    }
  };

  const dispose = () => {
    for (let i = 0; i < disposables.length; i++) {
      disposables[i].dispose();
    }
  };

  return { group, update, dispose };
}
