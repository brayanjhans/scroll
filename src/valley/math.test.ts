import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VALLEY_LOOP_LENGTH,
  TOUCH_SCROLL_MULTIPLIER,
  IDLE_DRIFT_SPEED,
  HERO_CHAPTER_SEGMENT_LENGTH,
  createRng,
  getCascadeSlope,
  getPathCenterX,
  getValleyHeight,
  getWaterSurfaceY,
  isSubmerged,
  sampleBoatPose,
  sampleCameraPath,
  VirtualScroller,
  getHeroChapterState,
} from './math';
import { validateInquiryForm } from '../utils/inquiry';

test('valley terrain and centerline are seamless and periodic over VALLEY_LOOP_LENGTH', () => {
  for (const z of [-120, -45.3, 0, 31.7, 90]) {
    assert.ok(
      Math.abs(getPathCenterX(z) - getPathCenterX(z + VALLEY_LOOP_LENGTH)) <
        1e-9,
      'centerline should wrap seamlessly'
    );
    for (const x of [-18, -6, 0, 7.5, 22]) {
      assert.ok(
        Math.abs(
          getValleyHeight(x, z) - getValleyHeight(x, z + VALLEY_LOOP_LENGTH)
        ) < 1e-9,
        'terrain height should wrap seamlessly'
      );
    }
  }
});

test('valley slopes rise on both flanks relative to the centerline floor', () => {
  const z = -25;
  const cx = getPathCenterX(z);
  const floorY = getValleyHeight(cx, z);
  const leftSlopeY = getValleyHeight(cx - 16, z);
  const rightSlopeY = getValleyHeight(cx + 16, z);

  assert.ok(leftSlopeY > floorY + 2, 'left hillside should rise above floor');
  assert.ok(rightSlopeY > floorY + 2, 'right hillside should rise above floor');
});

test('camera spline stays safely above the valley floor at all points', () => {
  for (let p = 0; p < VALLEY_LOOP_LENGTH; p += 5) {
    const cam = sampleCameraPath(p);
    const groundY = getValleyHeight(cam.x, cam.z);
    assert.ok(
      cam.y > groundY + 1.8,
      `camera at progress=${p} should float above terrain`
    );
    assert.ok(cam.lookZ < cam.z, 'camera should look forward down the valley');
  }
});

test('VirtualScroller drifts forward when idle and responds to wheel and 20x touch', () => {
  const scroller = new VirtualScroller({ skipIntro: true });
  assert.equal(scroller.introDone, true);

  let state = scroller.step(0.05);
  assert.ok(state.progress > 0, 'idle drift should move forward');

  const progressBeforeWheel = state.progress;
  scroller.addWheelDelta(120);
  for (let i = 0; i < 10; i++) {
    state = scroller.step(0.03);
  }
  assert.ok(
    state.progress > progressBeforeWheel + 0.9,
    'wheel scroll should accelerate forward travel'
  );
  assert.ok(
    state.speedNormalized > 0.05,
    'fast scrolling should elevate speedNormalized for vignette'
  );

  // Touch multiplier check
  const touchScroller = new VirtualScroller({ skipIntro: true });
  touchScroller.addTouchDelta(10);
  assert.equal(TOUCH_SCROLL_MULTIPLIER, 20);
  const touchState = touchScroller.step(0.05);
  assert.ok(
    touchState.velocity > IDLE_DRIFT_SPEED,
    'touch drag with 20x multiplier should increase velocity'
  );
});

test('VirtualScroller hover transition eases flight to a near-stop and reverses smoothly', () => {
  const scroller = new VirtualScroller({ skipIntro: true });
  scroller.setHovered(true);
  let state = scroller.step(0.05);
  for (let i = 0; i < 40; i++) {
    state = scroller.step(0.05);
  }
  assert.ok(state.hoverFactor > 0.95, 'hoverFactor should ease toward 1');
  assert.ok(
    state.velocity < 0.25,
    'flight velocity should ease nearly to a stop while hovered'
  );

  scroller.setHovered(false);
  for (let i = 0; i < 40; i++) {
    state = scroller.step(0.05);
  }
  assert.ok(state.hoverFactor < 0.05, 'hoverFactor should ease back to 0');
  assert.ok(
    state.velocity > IDLE_DRIFT_SPEED * 0.85,
    'idle drift should resume after unhover'
  );
});

test('deterministic PRNG produces identical sequences for the same seed', () => {
  const a = createRng(42);
  const b = createRng(42);
  for (let i = 0; i < 10; i++) {
    assert.equal(a(), b());
  }
});

test('inquiry form validation catches empty/invalid fields and accepts valid input', () => {
  const empty = validateInquiryForm({ name: '', email: '', message: '' });
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.name);
  assert.ok(empty.errors.email);
  assert.ok(empty.errors.message);

  const badEmail = validateInquiryForm({
    name: 'Avery',
    email: 'not-an-email',
    message: 'Rewilding digital product studio site',
  });
  assert.equal(badEmail.valid, false);
  assert.ok(badEmail.errors.email);

  const good = validateInquiryForm({
    name: 'Avery Lin',
    email: 'avery@meadow.org',
    message: 'We would love to collaborate on a regenerative brand.',
  });
  assert.equal(good.valid, true);
  assert.deepEqual(good.errors, {});
});

