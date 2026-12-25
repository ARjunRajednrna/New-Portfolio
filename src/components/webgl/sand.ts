import { gsap } from "gsap";
import { Program, Renderer, Texture, Triangle } from "ogl";
import { experience } from "@/lib/experience-store";
import { finds } from "@/lib/finds";
import { lightGraphics } from "@/surge/surgePass";
import { HEAPS, PUFFS, sandFragment } from "./sandShader";
import { noiseTile, prepare } from "./swashPass";
import { overlayVertex } from "./swashShaders";
import { swash } from "./swashStore";
import { swimmer } from "./whirlStore";

/** CSS pixels to a cell of the map of what has been dug. */
const CELL = 4;
/** How far round the pointer it digs, in CSS pixels, and how much at a time. */
const HAND = 70;
const SCOOP = 0.3;
/** On a touch screen the diver digs as the page scrolls past him, and wider. */
const PADDLE = 125;
/** With so much of the sand off a thing, the rest slides away by itself. */
const ENOUGH = 0.4;
/** How far a cleared place reaches beyond the thing itself, in CSS pixels. */
const MARGIN = 30;
/** Seconds sand hangs in the water. */
const HANGS = 1.9;
/** Pixels drawn at most, and on slow machines. */
const MOST = 2_400_000;
const FEWER = 1_100_000;

type Heap = {
  element: HTMLElement;
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** How much of it is left, and whether it is sliding away. */
  left: number;
  sliding: boolean;
};

const clamp = gsap.utils.clamp(0, 1);
const ease = (x: number) => x * x * (3 - 2 * x);

/**
 * Covers everything marked data-buried round the canvas with sand. The pointer
 * digs it away as it goes over it; a tap, the keyboard or finds.add() clear a
 * whole thing at once. Where the sand cannot be drawn nothing is covered.
 */
