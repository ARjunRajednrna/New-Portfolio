/** Fullscreen triangle vertex — UVs stay 0–1 across the viewport */
export const quadVertex = /* glsl */ `#version 300 es
in vec2 uv;
in vec2 position;
out vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

/**
 * 2D wave-equation update packed as RG:
 *   R = current height, G = previous height
 * CLAMP_TO_EDGE sampling reflects energy at the viewport borders.
 */
export const fluidFragment = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D tHeight;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform vec2 uPrevMouse;
uniform float uMouseVelocity;
uniform float uRadius;
uniform float uIntensity;
uniform float uViscosity;
uniform float uDecay;
uniform vec2 uPulse;
uniform float uPulseStrength;
uniform float uGyroOffset;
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
  wave *= mix(uDecay, 0.92, uSettle);

  wave += sin((vUv.x + uGyroOffset) * 18.0 + vUv.y * 11.0) * 0.00035 * (1.0 - uSettle);

  if (uMouseVelocity > 0.00005 && uSettle < 0.99) {
    float ripple = 0.0;
    for (float i = 0.0; i < 8.0; i++) {
      float t = i / 8.0;
      vec2 p = mix(uPrevMouse, uMouse, t);
      float d = distance(vUv, p);
      ripple = max(ripple, pow(smoothstep(uRadius, 0.0, d), 2.0));
    }
    wave += ripple * uIntensity * min(uMouseVelocity * 26.0, 1.0);
  }

  if (uPulseStrength > 0.001) {
    float d = distance(vUv, uPulse);
    float stamp = pow(smoothstep(uRadius * 1.4, 0.0, d), 2.2);
    wave += stamp * uPulseStrength;
  }

  fragColor = vec4(wave, h, 0.0, 1.0);
}
`;

/**
 * Obsidian water display: refracts the percentage canvas texture,
 * specular crests, RGB aberration, and expanding shockwave reveal.
 */
export const displayFragment = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D tHeight;
uniform sampler2D tCounter;
uniform vec2 uResolution;
uniform float uTime;
uniform float uCounterOpacity;
uniform float uCurtainAlpha;
uniform vec2 uShockCenter;
uniform float uShockRadius;
uniform float uShockWidth;
uniform float uShockStrength;
uniform vec2 uLightDir;
uniform vec3 uObsidian;

in vec2 vUv;
out vec4 fragColor;

vec3 heightNormal(vec2 uv, float strength) {
  vec2 texel = 1.0 / uResolution;
  float l = texture(tHeight, uv + vec2(-texel.x, 0.0)).r;
  float r = texture(tHeight, uv + vec2( texel.x, 0.0)).r;
  float t = texture(tHeight, uv + vec2(0.0,  texel.y)).r;
  float b = texture(tHeight, uv + vec2(0.0, -texel.y)).r;
  return normalize(vec3((l - r) * strength, (b - t) * strength, 1.0));
}

void main() {
  float height = texture(tHeight, vUv).r;
  vec3 normal = heightNormal(vUv, 48.0);
  float deviation = length(normal.xy);

  vec2 refractUv = clamp(vUv + normal.xy * 0.055, 0.001, 0.999);
  float aberr = 0.0035 * (abs(normal.x) + abs(normal.y));

  vec4 cR = texture(tCounter, refractUv + vec2(aberr, 0.0));
  vec4 cG = texture(tCounter, refractUv);
  vec4 cB = texture(tCounter, refractUv - vec2(aberr, 0.0));
  vec3 counter = vec3(cR.r, cG.g, cB.b);
  float counterA = max(cR.a, max(cG.a, cB.a)) * uCounterOpacity;

  float depth = 1.0 - length(vUv - 0.5) * 0.55;
  vec3 water = uObsidian * (0.72 + depth * 0.35);
  water += vec3(0.02, 0.04, 0.07) * height * 1.8;

  vec3 light = normalize(vec3(uLightDir, 1.0));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 halfDir = normalize(light + viewDir);
  float spec = pow(max(dot(normal, halfDir), 0.0), 42.0);
  float crest = smoothstep(0.02, 0.14, deviation);
  water += vec3(0.55, 0.72, 0.85) * spec * crest * 0.85;

  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.4);
  water += vec3(0.08, 0.12, 0.18) * fresnel * crest;

  // Always blend a crisp loading mark — boost alpha so it never vanishes
  float mark = max(counterA, max(counter.r, max(counter.g, counter.b)));
  vec3 color = mix(water, max(counter, vec3(0.92)), mark * step(0.01, mark));

  float dist = distance(vUv, uShockCenter);
  float ring = abs(dist - uShockRadius);
  float ringA = exp(-ring * ring / max(uShockWidth * uShockWidth * 2.2, 0.00001));
  float ring2 = exp(-pow(abs(dist - uShockRadius * 0.72), 2.0) / max(uShockWidth * 1.6, 0.00001));
  float ring3 = exp(-pow(abs(dist - uShockRadius * 1.18), 2.0) / max(uShockWidth * 2.4, 0.00001));
  float rings = (ringA * 1.0 + ring2 * 0.45 + ring3 * 0.3) * uShockStrength;
  color += vec3(0.65, 0.82, 1.0) * rings;

  float inside = 1.0 - smoothstep(uShockRadius - uShockWidth, uShockRadius + uShockWidth * 0.35, dist);
  float reveal = inside * step(0.001, uShockRadius);
  float alpha = uCurtainAlpha * (1.0 - reveal);

  float vig = smoothstep(1.25, 0.35, length(vUv - 0.5));
  color *= mix(0.88, 1.0, vig);

  fragColor = vec4(color, max(alpha, 0.001));
}
`;
