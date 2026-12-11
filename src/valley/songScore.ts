/**
 * Original 32-bar nocturnal acoustic composition ("Nocturno de los Cerezos")
 * in D Major / B Minor Pentatonic-Lydian (74 BPM, 8th-note resolution).
 *
 * Pure deterministic music theory & score lookup module (zero Web Audio side effects)
 * so every measure, chord voicing, melody phrase, and loop wrap can be unit-tested.
 */

export const SONG_BPM = 74;
export const STEPS_PER_BAR = 8; // 8th notes in 4/4
export const SONG_BARS = 32;
export const SONG_TOTAL_STEPS = SONG_BARS * STEPS_PER_BAR; // 256 steps (~103.8s full song cycle)
export const STEP_DURATION_SEC = 60 / SONG_BPM / 2; // ~0.4054s per 8th note

export type SongInstrument =
  | 'piano'
  | 'guzheng'
  | 'flute'
  | 'pad'
  | 'celesta'
  | 'cello'
  | 'cosmicSynth';

export interface SongNoteEvent {
  instrument: SongInstrument;
  midi: number;
  durationSteps: number;
  velocity: number; // 0..1
  pan?: number; // -1..1 stereo placement
}

export interface BiomeAudioFactors {
  autumnFactor: number;
  glacierFactor: number;
  auroraFactor?: number;
  sunsetFactor: number;
  cosmosFactor: number;
  cosmosStars: number;
  cosmosNebulae: number;
  cosmosMeteors: number;
  cosmosGalaxies: number;
  sakuraSunriseFactor: number;
}

