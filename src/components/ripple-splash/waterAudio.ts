/**
 * Native Web Audio synthesis for the ripple curtain —
 * velocity-mapped underwater swishes + a resonant 100% droplet chime.
 * Optional recordings replace the synthesized intro cues.
 */

export type WaterAudioControls = {
  enabled: boolean;
  setEnabled: (on: boolean) => void;
  /** Call on pointer move with normalized velocity (0–1-ish). */
  swish: (velocity: number) => void;
  /** Resonant droplet impact at 100%. */
  droplet: () => void;
  preload: (signal: AbortSignal) => Promise<void>;
  /** Impact and crown spray. */
  plunk: () => void;
  /** The sound of the deep, for so many seconds, getting darker on the way down. */
  underwater: (seconds?: number) => void;
  /** The light on the bottom opens. */
  found: () => void;
  dispose: () => void;
};

export function createWaterAudio(): WaterAudioControls {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let enabled = false;
  let lastSwish = 0;
  let hit: AudioBuffer | null = null;
  let bed: AudioBuffer | null = null;

  const preload = async (signal: AbortSignal) => {
    if (process.env.NEXT_PUBLIC_DIVE_RECORDINGS !== "1") return;
    const decode = new OfflineAudioContext(2, 1, 44100);
    const load = async (file: string) => {
      const response = await fetch(`/audio/${file}.mp3`, { signal });
      if (!response.ok) return null;
      return decode.decodeAudioData(await response.arrayBuffer());
    };
    [hit, bed] = await Promise.all([
      load("plunk").catch(() => null),
      load("underwater").catch(() => null),
    ]);
  };

  const ensure = () => {
    if (typeof window === "undefined") return null;
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
      } catch {
        return null;
      }
      master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  };

  const setEnabled = (on: boolean) => {
    enabled = on;
    if (!on && !ctx) return;
    const audio = ensure();
    if (!audio || !master) return;
    const now = audio.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.linearRampToValueAtTime(on ? 0.55 : 0.0, now + 0.12);
  };

  const swish = (velocity: number) => {
    if (!enabled) return;
    const audio = ensure();
    if (!audio || !master) return;

    const now = performance.now();
    if (now - lastSwish < 55) return;
    const v = Math.min(1, Math.max(0, velocity));
    if (v < 0.012) return;
    lastSwish = now;

    const t = audio.currentTime;
    const dur = 0.18 + v * 0.22;

    // Band-limited noise burst filtered into an underwater whoosh
    const bufferSize = Math.floor(audio.sampleRate * dur);
    const buffer = audio.createBuffer(1, bufferSize, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = 1 - i / bufferSize;
      data[i] = (Math.random() * 2 - 1) * env * env;
    }

    const src = audio.createBufferSource();
    src.buffer = buffer;

    const filter = audio.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 180 + v * 420;
    filter.Q.value = 0.7 + v * 0.8;

    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.04 + v * 0.11, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  };

  let noise: AudioBuffer | null = null;
  const hiss = (audio: AudioContext) => {
    if (noise) return noise;
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    return noise;
  };

  // An air bubble rings at a pitch set by its size, rising as it closes.
  const blip = (audio: AudioContext, out: AudioNode, at: number, pitch: number, level: number) => {
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const length = 0.035 + 26 / pitch;
    tone.frequency.setValueAtTime(pitch, at);
    tone.frequency.exponentialRampToValueAtTime(pitch * 1.7, at + length);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(gain).connect(out);
    tone.start(at);
    tone.stop(at + length + 0.02);
  };

  const plunk = () => {
    if (!enabled) return;
    const audio = ensure();
    if (!audio || !master) return;
    if (hit) {
      const source = audio.createBufferSource();
      source.buffer = hit;
      source.connect(master);
      source.start();
      return;
    }
    const t = audio.currentTime;
    const thump = audio.createOscillator();
    thump.type = "sine";
    const thumpGain = audio.createGain();
    thump.frequency.setValueAtTime(110, t);
    thump.frequency.exponentialRampToValueAtTime(48, t + 0.35);
    thumpGain.gain.setValueAtTime(0.0001, t);
    thumpGain.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    thump.connect(thumpGain);
    thumpGain.connect(master);
    thump.start(t);
    thump.stop(t + 0.5);

    // Short rising bubble resonance carries the impact on small laptop speakers.
    const bubble = audio.createOscillator();
    const gain = audio.createGain();
    bubble.frequency.setValueAtTime(155, t);
    bubble.frequency.exponentialRampToValueAtTime(395, t + .17);
    gain.gain.setValueAtTime(.001, t);
    gain.gain.linearRampToValueAtTime(.31, t + .035);
    gain.gain.exponentialRampToValueAtTime(.001, t + .27);
    bubble.connect(gain).connect(master);
    bubble.start(t);
    bubble.stop(t + .28);

    // The crown tearing into spray: bright at first, thinning as it falls.
    const spray = audio.createBufferSource();
    spray.buffer = hiss(audio);
    const band = audio.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 0.6;
    band.frequency.setValueAtTime(3400, t);
    band.frequency.exponentialRampToValueAtTime(1300, t + 0.8);
    const sprayGain = audio.createGain();
    sprayGain.gain.setValueAtTime(0.0001, t);
    sprayGain.gain.exponentialRampToValueAtTime(0.2, t + 0.03);
    sprayGain.gain.exponentialRampToValueAtTime(0.022, t + 0.32);
    sprayGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    spray.connect(band).connect(sprayGain).connect(master);
    spray.start(t);
    spray.stop(t + 1);
  };

  const underwater = (seconds = 4.5) => {
    if (!enabled && !ctx) return;
    const audio = ensure();
    if (!audio || !master) return;
    const source = audio.createBufferSource();
    if (!bed) {
      bed = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
      const samples = bed.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    source.buffer = bed;
    source.loop = true;
    const t = audio.currentTime;
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(720, t);
    filter.frequency.exponentialRampToValueAtTime(235, t + .63);
    filter.frequency.exponentialRampToValueAtTime(150, t + seconds * .8);
    const volume = audio.createGain();
    volume.gain.setValueAtTime(.001, t);
    volume.gain.linearRampToValueAtTime(.62, t + .22);
    volume.gain.linearRampToValueAtTime(.41, t + seconds - 1.3);
    volume.gain.linearRampToValueAtTime(0, t + seconds);
    source.connect(filter).connect(volume).connect(master);
    source.start();
    source.stop(t + seconds + .05);
    // Bubbles streaming past the lens, thinning out as the water clears.
    for (let i = 0; i < 26; i++) {
      const at = t + 3.2 * Math.random() ** 1.8;
      blip(audio, volume, at, 210 + 620 * Math.random() ** 2, 0.16 * (0.4 + 0.6 * Math.random()));
    }
  };

  const found = () => {
    if (!enabled) return;
    const audio = ensure();
    if (!audio || !master) return;
    const t = audio.currentTime;
    // Glass bells far off in the water: they swell rather than strike.
    const soft = audio.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.setValueAtTime(420, t);
    soft.frequency.exponentialRampToValueAtTime(2600, t + 0.9);
    soft.connect(master);
    [196, 293.7, 440, 587.3, 880].forEach((pitch, i) => {
      const at = t + i * 0.085;
      const level = 0.13 / (1 + i * 0.55);
      // Two strings a hair apart, so that it shimmers.
      for (const cents of [-4, 5]) {
        const tone = audio.createOscillator();
        const gain = audio.createGain();
        tone.frequency.value = pitch;
        tone.detune.value = cents;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(level, at + 0.16);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 2.6);
        tone.connect(gain).connect(soft);
        tone.start(at);
        tone.stop(at + 2.7);
      }
    });
  };

  const droplet = () => {
    if (!enabled) return;
    plunk();
    const audio = ensure();
    if (!audio) return;
    const t = audio.currentTime;
    const out = master;
    if (!out) return;

    // Bright resonant chime partials
    const partials = [520, 780, 1040];
    partials.forEach((freq, i) => {
      const osc = audio.createOscillator();
      osc.type = "sine";
      const g = audio.createGain();
      const start = t + 0.02 + i * 0.018;
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.92, start + 1.1);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.12 / (i + 1), start + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 1.2);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(start + 1.3);
    });
  };

  const dispose = () => {
    try {
      master?.disconnect();
      void ctx?.close();
    } catch {
      /* ignore */
    }
    master = null;
    ctx = null;
  };

  return {
    get enabled() {
      return enabled;
    },
    setEnabled,
    preload,
    plunk,
    underwater,
    found,
    swish,
    droplet,
    dispose,
  };
}
