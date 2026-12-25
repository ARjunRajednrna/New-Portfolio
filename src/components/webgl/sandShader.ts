import { waterNoise } from "./swashShaders";

export const HEAPS = 8;
export const PUFFS = 10;

/**
 * Sand on the seabed, over the things that are buried there. Lengths are in
 * hundreds of CSS pixels from the top left corner, y down. Output is
 * premultiplied; where somebody has dug, the page shows through.
 */
export const sandFragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec2 uSize;
uniform float uTime;
uniform sampler2D uNoise;
uniform sampler2D uDug;        // how deep it has been dug, 0 to 1
uniform vec3 uLamp;            // the diver's lamp: where, and how bright
uniform vec4 uHeaps[${HEAPS}]; // what is still buried: the middle, and half the size
uniform float uLeft[${HEAPS}]; // how much of the heap over it is left
uniform vec4 uPuffs[${PUFFS}]; // sand stirred up: where, how long ago, how much
${waterNoise}

float dugAt(vec2 p) { return textureLod(uDug, p / uSize, 0.).r; }

/** How high the sand stands. */
float relief(vec2 p, float bends, float rows) {
  // The current has combed it into ripples, steeper on one side.
  float at = (p.y + .26 * p.x + bends) * 21.;
  float wave = .5 + .5 * sin(at + .55 * sin(at));
  float h = .034 * wave * rows + .16 * tile(p * .9).w + .030 * tile(p * 3.4).x;
  h += .0075 * tile(p * 34.).y + .0060 * tile(p * 71.).z;
  for (int i = 0; i < ${HEAPS}; i++) {
    if (uLeft[i] <= 0.) continue;
    vec2 d = max(abs(p - uHeaps[i].xy) - uHeaps[i].zw * .74, 0.);
    h += .34 * uLeft[i] * exp(-dot(d, d) * 2.6);
  }
  return h - .50 * smoothstep(0., .85, dugAt(p));
}

void main() {
  vec2 p = vec2(vUv.x, 1. - vUv.y) * uSize;
  vec4 broad = tile(p * .55);
  float bends = 1.15 * broad.x + .42 * tile(p * 1.35).y;
  float rows = smoothstep(.22, .62, tile(p * .5 + 9.3).z);

  // Pebbles and bits of shell, here and there.
  vec2 stony = p * 2.3, cell = floor(stony);
  vec4 pick = textureLod(uNoise, (cell + .5) / 256., 0.);
  vec2 off = stony - cell - .3 - .4 * pick.xy;
  float turnBy = pick.z * 6.28;
  off = mat2(cos(turnBy), sin(turnBy), -sin(turnBy), cos(turnBy)) * off * vec2(1., 1.5);
  float bulk = (.05 + .13 * pick.w * pick.w) * step(.80, pick.z);
  float stone = bulk > 0. ? 1. - smoothstep(bulk * .82, bulk, length(off) + .018 * (tile(p * 17.).x - .5)) : 0.;

  const float E = .011;
  float h = relief(p, bends, rows);
  vec2 slope = vec2(relief(p + vec2(E, 0.), bends, rows) - h, relief(p + vec2(0., E), bends, rows) - h) / E;
  slope += stone * off / max(bulk, .01) * 1.6;
  vec3 N = normalize(vec3(-slope, 1.));

  float dug = dugAt(p);
  float torn = .55 * tile(p * 7.).y + .30 * tile(p * 19.).x + .15 * tile(p * 47.).z;
  float cover = 1. - smoothstep(.40, .56, dug + .34 * (torn - .5));

  // Grains, and what they are made of.
  float grain = tile(p * 52.).x * .6 + tile(p * 97.).y * .4;
  vec3 sand = mix(vec3(.47, .40, .29), vec3(.76, .67, .50), .22 + .46 * broad.y + .34 * grain);
  sand *= 1. - .42 * smoothstep(.80, .90, tile(p * 39.).z) + .25 * smoothstep(.83, .95, tile(p * 44. + 3.).w);
  sand = mix(sand, mix(vec3(.33, .33, .31), vec3(.80, .74, .66), step(.5, pick.x)), stone);
  // Dug up, it is wet and dark.
  sand *= 1. - .34 * smoothstep(.04, .42, dug);

  // The last of the daylight from above, and the light of his lamp.
  vec2 to = uLamp.xy - p;
  float far = length(to);
  vec3 L = normalize(vec3(to, .95));
  float beam = uLamp.z / (1. + far * far * .42) * smoothstep(5.2, .6, far);
  float lamp = max(dot(N, L), 0.) * beam;
  float day = max(dot(N, normalize(vec3(-.32, -.62, .72))), 0.);
  float web1 = ridge(noise(p * .95 + .35 * vec2(broad.z, broad.w) + vec2(uTime * .10, uTime * .06)));
  float web2 = ridge(noise(p * 1.25 - vec2(uTime * .08, -uTime * .07) + 13.));
  float caustic = pow(web1 * web2, 5.);
  vec3 light = vec3(.115, .315, .400) * (.30 + 1.10 * day) + vec3(.12, .36, .38) * caustic * day
    + vec3(1.12, 1.06, .92) * lamp;
  vec3 color = sand * light;
  color += vec3(.95, .98, .92) * step(.962, tile(p * 61.).w) * lamp * .55;

  // The edge of the seabed: a long low dune, and behind it only water.
  float crest = .50 + .42 * (noise(vec2(p.x * .34, 4.)) - .5) + .16 * (noise(vec2(p.x * 1.25, 9.)) - .5);
  float below = p.y - crest;
  color = mix(color, vec3(.040, .145, .195), .75 * exp(-max(below, 0.) * 1.5) * (1. - .7 * min(beam, 1.)));
  cover *= smoothstep(-.012, .035, below + .05 * (grain - .5));

  // A pit has walls, and they throw a shadow on what lies in it.
  float walls = (1. - smoothstep(.50, 1., dug + .20 * (torn - .5))) * smoothstep(.30, .50, dug) * step(0., below);
  float alpha = max(cover, .66 * walls);
  color *= cover;

  // Stirred up, it hangs in the water for a while.
  float cloud = 0.;
  for (int i = 0; i < ${PUFFS}; i++) {
    vec4 puff = uPuffs[i];
    if (puff.w <= 0. || puff.z >= 1.) continue;
    vec2 d = (p - puff.xy) / (puff.w * (.34 + .95 * sqrt(puff.z)));
    cloud += (1. - puff.z) * (1. - puff.z) * exp(-dot(d, d) * 1.9);
  }
  if (cloud > .002) {
    vec2 q = p * 2.1 + vec2(uTime * .22, -uTime * .34);
    float smoke = .5 * noise(q) + .3 * noise(q * 2.2 + 3.) + .2 * noise(q * 4.7);
    float haze = 1. - exp(-cloud * 3.2 * smoothstep(.16, .78, smoke));
    vec3 stirred = vec3(.56, .50, .39) * (vec3(.10, .20, .23) + vec3(1.0, .96, .84) * beam * .55);
    color = color * (1. - haze) + stirred * haze;
    alpha = alpha + haze * (1. - alpha);
  }
  outColor = vec4(color, alpha);
}
`;
