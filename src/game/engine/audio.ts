import { i18n, type Lang } from "./i18n";

/**
 * Music, voice lines (with real-time AnalyserNode lip-sync) and synthesized
 * sound effects including expressive Bichon Maltese puppy barks.
 */

interface ToneOptions {
  type?: OscillatorType;
  from: number;
  to?: number;
  dur: number;
  gain?: number;
  at?: number;
  attack?: number;
  vibrato?: number;
}

interface NoiseOptions {
  dur: number;
  gain?: number;
  at?: number;
  filter?: BiquadFilterType;
  from: number;
  to?: number;
  q?: number;
}

const MUSIC_LEVEL = 0.30;
const MUTED_KEY = "agy-is-here:muted";

function readStoredMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTED_KEY) === "1";
  } catch {
    return false;
  }
}
const DUCKED_LEVEL = 0.11;

class GameAudio {
  muted = readStoredMuted();
  unlocked = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBuf: Uint8Array<ArrayBuffer> | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private music: HTMLAudioElement | null = null;
  private currentMusicSrc: string | null = null;
  private fadingOutMusic = new Set<{ el: HTMLAudioElement; timer: number }>();
  private bufferCache = new Map<string, Promise<AudioBuffer | null>>();
  private activeSource: AudioBufferSourceNode | null = null;
  private activeHtmlVoice: HTMLAudioElement | null = null;
  private endVoice: (() => void) | null = null;
  private silentSpeech: { text: string; start: number; dur: number } | null = null;
  private silentTimer: number | null = null;
  private silentRemainingMs: number | null = null;
  private voicePaused = false;
  private held = false;
  private activeBuffer: AudioBuffer | null = null;
  private voiceStartedAt = 0;
  private voiceOffset = 0;
  private activeDone: (() => void) | null = null;
  private pausedHtmlVoice = false;
  private smoothedLevel = 0;
  private rmsPeak = 0.14;
  private rmsSlow = 0;
  private syllablePhase = 0;
  private lastLevelAt = 0;
  private fade = 0;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  isMuted = () => this.muted;

  unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.92;
      this.master.connect(this.ctx.destination);

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = 1.05;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.45;
      this.analyserBuf = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
      this.voiceGain.connect(this.analyser);
      this.analyser.connect(this.master);

