import {
  Mesh,
  Program,
  RenderTarget,
  Renderer,
  Triangle,
  Vec2,
  type OGLRenderingContext,
} from "ogl";

const SIM_SIZE = 512;

const fluidVertex = /* glsl */ `#version 300 es
in vec2 uv;
in vec2 position;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

/** Same wave PDE used by the portfolio water-distortion splash */
const fluidFragment = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D tHeight;
uniform vec2 uResolution;
uniform vec2 uPulse;
uniform float uPulseStrength;
uniform float uRadius;
uniform float uViscosity;
uniform float uDecay;
uniform float uSettle;

in vec2 vUv;
out vec4 fragColor;

void main() {
  vec2 texel = 1.0 / uResolution;
  vec2 state = texture(tHeight, vUv).rg;
  float h = state.r;
  float hPrev = state.g;

  float left   = texture(tHeight, vUv + vec2(-texel.x, 0.0)).r;
  float right  = texture(tHeight, vUv + vec2( texel.x, 0.0)).r;
  float top    = texture(tHeight, vUv + vec2(0.0,  texel.y)).r;
  float bottom = texture(tHeight, vUv + vec2(0.0, -texel.y)).r;

  float neighbors = (left + right + top + bottom) * 0.25;
  float wave = neighbors * 2.0 - hPrev;
  wave = mix(h, wave, uViscosity);
  wave *= mix(uDecay, 0.9, uSettle);

  if (uPulseStrength > 0.001) {
    float d = distance(vUv, uPulse);
    float stamp = pow(smoothstep(uRadius, 0.0, d), 2.0);
    wave += stamp * uPulseStrength;
  }

  fragColor = vec4(wave, h, 0.0, 1.0);
}
`;

export type RippleFBO = {
  texture: { value: RenderTarget["texture"] };
  inject: (uvX: number, uvY: number, strength: number, radius?: number) => void;
  setSettle: (v: number) => void;
  step: () => void;
  dispose: () => void;
};

function createTargets(gl: OGLRenderingContext, size: number) {
  const isWebgl2 = gl.renderer.isWebgl2;
  const halfExt = gl.renderer.extensions[
    "OES_texture_half_float"
  ] as { HALF_FLOAT_OES?: number } | undefined;

  let type: number = gl.UNSIGNED_BYTE;
  if (isWebgl2 && "HALF_FLOAT" in gl) {
    type = (gl as WebGL2RenderingContext).HALF_FLOAT;
  } else if (halfExt?.HALF_FLOAT_OES != null) {
    type = halfExt.HALF_FLOAT_OES;
  }

  const options = {
    width: size,
    height: size,
    type,
    format: gl.RGBA,
    internalFormat: isWebgl2
      ? type === gl.UNSIGNED_BYTE
        ? gl.RGBA
        : (gl as WebGL2RenderingContext).RGBA16F
      : gl.RGBA,
    minFilter: gl.LINEAR,
    magFilter: gl.LINEAR,
    wrapS: gl.CLAMP_TO_EDGE,
    wrapT: gl.CLAMP_TO_EDGE,
    depth: false,
  };

  return {
    read: new RenderTarget(gl, options),
    write: new RenderTarget(gl, options),
  };
}

/**
 * Ping-pong wave-equation FBO — shared technique with the
 * Interactive Ripple Curtain / mouse-effects water distortion.
 */
export function createRippleFBO(renderer: Renderer): RippleFBO {
  const gl = renderer.gl;
  let { read, write } = createTargets(gl, SIM_SIZE);

  const geometry = new Triangle(gl);
  const pulse = new Vec2(0.5, 0.5);

  const program = new Program(gl, {
    vertex: fluidVertex,
    fragment: fluidFragment,
    uniforms: {
      tHeight: { value: read.texture },
      uResolution: { value: new Vec2(SIM_SIZE, SIM_SIZE) },
      uPulse: { value: pulse },
      uPulseStrength: { value: 0 },
      uRadius: { value: 0.045 },
      uViscosity: { value: 0.9 },
      uDecay: { value: 0.988 },
      uSettle: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
    cullFace: false,
  });

  const mesh = new Mesh(gl, { geometry, program, frustumCulled: false });
  let pulseStrength = 0;
  let settle = 0;

  return {
    texture: { value: read.texture },

    inject(uvX, uvY, strength, radius = 0.045) {
      pulse.set(uvX, uvY);
      program.uniforms.uRadius.value = radius;
      pulseStrength = Math.max(pulseStrength, strength);
    },

    setSettle(v) {
      settle = Math.max(0, Math.min(1, v));
      program.uniforms.uSettle.value = settle;
      program.uniforms.uDecay.value = 0.988 - settle * 0.08;
    },

    step() {
      program.uniforms.tHeight.value = read.texture;
      program.uniforms.uPulseStrength.value = pulseStrength;
      renderer.render({ scene: mesh, target: write });

      const tmp = read;
      read = write;
      write = tmp;
      this.texture.value = read.texture;

      pulseStrength *= 0.72;
      if (pulseStrength < 0.002) pulseStrength = 0;
    },

    dispose() {
      // Targets GC'd with loseContext on the parent renderer
    },
  };
}
