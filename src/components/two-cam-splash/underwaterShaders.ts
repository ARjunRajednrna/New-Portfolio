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
 * Obsidian water with shockwave punch-through.
 * Inner radius of the expanding ring → alpha 0 (reveal DOM below).
 * Chromatic aberration along the refractive rim.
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
uniform float uCrown; // brief specular crown at impact

in vec2 vUv;
in vec3 vNormal;
in vec3 vWorldPos;
in float vHeight;
out vec4 fragColor;

vec3 heightNormal(vec2 uv) {
  vec2 texel = vec2(1.0 / 512.0);
  float l = texture(tHeight, uv + vec2(-texel.x, 0.0)).r;
  float r = texture(tHeight, uv + vec2( texel.x, 0.0)).r;
  float t = texture(tHeight, uv + vec2(0.0,  texel.y)).r;
  float b = texture(tHeight, uv + vec2(0.0, -texel.y)).r;
  return normalize(vec3((l - r) * 40.0, (b - t) * 40.0, 1.0));
}

void main() {
  vec3 nFlat = normalize(vNormal);
  // Flip normal when viewing the underside
  vec3 viewDir = normalize(-vWorldPos);
  if (dot(nFlat, viewDir) < 0.0) nFlat = -nFlat;

  vec3 nWave = heightNormal(vUv);
  // Blend geometric + wave normals in tangent-ish space
  vec3 normal = normalize(mix(nFlat, normalize(nFlat + nWave * 0.65), 0.85));

  float depthMix = smoothstep(-0.2, 0.5, vHeight);
  vec3 water = mix(uObsidian, uObsidian * 1.35 + vec3(0.02, 0.05, 0.07), depthMix);

  // Underwater tint — looking up through the surface
  water = mix(water, water * vec3(0.55, 0.75, 0.95) + vec3(0.02, 0.06, 0.1), uUnderwater * 0.55);

  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.6);
  water += uHighlight * fresnel * (0.18 + uUnderwater * 0.12);

  vec3 light = normalize(vec3(0.35, mix(0.85, -0.55, uUnderwater), 0.4));
  float spec = pow(max(dot(reflect(-light, normal), viewDir), 0.0), 48.0);
  float crest = smoothstep(0.02, 0.12, length(nWave.xy));
  water += uHighlight * spec * crest * 0.9;

  // Crown splash bloom at impact
  float crownDist = distance(vUv, vec2(0.5));
  float crownRing = exp(-pow(crownDist - 0.04 - uCrown * 0.08, 2.0) / 0.0018);
  water += uHighlight * crownRing * uCrown * 1.4;

  // Multi-ring optical shockwave
  float dist = distance(vUv, uShockCenter);
  float ring1 = exp(-pow(abs(dist - uShockRadius), 2.0) / max(uShockWidth * uShockWidth * 2.0, 1e-5));
  float ring2 = exp(-pow(abs(dist - uShockRadius * 0.72), 2.0) / max(uShockWidth * 1.5, 1e-5));
  float ring3 = exp(-pow(abs(dist - uShockRadius * 1.15), 2.0) / max(uShockWidth * 2.2, 1e-5));
  float rings = (ring1 + ring2 * 0.45 + ring3 * 0.28) * uShockStrength;

  // Chromatic fringe along the rim
  vec3 rim = vec3(0.55, 0.78, 1.0) * rings;
  rim.r += rings * 0.15;
  rim.b += rings * 0.1;
  water += rim;

  // Inside expanding front → crystal clear (reveal DOM)
  float inside = 1.0 - smoothstep(uShockRadius - uShockWidth, uShockRadius + uShockWidth * 0.4, dist);
  float reveal = inside * step(0.001, uShockRadius);
  float alpha = uCurtainAlpha * (1.0 - reveal);

  // Soft vignette while curtain is solid
  float vig = smoothstep(1.2, 0.3, length(vUv - 0.5));
  water *= mix(0.9, 1.0, vig);

  fragColor = vec4(water, max(alpha, 0.0));
}
`;

/** Glossy falling droplet */
export const dropletVertex = /* glsl */ `#version 300 es
in vec3 position;
in vec3 normal;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
out vec3 vNormal;
out vec3 vView;
void main() {
  vNormal = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

export const dropletFragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec3 uHighlight;
uniform float uOpacity;
in vec3 vNormal;
in vec3 vView;
out vec4 fragColor;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(vView);
  float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.2);
  vec3 light = normalize(vec3(0.3, 1.0, 0.4));
  float spec = pow(max(dot(reflect(-light, n), v), 0.0), 64.0);
  vec3 col = vec3(0.55, 0.72, 0.85) * 0.35 + uHighlight * (fresnel * 0.55 + spec * 0.9);
  fragColor = vec4(col, uOpacity * (0.55 + fresnel * 0.45));
}
`;

/** Flat elliptical reflection rising on the surface beneath the droplet */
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
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  float soft = smoothstep(1.0, 0.15, d);
  float rim = smoothstep(0.55, 0.25, d) * smoothstep(0.05, 0.35, d);
  vec3 col = uHighlight * (soft * 0.35 + rim * 0.65);
  fragColor = vec4(col, soft * uStrength * 0.55);
}
`;
