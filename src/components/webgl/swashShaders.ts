import { TAIL, TRACK, crestGlsl } from "./waveShape";

export const overlayVertex = /* glsl */ `#version 300 es
in vec2 position;
out vec2 vUv;
void main() {
  vUv = position * .5 + .5;
  gl_Position = vec4(position, 0., 1.);
}`;

/** Noise for foam and water, for a fragment shader with a random tile in uNoise. */
export const waterNoise = /* glsl */ `
vec2 hash2(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
// Not fract(p): rounded on its own, it can disagree with floor(p) about the cell.
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash2(i).x, hash2(i + vec2(1, 0)).x, f.x),
             mix(hash2(i + vec2(0, 1)).x, hash2(i + 1.).x, f.x), f.y);
}
// Four independent noises from one fetch of a small random tile.
vec4 tile(vec2 p) {
  vec2 i = floor(p), f = p - i;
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
// Distance to the wall between two cells. Drying foam drains into such a net.
float web(vec2 p) {
  vec2 i = floor(p), f = p - i;
  float a = 9., b = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    vec2 r = g + .06 + .88 * textureLod(uNoise, (i + g + .5) / 256., 0.).xy - f;
    float e = dot(r, r);
    if (e < a) { b = a; a = e; } else b = min(b, e);
  }
  return sqrt(b) - sqrt(a);
}
float ridge(float n) { n = 2. * n - 1.; return 1. - sqrt(n * n + .004); }
`;

/**
 * A set of waves coming ashore. Output is premultiplied: colour is light from
 * the water, alpha is how much of the page it hides.
 *
 * A thin sheet runs up ahead over the old page. Behind it stands the big wave,
 * broken behind the surfer and clear ahead of him, and then two smaller ones,
 * each with its own outline, pace and foam. The water is densest in the big
 * wave, where the two sections swap, and thins out towards the tail so the new
 * section surfaces through moving water.
 */
export const swashFragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec3 uCrests;  // how high the three waves reach, the big one first
uniform float uFoot;   // where the big one rises from
uniform vec2 uPeak;    // where along it the peak is, and how high
uniform float uPeel;   // where it is breaking
uniform float uU;      // how much of the passage has played
uniform float uSeed;
uniform float uFromTop;
uniform float uFlip;
uniform float uTime;
uniform float uAspect;
uniform vec3 uTrack[${TRACK}]; // where the board has been: x, height, strength
uniform vec4 uBoard;   // and is: x, height, slope, how hard it cuts in
uniform sampler2D uNoise;

const vec3 abyss = vec3(4., 7., 13.) / 255.;
const vec3 mint  = vec3(127., 255., 212.) / 255.;
const vec3 froth = vec3(224., 247., 250.) / 255.;
${crestGlsl}

float pick(vec3 v, int i) { return i == 0 ? v.x : i == 1 ? v.y : v.z; }
${waterNoise}
// Trochoidal wind waves running with the swash. Longer ones travel faster, so
// the surface keeps rearranging itself even while the page is still.
float sea(vec2 w, float t) {
  float h = 0., k = 5.5, size = .030, a = .3;
  for (int i = 0; i < 5; i++) {
    vec2 dir = vec2(sin(a), cos(a));
    h += size * exp(sin(dot(dir, w) * k + sqrt(1.7 * k) * t + a * 9.) - 1.);
    w.x += h * .35;
    k *= 1.63; size *= .55; a = -a * 1.22;
  }
  return h;
}

