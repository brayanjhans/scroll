import * as THREE from 'three';

const FLOWER_IMAGE_URLS = {
  roseCrimson: '/src/assets/images/rose_crimson_velvet_1796330928357.jpg',
  roseBlush: '/src/assets/images/rose_blush_english_1796330929754.jpg',
  roseMagenta: '/src/assets/images/rose_velvet_magenta_1796330929050.jpg',
  cosmos: '/src/assets/images/flower_white_cosmos_1796328310018.jpg',
  dahlia: '/src/assets/images/flower_violet_dahlia_1796328310801.jpg',
  poppy: '/src/assets/images/flower_coral_poppy_1796328311515.jpg',
  ranunculus: '/src/assets/images/flower_golden_ranunculus_1796328311195.jpg',
  clematis: '/src/assets/images/flower_blue_clematis_1796328312098.jpg',
};

const FOLIAGE_IMAGE_URL =
  '/src/assets/images/foliage_woodland_fern_1796328313586.jpg';

const MOON_IMAGE_URL =
  '/src/assets/images/realistic_full_moon_1796329341390.jpg';

const ALPINE_SNOW_TEXTURE_URL =
  '/src/assets/images/alpine_snow_texture.webp';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

interface SpriteCompositeOptions {
  rotation?: number;
  flipX?: boolean;
  scale?: number;
  fadeBottomStem?: boolean;
  isFoliage?: boolean;
  tintRgb?: [number, number, number];
}

/**
 * Extracts a clean alpha-matted botanical sprite from a macro studio photograph
 * shot on pure pitch-black #000000, preserving dark velvety inner petals while
 * cleanly removing the black studio backdrop and optional bottom stem stub.
 */
