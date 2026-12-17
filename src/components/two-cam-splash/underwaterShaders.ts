/** Double-sided XZ water plane — visible from above and below */
export const waterVertex = /* glsl */ `#version 300 es
in vec3 position;
in vec2 uv;
in vec3 normal;

uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
uniform sampler2D tHeight;
uniform float uDisplace;

out vec2 vUv;
out vec3 vNormal;
out vec3 vWorldPos;
out float vHeight;

void main() {
  vUv = uv;
  float h = texture(tHeight, uv).r;
  vHeight = h;

  vec3 pos = position;
  pos.z += h * uDisplace;

  vNormal = normalize(normalMatrix * normal);
  vec4 world = modelViewMatrix * vec4(pos, 1.0);
  vWorldPos = world.xyz;
  gl_Position = projectionMatrix * world;
}
`;

/**
 * Obsidian water with FBM micro-ripples, Snell's Window punch-through,
 * volumetric shaft hint when underwater, and meniscus CA pulse.
 */
export const waterFragment = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D tHeight;
uniform vec3 uObsidian;
uniform vec3 uHighlight;
uniform float uTime;
uniform float uUnderwater; // 0 above, 1 below
uniform vec2 uShockCenter;
uniform float uShockRadius;
uniform float uShockWidth;
uniform float uShockStrength;
uniform float uCurtainAlpha;
uniform float uCrown;
uniform float uMeniscus; // 0..1 brief waterline crossing pulse
uniform float uShaftStrength;

in vec2 vUv;
in vec3 vNormal;
in vec3 vWorldPos;
in float vHeight;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}

vec3 heightNormal(vec2 uv) {
  vec2 texel = vec2(1.0 / 512.0);
  float l = texture(tHeight, uv + vec2(-texel.x, 0.0)).r;
  float r = texture(tHeight, uv + vec2( texel.x, 0.0)).r;
  float t = texture(tHeight, uv + vec2(0.0,  texel.y)).r;
  float b = texture(tHeight, uv + vec2(0.0, -texel.y)).r;
  return normalize(vec3((l - r) * 40.0, (b - t) * 40.0, 1.0));
}

/** Two slow-scrolling FBM layers → organic ocean micro-ripples */
vec3 microRippleNormal(vec2 uv, float time) {
  vec2 p1 = uv * 18.0 + vec2(time * 0.035, time * -0.022);
  vec2 p2 = uv * 42.0 + vec2(time * -0.055, time * 0.04);
  float n1 = fbm(p1);
  float n2 = fbm(p2);
  float h = n1 * 0.65 + n2 * 0.35;
  float e = 0.004;
  float hx = fbm(p1 + vec2(e, 0.0)) * 0.65 + fbm(p2 + vec2(e, 0.0)) * 0.35;
  float hy = fbm(p1 + vec2(0.0, e)) * 0.65 + fbm(p2 + vec2(0.0, e)) * 0.35;
  return normalize(vec3((h - hx) / e, (h - hy) / e, 1.0));
}

