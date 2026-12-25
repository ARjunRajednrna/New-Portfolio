import { waterNoise } from "./swashShaders";

/**
 * A whirlpool seen from above, then from inside. Output is premultiplied, like
 * the scroll waves: colour is light from the water, alpha is how much of the
 * page it hides.
 *
 * Everything on it is drawn in two coordinates: how far round, along the spiral
 * the water runs in, and how far down, over the flat water and on down the wall
 * of the eye. Its patterns lie on a cylinder in those, so that they meet
 * themselves all the way round.
 */
export const whirlFragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec2 uEye;
uniform float uReach;
uniform float uWind;
uniform float uSpin;
uniform float uDrift;
uniform float uFunnel;
uniform float uHeight;
uniform float uTilt;
uniform float uOpen;
uniform float uTime;
uniform float uAspect;
uniform vec4 uTrack;   // the diver: how far round and out he is, how fast he closes in, how fresh it is
uniform sampler2D uNoise;

const vec3 mint  = vec3(127., 255., 212.) / 255.;
const vec3 froth = vec3(224., 247., 250.) / 255.;
${waterNoise}

vec4 tile3(vec3 p) {
  float i = floor(p.z), f = p.z - i;
  f = f * f * (3. - 2. * f);
  return mix(tile(p.xy + vec2(37., 17.) * i), tile(p.xy + vec2(37., 17.) * (i + 1.)), f);
}
vec4 band(vec2 way, float cells, float along, float seed) {
  return tile3(vec3(vec2(cos(way.x), sin(way.x)) * cells + seed * 7.3, way.y * along + seed));
}
float bell(float x) { return exp(-x * x); }