function compositePhotoToTile(
  targetCtx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  tileSize: number,
  options: SpriteCompositeOptions = {}
): void {
  const scratch = document.createElement('canvas');
  scratch.width = tileSize;
  scratch.height = tileSize;
  const ctx = scratch.getContext('2d');
  if (!ctx) return;

  const {
    rotation = 0,
    flipX = false,
    scale = 0.96,
    fadeBottomStem = false,
    isFoliage = false,
    tintRgb = [1, 1, 1],
  } = options;

  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, tileSize, tileSize);
  ctx.translate(tileSize * 0.5, tileSize * 0.5);
  ctx.rotate(rotation);
  ctx.scale(flipX ? -scale : scale, scale);
  ctx.drawImage(img, -tileSize * 0.5, -tileSize * 0.5, tileSize, tileSize);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, tileSize, tileSize);
  const d = imgData.data;
  const half = tileSize * 0.5;
  const lowThresh = isFoliage ? 10 : 12;
  const highThresh = isFoliage ? 34 : 44;

  for (let y = 0; y < tileSize; y++) {
    const ny = (y - half) / half;
    // Gently dissolve narrow stem reaching the very bottom edge before rotation
    const bottomStemFade =
      fadeBottomStem && y > tileSize * 0.78
        ? 1 - smoothstep(tileSize * 0.78, tileSize * 0.94, y)
        : 1;

    for (let x = 0; x < tileSize; x++) {
      const nx = (x - half) / half;
      const dist = Math.hypot(nx, ny);
      const idx = (y * tileSize + x) * 4;

      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      const peak = Math.max(r, g, b);

      // Smooth outer circular edge feather so tile borders never clip
      const edgeMask = 1 - smoothstep(0.84, 0.98, dist);

      // Extract alpha cleanly from pure black backdrop
      let alpha = smoothstep(lowThresh, highThresh, peak);

      // Protect rich dark velvety flower cores near center from turning transparent
      if (!isFoliage && dist < 0.42 && peak > 5) {
        const innerGuard = (1 - smoothstep(0.24, 0.42, dist)) * 0.92;
        alpha = Math.max(alpha, innerGuard * smoothstep(4, 14, peak));
      }

      alpha *= edgeMask * bottomStemFade;

      if (alpha <= 0.005) {
        d[idx] = 0;
        d[idx + 1] = 0;
        d[idx + 2] = 0;
        d[idx + 3] = 0;
      } else {
        // Subtle un-premultiply near feathered black edges to prevent dark fringes
        const lift = alpha < 0.85 ? 1 / Math.max(0.42, alpha) : 1;
        d[idx] = Math.min(255, Math.round(r * lift * tintRgb[0]));
        d[idx + 1] = Math.min(255, Math.round(g * lift * tintRgb[1]));
        d[idx + 2] = Math.min(255, Math.round(b * lift * tintRgb[2]));
        d[idx + 3] = Math.min(255, Math.round(alpha * 255));
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  targetCtx.clearRect(dx, dy, tileSize, tileSize);
  targetCtx.drawImage(scratch, dx, dy);
}

/**
 * Fallback procedural soft blossom drawn immediately before macro photos decode.
 */
function drawFallbackBlossom(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  tint: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  const grad = ctx.createRadialGradient(0, 0, size * 0.04, 0, 0, size * 0.42);
  grad.addColorStop(0, 'rgba(255, 248, 224, 0.95)');
  grad.addColorStop(0.45, tint);
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export interface ValleyTextures {
  flowerAtlas: THREE.CanvasTexture;
  leafAtlas: THREE.CanvasTexture;
  lightRayTexture: THREE.CanvasTexture;
  dustTexture: THREE.CanvasTexture;
  terrainTexture: THREE.CanvasTexture;
  snowTexture: THREE.Texture;
  mistTexture: THREE.CanvasTexture;
  moonTexture: THREE.CanvasTexture;
  moonHaloTexture: THREE.CanvasTexture;
  ready: Promise<void>;
  dispose: () => void;
}

function createSeamlessTerrainTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Rich nocturnal forest-loam base
  ctx.fillStyle = '#192a22';
  ctx.fillRect(0, 0, size, size);

  // Tileable deterministic layered moss patches, damp earth & basalt pebbles
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Soft mossy organic blotches (drawn with wrap-around across tile seams)
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 14 + rand() * 44;
    const tone = rand();
    const color =
      tone < 0.45
        ? 'rgba(42, 78, 56, 0.24)'
        : tone < 0.78
          ? 'rgba(22, 46, 44, 0.26)'
          : 'rgba(64, 72, 68, 0.18)';

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox;
        const py = y + oy;
        if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) {
          continue;
        }
        const g = ctx.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Fine mineral basalt grain, soil ridges & tiny mossy blades
  for (let i = 0; i < 2600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1 + rand() * 3.5;
    const h = 1 + rand() * 2.5;
    const bright = rand();
    ctx.fillStyle =
      bright > 0.72
        ? 'rgba(116, 152, 134, 0.22)'
        : bright > 0.35
          ? 'rgba(54, 88, 68, 0.26)'
          : 'rgba(10, 16, 18, 0.32)';
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createMistTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  const puffs: [number, number, number, number, number][] = [
    [128, 64, 96, 36, 0.28],
    [88, 68, 62, 26, 0.20],
    [168, 66, 64, 28, 0.20],
    [128, 56, 72, 22, 0.15],
  ];

  for (const [x, y, rx, ry, a] of puffs) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
    g.addColorStop(0, `rgba(170, 202, 238, ${a})`);
    g.addColorStop(0.52, `rgba(130, 170, 214, ${a * 0.38})`);
    g.addColorStop(1, 'rgba(130, 170, 214, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Elliptical soft edge fade to guarantee zero hard quad seams
  ctx.globalCompositeOperation = 'destination-in';
  ctx.save();
  ctx.translate(128, 64);
  ctx.scale(1, 0.5);
  const mask = ctx.createRadialGradient(0, 0, 12, 0, 0, 118);
  mask.addColorStop(0, 'rgba(255, 255, 255, 1)');
  mask.addColorStop(0.7, 'rgba(255, 255, 255, 0.65)');
  mask.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = mask;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createMoonHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const g = ctx.createRadialGradient(128, 128, 14, 128, 128, 128);
  g.addColorStop(0.0, 'rgba(235, 242, 255, 0.56)');
  g.addColorStop(0.24, 'rgba(182, 208, 252, 0.28)');
  g.addColorStop(0.54, 'rgba(116, 152, 218, 0.09)');
  g.addColorStop(0.82, 'rgba(72, 108, 178, 0.025)');
  g.addColorStop(1.0, 'rgba(72, 108, 178, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function compositeMoonToCanvas(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  size: number
): void {
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(img, 0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;
  const half = size * 0.5;

  for (let y = 0; y < size; y++) {
    const ny = (y - half) / half;
    for (let x = 0; x < size; x++) {
      const nx = (x - half) / half;
      const dist = Math.hypot(nx, ny);
      const idx = (y * size + x) * 4;
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      const peak = Math.max(r, g, b);

      // Extract the real circular lunar disc cleanly from pitch-black space
      const radialMask = 1 - smoothstep(0.865, 0.895, dist);
      const lumaMask = smoothstep(8, 28, peak);
      const alpha = radialMask * (dist < 0.84 ? 1 : lumaMask);

      if (alpha <= 0.004) {
        d[idx] = 0;
        d[idx + 1] = 0;
        d[idx + 2] = 0;
        d[idx + 3] = 0;
      } else {
        // Subtle warm-silver moonlit luminance balance
        d[idx] = Math.min(255, Math.round(r * 1.06));
        d[idx + 1] = Math.min(255, Math.round(g * 1.05));
        d[idx + 2] = Math.min(255, Math.round(b * 1.01));
        d[idx + 3] = Math.min(255, Math.round(alpha * 255));
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

export function createValleyTextures(): ValleyTextures {
  // 1. Flower & Rose Sprite Atlas (4x3 = 12 photorealistic macro blossoms, 1024x768)
  const flowerCanvas = document.createElement('canvas');
  flowerCanvas.width = 1024;
  flowerCanvas.height = 768;
  const fCtx = flowerCanvas.getContext('2d')!;
  const fallbackTints = [
    'rgba(196, 36, 62, 0.78)',
    'rgba(242, 196, 206, 0.78)',
    'rgba(182, 46, 98, 0.78)',
    'rgba(244, 234, 213, 0.72)',
    'rgba(176, 120, 201, 0.72)',
    'rgba(214, 122, 118, 0.72)',
    'rgba(226, 179, 107, 0.72)',
    'rgba(111, 150, 220, 0.72)',
    'rgba(212, 42, 72, 0.78)',
    'rgba(248, 232, 236, 0.78)',
    'rgba(168, 38, 86, 0.78)',
    'rgba(246, 182, 172, 0.78)',
  ];
  for (let i = 0; i < 12; i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    drawFallbackBlossom(
      fCtx,
      col * 256 + 128,
      row * 256 + 128,
      256,
      fallbackTints[i]
    );
  }

  const flowerAtlas = new THREE.CanvasTexture(flowerCanvas);
  flowerAtlas.colorSpace = THREE.SRGBColorSpace;
  flowerAtlas.flipY = false;
  flowerAtlas.minFilter = THREE.LinearMipmapLinearFilter;
  flowerAtlas.magFilter = THREE.LinearFilter;
  flowerAtlas.needsUpdate = true;

  // 2. Leaf & Fern Atlas (2x2 = 4 photorealistic woodland fern/leaf sprays, 512x512)
  const leafCanvas = document.createElement('canvas');
  leafCanvas.width = 512;
  leafCanvas.height = 512;
  const lCtx = leafCanvas.getContext('2d')!;
  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    drawFallbackBlossom(
      lCtx,
      col * 256 + 128,
      row * 256 + 128,
      256,
      'rgba(44, 102, 74, 0.58)'
    );
  }

  const leafAtlas = new THREE.CanvasTexture(leafCanvas);
  leafAtlas.colorSpace = THREE.SRGBColorSpace;
  leafAtlas.flipY = false;
  leafAtlas.minFilter = THREE.LinearMipmapLinearFilter;
  leafAtlas.magFilter = THREE.LinearFilter;
  leafAtlas.needsUpdate = true;

  // 3. Volumetric Moonlight Ray Sprite (256x512)
  const rayCanvas = document.createElement('canvas');
  rayCanvas.width = 256;
  rayCanvas.height = 512;
  const rCtx = rayCanvas.getContext('2d')!;
  rCtx.clearRect(0, 0, 256, 512);
  const shafts: [number, number, number][] = [
    [128, 72, 0.22],
    [104, 38, 0.14],
    [156, 44, 0.13],
    [126, 22, 0.18],
  ];
  for (const [x, w, alpha] of shafts) {
    const hg = rCtx.createLinearGradient(x - w, 0, x + w, 0);
    hg.addColorStop(0, 'rgba(186, 214, 255, 0)');
    hg.addColorStop(0.5, `rgba(214, 232, 255, ${alpha})`);
    hg.addColorStop(1, 'rgba(186, 214, 255, 0)');
    rCtx.fillStyle = hg;
    rCtx.fillRect(x - w, 0, w * 2, 512);
  }
  rCtx.globalCompositeOperation = 'destination-in';
  const vg = rCtx.createLinearGradient(0, 0, 0, 512);
  vg.addColorStop(0, 'rgba(255,255,255,0)');
  vg.addColorStop(0.22, 'rgba(255,255,255,0.85)');
  vg.addColorStop(0.62, 'rgba(255,255,255,0.65)');
  vg.addColorStop(1, 'rgba(255,255,255,0)');
  rCtx.fillStyle = vg;
  rCtx.fillRect(0, 0, 256, 512);
  rCtx.globalCompositeOperation = 'source-over';

  const lightRayTexture = new THREE.CanvasTexture(rayCanvas);
  lightRayTexture.colorSpace = THREE.SRGBColorSpace;
  lightRayTexture.needsUpdate = true;

  // 4. Nocturnal Dust / Glowing Spore Sprite (128x128)
  const dustCanvas = document.createElement('canvas');
  dustCanvas.width = 128;
  dustCanvas.height = 128;
  const dCtx = dustCanvas.getContext('2d')!;
  const dg = dCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
  dg.addColorStop(0, 'rgba(255, 252, 238, 1)');
  dg.addColorStop(0.22, 'rgba(255, 245, 214, 0.72)');
  dg.addColorStop(0.55, 'rgba(218, 234, 255, 0.22)');
  dg.addColorStop(1, 'rgba(218, 234, 255, 0)');
  dCtx.fillStyle = dg;
  dCtx.fillRect(0, 0, 128, 128);

  const dustTexture = new THREE.CanvasTexture(dustCanvas);
  dustTexture.colorSpace = THREE.SRGBColorSpace;
  dustTexture.needsUpdate = true;

  // 5. Seamless Moss / Loam / Basalt Terrain Texture & Valley Mist Texture
  const terrainTexture = createSeamlessTerrainTexture();
  const mistTexture = createMistTexture();

  // 6. Photorealistic Full Moon Disc & Nocturnal Atmospheric Halo
  const moonCanvas = document.createElement('canvas');
  moonCanvas.width = 512;
  moonCanvas.height = 512;
  const mCtx = moonCanvas.getContext('2d')!;
  const fallbackMoon = mCtx.createRadialGradient(240, 240, 24, 256, 256, 224);
  fallbackMoon.addColorStop(0, 'rgba(248, 246, 238, 1)');
  fallbackMoon.addColorStop(0.82, 'rgba(205, 212, 224, 0.96)');
  fallbackMoon.addColorStop(0.95, 'rgba(176, 192, 220, 0.45)');
  fallbackMoon.addColorStop(1, 'rgba(176, 192, 220, 0)');
  mCtx.fillStyle = fallbackMoon;
  mCtx.beginPath();
  mCtx.arc(256, 256, 224, 0, Math.PI * 2);
  mCtx.fill();

  const moonTexture = new THREE.CanvasTexture(moonCanvas);
  moonTexture.colorSpace = THREE.SRGBColorSpace;
  moonTexture.minFilter = THREE.LinearMipmapLinearFilter;
  moonTexture.magFilter = THREE.LinearFilter;
  moonTexture.needsUpdate = true;

  const moonHaloTexture = createMoonHaloTexture();

  // Load real macro studio botanical rose & flower photos + telescopic full moon photo
  let isDisposed = false;
  const ready = Promise.all([
    loadImage(FLOWER_IMAGE_URLS.roseCrimson),
    loadImage(FLOWER_IMAGE_URLS.roseBlush),
    loadImage(FLOWER_IMAGE_URLS.roseMagenta),
    loadImage(FLOWER_IMAGE_URLS.cosmos),
    loadImage(FLOWER_IMAGE_URLS.dahlia),
    loadImage(FLOWER_IMAGE_URLS.poppy),
    loadImage(FLOWER_IMAGE_URLS.ranunculus),
    loadImage(FLOWER_IMAGE_URLS.clematis),
    loadImage(FOLIAGE_IMAGE_URL),
    loadImage(MOON_IMAGE_URL),
  ]).then(
    ([
      roseCrimson,
      roseBlush,
      roseMagenta,
      cosmos,
      dahlia,
      poppy,
      ranunculus,
      clematis,
      fern,
      moonImg,
    ]) => {
      if (isDisposed) return;

      if (moonImg) {
        compositeMoonToCanvas(mCtx, moonImg, 512);
        moonTexture.needsUpdate = true;
      }

      // Row 0: 3 hero macro roses + white cosmos
      if (roseCrimson) {
        compositePhotoToTile(fCtx, roseCrimson, 0, 0, 256, {
          scale: 0.96,
          tintRgb: [1.08, 0.98, 0.98],
        });
      }
      if (roseBlush) {
        compositePhotoToTile(fCtx, roseBlush, 256, 0, 256, {
          scale: 0.95,
          tintRgb: [1.02, 0.98, 1.0],
        });
      }
      if (roseMagenta) {
        compositePhotoToTile(fCtx, roseMagenta, 512, 0, 256, {
          scale: 0.96,
          tintRgb: [1.06, 0.98, 1.04],
        });
      }
      if (cosmos) {
        compositePhotoToTile(fCtx, cosmos, 768, 0, 256, {
          fadeBottomStem: true,
          scale: 0.95,
        });
      }

      // Row 1: dahlia, poppy, ranunculus, clematis
      if (dahlia) {
        compositePhotoToTile(fCtx, dahlia, 0, 256, 256, {
          scale: 0.95,
        });
      }
      if (poppy) {
        compositePhotoToTile(fCtx, poppy, 256, 256, 256, {
          fadeBottomStem: true,
          scale: 0.94,
        });
      }
      if (ranunculus) {
        compositePhotoToTile(fCtx, ranunculus, 512, 256, 256, {
          scale: 0.94,
        });
      }
      if (clematis) {
        compositePhotoToTile(fCtx, clematis, 768, 256, 256, {
          fadeBottomStem: true,
          scale: 0.95,
        });
      }

      // Row 2: 4 rich organic rose variants (scarlet, moonlit ivory, velvet berry, peach-rose)
      if (roseCrimson) {
        compositePhotoToTile(fCtx, roseCrimson, 0, 512, 256, {
          flipX: true,
          rotation: 0.72,
          scale: 0.95,
          tintRgb: [1.15, 0.92, 0.94],
        });
      }
      if (roseBlush) {
        compositePhotoToTile(fCtx, roseBlush, 256, 512, 256, {
          flipX: true,
          rotation: -0.58,
          scale: 0.94,
          tintRgb: [0.98, 1.0, 1.05],
        });
      }
      if (roseMagenta) {
        compositePhotoToTile(fCtx, roseMagenta, 512, 512, 256, {
          flipX: true,
          rotation: 1.15,
          scale: 0.95,
          tintRgb: [1.10, 0.90, 1.02],
        });
      }
      if (roseBlush) {
        compositePhotoToTile(fCtx, roseBlush, 768, 512, 256, {
          rotation: 1.42,
          scale: 0.93,
          tintRgb: [1.08, 0.90, 0.84],
        });
      }

      flowerAtlas.needsUpdate = true;

    // Foliage 2x2 atlas: 4 organic fern/leaf spray angles & dew tints
    if (fern) {
      compositePhotoToTile(lCtx, fern, 0, 0, 256, {
        isFoliage: true,
        scale: 0.98,
        tintRgb: [0.95, 1.04, 0.96],
      });
      compositePhotoToTile(lCtx, fern, 256, 0, 256, {
        isFoliage: true,
        flipX: true,
        rotation: 0.25,
        scale: 0.95,
        tintRgb: [0.86, 1.0, 1.06],
      });
      compositePhotoToTile(lCtx, fern, 0, 256, 256, {
        isFoliage: true,
        rotation: -0.38,
        scale: 0.96,
        tintRgb: [1.04, 1.02, 0.86],
      });
      compositePhotoToTile(lCtx, fern, 256, 256, 256, {
        isFoliage: true,
        flipX: true,
        rotation: -0.22,
        scale: 0.92,
        tintRgb: [0.82, 0.96, 0.92],
      });
      leafAtlas.needsUpdate = true;
    }
  });

  const snowLoader = new THREE.TextureLoader();
  const snowTexture = snowLoader.load(ALPINE_SNOW_TEXTURE_URL);
  snowTexture.colorSpace = THREE.SRGBColorSpace;
  snowTexture.wrapS = THREE.RepeatWrapping;
  snowTexture.wrapT = THREE.RepeatWrapping;
  snowTexture.minFilter = THREE.LinearMipmapLinearFilter;
  snowTexture.magFilter = THREE.LinearFilter;

  return {
    flowerAtlas,
    leafAtlas,
    lightRayTexture,
    dustTexture,
    terrainTexture,
    snowTexture,
    mistTexture,
    moonTexture,
    moonHaloTexture,
    ready,
    dispose() {
      isDisposed = true;
      flowerAtlas.dispose();
      leafAtlas.dispose();
      lightRayTexture.dispose();
      dustTexture.dispose();
      terrainTexture.dispose();
      snowTexture.dispose();
      mistTexture.dispose();
      moonTexture.dispose();
      moonHaloTexture.dispose();
    },
  };
}
