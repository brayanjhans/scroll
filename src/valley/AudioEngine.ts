import * as THREE from 'three';

/**
 * Procedural nocturnal ambient soundscape integrated with Three.js AudioListener.
 * Starts muted, fades smoothly in/out when toggled, and muffles through a
 * low-pass filter during the hover dispersion transition.
 */
export class ValleyAudioStore {
  isInitialized = false;
  isMuted = true;
  private isMuffled = false;

  private listener: THREE.AudioListener | null = null;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private startedSynthesis = false;
  private chimeTimer: number | null = null;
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

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(
      this.isMuffled ? 360 : 4200,
      ctx.currentTime
    );
    lowpass.Q.setValueAtTime(0.85, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);

    lowpass.connect(masterGain);
    if (this.listener) {
      masterGain.connect(this.listener.getInput());
    } else {
      masterGain.connect(ctx.destination);
    }

    this.lowpass = lowpass;
    this.masterGain = masterGain;

    // 1. Lush nocturnal harmonic drone (D Lydian open chord: D2, A2, F#3, A3, C#4)
    const freqs = [73.42, 110.0, 185.0, 220.0, 277.18];
    const gains = [0.15, 0.11, 0.075, 0.055, 0.04];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx < 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.detune.setValueAtTime((idx - 2) * 3.5, ctx.currentTime);

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(gains[idx], ctx.currentTime);

      // Slow organic breathing LFO on each harmonic voice
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.07 + idx * 0.023, ctx.currentTime);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(gains[idx] * 0.35, ctx.currentTime);
      lfo.connect(lfoGain);
      lfoGain.connect(voiceGain.gain);

      osc.connect(voiceGain);
      voiceGain.connect(lowpass);

      osc.start();
      lfo.start();
      this.stopNodes.push(() => {
        try {
          osc.stop();
          lfo.stop();
        } catch {
          // ignore already stopped
        }
      });
    });

    // 2. Soft nocturnal valley breeze (filtered pink-ish noise buffer)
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

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(540, ctx.currentTime);
    windFilter.Q.setValueAtTime(1.4, ctx.currentTime);

    const windLfo = ctx.createOscillator();
    windLfo.frequency.setValueAtTime(0.09, ctx.currentTime);
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.setValueAtTime(220, ctx.currentTime);
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);

    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.085, ctx.currentTime);

    noiseSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(lowpass);

    noiseSrc.start();
    windLfo.start();
    this.stopNodes.push(() => {
      try {
        noiseSrc.stop();
        windLfo.stop();
      } catch {
        // ignore
      }
    });

    // 3. Delicate sparse nocturnal dewdrop harmonic chimes
    const chimeNotes = [587.33, 659.25, 739.99, 880.0, 1108.73];
    const scheduleChime = () => {
      if (!this.ctx || !this.lowpass) return;
      if (!this.isMuted && this.ctx.state === 'running') {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(
          chimeNotes[Math.floor(Math.random() * chimeNotes.length)],
          now
        );
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(0.032, now + 0.14);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);
        osc.connect(env);
        env.connect(this.lowpass);
        osc.start(now);
        osc.stop(now + 3.5);
      }
      this.chimeTimer = window.setTimeout(
        scheduleChime,
        2800 + Math.random() * 3600
      );
    };
    this.chimeTimer = window.setTimeout(scheduleChime, 1600);

    this.startedSynthesis = true;
    return true;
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
      this.masterGain.gain.exponentialRampToValueAtTime(0.45, now + 0.85);
    }

    return this.isMuted;
  }

  setMuffled(muffled: boolean): void {
    this.isMuffled = muffled;
    if (!this.ctx || !this.lowpass) return;

    const now = this.ctx.currentTime;
    const targetFreq = muffled ? 360 : 4200;
    this.lowpass.frequency.cancelScheduledValues(now);
    this.lowpass.frequency.setValueAtTime(
      Math.max(100, this.lowpass.frequency.value),
      now
    );
    this.lowpass.frequency.exponentialRampToValueAtTime(
      targetFreq,
      now + (muffled ? 0.65 : 0.85)
    );
  }

  dispose(): void {
    if (this.chimeTimer !== null) {
      clearTimeout(this.chimeTimer);
      this.chimeTimer = null;
    }
    this.stopNodes.forEach((fn) => fn());
    this.stopNodes = [];
    this.startedSynthesis = false;
    if (this.ctx && !this.listener) {
      void this.ctx.close();
    }
  }
}
