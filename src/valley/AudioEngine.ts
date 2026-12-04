import * as THREE from 'three';
import {
  SONG_TOTAL_STEPS,
  STEP_DURATION_SEC,
  SongNoteEvent,
  getSongEventsForStep,
  midiToFreq,
} from './songScore';

/**
 * Generates a velvety stereo hall / moonlit canyon impulse response for ConvolverNode
 * so felt piano, guzheng, bamboo flute, and bronze temple bells breathe naturally in space.
 */
function createCanyonReverbImpulse(
  ctx: AudioContext,
  durationSec = 2.6,
  decay = 2.9
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay) * Math.min(1, i / (sampleRate * 0.018));
      const white = Math.random() * 2 - 1;
      // Gentle one-pole lowpass darkening as the tail decays (natural canyon absorption)
      const alpha = 0.24 - t * 0.16;
      lp += alpha * (white - lp);
      channelData[i] = lp * env * 0.72;
    }
  }
  return impulse;
}

/**
 * Procedural nocturnal valley soundscape + original 32-bar acoustic song
 * ("Nocturno de los Cerezos": felt piano, plucked guzheng harp, breathy bamboo flute Dizi,
 * warm harmonic string pad, flowing river shimmer, bamboo wind, roaring waterfall swells,
 * and distant bronze Chinese temple bells).
 */
export class ValleyAudioStore {
  isInitialized = false;
  isMuted = true;
  private isMuffled = false;

  private listener: THREE.AudioListener | null = null;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private musicBus: GainNode | null = null;
  private reverbBus: GainNode | null = null;
  private fluteBreathNoiseBuffer: AudioBuffer | null = null;

  private waterfallGain: GainNode | null = null;
  private waterfallFilter: BiquadFilterNode | null = null;
  private bambooGain: GainNode | null = null;
  private streamGain: GainNode | null = null;

  private startedSynthesis = false;
  private schedulerTimer: number | null = null;
  private currentStep = 0;
  private nextStepTime = 0;
  private lastBellTime = -10;
  private stopNodes: Array<() => void> = [];

  attachListener(listener: THREE.AudioListener): void {
    this.listener = listener;
  }

  initAudio(): void {
    if (this.isInitialized) return;
    this.isInitialized = true;
  }

  private ensureAudioGraph(): boolean {
    if (this.startedSynthesis && this.ctx) return true;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = this.listener ? this.listener.context : new AudioCtx();
    this.ctx = ctx;

    // Master lowpass (softly darkens when muffled) -> gentle studio compressor -> masterGain
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(
      this.isMuffled ? 420 : 8800,
      ctx.currentTime
    );
    lowpass.Q.setValueAtTime(0.7, ctx.currentTime);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, ctx.currentTime);
    compressor.knee.setValueAtTime(18, ctx.currentTime);
    compressor.ratio.setValueAtTime(3.6, ctx.currentTime);
    compressor.attack.setValueAtTime(0.014, ctx.currentTime);
    compressor.release.setValueAtTime(0.24, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);

    lowpass.connect(compressor);
    compressor.connect(masterGain);
    if (this.listener) {
      masterGain.connect(this.listener.getInput());
    } else {
      masterGain.connect(ctx.destination);
    }

    this.lowpass = lowpass;
    this.masterGain = masterGain;

    // Dedicated music dry bus + lush stereo canyon convolution reverb bus
    const musicBus = ctx.createGain();
    musicBus.gain.setValueAtTime(0.86, ctx.currentTime);
    musicBus.connect(lowpass);
    this.musicBus = musicBus;

    const convolver = ctx.createConvolver();
    convolver.buffer = createCanyonReverbImpulse(ctx, 2.6, 2.8);
    const reverbWet = ctx.createGain();
    reverbWet.gain.setValueAtTime(0.42, ctx.currentTime);
    convolver.connect(reverbWet);
    reverbWet.connect(lowpass);

    const reverbSend = ctx.createGain();
    reverbSend.gain.setValueAtTime(1.0, ctx.currentTime);
    reverbSend.connect(convolver);
    this.reverbBus = reverbSend;

