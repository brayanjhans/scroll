import * as THREE from 'three';

function drawPetal(
  ctx: CanvasRenderingContext2D,
  length: number,
  width: number,
  tipCurve = 0.25,
  alphaTop = 0.96,
  alphaBase = 0.35
) {
  const grad = ctx.createLinearGradient(0, 0, 0, -length);
  grad.addColorStop(0, `rgba(255, 250, 236, ${alphaBase})`);
  grad.addColorStop(0.38, `rgba(255, 252, 245, ${alphaTop})`);
  grad.addColorStop(0.84, `rgba(255, 255, 255, ${alphaTop * 0.92})`);
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.12)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(
    -width,
    -length * 0.28,
    -width * (0.95 + tipCurve * 0.2),
    -length * 0.78,
    0,
    -length
  );
  ctx.bezierCurveTo(
    width * (0.95 + tipCurve * 0.2),
    -length * 0.78,
    width,
    -length * 0.28,
    0,
    0
  );
  ctx.closePath();
  ctx.fill();

  // Subtle delicate central vein highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -length * 0.08);
  ctx.lineTo(0, -length * 0.72);
  ctx.stroke();
}

function drawGlowingCenter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  stamenCount: number,
  warmCore = true
) {
  // Soft inner bloom
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 2.5);
  glow.addColorStop(
    0,
    warmCore ? 'rgba(255, 248, 212, 0.98)' : 'rgba(245, 255, 252, 0.98)'
  );
  glow.addColorStop(
    0.35,
    warmCore ? 'rgba(255, 224, 152, 0.62)' : 'rgba(210, 248, 240, 0.55)'
  );
  glow.addColorStop(1, 'rgba(255, 240, 200, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Delicate radiant stamens
  for (let i = 0; i < stamenCount; i++) {
    const a = (i / stamenCount) * Math.PI * 2;
    const r = radius * (0.9 + ((i * 37) % 10) * 0.055);
    const sx = Math.cos(a) * r;
    const sy = Math.sin(a) * r;
    ctx.strokeStyle = 'rgba(255, 246, 218, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(sx, sy);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 250, 228, 0.95)';
    ctx.beginPath();
    ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFlowerTile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  variant: number
) {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle ambient halo behind every blossom so it glows in the dark valley
  const halo = ctx.createRadialGradient(0, 0, size * 0.05, 0, 0, size * 0.48);
  halo.addColorStop(0, 'rgba(255, 252, 244, 0.34)');
  halo.addColorStop(0.5, 'rgba(255, 250, 240, 0.10)');
  halo.addColorStop(1, 'rgba(255, 250, 240, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.48, 0, Math.PI * 2);
  ctx.fill();

  const R = size * 0.42;

  switch (variant) {
    case 0: {
      // Wild Cosmos — 5 wide organic petals
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate((i / 5) * Math.PI * 2 + 0.1);
        drawPetal(ctx, R * 0.96, R * 0.46, 0.35, 0.94, 0.32);
        ctx.restore();
      }
      drawGlowingCenter(ctx, R * 0.2, 12, true);
      break;
    }
    case 1: {
      // Twilight Dahlia — 2 staggered rings of 10 slender luminous petals
      for (let i = 0; i < 10; i++) {
        ctx.save();
        ctx.rotate((i / 10) * Math.PI * 2);
        drawPetal(ctx, R * 0.98, R * 0.24, 0.1, 0.82, 0.25);
        ctx.restore();
      }
      for (let i = 0; i < 10; i++) {
        ctx.save();
        ctx.rotate(((i + 0.5) / 10) * Math.PI * 2);
        drawPetal(ctx, R * 0.72, R * 0.2, 0.12, 0.95, 0.45);
        ctx.restore();
      }
      drawGlowingCenter(ctx, R * 0.18, 10, true);
      break;
    }
    case 2: {
      // Night Poppy — 4 lush overlapping ruffled cup petals
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((i / 4) * Math.PI * 2 + 0.35);
        drawPetal(ctx, R * 0.92, R * 0.64, 0.45, 0.88, 0.28);
        ctx.restore();
      }
      // Inner delicate ring
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate(((i + 0.5) / 4) * Math.PI * 2 + 0.35);
        drawPetal(ctx, R * 0.62, R * 0.42, 0.35, 0.9, 0.35);
        ctx.restore();
      }
      drawGlowingCenter(ctx, R * 0.22, 14, true);
      break;
    }
    case 3: {
      // Starry Night Jasmine — 6 pointed luminous petals
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i / 6) * Math.PI * 2);
        drawPetal(ctx, R * 1.0, R * 0.24, -0.15, 0.96, 0.36);
        ctx.restore();
      }
      drawGlowingCenter(ctx, R * 0.17, 6, false);
      break;
    }
    case 4: {
      // Ranunculus Rosette — concentric soft glowing rings
      for (let ring = 0; ring < 3; ring++) {
        const count = 9 - ring * 2;
        const len = R * (0.94 - ring * 0.24);
        const wid = R * (0.36 - ring * 0.06);
        for (let i = 0; i < count; i++) {
          ctx.save();
          ctx.rotate((i / count) * Math.PI * 2 + ring * 0.45);
          drawPetal(ctx, len, wid, 0.3, 0.78 + ring * 0.08, 0.38);
          ctx.restore();
        }
      }
      drawGlowingCenter(ctx, R * 0.14, 8, true);
      break;
    }
    case 5: {
      // Wild Aster / Bellflower Triad — 3 small delicate companion blossoms
      const offsets: [number, number, number][] = [
        [0, -R * 0.22, 0.58],
        [-R * 0.34, R * 0.24, 0.48],
        [R * 0.32, R * 0.18, 0.52],
      ];
      for (const [ox, oy, sc] of offsets) {
        ctx.save();
        ctx.translate(ox, oy);
        for (let i = 0; i < 6; i++) {
          ctx.save();
          ctx.rotate((i / 6) * Math.PI * 2 + ox * 0.02);
          drawPetal(ctx, R * sc, R * sc * 0.34, 0.2, 0.92, 0.35);
          ctx.restore();
        }
        drawGlowingCenter(ctx, R * sc * 0.22, 6, false);
        ctx.restore();
      }
      break;
    }
    case 6: {
      // Golden Marigold — dense 14-petal radiating crown
      for (let i = 0; i < 14; i++) {
        ctx.save();
        ctx.rotate((i / 14) * Math.PI * 2);
        drawPetal(ctx, R * 0.9, R * 0.22, 0.28, 0.85, 0.34);
        ctx.restore();
      }
      for (let i = 0; i < 9; i++) {
        ctx.save();
        ctx.rotate(((i + 0.5) / 9) * Math.PI * 2);
        drawPetal(ctx, R * 0.58, R * 0.2, 0.3, 0.96, 0.52);
        ctx.restore();
      }
      drawGlowingCenter(ctx, R * 0.2, 12, true);
      break;
    }
    default: {
      // Woodland Orchid — winged botanical silhouette
      const wingAngles = [-0.55, 0.55, Math.PI - 0.72, Math.PI + 0.72, Math.PI];
      const wingScales = [0.96, 0.96, 0.82, 0.82, 0.68];
      const wingWidths = [0.38, 0.38, 0.32, 0.32, 0.44];
      for (let i = 0; i < wingAngles.length; i++) {
        ctx.save();
        ctx.rotate(wingAngles[i]);
        drawPetal(
          ctx,
          R * wingScales[i],
          R * wingWidths[i],
          0.25,
          0.94,
          0.32
        );
        ctx.restore();
      }
      drawGlowingCenter(ctx, R * 0.22, 8, false);
      break;
    }
  }

  ctx.restore();
}

