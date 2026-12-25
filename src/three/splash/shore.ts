import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from "three";

/** World units the picture in the model covers, on both sides, and its cells. */
const PICTURED = 12;
const PIXELS = 128;
const CELL = PICTURED / PIXELS;
/** The map made of it reaches further out over the water. */
const CELLS = 192;
export const SHORE_SPAN = CELLS * CELL;
/** Where the picture starts, counted from the corner of the map. */
export const INSET = { x: 0, y: ((CELLS - PIXELS) / 2) * CELL };

/** A place on the waterline, x and z, and the way out to sea from there. */
export type Landing = [x: number, z: number, outX: number, outZ: number];

/**
 * Where the rock meets the sea. The cliff model carries a small picture of it:
 * black is rock. The waves need to know from far out how much water is left
 * between them and the rock, and which way it lies, so that is worked out here:
 * r is the distance, gb the way out to sea.
 */
export function readShore(image: CanvasImageSource, corner: { x: number; y: number }) {
  const size = CELLS;
  const cell = CELL;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size, size);
  context.drawImage(image, 0, (CELLS - PIXELS) / 2, PIXELS, PIXELS);
  const { data } = context.getImageData(0, 0, size, size);
  const rock = (x: number, y: number) => data[(y * size + x) * 4] < 5;
  const rim: [number, number][] = [];
  for (let y = 1; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      if (!rock(x, y)) continue;
      if (rock(Math.max(0, x - 1), y) && rock(x + 1, y) && rock(x, y - 1) && rock(x, y + 1)) continue;
      rim.push([x, y]);
    }
  }
  if (rim.length === 0) return null;

  let away = new Float32Array(size * size);
  for (let i = 0; i < away.length; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    if (rock(x, y)) {
      away[i] = -cell;
      continue;
    }
    let least = Infinity;
    for (const [a, b] of rim) least = Math.min(least, (a - x) ** 2 + (b - y) ** 2);
    away[i] = Math.sqrt(least) * cell - cell / 2;
  }
  // Waves follow the coast, not every stone of it: smooth the map, and more so
  // the further out it is.
  const at = (field: Float32Array, x: number, y: number) =>
    field[Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))];
  for (let pass = 0; pass < 7; pass++) {
    const reach = pass < 2 ? 1 : 2;
    const next = new Float32Array(away.length);
    for (let i = 0; i < away.length; i++) {
      const x = i % size;
      const y = Math.floor(i / size);
      if (pass > 1 && away[i] < 0.12 * pass) {
        next[i] = away[i];
        continue;
      }
      let sum = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) sum += at(away, x + a * reach, y + b * reach);
      next[i] = sum / 9;
    }
    away = next;
  }

  const texels = new Uint16Array(size * size * 4);
  const out = new Float32Array(size * size * 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = (at(away, x + 2, y) - at(away, x - 2, y)) / (4 * cell);
      const dy = (at(away, x, y + 2) - at(away, x, y - 2)) / (4 * cell);
      out[i * 2] = dx;
      out[i * 2 + 1] = dy;
      texels[i * 4] = DataUtils.toHalfFloat(Math.max(0, away[i]));
      texels[i * 4 + 1] = DataUtils.toHalfFloat(dx);
      texels[i * 4 + 2] = DataUtils.toHalfFloat(dy);
    }
  }
  const map = new DataTexture(texels, size, size, RGBAFormat, HalfFloatType);
  map.minFilter = map.magFilter = LinearFilter;
  map.wrapS = map.wrapT = ClampToEdgeWrapping;
  map.needsUpdate = true;

  const landings = rim.map(([x, y]): Landing => {
    const i = y * size + x;
    const length = Math.hypot(out[i * 2], out[i * 2 + 1]) || 1;
    return [corner.x + (x + 0.5) * cell, corner.y + (y + 0.5) * cell, out[i * 2] / length, out[i * 2 + 1] / length];
  });
  return { map, landings };
}

/** Of all those places, a few that lie well apart. */
export function spread(places: Landing[], count: number) {
  const chosen = places.slice(0, 1);
  const gaps = places.map(() => Infinity);
  while (chosen.length < Math.min(count, places.length)) {
    const [x, z] = chosen[chosen.length - 1];
    let furthest = 0;
    places.forEach((place, i) => {
      gaps[i] = Math.min(gaps[i], (place[0] - x) ** 2 + (place[1] - z) ** 2);
      if (gaps[i] > gaps[furthest]) furthest = i;
    });
    chosen.push(places[furthest]);
  }
  return chosen;
}
