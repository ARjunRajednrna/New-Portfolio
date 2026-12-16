/**
 * Native Web Audio synthesis for the ripple curtain —
 * velocity-mapped underwater swishes + a resonant 100% droplet chime.
 * No external audio files.
 */

export type WaterAudioControls = {
  enabled: boolean;
  setEnabled: (on: boolean) => void;
  /** Call on pointer move with normalized velocity (0–1-ish). */
  swish: (velocity: number) => void;
  /** Resonant droplet impact at 100%. */
  droplet: () => void;
  dispose: () => void;
};

export function createWaterAudio(): WaterAudioControls {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let enabled = false;
  let lastSwish = 0;

  const ensure = () => {
    if (typeof window === "undefined") return null;
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    return ctx;
  };

  const setEnabled = (on: boolean) => {
    enabled = on;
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

  const droplet = () => {
    if (!enabled) return;
    const audio = ensure();
    if (!audio || !master) return;

    const t = audio.currentTime;

    // Soft low thump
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
    swish,
    droplet,
    dispose,
  };
}
