export const VALLEY_LOOP_LENGTH = 1400;
export const FLORA_WRAP_LENGTH = 180;
export const TWO_PI_OVER_LOOP = (Math.PI * 2) / VALLEY_LOOP_LENGTH;
export const TOUCH_SCROLL_MULTIPLIER = 20;
export const IDLE_DRIFT_SPEED = 2.0;
export const WATER_LEVEL = -0.35;

/**
 * Deterministic Mulberry32 PRNG for reproducible flower placement and traits.
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Rich multi-harmonic periodic river centerline X(z) over a vast 1300-unit 13-station ecosystem,
 * ensuring distinct, sweeping organic river bends that never feel repetitive.
 */
export function getPathCenterX(z: number): number {
  const a = z * TWO_PI_OVER_LOOP;
  return (
    Math.sin(a) * 15.0 +
    Math.cos(a * 2.0 + 0.6) * 8.2 +
    Math.sin(a * 3.0 - 0.4) * 4.8 +
    Math.cos(a * 5.0 + 1.1) * 2.3
  );
}

export function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Normalized forward loop position u in [0, 1) as z decreases along the 1300u ecosystem.
 */
export function getLoopU(z: number): number {
  const raw = -z / VALLEY_LOOP_LENGTH;
  return raw - Math.floor(raw);
}

/**
 * Vast 1400-unit 14-station river, aurora fjord & cosmos elevation profile (192-unit monumental two-tier waterfall descent):
 * - u in [0.000, 0.083]: Station 01 — Sakura Headwaters, Moon Bridge 1 & Pagoda 1 (+192.0)
 * - u in [0.083, 0.108]: Station 02 — Tier 1 Sheer Basalt Waterfall (-76.0u over 35u -> +116.0)
 * - u in [0.108, 0.188]: Station 03 — Deep Cypress Gorge, Firefly Grotto & Pavilion 1 (+116.0)
 * - u in [0.188, 0.219]: Station 04 — Tier 2 Colossal Abyssal Waterfall (-116.0u over 43.4u -> 0.0)
 * - u in [0.219, 0.346]: Station 05 — Mirror Sanctuary Lake, Paifang Gate, Pagoda 2, Arch & Swans (0.0)
 * - u in [0.346, 0.422]: Station 06 — Autumn Maple & Twilight Lavender Valley (0.0 -> +44.0)
 * - u in [0.422, 0.494]: Station 07 — Glacial Frost Valley, Snow Pines & Sled Run (+44.0 -> +116.0 -> +192.0)
 * - u in [0.494, 0.562]: Station 08 — Boreal Aurora Fjord Lake & Nordic Pine Silhouettes (+192.0 mirror flat!)
 * - u in [0.562, 0.630]: Station 09 — Golden Sunset Lagoon & Setting Sun (+192.0)
 * - u in [0.630, 1.000]: Stations 10..14 — Extended 500u Cosmic Mirror Observatory Summit Sea (+192.0):
 *     10: Estrellas | 11: Planetas | 12: Nebulosas | 13: Meteoros | 14: Galaxias
 */
export function getCascadeElevation(z: number): number {
  const u = getLoopU(z);
  const drop1 = smoothstep01(0.083, 0.108, u);
  const drop2 = smoothstep01(0.188, 0.219, u);
  const climb1 = smoothstep01(0.346, 0.422, u);
  const climb2 = smoothstep01(0.422, 0.482, u);
  const climb3 = smoothstep01(0.482, 0.506, u);
  return (
    192.0 -
    76.0 * drop1 -
    116.0 * drop2 +
    44.0 * climb1 +
    72.0 * climb2 +
    76.0 * climb3
  );
}

/**
 * Positive steepness factor along the waterfall drops (0 on flat stretches, ~3.4-4.8 on ballistic drops).
 */
export function getCascadeSlope(z: number): number {
  return Math.max(
    0,
    (getCascadeElevation(z + 1.0) - getCascadeElevation(z - 1.0)) * 0.5
  );
}

/**
 * Smooth waterfall-zone weight [0, 1] peaking smoothly across both taller waterfall plunges.
 */
export function getWaterfallZoneFactor(z: number): number {
  const u = getLoopU(z);
  const tier1 =
    smoothstep01(0.076, 0.085, u) * (1 - smoothstep01(0.104, 0.114, u));
  const tier2 =
    smoothstep01(0.181, 0.190, u) * (1 - smoothstep01(0.215, 0.226, u));
  return Math.max(tier1, tier2);
}

/**
 * Local water surface height following the upper river, sheer dual-tier waterfalls,
 * sanctuary lake, autumn/glacial/dawn climb, and extended 5-station cosmic mirror summit sea.
 */
