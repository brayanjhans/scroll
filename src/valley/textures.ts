import * as THREE from 'three';

const FLOWER_IMAGE_URLS = {
  cosmos: '/src/assets/images/flower_white_cosmos_1796328310018.jpg',
  dahlia: '/src/assets/images/flower_violet_dahlia_1796328310801.jpg',
  poppy: '/src/assets/images/flower_coral_poppy_1796328311515.jpg',
  ranunculus: '/src/assets/images/flower_golden_ranunculus_1796328311195.jpg',
  clematis: '/src/assets/images/flower_blue_clematis_1796328312098.jpg',
};

const FOLIAGE_IMAGE_URL =
  '/src/assets/images/foliage_woodland_fern_1796328313586.jpg';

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
  ready: Promise<void>;
  dispose: () => void;
}

export function createValleyTextures(): ValleyTextures {
  // 1. Flower Sprite Atlas (4x2 = 8 photorealistic macro blossoms, 1024x512)
  const flowerCanvas = document.createElement('canvas');
  flowerCanvas.width = 1024;
  flowerCanvas.height = 512;
  const fCtx = flowerCanvas.getContext('2d')!;
  const fallbackTints = [
    'rgba(244, 234, 213, 0.72)',
    'rgba(176, 120, 201, 0.72)',
    'rgba(214, 122, 118, 0.72)',
    'rgba(226, 179, 107, 0.72)',
    'rgba(111, 150, 220, 0.72)',
    'rgba(205, 238, 224, 0.72)',
    'rgba(224, 156, 182, 0.72)',
    'rgba(164, 152, 232, 0.72)',
  ];
  for (let i = 0; i < 8; i++) {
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

  // Load real macro studio botanical photos and composite into GPU atlases
  let isDisposed = false;
  const ready = Promise.all([
    loadImage(FLOWER_IMAGE_URLS.cosmos),
    loadImage(FLOWER_IMAGE_URLS.dahlia),
    loadImage(FLOWER_IMAGE_URLS.poppy),
    loadImage(FLOWER_IMAGE_URLS.ranunculus),
    loadImage(FLOWER_IMAGE_URLS.clematis),
    loadImage(FOLIAGE_IMAGE_URL),
  ]).then(([cosmos, dahlia, poppy, ranunculus, clematis, fern]) => {
    if (isDisposed) return;

    // Row 0: 4 hero species
    if (cosmos) {
      compositePhotoToTile(fCtx, cosmos, 0, 0, 256, {
        fadeBottomStem: true,
        scale: 0.96,
      });
    }
    if (dahlia) {
      compositePhotoToTile(fCtx, dahlia, 256, 0, 256, {
        scale: 0.96,
      });
    }
    if (poppy) {
      compositePhotoToTile(fCtx, poppy, 512, 0, 256, {
        fadeBottomStem: true,
        scale: 0.95,
      });
    }
    if (ranunculus) {
      compositePhotoToTile(fCtx, ranunculus, 768, 0, 256, {
        scale: 0.95,
      });
    }

    // Row 1: clematis + 3 organic flipped / moonlit-tinted botanical variants
    if (clematis) {
      compositePhotoToTile(fCtx, clematis, 0, 256, 256, {
        fadeBottomStem: true,
        scale: 0.96,
      });
    }
    if (cosmos) {
      // Pale moonlit sage-ivory cosmos rotated
      compositePhotoToTile(fCtx, cosmos, 256, 256, 256, {
        fadeBottomStem: true,
        flipX: true,
        rotation: 0.42,
        scale: 0.94,
        tintRgb: [0.88, 1.0, 0.96],
      });
    }
    if (ranunculus) {
      // Soft rose-blush ranunculus variant
      compositePhotoToTile(fCtx, ranunculus, 512, 256, 256, {
        flipX: true,
        rotation: 1.1,
        scale: 0.94,
        tintRgb: [1.05, 0.82, 0.88],
      });
    }
    if (dahlia) {
      // Deep moonlit periwinkle-silver dahlia variant
      compositePhotoToTile(fCtx, dahlia, 768, 256, 256, {
        flipX: true,
        rotation: -0.65,
        scale: 0.94,
        tintRgb: [0.84, 0.92, 1.12],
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

  return {
    flowerAtlas,
    leafAtlas,
    lightRayTexture,
    dustTexture,
    ready,
    dispose() {
      isDisposed = true;
      flowerAtlas.dispose();
      leafAtlas.dispose();
      lightRayTexture.dispose();
      dustTexture.dispose();
    },
  };
}
