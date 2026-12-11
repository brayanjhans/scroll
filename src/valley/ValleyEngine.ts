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
  getAtmospherePhase,
  getLakeBasinFactor,
  getPathCenterX,
  getSunsetHorizonProgress,
  getTempleProximity,
  getValleyHeight,
  getWaterSurfaceY,
  getWeatherRainIntensity,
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
  createMoonbowShaderMaterial,
  createPetalShaderMaterial,
  createRainShaderMaterial,
  createSideCascadeShaderMaterial,
  createSplashShaderMaterial,
  createTerrainShaderMaterial,
} from './shaders';
import { ValleyAudioStore } from './AudioEngine';
import { RowboatController, createRowboatWithTraveler } from './boat';
import { EcosystemController, createValleyEcosystem } from './ecosystem';
import { WildlifeController, createValleyWildlife } from './wildlife';
import { CosmicVaultController, createCosmicVault } from './cosmos';
import {
  AlpineSnowVaultController,
  createAlpineSnowVault,
} from './snowAlpine';
import {
  AuroraBorealisVaultController,
  createAuroraBorealisVault,
} from './auroraBorealis';
import { CosmicSeaController, createCosmicSeaLife } from './cosmicSea';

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
      uDawnFactor: { value: 0 },
      uSunsetProgress: { value: 0 },
      uDuskFactor: { value: 0.6 },
      uAutumnFactor: { value: 0 },
      uGlacierFactor: { value: 0 },
      uAuroraFactor: { value: 0 },
      uCosmosFactor: { value: 0 },
      uCosmosStars: { value: 0 },
      uCosmosNebulae: { value: 0 },
      uCosmosGalaxies: { value: 0 },
      uSakuraSunrise: { value: 0 },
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
      uniform float uDawnFactor;
      uniform float uSunsetProgress;
      uniform float uDuskFactor;
      uniform float uAutumnFactor;
      uniform float uGlacierFactor;
      uniform float uAuroraFactor;
      uniform float uCosmosFactor;
      uniform float uCosmosStars;
      uniform float uCosmosNebulae;
      uniform float uCosmosGalaxies;
      uniform float uSakuraSunrise;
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

        // Dynamic atmospheric sky gradient: Dusk -> Midnight -> Autumn Plum -> Glacier Arctic -> Starry Indigo Aurora Fjord -> Golden Sunset -> Deep Space -> Pastel Sakura Sunrise!
        vec3 zenith = mix(vec3(0.003, 0.005, 0.014), vec3(0.055, 0.032, 0.112), uDawnFactor);
        zenith = mix(zenith, vec3(0.014, 0.007, 0.022), uAutumnFactor * 0.65);
        zenith = mix(zenith, vec3(0.004, 0.010, 0.024), uGlacierFactor * 0.6);
        zenith = mix(zenith, vec3(0.004, 0.007, 0.024), uAuroraFactor * 0.85);
        zenith = mix(zenith, vec3(0.001, 0.002, 0.006), uCosmosFactor);
        zenith = mix(zenith, vec3(0.082, 0.068, 0.168), uSakuraSunrise);

        vec3 midNight = mix(vec3(0.009, 0.016, 0.036), mix(vec3(0.24, 0.088, 0.125), vec3(0.11, 0.042, 0.095), uSunsetProgress * 0.72), uDawnFactor);
        midNight = mix(midNight, vec3(0.055, 0.022, 0.052), uAutumnFactor * 0.72);
        midNight = mix(midNight, vec3(0.014, 0.034, 0.062), uGlacierFactor * 0.68);
        midNight = mix(midNight, vec3(0.014, 0.014, 0.048), uAuroraFactor * 0.85);
        midNight = mix(midNight, vec3(0.003, 0.005, 0.014), uCosmosFactor);
        midNight = mix(midNight, vec3(0.36, 0.19, 0.31), uSakuraSunrise);

        vec3 duskHorizon = vec3(0.038, 0.048, 0.102);
        vec3 nightHorizon = vec3(0.022, 0.037, 0.068);
        // Deep cinematic golden-crimson sunset horizon deepening into twilight crimson-amber as the sun sinks below the horizon!
        vec3 sunsetHorizon = mix(vec3(0.54, 0.18, 0.075), vec3(0.34, 0.095, 0.065), uSunsetProgress * 0.68);
        vec3 horizon = mix(mix(nightHorizon, duskHorizon, uDuskFactor), sunsetHorizon, uDawnFactor);
        horizon = mix(horizon, vec3(0.145, 0.055, 0.095), uAutumnFactor * 0.78);
        horizon = mix(horizon, vec3(0.042, 0.088, 0.145), uGlacierFactor * 0.78);
        horizon = mix(horizon, vec3(0.016, 0.042, 0.058), uAuroraFactor * 0.88);
        horizon = mix(horizon, vec3(0.006, 0.009, 0.022), uCosmosFactor);
        horizon = mix(horizon, vec3(0.86, 0.45, 0.52), uSakuraSunrise);

        vec3 airglow = mix(vec3(0.012, 0.026, 0.032), vec3(0.18, 0.068, 0.028), uDawnFactor);
        airglow = mix(airglow, vec3(0.028, 0.088, 0.068), uAuroraFactor * 0.85);
        airglow = mix(airglow, vec3(0.28, 0.13, 0.17), uSakuraSunrise);
        airglow *= (1.0 - uCosmosFactor * 0.85) * exp(-pow((elev - 0.14) * 4.6, 2.0));

        vec3 col = mix(horizon, midNight, smoothstep(0.02, 0.42 + uDawnFactor * 0.12 + uSakuraSunrise * 0.10, elev));
        col = mix(col, zenith, smoothstep(0.36 + uDawnFactor * 0.10 + uSakuraSunrise * 0.08, 0.86, elev));
        col += airglow;
        // Subtle royal indigo-violet, rose-plum & emerald auroral atmospheric scatter across Station 08 northern sky (Reference Photos 1 & 2)
        if (uAuroraFactor > 0.01) {
          float leftVioletWash = smoothstep(0.28, -0.78, dir.x) * smoothstep(0.03, 0.36, elev) * (1.0 - smoothstep(0.56, 0.94, elev));
          float rightPlumWash = smoothstep(-0.12, 0.78, dir.x) * smoothstep(0.14, 0.48, elev) * (1.0 - smoothstep(0.68, 0.96, elev));
          float lowGreenWash = exp(-pow((elev - 0.11) * 6.8, 2.0)) * smoothstep(-0.2, 0.85, -dir.z);
          col += (
            vec3(0.135, 0.028, 0.215) * leftVioletWash * 0.68 +
            vec3(0.125, 0.024, 0.165) * rightPlumWash * 0.52 +
            vec3(0.022, 0.115, 0.068) * lowGreenWash * 0.62
          ) * uAuroraFactor;
        }
        // Warm golden-amber & vermilion sunset atmospheric Mie scattering following the sinking Setting Sun!
        float sunElevSky = mix(0.172, -0.028, uSunsetProgress);
        vec3 sunsetSunDir = normalize(vec3(0.03, sunElevSky, -0.986));
        float sunsetDot = max(0.0, dot(dir, sunsetSunDir));
        float sunsetGlow = (pow(sunsetDot, 3.2) * 0.24 + pow(sunsetDot, 12.0) * 0.22 + pow(sunsetDot, 36.0) * 0.14) * uDawnFactor * (1.0 - uCosmosFactor);
        col += mix(vec3(0.84, 0.30, 0.09), vec3(0.96, 0.56, 0.18), pow(sunsetDot, 8.0)) * sunsetGlow * smoothstep(-0.02, 0.28, elev);

        // Soft pastel rose-peach & pearl-gold sunrise bloom illuminating the Sakura Rebirth bridge ahead!
        vec3 sakuraSunDir = normalize(vec3(0.04, 0.13, -0.988));
        float sakuraSunDot = max(0.0, dot(dir, sakuraSunDir));
        float sakuraBloom = (pow(sakuraSunDot, 3.0) * 0.28 + pow(sakuraSunDot, 11.0) * 0.26 + pow(sakuraSunDot, 40.0) * 0.24) * uSakuraSunrise;
        col += mix(vec3(0.96, 0.52, 0.58), vec3(1.0, 0.86, 0.78), pow(sakuraSunDot, 7.0)) * sakuraBloom * smoothstep(-0.02, 0.30, elev);

        // Authentic craggy alpine horizon ridges (opening lower in Aurora Fjord & Cosmic Observatory for a vast open northern sky!)
        float az = atan(dir.x, dir.z);
        float ridgeOpen = 1.0 - uCosmosFactor * 0.62 - uAuroraFactor * 0.45;
        float farRidge = (0.032 + ridgedMountain(az, 3.1) * 0.072) * ridgeOpen;
        float nearRidge = (0.008 + ridgedMountain(az + 1.4, 8.7) * 0.044) * ridgeOpen;

        // Physically-accurate lunar atmospheric Rayleigh + Mie forward scattering & faint 22-deg ice halo (cleared in Aurora Fjord, Sunset, Deep Space & Sakura Sunrise)
        float moonDot = max(0.0, dot(dir, uMoonDir));
        float moonAngle = acos(clamp(dot(dir, uMoonDir), -1.0, 1.0));
        float lunarVis = (1.0 - uCosmosFactor * 0.90) * (1.0 - uDawnFactor * 0.96) * (1.0 - uAuroraFactor * 0.95) * (1.0 - uSakuraSunrise * 0.86);
        float wideScatter = pow(moonDot, 5.5) * 0.075 * lunarVis;
        float innerAureole = (pow(moonDot, 42.0) * 0.16 + pow(moonDot, 160.0) * 0.22) * lunarVis;
        float iceRing22 = exp(-pow((moonAngle - 0.38) * 26.0, 2.0)) * 0.024 * smoothstep(0.04, 0.20, elev) * lunarVis;
        col += vec3(0.42, 0.56, 0.82) * wideScatter;
        col += vec3(0.68, 0.78, 0.94) * (innerAureole + iceRing22);

        // --- REALISTIC MILKY WAY GALACTIC CORE, GREAT RIFT DARK DUST & DEEP-SPACE NEBULAE ---
        vec3 galNormal = normalize(vec3(0.58, 0.62, -0.52));
        vec3 galU = normalize(cross(vec3(0.0, 1.0, 0.0), galNormal));
        vec3 galV = normalize(cross(galNormal, galU));
        float galLat = dot(dir, galNormal);
        float galLon = atan(dot(dir, galV), dot(dir, galU));

        float bandEnvelope = exp(-galLat * galLat * (14.0 - uCosmosFactor * 5.2)) * smoothstep(farRidge + 0.02, 0.22, dir.y);
        float moonWashout = mix(smoothstep(0.96, 0.65, moonDot), 1.0, uCosmosFactor);
        vec2 mwUv = vec2(galLon * 2.6, galLat * 6.5);
        float warp = fbm(mwUv * 1.4 + vec2(2.3, 4.1));
        float starClouds = fbm(mwUv * 2.4 + vec2(warp * 1.2, -warp * 0.8));
        float fineDust = fbm(mwUv * 5.6 + vec2(starClouds * 1.6, 1.9));
        // Dark interstellar dust lane (Great Rift) bisecting the galactic equator
        float riftBand = exp(-pow((galLat + (warp - 0.5) * 0.14) * 14.0, 2.0));
        float darkRift = riftBand * smoothstep(0.30, 0.72, fineDust);

        vec3 coreWarm = mix(vec3(0.145, 0.130, 0.118), vec3(0.38, 0.30, 0.22), clamp(uCosmosFactor * 0.55 + uCosmosStars * 0.65 + uCosmosGalaxies * 0.45, 0.0, 1.0));
        vec3 armCool = mix(vec3(0.056, 0.082, 0.148), vec3(0.12, 0.18, 0.34), clamp(uCosmosFactor * 0.55 + uCosmosStars * 0.65 + uCosmosGalaxies * 0.45, 0.0, 1.0));
        vec3 mwColor = mix(armCool, coreWarm, smoothstep(0.32, 0.80, starClouds) * exp(-galLat * galLat * 18.0));
        float mwStrength = bandEnvelope * moonWashout * (0.40 + 0.60 * starClouds) * (1.0 - darkRift * 0.78) * (1.0 - uDawnFactor * 0.92) * (1.0 - uSakuraSunrise * 0.92);
        float mwCosmosBoost = uCosmosFactor * 0.45 + uCosmosStars * 1.15 + uCosmosGalaxies * 0.65;
        col += mwColor * mwStrength * (0.86 + mwCosmosBoost);

        // Astrophotography Emission & Reflection Nebulae (Carina/Orion H-alpha crimson, O-III teal) blooming during Station 11 (Nebulosas)
        float nebSkyStrength = uCosmosNebulae * 1.25 + uCosmosFactor * 0.18;
        if (nebSkyStrength > 0.01 && dir.y > farRidge) {
          vec2 nebUv = vec2(galLon * 1.85, galLat * 4.2);
          float nWarp = fbm(nebUv * 1.6 + vec2(4.7, -2.1));
          float hAlpha = smoothstep(0.40, 0.76, fbm(nebUv * 2.6 + vec2(nWarp * 1.4, 0.8)));
          float oIII = smoothstep(0.44, 0.80, fbm(nebUv * 3.2 + vec2(-nWarp * 1.1, 3.4)));
          float nebEnv = exp(-galLat * galLat * 3.6) * smoothstep(farRidge + 0.02, 0.18, dir.y);
          vec3 emissionCol =
            vec3(0.36, 0.11, 0.17) * hAlpha * 0.92 +
            vec3(0.085, 0.25, 0.32) * oIII * 0.88;
          col += emissionCol * nebEnv * (1.0 - darkRift * 0.56) * nebSkyStrength;
        }

        // --- SOFT UNDULATING POLAR AURORA BOREALIS CURTAINS (heightened over Glacial Frost Valley, clearing for Deep Space!) ---
        if (dir.y > 0.08 && dir.y < 0.72 && uCosmosFactor < 0.96) {
          vec2 auProj = dir.xz / (dir.y + 0.34);
          float slowT = uTime * 0.085;
          float ribbonWaveA = sin(auProj.x * 1.15 + slowT * 1.2) * 0.42 + cos(auProj.x * 2.35 - slowT * 0.75) * 0.18;
          float bandDistA = abs(auProj.y + 1.55 - ribbonWaveA);
          float ribbonA = exp(-bandDistA * bandDistA * 2.8);

          float ribbonWaveB = cos(auProj.x * 0.85 - slowT * 0.95 + 1.1) * 0.52 + sin(auProj.x * 1.9 + slowT * 0.65) * 0.22;
          float bandDistB = abs(auProj.y + 2.25 - ribbonWaveB);
          float ribbonB = exp(-bandDistB * bandDistB * 2.1) * 0.78;

          float combinedRibbon = clamp(ribbonA + ribbonB, 0.0, 1.3);
          float rayCoord = auProj.x * 7.5 + sin(auProj.y * 2.4 + slowT) * 1.4;
          float rays = 0.52 + 0.48 * fbm(vec2(rayCoord, dir.y * 1.9 - slowT * 0.9));
          float fineCurtains = 0.62 + 0.38 * sin(rayCoord * 2.8 + uTime * 0.45);

          float elevMask = smoothstep(farRidge + 0.035, 0.16, dir.y) * (1.0 - smoothstep(0.38, 0.66, dir.y));
          float altitudeT = clamp((dir.y - 0.11) / 0.38, 0.0, 1.0);
          float lowerEdgeBoost = exp(-pow((dir.y - 0.17) * 10.5, 2.0)) * 0.52;

          vec3 auroraEmerald = vec3(0.08, 0.72, 0.50);
          vec3 auroraTeal = vec3(0.11, 0.52, 0.68);
          vec3 auroraViolet = vec3(0.38, 0.18, 0.58);
          vec3 auroraCol = mix(auroraEmerald, auroraTeal, smoothstep(0.14, 0.56, altitudeT));
          auroraCol = mix(auroraCol, auroraViolet, smoothstep(0.50, 0.95, altitudeT));

          float auroraMoonFade = smoothstep(0.965, 0.72, moonDot) * (1.0 - uDawnFactor * 0.88) * (1.0 - uAuroraFactor * 0.88) * (1.0 - uCosmosFactor * 0.92) * (1.0 - uSakuraSunrise * 0.92);
          float glacierBoost = 1.0 + uGlacierFactor * 0.35;
          float auroraStrength = combinedRibbon * (rays * fineCurtains + lowerEdgeBoost) * elevMask * auroraMoonFade * glacierBoost * 0.34;
          col += auroraCol * auroraStrength;
        }

        // --- LAYERED VOLUMETRIC NOCTURNAL, SUNSET & SAKURA SUNRISE CLOUD DECKS (clearing smoothly in Aurora Fjord & Cosmic Station!) ---
        if (dir.y > 0.015 && uCosmosFactor < 0.96 && uAuroraFactor < 0.95) {
          vec2 cloudUv = dir.xz / (dir.y + 0.24);
          vec2 driftA = vec2(uTime * 0.0062, uTime * 0.0024);
          vec2 driftB = vec2(-uTime * 0.0038, uTime * 0.0046);
          float cWarp = fbm(cloudUv * 0.72 + driftA);
          float highCirrus = fbm(cloudUv * vec2(1.42, 2.28) + driftA * 1.55 + vec2(cWarp * 0.9, -cWarp * 0.5));
          float lowCumulus = fbm(cloudUv * vec2(0.88, 1.15) + driftB + vec2(cWarp * 0.65, cWarp * 0.45));
          float elevBand = smoothstep(0.025, 0.20, dir.y) * (1.0 - smoothstep(0.64, 0.94, dir.y) * 0.42);
          float cirrusMask = smoothstep(0.46, 0.80, highCirrus) * elevBand;
          float cumulusMask = smoothstep(0.49, 0.78, lowCumulus) * smoothstep(0.03, 0.16, dir.y) * (1.0 - smoothstep(0.42, 0.74, dir.y));

          float silverLining = pow(moonDot, 4.0) * 0.85 + pow(moonDot, 16.0) * 1.15;
          float dawnEdge = pow(max(0.0, dot(dir, sunsetSunDir)), 2.4) * uDawnFactor;
          float sakuraEdge = pow(sakuraSunDot, 2.2) * uSakuraSunrise;
          vec3 darkCloud = mix(vec3(0.012, 0.019, 0.034), vec3(0.22, 0.095, 0.090), uDawnFactor);
          darkCloud = mix(darkCloud, vec3(0.06, 0.028, 0.058), uAutumnFactor * 0.65);
          darkCloud = mix(darkCloud, vec3(0.26, 0.15, 0.23), uSakuraSunrise);
          vec3 moonlitCloud = vec3(0.19, 0.26, 0.39) * (0.20 + silverLining) * (1.0 - uDawnFactor * 0.85) * (1.0 - uSakuraSunrise * 0.85);
          vec3 dawnLitCloud = mix(vec3(0.82, 0.34, 0.14), vec3(1.0, 0.68, 0.26), dawnEdge) * (0.32 + dawnEdge * 1.15) * uDawnFactor;
          vec3 sakuraLitCloud = mix(vec3(0.86, 0.48, 0.56), vec3(1.0, 0.84, 0.78), sakuraEdge) * (0.34 + sakuraEdge * 0.88) * uSakuraSunrise;
          vec3 cloudCol = darkCloud + moonlitCloud + dawnLitCloud + sakuraLitCloud;

          float cloudCover = clamp(cirrusMask * 0.44 + cumulusMask * 0.52, 0.0, 0.74) * (1.0 - uCosmosFactor) * (1.0 - uAuroraFactor * 0.96);
          col = mix(col, cloudCol, cloudCover);
        }

        // Far misty alpine mountain range with delicate moonlit, golden-sunset, or pastel Sakura Sunrise ridge rim
        float sunCorridorOpen = 1.0 - pow(sunsetDot, 5.0) * uDawnFactor * 0.72;
        float effFarRidge = farRidge * sunCorridorOpen;
        float effNearRidge = nearRidge * sunCorridorOpen;
        float farMask = 1.0 - smoothstep(effFarRidge - 0.008, effFarRidge + 0.012, dir.y);
        float farRim = smoothstep(effFarRidge - 0.028, effFarRidge, dir.y) * farMask;
        vec3 nightFarMtn = mix(vec3(0.012, 0.020, 0.038), vec3(0.022, 0.036, 0.064), smoothstep(-0.02, effFarRidge, dir.y));
        vec3 sunsetFarMtn = mix(vec3(0.24, 0.090, 0.065), vec3(0.42, 0.16, 0.085), smoothstep(-0.02, effFarRidge, dir.y))
          + vec3(0.32, 0.12, 0.05) * pow(sunsetDot, 3.0);
        vec3 sakuraFarMtn = mix(vec3(0.18, 0.11, 0.18), vec3(0.34, 0.19, 0.27), smoothstep(-0.02, effFarRidge, dir.y))
          + vec3(0.30, 0.16, 0.20) * pow(sakuraSunDot, 3.0);
        vec3 farMountainCol = mix(nightFarMtn, sunsetFarMtn, uDawnFactor);
        farMountainCol = mix(farMountainCol, sakuraFarMtn, uSakuraSunrise);
        farMountainCol = mix(farMountainCol, vec3(0.005, 0.007, 0.016), uCosmosFactor);
        vec3 rimLightCol = mix(
          vec3(0.055, 0.082, 0.135) * (0.35 + wideScatter * 8.0),
          vec3(0.58, 0.26, 0.10) * (0.32 + pow(sunsetDot, 2.5) * 0.45),
          uDawnFactor
        );
        rimLightCol = mix(rimLightCol, vec3(0.72, 0.40, 0.48) * (0.36 + pow(sakuraSunDot, 2.5) * 0.48), uSakuraSunrise);
        farMountainCol += rimLightCol * farRim;
        col = mix(col, farMountainCol, farMask * 0.94);

        // Closer forested mountain foothills silhouetted against the warm sunset or rosy sunrise mist
        float nearMask = 1.0 - smoothstep(effNearRidge - 0.006, effNearRidge + 0.008, dir.y);
        float nearRim = smoothstep(effNearRidge - 0.018, effNearRidge, dir.y) * nearMask;
        vec3 nightNearMtn = vec3(0.008, 0.014, 0.026);
        vec3 sunsetNearMtn = vec3(0.14, 0.058, 0.048) + vec3(0.22, 0.085, 0.04) * pow(sunsetDot, 3.5) + vec3(0.46, 0.20, 0.08) * nearRim * 0.35;
        vec3 sakuraNearMtn = vec3(0.12, 0.072, 0.12) + vec3(0.22, 0.11, 0.15) * pow(sakuraSunDot, 3.2) + vec3(0.62, 0.34, 0.42) * nearRim * 0.38;
        vec3 nearMountainCol = mix(mix(nightNearMtn, sunsetNearMtn, uDawnFactor), sakuraNearMtn, uSakuraSunrise);
        nearMountainCol = mix(nearMountainCol, vec3(0.003, 0.005, 0.011), uCosmosFactor);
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
      uStarVis: { value: 1.0 },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aMag;
      attribute float aPhase;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform vec3 uMoonDir;
      uniform float uStarVis;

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
        vAlpha = horizonVis * moonClear * twinkle * uStarVis * (0.58 + pow(aMag, 0.72) * 0.68);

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
      uOpacity: { value: 1.0 },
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
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        if (uOpacity < 0.01) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 0.90) discard;

        vec4 tex = texture2D(uMoonMap, vUv);
        float edgeMask = 1.0 - smoothstep(0.84, 0.895, r);
        float alpha = tex.a * edgeMask * uOpacity;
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