export function getWaterSurfaceY(z: number): number {
  return getCascadeElevation(z) + WATER_LEVEL;
}

/**
 * Periodic basin weight [0, 1]: full navigable river across all 13 stations,
 * widening into mirror lakes in the Sanctuary, Sunset Lagoon, and the Cosmic Observatory stations.
 */
export function getLakeBasinFactor(_z: number): number {
  return 1.0;
}

/**
 * Exact multi-octave terrain relief, monumental sheer two-tier waterfall cliffs (192u depth),
 * vast mirror sanctuary lake, alpine glacial slopes, and wide open Sunset & 5-station Cosmic Summit caldera mirrored bit-for-bit in GLSL.
 */
export function getValleyHeight(x: number, z: number): number {
  const centerX = getPathCenterX(z);
  const dx = x - centerX;
  const absDx = Math.abs(dx);
  const u = getLoopU(z);

  const cascadeElev = getCascadeElevation(z);
  // Towering basalt canyon walls inside the waterfall gorge; calm wide Nordic fjord in Aurora Station 08; wide low horizon in Sunset Lagoon & Cosmos!
  const gorgeWallBoost =
    smoothstep01(0.082, 0.108, u) * (1 - smoothstep01(0.242, 0.300, u));
  const lakeOpenness =
    smoothstep01(0.224, 0.268, u) * (1 - smoothstep01(0.340, 0.382, u));
  const auroraOpenness =
    smoothstep01(0.486, 0.512, u) * (1 - smoothstep01(0.556, 0.580, u));
  const cosmosOpenness =
    smoothstep01(0.562, 0.590, u) * (1 - smoothstep01(0.956, 0.984, u));

  const bowlCoeff =
    0.023 +
    gorgeWallBoost * 0.036 -
    lakeOpenness * 0.009 -
    auroraOpenness * 0.011 -
    cosmosOpenness * 0.014;
  const maxWallHeight =
    32.0 +
    gorgeWallBoost * 42.0 -
    lakeOpenness * 6.0 -
    auroraOpenness * 11.0 -
    cosmosOpenness * 21.0;
  const valleyBowl = Math.min(maxWallHeight, dx * dx * bowlCoeff);

  // Multi-octave organic hillside relief (softened near the mirror summit rim so aurora, sunset & universe horizon stay clean)
  const reliefDamp = 1.0 - auroraOpenness * 0.32 - cosmosOpenness * 0.52;
  const slopeWeight = 0.24 + 0.76 * Math.min(1.0, absDx / 12.0);
  const macroHills =
    Math.sin(x * 0.11 + z * TWO_PI_OVER_LOOP * 4.0) * 1.95 +
    Math.cos(x * 0.075 - z * TWO_PI_OVER_LOOP * 6.0) * 1.45;
  const microRelief =
    Math.sin(x * 0.29 - z * TWO_PI_OVER_LOOP * 11.0) * 0.52 +
    Math.cos(x * 0.22 + z * TWO_PI_OVER_LOOP * 9.0) * 0.40;
  const ridgeCrest =
    Math.sin(absDx * 0.21 + z * TWO_PI_OVER_LOOP * 5.0) *
    1.25 *
    Math.min(1.0, Math.max(0.0, (absDx - 7.5) / 13.0));

  const hillWave = ((macroHills + microRelief) * slopeWeight + ridgeCrest) * reliefDamp;

  // Focused dramatic waterfall chutes vs wide cypress gorge, sanctuary lake, aurora boreal fjord, sunset lagoon, and cosmic mirror sea
  const wf1 =
    smoothstep01(0.080, 0.088, u) * (1 - smoothstep01(0.104, 0.114, u));
  const wf2 =
    smoothstep01(0.184, 0.192, u) * (1 - smoothstep01(0.215, 0.224, u));
  const isWaterfallZone = Math.max(wf1, wf2);
  const isMidGorge =
    smoothstep01(0.106, 0.125, u) * (1 - smoothstep01(0.176, 0.190, u));
  const isSanctuaryLake =
    smoothstep01(0.218, 0.248, u) * (1 - smoothstep01(0.340, 0.372, u));
  const isAuroraLake =
    smoothstep01(0.486, 0.512, u) * (1 - smoothstep01(0.558, 0.582, u));
  const isCosmicLake =
    smoothstep01(0.562, 0.590, u) * (1 - smoothstep01(0.958, 0.986, u));
  const troughWidthSq =
    40.0 -
    isWaterfallZone * 6.0 +
    isMidGorge * 24.0 +
    isSanctuaryLake * 68.0 +
    isAuroraLake * 86.0 +
    isCosmicLake * 115.0;

  const lakeFactor = getLakeBasinFactor(z);
  const troughMask = Math.exp(-(dx * dx) / troughWidthSq);
  const lakeCarve =
    lakeFactor *
    troughMask *
    (2.7 + isMidGorge * 0.6 + isSanctuaryLake * 1.4 + isAuroraLake * 1.4 + isCosmicLake * 1.6);

  return cascadeElev + valleyBowl + hillWave - lakeCarve;
}

