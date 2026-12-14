export class CosmicAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private ytAudioEnabled = true;
  private isPaused = false;
  private bgmVolume = 0.55;
  private sfxVolume = 0.8;

  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmIntensity = 0; // 0..1 scales with threat level

  private ensureCtx(): AudioContext | null {
    if (!this.ytAudioEnabled) return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.bgmGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyGains();
    }
    if (this.ctx.state === 'suspended' && !this.isPaused) {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureCtx();
  }

  public setVolumes(bgmPct: number, sfxPct: number): void {
    this.bgmVolume = Math.max(0, Math.min(1, bgmPct / 100));
    this.sfxVolume = Math.max(0, Math.min(1, sfxPct / 100));
    this.applyGains();
  }

  public setSystemAudioEnabled(enabled: boolean): void {
    this.ytAudioEnabled = enabled;
    this.applyGains();
    if (!enabled && this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    } else if (enabled && !this.isPaused && this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused && this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    } else if (!paused && this.ytAudioEnabled && this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setIntensity(level: number): void {
    this.bgmIntensity = Math.max(0, Math.min(1, level));
  }

  private applyGains(): void {
    if (!this.masterGain || !this.bgmGain || !this.sfxGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.ytAudioEnabled ? 1 : 0, now, 0.02);
    this.bgmGain.gain.setTargetAtTime(this.bgmVolume * 0.24, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.sfxVolume * 0.45, now, 0.02);
  }

  public startBGM(): void {
    if (this.bgmTimer !== null) return;
    // Original cosmic synthwave pentatonic progression (D minor / F major cosmic feel)
    const bassSeq = [73.42, 73.42, 87.31, 87.31, 98.0, 98.0, 65.41, 82.41];
    const arpSeq = [
      293.66, 349.23, 440.0, 523.25, 587.33, 523.25, 440.0, 349.23,
      329.63, 392.0, 493.88, 587.33, 659.25, 587.33, 493.88, 392.0,
    ];

    this.bgmTimer = window.setInterval(() => {
      if (!this.ytAudioEnabled || this.isPaused || this.bgmVolume <= 0.01) return;
      const ctx = this.ctx;
      if (!ctx || ctx.state !== 'running' || !this.bgmGain) return;

      const now = ctx.currentTime;
      const step = this.bgmStep++;

      // Warm sub bass pulse on every 2nd step
      if (step % 2 === 0) {
        const bassFreq = bassSeq[Math.floor(step / 4) % bassSeq.length];
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(bassFreq, now);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(260 + this.bgmIntensity * 320, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.32, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + 0.36);
      }

      // Sparkling cosmic arpeggio
      const arpFreq = arpSeq[step % arpSeq.length] * (step % 32 >= 24 ? 1.5 : 1);
      const arpOsc = ctx.createOscillator();
      const arpGain = ctx.createGain();
      arpOsc.type = 'triangle';
      arpOsc.frequency.setValueAtTime(arpFreq, now);
      arpGain.gain.setValueAtTime(0.001, now);
      arpGain.gain.linearRampToValueAtTime(0.16 + this.bgmIntensity * 0.08, now + 0.015);
      arpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      arpOsc.connect(arpGain);
      arpGain.connect(this.bgmGain);
      arpOsc.start(now);
      arpOsc.stop(now + 0.22);

      // Subtle hi-hat pulse at higher intensity
      if (this.bgmIntensity > 0.25 && step % 2 === 1) {
        this.noiseBurst(0.035, 0.06 * this.bgmIntensity, 6500, this.bgmGain);
      }
    }, 185);
  }

  private tone(
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType = 'sine',
    vol = 0.22,
    delay = 0
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(32, f1), now + dur);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private noiseBurst(dur: number, vol: number, freq: number, dest?: AudioNode): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxGain) return;
    const target = dest ?? this.sfxGain;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(target);
    src.start(now);
  }

  public playClick(): void {
    this.tone(620, 880, 0.055, 'triangle', 0.16);
  }

  public playEat(combo: number): void {
    const pitch = 480 * Math.pow(1.045, Math.min(16, combo));
    this.tone(pitch, pitch * 1.38, 0.085, 'sine', 0.17);
  }

  public playBigEat(): void {
    this.tone(240, 560, 0.14, 'triangle', 0.25);
    this.tone(520, 880, 0.18, 'sine', 0.18, 0.04);
  }

  public playBoostStart(): void {
    this.tone(180, 420, 0.12, 'sawtooth', 0.1);
    this.noiseBurst(0.14, 0.11, 1400);
  }

  public playBiteSlice(): void {
    this.tone(170, 52, 0.24, 'sawtooth', 0.34);
    this.tone(920, 280, 0.16, 'triangle', 0.24, 0.02);
    this.noiseBurst(0.18, 0.26, 950);
  }

  public playCrownSteal(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, n * 1.03, 0.22, 'triangle', 0.22, idx * 0.065);
    });
  }

  public playNearMiss(): void {
    this.tone(1100, 1760, 0.09, 'sine', 0.18);
    this.tone(1480, 920, 0.09, 'triangle', 0.12, 0.04);
  }

  public playWarning(): void {
    this.tone(740, 620, 0.12, 'square', 0.11);
    this.tone(740, 620, 0.12, 'square', 0.11, 0.16);
  }

  public playSolarSweep(): void {
    this.tone(260, 95, 0.42, 'sawtooth', 0.18);
    this.noiseBurst(0.38, 0.2, 620);
  }

  public playMilestone(): void {
    this.tone(440, 554.37, 0.14, 'triangle', 0.22);
    this.tone(554.37, 659.25, 0.14, 'triangle', 0.22, 0.09);
    this.tone(659.25, 880, 0.26, 'sine', 0.24, 0.18);
  }

  public playDeath(): void {
    this.tone(320, 55, 0.52, 'sawtooth', 0.32);
    this.tone(180, 42, 0.62, 'triangle', 0.28, 0.06);
    this.noiseBurst(0.45, 0.3, 450);
  }
}
