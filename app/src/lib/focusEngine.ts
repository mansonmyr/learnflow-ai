/**
 * Focus Mode engine — timestamp-accurate Pomodoro timer, session persistence
 * contract, and procedural audio via the Web Audio API (directive §8–10).
 *
 * Timer: state is derived from wall-clock timestamps (startedAt + plannedMs),
 * never by subtracting seconds — tab switching, sleep and refresh stay
 * accurate. Persistence lives in localStorage ('learnflow-focus-state') so an
 * active session survives refresh; completed sessions go to Firestore via the
 * repository (focusSessions collection, existing conventions).
 *
 * Audio: white/pink/brown noise via buffer generators, ambient tone via
 * filtered oscillators. All nodes created per start and stopped/cleaned up on
 * pause/unmount; AudioContext only after explicit user action.
 */

// ---------------------------------------------------------------- timer maths

export type SessionKind = 'focus' | 'short_break' | 'long_break';

export interface PomodoroState {
  kind: SessionKind;
  /** Epoch ms when the current segment started (excludes paused time). */
  startedAt: number;
  plannedMs: number;
  /** Accumulated paused ms within this segment. */
  pausedMsTotal: number;
  /** Epoch ms of the most recent pause start; null while running. */
  pausedAt: number | null;
  completedFocusCycles: number;
  courseId: string | null;
  courseTitle: string | null;
  taskTitle: string | null;
  /** Firestore session id for the running focus segment (dedupe key). */
  sessionId: string | null;
}

export const PRESETS = {
  classic: { focusMin: 25, shortBreakMin: 5 },
  extended: { focusMin: 50, shortBreakMin: 10 },
} as const;

export const LONG_BREAK_DEFAULT_MIN = 15;
export const CYCLES_BEFORE_LONG_BREAK = 4;

/** Remaining ms, computed from timestamps — never decremented ticks. */
export function remainingMs(state: PomodoroState, now: number): number {
  const elapsedRunning =
    (state.pausedAt !== null ? state.pausedAt : now) - state.startedAt - state.pausedMsTotal;
  return Math.max(0, state.plannedMs - elapsedRunning);
}

export function isExpired(state: PomodoroState, now: number): boolean {
  return remainingMs(state, now) <= 0;
}

export function isPaused(state: PomodoroState): boolean {
  return state.pausedAt !== null;
}

/** Actual focused ms for the segment (honest partial accounting). */
export function focusedMs(state: PomodoroState, now: number): number {
  if (state.kind !== 'focus') return 0;
  return Math.max(0, Math.min(state.plannedMs, remainingMs(state, now) >= 0 ? state.plannedMs - remainingMs(state, now) : state.plannedMs));
}

export function startSegment(
  kind: SessionKind,
  plannedMs: number,
  ctx: { courseId: string | null; courseTitle: string | null; taskTitle: string | null; completedFocusCycles: number; sessionId?: string | null },
  now: number,
): PomodoroState {
  return {
    kind,
    startedAt: now,
    plannedMs,
    pausedMsTotal: 0,
    pausedAt: null,
    completedFocusCycles: ctx.completedFocusCycles,
    courseId: ctx.courseId,
    courseTitle: ctx.courseTitle,
    taskTitle: ctx.taskTitle,
    sessionId: ctx.sessionId ?? null,
  };
}

export function pause(state: PomodoroState, now: number): PomodoroState {
  if (state.pausedAt !== null) return state;
  return { ...state, pausedAt: now };
}

export function resume(state: PomodoroState, now: number): PomodoroState {
  if (state.pausedAt === null) return state;
  return {
    ...state,
    pausedMsTotal: state.pausedMsTotal + (now - state.pausedAt),
    pausedAt: null,
  };
}