      const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
    }
    void this.ctx.resume();
    this.unlocked = true;
    if (this.music?.paused) {
      void this.music.play().catch(() => {});
      const target = this.endVoice ? DUCKED_LEVEL : MUSIC_LEVEL;
      this.fadeMusic(target, 1200);
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    try {
      window.localStorage.setItem(MUTED_KEY, muted ? "1" : "0");
    } catch {
      // private mode / quota: the choice just won't survive a reload
    }
    if (this.master) this.master.gain.value = muted ? 0 : 0.92;
    if (this.music) this.music.muted = muted;
    this.fadingOutMusic.forEach((item) => {
      item.el.muted = muted;
    });
    if (this.activeHtmlVoice) this.activeHtmlVoice.muted = muted;
    this.listeners.forEach((listener) => listener());
  }

  playMusic(src: string) {
    if (this.currentMusicSrc === src && this.music) {
      if (this.unlocked && this.music.paused) {
        void this.music.play().catch(() => {});
        const target = this.endVoice ? DUCKED_LEVEL : MUSIC_LEVEL;
        this.fadeMusic(target, 900);
      }
      return;
    }

    const prev = this.music;
    this.currentMusicSrc = src;
    window.clearInterval(this.fade);

    if (prev) {
      if (prev.paused || prev.volume <= 0.005) {
        prev.pause();
      } else {
        const startVol = prev.volume;
        const startAt = performance.now();
        const fadeMs = 450;
        const entry = { el: prev, timer: 0 };
        this.fadingOutMusic.add(entry);
        entry.timer = window.setInterval(() => {
          const t = Math.min(1, (performance.now() - startAt) / fadeMs);
          prev.volume = Math.max(0, startVol * (1 - t));
          if (t >= 1) {
            window.clearInterval(entry.timer);
            prev.pause();
            this.fadingOutMusic.delete(entry);
          }
        }, 30);
      }
    }

    const music = new Audio(src);
    music.loop = true;
    music.volume = 0;
    music.muted = this.muted;
    this.music = music;
    if (this.unlocked) {
      void music.play().catch(() => {});
      const target = this.endVoice ? DUCKED_LEVEL : MUSIC_LEVEL;
      this.fadeMusic(target, prev ? 900 : 1400);
    }
  }

  private fadeMusic(to: number, ms: number) {
    const music = this.music;
    if (!music) return;
    window.clearInterval(this.fade);
    const from = music.volume;
    const clampedTo = Math.max(0, Math.min(1, to));
    const start = performance.now();
    this.fade = window.setInterval(() => {
      if (this.music !== music) {
        window.clearInterval(this.fade);
        return;
      }
      const t = Math.min(1, (performance.now() - start) / ms);
      music.volume = Math.max(0, Math.min(1, from + (clampedTo - from) * t));
      if (t >= 1) window.clearInterval(this.fade);
    }, 35);
  }

  private loadBuffer(src: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return Promise.resolve(null);
    let pending = this.bufferCache.get(src);
    if (!pending) {
      const ctx = this.ctx;
      pending = fetch(src)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
        .catch(() => null);
      this.bufferCache.set(src, pending);
    }
    return pending;
  }

  /**
   * Real-time speech energy in [0..1] for syllabic lip-sync animation.
   * Uses an adaptive rolling-peak envelope + valley detector + ~6.2 Hz syllabic
   * cadence modulator when playing via WebAudio AnalyserNode (so normalized
   * -17 LUFS speech never pins at 1.0), and a matching syllabic envelope in
   * silentSpeech / HTMLAudio fallback modes.
   */
  getSpeechLevel(): number {
    let raw = 0;
    const now = performance.now();
    const dt =
      this.lastLevelAt > 0
        ? Math.min(0.06, Math.max(0.004, (now - this.lastLevelAt) / 1000))
        : 1 / 60;
    this.lastLevelAt = now;

    if (this.voicePaused) {
      raw = 0;
    } else if (this.activeSource && this.analyser && this.analyserBuf && !this.muted) {
      this.analyser.getByteTimeDomainData(this.analyserBuf);
      let sumSq = 0;
      for (let i = 0; i < this.analyserBuf.length; i++) {
        const v = (this.analyserBuf[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / this.analyserBuf.length);
      const gate = 0.014;
      if (rms < gate) {
        // Cleanly close mouth on pauses, breaths, and unvoiced stops
        this.rmsSlow *= Math.exp(-dt * 12);
        this.rmsPeak = Math.max(0.11, this.rmsPeak * Math.exp(-dt * 1.1));
        raw = 0;
      } else {
        // Adaptive rolling peak tracks speaker volume without saturating loud speech
        if (rms > this.rmsPeak) {
          this.rmsPeak = rms;
        } else {
          this.rmsPeak = Math.max(0.11, this.rmsPeak * Math.exp(-dt * 1.35));
        }
        this.rmsSlow += (rms - this.rmsSlow) * (1 - Math.exp(-dt * 9.5));

        const span = Math.max(0.085, this.rmsPeak * 0.92 - gate);
        let norm = Math.min(1, Math.max(0, (rms - gate) / span));

        // Valley detector: real acoustic energy dips snap mouth cleanly toward closed
        const isValley = this.rmsSlow > 0.025 && rms < this.rmsSlow * 0.72;
        const isOnset = this.rmsSlow > 0.015 && rms > this.rmsSlow * 1.18;
        if (isValley) {
          norm *= 0.22;
        }

        // Advance natural ~5.9-7.0 Hz syllabic cadence when voiced energy is active
        const freqHz = 5.9 + norm * 1.1;
        this.syllablePhase = (this.syllablePhase + dt * freqHz * Math.PI * 2) % (Math.PI * 2);
        const wave = 0.5 + 0.5 * Math.sin(this.syllablePhase);
        // Sculpt crisp closed valleys and full open vowel peaks on every syllable
        const cadence = wave < 0.24 ? 0.08 : Math.pow((wave - 0.24) / 0.76, 0.82);

        raw = norm * (0.14 + 0.86 * cadence) + (isOnset ? 0.18 * norm : 0);
        raw = Math.min(1, Math.max(0, raw));
      }
    } else if (this.silentSpeech) {
      const { text, start, dur } = this.silentSpeech;
      const elapsed = now - start;
      const idx = Math.floor((elapsed / Math.max(1, dur)) * text.length);
      const ch = text[idx] ?? " ";
      this.syllablePhase = (this.syllablePhase + dt * 6.3 * Math.PI * 2) % (Math.PI * 2);
      const wave = 0.5 + 0.5 * Math.sin(this.syllablePhase);
      const pulse = wave < 0.25 ? 0 : (wave - 0.25) / 0.75;
      if (/[aeiouáéíóúü]/i.test(ch)) raw = 0.22 + 0.74 * pulse;
      else if (/[a-zñ]/i.test(ch)) raw = 0.06 + 0.44 * pulse;
      else raw = 0;
    } else if (this.activeHtmlVoice && !this.activeHtmlVoice.paused) {
      // Syllabic articulation envelope with clean closed valleys in HTMLAudio fallback
      this.syllablePhase = (this.syllablePhase + dt * 6.2 * Math.PI * 2) % (Math.PI * 2);
      const primary = Math.sin(this.syllablePhase);
      const phrase = 0.72 + 0.28 * Math.sin(now * 0.0042);
      raw = primary > -0.15 ? ((primary + 0.15) / 1.15) * phrase : 0;
    } else if (this.endVoice) {
      // Audio buffer is still decoding for the first ~50ms: gentle initial articulation
      this.syllablePhase = (this.syllablePhase + dt * 6.0 * Math.PI * 2) % (Math.PI * 2);
      const s = Math.sin(this.syllablePhase);
      raw = s > 0 ? s * 0.62 : 0;
    } else {
      this.rmsSlow *= Math.exp(-dt * 12);
    }

    const attack = 1 - Math.exp(-dt * 36);
    const release = 1 - Math.exp(-dt * 22);
    const rate = raw > this.smoothedLevel ? attack : release;
    this.smoothedLevel += (raw - this.smoothedLevel) * rate;
    if (this.smoothedLevel < 0.03) this.smoothedLevel = 0;
    return this.smoothedLevel;
  }

  /**
   * Plays a voice line by speaker + line id in the specified (or active speech) language.
   * When `text` is the line's touch-screen wording, plays "<speaker>-<id>@touch.mp3" so the
   * audio matches the subtitle, falling back to the original clip if that file is missing.
   */
  speakLine(speaker: string, id: string, text: string, lang?: Lang): Promise<void> {
    // No clip matches this wording yet: show it as a subtitle, timed like speech, in silence.
    if (i18n.isSubtitleOnly(id)) return this.speak(null, text);
    const chosen = lang ?? i18n.getSpeechLang();
    const voiceId = i18n.voiceId(id, text);
    const fallback = voiceId === id ? undefined : i18n.voiceUrl(speaker, id, chosen);
    return this.speak(i18n.voiceUrl(speaker, voiceId, chosen), text, fallback);
  }

  private clearPausedState() {
    this.voicePaused = false;
    this.activeBuffer = null;
    this.voiceStartedAt = 0;
    this.voiceOffset = 0;
    this.activeDone = null;
    this.pausedHtmlVoice = false;
    this.rmsPeak = 0.14;
    this.rmsSlow = 0;
    this.smoothedLevel = 0;
    if (this.silentTimer !== null) {
      window.clearTimeout(this.silentTimer);
      this.silentTimer = null;
    }
    this.silentRemainingMs = null;
  }

  /** Plays a voice line (or `fallbackSrc` if `src` can't load). Resolves when it ends, fails, or is stopped; never rejects. */
  speak(src: string | null, text: string, fallbackSrc?: string): Promise<void> {
    this.stopVoice();
    this.voicePaused = this.held;
    i18n.beginSpeaking();
    let ended = false;
    const releaseI18n = () => {
      if (ended) return;
      ended = true;
      i18n.endSpeaking();
    };

    const startSilent = (dur: number, onFinish: () => void) => {
      if (this.silentTimer !== null) {
        window.clearTimeout(this.silentTimer);
        this.silentTimer = null;
      }
      this.silentSpeech = { text, start: performance.now(), dur };
      this.activeDone = onFinish;
      if (this.voicePaused) {
        this.silentRemainingMs = dur;
      } else {
        this.silentTimer = window.setTimeout(() => {
          this.silentTimer = null;
          onFinish();
        }, dur);
      }
    };

    if (src === null || !this.unlocked || this.muted || !this.ctx || !this.voiceGain) {
      const dur = 800 + Math.max(12, text.length) * 46;
      return new Promise((resolve) => {
        const done = () => {
          if (this.endVoice === done) {
            this.endVoice = null;
            this.silentSpeech = null;
            this.clearPausedState();
          }
          releaseI18n();
          resolve();
        };
        this.endVoice = done;
        startSilent(dur, done);
      });
    }

    const ctx = this.ctx;
    const voiceGain = this.voiceGain;
    return new Promise((resolve) => {
      let cancelled = false;
      const done = () => {
        cancelled = true;
        if (this.activeSource) {
          try {
            this.activeSource.onended = null;
            this.activeSource.stop();
            this.activeSource.disconnect();
          } catch {
            // already stopped
          }
          this.activeSource = null;
        }
        if (this.activeHtmlVoice) {
          this.activeHtmlVoice.onended = this.activeHtmlVoice.onerror = null;
          this.activeHtmlVoice.pause();
          this.activeHtmlVoice = null;
        }
        if (this.endVoice === done) {
          this.endVoice = null;
          this.silentSpeech = null;
          this.clearPausedState();
          this.fadeMusic(MUSIC_LEVEL, 480);
        }
        releaseI18n();
        resolve();
      };
      this.endVoice = done;
      this.activeDone = done;
      this.fadeMusic(DUCKED_LEVEL, 180);

      const loaded = this.loadBuffer(src).then((buffer) =>
        buffer || !fallbackSrc ? buffer : this.loadBuffer(fallbackSrc),
      );
      void loaded.then((buffer) => {
        if (cancelled) return;
        if (buffer && ctx.state !== "closed") {
          this.activeBuffer = buffer;
          this.voiceOffset = 0;
          if (this.voicePaused) return;
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(voiceGain);
          source.onended = done;
          this.activeSource = source;
          this.voiceStartedAt = ctx.currentTime;
          source.start(0);
        } else {
          // Fallback to HTMLAudioElement; if that also fails, fall back once to text-timed silentSpeech
          const el = new Audio(fallbackSrc ?? src);
          el.muted = this.muted;
          let fellBack = false;
          const fallbackToSilent = () => {
            if (cancelled || fellBack) return;
            fellBack = true;
            el.onended = el.onerror = null;
            this.activeHtmlVoice = null;
            const dur = 800 + Math.max(12, text.length) * 46;
            startSilent(dur, done);
          };
          el.onended = done;
          el.onerror = fallbackToSilent;
          this.activeHtmlVoice = el;
          if (this.voicePaused) {
            this.pausedHtmlVoice = true;
            return;
          }
          void el.play().catch(fallbackToSilent);
        }
      });
    });
  }

  /** Pauses active voice playback (e.g., while a modal overlay is open) without firing completion. */
  pauseVoice() {
    this.held = true;
    if (this.voicePaused) return;
    this.voicePaused = true;

    if (this.activeSource && this.ctx) {
      this.voiceOffset = Math.min(
        this.activeBuffer?.duration ?? Infinity,
        this.voiceOffset + Math.max(0, this.ctx.currentTime - this.voiceStartedAt),
      );
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // already stopped
      }
      this.activeSource = null;
    }

    if (this.activeHtmlVoice && !this.activeHtmlVoice.paused) {
      this.activeHtmlVoice.pause();
      this.pausedHtmlVoice = true;
    }

    if (this.silentSpeech && this.silentTimer !== null) {
      window.clearTimeout(this.silentTimer);
      this.silentTimer = null;
      const elapsed = performance.now() - this.silentSpeech.start;
      this.silentRemainingMs = Math.max(50, this.silentSpeech.dur - elapsed);
    }
  }

  /** Resumes a voice line previously paused by `pauseVoice()`. */
  resumeVoice() {
    this.held = false;
    if (!this.voicePaused) return;
    this.voicePaused = false;

    if (this.activeBuffer && this.ctx && this.voiceGain && this.activeDone && this.ctx.state !== "closed") {
      if (this.voiceOffset >= this.activeBuffer.duration - 0.02) {
        this.activeDone();
        return;
      }
      const source = this.ctx.createBufferSource();
      source.buffer = this.activeBuffer;
      source.connect(this.voiceGain);
      source.onended = this.activeDone;
      this.activeSource = source;
      this.voiceStartedAt = this.ctx.currentTime;
      source.start(0, this.voiceOffset);
      return;
    }

    if (this.pausedHtmlVoice && this.activeHtmlVoice) {
      this.pausedHtmlVoice = false;
      void this.activeHtmlVoice.play().catch(() => this.activeHtmlVoice?.onerror?.(new Event("error")));
      return;
    }

    if (this.silentSpeech && this.silentRemainingMs !== null && this.activeDone) {
      const remaining = this.silentRemainingMs;
      this.silentRemainingMs = null;
      this.silentSpeech.start = performance.now() - (this.silentSpeech.dur - remaining);
      const finish = this.activeDone;
      this.silentTimer = window.setTimeout(() => {
        this.silentTimer = null;
        finish();
      }, remaining);
    }
  }

  stopVoice() {
    this.voicePaused = false;
    if (this.endVoice) {
      this.endVoice();
    } else {
      this.clearPausedState();
    }
  }

  private tone({ type = "sine", from, to = from, dur, gain = 0.2, at = 0, attack = 0.005, vibrato = 0 }: ToneOptions) {
    const { ctx, master } = this;
    if (!ctx || !master) return;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    if (vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 9;
      depth.gain.value = vibrato;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur);
    }
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise({ dur, gain = 0.2, at = 0, filter = "bandpass", from, to = from, q = 1 }: NoiseOptions) {
    const { ctx, master, noiseBuffer } = this;
    if (!ctx || !master || !noiseBuffer) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = filter;
    band.Q.value = q;
    band.frequency.setValueAtTime(from, t);
    band.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, dur / 3));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(band).connect(amp).connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  /**
   * Formant-shaped cute small Bichon Maltese puppy bark ("arf!").
   * Layers a resonant pitch-bent vocal pulse through two vocal-tract bandpass
   * formants plus a tiny breath puff at the onset.
   */
  private puppyArf(at = 0, pitchScale = 1, energy = 1) {
    const { ctx, master } = this;
    if (!ctx || !master) return;
    const jitter = 0.96 + Math.random() * 0.08;
    const p = pitchScale * jitter;
    const t = ctx.currentTime + at;
    const dur = 0.135;

    // Glottal source (sawtooth filtered through warm puppy vocal-tract formants)
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(480 * p, t);
    osc.frequency.exponentialRampToValueAtTime(760 * p, t + 0.032);
    osc.frequency.exponentialRampToValueAtTime(340 * p, t + dur);

    // Subtle sub-harmonic warmth
    const sub = ctx.createOscillator();
    sub.type = "triangle";
    sub.frequency.setValueAtTime(240 * p, t);
    sub.frequency.exponentialRampToValueAtTime(380 * p, t + 0.032);
    sub.frequency.exponentialRampToValueAtTime(190 * p, t + dur);

    const f1 = ctx.createBiquadFilter();
    f1.type = "bandpass";
    f1.frequency.setValueAtTime(1050 * p, t);
    f1.frequency.exponentialRampToValueAtTime(720 * p, t + dur);
    f1.Q.value = 3.2;

    const f2 = ctx.createBiquadFilter();
    f2.type = "bandpass";
    f2.frequency.setValueAtTime(2150 * p, t);
    f2.frequency.exponentialRampToValueAtTime(1400 * p, t + dur);
    f2.Q.value = 4.0;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.26 * energy, t + 0.014);
    env.gain.exponentialRampToValueAtTime(0.14 * energy, t + 0.065);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(f1);
    osc.connect(f2);
    sub.connect(f1);
    f1.connect(env);
    f2.connect(env);
    env.connect(master);

    osc.start(t);
    sub.start(t);
    osc.stop(t + dur + 0.02);
    sub.stop(t + dur + 0.02);

    // Tiny airy mouth-pop breath transient
    this.noise({ dur: 0.055, gain: 0.085 * energy, at, filter: "bandpass", from: 1700 * p, to: 950 * p, q: 1.8 });
  }

  readonly sfx = {
    hover: () => {
      this.tone({ type: "square", from: 620, to: 930, dur: 0.07, gain: 0.05 });
    },
    /** Fighting-game lock-in: a chord, a crash and a rising sweep. */
    pick: () => {
      [196, 294, 392, 588].forEach((f) => this.tone({ type: "sawtooth", from: f, dur: 0.7, gain: 0.09 }));
      this.noise({ dur: 0.5, gain: 0.22, filter: "highpass", from: 2400, to: 700 });
      this.tone({ type: "square", from: 300, to: 1800, dur: 0.32, gain: 0.07 });
      this.tone({ from: 110, to: 38, dur: 0.45, gain: 0.5 });
    },
    whoosh: () => {
      this.noise({ dur: 0.42, gain: 0.2, from: 260, to: 3200, q: 0.8 });
    },
    /** Slower, celestial shooting-star glide matching the 2.4s Aggy meteor intro. */
    comet: (dur = 2.35) => {
      this.noise({ dur, gain: 0.075, filter: "bandpass", from: 3800, to: 1100, q: 1.4 });
      this.tone({ from: 1850, to: 420, dur, gain: 0.055, attack: 0.25 });
      this.tone({ type: "triangle", from: 2600, to: 780, dur: dur * 0.9, gain: 0.03, attack: 0.2 });
    },
    impact: () => {
      this.tone({ from: 150, to: 36, dur: 0.34, gain: 0.6 });
      this.noise({ dur: 0.22, gain: 0.3, filter: "lowpass", from: 1400, to: 200 });
    },
    bonk: () => {
      this.tone({ type: "triangle", from: 320, to: 90, dur: 0.16, gain: 0.4 });
      this.noise({ dur: 0.09, gain: 0.2, filter: "lowpass", from: 900 });
    },
    sparkle: () => {
      [1319, 1760, 2093, 2637, 3136].forEach((f, i) => this.tone({ type: "triangle", from: f, dur: 0.28, gain: 0.07, at: i * 0.055 }));
    },
    step: () => {
      this.noise({ dur: 0.048, gain: 0.065, filter: "lowpass", from: 480 });
    },
    /** Cute tiny puppy yip. */
    yip: () => {
      this.puppyArf(0, 1.32, 0.85);
    },
    /** Playful Bichon Maltese double bark: "arf! arf!" */
    bark: () => {
      this.puppyArf(0, 1.05, 1.0);
      this.puppyArf(0.21, 1.16, 0.95);
    },
    /** Excited happy triple bark when named, healed, or celebrating! */
    happyBark: () => {
      this.puppyArf(0, 1.12, 0.95);
      this.puppyArf(0.18, 1.28, 1.0);
      this.puppyArf(0.38, 1.2, 0.9);
    },
    /** Soft sympathetic puppy whimper. */
    whimper: () => {
      this.tone({ from: 1120, to: 790, dur: 0.38, gain: 0.085, vibrato: 34 });
      this.tone({ from: 980, to: 680, dur: 0.44, gain: 0.075, at: 0.46, vibrato: 42 });
    },
    /** Soft gauze wrapping rustle sound during bandaging. */
    wrap: () => {
      this.noise({ dur: 0.16, gain: 0.06, filter: "bandpass", from: 1800, to: 2600, q: 1.5 });
    },
    /** Audible muffled European phone ringback + pickup click for the quick shelter call. */
    phoneCall: () => {
      this.tone({ type: "sine", from: 425, dur: 0.36, gain: 0.11, at: 0.03, attack: 0.015 });
      this.tone({ type: "sine", from: 440, dur: 0.36, gain: 0.055, at: 0.03, attack: 0.015 });
      this.noise({ dur: 0.04, gain: 0.09, at: 0.46, filter: "bandpass", from: 1400, q: 2 });
    },
    /** Crisp two-tone smartphone call-end beep. */
    phoneHangup: () => {
      this.tone({ type: "sine", from: 660, dur: 0.06, gain: 0.085 });
      this.tone({ type: "sine", from: 440, dur: 0.085, gain: 0.085, at: 0.065 });
    },
    key: () => {
      this.noise({ dur: 0.022, gain: 0.05, filter: "highpass", from: 2600 + Math.random() * 1400 });
    },
    enter: () => {
      this.tone({ type: "square", from: 523, dur: 0.07, gain: 0.05 });
      this.tone({ type: "square", from: 784, dur: 0.1, gain: 0.05, at: 0.07 });
    },
    deny: () => {
      this.tone({ type: "square", from: 190, to: 140, dur: 0.16, gain: 0.07 });
    },
    pop: () => {
      this.tone({ from: 380, to: 920, dur: 0.09, gain: 0.16 });
    },
    chime: () => {
      this.tone({ from: 880, dur: 0.7, gain: 0.12 });
      this.tone({ from: 1320, dur: 0.9, gain: 0.08, at: 0.08 });
    },
    tick: () => {
      this.tone({ type: "triangle", from: 1400, dur: 0.05, gain: 0.06 });
    },
    fanfare: () => {
      [523, 659, 784, 1047, 1319].forEach((f, i) => {
        this.tone({ type: "triangle", from: f, dur: 0.42, gain: 0.14, at: i * 0.1 });
        this.tone({ type: "square", from: f / 2, dur: 0.3, gain: 0.04, at: i * 0.1 });
      });
      this.noise({ dur: 0.9, gain: 0.06, filter: "highpass", from: 5000, at: 0.4 });
    },
    /** Crisp tactical command whistle/chime when @coordinator Agy dispatches swarm orders. */
    swarmOrder: () => {
      this.tone({ type: "triangle", from: 784, to: 1175, dur: 0.11, gain: 0.12 });
      this.tone({ type: "sine", from: 1175, to: 1568, dur: 0.15, gain: 0.11, at: 0.08 });
      this.tone({ type: "triangle", from: 2093, dur: 0.22, gain: 0.075, at: 0.14 });
      this.noise({ dur: 0.06, gain: 0.045, filter: "bandpass", from: 2600, to: 3800, q: 2.2 });
    },
    /** Cute robotic R2-style droid acknowledgement chirp. */
    droneAck: () => {
      this.tone({ type: "sine", from: 740, to: 1480, dur: 0.075, gain: 0.11, vibrato: 22 });
      this.tone({ type: "triangle", from: 1620, to: 1140, dur: 0.065, gain: 0.09, at: 0.068 });
      this.tone({ type: "sine", from: 1280, to: 1980, dur: 0.09, gain: 0.1, at: 0.125, vibrato: 18 });
    },
    /** Subtle holographic telemetry data blip while drones work. */
    droneWork: () => {
      const jitter = 0.94 + Math.random() * 0.14;
      this.tone({ type: "sine", from: 980 * jitter, to: 1320 * jitter, dur: 0.055, gain: 0.05 });
      this.tone({ type: "triangle", from: 1560 * jitter, dur: 0.06, gain: 0.04, at: 0.045 });
    },
    /** Playful 2-tone arcade bug alert siren when @verifier spots a bug. */
    bugSiren: () => {
      this.tone({ type: "square", from: 740, to: 520, dur: 0.13, gain: 0.075 });
      this.tone({ type: "triangle", from: 740, to: 520, dur: 0.13, gain: 0.08 });
      this.tone({ type: "square", from: 820, to: 554, dur: 0.14, gain: 0.075, at: 0.15 });
      this.tone({ type: "triangle", from: 820, to: 554, dur: 0.14, gain: 0.08, at: 0.15 });
    },
    /** Satisfying laser zap + celebratory sparkle chord when the swarm zaps a bug. */
    bugZap: () => {
      this.tone({ type: "sawtooth", from: 2200, to: 220, dur: 0.19, gain: 0.11 });
      this.noise({ dur: 0.14, gain: 0.13, filter: "bandpass", from: 3200, to: 650, q: 1.6 });
      [1047, 1319, 1568, 1976, 2637].forEach((f, i) =>
        this.tone({ type: "triangle", from: f, dur: 0.24, gain: 0.075, at: 0.1 + i * 0.045 }),
      );
    },
  };
}

export const audio = new GameAudio();
