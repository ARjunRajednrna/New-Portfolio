import { Program, Renderer, Texture, Triangle } from "ogl";
import { hoverFragment, overlayVertex, swashFragment } from "./swashShaders";
import { hoverRipple, isRippling, oglStatus, swash } from "./swashStore";
import { lineupAt } from "./waveShape";
import { whirlFragment } from "./whirlShader";
import { swirlAt, whirlAt, type Whirl } from "./whirlShape";
import { whirl } from "./whirlStore";

/** A repeatable random tile. It keeps the foam's many octaves to cheap fetches. */
export function noiseTile() {
  const size = 256;
  const image = new Uint8Array(size * size * 4);
  let seed = 7919;
  for (let i = 0; i < image.length; i++) {
    seed = (seed * 16807) % 2147483647;
    image[i] = seed >>> 23;
  }
  return { image, size };
}
function createNoise(gl: Renderer["gl"]) {
  const { image, size } = noiseTile();
  return new Texture(gl, {
    image, width: size, height: size, generateMipmaps: false, flipY: false,
    wrapS: gl.REPEAT, wrapT: gl.REPEAT, minFilter: gl.LINEAR, magFilter: gl.LINEAR,
  });
}

/** What the wave shader is told about one moment of a passage. */
export function waterUniforms(
  { u, fromTop, flip, seed, track, board }:
    Pick<typeof swash, "u" | "fromTop" | "flip" | "seed" | "track" | "board">,
  time: number, aspect: number
) {
  const { crests, foot, peel, peak, rise } = lineupAt(u, fromTop, aspect);
  return {
    uCrests: crests, uFoot: foot, uPeak: [peak, rise], uPeel: peel, uU: u, uSeed: seed,
    uFromTop: fromTop ? 1 : 0, uFlip: flip, uTime: time, uAspect: aspect,
    uTrack: track, uBoard: board,
  };
}

/** The same for one moment of a whirlpool. */
export function whirlUniforms(whirl: Whirl, time: number, aspect: number) {
  const { eye, reach, wind, spin, drift, funnel, height, tilt, open } = whirlAt(whirl, aspect);
  const { angle, radius, closing, fresh } = swirlAt(whirl, aspect);
  return {
    uEye: eye, uReach: reach, uWind: wind, uSpin: spin, uDrift: drift, uFunnel: funnel, uHeight: height,
    uTilt: tilt, uOpen: open, uTime: time, uAspect: aspect, uTrack: [angle, radius, closing, fresh],
  };
}

/**
 * Lets the browser build the shaders in the background. OGL asks for the
 * result at once, which holds up the page for a second or more; asked for once
 * it is ready, the same shaders come straight from the browser's cache.
 * Resolves to a function that lets go of these first copies.
 */
export async function prepare(gl: WebGL2RenderingContext, fragments: string[]) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  if (!parallel) return () => {};
  const programs = fragments.map((fragment) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, overlayVertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) continue;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    return program;
  });
  while (!gl.isContextLost() &&
    !programs.every((program) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) {
    await new Promise((next) => setTimeout(next, 30));
  }
  return () => programs.forEach((program) => gl.deleteProgram(program));
}
export const prepareSwash = (gl: WebGL2RenderingContext) =>
  prepare(gl, [swashFragment, hoverFragment, whirlFragment]);

/**
 * Draws the scroll swash, the whirlpool and card ripples with OGL on a canvas owned by the
 * persistent water scene. getContext() on that canvas returns the WebGL2
 * context already in use, so no second context is ever created.
 */