/**
 * Returns true if the terrain at (x, z) lies beneath the local river/waterfall/lagoon water surface.
 */
export function isSubmerged(x: number, z: number): boolean {
  return getValleyHeight(x, z) < getWaterSurfaceY(z);
}

export interface CameraSample {
  x: number;
  y: number;
  z: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  bank: number;
  waterfallFactor: number;
}

/**
 * Coherent, physically-grounded camera choreography synchronized with the wooden rowboat:
 * - Glides calmly behind the rower along the headwaters, cypress gorge, sanctuary lake, and highland redwoods.
 * - At both waterfall brinks, gently rises for a clear horizon brink peek right as the boat noses over the crest,
 *   then plunges smoothly down the ballistic waterfall curve IN SYNC with the boat (zero erratic snaps or visual chaos!).
 */
export function sampleCameraPath(progress: number): CameraSample {
  const z = -progress;
  const u = getLoopU(z);

  const camX = getPathCenterX(z) * 0.92;
  const baseSurfaceY = Math.max(
    getWaterSurfaceY(z),
    getValleyHeight(camX, z)
  );

  // Synchronized ballistic elevation tracking staying strictly ABOVE & CLEAR of the monumental 76-deg waterfall sheet
  const camTrackElev = getCascadeElevation(z) + WATER_LEVEL;

  // Smooth brink peek lift right before each waterfall crest so you gaze cleanly over the roaring drop
  const brinkPeek1 =
    smoothstep01(0.072, 0.084, u) * (1 - smoothstep01(0.095, 0.108, u));
  const brinkPeek2 =
    smoothstep01(0.177, 0.188, u) * (1 - smoothstep01(0.201, 0.219, u));
  const brinkPeek = Math.max(brinkPeek1, brinkPeek2);

  // Smooth plunge weight active from crest roll-over through splash-down recovery
  const wf1 =
    smoothstep01(0.076, 0.085, u) * (1 - smoothstep01(0.104, 0.114, u));
  const wf2 =
    smoothstep01(0.181, 0.190, u) * (1 - smoothstep01(0.215, 0.226, u));
  const waterfallFactor = Math.max(wf1, wf2);

  // Gentle upward vista gaze across gorge, sanctuary lake, Aurora Borealis Fjord, and soaring 5-station cosmic observatory sky!
  const vistaGaze =
    smoothstep01(0.118, 0.142, u) * (1 - smoothstep01(0.172, 0.188, u)) +
    smoothstep01(0.238, 0.270, u) * (1 - smoothstep01(0.328, 0.360, u)) * 0.85;
  const auroraGaze =
    smoothstep01(0.490, 0.514, u) * (1 - smoothstep01(0.550, 0.574, u));
  const cosmosGaze =
    smoothstep01(0.624, 0.650, u) * (1 - smoothstep01(0.956, 0.984, u));

  // Generous vertical + perpendicular clearance over the steeper taller waterfall face prevents water ever clipping camera lens
  // Also stay gracefully above the ascending boat on the smooth multi-biome return climb
  const aheadClimbWaterY = getWaterSurfaceY(z - 11.2);
  const climbLiftY = Math.max(0, aheadClimbWaterY - baseSurfaceY);
  const clearanceY =
    3.25 +
    brinkPeek * 3.1 +
    waterfallFactor * 6.8 -
    auroraGaze * 0.30 -
    cosmosGaze * 0.45;
  const camY = Math.max(
    baseSurfaceY + 2.6 + waterfallFactor * 6.2,
    camTrackElev + clearanceY,
    aheadClimbWaterY + 1.45
  );

  // Ordered downward waterfall plunge gaze framing the diving boat & roaring whitewater canyon below,
  // and balanced panoramic aurora / cosmos gaze showcasing overhead curtains AND shimmering mirror water below!
  const lookDist = 16.5 - waterfallFactor * 2.2;
  const lookZ = z - lookDist;
  const lookX = getPathCenterX(lookZ) * 0.94;
  const lookWaterY = getWaterSurfaceY(lookZ);
  const lookSurfaceY = Math.max(lookWaterY, getValleyHeight(lookX, lookZ));

  const rawLookY =
    lookSurfaceY +
    1.85 +
    vistaGaze * 2.9 +
    auroraGaze * 3.45 +
    cosmosGaze * 4.65 +
    Math.min(2.4, climbLiftY * 0.20) -
    brinkPeek * 1.3;
  const minOrderedLookY = camY - lookDist * (0.46 + waterfallFactor * 0.64);
  const lookY = Math.max(minOrderedLookY, rawLookY);

  const dxAhead = getPathCenterX(z - 6.0) - getPathCenterX(z + 6.0);
  const bank = Math.max(-0.07, Math.min(0.07, -dxAhead * 0.0055));

  return {
    x: camX,
    y: camY,
    z,
    lookX,
    lookY,
    lookZ,
    bank,
    waterfallFactor,
  };
}

