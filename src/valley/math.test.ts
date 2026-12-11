import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VALLEY_LOOP_LENGTH,
  TOUCH_SCROLL_MULTIPLIER,
  IDLE_DRIFT_SPEED,
  HERO_CHAPTER_SEGMENT_LENGTH,
  createRng,
  getAtmospherePhase,
  getCascadeSlope,
  getPathCenterX,
  getTempleProximity,
  getValleyHeight,
  getWaterSurfaceY,
  getWeatherRainIntensity,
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
    if (!isSubmerged(cx + 28, -z)) {
      dryFlankPoints++;
    }
    const ridgeY = getValleyHeight(cx + 28, -z);
    assert.ok(
      ridgeY > getWaterSurfaceY(-z) + 3.5,
      `valley flanks at z=${z} should rise above water level`
    );
  }
  assert.ok(lakePoints > 420, 'valley loop should provide a continuous navigable river & sanctuary lake');
  assert.ok(dryFlankPoints > 420, 'valley flanks should form dry forested hillsides above water');
});

test('two-tier ballistic waterfall canyon drops 192 units smoothly with synchronized camera & boat plunge across 1400u 14-station ecosystem', () => {
  const upperCam = sampleCameraPath(26); // u ~ 0.019 (Station 01 upper headwaters +192)
  const tier1Plunge = sampleCameraPath(133.7); // u ~ 0.0955 (mid-plunge down 76u Tier 1 waterfall)
  const midBasin = sampleCameraPath(210); // u ~ 0.150 (Station 03 deep cypress gorge +116)
  const tier2Plunge = sampleCameraPath(284.9); // u ~ 0.2035 (mid-plunge down 116u Tier 2 abyss)
  const plungeLagoon = sampleCameraPath(393); // u ~ 0.281 (Station 05 vast mirror sanctuary lake 0.0)
  const auroraStation = sampleCameraPath(726); // u ~ 0.519 (Station 08 Aurora Borealis Fjord +192.0)
  const cosmicStation = sampleCameraPath(1126); // u ~ 0.804 (Cosmic Mirror Observatory +192.0)

  assert.equal(VALLEY_LOOP_LENGTH, 1400, 'ecosystem loop should span 1400 units across 14 stations');
  assert.ok(
    upperCam.y - midBasin.y > 72.0,
    'Tier 1 waterfall should drop ~76 units to the deep cypress gorge'
  );
  assert.ok(
    midBasin.y - plungeLagoon.y > 110.0,
    'Tier 2 colossal abyssal waterfall should plunge ~116 units into the mirror sanctuary lake'
  );
  assert.ok(
    upperCam.y - plungeLagoon.y > 186.0,
    'total two-tier cascade descent should exceed 186 units of vertical depth'
  );
  assert.ok(
    getCascadeSlope(-133.7) > 3.0 && getCascadeSlope(-284.9) > 3.5,
    'both monumental waterfall faces should be steep ballistic drops'
  );
  assert.ok(
    tier1Plunge.waterfallFactor > 0.7 && tier2Plunge.waterfallFactor > 0.7,
    'camera should enter synchronized waterfall plunge mode on both drops'
  );
  assert.ok(
    tier1Plunge.y > getWaterSurfaceY(tier1Plunge.z) + 7.5 &&
      tier2Plunge.y > getWaterSurfaceY(tier2Plunge.z) + 7.5,
    'camera should maintain generous clearance above water surface throughout both taller waterfall plunges'
  );
  assert.ok(
    tier1Plunge.lookY < tier1Plunge.y - 8.5 &&
      tier2Plunge.lookY < tier2Plunge.y - 8.5,
    'camera should pitch smoothly downward following the boat into both waterfall chasms'
  );
  assert.ok(
    Math.abs(getWaterSurfaceY(-726) - (192.0 - 0.35)) < 1e-6,
    'Station 08 Aurora Borealis Fjord lake should sit completely flat at +192.0 summit elevation'
  );
  assert.ok(
    auroraStation.lookY > auroraStation.y + 1.8,
    'camera in Station 08 Aurora Borealis Fjord should tilt gently upward to frame overhead curtains and lake reflections'
  );
  assert.ok(
    cosmicStation.lookY > cosmicStation.y + 3.5,
    'camera across the Cosmic Observatory stations should tilt gracefully upward toward the planets, stars, nebulae, meteors, and galaxies'
  );
  assert.ok(
    Math.abs(upperCam.bank) < 0.09,
    'normal river cruising should remain calm and steady without chaotic roll'
  );
});