/** What follows a finished segment (directive §8: 4 cycles → long break). */
export function nextSegment(state: PomodoroState, customLongBreakMin: number | null): {
  kind: SessionKind;
  plannedMs: number;
  completedFocusCycles: number;
} {
  if (state.kind === 'focus') {
    const cycles = state.completedFocusCycles + 1;
    if (cycles % CYCLES_BEFORE_LONG_BREAK === 0) {
      return {
        kind: 'long_break',
        plannedMs: (customLongBreakMin ?? LONG_BREAK_DEFAULT_MIN) * 60_000,
        completedFocusCycles: cycles,
      };
    }
    return { kind: 'short_break', plannedMs: 0, completedFocusCycles: cycles };
  }
  return { kind: 'focus', plannedMs: 0, completedFocusCycles: state.completedFocusCycles };
}

// ---------------------------------------------------------------- persistence

// User-scoped: an active timer is bound to its originating UID so a
// different account signing in never restores someone else's session.
const storageKeyFor = (uid: string) => `learnflow-focus-state:${uid}`;


export function persistState(state: PomodoroState | null, uid: string): void {
  try {
    if (state === null) localStorage.removeItem(storageKeyFor(uid));
    else localStorage.setItem(storageKeyFor(uid), JSON.stringify(state));
  } catch {
    // storage unavailable — timer still works in-memory
  }
}

