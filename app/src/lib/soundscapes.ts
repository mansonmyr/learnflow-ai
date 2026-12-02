/**
 * Procedural soundscape library (Phase 5A §9) — 16 original locally
 * generated soundscapes via the Web Audio API. No recordings, no Apple
 * assets, no streaming.
 *
 * Architecture: one AudioContext per playback session; each soundscape is a
 * builder that wires node graphs into a shared gain. Nodes are registered
 * for cleanup; stop() tears everything down and closes the context. Smooth
 * gain ramps avoid loud transients.
 */

export interface SoundscapeDef {
  id: string;
  label: string;
  category: 'Noise' | 'Nature' | 'Night' | 'Fire & ambience' | 'Travel' | 'Rain & water' | 'Indoor environments';
  description: string;
}

export const SOUNDSCAPES: SoundscapeDef[] = [
  { id: 'balanced', label: 'Balanced Noise', category: 'Noise', description: 'Balanced broadband noise profile.' },
  { id: 'bright', label: 'Bright Noise', category: 'Noise', description: 'Brighter high-frequency noise profile.' },
  { id: 'dark', label: 'Dark Noise', category: 'Noise', description: 'Low-frequency noise profile.' },
  { id: 'ocean', label: 'Ocean', category: 'Nature', description: 'Big slow waves swelling and breaking on the shore.' },
  { id: 'rain', label: 'Rain', category: 'Rain & water', description: 'Steady open-air rainfall with droplets.' },
  { id: 'stream', label: 'Stream', category: 'Rain & water', description: 'A babbling brook bubbling over rocks.' },
  { id: 'night', label: 'Night Forest', category: 'Nature', description: 'Crickets and a distant owl under dark trees.' },
  { id: 'fire', label: 'Fire', category: 'Fire & ambience', description: 'Ember rumble with sharp popping crackles.' },
  { id: 'babble', label: 'Babble', category: 'Indoor environments', description: 'Band-limited overlapping murmur. No intelligible speech.' },
  { id: 'steam', label: 'Steam', category: 'Indoor environments', description: 'Broadband hiss with intermittent releases.' },
  { id: 'aeroplane', label: 'Aeroplane', category: 'Travel', description: 'Jet cabin: airy roar with a high engine whine.' },
  { id: 'rain_roof', label: 'Happy Rain', category: 'Rain & water', description: 'Playful resonant droplets drumming on a metal roof.' },
  { id: 'quiet_night', label: 'Morning Forest', category: 'Nature', description: 'Songbirds greeting the dawn over soft air.' },
];

export function soundscapeById(id: string): SoundscapeDef | undefined {
  return SOUNDSCAPES.find((s) => s.id === id);
}

export function soundscapeCategories(): string[] {
  return [...new Set(SOUNDSCAPES.map((s) => s.category))];
}

// ---------------------------------------------------------------- engine types

export interface MinimalAudioContext {
  sampleRate: number;
  state: string;
  resume(): Promise<void>;
  close(): Promise<void>;
  destination: unknown;
  currentTime: number;
}

interface ScopedNodes {
  ctx: MinimalAudioContext & {
    createGain(): {
      gain: {
        value: number;
        setValueAtTime(v: number, t: number): void;
        linearRampToValueAtTime(v: number, t: number): void;
        exponentialRampToValueAtTime(v: number, t: number): void;
        cancelScheduledValues(t: number): void;
      };
      connect(n: unknown): void;
      disconnect(): void;
    };
    createBuffer(ch: number, len: number, sr: number): { getChannelData(c: number): Float32Array };
    createBufferSource(): {
      buffer: unknown; loop: boolean; playbackRate?: { value: number };
      connect(n: unknown): void; start(when?: number): void; stop(when?: number): void;
    };
    createBiquadFilter(): {
      type: string;
      frequency: {
        value: number;
        setValueAtTime(v: number, t: number): void;
        linearRampToValueAtTime(v: number, t: number): void;
        exponentialRampToValueAtTime(v: number, t: number): void;
      };
      Q: { value: number };
      connect(n: unknown): void;
    };
    createOscillator(): {
      type: string;
      frequency: {
        value: number;
        setValueAtTime(v: number, t: number): void;
        linearRampToValueAtTime(v: number, t: number): void;
        exponentialRampToValueAtTime(v: number, t: number): void;
      };
      connect(n: unknown): void;
      start(when?: number): void;
      stop(when?: number): void;
    };
  };
}

