import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  FLORA_WRAP_LENGTH,
  VALLEY_LOOP_LENGTH,
  VirtualScroller,
  createRng,
  damp,
  getLakeBasinFactor,
  getPathCenterX,
  getValleyHeight,
  getWaterSurfaceY,
  sampleBoatPose,
  sampleCameraPath,
} from './math';
import { createValleyTextures, ValleyTextures } from './textures';
import {
  SHARED_MOON_DIR,
  ValleyCompositeShader,
  createBoulderShaderMaterial,
  createDustShaderMaterial,
  createFireflyShaderMaterial,
  createFloraShaderMaterial,
  createLakeShaderMaterial,
  createPetalShaderMaterial,
  createSideCascadeShaderMaterial,
  createSplashShaderMaterial,
  createTerrainShaderMaterial,
} from './shaders';
import { ValleyAudioStore } from './AudioEngine';
import { RowboatController, createRowboatWithTraveler } from './boat';
import { EcosystemController, createValleyEcosystem } from './ecosystem';

const FLOWER_PALETTE = [
  new THREE.Color('#fffdf8'), // Neutral moonlight (preserves true photo colors)
  new THREE.Color('#faf4e8'), // Warm candlelit cream tint
  new THREE.Color('#eef4ff'), // Cool silver moonlight tint
  new THREE.Color('#f8eefc'), // Soft twilight lilac tint
  new THREE.Color('#fff6ea'), // Subtle golden dusk tint
  new THREE.Color('#eaf8f4'), // Faint nocturnal dew-mint tint
];

const LEAF_PALETTE = [
  new THREE.Color('#d8efe2'), // Natural moonlit emerald fern
  new THREE.Color('#b8dec9'), // Shaded deep woodland fern
  new THREE.Color('#cce4ec'), // Cool dew-kissed foliage
  new THREE.Color('#dde8cb'), // Soft nocturnal moss olive
];

const DUST_PALETTE = [
  new THREE.Color('#fff5dd'),
  new THREE.Color('#d8e6ff'),
  new THREE.Color('#c9f2e4'),
  new THREE.Color('#f7d2a1'),
];

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

const MOON_DIR = SHARED_MOON_DIR.clone();

