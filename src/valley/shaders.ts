import * as THREE from 'three';
import { TWO_PI_OVER_LOOP } from './math';

const GLSL_TERRAIN_FUNCTIONS = `
const float TWO_PI_OVER_LOOP = ${TWO_PI_OVER_LOOP.toFixed(10)};

float getPathCenterX(float z) {
  return sin(z * TWO_PI_OVER_LOOP) * 7.8 + cos(z * TWO_PI_OVER_LOOP * 2.0) * 2.9;
}

float getValleyHeight(float x, float z) {
  float centerX = getPathCenterX(z);
  float dx = x - centerX;
  float absDx = abs(dx);
  float valleyBowl = min(22.0, dx * dx * 0.025);
  float slopeWeight = 0.22 + 0.78 * min(1.0, absDx / 13.0);
  float hillWave = (
    sin(x * 0.13 + z * TWO_PI_OVER_LOOP * 2.0) * 1.4 +
    cos(x * 0.085 - z * TWO_PI_OVER_LOOP * 3.0) * 1.1
  ) * slopeWeight;
  float floorWave =
    sin(z * TWO_PI_OVER_LOOP + 0.65) * 1.45 +
    cos(z * TWO_PI_OVER_LOOP * 2.0) * 0.55;
  return floorWave + valleyBowl + hillWave;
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
        float worldX = centerX + position.x;
        float groundY = getValleyHeight(worldX, worldZ);

        // Gentle nocturnal breeze sway
        float breezePhase = uTime * (0.85 + aSeed * 0.45) + worldX * 0.22 + worldZ * 0.14;
        float swayX = sin(breezePhase) * 0.22 * (1.0 - uIsLeaf * 0.35);
        float swayY = cos(breezePhase * 0.8) * 0.09;

        vec3 worldPos = vec3(
          worldX + swayX,
          groundY + position.y + swayY,
          worldZ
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

        // Distance-based blooming: flowers bloom as they approach; leaves grow in further back
        float flowerBloom = mix(0.24, 1.08, smoothstep(112.0, 20.0, viewDist));
        float leafBloom = mix(0.38, 1.08, smoothstep(130.0, 42.0, viewDist));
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
        float farBokeh = smoothstep(54.0, 108.0, viewDist) * 0.55;
        vBokeh = clamp(nearBokeh + farBokeh, 0.0, 1.0);

        // Compute point size in pixels (larger so macro petals & veins shine)
        float resScale = (uResolution.y / 900.0) * uPixelRatio;
        float hoverSizeScale = mix(1.0, 0.36 + aSeed * 0.28, hEase);
        float cursorSizeBoost = 1.0 + vCursorGlow * 0.22;
        float bokehExpand = 1.0 + nearBokeh * 0.24;
        float baseScale = mix(385.0, 445.0, uIsLeaf);
        float sizePx = (aScale * growth * hoverSizeScale * cursorSizeBoost * bokehExpand * baseScale * resScale) / max(2.4, viewDist);
        gl_PointSize = clamp(sizePx, 2.0, 158.0 * uPixelRatio);

        // Smooth near & far fade
        float nearFade = smoothstep(3.6, 8.8, viewDist);
        float farFade = 1.0 - smoothstep(106.0, 136.0, viewDist);
        vAlpha = nearFade * farFade * introEase;

        // Depth fog factor
        vFogFactor = smoothstep(24.0, 122.0, viewDist);

        vColor = aColor;
        vTile = aTile;
        // Organic botanical sway/tilt (keep ferns & three-quarter blossoms naturally upright-ish)
        float maxTilt = mix(0.82, 0.55, uIsLeaf);
        vRotation = (aSeed - 0.5) * 2.0 * maxTilt + sin(uTime * 0.42 + aSeed * 12.0) * 0.11;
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
