import * as THREE from 'three';
import {
  BiomeAudioFactors,
  BiomeMusicMix,
  SONG_TOTAL_STEPS,
  STEP_DURATION_SEC,
  SongInstrument,
  SongNoteEvent,
  computeBiomeMusicMix,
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
// 1-sample silent WAV data URI used synchronously inside touch/click gestures to switch
// iOS Safari from the muted 'ambient' category to 'playback' (bypassing the hardware silent switch).
const SILENT_PLAYBACK_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function setNavigatorAudioSessionPlayback(): void {
  try {
    const nav = navigator as unknown as {
      audioSession?: { type?: string };
    };
    if (nav.audioSession && nav.audioSession.type !== 'playback') {
      nav.audioSession.type = 'playback';
    }
  } catch {
    // Ignore browsers without Navigator.audioSession
  }
}

export class ValleyAudioStore {
  isInitialized = false;
  isMuted = true;
  private isMuffled = false;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private musicBus: GainNode | null = null;
  private reverbBus: GainNode | null = null;
  private reverbWetGain: GainNode | null = null;
  private instrumentBuses: Record<SongInstrument, GainNode> | null = null;
  private currentMix: BiomeMusicMix = computeBiomeMusicMix({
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
  });
  private fluteBreathNoiseBuffer: AudioBuffer | null = null;

  private waterfallGain: GainNode | null = null;
  private waterfallFilter: BiquadFilterNode | null = null;
  private bambooGain: GainNode | null = null;
  private streamGain: GainNode | null = null;
  private snowGlideGain: GainNode | null = null;

  private startedSynthesis = false;
  private schedulerTimer: number | null = null;
  private currentStep = 0;
  private nextStepTime = 0;
  private lastBellTime = -10;
  private lastSleighBellTime = -10;
  private lastWindChimeTime = -10;
  private stopNodes: Array<() => void> = [];
  private silentAudioEl: HTMLAudioElement | null = null;
  private onRunningChange: ((running: boolean) => void) | null = null;
  private visibilityListenerBound = false;

  attachListener(_listener: THREE.AudioListener): void {
    // Dedicated AudioContext connects directly to ctx.destination for guaranteed desktop & mobile playback.
  }

  initAudio(): void {
    if (this.isInitialized) return;
    this.isInitialized = true;
  }

  setRunningChangeListener(cb: ((running: boolean) => void) | null): void {
    this.onRunningChange = cb;
  }

  isAudioRunning(): boolean {
    return !this.isMuted && !!this.ctx && this.ctx.state === 'running';
  }

  private notifyRunningState(): void {
    if (this.onRunningChange) {
      this.onRunningChange(this.isAudioRunning());
    }
  }

  private startSilentMediaChannel(): void {
    setNavigatorAudioSessionPlayback();
    try {
      if (!this.silentAudioEl) {
        const audio = new Audio(SILENT_PLAYBACK_WAV);
        audio.setAttribute('playsinline', '');
        audio.setAttribute('webkit-playsinline', '');
        audio.loop = true;
        audio.preload = 'auto';
        audio.muted = false;
        audio.volume = 0.01;
        this.silentAudioEl = audio;
      }
      if (this.silentAudioEl.paused) {
        const p = this.silentAudioEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            // Silently ignore if gesture was not trusted yet
          });
        }
      }
    } catch {
      // Ignore environments without HTMLAudioElement
    }
  }

  private stopSilentMediaChannel(): void {
    try {
      if (this.silentAudioEl && !this.silentAudioEl.paused) {
        this.silentAudioEl.pause();
      }
    } catch {
      // Ignore
    }
  }

  private triggerWebKitSilentBufferUnlock(ctx: AudioContext): void {
    try {
      const unlockBuf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = unlockBuf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore
    }
  }

  private onVisibilityChange = (): void => {
    if (document.visibilityState === 'visible' && !this.isMuted && this.ctx) {
      if (this.ctx.state !== 'running') {
        void this.ctx.resume().then(() => {
          if (!this.isMuted) {
            this.applyMasterGainTarget();
            this.notifyRunningState();
          }
        });
      }
    }
  };

  private ensureAudioGraph(): boolean {
    if (this.startedSynthesis && this.ctx) return true;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return false;

    setNavigatorAudioSessionPlayback();

    let ctx: AudioContext;
    try {
      ctx = new AudioCtx({ latencyHint: 'interactive' });
    } catch {
      ctx = new AudioCtx();
    }
    this.ctx = ctx;

    const handleCtxStateChange = () => {
      if (!this.ctx) return;
      if (this.ctx.state === 'running' && !this.isMuted) {
        this.applyMasterGainTarget();
      }
      this.notifyRunningState();
    };
    ctx.addEventListener('statechange', handleCtxStateChange);
    this.stopNodes.push(() => {
      ctx.removeEventListener('statechange', handleCtxStateChange);
    });

    if (!this.visibilityListenerBound && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      this.visibilityListenerBound = true;
    }

    // Master lowpass (softly darkens when muffled) -> gentle studio compressor -> masterGain -> speakers
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(
      this.isMuffled ? 420 : 9600,
      ctx.currentTime
    );
    lowpass.Q.setValueAtTime(0.7, ctx.currentTime);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-11, ctx.currentTime);
    compressor.knee.setValueAtTime(16, ctx.currentTime);
    compressor.ratio.setValueAtTime(3.8, ctx.currentTime);
    compressor.attack.setValueAtTime(0.012, ctx.currentTime);
    compressor.release.setValueAtTime(0.22, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);

    lowpass.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.lowpass = lowpass;
    this.masterGain = masterGain;

    // Dedicated music dry bus + lush stereo canyon convolution reverb bus
    const musicBus = ctx.createGain();
    musicBus.gain.setValueAtTime(1.0, ctx.currentTime);
    musicBus.connect(lowpass);
    this.musicBus = musicBus;

    const isTouchMobile =
      typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0;
    const convolver = ctx.createConvolver();
    convolver.buffer = createCanyonReverbImpulse(
      ctx,
      isTouchMobile ? 1.7 : 2.5,
      2.7
    );
    const reverbWet = ctx.createGain();
    reverbWet.gain.setValueAtTime(this.currentMix.reverbWet, ctx.currentTime);
    convolver.connect(reverbWet);
    reverbWet.connect(lowpass);
    this.reverbWetGain = reverbWet;

    const reverbSend = ctx.createGain();
    reverbSend.gain.setValueAtTime(1.0, ctx.currentTime);
    reverbSend.connect(convolver);
    this.reverbBus = reverbSend;

    // Dedicated per-instrument sub-buses so biomes smoothly crossfade live instruments in real time
    const busRouting: Record<SongInstrument, { dry: number; wet: number }> = {
      piano: { dry: 0.72, wet: 0.46 },
      guzheng: { dry: 0.65, wet: 0.58 },
      flute: { dry: 0.56, wet: 0.68 },
      pad: { dry: 0.52, wet: 0.65 },
      celesta: { dry: 0.62, wet: 0.78 },
      cello: { dry: 0.70, wet: 0.54 },
      cosmicSynth: { dry: 0.42, wet: 0.92 },
    };
    const instBuses = {} as Record<SongInstrument, GainNode>;
    (Object.keys(busRouting) as SongInstrument[]).forEach((inst) => {
      const bus = ctx.createGain();
      bus.gain.setValueAtTime(Math.max(0.0001, this.currentMix[inst]), ctx.currentTime);

      const drySend = ctx.createGain();
      drySend.gain.setValueAtTime(busRouting[inst].dry, ctx.currentTime);
      bus.connect(drySend);
      drySend.connect(musicBus);

      const wetSend = ctx.createGain();
      wetSend.gain.setValueAtTime(busRouting[inst].wet, ctx.currentTime);
      bus.connect(wetSend);
      wetSend.connect(reverbSend);

      instBuses[inst] = bus;
    });
    this.instrumentBuses = instBuses;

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

    // 3b. Silky alpine powder snow-glide & crisp mountain air for the wooden sled in Station 07!
    const snowSrc = ctx.createBufferSource();
    snowSrc.buffer = noiseBuffer;
    snowSrc.loop = true;

    const snowFilter = ctx.createBiquadFilter();
    snowFilter.type = 'bandpass';
    snowFilter.frequency.setValueAtTime(2150, ctx.currentTime);
    snowFilter.Q.setValueAtTime(1.1, ctx.currentTime);

    const snowGlideGain = ctx.createGain();
    snowGlideGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.snowGlideGain = snowGlideGain;

    snowSrc.connect(snowFilter);
    snowFilter.connect(snowGlideGain);
    snowGlideGain.connect(lowpass);
    snowSrc.start();

    this.stopNodes.push(() => {
      try {
        windSrc.stop();
        windLfo.stop();
        streamSrc.stop();
        streamLfo.stop();
        fallSrc.stop();
        snowSrc.stop();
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

  private routeVoice(source: AudioNode, instrument: SongInstrument, pan: number): void {
    if (!this.ctx || !this.instrumentBuses) return;
    const bus = this.instrumentBuses[instrument];
    if (!bus) return;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), this.ctx.currentTime);
      source.connect(panner);
      panner.connect(bus);
    } else {
      source.connect(bus);
    }
  }

  private triggerSongNote(ev: SongNoteEvent, startTime: number): void {
    if (!this.ctx) return;
    // Skip scheduling oscillators for instruments that are silently faded out in the current biome
    if (this.currentMix[ev.instrument] < 0.025) return;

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
    } else if (ev.instrument === 'celesta') {
      this.playWinterCelesta(freq, startTime, dur, ev.velocity, pan);
    } else if (ev.instrument === 'cello') {
      this.playWarmCello(freq, startTime, dur, ev.velocity, pan);
    } else if (ev.instrument === 'cosmicSynth') {
      this.playCosmicSynth(freq, startTime, dur, ev.velocity, pan);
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
    const peakAmp = vel * 0.27;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peakAmp, start + 0.018);
    env.gain.exponentialRampToValueAtTime(peakAmp * 0.38, start + dur * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.45);

    oscBody.connect(filter);
    oscWarm.connect(filter);
    oscOver.connect(overGain);
    overGain.connect(filter);
    filter.connect(env);
    this.routeVoice(env, 'piano', pan);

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
    const amp = vel * 0.22;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(amp, start + 0.007);
    env.gain.exponentialRampToValueAtTime(amp * 0.25, start + 0.42);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.5);

    osc1.connect(filter);
    osc2.connect(h2Gain);
    h2Gain.connect(filter);
    filter.connect(env);
    this.routeVoice(env, 'guzheng', pan);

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
    const amp = vel * 0.19;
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

    this.routeVoice(env, 'flute', pan);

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
    const amp = vel * 0.088;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(amp, start + dur * 0.38);
    env.gain.linearRampToValueAtTime(amp * 0.85, start + dur * 0.78);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.85);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(env);
    this.routeVoice(env, 'pad', pan);

    const stopAt = start + dur + 0.95;
    oscA.start(start);
    oscB.start(start);
    oscA.stop(stopAt);
    oscB.stop(stopAt);
  }

  /**
   * Crystalline Celesta / Snow-Bell bar timbre (Station 07 Glacial Sled, Starry Cosmos & Sakura Sunrise dew):
   * Pure fundamental + delicate 2.756x metal-bar partial + shimmering octave overtone.
   */
  private playWinterCelesta(
    freq: number,
    start: number,
    dur: number,
    vel: number,
    pan: number
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const oscFund = ctx.createOscillator();
    oscFund.type = 'sine';
    oscFund.frequency.setValueAtTime(freq, start);

    const oscBar = ctx.createOscillator();
    oscBar.type = 'sine';
    oscBar.frequency.setValueAtTime(freq * 2.756, start);
    const barGain = ctx.createGain();
    barGain.gain.setValueAtTime(0.0001, start);
    barGain.gain.linearRampToValueAtTime(vel * 0.042, start + 0.005);
    barGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);

    const oscOct = ctx.createOscillator();
    oscOct.type = 'triangle';
    oscOct.frequency.setValueAtTime(freq * 2.0, start);
    const octGain = ctx.createGain();
    octGain.gain.setValueAtTime(0.0001, start);
    octGain.gain.linearRampToValueAtTime(vel * 0.032, start + 0.008);
    octGain.gain.exponentialRampToValueAtTime(0.0001, start + Math.min(0.85, dur * 0.65));

    const env = ctx.createGain();
    const amp = vel * 0.145;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(amp, start + 0.006);
    env.gain.exponentialRampToValueAtTime(amp * 0.28, start + 0.34);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.55);

    oscFund.connect(env);
    oscBar.connect(barGain);
    barGain.connect(env);
    oscOct.connect(octGain);
    octGain.connect(env);
    this.routeVoice(env, 'celesta', pan);

    const stopAt = start + dur + 0.65;
    oscFund.start(start);
    oscBar.start(start);
    oscOct.start(start);
    oscFund.stop(stopAt);
    oscBar.stop(stopAt);
    oscOct.stop(stopAt);
  }

  /**
   * Warm Expressive Bowed Solo Cello (Station 06 Autumn Momiji & Station 08 Golden Sunset Lagoon):
   * Dual subtly detuned sawtooth+triangle + wooden body lowpass formant + delayed lyrical vibrato.
   */
  private playWarmCello(
    freq: number,
    start: number,
    dur: number,
    vel: number,
    pan: number
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const oscSaw = ctx.createOscillator();
    oscSaw.type = 'sawtooth';
    oscSaw.frequency.setValueAtTime(freq * 0.994, start);
    oscSaw.frequency.exponentialRampToValueAtTime(freq, start + 0.09);

    const oscTri = ctx.createOscillator();
    oscTri.type = 'triangle';
    oscTri.frequency.setValueAtTime(freq, start);
    oscTri.detune.setValueAtTime(3.2, start);

    const vib = ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.setValueAtTime(4.4, start);
    const vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(0.0, start);
    vibGain.gain.linearRampToValueAtTime(0.0, start + 0.28);
    vibGain.gain.linearRampToValueAtTime(freq * 0.0055, start + Math.min(dur * 0.7, 0.85));
    vib.connect(vibGain);
    vibGain.connect(oscSaw.frequency);
    vibGain.connect(oscTri.frequency);

    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(Math.min(1150, freq * 3.4), start);
    bodyFilter.Q.setValueAtTime(1.15, start);

    const env = ctx.createGain();
    const amp = vel * 0.145;
    const attack = Math.min(0.28, dur * 0.26);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(amp, start + attack);
    env.gain.linearRampToValueAtTime(amp * 0.84, start + Math.max(attack + 0.05, dur * 0.82));
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.42);

    oscSaw.connect(bodyFilter);
    oscTri.connect(bodyFilter);
    bodyFilter.connect(env);
    this.routeVoice(env, 'cello', pan);

    const stopAt = start + dur + 0.52;
    oscSaw.start(start);
    oscTri.start(start);
    vib.start(start);
    oscSaw.stop(stopAt);
    oscTri.stop(stopAt);
    vib.stop(stopAt);
  }

  /**
   * Ethereal Deep-Space Cosmic Synth (Stations 09..13 Planets, Stars, Nebulae, Meteors & Galaxies):
   * Wide detuned celestial sine/triangle voices + airy shimmer fifth + slow breathing filter sweep.
   */
  private playCosmicSynth(
    freq: number,
    start: number,
    dur: number,
    vel: number,
    pan: number
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.setValueAtTime(freq, start);
    oscA.detune.setValueAtTime(-6.5, start);

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(freq, start);
    oscB.detune.setValueAtTime(6.5, start);

    const oscFifth = ctx.createOscillator();
    oscFifth.type = 'sine';
    oscFifth.frequency.setValueAtTime(freq * 1.5, start);
    const fifthGain = ctx.createGain();
    fifthGain.gain.setValueAtTime(0.24, start);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(480, freq * 1.6), start);
    filter.frequency.linearRampToValueAtTime(Math.min(2800, freq * 3.8), start + dur * 0.45);
    filter.frequency.linearRampToValueAtTime(Math.max(420, freq * 1.4), start + dur + 0.9);
    filter.Q.setValueAtTime(0.85, start);

    const env = ctx.createGain();
    const amp = vel * 0.115;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(amp, start + dur * 0.42);
    env.gain.linearRampToValueAtTime(amp * 0.78, start + dur * 0.76);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur + 1.15);

    oscA.connect(filter);
    oscB.connect(filter);
    oscFifth.connect(fifthGain);
    fifthGain.connect(filter);
    filter.connect(env);
    this.routeVoice(env, 'cosmicSynth', pan);

    const stopAt = start + dur + 1.25;
    oscA.start(start);
    oscB.start(start);
    oscFifth.start(start);
    oscA.stop(stopAt);
    oscB.stop(stopAt);
    oscFifth.stop(stopAt);
  }

  /**
   * Subtle high silvery alpine sleigh-bell shimmer for the Station 07 Glacial Sled.
   */
  private triggerSleighBellShimmer(intensity: number): void {
    if (!this.ctx || !this.reverbBus || !this.lowpass || this.isMuted || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const bellMidis = [86, 90, 93]; // D6, F#6, A6 sparkling D-major snow bells
    for (let i = 0; i < bellMidis.length; i++) {
      const t0 = now + i * 0.065;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToFreq(bellMidis[i]), t0);
      const env = this.ctx.createGain();
      const amp = 0.014 * intensity;
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(amp, t0 + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.52);
      osc.connect(env);
      env.connect(this.reverbBus);
      osc.start(t0);
      osc.stop(t0 + 0.58);
    }
  }

  /**
   * Delicate Japanese glass Fūrin wind chime for the Sakura Sunrise Rebirth bridge.
   */
  private triggerSakuraWindChime(intensity: number): void {
    if (!this.ctx || !this.reverbBus || !this.lowpass || this.isMuted || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const pentatonic = [86, 88, 90, 93, 98]; // D6 E6 F#6 A6 D7
    const pickA = pentatonic[Math.floor(Math.random() * pentatonic.length)];
    const pickB = pentatonic[Math.floor(Math.random() * pentatonic.length)];
    const notes = [pickA, pickB];
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.24;
      const freq = midiToFreq(notes[i]);
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      const env = this.ctx.createGain();
      const amp = 0.020 * intensity;
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(amp, t0 + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.45);
      osc.connect(env);
      env.connect(this.lowpass);
      env.connect(this.reverbBus);
      osc.start(t0);
      osc.stop(t0 + 1.55);
    }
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
    rainIntensity: number,
    glacierFactor = 0,
    biomeFactors?: Partial<BiomeAudioFactors>
  ): void {
    if (!this.ctx || !this.startedSynthesis || this.isMuted || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const auroraFactor = biomeFactors?.auroraFactor ?? 0;
    const cosmosFactor = biomeFactors?.cosmosFactor ?? 0;
    const sakuraSunriseFactor = biomeFactors?.sakuraSunriseFactor ?? 0;

    // 1. Compute dynamic biome-adaptive orchestra mix & crossfade all 7 instrument sub-buses smoothly
    const mix = computeBiomeMusicMix({
      autumnFactor: biomeFactors?.autumnFactor ?? 0,
      glacierFactor,
      auroraFactor,
      sunsetFactor: biomeFactors?.sunsetFactor ?? 0,
      cosmosFactor,
      cosmosStars: biomeFactors?.cosmosStars ?? 0,
      cosmosNebulae: biomeFactors?.cosmosNebulae ?? 0,
      cosmosMeteors: biomeFactors?.cosmosMeteors ?? 0,
      cosmosGalaxies: biomeFactors?.cosmosGalaxies ?? 0,
      sakuraSunriseFactor,
    });
    this.currentMix = mix;

    if (this.instrumentBuses) {
      const instruments: SongInstrument[] = [
        'piano',
        'guzheng',
        'flute',
        'pad',
        'celesta',
        'cello',
        'cosmicSynth',
      ];
      for (let i = 0; i < instruments.length; i++) {
        const inst = instruments[i];
        this.instrumentBuses[inst].gain.setTargetAtTime(
          Math.max(0.0001, mix[inst]),
          now,
          0.85
        );
      }
    }
    if (this.reverbWetGain) {
      this.reverbWetGain.gain.setTargetAtTime(mix.reverbWet, now, 0.95);
    }

    // 2. Shape environmental foley channels per biome (waterfalls, alpine snow glide, serene arctic/space stillness)
    const spaceStillness = 1 - Math.max(cosmosFactor * 0.72, auroraFactor * 0.48);
    if (this.waterfallGain && this.waterfallFilter) {
      const targetFallGain = (0.010 + waterfallFactor * 0.145) * spaceStillness;
      const targetFallFreq = 220 + waterfallFactor * 720;
      this.waterfallGain.gain.setTargetAtTime(Math.max(0.0001, targetFallGain), now, 0.28);
      this.waterfallFilter.frequency.setTargetAtTime(targetFallFreq, now, 0.28);
    }
    if (this.bambooGain) {
      const targetWind =
        (0.055 + rainIntensity * 0.052 + templeProximity * 0.022 + glacierFactor * 0.042 + sakuraSunriseFactor * 0.018) *
        (1 - cosmosFactor * 0.65);
      this.bambooGain.gain.setTargetAtTime(Math.max(0.0001, targetWind), now, 0.35);
    }
    if (this.streamGain) {
      const targetStream =
        (0.036 + rainIntensity * 0.032 + waterfallFactor * 0.018) *
        (1 - glacierFactor * 0.85) *
        (1 - cosmosFactor * 0.55);
      this.streamGain.gain.setTargetAtTime(Math.max(0.0001, targetStream), now, 0.35);
    }
    if (this.snowGlideGain) {
      const targetSnowGlide = 0.0001 + glacierFactor * 0.046;
      this.snowGlideGain.gain.setTargetAtTime(targetSnowGlide, now, 0.35);
    }
    if (this.musicBus) {
      // Gently breathe the song down just ~8% during waterfall plunges so the melody always stays present
      const targetMusic = 1.0 - waterfallFactor * 0.08;
      this.musicBus.gain.setTargetAtTime(targetMusic, now, 0.45);
    }

    // 3. Biome-specific atmospheric chimes (temple bells, glacial sleigh bells, Sakura Sunrise Fūrin chimes)
    if (templeProximity > 0.55 && now - this.lastBellTime > 14.0) {
      this.lastBellTime = now;
      this.triggerTempleBell();
    }
    if (mix.sleighBells > 0.45 && now - this.lastSleighBellTime > 5.2) {
      this.lastSleighBellTime = now;
      this.triggerSleighBellShimmer(mix.sleighBells);
    }
    if (mix.windChimes > 0.35 && now - this.lastWindChimeTime > 4.4) {
      this.lastWindChimeTime = now;
      this.triggerSakuraWindChime(mix.windChimes);
    }
  }

  private applyMasterGainTarget(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    const currentVal = Math.max(0.0001, this.masterGain.gain.value);
    this.masterGain.gain.setValueAtTime(currentVal, now);
    if (this.isMuted) {
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    } else {
      this.nextStepTime = now + 0.04;
      this.masterGain.gain.exponentialRampToValueAtTime(0.92, now + 0.65);
    }
  }

  /**
   * Synchronous mobile-safe Web Audio unlocker for iOS Safari & Android Chrome:
   * Must be called directly inside a trusted user gesture (touchend / click / pointerup / keydown).
   * Engages the media playback session (bypassing iOS silent switch), triggers the WebKit
   * 1-sample unlock buffer, and resumes AudioContext without dropping user-activation.
   */
  unlockSync(): boolean {
    this.isInitialized = true;
    this.startSilentMediaChannel();

    const ready = this.ensureAudioGraph();
    if (!ready || !this.ctx || !this.masterGain) {
      return false;
    }

    this.isMuted = false;
    this.triggerWebKitSilentBufferUnlock(this.ctx);

    if (this.ctx.state !== 'running') {
      try {
        const resumePromise = this.ctx.resume();
        if (resumePromise && typeof resumePromise.then === 'function') {
          resumePromise
            .then(() => {
              if (!this.isMuted && this.ctx && this.ctx.state === 'running') {
                this.applyMasterGainTarget();
                this.notifyRunningState();
              }
            })
            .catch(() => {
              // Wait for next trusted click/touchend gesture
            });
        }
      } catch {
        // Ignore synchronous resume error
      }
    }

    if (this.ctx.state === 'running') {
      this.applyMasterGainTarget();
      this.notifyRunningState();
      return true;
    }
    return false;
  }

  async unlockAndUnmute(): Promise<boolean> {
    if (this.unlockSync()) return true;
    if (!this.ctx) return false;
    try {
      await this.ctx.resume();
    } catch {
      return false;
    }
    if (this.ctx.state === 'running' && !this.isMuted) {
      this.applyMasterGainTarget();
      this.notifyRunningState();
      return true;
    }
    return false;
  }

  toggleMute(): boolean {
    this.isInitialized = true;
    if (this.isMuted) {
      this.unlockSync();
      return false;
    }

    this.isMuted = true;
    this.stopSilentMediaChannel();
    if (this.ctx && this.masterGain) {
      this.applyMasterGainTarget();
    }
    this.notifyRunningState();
    return true;
  }

  setMuffled(muffled: boolean): void {
    this.isMuffled = muffled;
    if (!this.ctx || !this.lowpass) return;

    const now = this.ctx.currentTime;
    const targetFreq = muffled ? 420 : 9600;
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
    if (this.visibilityListenerBound && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      this.visibilityListenerBound = false;
    }
    this.stopSilentMediaChannel();
    this.silentAudioEl = null;
    this.onRunningChange = null;
    this.stopNodes.forEach((fn) => fn());
    this.stopNodes = [];
    this.startedSynthesis = false;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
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
