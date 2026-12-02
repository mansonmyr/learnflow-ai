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
  { id: 'ocean', label: 'Ocean', category: 'Nature', description: 'Layered low waves with slow amplitude modulation.' },
  { id: 'rain', label: 'Rain', category: 'Rain & water', description: 'Filtered broadband rain with irregular droplets.' },
  { id: 'stream', label: 'Stream', category: 'Rain & water', description: 'Continuous flowing water with subtle modulation.' },
  { id: 'night', label: 'Night', category: 'Night', description: 'Restrained nocturnal ambience.' },
  { id: 'fire', label: 'Fire', category: 'Fire & ambience', description: 'Low bed with irregular crackle bursts.' },
  { id: 'babble', label: 'Babble', category: 'Indoor environments', description: 'Band-limited overlapping murmur. No intelligible speech.' },
  { id: 'steam', label: 'Steam', category: 'Indoor environments', description: 'Broadband hiss with intermittent releases.' },
  { id: 'aeroplane', label: 'Aeroplane', category: 'Travel', description: 'Low engine hum with cabin noise.' },
  { id: 'boat', label: 'Boat', category: 'Travel', description: 'Steady low engine hum and water.' },
  { id: 'bus', label: 'Bus', category: 'Travel', description: 'Low mechanical hum and gentle vibration.' },
  { id: 'train', label: 'Train', category: 'Travel', description: 'Rhythmic low mechanical pulses.' },
  { id: 'rain_roof', label: 'Rain on Roof', category: 'Rain & water', description: 'Rainfall with resonant surface impacts.' },
  { id: 'quiet_night', label: 'Quiet Night', category: 'Night', description: 'Very low-level ambient background.' },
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
        cancelScheduledValues(t: number): void;
      };
      connect(n: unknown): void;
      disconnect(): void;
    };
    createBuffer(ch: number, len: number, sr: number): { getChannelData(c: number): Float32Array };
    createBufferSource(): {
      buffer: unknown; loop: boolean; playbackRate?: { value: number };
      connect(n: unknown): void; start(when?: number): void; stop(): void;
    };
    createBiquadFilter(): {
      type: string; frequency: { value: number }; Q: { value: number }; connect(n: unknown): void;
    };
    createOscillator(): { type: string; frequency: { value: number }; connect(n: unknown): void; start(when?: number): void; stop(when?: number): void };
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
      const wave = loopNoise('brown', 700, 'lowpass', 0.9);
      lfoGain(wave.g, 0.09, 0.5); // slow swell
      tone(70, 0.05);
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
      const flow = loopNoise('white', 1600, 'bandpass', 0.45);
      lfoGain(flow.g, 0.35, 0.18);
      break;
    }
    case 'night': {
      loopNoise('brown', 320, 'lowpass', 0.7);
      tone(rand(420, 460), 0.015); // faint distant tone
      break;
    }
    case 'fire': {
      loopNoise('brown', 400, 'lowpass', 0.85);
      const crackle = setInterval(() => {
        if (Math.random() < 0.55) return;
        const g = ctx.createGain();
        g.gain.value = rand(0.03, 0.1);
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = rand(800, 2400);
        osc.connect(g);
        g.connect(master);
        osc.start();
        osc.stop(ctx.currentTime + rand(0.02, 0.05));
        sources.push(osc);
      }, 140);
      sources.push({ stop: () => clearInterval(crackle) });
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
      loopNoise('brown', 250, 'lowpass', 0.95);
      tone(95, 0.07);
      tone(120, 0.05);
      break;
    }
    case 'boat': {
      loopNoise('brown', 300, 'lowpass', 0.9);
      const hum = tone(80, 0.08);
      lfoGain(hum.g, 0.25, 0.03);
      break;
    }
    case 'bus': {
      loopNoise('brown', 200, 'lowpass', 0.95);
      tone(65, 0.09);
      const vib = tone(130, 0.03);
      lfoGain(vib.g, 4, 0.015);
      break;
    }
    case 'train': {
      loopNoise('brown', 240, 'lowpass', 0.85);
      const pulse = tone(55, 0.1);
      lfoGain(pulse.g, 1.8, 0.08); // rhythmic clack
      break;
    }
    case 'rain_roof': {
      loopNoise('white', 2000, 'bandpass', 0.4);
      const impacts = setInterval(() => {
        const g = ctx.createGain();
        g.gain.value = rand(0.04, 0.12);
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = rand(180, 420); // resonant roof surface
        osc.connect(g);
        g.connect(master);
        osc.start();
        osc.stop(ctx.currentTime + 0.06);
        sources.push(osc);
      }, 200);
      sources.push({ stop: () => clearInterval(impacts) });
      break;
    }
    case 'quiet_night':
      loopNoise('brown', 220, 'lowpass', 0.35);
      break;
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