function createSkyBackdrop(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(230, 36, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uMoonDir: { value: MOON_DIR.clone() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uMoonDir;
      varying vec3 vDir;

      float hash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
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

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.04 + vec2(11.3, 7.1);
          a *= 0.5;
        }
        return v;
      }

      // Ridged noise for crisp, authentic alpine mountain silhouettes
      float ridgedMountain(float az, float seed) {
        float n = 0.0;
        float amp = 0.52;
        float freq = 2.6;
        for (int i = 0; i < 4; i++) {
          float s = abs(noise(vec2(az * freq + seed, seed * 1.7)) * 2.0 - 1.0);
          n += (1.0 - s) * amp;
          freq *= 2.15;
          amp *= 0.48;
        }
        return n;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float elev = clamp(dir.y, 0.0, 1.0);

        // Realistic astronomical night sky Rayleigh gradient + subtle upper-atmosphere horizon airglow
        vec3 zenith = vec3(0.003, 0.005, 0.014);
        vec3 midNight = vec3(0.009, 0.016, 0.036);
        vec3 horizon = vec3(0.022, 0.037, 0.068);
        vec3 airglow = vec3(0.012, 0.026, 0.032) * exp(-pow((elev - 0.09) * 9.5, 2.0));

        vec3 col = mix(horizon, midNight, smoothstep(0.02, 0.34, elev));
        col = mix(col, zenith, smoothstep(0.28, 0.82, elev));
        col += airglow;

        // Authentic craggy alpine horizon ridges (matching starfield occlusion)
        float az = atan(dir.x, dir.z);
        float farRidge = 0.032 + ridgedMountain(az, 3.1) * 0.072;
        float nearRidge = 0.008 + ridgedMountain(az + 1.4, 8.7) * 0.044;

        // Physically-accurate lunar atmospheric Rayleigh + Mie forward scattering & faint 22-deg ice halo
        float moonDot = max(0.0, dot(dir, uMoonDir));
        float moonAngle = acos(clamp(dot(dir, uMoonDir), -1.0, 1.0));
        float wideScatter = pow(moonDot, 5.5) * 0.075;
        float innerAureole = pow(moonDot, 42.0) * 0.16 + pow(moonDot, 160.0) * 0.22;
        float iceRing22 = exp(-pow((moonAngle - 0.38) * 26.0, 2.0)) * 0.024 * smoothstep(0.04, 0.20, elev);
        col += vec3(0.42, 0.56, 0.82) * wideScatter;
        col += vec3(0.68, 0.78, 0.94) * (innerAureole + iceRing22);

        // --- REALISTIC MILKY WAY GALACTIC BAND & DARK GREAT RIFT ---
        // Tilted cleanly across the upper-left sky and physically washed out right next to bright moonglow
        vec3 galNormal = normalize(vec3(0.64, 0.58, -0.50));
        vec3 galU = normalize(cross(vec3(0.0, 1.0, 0.0), galNormal));
        vec3 galV = normalize(cross(galNormal, galU));
        float galLat = dot(dir, galNormal);
        float galLon = atan(dot(dir, galV), dot(dir, galU));

        float bandEnvelope = exp(-galLat * galLat * 14.0) * smoothstep(farRidge + 0.03, 0.28, dir.y);
        float moonWashout = smoothstep(0.96, 0.65, moonDot);
        vec2 mwUv = vec2(galLon * 2.6, galLat * 6.5);
        float warp = fbm(mwUv * 1.4 + vec2(2.3, 4.1));
        float starClouds = fbm(mwUv * 2.4 + vec2(warp * 1.2, -warp * 0.8));
        float fineDust = fbm(mwUv * 5.6 + vec2(starClouds * 1.6, 1.9));
        // Dark interstellar dust lane (Great Rift) bisecting the galactic equator
        float riftBand = exp(-pow((galLat + (warp - 0.5) * 0.14) * 14.0, 2.0));
        float darkRift = riftBand * smoothstep(0.32, 0.72, fineDust);

        vec3 coreWarm = vec3(0.145, 0.130, 0.118);
        vec3 armCool = vec3(0.056, 0.082, 0.148);
        vec3 mwColor = mix(armCool, coreWarm, smoothstep(0.32, 0.80, starClouds) * exp(-galLat * galLat * 22.0));
        float mwStrength = bandEnvelope * moonWashout * (0.40 + 0.60 * starClouds) * (1.0 - darkRift * 0.74);
        col += mwColor * mwStrength * 0.86;

        // --- HIGH-ALTITUDE WISPY NOCTURNAL CIRRUS CLOUDS LIT BY MOONLIGHT ---
        if (dir.y > 0.02) {
          vec2 cloudUv = dir.xz / (dir.y + 0.24);
          vec2 drift = vec2(uTime * 0.0055, uTime * 0.0022);
          float cWarp = fbm(cloudUv * 0.75 + drift);
          float cShape = fbm(cloudUv * vec2(1.45, 2.35) + drift * 1.6 + vec2(cWarp * 0.9, -cWarp * 0.5));
          float cloudMask = smoothstep(0.50, 0.82, cShape) * smoothstep(0.03, 0.24, dir.y) * (1.0 - smoothstep(0.68, 0.95, dir.y) * 0.45);
          // Dark cloud body silhouetted against stars + silver Mie forward-scattered rim near moon
          float silverLining = pow(moonDot, 4.5) * 0.75 + pow(moonDot, 18.0) * 1.1;
          vec3 darkCloud = vec3(0.010, 0.016, 0.028);
          vec3 moonlitCloud = vec3(0.16, 0.22, 0.34) * (0.18 + silverLining);
          col = mix(col, darkCloud + moonlitCloud, cloudMask * 0.46);
        }

        // Far misty alpine mountain range with delicate moonlit ridge rim
        float farMask = 1.0 - smoothstep(farRidge - 0.003, farRidge + 0.005, dir.y);
        float farRim = smoothstep(farRidge - 0.012, farRidge, dir.y) * farMask;
        vec3 farMountainCol = mix(vec3(0.012, 0.020, 0.038), vec3(0.022, 0.036, 0.064), smoothstep(-0.02, farRidge, dir.y));
        farMountainCol += vec3(0.055, 0.082, 0.135) * farRim * (0.35 + wideScatter * 8.0);
        col = mix(col, farMountainCol, farMask * 0.94);

        // Closer darker forested mountain foothills
        float nearMask = 1.0 - smoothstep(nearRidge - 0.003, nearRidge + 0.004, dir.y);
        vec3 nearMountainCol = vec3(0.008, 0.014, 0.026);
        col = mix(col, nearMountainCol, nearMask * 0.96);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

const STAR_SPECTRAL_COLORS = [
  new THREE.Color('#9ec4ff'), // O/B blue-white giant (Rigel, Spica)
  new THREE.Color('#d2e4ff'), // B/A luminous ice-white (Sirius)
  new THREE.Color('#f5f7ff'), // A crisp pure white (Vega, Altair)
  new THREE.Color('#fff3df'), // F/G solar ivory (Capella, Procyon)
  new THREE.Color('#ffd39a'), // K warm amber giant (Arcturus, Aldebaran)
  new THREE.Color('#ffad84'), // M pale coral supergiant (Betelgeuse, Antares)
];

function createRealStarfield(): {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
} {
  const count = 4200;
  const rng = createRng(88421);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const mags = new Float32Array(count);
  const phases = new Float32Array(count);

  // Align dense star belt cleanly with the Milky Way galactic plane in the sky dome
  const galNormal = new THREE.Vector3(0.64, 0.58, -0.50).normalize();
  const galU = new THREE.Vector3(0, 1, 0).cross(galNormal).normalize();
  const galV = new THREE.Vector3().crossVectors(galNormal, galU).normalize();
  const dir = new THREE.Vector3();
  const radius = 204;

  for (let i = 0; i < count; i++) {
    // 44% concentrated along the Milky Way stardust band, 56% across full celestial sphere
    if (i < count * 0.44) {
      const lon = rng() * Math.PI * 2;
      const lat = (rng() + rng() + rng() - 1.5) * 0.28;
      const cosLat = Math.cos(lat);
      dir
        .copy(galU)
        .multiplyScalar(Math.cos(lon) * cosLat)
        .addScaledVector(galV, Math.sin(lon) * cosLat)
        .addScaledVector(galNormal, Math.sin(lat))
        .normalize();
      if (dir.y < 0.02) dir.y = Math.abs(dir.y) + 0.03;
      dir.normalize();
    } else {
      const theta = rng() * Math.PI * 2;
      const sinPhi = 0.025 + Math.pow(rng(), 0.82) * 0.97;
      const cosPhi = Math.sqrt(Math.max(0, 1 - sinPhi * sinPhi));
      dir.set(Math.cos(theta) * cosPhi, sinPhi, Math.sin(theta) * cosPhi);
    }

    positions[i * 3] = dir.x * radius;
    positions[i * 3 + 1] = dir.y * radius;
    positions[i * 3 + 2] = dir.z * radius;

    // Realistic astronomical apparent magnitude power-law:
    // ~85% razor-crisp tiny pinpoints, ~13.5% medium stars, ~1.5% landmark 1st-magnitude stars
    const u = rng();
    const mag =
      u > 0.985
        ? 0.84 + rng() * 0.16
        : u > 0.85
          ? 0.42 + rng() * 0.36
          : Math.pow(rng(), 1.9) * 0.38;
    mags[i] = mag;
    phases[i] = rng() * Math.PI * 2;

    // Real astronomical spectral class distribution
    const specRoll = rng();
    const specIdx =
      specRoll < 0.14
        ? 0
        : specRoll < 0.38
          ? 1
          : specRoll < 0.66
            ? 2
            : specRoll < 0.84
              ? 3
              : specRoll < 0.94
                ? 4
                : 5;
    const c = STAR_SPECTRAL_COLORS[specIdx];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aMag', new THREE.BufferAttribute(mags, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uMoonDir: { value: MOON_DIR.clone() },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aMag;
      attribute float aPhase;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform vec3 uMoonDir;

      varying vec3 vColor;
      varying float vMag;
      varying float vAlpha;

      float hash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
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

      float ridgedMountain(float az, float seed) {
        float n = 0.0;
        float amp = 0.52;
        float freq = 2.6;
        for (int i = 0; i < 4; i++) {
          float s = abs(noise(vec2(az * freq + seed, seed * 1.7)) * 2.0 - 1.0);
          n += (1.0 - s) * amp;
          freq *= 2.15;
          amp *= 0.48;
        }
        return n;
      }

      void main() {
        vec3 dir = normalize(position);

        // Occlude stars accurately behind the ridged alpine mountain horizon
        float az = atan(dir.x, dir.z);
        float farRidge = 0.032 + ridgedMountain(az, 3.1) * 0.072;
        float horizonVis = smoothstep(farRidge + 0.004, farRidge + 0.095, dir.y);

        // Realistic lunar glare attenuation: faint stars fade gently close to the full moon
        float moonDot = dot(dir, uMoonDir);
        float moonClear = smoothstep(0.996, 0.945, moonDot) * mix(1.0, smoothstep(0.985, 0.86, moonDot), 1.0 - aMag);

        // Natural atmospheric scintillation: stronger twinkling near horizon, calm near zenith
        float scintSpeed = 1.5 + aPhase * 0.65 + (1.0 - dir.y) * 1.8;
        float scintAmp = mix(0.10, 0.36, 1.0 - smoothstep(0.06, 0.58, dir.y));
        float twinkle = 1.0 - scintAmp * (0.5 + 0.5 * sin(uTime * scintSpeed + aPhase * 23.0));

        vColor = aColor;
        vMag = aMag;
        vAlpha = horizonVis * moonClear * twinkle * (0.58 + pow(aMag, 0.72) * 0.68);

        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;

        // Crisp astronomical pinpoints (1.7px faint Milky Way stars up to 9.5px 1st-magnitude jewel stars)
        float sizePx = mix(1.75, 9.5, pow(aMag, 1.85)) * uPixelRatio;
        gl_PointSize = clamp(sizePx, 1.65, 11.5 * uPixelRatio);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vMag;
      varying float vAlpha;

      void main() {
        if (vAlpha < 0.015) discard;

        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Crisp photographic Airy-disc star core + delicate atmospheric halo
        float core = exp(-r * r * mix(8.5, 18.0, vMag));
        float halo = exp(-r * r * 3.6) * (0.26 + vMag * 0.44);

        // Razor-thin optical diffraction glint ONLY on rarest 1st-magnitude stars
        float spikeMask = smoothstep(0.84, 0.98, vMag);
        float spikeH = exp(-abs(p.y) * 22.0) * exp(-abs(p.x) * 3.6);
        float spikeV = exp(-abs(p.x) * 22.0) * exp(-abs(p.y) * 3.6);
        float spikes = (spikeH + spikeV) * spikeMask * 0.46;

        float intensity = clamp(core * 1.55 + halo + spikes, 0.0, 1.65);
        vec3 col = mix(vColor, vec3(1.0, 0.99, 0.97), clamp(core * 0.80, 0.0, 1.0));
        gl_FragColor = vec4(col * intensity, clamp(intensity * vAlpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = -8;
  return { points, material };
}

function createRealMoon(
  moonTexture: THREE.Texture,
  moonHaloTexture: THREE.Texture
): THREE.Group {
  const group = new THREE.Group();

  // Delicate, tight atmospheric lunar aureole (no giant artificial spotlight circle)
  const haloMat = new THREE.SpriteMaterial({
    map: moonHaloTexture,
    color: 0xb8d0f2,
    transparent: true,
    opacity: 0.32,
    fog: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.position.copy(MOON_DIR).multiplyScalar(196);
  haloSprite.scale.set(36, 36, 1);
  haloSprite.renderOrder = -7;
  group.add(haloSprite);

  // Photorealistic 3D-shaded telescopic moon disc with spherical limb darkening & subtle waxing-gibbous terminator
  const moonGeo = new THREE.PlaneGeometry(17.5, 17.5);
  const moonMat = new THREE.ShaderMaterial({
    uniforms: {
      uMoonMap: { value: moonTexture },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMoonMap;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 0.90) discard;

        vec4 tex = texture2D(uMoonMap, vUv);
        float edgeMask = 1.0 - smoothstep(0.84, 0.895, r);
        float alpha = tex.a * edgeMask;
        if (alpha < 0.01) discard;

        // Reconstruct true 3D lunar hemisphere normal for authentic planetary volume
        vec2 sn = p / 0.88;
        float sz = sqrt(max(0.0, 1.0 - dot(sn, sn)));
        vec3 sphereN = normalize(vec3(sn.x, sn.y, sz));

        // 93% waxing-gibbous solar illumination angle gives subtle crater relief & round planetary edge
        vec3 sunDir = normalize(vec3(0.34, 0.20, 0.92));
        float phaseLit = smoothstep(-0.14, 0.24, dot(sphereN, sunDir));
        float limbDarken = mix(0.76, 1.0, pow(sz, 0.35));

        // Subtle dark earthshine on the narrow shaded crescent edge + warm ivory sunlit maria
        vec3 earthshine = vec3(0.032, 0.044, 0.068) * tex.rgb;
        vec3 sunlit = tex.rgb * vec3(1.02, 0.99, 0.94) * limbDarken;
        vec3 col = mix(earthshine, sunlit, phaseLit);

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.position.copy(MOON_DIR).multiplyScalar(192);
  moonMesh.lookAt(0, 0, 0);
  moonMesh.renderOrder = -6;
  group.add(moonMesh);

  return group;
}

interface ShootingStarEntry {
  line: THREE.Line;
  material: THREE.LineBasicMaterial;
  startDir: THREE.Vector3;
  velDir: THREE.Vector3;
  period: number;
  offset: number;
  duration: number;
}

function createShootingStars(): {
  group: THREE.Group;
  entries: ShootingStarEntry[];
} {
  const group = new THREE.Group();
  const entries: ShootingStarEntry[] = [];
  const specs = [
    {
      start: new THREE.Vector3(-0.34, 0.44, -0.83).normalize(),
      vel: new THREE.Vector3(0.42, -0.24, -0.08).normalize(),
      period: 7.5,
      offset: 1.6,
      duration: 0.72,
    },
    {
      start: new THREE.Vector3(0.48, 0.48, -0.74).normalize(),
      vel: new THREE.Vector3(-0.38, -0.28, -0.1).normalize(),
      period: 10.2,
      offset: 4.8,
      duration: 0.65,
    },
    {
      start: new THREE.Vector3(-0.12, 0.56, -0.82).normalize(),
      vel: new THREE.Vector3(0.32, -0.34, -0.05).normalize(),
      period: 12.6,
      offset: 8.1,
      duration: 0.68,
    },
    {
      start: new THREE.Vector3(0.24, 0.40, -0.88).normalize(),
      vel: new THREE.Vector3(-0.44, -0.20, -0.06).normalize(),
      period: 14.4,
      offset: 11.3,
      duration: 0.62,
    },
  ];

  for (const s of specs) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(6);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const material = new THREE.LineBasicMaterial({
      color: 0xeef5ff,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const line = new THREE.Line(geo, material);
    line.frustumCulled = false;
    line.renderOrder = -7;
    group.add(line);
    entries.push({
      line,
      material,
      startDir: s.start,
      velDir: s.vel,
      period: s.period,
      offset: s.offset,
      duration: s.duration,
    });
  }

  return { group, entries };
}

function createTerrainRibbon(
  terrainTexture: THREE.Texture,
  fogColor: THREE.Color
): THREE.Mesh {
  const width = 104;
  // 164u ribbon centered at uCameraZ - 64 extends from +18 behind to -146 ahead, dissolving smoothly in fog before the edge
  const length = 164;
  const geo = new THREE.PlaneGeometry(width, length, 80, 180);
  geo.rotateX(-Math.PI / 2);

  const mat = createTerrainShaderMaterial(terrainTexture, fogColor);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -5;
  return mesh;
}

function createLakeSurface(fogColor: THREE.Color): THREE.Mesh {
  const width = 54;
  const length = 164;
  const geo = new THREE.PlaneGeometry(width, length, 64, 196);
  geo.rotateX(-Math.PI / 2);

  const mat = createLakeShaderMaterial(fogColor);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -3;
  return mesh;
}

function createValleyBoulders(
  terrainTexture: THREE.Texture,
  fogColor: THREE.Color
): THREE.Mesh {
  const baseGeo = new THREE.SphereGeometry(1, 22, 16);
  const posAttr = baseGeo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  // Sculpt smooth organic weathered river-stone & mossy basalt outcrop contours (zero low-poly facets!)
  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i);
    const n1 = Math.sin(v.x * 2.4 + v.y * 1.9) * Math.cos(v.z * 2.1);
    const n2 = Math.cos(v.x * 4.2 - v.z * 3.6 + v.y * 1.7);
    const n3 = Math.sin(v.y * 5.8 + v.x * 3.1) * 0.04;
    const disp = 1.0 + n1 * 0.16 + n2 * 0.08 + n3;
    v.multiplyScalar(disp);
    if (v.y < 0) v.y *= 0.68; // softly flattened underside seated into soil/shore
    posAttr.setXYZ(i, v.x, v.y, v.z);
  }
  baseGeo.computeVertexNormals();

  const count = 96;
  const rng = createRng(5381);
  const offsets = new Float32Array(count * 4);
  const rots = new Float32Array(count * 2);

  for (let i = 0; i < count; i++) {
    const baseZ = rng() * FLORA_WRAP_LENGTH;
    const side = rng() < 0.5 ? -1 : 1;
    const isShoreRock = i < 62;
    const lateralX = isShoreRock
      ? side * (5.2 + rng() * 5.4)
      : side * (10.2 + rng() * 7.2);
    const scale = isShoreRock
      ? 0.45 + Math.pow(rng(), 1.4) * 0.82
      : 0.72 + Math.pow(rng(), 1.35) * 1.1;
    const sinkOffset = -scale * (0.38 + rng() * 0.22);
    const squashY = 0.52 + rng() * 0.28;

    offsets[i * 4] = lateralX;
    offsets[i * 4 + 1] = sinkOffset;
    offsets[i * 4 + 2] = baseZ;
    offsets[i * 4 + 3] = scale;

    rots[i * 2] = rng() * Math.PI * 2;
    rots[i * 2 + 1] = squashY;
  }

  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.setIndex(baseGeo.getIndex() ? baseGeo.getIndex()!.clone() : null);
  instGeo.setAttribute('position', baseGeo.attributes.position.clone());
  instGeo.setAttribute('normal', baseGeo.attributes.normal.clone());
  instGeo.setAttribute(
    'aInstanceOffset',
    new THREE.InstancedBufferAttribute(offsets, 4)
  );
  instGeo.setAttribute(
    'aInstanceRot',
    new THREE.InstancedBufferAttribute(rots, 2)
  );
  instGeo.instanceCount = count;
  baseGeo.dispose();

  const mat = createBoulderShaderMaterial(
    terrainTexture,
    FLORA_WRAP_LENGTH,
    fogColor
  );
  const mesh = new THREE.Mesh(instGeo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

function buildFloraGeometry(
  count: number,
  isLeaf: boolean,
  seed: number
): THREE.BufferGeometry {
  const rng = createRng(seed);
  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const tiles = new Float32Array(count);
  const seeds = new Float32Array(count);
  const disperses = new Float32Array(count * 3);

  const palette = isLeaf ? LEAF_PALETTE : FLOWER_PALETTE;
  const roseTiles = [0, 1, 2, 8, 9, 10, 11];
  const meadowTiles = [3, 4, 5, 6, 7];
  const tmpColor = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const z = rng() * FLORA_WRAP_LENGTH;

    // Rich meadow & rose-canyon carpet across valley floor and towering cliffs
    const u = rng();
    const side = rng() < 0.5 ? -1 : 1;
    let lateralX: number;
    if (u < 0.24) {
      // Floor blooms & fern bed
      lateralX = (rng() * 2 - 1) * 5.2;
    } else if (u < 0.78) {
      // Primary sloping rose & meadow canyon banks
      const dist = 2.0 + Math.pow(rng(), 1.08) * (isLeaf ? 20.5 : 19.5);
      lateralX = side * dist;
    } else {
      // High canyon ridges for continuous moonlit horizon glow
      const dist = 17.5 + rng() * 16.0;
      lateralX = side * dist;
    }

    const liftY = isLeaf
      ? 0.14 + rng() * 0.7
      : 0.36 + rng() * 1.1 + (Math.abs(lateralX) > 10 ? rng() * 0.38 : 0);

    positions[i * 3] = lateralX;
    positions[i * 3 + 1] = liftY;
    positions[i * 3 + 2] = z;

    // Weighted species distribution: ~56% lush photorealistic roses mingled with meadow species
    let tileIdx: number;
    let isRose = false;
    if (isLeaf) {
      tileIdx = Math.floor(rng() * 4);
    } else if (rng() < 0.56) {
      tileIdx = roseTiles[Math.floor(rng() * roseTiles.length)];
      isRose = true;
    } else {
      tileIdx = meadowTiles[Math.floor(rng() * meadowTiles.length)];
    }

    // Natural size variation (roses bloom slightly fuller so spiral petals shine)
    const centerAtten = Math.abs(lateralX) < 3.5 ? 0.88 : 1.0;
    const roseScaleBoost = isRose ? 1.14 : 1.0;
    scales[i] = isLeaf
      ? (0.95 + Math.pow(rng(), 1.25) * 1.4) * centerAtten
      : (0.58 + Math.pow(rng(), 1.48) * 1.36) * centerAtten * roseScaleBoost;

    // Organic color clusters along Z and lateral zones
    const clusterWave =
      Math.sin(z * 0.08 + lateralX * 0.12) * 0.5 +
      Math.cos(z * 0.17 - lateralX * 0.09) * 0.5;
    const paletteBias = Math.abs(clusterWave + rng() * 0.65);
    const paletteIdx =
      Math.floor(paletteBias * palette.length) % palette.length;
    tmpColor.copy(palette[paletteIdx]);
    tmpColor.offsetHSL(
      (rng() - 0.5) * 0.03,
      (rng() - 0.5) * 0.05,
      (rng() - 0.5) * 0.07
    );
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;

    tiles[i] = tileIdx;
    seeds[i] = rng();

    // Omnidirectional outward 3D dispersion so hover fills the whole night sky & foreground
    const angle = rng() * Math.PI * 2;
    const radial = 0.45 + rng() * 0.9;
    disperses[i * 3] = Math.cos(angle) * radial + Math.sign(lateralX || 1) * 0.35;
    disperses[i * 3 + 1] = (rng() * 2 - 0.72) * 0.75;
    disperses[i * 3 + 2] = Math.sin(angle) * radial;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aTile', new THREE.BufferAttribute(tiles, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aDisperse', new THREE.BufferAttribute(disperses, 3));
  return geo;
}

function buildDustGeometry(count: number, seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const seeds = new Float32Array(count);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rng() * 2 - 1) * 20;
    positions[i * 3 + 1] = 0.6 + rng() * 8.5;
    positions[i * 3 + 2] = rng() * FLORA_WRAP_LENGTH;

    scales[i] = 0.35 + rng() * 0.85;
    seeds[i] = rng();

    const col = DUST_PALETTE[Math.floor(rng() * DUST_PALETTE.length)];
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  return geo;
}

const ROSE_PETAL_PALETTE = [
  new THREE.Color('#c81d3b'), // Deep crimson velvet rose petal
  new THREE.Color('#e03b58'), // Luminous ruby rose petal
  new THREE.Color('#f4c4d2'), // Heirloom blush English rose petal
  new THREE.Color('#f9eae3'), // Moonlit cream-ivory petal
  new THREE.Color('#b62c64'), // Velvet magenta-berry rose petal
];

const FIREFLY_PALETTE = [
  new THREE.Color('#ffd86e'), // Warm amber-gold firefly
  new THREE.Color('#fff0ae'), // Soft candlelit ivory firefly
  new THREE.Color('#c9f58f'), // Pale woodland emerald-gold firefly
];

function buildPetalGeometry(count: number, seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const seeds = new Float32Array(count);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rng() * 2 - 1) * 19;
    positions[i * 3 + 1] = rng() * 6.5;
    positions[i * 3 + 2] = rng() * FLORA_WRAP_LENGTH;

    scales[i] = 0.55 + rng() * 0.85;
    seeds[i] = rng();

    const col =
      ROSE_PETAL_PALETTE[Math.floor(rng() * ROSE_PETAL_PALETTE.length)];
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function buildFireflyGeometry(
  count: number,
  seed: number
): THREE.BufferGeometry {
  const rng = createRng(seed);
  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const seeds = new Float32Array(count);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    positions[i * 3] =
      rng() < 0.35 ? (rng() * 2 - 1) * 7.5 : side * (4.5 + rng() * 14.5);
    positions[i * 3 + 1] = 1.2 + rng() * 5.8;
    positions[i * 3 + 2] = rng() * FLORA_WRAP_LENGTH;

    scales[i] = 0.45 + rng() * 0.78;
    seeds[i] = rng();

    const col = FIREFLY_PALETTE[Math.floor(rng() * FIREFLY_PALETTE.length)];
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function buildSplashGeometry(
  count: number,
  seed: number
): THREE.BufferGeometry {
  const rng = createRng(seed);
  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const seeds = new Float32Array(count);
  const vels = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    // 44% along Tier 1 sheer 45u waterfall & mid-basin, 56% along Tier 2 colossal 65u abyssal drop & plunge lagoon
    const isTier2 = rng() > 0.44;
    const isFallingSpray = rng() < 0.56;

    if (isFallingSpray) {
      // Gravity-accelerating free-fall water spray streaks launched right off the sheer cliff brink!
      const uTarget = isTier2
        ? 0.358 + rng() * 0.008
        : 0.163 + rng() * 0.007;
      const baseZ = VALLEY_LOOP_LENGTH * (1 - uTarget);
      positions[i * 3] = (rng() * 2 - 1) * (isTier2 ? 10.5 : 8.8);
      positions[i * 3 + 1] = 0.4 + rng() * 1.4;
      positions[i * 3 + 2] = baseZ;

      scales[i] = 0.55 + rng() * 1.15;
      seeds[i] = rng();

      vels[i * 3] = (rng() * 2 - 1) * 3.4;
      // Negative velocity triggers gravity-accelerated vertical free-fall mode in createSplashShaderMaterial!
      vels[i * 3 + 1] = isTier2 ? -(54.0 + rng() * 16.0) : -(38.0 + rng() * 12.0);
      vels[i * 3 + 2] = -(7.2 + rng() * 5.8);
    } else {
      // Upward-billowing churning vapour mist clouds & splash bursts erupting from both deep plunge pools!
      const uTarget = isTier2
        ? 0.374 + rng() * 0.028
        : 0.176 + rng() * 0.022;
      const baseZ = VALLEY_LOOP_LENGTH * (1 - uTarget);
      positions[i * 3] = (rng() * 2 - 1) * (isTier2 ? 13.0 : 10.5);
      positions[i * 3 + 1] = 0.5 + rng() * 4.0;
      positions[i * 3 + 2] = baseZ;

      scales[i] = 0.95 + rng() * 1.85;
      seeds[i] = 0.45 + rng() * 0.55;

      vels[i * 3] = (rng() * 2 - 1) * 5.8;
      vels[i * 3 + 1] = 6.2 + rng() * 8.4; // towering rising abyssal mist plumes
      vels[i * 3 + 2] = -(2.4 + rng() * 5.2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aVel', new THREE.BufferAttribute(vels, 3));
  return geo;
}

interface LightRayEntry {
  sprite: THREE.Sprite;
  baseZ: number;
  lateralX: number;
  heightOffset: number;
  baseOpacity: number;
  phase: number;
}

interface SideCascadeEntry {
  mesh: THREE.Mesh;
  baseZ: number;
  lateralOffset: number;
  height: number;
  exactMidY: number;
  isCliffFall: boolean;
}

export interface ValleyCallbacks {
  onLoaded?: () => void;
  onIntroDone?: () => void;
  onProgress?: (progress: number) => void;
  vignetteEl?: HTMLElement | null;
  skipIntro?: boolean;
  initialProgress?: number;
}

export class ValleyEngine {
  readonly audioStore = new ValleyAudioStore();

  private readonly rootEl: HTMLElement;
  private readonly containerEl: HTMLElement;
  private readonly callbacks: ValleyCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly scroller: VirtualScroller;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly listener: THREE.AudioListener;
  private readonly textures: ValleyTextures;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private compositePass: ShaderPass | null = null;

  private readonly skyMesh: THREE.Mesh;
  private readonly starPoints: THREE.Points;
  private readonly starMaterial: THREE.ShaderMaterial;
  private readonly moonGroup: THREE.Group;
  private readonly shootingStarGroup: THREE.Group;
  private readonly shootingStars: ShootingStarEntry[];
  private readonly terrainMesh: THREE.Mesh;
  private readonly lakeMesh: THREE.Mesh;
  private readonly boulderMesh: THREE.Mesh;
  private readonly leafMaterial: THREE.ShaderMaterial;
  private readonly flowerMaterial: THREE.ShaderMaterial;
  private readonly dustMaterial: THREE.ShaderMaterial;
  private readonly petalMaterial: THREE.ShaderMaterial;
  private readonly fireflyMaterial: THREE.ShaderMaterial;
  private readonly splashMaterial: THREE.ShaderMaterial;
  private readonly cascadeMaterials: THREE.ShaderMaterial[];
  private readonly sideCascades: SideCascadeEntry[] = [];
  private readonly lightRays: LightRayEntry[] = [];
  private readonly lakeMists: LightRayEntry[] = [];
  private readonly boat: RowboatController;
  private readonly ecosystem: EcosystemController;
  private readonly envRT: THREE.WebGLRenderTarget;

  private readonly mouseTarget = new THREE.Vector2(0, 0);
  private readonly mouseSmooth = new THREE.Vector2(0, 0);
  private mouseActiveTarget = 0;
  private mouseActiveSmooth = 0;
  private smoothBank = 0;
  private smoothWaterfall = 0;

  private scrollLocked = false;
  private disposed = false;
  private frameId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private lastDomSync = 0;
  private touchLastY: number | null = null;

  // Scratch vectors to prevent GC in render loop
  private readonly _camPos = new THREE.Vector3();
  private readonly _lookTarget = new THREE.Vector3();

  constructor(rootEl: HTMLElement, callbacks: ValleyCallbacks = {}) {
    this.rootEl = rootEl;
    this.callbacks = callbacks;

    const existingContainer = rootEl.querySelector(
      '.js-canvas-container'
    ) as HTMLElement | null;
    if (existingContainer) {
      this.containerEl = existingContainer;
    } else {
      const div = document.createElement('div');
      div.className = 'js-canvas-container';
      rootEl.appendChild(div);
      this.containerEl = div;
    }

    this.isSoftwareGl = detectSoftwareGl();
    this.scroller = new VirtualScroller({
      skipIntro: callbacks.skipIntro,
      introDuration: 0.9,
    });
    if (
      typeof callbacks.initialProgress === 'number' &&
      Number.isFinite(callbacks.initialProgress)
    ) {
      this.scroller.progress = callbacks.initialProgress;
    }

    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    const pixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.renderer.setClearColor(0x03050c, 1);

    this.containerEl.innerHTML = '';
    this.containerEl.appendChild(this.renderer.domElement);

    const fogColor = new THREE.Color('#040712');
    this.scene = new THREE.Scene();
    this.scene.background = fogColor;
    this.scene.fog = new THREE.Fog(fogColor.getHex(), 26, 118);

    // Subtle nocturnal PBR environment reflections (keeps boat wood, brass, stone & pine authentic at night)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Calibrated nocturnal moonlight lighting rig for PBR subjects (rowboat, traveler, forest, bridge, dock, arch)
    const hemiLight = new THREE.HemisphereLight(0x526f9e, 0x0d1522, 0.96);
    this.scene.add(hemiLight);

    const moonKeyLight = new THREE.DirectionalLight(0xa4c6f5, 1.9);
    moonKeyLight.position.copy(MOON_DIR).multiplyScalar(120);
    this.scene.add(moonKeyLight);

    // Gentle cool rear moonlight fill so boat stern, traveler's wool cloak & bridge masonry read cleanly from behind
    const moonRearRim = new THREE.DirectionalLight(0x5a79ab, 0.72);
    moonRearRim.position.set(-18, 28, 70);
    this.scene.add(moonRearRim);

    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.25, 320);
    this.listener = new THREE.AudioListener();
    this.camera.add(this.listener);
    this.audioStore.attachListener(this.listener);
    this.audioStore.initAudio();

    const maxAnisotropy = Math.min(
      8,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.textures = createValleyTextures();
    this.textures.terrainTexture.anisotropy = maxAnisotropy;

    // 1. Night sky, Milky Way stardust & distant moonlit mountain silhouettes
    this.skyMesh = createSkyBackdrop();
    this.scene.add(this.skyMesh);

    // 1b. Astronomical 3D starfield (real spectral colors, magnitudes & optical glints)
    const starfield = createRealStarfield();
    this.starPoints = starfield.points;
    this.starMaterial = starfield.material;
    this.starMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.scene.add(this.starPoints);

    // 1c. Photorealistic telescopic full moon & nocturnal atmospheric corona
    this.moonGroup = createRealMoon(
      this.textures.moonTexture,
      this.textures.moonHaloTexture
    );
    this.scene.add(this.moonGroup);

    // 1d. Occasional delicate shooting stars across the upper night sky
    const meteors = createShootingStars();
    this.shootingStarGroup = meteors.group;
    this.shootingStars = meteors.entries;
    this.scene.add(this.shootingStarGroup);

    // 2. Sculpted multi-biome relief valley terrain ribbon
    this.terrainMesh = createTerrainRibbon(
      this.textures.terrainTexture,
      fogColor
    );
    this.scene.add(this.terrainMesh);

    // 2b. Animated reflective nocturnal lakes nestled in carved valley basins
    this.lakeMesh = createLakeSurface(fogColor);
    this.scene.add(this.lakeMesh);

    // 2c. Instanced mossy basalt boulders & shoreline stones
    this.boulderMesh = createValleyBoulders(
      this.textures.terrainTexture,
      fogColor
    );
    this.scene.add(this.boulderMesh);

    // 2d. Expansive 720-unit 6-biome nocturnal ecosystem (pine/redwood forest, stone arch bridge, wooden dock, rock arch, lilies & river lanterns)
    this.ecosystem = createValleyEcosystem(maxAnisotropy);
    this.scene.add(this.ecosystem.group);

    // 2e. Handcrafted wooden clinker rowboat, warm bow ship lantern & seated human traveler rowing ahead
    this.boat = createRowboatWithTraveler(maxAnisotropy);
    this.scene.add(this.boat.group);

    // 3. Leaves & ferns (5,600 point-sprites in dense 180u sliding window across 720u topography)
    const leafGeo = buildFloraGeometry(5600, true, 1087);
    this.leafMaterial = createFloraShaderMaterial({
      atlas: this.textures.leafAtlas,
      gridCols: 2,
      gridRows: 2,
      isLeaf: true,
      loopLength: FLORA_WRAP_LENGTH,
      fogColor,
    });
    this.leafMaterial.uniforms.uResolution.value.set(width, height);
    this.leafMaterial.uniforms.uPixelRatio.value = pixelRatio;
    const leafPoints = new THREE.Points(leafGeo, this.leafMaterial);
    leafPoints.frustumCulled = false;
    leafPoints.renderOrder = 1;
    this.scene.add(leafPoints);

    // 4. Lush roses & glowing night flowers (8,400 point-sprites in dense 180u sliding window across 720u topography)
    const flowerGeo = buildFloraGeometry(8400, false, 4099);
    this.flowerMaterial = createFloraShaderMaterial({
      atlas: this.textures.flowerAtlas,
      gridCols: 4,
      gridRows: 3,
      isLeaf: false,
      loopLength: FLORA_WRAP_LENGTH,
      fogColor,
    });
    this.flowerMaterial.uniforms.uResolution.value.set(width, height);
    this.flowerMaterial.uniforms.uPixelRatio.value = pixelRatio;
    const flowerPoints = new THREE.Points(flowerGeo, this.flowerMaterial);
    flowerPoints.frustumCulled = false;
    flowerPoints.renderOrder = 2;
    this.scene.add(flowerPoints);

    // 4b. Volumetric 3-layer parabolic main waterfall curtains (45u & 65u sheer abyssal drops) + 8 colossal canyon cliff falls
    const innerCascadeMat = createSideCascadeShaderMaterial(fogColor, 0.0);
    const primaryCascadeMat = createSideCascadeShaderMaterial(fogColor, 0.5);
    const outerMistCascadeMat = createSideCascadeShaderMaterial(fogColor, 1.0);
    this.cascadeMaterials = [
      innerCascadeMat,
      primaryCascadeMat,
      outerMistCascadeMat,
    ];

    const buildMainParabolicCurtainGeo = (
      w: number,
      h: number,
      lipZ: number,
      plungeZ: number,
      lipBow: number
    ): THREE.PlaneGeometry => {
      const geo = new THREE.PlaneGeometry(w, h, 18, 34);
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < posAttr.count; vi++) {
        const px = posAttr.getX(vi);
        const py = posAttr.getY(vi);
        const tFall = 1 - (py + h * 0.5) / h; // 0 at rocky top brink -> 1 at deep plunge pool
        // Authentic gravity ballistic trajectory: arches cleanly forward off the rock lip, then drops nearly vertically!
        const horizProj = Math.pow(tFall, 0.52);
        const fallZ = lipZ + (plungeZ - lipZ) * horizProj;
        const centerBow = Math.cos((px / (w * 0.5)) * Math.PI * 0.5) * lipBow;
        // Organic irregular boulder-carved lip indentation across width
        const lipNotch = Math.sin(px * 0.95) * 0.42 * (1 - tFall);
        posAttr.setZ(vi, fallZ - centerBow * horizProj + lipNotch);
      }
      geo.computeVertexNormals();
      return geo;
    };

    const buildCliffCurtainGeo = (
      w: number,
      h: number,
      archOut: number,
      lipBow: number
    ): THREE.PlaneGeometry => {
      const geo = new THREE.PlaneGeometry(w, h, 12, 28);
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < posAttr.count; vi++) {
        const px = posAttr.getX(vi);
        const py = posAttr.getY(vi);
        const tFall = 1 - (py + h * 0.5) / h; // 0 at high basalt cliff rim -> 1 at deep canyon lagoon
        const outZ = Math.pow(tFall, 0.52) * archOut;
        const centerBow = Math.cos((px / (w * 0.5)) * Math.PI * 0.5) * lipBow;
        posAttr.setZ(vi, outZ + centerBow);
      }
      geo.computeVertexNormals();
      return geo;
    };

    // 3 Depth-Layered Volumetric Curtains per Main Drop (Tier 1: 45u drop [109.65 -> 64.65], Tier 2: 65u abyssal drop [64.65 -> -0.35])
    const mainWaterfallSpecs = [
      // Tier 1 (u: 0.165 -> 0.177 in 720u world, span 8.64u, mid u = 0.171, exact midY = 87.15)
      { u: 0.171, exactMidY: 87.15, width: 17.5, height: 48.0, lipZ: 4.3, plungeZ: -4.2, lipBow: 1.0, lateralOffset: 0.0, mat: innerCascadeMat, order: 0 },
      { u: 0.171, exactMidY: 87.0, width: 19.0, height: 48.5, lipZ: 4.1, plungeZ: -6.2, lipBow: 2.2, lateralOffset: 0.2, mat: primaryCascadeMat, order: 1 },
      { u: 0.171, exactMidY: 86.4, width: 20.5, height: 47.5, lipZ: 3.8, plungeZ: -8.6, lipBow: 3.4, lateralOffset: -0.2, mat: outerMistCascadeMat, order: 2 },
      // Tier 2 Colossal Abyssal Drop (u: 0.360 -> 0.375 in 720u world, span 10.8u, mid u = 0.3675, exact midY = 32.15)
      { u: 0.3675, exactMidY: 32.15, width: 21.0, height: 69.0, lipZ: 5.4, plungeZ: -5.2, lipBow: 1.4, lateralOffset: 0.0, mat: innerCascadeMat, order: 0 },
      { u: 0.3675, exactMidY: 31.8, width: 23.0, height: 69.5, lipZ: 5.2, plungeZ: -7.8, lipBow: 2.8, lateralOffset: -0.3, mat: primaryCascadeMat, order: 1 },
      { u: 0.3675, exactMidY: 31.0, width: 25.0, height: 68.5, lipZ: 4.8, plungeZ: -10.8, lipBow: 4.2, lateralOffset: 0.3, mat: outerMistCascadeMat, order: 2 },
    ];
    for (const mw of mainWaterfallSpecs) {
      const geo = buildMainParabolicCurtainGeo(
        mw.width,
        mw.height,
        mw.lipZ,
        mw.plungeZ,
        mw.lipBow
      );
      const mesh = new THREE.Mesh(geo, mw.mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = mw.order;
      this.scene.add(mesh);
      this.sideCascades.push({
        mesh,
        baseZ: VALLEY_LOOP_LENGTH * (1 - mw.u),
        lateralOffset: mw.lateralOffset,
        height: mw.height,
        exactMidY: mw.exactMidY,
        isCliffFall: false,
      });
    }

    // 10 Colossal Sheer Cliff-Face Canyon Waterfalls anchored inside the 54-unit dark basalt gorge & sanctuary cliffs
    const cliffFallSpecs: {
      u: number;
      side: -1 | 1;
      lateralDist: number;
      width: number;
      height: number;
      rotY: number;
      tiltZ: number;
    }[] = [
      // Approaching Tier 1 headwaters rim
      { u: 0.145, side: 1, lateralDist: 21.5, width: 7.5, height: 22.0, rotY: -0.92, tiltZ: -0.08 },
      // Deep Cypress Gorge towering basalt cliff waterfalls (Zone 3)
      { u: 0.205, side: -1, lateralDist: 22.0, width: 10.5, height: 42.0, rotY: 0.84, tiltZ: 0.08 },
      { u: 0.248, side: 1, lateralDist: 22.5, width: 11.5, height: 46.0, rotY: -0.76, tiltZ: -0.08 },
      { u: 0.298, side: -1, lateralDist: 23.0, width: 10.5, height: 46.0, rotY: 0.78, tiltZ: 0.08 },
      { u: 0.335, side: 1, lateralDist: 22.5, width: 11.0, height: 44.0, rotY: -0.82, tiltZ: -0.08 },
      // Flanking the colossal 65u Tier 2 abyssal plunge into the Mirror Sanctuary Lake
      { u: 0.398, side: 1, lateralDist: 24.5, width: 13.0, height: 52.0, rotY: -0.78, tiltZ: -0.08 },
      { u: 0.432, side: -1, lateralDist: 25.0, width: 13.5, height: 52.0, rotY: 0.76, tiltZ: 0.08 },
      // Distant monumental sanctuary lake cliff falls
      { u: 0.485, side: 1, lateralDist: 28.0, width: 12.0, height: 46.0, rotY: -0.84, tiltZ: -0.08 },
      { u: 0.565, side: -1, lateralDist: 28.0, width: 11.0, height: 42.0, rotY: 0.86, tiltZ: 0.08 },
      { u: 0.625, side: 1, lateralDist: 26.0, width: 10.0, height: 36.0, rotY: -0.88, tiltZ: -0.08 },
    ];
    for (const s of cliffFallSpecs) {
      const geo = buildCliffCurtainGeo(s.width, s.height, 4.8, 1.2);
      const mesh = new THREE.Mesh(geo, primaryCascadeMat);
      mesh.rotation.y = s.rotY;
      mesh.rotation.z = s.tiltZ;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      this.scene.add(mesh);

      this.sideCascades.push({
        mesh,
        baseZ: VALLEY_LOOP_LENGTH * (1 - s.u),
        lateralOffset: s.side * s.lateralDist,
        height: s.height,
        exactMidY: 0,
        isCliffFall: true,
      });
    }

    // 5. Nocturnal dust / pollen particles (650 glowing motes in 180u sliding window)
    const dustGeo = buildDustGeometry(650, 7717);
    this.dustMaterial = createDustShaderMaterial(
      this.textures.dustTexture,
      FLORA_WRAP_LENGTH,
      fogColor
    );
    this.dustMaterial.uniforms.uResolution.value.set(width, height);
    this.dustMaterial.uniforms.uPixelRatio.value = pixelRatio;
    const dustPoints = new THREE.Points(dustGeo, this.dustMaterial);
    dustPoints.frustumCulled = false;
    dustPoints.renderOrder = 3;
    this.scene.add(dustPoints);

    // 5b. Floating & tumbling 3D crimson/blush rose petals in the night breeze (380 petals in 180u window)
    const petalGeo = buildPetalGeometry(380, 3191);
    this.petalMaterial = createPetalShaderMaterial(FLORA_WRAP_LENGTH, fogColor);
    this.petalMaterial.uniforms.uResolution.value.set(width, height);
    this.petalMaterial.uniforms.uPixelRatio.value = pixelRatio;
    const petalPoints = new THREE.Points(petalGeo, this.petalMaterial);
    petalPoints.frustumCulled = false;
    petalPoints.renderOrder = 4;
    this.scene.add(petalPoints);

    // 5c. Bioluminescent nocturnal fireflies weaving above the rose banks & sanctuary lake (240 fireflies)
    const fireflyGeo = buildFireflyGeometry(240, 8821);
    this.fireflyMaterial = createFireflyShaderMaterial(FLORA_WRAP_LENGTH);
    this.fireflyMaterial.uniforms.uResolution.value.set(width, height);
    this.fireflyMaterial.uniforms.uPixelRatio.value = pixelRatio;
    const fireflyPoints = new THREE.Points(fireflyGeo, this.fireflyMaterial);
    fireflyPoints.frustumCulled = false;
    fireflyPoints.renderOrder = 5;
    this.scene.add(fireflyPoints);

    // 5d. Dual-mode gravity-falling waterfall spray streaks & rising abyssal plunge mist plumes (1,500 particles)
    const splashGeo = buildSplashGeometry(1500, 5507);
    this.splashMaterial = createSplashShaderMaterial(
      VALLEY_LOOP_LENGTH,
      fogColor
    );
    this.splashMaterial.uniforms.uResolution.value.set(width, height);
    this.splashMaterial.uniforms.uPixelRatio.value = pixelRatio;
    const splashPoints = new THREE.Points(splashGeo, this.splashMaterial);
    splashPoints.frustumCulled = false;
    splashPoints.renderOrder = 4;
    this.scene.add(splashPoints);

    // 6. Volumetric moonlight ray sprites (28 soft diagonal shafts across 720u)
    const rayRng = createRng(9923);
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.lightRayTexture,
        color: i % 2 === 0 ? 0xa9c4ff : 0xbad9e8,
        transparent: true,
        opacity: 0.14 + rayRng() * 0.11,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(mat);
      const sx = 13 + rayRng() * 15;
      const sy = 30 + rayRng() * 22;
      sprite.scale.set(sx, sy, 1);
      sprite.material.rotation = -0.22 + (rayRng() - 0.5) * 0.25;
      sprite.renderOrder = 4;
      this.scene.add(sprite);

      this.lightRays.push({
        sprite,
        baseZ: (i / 28) * VALLEY_LOOP_LENGTH,
        lateralX: (rayRng() * 2 - 1) * 17,
        heightOffset: 9 + rayRng() * 7,
        baseOpacity: mat.opacity,
        phase: rayRng() * Math.PI * 2,
      });
    }

    // 6b. Low-lying drifting nocturnal valley, lake & dual-waterfall plunge mist wisps
    const mistRng = createRng(6217);
    for (let i = 0; i < 36; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.mistTexture,
        color: i % 2 === 0 ? 0x9ec0e6 : 0x89b6c8,
        transparent: true,
        opacity: 0.14 + mistRng() * 0.1,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(mat);
      const sx = 16 + mistRng() * 14;
      const sy = 4.2 + mistRng() * 3.4;
      sprite.scale.set(sx, sy, 1);
      sprite.renderOrder = 3;
      this.scene.add(sprite);

      this.lakeMists.push({
        sprite,
        baseZ: (i / 36) * VALLEY_LOOP_LENGTH + mistRng() * 4,
        lateralX: (mistRng() * 2 - 1) * 11.5,
        heightOffset: 0.75 + mistRng() * 1.45,
        baseOpacity: mat.opacity,
        phase: mistRng() * Math.PI * 2,
      });
    }

    // Dedicated billowing moonlit mist clouds rising deep out of both 45u & 65u waterfall chasms
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.mistTexture,
        color: i % 2 === 0 ? 0xa2bcd8 : 0x7e9ebe,
        transparent: true,
        opacity: 0.24 + mistRng() * 0.16,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(mat);
      const sx = 26 + mistRng() * 22;
      const sy = 12.0 + mistRng() * 14.0;
      sprite.scale.set(sx, sy, 1);
      sprite.renderOrder = 3;
      this.scene.add(sprite);

      const isTier2 = i >= 11;
      const uTarget = isTier2
        ? 0.371 + ((i - 11) / 13) * 0.036 + mistRng() * 0.005
        : 0.173 + (i / 11) * 0.028 + mistRng() * 0.005;
      const baseZ = VALLEY_LOOP_LENGTH * (1 - uTarget);
      this.lakeMists.push({
        sprite,
        baseZ,
        lateralX: (mistRng() * 2 - 1) * 11.5,
        heightOffset: 4.5 + mistRng() * (isTier2 ? 15.0 : 10.5),
        baseOpacity: mat.opacity,
        phase: mistRng() * Math.PI * 2,
      });
    }

    // 7. Post-processing composer (GPU path: calibrated high-threshold Bloom so water never glows unnaturally)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.floor(width / 2), Math.floor(height / 2)),
        0.42,
        0.46,
        0.70
      );
      this.composer.addPass(this.bloomPass);

      this.compositePass = new ShaderPass(ValleyCompositeShader);
      this.composer.addPass(this.compositePass);

      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();

    // Perform an immediate initial update & draw so first paint is lush
    this.lastTime = performance.now();
    this.updateScene(0.016);
    this.renderFrame();

    this.rootEl.dataset.state = 'ready';
    this.rootEl.dataset.hover = 'false';

    // Wait for photorealistic macro atlases (with 900ms safety timeout) before fading loader
    const notifyLoaded = () => {
      if (!this.disposed) {
        this.renderFrame();
        this.callbacks.onLoaded?.();
        if (this.scroller.introDone) {
          this.callbacks.onIntroDone?.();
        }
      }
    };

    Promise.race([
      this.textures.ready,
      new Promise<void>((resolve) => window.setTimeout(resolve, 900)),
    ]).then(() => {
      window.setTimeout(notifyLoaded, 40);
    });

    this.scheduleNextTick();
  }

  setScrollLocked(locked: boolean): void {
    this.scrollLocked = locked;
  }

  startHoverTransition(): void {
    this.scroller.setHovered(true);
    this.audioStore.setMuffled(true);
    this.rootEl.dataset.hover = 'true';
  }

  stopHoverTransition(): void {
    this.scroller.setHovered(false);
    this.audioStore.setMuffled(false);
    this.rootEl.dataset.hover = 'false';
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove, {
      passive: true,
    });
    window.addEventListener('pointerleave', this.onPointerLeave);
    window.addEventListener('touchstart', this.onTouchStart, { passive: true });
    window.addEventListener('touchmove', this.onTouchMove, { passive: true });
    window.addEventListener('touchend', this.onTouchEnd, { passive: true });
    window.addEventListener('keydown', this.onKeyDown);
    this.renderer.domElement.addEventListener(
      'webglcontextlost',
      this.onContextLost
    );
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.onContextRestored
    );
  }

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.cancelScheduledTick();
  };

  private onContextRestored = (): void => {
    if (!this.disposed) {
      this.lastTime = performance.now();
      this.scheduleNextTick();
    }
  };

  private onResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const pixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);

    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(
        Math.floor(width / 2),
        Math.floor(height / 2)
      );
    }

    this.starMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.leafMaterial.uniforms.uResolution.value.set(width, height);
    this.leafMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.flowerMaterial.uniforms.uResolution.value.set(width, height);
    this.flowerMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.dustMaterial.uniforms.uResolution.value.set(width, height);
    this.dustMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.petalMaterial.uniforms.uResolution.value.set(width, height);
    this.petalMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.fireflyMaterial.uniforms.uResolution.value.set(width, height);
    this.fireflyMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.splashMaterial.uniforms.uResolution.value.set(width, height);
    this.splashMaterial.uniforms.uPixelRatio.value = pixelRatio;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.scrollLocked) return;
    e.preventDefault();
    this.scroller.addWheelDelta(e.deltaY);
  };

  private onPointerMove = (e: PointerEvent): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.mouseTarget.set((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);
    this.mouseActiveTarget = 1;
  };

  private onPointerLeave = (): void => {
    this.mouseActiveTarget = 0;
  };

  private onTouchStart = (e: TouchEvent): void => {
    if (this.scrollLocked || e.touches.length === 0) return;
    this.touchLastY = e.touches[0].clientY;
  };

  private onTouchMove = (e: TouchEvent): void => {
    if (this.scrollLocked || e.touches.length === 0) return;
    const y = e.touches[0].clientY;
    if (this.touchLastY !== null) {
      const dy = this.touchLastY - y;
      this.scroller.addTouchDelta(dy);
    }
    this.touchLastY = y;
  };

  private onTouchEnd = (): void => {
    this.touchLastY = null;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.scrollLocked) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S' || e.key === ' ') {
      this.scroller.addWheelDelta(110);
    } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
      this.scroller.addWheelDelta(-110);
    }
  };

  private updateScene(dt: number): void {
    this.elapsed += dt;
    const state = this.scroller.step(dt);

    // Smooth pointer coordinates & active strength
    this.mouseSmooth.x = damp(this.mouseSmooth.x, this.mouseTarget.x, 6.5, dt);
    this.mouseSmooth.y = damp(this.mouseSmooth.y, this.mouseTarget.y, 6.5, dt);
    this.mouseActiveSmooth = damp(
      this.mouseActiveSmooth,
      this.mouseActiveTarget,
      3.5,
      dt
    );

    // Sample calm valley path with dramatic downward-gazing waterfall descent
    const sample = sampleCameraPath(state.progress);
    const introLift = (1 - state.introProgress) * (1 - state.introProgress) * 4.5;

    const targetBank =
      sample.bank - this.mouseSmooth.x * 0.03 * this.mouseActiveSmooth;
    this.smoothBank = damp(this.smoothBank, targetBank, 4.5, dt);
    this.smoothWaterfall = damp(
      this.smoothWaterfall,
      sample.waterfallFactor,
      3.8,
      dt
    );

    this._camPos.set(
      sample.x + this.mouseSmooth.x * 0.5 * this.mouseActiveSmooth,
      sample.y + introLift + this.mouseSmooth.y * 0.3 * this.mouseActiveSmooth,
      sample.z
    );

    this._lookTarget.set(
      sample.lookX + this.mouseSmooth.x * 2.2 * this.mouseActiveSmooth,
      sample.lookY + this.mouseSmooth.y * 1.35 * this.mouseActiveSmooth,
      sample.lookZ
    );

    this.camera.position.copy(this._camPos);
    this.camera.lookAt(this._lookTarget);
    this.camera.rotation.z += this.smoothBank;

    // Sweeping FOV depth expansion as you peer over and descend the 36-unit two-tier waterfall canyon
    const targetFov =
      56 +
      state.speedNormalized * 4.4 +
      this.smoothWaterfall * 8.4 -
      state.hoverFactor * 2.4;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = damp(this.camera.fov, targetFov, 4.2, dt);
      this.camera.updateProjectionMatrix();
    }

    // Keep sky dome, real starfield, full moon & shooting stars anchored at astronomical infinity
    this.skyMesh.position.copy(this.camera.position);
    (this.skyMesh.material as THREE.ShaderMaterial).uniforms.uTime.value =
      this.elapsed;

    this.starPoints.position.copy(this.camera.position);
    this.starMaterial.uniforms.uTime.value = this.elapsed;

    this.moonGroup.position.copy(this.camera.position);
    // Subtle atmospheric breathing on the tight inner lunar aureole
    const haloSprite = this.moonGroup.children[0] as THREE.Sprite | undefined;
    if (haloSprite) {
      const haloBreath = 1 + Math.sin(this.elapsed * 0.45) * 0.035;
      haloSprite.scale.set(36 * haloBreath, 36 * haloBreath, 1);
      (haloSprite.material as THREE.SpriteMaterial).opacity =
        0.30 + Math.sin(this.elapsed * 0.45) * 0.04;
    }
    this.shootingStarGroup.position.copy(this.camera.position);

    // Update ephemeral shooting stars
    for (let i = 0; i < this.shootingStars.length; i++) {
      const m = this.shootingStars[i];
      const cycle = (this.elapsed + m.offset) % m.period;
      if (cycle < m.duration) {
        const t = cycle / m.duration;
        const headTravel = t * 0.36;
        const tailTravel = Math.max(0, headTravel - 0.075);
        const radius = 190;
        const hx = (m.startDir.x + m.velDir.x * headTravel) * radius;
        const hy = (m.startDir.y + m.velDir.y * headTravel) * radius;
        const hz = (m.startDir.z + m.velDir.z * headTravel) * radius;
        const tx = (m.startDir.x + m.velDir.x * tailTravel) * radius;
        const ty = (m.startDir.y + m.velDir.y * tailTravel) * radius;
        const tz = (m.startDir.z + m.velDir.z * tailTravel) * radius;
        const pos = m.line.geometry.attributes.position as THREE.BufferAttribute;
        pos.setXYZ(0, tx, ty, tz);
        pos.setXYZ(1, hx, hy, hz);
        pos.needsUpdate = true;
        m.material.opacity = Math.sin(t * Math.PI) * 0.72 * state.introProgress;
      } else {
        m.material.opacity = 0;
      }
    }

    // Sync terrain ribbon, reflective lakes/waterfall, boulders & flora uniforms
    const terrainMat = this.terrainMesh.material as THREE.ShaderMaterial;
    terrainMat.uniforms.uCameraZ.value = this.camera.position.z;
    terrainMat.uniforms.uTime.value = this.elapsed;

    const lakeMat = this.lakeMesh.material as THREE.ShaderMaterial;
    lakeMat.uniforms.uCameraZ.value = this.camera.position.z;
    lakeMat.uniforms.uTime.value = this.elapsed;

    const boulderMat = this.boulderMesh.material as THREE.ShaderMaterial;
    boulderMat.uniforms.uCameraZ.value = this.camera.position.z;

    const updateFloraUniforms = (mat: THREE.ShaderMaterial) => {
      mat.uniforms.uTime.value = this.elapsed;
      mat.uniforms.uCameraZ.value = this.camera.position.z;
      mat.uniforms.uMouseNdc.value.copy(this.mouseSmooth);
      mat.uniforms.uMouseActive.value = this.mouseActiveSmooth;
      mat.uniforms.uHoverProgress.value = state.hoverFactor;
      mat.uniforms.uIntroProgress.value = state.introProgress;
    };

    updateFloraUniforms(this.leafMaterial);
    updateFloraUniforms(this.flowerMaterial);

    this.dustMaterial.uniforms.uTime.value = this.elapsed;
    this.dustMaterial.uniforms.uCameraZ.value = this.camera.position.z;
    this.dustMaterial.uniforms.uMouseNdc.value.copy(this.mouseSmooth);
    this.dustMaterial.uniforms.uMouseActive.value = this.mouseActiveSmooth;
    this.dustMaterial.uniforms.uHoverProgress.value = state.hoverFactor;

    this.petalMaterial.uniforms.uTime.value = this.elapsed;
    this.petalMaterial.uniforms.uCameraZ.value = this.camera.position.z;
    this.petalMaterial.uniforms.uMouseNdc.value.copy(this.mouseSmooth);
    this.petalMaterial.uniforms.uMouseActive.value = this.mouseActiveSmooth;

    this.fireflyMaterial.uniforms.uTime.value = this.elapsed;
    this.fireflyMaterial.uniforms.uCameraZ.value = this.camera.position.z;

    this.splashMaterial.uniforms.uTime.value = this.elapsed;
    this.splashMaterial.uniforms.uCameraZ.value = this.camera.position.z;

    for (let m = 0; m < this.cascadeMaterials.length; m++) {
      this.cascadeMaterials[m].uniforms.uTime.value = this.elapsed;
    }

    // Update hero wooden rowboat + seated rowing traveler & expansive 720u 6-biome ecosystem
    const boatPose = sampleBoatPose(state.progress, this.elapsed);
    this.boat.update(boatPose, this.elapsed);
    this.ecosystem.update(this.camera.position.z, this.elapsed);

    // Wrap sculpted 3-layer parabolic main waterfalls & colossal cliff-face waterfalls seamlessly along the canyon
    const minZ = this.camera.position.z - (VALLEY_LOOP_LENGTH - 22);
    for (let i = 0; i < this.sideCascades.length; i++) {
      const sc = this.sideCascades[i];
      const wrappedOffset =
        (((sc.baseZ - minZ) % VALLEY_LOOP_LENGTH) + VALLEY_LOOP_LENGTH) %
        VALLEY_LOOP_LENGTH;
      const worldZ = minZ + wrappedOffset;
      const worldX = getPathCenterX(worldZ) + sc.lateralOffset;
      const waterBaseY = getWaterSurfaceY(worldZ);
      if (sc.isCliffFall) {
        // Dynamically seat top of cliff waterfall flush inside the real hillside rim so it never pokes into empty sky
        const cliffRimY = getValleyHeight(worldX, worldZ) - 1.5;
        const span = Math.max(8.0, cliffRimY - (waterBaseY - 1.5));
        const scaleY = Math.min(1.18, span / sc.height);
        sc.mesh.scale.set(1, scaleY, 1);
        sc.mesh.position.set(worldX, waterBaseY - 1.5 + (sc.height * scaleY) * 0.5, worldZ);
      } else {
        // Anchor primary sheer waterfall curtains to their exact brink-to-plunge midpoint elevation
        sc.mesh.position.set(worldX, sc.exactMidY, worldZ);
      }
    }

    // Wrap moonlight ray sprites smoothly ahead of camera
    for (let i = 0; i < this.lightRays.length; i++) {
      const ray = this.lightRays[i];
      const wrappedOffset =
        (((ray.baseZ - minZ) % VALLEY_LOOP_LENGTH) + VALLEY_LOOP_LENGTH) %
        VALLEY_LOOP_LENGTH;
      const worldZ = minZ + wrappedOffset;
      const worldX = getPathCenterX(worldZ) + ray.lateralX;
      const groundY = Math.max(
        getWaterSurfaceY(worldZ),
        getValleyHeight(worldX, worldZ)
      );

      ray.sprite.position.set(
        worldX + Math.sin(this.elapsed * 0.22 + ray.phase) * 1.4,
        groundY + ray.heightOffset,
        worldZ
      );

      const dist = Math.abs(worldZ - this.camera.position.z);
      const nearFade = THREE.MathUtils.smoothstep(dist, 14, 34);
      const farFade = 1 - THREE.MathUtils.smoothstep(dist, 95, 132);
      const breath = 0.78 + 0.22 * Math.sin(this.elapsed * 0.55 + ray.phase);
      ray.sprite.material.opacity =
        ray.baseOpacity * nearFade * farFade * breath * state.introProgress;
    }

    // Wrap drifting nocturnal valley, lake & waterfall plunge mist wisps
    for (let i = 0; i < this.lakeMists.length; i++) {
      const mist = this.lakeMists[i];
      const wrappedOffset =
        (((mist.baseZ - minZ) % VALLEY_LOOP_LENGTH) + VALLEY_LOOP_LENGTH) %
        VALLEY_LOOP_LENGTH;
      const worldZ = minZ + wrappedOffset;
      const worldX = getPathCenterX(worldZ) + mist.lateralX;
      const baseSurfaceY = Math.max(
        getWaterSurfaceY(worldZ),
        getValleyHeight(worldX, worldZ)
      );

      mist.sprite.position.set(
        worldX + Math.sin(this.elapsed * 0.16 + mist.phase) * 2.2,
        baseSurfaceY + mist.heightOffset,
        worldZ
      );

      const dist = Math.abs(worldZ - this.camera.position.z);
      const nearFade = THREE.MathUtils.smoothstep(dist, 8, 22);
      const farFade = 1 - THREE.MathUtils.smoothstep(dist, 84, 126);
      const lakeBoost = 0.65 + 0.65 * getLakeBasinFactor(worldZ);
      const breath = 0.8 + 0.2 * Math.sin(this.elapsed * 0.35 + mist.phase);
      mist.sprite.material.opacity =
        mist.baseOpacity *
        nearFade *
        farFade *
        lakeBoost *
        breath *
        state.introProgress;
    }

    // Post-processing uniforms
    if (this.compositePass) {
      this.compositePass.uniforms.uTime.value = this.elapsed;
      this.compositePass.uniforms.uSpeed.value = state.speedNormalized;
      this.compositePass.uniforms.uHover.value = state.hoverFactor;
    }
    if (this.bloomPass) {
      this.bloomPass.strength = 0.40 + state.hoverFactor * 0.32;
    }

    // Dynamic speed-reactive vignette overlay (consistent on both GPU and software WebGL)
    if (this.callbacks.vignetteEl) {
      const vigOpacity = 0.56 + state.speedNormalized * 0.44;
      this.callbacks.vignetteEl.style.opacity = vigOpacity.toFixed(3);
    }

    // Fire onIntroDone every frame once intro finishes (matching original engine contract)
    if (state.introDone) {
      this.callbacks.onIntroDone?.();
    }

    // Drive smooth scroll-linked hero typography without React 60Hz re-renders
    this.callbacks.onProgress?.(state.progress);

    // Expose inspectable progress/speed attributes on #valley at ~5Hz (no React re-renders)
    if (this.elapsed - this.lastDomSync > 0.2) {
      this.lastDomSync = this.elapsed;
      this.rootEl.dataset.progress = state.progress.toFixed(2);
      this.rootEl.dataset.speed = state.speedNormalized.toFixed(2);
    }
  }

  private renderFrame(): void {
    if (this.isSoftwareGl || !this.composer) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  }

  private cancelScheduledTick(): void {
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = (now - this.lastTime) / 1000;
    this.lastTime = now;

    this.updateScene(dt);
    this.renderFrame();
    this.scheduleNextTick();
  };

  dispose(): void {
    this.disposed = true;
    this.cancelScheduledTick();

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('touchstart', this.onTouchStart);
    window.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('touchend', this.onTouchEnd);
    window.removeEventListener('keydown', this.onKeyDown);
    this.renderer.domElement.removeEventListener(
      'webglcontextlost',
      this.onContextLost
    );
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.onContextRestored
    );

    this.audioStore.dispose();
    this.textures.dispose();
    this.boat.dispose();
    this.ecosystem.dispose();
    this.envRT.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) {
        (obj as THREE.Mesh).geometry.dispose();
      }
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat) {
        mat.dispose();
      }
    });

    this.composer?.dispose();
    this.renderer.dispose();
  }
}
