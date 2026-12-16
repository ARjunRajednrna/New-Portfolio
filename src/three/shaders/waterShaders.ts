/** Fullscreen quad for offscreen fluid passes */
export const quadVertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Classic 2D wave PDE with viscosity/decay + mouse trail injection.
 * Technique matches mouse-effects.vercel.app (ping-pong height field).
 */
export const fluidUpdateShader = /* glsl */ `
uniform sampler2D uPrevState;
uniform sampler2D uCurrentState;
uniform vec2 uResolution;
uniform float uViscosity;
uniform float uDecay;
uniform vec2 uMouse;
uniform vec2 uPrevMouse;
uniform float uRadius;
uniform float uIntensity;
uniform float uMouseVelocity;
uniform vec4 uInjects[8];
uniform float uInjectCount;

varying vec2 vUv;

void main() {
  vec2 texel = 1.0 / uResolution;

  float current = texture2D(uCurrentState, vUv).r;
  float prev = texture2D(uPrevState, vUv).r;

  float left = texture2D(uCurrentState, vUv + vec2(-texel.x, 0.0)).r;
  float right = texture2D(uCurrentState, vUv + vec2(texel.x, 0.0)).r;
  float top = texture2D(uCurrentState, vUv + vec2(0.0, texel.y)).r;
  float bottom = texture2D(uCurrentState, vUv + vec2(0.0, -texel.y)).r;

  float neighbors = (left + right + top + bottom) * 0.25;
  float wave = neighbors * 2.0 - prev;
  wave = mix(current, wave, uViscosity);
  wave *= uDecay;

  if (uMouseVelocity > 0.0001) {
    float dist = distance(vUv, uMouse);
    float ripple = pow(smoothstep(uRadius, 0.0, dist), 2.0);

    for (float i = 0.0; i < 8.0; i++) {
      float t = i / 8.0;
      vec2 trailPos = mix(uPrevMouse, uMouse, t);
      float d = distance(vUv, trailPos);
      float trailRipple = pow(smoothstep(uRadius * 0.7, 0.0, d), 2.0);
      ripple = max(ripple, trailRipple);
    }

    wave += ripple * uIntensity * min(uMouseVelocity * 28.0, 1.0);
  }

  for (int i = 0; i < 8; i++) {
    if (float(i) >= uInjectCount) break;
    vec4 inj = uInjects[i];
    float d = distance(vUv, inj.xy);
    float stamp = pow(smoothstep(inj.z, 0.0, d), 2.0);
    wave += stamp * inj.w;
  }

  gl_FragColor = vec4(wave, wave, wave, 1.0);
}
`;

export const waterVertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** Distorts a procedural ocean field using the fluid heightmap */
export const waterFragmentShader = /* glsl */ `
uniform sampler2D uDisplacement;
uniform float uDistortionStrength;
uniform float uAberration;
uniform float uLightIntensity;
uniform float uSpecularPower;
uniform vec2 uResolution;
uniform float uTime;
uniform float uDive;
uniform float uScroll;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uHighlight;

varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

float caustic(vec2 uv, float t) {
  float c = 0.0;
  c += noise(uv * 3.0 + t * 0.15);
  c += noise(uv * 5.5 - t * 0.22) * 0.5;
  c += noise(uv * 9.0 + vec2(t * 0.1, -t * 0.13)) * 0.25;
  return pow(smoothstep(0.35, 0.85, c), 2.2);
}

vec3 calculateNormal(vec2 uv, float strength) {
  vec2 texel = 1.0 / uResolution;
  float left = texture2D(uDisplacement, uv + vec2(-texel.x, 0.0)).r;
  float right = texture2D(uDisplacement, uv + vec2(texel.x, 0.0)).r;
  float top = texture2D(uDisplacement, uv + vec2(0.0, texel.y)).r;
  float bottom = texture2D(uDisplacement, uv + vec2(0.0, -texel.y)).r;

  vec3 normal;
  normal.x = (left - right) * strength;
  normal.y = (bottom - top) * strength;
  normal.z = 1.0;
  return normalize(normal);
}

vec3 sampleOcean(vec2 uv) {
  float depth = smoothstep(0.0, 1.0, uv.y + noise(uv * 2.4 + uTime * 0.04) * 0.08);
  depth = mix(depth, 1.0 - length(uv - 0.5) * 0.55, 0.35);
  vec3 base = mix(uDeepColor, uShallowColor, depth);

  // Higher-frequency detail so refraction reads like the mouse-effects demos
  float bands = noise(uv * vec2(14.0, 3.5) + vec2(uTime * 0.03, uScroll));
  base = mix(base, uShallowColor * 1.15, bands * 0.18);

  float cau = caustic(uv * 2.2 + vec2(uScroll * 0.15, uTime * 0.02), uTime);
  base += uHighlight * cau * 0.28;

  float grain = (hash(uv * 240.0 + uTime) - 0.5) * 0.035;
  base += grain;

  float vig = smoothstep(1.15, 0.28, length(uv - 0.5));
  base *= 0.55 + vig * 0.55;
  return base;
}

void main() {
  vec3 normal = calculateNormal(vUv, 50.0);
  float normalDeviation = length(normal.xy);

  vec2 refraction = normal.xy * uDistortionStrength;
  vec2 distortedUv = clamp(vUv + refraction, 0.001, 0.999);

  float aberrationAmount = uAberration * (abs(normal.x) + abs(normal.y));
  vec3 colorR = sampleOcean(distortedUv + vec2(aberrationAmount, 0.0));
  vec3 colorG = sampleOcean(distortedUv);
  vec3 colorB = sampleOcean(distortedUv - vec2(aberrationAmount, 0.0));
  vec3 color = vec3(colorR.r, colorG.g, colorB.b);

  float rippleMask = smoothstep(0.01, 0.1, normalDeviation);

  vec3 lightDir = normalize(vec3(0.5, 0.5, 1.0));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 halfDir = normalize(lightDir + viewDir);

  float specular = pow(max(dot(normal, halfDir), 0.0), uSpecularPower);
  specular *= uLightIntensity * rippleMask;
  color += vec3(specular) * uHighlight;

  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.0);
  color += uHighlight * fresnel * uLightIntensity * 0.12 * rippleMask;

  color = mix(color, uDeepColor * 0.35, uDive * 0.85);

  gl_FragColor = vec4(color, 0.96);
}
`;
