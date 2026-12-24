export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhase = 0;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private masterVolume = 0.65;
  private initialized = false;
  private lastGear = 1;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      // Engine harmonic layer
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 420;
      this.engineFilter.Q.value = 2.4;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOscA = this.ctx.createOscillator();
      this.engineOscA.type = 'sawtooth';
      this.engineOscA.frequency.value = 65;

      this.engineOscB = this.ctx.createOscillator();
      this.engineOscB.type = 'triangle';
      this.engineOscB.frequency.value = 130;

      this.engineOscA.connect(this.engineFilter);
      this.engineOscB.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOscA.start();
      this.engineOscB.start();

      // Turbo / Nitro whine
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 680;
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.masterGain);
      this.turboOsc.start();

      // Reusable white noise buffer for tire screech, rain & crashes
      const sampleRate = this.ctx.sampleRate;
      const len = sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, len, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const screechSrc = this.ctx.createBufferSource();
      screechSrc.buffer = this.noiseBuffer;
      screechSrc.loop = true;

      this.screechFilter = this.ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.value = 1350;
      this.screechFilter.Q.value = 6.5;

      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;

      screechSrc.connect(this.screechFilter);
      this.screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      screechSrc.start();

      // Ambient rain bed (filtered noise)
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = this.noiseBuffer;
      rainSrc.loop = true;

      this.rainFilter = this.ctx.createBiquadFilter();
      this.rainFilter.type = 'bandpass';
      this.rainFilter.frequency.value = 1850;
      this.rainFilter.Q.value = 0.7;

      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;

      rainSrc.connect(this.rainFilter);
      this.rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSrc.start();

      // Distant-to-close police siren oscillator
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'sawtooth';
      this.sirenOsc.frequency.value = 720;
      const sirenFilter = this.ctx.createBiquadFilter();
      sirenFilter.type = 'lowpass';
      sirenFilter.frequency.value = 1800;
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenOsc.connect(sirenFilter);
      sirenFilter.connect(this.sirenGain);
      this.sirenGain.connect(this.masterGain);
      this.sirenOsc.start();

      this.initialized = true;
    } catch {
      // AudioContext unavailable in restricted environments
    }
  }

  public setVolume(volume: number, muted: boolean): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public updateTelemetry(
    active: boolean,
    rpmNorm: number,
    throttle: number,
    gear: number,
    driftIntensity: number,
    nitroActive: boolean,
    speedKmh: number,
    rainIntensity = 0,
    inTunnel = false,
    policeProximity = 0,
    dt = 0.016
  ): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.engineOscA ||
      !this.engineOscB ||
      !this.engineGain ||
      !this.engineFilter ||
      !this.turboOsc ||
      !this.turboGain ||
      !this.screechGain ||
      !this.screechFilter ||
      !this.rainGain ||
      !this.rainFilter ||
      !this.sirenOsc ||
      !this.sirenGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.1);
      this.turboGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0, now, 0.05);
      this.rainGain.gain.setTargetAtTime(0, now, 0.15);
      this.sirenGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const baseFreq = 52 + rpmNorm * 145 + (nitroActive ? 28 : 0);
    this.engineOscA.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.engineOscB.frequency.setTargetAtTime(baseFreq * 1.995, now, 0.035);

    const tunnelBoost = inTunnel ? 320 : 0;
    const filterCutoff = 260 + rpmNorm * 1200 + throttle * 450 + (nitroActive ? 600 : 0) + tunnelBoost;
    this.engineFilter.frequency.setTargetAtTime(filterCutoff, now, 0.04);
    this.engineFilter.Q.setTargetAtTime(inTunnel ? 4.2 : 2.4, now, 0.08);

    const engLevel = (0.055 + throttle * 0.055 + rpmNorm * 0.03 + (nitroActive ? 0.03 : 0)) * (inTunnel ? 1.18 : 1);
    this.engineGain.gain.setTargetAtTime(engLevel, now, 0.04);

    // Subtle shift pop when shifting up
    if (gear > this.lastGear && gear > 1 && speedKmh > 30) {
      this.playTone(95, 0.06, 'sawtooth', 0.06);
    }
    this.lastGear = gear;

    // Turbo / Nitro whine
    const turboLevel = nitroActive ? 0.06 : Math.max(0, (rpmNorm - 0.55) * throttle * 0.025);
    this.turboOsc.frequency.setTargetAtTime(620 + rpmNorm * 820 + (nitroActive ? 380 : 0), now, 0.06);
    this.turboGain.gain.setTargetAtTime(turboLevel, now, 0.05);

    // Tire screech scaled by slip angle & speed
    const screech = Math.max(0, Math.min(1, driftIntensity)) * Math.min(1, speedKmh / 55);
    this.screechFilter.frequency.setTargetAtTime(1150 + screech * 500, now, 0.04);
    this.screechGain.gain.setTargetAtTime(screech * 0.075, now, 0.04);

    // Ambient rain patter (muffled inside highway tunnel)
    const rainTarget = Math.max(0, Math.min(1, rainIntensity)) * (inTunnel ? 0.015 : 0.075);
    this.rainFilter.frequency.setTargetAtTime(inTunnel ? 620 : 1850 + rainIntensity * 400, now, 0.15);
    this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.15);

    // Modulated wailing police siren
    if (policeProximity > 0.03) {
      this.sirenPhase += dt * (policeProximity > 0.65 ? 5.2 : 2.8);
      const wail = 690 + Math.sin(this.sirenPhase) * 240;
      this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.03);
      this.sirenGain.gain.setTargetAtTime(policeProximity * 0.06, now, 0.06);
    } else {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.1);
    }
  }

  public playImpact(strength = 0.6): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const s = Math.max(0.15, Math.min(1, strength));
    const now = this.ctx.currentTime;

    // Low chassis thud
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110 + s * 40, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    g.gain.setValueAtTime(0.24 * s, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);

    // Crunch noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900 + s * 1400, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.16 * s, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(f);
    f.connect(ng);
    ng.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.16);
  }

  public playCountdownBeep(isGo: boolean): void {
    if (isGo) {
      this.playTone(880, 0.34, 'triangle', 0.16);
      this.playTone(1320, 0.28, 'sine', 0.1);
    } else {
      this.playTone(440, 0.14, 'triangle', 0.12);
    }
  }

  public playCheckpoint(): void {
    this.playTone(660, 0.08, 'sine', 0.07);
  }

  public playLapComplete(isFinal: boolean): void {
    if (isFinal) {
      this.playTone(523.25, 0.14, 'triangle', 0.12, 0);
      this.playTone(659.25, 0.14, 'triangle', 0.12, 0.11);
      this.playTone(783.99, 0.18, 'triangle', 0.13, 0.22);
      this.playTone(1046.5, 0.42, 'triangle', 0.14, 0.34);
    } else {
      this.playTone(587.33, 0.11, 'triangle', 0.1, 0);
      this.playTone(880, 0.24, 'triangle', 0.12, 0.1);
    }
  }

  public playBusted(): void {
    this.playTone(320, 0.22, 'sawtooth', 0.14, 0);
    this.playTone(230, 0.26, 'sawtooth', 0.14, 0.16);
    this.playTone(145, 0.45, 'sawtooth', 0.16, 0.34);
  }

  public playElimination(): void {
    this.playTone(410, 0.15, 'triangle', 0.12, 0);
    this.playTone(290, 0.22, 'triangle', 0.13, 0.12);
    this.playTone(190, 0.32, 'sawtooth', 0.1, 0.26);
  }

  public playUiClick(): void {
    this.playTone(520, 0.045, 'sine', 0.05);
  }

  public playUpgrade(): void {
    this.playTone(440, 0.08, 'triangle', 0.09, 0);
    this.playTone(659.25, 0.12, 'triangle', 0.1, 0.07);
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