const SUNSET_SUN_DIR = new THREE.Vector3(0.03, 0.165, -0.986).normalize();

/**
 * Giant photorealistic telephoto setting Sun for Station 08 (Atardecer):
 * Renders a natural photographic setting solar disk with warm golden-orange
 * atmospheric limb darkening and a soft horizon corona (zero dark center sunspot blotches).
 */
function createRealSunsetSun(
  maxAnisotropy: number,
  haloTexture: THREE.Texture
): {
  group: THREE.Group;
  sunMaterial: THREE.ShaderMaterial;
  haloMaterial: THREE.SpriteMaterial;
  sunTexture: THREE.Texture;
} {
  const group = new THREE.Group();
  group.visible = false;

  const loader = new THREE.TextureLoader();
  const sunTexture = loader.load('/src/assets/images/real_sunset_sun.webp');
  sunTexture.colorSpace = THREE.SRGBColorSpace;
  sunTexture.minFilter = THREE.LinearMipmapLinearFilter;
  sunTexture.magFilter = THREE.LinearFilter;
  sunTexture.anisotropy = maxAnisotropy;

  // Soft warm crimson-amber sunset atmospheric corona (restrained so zero whiteout occurs)
  const haloMaterial = new THREE.SpriteMaterial({
    map: haloTexture,
    color: 0xff6424,
    transparent: true,
    opacity: 0.0,
    fog: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const haloSprite = new THREE.Sprite(haloMaterial);
  haloSprite.position.copy(SUNSET_SUN_DIR).multiplyScalar(196);
  haloSprite.scale.set(138, 138, 1);
  haloSprite.renderOrder = -7;
  group.add(haloSprite);

  // Monumental real photographic setting Sun disk hovering majestically over the open Sunset Lagoon horizon
  const sunGeo = new THREE.PlaneGeometry(72, 72);
  const sunMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uSunMap: { value: sunTexture },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uSunsetProgress: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uSunMap;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uSunsetProgress;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbmCloud(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise2D(p);
          p = p * 2.12 + vec2(13.7, -7.3);
          a *= 0.5;
        }
        return v;
      }

      // Procedural distant bird silhouette with animated flapping wings
      float birdSilhouette(vec2 uv, vec2 center, float scale, float flapPhase) {
        vec2 q = (uv - center) / scale;
        q.x /= 1.85;
        float symX = abs(q.x);
        if (symX > 1.05 || abs(q.y) > 0.85) return 0.0;
        float flap = sin(flapPhase) * 0.34;
        // Arched seagull/heron wing camber curve
        float wingArch = sin(clamp(symX, 0.0, 1.0) * 2.55) * 0.22 + flap * pow(symX, 1.15);
        float thickness = mix(0.085, 0.012, pow(clamp(symX, 0.0, 1.0), 0.78)) * smoothstep(1.02, 0.72, symX);
        float d = abs(q.y - wingArch);
        return smoothstep(thickness, thickness * 0.22, d);
      }

      void main() {
        if (uOpacity < 0.005) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 0.98) discard;

        // Normalized solar radius (solar photosphere edge at rDisk = 1.0 -> r = 0.66)
        float rDisk = r / 0.66;

        // Subtle atmospheric mirage refraction wave along the lower solar rim near the horizon
        float mirageWave = sin(p.y * 42.0 + uTime * 1.8) * 0.0045 * smoothstep(0.55, 1.02, rDisk) * smoothstep(0.25, -0.85, p.y);
        float rMirage = length(p + vec2(mirageWave, 0.0)) / 0.66;

        // Sample real photosphere granulation from the inner bright solar region of real_sunset_sun.webp
        vec2 innerUv = clamp(vec2(0.5) + p * 0.34, 0.16, 0.84);
        vec3 photoTex = texture2D(uSunMap, innerUv).rgb;
        float granLuma = dot(photoTex, vec3(0.299, 0.587, 0.114));
        float granulation = clamp(0.88 + (granLuma - 0.52) * 0.34, 0.78, 1.08);

        // Physical Eddington-Barbier 3D spherical solar limb darkening: mu = cos(theta) = sqrt(1 - rDisk^2)
        float mu = sqrt(max(0.0, 1.0 - min(1.0, rMirage * rMirage)));
        float limbDark = pow(mu, 0.48);

        // Vertical atmospheric Rayleigh extinction across the setting solar disk (warmer crimson-amber toward lower limb)
        float horizonExtinction = smoothstep(0.65, -0.75, p.y);

        // HDR Photosphere palette: incandescent golden-ivory core -> molten amber mid-disk -> glowing solar-orange limb
        // All channels exceed the sunset sky backdrop so NormalBlending never darkens or greys the solar rim!
        vec3 coreCol = vec3(1.38, 1.08, 0.54);
        vec3 midCol = vec3(1.22, 0.74, 0.24);
        vec3 limbCol = vec3(1.02, 0.44, 0.14);

        vec3 diskCol = mix(limbCol, midCol, smoothstep(0.0, 0.55, limbDark));
        diskCol = mix(diskCol, coreCol, smoothstep(0.38, 0.94, limbDark));
        diskCol *= granulation;
        diskCol = mix(diskCol, diskCol * vec3(1.0, 0.74, 0.48), horizonExtinction * 0.30);

        // Smooth solar photosphere edge blending directly into the golden atmospheric halo (zero dark rim!)
        float diskMask = 1.0 - smoothstep(0.92, 0.995, rMirage);

        // --- 1. DELICATE GOLDEN-CRIMSON STRATOCUMULUS SUNSET CLOUD WISPS ACROSS THE LOWER SOLAR DISK ---
        float cloudDrift = uTime * 0.012;
        vec2 cUv1 = vec2(p.x * 1.55 - cloudDrift, (p.y + 0.26) * 10.5);
        vec2 cUv2 = vec2(p.x * 1.95 + cloudDrift * 0.72 + 4.2, (p.y + 0.11) * 12.5);
        vec2 cUv3 = vec2(p.x * 1.35 - cloudDrift * 0.55 + 8.7, (p.y + 0.42) * 11.5);

        float n1 = fbmCloud(cUv1 * 1.6);
        float n2 = fbmCloud(cUv2 * 1.7);
        float n3 = fbmCloud(cUv3 * 1.5);

        float bandEnv1 = exp(-pow((p.y + 0.26 + (n1 - 0.5) * 0.05) / 0.042, 2.0)) * smoothstep(0.38, 0.78, n1);
        float bandEnv2 = exp(-pow((p.y + 0.11 + (n2 - 0.5) * 0.04) / 0.032, 2.0)) * smoothstep(0.42, 0.80, n2) * 0.72;
        float bandEnv3 = exp(-pow((p.y + 0.42 + (n3 - 0.5) * 0.05) / 0.046, 2.0)) * smoothstep(0.36, 0.76, n3) * 0.84;

        float horizSpan = 1.0 - smoothstep(0.45, 0.82, abs(p.x));
        float cloudDensity = clamp((bandEnv1 + bandEnv2 + bandEnv3) * horizSpan, 0.0, 0.62) * diskMask;
        float cloudRim = smoothstep(0.06, 0.28, cloudDensity) * (1.0 - smoothstep(0.30, 0.58, cloudDensity));
        vec3 cloudCoreCol = mix(vec3(0.76, 0.28, 0.11), vec3(0.96, 0.48, 0.18), smoothstep(-0.48, 0.0, p.y));
        vec3 cloudRimCol = vec3(1.38, 0.88, 0.36);
        vec3 litCloudCol = mix(cloudCoreCol, cloudRimCol, cloudRim * 0.72);

        // --- 2. GRACEFUL V-FORMATION FLOCK OF BIRD SILHOUETTES GLIDING ACROSS THE SETTING SUN ---
        float flockCycle = mod(uTime * 0.032, 1.10) - 0.55;
        vec2 leadPos = vec2(flockCycle, 0.10 + sin(uTime * 0.35) * 0.03);
        float birdMask = 0.0;
        for (int i = 0; i < 7; i++) {
          float fi = float(i);
          float wingSide = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
          float rank = floor((fi + 1.0) * 0.5);
          vec2 offset = vec2(-rank * 0.072, wingSide * rank * 0.042 + sin(uTime * 1.1 + fi) * 0.006);
          float bScale = 0.028 - rank * 0.0024;
          float flapPhase = uTime * 6.2 + fi * 1.18;
          birdMask = max(birdMask, birdSilhouette(p, leadPos + offset, bScale, flapPhase));
        }
        birdMask *= smoothstep(0.95, 0.72, rMirage);

        // Composite solar photosphere + back-lit stratocumulus sunset clouds + bird silhouettes
        vec3 finalCol = mix(diskCol, litCloudCol, cloudDensity * 0.58);
        // Deepen into rich sunset crimson-amber as the solar disk sinks into the horizon (Rayleigh sunset reddening)
        finalCol = mix(finalCol, finalCol * vec3(1.06, 0.72, 0.44), uSunsetProgress * 0.52);
        vec3 birdCol = vec3(0.32, 0.09, 0.05);
        finalCol = mix(finalCol, birdCol, birdMask * 0.88);

        // Progressive sunset horizon occlusion: as uSunsetProgress goes 0 -> 1, the solar disk sinks behind the distant horizon ridge!
        float horizonCutY = mix(-0.92, 0.68, pow(uSunsetProgress, 1.28));
        float ridgeContour = sin(p.x * 4.2 + 0.6) * 0.022 + cos(p.x * 8.5 - 1.1) * 0.011;
        float horizonMask = smoothstep(horizonCutY + ridgeContour - 0.032, horizonCutY + ridgeContour + 0.024, p.y);
        float horizonRim = exp(-abs(p.y - (horizonCutY + ridgeContour)) * 22.0) * smoothstep(0.12, 0.35, uSunsetProgress) * diskMask;
        finalCol += vec3(0.42, 0.14, 0.04) * horizonRim;

        float finalAlpha = clamp(diskMask * horizonMask * uOpacity, 0.0, 1.0);
        if (finalAlpha < 0.005) discard;

        gl_FragColor = vec4(finalCol, finalAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const sunMesh = new THREE.Mesh(sunGeo, sunMaterial);
  sunMesh.position.copy(SUNSET_SUN_DIR).multiplyScalar(190);
  sunMesh.lookAt(0, 0, 0);
  sunMesh.renderOrder = -6;
  group.add(sunMesh);

  return { group, sunMaterial, haloMaterial, sunTexture };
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
      start: new THREE.Vector3(-0.36, 0.46, -0.81).normalize(),
      vel: new THREE.Vector3(0.44, -0.22, -0.07).normalize(),
      period: 6.2,
      offset: 0.9,
      duration: 0.82,
    },
    {
      start: new THREE.Vector3(0.46, 0.49, -0.74).normalize(),
      vel: new THREE.Vector3(-0.40, -0.26, -0.09).normalize(),
      period: 8.4,
      offset: 3.1,
      duration: 0.74,
    },
    {
      start: new THREE.Vector3(-0.12, 0.56, -0.82).normalize(),
      vel: new THREE.Vector3(0.34, -0.32, -0.05).normalize(),
      period: 9.8,
      offset: 5.4,
      duration: 0.76,
    },
    {
      start: new THREE.Vector3(0.24, 0.42, -0.87).normalize(),
      vel: new THREE.Vector3(-0.46, -0.19, -0.06).normalize(),
      period: 11.2,
      offset: 7.2,
      duration: 0.7,
    },
    {
      start: new THREE.Vector3(-0.52, 0.36, -0.77).normalize(),
      vel: new THREE.Vector3(0.48, -0.18, -0.08).normalize(),
      period: 12.8,
      offset: 2.3,
      duration: 0.78,
    },
    {
      start: new THREE.Vector3(0.08, 0.62, -0.78).normalize(),
      vel: new THREE.Vector3(-0.30, -0.36, -0.05).normalize(),
      period: 14.0,
      offset: 9.6,
      duration: 0.72,
    },
  ];

  for (const s of specs) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(6);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const material = new THREE.LineBasicMaterial({
      color: 0xf6f9ff,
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
  snowTexture: THREE.Texture,
  fogColor: THREE.Color
): THREE.Mesh {
  const width = 104;
  // 164u ribbon centered at uCameraZ - 64 extends from +18 behind to -146 ahead, dissolving smoothly in fog before the edge
  const length = 164;
  const geo = new THREE.PlaneGeometry(width, length, 80, 180);
  geo.rotateX(-Math.PI / 2);

  const mat = createTerrainShaderMaterial(terrainTexture, snowTexture, fogColor);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -5;
  return mesh;
}

function createLakeSurface(
  snowTexture: THREE.Texture,
  fogColor: THREE.Color
): THREE.Mesh {
  const width = 54;
  const length = 164;
  const geo = new THREE.PlaneGeometry(width, length, 64, 196);
  geo.rotateX(-Math.PI / 2);

  const mat = createLakeShaderMaterial(snowTexture, fogColor);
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

    // Keep flowers and ferns seated organically along the riverbanks & hillsides
    // (leaving the open river water clear for bamboo reflections, lotus pads, cranes & swimming koi!)
    const u = rng();
    const side = rng() < 0.5 ? -1 : 1;
    let lateralX: number;
    if (u < 0.22) {
      // Shoreline fern & low bloom edge
      lateralX = side * (4.8 + rng() * 3.8);
    } else if (u < 0.78) {
      // Primary sloping rose & meadow canyon banks
      const dist = 6.2 + Math.pow(rng(), 1.08) * (isLeaf ? 18.5 : 17.5);
      lateralX = side * dist;
    } else {
      // High canyon ridges for continuous moonlit horizon texture
      const dist = 18.0 + rng() * 15.5;
      lateralX = side * dist;
    }

    const liftY = isLeaf
      ? 0.12 + rng() * 0.62
      : 0.28 + rng() * 0.88 + (Math.abs(lateralX) > 11 ? rng() * 0.34 : 0);

    positions[i * 3] = lateralX;
    positions[i * 3 + 1] = liftY;
    positions[i * 3 + 2] = z;

    // Weighted species distribution: balanced heirloom roses & woodland wild blooms
    let tileIdx: number;
    let isRose = false;
    if (isLeaf) {
      tileIdx = Math.floor(rng() * 4);
    } else if (rng() < 0.52) {
      tileIdx = roseTiles[Math.floor(rng() * roseTiles.length)];
      isRose = true;
    } else {
      tileIdx = meadowTiles[Math.floor(rng() * meadowTiles.length)];
    }

    // Rich natural woodland scale — lush clustered wildflowers & mossy undergrowth complementing 3D ferns, sakura trees & bushes
    const centerAtten = Math.abs(lateralX) < 8.5 ? 0.78 : 0.98;
    const roseScaleBoost = isRose ? 1.02 : 0.96;
    scales[i] = isLeaf
      ? (0.85 + Math.pow(rng(), 1.25) * 1.05) * centerAtten
      : (0.48 + Math.pow(rng(), 1.45) * 0.72) * centerAtten * roseScaleBoost;

    // Natural moonlit botanical pigment with organic cluster variation
    const clusterWave =
      Math.sin(z * 0.08 + lateralX * 0.12) * 0.5 +
      Math.cos(z * 0.17 - lateralX * 0.09) * 0.5;
    const paletteBias = Math.abs(clusterWave + rng() * 0.65);
    const paletteIdx =
      Math.floor(paletteBias * palette.length) % palette.length;
    tmpColor.copy(palette[paletteIdx]);
    tmpColor.offsetHSL(
      (rng() - 0.5) * 0.035,
      isLeaf ? -0.02 : -0.08,
      isLeaf ? -0.03 : -0.05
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
  new THREE.Color('#f7bdd0'), // Classic soft Japanese Sakura blossom petal
  new THREE.Color('#fde2eb'), // Moonlit blush sakura petal
  new THREE.Color('#eb8fae'), // Romantic cherry-rose petal
  new THREE.Color('#fff4f7'), // Delicate pearl-white cherry petal
  new THREE.Color('#d94b6e'), // Accent crimson rose petal
  new THREE.Color('#f3abc4'), // Pale sakura dusk pink petal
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
    positions[i * 3] = (rng() * 2 - 1) * 21;
    positions[i * 3 + 1] = rng() * 11.5;
    positions[i * 3 + 2] = rng() * FLORA_WRAP_LENGTH;

    scales[i] = 0.62 + rng() * 0.92;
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
      // Gravity-accelerating free-fall water spray streaks launched cleanly off the curved waterfall lip
      const uTarget = isTier2
        ? 0.189 + rng() * 0.008
        : 0.084 + rng() * 0.007;
      const baseZ = VALLEY_LOOP_LENGTH * (1 - uTarget);
      positions[i * 3] = (rng() * 2 - 1) * (isTier2 ? 10.0 : 8.2);
      positions[i * 3 + 1] = 0.2 + rng() * 0.9;
      positions[i * 3 + 2] = baseZ;

      scales[i] = 0.48 + rng() * 0.92;
      seeds[i] = rng();

      vels[i * 3] = (rng() * 2 - 1) * 2.2;
      // Negative velocity triggers gravity-accelerated vertical free-fall mode in createSplashShaderMaterial
      vels[i * 3 + 1] = isTier2 ? -(96.0 + rng() * 24.0) : -(64.0 + rng() * 18.0);
      vels[i * 3 + 2] = -(21.5 + rng() * 8.5);
    } else {
      // Upward-billowing churning vapour mist clouds & splash bursts erupting from both deep plunge pools
      const uTarget = isTier2
        ? 0.217 + rng() * 0.018
        : 0.106 + rng() * 0.016;
      const baseZ = VALLEY_LOOP_LENGTH * (1 - uTarget);
      positions[i * 3] = (rng() * 2 - 1) * (isTier2 ? 12.5 : 10.0);
      positions[i * 3 + 1] = 0.4 + rng() * 3.4;
      positions[i * 3 + 2] = baseZ;

      scales[i] = 0.88 + rng() * 1.65;
      seeds[i] = 0.45 + rng() * 0.55;

      vels[i * 3] = (rng() * 2 - 1) * 5.0;
      vels[i * 3 + 1] = 5.4 + rng() * 7.2;
      vels[i * 3 + 2] = -(2.4 + rng() * 4.6);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aVel', new THREE.BufferAttribute(vels, 3));
  return geo;
}

function buildRainGeometry(count: number, seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const seeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rng() - 0.5) * 54.0;
    positions[i * 3 + 1] = rng() * 28.0;
    positions[i * 3 + 2] = (rng() - 0.5) * 68.0;
    speeds[i] = rng();
    seeds[i] = rng();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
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

interface MoonbowEntry {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  baseZ: number;
  heightOffset: number;
}

export interface ValleyCallbacks {
  onLoaded?: () => void;
  onIntroDone?: () => void;
  onProgress?: (progress: number) => void;
  vignetteEl?: HTMLElement | null;
  sprayEl?: HTMLElement | null;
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
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly moonKeyLight: THREE.DirectionalLight;
  private readonly moonRearRim: THREE.DirectionalLight;
  private readonly sceneFog: THREE.Fog;
  private readonly dynamicFogColor = new THREE.Color('#040712');

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private compositePass: ShaderPass | null = null;

  private readonly skyMesh: THREE.Mesh;
  private readonly starPoints: THREE.Points;
  private readonly starMaterial: THREE.ShaderMaterial;
  private readonly moonGroup: THREE.Group;
  private readonly sunsetSunGroup: THREE.Group;
  private readonly sunsetSunMaterial: THREE.ShaderMaterial;
  private readonly sunsetHaloMaterial: THREE.SpriteMaterial;
  private readonly sunsetSunTexture: THREE.Texture;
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
  private readonly rainMaterial: THREE.ShaderMaterial;
  private readonly cascadeMaterials: THREE.ShaderMaterial[];
  private readonly sideCascades: SideCascadeEntry[] = [];
  private readonly moonbows: MoonbowEntry[] = [];
  private readonly lightRays: LightRayEntry[] = [];
  private readonly lakeMists: LightRayEntry[] = [];
  private readonly boat: RowboatController;
  private readonly ecosystem: EcosystemController;
  private readonly wildlife: WildlifeController;
  private readonly cosmos: CosmicVaultController;
  private readonly alpineSnow: AlpineSnowVaultController;
  private readonly auroraBorealis: AuroraBorealisVaultController;
  private readonly cosmicSea: CosmicSeaController;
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
    this.scene.background = this.dynamicFogColor;
    this.sceneFog = new THREE.Fog(fogColor.getHex(), 26, 118);
    this.scene.fog = this.sceneFog;

    // Subtle nocturnal PBR environment reflections (keeps boat wood, brass, stone & pine authentic at night)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Calibrated nocturnal-to-dawn lighting rig for PBR subjects (rowboat, pagodas, bamboo, bridges, cranes)
    this.hemiLight = new THREE.HemisphereLight(0x526f9e, 0x0d1522, 0.96);
    this.scene.add(this.hemiLight);

    this.moonKeyLight = new THREE.DirectionalLight(0xa4c6f5, 1.9);
    this.moonKeyLight.position.copy(MOON_DIR).multiplyScalar(120);
    this.scene.add(this.moonKeyLight);

    // Gentle cool rear moonlight fill (warming to rose-gold at dawn)
    this.moonRearRim = new THREE.DirectionalLight(0x5a79ab, 0.72);
    this.moonRearRim.position.set(-18, 28, 70);
    this.scene.add(this.moonRearRim);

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
    this.textures.snowTexture.anisotropy = maxAnisotropy;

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

    // 1c-2. Giant photorealistic setting Sun for Station 08 (Atardecer)
    const sunsetSun = createRealSunsetSun(
      maxAnisotropy,
      this.textures.moonHaloTexture
    );
    this.sunsetSunGroup = sunsetSun.group;
    this.sunsetSunMaterial = sunsetSun.sunMaterial;
    this.sunsetHaloMaterial = sunsetSun.haloMaterial;
    this.sunsetSunTexture = sunsetSun.sunTexture;
    this.scene.add(this.sunsetSunGroup);

    // 1d. Occasional delicate shooting stars across the upper night sky
    const meteors = createShootingStars();
    this.shootingStarGroup = meteors.group;
    this.shootingStars = meteors.entries;
    this.scene.add(this.shootingStarGroup);

    // 1e. Final Station Cosmic Observatory Vault (Ringed Gas Giant, Ocean Planet, Cratered Moon, Spiral Galaxies & Nebulae)
    this.cosmos = createCosmicVault(maxAnisotropy);
    this.scene.add(this.cosmos.group);

    // 1f. Station 07 Photorealistic Alpine Snow-Capped Mountain Peaks Vault
    this.alpineSnow = createAlpineSnowVault(maxAnisotropy);
    this.scene.add(this.alpineSnow.group);

    // 1f-bis. Station 08 Dedicated Photorealistic Multi-Layered 3D Aurora Borealis Curtains Vault (right before Sunset!)
    this.auroraBorealis = createAuroraBorealisVault();
    this.scene.add(this.auroraBorealis.group);

    // 1g. Stations 10-14 Bioluminescent Whales, Manta Rays, Jellyfish, Sea Turtles & Dolphins beneath the Cosmic Mirror Lake
    this.cosmicSea = createCosmicSeaLife(maxAnisotropy);
    this.scene.add(this.cosmicSea.group);

    // 2. Sculpted multi-biome relief valley terrain ribbon
    this.terrainMesh = createTerrainRibbon(
      this.textures.terrainTexture,
      this.textures.snowTexture,
      fogColor
    );
    this.scene.add(this.terrainMesh);

    // 2b. Animated reflective nocturnal lakes & Station 07 photographic alpine snow sled track
    this.lakeMesh = createLakeSurface(this.textures.snowTexture, fogColor);
    this.scene.add(this.lakeMesh);

    // 2c. Instanced mossy basalt boulders & shoreline stones
    this.boulderMesh = createValleyBoulders(
      this.textures.terrainTexture,
      fogColor
    );
    this.scene.add(this.boulderMesh);

    // 2d. Expansive 720-unit 6-biome nocturnal ecosystem (pine/redwood forest, stone arch bridge, wooden dock, firefly cavern, sanctuary gate, rock arch, lilies & river lanterns)
    this.ecosystem = createValleyEcosystem(maxAnisotropy);
    this.scene.add(this.ecosystem.group);

    // 2e. Living nocturnal wildlife (gliding woodland owls, underwater swimming Koi fish & fluttering lantern moths)
    this.wildlife = createValleyWildlife(maxAnisotropy);
    this.scene.add(this.wildlife.group);

    // 2f. Handcrafted wooden clinker rowboat, warm bow ship lantern & seated human traveler rowing ahead
    this.boat = createRowboatWithTraveler(maxAnisotropy);
    this.scene.add(this.boat.group);

    // 3. Lush ground moss & woodland foliage carpet (4,200 sprites complementing 500 3D ferns & 320 flowering bushes)
    const leafGeo = buildFloraGeometry(4200, true, 1087);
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

    // 4. Lush nocturnal hillside wildflowers & heirloom blossoms (3,400 sprites + 320 3D flowering bushes & 60 Sakura trees)
    const flowerGeo = buildFloraGeometry(3400, false, 4099);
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
      recessBow: number
    ): THREE.PlaneGeometry => {
      const geo = new THREE.PlaneGeometry(w, h, 18, 36);
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < posAttr.count; vi++) {
        const px = posAttr.getX(vi);
        const py = posAttr.getY(vi);
        const tFall = Math.max(0, Math.min(1, 1 - (py + h * 0.5) / h)); // 0 at curved brink -> 1 at plunge pool
        const sCurve = 0.5 - Math.sin(Math.asin(1 - 2 * tFall) / 3);
        const fallZ = lipZ + (plungeZ - lipZ) * sCurve;
        const midArc = Math.sin(tFall * Math.PI);
        // Tuck gently toward the cliff (+Z) instead of bowing outward (-Z) so the veil NEVER crosses the camera lens!
        const cliffHug =
          Math.cos((px / (w * 0.5)) * Math.PI * 0.5) * recessBow * (0.35 + 0.65 * midArc);
        const lipNotch = Math.sin(px * 0.85) * 0.22 * (1 - tFall);
        posAttr.setZ(vi, fallZ + cliffHug + lipNotch);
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

    // 2 Recessed Volumetric Spray Veils per Main Drop tucked cleanly behind the monumental 192u ballistic water sheet
    const mainWaterfallSpecs = [
      // Tier 1 (u: 0.083 -> 0.108, mid u = 0.0955; 76u sheer drop from +192 to +116!)
      { u: 0.0955, exactMidY: 144.0, width: 20.0, height: 64.0, lipZ: 5.6, plungeZ: -12.6, recessBow: 1.0, lateralOffset: 0.0, mat: primaryCascadeMat, order: 1 },
      { u: 0.0955, exactMidY: 141.0, width: 21.8, height: 61.0, lipZ: 4.8, plungeZ: -13.4, recessBow: 0.5, lateralOffset: -0.2, mat: outerMistCascadeMat, order: 2 },
      // Tier 2 Colossal Abyssal Drop (u: 0.188 -> 0.219, mid u = 0.2035; 116u monumental plunge from +116 to 0!)
      { u: 0.2035, exactMidY: 46.0, width: 24.0, height: 98.0, lipZ: 7.2, plungeZ: -17.0, recessBow: 1.2, lateralOffset: 0.0, mat: primaryCascadeMat, order: 1 },
      { u: 0.2035, exactMidY: 43.0, width: 26.0, height: 94.0, lipZ: 6.2, plungeZ: -18.0, recessBow: 0.6, lateralOffset: 0.25, mat: outerMistCascadeMat, order: 2 },
    ];
    for (const mw of mainWaterfallSpecs) {
      const geo = buildMainParabolicCurtainGeo(
        mw.width,
        mw.height,
        mw.lipZ,
        mw.plungeZ,
        mw.recessBow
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

    // 10 Colossal Sheer Cliff-Face Canyon Waterfalls anchored inside the towering 74-unit dark basalt gorge & sanctuary cliffs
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
      { u: 0.077, side: 1, lateralDist: 21.5, width: 7.5, height: 30.0, rotY: -0.92, tiltZ: -0.08 },
      // Deep Cypress Gorge towering basalt cliff waterfalls (Station 03)
      { u: 0.115, side: -1, lateralDist: 22.0, width: 11.5, height: 64.0, rotY: 0.84, tiltZ: 0.08 },
      { u: 0.136, side: 1, lateralDist: 22.5, width: 12.5, height: 68.0, rotY: -0.76, tiltZ: -0.08 },
      { u: 0.160, side: -1, lateralDist: 23.0, width: 12.0, height: 66.0, rotY: 0.78, tiltZ: 0.08 },
      { u: 0.178, side: 1, lateralDist: 22.5, width: 12.0, height: 64.0, rotY: -0.82, tiltZ: -0.08 },
      // Flanking the colossal 116u Tier 2 abyssal plunge into the Mirror Sanctuary Lake
      { u: 0.216, side: 1, lateralDist: 24.5, width: 14.0, height: 78.0, rotY: -0.78, tiltZ: -0.08 },
      { u: 0.235, side: -1, lateralDist: 25.0, width: 14.5, height: 78.0, rotY: 0.76, tiltZ: 0.08 },
      // Distant monumental sanctuary lake cliff falls
      { u: 0.264, side: 1, lateralDist: 28.0, width: 12.5, height: 58.0, rotY: -0.84, tiltZ: -0.08 },
      { u: 0.305, side: -1, lateralDist: 28.0, width: 11.5, height: 52.0, rotY: 0.86, tiltZ: 0.08 },
      { u: 0.334, side: 1, lateralDist: 26.0, width: 10.5, height: 46.0, rotY: -0.88, tiltZ: -0.08 },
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

    // 5b. Swirling cherry-blossom (Sakura) & rose petals drifting through the breeze (1,450 petals in 180u window)
    const petalGeo = buildPetalGeometry(1450, 3191);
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

    // 5e. Dynamic moonlit nocturnal drizzle streaks synchronized with river raindrop ripples (650 streaks)
    const rainGeo = buildRainGeometry(650, 9137);
    this.rainMaterial = createRainShaderMaterial(fogColor);
    this.rainMaterial.uniforms.uResolution.value.set(width, height);
    this.rainMaterial.uniforms.uPixelRatio.value = pixelRatio;
    const rainPoints = new THREE.Points(rainGeo, this.rainMaterial);
    rainPoints.frustumCulled = false;
    rainPoints.renderOrder = 6;
    this.scene.add(rainPoints);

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

    // 6b. Low-lying drifting nocturnal valley, river-skimming & dual-waterfall plunge mist wisps
    const mistRng = createRng(6217);
    for (let i = 0; i < 48; i++) {
      const isRiverSkim = i >= 34;
      const mat = new THREE.SpriteMaterial({
        map: this.textures.mistTexture,
        color: i % 2 === 0 ? 0x9ec0e6 : 0x89b6c8,
        transparent: true,
        opacity: isRiverSkim ? 0.16 + mistRng() * 0.10 : 0.13 + mistRng() * 0.09,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(mat);
      const sx = isRiverSkim ? 22 + mistRng() * 14 : 16 + mistRng() * 14;
      const sy = isRiverSkim ? 2.4 + mistRng() * 1.8 : 4.2 + mistRng() * 3.4;
      sprite.scale.set(sx, sy, 1);
      sprite.renderOrder = 3;
      this.scene.add(sprite);

      this.lakeMists.push({
        sprite,
        baseZ: (i / 48) * VALLEY_LOOP_LENGTH + mistRng() * 4,
        lateralX: isRiverSkim ? (mistRng() * 2 - 1) * 6.5 : (mistRng() * 2 - 1) * 11.5,
        heightOffset: isRiverSkim ? 0.42 + mistRng() * 0.65 : 0.85 + mistRng() * 1.45,
        baseOpacity: mat.opacity,
        phase: mistRng() * Math.PI * 2,
      });
    }

    // Dedicated billowing moonlit mist clouds rising deep out of both 58u & 82u waterfall chasms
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
        ? 0.215 + ((i - 11) / 13) * 0.020 + mistRng() * 0.003
        : 0.105 + (i / 11) * 0.016 + mistRng() * 0.003;
      const baseZ = VALLEY_LOOP_LENGTH * (1 - uTarget);
      this.lakeMists.push({
        sprite,
        baseZ,
        lateralX: (mistRng() * 2 - 1) * 11.5,
        heightOffset: 4.2 + mistRng() * (isTier2 ? 14.5 : 10.0),
        baseOpacity: mat.opacity,
        phase: mistRng() * Math.PI * 2,
      });
    }

    // 6c. Dual Ethereal Lunar Rainbows (Moonbows) arched softly inside the plunge mist at the foot of both waterfalls!
    const moonbowSpecs = [
      { u: 0.114, width: 28, height: 15, heightOffset: 6.5 },
      { u: 0.224, width: 36, height: 19, heightOffset: 8.5 },
    ];
    for (const mb of moonbowSpecs) {
      const mbMat = createMoonbowShaderMaterial();
      const mbGeo = new THREE.PlaneGeometry(mb.width, mb.height, 1, 1);
      const mbMesh = new THREE.Mesh(mbGeo, mbMat);
      mbMesh.frustumCulled = false;
      mbMesh.renderOrder = 5;
      this.scene.add(mbMesh);
      this.moonbows.push({
        mesh: mbMesh,
        material: mbMat,
        baseZ: VALLEY_LOOP_LENGTH * (1 - mb.u),
        heightOffset: mb.heightOffset,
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
    this.rainMaterial.uniforms.uResolution.value.set(width, height);
    this.rainMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.renderFrame();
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

    // Smooth interactive look-around parallax letting the viewer admire pagodas, moon, bridges & chasm freely
    this._camPos.set(
      sample.x + this.mouseSmooth.x * 0.75 * this.mouseActiveSmooth,
      sample.y + introLift + this.mouseSmooth.y * 0.42 * this.mouseActiveSmooth,
      sample.z
    );

    this._lookTarget.set(
      sample.lookX + this.mouseSmooth.x * 5.2 * this.mouseActiveSmooth,
      sample.lookY + this.mouseSmooth.y * 2.85 * this.mouseActiveSmooth,
      sample.lookZ
    );

    this.camera.position.copy(this._camPos);
    this.camera.lookAt(this._lookTarget);
    this.camera.rotation.z += this.smoothBank;

    // Controlled FOV depth expansion as you descend both waterfall canyons (ordered, crisp framing)
    const targetFov =
      56 +
      state.speedNormalized * 4.0 +
      this.smoothWaterfall * 5.0 -
      state.hoverFactor * 2.4;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = damp(this.camera.fov, targetFov, 4.2, dt);
      this.camera.updateProjectionMatrix();
    }

    // Evaluate continuous dusk -> starlit midnight aurora -> golden-crimson sunset -> deep space!
    const atmo = getAtmospherePhase(this.camera.position.z);
    // Keep sunset valley fog warm plum-amber rather than overly bright haze
    const sunsetFogScale = 1 - atmo.dawnFactor * 0.34;
    this.dynamicFogColor.setRGB(
      atmo.fogR * sunsetFogScale,
      atmo.fogG * (1 - atmo.dawnFactor * 0.48),
      atmo.fogB * (1 - atmo.dawnFactor * 0.36)
    );
    this.sceneFog.color.copy(this.dynamicFogColor);

    // Smoothly shift PBR scene lighting from silver moonlight -> emerald-violet Aurora Fjord -> golden-crimson sunset -> soft rosy Sakura Sunrise!
    const sak = atmo.sakuraSunriseFactor;
    const aur = atmo.auroraFactor;
    this.hemiLight.color.setRGB(
      0.32 + atmo.dawnFactor * 0.32 + sak * 0.42 - aur * 0.18,
      0.44 + atmo.dawnFactor * 0.02 + sak * 0.12 + aur * 0.22,
      0.62 - atmo.dawnFactor * 0.24 - sak * 0.04 - aur * 0.14
    );
    this.hemiLight.groundColor.setRGB(
      0.05 + atmo.dawnFactor * 0.08 + sak * 0.14 - aur * 0.03,
      0.08 + atmo.dawnFactor * 0.02 + sak * 0.06 + aur * 0.06,
      0.13 - atmo.dawnFactor * 0.05 + sak * 0.04 - aur * 0.04
    );
    this.hemiLight.intensity = 0.94 + atmo.dawnFactor * 0.14 + sak * 0.24 - aur * 0.42;
    this.moonKeyLight.color.setRGB(
      0.64 + atmo.dawnFactor * 0.34 + sak * 0.34 - aur * 0.46,
      0.78 - atmo.dawnFactor * 0.24 - sak * 0.08 + aur * 0.12,
      0.96 - atmo.dawnFactor * 0.62 - sak * 0.22 - aur * 0.40
    );
    this.moonKeyLight.intensity = 1.85 + atmo.dawnFactor * 0.16 + sak * 0.26 - aur * 1.18;
    this.moonRearRim.color.setRGB(
      0.35 + atmo.dawnFactor * 0.34 + sak * 0.44 - aur * 0.14,
      0.47 - atmo.dawnFactor * 0.06 + sak * 0.06 + aur * 0.18,
      0.67 - atmo.dawnFactor * 0.32 - sak * 0.08 - aur * 0.18
    );

    // Keep sky dome, real starfield, full moon, giant setting sun, Aurora Borealis curtains & cosmic vault anchored at astronomical infinity
    this.skyMesh.position.copy(this.camera.position);
    const skyMat = this.skyMesh.material as THREE.ShaderMaterial;
    const sunsetProgress = getSunsetHorizonProgress(this.camera.position.z);
    skyMat.uniforms.uTime.value = this.elapsed;
    skyMat.uniforms.uDawnFactor.value = atmo.dawnFactor;
    skyMat.uniforms.uSunsetProgress.value = sunsetProgress;
    skyMat.uniforms.uDuskFactor.value = atmo.duskFactor;
    skyMat.uniforms.uAutumnFactor.value = atmo.autumnFactor;
    skyMat.uniforms.uGlacierFactor.value = atmo.glacierFactor;
    skyMat.uniforms.uAuroraFactor.value = aur;
    skyMat.uniforms.uCosmosFactor.value = atmo.cosmosFactor;
    skyMat.uniforms.uCosmosStars.value = atmo.cosmosStars;
    skyMat.uniforms.uCosmosNebulae.value = atmo.cosmosNebulae;
    skyMat.uniforms.uCosmosGalaxies.value = atmo.cosmosGalaxies;
    skyMat.uniforms.uSakuraSunrise.value = sak;

    this.starPoints.position.copy(this.camera.position);
    this.starMaterial.uniforms.uTime.value = this.elapsed;
    this.starMaterial.uniforms.uStarVis.value = atmo.starVisibility;

    this.moonGroup.position.copy(this.camera.position);
    // Smoothly yield the Moon to the Aurora Borealis Fjord (Station 08), Giant Setting Sun (Station 09), Cosmic Observatory, and Sakura Sunrise Rebirth!
    const moonFade = Math.max(
      0,
      (1 - atmo.cosmosFactor * 1.45) *
        (1 - atmo.dawnFactor * 1.45) *
        (1 - aur * 1.45) *
        (1 - sak * 1.45)
    );
    this.moonGroup.visible = moonFade > 0.02;
    const haloSprite = this.moonGroup.children[0] as THREE.Sprite | undefined;
    if (haloSprite) {
      const haloBreath = 1 + Math.sin(this.elapsed * 0.45) * 0.035;
      haloSprite.scale.set(36 * haloBreath, 36 * haloBreath, 1);
      (haloSprite.material as THREE.SpriteMaterial).opacity =
        (0.30 + Math.sin(this.elapsed * 0.45) * 0.04) * moonFade;
    }
    const moonDiscMesh = this.moonGroup.children[1] as THREE.Mesh | undefined;
    if (moonDiscMesh) {
      const mMat = moonDiscMesh.material as THREE.ShaderMaterial;
      if (mMat.uniforms?.uOpacity) {
        mMat.uniforms.uOpacity.value = moonFade;
      }
    }

    // Giant Photorealistic Setting Sun descending & hiding below the horizon across Station 08 (Atardecer)
    this.sunsetSunGroup.position.copy(this.camera.position);
    const sunFade = Math.max(
      0,
      Math.min(1, atmo.dawnFactor * 1.35) * (1 - atmo.cosmosFactor * 1.35)
    );
    this.sunsetSunGroup.visible = sunFade > 0.01;
    if (this.sunsetSunGroup.visible) {
      this.sunsetSunMaterial.uniforms.uOpacity.value = sunFade;
      this.sunsetSunMaterial.uniforms.uTime.value = this.elapsed;
      this.sunsetSunMaterial.uniforms.uSunsetProgress.value = sunsetProgress;

      // Dynamically lower the 3D sun & corona toward the horizon as the traveler advances through Station 08!
      const dynamicSunElev = THREE.MathUtils.lerp(0.175, -0.028, sunsetProgress);
      const sunHalo = this.sunsetSunGroup.children[0] as THREE.Sprite | undefined;
      const sunDiskMesh = this.sunsetSunGroup.children[1] as THREE.Mesh | undefined;
      if (sunDiskMesh) {
        sunDiskMesh.position.set(0.03, dynamicSunElev, -0.986).normalize().multiplyScalar(190);
        sunDiskMesh.lookAt(0, 0, 0);
      }
      if (sunHalo) {
        sunHalo.position.set(0.03, Math.max(0.01, dynamicSunElev), -0.986).normalize().multiplyScalar(196);
        const sunHaloBreath = 1 + Math.sin(this.elapsed * 0.5) * 0.03;
        sunHalo.scale.set(132 * sunHaloBreath, 132 * sunHaloBreath, 1);
      }
      this.sunsetHaloMaterial.opacity = 0.16 * sunFade * (1 - sunsetProgress * 0.45);
    }

    this.cosmos.update(
      this.camera.position,
      {
        overall: atmo.cosmosFactor,
        planets: atmo.cosmosPlanets,
        stars: atmo.cosmosStars,
        nebulae: atmo.cosmosNebulae,
        meteors: atmo.cosmosMeteors,
        galaxies: atmo.cosmosGalaxies,
      },
      this.elapsed,
      state.progress
    );
    this.alpineSnow.update(
      this.camera.position,
      atmo.glacierFactor,
      this.elapsed,
      state.progress
    );
    this.auroraBorealis.update(
      this.camera.position,
      aur,
      this.elapsed,
      state.progress
    );
    this.cosmicSea.update(
      this.camera.position.z,
      atmo.cosmosFactor,
      this.elapsed
    );
    this.shootingStarGroup.position.copy(this.camera.position);

    // Update ephemeral shooting stars across the night sky (heightened in the Cosmic Observatory!)
    for (let i = 0; i < this.shootingStars.length; i++) {
      const m = this.shootingStars[i];
      const cycle = (this.elapsed + m.offset) % m.period;
      if (cycle < m.duration) {
        const t = cycle / m.duration;
        const headTravel = t * 0.42;
        const tailTravel = Math.max(0, headTravel - 0.095);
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
        m.material.opacity =
          Math.sin(t * Math.PI) * 0.85 * atmo.starVisibility * state.introProgress;
      } else {
        m.material.opacity = 0;
      }
    }

    // Sync terrain ribbon, reflective lakes/waterfall, boulders & flora uniforms with dynamic 14-station atmosphere
    const terrainMat = this.terrainMesh.material as THREE.ShaderMaterial;
    terrainMat.uniforms.uCameraZ.value = this.camera.position.z;
    terrainMat.uniforms.uTime.value = this.elapsed;
    terrainMat.uniforms.uDawnFactor.value = atmo.dawnFactor;
    terrainMat.uniforms.uAutumnFactor.value = atmo.autumnFactor;
    terrainMat.uniforms.uGlacierFactor.value = atmo.glacierFactor;
    terrainMat.uniforms.uAuroraFactor.value = aur;
    terrainMat.uniforms.uCosmosFactor.value = atmo.cosmosFactor;
    terrainMat.uniforms.uSakuraSunrise.value = sak;
    terrainMat.uniforms.uFogColor.value.copy(this.dynamicFogColor);

    const lakeMat = this.lakeMesh.material as THREE.ShaderMaterial;
    lakeMat.uniforms.uCameraZ.value = this.camera.position.z;
    lakeMat.uniforms.uTime.value = this.elapsed;
    lakeMat.uniforms.uDawnFactor.value = atmo.dawnFactor;
    lakeMat.uniforms.uGlacierFactor.value = atmo.glacierFactor;
    lakeMat.uniforms.uAuroraFactor.value = aur;
    lakeMat.uniforms.uCosmosFactor.value = atmo.cosmosFactor;
    lakeMat.uniforms.uSakuraSunrise.value = sak;
    lakeMat.uniforms.uFogColor.value.copy(this.dynamicFogColor);

    const rainIntensity = getWeatherRainIntensity(
      this.camera.position.z,
      this.elapsed
    );
    // Clear fast drizzle rain in Autumn, Glacier, Aurora Borealis Fjord, Sunset Lagoon & Sakura Sunrise Rebirth
    const effectiveRain =
      rainIntensity *
      (1 - Math.min(1, atmo.autumnFactor * 1.35)) *
      (1 - Math.min(1, atmo.glacierFactor * 1.35)) *
      (1 - Math.min(1, aur * 1.35)) *
      (1 - Math.min(1, atmo.dawnFactor * 1.35)) *
      (1 - Math.min(1, sak * 1.35));
    lakeMat.uniforms.uRainIntensity.value = effectiveRain;

    const boulderMat = this.boulderMesh.material as THREE.ShaderMaterial;
    boulderMat.uniforms.uCameraZ.value = this.camera.position.z;
    boulderMat.uniforms.uFogColor.value.copy(this.dynamicFogColor);

    const updateFloraUniforms = (mat: THREE.ShaderMaterial) => {
      mat.uniforms.uTime.value = this.elapsed;
      mat.uniforms.uCameraZ.value = this.camera.position.z;
      mat.uniforms.uMouseNdc.value.copy(this.mouseSmooth);
      mat.uniforms.uMouseActive.value = this.mouseActiveSmooth;
      mat.uniforms.uHoverProgress.value = state.hoverFactor;
      mat.uniforms.uIntroProgress.value = state.introProgress;
      mat.uniforms.uFogColor.value.copy(this.dynamicFogColor);
    };

    updateFloraUniforms(this.leafMaterial);
    updateFloraUniforms(this.flowerMaterial);

    this.dustMaterial.uniforms.uTime.value = this.elapsed;
    this.dustMaterial.uniforms.uCameraZ.value = this.camera.position.z;
    this.dustMaterial.uniforms.uMouseNdc.value.copy(this.mouseSmooth);
    this.dustMaterial.uniforms.uMouseActive.value = this.mouseActiveSmooth;
    this.dustMaterial.uniforms.uHoverProgress.value = state.hoverFactor;
    this.dustMaterial.uniforms.uFogColor.value.copy(this.dynamicFogColor);

    this.petalMaterial.uniforms.uTime.value = this.elapsed;
    this.petalMaterial.uniforms.uCameraZ.value = this.camera.position.z;
    this.petalMaterial.uniforms.uMouseNdc.value.copy(this.mouseSmooth);
    this.petalMaterial.uniforms.uMouseActive.value = this.mouseActiveSmooth;
    this.petalMaterial.uniforms.uFogColor.value.copy(this.dynamicFogColor);

    this.fireflyMaterial.uniforms.uTime.value = this.elapsed;
    this.fireflyMaterial.uniforms.uCameraZ.value = this.camera.position.z;

    this.splashMaterial.uniforms.uTime.value = this.elapsed;
    this.splashMaterial.uniforms.uCameraZ.value = this.camera.position.z;
    this.splashMaterial.uniforms.uFogColor.value.copy(this.dynamicFogColor);

    this.rainMaterial.uniforms.uTime.value = this.elapsed;
    this.rainMaterial.uniforms.uCameraPos.value.copy(this.camera.position);
    this.rainMaterial.uniforms.uRainIntensity.value = effectiveRain;
    this.rainMaterial.uniforms.uFogColor.value.copy(this.dynamicFogColor);

    for (let m = 0; m < this.cascadeMaterials.length; m++) {
      this.cascadeMaterials[m].uniforms.uTime.value = this.elapsed;
      this.cascadeMaterials[m].uniforms.uFogColor.value.copy(this.dynamicFogColor);
    }

    // Drive spatial WebAudio environment & biome-evolving dynamic soundtrack!
    const templeProx = getTempleProximity(this.camera.position.z);
    this.audioStore.updateEnvironment(
      this.smoothWaterfall,
      templeProx,
      effectiveRain,
      atmo.glacierFactor,
      {
        autumnFactor: atmo.autumnFactor,
        glacierFactor: atmo.glacierFactor,
        auroraFactor: aur,
        sunsetFactor: atmo.dawnFactor,
        cosmosFactor: atmo.cosmosFactor,
        cosmosStars: atmo.cosmosStars,
        cosmosNebulae: atmo.cosmosNebulae,
        cosmosMeteors: atmo.cosmosMeteors,
        cosmosGalaxies: atmo.cosmosGalaxies,
        sakuraSunriseFactor: sak,
      }
    );

    // Update hero wooden rowboat <-> alpine wooden sled ("trineo"), seated traveler, ecosystem & wildlife
    const boatPose = sampleBoatPose(state.progress, this.elapsed);
    lakeMat.uniforms.uBoatPos.value.set(boatPose.x, boatPose.y, boatPose.z);
    this.boat.update(boatPose, this.elapsed, atmo.glacierFactor);
    this.ecosystem.update(this.camera.position.z, this.elapsed);
    this.wildlife.update(this.camera.position.z, this.elapsed, boatPose.z);

    // Wrap sculpted 3-layer parabolic main waterfalls & colossal cliff-face waterfalls seamlessly along the canyon
    const minZ = this.camera.position.z - (VALLEY_LOOP_LENGTH - 22);
    for (let i = 0; i < this.sideCascades.length; i++) {
      const sc = this.sideCascades[i];
      const wrappedOffset =
        (((sc.baseZ - minZ) % VALLEY_LOOP_LENGTH) + VALLEY_LOOP_LENGTH) %
        VALLEY_LOOP_LENGTH;
      const worldZ = minZ + wrappedOffset;
      const distAhead = this.camera.position.z - worldZ;
      sc.mesh.visible = distAhead > -26 && distAhead < 134;
      if (!sc.mesh.visible) continue;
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

    // Wrap volumetric moonlight & golden-dawn god rays smoothly ahead of camera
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

      // Shift volumetric god rays smoothly from silver moonlight -> golden sunset -> pastel rose-peach Sakura Sunrise!
      ray.sprite.material.color.setRGB(
        0.66 + atmo.dawnFactor * 0.34 + sak * 0.34,
        0.78 + atmo.dawnFactor * 0.02 - sak * 0.14,
        0.96 - atmo.dawnFactor * 0.46 - sak * 0.24
      );

      const dist = Math.abs(worldZ - this.camera.position.z);
      const nearFade = THREE.MathUtils.smoothstep(dist, 12, 30);
      const farFade = 1 - THREE.MathUtils.smoothstep(dist, 98, 138);
      const breath = 0.78 + 0.22 * Math.sin(this.elapsed * 0.55 + ray.phase);
      const dawnClear = Math.max(0, 1 - atmo.dawnFactor * 1.45);
      const auroraClear = Math.max(0, 1 - aur * 1.35);
      ray.sprite.material.opacity =
        ray.baseOpacity * nearFade * farFade * breath * dawnClear * auroraClear * (1 - atmo.cosmosFactor * 0.92) * state.introProgress;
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
        Math.max(0, 1 - atmo.dawnFactor * 1.45) *
        Math.max(0, 1 - aur * 0.92) *
        (1 - atmo.cosmosFactor * 0.85) *
        state.introProgress;
    }

    // Wrap ethereal lunar rainbows (moonbows) arching softly inside the waterfall plunge mist
    for (let i = 0; i < this.moonbows.length; i++) {
      const mb = this.moonbows[i];
      const wrappedOffset =
        (((mb.baseZ - minZ) % VALLEY_LOOP_LENGTH) + VALLEY_LOOP_LENGTH) %
        VALLEY_LOOP_LENGTH;
      const worldZ = minZ + wrappedOffset;
      const dist = this.camera.position.z - worldZ;
      mb.mesh.visible = dist > 6 && dist < 96;
      if (mb.mesh.visible) {
        const wx = getPathCenterX(worldZ);
        const wy = getWaterSurfaceY(worldZ) + mb.heightOffset;
        mb.mesh.position.set(wx, wy, worldZ);
        mb.material.uniforms.uTime.value = this.elapsed;
        const nearFade = THREE.MathUtils.smoothstep(dist, 8, 22);
        const farFade = 1 - THREE.MathUtils.smoothstep(dist, 56, 94);
        mb.material.uniforms.uOpacity.value = 0.44 * nearFade * farFade * state.introProgress;
      }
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

    // Dynamic speed-reactive vignette & waterfall camera-lens spray droplets overlay
    if (this.callbacks.vignetteEl) {
      const vigOpacity = 0.56 + state.speedNormalized * 0.44;
      this.callbacks.vignetteEl.style.opacity = vigOpacity.toFixed(3);
    }
    if (this.callbacks.sprayEl) {
      const sprayOpacity = Math.max(0, Math.min(0.85, (this.smoothWaterfall - 0.14) * 1.05));
      this.callbacks.sprayEl.style.opacity = sprayOpacity.toFixed(3);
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
    this.sunsetSunTexture.dispose();
    this.boat.dispose();
    this.ecosystem.dispose();
    this.wildlife.dispose();
    this.cosmos.dispose();
    this.alpineSnow.dispose();
    this.auroraBorealis.dispose();
    this.cosmicSea.dispose();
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