void main() {
  vec3 nFlat = normalize(vNormal);
  vec3 viewDir = normalize(-vWorldPos);
  if (dot(nFlat, viewDir) < 0.0) nFlat = -nFlat;

  vec3 nWave = heightNormal(vUv);
  vec3 nMicro = microRippleNormal(vUv, uTime);
  // Stronger micro-ripple influence so the surface reads organic, not plastic
  vec3 waveMix = normalize(nWave * 0.75 + nMicro * 1.15);
  vec3 normal = normalize(mix(nFlat, normalize(nFlat + waveMix * 0.95), 0.92));

  float depthMix = smoothstep(-0.2, 0.5, vHeight);
  // Deep navy-obsidian base (#07131F family) — never pure black
  vec3 deep = uObsidian;
  vec3 water = mix(deep, deep * 1.4 + vec3(0.025, 0.06, 0.09), depthMix);

  // Underwater looking up — Snell's window ambient + shafts
  vec3 underTint = deep * vec3(0.7, 0.9, 1.15) + vec3(0.03, 0.08, 0.12);
  water = mix(water, underTint, uUnderwater * 0.65);

  // Subtle volumetric light shafts around the splash cavity
  float cavity = 1.0 - smoothstep(0.0, 0.35, distance(vUv, uShockCenter));
  float shaft = pow(max(0.0, 1.0 - abs(vUv.x - 0.5) * 4.2), 2.2);
  shaft *= 0.55 + 0.45 * sin(vUv.y * 28.0 + uTime * 1.8 + fbm(vUv * 6.0) * 6.0);
  water += uHighlight * shaft * cavity * uShaftStrength * uUnderwater * 0.35;

  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.6);
  water += uHighlight * fresnel * (0.2 + uUnderwater * 0.16);

  vec3 light = normalize(vec3(0.35, mix(0.85, -0.55, uUnderwater), 0.4));
  float spec = pow(max(dot(reflect(-light, normal), viewDir), 0.0), 52.0);
  float crest = smoothstep(0.015, 0.11, length(waveMix.xy));
  water += uHighlight * spec * crest * 0.95;

  // Crown splash bloom at impact
  float crownDist = distance(vUv, vec2(0.5));
  float crownRing = exp(-pow(crownDist - 0.04 - uCrown * 0.08, 2.0) / 0.0018);
  water += uHighlight * crownRing * uCrown * 1.45;

  // Snell's Window — expanding circular reveal with sharp refractive rim
  float dist = distance(vUv, uShockCenter);
  float rimW = max(uShockWidth, 0.008);
  float ring1 = exp(-pow(abs(dist - uShockRadius), 2.0) / max(rimW * rimW * 1.6, 1e-5));
  float ring2 = exp(-pow(abs(dist - uShockRadius * 0.78), 2.0) / max(rimW * 1.3, 1e-5));
  float ring3 = exp(-pow(abs(dist - uShockRadius * 1.12), 2.0) / max(rimW * 2.0, 1e-5));
  float rings = (ring1 * 1.15 + ring2 * 0.5 + ring3 * 0.3) * uShockStrength;

  // RGB chromatic dispersion along the wave crest
  vec3 rim = vec3(0.0);
  rim.r = rings * (0.85 + uUnderwater * 0.35);
  rim.g = rings * 0.95;
  rim.b = rings * (1.15 + uUnderwater * 0.25);
  rim *= mix(vec3(0.55, 0.8, 1.0), vec3(0.75, 0.92, 1.0), uUnderwater);
  water += rim;

  // Meniscus pulse at waterline crossing — blur-ish soften + CA fringe
  float meniscusRing = exp(-pow(dist - 0.12, 2.0) / 0.01);
  water.r += meniscusRing * uMeniscus * 0.22;
  water.b += meniscusRing * uMeniscus * 0.18;
  water = mix(water, water * 1.08 + uHighlight * 0.12, uMeniscus * 0.45);

  // Inside expanding front → crystal clear (reveal DOM)
  float inside = 1.0 - smoothstep(
    uShockRadius - rimW * 0.85,
    uShockRadius + rimW * 0.35,
    dist
  );
  float reveal = inside * step(0.001, uShockRadius);
  float alpha = uCurtainAlpha * (1.0 - reveal);

  // Soft vignette while curtain is solid — keep navy, never crush to black
  float vig = smoothstep(1.25, 0.28, length(vUv - 0.5));
  water = mix(water * 0.92, water, vig);
  water = max(water, uObsidian * 0.85);

  fragColor = vec4(water, max(alpha, 0.0));
}
`;

/** Refractive Fresnel glass / water droplet */
export const dropletVertex = /* glsl */ `#version 300 es
in vec3 position;
in vec3 normal;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
out vec3 vNormal;
out vec3 vView;
out vec3 vWorldPos;
void main() {
  vNormal = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  vWorldPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

export const dropletFragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec3 uHighlight;
uniform vec3 uObsidian;
uniform float uOpacity;
uniform vec2 uRes;
uniform sampler2D tScene;
uniform float uHasScene;
in vec3 vNormal;
in vec3 vView;
in vec3 vWorldPos;
out vec4 fragColor;

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(vView);

  // Bright cyan-white Fresnel rim — center stays ~85% transparent
  float NdV = max(dot(n, v), 0.0);
  float fresnel = pow(1.0 - NdV, 3.0);

  // Magnifying-lens refraction of the scene behind the drop
  vec3 refr = refract(-v, n, 1.0 / 1.333);
  if (dot(refr, refr) < 1e-5) refr = reflect(-v, n);
  vec2 screenUv = gl_FragCoord.xy / max(uRes, vec2(1.0));
  vec2 lensUv = screenUv + refr.xy * (0.045 + fresnel * 0.04);

  vec3 bg = uObsidian * 1.15;
  if (uHasScene > 0.5) {
    // Slight blur via tetra sample keeps the lens from picking single specular sparks
    vec2 px = 1.5 / max(uRes, vec2(1.0));
    bg = texture(tScene, clamp(lensUv, 0.0, 1.0)).rgb * 0.4;
    bg += texture(tScene, clamp(lensUv + px * vec2(1.0, 0.0), 0.0, 1.0)).rgb * 0.2;
    bg += texture(tScene, clamp(lensUv + px * vec2(-1.0, 0.0), 0.0, 1.0)).rgb * 0.2;
    bg += texture(tScene, clamp(lensUv + px * vec2(0.0, 1.0), 0.0, 1.0)).rgb * 0.2;
    bg = mix(uObsidian, bg, 0.85);
  }

  // Glass: transparent core shows refracted scene; bright cyan-white Fresnel limb
  vec3 rimCol = vec3(0.82, 0.96, 1.0);
  vec3 col = mix(bg, rimCol, fresnel * 0.92);
  col += rimCol * pow(fresnel, 2.0) * 0.85;

  vec3 light = normalize(vec3(0.2, 1.0, 0.3));
  float spec = pow(max(dot(reflect(-light, n), v), 0.0), 120.0);
  col += rimCol * spec * (0.45 + fresnel);

  // ≈85% transparent at center
  float alpha = uOpacity * (0.15 + fresnel * 0.82);
  fragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}

