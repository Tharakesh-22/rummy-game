/**
 * SoundService handles browser-local Web Audio synthesized notifications.
 *
 * Requirements:
 * - Plays only for the player whose turn it is
 * - NOT broadcast through Socket.IO
 * - NOT played for other players
 * - Plays once when entering that player's DRAW phase
 * - Does not play repeatedly every render
 * - Unlocks gracefully on standard browser user interaction
 * - Never interferes with gameplay if audio is unavailable or blocked
 */
class SoundService {
  private audioCtx: AudioContext | null = null;
  private isAudioUnlocked = false;
  private muted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = localStorage.getItem('rummy_sound_muted') === 'true';
      } catch {
        this.muted = false;
      }

      const unlockAudio = () => {
        try {
          const ctx = this.getAudioContext();
          if (ctx && ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }
          this.isAudioUnlocked = true;
        } catch {
          // Ignore
        }
        window.removeEventListener('pointerdown', unlockAudio);
        window.removeEventListener('keydown', unlockAudio);
      };

      window.addEventListener('pointerdown', unlockAudio, { passive: true, once: true });
      window.addEventListener('keydown', unlockAudio, { passive: true, once: true });
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem('rummy_sound_muted', String(muted));
    } catch {
      // Ignore
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.audioCtx) {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxClass) {
        try {
          this.audioCtx = new AudioCtxClass();
        } catch {
          this.audioCtx = null;
        }
      }
    }

    return this.audioCtx;
  }

  /**
   * Plays a pleasant dual-tone chime locally to alert the player that it is their turn to draw.
   */
  public playTurnNotification(): void {
    if (this.muted) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;

      // Note 1: E5 (659.25 Hz) -> Note 2: A5 (880.00 Hz)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(659.25, now);
      osc.frequency.setValueAtTime(880.0, now + 0.12);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.38);
    } catch {
      // Audio failure must never crash or interfere with game logic
    }
  }
}

export const soundService = new SoundService();