test('getHeroChapterState starts cleanly on chapter 0 and transitions as progress advances', () => {
  const start = getHeroChapterState(0, 4);
  assert.equal(start.index, 0);
  assert.equal(start.opacity, 1);
  assert.equal(start.translateY, 0);

  // Advancing one full segment lands cleanly in chapter 1
  const chapter1 = getHeroChapterState(HERO_CHAPTER_SEGMENT_LENGTH, 4);
  assert.equal(chapter1.index, 1);
  assert.equal(chapter1.opacity, 1);

  // Near the boundary between chapter 0 and chapter 1, opacity fades softly
  const nearBoundary = getHeroChapterState(
    HERO_CHAPTER_SEGMENT_LENGTH * 0.72,
    4
  );
  assert.equal(nearBoundary.index, 0);
  assert.ok(nearBoundary.opacity < 0.7, 'opacity should fade out near boundary');
  assert.ok(nearBoundary.translateY < 0, 'departing copy should drift upward');

  // Looping all the way through 4 chapters wraps smoothly back to chapter 0
  const looped = getHeroChapterState(HERO_CHAPTER_SEGMENT_LENGTH * 4, 4);
  assert.equal(looped.index, 0);
  assert.equal(looped.opacity, 1);

  // Scrolling backward below 0 wraps cleanly to the last chapter
  const reversed = getHeroChapterState(-HERO_CHAPTER_SEGMENT_LENGTH, 4);
  assert.equal(reversed.index, 3);
  assert.equal(reversed.opacity, 1);
});

test('valley topography carves continuous navigable river & lake basins while rising into dry relief hills', () => {
  let lakePoints = 0;
  let dryFlankPoints = 0;
  for (let z = 0; z < VALLEY_LOOP_LENGTH; z += 2) {
    const cx = getPathCenterX(-z);
    if (isSubmerged(cx, -z)) {
      lakePoints++;
    }
    if (!isSubmerged(cx + 24, -z)) {
      dryFlankPoints++;
    }
    const ridgeY = getValleyHeight(cx + 24, -z);
    assert.ok(
      ridgeY > getWaterSurfaceY(-z) + 5,
      'valley flanks should rise well above water level'
    );
  }
  assert.ok(lakePoints > 300, 'valley loop should provide a continuous navigable river & sanctuary lake');
  assert.ok(dryFlankPoints > 300, 'valley flanks should form dry forested hillsides above water');
});

test('two-tier ballistic waterfall canyon drops 110 units smoothly with synchronized camera & boat plunge across 720u ecosystem', () => {
  const upperCam = sampleCameraPath(20); // u ~ 0.028 (Zone 1 upper headwaters +110)
  const tier1Plunge = sampleCameraPath(122.5); // u ~ 0.170 (mid-plunge down 45u Tier 1 waterfall)
  const midBasin = sampleCameraPath(195); // u ~ 0.271 (Zone 3 deep cypress gorge +65)
  const tier2Plunge = sampleCameraPath(263.5); // u ~ 0.366 (mid-plunge down 65u Tier 2 abyss)
  const plungeLagoon = sampleCameraPath(380); // u ~ 0.528 (Zone 5 vast mirror sanctuary lake 0.0)

  assert.equal(VALLEY_LOOP_LENGTH, 720, 'ecosystem loop should span 720 units');
  assert.ok(
    upperCam.y - midBasin.y > 42.0,
    'Tier 1 waterfall should drop ~45 units to the deep cypress gorge'
  );
  assert.ok(
    midBasin.y - plungeLagoon.y > 62.0,
    'Tier 2 colossal abyssal waterfall should plunge ~65 units into the mirror sanctuary lake'
  );
  assert.ok(
    upperCam.y - plungeLagoon.y > 106.0,
    'total two-tier cascade descent should exceed 106 units of vertical depth'
  );
  assert.ok(
    getCascadeSlope(-126.72) > 2.2 && getCascadeSlope(-270.36) > 2.5,
    'both waterfall faces should be steep ballistic drops (~69-71 deg)'
  );
  assert.ok(
    tier1Plunge.waterfallFactor > 0.7 && tier2Plunge.waterfallFactor > 0.7,
    'camera should enter synchronized waterfall plunge mode on both drops'
  );
  assert.ok(
    tier1Plunge.lookY < tier1Plunge.y - 8.0 &&
      tier2Plunge.lookY < tier2Plunge.y - 8.0,
    'camera should pitch smoothly downward following the boat into both waterfall chasms'
  );
  assert.ok(
    Math.abs(upperCam.bank) < 0.09,
    'normal river cruising should remain calm and steady without chaotic roll'
  );
});

test('rowboat kinematics stay buoyantly seated on calm water and dive nose-down with braced oars on waterfall plunges', () => {
  for (const progress of [0, 35, 195, 360, 480]) {
    const cam = sampleCameraPath(progress);
    const pose = sampleBoatPose(progress, 4.2);
    const waterY = getWaterSurfaceY(pose.z);

    assert.ok(
      pose.z < cam.z - 6 && pose.z > cam.z - 15,
      `boat at progress=${progress} should glide smoothly ahead of camera`
    );
    assert.ok(
      Math.abs(pose.y - waterY) < 0.45,
      `boat at progress=${progress} should sit buoyantly on water surface`
    );
    assert.ok(
      pose.visibleAlpha > 0.9,
      `boat at progress=${progress} should remain fully visible on navigable water`
    );
    assert.ok(
      Math.abs(pose.pitch) < 0.55 && Math.abs(pose.roll) < 0.15,
      'calm-water boat pitch and roll should remain smoothly bounded'
    );
  }

  // Verify realistic nose-down waterfall dive & oar bracing synchronization
  const plungePose = sampleBoatPose(120.0, 2.0);
  assert.ok(
    plungePose.plungeFactor > 0.65,
    'boat should engage plungeFactor > 0.65 during waterfall descent so oars brace cleanly'
  );
  assert.ok(
    plungePose.pitch < -0.42,
    'boat should tilt convincingly nose-down while descending the ballistic waterfall face'
  );
});