export function createSwashPass(canvas: HTMLCanvasElement) {
  // Renderer writes CSS pixel sizes; the host decides how its canvas is laid out.
  const { width, height } = canvas.style;
  const renderer = new Renderer({
    canvas, width: canvas.width, height: canvas.height,
    alpha: true, premultipliedAlpha: true, depth: false, autoClear: false,
  });
  Object.assign(canvas.style, { width, height });
  const gl = renderer.gl;
  const triangle = new Triangle(gl);

  const noise = createNoise(gl);
  const water: Record<string, { value: unknown }> = { uNoise: { value: noise } };
  for (const [name, value] of Object.entries(waterUniforms(swash, 0, 1))) water[name] = { value };
  const pool: Record<string, { value: unknown }> = { uNoise: { value: noise } };
  for (const [name, value] of Object.entries(whirlUniforms(whirl, 0, 1))) pool[name] = { value };
  const ripple = {
    uRect: { value: [0, 0, 1, 1] },
    uPointer: { value: [0.5, 0.5] },
    uRadius: { value: 0 },
    uStrength: { value: 0 },
    uTime: { value: 0 },
  };
  const createProgram = (fragment: string, uniforms: Record<string, { value: unknown }>) => {
    const program = new Program(gl, {
      vertex: overlayVertex, fragment, uniforms,
      depthTest: false, depthWrite: false, cullFace: false, transparent: true,
    });
    program.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return program;
  };
  const swashProgram = createProgram(swashFragment, water);
  const hoverProgram = createProgram(hoverFragment, ripple);
  const whirlProgram = createProgram(whirlFragment, pool);
  oglStatus.set(true);

  let last = 0;

  // Three keeps its own GL state cache, so drop OGL's before every handoff.
  function takeOver() {
    renderer.currentGeometry = null as unknown as typeof renderer.currentGeometry;
    renderer.state.currentProgram = null as unknown as typeof renderer.state.currentProgram;
    renderer.state.textureUnits.length = 0;
    renderer.state.activeTextureUnit = -1;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function drawRipple(seconds: number, ease: number) {
    hoverRipple.strength += (hoverRipple.target - hoverRipple.strength) * ease;
    const element = hoverRipple.element;
    if (!element?.isConnected) {
      hoverRipple.element = null;
      return;
    }
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.bottom < 0 || box.top > window.innerHeight) return;
    const sx = canvas.width / window.innerWidth;
    const sy = canvas.height / window.innerHeight;
    const halfWidth = box.width * sx / 2;
    const halfHeight = box.height * sy / 2;
    const left = box.left * sx;
    const bottom = canvas.height - box.bottom * sy;
    ripple.uRect.value = [left + halfWidth, bottom + halfHeight, halfWidth, halfHeight];
    ripple.uPointer.value = [hoverRipple.x, 1 - hoverRipple.y];
    ripple.uRadius.value = 14 * sx;
    ripple.uStrength.value = hoverRipple.strength;
    ripple.uTime.value = seconds;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.floor(left), Math.floor(bottom), Math.ceil(halfWidth * 2) + 1, Math.ceil(halfHeight * 2) + 1);
    hoverProgram.use();
    triangle.draw({ program: hoverProgram });
    gl.disable(gl.SCISSOR_TEST);
  }

  return {
    draw(seconds: number) {
      const dt = Math.min(0.05, Math.max(0, seconds - last));
      last = seconds;
      takeOver();
      if (isRippling()) drawRipple(seconds, 1 - Math.exp(-dt * 7));
      const aspect = canvas.width / canvas.height;
      if (whirl.on) {
        const now = whirlUniforms(whirl, seconds % 1000, aspect);
        for (const [name, value] of Object.entries(now)) pool[name].value = value;
        whirlProgram.use();
        triangle.draw({ program: whirlProgram });
      }
      if (!swash.on) return;
      const now = waterUniforms(swash, seconds % 1000, aspect);
      for (const [name, value] of Object.entries(now)) water[name].value = value;
      swashProgram.use();
      triangle.draw({ program: swashProgram });
    },
    dispose() {
      oglStatus.set(false);
      triangle.remove();
      swashProgram.remove();
      hoverProgram.remove();
      whirlProgram.remove();
      gl.deleteTexture(noise.texture);
    },
  };
}
