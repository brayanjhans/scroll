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
 * Vast 720-unit 6-biome canyon river elevation profile (110-unit total waterfall descent):
 * - u in [0.000, 0.162] (z:    0 -> -117): Zone 1 — Moonlit Rose & Pine Headwaters + Stone Arch Bridge (+110.0)
 * - u in [0.162, 0.187] (z: -117 -> -135): Zone 2 — Tier 1 Sheer Basalt Waterfall (-45.0u over 18.0u -> +65.0, ~75 deg ballistic curve!)
 * - u in [0.187, 0.356] (z: -135 -> -256): Zone 3 — Deep Cypress Gorge, Cliff Falls, Stone Pillars & Wooden Lantern Dock (+65.0)
 * - u in [0.356, 0.386] (z: -256 -> -278): Zone 4 — Tier 2 Colossal Abyssal Waterfall (-65.0u over 21.6u -> 0.0, ~77.5 deg ballistic curve!)
 * - u in [0.386, 0.690] (z: -278 -> -497): Zone 5 — Vast Mirror Sanctuary Lake, Lilies, Glowing Mushrooms, Lanterns & Rock Arch (0.0)
 * - u in [0.690, 0.985] (z: -497 -> -709): Zone 6 — Misty Highland Redwood & Golden Autumn-Needle Ascent (0.0 -> +110.0)
 */
export function getCascadeElevation(z: number): number {
  const u = getLoopU(z);
  const drop1 = smoothstep01(0.158, 0.194, u);
  const drop2 = smoothstep01(0.352, 0.399, u);
  const climb = smoothstep01(0.69, 0.985, u);
  return 110.0 - 45.0 * drop1 - 65.0 * drop2 + 110.0 * climb;
}

/**
 * Positive steepness factor along the waterfall drops (0 on flat stretches, ~2.6-2.9 on ballistic drops).
 */
export function getCascadeSlope(z: number): number {
  return Math.max(
    0,
    (getCascadeElevation(z + 1.0) - getCascadeElevation(z - 1.0)) * 0.5
  );
}

/**
 * Smooth waterfall-zone weight [0, 1] peaking smoothly across both waterfall plunges.
 */
export function getWaterfallZoneFactor(z: number): number {
  const u = getLoopU(z);
  const tier1 =
    smoothstep01(0.148, 0.162, u) * (1 - smoothstep01(0.188, 0.204, u));
  const tier2 =
    smoothstep01(0.342, 0.356, u) * (1 - smoothstep01(0.393, 0.410, u));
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
    smoothstep01(0.152, 0.164, u) * (1 - smoothstep01(0.190, 0.204, u));
  const wf2 =
    smoothstep01(0.346, 0.358, u) * (1 - smoothstep01(0.395, 0.410, u));
  const isWaterfallZone = Math.max(wf1, wf2);
  const isMidGorge =
    smoothstep01(0.195, 0.222, u) * (1 - smoothstep01(0.332, 0.352, u));
  const isSanctuaryLake =
    smoothstep01(0.400, 0.442, u) * (1 - smoothstep01(0.64, 0.70, u));
  const troughWidthSq =
    40.0 - isWaterfallZone * 6.0 + isMidGorge * 24.0 + isSanctuaryLake * 68.0;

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

  // Synchronized 1:1 ballistic elevation tracking with a gentle crest poise (zero disorienting lag behind the boat)
  const camDrop1 = smoothstep01(0.159, 0.195, u);
  const camDrop2 = smoothstep01(0.353, 0.400, u);
  const camClimb = smoothstep01(0.69, 0.985, u);
  const camTrackElev =
    110.0 - 45.0 * camDrop1 - 65.0 * camDrop2 + 110.0 * camClimb + WATER_LEVEL;

  // Gentle brink peek lift right as you approach each waterfall crest
  const brinkPeek1 =
    smoothstep01(0.144, 0.160, u) * (1 - smoothstep01(0.172, 0.190, u));
  const brinkPeek2 =
    smoothstep01(0.338, 0.354, u) * (1 - smoothstep01(0.370, 0.392, u));
  const brinkPeek = Math.max(brinkPeek1, brinkPeek2);

  // Smooth plunge weight active from crest roll-over through splash-down recovery
  const wf1 =
    smoothstep01(0.148, 0.162, u) * (1 - smoothstep01(0.188, 0.204, u));
  const wf2 =
    smoothstep01(0.342, 0.356, u) * (1 - smoothstep01(0.393, 0.410, u));
  const waterfallFactor = Math.max(wf1, wf2);

  // Gentle upward vista gaze across the deep cypress gorge & mirror sanctuary lake
  const vistaGaze =
    smoothstep01(0.215, 0.255, u) * (1 - smoothstep01(0.32, 0.345, u)) +
    smoothstep01(0.425, 0.475, u) * (1 - smoothstep01(0.63, 0.69, u)) * 0.85;

  const clearanceY = 3.15 + brinkPeek * 1.65 + waterfallFactor * 0.95;
  const camY = Math.max(baseSurfaceY + 2.5, camTrackElev + clearanceY);

  // Smooth horizon-anchored downward plunge gaze (capped cleanly at ~-39 deg so the canyon cliffs & deep gorge stay ordered!)
  const lookDist = 16.0 - waterfallFactor * 3.0;
  const lookZ = z - lookDist;
  const lookX = getPathCenterX(lookZ) * 0.94;
  const lookWaterY = getWaterSurfaceY(lookZ);
  const lookSurfaceY = Math.max(lookWaterY, getValleyHeight(lookX, lookZ));

  const rawLookY = lookSurfaceY + 1.85 + vistaGaze * 2.9 - brinkPeek * 1.4;
  const minOrderedLookY = camY - lookDist * (0.42 + waterfallFactor * 0.42);
  const lookY = Math.max(minOrderedLookY, rawLookY);

  const dxAhead = getPathCenterX(z - 6.0) - getPathCenterX(z + 6.0);
  const bank = Math.max(-0.075, Math.min(0.075, -dxAhead * 0.006));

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
  const camPlunge = getWaterfallZoneFactor(camZ);
  // Draw smoothly closer during waterfall descent so the nose-diving boat stays heroically centered in the lower frame
  const leadDist = 11.2 - camPlunge * 4.4;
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
  const pitch = Math.max(-0.82, Math.min(0.28, rawPitch)) + wavePitch;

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