export interface BoatPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  visibleAlpha: number;
  rowingPhase: number;
  plungeFactor: number;
}

/**
 * Computes physically-grounded water-buoyant and waterfall-plunging kinematics for the wooden rowboat:
 * - Tracks the river centerline smoothly and draws closer during waterfall drops so camera & boat plunge together in frame.
 * - Aligns pitch naturally down the ballistic waterfall face (~ -44 deg nose-down) with zero floating or awkwardness.
 * - Outputs plungeFactor so the seated traveler smoothly tucks the oars alongside the hull while falling and resumes rowing in the pool.
 */
export function sampleBoatPose(progress: number, elapsed: number): BoatPose {
  const camZ = -progress;
  const camU = getLoopU(camZ);
  const camPlunge = getWaterfallZoneFactor(camZ);
  const cosmosLead =
    smoothstep01(0.624, 0.650, camU) * (1 - smoothstep01(0.976, 0.996, camU));
  const auroraLead =
    smoothstep01(0.490, 0.514, camU) * (1 - smoothstep01(0.552, 0.574, camU));
  const glacierLead =
    smoothstep01(0.414, 0.438, camU) * (1 - smoothstep01(0.480, 0.502, camU));
  // Draw closer during waterfall descent, and glide gracefully ahead during snowy climb, aurora fjord & cosmic stations so the sled/boat is always well-framed
  const leadDist =
    11.2 - camPlunge * 4.4 + cosmosLead * 2.1 + auroraLead * 1.4 + glacierLead * 2.5;
  const z = -(progress + leadDist);
  const zBack = z + 2.4;
  const zAhead = z - 2.4;

  const boatPlunge = getWaterfallZoneFactor(z);
  const plungeFactor = Math.max(boatPlunge, camPlunge * 0.65);

  // Calm river lateral sway dampens smoothly inside the focused waterfall chute
  const swayX =
    Math.sin(elapsed * 0.42 + progress * 0.04) * 0.52 * (1 - plungeFactor * 0.85);
  const x = getPathCenterX(z) * 0.94 + swayX;
  const xAhead = getPathCenterX(zAhead) * 0.94 + swayX * 0.85;

  const waterY = getWaterSurfaceY(z);
  const waterYBack = getWaterSurfaceY(zBack);
  const waterYAhead = getWaterSurfaceY(zAhead);
  const groundY = getValleyHeight(x, z);
  const surfaceY = Math.max(waterY, groundY);

  // Gentle hydrodynamic heave on calm water + buoyant splash-out cushion at waterfall base
  const waveBob =
    (Math.sin(elapsed * 1.9 + z * 0.25) * 0.055 +
      Math.cos(elapsed * 1.15 - z * 0.18) * 0.035) *
    (1 - plungeFactor * 0.6);
  const y = surfaceY + 0.08 + waveBob + boatPlunge * 0.22;

  // Yaw aligned cleanly along the river tangent (bow points along -Z)
  const dx = xAhead - x;
  const dz = zAhead - z;
  const yaw = Math.atan2(-dx, -dz);

  // Centered ballistic slope gives smooth, realistic nose-down waterfall dive (~ -44 deg) and smooth recovery
  const centeredSlope = (waterYAhead - waterYBack) / 4.8;
  const rawPitch = Math.atan(centeredSlope) * 0.66;
  const wavePitch =
    Math.cos(elapsed * 1.7 + z * 0.22) * 0.026 * (1 - plungeFactor * 0.7);
  const pitch = Math.max(-0.82, Math.min(0.14, rawPitch)) + wavePitch;

  // Soft side-to-side buoyancy roll synchronized with calm rowing (stabilizes straight during waterfall drop)
  const rowingPhase = elapsed * 1.45 + progress * 0.22;
  const roll =
    (Math.sin(elapsed * 1.25 + z * 0.15) * 0.042 +
      Math.sin(rowingPhase) * 0.022) *
    (1 - plungeFactor * 0.72);

  const basin = getLakeBasinFactor(z);
  const visibleAlpha = smoothstep01(0.12, 0.45, basin);

  return {
    x,
    y,
    z,
    yaw,
    pitch,
    roll,
    visibleAlpha,
    rowingPhase,
    plungeFactor,
  };
}

