import * as THREE from 'three';
import { TWO_PI_OVER_LOOP, VALLEY_LOOP_LENGTH, WATER_LEVEL } from './math';

export const SHARED_MOON_DIR = new THREE.Vector3(0.18, 0.30, -0.94).normalize();

export const GLSL_TERRAIN_FUNCTIONS = `
const float VALLEY_LOOP_LENGTH = ${VALLEY_LOOP_LENGTH.toFixed(1)};
const float TWO_PI_OVER_LOOP = ${TWO_PI_OVER_LOOP.toFixed(10)};
const float WATER_LEVEL = ${WATER_LEVEL.toFixed(4)};
const vec3 MOON_DIR = vec3(${SHARED_MOON_DIR.x.toFixed(6)}, ${SHARED_MOON_DIR.y.toFixed(6)}, ${SHARED_MOON_DIR.z.toFixed(6)});

float getPathCenterX(float z) {
  float a = z * TWO_PI_OVER_LOOP;
  return
    sin(a) * 15.0 +
    cos(a * 2.0 + 0.6) * 8.2 +
    sin(a * 3.0 - 0.4) * 4.8 +
    cos(a * 5.0 + 1.1) * 2.3;
}

float getLoopU(float z) {
  return fract(-z / VALLEY_LOOP_LENGTH);
}

float getCascadeElevation(float z) {
  float u = getLoopU(z);
  float drop1 = smoothstep(0.083, 0.108, u);
  float drop2 = smoothstep(0.188, 0.219, u);
  float climb1 = smoothstep(0.346, 0.422, u);
  float climb2 = smoothstep(0.422, 0.482, u);
  float climb3 = smoothstep(0.482, 0.506, u);
  return 192.0 - 76.0 * drop1 - 116.0 * drop2 + 44.0 * climb1 + 72.0 * climb2 + 76.0 * climb3;
}

float getWaterSurfaceY(float z) {
  return getCascadeElevation(z) + WATER_LEVEL;
}

float getLakeBasinFactor(float z) {
  return 1.0;
}

float getValleyHeight(float x, float z) {
  float centerX = getPathCenterX(z);
  float dx = x - centerX;
  float absDx = abs(dx);
  float u = getLoopU(z);

  float cascadeElev = getCascadeElevation(z);
  float gorgeWallBoost = smoothstep(0.082, 0.108, u) * (1.0 - smoothstep(0.242, 0.300, u));
  float lakeOpenness = smoothstep(0.224, 0.268, u) * (1.0 - smoothstep(0.340, 0.382, u));
  float auroraOpenness = smoothstep(0.486, 0.512, u) * (1.0 - smoothstep(0.556, 0.580, u));
  float cosmosOpenness = smoothstep(0.562, 0.590, u) * (1.0 - smoothstep(0.956, 0.984, u));

  float bowlCoeff = 0.023 + gorgeWallBoost * 0.036 - lakeOpenness * 0.009 - auroraOpenness * 0.011 - cosmosOpenness * 0.014;
  float maxWallHeight = 32.0 + gorgeWallBoost * 42.0 - lakeOpenness * 6.0 - auroraOpenness * 11.0 - cosmosOpenness * 21.0;
  float valleyBowl = min(maxWallHeight, dx * dx * bowlCoeff);

  float reliefDamp = 1.0 - auroraOpenness * 0.32 - cosmosOpenness * 0.52;
  float slopeWeight = 0.24 + 0.76 * min(1.0, absDx / 12.0);
  float macroHills =
    sin(x * 0.11 + z * TWO_PI_OVER_LOOP * 4.0) * 1.95 +
    cos(x * 0.075 - z * TWO_PI_OVER_LOOP * 6.0) * 1.45;
  float microRelief =
    sin(x * 0.29 - z * TWO_PI_OVER_LOOP * 11.0) * 0.52 +
    cos(x * 0.22 + z * TWO_PI_OVER_LOOP * 9.0) * 0.40;
  float ridgeCrest =
    sin(absDx * 0.21 + z * TWO_PI_OVER_LOOP * 5.0) *
    1.25 *
    clamp((absDx - 7.5) / 13.0, 0.0, 1.0);

  float hillWave = ((macroHills + microRelief) * slopeWeight + ridgeCrest) * reliefDamp;

  float wf1 = smoothstep(0.080, 0.088, u) * (1.0 - smoothstep(0.104, 0.114, u));
  float wf2 = smoothstep(0.184, 0.192, u) * (1.0 - smoothstep(0.215, 0.224, u));
  float isWaterfallZone = max(wf1, wf2);
  float isMidGorge = smoothstep(0.106, 0.125, u) * (1.0 - smoothstep(0.176, 0.190, u));
  float isSanctuaryLake = smoothstep(0.218, 0.248, u) * (1.0 - smoothstep(0.340, 0.372, u));
  float isAuroraLake = smoothstep(0.486, 0.512, u) * (1.0 - smoothstep(0.558, 0.582, u));
  float isCosmicLake = smoothstep(0.562, 0.590, u) * (1.0 - smoothstep(0.958, 0.986, u));
  float troughWidthSq = 40.0 - isWaterfallZone * 6.0 + isMidGorge * 24.0 + isSanctuaryLake * 68.0 + isAuroraLake * 86.0 + isCosmicLake * 115.0;

  float lakeFactor = getLakeBasinFactor(z);
  float troughMask = exp(-(dx * dx) / troughWidthSq);
  float lakeCarve = lakeFactor * troughMask * (2.7 + isMidGorge * 0.6 + isSanctuaryLake * 1.4 + isAuroraLake * 1.4 + isCosmicLake * 1.6);

  return cascadeElev + valleyBowl + hillWave - lakeCarve;
}
`;

export interface FloraMaterialParams {
  atlas: THREE.Texture;
  gridCols: number;
  gridRows: number;
  isLeaf: boolean;
  loopLength: number;
  fogColor: THREE.Color;
}

