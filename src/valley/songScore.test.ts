import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SONG_BARS,
  SONG_BPM,
  SONG_HARMONY,
  SONG_TOTAL_STEPS,
  STEPS_PER_BAR,
  STEP_DURATION_SEC,
  computeBiomeMusicMix,
  getSongEventsForStep,
  midiToFreq,
} from './songScore';

test('midiToFreq converts standard pitches accurately', () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-6, 'A4 should equal 440 Hz');
  assert.ok(Math.abs(midiToFreq(57) - 220) < 1e-6, 'A3 should equal 220 Hz');
  assert.ok(Math.abs(midiToFreq(62) - 293.6648) < 0.01, 'D4 should equal ~293.66 Hz');
});

test('song score defines a complete 32-bar harmonic progression with valid timing', () => {
  assert.equal(SONG_BARS, 32);
  assert.equal(SONG_HARMONY.length, 32);
  assert.equal(SONG_TOTAL_STEPS, 32 * STEPS_PER_BAR);
  assert.ok(SONG_BPM >= 60 && SONG_BPM <= 90, 'tempo should remain serene and contemplative');
  assert.ok(STEP_DURATION_SEC > 0.3 && STEP_DURATION_SEC < 0.55);
  assert.equal(SONG_HARMONY[0].name, 'Dmaj9');
  assert.equal(SONG_HARMONY[31].name, 'Dmaj9', 'song should resolve cleanly home to Dmaj9');
});

test('getSongEventsForStep wraps seamlessly and schedules all 7 biome-adaptive instrument layers', () => {
  const bar0 = getSongEventsForStep(0);
  const bar0Wrapped = getSongEventsForStep(SONG_TOTAL_STEPS);
  assert.deepEqual(bar0, bar0Wrapped, 'song should loop seamlessly after 256 steps');

  const instrumentsSeen = new Set<string>();
  for (let step = 0; step < SONG_TOTAL_STEPS; step++) {
    const events = getSongEventsForStep(step);
    for (const ev of events) {
      instrumentsSeen.add(ev.instrument);
      assert.ok(ev.midi >= 30 && ev.midi <= 98, `midi ${ev.midi} should be in acoustic range`);
      assert.ok(ev.velocity > 0 && ev.velocity <= 1, 'velocity must stay bounded in (0, 1]');
      assert.ok(ev.durationSteps > 0, 'duration must be positive');
    }
  }

  assert.ok(instrumentsSeen.has('piano'), 'felt piano layer should be scheduled');
  assert.ok(instrumentsSeen.has('pad'), 'warm string pad layer should be scheduled');
  assert.ok(instrumentsSeen.has('guzheng'), 'guzheng harp layer should be scheduled');
  assert.ok(instrumentsSeen.has('flute'), 'bamboo flute melody should be scheduled');
  assert.ok(instrumentsSeen.has('celesta'), 'winter/starlight celesta layer should be scheduled');
  assert.ok(instrumentsSeen.has('cello'), 'warm autumn/sunset cello layer should be scheduled');
  assert.ok(instrumentsSeen.has('cosmicSynth'), 'deep-space cosmic synth layer should be scheduled');
});

test('computeBiomeMusicMix evolves instrumentation distinctively and smoothly across every biome', () => {
  const zero = {
    autumnFactor: 0,
    glacierFactor: 0,
    auroraFactor: 0,
    sunsetFactor: 0,
    cosmosFactor: 0,
    cosmosStars: 0,
    cosmosNebulae: 0,
    cosmosMeteors: 0,
    cosmosGalaxies: 0,
    sakuraSunriseFactor: 0,
  };

  const oriental = computeBiomeMusicMix(zero);
  const autumn = computeBiomeMusicMix({ ...zero, autumnFactor: 1 });
  const glacier = computeBiomeMusicMix({ ...zero, glacierFactor: 1 });
  const aurora = computeBiomeMusicMix({ ...zero, auroraFactor: 1 });
  const sunset = computeBiomeMusicMix({ ...zero, sunsetFactor: 1 });
  const cosmos = computeBiomeMusicMix({ ...zero, cosmosFactor: 1, cosmosGalaxies: 1 });
  const sakuraRebirth = computeBiomeMusicMix({ ...zero, sakuraSunriseFactor: 1 });

  // Stations 01..05: Oriental Piano + Guzheng + Flute lead
  assert.ok(oriental.guzheng > 0.9 && oriental.flute > 0.9 && oriental.cosmicSynth < 0.05);

  // Station 06: Autumn brings warm bowed Cello + soaring Flute
  assert.ok(autumn.cello > 1.0 && autumn.flute > 1.0 && autumn.celesta < 0.05);

  // Station 07: Glacier transforms into crystalline Celesta + sleigh bells, receding Guzheng/Flute
  assert.ok(glacier.celesta > 1.0 && glacier.sleighBells > 0.9 && glacier.guzheng < 0.15);

  // Station 08: Aurora Borealis Fjord blends shimmering Celesta + ethereal Cosmic Synth + lush Pad + spacious reverb
  assert.ok(
    aurora.celesta > 1.0 &&
      aurora.cosmicSynth > 0.7 &&
      aurora.pad > 1.05 &&
      aurora.reverbWet > oriental.reverbWet + 0.2
  );

  // Station 09: Sunset Lagoon swells with warm Cello + lush Pad
  assert.ok(sunset.cello > 1.1 && sunset.pad > 1.0);

  // Stations 10..14: Deep space shifts to Cosmic Synth + vast reverb, pulling back Guzheng/Flute
  assert.ok(
    cosmos.cosmicSynth > 1.1 &&
      cosmos.reverbWet > oriental.reverbWet + 0.25 &&
      cosmos.guzheng < 0.1 &&
      cosmos.flute < 0.1
  );

  // Sakura Sunrise Rebirth: Full joyous Piano + Guzheng + Flute + morning-dew Celesta + Fūrin wind chimes
  assert.ok(
    sakuraRebirth.piano > 1.0 &&
      sakuraRebirth.guzheng > 1.0 &&
      sakuraRebirth.celesta > 0.65 &&
      sakuraRebirth.windChimes > 0.9
  );
});
