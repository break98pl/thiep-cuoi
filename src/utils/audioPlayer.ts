// Gentle romantic wedding music-box synthesizer (Canon in D inspired arpeggio)
// Works 100% locally without relying on external MP3 URLs.

class WeddingAudioPlayer {
  private ctx: AudioContext | null = null;
  private isPlaying = false;
  private timerId: number | null = null;
  private step = 0;

  // Soft Canon-in-D inspired arpeggio frequencies (Hz)
  private readonly melody: number[] = [
    // D major
    293.66, 369.99, 440.0, 587.33,
    // A major
    220.0, 277.18, 329.63, 440.0,
    // B minor
    246.94, 293.66, 369.99, 493.88,
    // F# minor
    185.0, 220.0, 277.18, 369.99,
    // G major
    196.0, 246.94, 293.66, 392.0,
    // D major
    293.66, 369.99, 440.0, 587.33,
    // G major
    196.0, 246.94, 392.0, 493.88,
    // A7 -> resolve
    220.0, 277.18, 329.63, 440.0,
  ];

  private readonly topNotes: (number | null)[] = [
    739.99, null, 659.25, null,
    587.33, null, 554.37, null,
    493.88, null, 440.0, null,
    493.88, null, 554.37, null,
    587.33, null, 659.25, null,
    739.99, null, 880.0, null,
    783.99, null, 739.99, null,
    659.25, null, 554.37, null,
  ];

  private playTone(freq: number, volume: number, duration: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const oscOver = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    oscOver.type = 'triangle';
    oscOver.frequency.setValueAtTime(freq * 2, now);

    const overGain = this.ctx.createGain();
    overGain.gain.setValueAtTime(0.08, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    oscOver.connect(overGain);
    overGain.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    oscOver.start(now);
    osc.stop(now + duration + 0.05);
    oscOver.stop(now + duration + 0.05);
  }

  public start(): boolean {
    if (this.isPlaying) return true;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    this.isPlaying = true;
    const tick = () => {
      if (!this.isPlaying) return;
      const idx = this.step % this.melody.length;
      this.playTone(this.melody[idx], 0.055, 1.35);
      const top = this.topNotes[idx];
      if (top) {
        this.playTone(top, 0.032, 1.7);
      }
      this.step += 1;
      this.timerId = window.setTimeout(tick, 540);
    };

    tick();
    return true;
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  public toggle(): boolean {
    if (this.isPlaying) {
      this.stop();
      return false;
    }
    return this.start();
  }
}

export const weddingAudio = new WeddingAudioPlayer();
