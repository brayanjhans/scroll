export const VALLEY_LOOP_LENGTH = 720;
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
 * Rich multi-harmonic periodic river centerline X(z) over a vast 720-unit ecosystem,
 * ensuring distinct, sweeping organic river bends that never feel repetitive.
 */
export function getPathCenterX(z: number): number {
  const a = z * TWO_PI_OVER_LOOP;
  return (
    Math.sin(a) * 14.5 +
    Math.cos(a * 2.0 + 0.6) * 7.8 +
    Math.sin(a * 3.0 - 0.4) * 4.4 +
    Math.cos(a * 5.0 + 1.1) * 2.1
  );
}

export function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Normalized forward loop position u in [0, 1) as z decreases along the 720u ecosystem.
 */
export function getLoopU(z: number): number {
  const raw = -z / VALLEY_LOOP_LENGTH;
  return raw - Math.floor(raw);
}

/**
 * Vast 720-unit 6-biome canyon river elevation profile (110-unit total sheer vertical drop):
 * - u in [0.000, 0.165] (z:    0 -> -119): Zone 1 — Moonlit Rose & Pine Headwaters + Stone Arch Bridge (+110.0)
 * - u in [0.165, 0.177] (z: -119 -> -127): Zone 2 — Tier 1 Sheer Basalt Waterfall (-45.0u over 8.6u -> +65.0, ~83 deg!)
 * - u in [0.177, 0.360] (z: -127 -> -259): Zone 3 — Deep Cypress Gorge, Cliff Falls & Wooden Lantern Dock (+65.0)
 * - u in [0.360, 0.375] (z: -259 -> -270): Zone 4 — Tier 2 Colossal Abyssal Waterfall (-65.0u over 10.8u -> 0.0, ~84 deg!)
 * - u in [0.375, 0.690] (z: -270 -> -497): Zone 5 — Vast Mirror Sanctuary Lake, Lilies, Floating Lanterns & Rock Arch (0.0)
 * - u in [0.690, 0.985] (z: -497 -> -709): Zone 6 — Misty Highland Redwood & Wildflower River Ascent (0.0 -> +110.0)
 */
export function getCascadeElevation(z: number): number {
  const u = getLoopU(z);
  const drop1 = smoothstep01(0.165, 0.177, u);
  const drop2 = smoothstep01(0.36, 0.375, u);
  const climb = smoothstep01(0.69, 0.985, u);
  return 110.0 - 45.0 * drop1 - 65.0 * drop2 + 110.0 * climb;
}

/**
 * Positive steepness factor along the waterfall drops (0 on flat stretches, ~5.5-9.0+ on sheer vertical cliffs).
 */
export function getCascadeSlope(z: number): number {
  return Math.max(
    0,
    (getCascadeElevation(z + 1.0) - getCascadeElevation(z - 1.0)) * 0.5
  );
}

/**
 * Smooth waterfall-zone weight [0, 1] peaking across both sheer cliff waterfall plunges.
 */
export function getWaterfallZoneFactor(z: number): number {
  const u = getLoopU(z);
  const tier1 =
    smoothstep01(0.156, 0.167, u) * (1 - smoothstep01(0.176, 0.192, u));
  const tier2 =
    smoothstep01(0.35, 0.362, u) * (1 - smoothstep01(0.374, 0.394, u));
  return Math.max(tier1, tier2);
}

/**
 * Local water surface height following the upper river, sheer dual-tier waterfalls, mirror lagoon, and highland stream.
 */
export function getWaterSurfaceY(z: number): number {
  return getCascadeElevation(z) + WATER_LEVEL;
}

/**
 * Periodic basin weight [0, 1]: full navigable river across the headwaters, waterfalls, cypress gorge,
 * and vast mirror sanctuary lake, narrowing gracefully along a dry mossy wildflower ridge bend in Zone 6.
 */
export function getLakeBasinFactor(z: number): number {
  const u = getLoopU(z);
  const narrowCreek =
    smoothstep01(0.79, 0.84, u) * (1 - smoothstep01(0.89, 0.94, u));
  return 1.0 - narrowCreek * 0.42;
}

