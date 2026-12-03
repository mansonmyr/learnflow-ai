/**
 * Focus engine tests (Stage D): timestamp accuracy, pause/resume,
 * persistence round-trip, cycle → long-break logic, honest partial
 * accounting. Audio node lifecycle tested with a stub AudioContext.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

// Node test env: provide a minimal localStorage stub.
const store = new Map<string, string>();
beforeAll(() => {
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

import {
  isExpired,
  isPaused,
  LONG_BREAK_DEFAULT_MIN,
  nextSegment,
  pause,
  persistState,
  loadPersistedState,
  remainingMs,
  resume,
  startSegment,
  startAudio,
  type PomodoroState,
} from '../src/lib/focusEngine';

const T0 = 1_700_000_000_000;

function focusState(overrides: Partial<PomodoroState> = {}): PomodoroState {
  return {
    kind: 'focus',
    startedAt: T0,
    plannedMs: 25 * 60_000,
    pausedMsTotal: 0,
    pausedAt: null,
    completedFocusCycles: 0,
    courseId: null,
    courseTitle: null,
    taskTitle: null,
    sessionId: 'fs-1',
    ...overrides,
  };
}

describe('timestamp accuracy', () => {
  it('remaining time derives from timestamps, not ticks', () => {
    const s = focusState();
    expect(remainingMs(s, T0 + 60_000)).toBe(24 * 60_000);
    expect(remainingMs(s, T0 + 24 * 60_000)).toBe(60_000);
    expect(remainingMs(s, T0 + 30 * 60_000)).toBe(0);
  });

  it('stays accurate after simulated tab-sleep (large now jump)', () => {
    const s = focusState();
    // Tab asleep for 10 minutes past expiry
    expect(isExpired(s, T0 + 35 * 60_000)).toBe(true);
    expect(remainingMs(s, T0 + 35 * 60_000)).toBe(0);
  });

  it('pause stops the clock; resume continues from the same point', () => {
    let s = focusState();
    s = pause(s, T0 + 5 * 60_000);
    expect(isPaused(s)).toBe(true);
    // While paused, time passes but remaining doesn't decrease
    expect(remainingMs(s, T0 + 20 * 60_000)).toBe(20 * 60_000);
    s = resume(s, T0 + 10 * 60_000);
    // elapsed running at T0+11min = 11min - 5min paused = 6min → 19 min remain
    expect(remainingMs(s, T0 + 11 * 60_000)).toBe(19 * 60_000);
  });
});

describe('cycle logic', () => {
  it('cycles 1-3 → short break; cycle 4 → long break with default 15 min', () => {
    const after1 = nextSegment(focusState({ completedFocusCycles: 0 }), null);
    expect(after1.kind).toBe('short_break');
    expect(after1.completedFocusCycles).toBe(1);

    const after4 = nextSegment(focusState({ completedFocusCycles: 3 }), null);
    expect(after4.kind).toBe('long_break');
    expect(after4.plannedMs).toBe(LONG_BREAK_DEFAULT_MIN * 60_000);

    const after8 = nextSegment(focusState({ completedFocusCycles: 7 }), null);
    expect(after8.kind).toBe('long_break');
  });

  it('after any break → focus', () => {
    expect(nextSegment(focusState({ kind: 'short_break', completedFocusCycles: 1 }), null).kind).toBe('focus');
    expect(nextSegment(focusState({ kind: 'long_break', completedFocusCycles: 4 }), null).kind).toBe('focus');
  });
});

describe('persistence', () => {
  it('round-trips state through localStorage; survives refresh simulation', () => {
    persistState(focusState({ startedAt: T0, pausedAt: T0 + 1000 }), 'user-a');
    const restored = loadPersistedState('user-a');
    expect(restored).not.toBeNull();
    expect(restored!.startedAt).toBe(T0);
    expect(restored!.pausedAt).toBe(T0 + 1000);
    // Remaining is identical after "refresh"
    expect(remainingMs(restored!, T0 + 60_000)).toBe(remainingMs(focusState({ startedAt: T0, pausedAt: T0 + 1000 }), T0 + 60_000));
    persistState(null, 'user-a');
    expect(loadPersistedState('user-a')).toBeNull();
  });

  it('A2: a timer is user-scoped — user B never restores user A\'s session', () => {
    persistState(focusState({ startedAt: T0 }), 'user-a');
    expect(loadPersistedState('user-b')).toBeNull(); // B sees nothing
    expect(loadPersistedState('user-a')?.startedAt).toBe(T0); // A still recovers
    persistState(null, 'user-a');
  });

  it('ignores corrupt storage', () => {
    localStorage.setItem('learnflow-focus-state:user-a', '{not json');
    expect(loadPersistedState('user-a')).toBeNull();
    localStorage.removeItem('learnflow-focus-state:user-a');
  });
});

describe('startAudio lifecycle (stub AudioContext)', () => {
  function stubCtor() {
    const started: { kind: string }[] = [];
    const stopped: string[] = [];
    const closed: number[] = [];
    class FakeNode {
      started = false;
      stopped = false;
      constructor(public kind: string) {}
      connect() {}
      start() {
        this.started = true;
        started.push({ kind: this.kind });
      }
      stop() {
        this.stopped = true;
        stopped.push(this.kind);
      }
    }
    class FakeGain {
      gain = { value: 0 };
      connect() {}
      disconnect() {}
    }
    class FakeOsc extends FakeNode {
      type = 'sine';
      frequency = { value: 0 };
      constructor() {
        super('osc');
      }
    }
    class FakeSrc extends FakeNode {
      buffer = null;
      loop = false;
      onended?: () => void;
      constructor() {
        super('src');
      }
    }
    class FakeCtor {
      sampleRate = 48_000;
      state = 'running';
      destination = {};
      createGain() {
        const g = new FakeGain();
        (g as unknown as { disconnect(): void }).disconnect = () => {};
        return g;
      }
      createBufferSource() {
        return new FakeSrc();
      }
      createBuffer(_c: number, length: number, _sr: number) {
        return { getChannelData: () => new Float32Array(length) };
      }
      createOscillator() {
        return new FakeOsc();
      }
      resume() {
        return Promise.resolve();
      }
      close() {
        closed.push(Date.now());
        return Promise.resolve();
      }
    }
    return { FakeCtor, started, stopped, closed };
  }

  it('creates exactly one buffer source per start and stops it on stop()', async () => {
    const { FakeCtor, stopped } = stubCtor();
    const handle = startAudio('white', 0.5, FakeCtor as never);
    handle.setVolume(0.2);
    await handle.stop();
    expect(stopped.filter((k) => k === 'src')).toHaveLength(1);
  });

  it('ambient creates noise bed + two oscillators, all stopped on cleanup', async () => {
    const { FakeCtor, stopped } = stubCtor();
    const handle = startAudio('ambient', 0.3, FakeCtor as never);
    await handle.stop();
    expect(stopped.filter((k) => k === 'osc')).toHaveLength(2);
    expect(stopped.filter((k) => k === 'src')).toHaveLength(1);
  });

  it('stop is idempotent and closes the context once', async () => {
    const { FakeCtor, closed } = stubCtor();
    const handle = startAudio('brown', 0.1, FakeCtor as never);
    await handle.stop();
    await handle.stop();
    expect(closed).toHaveLength(1);
  });
});