void main() {
  vec2 p = vec2((vUv.x - .5) * uAspect, vUv.y - .5) - uEye;
  p.y /= uTilt;
  float s = max(length(p), 1e-4);
  float around = atan(p.y, p.x);
  // Where the line of sight meets the water, which goes down as uFunnel / r.
  float r = .5 * (s * uHeight + sqrt(s * s * uHeight * uHeight + 4. * s * uFunnel));
  float steep = uFunnel / (r * r);
  float below = uFunnel / r;
  float level = log(r);
  float inside = smoothstep(.45, -.25, uHeight);
  vec2 way = vec2(around + uWind * level - .16 * steep + uSpin, level - .21 * steep + uDrift);

  // Nothing in it runs quite true.
  vec4 stray = band(way, 2.1, 1.6, 3.);
  way += vec2(.55, .20) * (stray.xy - .5);
  vec4 stray2 = band(way, 6.5, 6., 5.);
  way += vec2(.17, .08) * (stray2.xy - .5);

  // Its arms: a few broad ones, each made of thinner strands.
  float arms = .60 * band(way, 1.05, .7, 1.).x + .40 * band(way, 3.1, 1.9, 2.).y;
  vec4 strands = band(way, 9., 9., 7.);
  vec4 fine = band(way, 23., 30., 9.);
  vec4 finest = band(way, 61., 88., 11.);
  // Far out its patterns are drawn large, so they take one more finer layer.
  vec4 tiny = band(way, 167., 236., 13.);
  float broad = smoothstep(.10, .42, r);
  // Near the eye, and down its wall, the finest are too small to be drawn.
  float close = mix(smoothstep(.035, .16, r), smoothstep(.10, .55, s), inside);
  float grain = .29 * strands.x + .29 * fine.y + .25 * mix(.5, finest.z, close) + .17 * mix(.5, mix(finest.x, tiny.x, broad), close);
  float threads = ridge(.60 * strands.z + .40 * fine.x);

  // While it grows, all of it is as much smaller as it is.
  float size = min(1., uReach / 1.25);
  float x = r / size;
  float front = uReach - r * (1. + .34 * (arms - .5) + .20 * (grain - .5));
  if (front < 0.) { outColor = vec4(0.); return; }

  // Water: dark open sea outside, drawn out long and glassy further in. Out
  // there it only just turns with the rest.
  float calm = smoothstep(.72, .42, x);
  float ca = cos(uSpin * .16), sa = sin(uSpin * .16);
  vec2 q = mat2(ca, sa, -sa, ca) * (p / s) * r;
  float swell = noise(q * 3.4 + stray.zw + vec2(uTime * .12, 0.));
  vec2 w = q * vec2(1., 1.7) + .05 * (stray2.zw - .5) + .10 * vec2(swell, -swell);
  vec4 chop = tile(w * 15. + vec2(uTime * .7, uTime * .4)) + tile(w * 33. - vec2(uTime * .7, uTime * 1.1)) * .55
    + tile(turn * w * 40. + vec2(uTime * 1.3, 0.)) * .30;
  float crests = pow(ridge(chop.z / 1.85), 5.) * (1. - calm);
  vec2 slope = (chop.xy - .92) * mix(.95, .16, calm);
  // The strands stand up from it. Seen a little further round, they are lower.
  vec4 beside = band(way + vec2(.045, 0.), 9., 9., 7.);
  float rise = (strands.z - beside.z) * 5.;
  vec2 out2 = p / s, on = vec2(-out2.y, out2.x);
  slope += on * rise * .55 * mix(.5, 1., calm);
  // And the whole goes down toward the eye.
  slope += out2 * min(steep * .55, 2.4) * (1. - inside);
  vec3 N = normalize(vec3(-slope, 1.));
  vec3 L = normalize(vec3(-.34, .70, .62));
  float lit = max(dot(N, L), 0.);
  float glint = pow(max(dot(N, normalize(L + vec3(0., 0., 1.))), 0.), 60.);
  float fresnel = .02 + .98 * pow(1. - N.z, 3.);

  vec3 water = mix(vec3(.010, .052, .082), vec3(.022, .128, .168), .45 * swell + .55 * smoothstep(.30, .70, arms) * calm);
  water += vec3(.014, .115, .140) * lit * mix(.55, .35 + .9 * strands.y, calm) * (.5 + .6 * swell);
  water += vec3(.03, .13, .16) * crests * (.35 + .9 * swell);
  water += mix(mint, froth, .6) * fresnel * .10 * (.4 + strands.x);
  water += froth * glint * .26;
  water += vec3(.05, .24, .25) * pow(threads, 14.) * calm;

  // Foam: two torn rings where the water breaks into it, a white coil round the
  // eye, clear water in between and only scraps outside.
  float outer = bell((x - .47) / .080) + .80 * bell((x - .325) / .036);
  float coil = bell((x - .165) / .046) + .85 * bell((x - .078) / .024);
  float white = smoothstep(.32, .66, .62 * arms + .38 * stray2.w);
  float dens = outer * (.40 + .50 * white) + coil * (.50 + .36 * white)
    + .20 * white * smoothstep(.62, .40, x) + .30 * smoothstep(.62, .80, stray2.z) * smoothstep(.45, .65, stray.w);
  // Where it is still spreading there is more of it.
  float fresh = .62 * exp(-front * 15.) + .16 * (1. - smoothstep(.2, .8, uReach));
  dens += fresh * (.4 + .9 * strands.w);
  // Down the wall it hangs in long threads.
  dens = mix(dens, .16 + .80 * white, max(inside, smoothstep(1.2, 3.5, steep)));

  // The white line he leaves behind him.
  float lag = mod(uTrack.x - around, 6.2831853);
  float off = s - uTrack.y * exp(uTrack.z * lag);
  float track = uTrack.w * exp(-lag * .85) * bell(off / (.007 + .012 * lag)) * smoothstep(0., .12, lag);
  dens += 1.1 * track * (.4 + grain);

  dens = clamp(dens, 0., 1.2);
  float edge = .80 - .33 * dens;
  float mask = smoothstep(edge, edge + mix(.15, .105, close), grain + .07 * (threads - .5));
  // The net it tears into, in between.
  float half_ = .55 * uWind * level + uSpin * .9;
  vec2 lace = vec2(cos(around + half_), sin(around + half_)) * r;
  float torn = 1.1 * (grain - .5) + .50 * (tiny.y - .5);
  vec2 bent = 2.4 * (stray2.xy - .5) + 1.5 * (strands.zw - .5);
  float scale = 1. / mix(size, 1., .6);
  float net = web(lace * 24. * scale + bent);
  float mesh = web(turn * lace * 43. * scale + bent + 5.);
  float strings = max(1. - smoothstep(.0, .02 + .26 * dens * dens, net + torn),
                      .8 - .8 * smoothstep(.0, .02 + .26 * dens * dens, mesh + torn));
  strings *= smoothstep(.20, .80, dens) * (1. - inside) * smoothstep(1.6, .6, steep) * smoothstep(.35, .65, fine.w + .5 * (strands.y - .5));
  mask = clamp(max(mask, strings * .85), 0., 1.);

  float bumps = .42 * fine.z + .34 * finest.x + .24 * mix(.5, tiny.z, broad);
  vec3 foam = mix(vec3(.10, .34, .41), froth * 1.06, smoothstep(.34, .60, bumps + .26 * (lit - .5) + .16 * (dens - .5)));
  vec3 color = mix(water, foam, mask * .96);

  // Down in the eye the light dies away. From inside, the far end is dark.
  float gloom = mix(exp(-max(below - .15, 0.) * 5.4), .10 + .90 * smoothstep(.0, .62, s), inside);
  color *= gloom;
  color *= 1. - .30 * smoothstep(.75, 1.5, x) * (1. - inside);

  // The page shows through where it first runs over it.
  float alpha = mix(.70, 1., smoothstep(0., .22, front)) * smoothstep(0., .012, front);
  alpha = max(alpha, mask * smoothstep(0., .012, front));

  // The way out: a hole with a foaming edge, and what lies beyond.
  if (uOpen > 0.) {
    float gap = s * (1. + .30 * (arms - .5) + .16 * (grain - .5)) - uOpen;
    float lip = exp(-max(gap, 0.) * 13.);
    color = mix(color, froth * (.55 + .5 * bumps), lip * smoothstep(.25, .60, grain + .5 * lip));
    color += vec3(.05, .30, .30) * exp(-max(gap, 0.) * 5.);
    alpha *= smoothstep(-.012, .018, gap);
  }
  outColor = vec4(color * alpha, alpha);
}
`;
