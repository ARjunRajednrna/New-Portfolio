import { Program, Renderer, Texture, Triangle } from "ogl";
import { surgeVertex, surgeWaveShader } from "./surgeWaveShader";

export type Surge = { progress: number; settle: number };
export const portfolioSurge: Surge = { progress: 0, settle: 0 };
export const isMoving = (wave: Surge) =>
  (wave.progress > 0 && wave.progress < 1) || wave.settle > 0;

export function lightGraphics() {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return matchMedia("(pointer: coarse)").matches || navigator.hardwareConcurrency <= 4 ||
    (memory !== undefined && memory <= 4);
}

// The host owns the canvas, its drawing-buffer size and its lifetime. Calling
// getContext on the same canvas returns the WebGL2 context already in use.
export function createSurgePass(canvas: HTMLCanvasElement, shared: boolean) {
  const { width, height } = canvas.style;
  const renderer = new Renderer({
    canvas, width: canvas.width, height: canvas.height,
    alpha: true, premultipliedAlpha: true, depth: false, autoClear: false,
  });
  Object.assign(canvas.style, { width, height });
  const gl = renderer.gl;
  const triangle = new Triangle(gl);
  const texture = new Texture(gl, { generateMipmaps: false, minFilter: gl.LINEAR });
  const image = new Image();
  image.onload = () => { texture.image = image; };
  image.src = "/surge.webp";
  const uniforms = {
    uWaveProgress: { value: 0 },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uSettle: { value: 0 },
    uSurf: { value: texture },
  };
  const program = new Program(gl, {
    vertex: surgeVertex,
    fragment: `#define OCTAVES ${lightGraphics() ? 3 : 5}\n${surgeWaveShader}`,
    uniforms, depthTest: false, depthWrite: false, cullFace: false, transparent: true,
  });
  program.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return {
    draw(wave: Surge, seconds: number) {
      if (!shared) gl.clear(gl.COLOR_BUFFER_BIT);
      if (!isMoving(wave)) return;
      uniforms.uWaveProgress.value = wave.progress;
      uniforms.uTime.value = seconds;
      uniforms.uAspect.value = canvas.width / canvas.height;
      uniforms.uSettle.value = wave.settle;
      // Three has its own GL state cache. Rebind our VAO, program, texture
      // and premultiplied blending after each handoff, without a GPU readback.
      if (shared) {
        renderer.currentGeometry = null;
        renderer.state.currentProgram = null;
        renderer.state.textureUnits.length = 0;
        renderer.state.activeTextureUnit = -1;
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      program.use();
      triangle.draw({ program });
    },
    dispose() {
      image.onload = null;
      triangle.remove();
      program.remove();
      gl.deleteTexture(texture.texture);
    },
  };
}
