import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SONG_BARS,
  SONG_BPM,
  SONG_HARMONY,
  SONG_TOTAL_STEPS,
  STEPS_PER_BAR,
  STEP_DURATION_SEC,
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

test('getSongEventsForStep wraps seamlessly and schedules piano, pad, guzheng, and flute layers', () => {
  const bar0 = getSongEventsForStep(0);
  const bar0Wrapped = getSongEventsForStep(SONG_TOTAL_STEPS);
  assert.deepEqual(bar0, bar0Wrapped, 'song should loop seamlessly after 256 steps');

  const instrumentsSeen = new Set<string>();
  for (let step = 0; step < SONG_TOTAL_STEPS; step++) {
    const events = getSongEventsForStep(step);
    for (const ev of events) {
      instrumentsSeen.add(ev.instrument);
      assert.ok(ev.midi >= 30 && ev.midi <= 96, `midi ${ev.midi} should be in acoustic range`);
      assert.ok(ev.velocity > 0 && ev.velocity <= 1, 'velocity must stay bounded in (0, 1]');
      assert.ok(ev.durationSteps > 0, 'duration must be positive');
    }
  }

  assert.ok(instrumentsSeen.has('piano'), 'felt piano layer should be scheduled');
  assert.ok(instrumentsSeen.has('pad'), 'warm string pad layer should be scheduled');
  assert.ok(instrumentsSeen.has('guzheng'), 'guzheng harp layer should be scheduled');
  assert.ok(instrumentsSeen.has('flute'), 'bamboo flute melody should be scheduled');
});
