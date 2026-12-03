import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import {
  VALLEY_LOOP_LENGTH,
  TWO_PI_OVER_LOOP,
  VirtualScroller,
  createRng,
  damp,
  getPathCenterX,
  getValleyHeight,
  sampleCameraPath,
} from './math';
import { createValleyTextures, ValleyTextures } from './textures';
import {
  ValleyCompositeShader,
  createDustShaderMaterial,
  createFloraShaderMaterial,
} from './shaders';
import { ValleyAudioStore } from './AudioEngine';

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

function createSkyBackdrop(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(220, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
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
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 zenith = vec3(0.009, 0.013, 0.028);
        vec3 midNight = vec3(0.018, 0.028, 0.056);
        vec3 horizon = vec3(0.036, 0.056, 0.098);

        vec3 col = mix(horizon, midNight, smoothstep(0.47, 0.70, h));
        col = mix(col, zenith, smoothstep(0.68, 0.94, h));

        // Soft moonlit atmospheric glow slightly off-center in the distance
        vec3 moonDir = normalize(vec3(0.16, 0.22, -0.96));
        float moonGlow = pow(max(0.0, dot(dir, moonDir)), 9.0);
        col += vec3(0.08, 0.12, 0.21) * moonGlow;

        // Crisp circular pinpoint night stars (no grid-cell artifacts)
        if (dir.y > 0.06) {
          vec2 uv = vec2(atan(dir.x, dir.z) * 44.0, asin(clamp(dir.y, -1.0, 1.0)) * 56.0);
          vec2 cell = floor(uv);
          vec2 f = fract(uv) - 0.5;
          float rnd = hash(cell);
          if (rnd > 0.965) {
            vec2 offset = vec2(hash(cell + 17.3) - 0.5, hash(cell + 41.9) - 0.5) * 0.55;
            float d = length(f - offset);
            float star = smoothstep(0.11, 0.0, d);
            float twinkle = 0.6 + 0.4 * sin(uTime * (1.4 + rnd * 2.0) + rnd * 90.0);
            col += vec3(0.86, 0.91, 1.0) * star * smoothstep(0.06, 0.26, dir.y) * twinkle * 0.65;
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

function createTerrainRibbon(fogColor: THREE.Color): THREE.Mesh {
  const width = 84;
  const length = VALLEY_LOOP_LENGTH;
  const geo = new THREE.PlaneGeometry(width, length, 58, 96);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uCameraZ: { value: 0 },
      uFogColor: { value: fogColor.clone() },
    },
    vertexShader: `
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

      uniform float uCameraZ;
      varying float vFog;
      varying float vElev;
      varying float vLateral;

      void main() {
        float worldZ = uCameraZ - 58.0 + position.z;
        float centerX = getPathCenterX(worldZ);
        float worldX = centerX + position.x;
        float worldY = getValleyHeight(worldX, worldZ) - 0.18;

        vec4 mvPos = modelViewMatrix * vec4(worldX, worldY, worldZ, 1.0);
        float viewDist = -mvPos.z;
        vFog = smoothstep(18.0, 118.0, viewDist);
        vElev = clamp((worldY + 2.0) / 14.0, 0.0, 1.0);
        vLateral = abs(position.x) / 42.0;

        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uFogColor;
      varying float vFog;
      varying float vElev;
      varying float vLateral;

      void main() {
        vec3 floorCol = vec3(0.012, 0.026, 0.025);
        vec3 ridgeCol = vec3(0.024, 0.044, 0.068);
        vec3 col = mix(floorCol, ridgeCol, vElev * 0.65 + vLateral * 0.35);
        float edgeMist = smoothstep(0.62, 1.0, vLateral);
        col = mix(col, uFogColor, clamp(vFog + edgeMist * 0.65, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -5;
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
  const tileCount = isLeaf ? 4 : 8;
  const tmpColor = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const z = rng() * VALLEY_LOOP_LENGTH;

    // Rich meadow carpet across valley floor and gently rising hillsides
    const u = rng();
    const side = rng() < 0.5 ? -1 : 1;
    let lateralX: number;
    if (u < 0.24) {
      // Floor blooms & fern bed
      lateralX = (rng() * 2 - 1) * 5.2;
    } else if (u < 0.78) {
      // Primary sloping meadow banks
      const dist = 2.0 + Math.pow(rng(), 1.1) * (isLeaf ? 19.0 : 18.0);
      lateralX = side * dist;
    } else {
      // Distant upper valley ridges for continuous horizon glow
      const dist = 16.0 + rng() * 14.5;
      lateralX = side * dist;
    }

    const liftY = isLeaf
      ? 0.14 + rng() * 0.7
      : 0.36 + rng() * 1.05 + (Math.abs(lateralX) > 10 ? rng() * 0.35 : 0);

    positions[i * 3] = lateralX;
    positions[i * 3 + 1] = liftY;
    positions[i * 3 + 2] = z;

    // Natural size variation (slightly more delicate in center foreground)
    const centerAtten = Math.abs(lateralX) < 3.5 ? 0.86 : 1.0;
    scales[i] = isLeaf
      ? (0.95 + Math.pow(rng(), 1.25) * 1.4) * centerAtten
      : (0.56 + Math.pow(rng(), 1.5) * 1.32) * centerAtten;

    // Organic color clusters along Z and lateral zones
    const clusterWave =
      Math.sin(z * 0.08 + lateralX * 0.12) * 0.5 +
      Math.cos(z * 0.17 - lateralX * 0.09) * 0.5;
    const paletteBias = Math.abs(clusterWave + rng() * 0.65);
    const paletteIdx =
      Math.floor(paletteBias * palette.length) % palette.length;
    tmpColor.copy(palette[paletteIdx]);
    tmpColor.offsetHSL(
      (rng() - 0.5) * 0.035,
      (rng() - 0.5) * 0.06,
      (rng() - 0.5) * 0.08
    );
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;

    tiles[i] = Math.floor(rng() * tileCount);
    seeds[i] = rng();

    // Omnidirectional outward 3D dispersion so hover fills the whole night sky & foreground
    const angle = rng() * Math.PI * 2;
    const radial = 0.45 + rng() * 0.9;
    disperses[i * 3] = Math.cos(angle) * radial + Math.sign(lateralX || 1) * 0.35;
    disperses[i * 3 + 1] = (rng() * 2 - 0.72) * 0.75; // spans both downward/mid and gently upward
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
    positions[i * 3 + 2] = rng() * VALLEY_LOOP_LENGTH;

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

interface LightRayEntry {
  sprite: THREE.Sprite;
  baseZ: number;
  lateralX: number;
  heightOffset: number;
  baseOpacity: number;
  phase: number;
}

export interface ValleyCallbacks {
  onLoaded?: () => void;
  onIntroDone?: () => void;
  onProgress?: (progress: number) => void;
  vignetteEl?: HTMLElement | null;
  skipIntro?: boolean;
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
  private readonly terrainMesh: THREE.Mesh;
  private readonly leafMaterial: THREE.ShaderMaterial;
  private readonly flowerMaterial: THREE.ShaderMaterial;
  private readonly dustMaterial: THREE.ShaderMaterial;
  private readonly lightRays: LightRayEntry[] = [];

  private readonly mouseTarget = new THREE.Vector2(0, 0);
  private readonly mouseSmooth = new THREE.Vector2(0, 0);
  private mouseActiveTarget = 0;
  private mouseActiveSmooth = 0;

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
    this.scene.fog = new THREE.FogExp2(fogColor.getHex(), 0.011);

    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.25, 320);
    this.listener = new THREE.AudioListener();
    this.camera.add(this.listener);
    this.audioStore.attachListener(this.listener);
    this.audioStore.initAudio();

    this.textures = createValleyTextures();

    // 1. Night sky & subtle starfield
    this.skyMesh = createSkyBackdrop();
    this.scene.add(this.skyMesh);

    // 2. Rolling dark valley terrain ribbon
    this.terrainMesh = createTerrainRibbon(fogColor);
    this.scene.add(this.terrainMesh);

    // 3. Leaves & ferns (5,000 point-sprites)
    const leafGeo = buildFloraGeometry(5000, true, 1087);
    this.leafMaterial = createFloraShaderMaterial({
      atlas: this.textures.leafAtlas,
      gridCols: 2,
      gridRows: 2,
      isLeaf: true,
      loopLength: VALLEY_LOOP_LENGTH,
      fogColor,
    });
    this.leafMaterial.uniforms.uResolution.value.set(width, height);
    this.leafMaterial.uniforms.uPixelRatio.value = pixelRatio;
    const leafPoints = new THREE.Points(leafGeo, this.leafMaterial);
    leafPoints.frustumCulled = false;
    leafPoints.renderOrder = 1;
    this.scene.add(leafPoints);

    // 4. Glowing flowers (6,800 point-sprites)
    const flowerGeo = buildFloraGeometry(6800, false, 4099);
    this.flowerMaterial = createFloraShaderMaterial({
      atlas: this.textures.flowerAtlas,
      gridCols: 4,
      gridRows: 2,
      isLeaf: false,
      loopLength: VALLEY_LOOP_LENGTH,
      fogColor,
    });
    this.flowerMaterial.uniforms.uResolution.value.set(width, height);
    this.flowerMaterial.uniforms.uPixelRatio.value = pixelRatio;
    const flowerPoints = new THREE.Points(flowerGeo, this.flowerMaterial);
    flowerPoints.frustumCulled = false;
    flowerPoints.renderOrder = 2;
    this.scene.add(flowerPoints);

    // 5. Nocturnal dust / pollen particles (650 glowing motes)
    const dustGeo = buildDustGeometry(650, 7717);
    this.dustMaterial = createDustShaderMaterial(
      this.textures.dustTexture,
      VALLEY_LOOP_LENGTH,
      fogColor
    );
    this.dustMaterial.uniforms.uResolution.value.set(width, height);
    this.dustMaterial.uniforms.uPixelRatio.value = pixelRatio;
    const dustPoints = new THREE.Points(dustGeo, this.dustMaterial);
    dustPoints.frustumCulled = false;
    dustPoints.renderOrder = 3;
    this.scene.add(dustPoints);

    // 6. Volumetric moonlight ray sprites (14 soft diagonal shafts)
    const rayRng = createRng(9923);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.lightRayTexture,
        color: i % 2 === 0 ? 0xa9c4ff : 0xbad9e8,
        transparent: true,
        opacity: 0.14 + rayRng() * 0.11,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(mat);
      const sx = 12 + rayRng() * 14;
      const sy = 28 + rayRng() * 20;
      sprite.scale.set(sx, sy, 1);
      sprite.material.rotation = -0.22 + (rayRng() - 0.5) * 0.25;
      sprite.renderOrder = 4;
      this.scene.add(sprite);

      this.lightRays.push({
        sprite,
        baseZ: (i / 14) * VALLEY_LOOP_LENGTH,
        lateralX: (rayRng() * 2 - 1) * 16,
        heightOffset: 9 + rayRng() * 6,
        baseOpacity: mat.opacity,
        phase: rayRng() * Math.PI * 2,
      });
    }

    // 7. Post-processing composer (GPU path: Bloom + Split-RGB Noise + Dynamic Vignette)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.floor(width / 2), Math.floor(height / 2)),
        0.72,
        0.52,
        0.34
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

    this.leafMaterial.uniforms.uResolution.value.set(width, height);
    this.leafMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.flowerMaterial.uniforms.uResolution.value.set(width, height);
    this.flowerMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.dustMaterial.uniforms.uResolution.value.set(width, height);
    this.dustMaterial.uniforms.uPixelRatio.value = pixelRatio;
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

    // Sample camera spline path + intro elevation descend + subtle mouse tilt
    const sample = sampleCameraPath(state.progress);
    const introLift = (1 - state.introProgress) * (1 - state.introProgress) * 4.5;

    this._camPos.set(
      sample.x + this.mouseSmooth.x * 0.55 * this.mouseActiveSmooth,
      sample.y + introLift + this.mouseSmooth.y * 0.32 * this.mouseActiveSmooth,
      sample.z
    );

    this._lookTarget.set(
      sample.lookX + this.mouseSmooth.x * 2.4 * this.mouseActiveSmooth,
      sample.lookY + this.mouseSmooth.y * 1.45 * this.mouseActiveSmooth,
      sample.lookZ
    );

    this.camera.position.copy(this._camPos);
    this.camera.lookAt(this._lookTarget);
    this.camera.rotation.z +=
      sample.bank - this.mouseSmooth.x * 0.032 * this.mouseActiveSmooth;

    // Subtle speed-reactive FOV breathing
    const targetFov = 56 + state.speedNormalized * 5.2 - state.hoverFactor * 2.2;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = damp(this.camera.fov, targetFov, 5.0, dt);
      this.camera.updateProjectionMatrix();
    }

    // Keep sky dome centered on camera
    this.skyMesh.position.copy(this.camera.position);
    (this.skyMesh.material as THREE.ShaderMaterial).uniforms.uTime.value =
      this.elapsed;

    // Sync terrain ribbon & flora uniforms
    (this.terrainMesh.material as THREE.ShaderMaterial).uniforms.uCameraZ.value =
      this.camera.position.z;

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

    // Wrap moonlight ray sprites smoothly ahead of camera
    const minZ = this.camera.position.z - (VALLEY_LOOP_LENGTH - 22);
    for (let i = 0; i < this.lightRays.length; i++) {
      const ray = this.lightRays[i];
      const wrappedOffset =
        (((ray.baseZ - minZ) % VALLEY_LOOP_LENGTH) + VALLEY_LOOP_LENGTH) %
        VALLEY_LOOP_LENGTH;
      const worldZ = minZ + wrappedOffset;
      const worldX = getPathCenterX(worldZ) + ray.lateralX;
      const groundY = getValleyHeight(worldX, worldZ);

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

    // Post-processing uniforms
    if (this.compositePass) {
      this.compositePass.uniforms.uTime.value = this.elapsed;
      this.compositePass.uniforms.uSpeed.value = state.speedNormalized;
      this.compositePass.uniforms.uHover.value = state.hoverFactor;
    }
    if (this.bloomPass) {
      this.bloomPass.strength = 0.68 + state.hoverFactor * 0.36;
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
