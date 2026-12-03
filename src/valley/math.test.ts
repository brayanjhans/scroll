import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VALLEY_LOOP_LENGTH,
  TOUCH_SCROLL_MULTIPLIER,
  HERO_CHAPTER_SEGMENT_LENGTH,
  createRng,
  getPathCenterX,
  getValleyHeight,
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
    state.progress > progressBeforeWheel + 1.5,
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
    touchState.velocity > 2.6,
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
  assert.ok(state.velocity > 2.0, 'idle drift should resume after unhover');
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