// Swell, then two sizes of current strand. x: height, y and z: the strands.
vec3 relief(vec2 w, float lean, float t) {
  vec2 face = vec2(w.x + w.y * lean, w.y - w.x * .13);
  float swell = noise(w * vec2(1.9, 3.6) + vec2(t * .16, t * .22));
  float a = ridge(noise(face * vec2(3.4, 8.) + vec2(-t * .22, t * .40) + 2.2 * swell));
  float b = ridge(noise(face * vec2(9., 23.) + vec2(-t * .34, t * .72) + 1.6 * a));
  return vec3(sea(w, t) + .080 * swell + .021 * a + .0062 * b, a, b);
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
  float t = uTime;
  bool rising = uFromTop < .5;
  vec2 s = vec2((vUv.x - .5) * uAspect * uFlip, vUv.y);
  vec3 crest = crestLines(s.x);
  // The edge that runs over the old page: the lip going up, the foot coming down.
  float raw = rising ? crest.x - s.y : s.y - uFoot - .035 * sin(s.x * 2.1 + uU * 5. + uSeed) - .02 * sin(s.x * 4.7 - uU * 6.);
  float end = rising ? crest.z - s.y : s.y - crest.z;     // how far past the last crest
  if (raw < -.50 || end > ${(TAIL + 0.36).toFixed(2)}) { outColor = vec4(0.); return; }

  // Edges break into fingers at several scales.
  float drift = noise(s * 2.3 + vec2(-t * .20, t * .14));
  float fingers = spume(vec2(s.x * 7. + drift, s.y * 5. - t * .5) + uSeed);
  float torn = spume(vec2(s.x * 27., s.y * 24. - t * 1.1) + drift * 2.);
  float ragged = .125 * (fingers - .52) + .034 * (torn - .5);
  // Behind the surfer the big wave has come down, ahead of him it stands.
  float broken = 1. - smoothstep(-.20, .34, s.x - uPeel + .5 * ragged);
  vec3 lips = crest - s.y + ragged * vec3(mix(.42, 1.15, broken), .82, .60);
  float d = rising ? lips.x : raw + ragged;

  // Which wave this is, how far below its lip, and how far to the lip of the
  // next one in front of it. 3 is the water behind the last of them.
  int wave = d <= 0. ? -1 : rising ? (lips.z > 0. ? 2 : lips.y > 0. ? 1 : 0)
    : (lips.x > 0. ? 0 : lips.y > 0. ? 1 : lips.z > 0. ? 2 : 3);
  float behind = wave < 0 ? 0. : wave == 3 ? .26 - lips.z : pick(lips, wave);
  float next = rising ? (wave == 0 ? -lips.y : wave == 1 ? -lips.z : 9.)
    : (wave == 1 ? -lips.x : wave == 2 ? -lips.y : wave == 3 ? -lips.z : 9.);
  float rank = float(max(wave, 0));
  float power = 1. - .15 * rank;
  // Everything on the big wave is as much bigger as it is.
  float size = wave == 0 ? 1.8 : wave == 1 ? 1.1 : wave == 2 ? .72 : 1.;
  float b = behind / size;

  // A wave moves through water, it does not carry it. Each patch is swept along
  // only while a lip passes, then stays put as the crest runs on without it.
  float carried = d > 0. ? .20 * size * (1. - exp(-b * 5.)) : .88 * raw;
  vec2 q = vec2(s.x + uSeed * 5. + rank * 3.7, carried - s.y);
  vec2 e = vec2(.09, 0.);
  vec2 c = q * 2.3 + vec2(-t * .20, t * .14);
  vec2 swirl = vec2(noise(c + e.yx) - noise(c - e.yx), noise(c - e.xy) - noise(c + e.xy)) / .18;

  vec3 color = vec3(0.);
  float alpha = 0.;

  if (d < .012) {
    // The sheet running ahead: thin enough to read the page through, wrinkled
    // by light, with a bright bead of foam where it stops.
    float reach = (.13 + .085 * sin(s.x * 1.9 + uU * 9. + uSeed * 2.) + .045 * sin(s.x * 4.3 - uU * 6. + 1.)
      + .018 * sin(t * .8 + s.x * 2.6)) * 1.35 * smoothstep(.0, .13, uU);
    float film = raw + reach + .085 * (fingers - .5) + .012 * (torn - .5);
    if (film > 0.) {
      vec2 on = vec2(s.x + uSeed * 3., .55 * film + (rising ? -s.y : s.y));
      vec2 bend = swirl * 1.6 + 1.6 * (tile(on * vec2(6., 9.)).xy - .5);
      float net = web(on * vec2(15., 25.) + bend + vec2(-t * .10, t * .22));
      float mesh = web(on * vec2(37., 58.) + bend * 1.7);
      float light = ridge(noise(on * vec2(9., 15.) + bend + vec2(t * .20, t * .31)));
      float light2 = ridge(noise(on * vec2(13., 20.) - bend * .7 - vec2(t * .16, t * .12)));
      float shade = exp(min(d, 0.) * 15.);
      // Foam is thick at the front and left behind in patches.
      float patchy = smoothstep(.44, .66, spume(on * vec2(4.2, 7.) + swirl * .8 + uSeed * 7.));
      float cover = .80 * exp(-film * 22.) * (.35 + fingers) + .55 * patchy * exp(-film * 4.5) + .35 * shade * patchy;
      float rough = .30 * (torn - .5);
      float strands = max(1. - smoothstep(.0, .025 + .60 * cover * cover, net + rough),
                          .8 - .8 * smoothstep(.0, .02 + .75 * cover * cover, mesh + rough)) * smoothstep(.10, .42, cover);
      float edge = exp(-film * 95.) * smoothstep(.22, .60, torn + .25 * fingers);
      float froths = clamp(edge + strands * (.36 + .6 * torn), 0., 1.);
      color = mix(vec3(.012, .115, .145), vec3(.004, .045, .066), shade);
      color += vec3(.10, .34, .35) * pow(min(light, light2 + .12), 9.) * (1. - .6 * shade);
      color += vec3(.10, .22, .24) * exp(-film * 40.);
      color = mix(color, mix(vec3(.26, .55, .60), froth, .25 + .75 * torn), froths);
      alpha = max(mix(.36, .84, shade), froths * .95) * smoothstep(0., .005, film);
    }
  }

  float body = smoothstep(-.004, .010, d);
  if (body > 0.) {
    bool big = wave == 0;
    float tall = max(crest.x - uFoot, .1);
    float h = big ? clamp((s.y - uFoot) / tall, 0., 1.) : .5;
    // The strands run up its hollow face and bend over with the lip.
    vec2 w = q + swirl * .080;
    if (big) w = vec2(w.x - .34 * h * h, w.y) * .72;
    // Long strands of current sweep diagonally up the face into the crest.
    float lean = .42 + .5 * noise(q * 1.1 + 4.);
    vec2 face = vec2(w.x + w.y * lean, w.y - w.x * .13);
    // Finite differences stay smooth where dFdx would light 2x2 pixel blocks.
    const float g = .0022;
    vec3 form = relief(w, lean, t);
    vec2 slope = vec2(relief(w + vec2(g, 0.), lean, t).x - form.x,
                      form.x - relief(w + vec2(0., g), lean, t).x) / g;
    // Wind chop too small for the relief.
    vec4 chop = tile(w * vec2(30., 52.) + vec2(-t * .5, t * 1.3)) + tile(w * vec2(61., 97.) + vec2(t * .8, t * 1.9)) * .6;
    slope += (chop.xy - .8) * .42;
    // Every wave stands up steeply at its lip and slopes away behind it.
    slope.y -= power * (1.5 * exp(-b * 34.) - .34 * exp(-b * 9.));
    // The next one lifts the water just before it arrives.
    slope.y += .30 * exp(-next * 16.);
    float swellA = noise(w * vec2(1.9, 3.6) + vec2(t * .16, t * .22));
    float strandA = form.y;
    float strandB = form.z;
    vec4 broad = tile(face * vec2(3.2, 7.) + vec2(-t * .22, t * .40));

    vec3 N = normalize(vec3(-slope * .95, 1.));
    vec3 L = normalize(vec3(-.28, .78, .56));
    float lit = max(dot(N, L), 0.);
    vec3 H = normalize(L + vec3(0., 0., 1.));
    float glint = pow(max(dot(N, H), 0.), 70.);
    float fresnel = .02 + .98 * pow(1. - N.z, 3.);

    // Thin water at the lip is lit from behind; below it the light dies away.
    float lip = exp(-b * 9.);
    float glow = exp(-b * 3.4) * (.45 + .9 * swellA);
    vec3 water = mix(abyss, vec3(.012, .100, .140), .50 + .50 * swellA);
    water += vec3(.026, .240, .275) * glow * (.35 + .95 * lit) * (.55 + .45 * power);
    water += vec3(.034, .160, .180) * strandA * strandA * lit * (.35 + .65 * exp(-b * 1.8));
    water += mix(mint, froth, .55) * fresnel * .24 * (.30 + .70 * exp(-b * 2.));
    water += froth * glint * .46 * (.25 + .75 * exp(-b * 1.7));
    // Bright refracted veins, split slightly by wavelength.
    vec3 veins = pow(vec3(strandB) * vec3(.985, 1., 1.015), vec3(15.)) * smoothstep(.35, .8, broad.z);
    water += veins * mint * .34 * exp(-b * 1.4);
    if (big) {
      // The day shines through the top of the wall, and the sky lies on the
      // slope at its foot. In between it is hollow and dark.
      float thin = exp(-pow((b - .10) / .10, 2.)) * (1. - broken);
      water += vec3(.030, .300, .310) * thin * (.25 + .9 * strandA) * (.4 + .8 * swellA);
      water += vec3(.012, .060, .075) * smoothstep(.34, .0, h) * (.4 + strandA);
      water *= 1. - .45 * exp(-pow((h - .52) / .20, 2.)) * smoothstep(.75, .0, s.x - uPeel);
    }
    // Its shadow falls ahead of a wave, so each one stands clear of the last.
    float shadow = 1. - .50 * exp(-next * 21.) - .16 * exp(-next * 6.);
    water *= shadow;

    // Foam: solid where the crest breaks, then torn sheets, then loose lace.
    // The smaller ones break in places and stay glassy between them.
    float breaking = big ? .30 + .70 * broken
      : smoothstep(.36, .60, noise(vec2(s.x * 1.7 + rank * 9.1, uU * 2.6 + t * .05 + rank * 3.)));
    float grain = spume(face * vec2(15., 34.) + swirl * 1.1 + vec2(-t * .15, t * .35));
    // White water falls, so its streaks run down the wall and its heaps roll.
    float fallen = big ? broken * smoothstep(.02, .14, b) : 0.;
    float heaps = 0.;
    if (fallen > 0.) {
      vec2 tumble = vec2(s.x * 4.2 + uSeed * 7., s.y * 3.4 + t * .55) + swirl * .9;
      heaps = spume(tumble);
      grain = mix(grain, spume(tumble * vec2(5.2, 3.1) + 2.4 * heaps + vec2(0., t * .5)), fallen * .8);
    }
    float cover = 1.12 * exp(-b * mix(24., 15., power * breaking)) * (.50 + 1.0 * fingers) * mix(.30, 1., breaking) * (.35 + .65 * power);
    float sheet = noise(face * vec2(1.5, 5.2) + vec2(uSeed * 3., 11.));
    cover += .50 * smoothstep(.44, .84, sheet) * exp(-b * 2.1) * mix(.45, 1., breaking);
    cover += .26 * lip * breaking;
    cover += .30 * smoothstep(.50, .80, noise(face * vec2(2.7, 8.) + 40.)) * exp(-raw * .8);
    // Where the big one has come down, white water tumbles all the way to its foot.
    if (big) cover += broken * (.30 + 1.05 * smoothstep(.30, .70, fingers + .35 * (sheet - .5))) * exp(-b * 1.5) * .85;
    float tail = end - ${TAIL.toFixed(2)} + .26 * (noise(vec2(s.x * 2.2 + 9., uU * 3. + uSeed)) - .5) + .10 * (grain - .5);
    cover += .34 * exp(-abs(tail + .10) * 11.) * smoothstep(.3, .75, sheet + .25);
    // Coming down, the set pushes a white front over the page.
    if (!rising && big) cover += 1.25 * exp(-max(d, 0.) * 13.) * (.40 + 1.1 * fingers);
    // What is left on the water gathers against the foot of the next wave.
    cover += .24 * exp(-next * 24.) * smoothstep(.35, .7, sheet + .2);

    // The board's track: a white line that spreads, tears and is drawn up.
    float cut = 0.;
    if (big) {
      vec2 on = vec2(s.x, s.y - uFoot) + .010 * swirl;
      for (int i = 0; i < ${TRACK - 1}; i++) {
        vec2 from = uTrack[i].xy, to = uTrack[i + 1].xy - from, at = on - from;
        float k = clamp(dot(at, to) / max(dot(to, to), 1e-5), 0., 1.);
        float strength = mix(uTrack[i].z, uTrack[i + 1].z, k);
        float wide = .006 + .040 * (1. - strength);
        cut = max(cut, strength * exp(-pow(length(at - to * k) / wide, 2.)));
      }
      cut *= .30 + 1.1 * smoothstep(.35, .65, torn);
      // Around the board itself the water is pushed up white, and dark below it.
      vec2 along = vec2(cos(uBoard.z), sin(uBoard.z)), rel = on - uBoard.xy;
      float side = dot(rel, vec2(-along.y, along.x));
      vec2 off = vec2(max(abs(dot(rel, along)) - .085, 0.), side);
      water *= 1. - .55 * exp(-dot(off + vec2(0., .030), off + vec2(0., .030)) / .0011) * min(uBoard.w * 1.6, 1.);
      cut = max(cut, uBoard.w * exp(-dot(off + vec2(0., .010), off + vec2(0., .010)) / .00042));
      cover += 1.05 * cut * (.45 + fingers);
    }
    cover = clamp(cover, 0., 1.15);

    float edge = .90 - .72 * cover;
    float mask = smoothstep(edge, edge + .15, grain + .04);
    // The net: walls thicken into a sheet with holes as the foam gets denser.
    vec2 pull = face * vec2(9., 15.) + swirl * 1.5 + .9 * (broad.xy - .5);
    float large = web(pull);
    float small = web(turn * pull * 1.9 + 5.);
    float wall = 1. - smoothstep(.01, .05 + .72 * cover * cover + .10 * cover, large + .26 * (grain - .5));
    float fine = 1. - smoothstep(.01, .05 + .80 * cover * cover, small + .22 * (grain - .5));
    float lace = max(wall, fine * .75) * smoothstep(.06, .34, cover);
    mask = clamp(max(mask, lace), 0., 1.);
    // Foam has relief of its own: bright ridges, blue-green hollows.
    float bumps = spume(face * vec2(44., 70.) + swirl + vec2(0., t * .5));
    vec3 foam = mix(vec3(.13, .43, .48), froth, smoothstep(.36, .68, bumps * .58 + grain * .26 + .12 * wall + .14 * lit + .16 * cut));
    // Away from the lip it is lit by the water around it.
    float bright = max(exp(-b * 6.), max(cut, big ? .55 * broken * exp(-b * 1.6) : 0.));
    if (!rising && big) bright = max(bright, exp(-max(d, 0.) * 9.));
    foam *= mix(vec3(.50, .70, .76), vec3(1.05), bright) * mix(vec3(.18, .38, .44), vec3(1.), shadow);
    foam *= mix(vec3(1.), mix(vec3(.30, .60, .68), vec3(1.10, 1.07, 1.05), smoothstep(.36, .56, heaps)), fallen);

    float fade = 1. - smoothstep(-.34, .16, tail);
    float deep = rising ? raw : -lips.x;
    float dense = mix(.74, .99, exp(-max(deep - (rising ? .55 : .02), 0.) * 2.5));
    // A lip is seen edge on, through more water than the slope behind it.
    dense = max(dense, .93 * exp(-b * 8.) * power);
    float cloak = max(dense * fade, mask * (1. - smoothstep(.05, .26, tail)) * .92) * body;
    vec3 surface = mix(water, foam, mask * .94);

    // The very rim catches light with a restrained prism.
    float rimAt = wave == 0 && rising ? d : behind;
    vec3 rim = exp(-abs(vec3(rimAt - .0065, rimAt - .0045, rimAt - .0025)) * 330.);
    surface += rim * vec3(.42, .60, .60) * body * power * (1. - .5 * breaking * step(.5, rank)) * step(rank, 2.5);

    color = color * alpha * (1. - cloak) + surface * cloak;
    alpha = cloak + alpha * (1. - cloak);
    color /= max(alpha, .001);
  }

  // Mist and droplets above a lip, gathered where the crest is most broken.
  float over = d < .06 ? raw : -next;
  float energy = smoothstep(.40, .64, spume(vec2(s.x * 3.1 + 2. + rank * 5., t * .35 + uSeed)));
  if (rising && d < .06) energy = max(energy, .9 * exp(-pow((s.x - uPeel - .05) / .34, 2.)));
  float drops = 0.;
  if (d < .06 || next < .09) {
    if (d >= .06) energy *= .55;
    float speed = t * 1.1 + uU * 9.;
    drops = spray(s + swirl * .012, 24., over, .62 * energy, speed)
          + spray(s + swirl * .018 + .37, 47., over, .85 * energy, speed * 1.25)
          + spray(s + swirl * .02 + .71, 88., over, 1.0 * energy, speed * 1.6);
    drops = min(drops, 1.) * smoothstep(-.33, -.10, over);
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
