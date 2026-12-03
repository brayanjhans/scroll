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
    sin(a) * 14.5 +
    cos(a * 2.0 + 0.6) * 7.8 +
    sin(a * 3.0 - 0.4) * 4.4 +
    cos(a * 5.0 + 1.1) * 2.1;
}

float getLoopU(float z) {
  return fract(-z / VALLEY_LOOP_LENGTH);
}

float getCascadeElevation(float z) {
  float u = getLoopU(z);
  float drop1 = smoothstep(0.158, 0.194, u);
  float drop2 = smoothstep(0.352, 0.399, u);
  float climb = smoothstep(0.690, 0.985, u);
  return 110.0 - 45.0 * drop1 - 65.0 * drop2 + 110.0 * climb;
}

float getWaterSurfaceY(float z) {
  return getCascadeElevation(z) + WATER_LEVEL;
}

float getLakeBasinFactor(float z) {
  float u = getLoopU(z);
  float narrowCreek = smoothstep(0.79, 0.84, u) * (1.0 - smoothstep(0.89, 0.94, u));
  return 1.0 - narrowCreek * 0.42;
}

float getValleyHeight(float x, float z) {
  float centerX = getPathCenterX(z);
  float dx = x - centerX;
  float absDx = abs(dx);
  float u = getLoopU(z);

  float cascadeElev = getCascadeElevation(z);
  float gorgeWallBoost = smoothstep(0.155, 0.195, u) * (1.0 - smoothstep(0.45, 0.56, u));
  float lakeOpenness = smoothstep(0.41, 0.48, u) * (1.0 - smoothstep(0.64, 0.72, u));
  float bowlCoeff = 0.023 + gorgeWallBoost * 0.028 - lakeOpenness * 0.009;
  float maxWallHeight = 28.0 + gorgeWallBoost * 26.0 - lakeOpenness * 6.0;
  float valleyBowl = min(maxWallHeight, dx * dx * bowlCoeff);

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

  float hillWave = (macroHills + microRelief) * slopeWeight + ridgeCrest;

  float wf1 = smoothstep(0.152, 0.164, u) * (1.0 - smoothstep(0.190, 0.204, u));
  float wf2 = smoothstep(0.346, 0.358, u) * (1.0 - smoothstep(0.395, 0.410, u));
  float isWaterfallZone = max(wf1, wf2);
  float isMidGorge = smoothstep(0.195, 0.222, u) * (1.0 - smoothstep(0.332, 0.352, u));
  float isSanctuaryLake = smoothstep(0.400, 0.442, u) * (1.0 - smoothstep(0.64, 0.70, u));
  float troughWidthSq = 40.0 - isWaterfallZone * 6.0 + isMidGorge * 24.0 + isSanctuaryLake * 68.0;

  float lakeFactor = getLakeBasinFactor(z);
  float troughMask = exp(-(dx * dx) / troughWidthSq);
  float lakeCarve = lakeFactor * troughMask * (2.7 + isMidGorge * 0.6 + isSanctuaryLake * 1.4);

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

        // Keep open reflective rivers & the rushing waterfall chute completely unobstructed
        float isFloatingBlossom = step(0.93, aSeed) * (1.0 - uIsLeaf) * (1.0 - smoothstep(0.05, 0.16, slopeDrop));
        float inChute = smoothstep(0.25, 0.75, slopeDrop);
        if (groundY < localWaterY + 0.18 || (inChute > 0.2 && abs(latX) < 11.0)) {
          if (isFloatingBlossom > 0.5 && inChute < 0.1) {
            groundY = localWaterY - 0.16;
          } else {
            float pushSign = latX >= 0.0 ? 1.0 : -1.0;
            latX = pushSign * max(abs(latX) + 5.6 + aSeed * 2.6, inChute * 12.2 + aSeed * 3.0);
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

        // Smooth near & far fade
        float nearFade = smoothstep(3.6, 8.8, viewDist);
        float farFade = 1.0 - smoothstep(120.0, 158.0, viewDist);
        vAlpha = nearFade * farFade * introEase;

        // Depth fog factor
        vFogFactor = smoothstep(26.0, 142.0, viewDist);

        vColor = aColor;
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
  fogColor: THREE.Color
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCameraZ: { value: 0 },
      uTime: { value: 0 },
      uTerrainMap: { value: terrainTexture },
      uFogColor: { value: fogColor.clone() },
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
      uniform vec3 uFogColor;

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

        // Crisp multi-scale micro-relief bump modulation
        float grain = dot(texDetail, vec3(0.3, 0.5, 0.2));
        float pebble = dot(texMicro, vec3(0.35, 0.35, 0.3));
        N = normalize(N + vec3((grain - 0.16) * 0.62 + (pebble - 0.14) * 0.28, 0.0, (texMacro.g - 0.15) * 0.62));

        float heightAboveWater = vHeightAboveWater;
        float slope = 1.0 - clamp(N.y, 0.0, 1.0);

        // Smooth 6-biome weights along the 720-unit valley loop
        float gorgeBiome = smoothstep(0.175, 0.215, vLoopU) * (1.0 - smoothstep(0.34, 0.38, vLoopU));
        float sanctuaryBiome = smoothstep(0.38, 0.43, vLoopU) * (1.0 - smoothstep(0.65, 0.71, vLoopU));
        float highlandBiome = smoothstep(0.68, 0.74, vLoopU) * (1.0 - smoothstep(0.95, 1.0, vLoopU));

        // Biome-tailored ground textures:
        // Zone 1: Velvety emerald moss & woodland loam
        vec3 mossyMeadow = vec3(0.028, 0.072, 0.046) + surfaceTex * vec3(0.62, 1.12, 0.68);
        // Zone 3: Damp blue-slate canyon shale & lichen ledges
        vec3 gorgeShale = vec3(0.028, 0.044, 0.068) + surfaceTex * vec3(0.54, 0.72, 1.05);
        // Zone 5: Silver-pebbled twilight sanctuary moss with faint bioluminescent teal shore glow
        vec3 sanctuaryBank = vec3(0.024, 0.062, 0.072) + surfaceTex * vec3(0.58, 0.96, 1.02);
        // Zone 6: Warm russet-amber redwood pine-needle forest carpet
        vec3 highlandNeedle = vec3(0.088, 0.058, 0.038) + surfaceTex * vec3(1.32, 0.88, 0.52);

        vec3 biomeFloor = mossyMeadow;
        biomeFloor = mix(biomeFloor, gorgeShale, gorgeBiome * 0.85);
        biomeFloor = mix(biomeFloor, sanctuaryBank, sanctuaryBiome * 0.88);
        biomeFloor = mix(biomeFloor, highlandNeedle, highlandBiome * 0.88);

        // Wet shore pebbles & river stone
        vec3 wetShore = mix(
          vec3(0.024, 0.048, 0.064),
          vec3(0.030, 0.066, 0.078),
          sanctuaryBiome
        ) * (0.68 + surfaceTex.r * 2.2);

        // Stratified horizontal basalt cliff ledges & wet vertical fissures visible across canyons & waterfalls
        float strataBand = 0.5 + 0.5 * sin(vWorldPos.y * 0.72 + sin(vWorldPos.x * 0.28 + vWorldPos.z * 0.16) * 2.2);
        float verticalFissure = 0.5 + 0.5 * sin(vWorldPos.x * 1.45 + vWorldPos.z * 0.95);
        float sheerCliff = smoothstep(0.44, 0.84, slope);
        vec3 basaltCrag = vec3(0.048, 0.062, 0.092) * (0.58 + surfaceTex.b * 1.9);
        vec3 wetStratifiedCliff = mix(vec3(0.014, 0.022, 0.036), vec3(0.082, 0.106, 0.146), strataBand * 0.68 + verticalFissure * 0.22);
        basaltCrag = mix(basaltCrag, wetStratifiedCliff, sheerCliff * 0.84);

        float rockWeight = smoothstep(0.14, 0.44, slope) + smoothstep(4.5, 13.0, heightAboveWater) * 0.52;
        vec3 albedo = mix(biomeFloor, basaltCrag, clamp(rockWeight, 0.0, 1.0));

        float wetMask = 1.0 - smoothstep(-0.08, 0.95, heightAboveWater);
        albedo = mix(albedo, wetShore, wetMask);

        // Cool silver-indigo moonlight directional key aligned with real moon + wet stratified basalt ledge glints
        vec3 moonDir = normalize(vec3(${SHARED_MOON_DIR.x.toFixed(6)}, ${(SHARED_MOON_DIR.y + 0.18).toFixed(6)}, ${SHARED_MOON_DIR.z.toFixed(6)}));
        float NdotL = max(0.0, dot(N, moonDir));
        float wrapDiff = max(0.0, (dot(N, moonDir) + 0.38) / 1.38);

        vec3 H = normalize(moonDir + V);
        float specPow = mix(18.0, 64.0, max(wetMask, sheerCliff));
        float spec = pow(max(0.0, dot(N, H)), specPow) * (0.06 + wetMask * 0.20 + sheerCliff * (0.28 + strataBand * 0.24));

        float rim = pow(1.0 - max(0.0, dot(N, V)), 3.0) * smoothstep(1.2, 12.0, heightAboveWater);

        vec3 lit = albedo * (vec3(0.24, 0.31, 0.44) + vec3(0.58, 0.72, 0.96) * wrapDiff);
        // Subtle bioluminescent sanctuary shore bounce & warm highland bounce
        float shoreBand = (1.0 - wetMask) * (1.0 - smoothstep(2.5, 11.0, heightAboveWater));
        vec3 biomeBounce = mix(
          vec3(0.038, 0.030, 0.044),
          vec3(0.018, 0.062, 0.068),
          sanctuaryBiome
        );
        biomeBounce = mix(biomeBounce, vec3(0.056, 0.038, 0.022), highlandBiome);
        lit += biomeBounce * shoreBand * (0.5 + 0.5 * NdotL);
        lit += vec3(0.38, 0.50, 0.70) * spec;
        lit += vec3(0.12, 0.18, 0.30) * rim * 0.52;

        vec3 horizonFog = mix(uFogColor, vec3(0.010, 0.017, 0.030), smoothstep(0.45, 1.0, vFog));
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
  fogColor: THREE.Color
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCameraZ: { value: 0 },
      uTime: { value: 0 },
      uFogColor: { value: fogColor.clone() },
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

        // Dual smooth ballistic waterfall crest acceleration lips (Tier 1: u~0.158, Tier 2: u~0.352)
        float lip1 = smoothstep(0.144, 0.159, u) * (1.0 - smoothstep(0.164, 0.174, u));
        float lip2 = smoothstep(0.338, 0.353, u) * (1.0 - smoothstep(0.359, 0.371, u));
        vLipFoam = max(lip1, lip2);

        // Dual churning whitewater plunge impact basins (Tier 1: u~0.194, Tier 2: u~0.399)
        float plunge1 = smoothstep(0.188, 0.197, u) * (1.0 - smoothstep(0.208, 0.232, u));
        float plunge2 = smoothstep(0.393, 0.404, u) * (1.0 - smoothstep(0.418, 0.450, u));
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
      uniform vec3 uFogColor;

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

      void main() {
        if (vDepth < -0.02) discard;
        float shoreAlpha = smoothstep(0.0, 0.22, vDepth);
        if (shoreAlpha < 0.01) discard;

        // Distance-aware normal damping so far river segments stay smooth and noise-free
        float detailFade = 1.0 - smoothstep(18.0, 66.0, vViewDist);
        float normalFade = mix(1.0, 0.22, smoothstep(20.0, 82.0, vViewDist));

        // --- NATURAL FLOWING RIVER CURRENT (ORGANIC MOVING RIPPLES + GENTLE STREAM WAKE, ZERO STREAKINESS) ---
        float streamSpeed = mix(1.25, 4.6, vCascade) * vChannelVel;
        float flowZ = vWorldPos.z + uTime * streamSpeed;

        // Balanced natural liquid ripples drifting downstream + gentle cross-current wavelets
        vec2 rippleUvA = vec2(vWorldPos.x * 0.58 + uTime * 0.10, flowZ * 0.46);
        vec2 rippleUvB = vec2(vWorldPos.x * 1.24 - uTime * 0.16, flowZ * 1.05 + uTime * 0.25);
        float hC = fbmWater(rippleUvA) * 0.64 + fbmWater(rippleUvB) * 0.36 * detailFade;
        float hX = fbmWater(rippleUvA + vec2(0.14, 0.0)) * 0.64 + fbmWater(rippleUvB + vec2(0.12, 0.0)) * 0.36 * detailFade;
        float hZ = fbmWater(rippleUvA + vec2(0.0, 0.14)) * 0.64 + fbmWater(rippleUvB + vec2(0.0, 0.12)) * 0.36 * detailFade;

        // Subtle organic current flow variation (gentle dark/cool liquid drift along channel)
        float currentRibbon = fbmWater(vec2(vLateralX * 0.85 + hC * 0.5, flowZ * 0.24));
        float currentStreak = smoothstep(0.54, 0.84, currentRibbon) * (1.0 - vCascade) * smoothstep(0.18, 0.9, vDepth);

        // Concentric turbulent ripples radiating outward from the waterfall plunge impact basins
        float plungeRipple = sin(length(vec2(vLateralX * 0.75, fract(vLoopU * 8.0) * 4.5)) * 5.2 - uTime * 6.5) * vPlungeFoam * 0.14;

        float slopeAmp = 0.52 * normalFade;
        vec3 rippleOffset = vec3(
          (hC - hX) * slopeAmp + plungeRipple,
          0.0,
          (hC - hZ) * slopeAmp + plungeRipple
        );
        vec3 N = normalize(vGeomNormal + rippleOffset);

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);

        // Physically realistic Schlick Fresnel for dark nocturnal water (F0 = 0.02, restrained grazing brightness)
        float NdotV = max(0.0, dot(N, V));
        float fresnel = clamp(0.02 + 0.54 * pow(1.0 - NdotV, 4.8), 0.02, 0.56);

        // Dark, natural midnight river water body (NO neon blue/cyan glow)
        float opticalDepth = clamp(vDepth, 0.0, 4.0);
        vec3 absorb = exp(-opticalDepth * vec3(1.45, 0.82, 0.62));
        vec3 riverbedStone = vec3(0.012, 0.024, 0.032);
        vec3 deepWater = vec3(0.003, 0.008, 0.017);
        vec3 waterBody = mix(deepWater, riverbedStone, clamp(absorb.g * 0.55, 0.0, 1.0));

        // Subtle dark current-line depth variation so the flowing stream is visibly alive without shining
        waterBody += vec3(0.012, 0.022, 0.034) * currentStreak * 0.55;

        // Dark nocturnal sky reflection & soft shadowed canyon bank reflection
        vec3 skyRefl = mix(vec3(0.008, 0.016, 0.032), vec3(0.030, 0.050, 0.088), clamp(R.y * 1.4, 0.0, 1.0));
        float bankMask = 1.0 - smoothstep(0.08, 1.5, vDepth);
        vec3 bankShadowRefl = vec3(0.024, 0.014, 0.024) * bankMask;

        // Authentic narrow silver-white "Moon Track" specular glints strictly aligned to the real moon direction
        float rDotM = max(0.0, dot(R, MOON_DIR));
        float moonTrack = pow(rDotM, 95.0) * 0.25;
        float moonGlint = pow(rDotM, 380.0) * 0.62 * (0.45 + 0.55 * detailFade);
        vec3 moonCol = vec3(0.56, 0.66, 0.82) * moonTrack + vec3(0.90, 0.93, 0.98) * moonGlint;

        // Whisper-delicate, natural shoreline foam wisps & current eddies
        float shoreEdge = smoothstep(0.02, 0.10, vDepth) * (1.0 - smoothstep(0.10, 0.34, vDepth));
        float shoreFroth = smoothstep(0.46, 0.82, hC) * shoreEdge;
        vec3 shoreFoamCol = vec3(0.22, 0.30, 0.40) * shoreFroth * 0.38;

        vec3 calmCol = mix(waterBody, skyRefl + bankShadowRefl, fresnel) + moonCol + shoreFoamCol;

        // --- ORDERED, COHERENT BALLISTIC WATERFALL TORRENT & SILKY PLUNGE POOL BOIL ---
        // Use worldY along the steep waterfall face so falling water streams flow smoothly downward with ZERO UV stretching!
        float fallFlowCoord = vWorldPos.y * 0.24 + uTime * 3.8;
        float cascadeStreamA = fbmWater(vec2(vLateralX * 0.78, fallFlowCoord));
        float cascadeStreamB = fbmWater(vec2(vLateralX * 1.75 + cascadeStreamA * 0.65, fallFlowCoord * 1.55 + uTime * 1.5));
        float cascadeFoam = smoothstep(0.30, 0.80, cascadeStreamA * 0.56 + cascadeStreamB * 0.46) * vCascade;

        // Silky elongated downstream aerated current trails & fine mist foam in the plunge pool (zero blotchy spots)
        float poolTrail = fbmWater(vec2(vLateralX * 1.35, vWorldPos.z * 0.38 + uTime * 2.8));
        float poolMicro = fbmWater(vec2(vLateralX * 2.6 + poolTrail * 0.9, vWorldPos.z * 0.95 + uTime * 4.4));
        float plungeVeins = smoothstep(0.42, 0.84, poolTrail * 0.62 + poolMicro * 0.42);
        float lipAccelStreaks = smoothstep(0.38, 0.80, fbmWater(vec2(vLateralX * 2.0, vWorldPos.z * 0.38 + uTime * 4.2)));

        float foamBurst = clamp(
          cascadeFoam * 0.88 +
          vPlungeFoam * plungeVeins * 0.78 +
          vLipFoam * lipAccelStreaks * 0.58,
          0.0,
          1.0
        );

        // Deep aerated glacier-slate waterfall body transitioning seamlessly from dark river into silky moonlit silver whitewater
        vec3 cascadeBody = mix(vec3(0.026, 0.048, 0.076), vec3(0.11, 0.18, 0.27), cascadeStreamA);
        vec3 col = mix(calmCol, cascadeBody, vCascade * 0.76);
        col = mix(col, vec3(0.48, 0.58, 0.70), foamBurst * 0.64);
        col = mix(col, uFogColor, vFog);

        // Smooth lateral edge & far-horizon alpha fade guarantees zero geometric clip edges across wide Sanctuary Lake
        float latEdgeFade = 1.0 - smoothstep(20.5, 26.5, abs(vLateralX));
        float farAlphaFade = 1.0 - smoothstep(104.0, 128.0, vViewDist);
        float depthOpacity = mix(0.74, 0.97, smoothstep(0.04, 1.15, vDepth));
        float alpha = clamp(shoreAlpha * latEdgeFade * farAlphaFade * max(depthOpacity, max(vCascade * 0.92, foamBurst * 0.95)), 0.0, 0.99);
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

      void main() {
        // Clip distant boulders before the terrain horizon roll-off so none ever float against the starry sky
        if (vViewDist > 96.0 || vViewDist < 1.5) discard;
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 tex = texture2D(uTerrainMap, vWorldPos.xz * 0.38 + vWorldPos.y * 0.28).rgb;

        // Micro-bump roughness on wet basalt stone so rocks look organic, never faceted
        N = normalize(N + vec3((tex.r - 0.16) * 0.48, (tex.g - 0.16) * 0.35, (tex.b - 0.16) * 0.48));

        // Wet dark basalt stone with lush nocturnal moss cap on upward-facing surfaces
        float mossCap = smoothstep(0.34, 0.78, N.y);
        vec3 stoneCol = vec3(0.042, 0.056, 0.080) * (0.65 + tex.b * 2.1);
        vec3 mossCol = vec3(0.042, 0.108, 0.068) * (0.72 + tex.g * 1.9);
        vec3 albedo = mix(stoneCol, mossCol, mossCap * 0.85);

        float wetShore = 1.0 - smoothstep(-0.2, 1.1, vHeightAboveWater);
        albedo *= mix(1.0, 0.72, wetShore);

        vec3 moonDir = normalize(vec3(${SHARED_MOON_DIR.x.toFixed(6)}, ${(SHARED_MOON_DIR.y + 0.18).toFixed(6)}, ${SHARED_MOON_DIR.z.toFixed(6)}));
        float diff = max(0.0, (dot(N, moonDir) + 0.34) / 1.34);
        vec3 H = normalize(moonDir + V);
        float spec = pow(max(0.0, dot(N, H)), mix(28.0, 68.0, wetShore)) * (0.08 + wetShore * 0.28);
        float rim = pow(1.0 - max(0.0, dot(N, V)), 3.2) * 0.20;

        vec3 col = albedo * (vec3(0.24, 0.31, 0.44) + vec3(0.58, 0.72, 0.94) * diff);
        col += vec3(0.44, 0.58, 0.78) * (spec + rim);
        vec3 horizonFog = mix(uFogColor, vec3(0.010, 0.017, 0.030), smoothstep(0.45, 1.0, vFog));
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
        vFog = smoothstep(32.0, 175.0, -mvPos.z);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uLayerRole;
      varying vec2 vUv;
      varying float vFog;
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
        float alpha = sideMask * topFade * bottomFade * rawAlpha * layerOpacity;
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

      void main() {
        // Gentle forward wind drift along the valley canyon
        float driftZ = position.z - uTime * (1.2 + aSeed * 1.4);
        float relZ = mod(driftZ - (uCameraZ - (uLoopLength - 18.0)), uLoopLength);
        float worldZ = (uCameraZ - (uLoopLength - 18.0)) + relZ;
        float centerX = getPathCenterX(worldZ);

        float t = uTime * (0.75 + aSeed * 0.65) + aSeed * 31.4;
        float spiralX = sin(t) * 2.8 + cos(t * 0.55) * 1.4;
        float worldX = centerX + position.x + spiralX;
        float baseY = max(getWaterSurfaceY(worldZ), getValleyHeight(worldX, worldZ));

        // Gently descending & looping vertical float cycle so petals cascade softly through the air
        float fallCycle = fract(aSeed - uTime * (0.045 + aSeed * 0.035));
        float worldY = baseY + 1.0 + fallCycle * (9.5 + position.y) + sin(t * 1.6) * 0.55;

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
        gl_PointSize = clamp((aScale * 175.0 * resScale) / max(2.2, viewDist), 3.0, 42.0 * uPixelRatio);

        float nearFade = smoothstep(2.4, 6.8, viewDist);
        float farFade = 1.0 - smoothstep(82.0, 126.0, viewDist);
        float cycleFade = smoothstep(0.0, 0.12, fallCycle) * (1.0 - smoothstep(0.88, 1.0, fallCycle));
        vAlpha = nearFade * farFade * cycleFade;
        vFog = smoothstep(24.0, 120.0, viewDist);
        vColor = aColor;
        vRot = t * 1.35 + aSeed * 6.2831;
        vFlip = 0.36 + 0.64 * abs(cos(t * 1.85 + aSeed * 12.0));
      }
    `,
    fragmentShader: `
      uniform vec3 uFogColor;
      varying vec3 vColor;
      varying float vRot;
      varying float vFlip;
      varying float vAlpha;
      varying float vFog;

      void main() {
        if (vAlpha < 0.02) discard;

        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
        // 3D tumbling foreshortening
        rp.y /= max(0.32, vFlip);

        // Organic cupped rose petal silhouette (slightly heart-notched at top, tapered at base)
        float notch = smoothstep(0.15, 0.72, rp.y) * 0.18 * (1.0 - smoothstep(0.0, 0.42, abs(rp.x)));
        vec2 q = vec2(rp.x * 1.18, rp.y * 0.92 + notch);
        float d = length(q + vec2(0.0, -0.06 * q.x * q.x));
        float mask = 1.0 - smoothstep(0.62, 0.84, d);
        if (mask < 0.02) discard;

        // Velvety petal gradient + cool silver moonlight rim edge
        float shade = smoothstep(-0.7, 0.75, rp.y);
        float rim = smoothstep(0.45, 0.76, d);
        vec3 col = vColor * mix(0.62, 1.18, shade) + vec3(0.45, 0.55, 0.75) * rim * 0.24;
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