    // Shared organic pink-noise loop buffer for river water, bamboo wind, waterfall roar & flute breath
    const bufferSize = ctx.sampleRate * 3;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.42;
    }
    this.fluteBreathNoiseBuffer = noiseBuffer;

    // 1. Valley bamboo wind rustle (modulated airy bandpass)
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(580, ctx.currentTime);
    windFilter.Q.setValueAtTime(1.5, ctx.currentTime);

    const windLfo = ctx.createOscillator();
    windLfo.frequency.setValueAtTime(0.09, ctx.currentTime);
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.setValueAtTime(220, ctx.currentTime);
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);

    const bambooGain = ctx.createGain();
    bambooGain.gain.setValueAtTime(0.058, ctx.currentTime);
    this.bambooGain = bambooGain;

    windSrc.connect(windFilter);
    windFilter.connect(bambooGain);
    bambooGain.connect(lowpass);
    windSrc.start();
    windLfo.start();

    // 2. Soft nocturnal river current shimmer (gentle high-bandpass babbling water)
    const streamSrc = ctx.createBufferSource();
    streamSrc.buffer = noiseBuffer;
    streamSrc.loop = true;

    const streamFilter = ctx.createBiquadFilter();
    streamFilter.type = 'bandpass';
    streamFilter.frequency.setValueAtTime(1320, ctx.currentTime);
    streamFilter.Q.setValueAtTime(1.25, ctx.currentTime);

    const streamLfo = ctx.createOscillator();
    streamLfo.frequency.setValueAtTime(0.24, ctx.currentTime);
    const streamLfoGain = ctx.createGain();
    streamLfoGain.gain.setValueAtTime(340, ctx.currentTime);
    streamLfo.connect(streamLfoGain);
    streamLfoGain.connect(streamFilter.frequency);

    const streamGain = ctx.createGain();
    streamGain.gain.setValueAtTime(0.032, ctx.currentTime);
    this.streamGain = streamGain;

    streamSrc.connect(streamFilter);
    streamFilter.connect(streamGain);
    streamGain.connect(lowpass);
    streamSrc.start();
    streamLfo.start();

    // 3. Deep roaring waterfall torrent channel (swells dramatically during plunges!)
    const fallSrc = ctx.createBufferSource();
    fallSrc.buffer = noiseBuffer;
    fallSrc.loop = true;

    const fallFilter = ctx.createBiquadFilter();
    fallFilter.type = 'lowpass';
    fallFilter.frequency.setValueAtTime(260, ctx.currentTime);
    fallFilter.Q.setValueAtTime(0.65, ctx.currentTime);
    this.waterfallFilter = fallFilter;

    const fallGain = ctx.createGain();
    fallGain.gain.setValueAtTime(0.015, ctx.currentTime);
    this.waterfallGain = fallGain;

    fallSrc.connect(fallFilter);
    fallFilter.connect(fallGain);
    fallGain.connect(lowpass);
    fallSrc.start();

    this.stopNodes.push(() => {
      try {
        windSrc.stop();
        windLfo.stop();
        streamSrc.stop();
        streamLfo.stop();
        fallSrc.stop();
      } catch {
        // ignore already stopped
      }
    });

    // 4. Precision lookahead Web Audio song sequencer (schedules 140ms ahead every 35ms)
    this.currentStep = 0;
    this.nextStepTime = ctx.currentTime + 0.08;
    const scheduleLoop = () => {
      if (!this.ctx || !this.startedSynthesis) return;
      if (!this.isMuted && this.ctx.state === 'running') {
        // Recover gracefully if tab was backgrounded or resumed after mute
        if (this.nextStepTime < this.ctx.currentTime - 0.25) {
          this.nextStepTime = this.ctx.currentTime + 0.05;
        }
        const lookaheadHorizon = this.ctx.currentTime + 0.16;
        while (this.nextStepTime < lookaheadHorizon) {
          const events = getSongEventsForStep(this.currentStep);
          for (let i = 0; i < events.length; i++) {
            this.triggerSongNote(events[i], this.nextStepTime);
          }
          this.nextStepTime += STEP_DURATION_SEC;
          this.currentStep = (this.currentStep + 1) % SONG_TOTAL_STEPS;
        }
      }
      this.schedulerTimer = window.setTimeout(scheduleLoop, 35);
    };
    this.schedulerTimer = window.setTimeout(scheduleLoop, 35);

    this.startedSynthesis = true;
    return true;
  }

  private routeVoice(source: AudioNode, pan: number, dryLevel: number, wetLevel: number): void {
    if (!this.ctx || !this.musicBus || !this.reverbBus) return;
    let out: AudioNode = source;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), this.ctx.currentTime);
      source.connect(panner);
      out = panner;
    }

    const dry = this.ctx.createGain();
    dry.gain.setValueAtTime(dryLevel, this.ctx.currentTime);
    out.connect(dry);
    dry.connect(this.musicBus);

    const wet = this.ctx.createGain();
    wet.gain.setValueAtTime(wetLevel, this.ctx.currentTime);
    out.connect(wet);
    wet.connect(this.reverbBus);
  }

  private triggerSongNote(ev: SongNoteEvent, startTime: number): void {
    if (!this.ctx) return;
    const freq = midiToFreq(ev.midi);
    const dur = ev.durationSteps * STEP_DURATION_SEC;
    const pan = ev.pan ?? 0;

    if (ev.instrument === 'piano') {
      this.playFeltPiano(freq, startTime, dur, ev.velocity, pan);
    } else if (ev.instrument === 'guzheng') {
      this.playGuzhengHarp(freq, startTime, dur, ev.velocity, pan);
    } else if (ev.instrument === 'flute') {
      this.playBambooFlute(freq, startTime, dur, ev.velocity, pan);
    } else if (ev.instrument === 'pad') {
      this.playWarmStringPad(freq, startTime, dur, ev.velocity, pan);
    }
  }

  /**
   * Warm acoustic felt piano (Studio Ghibli / Nils Frahm soft-hammer timbre):
   * Dual subtly detuned oscillators + warm velocity-tracking lowpass filter + natural acoustic decay.
   */
  private playFeltPiano(
    freq: number,
    start: number,
    dur: number,
    vel: number,
    pan: number
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const oscBody = ctx.createOscillator();
    oscBody.type = 'triangle';
    oscBody.frequency.setValueAtTime(freq, start);

    const oscWarm = ctx.createOscillator();
    oscWarm.type = 'sine';
    oscWarm.frequency.setValueAtTime(freq, start);
    oscWarm.detune.setValueAtTime(2.6, start);

    // Subtle 2nd harmonic hammer bloom on attack
    const oscOver = ctx.createOscillator();
    oscOver.type = 'sine';
    oscOver.frequency.setValueAtTime(freq * 2, start);
    const overGain = ctx.createGain();
    overGain.gain.setValueAtTime(0.0001, start);
    overGain.gain.linearRampToValueAtTime(vel * 0.055, start + 0.015);
    overGain.gain.exponentialRampToValueAtTime(0.0001, start + Math.min(0.9, dur * 0.45));

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const peakCutoff = Math.min(3400, freq * (2.6 + vel * 2.2));
    filter.frequency.setValueAtTime(peakCutoff, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(260, freq * 1.35), start + dur * 0.9);
    filter.Q.setValueAtTime(0.65, start);

    const env = ctx.createGain();
    const peakAmp = vel * 0.135;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peakAmp, start + 0.018);
    env.gain.exponentialRampToValueAtTime(peakAmp * 0.38, start + dur * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.45);

    oscBody.connect(filter);
    oscWarm.connect(filter);
    oscOver.connect(overGain);
    overGain.connect(filter);
    filter.connect(env);
    this.routeVoice(env, pan, 0.72, 0.46);

    const stopAt = start + dur + 0.55;
    oscBody.start(start);
    oscWarm.start(start);
    oscOver.start(start);
    oscBody.stop(stopAt);
    oscWarm.stop(stopAt);
    oscOver.stop(stopAt);
  }

  /**
   * Plucked Chinese Guzheng / Harp string with crisp silk-string transient,
   * bright pentatonic shimmer, and long liquid decay.
   */
  private playGuzhengHarp(
    freq: number,
    start: number,
    dur: number,
    vel: number,
    pan: number
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    // Micro-pitch settle characteristic of a plucked silk string
    osc1.frequency.setValueAtTime(freq * 1.006, start);
    osc1.frequency.exponentialRampToValueAtTime(freq, start + 0.035);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2.0, start);
    const h2Gain = ctx.createGain();
    h2Gain.gain.setValueAtTime(0.0001, start);
    h2Gain.gain.linearRampToValueAtTime(vel * 0.075, start + 0.008);
    h2Gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(5400, freq * 5.2), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.45), start + dur * 0.85);

    const env = ctx.createGain();
    const amp = vel * 0.11;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(amp, start + 0.007);
    env.gain.exponentialRampToValueAtTime(amp * 0.25, start + 0.42);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.5);

    osc1.connect(filter);
    osc2.connect(h2Gain);
    h2Gain.connect(filter);
    filter.connect(env);
    this.routeVoice(env, pan, 0.65, 0.58);

    const stopAt = start + dur + 0.6;
    osc1.start(start);
    osc2.start(start);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  /**
   * Expressive Chinese Bamboo Flute (Dizi / Shakuhachi):
   * Warm pure fundamental + subtle 2nd harmonic + breathy air attack + delayed lyrical vibrato.
   */
  private playBambooFlute(
    freq: number,
    start: number,
    dur: number,
    vel: number,
    pan: number
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    // Gentle expressive scoop into pitch like a real bamboo flutist
    osc.frequency.setValueAtTime(freq * 0.986, start);
    osc.frequency.exponentialRampToValueAtTime(freq, start + 0.11);

    const harmonic = ctx.createOscillator();
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(freq * 2.0, start);
    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.14, start);

    // Delayed lyrical vibrato that blooms gently on sustained notes
    const vib = ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.setValueAtTime(4.8, start);
    const vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(0.0, start);
    vibGain.gain.linearRampToValueAtTime(0.0, start + 0.26);
    vibGain.gain.linearRampToValueAtTime(freq * 0.0068, start + Math.min(dur * 0.72, 0.75));
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);
    vibGain.connect(harmonic.frequency);

    const env = ctx.createGain();
    const amp = vel * 0.095;
    const attack = Math.min(0.18, dur * 0.28);
    const release = 0.26;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(amp, start + attack);
    env.gain.setValueAtTime(amp * 0.88, start + Math.max(attack + 0.02, dur - 0.08));
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur + release);

    osc.connect(env);
    harmonic.connect(harmGain);
    harmGain.connect(env);

    // Delicate airy bamboo breath chiff right on the attack
    if (this.fluteBreathNoiseBuffer) {
      const breathSrc = ctx.createBufferSource();
      breathSrc.buffer = this.fluteBreathNoiseBuffer;
      const breathFilter = ctx.createBiquadFilter();
      breathFilter.type = 'bandpass';
      breathFilter.frequency.setValueAtTime(Math.min(3600, freq * 2.1), start);
      breathFilter.Q.setValueAtTime(4.2, start);
      const breathEnv = ctx.createGain();
      breathEnv.gain.setValueAtTime(0.0001, start);
      breathEnv.gain.linearRampToValueAtTime(vel * 0.024, start + 0.06);
      breathEnv.gain.exponentialRampToValueAtTime(0.0001, start + Math.min(0.38, dur * 0.6));
      breathSrc.connect(breathFilter);
      breathFilter.connect(breathEnv);
      breathEnv.connect(env);
      breathSrc.start(start, Math.random() * 1.4, dur + 0.2);
    }

    this.routeVoice(env, pan, 0.56, 0.68);

    const stopAt = start + dur + release + 0.08;
    osc.start(start);
    harmonic.start(start);
    vib.start(start);
    osc.stop(stopAt);
    harmonic.stop(stopAt);
    vib.stop(stopAt);
  }

  /**
   * Warm slow-breathing cello / string ensemble pad following the 32-bar harmony.
   */
  private playWarmStringPad(
    freq: number,
    start: number,
    dur: number,
    vel: number,
    pan: number
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq, start);
    oscA.detune.setValueAtTime(-5.5, start);

    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(freq, start);
    oscB.detune.setValueAtTime(5.5, start);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(920, freq * 2.1), start);
    filter.Q.setValueAtTime(0.55, start);

    const env = ctx.createGain();
    const amp = vel * 0.042;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(amp, start + dur * 0.38);
    env.gain.linearRampToValueAtTime(amp * 0.85, start + dur * 0.78);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.85);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(env);
    this.routeVoice(env, pan, 0.52, 0.65);

    const stopAt = start + dur + 0.95;
    oscA.start(start);
    oscB.start(start);
    oscA.stop(stopAt);
    oscB.stop(stopAt);
  }

  /**
   * Triggers a serene distant bronze Chinese temple bell (Zhong / Bonshō)
   * tuned harmoniously in D Major with metallic overtones and canyon reverb tail.
   */
  private triggerTempleBell(): void {
    if (!this.ctx || !this.reverbBus || !this.lowpass || this.isMuted || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const partials = [
      { freq: 146.83, amp: 0.055, decay: 6.2 }, // Deep warm D3 bronze fundamental
      { freq: 293.66, amp: 0.026, decay: 4.5 }, // D4 octave shimmer
      { freq: 440.0, amp: 0.015, decay: 3.4 },  // Pure A4 fifth overtone matching the song!
      { freq: 587.33, amp: 0.009, decay: 2.3 }, // High distant D5 metallic ring
    ];
    for (const p of partials) {
      const osc = this.ctx.createOscillator();
      const env = ctxCreateBellGain(this.ctx, now, p.amp, p.decay);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      osc.connect(env);
      env.connect(this.lowpass);
      env.connect(this.reverbBus);
      osc.start(now);
      osc.stop(now + p.decay + 0.15);
    }
  }

  /**
   * Continuously shapes the spatial soundscape based on waterfall plunge intensity,
   * temple proximity (ringing distant bronze bells), and dynamic drizzle rain,
   * while subtly breathing the song mix during roaring waterfall plunges.
   */
  updateEnvironment(
    waterfallFactor: number,
    templeProximity: number,
    rainIntensity: number
  ): void {
    if (!this.ctx || !this.startedSynthesis || this.isMuted || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    if (this.waterfallGain && this.waterfallFilter) {
      const targetFallGain = 0.010 + waterfallFactor * 0.135;
      const targetFallFreq = 220 + waterfallFactor * 720;
      this.waterfallGain.gain.setTargetAtTime(targetFallGain, now, 0.28);
      this.waterfallFilter.frequency.setTargetAtTime(targetFallFreq, now, 0.28);
    }
    if (this.bambooGain) {
      const targetWind = 0.042 + rainIntensity * 0.046 + templeProximity * 0.018;
      this.bambooGain.gain.setTargetAtTime(targetWind, now, 0.35);
    }
    if (this.streamGain) {
      const targetStream = 0.024 + rainIntensity * 0.028 + waterfallFactor * 0.016;
      this.streamGain.gain.setTargetAtTime(targetStream, now, 0.35);
    }
    if (this.musicBus) {
      // Gently breathe the song down just ~8% during waterfall plunges so the melody always stays present
      const targetMusic = 0.88 - waterfallFactor * 0.08;
      this.musicBus.gain.setTargetAtTime(targetMusic, now, 0.45);
    }
    if (templeProximity > 0.55 && now - this.lastBellTime > 14.0) {
      this.lastBellTime = now;
      this.triggerTempleBell();
    }
  }

  toggleMute(): boolean {
    if (!this.isInitialized) return this.isMuted;

    this.isMuted = !this.isMuted;
    const ready = this.ensureAudioGraph();
    if (!ready || !this.ctx || !this.masterGain) {
      return this.isMuted;
    }

    if (!this.isMuted && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(
      Math.max(0.0001, this.masterGain.gain.value),
      now
    );

    if (this.isMuted) {
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    } else {
      // Start cleanly right on the next beat with zero latency when unmuted
      this.nextStepTime = now + 0.06;
      this.masterGain.gain.exponentialRampToValueAtTime(0.72, now + 0.85);
    }

    return this.isMuted;
  }

  setMuffled(muffled: boolean): void {
    this.isMuffled = muffled;
    if (!this.ctx || !this.lowpass) return;

    const now = this.ctx.currentTime;
    const targetFreq = muffled ? 420 : 8800;
    this.lowpass.frequency.cancelScheduledValues(now);
    this.lowpass.frequency.setValueAtTime(
      Math.max(120, this.lowpass.frequency.value),
      now
    );
    this.lowpass.frequency.exponentialRampToValueAtTime(
      targetFreq,
      now + (muffled ? 0.65 : 0.85)
    );
  }

  dispose(): void {
    if (this.schedulerTimer !== null) {
      clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.stopNodes.forEach((fn) => fn());
    this.stopNodes = [];
    this.startedSynthesis = false;
    if (this.ctx && !this.listener) {
      void this.ctx.close();
    }
  }
}

function ctxCreateBellGain(
  ctx: AudioContext,
  now: number,
  amp: number,
  decay: number
): GainNode {
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.exponentialRampToValueAtTime(amp, now + 0.055);
  env.gain.exponentialRampToValueAtTime(0.0001, now + decay);
  return env;
}