test('rowboat kinematics stay buoyantly seated on calm water and dive nose-down with braced oars on waterfall plunges', () => {
  for (const progress of [0, 40, 210, 393, 526, 626, 726, 826, 1026, 1326]) {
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
  const plungePose = sampleBoatPose(126.5, 2.0);
  assert.ok(
    plungePose.plungeFactor > 0.65,
    'boat should engage plungeFactor > 0.65 during waterfall descent so oars brace cleanly'
  );
  assert.ok(
    plungePose.pitch < -0.40,
    'boat should tilt convincingly nose-down while descending the ballistic waterfall face'
  );
});

test('dynamic nocturnal drizzle weather stays smoothly bounded in [0, 1], varies over time, and clears across Aurora Fjord and all 5 Cosmic Observatory stations', () => {
  let minVal = 1;
  let maxVal = 0;
  for (let t = 0; t < 60; t += 3) {
    for (const z of [-26, -210, -393, -526, -626, -826]) {
      const intensity = getWeatherRainIntensity(z, t);
      assert.ok(
        intensity >= 0 && intensity <= 1,
        `rain intensity at z=${z}, t=${t} must stay in [0, 1]`
      );
      minVal = Math.min(minVal, intensity);
      maxVal = Math.max(maxVal, intensity);
    }
  }
  assert.ok(
    maxVal - minVal > 0.35,
    'weather intensity should breathe smoothly across light mist and active nocturnal drizzle'
  );
  const headwaters = getWeatherRainIntensity(-26, 4.0);
  const gorge = getWeatherRainIntensity(-210, 4.0);
  assert.ok(
    gorge > headwaters,
    'deep cypress gorge should receive a gentle microclimate drizzle boost'
  );
  for (const z of [-726, -926, -1026, -1126, -1226, -1326]) {
    assert.ok(
      getWeatherRainIntensity(z, 4.0) < 0.12,
      `aurora/cosmic station at z=${z} should have crystal-clear cloud-free skies`
    );
  }
});

test('atmosphere phase transitions smoothly across all 14 stations including Aurora Fjord before Sunset, 5 sequential cosmic chapters, and wraps seamlessly', () => {
  const dusk = getAtmospherePhase(-32); // u ~ 0.023 (Sakura Headwaters)
  const midnight = getAtmospherePhase(-393); // u ~ 0.281 (Mirror Sanctuary)
  const autumn = getAtmospherePhase(-526); // u ~ 0.376 (Station 06: Autumn Maple & Twilight Lavender)
  const glacier = getAtmospherePhase(-626); // u ~ 0.447 (Station 07: Glacial Frost Valley)
  const aurora = getAtmospherePhase(-726); // u ~ 0.519 (Station 08: Boreal Aurora Fjord right before Sunset)
  const dawn = getAtmospherePhase(-826); // u ~ 0.590 (Station 09: Golden Sunset Lagoon)

  const stars = getAtmospherePhase(-926); // Station 10: Estrellas y Constelaciones Reales
  const planets = getAtmospherePhase(-1026); // Station 11: Planetas
  const nebulae = getAtmospherePhase(-1126); // Station 12: Nebulosas
  const meteors = getAtmospherePhase(-1226); // Station 13: Meteoros
  const galaxies = getAtmospherePhase(-1326); // Station 14: Galaxias

  assert.ok(dusk.duskFactor > 0.65 && dusk.dawnFactor < 0.05, 'headwaters should open in deep dusk');
  assert.ok(
    midnight.nightFactor > 0.85 && midnight.starVisibility > 0.9,
    'sanctuary lake should rest in clear starlit midnight'
  );
  assert.ok(
    autumn.autumnFactor > 0.85 && autumn.glacierFactor < 0.05,
    'Station 06 should peak in warm twilight autumn maple atmosphere'
  );
  assert.ok(
    glacier.glacierFactor > 0.85 && glacier.autumnFactor < 0.05 && glacier.auroraFactor < 0.05,
    'Station 07 should peak in crisp alpine glacier atmosphere'
  );
  assert.ok(
    aurora.auroraFactor > 0.95 &&
      aurora.glacierFactor < 0.05 &&
      aurora.dawnFactor < 0.05 &&
      aurora.starVisibility > 0.95,
    'Station 08 should isolate the starry Boreal Aurora Fjord immediately before Golden Sunset'
  );
  assert.ok(
    dawn.dawnFactor > 0.9 &&
      dawn.auroraFactor < 0.05 &&
      dawn.fogR > midnight.fogR + 0.08 &&
      dawn.starVisibility < 0.45,
    'Station 09 should warm into golden misty sunset immediately after Aurora Fjord'
  );

  // Verify exact sequential order & separation of the 5 cosmic stations (10 Estrellas/Constelaciones -> 11 Planetas -> 12 Nebulosas -> 13 Meteoros -> 14 Galaxias)
  assert.ok(
    stars.cosmosFactor > 0.95 && stars.cosmosStars > 0.95 && stars.cosmosPlanets < 0.05,
    'Station 10 should isolate Estrellas y Constelaciones Reales immediately after sunset'
  );
  assert.ok(
    planets.cosmosFactor > 0.95 && planets.cosmosPlanets > 0.95 && planets.cosmosStars < 0.05 && planets.cosmosNebulae < 0.05,
    'Station 11 should isolate Planetas emerging after the starry night'
  );
  assert.ok(
    nebulae.cosmosFactor > 0.95 && nebulae.cosmosNebulae > 0.95 && nebulae.cosmosPlanets < 0.05 && nebulae.cosmosMeteors < 0.05,
    'Station 12 should isolate Nebulosas'
  );
  assert.ok(
    meteors.cosmosFactor > 0.95 && meteors.cosmosMeteors > 0.95 && nebulae.cosmosMeteors < 0.05 && meteors.cosmosGalaxies < 0.05,
    'Station 13 should isolate Meteoros'
  );
  assert.ok(
    galaxies.cosmosFactor > 0.95 && galaxies.cosmosGalaxies > 0.95 && galaxies.cosmosMeteors < 0.05,
    'Station 14 should isolate Galaxias'
  );

  // Verify 1:1 alignment with 14 motivational hero chapters (segment = 100)
  const seg = VALLEY_LOOP_LENGTH / 14;
  assert.equal(getHeroChapterState(726, 14, seg).index, 7);
  assert.equal(getHeroChapterState(826, 14, seg).index, 8);
  assert.equal(getHeroChapterState(926, 14, seg).index, 9);
  assert.equal(getHeroChapterState(1026, 14, seg).index, 10);
  assert.equal(getHeroChapterState(1126, 14, seg).index, 11);
  assert.equal(getHeroChapterState(1226, 14, seg).index, 12);
  assert.equal(getHeroChapterState(1326, 14, seg).index, 13);

  const a = getAtmospherePhase(-5);
  const b = getAtmospherePhase(-5 - VALLEY_LOOP_LENGTH);
  assert.ok(Math.abs(a.auroraFactor - b.auroraFactor) < 1e-6);
  assert.ok(Math.abs(a.dawnFactor - b.dawnFactor) < 1e-6);
  assert.ok(Math.abs(a.cosmosFactor - b.cosmosFactor) < 1e-6);
  assert.ok(Math.abs(a.cosmosGalaxies - b.cosmosGalaxies) < 1e-6);
  assert.ok(Math.abs(a.sakuraSunriseFactor - b.sakuraSunriseFactor) < 1e-6);
  assert.ok(Math.abs(a.fogR - b.fogR) < 1e-6);

  // Verify Bosque de Cerezos al Amanecer rebirth bridge sits cleanly right after Galaxies (14 -> 01)
  const rebirthLate = getAtmospherePhase(-1385); // u ~ 0.989
  const rebirthEarly = getAtmospherePhase(-10); // u ~ 0.007
  assert.ok(
    galaxies.sakuraSunriseFactor < 0.05,
    'Station 14 Galaxies should remain deep-space dark before Sakura Sunrise opens'
  );
  assert.ok(
    rebirthLate.sakuraSunriseFactor > 0.85 && rebirthEarly.sakuraSunriseFactor > 0.85,
    'Sakura Sunrise Rebirth bridge should glow warmly across the cycle wrap (u ~ 0.98..1.00 -> 0.00..0.02)'
  );
  assert.ok(
    rebirthLate.cosmosFactor < 0.15,
    'deep-space cosmos should recede cleanly as the Sakura Sunrise Rebirth bridge opens'
  );

  const nearTemple = getTempleProximity(-92.4); // u = 0.066
  const farTemple = getTempleProximity(-1126); // u = 0.804
  assert.ok(nearTemple > 0.9 && farTemple < 0.1);
});