export function createFloraShaderMaterial(
  params: FloraMaterialParams
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCameraZ: { value: 0 },
      uLoopLength: { value: params.loopLength },
      uResolution: { value: new THREE.Vector2(1440, 900) },
      uPixelRatio: { value: 1 },
      uMouseNdc: { value: new THREE.Vector2(0, 0) },
      uMouseActive: { value: 0 },
      uHoverProgress: { value: 0 },
      uIntroProgress: { value: 0 },
      uAtlas: { value: params.atlas },
      uGridCols: { value: params.gridCols },
      uGridRows: { value: params.gridRows },
      uIsLeaf: { value: params.isLeaf ? 1.0 : 0.0 },
      uFogColor: { value: params.fogColor.clone() },
    },
    vertexShader: `
      ${GLSL_TERRAIN_FUNCTIONS}

      attribute float aScale;
      attribute vec3 aColor;
      attribute float aTile;
      attribute float aSeed;
      attribute vec3 aDisperse;

      uniform float uTime;
      uniform float uCameraZ;
      uniform float uLoopLength;
      uniform vec2 uResolution;
      uniform float uPixelRatio;
      uniform vec2 uMouseNdc;
      uniform float uMouseActive;
      uniform float uHoverProgress;
      uniform float uIntroProgress;
      uniform float uIsLeaf;

      varying vec3 vColor;
      varying float vTile;
      varying float vRotation;
      varying float vAlpha;
      varying float vFogFactor;
      varying float vCursorGlow;
      varying float vHover;
      varying float vSparkle;
      varying float vBokeh;

      void main() {
        // Wrap Z seamlessly inside [uCameraZ - (uLoopLength - 22.0), uCameraZ + 22.0]
        float relZ = mod(position.z - (uCameraZ - (uLoopLength - 22.0)), uLoopLength);
        float worldZ = (uCameraZ - (uLoopLength - 22.0)) + relZ;

        float centerX = getPathCenterX(worldZ);
        float latX = position.x;
        float worldX = centerX + latX;
        float groundY = getValleyHeight(worldX, worldZ);

        float localWaterY = getWaterSurfaceY(worldZ);
        float slopeDrop = max(0.0, (getCascadeElevation(worldZ + 1.0) - getCascadeElevation(worldZ - 1.0)) * 0.5);

        // Keep open reflective rivers, the rushing waterfall chute, Aurora Fjord, Sunset Lagoon & 5-station cosmic mirror summit unobstructed
        float worldU = getLoopU(worldZ);
        float inAurora = smoothstep(0.486, 0.510, worldU) * (1.0 - smoothstep(0.552, 0.576, worldU));
        float inDawn = smoothstep(0.556, 0.580, worldU) * (1.0 - smoothstep(0.620, 0.642, worldU));
        float inCosmos = smoothstep(0.622, 0.644, worldU) * (1.0 - smoothstep(0.958, 0.982, worldU));
        float isFloatingBlossom = step(0.93, aSeed) * (1.0 - uIsLeaf) * (1.0 - smoothstep(0.05, 0.16, slopeDrop)) * (1.0 - inCosmos) * (1.0 - inDawn) * (1.0 - inAurora);
        float inChute = smoothstep(0.25, 0.75, slopeDrop);
        if (groundY < localWaterY + 0.18 || (inChute > 0.2 && abs(latX) < 11.0) || (inAurora > 0.2 && abs(latX) < 14.0) || (inDawn > 0.2 && abs(latX) < 12.5) || (inCosmos > 0.2 && abs(latX) < 20.0)) {
          if (isFloatingBlossom > 0.5 && inChute < 0.1) {
            groundY = localWaterY - 0.16;
          } else {
            float pushSign = latX >= 0.0 ? 1.0 : -1.0;
            latX = pushSign * max(abs(latX) + 5.6 + aSeed * 2.6, max(max(max(inChute * 12.2, inAurora * 15.0), inDawn * 13.0), inCosmos * 24.0) + aSeed * 3.0);
            worldX = centerX + latX;
            groundY = max(localWaterY + 0.16, getValleyHeight(worldX, worldZ));
          }
        }

        // Living midnight wind gusts rolling smoothly across the rose & fern hillsides
        float gustWave = sin(worldZ * 0.075 - uTime * 1.35 + worldX * 0.14);
        float gustStrength = 0.5 + 0.5 * sin(worldZ * 0.032 - uTime * 0.62);
        float breezePhase = uTime * (0.95 + aSeed * 0.55) + worldX * 0.24 + worldZ * 0.16;
        float swayX = (sin(breezePhase) * 0.24 + gustWave * gustStrength * 0.38) * (1.0 - uIsLeaf * 0.25);
        float swayY = cos(breezePhase * 0.85) * 0.11 + gustWave * 0.08;
        float swayZ = cos(breezePhase * 0.65) * 0.12;

        vec3 worldPos = vec3(
          worldX + swayX,
          groundY + position.y + swayY,
          worldZ + swayZ
        );

        // Hover transition: disperse blooms outward into floating glowing particles across the whole frame
        float hEase = smoothstep(0.0, 1.0, uHoverProgress);
        float swirl = uTime * (0.45 + aSeed * 0.5) + aSeed * 6.2831;
        vec3 floatOffset = aDisperse * (3.2 + aSeed * 6.2) * hEase;
        floatOffset.x += sin(swirl) * 1.25 * hEase;
        floatOffset.y += (0.55 + cos(swirl * 0.8) * 1.15) * hEase;
        worldPos += floatOffset;

        vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
        float viewDist = -mvPosition.z;

        // Distance-based blooming + subtle living breathing pulse in moonlight
        float bloomBreath = 1.0 + 0.06 * sin(uTime * (1.15 + aSeed * 1.2) + aSeed * 21.0);
        float flowerBloom = mix(0.24, 1.10, smoothstep(126.0, 20.0, viewDist)) * bloomBreath;
        float leafBloom = mix(0.38, 1.08, smoothstep(144.0, 42.0, viewDist));
        float growth = mix(flowerBloom, leafBloom, uIsLeaf);

        // Intro bloom reveal
        float introEase = smoothstep(0.0, 1.0, uIntroProgress);
        growth *= mix(0.15, 1.0, introEase);

        // Project to clip space for screen-space cursor repulsion & proximity glow
        vec4 clipPos = projectionMatrix * mvPosition;
        float aspect = uResolution.x / max(1.0, uResolution.y);
        vec2 ndc = clipPos.xy / max(0.001, clipPos.w);
        vec2 diff = (ndc - uMouseNdc) * vec2(aspect, 1.0);
        float mouseDist = length(diff);

        // Smooth all-screen repulsion strongest near cursor
        float nearPush = exp(-mouseDist * mouseDist * 11.0) * 0.24;
        float broadPush = (0.045 / (mouseDist + 0.35)) * 0.32;
        float pushAmt = (nearPush + broadPush) * uMouseActive * smoothstep(2.0, 14.0, viewDist);
        vec2 pushDir = normalize(diff + vec2(0.0001, 0.0002));
        clipPos.xy += pushDir * vec2(1.0 / aspect, 1.0) * pushAmt * clipPos.w;

        // Points nearest the cursor emit an extra bioluminescent glow
        vCursorGlow = exp(-mouseDist * mouseDist * 14.0) * uMouseActive;

        gl_Position = clipPos;

        // Photographic depth-of-field bokeh: soft lens blur very close to camera & far horizon
        float nearBokeh = 1.0 - smoothstep(4.5, 13.5, viewDist);
        float farBokeh = smoothstep(58.0, 120.0, viewDist) * 0.55;
        vBokeh = clamp(nearBokeh + farBokeh, 0.0, 1.0);

        // Compute point size in pixels (larger so macro rose petals & dewdrops shine)
        float resScale = (uResolution.y / 900.0) * uPixelRatio;
        float hoverSizeScale = mix(1.0, 0.36 + aSeed * 0.28, hEase);
        float cursorSizeBoost = 1.0 + vCursorGlow * 0.24;
        float bokehExpand = 1.0 + nearBokeh * 0.24;
        float baseScale = mix(405.0, 445.0, uIsLeaf);
        float sizePx = (aScale * growth * hoverSizeScale * cursorSizeBoost * bokehExpand * baseScale * resScale) / max(2.4, viewDist);
        gl_PointSize = clamp(sizePx, 2.0, 168.0 * uPixelRatio);

        // Smooth near & far fade + biome botanical realism (no summer roses on glacier snow, aurora boreal banks, sunset lagoon or cosmic obsidian mirror shores!)
        float inGlacier = smoothstep(0.414, 0.438, worldU) * (1.0 - smoothstep(0.480, 0.502, worldU));
        float inAutumn = smoothstep(0.336, 0.362, worldU) * (1.0 - smoothstep(0.410, 0.436, worldU));
        float dawnFloraFade = mix(0.95, 0.25, uIsLeaf) * inDawn;
        float biomeVis = (1.0 - inCosmos * 0.98) * (1.0 - inGlacier * 0.98) * (1.0 - inAurora * 0.98) * (1.0 - dawnFloraFade);
        float nearFade = smoothstep(3.6, 8.8, viewDist);
        float farFade = 1.0 - smoothstep(120.0, 158.0, viewDist);
        vAlpha = nearFade * farFade * introEase * biomeVis;

        // Depth fog factor
        vFogFactor = smoothstep(26.0, 142.0, viewDist);

        // Frost-dusted alpine ferns in Glacier, twilight crimson-gold in Autumn, and warm golden-hour sunset amber in Station 08!
        vec3 biomeCol = mix(aColor, aColor * vec3(1.18, 0.86, 0.76), inAutumn * 0.65);
        biomeCol = mix(biomeCol, vec3(0.96, 0.58, 0.22), inDawn * 0.88);
        vColor = mix(biomeCol, vec3(0.68, 0.84, 0.96), inGlacier * 0.78);
        vTile = aTile;
        // Organic botanical sway/tilt responding to rolling wind gusts & cursor sweep
        float maxTilt = mix(0.84, 0.55, uIsLeaf);
        float cursorTilt = pushDir.x * vCursorGlow * 0.35;
        vRotation = (aSeed - 0.5) * 2.0 * maxTilt + sin(uTime * 0.52 + aSeed * 12.0) * 0.14 + gustWave * 0.12 + cursorTilt;
        vHover = hEase;
        vSparkle = 0.72 + 0.28 * sin(uTime * (2.1 + aSeed * 2.5) + aSeed * 31.4);
      }
    `,
    fragmentShader: `
      uniform sampler2D uAtlas;
      uniform float uGridCols;
      uniform float uGridRows;
      uniform float uIsLeaf;
      uniform vec3 uFogColor;

      varying vec3 vColor;
      varying float vTile;
      varying float vRotation;
      varying float vAlpha;
      varying float vFogFactor;
      varying float vCursorGlow;
      varying float vHover;
      varying float vSparkle;
      varying float vBokeh;

      vec4 sampleTile(vec2 cellUv, float col, float row) {
        vec2 clamped = clamp(cellUv, 0.02, 0.98);
        vec2 uv = vec2(
          (col + clamped.x) / uGridCols,
          (row + clamped.y) / uGridRows
        );
        return texture2D(uAtlas, uv);
      }

      void main() {
        if (vAlpha < 0.01) discard;

        // Rotate point sprite around center
        vec2 centered = gl_PointCoord - 0.5;
        float c = cos(vRotation);
        float s = sin(vRotation);
        vec2 rotUv = vec2(
          centered.x * c - centered.y * s,
          centered.x * s + centered.y * c
        ) + 0.5;

        float col = mod(vTile, uGridCols);
        float row = floor(vTile / uGridCols);

        // Crisp photographic macro sample + lightweight 4-tap lens bokeh blur when out of focus
        vec4 tex = sampleTile(rotUv, col, row);
        if (vBokeh > 0.08 && vHover < 0.85) {
          float bRad = vBokeh * 0.042;
          vec4 b1 = sampleTile(rotUv + vec2(bRad, bRad), col, row);
          vec4 b2 = sampleTile(rotUv + vec2(-bRad, bRad), col, row);
          vec4 b3 = sampleTile(rotUv + vec2(bRad, -bRad), col, row);
          vec4 b4 = sampleTile(rotUv + vec2(-bRad, -bRad), col, row);
          vec4 blurred = (tex * 1.4 + b1 + b2 + b3 + b4) / 5.4;
          tex = mix(tex, blurred, vBokeh * 0.85);
        }

        // Radial orb shape for dispersed hover particles
        float r = length(centered) * 2.0;
        float orbCore = exp(-r * r * 5.6);
        float orbHalo = exp(-r * r * 1.8) * 0.52;
        float orbAlpha = clamp(orbCore + orbHalo, 0.0, 1.0);

        float finalAlpha = mix(tex.a, orbAlpha, vHover * 0.94) * vAlpha;
        if (finalAlpha < 0.02) discard;

        // Preserve authentic photographic petal hues with subtle moonlight tint variation
        vec3 photoCol = tex.rgb * vColor;

        // Delicate nocturnal moonlight rim sheen along petal edges + warm luminous pollen core
        float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
        float petalRim = smoothstep(0.32, 0.82, r) * smoothstep(0.18, 0.72, luma) * (1.0 - uIsLeaf * 0.45);
        float centerLumen = exp(-r * r * 6.8) * (1.0 - uIsLeaf * 0.82);

        vec3 moonRimColor = vec3(0.76, 0.86, 1.0);
        vec3 warmLumen = vec3(1.0, 0.94, 0.80);

        vec3 litCol = photoCol * (0.96 + centerLumen * 0.34);
        litCol += moonRimColor * petalRim * 0.16;

        // Warm bioluminescent highlight when cursor glides nearby
        litCol += mix(photoCol, warmLumen, 0.48) * vCursorGlow * (0.92 - uIsLeaf * 0.4);

        // During hover dispersion, real blossoms dissolve into luminous floating embers/spores
        vec3 avgCol = mix(photoCol * 1.35, warmLumen * 1.25, 0.45);
        vec3 orbCol = mix(avgCol, warmLumen * 1.32, orbCore) * vSparkle;
        vec3 colOut = mix(litCol, orbCol, vHover * 0.92);

        // Atmospheric depth fog blending naturally into moonlit night valley mist
        float fogAmt = vFogFactor * (1.0 - vHover * 0.3);
        colOut = mix(colOut, uFogColor * 1.2, fogAmt * 0.88);

        // Slightly softer alpha on near-lens bokeh flowers for photographic depth
        float bokehAlpha = 1.0 - vBokeh * 0.16;
        float typeAlpha = mix(0.95, 0.86, uIsLeaf) * bokehAlpha;
        gl_FragColor = vec4(colOut, finalAlpha * typeAlpha * (1.0 - vHover * uIsLeaf * 0.38));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
}

export function createDustShaderMaterial(
  dustTexture: THREE.Texture,
  loopLength: number,
  fogColor: THREE.Color
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCameraZ: { value: 0 },
      uLoopLength: { value: loopLength },
      uResolution: { value: new THREE.Vector2(1440, 900) },
      uPixelRatio: { value: 1 },
      uMouseNdc: { value: new THREE.Vector2(0, 0) },
      uMouseActive: { value: 0 },
      uHoverProgress: { value: 0 },
      uTexture: { value: dustTexture },
      uFogColor: { value: fogColor.clone() },
    },
    vertexShader: `
      ${GLSL_TERRAIN_FUNCTIONS}

      attribute float aScale;
      attribute float aSeed;
      attribute vec3 aColor;

      uniform float uTime;
      uniform float uCameraZ;
      uniform float uLoopLength;
      uniform vec2 uResolution;
      uniform float uPixelRatio;
      uniform vec2 uMouseNdc;
      uniform float uMouseActive;
      uniform float uHoverProgress;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float relZ = mod(position.z - (uCameraZ - (uLoopLength - 18.0)), uLoopLength);
        float worldZ = (uCameraZ - (uLoopLength - 18.0)) + relZ;
        float centerX = getPathCenterX(worldZ);
        float worldX = centerX + position.x + sin(uTime * (0.4 + aSeed * 0.5) + aSeed * 20.0) * 1.6;
        float groundY = getValleyHeight(worldX, worldZ);
        float worldY = groundY + position.y + cos(uTime * (0.35 + aSeed * 0.4) + aSeed * 15.0) * 0.85;

        vec4 mvPosition = modelViewMatrix * vec4(worldX, worldY, worldZ, 1.0);
        float viewDist = -mvPosition.z;

        vec4 clipPos = projectionMatrix * mvPosition;
        float aspect = uResolution.x / max(1.0, uResolution.y);
        vec2 ndc = clipPos.xy / max(0.001, clipPos.w);
        vec2 diff = (ndc - uMouseNdc) * vec2(aspect, 1.0);
        float mouseDist = length(diff);
        float push = exp(-mouseDist * mouseDist * 8.0) * 0.18 * uMouseActive;
        clipPos.xy += normalize(diff + 0.0001) * vec2(1.0 / aspect, 1.0) * push * clipPos.w;

        gl_Position = clipPos;

        float resScale = (uResolution.y / 900.0) * uPixelRatio;
        float twinkle = 0.55 + 0.45 * sin(uTime * (1.8 + aSeed * 2.2) + aSeed * 40.0);
        gl_PointSize = clamp((aScale * (1.0 + uHoverProgress * 0.65) * 145.0 * resScale) / max(2.0, viewDist), 2.0, 42.0 * uPixelRatio);

        float nearFade = smoothstep(2.0, 8.0, viewDist);
        float farFade = 1.0 - smoothstep(82.0, 118.0, viewDist);
        vAlpha = nearFade * farFade * twinkle * (0.55 + uHoverProgress * 0.35);
        vColor = aColor;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTexture;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec4 tex = texture2D(uTexture, gl_PointCoord);
        float a = tex.a * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(tex.rgb * vColor * 1.25, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Post-processing composite pass:
 * Split-RGB subtle film grain / chromatic noise + dynamic speed-reactive vignette.
 */
export const ValleyCompositeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSpeed: { value: 0 },
    uHover: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uSpeed;
    uniform float uHover;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // Subtle split-RGB chromatic drift toward edges and when moving fast
      float rgbShift = (0.0012 + uSpeed * 0.0038 + uHover * 0.0014) * dist;
      vec2 offset = normalize(centered + vec2(0.0001)) * rgbShift;

      float r = texture2D(tDiffuse, vUv + offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - offset).b;
      vec3 color = vec3(r, g, b);

      // Split-RGB nocturnal micro-grain noise
      float tSeed = fract(uTime * 13.37);
      vec3 rgbNoise = vec3(
        hash(gl_FragCoord.xy + vec2(tSeed * 19.0, 1.3)),
        hash(gl_FragCoord.xy + vec2(tSeed * 23.0 + 7.1, 4.7)),
        hash(gl_FragCoord.xy + vec2(tSeed * 29.0 + 13.7, 9.2))
      ) - 0.5;
      color += rgbNoise * (0.032 + uSpeed * 0.015);

      // Dynamic vignette tightening as scroll speed increases
      float vigInner = mix(0.46, 0.27, uSpeed);
      float vigOuter = mix(1.06, 0.78, uSpeed);
      float vig = smoothstep(vigOuter, vigInner, dist * 1.38);
      color *= mix(0.32, 1.0, vig);

      gl_FragColor = vec4(max(vec3(0.0), color), 1.0);
    }
  `,
};

/**
 * Textured multi-biome relief terrain with analytic finite-difference normals,
 * wet shoreline shimmer, mossy meadow loam, and moonlit basalt ridges.
 */
export function createTerrainShaderMaterial(
  terrainTexture: THREE.Texture,
  snowTexture: THREE.Texture,
  fogColor: THREE.Color
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCameraZ: { value: 0 },
      uTime: { value: 0 },
      uTerrainMap: { value: terrainTexture },
      uSnowMap: { value: snowTexture },
      uFogColor: { value: fogColor.clone() },
      uDawnFactor: { value: 0 },
      uSakuraSunrise: { value: 0 },
      uAutumnFactor: { value: 0 },
      uGlacierFactor: { value: 0 },
      uAuroraFactor: { value: 0 },
      uCosmosFactor: { value: 0 },
    },
    vertexShader: `
      ${GLSL_TERRAIN_FUNCTIONS}

      uniform float uCameraZ;

      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vFog;
      varying float vLateral;
      varying float vHeightAboveWater;
      varying float vLoopU;

      void main() {
        float worldZ = uCameraZ - 64.0 + position.z;
        float centerX = getPathCenterX(worldZ);
        float worldX = centerX + position.x;
        float farEdgeRoll = smoothstep(-44.0, -82.0, position.z);
        float worldY = getValleyHeight(worldX, worldZ) - 0.14 - farEdgeRoll * 26.0;

        // Analytic relief normal via finite differences on the heightfield
        float eps = 0.45;
        float hL = getValleyHeight(worldX - eps, worldZ);
        float hR = getValleyHeight(worldX + eps, worldZ);
        float hD = getValleyHeight(worldX, worldZ - eps);
        float hU = getValleyHeight(worldX, worldZ + eps);
        vNormal = normalize(vec3(hL - hR, 2.0 * eps, hD - hU));

        vWorldPos = vec3(worldX, worldY, worldZ);
        vHeightAboveWater = worldY - getWaterSurfaceY(worldZ);
        vLoopU = getLoopU(worldZ);
        vec4 mvPos = modelViewMatrix * vec4(vWorldPos, 1.0);
        float viewDist = -mvPos.z;
        vFog = smoothstep(22.0, 108.0, viewDist);
        vLateral = abs(position.x) / 52.0;

        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTerrainMap;
      uniform sampler2D uSnowMap;
      uniform vec3 uFogColor;
      uniform float uDawnFactor;
      uniform float uSakuraSunrise;
      uniform float uAutumnFactor;
      uniform float uGlacierFactor;
      uniform float uAuroraFactor;
      uniform float uCosmosFactor;

      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vFog;
      varying float vLateral;
      varying float vHeightAboveWater;
      varying float vLoopU;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Three-scale world-anchored moss / loam / stratified rock texture sampling (zero swimming)
        vec2 uvMacro = vWorldPos.xz * 0.085;
        vec2 uvDetail = vWorldPos.xz * 0.36;
        vec2 uvMicro = vWorldPos.xz * 0.92;
        vec3 texMacro = texture2D(uTerrainMap, uvMacro).rgb;
        vec3 texDetail = texture2D(uTerrainMap, uvDetail).rgb;
        vec3 texMicro = texture2D(uTerrainMap, uvMicro).rgb;
        vec3 surfaceTex = mix(texMacro, texDetail, 0.45) * 0.78 + texMicro * 0.22;

        // Real photographic wind-swept alpine powder snow texture (two seamless scales)
        vec3 snowMacro = texture2D(uSnowMap, vWorldPos.xz * 0.065).rgb;
        vec3 snowFine = texture2D(uSnowMap, vWorldPos.xz * 0.24).rgb;
        vec3 realSnowTex = mix(snowMacro, snowFine, 0.46);

        // Crisp multi-scale micro-relief bump modulation
        float grain = dot(texDetail, vec3(0.3, 0.5, 0.2));
        float pebble = dot(texMicro, vec3(0.35, 0.35, 0.3));
        N = normalize(N + vec3((grain - 0.16) * 0.62 + (pebble - 0.14) * 0.28, 0.0, (texMacro.g - 0.15) * 0.62));

        float heightAboveWater = vHeightAboveWater;
        float slope = 1.0 - clamp(N.y, 0.0, 1.0);

        // Per-fragment wrapped loop coordinate (prevents triangle interpolation seams across z = -1300!)
        float loopU = fract(-vWorldPos.z / ${VALLEY_LOOP_LENGTH.toFixed(1)});

        // Smooth 14-station biome weights along the 1400-unit ecosystem loop
        float gorgeBiome = smoothstep(0.100, 0.125, loopU) * (1.0 - smoothstep(0.180, 0.210, loopU));
        float sanctuaryBiome = smoothstep(0.214, 0.244, loopU) * (1.0 - smoothstep(0.335, 0.365, loopU));
        float autumnBiome = smoothstep(0.336, 0.362, loopU) * (1.0 - smoothstep(0.410, 0.436, loopU));
        float glacierBiome = smoothstep(0.414, 0.438, loopU) * (1.0 - smoothstep(0.480, 0.504, loopU));
        float auroraBiome = smoothstep(0.486, 0.510, loopU) * (1.0 - smoothstep(0.552, 0.576, loopU));
        float highlandBiome = smoothstep(0.556, 0.580, loopU) * (1.0 - smoothstep(0.620, 0.644, loopU));
        float cosmosBiome = smoothstep(0.622, 0.644, loopU) * (1.0 - smoothstep(0.958, 0.982, loopU));
        float sakuraSunriseBiome = max(smoothstep(0.956, 0.982, loopU), 1.0 - smoothstep(0.018, 0.058, loopU));

        // Biome-tailored realistic ground palettes:
        // Zone 1: Velvety emerald moss & sakura woodland loam
        vec3 mossyMeadow = vec3(0.028, 0.072, 0.046) + surfaceTex * vec3(0.62, 1.12, 0.68);
        // Zone 3: Damp blue-slate canyon shale & lichen ledges
        vec3 gorgeShale = vec3(0.028, 0.044, 0.068) + surfaceTex * vec3(0.54, 0.72, 1.05);
        // Zone 5: Silver-pebbled twilight sanctuary moss with faint bioluminescent teal shore glow
        vec3 sanctuaryBank = vec3(0.024, 0.062, 0.072) + surfaceTex * vec3(0.58, 0.96, 1.02);
        // Zone 6: Warm crimson fallen maple leaves & twilight lavender-heather hillsides
        vec3 autumnCarpet = vec3(0.135, 0.042, 0.062) + surfaceTex * vec3(1.42, 0.58, 0.78);
        // Zone 7: Real photographic moonlit alpine ski powder snowpack & wind-sculpted snowdrifts
        vec3 glacierSnow = mix(vec3(0.56, 0.67, 0.80), vec3(0.92, 0.96, 1.0), clamp(realSnowTex.r * 1.12, 0.0, 1.0)) * (0.86 + 0.26 * realSnowTex);
        // Zone 8 (NEW): Boreal Aurora Fjord — dark Nordic pine-needle shore & moonlit frosted snow patches catching emerald-violet auroral skylight!
        float auroraFrostPatch = smoothstep(0.32, 0.72, realSnowTex.r * 0.7 + surfaceTex.b * 0.55) * smoothstep(0.4, 4.2, heightAboveWater);
        vec3 auroraShoreDark = vec3(0.014, 0.024, 0.032) + surfaceTex * vec3(0.24, 0.42, 0.46);
        vec3 auroraFrostBank = mix(vec3(0.14, 0.22, 0.34), vec3(0.26, 0.44, 0.52), clamp(realSnowTex.r * 1.08, 0.0, 1.0));
        vec3 auroraGround = mix(auroraShoreDark, auroraFrostBank, auroraFrostPatch * 0.72);
        // Zone 9: Sun-drenched Golden Sunset Meadow, amber cypress needles & warm golden-olive shore ridges
        vec3 highlandNeedle = vec3(0.18, 0.11, 0.042) + surfaceTex * vec3(1.78, 1.15, 0.52);
        // Zones 10..14: Dark volcanic obsidian & basalt caldera rim for the Cosmic Mirror Observatory
        vec3 cosmosObsidian = vec3(0.014, 0.018, 0.032) + surfaceTex * vec3(0.24, 0.30, 0.46);

        vec3 biomeFloor = mossyMeadow;
        biomeFloor = mix(biomeFloor, gorgeShale, gorgeBiome * 0.85);
        biomeFloor = mix(biomeFloor, sanctuaryBank, sanctuaryBiome * 0.88);
        biomeFloor = mix(biomeFloor, autumnCarpet, autumnBiome * 0.92);
        biomeFloor = mix(biomeFloor, glacierSnow, glacierBiome * 0.99);
        biomeFloor = mix(biomeFloor, auroraGround, auroraBiome * 0.96);
        biomeFloor = mix(biomeFloor, highlandNeedle, max(highlandBiome, uDawnFactor * 0.92) * 0.95);
        biomeFloor = mix(biomeFloor, cosmosObsidian, cosmosBiome * 0.95);

        // Wet shore pebbles & seamless snowy alpine drift-banks
        vec3 wetShore = mix(
          vec3(0.024, 0.048, 0.064),
          vec3(0.030, 0.066, 0.078),
          sanctuaryBiome
        ) * (0.68 + surfaceTex.r * 2.2);
        wetShore = mix(wetShore, glacierSnow * 0.98, glacierBiome * 0.98);
        wetShore = mix(wetShore, vec3(0.010, 0.024, 0.028) * (0.72 + surfaceTex.g * 1.5), auroraBiome * 0.95);
        wetShore = mix(wetShore, (vec3(0.14, 0.078, 0.036) + surfaceTex * vec3(0.85, 0.48, 0.22)), max(highlandBiome, uDawnFactor) * 0.92);
        wetShore = mix(wetShore, vec3(0.012, 0.016, 0.028) * (0.7 + surfaceTex.b * 1.3), cosmosBiome * 0.9);

        // Stratified horizontal basalt cliff ledges & wet vertical fissures visible across canyons & waterfalls
        float strataBand = 0.5 + 0.5 * sin(vWorldPos.y * 0.72 + sin(vWorldPos.x * 0.28 + vWorldPos.z * 0.16) * 2.2);
        float verticalFissure = 0.5 + 0.5 * sin(vWorldPos.x * 1.45 + vWorldPos.z * 0.95);
        float sheerCliff = smoothstep(0.44, 0.84, slope);
        vec3 basaltCrag = vec3(0.048, 0.062, 0.092) * (0.58 + surfaceTex.b * 1.9);
        vec3 wetStratifiedCliff = mix(vec3(0.014, 0.022, 0.036), vec3(0.082, 0.106, 0.146), strataBand * 0.68 + verticalFissure * 0.22);
        basaltCrag = mix(basaltCrag, wetStratifiedCliff, sheerCliff * 0.84);
        // Dark frost-dusted boreal shoreline stone in Aurora Station 08
        basaltCrag = mix(basaltCrag, auroraGround * 0.92, auroraBiome * 0.82);
        // Warm golden-sandstone & sunlit amber ridge outcrops in Sunset Station 09
        vec3 sunsetSandstone = (vec3(0.16, 0.085, 0.045) + surfaceTex * vec3(1.15, 0.65, 0.34)) * (0.72 + strataBand * 0.48);
        basaltCrag = mix(basaltCrag, sunsetSandstone, max(highlandBiome, uDawnFactor) * 0.88);
        // Blanket alpine slopes with deep photographic powder snow while exposing dark alpine granite only on near-vertical rock walls
        float snowMantle = glacierBiome * (1.0 - smoothstep(0.50, 0.82, slope)) * smoothstep(-0.3, 1.1, heightAboveWater);
        basaltCrag = mix(basaltCrag, glacierSnow * 1.02, snowMantle * 0.96);

        float rockWeight = smoothstep(0.14, 0.44, slope) + smoothstep(4.5, 13.0, heightAboveWater) * 0.52;
        rockWeight *= (1.0 - glacierBiome * 0.78);
        vec3 albedo = mix(biomeFloor, basaltCrag, clamp(rockWeight, 0.0, 1.0));

        float wetMask = 1.0 - smoothstep(-0.08, 0.95, heightAboveWater);
        albedo = mix(albedo, wetShore, wetMask);

        // Cool silver-indigo moonlight directional key morphing smoothly to emerald-violet Aurora skylight & grazing golden-hour Sunset light!
        vec3 moonDir = normalize(vec3(${SHARED_MOON_DIR.x.toFixed(6)}, ${(SHARED_MOON_DIR.y + 0.18).toFixed(6)}, ${SHARED_MOON_DIR.z.toFixed(6)}));
        vec3 sunsetDir = normalize(vec3(0.03, 0.24, -0.97));
        float sunsetLightWeight = clamp(max(uDawnFactor, highlandBiome * 0.85), 0.0, 1.0);
        vec3 activeLightDir = normalize(mix(moonDir, sunsetDir, sunsetLightWeight));
        float NdotL = max(0.0, dot(N, activeLightDir));
        float wrapDiff = max(0.0, (dot(N, activeLightDir) + 0.42) / 1.42);

        vec3 H = normalize(activeLightDir + V);
        float specPow = mix(18.0, 64.0, max(wetMask, sheerCliff));
        float snowCrystalGlint = glacierBiome * pow(max(0.0, dot(N, H)), 34.0) * (0.30 + realSnowTex.b * 0.98) * 0.40;
        float spec = pow(max(0.0, dot(N, H)), specPow) * (0.06 + wetMask * 0.24 * (1.0 - glacierBiome * 0.85) + sheerCliff * (0.28 + strataBand * 0.24)) + snowCrystalGlint;

        float rim = pow(1.0 - max(0.0, dot(N, V)), 2.6) * smoothstep(0.6, 10.0, heightAboveWater);

        vec3 keyColor = mix(vec3(0.58, 0.72, 0.96), vec3(1.18, 0.64, 0.26), sunsetLightWeight);
        keyColor = mix(keyColor, vec3(0.92, 0.62, 0.66), uAutumnFactor * 0.65);
        keyColor = mix(keyColor, vec3(0.68, 0.82, 0.96), uGlacierFactor * 0.72);
        keyColor = mix(keyColor, vec3(0.32, 0.86, 0.66), uAuroraFactor * 0.76);
        keyColor = mix(keyColor, vec3(0.42, 0.54, 0.82), uCosmosFactor * 0.75);
        keyColor = mix(keyColor, vec3(1.06, 0.76, 0.84), uSakuraSunrise * 0.86);

        vec3 ambColor = mix(vec3(0.24, 0.31, 0.44), vec3(0.42, 0.24, 0.16), sunsetLightWeight);
        ambColor = mix(ambColor, vec3(0.34, 0.22, 0.30), uAutumnFactor * 0.55);
        ambColor = mix(ambColor, vec3(0.34, 0.46, 0.58), uGlacierFactor * 0.78);
        ambColor = mix(ambColor, vec3(0.18, 0.36, 0.38), uAuroraFactor * 0.80);
        ambColor = mix(ambColor, vec3(0.16, 0.20, 0.34), uCosmosFactor * 0.75);
        ambColor = mix(ambColor, vec3(0.38, 0.27, 0.34), uSakuraSunrise * 0.84);

        vec3 lit = albedo * (ambColor + keyColor * wrapDiff);
        float shoreBand = (1.0 - wetMask) * (1.0 - smoothstep(2.5, 11.0, heightAboveWater));
        vec3 biomeBounce = mix(
          vec3(0.038, 0.030, 0.044),
          vec3(0.018, 0.062, 0.068),
          sanctuaryBiome
        );
        biomeBounce = mix(biomeBounce, vec3(0.088, 0.034, 0.056), autumnBiome);
        biomeBounce = mix(biomeBounce, vec3(0.032, 0.115, 0.105), glacierBiome);
        // Emerald-teal & faint violet auroral bounce illuminating the frosted Nordic shores (Reference Photos 2 & 3!)
        vec3 auroraGroundTint = mix(vec3(0.022, 0.165, 0.092), vec3(0.105, 0.042, 0.145), smoothstep(-18.0, 18.0, vWorldPos.x - cameraPosition.x) * 0.55);
        biomeBounce = mix(biomeBounce, auroraGroundTint, max(auroraBiome, uAuroraFactor * 0.85));
        biomeBounce = mix(biomeBounce, vec3(0.16, 0.075, 0.028), sunsetLightWeight);
        biomeBounce = mix(biomeBounce, vec3(0.016, 0.024, 0.054), cosmosBiome);
        biomeBounce = mix(biomeBounce, vec3(0.14, 0.072, 0.098), max(uSakuraSunrise, sakuraSunriseBiome * 0.85));
        lit += biomeBounce * shoreBand * (0.5 + 0.5 * NdotL);
        lit += vec3(0.022, 0.092, 0.078) * glacierBiome * smoothstep(-0.2, 8.0, heightAboveWater) * (0.45 + 0.55 * N.y);
        lit += auroraGroundTint * 0.62 * auroraBiome * smoothstep(-0.2, 6.5, heightAboveWater) * (0.4 + 0.6 * N.y);

        vec3 specCol = mix(vec3(0.38, 0.50, 0.70), vec3(0.96, 0.54, 0.22), sunsetLightWeight);
        specCol = mix(specCol, vec3(0.70, 0.90, 0.98), uGlacierFactor * 0.75);
        specCol = mix(specCol, vec3(0.24, 0.96, 0.58), uAuroraFactor * 0.82);
        specCol = mix(specCol, vec3(0.94, 0.68, 0.76), uSakuraSunrise * 0.75);
        lit += specCol * spec;
        lit += mix(vec3(0.12, 0.18, 0.30), vec3(0.68, 0.32, 0.12), sunsetLightWeight) * rim * (0.50 + sunsetLightWeight * 0.38);
        lit += vec3(0.14, 0.58, 0.42) * rim * uAuroraFactor * 0.42;
        lit += vec3(0.56, 0.34, 0.42) * rim * uSakuraSunrise * 0.48;

        vec3 horizonFog = mix(uFogColor, mix(vec3(0.010, 0.017, 0.030), vec3(0.28, 0.11, 0.065), sunsetLightWeight), smoothstep(0.45, 1.0, vFog));
        horizonFog = mix(horizonFog, vec3(0.008, 0.026, 0.036), uAuroraFactor * 0.85);
        horizonFog = mix(horizonFog, vec3(0.004, 0.006, 0.016), uCosmosFactor);
        horizonFog = mix(horizonFog, vec3(0.22, 0.125, 0.165), uSakuraSunrise * 0.90);
        float edgeMist = smoothstep(0.64, 1.0, vLateral);
        lit = mix(lit, horizonFog, clamp(vFog + edgeMist * 0.68, 0.0, 1.0));

        gl_FragColor = vec4(lit, 1.0);
      }
    `,
  });
}

/**
 * Physically-calibrated nocturnal river current & sheer-waterfall shader:
 * - Dark, realistic night river body (deep midnight obsidian-slate, zero neon glare)
 * - Natural directional stream current (faster center channel, elongated longitudinal flow lines & gentle bank eddies)
 * - Authentic narrow silver "moon track" specular glints strictly aligned with the real moon in the sky
 * - Sheer turbulent whitewater lip, gravity-accelerated falling curtains & churning aerated plunge basins
 */
export function createLakeShaderMaterial(
  snowTexture: THREE.Texture,
  fogColor: THREE.Color
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCameraZ: { value: 0 },
      uTime: { value: 0 },
      uSnowMap: { value: snowTexture },
      uFogColor: { value: fogColor.clone() },
      uBoatPos: { value: new THREE.Vector3(0, 0, -10) },
      uRainIntensity: { value: 0.45 },
      uDawnFactor: { value: 0 },
      uSakuraSunrise: { value: 0 },
      uGlacierFactor: { value: 0 },
      uAuroraFactor: { value: 0 },
      uCosmosFactor: { value: 0 },
    },
    vertexShader: `
      ${GLSL_TERRAIN_FUNCTIONS}

      uniform float uCameraZ;
      uniform float uTime;

      varying vec3 vWorldPos;
      varying vec3 vGeomNormal;
      varying float vDepth;
      varying float vFog;
      varying float vViewDist;
      varying float vCascade;
      varying float vPlungeFoam;
      varying float vLipFoam;
      varying float vLateralX;
      varying float vLoopU;
      varying float vChannelVel;

      void main() {
        float worldZ = uCameraZ - 64.0 + position.z;
        float centerX = getPathCenterX(worldZ);
        float worldX = centerX + position.x;
        float terrainY = getValleyHeight(worldX, worldZ) - 0.14;
        float waterY = getWaterSurfaceY(worldZ);

        float elevAhead = getCascadeElevation(worldZ - 1.0);
        float elevBehind = getCascadeElevation(worldZ + 1.0);
        float slopeDrop = max(0.0, (elevBehind - elevAhead) * 0.5);
        vCascade = smoothstep(0.22, 1.85, slopeDrop);
        vGeomNormal = normalize(vec3(0.0, 1.0, min(1.8, slopeDrop * 0.45)));

        float u = getLoopU(worldZ);
        vLoopU = u;

        // Realistic channel flow velocity profile: faster in deep mid-stream, gentler near mossy banks
        vChannelVel = mix(0.58, 1.35, exp(-(position.x * position.x) / 28.0));

        // Dual smooth ballistic waterfall crest acceleration lips (Tier 1: u~0.084, Tier 2: u~0.189)
        float lip1 = smoothstep(0.075, 0.085, u) * (1.0 - smoothstep(0.089, 0.096, u));
        float lip2 = smoothstep(0.180, 0.190, u) * (1.0 - smoothstep(0.194, 0.202, u));
        vLipFoam = max(lip1, lip2);

        // Dual churning whitewater plunge impact basins (Tier 1: u~0.108, Tier 2: u~0.219)
        float plunge1 = smoothstep(0.103, 0.110, u) * (1.0 - smoothstep(0.118, 0.136, u));
        float plunge2 = smoothstep(0.214, 0.221, u) * (1.0 - smoothstep(0.230, 0.252, u));
        vPlungeFoam = max(plunge1 * 0.94, plunge2);

        vDepth = waterY - terrainY;
        vLateralX = position.x;

        // Clean, smooth downstream swells (zero jagged vertex spikes on the waterfall brink!)
        float flowPhase = worldZ * 0.45 + uTime * (1.45 * vChannelVel);
        float swell1 = sin(flowPhase + worldX * 0.42) * 0.020 * (1.0 - vCascade * 0.5);
        float swell2 = cos(worldZ * 0.82 - worldX * 0.95 + uTime * 1.9) * 0.011;
        vWorldPos = vec3(worldX, waterY + swell1 + swell2, worldZ);

        vec4 mvPos = modelViewMatrix * vec4(vWorldPos, 1.0);
        float viewDist = -mvPos.z;
        vViewDist = viewDist;
        vFog = smoothstep(22.0, 114.0, viewDist);

        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      ${GLSL_TERRAIN_FUNCTIONS}

      uniform float uTime;
      uniform sampler2D uSnowMap;
      uniform vec3 uFogColor;
      uniform vec3 uBoatPos;
      uniform float uRainIntensity;
      uniform float uDawnFactor;
      uniform float uSakuraSunrise;
      uniform float uGlacierFactor;
      uniform float uAuroraFactor;
      uniform float uCosmosFactor;

      varying vec3 vWorldPos;
      varying vec3 vGeomNormal;
      varying float vDepth;
      varying float vFog;
      varying float vViewDist;
      varying float vCascade;
      varying float vPlungeFoam;
      varying float vLipFoam;
      varying float vLateralX;
      varying float vLoopU;
      varying float vChannelVel;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbmWater(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.06 + vec2(7.3, 13.1);
          a *= 0.5;
        }
        return v;
      }

      // Procedural expanding concentric raindrop ripples across the nocturnal river surface
      vec2 sampleRainRippleLayer(vec2 p, float t) {
        vec2 cell = floor(p);
        vec2 local = fract(p) - 0.5;
        float rnd = hash21(cell);
        float rnd2 = hash21(cell + 19.37);
        vec2 center = (vec2(rnd, rnd2) - 0.5) * 0.55;
        float cycle = fract(t * (0.72 + rnd * 0.45) + rnd2 * 6.28);
        vec2 dVec = local - center;
        float dist = length(dVec);
        float radius = cycle * 0.46;
        float ring = exp(-pow((dist - radius) * 26.0, 2.0)) * sin((dist - radius) * 48.0);
        float lifeFade = (1.0 - cycle) * smoothstep(0.0, 0.08, cycle);
        return normalize(dVec + 0.0001) * ring * lifeFade;
      }

      void main() {
        if (vDepth < -0.02) discard;
        float shoreAlpha = smoothstep(0.0, 0.22, vDepth);
        if (shoreAlpha < 0.01) discard;

        // Distance-aware normal damping so far river segments stay silky and alias-free
        float detailFade = 1.0 - smoothstep(16.0, 62.0, vViewDist);
        float microFade = 1.0 - smoothstep(8.0, 34.0, vViewDist);
        float normalFade = mix(1.0, 0.24, smoothstep(20.0, 82.0, vViewDist));

        // --- HIGH-DEFINITION 3-OCTAVE FLOWING RIVER CURRENT + MICRO CAPILLARY WAVELETS ---
        float streamSpeed = mix(1.32, 4.8, vCascade) * vChannelVel;
        float flowZ = vWorldPos.z + uTime * streamSpeed;

        vec2 rippleUvA = vec2(vWorldPos.x * 0.54 + uTime * 0.09, flowZ * 0.44);
        vec2 rippleUvB = vec2(vWorldPos.x * 1.28 - uTime * 0.16, flowZ * 1.08 + uTime * 0.26);
        vec2 rippleUvC = vec2(vWorldPos.x * 2.85 + uTime * 0.28, flowZ * 2.35 - uTime * 0.42);
        float hC = fbmWater(rippleUvA) * 0.56 + fbmWater(rippleUvB) * 0.30 * detailFade + vnoise(rippleUvC) * 0.14 * microFade;
        float hX = fbmWater(rippleUvA + vec2(0.13, 0.0)) * 0.56 + fbmWater(rippleUvB + vec2(0.11, 0.0)) * 0.30 * detailFade + vnoise(rippleUvC + vec2(0.10, 0.0)) * 0.14 * microFade;
        float hZ = fbmWater(rippleUvA + vec2(0.0, 0.13)) * 0.56 + fbmWater(rippleUvB + vec2(0.0, 0.11)) * 0.30 * detailFade + vnoise(rippleUvC + vec2(0.0, 0.10)) * 0.14 * microFade;

        // Subtle organic current flow ribbons & glassy surface eddies
        float currentRibbon = fbmWater(vec2(vLateralX * 0.88 + hC * 0.55, flowZ * 0.24));
        float currentStreak = smoothstep(0.52, 0.84, currentRibbon) * (1.0 - vCascade) * smoothstep(0.18, 0.9, vDepth);

        // Physical V-shaped hydrodynamic wake trailing smoothly behind the wooden rowboat (broken frothy water ripples)
        float dzWake = vWorldPos.z - uBoatPos.z; // positive behind the stern (+Z)
        float dxWake = vWorldPos.x - uBoatPos.x;
        float wakeBehind = smoothstep(-0.2, 1.2, dzWake) * (1.0 - smoothstep(3.8, 12.0, dzWake));
        float vArmDist = abs(abs(dxWake) - (0.48 + max(0.0, dzWake) * 0.22));
        float vArmMask = exp(-vArmDist * vArmDist * 5.2) * wakeBehind * (1.0 - vCascade);
        float wakeWave = sin(vArmDist * 13.5 - uTime * 6.8) * vArmMask;
        float wakeTurb = fbmWater(vec2(dxWake * 2.4, dzWake * 1.4 - uTime * 2.8));
        float wakeFoam = smoothstep(0.38, 0.88, vArmMask * (0.42 + 0.92 * wakeTurb)) * (1.0 - smoothstep(1.8, 7.8, dzWake));

        // Dynamic expanding concentric raindrop ripples across the river when moonlit drizzle falls!
        vec2 rainGrad = vec2(0.0);
        float rainRingGlint = 0.0;
        if (uRainIntensity > 0.02 && microFade > 0.02) {
          vec2 r1 = sampleRainRippleLayer(vWorldPos.xz * 0.62, uTime);
          vec2 r2 = sampleRainRippleLayer(vWorldPos.xz * 0.94 + vec2(17.3, 9.1), uTime * 1.18 + 2.4);
          rainGrad = (r1 + r2 * 0.78) * uRainIntensity * microFade * (1.0 - vCascade * 0.85);
          rainRingGlint = clamp(length(rainGrad) * 0.85, 0.0, 0.65);
        }

        // Concentric turbulent ripples radiating outward from the waterfall plunge impact basins
        // Per-fragment wrapped loop coordinate (zero wrap discontinuity across z = -1300!)
        float loopU = getLoopU(vWorldPos.z);
        float plungeRipple = sin(length(vec2(vLateralX * 0.75, fract(loopU * 8.0) * 4.5)) * 5.2 - uTime * 6.5) * vPlungeFoam * 0.14;

        float slopeAmp = 0.62 * normalFade * (1.0 - uCosmosFactor * 0.72) * (1.0 - uAuroraFactor * 0.34);
        vec3 rippleOffset = vec3(
          (hC - hX) * slopeAmp + plungeRipple + wakeWave * 0.26 * sign(dxWake) + rainGrad.x * 0.34,
          0.0,
          (hC - hZ) * slopeAmp + plungeRipple - wakeWave * 0.14 + rainGrad.y * 0.34
        );
        vec3 N = normalize(vGeomNormal + rippleOffset);

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);

        // Physically realistic Schlick Fresnel for dark nocturnal water (mirror-like in Aurora Fjord & Cosmic Station!)
        float NdotV = max(0.0, dot(N, V));
        float mirrorBoost = max(uCosmosFactor, uAuroraFactor * 0.82);
        float fresnel = clamp(0.025 + mirrorBoost * 0.20 + (0.56 + mirrorBoost * 0.26) * pow(1.0 - NdotV, 4.4 - mirrorBoost * 1.4), 0.025, 0.88);

        // Dark, realistic nocturnal water absorption + glacier sapphire clarity + boreal fjord depth + cosmic obsidian stillness
        float opticalDepth = clamp(vDepth, 0.0, 4.0);
        vec3 absorb = exp(-opticalDepth * vec3(1.42, 0.78, 0.58));
        float causticPattern = pow(clamp(1.0 - abs(fbmWater(rippleUvB * 1.15) - 0.5) * 3.4, 0.0, 1.0), 2.5);
        float shallowMask = (1.0 - smoothstep(0.15, 1.45, vDepth)) * detailFade * (1.0 - vCascade);
        vec3 riverbedStone = vec3(0.014, 0.028, 0.036) + vec3(0.028, 0.052, 0.064) * causticPattern * shallowMask;
        vec3 deepWater = vec3(0.003, 0.008, 0.017);
        deepWater = mix(deepWater, vec3(0.008, 0.034, 0.062), uGlacierFactor * 0.85);
        deepWater = mix(deepWater, vec3(0.002, 0.010, 0.014), uAuroraFactor * 0.88);
        deepWater = mix(deepWater, vec3(0.002, 0.003, 0.009), uCosmosFactor * 0.90);
        vec3 waterBody = mix(deepWater, riverbedStone, clamp(absorb.g * 0.58 * (1.0 - max(uCosmosFactor, uAuroraFactor * 0.8) * 0.72), 0.0, 1.0));

        // Subtle dark current-line depth variation so the flowing stream is visibly textured without artificial glow
        waterBody += vec3(0.014, 0.025, 0.038) * currentStreak * 0.62 * (1.0 - uCosmosFactor * 0.6);

        // Nocturnal sky + Boreal Aurora Mirror Lake + Golden Sunset + Sakura Sunrise + Salar-de-Uyuni Cosmic Mirror reflections!
        vec3 nightSkyLow = vec3(0.008, 0.018, 0.034);
        vec3 nightSkyHigh = vec3(0.028, 0.056, 0.092);
        vec3 dawnSkyLow = vec3(0.22, 0.085, 0.052);
        vec3 dawnSkyHigh = vec3(0.08, 0.052, 0.11);
        vec3 sakuraSkyLow = vec3(0.56, 0.28, 0.36);
        vec3 sakuraSkyHigh = vec3(0.22, 0.15, 0.28);
        vec3 skyRefl = mix(
          mix(nightSkyLow, dawnSkyLow, uDawnFactor),
          mix(nightSkyHigh, dawnSkyHigh, uDawnFactor),
          clamp(R.y * 1.4, 0.0, 1.0)
        );
        skyRefl = mix(
          skyRefl,
          mix(sakuraSkyLow, sakuraSkyHigh, clamp(R.y * 1.35, 0.0, 1.0)),
          uSakuraSunrise * 0.92
        );
        skyRefl += vec3(0.010, 0.034, 0.032) * (1.0 - uDawnFactor * 0.85 - uSakuraSunrise * 0.8 + uGlacierFactor * 0.85) * smoothstep(0.12, 0.45, R.y) * (0.5 + 0.5 * sin(vWorldPos.x * 0.08 + uTime * 0.35));

        // STATION 08: Vivid shimmering emerald-green, cyan-teal & faint rose-violet Aurora Borealis lake reflection (Reference Photo 3!)
        if (uAuroraFactor > 0.01) {
          vec3 aReflDir = normalize(vec3(R.x, max(0.03, R.y), R.z));
          float waveDistort = (hC - hX) * 2.4 + sin(vWorldPos.z * 0.65 + uTime * 1.4) * 0.12;
          float rippleGlint = 0.56 + 0.44 * fbmWater(vec2(vWorldPos.x * 0.48 + waveDistort, vWorldPos.z * 0.38 - uTime * 0.22));
          // Broad shimmering emerald reflection column beneath the center horseshoe aurora + flanking cyan & rose-violet curtains
          float centerHorseshoe = exp(-pow((vLateralX + sin(vWorldPos.z * 0.055 + uTime * 0.22) * 2.8 + waveDistort * 3.5) / 6.8, 2.0));
          float secondaryFold = exp(-pow((vLateralX - 5.2 + cos(vWorldPos.z * 0.048 - uTime * 0.18) * 3.2) / 5.4, 2.0));
          float leftVioletBand = exp(-pow((vLateralX + 7.2 + sin(vWorldPos.z * 0.042 + uTime * 0.16) * 2.6) / 6.2, 2.0));

          float fineWaveShimmer = smoothstep(0.28, 0.86, fbmWater(vec2(vWorldPos.x * 1.15 + waveDistort * 2.0, vWorldPos.z * 0.72 + uTime * 0.35)));
          float verticalRayMirror = 0.62 + 0.38 * sin(aReflDir.x * 24.0 + waveDistort * 6.0 + uTime * 0.55);

          vec3 emeraldMirror = vec3(0.05, 0.98, 0.44) * centerHorseshoe * (0.76 + 0.65 * fineWaveShimmer) * verticalRayMirror;
          vec3 cyanMirror = vec3(0.04, 0.78, 0.76) * secondaryFold * (0.60 + 0.54 * rippleGlint);
          vec3 magentaMirror = vec3(0.74, 0.16, 0.62) * leftVioletBand * (0.56 + 0.52 * rippleGlint);

          // Crisp pinpoint stars shimmering in the dark fjord water beside the emerald reflections
          vec2 aStarGrid = floor(aReflDir.xz / (aReflDir.y + 0.20) * 30.0);
          vec2 aStarLocal = fract(aReflDir.xz / (aReflDir.y + 0.20) * 30.0) - 0.5;
          float aStarHash = hash21(aStarGrid);
          float aStarDot = smoothstep(0.958, 0.999, aStarHash) * exp(-dot(aStarLocal, aStarLocal) * 58.0);

          vec3 auroraLakeMirror =
            vec3(0.008, 0.028, 0.044) +
            (emeraldMirror * 0.96 + cyanMirror * 0.52 + magentaMirror * 0.58) * (0.68 + 0.32 * rippleGlint) +
            vec3(0.84, 0.94, 1.0) * aStarDot * 1.15;
          skyRefl = mix(skyRefl, auroraLakeMirror, uAuroraFactor * (1.0 - vCascade));
          // Luminous emerald & faint violet water scatter along the calm boreal mirror corridor (Reference Photo 3!)
          waterBody += (vec3(0.016, 0.27, 0.12) * centerHorseshoe + vec3(0.10, 0.022, 0.12) * leftVioletBand * 0.55) * fineWaveShimmer * uAuroraFactor * (1.0 - vCascade);
        }

        if (uCosmosFactor > 0.01) {
          // Salar de Uyuni Cosmic Mirror Lake: crisp reflected Milky Way, pinpoint stars & stage-specific celestial wonders!
          vec3 reflDir = normalize(vec3(R.x, max(0.02, R.y), R.z));
          vec2 starGrid = floor(reflDir.xz / (reflDir.y + 0.18) * 34.0);
          vec2 starLocal = fract(reflDir.xz / (reflDir.y + 0.18) * 34.0) - 0.5;
          float sHash = hash21(starGrid);
          float starDot = smoothstep(0.952, 0.999, sHash) * exp(-dot(starLocal, starLocal) * 62.0);
          float sTwinkle = 0.72 + 0.28 * sin(uTime * 2.4 + sHash * 40.0);
          vec3 starCol = mix(vec3(0.76, 0.88, 1.0), vec3(1.0, 0.86, 0.64), fract(sHash * 17.3));

          vec2 nebUv = reflDir.xz / (reflDir.y + 0.30);
          float nebCloud = fbmWater(nebUv * 1.45 + vec2(1.4, -0.8));
          float nebBand = exp(-pow((nebUv.x * 0.65 + nebUv.y * 0.34 + 0.35) * 1.15, 2.0));
          vec3 nebCol = mix(vec3(0.06, 0.12, 0.26), vec3(0.28, 0.13, 0.20), smoothstep(0.42, 0.78, nebCloud));

          // Stage-specific Salar de Uyuni mirror reflections of overhead Constellations (10), Planets (11), Nebulae (12), Comets (13) & Galaxies (14)!
          float wConstel = smoothstep(0.622, 0.646, loopU) * (1.0 - smoothstep(0.692, 0.716, loopU));
          float wPlanets = smoothstep(0.690, 0.714, loopU) * (1.0 - smoothstep(0.764, 0.788, loopU));
          float wNebulae = smoothstep(0.762, 0.784, loopU) * (1.0 - smoothstep(0.836, 0.860, loopU));
          float wComets  = smoothstep(0.834, 0.856, loopU) * (1.0 - smoothstep(0.906, 0.930, loopU));
          float wGalaxies = smoothstep(0.904, 0.926, loopU) * (1.0 - smoothstep(0.958, 0.982, loopU));

          // 09: Mirrored Planetary Orbs (Earth's sapphire-blue glow on port side, Saturn's golden rings on starboard, Mars & Jupiter)
          float earthRefl = exp(-pow((vLateralX + 4.8) / 3.8, 2.0));
          float saturnRefl = exp(-pow((vLateralX - 5.4) / 4.4, 2.0));
          float centerPlanetRefl = exp(-pow(vLateralX / 3.2, 2.0));
          float waterWaveMod = 0.65 + 0.35 * fbmWater(vWorldPos.xz * 0.45 + vec2(0.0, uTime * 0.35)) + clamp((hC - hX) * 18.0, -0.22, 0.32);
          vec3 planetMirror = (
            vec3(0.16, 0.46, 0.92) * earthRefl * 0.36 +
            vec3(0.90, 0.68, 0.34) * saturnRefl * 0.38 +
            vec3(0.84, 0.44, 0.22) * centerPlanetRefl * 0.22
          ) * waterWaveMod;

          // 10: Mirrored Constellation star-chart lines & supergiant star glints (Betelgeuse amber, Rigel sapphire)
          vec2 constGrid = fract(nebUv * 4.2) - 0.5;
          float constLine = exp(-pow(abs(constGrid.x * 0.8 + constGrid.y * 0.6), 2.0) * 180.0) * smoothstep(0.35, 0.0, length(constGrid));
          vec3 constelMirror = vec3(0.38, 0.68, 1.0) * constLine * 0.45 + starCol * starDot * 1.15;

          // 11: Mirrored Carina H-alpha crimson-rose & Pillars of Creation O-III turquoise-gold nebulae
          vec3 nebulaMirror = mix(
            vec3(0.62, 0.14, 0.28),
            vec3(0.12, 0.58, 0.64),
            smoothstep(-4.0, 4.0, vLateralX + (nebCloud - 0.5) * 6.0)
          ) * (0.35 + 0.65 * nebCloud) * 0.58;

          // 12: Mirrored diagonal cyan-gold comet comas & shooting-star streaks on the glassy dark lake
          float cometDiag = fract((vWorldPos.x * 0.11 + vWorldPos.z * 0.065) - uTime * 0.12);
          float cometStreak = exp(-pow((cometDiag - 0.5) * 14.0, 2.0)) * smoothstep(0.25, 0.75, nebCloud);
          vec3 cometMirror = mix(vec3(0.26, 0.82, 0.96), vec3(1.0, 0.84, 0.48), cometStreak) * cometStreak * 0.52;

          // 13: Mirrored Andromeda golden-amber core & Whirlpool spiral violet arms
          float galSwirl = 0.5 + 0.5 * sin(atan(reflDir.x, reflDir.z) * 2.0 + length(nebUv) * 6.0 - uTime * 0.4);
          vec3 galaxyMirror = mix(vec3(0.46, 0.24, 0.74), vec3(0.96, 0.68, 0.30), galSwirl) * (0.32 + 0.48 * nebCloud) * 0.54;

          vec3 stageMirror =
            planetMirror * wPlanets +
            constelMirror * wConstel +
            nebulaMirror * wNebulae +
            cometMirror * wComets +
            galaxyMirror * wGalaxies;

          vec3 cosmicMirror =
            nebCol * nebBand * (0.78 + 0.98 * nebCloud) +
            starCol * starDot * sTwinkle * 2.35 +
            stageMirror;
          skyRefl = mix(skyRefl, vec3(0.012, 0.022, 0.044) + cosmicMirror, uCosmosFactor);
        }

        float bankMask = 1.0 - smoothstep(0.08, 1.5, vDepth);
        vec3 bankShadowRefl = vec3(0.024, 0.014, 0.024) * bankMask;

        // Authentic narrow silver-white "Moon Track" specular glints + molten Sunset track + pastel rose-gold Sakura Sunrise shimmer!
        float rDotM = max(0.0, dot(R, MOON_DIR));
        float moonTrack = pow(rDotM, 88.0) * 0.28 * (1.0 - uCosmosFactor * 0.6) * (1.0 - uDawnFactor * 0.9) * (1.0 - uAuroraFactor * 0.92) * (1.0 - uSakuraSunrise * 0.72);
        float moonGlint = pow(rDotM, 360.0) * 0.70 * (0.45 + 0.55 * detailFade) * (1.0 - uCosmosFactor * 0.55) * (1.0 - uDawnFactor * 0.9) * (1.0 - uAuroraFactor * 0.92) * (1.0 - uSakuraSunrise * 0.72);
        vec3 sunsetSunDirW = normalize(vec3(0.03, 0.165, -0.986));
        float rDotS = max(0.0, dot(R, sunsetSunDirW));
        float sunTrack = pow(rDotS, 28.0) * 0.48 * uDawnFactor * (1.0 - uCosmosFactor);
        float sunGlint = pow(rDotS, 140.0) * 0.85 * (0.45 + 0.55 * detailFade) * uDawnFactor * (1.0 - uCosmosFactor);
        vec3 sakuraDawnDir = normalize(vec3(0.04, 0.15, -0.988));
        float rDotSak = max(0.0, dot(R, sakuraDawnDir));
        float sakTrack = pow(rDotSak, 22.0) * 0.42 * uSakuraSunrise * (1.0 - uCosmosFactor * 0.5);
        float sakGlint = pow(rDotSak, 120.0) * 0.72 * (0.45 + 0.55 * detailFade) * uSakuraSunrise;
        vec3 moonCol = vec3(0.56, 0.68, 0.84) * moonTrack
          + vec3(0.92, 0.95, 1.0) * moonGlint
          + vec3(0.95, 0.36, 0.12) * sunTrack
          + vec3(1.0, 0.68, 0.30) * sunGlint
          + vec3(0.98, 0.56, 0.64) * sakTrack
          + vec3(1.0, 0.84, 0.78) * sakGlint;

        // Shimmering warm amber water reflections cast by the Chinese Pagodas, Pavilions, Moon Bridges, Paifang Gate & Bow Lantern!
        float rippleShimmer = 0.55 + 0.45 * sin(vWorldPos.z * 3.8 + uTime * 3.4 + (hC - hX) * 14.0);
        // 1400u positions: Pagoda 1 (0.066), Pavilion 1 (0.130), Pagoda 2 (0.276), Pavilion 2 (0.594)
        // Moon Bridge 1 (0.038), Paifang Gate (0.248), Moon Bridge 2 (0.328)
        float dP1 = abs(loopU - 0.066); dP1 = min(dP1, 1.0 - dP1);
        float dPv1 = abs(loopU - 0.130); dPv1 = min(dPv1, 1.0 - dPv1);
        float dP2 = abs(loopU - 0.276); dP2 = min(dP2, 1.0 - dP2);
        float dPv2 = abs(loopU - 0.594); dPv2 = min(dPv2, 1.0 - dPv2);
        float dBr1 = abs(loopU - 0.038); dBr1 = min(dBr1, 1.0 - dBr1);
        float dGate = abs(loopU - 0.248); dGate = min(dGate, 1.0 - dGate);
        float dBr2 = abs(loopU - 0.328); dBr2 = min(dBr2, 1.0 - dBr2);
        float dTorii = abs(loopU - 0.985); dTorii = min(dTorii, 1.0 - dTorii);

        float reflP1 = exp(-(dP1 * dP1) / 0.00014) * exp(-pow((vLateralX - 5.4) / 5.6, 2.0));
        float reflPv1 = exp(-(dPv1 * dPv1) / 0.00012) * exp(-pow((vLateralX + 5.8) / 5.4, 2.0));
        float reflP2 = exp(-(dP2 * dP2) / 0.00016) * exp(-pow((vLateralX + 6.6) / 6.4, 2.0));
        float reflPv2 = exp(-(dPv2 * dPv2) / 0.00013) * exp(-pow((vLateralX - 5.8) / 5.6, 2.0));
        float reflSpans = (
          exp(-(dBr1 * dBr1) / 0.00006)
          + exp(-(dGate * dGate) / 0.00008) * 1.15
          + exp(-(dBr2 * dBr2) / 0.00006)
          + exp(-(dTorii * dTorii) / 0.00007) * 1.10
        ) * exp(-pow(vLateralX / 7.2, 2.0)) * 0.78;
        float templeWaterGlow = clamp(reflP1 + reflPv1 + reflP2 + reflPv2 + reflSpans, 0.0, 1.35) * rippleShimmer * (1.0 - vCascade);

        // Warm golden lantern pool shimmering on the ripples directly ahead of the rowboat prow!
        vec2 toBowLantern = vWorldPos.xz - vec2(uBoatPos.x, uBoatPos.z - 2.15);
        float bowDist2 = dot(toBowLantern, toBowLantern);
        float bowLanternRefl = exp(-bowDist2 * 0.085) * (0.68 + 0.32 * rippleShimmer) * (1.0 - vCascade * 0.7);
        vec3 warmLanternWater = vec3(1.0, 0.62, 0.24) * (templeWaterGlow * 0.42 + bowLanternRefl * 0.34);

        // Subtle silver glint on expanding raindrop rings, lively shoreline/submerged-rock foam & broken boat V-wake froth
        vec3 rainRingCol = vec3(0.42, 0.54, 0.68) * rainRingGlint * 0.26;
        float shoreEdge = smoothstep(0.015, 0.12, vDepth) * (1.0 - smoothstep(0.12, 0.42, vDepth));
        float rockEddyNoise = fbmWater(vec2(vWorldPos.x * 0.65, vWorldPos.z * 0.65 + uTime * 0.95));
        float rockCollar = smoothstep(0.32, 0.78, rockEddyNoise) * smoothstep(0.02, 0.55, vDepth) * (1.0 - smoothstep(0.55, 1.35, vDepth)) * 0.45;
        float shoreFroth = (smoothstep(0.40, 0.80, hC) * shoreEdge + rockCollar) * (1.0 - uCosmosFactor * 0.75);
        vec3 shoreFoamTint = mix(vec3(0.30, 0.40, 0.52), vec3(0.56, 0.44, 0.36), uDawnFactor * 0.65);
        shoreFoamTint = mix(shoreFoamTint, vec3(0.62, 0.78, 0.94), uGlacierFactor * 0.72);
        shoreFoamTint = mix(shoreFoamTint, vec3(0.86, 0.62, 0.70), uSakuraSunrise * 0.72);
        vec3 shoreFoamCol = shoreFoamTint * shoreFroth * 0.56 + mix(vec3(0.46, 0.56, 0.68), vec3(0.88, 0.66, 0.74), uSakuraSunrise * 0.68) * wakeFoam * 0.28;

        vec3 calmCol = mix(waterBody, skyRefl + bankShadowRefl, fresnel) + moonCol + warmLanternWater + rainRingCol + shoreFoamCol;

        // --- ENHANCED MULTI-LAYERED BALLISTIC WATERFALL TORRENT & SILKY PLUNGE POOL BOIL ---
        // WorldY-mapped braided falling water ribbons + frothy aerated turquoise-silver foam crests
        float fallFlowFast = vWorldPos.y * 0.26 + uTime * 5.2;
        float fallFlowFine = vWorldPos.y * 0.72 + uTime * 8.2;
        float cascadeWarp = fbmWater(vec2(vLateralX * 0.62, fallFlowFast * 0.58));
        float cascadeBraids = fbmWater(vec2(vLateralX * 1.38 + (cascadeWarp - 0.5) * 1.35, fallFlowFast));
        float cascadeThreads = fbmWater(vec2(vLateralX * 3.4 + cascadeBraids * 0.95, fallFlowFine));
        // Silky vertical falling sheen + frothy whitewater ridges
        float silkyStreaks = smoothstep(0.28, 0.80, fbmWater(vec2(vLateralX * 4.8, vWorldPos.y * 0.16 + uTime * 6.4)));
        float cascadeMistSheen = smoothstep(0.20, 0.74, cascadeBraids * 0.52 + cascadeThreads * 0.48);
        float cascadeCrestFoam = smoothstep(0.42, 0.84, cascadeBraids * 0.42 + cascadeThreads * 0.46 + silkyStreaks * 0.28);
        float cascadeFoam = (cascadeMistSheen * 0.66 + cascadeCrestFoam * 0.62) * vCascade;

        // Silky elongated downstream aerated current trails & foaming boil rings in the plunge pool
        float poolTrail = fbmWater(vec2(vLateralX * 1.32, vWorldPos.z * 0.36 + uTime * 3.2));
        float poolMicro = fbmWater(vec2(vLateralX * 2.9 + poolTrail * 0.92, vWorldPos.z * 0.96 + uTime * 5.2));
        float plungeVeins = smoothstep(0.36, 0.82, poolTrail * 0.58 + poolMicro * 0.48);
        float lipAccelStreaks = smoothstep(0.32, 0.76, fbmWater(vec2(vLateralX * 2.2, vWorldPos.z * 0.42 + uTime * 5.0)));

        float foamBurst = clamp(
          cascadeFoam * 0.96 +
          vPlungeFoam * plungeVeins * 0.88 +
          vLipFoam * lipAccelStreaks * 0.72,
          0.0,
          1.0
        );

        // Deep moonlit glacier-teal core -> luminous aerated cyan-slate -> crisp moonlit silver-white foam crests
        vec3 cascadeDeep = vec3(0.020, 0.052, 0.084);
        vec3 cascadeAerated = vec3(0.16, 0.30, 0.42);
        vec3 cascadeBody = mix(cascadeDeep, cascadeAerated, cascadeMistSheen);
        vec3 col = mix(calmCol, cascadeBody, vCascade * 0.84);
        vec3 foamTint = mix(vec3(0.50, 0.64, 0.78), vec3(0.76, 0.86, 0.94), cascadeCrestFoam * vCascade);
        col = mix(col, foamTint, foamBurst * 0.74);

        // --- STATION 07: SEAMLESS PHOTOGRAPHIC MOONLIT ALPINE SNOW-PACKED SKI / SLED RUN ---
        // Matches the surrounding alpine snow hillsides in hue, texture & Aurora glow with zero hard seam!
        float snowRunBiome = smoothstep(0.414, 0.440, loopU) * (1.0 - smoothstep(0.478, 0.502, loopU));
        float snowRunMask = clamp(snowRunBiome * (1.0 - vCascade), 0.0, 1.0);
        if (snowRunMask > 0.005) {
          vec3 snowTexA = texture2D(uSnowMap, vWorldPos.xz * 0.065).rgb;
          vec3 snowTexB = texture2D(uSnowMap, vWorldPos.xz * 0.24 + vec2(0.31, 0.17)).rgb;
          vec3 snowGrain = mix(snowTexA, snowTexB, 0.46);

          // Groomed alpine ski-run wind drifts calibrated precisely to match the moonlit hillside snowpack!
          float driftWave = 0.5 + 0.5 * sin(vWorldPos.x * 0.36 + vWorldPos.z * 0.14 + snowTexA.r * 3.0);
          vec3 snowAlbedo = mix(vec3(0.46, 0.58, 0.72), vec3(0.76, 0.84, 0.94), clamp(snowGrain.r * 1.05, 0.0, 1.0)) * (0.82 + 0.22 * snowGrain);
          vec3 snowSurface = snowAlbedo * (vec3(0.30, 0.41, 0.54) + vec3(0.48, 0.60, 0.74) * (0.38 + driftWave * 0.12));
          // Subtle emerald-cyan Aurora Borealis shimmer across the snowfield matching terrain bounce
          float auroraGlow = 0.5 + 0.5 * sin(vWorldPos.x * 0.14 + vWorldPos.z * 0.06 + uTime * 0.55);
          snowSurface += vec3(0.018, 0.072, 0.068) * (0.55 + 0.45 * auroraGlow);

          // Delicate pinpoint diamond snow-crystal glints (organic, zero grid-square artifacts)
          vec2 spUv = vWorldPos.xz * 7.2;
          vec2 spCell = floor(spUv);
          vec2 spLocal = fract(spUv) - 0.5;
          float spHash = hash21(spCell);
          vec2 spOff = (vec2(spHash, hash21(spCell + 31.7)) - 0.5) * 0.52;
          float spDot = exp(-dot(spLocal - spOff, spLocal - spOff) * 140.0);
          float microSparkle = smoothstep(0.93, 0.996, spHash) * spDot * (0.55 + 0.45 * sin(uTime * 3.4 + spHash * 42.0)) * detailFade;
          snowSurface += vec3(0.74, 0.88, 1.0) * microSparkle * 0.44;

          // Twin carved parallel sled-runner tracks trailing smoothly behind the wooden sled (+Z behind uBoatPos)
          float behindSled = smoothstep(-0.25, 0.75, dzWake) * (1.0 - smoothstep(14.0, 32.0, dzWake));
          float runnerDist = abs(abs(dxWake) - 0.54);
          float groove = exp(-runnerDist * runnerDist * 42.0) * behindSled;
          float powderEdge = exp(-pow(runnerDist - 0.16, 2.0) * 58.0) * behindSled;
          snowSurface = mix(snowSurface, vec3(0.11, 0.19, 0.31), groove * 0.62);
          snowSurface += vec3(0.16, 0.24, 0.32) * powderEdge * 0.34;

          // Paired rhythmic reindeer cloven hoofprints stamped into the snow behind the two trotting reindeer (dzWake > -3.65, abs(dxWake) ~ 0.96)
          float behindReindeer = smoothstep(-3.75, -3.15, dzWake) * (1.0 - smoothstep(12.0, 28.0, dzWake));
          float deerSide = sign(dxWake);
          float deerCenter = abs(dxWake) - 0.96;
          float strideZ = vWorldPos.z * 1.85 + (deerSide > 0.0 ? 0.45 : 0.0);
          float strideCell = floor(strideZ);
          float strideFrac = fract(strideZ) - 0.5;
          // Alternating left/right hoof offset within each reindeer's track
          float hoofLat = deerCenter - (mod(strideCell, 2.0) < 0.5 ? -0.15 : 0.15);
          vec2 hoofLocal = vec2(hoofLat / 0.11, strideFrac / 0.22);
          float hoofCup = exp(-dot(hoofLocal, hoofLocal) * 2.4) * smoothstep(1.15, 0.35, length(hoofLocal)) * behindReindeer;
          float hoofRim = exp(-pow(length(hoofLocal) - 0.88, 2.0) * 9.5) * behindReindeer;
          snowSurface = mix(snowSurface, vec3(0.09, 0.17, 0.29), hoofCup * 0.58);
          snowSurface += vec3(0.18, 0.26, 0.36) * hoofRim * 0.30;

          // Warm golden lantern pool glowing softly on the snow directly ahead of the sled!
          vec2 toSledLantern = vWorldPos.xz - vec2(uBoatPos.x, uBoatPos.z - 2.15);
          float sledLanternPool = exp(-dot(toSledLantern, toSledLantern) * 0.085);
          snowSurface += vec3(0.95, 0.62, 0.28) * sledLanternPool * 0.26;

          // Soft frosty transition edge where river water meets the snowy ski run
          float frostEdge = smoothstep(0.05, 0.48, snowRunMask) * (1.0 - smoothstep(0.55, 0.92, snowRunMask));
          snowSurface += vec3(0.14, 0.22, 0.34) * frostEdge * 0.26;

          // Softly feather the lateral bank transition so the snow run merges invisibly into the snowbanks
          shoreAlpha = mix(shoreAlpha, smoothstep(0.0, 1.35, vDepth), snowRunMask);
          col = mix(col, snowSurface, snowRunMask);
        }

        col = mix(col, uFogColor, vFog);

        // Smooth lateral edge, far-horizon fade, and close-lens protection on sheer waterfall face
        float latEdgeFade = 1.0 - smoothstep(20.5, 26.5, abs(vLateralX));
        float farAlphaFade = 1.0 - smoothstep(104.0, 128.0, vViewDist);
        float cascadeNearFade = mix(1.0, smoothstep(2.6, 5.4, vViewDist), vCascade);
        float depthOpacity = mix(0.46, 0.68, smoothstep(0.05, 1.35, vDepth));
        float surfaceOpacity = max(max(depthOpacity, snowRunMask * 0.985), max(vCascade * 0.94, foamBurst * 0.96));
        float alpha = clamp(shoreAlpha * latEdgeFade * farAlphaFade * cascadeNearFade * surfaceOpacity, 0.0, 0.99);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Instanced mossy valley boulders & shoreline outcrops wrapping seamlessly with uCameraZ.
 */
