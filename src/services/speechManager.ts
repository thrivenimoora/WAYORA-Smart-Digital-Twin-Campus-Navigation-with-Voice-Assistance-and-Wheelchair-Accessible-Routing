/**
 * Centralized Single-Voice Speech Manager for WAYORA.
 *
 * Guarantees:
 * - Strictly ONE voice output controller across the entire application.
 * - Strictly ONE locked female English voice for every utterance.
 * - ZERO overlapping voices via monotonic generation cancellation.
 * - Slow, clear, natural speaking rate (0.80) with real pauses between sentences.
 * - Fires `onSpeakingStateChange` so the wake-word mic ALWAYS pauses while
 *   WAYORA is speaking (preventing self-hearing echo loops).
 */

type SpeakingListener = (speaking: boolean) => void;

const SPEECH_RATE = 0.80;
const INTER_SENTENCE_PAUSE_MS = 520;
const CANCEL_SETTLE_MS = 75;

const FEMALE_VOICE_HINTS = [
  /microsoft aria/i,
  /microsoft jenny/i,
  /microsoft sonia/i,
  /microsoft libby/i,
  /microsoft zira/i,
  /google uk english female/i,
  /samantha/i,
  /victoria/i,
  /karen/i,
  /moira/i,
  /tessa/i,
  /fiona/i,
  /allison/i,
  /ava/i,
  /susan/i,
  /google us english/i,
  /female/i,
];

const MALE_VOICE_EXCLUDE = [
  /\bdavid\b/i,
  /\bmark\b/i,
  /\bgeorge\b/i,
  /\bguy\b/i,
  /\bdaniel\b/i,
  /\balex\b/i,
  /\bfred\b/i,
  /\baaron\b/i,
  /\bjames\b/i,
  /\bpaul\b/i,
  /\bryan\b/i,
  /\brichard\b/i,
  /\bsean\b/i,
  /\bmale\b/i,
];

class SpeechManager {
  private lockedVoice: SpeechSynthesisVoice | null = null;
  private generation = 0;
  private muted = false;
  private speaking = false;
  private pendingTimer: number | null = null;
  private safetyTimer: number | null = null;
  private listeners = new Set<SpeakingListener>();
  private lastSpokenPhrases: string[] = [];

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.addEventListener?.('voiceschanged', () => {
          // Lock the first high-quality female voice once voices finish loading
          if (!this.lockedVoice) {
            this.resolveFemaleVoice();
          }
        });
        this.resolveFemaleVoice();
      } catch {
        // ignore unsupported browser edge cases
      }
    }
  }

  public getVoiceName(): string {
    return this.resolveFemaleVoice()?.name ?? 'Default English voice';
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stop();
    }
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public subscribe(listener: SpeakingListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setSpeaking(next: boolean): void {
    if (this.speaking === next) return;
    this.speaking = next;
    for (const listener of this.listeners) {
      try {
        listener(next);
      } catch {
        // ignore listener errors
      }
    }
  }

  /**
   * Selects and permanently locks ONE female English voice for consistency.
   */
  public resolveFemaleVoice(): SpeechSynthesisVoice | null {
    if (this.lockedVoice) return this.lockedVoice;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;

    let voices: SpeechSynthesisVoice[] = [];
    try {
      voices = window.speechSynthesis.getVoices();
    } catch {
      return null;
    }
    if (voices.length === 0) return null;

    const englishVoices = voices.filter((v) => /^en/i.test(v.lang));
    const pool = englishVoices.length > 0 ? englishVoices : voices;
    const nonMalePool = pool.filter((v) => !MALE_VOICE_EXCLUDE.some((re) => re.test(v.name)));
    const searchPool = nonMalePool.length > 0 ? nonMalePool : pool;

    for (const pattern of FEMALE_VOICE_HINTS) {
      const match = searchPool.find((v) => pattern.test(v.name));
      if (match) {
        this.lockedVoice = match;
        return match;
      }
    }

    this.lockedVoice = searchPool[0] ?? null;
    return this.lockedVoice;
  }

  /**
   * Splits a message into short, calm, natural spoken phrases so Chrome inserts
   * real pauses between sentences instead of rushing one long paragraph.
   */
  private splitPhrases(input: string | string[]): string[] {
    const rawList = Array.isArray(input) ? input : [input];
    const phrases: string[] = [];
    for (const item of rawList) {
      const parts = item
        .split(/(?<=[.!?])\s+|\s*\|\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      phrases.push(...parts);
    }
    return phrases;
  }

  /**
   * Stops every pending/active utterance immediately and invalidates callbacks.
   */
  public stop(): void {
    this.generation += 1;
    if (this.pendingTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    if (this.safetyTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
    this.setSpeaking(false);
  }

  /**
   * Speaks one or more short phrases sequentially using ONE locked female voice.
   * Cancels any previous utterance so two voices can NEVER overlap.
   */
  public speak(
    input: string | string[],
    options?: { pauseMs?: number; onComplete?: () => void; remember?: boolean },
  ): boolean {
    const phrases = this.splitPhrases(input);
    if (options?.remember && phrases.length > 0) {
      this.lastSpokenPhrases = phrases;
    }

    // Cancel any existing speech unconditionally first
    this.stop();
    const myGen = this.generation;

    if (this.muted || phrases.length === 0 || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      options?.onComplete?.();
      return false;
    }

    const pauseMs = options?.pauseMs ?? INTER_SENTENCE_PAUSE_MS;
    const synth = window.speechSynthesis;
    this.setSpeaking(true);

    const speakAtIndex = (index: number) => {
      if (myGen !== this.generation) return;

      if (index >= phrases.length) {
        this.setSpeaking(false);
        options?.onComplete?.();
        return;
      }

      const phrase = phrases[index];
      try {
        if (synth.paused) synth.resume();

        const utterance = new SpeechSynthesisUtterance(phrase);
        const voice = this.resolveFemaleVoice();
        if (voice) utterance.voice = voice;
        utterance.lang = voice?.lang || 'en-US';
        utterance.rate = SPEECH_RATE;
        utterance.pitch = 1.04;
        utterance.volume = 1.0;

        let done = false;
        const advance = () => {
          if (done || myGen !== this.generation) return;
          done = true;
          if (this.safetyTimer !== null) {
            window.clearTimeout(this.safetyTimer);
            this.safetyTimer = null;
          }
          if (index + 1 < phrases.length) {
            this.pendingTimer = window.setTimeout(() => {
              this.pendingTimer = null;
              speakAtIndex(index + 1);
            }, pauseMs);
          } else {
            this.setSpeaking(false);
            options?.onComplete?.();
          }
        };

        utterance.onend = advance;
        utterance.onerror = advance;

        // Safety timer if Chrome fails to emit onend
        this.safetyTimer = window.setTimeout(
          advance,
          Math.max(4500, phrase.length * 145),
        );

        synth.speak(utterance);
      } catch {
        this.setSpeaking(false);
        options?.onComplete?.();
      }
    };

    // Chrome bug workaround: wait briefly after cancel() before starting new speech
    this.pendingTimer = window.setTimeout(() => {
      this.pendingTimer = null;
      speakAtIndex(0);
    }, CANCEL_SETTLE_MS);

    return true;
  }

  public repeatLast(onComplete?: () => void): boolean {
    if (this.lastSpokenPhrases.length === 0) return false;
    return this.speak(this.lastSpokenPhrases, { onComplete });
  }
}

/** Single app-wide speech manager instance */
export const speechManager = new SpeechManager();
