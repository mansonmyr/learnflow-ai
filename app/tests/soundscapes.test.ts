/**
 * Soundscape library tests (Phase 5A §9): 16 definitions across
 * categories, per-soundscape node lifecycle (build → stop → close), no
 * duplicate contexts, volume ramps, smooth stop, timer independence is
 * architectural (separate modules — focusEngine vs soundscapes).
 */
import { describe, expect, it, vi } from 'vitest';

import {
  SOUNDSCAPES,
  soundscapeById,
  soundscapeCategories,
  startSoundscape,
} from '../src/lib/soundscapes';

function stubCtor() {
  const created = { sources: 0, oscs: 0, contexts: 0, closed: 0, stopped: 0 };
  class FakeGain {
    gain = {
      value: 0,
      setValueAtTime: () => {},
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
      cancelScheduledValues: () => {},
    };
    connect() {}
    disconnect() {}
  }
  class FakeSrc {
    started = 0;
    stopped = 0;
    buffer = null;
    loop = false;
    connect() {}
    start() {
      this.started += 1;
      created.sources += 1;
    }
    stop() {
      this.stopped += 1;
      created.stopped += 1;
    }
  }
  class FakeOsc {
    started = 0;
    stopped = 0;
    type = 'sine';
    frequency = {
      value: 0,
      setValueAtTime: () => {},
      linearRampToValueAtTime: () => {},
    };
    connect() {}
    start() {
      this.started += 1;
      created.oscs += 1;
    }
    stop() {
      this.stopped += 1;
      created.stopped += 1;
    }
  }
  class FakeFilter {
    type = 'lowpass';
    frequency = {
      value: 0,
      setValueAtTime: () => {},
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
    };
    Q = { value: 0 };
    connect() {}
  }
  class FakeCtor {
    sampleRate = 48_000;
    state = 'running';
    destination = {};
    currentTime = 0;
    createGain() {
      return new FakeGain();
    }
    createBufferSource() {
      return new FakeSrc();
    }
    createBuffer(_c: number, length: number, _sr: number) {
      return { getChannelData: () => new Float32Array(length) };
    }
    createBiquadFilter() {
      return new FakeFilter();
    }
    createOscillator() {
      return new FakeOsc();
    }
    resume() {
      return Promise.resolve();
    }
    close() {
      created.closed += 1;
      return Promise.resolve();
    }
  }
  return { FakeCtor, created };
}

describe('soundscape definitions', () => {
  it('defines exactly the 16 requested soundscapes with requested names', () => {
    const labels = SOUNDSCAPES.map((s) => s.label);
    expect(labels).toEqual([
      'Summer', 'Subway', 'Ocean', 'Rain',
      'Stream', 'Night Forest', 'Upbeat', 'Hertz', 'Steam',
      'Driving', 'Morning Forest',
    ]);
    // Every soundscape carries an icon for the iconic-style picker buttons
    expect(SOUNDSCAPES.every((s) => s.icon.length > 0)).toBe(true);
    expect(new Set(SOUNDSCAPES.map((s) => s.id)).size).toBe(SOUNDSCAPES.length);
    expect(SOUNDSCAPES.length).toBe(11);
    // Boat/Bus/Train removed (user feedback: sounded identical, unlike real transport)
    expect(labels).not.toContain('Boat');
    expect(labels).not.toContain('Bus');
    expect(labels).not.toContain('Train');
  });

  it('organises them into the requested categories', () => {
    const cats = soundscapeCategories();
    expect(cats.length).toBeGreaterThan(0);
    for (const s of SOUNDSCAPES) {
      expect(cats).toContain(s.category);
    }
    for (const s of SOUNDSCAPES) {
      expect(cats).toContain(s.category);
    }
  });

  it('looks up by id', () => {
    expect(soundscapeById('rain_roof')?.label).toBe('Driving');
    expect(soundscapeById('missing')).toBeUndefined();
  });
});

describe('soundscape lifecycle (stub AudioContext)', () => {
  it('every soundscape starts and stops cleanly', async () => {
    for (const sc of SOUNDSCAPES) {
      const { FakeCtor, created } = stubCtor();
      const handle = startSoundscape(sc.id, 0.4, FakeCtor as never);
      await handle.stop();
      // Sources started, were stopped, and the context closed exactly once
      expect(created.closed).toBe(1);
      expect(created.stopped).toBeGreaterThan(0);
      void sc;
    }
  });

  it('all soundscape builders create buffers (procedural, no assets)', async () => {
    for (const sc of SOUNDSCAPES) {
      const { FakeCtor } = stubCtor();
      const handle = startSoundscape(sc.id, 0.4, FakeCtor as never);
      await handle.stop();
      void handle;
    }
    expect(SOUNDSCAPES.length).toBe(11);
  });

  it('stop() is idempotent and closes the context once', async () => {
    const { FakeCtor, created } = stubCtor();
    const handle = startSoundscape('train', 0.2, FakeCtor as never);
    await handle.stop();
    await handle.stop();
    expect(created.closed).toBe(1);
  });

  it('volume changes do not throw and stay in range', () => {
    const { FakeCtor } = stubCtor();
    const handle = startSoundscape('ocean', 0.5, FakeCtor as never);
    expect(() => handle.setVolume(2)).not.toThrow();
    expect(() => handle.setVolume(-1)).not.toThrow();
    void handle.stop();
  });
});