/**
 * Frame-rate independent exponential damping helper.
 */
export function damp(
  current: number,
  target: number,
  lambda: number,
  dt: number
): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export interface ScrollerState {
  progress: number;
  velocity: number;
  speedNormalized: number;
  hoverFactor: number;
  introProgress: number;
  introDone: boolean;
}

/**
 * Virtual scroller handling smooth, deliberate wheel inertia, 20x touch multiplier,
 * gentle idle drift, and hover flight deceleration.
 */
export class VirtualScroller {
  progress = 0;
  velocity = 0;
  targetVelocity = 0;
  speedNormalized = 0;
  hoverFactor = 0;
  isHovered = false;
  introProgress = 0;
  introDone = false;

  private readonly introDuration: number;

  constructor(options?: { skipIntro?: boolean; introDuration?: number }) {
    this.introDuration = options?.skipIntro
      ? 0
      : (options?.introDuration ?? 0.9);
    if (this.introDuration <= 0) {
      this.introProgress = 1;
      this.introDone = true;
    }
  }

  addWheelDelta(deltaY: number): void {
    // Deliberate, weighty scroll impulse so the journey & towering waterfall descents feel deep and controlled
    const clamped = Math.max(-360, Math.min(360, deltaY));
    this.targetVelocity = Math.max(
      -24,
      Math.min(30, this.targetVelocity + clamped * 0.068)
    );
  }

  addTouchDelta(deltaY: number): void {
    // Prompt specifies 20x touch multiplier on virtual scroller
    const scaled = deltaY * TOUCH_SCROLL_MULTIPLIER * 0.014;
    const clamped = Math.max(-26, Math.min(32, scaled));
    this.targetVelocity = Math.max(
      -22,
      Math.min(32, this.targetVelocity + clamped)
    );
  }

  setHovered(hovered: boolean): void {
    this.isHovered = hovered;
  }

  step(rawDt: number): ScrollerState {
    const dt = Math.max(0.001, Math.min(0.15, rawDt));

    if (!this.introDone) {
      this.introProgress = Math.min(
        1,
        this.introProgress + dt / this.introDuration
      );
      if (this.introProgress >= 1) {
        this.introDone = true;
      }
    }

    // Smoothly ease hover dispersion & flight brake
    const hoverTarget = this.isHovered ? 1 : 0;
    this.hoverFactor = damp(
      this.hoverFactor,
      hoverTarget,
      this.isHovered ? 3.2 : 2.6,
      dt
    );

    // Smooth glide deceleration back to calm idle drift
    this.targetVelocity = damp(this.targetVelocity, 0, 3.4, dt);
    this.velocity = damp(this.velocity, this.targetVelocity, 6.2, dt);

    // Flight pauses smoothly to a stop during hover transition
    const flightScale = Math.max(0, 1 - this.hoverFactor * 0.985);
    const totalSpeed = (IDLE_DRIFT_SPEED + this.velocity) * flightScale;

    this.progress += totalSpeed * dt;

    // Normalize excess speed (above idle) for dynamic vignette & waterfall depth FOV
    const extraSpeed = Math.abs(this.velocity) * flightScale;
    const targetNorm = Math.min(1, extraSpeed / 18.0);
    this.speedNormalized = damp(this.speedNormalized, targetNorm, 4.8, dt);

    return {
      progress: this.progress,
      velocity: totalSpeed,
      speedNormalized: this.speedNormalized,
      hoverFactor: this.hoverFactor,
      introProgress: this.introProgress,
      introDone: this.introDone,
    };
  }
}

export const HERO_CHAPTER_SEGMENT_LENGTH = 14;

export interface HeroChapterState {
  index: number;
  localT: number;
  opacity: number;
  translateY: number;
  scale: number;
}

/**
 * Maps continuous valley travel progress (positive or negative) to a seamless looping
 * editorial chapter index plus smooth compositor-friendly opacity, vertical drift, and scale.
 */