export function loadPersistedState(uid: string): PomodoroState | null {
  try {
    const raw = localStorage.getItem(storageKeyFor(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PomodoroState;
    if (typeof parsed.startedAt !== 'number' || typeof parsed.plannedMs !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- audio

export type NoiseKind = 'white' | 'pink' | 'brown' | 'ambient';

export interface MinimalAudioContext {
  sampleRate: number;
  state: string;
  currentTime: number;
  destination: unknown;
  resume(): Promise<void>;
  close(): Promise<void>;
  createGain(): {
    gain: {
      value: number;
      setValueAtTime(v: number, t: number): void;
      linearRampToValueAtTime(v: number, t: number): void;
      exponentialRampToValueAtTime(v: number, t: number): void;
    };
    connect(n: unknown): void;
  };
  createOscillator(): {
    type: string;
    frequency: { value: number };
    connect(n: unknown): void;
    start(when?: number): void;
    stop(when?: number): void;
  };
}

export interface AudioHandle {
  ctx: MinimalAudioContext;
  stop: () => Promise<void>;
  setVolume: (v: number) => void;
}

type AudioCtor = new () => {
    currentTime: number;
  createBufferSource(): { buffer: unknown; loop: boolean; connect(n: unknown): void; start(): void; stop(): void; onended?: () => void };
  createGain(): {
    gain: {
      value: number;
      setValueAtTime(v: number, t: number): void;
      linearRampToValueAtTime(v: number, t: number): void;
      exponentialRampToValueAtTime(v: number, t: number): void;
    };
    connect(n: unknown): void;
  };
  createBuffer(channels: number, length: number, sampleRate: number): { getChannelData(c: number): Float32Array };
  createBiquadFilter(): { type: string; frequency: { value: number }; Q?: { value: number }; connect(n: unknown): void };
  createOscillator(): { type: string; frequency: { value: number }; connect(n: unknown): void; start(when?: number): void; stop(when?: number): void };
  destination: unknown;
  sampleRate: number;
  state: string;
  resume(): Promise<void>;
  close(): Promise<void>;
};

/**
 * Start procedural noise. Fills an AudioBuffer with the selected noise
 * colour, loops it through a gain node. Ambient = low-passed brown noise
 * layered under a soft detuned oscillator drone.
 */
export function startAudio(kind: NoiseKind, volume: number, Ctor?: AudioCtor): AudioHandle {
  const AC: AudioCtor =
    Ctor ??
    (globalThis as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor }).AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext!;
  if (!AC) throw new Error('Web Audio is not supported in this browser.');
  const ac = new AC();
  const ctx = ac as unknown as MinimalAudioContext;

  const gain = ac.createGain();
  gain.gain.value = Math.max(0, Math.min(1, volume));
  gain.connect(ac.destination);

  const nodes: { stop(): void }[] = [];
  void ac;

  const makeNoiseBuffer = (fill: (data: Float32Array) => void) => {
    const seconds = 4;
    const buffer = ac.createBuffer(1, ac.sampleRate * seconds, ac.sampleRate);
    fill(buffer.getChannelData(0));
    const source = ac.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start();
    nodes.push(source);
    return source;
  };

  if (kind === 'white') {
    makeNoiseBuffer((data) => {
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    });
  } else if (kind === 'pink') {
    // Paul Kellett's pink-noise filter approximation
    makeNoiseBuffer((data) => {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
    });
  } else if (kind === 'brown' || kind === 'ambient') {
    makeNoiseBuffer((data) => {
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      }
    });
  }

  if (kind === 'ambient') {
    // Soft detuned drone under the brown noise bed.
    const oscGain = ac.createGain();
    oscGain.gain.value = 0.08;
    oscGain.connect(gain);
    for (const freq of [110, 164.8]) {
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(oscGain);
      osc.start();
      nodes.push(osc);
    }
  }

  let stopped = false;
  return {
    ctx,
    async stop() {
      if (stopped) return;
      stopped = true;
      for (const n of nodes) {
        try {
          n.stop();
        } catch {
          // already stopped
        }
      }
      try {
        await ctx.close();
      } catch {
        // ignore
      }
    },
    setVolume(v: number) {
      gain.gain.value = Math.max(0, Math.min(1, v));
    },
  };
}


// ---------------------------------------------------------------- chime bell

/**
 * Chime bell — plays a two-tone bell strike to announce a Pomodoro
 * transition (focus→break and break→focus). Pure Web Audio, no assets:
 * two sine partials with a slight detune and exponential decay produce a
 * bell-like timbre. Uses its own short-lived AudioContext.
 */
export function playChime(
  volume = 0.5,
  Ctor?: AudioCtor,
  sharedContext?: MinimalAudioContext,
): Promise<void> {
  // Shared-context path: route through the BGM context so the chime is
  // guaranteed audible alongside the soundscape on every browser.
  if (sharedContext) {
    const now = sharedContext.currentTime;
    const strikeShared = (freq: number, startOffset: number, gainValue: number) => {
      const g = sharedContext.createGain();
      g.gain.setValueAtTime(0.0001, now + startOffset);
      g.gain.linearRampToValueAtTime(gainValue * Math.max(0, Math.min(1, volume)) * 2.5, now + startOffset + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + 1.8);
      g.connect(sharedContext.destination);
      for (const [mult, amp] of [[1, 1], [2.02, 0.4], [2.7, 0.25]] as const) {
        const osc = sharedContext.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq * mult;
        const pg = sharedContext.createGain();
        pg.gain.value = amp;
        osc.connect(pg);
        pg.connect(g);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + 1.9);
      }
    };
    strikeShared(659.25, 0, 0.4);   // E5
    strikeShared(523.25, 0.35, 0.45); // C5
    return new Promise((resolve) => setTimeout(resolve, 2300));
  }

  const AC: AudioCtor =
    Ctor ??
    (globalThis as unknown as { AudioContext?: AudioCtor }).AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext!;
  if (!AC) return Promise.resolve();
  const ac = new AC();
  const now = ac.currentTime;
  void ac.resume?.();

  const strike = (freq: number, startOffset: number, gainValue: number) => {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, now + startOffset);
    g.gain.linearRampToValueAtTime(gainValue * Math.max(0, Math.min(1, volume)) * 3.2, now + startOffset + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + 1.8);
    g.connect(ac.destination);
    for (const [mult, amp] of [[1, 1], [2.02, 0.4], [2.7, 0.25]] as const) {
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * mult;
      const pg = ac.createGain();
      pg.gain.value = amp;
      osc.connect(pg);
      pg.connect(g);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + 1.9);
    }
  };

  strike(659.25, 0, 0.35);   // E5
  strike(523.25, 0.35, 0.4); // C5

  return new Promise((resolve) => {
    setTimeout(async () => {
      try {
        await ac.close();
      } catch {
        // ignore
      }
      resolve();
    }, 2400);
  });
}