/**
 * Exact multi-octave terrain relief, monumental sheer two-tier waterfall cliffs (110u depth),
 * vast mirror sanctuary lake, and towering deep canyon gorge walls mirrored bit-for-bit in GLSL.
 */
export function getValleyHeight(x: number, z: number): number {
  const centerX = getPathCenterX(z);
  const dx = x - centerX;
  const absDx = Math.abs(dx);
  const u = getLoopU(z);

  const cascadeElev = getCascadeElevation(z);
  // Open starry sky over the upper headwaters & mirror lake, towering 54u basalt canyon walls inside the gorge!
  const gorgeWallBoost =
    smoothstep01(0.155, 0.195, u) * (1 - smoothstep01(0.45, 0.56, u));
  const lakeOpenness =
    smoothstep01(0.41, 0.48, u) * (1 - smoothstep01(0.64, 0.72, u));
  const bowlCoeff =
    0.023 + gorgeWallBoost * 0.028 - lakeOpenness * 0.009;
  const maxWallHeight = 28.0 + gorgeWallBoost * 26.0 - lakeOpenness * 6.0;
  const valleyBowl = Math.min(maxWallHeight, dx * dx * bowlCoeff);

  // Multi-octave organic hillside relief (terraces, basalt ledges, and mossy woodland knolls)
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

  const hillWave = (macroHills + microRelief) * slopeWeight + ridgeCrest;

  // Focused dramatic waterfall chutes vs wide cypress gorge & vast mirror sanctuary lake
  const wf1 =
    smoothstep01(0.158, 0.167, u) * (1 - smoothstep01(0.175, 0.186, u));
  const wf2 =
    smoothstep01(0.352, 0.362, u) * (1 - smoothstep01(0.373, 0.386, u));
  const isWaterfallZone = Math.max(wf1, wf2);
  const isMidGorge =
    smoothstep01(0.178, 0.21, u) * (1 - smoothstep01(0.335, 0.36, u));
  const isSanctuaryLake =
    smoothstep01(0.38, 0.43, u) * (1 - smoothstep01(0.64, 0.70, u));
  const troughWidthSq =
    40.0 - isWaterfallZone * 8.0 + isMidGorge * 24.0 + isSanctuaryLake * 68.0;

  const lakeFactor = getLakeBasinFactor(z);
  const troughMask = Math.exp(-(dx * dx) / troughWidthSq);
  const lakeCarve =
    lakeFactor *
    troughMask *
    (2.7 + isMidGorge * 0.6 + isSanctuaryLake * 1.4);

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
 * Expansive 720-unit ecosystem camera choreography:
 * - Glides calmly behind the wooden rowboat along the moonlit rose & pine headwaters, beneath the stone bridge.
 * - Delays descent slightly past both sheer cliff lips so the camera hovers out over the open 45u and 65u chasms,
 *   pitching steeply downward past the multi-layered waterfalls into the misty plunge pools below.
 * - Opens up wide across the mirror sanctuary lake, floating river lanterns, and giant natural rock arch.
 */
export function sampleCameraPath(progress: number): CameraSample {
  const z = -progress;
  const u = getLoopU(z);
  const lookZ = z - 16.0;

  // Follow the sweeping river centerline cleanly behind the boat
  const camX = getPathCenterX(z) * 0.92;
  const baseSurfaceY = Math.max(
    getWaterSurfaceY(z),
    getValleyHeight(camX, z)
  );

  // Delayed overhang elevation: camera hovers out over each 45u & 65u cliff brink BEFORE plunging down
  const camDrop1 = smoothstep01(0.171, 0.194, u);
  const camDrop2 = smoothstep01(0.367, 0.395, u);
  const camClimb = smoothstep01(0.69, 0.985, u);
  const delayedElev =
    110.0 - 45.0 * camDrop1 - 65.0 * camDrop2 + 110.0 * camClimb + WATER_LEVEL;

  const lip1 =
    smoothstep01(0.154, 0.169, u) * (1 - smoothstep01(0.184, 0.2, u));
  const lip2 =
    smoothstep01(0.348, 0.365, u) * (1 - smoothstep01(0.382, 0.402, u));
  const lipOverview = Math.max(lip1, lip2);

  const wf1 =
    smoothstep01(0.158, 0.17, u) * (1 - smoothstep01(0.184, 0.202, u));
  const wf2 =
    smoothstep01(0.352, 0.366, u) * (1 - smoothstep01(0.384, 0.404, u));
  const waterfallFactor = Math.max(wf1, wf2);

  // Upward canyon & sanctuary lake vista gaze to admire the stone arch, towering cliff falls, forest canopy & moonlit sky
  const vistaGaze =
    smoothstep01(0.205, 0.245, u) * (1 - smoothstep01(0.32, 0.35, u)) +
    smoothstep01(0.415, 0.47, u) * (1 - smoothstep01(0.63, 0.69, u)) * 0.85;

  const clearanceY = 3.1 + lipOverview * 3.6;
  const camY = Math.max(baseSurfaceY, delayedElev) + clearanceY;

  const lookX = getPathCenterX(lookZ) * 0.94;
  const lookSurfaceY = Math.max(
    getWaterSurfaceY(lookZ),
    getValleyHeight(lookX, lookZ)
  );
  const lookY =
    lookSurfaceY + 1.9 + vistaGaze * 3.2 - waterfallFactor * 6.8;

  const dxAhead = getPathCenterX(z - 6.0) - getPathCenterX(z + 6.0);
  const bank = Math.max(-0.08, Math.min(0.08, -dxAhead * 0.0065));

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
}

/**
 * Computes realistic water-buoyant pose for the wooden rowboat gliding ahead of the camera:
 * tracks the river centerline with organic sway, aligns yaw with the river tangent, pitches gently
 * with waves and waterfall descents, and rocks softly with each rowing stroke.
 */
export function sampleBoatPose(progress: number, elapsed: number): BoatPose {
  const leadDist = 11.4;
  const z = -(progress + leadDist);
  const zAhead = z - 3.2;

  // Subtle organic river-gliding lateral drift
  const swayX = Math.sin(elapsed * 0.42 + progress * 0.04) * 0.55;
  const x = getPathCenterX(z) * 0.94 + swayX;
  const xAhead = getPathCenterX(zAhead) * 0.94 + swayX * 0.85;

  const waterY = getWaterSurfaceY(z);
  const waterYAhead = getWaterSurfaceY(zAhead);
  const groundY = getValleyHeight(x, z);
  const surfaceY = Math.max(waterY, groundY);

  // Gentle hydrodynamic heave & wave bobbing
  const waveBob =
    Math.sin(elapsed * 1.9 + z * 0.25) * 0.055 +
    Math.cos(elapsed * 1.15 - z * 0.18) * 0.035;
  const y = surfaceY + 0.06 + waveBob;

  // Yaw aligned along the river tangent (boat bow points along -Z)
  const dx = xAhead - x;
  const dz = zAhead - z; // -3.2
  const yaw = Math.atan2(-dx, -dz);

  // Pitch responds naturally to river swells and smoothly tilts down on waterfall crests
  const rawSlope = (waterYAhead - waterY) / Math.abs(dz);
  const clampedSlope = Math.max(-0.62, Math.min(0.32, rawSlope));
  const wavePitch = Math.cos(elapsed * 1.7 + z * 0.22) * 0.028;
  const pitch = Math.atan(clampedSlope) * 0.72 + wavePitch;

  // Soft side-to-side buoyancy roll synchronized with calm rowing cadence
  const rowingPhase = elapsed * 1.45 + progress * 0.22;
  const roll =
    Math.sin(elapsed * 1.25 + z * 0.15) * 0.045 +
    Math.sin(rowingPhase) * 0.025;

  // Smoothly keep boat visible on all navigable waters and gently dim only on brief dry ridge sandbars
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