export function getHeroChapterState(
  progress: number,
  chapterCount: number,
  segmentLength = HERO_CHAPTER_SEGMENT_LENGTH
): HeroChapterState {
  const count = Math.max(1, Math.floor(chapterCount));
  const totalSpan = count * segmentLength;
  // Offset so progress = 0 lands squarely in Chapter 0's full-opacity plateau
  const shifted = progress + segmentLength * 0.24;
  const wrapped = ((shifted % totalSpan) + totalSpan) % totalSpan;

  const index = Math.min(count - 1, Math.floor(wrapped / segmentLength));
  const localT = (wrapped - index * segmentLength) / segmentLength;

  const fadeIn = smoothstep01(0.0, 0.14, localT);
  const fadeOut = 1 - smoothstep01(0.84, 1.0, localT);
  const opacity = fadeIn * fadeOut;

  // Gentle vertical float as the camera glides forward through each chapter
  let translateY = 0;
  if (localT < 0.14) {
    translateY = (1 - fadeIn) * 24;
  } else if (localT > 0.84) {
    translateY = -(1 - fadeOut) * 24;
  }

  // Whisper-subtle perspective scale matching forward valley movement
  const scale = 0.975 + localT * 0.045;

  return {
    index,
    localT,
    opacity,
    translateY,
    scale,
  };
}

/**
 * Computes dynamic nocturnal drizzle intensity in [0, 1] combining a gentle slow-breathing
 * valley weather cycle over time with subtle humid microclimate boosts in the gorge & sanctuary.
 */
export function getWeatherRainIntensity(z: number, elapsed: number): number {
  const u = getLoopU(z);
  // Slow organic atmospheric drizzle swell (~48s full breathing period, clearing completely across all 5 Cosmic stations!)
  const temporalWave =
    0.50 + 0.28 * Math.sin(elapsed * 0.13 + 0.65) + 0.10 * Math.cos(elapsed * 0.055);
  // Subtle microclimate humidity boost in the misty Cypress Gorge & Mirror Sanctuary Lake
  const gorgeMist = smoothstep01(0.105, 0.132, u) * (1 - smoothstep01(0.180, 0.215, u));
  const sanctuaryMist =
    smoothstep01(0.222, 0.260, u) * (1 - smoothstep01(0.335, 0.370, u));
  // Crystal-clear cloud-free air across the Aurora Borealis Fjord (Station 08), all 5 Cosmic Observatory stations, and serene Sakura Sunrise rebirth bridge
  const auroraClear = smoothstep01(0.486, 0.510, u) * (1 - smoothstep01(0.556, 0.578, u));
  const cosmosClear = smoothstep01(0.620, 0.646, u) * (1 - smoothstep01(0.958, 0.984, u));
  const sakuraDawnClear = Math.max(smoothstep01(0.954, 0.982, u), 1 - smoothstep01(0.018, 0.062, u));
  const clearSky = Math.max(auroraClear * 0.94, Math.max(cosmosClear * 0.94, sakuraDawnClear * 0.88));
  const raw = (temporalWave + gorgeMist * 0.14 + sanctuaryMist * 0.1) * (1 - clearSky);
  return Math.max(0.02, Math.min(0.92, raw));
}

export interface AtmospherePhase {
  /** Deep twilight blue-violet phase along upper headwaters & first drop */
  duskFactor: number;
  /** Starlit midnight phase across gorge & sanctuary lake */
  nightFactor: number;
  /** Warm twilight crimson-amber autumn maple & lavender valley phase (Station 06) */
  autumnFactor: number;
  /** Crisp alpine frost & glacial snow-sled valley phase (Station 07) */
  glacierFactor: number;
  /** Dedicated photorealistic Aurora Borealis Fjord phase right before Sunset (Station 08) */
  auroraFactor: number;
  /** Golden-crimson sunset lagoon phase (Station 09) */
  dawnFactor: number;
  /** Rosy cherry-blossom rebirth sunrise bridging Station 14 Galaxies back into Station 01 */
  sakuraSunriseFactor: number;
  /** Overall crystal-clear deep-space Universe Observatory weight spanning Stations 10..14 */
  cosmosFactor: number;
  /** Station 11 (Planetas): Ringed gas giant, ocean planet, Mars-like world & cratered moon */
  cosmosPlanets: number;
  /** Station 10 (Estrellas y Constelaciones): Dense spectral starfield & real astronomical constellations */
  cosmosStars: number;
  /** Station 12 (Nebulosas): Sweeping Carina/Orion H-alpha & O-III deep-space emission nebulae */
  cosmosNebulae: number;
  /** Station 13 (Meteoros): Active Perseid/Geminid meteor shower streaking across obsidian night sky */
  cosmosMeteors: number;
  /** Station 14 (Galaxias): Andromeda, Whirlpool & Sombrero deep-space spiral galaxies */
  cosmosGalaxies: number;
  /** Smoothly interpolated fog RGB matching the horizon gradient */
  fogR: number;
  fogG: number;
  fogB: number;
  /** Star & aurora visibility (1 at deep night, Aurora Fjord & cosmic stations, softly fading toward sunset & rosy sakura sunrise) */
  starVisibility: number;
}

