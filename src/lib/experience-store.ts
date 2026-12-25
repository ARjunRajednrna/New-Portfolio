export type Ripple = {
  x: number;
  y: number;
  strength: number;
  born: number;
  wavelength: number;
};

export type ExperiencePhase = "splash" | "ready" | "diving" | "emerging";

type Listener = () => void;

const MAX_RIPPLES = 24;

class ExperienceStore {
  phase: ExperiencePhase = "splash";
  ripples: Ripple[] = [];
  rippleUntil = 0;
  /** known: it has been somewhere. mouse: it hovers, unlike a finger.
   *  onControl: it is over something to press. */
  pointer = { x: 0.5, y: 0.5, active: false, known: false, mouse: false, onControl: false };
  pointerMovedAt = -Infinity;
  scrollY = 0;
  waveOffset = 0;
  diveProgress = 0;
  /** The background water idles until the splash hands over to it. */
  waterLive = false;
  private listeners = new Set<Listener>();

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit() {
    this.listeners.forEach((l) => l());
  }

  setPhase(phase: ExperiencePhase) {
    if (this.phase === phase) return;
    this.phase = phase;
    this.emit();
  }

  setWaterLive(live: boolean) {
    if (this.waterLive === live) return;
    this.waterLive = live;
    this.emit();
  }

  setPointer(x: number, y: number, active: boolean, mouse: boolean, onControl: boolean) {
    if (active && (x !== this.pointer.x || y !== this.pointer.y)) {
      this.pointerMovedAt = performance.now();
      this.rippleUntil = this.pointerMovedAt + 3200;
    }
    this.pointer.known = true;
    this.pointer.mouse = mouse;
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.active = active;
    this.pointer.onControl = onControl;
  }

  setScrollY(y: number) {
    this.scrollY = y;
  }

  setWaveOffset(offset: number) {
    this.waveOffset = offset;
  }

  setDiveProgress(progress: number) {
    this.diveProgress = progress;
    this.emit();
  }

  addRipple(
    x: number,
    y: number,
    strength = 0.55,
    wavelength = 0.045
  ) {
    const now = performance.now() / 1000;
    this.rippleUntil = now * 1000 + 3200;
    this.ripples.push({ x, y, strength, born: now, wavelength });
    if (this.ripples.length > MAX_RIPPLES) {
      this.ripples.splice(0, this.ripples.length - MAX_RIPPLES);
    }
  }

  pruneRipples(now: number, maxAge = 3.2) {
    while (this.ripples.length && now - this.ripples[0].born >= maxAge) this.ripples.shift();
  }
}

export const experience = new ExperienceStore();