`;

/** Soft elliptical mirror reflection rising on the surface beneath the droplet */
export const reflectionVertex = /* glsl */ `#version 300 es
in vec3 position;
in vec2 uv;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const reflectionFragment = /* glsl */ `#version 300 es
precision highp float;
uniform float uStrength;
uniform vec3 uHighlight;
uniform vec3 uObsidian;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  // Slight vertical squash — reads as a surface reflection of a falling sphere
  p.y *= 1.15;
  float d = length(p);
  float soft = smoothstep(1.0, 0.1, d);
  float rim = smoothstep(0.62, 0.2, d) * smoothstep(0.03, 0.36, d);
  vec3 col = mix(uObsidian * 1.3, uHighlight, 0.65) * soft * 0.55;
  col += uHighlight * rim * 1.05;
  fragColor = vec4(col, soft * uStrength * 0.78);
}
`;

/** Fullscreen meniscus composite — blur + chromatic pulse at waterline */
export const meniscusVertex = /* glsl */ `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

export const meniscusFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D tMap;
uniform float uMeniscus;
uniform vec2 uRes;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec2 px = 1.0 / max(uRes, vec2(1.0));
  float m = uMeniscus;
  if (m < 0.001) {
    fragColor = texture(tMap, vUv);
    return;
  }

  // Soft optical blur (~120ms pulse)
  float r = 1.2 + m * 2.8;
  vec4 acc = vec4(0.0);
  acc += texture(tMap, vUv) * 0.28;
  acc += texture(tMap, vUv + px * vec2( r, 0.0)) * 0.12;
  acc += texture(tMap, vUv + px * vec2(-r, 0.0)) * 0.12;
  acc += texture(tMap, vUv + px * vec2(0.0,  r)) * 0.12;
  acc += texture(tMap, vUv + px * vec2(0.0, -r)) * 0.12;
  acc += texture(tMap, vUv + px * vec2( r,  r) * 0.7) * 0.08;
  acc += texture(tMap, vUv + px * vec2(-r,  r) * 0.7) * 0.08;
  acc += texture(tMap, vUv + px * vec2( r, -r) * 0.7) * 0.08;
  // Chromatic aberration pulse
  float ca = m * 2.2;
  float cr = texture(tMap, vUv + px * vec2(ca, 0.0)).r;
  float cg = texture(tMap, vUv).g;
  float cb = texture(tMap, vUv - px * vec2(ca, 0.0)).b;
  vec3 chroma = vec3(cr, cg, cb);
  fragColor = vec4(mix(acc.rgb, chroma, 0.55 * m), acc.a);
}
`;