/**
 * Evaluates the seamless 14-station periodic atmospheric cycle across the 1400-unit ecosystem:
 * - Stations 01..02: Twilight Sakura Dusk (u ~ 0.000..0.108)
 * - Stations 03..05: Starlit Midnight Gorge & Sanctuary (u ~ 0.108..0.346)
 * - Station 06: Autumn Maple & Twilight Lavender (u ~ 0.346..0.422)
 * - Station 07: Glacial Alpine Frost & Snow Sled (u ~ 0.422..0.494)
 * - Station 08: Boreal Aurora Fjord & Mirror Lake (u ~ 0.494..0.562)
 * - Station 09: Golden Sunset Lagoon & Setting Sun (u ~ 0.562..0.630)
 * - Stations 10..14: Extended 500u Deep-Space Cosmic Observatory (u ~ 0.630..1.000):
 *     10 Estrellas y Constelaciones -> 11 Planetas -> 12 Nebulosas -> 13 Meteoros -> 14 Galaxias
 */
export function getSunsetHorizonProgress(z: number): number {
  const u = getLoopU(z);
  // Smooth [0 -> 1] sunset progression across Station 09 (u = 0.564..0.630) as the Giant Sun sinks below the horizon
  return smoothstep01(0.564, 0.630, u);
}