export function createBoulderShaderMaterial(
  terrainTexture: THREE.Texture,
  loopLength: number,
  fogColor: THREE.Color
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCameraZ: { value: 0 },
      uLoopLength: { value: loopLength },
      uTerrainMap: { value: terrainTexture },
      uFogColor: { value: fogColor.clone() },
    },
    vertexShader: `
      ${GLSL_TERRAIN_FUNCTIONS}

      attribute vec4 aInstanceOffset; // x: lateralX, y: sinkOffset, z: baseZ, w: scale
      attribute vec2 aInstanceRot;    // x: rotY, y: squashY

      uniform float uCameraZ;
      uniform float uLoopLength;

      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying float vFog;
      varying float vViewDist;
        varying float vHeightAboveWater;
        varying float vGlacier;
        varying float vDawn;

      void main() {
        float relZ = mod(aInstanceOffset.z - (uCameraZ - (uLoopLength - 22.0)), uLoopLength);
        float worldZ = (uCameraZ - (uLoopLength - 22.0)) + relZ;
        float centerX = getPathCenterX(worldZ);
        float slopeDrop = max(0.0, (getCascadeElevation(worldZ + 1.0) - getCascadeElevation(worldZ - 1.0)) * 0.5);
        float chutePush = smoothstep(0.25, 0.85, slopeDrop);
        float latX = aInstanceOffset.x;
        if (chutePush > 0.1 && abs(latX) < 11.5) {
          latX = (latX >= 0.0 ? 1.0 : -1.0) * (11.5 + abs(latX) * 0.35);
        }
        float worldX = centerX + latX;
        float groundY = getValleyHeight(worldX, worldZ);

        // Rotate local boulder geometry around Y & apply organic scale/squash
        float c = cos(aInstanceRot.x);
        float s = sin(aInstanceRot.x);
        vec3 localPos = position * vec3(aInstanceOffset.w, aInstanceOffset.w * aInstanceRot.y, aInstanceOffset.w);
        vec3 rotPos = vec3(
          localPos.x * c - localPos.z * s,
          localPos.y,
          localPos.x * s + localPos.z * c
        );

        vec3 rotNormal = normalize(vec3(
          normal.x * c - normal.z * s,
          normal.y / max(0.35, aInstanceRot.y),
          normal.x * s + normal.z * c
        ));

        vWorldPos = vec3(worldX, groundY + aInstanceOffset.y, worldZ) + rotPos;
        vHeightAboveWater = vWorldPos.y - getWaterSurfaceY(worldZ);
        float bU = getLoopU(worldZ);
        vGlacier = smoothstep(0.414, 0.438, bU) * (1.0 - smoothstep(0.480, 0.502, bU));
        vDawn = smoothstep(0.556, 0.580, bU) * (1.0 - smoothstep(0.620, 0.642, bU));
        vNormal = rotNormal;

        vec4 mvPos = modelViewMatrix * vec4(vWorldPos, 1.0);
        vViewDist = -mvPos.z;
        vFog = smoothstep(20.0, 92.0, vViewDist);

        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTerrainMap;
      uniform vec3 uFogColor;

      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying float vFog;
      varying float vViewDist;
      varying float vHeightAboveWater;
      varying float vGlacier;
      varying float vDawn;

      void main() {
        // Clip distant boulders before the terrain horizon roll-off so none ever float against the starry sky
        if (vViewDist > 96.0 || vViewDist < 1.5) discard;
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 tex = texture2D(uTerrainMap, vWorldPos.xz * 0.38 + vWorldPos.y * 0.28).rgb;

        // Micro-bump roughness on wet basalt stone so rocks look organic, never faceted
        N = normalize(N + vec3((tex.r - 0.16) * 0.48, (tex.g - 0.16) * 0.35, (tex.b - 0.16) * 0.48));

        // Wet dark basalt stone with lush nocturnal moss cap, snow-capped alpine granite in Station 07, and warm golden sandstone in Station 08!
        float mossCap = smoothstep(0.34, 0.78, N.y);
        float snowCap = smoothstep(0.18, 0.62, N.y);
        vec3 stoneCol = mix(
          vec3(0.042, 0.056, 0.080) * (0.65 + tex.b * 2.1),
          vec3(0.16, 0.21, 0.29) * (0.75 + tex.b * 1.3),
          vGlacier
        );
        stoneCol = mix(stoneCol, vec3(0.16, 0.095, 0.048) * (0.75 + tex.r * 1.6), vDawn);
        vec3 mossCol = mix(
          vec3(0.042, 0.108, 0.068) * (0.72 + tex.g * 1.9),
          vec3(0.24, 0.15, 0.055) * (0.80 + tex.r * 1.8),
          vDawn
        );
        vec3 alpineSnowCol = vec3(0.62, 0.73, 0.86);
        vec3 albedo = mix(stoneCol, mossCol, mossCap * 0.85 * (1.0 - vGlacier));
        albedo = mix(albedo, alpineSnowCol, snowCap * vGlacier * 0.92);

        float wetShore = (1.0 - smoothstep(-0.2, 1.1, vHeightAboveWater)) * (1.0 - vGlacier);
        albedo *= mix(1.0, 0.72, wetShore);

        vec3 moonDir = normalize(vec3(${SHARED_MOON_DIR.x.toFixed(6)}, ${(SHARED_MOON_DIR.y + 0.18).toFixed(6)}, ${SHARED_MOON_DIR.z.toFixed(6)}));
        vec3 sunsetDir = normalize(vec3(0.03, 0.22, -0.975));
        vec3 lightDir = normalize(mix(moonDir, sunsetDir, vDawn));
        float diff = max(0.0, (dot(N, lightDir) + 0.34) / 1.34);
        vec3 H = normalize(lightDir + V);
        float spec = pow(max(0.0, dot(N, H)), mix(28.0, 68.0, wetShore)) * (0.08 + wetShore * 0.28);
        float rim = pow(1.0 - max(0.0, dot(N, V)), 2.8) * (0.20 + vDawn * 0.25);

        vec3 ambB = mix(vec3(0.24, 0.31, 0.44), vec3(0.38, 0.20, 0.12), vDawn);
        vec3 keyB = mix(vec3(0.58, 0.72, 0.94), vec3(1.15, 0.62, 0.24), vDawn);
        vec3 col = albedo * (ambB + keyB * diff);
        col += mix(vec3(0.44, 0.58, 0.78), vec3(0.95, 0.52, 0.18), vDawn) * (spec + rim);
        vec3 horizonFog = mix(uFogColor, mix(vec3(0.010, 0.017, 0.030), vec3(0.24, 0.095, 0.055), vDawn), smoothstep(0.45, 1.0, vFog));
        col = mix(col, horizonFog, vFog);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Physically-structured volumetric 3D waterfall curtain shader (supports 3 distinct physical depth layers):
 * - layerRole 0.0: Inner rocky-cascade sheet breaking into braided chutes over basalt ledges
 * - layerRole 0.5: Primary free-falling Rayleigh-Taylor aerated water plumes with 3D moonlit normal shading
 * - layerRole 1.0: Outer detached wind-blown spray filaments & billowing translucent mist veil
 */
export function createSideCascadeShaderMaterial(
  fogColor: THREE.Color,
  layerRole = 0.5
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFogColor: { value: fogColor.clone() },
      uLayerRole: { value: layerRole },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uLayerRole;
      varying vec2 vUv;
      varying float vFog;
      varying float vViewDist;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float fallT = 1.0 - uv.y;
        // Wind-blown curtain billow increases with fall depth and outer veil detachment
        float swayAmp = mix(0.18, 0.72, uLayerRole) * sin(uv.y * 3.14159);
        float wave = sin(uv.y * 8.5 + uTime * (8.0 + uLayerRole * 3.5) + uv.x * 6.5) * swayAmp
                   + cos(uv.y * 16.0 + uTime * 13.5 - uv.x * 11.0) * swayAmp * 0.35;
        // Outer mist veil gently fans wider as droplets disperse near the bottom
        pos.x *= 1.0 + uLayerRole * fallT * 0.14;
        pos.z += wave;

        vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPos = viewMatrix * worldPosition;
        vViewDist = -mvPos.z;
        vFog = smoothstep(32.0, 175.0, vViewDist);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uLayerRole;
      varying vec2 vUv;
      varying float vFog;
      varying float vViewDist;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      const vec3 WF_MOON_DIR = vec3(${SHARED_MOON_DIR.x.toFixed(6)}, ${SHARED_MOON_DIR.y.toFixed(6)}, ${SHARED_MOON_DIR.z.toFixed(6)});

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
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

      float fbmFall(vec2 p) {
        float v = 0.0;
        float a = 0.54;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = p * 2.05 + vec2(5.7, 9.3);
          a *= 0.5;
        }
        return v;
      }

      // Domain-warped foaming waterfall torrent (organic billowing whitewater clusters, zero zebra stripes!)
      float rtPlumeField(vec2 p, float speed) {
        float t = uTime * speed;
        // Two-pass organic domain warp bends falling currents laterally & vertically like real turbulent water
        vec2 q = vec2(
          fbmFall(vec2(p.x * 0.65, p.y * 0.38 + t * 0.55)),
          fbmFall(vec2(p.x * 0.65 + 4.3, p.y * 0.42 + t * 0.72))
        );
        vec2 warped = p + (q - 0.5) * vec2(1.45, 0.95);
        float billowA = fbmFall(vec2(warped.x * 1.15, warped.y * 0.85 + t));
        float billowB = fbmFall(vec2(warped.x * 2.45 + 2.1, warped.y * 1.95 + t * 1.52));
        float frothyMicro = vnoise(vec2(warped.x * 6.2, warped.y * 5.2 + t * 2.35));
        float combined = billowA * 0.48 + billowB * 0.36 + frothyMicro * 0.16;
        return smoothstep(0.26, 0.82, combined);
      }

      void main() {
        float fallT = 1.0 - vUv.y; // 0 at rocky cliff crest -> 1 at deep plunge impact

        // Soft 4-edge feathering with generous top dissolution so curtains NEVER show a hard horizontal top edge!
        float lipJitter = fbmFall(vec2(vUv.x * 5.2 + uLayerRole * 2.7, 1.3)) * 0.11;
        float sideMask = smoothstep(0.0, 0.24, vUv.x) * (1.0 - smoothstep(0.76, 1.0, vUv.x));
        float topFade = smoothstep(0.98, 0.70 - lipJitter, vUv.y);
        float bottomFade = smoothstep(0.0, 0.24, vUv.y);

        // Organic broad asymmetrical torrent channels (3-4 uneven roaring torrents, NEVER regular vertical stripes!)
        float torrentNoise = fbmFall(vec2(vUv.x * 3.2 + uLayerRole * 1.7, vUv.y * 0.95 + uTime * 0.25));
        float rockBreaks = fbmFall(vec2(vUv.x * 6.8 + torrentNoise * 1.6, vUv.y * 1.65));
        float chuteMask = mix(
          smoothstep(0.24, 0.74, torrentNoise * 0.65 + rockBreaks * 0.35),
          0.32 + smoothstep(0.20, 0.78, torrentNoise) * 0.68,
          uLayerRole
        );

        // True gravity acceleration along the 45u / 65u plunge
        float gravCoord = vUv.y * (1.0 + fallT * 1.10);
        float chuteSpeed = mix(2.1, 3.2, torrentNoise) * mix(0.88, 1.16, uLayerRole);

        // Evaluate domain-warped foaming whitewater clusters & 3D moonlight surface normal
        vec2 pBase = vec2(vUv.x * mix(5.2, 6.8, uLayerRole), gravCoord * mix(3.2, 4.2, uLayerRole));
        float pC = rtPlumeField(pBase, chuteSpeed);
        float pX = rtPlumeField(pBase + vec2(0.18, 0.0), chuteSpeed);
        float pY = rtPlumeField(pBase + vec2(0.0, 0.18), chuteSpeed);

        // Fine falling droplet veil & silky mist streaks accelerating downward
        float fineMist = fbmFall(vec2(vUv.x * 16.0 + pC * 1.5, gravCoord * 9.5 + uTime * 7.8));
        float silkySpray = smoothstep(0.45, 0.88, fineMist) * smoothstep(0.12, 0.82, fallT);

        // 3D volumetric moonlight shading on every billowing whitewater cluster
        vec3 baseN = normalize(vWorldNormal);
        vec3 plumeN = normalize(baseN + vec3((pC - pX) * 2.4, (pC - pY) * 1.8, 0.32));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float moonDiff = max(0.0, dot(plumeN, WF_MOON_DIR) * 0.65 + 0.35);
        float moonRim = pow(1.0 - max(0.0, abs(dot(plumeN, V))), 2.6) * 0.40;

        // Soft glossy river curl at the crest lip (blends naturally from dark upper river into falling froth)
        float lipCurl = smoothstep(0.80, 0.92, vUv.y) * smoothstep(0.99, 0.90, vUv.y) * (1.0 - uLayerRole * 0.55);

        // Rock-ledge splash rebounds mid-fall (re-aerates into billowing silver clouds halfway down the sheer cliff)
        float ledgeSplash = exp(-pow((fallT - 0.46) * 6.5, 2.0)) * smoothstep(0.32, 0.80, pC) * (1.0 - uLayerRole * 0.4);

        // Thick billowing moonlit vapour rising from the deep plunge pool at the bottom of the chasm
        float mistNoise = fbmFall(vec2(vUv.x * 3.4 + uTime * 0.14, vUv.y * 2.6 - uTime * 0.65));
        float baseMist = smoothstep(0.42, 0.02, vUv.y) * smoothstep(0.16, 0.76, mistNoise * 1.25);

        // High-contrast photographic nocturnal waterfall palette (deep cool wet slate -> luminous moonlit silver foam)
        float aeration = mix(0.46, 1.22, smoothstep(0.05, 0.65, fallT));
        float plumeDensity = clamp(pC * chuteMask * aeration, 0.0, 1.0);
        float foamBillows = smoothstep(0.38, 0.86, plumeDensity + silkySpray * 0.42 + ledgeSplash * 0.52);

        vec3 shadowWater = vec3(0.012, 0.024, 0.042);
        vec3 midTorrent = vec3(0.16, 0.26, 0.38) * (0.64 + 0.54 * moonDiff);
        vec3 moonlitFoam = vec3(0.58, 0.68, 0.80) * (0.76 + 0.34 * moonDiff) + vec3(0.18, 0.24, 0.34) * moonRim;

        vec3 col = mix(shadowWater, midTorrent, plumeDensity);
        col = mix(col, moonlitFoam, clamp(foamBillows * 0.84 + baseMist * 0.58 + lipCurl * 0.40, 0.0, 1.0));
        col = mix(col, uFogColor, vFog * 0.86);

        float layerOpacity = mix(0.90, 0.46, uLayerRole);
        float rawAlpha = clamp(
          plumeDensity * 0.72 + foamBillows * 0.34 + baseMist * 0.52 + lipCurl * 0.32 + ledgeSplash * 0.28,
          0.0,
          0.94
        );
        // Smooth camera proximity fade ensures waterfall mist veils NEVER clip in front of the descending camera lens!
        float camClear = smoothstep(8.5, 18.0, vViewDist);
        float alpha = sideMask * topFade * bottomFade * rawAlpha * layerOpacity * camClear;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Floating, fluttering 3D crimson/blush/ivory rose petals drifting down the valley wind
 * and tumbling gently over the towering waterfalls.
 */
export function createPetalShaderMaterial(
  loopLength: number,
  fogColor: THREE.Color
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCameraZ: { value: 0 },
      uLoopLength: { value: loopLength },
      uResolution: { value: new THREE.Vector2(1440, 900) },
      uPixelRatio: { value: 1 },
      uMouseNdc: { value: new THREE.Vector2(0, 0) },
      uMouseActive: { value: 0 },
      uFogColor: { value: fogColor.clone() },
    },
    vertexShader: `
      ${GLSL_TERRAIN_FUNCTIONS}

      attribute float aScale;
      attribute float aSeed;
      attribute vec3 aColor;

      uniform float uTime;
      uniform float uCameraZ;
      uniform float uLoopLength;
      uniform vec2 uResolution;
      uniform float uPixelRatio;
      uniform vec2 uMouseNdc;
      uniform float uMouseActive;

      varying vec3 vColor;
      varying float vRot;
      varying float vFlip;
      varying float vAlpha;
      varying float vFog;
      varying float vSnowFactor;
      varying float vAutumnFactor;

      void main() {
        // Sample approximate biome at base position so Station 06 autumn leaves drift delicately and slowly
        float approxRelZ = mod(position.z - (uCameraZ - (uLoopLength - 18.0)), uLoopLength);
        float approxWorldZ = (uCameraZ - (uLoopLength - 18.0)) + approxRelZ;
        float approxU = getLoopU(approxWorldZ);
        float approxAutumn = smoothstep(0.335, 0.365, approxU) * (1.0 - smoothstep(0.425, 0.452, approxU));

        // Gentle forward wind drift along the valley canyon (ultra-delicate, calm breeze in Station 06 Autumn!)
        float windSpeedZ = mix(1.05, 0.22, approxAutumn) * (0.75 + aSeed * 0.65);
        float driftZ = position.z - uTime * windSpeedZ;
        float relZ = mod(driftZ - (uCameraZ - (uLoopLength - 18.0)), uLoopLength);
        float worldZ = (uCameraZ - (uLoopLength - 18.0)) + relZ;
        float centerX = getPathCenterX(worldZ);
        float worldU = getLoopU(worldZ);

        float inAutumn = smoothstep(0.336, 0.362, worldU) * (1.0 - smoothstep(0.410, 0.436, worldU));
        float inGlacier = smoothstep(0.414, 0.438, worldU) * (1.0 - smoothstep(0.480, 0.502, worldU));
        float inAurora = smoothstep(0.486, 0.510, worldU) * (1.0 - smoothstep(0.552, 0.576, worldU));
        float inCosmos = smoothstep(0.622, 0.644, worldU) * (1.0 - smoothstep(0.958, 0.982, worldU));
        float inSakuraSunrise = max(smoothstep(0.956, 0.982, worldU), 1.0 - smoothstep(0.018, 0.058, worldU));

        // Delicate pendulum leaf-glide sway in Station 06 Autumn & serene Sakura Sunrise breeze
        float gentleDrift = max(inAutumn, inSakuraSunrise * 0.82);
        float swayFreq = mix(0.68, 0.26, gentleDrift) * (0.75 + aSeed * 0.55);
        float t = uTime * swayFreq + aSeed * 31.4;
        float spiralX = sin(t) * mix(2.4, 1.45, gentleDrift) + cos(t * 0.52) * mix(1.2, 0.65, gentleDrift);
        float worldX = centerX + position.x + spiralX;
        float baseY = max(getWaterSurfaceY(worldZ), getValleyHeight(worldX, worldZ));

        // Feather-light descending vertical float cycle (slowest and most delicate in Autumn & Sakura Sunrise!)
        float fallRate = mix(0.038, 0.015, gentleDrift) * (0.75 + aSeed * 0.50);
        float fallCycle = fract(aSeed - uTime * fallRate);
        float worldY = baseY + 0.85 + fallCycle * (9.5 + position.y) + sin(t * 1.35) * mix(0.48, 0.24, gentleDrift);

        vec4 mvPos = modelViewMatrix * vec4(worldX, worldY, worldZ, 1.0);
        float viewDist = -mvPos.z;

        vec4 clipPos = projectionMatrix * mvPos;
        float aspect = uResolution.x / max(1.0, uResolution.y);
        vec2 ndc = clipPos.xy / max(0.001, clipPos.w);
        vec2 diff = (ndc - uMouseNdc) * vec2(aspect, 1.0);
        float mouseDist = length(diff);
        float swirlPush = exp(-mouseDist * mouseDist * 7.5) * 0.28 * uMouseActive;
        clipPos.xy += normalize(diff + vec2(0.0001)) * vec2(1.0 / aspect, 1.0) * swirlPush * clipPos.w;

        gl_Position = clipPos;

        float resScale = (uResolution.y / 900.0) * uPixelRatio;
        float sizeBiomeScale = mix(mix(1.0 + inSakuraSunrise * 0.28, 1.54, inAutumn), 0.82, inGlacier);
        gl_PointSize = clamp((aScale * sizeBiomeScale * 182.0 * resScale) / max(2.2, viewDist), 2.5, 52.0 * uPixelRatio);

        float nearFade = smoothstep(2.4, 6.8, viewDist);
        float farFade = 1.0 - smoothstep(82.0, 126.0, viewDist);
        float cycleFade = smoothstep(0.0, 0.14, fallCycle) * (1.0 - smoothstep(0.86, 1.0, fallCycle));
        float inDawn = smoothstep(0.556, 0.580, worldU) * (1.0 - smoothstep(0.620, 0.642, worldU));
        // Clear drifting petals completely in Aurora Fjord, Sunset Lagoon and Cosmic Observatory, then bloom softly in Sakura Sunrise!
        vAlpha = nearFade * farFade * cycleFade * (1.0 - inCosmos) * (1.0 - inAurora * 0.96) * (1.0 - inDawn * 0.96);
        vFog = smoothstep(24.0, 120.0, viewDist);

        // Morph petal color seamlessly by biome: Sakura Sunrise blush pink -> Autumn Momiji crimson/amber -> Glacial snow!
        vec3 sakuraDawnCol = mix(vec3(1.0, 0.78, 0.86), vec3(1.0, 0.92, 0.95), fract(aSeed * 5.7));
        vec3 autumnLeafCol = mix(vec3(0.86, 0.20, 0.12), vec3(0.98, 0.60, 0.16), fract(aSeed * 7.3));
        vec3 snowCol = vec3(0.88, 0.95, 1.0);
        vec3 col = mix(aColor, sakuraDawnCol, inSakuraSunrise * 0.90);
        col = mix(col, autumnLeafCol, inAutumn * 0.95);
        vColor = mix(col, snowCol, inGlacier);
        vSnowFactor = inGlacier;
        vAutumnFactor = inAutumn;
        // Delicate pendulum rocking in Autumn & Sakura Sunrise instead of rapid spinning
        float spinRot = t * 1.25 + aSeed * 6.2831;
        float pendulumLeafRot = sin(t * 1.15 + aSeed * 6.2831) * 0.54 + (aSeed - 0.5) * 1.6;
        vRot = mix(spinRot, pendulumLeafRot, gentleDrift);
        vFlip = mix(
          0.36 + 0.64 * abs(cos(t * 1.75 + aSeed * 12.0)),
          0.62 + 0.38 * abs(cos(t * 0.82 + aSeed * 12.0)),
          gentleDrift
        );
      }
    `,
    fragmentShader: `
      uniform vec3 uFogColor;
      varying vec3 vColor;
      varying float vRot;
      varying float vFlip;
      varying float vAlpha;
      varying float vFog;
      varying float vSnowFactor;
      varying float vAutumnFactor;

      void main() {
        if (vAlpha < 0.02) discard;

        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
        // 3D tumbling foreshortening (round crystalline snowflake in Glacier vs gently tilted leaf/petal)
        rp.y /= mix(max(0.32, vFlip), 1.0, vSnowFactor);

        // 1. Organic cupped rose/sakura petal
        float notch = smoothstep(0.15, 0.72, rp.y) * 0.18 * (1.0 - smoothstep(0.0, 0.42, abs(rp.x))) * (1.0 - vSnowFactor);
        vec2 q = vec2(rp.x * mix(1.18, 1.0, vSnowFactor), rp.y * mix(0.92, 1.0, vSnowFactor) + notch);
        float d = length(q + vec2(0.0, -0.06 * q.x * q.x * (1.0 - vSnowFactor)));
        float petalMask = 1.0 - smoothstep(0.62, 0.84, d);

        // 2. Delicate 5-lobed Japanese Momiji Maple Leaf silhouette in Station 06 Autumn
        if (vAutumnFactor > 0.05) {
          vec2 lp = rp * 1.18;
          float ang = atan(lp.x, lp.y + 0.14);
          float rL = length(lp + vec2(0.0, 0.08));
          float lobe5 = cos(ang * 5.0) * 0.23 * smoothstep(-0.42, 0.65, lp.y);
          float baseIndent = -0.26 * exp(-pow(ang / 0.52, 2.0)) * step(lp.y, -0.04);
          float leafRad = 0.56 + lobe5 + baseIndent;
          float mapleMask = 1.0 - smoothstep(leafRad - 0.09, leafRad + 0.07, rL);
          petalMask = mix(petalMask, mapleMask, vAutumnFactor);
        }

        // 3. Soft round snow crystal in Station 07
        float snowMask = exp(-d * d * 3.8);
        float mask = mix(petalMask, snowMask, vSnowFactor);
        if (mask < 0.02) discard;

        // Velvety leaf/petal gradient + cool silver moonlight rim edge
        float shade = smoothstep(-0.7, 0.75, rp.y);
        float rim = smoothstep(0.45, 0.76, d);
        vec3 col = vColor * mix(mix(0.66, 1.20, shade), 1.05, vSnowFactor) + vec3(0.45, 0.55, 0.75) * rim * 0.24 * (1.0 - vAutumnFactor * 0.5);
        col = mix(col, uFogColor, vFog * 0.82);

        gl_FragColor = vec4(col, mask * vAlpha * 0.92);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Bioluminescent nocturnal fireflies (luciérnagas) weaving organic figure-eight flight paths
 * above the moonlit rose banks and deep canyon plunge lagoon.
 */
export function createFireflyShaderMaterial(
  loopLength: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCameraZ: { value: 0 },
      uLoopLength: { value: loopLength },
      uResolution: { value: new THREE.Vector2(1440, 900) },
      uPixelRatio: { value: 1 },
    },
    vertexShader: `
      ${GLSL_TERRAIN_FUNCTIONS}

      attribute float aScale;
      attribute float aSeed;
      attribute vec3 aColor;

      uniform float uTime;
      uniform float uCameraZ;
      uniform float uLoopLength;
      uniform vec2 uResolution;
      uniform float uPixelRatio;

      varying vec3 vColor;
      varying float vGlow;

      void main() {
        float relZ = mod(position.z - (uCameraZ - (uLoopLength - 18.0)), uLoopLength);
        float worldZ = (uCameraZ - (uLoopLength - 18.0)) + relZ;
        float centerX = getPathCenterX(worldZ);

        // Organic figure-eight firefly dance
        float t = uTime * (0.65 + aSeed * 0.55) + aSeed * 42.0;
        float ox = sin(t) * 2.1;
        float oz = sin(t * 2.0) * 1.4;
        float oy = cos(t * 1.3) * 0.95;

        float worldX = centerX + position.x + ox;
        float baseY = max(getWaterSurfaceY(worldZ), getValleyHeight(worldX, worldZ));
        float worldY = baseY + position.y + oy;

        vec4 mvPos = modelViewMatrix * vec4(worldX, worldY, worldZ + oz, 1.0);
        float viewDist = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;

        // Natural asynchronous bioluminescent blink rhythm
        float pulse = pow(0.5 + 0.5 * sin(uTime * (1.8 + aSeed * 2.4) + aSeed * 55.0), 2.4);
        float nearFade = smoothstep(2.5, 7.5, viewDist);
        float farFade = 1.0 - smoothstep(78.0, 128.0, viewDist);
        vGlow = nearFade * farFade * (0.18 + 0.82 * pulse);
        vColor = aColor;

        float resScale = (uResolution.y / 900.0) * uPixelRatio;
        gl_PointSize = clamp((aScale * (0.75 + 0.55 * pulse) * 180.0 * resScale) / max(2.2, viewDist), 3.0, 46.0 * uPixelRatio);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vGlow;

      void main() {
        if (vGlow < 0.02) discard;
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float core = exp(-r * r * 14.0);
        float halo = exp(-r * r * 3.0) * 0.58;
        vec3 col = mix(vColor, vec3(1.0, 0.99, 0.92), core * 0.85);
        float a = clamp((core * 1.2 + halo) * vGlow, 0.0, 1.0);
        gl_FragColor = vec4(col * 1.35, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Gravity-driven leaping 3D waterfall spray droplets & rising vapour mist particles
 * erupting continuously off both towering waterfall tiers and plunge pools.
 */
export function createSplashShaderMaterial(
  loopLength: number,
  fogColor: THREE.Color
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCameraZ: { value: 0 },
      uLoopLength: { value: loopLength },
      uResolution: { value: new THREE.Vector2(1440, 900) },
      uPixelRatio: { value: 1 },
      uFogColor: { value: fogColor.clone() },
    },
    vertexShader: `
      ${GLSL_TERRAIN_FUNCTIONS}

      attribute float aScale;
      attribute float aSeed;
      attribute vec3 aVel; // x: lateral spread, y: initial upward burst, z: forward leap

      uniform float uTime;
      uniform float uCameraZ;
      uniform float uLoopLength;
      uniform vec2 uResolution;
      uniform float uPixelRatio;

      varying float vAlpha;
      varying float vFog;
      varying float vMist;

      void main() {
        float relZ = mod(position.z - (uCameraZ - (uLoopLength - 18.0)), uLoopLength);
        float worldZ0 = (uCameraZ - (uLoopLength - 18.0)) + relZ;

        // Dual-mode physics: aVel.y < 0 => gravity-accelerating free-fall waterfall spray plunging 40-65u down the cliff!
        // aVel.y >= 0 => upward-erupting churning plunge-pool vapour plumes & mist clouds!
        float isFalling = step(aVel.y, -0.01);
        float speedRate = mix(0.36 + aSeed * 0.28, 0.58 + aSeed * 0.36, isFalling);
        float life = fract(uTime * speedRate + aSeed * 19.7);

        float worldZ = worldZ0 + aVel.z * life;
        float centerX = getPathCenterX(worldZ);
        float worldX = centerX + position.x + aVel.x * life;
        float baseWaterY = getWaterSurfaceY(worldZ0);

        float fallArcY = aVel.y * (life * life) - 3.5 * life;
        float riseArcY = aVel.y * life - 3.4 * life * life;
        float worldY = baseWaterY + position.y + mix(riseArcY, fallArcY, isFalling);

        vec4 mvPos = modelViewMatrix * vec4(worldX, worldY, worldZ, 1.0);
        float viewDist = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;

        float lifeAlpha = smoothstep(0.0, 0.16, life) * (1.0 - smoothstep(0.62, 1.0, life));
        float nearFade = smoothstep(5.5, 14.0, viewDist);
        float farFade = 1.0 - smoothstep(108.0, 165.0, viewDist);
        vAlpha = lifeAlpha * nearFade * farFade;
        vFog = smoothstep(28.0, 158.0, viewDist);
        // Falling spray becomes fine silky vertical filaments; rising plunge vapour becomes broad soft mist clouds
        vMist = mix(0.75 + aSeed * 0.25, 0.18 + aSeed * 0.28, isFalling);

        float resScale = (uResolution.y / 900.0) * uPixelRatio;
        float baseSize = mix(260.0 * (1.0 + life * 1.4), 105.0 * (0.8 + life * 0.7), isFalling);
        float maxPx = mix(92.0, 26.0, isFalling) * uPixelRatio;
        gl_PointSize = clamp((aScale * baseSize * resScale) / max(3.5, viewDist), 2.0, maxPx);
      }
    `,
    fragmentShader: `
      uniform vec3 uFogColor;
      varying float vAlpha;
      varying float vFog;
      varying float vMist;

      void main() {
        if (vAlpha < 0.015) discard;
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        // Elongate falling spray into wispy vertical water filaments; keep plunge mist wide and feathery
        vec2 shaped = vec2(p.x * mix(2.4, 0.95, vMist), p.y);
        float r = length(shaped);
        if (r > 1.0) discard;

        // Ultra-soft feathery falloff so spray & vapour read as real silky waterfall mist, NEVER hard white dots!
        float softFalloff = pow(1.0 - r * r, mix(2.6, 3.2, vMist));
        vec3 col = mix(vec3(0.56, 0.66, 0.78), vec3(0.36, 0.48, 0.62), vMist);
        col = mix(col, uFogColor, vFog * 0.86);

        float a = softFalloff * vAlpha * mix(0.28, 0.18, vMist);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Falling moonlit nocturnal drizzle streaks wrapping continuously inside a 3D volume around the camera,
 * synchronized smoothly with uRainIntensity so rain streaks and expanding river raindrop ripples match.
 */
export function createRainShaderMaterial(
  fogColor: THREE.Color
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() },
      uRainIntensity: { value: 0.45 },
      uResolution: { value: new THREE.Vector2(1440, 900) },
      uPixelRatio: { value: 1 },
      uFogColor: { value: fogColor.clone() },
    },
    vertexShader: `
      attribute float aSpeed;
      attribute float aSeed;

      uniform float uTime;
      uniform vec3 uCameraPos;
      uniform float uRainIntensity;
      uniform vec2 uResolution;
      uniform float uPixelRatio;

      varying float vAlpha;
      varying float vFog;
      varying float vSeed;

      void main() {
        // Local wrapping volume centered slightly ahead of camera (54w x 28h x 68d)
        vec3 boxSize = vec3(54.0, 28.0, 68.0);
        vec3 anchor = uCameraPos + vec3(0.0, 2.0, -26.0);

        // Gravity fall + gentle diagonal moonlit valley breeze
        float fallSpeed = 23.0 + aSpeed * 11.0;
        vec3 rawPos = position;
        rawPos.y -= uTime * fallSpeed;
        rawPos.x -= uTime * (1.6 + aSeed * 0.7);
        rawPos.z += uTime * 0.5;

        vec3 rel = mod(rawPos - anchor, boxSize) - boxSize * 0.5;
        vec3 worldPos = anchor + rel;

        vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
        float viewDist = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;

        float nearFade = smoothstep(3.2, 9.5, viewDist);
        float farFade = 1.0 - smoothstep(36.0, 60.0, viewDist);
        // Smoothly thin active drop count with rain intensity
        float dropGate = smoothstep(aSeed * 0.78, aSeed * 0.78 + 0.22, uRainIntensity);
        vAlpha = nearFade * farFade * dropGate * (0.35 + uRainIntensity * 0.65);
        vFog = smoothstep(14.0, 56.0, viewDist);
        vSeed = aSeed;

        float resScale = (uResolution.y / 900.0) * uPixelRatio;
        float sizePx = ((320.0 + aSpeed * 130.0) * resScale) / max(3.5, viewDist);
        gl_PointSize = clamp(sizePx, 4.0 * uPixelRatio, 38.0 * uPixelRatio);
      }
    `,
    fragmentShader: `
      uniform vec3 uFogColor;
      varying float vAlpha;
      varying float vFog;
      varying float vSeed;

      void main() {
        if (vAlpha < 0.015) discard;
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        // Slight natural wind tilt matching vertex velocity (~4 deg)
        float angle = -0.075;
        float cs = cos(angle);
        float sn = sin(angle);
        vec2 rp = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);

        // Razor-fine translucent silver rain streak with feathery top/bottom taper
        float widthMask = exp(-rp.x * rp.x * 195.0);
        float lenMask = max(0.0, 1.0 - rp.y * rp.y);
        float streak = widthMask * pow(lenMask, 1.35);
        if (streak < 0.02) discard;

        // Bright lower droplet bead + subtle cool silver trail
        float headGlow = exp(-pow((rp.y - 0.42) * 3.8, 2.0)) * 0.35;
        vec3 col = mix(vec3(0.48, 0.64, 0.84), vec3(0.76, 0.86, 0.96), headGlow + vSeed * 0.25);
        col = mix(col, uFogColor, vFog * 0.65);

        float alpha = streak * vAlpha * (0.28 + headGlow * 0.24);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
}

/**
 * Ethereal translucent lunar rainbow (moonbow) shader hovering softly inside
 * the mist at the base of both waterfalls — pearlescent moonlit inner band
 * with delicate spectral violet-cyan-emerald-gold-rose dispersion.
 */
export function createMoonbowShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.42 },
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
        // Semicircular arch in UV space (center at bottom-middle)
        vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
        float r = length(p);
        // Arch band spans radius 0.62..0.96 with smooth feathered Gaussian envelope
        float bandT = (r - 0.62) / 0.34;
        if (bandT <= 0.0 || bandT >= 1.0) discard;

        // Smooth angular fade so both ends dissolve invisibly into the mist (zero sharp corners!)
        float archAngle = atan(max(0.0, p.y), p.x); // 0..PI
        float angleFade = pow(clamp(sin(archAngle), 0.0, 1.0), 1.85);
        float archEnv = pow(sin(bandT * 3.14159265), 2.15);
        float baseFade = smoothstep(0.14, 0.52, p.y);
        float shimmer = 0.86 + 0.14 * sin(uTime * 0.75 + p.x * 3.5);

        // Authentic moonbow: silvery-white inner core + subtle spectral dispersion bands
        vec3 violet = vec3(0.46, 0.36, 0.78);
        vec3 cyan = vec3(0.32, 0.74, 0.88);
        vec3 emerald = vec3(0.42, 0.82, 0.62);
        vec3 gold = vec3(0.88, 0.76, 0.46);
        vec3 rose = vec3(0.82, 0.46, 0.52);

        vec3 spec = mix(violet, cyan, smoothstep(0.08, 0.32, bandT));
        spec = mix(spec, emerald, smoothstep(0.30, 0.54, bandT));
        spec = mix(spec, gold, smoothstep(0.52, 0.74, bandT));
        spec = mix(spec, rose, smoothstep(0.72, 0.92, bandT));

        // Lunar rainbows appear subtly pearlescent-desaturated to the human night-adapted eye
        vec3 pearl = vec3(0.76, 0.85, 0.96);
        vec3 col = mix(pearl, spec, 0.52);

        float alpha = archEnv * angleFade * baseFade * shimmer * uOpacity;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Delicate translucent rising temple incense smoke ribbon shader (1 draw call per censer).
 */
export function createIncenseSmokeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float h = uv.y;
        pos.x += sin(h * 5.2 - uTime * 1.45) * (0.08 + h * 0.36);
        pos.z += cos(h * 4.1 - uTime * 1.15) * (0.06 + h * 0.28);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float x = (vUv.x - 0.5) * 2.0;
        float y = vUv.y;
        float wispCenter = sin(y * 7.0 - uTime * 1.8) * 0.26 * y;
        float width = mix(0.14, 0.72, y);
        float core = exp(-pow((x - wispCenter) / width, 2.0) * 3.8);
        float curl = 0.65 + 0.35 * sin(y * 14.0 - uTime * 2.6 + x * 4.0);
        float fadeIn = smoothstep(0.0, 0.14, y);
        float fadeOut = 1.0 - smoothstep(0.45, 1.0, y);
        float alpha = core * curl * fadeIn * fadeOut * 0.34;
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(0.84, 0.78, 0.72), vec3(0.62, 0.70, 0.80), y);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Expanding concentric water ripple & delicate froth ring triggered each time an oar blade dips into the river.
 */
export function createOarSplashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPhase: { value: 0 },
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
      uniform float uPhase;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0 || uIntensity < 0.01) discard;
        float ring1 = exp(-pow((r - (0.18 + uPhase * 0.68)) * 12.0, 2.0));
        float ring2 = exp(-pow((r - (0.08 + uPhase * 0.44)) * 14.0, 2.0)) * 0.65;
        float splashCore = exp(-r * r * 14.0) * (1.0 - uPhase) * 0.55;
        float edgeFade = 1.0 - smoothstep(0.72, 1.0, r);
        float alpha = (ring1 + ring2 + splashCore) * edgeFade * uIntensity * 0.44;
        if (alpha < 0.01) discard;
        vec3 col = vec3(0.64, 0.76, 0.88);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}