function drawLeafTile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  variant: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  const R = size * 0.44;

  if (variant === 0) {
    // Arching Fern Frond
    ctx.strokeStyle = 'rgba(220, 248, 232, 0.8)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, R * 0.92);
    ctx.quadraticCurveTo(R * 0.08, 0, -R * 0.05, -R * 0.92);
    ctx.stroke();

    const pairs = 10;
    for (let i = 0; i < pairs; i++) {
      const t = i / (pairs - 1);
      const y = R * 0.74 - t * R * 1.48;
      const xBase = Math.sin(t * Math.PI) * R * 0.04;
      const leafletLen = R * (0.14 + Math.sin(t * Math.PI * 0.88 + 0.15) * 0.44);

      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(xBase, y);
        ctx.rotate(side * (1.05 - t * 0.3));
        const g = ctx.createLinearGradient(0, 0, 0, -leafletLen);
        g.addColorStop(0, 'rgba(180, 235, 200, 0.78)');
        g.addColorStop(1, 'rgba(235, 255, 240, 0.92)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(
          side * leafletLen * 0.26,
          -leafletLen * 0.5,
          0,
          -leafletLen
        );
        ctx.quadraticCurveTo(
          -side * leafletLen * 0.18,
          -leafletLen * 0.5,
          0,
          0
        );
        ctx.fill();
        ctx.restore();
      }
    }
  } else if (variant === 1) {
    // Broad Forest Lance Leaf
    const g = ctx.createLinearGradient(0, R * 0.85, 0, -R * 0.9);
    g.addColorStop(0, 'rgba(145, 210, 175, 0.55)');
    g.addColorStop(0.55, 'rgba(195, 242, 212, 0.88)');
    g.addColorStop(1, 'rgba(235, 255, 242, 0.92)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, R * 0.88);
    ctx.bezierCurveTo(-R * 0.62, R * 0.3, -R * 0.46, -R * 0.45, 0, -R * 0.92);
    ctx.bezierCurveTo(R * 0.46, -R * 0.45, R * 0.62, R * 0.3, 0, R * 0.88);
    ctx.closePath();
    ctx.fill();

    // Fine veins
    ctx.strokeStyle = 'rgba(245, 255, 248, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, R * 0.84);
    ctx.lineTo(0, -R * 0.82);
    ctx.stroke();

    ctx.lineWidth = 1;
    for (let i = -3; i <= 3; i++) {
      const y = i * R * 0.2;
      const span = (1 - Math.abs(i) * 0.22) * R * 0.35;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(-span, y - R * 0.14);
      ctx.moveTo(0, y);
      ctx.lineTo(span, y - R * 0.14);
      ctx.stroke();
    }
  } else if (variant === 2) {
    // Wild Meadow Grass Blades
    const blades: [number, number, number][] = [
      [-0.45, 0.85, -0.35],
      [-0.18, 1.0, -0.15],
      [0.04, 0.95, 0.12],
      [0.24, 0.88, 0.34],
      [0.42, 0.72, 0.52],
    ];
    for (const [bx, lenScale, bend] of blades) {
      const len = R * 1.65 * lenScale;
      const g = ctx.createLinearGradient(0, R * 0.88, bend * R, R * 0.88 - len);
      g.addColorStop(0, 'rgba(130, 195, 162, 0.45)');
      g.addColorStop(0.65, 'rgba(195, 242, 215, 0.86)');
      g.addColorStop(1, 'rgba(235, 255, 245, 0.2)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx * R * 0.45 - 5, R * 0.88);
      ctx.quadraticCurveTo(
        bx * R * 0.6 + bend * R * 0.45,
        R * 0.88 - len * 0.55,
        bx * R * 0.5 + bend * R,
        R * 0.88 - len
      );
      ctx.quadraticCurveTo(
        bx * R * 0.6 + bend * R * 0.45 + 7,
        R * 0.88 - len * 0.55,
        bx * R * 0.45 + 5,
        R * 0.88
      );
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Woodland Botanical Sprig (5 rounded leaves)
    ctx.strokeStyle = 'rgba(190, 235, 205, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, R * 0.88);
    ctx.quadraticCurveTo(-R * 0.06, 0, 0, -R * 0.62);
    ctx.stroke();

    const leaves: [number, number, number, number][] = [
      [0, -R * 0.62, 0, 0.42],
      [-R * 0.28, -R * 0.22, -0.78, 0.36],
      [R * 0.28, -R * 0.18, 0.78, 0.36],
      [-R * 0.32, R * 0.26, -1.02, 0.34],
      [R * 0.32, R * 0.28, 1.02, 0.34],
    ];
    for (const [lx, ly, rot, sc] of leaves) {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      const g = ctx.createRadialGradient(0, -R * sc * 0.4, 2, 0, -R * sc * 0.4, R * sc);
      g.addColorStop(0, 'rgba(232, 255, 240, 0.92)');
      g.addColorStop(1, 'rgba(150, 215, 180, 0.68)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, -R * sc * 0.45, R * sc * 0.42, R * sc * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}

export interface ValleyTextures {
  flowerAtlas: THREE.CanvasTexture;
  leafAtlas: THREE.CanvasTexture;
  lightRayTexture: THREE.CanvasTexture;
  dustTexture: THREE.CanvasTexture;
  dispose: () => void;
}

export function createValleyTextures(): ValleyTextures {
  // 1. Flower Sprite Atlas (4x2 = 8 botanical blossoms, 1024x512)
  const flowerCanvas = document.createElement('canvas');
  flowerCanvas.width = 1024;
  flowerCanvas.height = 512;
  const fCtx = flowerCanvas.getContext('2d')!;
  fCtx.clearRect(0, 0, 1024, 512);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      drawFlowerTile(
        fCtx,
        col * 256 + 128,
        row * 256 + 128,
        256,
        row * 4 + col
      );
    }
  }
  const flowerAtlas = new THREE.CanvasTexture(flowerCanvas);
  flowerAtlas.colorSpace = THREE.SRGBColorSpace;
  flowerAtlas.flipY = false;
  flowerAtlas.minFilter = THREE.LinearMipmapLinearFilter;
  flowerAtlas.magFilter = THREE.LinearFilter;
  flowerAtlas.needsUpdate = true;

  // 2. Leaf & Fern Atlas (2x2 = 4 foliage forms, 512x512)
  const leafCanvas = document.createElement('canvas');
  leafCanvas.width = 512;
  leafCanvas.height = 512;
  const lCtx = leafCanvas.getContext('2d')!;
  lCtx.clearRect(0, 0, 512, 512);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 2; col++) {
      drawLeafTile(lCtx, col * 256 + 128, row * 256 + 128, 256, row * 2 + col);
    }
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

  // Layered vertical soft shafts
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
  // Vertical fade top & bottom using destination-in mask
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

  return {
    flowerAtlas,
    leafAtlas,
    lightRayTexture,
    dustTexture,
    dispose() {
      flowerAtlas.dispose();
      leafAtlas.dispose();
      lightRayTexture.dispose();
      dustTexture.dispose();
    },
  };
}
