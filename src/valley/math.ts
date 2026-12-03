export const VALLEY_LOOP_LENGTH = 160;
export const TWO_PI_OVER_LOOP = (Math.PI * 2) / VALLEY_LOOP_LENGTH;
export const TOUCH_SCROLL_MULTIPLIER = 20;
export const IDLE_DRIFT_SPEED = 2.6;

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
 * Periodic valley centerline X(z), repeating seamlessly every VALLEY_LOOP_LENGTH units.
 */
export function getPathCenterX(z: number): number {
  return (
    Math.sin(z * TWO_PI_OVER_LOOP) * 7.8 +
    Math.cos(z * TWO_PI_OVER_LOOP * 2.0) * 2.9
  );
}

/**
 * Exact terrain heightfield mirrored in GLSL vertex shaders so every wrapped
 * flower and leaf sits flush on the rolling night valley floor and ridges.
 */
export function getValleyHeight(x: number, z: number): number {
  const centerX = getPathCenterX(z);
  const dx = x - centerX;
  const absDx = Math.abs(dx);

  // Smooth canyon / meadow bowl rising on left and right slopes
  const valleyBowl = Math.min(22.0, dx * dx * 0.025);

  // Rolling organic hillside undulations (periodic in Z over VALLEY_LOOP_LENGTH)
  const slopeWeight = 0.22 + 0.78 * Math.min(1.0, absDx / 13.0);
  const hillWave =
    (Math.sin(x * 0.13 + z * TWO_PI_OVER_LOOP * 2.0) * 1.4 +
      Math.cos(x * 0.085 - z * TWO_PI_OVER_LOOP * 3.0) * 1.1) *
    slopeWeight;

  // Gentle floor elevation swell along the valley path
  const floorWave =
    Math.sin(z * TWO_PI_OVER_LOOP + 0.65) * 1.45 +
    Math.cos(z * TWO_PI_OVER_LOOP * 2.0) * 0.55;

  return floorWave + valleyBowl + hillWave;
}

export interface CameraSample {
  x: number;
  y: number;
  z: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  bank: number;
}

/**
 * Evaluates the camera spline position and look-at target for a given forward progress.
 */
export function sampleCameraPath(progress: number): CameraSample {
  const z = -progress;
  const lookZ = z - 14.0;

  const camX = getPathCenterX(z) * 0.86;
  const floorY = getValleyHeight(camX, z);
  const camY = floorY + 2.65 + Math.sin(z * TWO_PI_OVER_LOOP * 2.0) * 0.28;

  const lookX = getPathCenterX(lookZ) * 0.92;
  const lookFloorY = getValleyHeight(lookX, lookZ);
  const lookY = lookFloorY + 2.15;

  // Subtle natural roll/bank into valley curves
  const dxAhead = getPathCenterX(z - 4.0) - getPathCenterX(z + 4.0);
  const bank = Math.max(-0.08, Math.min(0.08, -dxAhead * 0.008));

  return {
    x: camX,
    y: camY,
    z,
    lookX,
    lookY,
    lookZ,
    bank,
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
 * Virtual scroller handling wheel inertia, 20x touch multiplier, gentle idle forward
 * drift, hover flight deceleration, and speed normalization for dynamic vignette.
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
    // Normalize typical 100px mouse wheel tick to a smooth forward/backward impulse
    const clamped = Math.max(-420, Math.min(420, deltaY));
    this.targetVelocity = Math.max(
      -34,
      Math.min(48, this.targetVelocity + clamped * 0.075)
    );
  }

  addTouchDelta(deltaY: number): void {
    // Prompt specifies 20x touch multiplier on virtual scroller
    const scaled = deltaY * TOUCH_SCROLL_MULTIPLIER * 0.018;
    const clamped = Math.max(-42, Math.min(54, scaled));
    this.targetVelocity = Math.max(
      -34,
      Math.min(54, this.targetVelocity + clamped)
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

    // Decay scroll impulse smoothly back toward 0
    this.targetVelocity = damp(this.targetVelocity, 0, 3.8, dt);
    this.velocity = damp(this.velocity, this.targetVelocity, 7.5, dt);

    // Flight pauses smoothly to a stop during hover transition
    const flightScale = Math.max(0, 1 - this.hoverFactor * 0.985);
    const totalSpeed = (IDLE_DRIFT_SPEED + this.velocity) * flightScale;

    this.progress += totalSpeed * dt;

    // Normalize excess speed (above idle) for dynamic vignette tightening
    const extraSpeed = Math.abs(this.velocity) * flightScale;
    const targetNorm = Math.min(1, extraSpeed / 22.0);
    this.speedNormalized = damp(this.speedNormalized, targetNorm, 5.5, dt);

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

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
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