export async function spreadSand(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const bed = canvas.parentElement;
  if (!bed) return;
  const lite = lightGraphics();
  const touch = window.matchMedia("(hover: none)");
  const make = () => {
    try {
      const made = new Renderer({ canvas, webgl: 2, alpha: true, premultipliedAlpha: true, depth: false, preserveDrawingBuffer: true, dpr: 1 });
      return made.isWebgl2 ? made : null;
    } catch {
      return null;
    }
  };
  const renderer = make();
  if (!renderer) return;
  // It writes a size of its own on the canvas. The style sheet knows better.
  for (const side of ["width", "height"]) canvas.style.removeProperty(side);
  const { gl } = renderer;
  const letGo = await prepare(gl as unknown as WebGL2RenderingContext, [sandFragment]);
  if (signal.aborted) return;

  const heaps: Heap[] = Array.from(bed.querySelectorAll<HTMLElement>("[data-buried]")).slice(0, HEAPS)
    .map((element) => ({ element, id: element.dataset.find ?? "", x: 0, y: 0, w: 0, h: 0, left: 1, sliding: false }));
  let wide = 1;
  let high = 1;
  let cols = 1;
  let rows = 1;
  let dug = new Uint8Array(1);
  const noise = noiseTile();
  /** From 0 to 1, in soft lumps so many cells across. */
  const lumps = (col: number, row: number, across: number, seed: number) => {
    const [x, y] = [col / across + seed, row / across + seed];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [ease(x - i), ease(y - j)];
    const at = (a: number, b: number) => noise.image[(((j + b) & 255) * 256 + ((i + a) & 255)) * 4];
    return ((at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v) / 255;
  };
  /** Uneven, or a cleared place would have a ruled edge. */
  const unevenAt = (col: number, row: number) => 0.7 * lumps(col, row, 21, 3) + 0.3 * lumps(col, row, 6, 40);

  const tile = new Texture(gl, {
    image: noise.image, width: noise.size, height: noise.size, generateMipmaps: false, flipY: false,
    wrapS: gl.REPEAT, wrapT: gl.REPEAT, minFilter: gl.LINEAR, magFilter: gl.LINEAR,
  });
  const { RED, R8 } = gl as unknown as WebGL2RenderingContext;
  const makeMap = () => new Texture(gl, {
    image: dug, width: cols, height: rows, generateMipmaps: false, flipY: false, format: RED, internalFormat: R8,
    unpackAlignment: 1, minFilter: gl.LINEAR, magFilter: gl.LINEAR,
  });
  let map = makeMap();
  const uniforms = {
    uSize: { value: [1, 1] }, uTime: { value: 0 }, uNoise: { value: tile }, uDug: { value: map },
    uLamp: { value: [0, 0, 0] },
    uHeaps: { value: Array.from({ length: HEAPS }, () => [0, 0, 0, 0]) },
    uLeft: { value: new Array<number>(HEAPS).fill(0) },
    uPuffs: { value: Array.from({ length: PUFFS }, () => [0, 0, 1, 0]) },
  };
  const program = new Program(gl, {
    vertex: overlayVertex, fragment: sandFragment, uniforms, depthTest: false, depthWrite: false, cullFace: false,
  });
  letGo();
  const triangle = new Triangle(gl);
  bed.closest("section")?.classList.add("has-sand");

  /* ── Digging ───────────────────────────────────────────── */

  const puffs = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, born: -9, size: 0 }));
  let nextPuff = 0;
  let puffed = 0;
  let changed = true;
  const stir = (x: number, y: number, size: number) => {
    const now = performance.now() / 1000;
    puffs[nextPuff] = { x, y, born: now, size };
    nextPuff = (nextPuff + 1) % PUFFS;
    puffed = now;
  };

  /** Takes sand off round a point. */
  const scoop = (x: number, y: number, amount: number, reach = HAND) => {
    const [c0, c1] = [Math.max(0, Math.floor((x - reach) / CELL)), Math.min(cols - 1, Math.ceil((x + reach) / CELL))];
    const [r0, r1] = [Math.max(0, Math.floor((y - reach) / CELL)), Math.min(rows - 1, Math.ceil((y + reach) / CELL))];
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const away = Math.hypot((col + 0.5) * CELL - x, (row + 0.5) * CELL - y) / reach + 0.35 * (unevenAt(col, row) - 0.5);
        if (away >= 1) continue;
        const i = row * cols + col;
        dug[i] = Math.min(255, dug[i] + 255 * amount * (1 - away * away));
      }
    }
    changed = true;
  };

  let stirred = 0;
  /** Digs all along a stroke, and finds what that lays bare. */
  const stroke = (x0: number, y0: number, x: number, y: number, reach = HAND) => {
    const far = Math.hypot(x - x0, y - y0);
    // Coming back in somewhere else is not a stroke.
    if (far < 1 || far > 420) return;
    const steps = Math.ceil(far / 12);
    for (let i = 1; i <= steps; i++) {
      scoop(x0 + (x - x0) * i / steps, y0 + (y - y0) * i / steps, SCOOP * HAND / reach * far / steps / 12, reach);
    }
    const now = performance.now();
    if (now - stirred > 90 && y > 60) {
      stirred = now;
      stir(x + 30 * (Math.random() - 0.5), y + 30 * (Math.random() - 0.5), 0.55 + Math.min(0.6, far / 90));
    }
    for (const heap of heaps) {
      if (!heap.element.classList.contains("is-dug") && bared(heap) > ENOUGH) finds.add(heap.id);
    }
  };

  /** How much of a thing can be seen. */
  const bared = ({ x, y, w, h }: Heap) => {
    let sum = 0;
    let count = 0;
    for (let py = y - h * 0.85; py <= y + h * 0.85; py += 14) {
      for (let px = x - w * 0.9; px <= x + w * 0.9; px += 14) {
        sum += Math.min(1, dug[Math.floor(py / CELL) * cols + Math.floor(px / CELL)] / 130);
        count++;
      }
    }
    return sum / Math.max(1, count);
  };

  /** Lets the rest of the sand slide off a thing. at once: it was gone before. */
  const slide = (heap: Heap, dt: number) => {
    const { x, y, w, h } = heap;
    const reach = MARGIN + 28;
    let still = true;
    for (let row = Math.max(0, Math.floor((y - h - reach) / CELL)); row <= Math.min(rows - 1, (y + h + reach) / CELL); row++) {
      for (let col = Math.max(0, Math.floor((x - w - reach) / CELL)); col <= Math.min(cols - 1, (x + w + reach) / CELL); col++) {
        const out = Math.hypot(
          Math.max(0, Math.abs((col + 0.5) * CELL - x) - w + 8), Math.max(0, Math.abs((row + 0.5) * CELL - y) - h + 8)
        );
        const most = 255 * (1 - ease(clamp((out + 62 * (unevenAt(col, row) - 0.44)) / MARGIN)));
        const i = row * cols + col;
        const now = dug[i];
        if (now >= most - 1) continue;
        dug[i] = Math.min(most, now + Math.max(1, 255 * dt * (0.5 + 3.6 * now / 255)));
        still = false;
      }
    }
    heap.left = Math.max(0, heap.left - dt * 1.7);
    if (still && heap.left === 0) heap.sliding = false;
    changed = true;
  };

  const uncover = (heap: Heap, atOnce = false) => {
    if (heap.element.classList.contains("is-dug")) return;
    heap.element.classList.add("is-dug");
    if (atOnce) {
      heap.left = 0;
      slide(heap, 9);
    } else heap.sliding = true;
  };
  const check = () => {
    for (const heap of heaps) if (finds.has(heap.id)) uncover(heap);
  };

  /* ── Size and place ────────────────────────────────────── */

  const measure = () => {
    const box = canvas.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return;
    const [w, h] = [Math.round(box.width), Math.round(box.height)];
    for (const heap of heaps) {
      const own = heap.element.getBoundingClientRect();
      Object.assign(heap, {
        x: own.left + own.width / 2 - box.left, y: own.top + own.height / 2 - box.top, w: own.width / 2, h: own.height / 2,
      });
    }
    if (w === wide && h === high) return;
    wide = w;
    high = h;
    cols = Math.ceil(w / CELL);
    rows = Math.ceil(h / CELL);
    dug = new Uint8Array(cols * rows);
    gl.deleteTexture(map.texture);
    map = makeMap();
    uniforms.uDug.value = map;
    uniforms.uSize.value = [w / 100, h / 100];
    const scale = Math.min(window.devicePixelRatio || 1, lite ? 1 : 1.25, Math.sqrt((lite ? FEWER : MOST) / (w * h)));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    for (const heap of heaps) {
      heap.element.classList.remove("is-dug");
      heap.sliding = false;
      heap.left = 1;
      if (finds.has(heap.id)) uncover(heap, true);
    }
    changed = true;
    drawn = -9;
  };

  /* ── Every frame ───────────────────────────────────────── */

  let drawn = -9;
  /** What the diver was over a frame ago. */
  let under: { x: number; y: number } | null = null;
  let last = 0;
  let place = "";
  const tick = () => {
    const box = canvas.getBoundingClientRect();
    if (box.width === 0 || box.bottom < 0 || box.top > window.innerHeight || gl.isContextLost()) return;
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, now - last);
    last = now;
    const scale = canvas.width / box.width;
    const x = window.innerWidth / 2 + swimmer.x * window.innerHeight - box.left;
    const y = window.innerHeight * (0.5 - swimmer.y) - box.top;
    if (touch.matches && swimmer.here && !swash.on) {
      if (under) stroke(under.x, under.y, x, y, PADDLE);
      under = { x, y };
    } else under = null;
    let busy = now - puffed < HANGS || performance.now() - experience.pointerMovedAt < 700 || swash.on;
    for (const heap of heaps) {
      if (!heap.sliding) continue;
      busy = true;
      slide(heap, dt);
      if (Math.random() < dt * 9) {
        stir(heap.x + heap.w * 1.8 * (Math.random() - 0.5), heap.y + heap.h * 1.8 * (Math.random() - 0.5), 1.15);
      }
    }
    const next = `${box.top | 0} ${wide}`;
    if (next !== place) busy = true;
    place = next;
    if (!busy && now - drawn < 1 / 24) return;
    // The whole of it at first, afterwards only as much as there is to see.
    const first = drawn < 0;
    drawn = now;
    if (changed) {
      changed = false;
      map.image = dug;
      map.needsUpdate = true;
    }
    uniforms.uTime.value = now % 1000;
    uniforms.uLamp.value = [x / 100, y / 100, swimmer.here ? 1 : 0];
    heaps.forEach(({ x, y, w, h, left }, i) => {
      uniforms.uHeaps.value[i] = [x / 100, y / 100, w / 100, h / 100];
      uniforms.uLeft.value[i] = ease(left);
    });
    puffs.forEach(({ x, y, born, size }, i) => {
      uniforms.uPuffs.value[i] = [x / 100, y / 100, Math.min(1, (now - born) / HANGS), size];
    });
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (first) gl.disable(gl.SCISSOR_TEST);
    else {
      const top = Math.max(0, -box.top - 60) * scale;
      const bottom = Math.min(box.height, window.innerHeight - box.top + 60) * scale;
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, Math.floor(canvas.height - bottom), canvas.width, Math.ceil(bottom - top));
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    program.use();
    triangle.draw({ program });
  };

  /* ── The visitor's hands ───────────────────────────────── */

  let from: { x: number; y: number } | null = null;
  const onMove = (event: PointerEvent) => {
    if (event.pointerType === "touch" || swash.on) return;
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    if (from) stroke(from.x, from.y, x, y);
    from = { x, y };
  };
  const onLeave = () => {
    from = null;
  };
  const onPress = (event: MouseEvent) => {
    const box = canvas.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    const hit = heaps.find((heap) => Math.abs(x - heap.x) < heap.w && Math.abs(y - heap.y) < heap.h);
    if (hit && !hit.element.classList.contains("is-dug")) finds.add(hit.id);
    else if (!hit) scoop(x, y, 0.9, HAND * 0.8);
    stir(x, y, 1);
  };

  measure();
  const resize = new ResizeObserver(measure);
  resize.observe(bed);
  for (const { element } of heaps) resize.observe(element);
  const forget = finds.subscribe(check);
  bed.addEventListener("pointermove", onMove);
  bed.addEventListener("pointerleave", onLeave);
  bed.addEventListener("click", onPress);
  gsap.ticker.add(tick);
  signal.addEventListener("abort", () => {
    gsap.ticker.remove(tick);
    forget();
    resize.disconnect();
    bed.removeEventListener("pointermove", onMove);
    bed.removeEventListener("pointerleave", onLeave);
    bed.removeEventListener("click", onPress);
    triangle.remove();
    program.remove();
    gl.deleteTexture(map.texture);
    gl.deleteTexture(tile.texture);
  });
}