export function getAtmospherePhase(z: number): AtmospherePhase {
  const u = getLoopU(z);
  const autumnFactor = Math.max(
    0,
    Math.min(1, smoothstep01(0.336, 0.362, u) * (1 - smoothstep01(0.410, 0.436, u)))
  );
  const glacierFactor = Math.max(
    0,
    Math.min(1, smoothstep01(0.414, 0.438, u) * (1 - smoothstep01(0.480, 0.502, u)))
  );
  const auroraFactor = Math.max(
    0,
    Math.min(1, smoothstep01(0.486, 0.508, u) * (1 - smoothstep01(0.550, 0.572, u)))
  );
  const dawnFactor = Math.max(
    0,
    Math.min(1, smoothstep01(0.556, 0.580, u) * (1 - smoothstep01(0.620, 0.642, u)))
  );

  // Extended 5-station Cosmic Observatory weights synced 1:1 with chapters 10..14:
  // Station 10: Starry Night & Real Constellations (emerges right as the sunset finishes hiding!)
  // Station 11: Planets (emerges slowly and gradually out of the starry night!)
  const cosmosFactor = Math.max(
    0,
    Math.min(1, smoothstep01(0.622, 0.644, u) * (1 - smoothstep01(0.958, 0.982, u)))
  );
  const cosmosStars = Math.max(
    0,
    Math.min(1, smoothstep01(0.624, 0.646, u) * (1 - smoothstep01(0.692, 0.714, u)))
  );
  const cosmosPlanets = Math.max(
    0,
    Math.min(1, smoothstep01(0.690, 0.714, u) * (1 - smoothstep01(0.764, 0.786, u)))
  );
  const cosmosNebulae = Math.max(
    0,
    Math.min(1, smoothstep01(0.762, 0.784, u) * (1 - smoothstep01(0.836, 0.858, u)))
  );
  const cosmosMeteors = Math.max(
    0,
    Math.min(1, smoothstep01(0.834, 0.856, u) * (1 - smoothstep01(0.906, 0.928, u)))
  );
  const cosmosGalaxies = Math.max(
    0,
    Math.min(1, smoothstep01(0.904, 0.926, u) * (1 - smoothstep01(0.958, 0.982, u)))
  );

  // Rosy Cherry-Blossom Sunrise Rebirth Bridge right after Station 14 Galaxies wrapping seamlessly into Station 01!
  const sakuraSunriseLate = smoothstep01(0.956, 0.982, u);
  const sakuraSunriseEarly = 1 - smoothstep01(0.018, 0.058, u);
  const sakuraSunriseFactor = Math.max(
    0,
    Math.min(1, Math.max(sakuraSunriseLate, sakuraSunriseEarly))
  );

  const duskEarly = 1 - smoothstep01(0.075, 0.145, u);
  const duskLate = smoothstep01(0.960, 0.992, u);
  const duskFactor = Math.max(
    0,
    Math.min(1, Math.max(duskEarly, duskLate) * (1 - dawnFactor) * (1 - cosmosFactor))
  );
  const nightFactor = Math.max(
    0,
    Math.min(
      1,
      1 -
        dawnFactor -
        sakuraSunriseFactor * 0.75 -
        duskFactor * 0.65 -
        autumnFactor * 0.45 -
        glacierFactor * 0.35 -
        auroraFactor * 0.25 -
        cosmosFactor * 0.4
    )
  );

  // Blend horizon fog smoothly across all terrestrial biomes into Aurora Fjord, Golden Sunset, and crystal-deep obsidian space
  let fogR = 0.014 + duskFactor * 0.016;
  let fogG = 0.022 + duskFactor * 0.012;
  let fogB = 0.044 + duskFactor * 0.028;

  // Warm plum-amber autumn twilight haze
  fogR = fogR * (1 - autumnFactor) + 0.068 * autumnFactor;
  fogG = fogG * (1 - autumnFactor) + 0.032 * autumnFactor;
  fogB = fogB * (1 - autumnFactor) + 0.064 * autumnFactor;

  // Crisp sapphire-ice glacial alpine mist
  fogR = fogR * (1 - glacierFactor) + 0.028 * glacierFactor;
  fogG = fogG * (1 - glacierFactor) + 0.056 * glacierFactor;
  fogB = fogB * (1 - glacierFactor) + 0.092 * glacierFactor;

  // Deep starry indigo-teal boreal fjord night air tinted faintly by overhead emerald-violet auroras
  fogR = fogR * (1 - auroraFactor) + 0.012 * auroraFactor;
  fogG = fogG * (1 - auroraFactor) + 0.032 * auroraFactor;
  fogB = fogB * (1 - auroraFactor) + 0.046 * auroraFactor;

  // Warm golden-crimson sunset horizon mist (deepening as the sun sinks toward the horizon)
  const sunsetSink = getSunsetHorizonProgress(z);
  fogR = fogR * (1 - dawnFactor) + (0.245 - sunsetSink * 0.085) * dawnFactor;
  fogG = fogG * (1 - dawnFactor) + (0.098 - sunsetSink * 0.042) * dawnFactor;
  fogB = fogB * (1 - dawnFactor) + (0.068 + sunsetSink * 0.018) * dawnFactor;

  // Ultra-clear deep-space obsidian cosmic horizon (subtle station tint: warm plum in Nebulae, midnight indigo in Meteors)
  const cosR = 0.005 + cosmosNebulae * 0.008;
  const cosG = 0.007 + cosmosStars * 0.003 + cosmosMeteors * 0.004;
  const cosB = 0.017 + cosmosStars * 0.006 + cosmosNebulae * 0.008;
  fogR = fogR * (1 - cosmosFactor) + cosR * cosmosFactor;
  fogG = fogG * (1 - cosmosFactor) + cosG * cosmosFactor;
  fogB = fogB * (1 - cosmosFactor) + cosB * cosmosFactor;

  // Soft blush-rose & pastel sakura morning mist during the Sakura Sunrise Rebirth bridge (Station 14 -> Station 01)
  fogR = fogR * (1 - sakuraSunriseFactor) + 0.195 * sakuraSunriseFactor;
  fogG = fogG * (1 - sakuraSunriseFactor) + 0.108 * sakuraSunriseFactor;
  fogB = fogB * (1 - sakuraSunriseFactor) + 0.145 * sakuraSunriseFactor;

  // Stars shine brightly through the translucent Aurora curtains and begin emerging again as the sunset sinks below the horizon
  const lateSunsetStarReveal = smoothstep01(0.68, 1.0, sunsetSink) * dawnFactor * 0.55;
  const starVisibility = Math.min(
    1.0,
    Math.max(
      0.02,
      1 -
        dawnFactor * 0.96 -
        sakuraSunriseFactor * 0.68 +
        lateSunsetStarReveal +
        auroraFactor * 0.45 +
        cosmosFactor * 0.55 +
        cosmosStars * 0.35
    )
  );

  return {
    duskFactor,
    nightFactor,
    autumnFactor,
    glacierFactor,
    auroraFactor,
    dawnFactor,
    sakuraSunriseFactor,
    cosmosFactor,
    cosmosPlanets,
    cosmosStars,
    cosmosNebulae,
    cosmosMeteors,
    cosmosGalaxies,
    fogR,
    fogG,
    fogB,
    starVisibility,
  };
}

const TEMPLE_LOOP_US = [0.066, 0.130, 0.276, 0.594];

/**
 * Computes smooth [0, 1] proximity to the Chinese pagodas and waterside pavilions
 * along the 1400-unit river loop (for distant bronze temple bells and warm water reflections).
 */
export function getTempleProximity(z: number): number {
  const u = getLoopU(z);
  let best = 0;
  for (let i = 0; i < TEMPLE_LOOP_US.length; i++) {
    let du = Math.abs(u - TEMPLE_LOOP_US[i]);
    if (du > 0.5) du = 1 - du;
    const prox = Math.exp(-(du * du) / (0.028 * 0.028));
    if (prox > best) best = prox;
  }
  return Math.max(0, Math.min(1, best));
}

