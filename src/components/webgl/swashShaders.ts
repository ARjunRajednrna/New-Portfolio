import { WAVE_BODY, crestGlsl } from "./waveShape";

export const overlayVertex = /* glsl */ `#version 300 es
in vec2 position;
out vec2 vUv;
void main() {
  vUv = position * .5 + .5;
  gl_Position = vec4(position, 0., 1.);
}`;

/**
 * A large body of ocean crossing the screen. Output is premultiplied: colour
 * is light from the water, alpha is how much of the page it hides. It is
 * densest just behind the lip, where the two sections swap, and thins out
 * towards its tail so the new section surfaces through moving water.
 */
export const swashFragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform float uSwashProgress;
uniform float uSeed;
uniform float uVelocity;
uniform float uTime;
uniform float uAspect;
uniform sampler2D uNoise;

const vec3 abyss = vec3(4., 7., 13.) / 255.;
const vec3 mint  = vec3(127., 255., 212.) / 255.;
const vec3 froth = vec3(224., 247., 250.) / 255.;
${crestGlsl}

vec2 hash2(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash2(i).x, hash2(i + vec2(1, 0)).x, f.x),
             mix(hash2(i + vec2(0, 1)).x, hash2(i + 1.).x, f.x), f.y);
}
// Four independent noises from one fetch of a small random tile.
vec4 tile(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return textureLod(uNoise, (i + f + .5) / 256., 0.);
}
const mat2 turn = mat2(1.62, -1.18, 1.18, 1.62);
float spume(vec2 p) {
  float n = .46 * tile(p).x; p = turn * p + 3.1;
  n += .27 * tile(p).y; p = turn * p + 7.7;
  n += .16 * tile(p).z; p = turn * p + 1.3;
  n += .08 * tile(p).w; p = turn * p;
  return n + .04 * tile(p).x;
}
float ridge(float n) { n = 2. * n - 1.; return 1. - sqrt(n * n + .004); }

// Swell, then two sizes of current strand. x: height, y and z: the strands.
vec3 relief(vec2 w, float lean, float t) {
  vec2 face = vec2(w.x + w.y * lean, w.y - w.x * .13);
  float swell = noise(w * vec2(1.9, 3.6) + vec2(t * .06, 0.));
  float a = ridge(noise(face * vec2(3.4, 8.) + vec2(-t * .12, t * .16) + 2.2 * swell));
  float b = ridge(noise(face * vec2(9., 23.) + vec2(-t * .2, t * .3) + 1.6 * a));
  return vec3(.105 * swell + .021 * a + .0062 * b, a, b);
}

// Droplets thrown off the lip. Each cell holds at most one, on its own arc.
float spray(vec2 p, float scale, float d, float energy, float t) {
  vec2 g = p * scale;
  float column = floor(g.x);
  g.y -= t * (.5 + .8 * hash2(vec2(column, scale)).x);
  vec2 id = vec2(column, floor(g.y));
  vec2 h = hash2(id + scale);
  vec2 k = hash2(id * 1.7 + 31.);
  vec2 q = fract(g) - .5 - .6 * (h - .5);
  q.y *= .72;
  float size = .04 + .17 * k.x * k.x * k.x;
  float chance = energy * exp(min(d, 0.) * 13.);
  return step(k.y, chance) * smoothstep(size, size * .35, length(q)) * (.45 + .55 * h.x);
}

