import { SimSample, FINISH_X } from "../simulation/brachistochronePhysics";

export class DocumentaryAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;

  private subOsc: OscillatorNode | null = null;
  private fifthOsc: OscillatorNode | null = null;
  private highPadOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;

  private rumbleGain: GainNode | null = null;
  private rumbleFilter: BiquadFilterNode | null = null;

  private isMuted = false;
  private initialized = false;
  private lastFilmTime = -1;
  private triggeredRelease = false;
  private triggeredValleyFinish = false;
  private triggeredLinearFinish = false;

  public init(): void {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.isMuted ? 0 : 0.72;
    masterGain.connect(ctx.destination);
    this.masterGain = masterGain;

    const streamDest = ctx.createMediaStreamDestination();
    masterGain.connect(streamDest);
    this.streamDest = streamDest;

    // 1. Cinematic Documentary Drone (A1 = 55Hz, E2 = 82.41Hz, A3 = 220Hz)
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = "lowpass";
    droneFilter.frequency.value = 180;
    droneFilter.Q.value = 1.8;

    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.0001;

    const subOsc = ctx.createOscillator();
    subOsc.type = "sawtooth";
    subOsc.frequency.value = 55;

    const fifthOsc = ctx.createOscillator();
    fifthOsc.type = "triangle";
    fifthOsc.frequency.value = 82.41;

    const highPadOsc = ctx.createOscillator();
    highPadOsc.type = "sine";
    highPadOsc.frequency.value = 220;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.35;
    const fifthGain = ctx.createGain();
    fifthGain.gain.value = 0.25;
    const highGain = ctx.createGain();
    highGain.gain.value = 0.14;

    subOsc.connect(subGain);
    fifthOsc.connect(fifthGain);
    highPadOsc.connect(highGain);

    subGain.connect(droneFilter);
    fifthGain.connect(droneFilter);
    highGain.connect(droneFilter);

    droneFilter.connect(droneGain);
    droneGain.connect(masterGain);

    subOsc.start();
    fifthOsc.start();
    highPadOsc.start();

    this.subOsc = subOsc;
    this.fifthOsc = fifthOsc;
    this.highPadOsc = highPadOsc;
    this.droneFilter = droneFilter;
    this.droneGain = droneGain;

    // 2. Iron Sphere Rolling Resonance (filtered noise buffer)
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = "bandpass";
    rumbleFilter.frequency.value = 120;
    rumbleFilter.Q.value = 2.4;

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.0001;

    noiseSource.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(masterGain);
    noiseSource.start();

    this.rumbleFilter = rumbleFilter;
    this.rumbleGain = rumbleGain;
    this.initialized = true;
  }

  public getMediaStream(): MediaStream | null {
    this.init();
    return this.streamDest ? this.streamDest.stream : null;
  }

  public async resume(): Promise<void> {
    this.init();
    if (this.ctx && this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.05);
    }
  }

  public resetTriggers(): void {
    this.triggeredRelease = false;
    this.triggeredValleyFinish = false;
    this.triggeredLinearFinish = false;
  }

  private triggerImpact(freqStart: number, freqEnd: number, duration: number, gainPeak: number): void {
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  private triggerMetallicClack(): void {
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(940, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.14);

    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);

    this.triggerImpact(110, 34, 0.65, 0.42);
  }

  public update(filmTime: number, isPlaying: boolean, sample: SimSample): void {
    if (!this.initialized || !this.ctx || !this.droneGain || !this.droneFilter || !this.rumbleGain || !this.rumbleFilter) {
      return;
    }

    const now = this.ctx.currentTime;

    if (!isPlaying) {
      this.droneGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.rumbleGain.gain.setTargetAtTime(0.0001, now, 0.05);
      this.lastFilmTime = filmTime;
      return;
    }

    // Detect seeks backward to re-arm one-shot triggers
    if (this.lastFilmTime > filmTime + 0.25) {
      if (filmTime < 36) this.triggeredRelease = false;
      if (sample.valley.x < FINISH_X) this.triggeredValleyFinish = false;
      if (sample.linear.x < FINISH_X) this.triggeredLinearFinish = false;
    }

    // One-shot cues during normal playback
    if (filmTime >= 36 && this.lastFilmTime < 36 && !this.triggeredRelease) {
      this.triggeredRelease = true;
      this.triggerMetallicClack();
    }

    if (sample.valley.x >= FINISH_X && !this.triggeredValleyFinish && filmTime >= 36 && filmTime < 90) {
      this.triggeredValleyFinish = true;
      this.triggerImpact(135, 38, 1.35, 0.55);
    }

    if (sample.linear.x >= FINISH_X && !this.triggeredLinearFinish && filmTime >= 36 && filmTime < 90) {
      this.triggeredLinearFinish = true;
      this.triggerImpact(90, 45, 0.5, 0.22);
    }

    // Drone envelope across the 6 Acts (0..120s)
    let targetDroneGain = 0.22;
    let targetCutoff = 160;

    if (filmTime < 18) {
      targetDroneGain = 0.14 + (filmTime / 18) * 0.08;
      targetCutoff = 130 + (filmTime / 18) * 70;
    } else if (filmTime < 36) {
      // Rising tension before release
      const u = (filmTime - 18) / 18;
      targetDroneGain = 0.22 + u * 0.14;
      targetCutoff = 200 + u * 240;
    } else if (filmTime < 56) {
      // Deep valley descent
      const u = (filmTime - 36) / 20;
      targetDroneGain = 0.36;
      targetCutoff = 440 + Math.sin(u * Math.PI) * 280;
    } else if (filmTime < 78) {
      // Climb & Finish surge
      const u = (filmTime - 56) / 22;
      targetDroneGain = 0.38 + u * 0.08;
      targetCutoff = 520 + u * 360;
    } else if (filmTime < 102) {
      // Open horizon expansion
      targetDroneGain = 0.32;
      targetCutoff = 420;
    } else {
      // Solemn finale fade
      const u = (filmTime - 102) / 18;
      targetDroneGain = 0.28 * (1 - u * 0.85);
      targetCutoff = 320 - u * 180;
    }

    // Shift harmonic pad slightly in Act VI for emotional resolution
    if (this.highPadOsc && this.fifthOsc && this.subOsc) {
      if (filmTime >= 102) {
        this.highPadOsc.frequency.setTargetAtTime(261.63, now, 0.6); // C4 major lift
      } else if (filmTime >= 56 && filmTime < 78) {
        this.highPadOsc.frequency.setTargetAtTime(246.94, now, 0.4); // B3 tension
      } else {
        this.highPadOsc.frequency.setTargetAtTime(220, now, 0.4);
      }
    }

    this.droneGain.gain.setTargetAtTime(targetDroneGain, now, 0.12);
    this.droneFilter.frequency.setTargetAtTime(targetCutoff, now, 0.12);

    // Rolling iron rumble proportional to live speed after release
    if (filmTime >= 36 && filmTime < 106) {
      const peakVel = Math.max(sample.linear.v, sample.valley.v);
      const normVel = Math.min(1, peakVel / 29);
      const slowMoDim = filmTime >= 44 && filmTime < 56 ? 0.65 : 1.0;
      this.rumbleGain.gain.setTargetAtTime(normVel * 0.42 * slowMoDim, now, 0.06);
      this.rumbleFilter.frequency.setTargetAtTime(90 + normVel * 320, now, 0.06);
    } else {
      this.rumbleGain.gain.setTargetAtTime(0.0001, now, 0.1);
    }

    this.lastFilmTime = filmTime;
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
