/**
 * The crest exists twice: the shader paints it, and the DOM is clipped along
 * it. Both read this one definition so foam and reveal can never drift apart.
 *
 * Units are viewport heights, measured from the bottom, and x is centred.
 */
const swells = [
  // frequency, amplitude, travel per progress, phase per transition
  [1.55, 0.082, 1.5, 1.9],
  [3.35, 0.034, -2.1, 4.1],
  [7.1, 0.013, 3.4, 2.7],
] as const;

/** Height of the water behind the crest, before its trailing foam. */
export const WAVE_BODY = 0.92;
const START = -0.3;
const END = 1 + WAVE_BODY + 0.42;

const f = (value: number) => value.toFixed(4);

export const crestGlsl = /* glsl */ `
float crest(float x, float p, float seed) {
  float y = mix(${f(START)}, ${f(END)}, p);
${swells.map(([freq, amp, travel, phase]) =>
  `  y += ${f(amp)} * sin(x * ${f(freq)} + p * ${f(travel)} + seed * ${f(phase)} + .6);`).join("\n")}
  return y;
}`;

export function crest(x: number, progress: number, seed: number) {
  let y = START + (END - START) * progress;
  for (const [freq, amp, travel, phase] of swells) {
    y += amp * Math.sin(x * freq + progress * travel + seed * phase + 0.6);
  }
  return y;
}