export interface BiomeMusicMix {
  piano: number;
  guzheng: number;
  flute: number;
  pad: number;
  celesta: number;
  cello: number;
  cosmicSynth: number;
  reverbWet: number;
  sleighBells: number;
  windChimes: number;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/**
 * Pure biome-to-orchestration mixer that smoothly evolves instruments across the 14 stations
 * + Sakura Sunrise Rebirth bridge:
 * - Stations 01..05 (Oriental Headwaters / Gorge / Sanctuary): Felt Piano + Guzheng + Bamboo Flute
 * - Station 06 (Autumn Momiji): Lyrical Bamboo Flute + warm expressive Cello + Guzheng
 * - Station 07 (Glacial Sled): Crystalline Winter Celesta + lush Strings Pad + subtle sleigh bells
 * - Station 08 (Aurora Borealis Fjord): Shimmering Aurora Celesta + ethereal Cosmic Synth + lush Nordic Pad + soft Piano
 * - Station 09 (Sunset Lagoon): Deep warm Cello + golden-hour Pad + Felt Piano
 * - Stations 10..14 (Cosmic Lake & Deep Space): Ethereal Cosmic Synth + long-reverb Piano + starry Celesta
 * - Sakura Sunrise Rebirth (end 14 -> 01): Radiant Piano + Guzheng + Flute + morning-dew Celesta + Fūrin chimes
 */
export function computeBiomeMusicMix(factors: BiomeAudioFactors): BiomeMusicMix {
  const autumn = clamp01(factors.autumnFactor);
  const glacier = clamp01(factors.glacierFactor);
  const aurora = clamp01(factors.auroraFactor ?? 0);
  const sunset = clamp01(factors.sunsetFactor);
  const cosmos = clamp01(factors.cosmosFactor);
  const stars = clamp01(factors.cosmosStars);
  const nebulae = clamp01(factors.cosmosNebulae);
  const meteors = clamp01(factors.cosmosMeteors);
  const galaxies = clamp01(factors.cosmosGalaxies);
  const sakura = clamp01(factors.sakuraSunriseFactor);

  // Remaining weight defaults to the signature moonlit oriental river ensemble (Stations 01..05)
  const specialPeak = Math.max(autumn, glacier, aurora, sunset, cosmos, sakura);
  const oriental = clamp01(1 - specialPeak);
  const totalW = Math.max(0.0001, oriental + autumn + glacier + aurora + sunset + cosmos + sakura);

  const wOri = oriental / totalW;
  const wAut = autumn / totalW;
  const wGla = glacier / totalW;
  const wAur = aurora / totalW;
  const wSun = sunset / totalW;
  const wCos = cosmos / totalW;
  const wSak = sakura / totalW;

  const cosmosSparkle = Math.max(stars, meteors);
  const cosmosGrand = Math.max(nebulae, galaxies);

  const piano =
    wOri * 1.0 +
    wAut * 0.88 +
    wGla * 0.72 +
    wAur * 0.88 +
    wSun * 1.04 +
    wCos * 0.80 +
    wSak * 1.08;

  const guzheng =
    wOri * 1.02 +
    wAut * 0.74 +
    wGla * 0.08 +
    wAur * 0.14 +
    wSun * 0.30 +
    wCos * 0.04 +
    wSak * 1.12;

  const flute =
    wOri * 1.0 +
    wAut * 1.14 +
    wGla * 0.14 +
    wAur * 0.36 +
    wSun * 0.46 +
    wCos * 0.04 +
    wSak * 1.06;

  const pad =
    wOri * 0.72 +
    wAut * 0.88 +
    wGla * 1.10 +
    wAur * 1.14 +
    wSun * 1.14 +
    wCos * 0.86 +
    wSak * 0.86;

  const celesta =
    wOri * 0.06 +
    wAut * 0.0 +
    wGla * 1.18 +
    wAur * 1.06 +
    wSun * 0.04 +
    wCos * (0.58 + cosmosSparkle * 0.48) +
    wSak * 0.74;

  const cello =
    wOri * 0.14 +
    wAut * 1.08 +
    wGla * 0.40 +
    wAur * 0.44 +
    wSun * 1.22 +
    wCos * (0.20 + galaxies * 0.24) +
    wSak * 0.32;

  const cosmicSynth =
    wOri * 0.0 +
    wAut * 0.0 +
    wGla * 0.16 +
    wAur * 0.78 +
    wSun * 0.08 +
    wCos * (1.12 + cosmosGrand * 0.20) +
    wSak * 0.18;

  const reverbWet =
    wOri * 0.46 +
    wAut * 0.54 +
    wGla * 0.62 +
    wAur * 0.70 +
    wSun * 0.58 +
    wCos * 0.76 +
    wSak * 0.54;

  return {
    piano,
    guzheng,
    flute,
    pad,
    celesta,
    cello,
    cosmicSynth,
    reverbWet,
    sleighBells: glacier,
    windChimes: sakura,
  };
}

export interface BarHarmony {
  name: string;
  bassMidi: number;
  padMidis: number[]; // warm sustained string/cello chord tones
  arpeggioMidis: number[]; // 8-step broken-chord pattern for felt piano / guzheng
}

/**
 * Standard equal-temperament MIDI note number to Hz conversion (A4 = 69 = 440 Hz).
 */
export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Reusable harmonic chord voicings in D Major / B Minor Pentatonic-Lydian
const CHORD_DMAJ9: BarHarmony = {
  name: 'Dmaj9',
  bassMidi: 38, // D2
  padMidis: [50, 57, 61, 66], // D3 A3 C#4 F#4
  arpeggioMidis: [50, 57, 62, 66, 69, 66, 64, 57], // D3 A3 D4 F#4 A4 F#4 E4 A3
};

const CHORD_BM9: BarHarmony = {
  name: 'Bm9',
  bassMidi: 35, // B1
  padMidis: [47, 54, 57, 61], // B2 F#3 A3 C#4
  arpeggioMidis: [47, 54, 59, 61, 66, 62, 61, 54], // B2 F#3 B3 C#4 F#4 D4 C#4 F#3
};

const CHORD_GMAJ7: BarHarmony = {
  name: 'Gmaj7',
  bassMidi: 43, // G2
  padMidis: [43, 50, 59, 66], // G2 D3 B3 F#4
  arpeggioMidis: [43, 50, 55, 59, 66, 62, 59, 50], // G2 D3 G3 B3 F#4 D4 B3 D3
};

const CHORD_A9SUS4: BarHarmony = {
  name: 'A9sus4',
  bassMidi: 45, // A2
  padMidis: [45, 52, 59, 62], // A2 E3 B3 D4
  arpeggioMidis: [45, 52, 57, 59, 64, 62, 59, 52], // A2 E3 A3 B3 E4 D4 B3 E3
};

const CHORD_A_OVER_G: BarHarmony = {
  name: 'A/G',
  bassMidi: 43, // G2
  padMidis: [45, 52, 57, 61], // A2 E3 A3 C#4
  arpeggioMidis: [43, 52, 57, 61, 64, 61, 57, 52],
};

const CHORD_FSM7: BarHarmony = {
  name: 'F#m7',
  bassMidi: 42, // F#2
  padMidis: [42, 49, 57, 61], // F#2 C#3 A3 C#4
  arpeggioMidis: [42, 49, 54, 57, 61, 57, 54, 49],
};

const CHORD_EM9: BarHarmony = {
  name: 'Em9',
  bassMidi: 40, // E2
  padMidis: [40, 47, 55, 62], // E2 B2 G3 D4
  arpeggioMidis: [40, 47, 52, 55, 62, 59, 55, 47],
};

const CHORD_D_OVER_FS: BarHarmony = {
  name: 'D/F#',
  bassMidi: 42, // F#2
  padMidis: [42, 50, 57, 62], // F#2 D3 A3 D4
  arpeggioMidis: [42, 50, 57, 62, 66, 62, 57, 50],
};

const CHORD_A_MAJ: BarHarmony = {
  name: 'Aadd9',
  bassMidi: 45, // A2
  padMidis: [45, 52, 57, 61], // A2 E3 A3 C#4
  arpeggioMidis: [45, 52, 57, 61, 64, 61, 59, 52],
};

/**
 * 32-bar harmonic progression spanning 4 distinct atmospheric chapters:
 * - Bars 0..7:   Section A — Moonlit Headwaters (Felt Piano + Guzheng theme)
 * - Bars 8..15:  Section B — Cherry Blossom Breeze (Lyrical Bamboo Flute Dizi enters)
 * - Bars 16..23: Section C — Sanctuary Lake Reflections (Emotional bridge + Guzheng cascades)
 * - Bars 24..31: Section D — Golden Dawn Ascent (Tender resolution back to Dmaj9)
 */
export const SONG_HARMONY: BarHarmony[] = [
  // Section A (0..7)
  CHORD_DMAJ9,
  CHORD_BM9,
  CHORD_GMAJ7,
  CHORD_A9SUS4,
  CHORD_DMAJ9,
  CHORD_FSM7,
  CHORD_GMAJ7,
  CHORD_A_MAJ,

  // Section B (8..15)
  CHORD_BM9,
  CHORD_FSM7,
  CHORD_GMAJ7,
  CHORD_D_OVER_FS,
  CHORD_EM9,
  CHORD_A9SUS4,
  CHORD_DMAJ9,
  CHORD_A_MAJ,

  // Section C (16..23)
  CHORD_GMAJ7,
  CHORD_A_OVER_G,
  CHORD_FSM7,
  CHORD_BM9,
  CHORD_EM9,
  CHORD_A9SUS4,
  CHORD_DMAJ9,
  CHORD_FSM7,

  // Section D (24..31)
  CHORD_BM9,
  CHORD_GMAJ7,
  CHORD_DMAJ9,
  CHORD_A9SUS4,
  CHORD_GMAJ7,
  CHORD_EM9,
  CHORD_A9SUS4,
  CHORD_DMAJ9,
];

interface PhraseNote {
  step: number; // absolute 8th-note step 0..255
  midi: number;
  dur: number; // duration in 8th-note steps
  vel: number;
}

// Expressive Guzheng / Harp melodic motif (shimmers across Section A, sparkles in C & D)
const GUZHENG_MELODY: PhraseNote[] = [
  // Section A — serene opening pentatonic theme
  { step: 0, midi: 78, dur: 3, vel: 0.68 },  // F#5
  { step: 3, midi: 76, dur: 2, vel: 0.62 },  // E5
  { step: 5, midi: 74, dur: 3, vel: 0.66 },  // D5
  { step: 8, midi: 73, dur: 3, vel: 0.62 },  // C#5
  { step: 11, midi: 74, dur: 2, vel: 0.60 }, // D5
  { step: 13, midi: 69, dur: 3, vel: 0.64 }, // A4
  { step: 16, midi: 71, dur: 3, vel: 0.66 }, // B4
  { step: 19, midi: 74, dur: 2, vel: 0.62 }, // D5
  { step: 21, midi: 78, dur: 3, vel: 0.72 }, // F#5
  { step: 24, midi: 76, dur: 6, vel: 0.66 }, // E5

  { step: 32, midi: 81, dur: 3, vel: 0.72 }, // A5
  { step: 35, midi: 78, dur: 2, vel: 0.66 }, // F#5
  { step: 37, midi: 76, dur: 3, vel: 0.64 }, // E5
  { step: 40, midi: 73, dur: 3, vel: 0.60 }, // C#5
  { step: 43, midi: 76, dur: 2, vel: 0.62 }, // E5
  { step: 45, midi: 74, dur: 3, vel: 0.64 }, // D5
  { step: 48, midi: 71, dur: 3, vel: 0.66 }, // B4
  { step: 51, midi: 74, dur: 2, vel: 0.64 }, // D5
  { step: 53, midi: 76, dur: 3, vel: 0.66 }, // E5
  { step: 56, midi: 76, dur: 4, vel: 0.62 }, // E5
  { step: 60, midi: 73, dur: 4, vel: 0.56 }, // C#5

  // Sparkling pentatonic Guzheng flourishes answering the Bamboo Flute in Section B
  { step: 70, midi: 81, dur: 2, vel: 0.50 },
  { step: 71, midi: 78, dur: 2, vel: 0.48 },
  { step: 72, midi: 74, dur: 3, vel: 0.54 },
  { step: 94, midi: 74, dur: 2, vel: 0.48 },
  { step: 95, midi: 78, dur: 2, vel: 0.52 },
  { step: 96, midi: 81, dur: 4, vel: 0.56 },
  { step: 118, midi: 76, dur: 2, vel: 0.50 },
  { step: 119, midi: 78, dur: 2, vel: 0.52 },
  { step: 120, midi: 81, dur: 4, vel: 0.58 },

  // Section C — cascading waterfall-like Guzheng pentatonic sparkles
  { step: 128, midi: 78, dur: 2, vel: 0.64 },
  { step: 130, midi: 81, dur: 2, vel: 0.66 },
  { step: 132, midi: 83, dur: 4, vel: 0.70 }, // B5
  { step: 136, midi: 81, dur: 2, vel: 0.64 },
  { step: 138, midi: 78, dur: 2, vel: 0.62 },
  { step: 140, midi: 76, dur: 4, vel: 0.64 },
  { step: 148, midi: 78, dur: 2, vel: 0.60 },
  { step: 150, midi: 81, dur: 2, vel: 0.64 },
  { step: 152, midi: 86, dur: 4, vel: 0.72 }, // D6
  { step: 156, midi: 83, dur: 2, vel: 0.64 },
  { step: 158, midi: 81, dur: 2, vel: 0.62 },
  { step: 168, midi: 76, dur: 2, vel: 0.60 },
  { step: 170, midi: 78, dur: 2, vel: 0.62 },
  { step: 172, midi: 81, dur: 4, vel: 0.66 },
  { step: 184, midi: 78, dur: 3, vel: 0.62 },
  { step: 187, midi: 76, dur: 2, vel: 0.58 },
  { step: 189, midi: 74, dur: 3, vel: 0.60 },

  // Section D — delicate dawn farewell echoes
  { step: 196, midi: 78, dur: 4, vel: 0.56 },
  { step: 204, midi: 74, dur: 4, vel: 0.54 },
  { step: 212, midi: 78, dur: 3, vel: 0.58 },
  { step: 215, midi: 81, dur: 3, vel: 0.60 },
  { step: 224, midi: 78, dur: 4, vel: 0.56 },
  { step: 232, midi: 76, dur: 4, vel: 0.52 },
  { step: 240, midi: 74, dur: 4, vel: 0.50 },
  { step: 244, midi: 73, dur: 4, vel: 0.48 },
  { step: 248, midi: 74, dur: 8, vel: 0.62 }, // D5 final gentle chime
];

// Expressive Chinese Bamboo Flute (Dizi) lyrical soaring theme (Sections B, C & tender D)
const FLUTE_MELODY: PhraseNote[] = [
  // Section B (Bars 8..15) — yearning lyrical melody
  { step: 64, midi: 74, dur: 4, vel: 0.72 },  // D5
  { step: 68, midi: 76, dur: 2, vel: 0.68 },  // E5
  { step: 70, midi: 78, dur: 4, vel: 0.78 },  // F#5
  { step: 74, midi: 76, dur: 2, vel: 0.66 },  // E5
  { step: 76, midi: 73, dur: 4, vel: 0.70 },  // C#5

  { step: 80, midi: 71, dur: 4, vel: 0.72 },  // B4
  { step: 84, midi: 74, dur: 2, vel: 0.70 },  // D5
  { step: 86, midi: 78, dur: 4, vel: 0.80 },  // F#5
  { step: 90, midi: 81, dur: 4, vel: 0.84 },  // A5
  { step: 94, midi: 78, dur: 2, vel: 0.70 },  // F#5

  { step: 96, midi: 76, dur: 4, vel: 0.74 },  // E5
  { step: 100, midi: 74, dur: 2, vel: 0.68 }, // D5
  { step: 102, midi: 71, dur: 2, vel: 0.66 }, // B4
  { step: 104, midi: 76, dur: 6, vel: 0.76 }, // E5
  { step: 112, midi: 78, dur: 6, vel: 0.80 }, // F#5
  { step: 120, midi: 76, dur: 6, vel: 0.70 }, // E5

  // Section C (Bars 16..23) — soaring emotional bridge climax
  { step: 128, midi: 71, dur: 3, vel: 0.74 }, // B4
  { step: 131, midi: 74, dur: 3, vel: 0.78 }, // D5
  { step: 134, midi: 78, dur: 4, vel: 0.84 }, // F#5
  { step: 138, midi: 81, dur: 4, vel: 0.88 }, // A5
  { step: 142, midi: 78, dur: 2, vel: 0.76 }, // F#5
  { step: 144, midi: 81, dur: 4, vel: 0.86 }, // A5
  { step: 148, midi: 83, dur: 4, vel: 0.90 }, // B5 (emotional peak)
  { step: 152, midi: 86, dur: 4, vel: 0.92 }, // D6 (soaring dawn apex!)
  { step: 156, midi: 83, dur: 2, vel: 0.82 }, // B5
  { step: 158, midi: 81, dur: 2, vel: 0.78 }, // A5

  { step: 160, midi: 78, dur: 4, vel: 0.78 }, // F#5
  { step: 164, midi: 76, dur: 2, vel: 0.74 }, // E5
  { step: 166, midi: 74, dur: 2, vel: 0.72 }, // D5
  { step: 168, midi: 76, dur: 6, vel: 0.76 }, // E5
  { step: 176, midi: 78, dur: 6, vel: 0.82 }, // F#5
  { step: 184, midi: 73, dur: 6, vel: 0.70 }, // C#5

  // Section D (Bars 24..31) — tender floating dawn resolution
  { step: 192, midi: 74, dur: 4, vel: 0.66 }, // D5
  { step: 196, midi: 73, dur: 4, vel: 0.62 }, // C#5
  { step: 200, midi: 71, dur: 6, vel: 0.64 }, // B4
  { step: 208, midi: 69, dur: 6, vel: 0.62 }, // A4
  { step: 216, midi: 76, dur: 6, vel: 0.64 }, // E5
  { step: 224, midi: 74, dur: 6, vel: 0.66 }, // D5
  { step: 232, midi: 71, dur: 4, vel: 0.58 }, // B4
  { step: 236, midi: 74, dur: 4, vel: 0.60 }, // D5
  { step: 240, midi: 76, dur: 6, vel: 0.60 }, // E5
  { step: 248, midi: 74, dur: 8, vel: 0.64 }, // D5 serene home note
];

// Pre-indexed maps for O(1) zero-GC step lookup during real-time audio scheduling
const guzhengByStep = new Map<number, PhraseNote[]>();
for (const n of GUZHENG_MELODY) {
  const arr = guzhengByStep.get(n.step) ?? [];
  arr.push(n);
  guzhengByStep.set(n.step, arr);
}

const fluteByStep = new Map<number, PhraseNote[]>();
for (const n of FLUTE_MELODY) {
  const arr = fluteByStep.get(n.step) ?? [];
  arr.push(n);
  fluteByStep.set(n.step, arr);
}

/**
 * Returns all scheduled musical events for a given 8th-note step (wraps cleanly modulo 256).
 */
export function getSongEventsForStep(rawStep: number): SongNoteEvent[] {
  const step = ((rawStep % SONG_TOTAL_STEPS) + SONG_TOTAL_STEPS) % SONG_TOTAL_STEPS;
  const barIndex = Math.floor(step / STEPS_PER_BAR);
  const stepInBar = step % STEPS_PER_BAR;
  const harmony = SONG_HARMONY[barIndex];
  const events: SongNoteEvent[] = [];

  // 1. Warm cello/string harmonic pad & deep felt-piano bass on beat 1 of each bar
  if (stepInBar === 0) {
    events.push({
      instrument: 'piano',
      midi: harmony.bassMidi,
      durationSteps: 7.5,
      velocity: 0.58,
      pan: -0.18,
    });
    // Soft sustained chord pad notes breathing gently across the bar
    for (let i = 0; i < harmony.padMidis.length; i++) {
      events.push({
        instrument: 'pad',
        midi: harmony.padMidis[i],
        durationSteps: 8.2,
        velocity: i === 0 ? 0.42 : 0.30,
        pan: (i - 1.5) * 0.25,
      });
    }
  }

  // 2. Flowing felt-piano broken-chord arpeggio (gentle dynamic shaping across the bar)
  const arpMidi = harmony.arpeggioMidis[stepInBar];
  const barAccent =
    stepInBar === 0
      ? 0.56
      : stepInBar === 4
      ? 0.50
      : stepInBar % 2 === 0
      ? 0.42
      : 0.34;
  // Slightly gentler piano texture during bars 28..31 for serene dawn breathing room
  const sectionGain = barIndex >= 28 ? 0.84 : barIndex >= 16 && barIndex < 24 ? 1.08 : 1.0;
  // Skip every other weak 8th on the final resolving bar so the final Dmaj9 rings purely
  if (!(barIndex === 31 && stepInBar >= 5)) {
    events.push({
      instrument: 'piano',
      midi: arpMidi,
      durationSteps: stepInBar === 0 || stepInBar === 4 ? 3.5 : 2.6,
      velocity: Math.min(0.85, barAccent * sectionGain),
      pan: -0.28 + (stepInBar / 7) * 0.56,
    });
  }

  // 3. Delicate plucked Guzheng harp melody & sparkling flourishes
  const guzNotes = guzhengByStep.get(step);
  if (guzNotes) {
    for (const g of guzNotes) {
      events.push({
        instrument: 'guzheng',
        midi: g.midi,
        durationSteps: g.dur + 2.5,
        velocity: g.vel,
        pan: 0.32,
      });
    }
  }

  // 4. Expressive Bamboo Flute (Dizi) lyrical lead melody
  const fluteNotes = fluteByStep.get(step);
  if (fluteNotes) {
    for (const f of fluteNotes) {
      events.push({
        instrument: 'flute',
        midi: f.midi,
        durationSteps: f.dur,
        velocity: f.vel,
        pan: -0.14,
      });
    }
  }

  // 5. Crystalline Winter / Dawn / Starlight Celesta (high-register glistening bell tones)
  if (stepInBar === 0 || stepInBar === 2 || stepInBar === 4 || stepInBar === 6 || (stepInBar === 7 && barIndex % 2 === 1)) {
    const baseArp = harmony.arpeggioMidis[stepInBar];
    // Transpose into sparkling high register (C5..D6)
    const celestaMidi = baseArp < 60 ? baseArp + 24 : baseArp + 12;
    events.push({
      instrument: 'celesta',
      midi: celestaMidi,
      durationSteps: stepInBar === 0 || stepInBar === 4 ? 4.2 : 2.8,
      velocity: stepInBar === 0 ? 0.54 : stepInBar === 4 ? 0.48 : 0.38,
      pan: -0.35 + (stepInBar / 7) * 0.70,
    });
  }

  // 6. Warm Expressive Bowed Cello (Autumn & Golden Sunset emotional voice)
  if (stepInBar === 0) {
    events.push({
      instrument: 'cello',
      midi: harmony.bassMidi + 12, // Rich tenor-bass octave (B2..A3)
      durationSteps: 4.1,
      velocity: 0.64,
      pan: -0.22,
    });
  } else if (stepInBar === 4) {
    // Lyrical upper-chord passing tone (5th or 3rd of bar harmony)
    const celloMel = harmony.padMidis[barIndex % 2 === 0 ? 1 : 2] - (barIndex % 2 === 0 ? 0 : 12);
    events.push({
      instrument: 'cello',
      midi: Math.max(43, Math.min(62, celloMel)),
      durationSteps: 4.1,
      velocity: 0.58,
      pan: -0.18,
    });
  }

  // 7. Ethereal Deep-Space Cosmic Synth (vast shimmering celestial swells & stardust fifths)
  if (stepInBar === 0) {
    // Shimmering open-fifth & ninth celestial pad voice
    const rootHigh = harmony.padMidis[0] + 12;
    const upperColor = harmony.padMidis[harmony.padMidis.length - 1] + 12;
    events.push({
      instrument: 'cosmicSynth',
      midi: rootHigh,
      durationSteps: 8.4,
      velocity: 0.44,
      pan: -0.36,
    });
    events.push({
      instrument: 'cosmicSynth',
      midi: upperColor,
      durationSteps: 8.4,
      velocity: 0.36,
      pan: 0.36,
    });
  } else if (stepInBar === 3 || stepInBar === 6) {
    // Slow floating stardust harmonic pulse
    const starMidi = harmony.arpeggioMidis[stepInBar] + 12;
    events.push({
      instrument: 'cosmicSynth',
      midi: starMidi,
      durationSteps: 4.8,
      velocity: 0.30,
      pan: stepInBar === 3 ? -0.45 : 0.45,
    });
  }

  return events;
}
