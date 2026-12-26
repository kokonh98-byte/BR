class ArcadeAudio {
  private ctx: AudioContext | null = null;
  public sfxEnabled = true;
  public musicEnabled = false;
  public masterMuted = false;
  public masterVolume = 1.0;
  public sfxVolume = 0.8;
  public uiVolume = 0.75;
  public musicVolume = 0.5;
  private musicTimer: number | null = null;
  private step = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const savedMasterVol = window.localStorage.getItem('ballrun_master_vol');
        const savedSfxVol = window.localStorage.getItem('ballrun_sfx_vol');
        const savedUiVol = window.localStorage.getItem('ballrun_ui_vol');
        const savedMusicVol = window.localStorage.getItem('ballrun_music_vol');
        const savedSfxOn = window.localStorage.getItem('ballrun_sfx_on');
        const savedMasterMuted = window.localStorage.getItem('ballrun_master_muted');
        if (savedMasterVol !== null && Number.isFinite(Number(savedMasterVol))) {
          this.masterVolume = Math.max(0, Math.min(1, Number(savedMasterVol)));
        }
        if (savedSfxVol !== null && Number.isFinite(Number(savedSfxVol))) {
          this.sfxVolume = Math.max(0, Math.min(1, Number(savedSfxVol)));
        }
        if (savedUiVol !== null && Number.isFinite(Number(savedUiVol))) {
          this.uiVolume = Math.max(0, Math.min(1, Number(savedUiVol)));
        }
        if (savedMusicVol !== null && Number.isFinite(Number(savedMusicVol))) {
          this.musicVolume = Math.max(0, Math.min(1, Number(savedMusicVol)));
        }
        if (savedSfxOn === '0') this.sfxEnabled = false;
        if (savedMasterMuted === '1') this.masterMuted = true;
      } catch {
        // ignore storage errors
      }
      const unlock = () => {
        this.getCtx();
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
    }
  }

  setMasterMuted(muted: boolean) {
    this.masterMuted = muted;
    try {
      window.localStorage.setItem('ballrun_master_muted', muted ? '1' : '0');
    } catch {
      // ignore
    }
    if (muted && this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    } else if (!muted && this.musicEnabled && this.musicVolume > 0.001) {
      this.setMusic(true);
    }
  }

  setSfxEnabled(enabled: boolean) {
    this.sfxEnabled = enabled;
    try {
      window.localStorage.setItem('ballrun_sfx_on', enabled ? '1' : '0');
    } catch {
      // ignore
    }
  }

  setSfxVolume(vol: number) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.8));
    this.sfxVolume = clamped;
    this.sfxEnabled = clamped > 0.001;
    try {
      window.localStorage.setItem('ballrun_sfx_vol', String(clamped));
      window.localStorage.setItem('ballrun_sfx_on', this.sfxEnabled ? '1' : '0');
    } catch {
      // ignore
    }
  }

  setMasterVolume(vol: number) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 1.0));
    this.masterVolume = clamped;
    this.masterMuted = clamped <= 0.001;
    try {
      window.localStorage.setItem('ballrun_master_vol', String(clamped));
      window.localStorage.setItem('ballrun_master_muted', this.masterMuted ? '1' : '0');
    } catch {
      // ignore
    }
    if (this.masterMuted && this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    } else if (!this.masterMuted && this.musicEnabled && this.musicVolume > 0.001 && this.musicTimer === null) {
      this.setMusic(true);
    }
  }

  setUiVolume(vol: number) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.75));
    this.uiVolume = clamped;
    try {
      window.localStorage.setItem('ballrun_ui_vol', String(clamped));
    } catch {
      // ignore
    }
  }

  setMusicVolume(vol: number) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.5));
    this.musicVolume = clamped;
    try {
      window.localStorage.setItem('ballrun_music_vol', String(clamped));
    } catch {
      // ignore
    }
    if (clamped <= 0.001 && this.musicEnabled) {
      this.setMusic(false);
    } else if (clamped > 0.001 && !this.musicEnabled) {
      this.setMusic(true);
    }
  }

  private getCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType = 'sine',
    gainVal = 0.14,
    channel: 'sfx' | 'ui' = 'sfx',
  ) {
    if (this.masterMuted || this.masterVolume <= 0.001) return;
    const chVol = channel === 'ui' ? this.uiVolume : (this.sfxEnabled ? this.sfxVolume : 0);
    if (chVol <= 0.001) return;
    const ctx = this.getCtx();
    if (!ctx) return;
    const scaledGain = Math.max(0.002, gainVal * chVol * this.masterVolume);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    }
    gain.gain.setValueAtTime(scaledGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  click() {
    this.tone(540, 720, 0.06, 'triangle', 0.08, 'ui');
  }

  tab() {
    this.tone(660, 840, 0.05, 'sine', 0.06, 'ui');
  }

  equip() {
    this.tone(480, 760, 0.09, 'triangle', 0.09, 'ui');
  }

  jump(isDouble = false) {
    this.tone(isDouble ? 420 : 280, isDouble ? 780 : 560, 0.14, 'triangle', 0.12);
  }

  land() {
    this.tone(155, 72, 0.085, 'sine', 0.09);
  }

  spring() {
    this.tone(240, 920, 0.26, 'sine', 0.16);
  }

  boxJump(combo = 1) {
    const base = 360 + Math.min(8, Math.max(0, combo - 1)) * 75;
    this.tone(base, base * 1.68, 0.13, 'triangle', 0.11);
    if (combo >= 2) {
      setTimeout(() => this.tone(base * 1.5, base * 2.1, 0.14, 'sine', 0.1), 55);
    }
  }

  slide() {
    this.tone(240, 95, 0.11, 'sine', 0.08);
  }

  coin(isBlue = false) {
    if (isBlue) {
      this.tone(880, 1320, 0.14, 'sine', 0.14);
      setTimeout(() => this.tone(1320, 1760, 0.16, 'sine', 0.12), 65);
    } else {
      this.tone(980, 1480, 0.11, 'sine', 0.11);
    }
  }

  powerup() {
    this.tone(330, 660, 0.12, 'triangle', 0.12);
    setTimeout(() => this.tone(520, 1040, 0.18, 'triangle', 0.12), 90);
  }

  offerPost() {
    this.tone(587, 784, 0.09, 'triangle', 0.1);
    setTimeout(() => this.tone(784, 987, 0.12, 'sine', 0.1), 70);
  }

  lobbyJoin() {
    this.tone(440, 660, 0.1, 'sine', 0.09);
  }

  countdown(go = false) {
    this.tone(go ? 880 : 440, go ? 1120 : 440, go ? 0.24 : 0.1, 'triangle', 0.12);
  }

  roundEnd() {
    this.tone(523.25, 659.25, 0.14, 'triangle', 0.12);
    setTimeout(() => this.tone(659.25, 783.99, 0.18, 'triangle', 0.12), 110);
  }

  victory() {
    const fanfare = [523.25, 659.25, 783.99, 1046.5];
    fanfare.forEach((freq, idx) => {
      setTimeout(() => this.tone(freq, freq * 1.03, idx === 3 ? 0.34 : 0.13, 'triangle', 0.14), idx * 105);
    });
  }

  crash() {
    this.tone(220, 65, 0.34, 'sawtooth', 0.16);
  }

  shatter() {
    this.tone(1320, 340, 0.08, 'triangle', 0.13);
    setTimeout(() => this.tone(1860, 520, 0.11, 'sine', 0.1), 28);
    setTimeout(() => this.tone(920, 220, 0.12, 'square', 0.05), 52);
  }

  coinFlip(won?: boolean) {
    if (won === undefined) {
      this.tone(720, 1080, 0.09, 'sine', 0.1);
      setTimeout(() => this.tone(860, 1280, 0.09, 'triangle', 0.09), 90);
      setTimeout(() => this.tone(960, 1440, 0.1, 'sine', 0.08), 190);
    } else if (won) {
      this.victory();
    } else {
      this.tone(320, 140, 0.24, 'triangle', 0.11);
    }
  }

  buy() {
    this.tone(523, 659, 0.09, 'triangle', 0.12);
    setTimeout(() => this.tone(659, 784, 0.14, 'triangle', 0.12), 80);
  }

  boardPlace() {
    this.tone(440, 660, 0.065, 'triangle', 0.1);
  }

  boxCapture() {
    this.tone(660, 880, 0.09, 'triangle', 0.12);
    setTimeout(() => this.tone(990, 1320, 0.12, 'sine', 0.12), 65);
  }

  millRemove() {
    this.tone(360, 160, 0.14, 'sawtooth', 0.09);
    setTimeout(() => this.tone(520, 780, 0.12, 'triangle', 0.1), 70);
  }

  rpsThrow() {
    this.tone(320, 600, 0.09, 'triangle', 0.11);
  }

  diceRoll() {
    this.tone(480, 260, 0.06, 'square', 0.07);
    setTimeout(() => this.tone(560, 320, 0.07, 'triangle', 0.08), 75);
    setTimeout(() => this.tone(640, 380, 0.07, 'triangle', 0.08), 150);
  }

  wheelSpin() {
    this.tone(720, 880, 0.045, 'triangle', 0.075);
  }

  ballRaceStart() {
    this.tone(440, 440, 0.1, 'triangle', 0.1);
    setTimeout(() => this.tone(880, 980, 0.24, 'triangle', 0.14), 150);
  }

  challengeAlert() {
    const notes = [587.33, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      setTimeout(() => this.tone(f, f * 1.04, 0.15, 'triangle', 0.13), idx * 95);
    });
  }

  errorBuzz() {
    this.tone(210, 130, 0.18, 'sawtooth', 0.09);
  }

  tradeComplete() {
    const notes = [659.25, 880, 1174.66];
    notes.forEach((f, idx) => {
      setTimeout(() => this.tone(f, f * 1.02, 0.18, 'triangle', 0.13), idx * 80);
    });
  }

  prankHit() {
    this.tone(420, 140, 0.16, 'sawtooth', 0.14);
    setTimeout(() => this.tone(680, 180, 0.18, 'triangle', 0.14), 70);
    setTimeout(() => this.tone(240, 560, 0.14, 'square', 0.08), 160);
  }

  setMusic(enabled: boolean) {
    this.musicEnabled = enabled;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (!enabled || this.masterMuted) return;
    const notes = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 293.66, 349.23];
    this.musicTimer = window.setInterval(() => {
      if (!this.musicEnabled || this.masterMuted) return;
      const ctx = this.getCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[this.step % notes.length], now);
      const mGain = Math.max(0.002, 0.07 * this.musicVolume * this.masterVolume);
      gain.gain.setValueAtTime(mGain, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
      this.step++;
    }, 260);
  }
}

export const sound = new ArcadeAudio();
