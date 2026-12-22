import { Program, Renderer, Texture, Triangle } from "ogl";
import { hoverFragment, overlayVertex, swashFragment } from "./swashShaders";
import { hoverRipple, isRippling, isSwashing, oglStatus, swash } from "./swashStore";

/** A repeatable random tile. It keeps the foam's many octaves to cheap fetches. */
function createNoise(gl: Renderer["gl"]) {
  const size = 256;
  const image = new Uint8Array(size * size * 4);
  let seed = 7919;
  for (let i = 0; i < image.length; i++) {
    seed = (seed * 16807) % 2147483647;
    image[i] = seed >>> 23;
  }
  return new Texture(gl, {
    image, width: size, height: size, generateMipmaps: false, flipY: false,
    wrapS: gl.REPEAT, wrapT: gl.REPEAT, minFilter: gl.LINEAR, magFilter: gl.LINEAR,
  });
}

/**
 * Draws the scroll swash and card ripples with OGL on a canvas owned by the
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
  const water = {
    uSwashProgress: { value: 0 },
    uSeed: { value: 0 },
    uNoise: { value: noise },
    uVelocity: { value: 0 },
    uTime: { value: 0 },
    uAspect: { value: 1 },
  };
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
      if (!isSwashing()) return;
      // A flick arrives as a spike: chase it quickly, then let it bleed away.
      swash.velocity += (swash.velocityTarget - swash.velocity) * (1 - Math.exp(-dt * 8));
      swash.velocityTarget *= Math.exp(-dt * 4);
      water.uSwashProgress.value = swash.progress;
      water.uSeed.value = swash.seed;
      water.uVelocity.value = swash.velocity;
      water.uTime.value = seconds % 1000;
      water.uAspect.value = canvas.width / canvas.height;
      swashProgram.use();
      triangle.draw({ program: swashProgram });
    },
    dispose() {
      oglStatus.set(false);
      triangle.remove();
      swashProgram.remove();
      hoverProgram.remove();
      gl.deleteTexture(noise.texture);
    },
  };
}