export interface SoundscapeHandle {
  ctx: MinimalAudioContext;
  stop: () => Promise<void>;
  setVolume: (v: number) => void;
}

type AudioCtor = new () => ScopedNodes['ctx'];

/**
 * Start a soundscape. AudioContext created here; the caller must stop() it.
 * A 120 ms master gain ramp prevents start/stop transients.
 */
export function startSoundscape(
  id: string,
  volume: number,
  Ctor?: AudioCtor,
): SoundscapeHandle {
  const AC: AudioCtor =
    Ctor ??
    (globalThis as unknown as { AudioContext?: AudioCtor }).AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext!;
  if (!AC) throw new Error('Web Audio is not supported in this browser.');
  const ac = new AC();
  const ctx = ac as unknown as ScopedNodes['ctx'];

  const master = ctx.createGain();
  const targetVol = Math.max(0, Math.min(1, volume));
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.linearRampToValueAtTime(targetVol, ctx.currentTime + 0.12);
  master.connect(ctx.destination);

  const sources: { stop(): void }[] = [];
  const rand = (a: number, b: number) => a + Math.random() * (b - a);

  const noiseBuffer = (seconds = 4, colour: 'white' | 'pink' | 'brown' = 'white') => {
    const buffer = ctx.createBuffer(1, ac.sampleRate * seconds, ac.sampleRate);
    const data = buffer.getChannelData(0);
    if (colour === 'white') {
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    } else if (colour === 'pink') {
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
    } else {
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      }
    }
    return buffer;
  };

  const loopNoise = (colour: 'white' | 'pink' | 'brown', filterHz: number, type = 'lowpass', gainValue = 1) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(4, colour);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterHz;
    const g = ctx.createGain();
    g.gain.value = gainValue;
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start();
    sources.push(src);
    return { src, filter, g };
  };

  const tone = (freq: number, gainValue: number, type = 'sine') => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gainValue;
    osc.connect(g);
    g.connect(master);
    osc.start();
    sources.push(osc);
    return { osc, g };
  };

  // Slow LFO modulating a gain (waves, flow, rhythm)
  const lfoGain = (target: { gain: { value: number } }, rateHz: number, depth: number) => {
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = rateHz;
    const lfoGainNode = ctx.createGain();
    lfoGainNode.gain.value = depth;
    lfo.connect(lfoGainNode);
    lfoGainNode.connect(target.gain);
    lfo.start();
    sources.push(lfo);
  };

  switch (id) {
    case 'balanced':
      loopNoise('white', 8000, 'bandpass', 0.55);
      break;
    case 'bright':
      loopNoise('white', 12000, 'highpass', 0.4);
      break;
    case 'dark':
      loopNoise('brown', 500, 'lowpass', 0.9);
      break;
    case 'ocean': {
      // Shoreline: dark water bed + periodic WAVE BREAKS — every few seconds
      // a swell builds (filter opens, volume rises) then washes out.
      loopNoise('brown', 400, 'lowpass', 0.55);
      const wave = () => {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, ctx.currentTime);
        // swell: build over ~1.6s, then wash out over ~1.4s
        g.gain.linearRampToValueAtTime(rand(0.25, 0.45), ctx.currentTime + 1.6);
        g.gain.linearRampToValueAtTime(0.001, ctx.currentTime + 3.0);
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer(3.2, 'brown');
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        // the wave "opens up" as it breaks
        filter.frequency.setValueAtTime(rand(300, 500), ctx.currentTime);
        filter.frequency.linearRampToValueAtTime(rand(1200, 2000), ctx.currentTime + 1.7);
        filter.frequency.linearRampToValueAtTime(rand(300, 500), ctx.currentTime + 3.0);
        src.connect(filter);
        filter.connect(g);
        g.connect(master);
        src.start();
        src.stop(ctx.currentTime + 3.1);
        sources.push(src);
      };
      wave();
      const waveTimer = setInterval(wave, 3400);
      sources.push({ stop: () => clearInterval(waveTimer) });
      break;
    }
    case 'rain': {
      loopNoise('white', 2500, 'bandpass', 0.4);
      // irregular droplets: a couple of soft high pings on timers
      const droplet = () => {
        const g = ctx.createGain();
        g.gain.value = rand(0.02, 0.06);
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = rand(1400, 3600);
        osc.connect(g);
        g.connect(master);
        osc.start(ctx.currentTime + rand(0, 0.4));
        osc.stop(ctx.currentTime + 0.2);
        sources.push(osc);
      };
      const interval = setInterval(() => {
        droplet();
        droplet();
      }, 260);
      sources.push({ stop: () => clearInterval(interval) });
      break;
    }
    case 'stream': {
      // Babbling brook: bright high trickling water + frequent gurgle blips
      // (pitch-rising bubbles) — light, fast and high vs Ocean's slow deep swells.
      loopNoise('white', 5200, 'bandpass', 0.35);
      const gurgle = () => {
        const g = ctx.createGain();
        g.gain.setValueAtTime(rand(0.025, 0.06), ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.09);
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const start = rand(500, 1100);
        osc.frequency.setValueAtTime(start, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(start * rand(1.8, 3.2), ctx.currentTime + 0.08);
        osc.connect(g);
        g.connect(master);
        osc.start();
        osc.stop(ctx.currentTime + 0.1);
        sources.push(osc);
      };
      const gurgleTimer = setInterval(() => {
        const n = 1 + Math.floor(Math.random() * 3);
        for (let k = 0; k < n; k++) setTimeout(gurgle, Math.random() * 200);
      }, 180);
      sources.push({ stop: () => clearInterval(gurgleTimer) });
      break;
    }
    case 'night': {
      // Night forest: soft wind through leaves, a layered cricket chorus
      // (multiple individuals at different pitches, overlapping phrasing)
      // and a distant owl. Leaves rustle randomly between chirp phrases.
      loopNoise('brown', 260, 'lowpass', 0.4); // deep dark air
      const rustle = loopNoise('white', 900, 'bandpass', 0.06);
      lfoGain(rustle.g, 0.25, 0.05); // leaves moving in light wind

      const chirpPhrase = (base: number) => {
        const g = ctx.createGain();
        g.gain.value = rand(0.012, 0.03);
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = base;
        osc.connect(g);
        g.connect(master);
        const t = ctx.currentTime;
        const pulses = 3 + Math.floor(Math.random() * 3);
        for (let k = 0; k < pulses; k++) {
          osc.start(t + k * 0.08);
          osc.stop(t + k * 0.08 + 0.045);
          sources.push(osc);
        }
      };
      const cricketTimer = setInterval(() => {
        // chorus: 2-3 individuals at different pitches each phrase
        chirpPhrase(rand(3600, 4200));
        if (Math.random() < 0.6) chirpPhrase(rand(4200, 5000));
        if (Math.random() < 0.3) chirpPhrase(rand(3000, 3500));
      }, 620);
      const owl = () => {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.linearRampToValueAtTime(0.035, ctx.currentTime + 0.2);
        g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 1.1);
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const base = rand(330, 390);
        osc.frequency.setValueAtTime(base, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(base * 0.88, ctx.currentTime + 0.5);
        osc.frequency.linearRampToValueAtTime(base * 0.95, ctx.currentTime + 0.9);
        osc.connect(g);
        g.connect(master);
        osc.start();
        osc.stop(ctx.currentTime + 1.2);
        sources.push(osc);
      };
      const owlTimer = setInterval(() => { if (Math.random() < 0.35) owl(); }, 8500);
      owl();
      sources.push({ stop: () => { clearInterval(cricketTimer); clearInterval(owlTimer); } });
      break;
    }
    case 'fire': {
      // Ember bed: low rumble that flickers.
      const bed = loopNoise('brown', 260, 'lowpass', 0.95);
      lfoGain(bed.g, 0.7, 0.25);
      // CRACKLE: short full-spectrum NOISE bursts with exponential decay —
      // this is what makes fire sound like fire (not tonal pings).
      const crackleBurst = () => {
        const dur = rand(0.015, 0.06);
        const buffer = ctx.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          // sharp attack, exponential decay — pop/crackle character
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3);
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const g = ctx.createGain();
        g.gain.value = rand(0.08, 0.3);
        // random pop colouration via bandpass around 1-4 kHz
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = rand(1000, 4000);
        bp.Q.value = rand(0.5, 1.5);
        src.connect(bp);
        bp.connect(g);
        g.connect(master);
        src.start();
        sources.push(src);
      };
      // Dense micro-crackle + sparser loud pops
      const micro = setInterval(() => {
        const n = 1 + Math.floor(Math.random() * 3);
        for (let k = 0; k < n; k++) crackleBurst();
      }, 120);
      const pop = setInterval(() => {
        if (Math.random() < 0.5) crackleBurst();
      }, 700);
      sources.push({ stop: () => { clearInterval(micro); clearInterval(pop); } });
      break;
    }
    case 'babble': {
      // Non-verbal murmur: several band-limited voices with wandering pitch
      for (let i = 0; i < 4; i++) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = rand(110, 180);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = rand(400, 900);
        filter.Q.value = 4;
        const g = ctx.createGain();
        g.gain.value = 0.05;
        lfoGain(g, rand(0.6, 1.4), 0.03);
        osc.connect(filter);
        filter.connect(g);
        g.connect(master);
        osc.start();
        sources.push(osc);
      }
      break;
    }
    case 'steam': {
      const hiss = loopNoise('white', 6000, 'highpass', 0.3);
      lfoGain(hiss.g, 0.5, 0.15);
      break;
    }
    case 'aeroplane': {
      // Jet cabin at cruise: HIGH airy hiss (broadband, top-heavy) + a thin
      // 3 kHz turbine whine with slow drift. High and thin — nothing like
      // low road/car rumble.
      loopNoise('white', 6000, 'highpass', 0.35);
      loopNoise('white', 1200, 'bandpass', 0.3);
      const whine = tone(rand(2900, 3300), 0.014);
      lfoGain(whine.g, 0.1, 0.006);
      const drone = tone(rand(2100, 2300), 0.01);
      lfoGain(drone.g, 0.07, 0.005);
      break;
    }
    case 'rain_roof': {
      // Rain on a hollow/metal ROOF: resonant low drumming (each drop pings
      // the surface) + muted patter — distinctly heavier and tonal vs open-air Rain.
      loopNoise('white', 1200, 'lowpass', 0.25); // muffled patter, no open-air hiss
      const ping = () => {
        const g = ctx.createGain();
        g.gain.setValueAtTime(rand(0.05, 0.14), ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + rand(0.08, 0.2)); // ringing decay
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        // resonant roof frequencies — LOWER and more tonal than Rain's droplets
        osc.frequency.value = rand(120, 380);
        osc.connect(g);
        g.connect(master);
        osc.start();
        osc.stop(ctx.currentTime + 0.22);
        sources.push(osc);
      };
      const pingTimer = setInterval(() => {
        const n = 1 + Math.floor(Math.random() * 2);
        for (let k = 0; k < n; k++) ping();
      }, 180);
      ping();
      sources.push({ stop: () => clearInterval(pingTimer) });
      break;
    }
    case 'quiet_night': {
      // Morning forest: soft air bed + songbird trills at random pitches.
      loopNoise('brown', 500, 'lowpass', 0.3);
      const songbird = () => {
        const g = ctx.createGain();
        g.gain.value = rand(0.02, 0.05);
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const base = rand(2000, 4200);
        // trill: quick up-down warble
        osc.frequency.setValueAtTime(base, ctx.currentTime);
        for (let k = 1; k <= 5; k++) {
          osc.frequency.linearRampToValueAtTime(
            base + rand(-300, 500),
            ctx.currentTime + k * 0.06,
          );
        }
        osc.connect(g);
        g.connect(master);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
        sources.push(osc);
      };
      const songTimer = setInterval(() => {
        if (Math.random() < 0.65) songbird();
      }, 700);
      songbird();
      sources.push({ stop: () => clearInterval(songTimer) });
      break;
    }
    default:
      loopNoise('white', 8000, 'bandpass', 0.5);
  }

  let stopped = false;
  return {
    ctx: ac as unknown as MinimalAudioContext,
    async stop() {
      if (stopped) return;
      stopped = true;
      // Smooth fade-out before stopping nodes.
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0.0001, now + 0.15);
      await new Promise((r) => setTimeout(r, 180));
      for (const s of sources) {
        try {
          s.stop();
        } catch {
          // already stopped
        }
      }
      try {
        master.disconnect();
      } catch {
        // ignore
      }
      try {
        await ac.close();
      } catch {
        // ignore
      }
    },
    setVolume(v: number) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(Math.max(0, Math.min(1, v)), now + 0.08);
    },
  };
}