void main() {
  float p = uSwashProgress;
  float t = uTime;
  vec2 s = vec2((vUv.x - .5) * uAspect, vUv.y);
  float top = crest(s.x, p, uSeed);
  float raw = top - s.y;                                   // depth below the ideal crest
  if (raw < -.34 || raw > ${WAVE_BODY.toFixed(3)} + .45) { outColor = vec4(0.); return; }

  // Coordinates follow the crest near the lip and level out further down.
  vec2 q = vec2(s.x + uSeed * 5., mix(raw, .9 * p * 2. - s.y + .5, smoothstep(.1, .8, raw)));
  vec2 e = vec2(.09, 0.);
  vec2 c = q * 2.3 + vec2(-t * .10, t * .05);
  vec2 swirl = vec2(noise(c + e.yx) - noise(c - e.yx), noise(c - e.xy) - noise(c + e.xy)) / .18;
  vec2 w = q + swirl * (.074 + .02 * abs(uVelocity));

  // The lip breaks into fingers at several scales.
  float fingers = spume(vec2(s.x * 7., s.y * 5. - t * .5) + swirl * .7 + uSeed);
  float torn = spume(vec2(s.x * 27., s.y * 24. - t * 1.1) + swirl);
  float d = raw + .125 * (fingers - .52) + .034 * (torn - .5);

  // Long strands of current sweep diagonally up the face into the crest.
  float lean = .42 + .5 * noise(q * 1.1 + 4.);
  vec2 face = vec2(w.x + w.y * lean, w.y - w.x * .13);
  // Finite differences stay smooth where dFdx would light 2x2 pixel blocks.
  const float h = .0022;
  vec3 form = relief(w, lean, t);
  vec2 slope = vec2(relief(w + vec2(h, 0.), lean, t).x - form.x,
                    form.x - relief(w + vec2(0., h), lean, t).x) / h;
  float swellA = noise(w * vec2(1.9, 3.6) + vec2(t * .06, 0.));
  float strandA = form.y;
  float strandB = form.z;
  vec4 broad = tile(face * vec2(3.2, 7.) + vec2(-t * .12, t * .16));

  vec3 N = normalize(vec3(-slope * .95, 1.));
  vec3 L = normalize(vec3(-.28, .78, .56));
  float lit = max(dot(N, L), 0.);
  vec3 H = normalize(L + vec3(0., 0., 1.));
  float glint = pow(max(dot(N, H), 0.), 70.);
  float fresnel = .02 + .98 * pow(1. - N.z, 3.);

  // Thin water at the lip is lit from behind; below it the light dies away.
  float behind = max(d, 0.);
  float lip = exp(-behind * 7.);
  float glow = exp(-behind * 2.5) * (.45 + .9 * swellA);
  vec3 water = mix(abyss, vec3(.010, .085, .115), .55 + .45 * swellA);
  water += vec3(.022, .235, .255) * glow * (.35 + .95 * lit);
  water += vec3(.030, .150, .160) * strandA * strandA * lit * (.35 + .65 * exp(-behind * 1.4));
  water += mix(mint, froth, .4) * fresnel * .20 * (.25 + .75 * exp(-behind * 2.));
  water += froth * glint * .42 * (.2 + .8 * exp(-behind * 1.7));
  // Bright refracted veins, split slightly by wavelength.
  vec3 veins = pow(vec3(strandB) * vec3(.985, 1., 1.015), vec3(15.)) * smoothstep(.35, .8, broad.z);
  water += veins * mint * .34 * exp(-behind * 1.1);

  // Foam: solid at the crest, then torn sheets, then loose lace in the tail.
  float grain = spume(face * vec2(15., 34.) + swirl * 1.1 + vec2(-t * .15, t * .35));
  float cover = 1.12 * exp(-behind * 15.) * (.50 + 1.0 * fingers);
  float sheet = noise(face * vec2(1.5, 5.2) + vec2(uSeed * 3., 11.));
  cover += .46 * smoothstep(.50, .86, sheet) * exp(-behind * 1.15);
  cover += .30 * lip;
  cover += .30 * smoothstep(.52, .80, noise(face * vec2(2.7, 8.) + 40.)) * exp(-behind * .8);
  float tail = top - ${WAVE_BODY.toFixed(3)} - s.y + .26 * (noise(vec2(s.x * 2.2 + 9., p * 3. + uSeed)) - .5) + .10 * (grain - .5);
  cover += .34 * exp(-abs(tail + .10) * 11.) * smoothstep(.3, .75, sheet + .25);
  float edge = .90 - .72 * clamp(cover, 0., 1.15);
  // Pulling the threshold along thin strings tears the sheet into filaments.
  vec2 pull = face * vec2(21., 44.) + swirl * 2.1 + 1.5 * (broad.xy - .5);
  float string = max(ridge(tile(pull).z), ridge(tile(turn * pull * 1.3).w) * .93);
  float body0 = grain + .20 * (string - .62);
  float mask = smoothstep(edge, edge + .15, body0);
  float lace = pow(string, 11.);
  mask = max(mask, lace * smoothstep(.08, .50, cover) * .8);
  mask = clamp(mask, 0., 1.);
  // Foam has relief of its own: bright ridges, blue-green hollows.
  float bumps = spume(face * vec2(44., 70.) + swirl + vec2(0., t * .5));
  vec3 foam = mix(vec3(.13, .43, .48), froth, smoothstep(.36, .68, bumps * .60 + grain * .26 + .10 * string + .12 * lit));
  foam *= .72 + .34 * exp(-behind * 6.);

  float body = smoothstep(-.004, .010, d);
  float fade = 1. - smoothstep(-.34, .16, tail);
  float dense = mix(.70, .985, exp(-max(behind - .16, 0.) * 2.2));
  float alpha = max(dense * fade, mask * (1. - smoothstep(.05, .26, tail)) * .92) * body;
  vec3 color = mix(water, foam, mask * .94);

  // The very rim catches light with a restrained prism.
  vec3 rim = exp(-abs(vec3(d - .0065, d - .0045, d - .0025)) * 330.);
  color += rim * vec3(.42, .60, .60) * body;

  // Mist and droplets above the lip, gathered where the crest is most broken.
  float energy = smoothstep(.40, .64, spume(vec2(s.x * 3.1 + 2., t * .35 + uSeed)));
  float drops = 0.;
  if (d < .06) {
    float speed = t * 1.1 + p * 9.;
    drops = spray(s + swirl * .012, 24., raw, .62 * energy, speed)
          + spray(s + swirl * .018 + .37, 47., raw, .85 * energy, speed * 1.25)
          + spray(s + swirl * .02 + .71, 88., raw, 1.0 * energy, speed * 1.6);
    drops = min(drops, 1.) * smoothstep(-.33, -.10, raw);
  }
  float mist = .20 * energy * exp(min(d, 0.) * 26.) * (1. - body) * (.4 + torn);
  vec3 airy = froth * clamp(drops * .9 + mist, 0., 1.);
  float airAlpha = clamp(drops * .9 + mist, 0., 1.);

  color = color * alpha * (1. - airAlpha) + airy;
  alpha = alpha * (1. - airAlpha) + airAlpha;
  outColor = vec4(color, alpha);
}`;

/** Concentric capillary waves clipped to a hovered, rounded preview image. */
export const hoverFragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec4 uRect;      // centre.xy, half-size.xy in drawing-buffer pixels
uniform vec2 uPointer;   // pointer inside the rect, 0..1, bottom-up
uniform float uRadius;
uniform float uStrength;
uniform float uTime;

void main() {
  vec2 p = gl_FragCoord.xy - uRect.xy;
  vec2 q = abs(p) - uRect.zw + uRadius;
  float box = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uRadius;
  if (box > 0.) { outColor = vec4(0.); return; }
  vec2 from = (p - (uPointer * 2. - 1.) * uRect.zw) / uRect.w;
  float r = length(from);
  float phase = r * 25. - uTime * 6.;
  float envelope = exp(-r * 1.9) * smoothstep(0., .1, r) * uStrength;
  vec2 slope = from / max(r, .001) * cos(phase) * envelope;
  vec3 N = normalize(vec3(-slope, 1.));
  float lit = dot(N.xy, normalize(vec2(-.5, .8)));
  vec3 split = vec3(cos(phase - .3), cos(phase), cos(phase + .3));
  vec3 light = max(lit, 0.) * (.24 * vec3(.5, 1., .83) + .09 * max(split, 0.));
  float shade = max(-lit, 0.) * .30;
  float edge = smoothstep(0., -2., box);
  outColor = vec4(light, shade + .10 * max(lit, 0.)) * edge;
}`;
