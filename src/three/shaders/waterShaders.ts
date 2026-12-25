import { LAMPS } from "@/components/webgl/darkness";
import { FINGERS, crownKinematics } from "../splash/crown";
import { BOTTOM, DEEP } from "../splash/sea";
import { SHORE_SPAN } from "../splash/shore";

/** Fullscreen quad for offscreen fluid passes */
export const quadVertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Ripples on the page, made by the swimmer. r is the height of the water, a wave
 * equation; g is how churned up it is, which only spreads and calms down. One
 * unit is the height of the window, and u_ positions are in texture space.
 */
export const fluidUpdateShader = /* glsl */ `
uniform sampler2D uPrevState;
uniform sampler2D uCurrentState;
uniform vec2 uResolution;
uniform float uAspect;
uniform vec4 uBody;       // where his chest is, and its velocity
uniform vec4 uLimbs[4];   // fins and hands: where, how hard they push, how wide
uniform vec4 uInjects[8]; // presses: where, radius, strength
uniform float uInjectCount;
varying vec2 vUv;

void main() {
  vec2 dx = vec2(1./uResolution.x,0.), dy = vec2(0.,1./uResolution.y);
  vec2 here = texture2D(uCurrentState,vUv).rg;
  vec2 l = texture2D(uCurrentState,vUv-dx).rg, r = texture2D(uCurrentState,vUv+dx).rg;
  vec2 d = texture2D(uCurrentState,vUv-dy).rg, u = texture2D(uCurrentState,vUv+dy).rg;
  float corners = texture2D(uCurrentState,vUv-dx-dy).r + texture2D(uCurrentState,vUv+dx-dy).r
                + texture2D(uCurrentState,vUv-dx+dy).r + texture2D(uCurrentState,vUv+dx+dy).r;
  float before = texture2D(uPrevState,vUv).r;
  float around = texture2D(uPrevState,vUv-dx).r + texture2D(uPrevState,vUv+dx).r
               + texture2D(uPrevState,vUv-dy).r + texture2D(uPrevState,vUv+dy).r;

  float edges = l.r+r.r+d.r+u.r;
  float speed = here.r-before;
  // Wrinkles too fine to draw die at once, long waves run on.
  float shear = (edges-4.*here.r) - (around-4.*before);
  float height = here.r + speed*.9935 + .055*shear + .5*(4.*edges+corners-20.*here.r)/6.;
  float churn = mix(here.g,(l.g+r.g+d.g+u.g)*.25,.16)*.9945;

  vec2 square = vec2(uAspect,1.);
  // A body on the move lifts the water ahead of it and leaves a hollow behind.
  // It outruns the waves, so they fan out from it in a V.
  vec2 q = (vUv-uBody.xy)*square;
  float g = exp(-dot(q,q)/(.017*.017));
  height += dot(q,uBody.zw)/.017*g*.034;
  churn += length(uBody.zw)*g*.012;
  for (int i=0; i<4; i++) {
    q = (vUv-uLimbs[i].xy)*square;
    g = exp(-dot(q,q)/(uLimbs[i].w*uLimbs[i].w));
    height += uLimbs[i].z*g;
    if (i < 2) churn += abs(uLimbs[i].z)*g*1.1;
  }
  for (int i=0; i<8; i++) {
    if (float(i) >= uInjectCount) break;
    q = (vUv-uInjects[i].xy)*square;
    float t = dot(q,q)/(uInjects[i].z*uInjects[i].z);
    height += uInjects[i].w*(1.-t)*exp(-t);
  }
  // The edges of the window are open water, not walls.
  vec2 rim = min(vUv,1.-vUv)*square;
  height *= mix(.93,1.,smoothstep(0.,.05,min(rim.x,rim.y)));
  gl_FragColor = vec4(clamp(height,-2.,2.),clamp(churn,0.,1.),0.,1.);
}
`;

/**
 * The world every splash material samples: one sky, one set of wind waves and
 * one disturbance from the impact. The surface, the crown, the droplets and the
 * view from below agree with each other because they all read this.
 */
export const waterWorld = /* glsl */ `
uniform sampler2D uWind;
uniform float uTime;
uniform float uGloom;
uniform vec4 uOrb;
uniform vec4 uTorch;
uniform vec3 uTorchWay;
uniform float uAge;
uniform vec2 uPixels;
uniform vec2 uLens;
uniform vec3 uHits[${FINGERS}];
#ifndef WAVES
#define WAVES 13
#endif

${crownKinematics}

// A low moon behind the splash: backlight is what makes thin water readable.
const vec3 MOON = vec3(-.108,.345,-.932);
const vec3 OVERHEAD = vec3(.196,.976,-.098);

float bell(float x) { return exp(-x*x); }

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f*f*(3.-2.*f);
  return textureLod(uWind, (i+f+.5)/128., 0.).r;
}

// Linear light, without the moon itself. m is how far d points from it.
vec3 dusk(vec3 d, float m, float blur) {
  float e = max(d.y, 0.);
  vec3 col = mix(vec3(.048,.122,.172), vec3(.013,.048,.086), smoothstep(0.,.34,e));
  col = mix(col, vec3(.006,.020,.040), smoothstep(.25,.9,e));
  float behind = .5 - .5*d.z/max(length(d.xz), .001);
  col *= .22 + .78*behind;
  vec2 c = d.xz/(e+.30);
  float cloud = valueNoise(c*1.7+3.)*.6 + valueNoise(c*4.1)*.4;
  col *= .50 + 1.05*cloud;
  return col + vec3(.34,.62,.80) * (.62*exp(-m*(34./(1.+blur*9.))) + .085*exp(-m*5.));
}

// How strongly water gives back the moon.
float glint = 1.;

// blur widens the lights to stand in for unresolved ripples.
vec3 dome(vec3 d, float blur) {
  float m = 1. - dot(d, MOON);
  float size = .0022 + blur*.085;
  return dusk(d, m, blur) +
    vec3(.86,.95,1.) * 11. * glint * (.0034/(.0012+size)) * (1.-smoothstep(.0013,.0013+size,m));
}

// Plus a soft overhead source. Calm water never mirrors it toward the camera,
// so it only lights slopes that face it: rings, crown and droplets.
vec3 overhead(vec3 d, float blur) {
  float o = 1. - dot(d, OVERHEAD);
  return vec3(.40,.68,.82) * 1.5 * (1.-smoothstep(.008,.050+blur*.25,o));
}
vec3 sky(vec3 d, float blur) { return dome(d,blur) + overhead(d,blur); }

// The swell breaks on the rock every few seconds, at one end of it first. x is
// how long ago it did so here, y how hard, z how hard the next one will.
const float SET = 4.6;
float swellSize(float n) { return .34 + .66*fract(sin(n*12.9898+4.1)*43758.5453); }
vec3 breaker(vec2 p) {
  float turn = uTime/SET + .30*valueNoise(p*.23+3.) - dot(p,vec2(.03,.085));
  float n = floor(turn);
  return vec3((turn-n)*SET,swellSize(n),swellSize(n+1.));
}

// Height of a point on the lens above the waterline: a slow swell with chop on
// top. The crown and the bubbles use it too, so each stays on its own side.
float lensLine(vec2 screen, float rise) {
  float chop = valueNoise(vec2(screen.x*2.2+uTime*1.3,uTime*1.7))-.5;
  float fine = valueNoise(vec2(screen.x*7.+4.-uTime*2.1,uTime*2.6))-.5;
  return cameraPosition.y + .90*rise + .13*chop + .026*fine + .030*sin(screen.x*2.9+uTime*2.2);
}

// Trochoidal wind waves with an analytic slope. Each octave drags the next
// along its crests, and octaves finer than a pixel are faded, not aliased.
vec2 windSlope(vec2 p, float footprint) {
  float gust = .55 + .9*valueNoise(p*.31 + uTime*.10);
  float freq = 1.25;
  float weight = 1.;
  float speed = 1.55;
  vec2 g = vec2(0.);
  // Nowhere does the wind blow quite the same: without this the crests line up.
  p += .55*(vec2(valueNoise(p*.47+uTime*.03),valueNoise(p*.47+31.))-.5)
     + .16*(vec2(valueNoise(p*1.6+uTime*.05),valueNoise(p*1.6+13.))-.5);
  for (int i=0; i<WAVES; i++) {
    // Wind waves run together, out from under the moon, fanned about the wind.
    float angle = 3.45 + 2.9*(fract(float(i)*.618+.5)-.5);
    vec2 dir = vec2(sin(angle), cos(angle));
    float x = dot(dir,p)*freq + uTime*speed;
    float slope = exp(sin(x)-1.)*cos(x);
    float k = freq*footprint;
    g += dir * slope * freq * weight * exp(-k*k) * (i > 5 ? gust : 1.);
    p += dir * slope * weight * .105;
    weight *= .79;
    freq *= 1.285;
    // Deep water: speed along the phase grows with the root of the frequency.
    speed *= 1.134;
  }
  return g*.050;
}

// The open water he displaces rolls outward as one raised wave with a trough
// behind it, well ahead of the crown. A second, slower one follows when the
// cavity closes, and is still crossing the surface when it is seen from below.
float swell(float r, float age, float speed, float height) {
  if (age <= 0.) return 0.;
  float front = .20 + speed*age;
  float x = (r-front)/(.24+.055*speed*age);
  float h = height*smoothstep(0.,.10,age)*exp(-1.1*age)/(1.+.16*front);
  return h*(bell(x) - .60*bell(x+1.7) + .22*bell(x+3.1));
}

float craterRadius() { return baseRadius(uAge)*1.04; }

// The cavity opens with the crown, closes, and swells up as it rebounds.
float craterHeight(float r) {
  float open = smoothstep(0.,.22,uAge) * (1.-smoothstep(.46,.92,uAge));
  float x = r/craterRadius();
  float h = -.60*open*exp(-1.15*x*x*x*x) + .14*open*bell((x-1.20)*4.);
  float lift = smoothstep(.72,1.,uAge) * (1.-smoothstep(1.40,2.0,uAge));
  h += swell(r,uAge,8.5,.36) + swell(r,uAge-.80,2.3,.15);
  return h + .11*lift*exp(-r*r*10.) - .035*lift*bell((r-.48)*5.);
}

// A dispersive ring train: fine capillary ripples lead, longer waves follow.
float train(float behind, float finest, float stretch, float footprint) {
  if (behind <= 0.) return 0.;
  float lambda = finest + stretch*behind;
  float phase = TAU/stretch * log(lambda/finest);
  return cos(phase) * smoothstep(0.,.13,behind) * smoothstep(1.4,4.,lambda/footprint);
}

vec2 splashSlope(vec2 p, float footprint) {
  vec2 g = vec2(0.);
  if (uAge <= 0. || uAge > 5.) return g;
  float r = length(p);
  if (r > 10.) return g;
  vec2 dir = p/max(r,.001);
  // No real ring is a perfect circle: the wind chop it crosses bends it.
  float angle = atan(p.y,p.x);
  float bent = r*(1. + .007*sin(3.*angle+1.) + .006*sin(7.*angle-.6))
             + .085*(valueNoise(p*2.3+uTime*.2)-.5)*smoothstep(.4,1.4,r);
  if (uAge < 4. && r < 9.) {
    g += dir*(craterHeight(bent+.012)-craterHeight(bent-.012))/.024;
  }
  // The rings race out just ahead of the crown and off every edge of the frame.
  float behind = .40 + 6.4*(1.-exp(-1.45*uAge)) + .5*uAge - bent;
  float inner = smoothstep(craterRadius()*mix(1.,.2,smoothstep(.8,1.3,uAge)), craterRadius()*1.45, r);
  float strength = .62*inner*exp(-1.75*max(behind,0.) - .38*uAge)/(.72+.22*r);
  strength *= .35 + 1.3*valueNoise(vec2(angle*2.6+20.,uAge*.7+r*1.1));
  g += dir*strength*train(behind,.055,.25,footprint);
  // Everything the wave has passed is left stirred up, and calms slowly.
  float stir = (1.-smoothstep(-.7,.2,r-.2-8.5*uAge)) * exp(-1.15*uAge) * (1.-smoothstep(4.,9.,r));
  if (stir > .01) {
    vec2 q = p*2.6 - dir*uAge*2.2;
    vec2 churn = vec2(valueNoise(q),valueNoise(q+37.)) - .5;
    q = p*7.3 - dir*uAge*3.4 + churn*2.;
    churn += .7*(vec2(valueNoise(q+11.),valueNoise(q+59.)) - .5)*smoothstep(1.,4.,.14/footprint);
    g += churn*.62*stir;
  }
  // The rings of the second wave.
  float late = .30 + 2.5*(uAge-.80) - bent;
  g += dir*.34*exp(-1.3*max(late,0.)-.5*uAge)*train(late,.10,.22,footprint);
  if (r < 5.5) {
    for (int i=0; i<${FINGERS}; i++) {
      float age = uAge - uHits[i].z;
      if (age <= 0. || age > 1.9) continue;
      vec2 q = p - uHits[i].xy;
      float d = length(q);
      float gap = .02 + .92*age - d*(1.+.1*(valueNoise(q*5.+float(i))-.5));
      if (gap <= 0.) continue;
      g += q/max(d,.001) * .40*exp(-3.1*gap-1.5*age)*smoothstep(0.,.05,d)
         * train(gap,.040,.15,footprint);
    }
  }
  return g;
}

vec3 waterNormal(vec2 p, float footprint) {
  vec2 g = windSlope(p,footprint) + splashSlope(p,footprint);
  return normalize(vec3(-g.x,1.,-g.y));
}

// Dark, clear water: mostly a mirror, with a little teal scattered back
// through slopes that lean toward the light.
vec3 shadeWater(vec3 n, vec3 ray, float blur) {
  float facing = clamp(-dot(ray,n),0.,1.);
  float fresnel = .026 + .974*pow(1.-facing,4.6);
  vec3 bounce = reflect(ray,n);
  bounce.y = abs(bounce.y);
  vec3 body = vec3(.0022,.0150,.0330);
  float through = max(0., dot(normalize(vec3(ray.x,0.,ray.z)), n));
  body += vec3(.010,.105,.165) * through * (.35+.65*max(0.,dot(ray,normalize(vec3(MOON.x,-.35,MOON.z)))));
  // Looking steeply down, even calm water would mirror the overhead source.
  vec3 light = dome(bounce,blur) + overhead(bounce,blur)*(1.-smoothstep(.66,.80,-ray.y));
  return mix(body, light, fresnel);
}

// What a ray leaving the splash sees: sky, or the water plane under it.
vec3 worldLight(vec3 from, vec3 ray) {
  if (ray.y >= 0.) return sky(ray,.02);
  float travel = min(max(from.y,.02)/max(-ray.y,.04), 30.);
  vec2 p = from.xz + ray.xz*travel;
  vec2 g = windSlope(p, .012+.004*travel);
  return shadeWater(normalize(vec3(-g.x,1.,-g.y)), ray, .04);
}

const vec3 ABSORB = vec3(.44,.115,.080);

// The colour of open water in a direction: bright above, falling to blue-black.
vec3 openWater(float y) {
  vec3 col = mix(vec3(.0010,.0050,.0140), vec3(.0036,.028,.052), smoothstep(-.75,.30,y));
  return mix(col, vec3(.0085,.076,.118), smoothstep(.10,1.,y));
}

// What the depth leaves of the daylight.
float daylight(float y) { return mix(1.,.14+.86*exp(.135*min(0.,y+1.2)),uGloom); }

const vec3 ORB = vec3(.16,.86,.84);
const vec3 LAMP = vec3(1.,.93,.74);
// What the light on the bottom and the diver's torch throw on a thing.
vec3 lamplight(vec3 at, vec3 N) {
  vec3 to = uOrb.xyz-at;
  float d = dot(to,to);
  vec3 light = ORB*uOrb.w*3.4*max(.22+.78*dot(N,to)/sqrt(d),0.)/(.8+.42*d);
  to = uTorch.xyz-at;
  d = dot(to,to);
  float aim = smoothstep(.80,.97,-dot(to,uTorchWay)/sqrt(d));
  return light + LAMP*uTorch.w*5.*aim*max(.10+.90*dot(N,to)/sqrt(d),0.)/(1.+.55*d);
}

// Filmic shoulder, then display encoding.
vec3 develop(vec3 c) {
  c *= 1.55;
  c = clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
  return pow(c,vec3(.4545));
}
`;

/** Fragment only: which side of the lens waterline this pixel is on. */
export const lensClip = /* glsl */ `
float clipLine() {
  vec2 ndc = 2.*gl_FragCoord.xy/uPixels - 1.;
  vec3 ray = vec3(ndc*uLens,-1.)*mat3(viewMatrix);
  return lensLine(.5*ndc*vec2(uPixels.x/uPixels.y,1.),ray.y);
}
`;

export const waterVertexShader = /* glsl */ `
varying vec2 vUv;
varying vec3 vRay;
varying vec3 vRight;
varying vec3 vUp;
void main() {
  vUv = uv;
  // Unproject the film plane through the same camera used by the crown and spray.
  vRight = vec3(1.,0.,0.) * mat3(viewMatrix) / projectionMatrix[0][0];
  vUp = vec3(0.,1.,0.) * mat3(viewMatrix) / projectionMatrix[1][1];
  vRay = vec3(0.,0.,-1.) * mat3(viewMatrix) + position.x*vRight + position.y*vUp;
  gl_Position = vec4(position.xy, 0., 1.);
}
`;

export const waterFragmentShader = /* glsl */ `
${waterWorld}
uniform sampler2D uDisplacement;
uniform vec2 uResolution;
uniform vec2 uDrop;
uniform sampler2D uMirror;
uniform sampler2D uShore;
uniform vec2 uShoreAt;
uniform vec4 uPatch;
uniform bool uStaged;
uniform float uPixel;
uniform float uDive;
uniform float uScroll;
uniform float uSub;
uniform bool uLive;
uniform float uRipples;
uniform vec3 uFound;
uniform float uDark;           // how dark it is over the page
uniform vec4 uLamps[${LAMPS}];       // what is lit there: the middle of it, and half its size
uniform vec2 uGlow[${LAMPS}];        // how brightly, and over how far that dies away
uniform vec3 uHeadlamp;        // the diver's own: where it is, and whether there is one
uniform vec3 uBeam;            // which way it shines, and how strongly
varying vec2 vUv;
varying vec3 vRay;
varying vec3 vRight;
varying vec3 vUp;
#define LIVE_GLOW .30
#ifndef SHAFT_STEPS
#define SHAFT_STEPS 9
#endif

// Interleaved gradient noise: hides stepping in the light shafts and banding.
float grain() {
  return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
}

// Moonlit cloud banks, for looking at directly. Reflections make do with dome().
float billow(vec2 p) {
  float n = 0., w = .52;
  for (int i=0; i<5; i++) {
    // Folding the noise gives round heads and sharp creases.
    n += w*(i == 0 ? valueNoise(p) : 1.1*abs(2.*valueNoise(p)-1.));
    p = mat2(1.62,1.18,-1.18,1.62)*p + 5.3;
    w *= .5;
  }
  return n;
}
vec3 heavens(vec3 d) {
  float m = 1.-dot(d,MOON);
  vec3 col = dusk(d,m,0.);
  // The moon has a face: seas and highlands, a little darker toward the rim.
  vec2 face = (d.xy-MOON.xy)*24.;
  float seas = smoothstep(.40,.68,valueNoise(face*1.5+11.)*.65+valueNoise(face*3.9+5.)*.35);
  col += vec3(.93,.98,1.)*(1.55-.85*seas)*(1.-.35*smoothstep(.0003,.0010,m))*(1.-smoothstep(.00092,.00104,m));
  // Seen from the side, as heaps standing on the horizon.
  vec2 plane = vec2(d.x,d.y*1.35)/max(-d.z,.25);
  vec2 p = plane*3.1 + vec2(uTime*.007+1.3,.4);
  p += .07*vec2(valueNoise(p*4.3),valueNoise(p*4.3+7.));
  vec2 toMoon = normalize(vec2(MOON.x,MOON.y*1.35)/-MOON.z-plane+vec2(0.,.001));
  float body = billow(p);
  // Thinner on the way to the moon, so each heap has a lit side and a dark one.
  float beyond = billow(p + toMoon*.20);
  float level = .50 + .22*smoothstep(.02,.50,plane.y);
  float cover = smoothstep(level-.10,level+.07,body+.12*valueNoise(p*.45+4.));
  float lit = clamp(.40+3.4*(body-beyond),0.,1.);
  vec3 cloud = mix(vec3(.018,.044,.066),vec3(.160,.245,.300),lit)*(.60+1.6*exp(-m*7.));
  // Thin edges near the moon glow through.
  cloud += vec3(.62,.80,.88)*exp(-m*42.)*(1.-cover)*.8;
  return mix(col,cloud,cover*.92*smoothstep(.0,.06,d.y));
}

// What the pointer stirs up. It lies on the sea, not on the glass.
vec2 stirredSlope(vec2 p, float footprint) {
  vec2 q = vec2(p.x-uPatch.x,uPatch.y-p.y)/uPatch.zw;
  vec2 rim = min(q,1.-q);
  float seen = uRipples*smoothstep(0.,.05,min(rim.x,rim.y))*(1.-smoothstep(.05,.18,footprint));
  if (seen <= 0.) return vec2(0.);
  vec2 dx = vec2(1./uResolution.x,0.), dy = vec2(0.,1./uResolution.y);
  return 2.6*seen*vec2(
    textureLod(uDisplacement,q+dx,0.).r-textureLod(uDisplacement,q-dx,0.).r,
    textureLod(uDisplacement,q-dy,0.).r-textureLod(uDisplacement,q+dy,0.).r);
}

// Round the rock the swell stands up, breaks, and runs back out as foam.
vec2 shoal(vec2 p, float footprint, out float foam, out float off) {
  foam = 0.;
  off = 9.;
  vec2 q = (p-uShoreAt)/${SHORE_SPAN.toFixed(1)};
  if (min(q.x,q.y) <= .01 || max(q.x,q.y) >= .99) return vec2(0.);
  vec4 shore = textureLod(uShore,q,0.);
  off = shore.r;
  if (off > 3.4) return vec2(0.);
  vec3 b = breaker(p);
  // Its back is a long slope, its front, on the side of the rock, a steep one.
  float behind = off - 1.2*(SET-b.x);
  float width = behind > 0. ? .95 : .52;
  float x = behind/width;
  float high = b.z*.12*(1.-smoothstep(1.3,3.4,off))*smoothstep(0.,.75,off);
  vec2 g = -shore.gb*high*bell(x)*2.*x/width;
  float reach = b.y*(.20+1.35*(1.-exp(-1.5*b.x)));
  float cover = .92*b.y*exp(-.50*b.x)*(1.-smoothstep(.10*reach,reach,off))*smoothstep(0.,.10,b.x);
  // Between two waves there is always a little white left in the cracks.
  cover = max(cover,.40*(1.-smoothstep(0.,.20,off)));
  cover = max(cover,.75*b.z*bell((behind+.05)*8.)*(1.-smoothstep(.35,1.35,off)));
  if (cover <= .01) return g;
  vec2 w = p - shore.gb*reach*.6;
  float fine = 1.-smoothstep(.012,.04,footprint);
  // Bubbles gather into strings round darker holes: ridges of noise, not blobs.
  vec2 warp = vec2(valueNoise(w*2.3+uTime*.11),valueNoise(w*2.3+9.-uTime*.09))-.5;
  w += warp*.42;
  float lace = (1.-abs(2.*valueNoise(w*3.4+uTime*.10)-1.))*.40
             + (1.-abs(2.*valueNoise(w*7.9-uTime*.17)-1.))*.35
             + mix(.5,1.-abs(2.*valueNoise(w*19.+uTime*.3)-1.),fine)*.25;
  float edge = 1.06-1.0*cover;
  foam = smoothstep(edge,edge+.30,lace+.10);
  // Its heaps are bright, the hollows between them full of blue shade.
  foam *= .34+.66*smoothstep(.30,.78,lace);
  g += (vec2(valueNoise(w*8.1),valueNoise(w*8.1+17.))-.5)*2.2*cover;
  return g;
}

// soften widens the pixel where the lens itself squeezes the view.
vec3 surface(vec3 eye, vec3 ray, float soften) {
  if (ray.y > -.004) return heavens(normalize(vec3(ray.x,max(ray.y,.004),ray.z)));
  float travel = eye.y/-ray.y;
  vec2 p = eye.xz + ray.xz*travel;
  float depth = 0.;
  if (uAge > 0. && uAge < 1.7 && length(p) < 3.+8.5*uAge) {
    // The cavity is deep enough to hide its own far wall, so march it.
    float t = max(0.,(eye.y-.45)/-ray.y);
    float across = length(ray.xz);
    for (int i=0; i<26; i++) {
      vec3 q = eye + ray*t;
      float gap = q.y - craterHeight(length(q.xz));
      if (gap < .002) break;
      t += gap/(-ray.y + .95*across);
    }
    travel = t;
    p = eye.xz + ray.xz*travel;
    depth = max(0.,-craterHeight(length(p)));
  }
  float footprint = travel*uPixel*(1.+soften)/pow(max(-ray.y,.012),.72);
  vec2 slope = windSlope(p,footprint) + splashSlope(p,footprint) + stirredSlope(p,footprint);
  float foam = 0.;
  float off = 9.;
  if (uStaged) slope += shoal(p,footprint,foam,off);
  vec3 n = normalize(vec3(-slope.x,1.,-slope.y));
  // Close by, each wavelet would carry a moon of its own, hard as confetti.
  if (uStaged) glint = mix(.10,1.,smoothstep(5.,24.,travel));
  float blur = .040 + .17*smoothstep(3.,40.,travel);
  vec3 col = shadeWater(n,ray,blur);
  if (uStaged) {
    // The cliff and the diver, seen where each wavelet tips the reflection.
    vec2 slip = vec2(n.x,n.z*.55)*vec2(.16,.34)/(1.+.10*travel);
    vec4 seen = texture2D(uMirror,clamp(vUv+slip,.001,.999));
    float mirrored = .026 + .974*pow(1.-clamp(-dot(ray,n),0.,1.),4.6);
    col = mix(col, vec3(.0025,.0125,.0210)*(1.-seen.a) + seen.rgb*(mirrored*1.25+.035), seen.a*.94);
    col *= 1.-.45*(1.-smoothstep(0.,.5,off));
    // White water is full of air: it scatters whatever light there is.
    float bank = .40+.60*max(dot(n,normalize(vec3(.35,.70,.62))),0.);
    col = mix(col,vec3(.36,.50,.56)*bank,foam*.94);
  }
  // The falling drop hangs in its own reflection.
  if (uDrop.y > 0. && uDrop.x > 0.) {
    // Ripples this small only soften the image, so mirror it in a calmer slope.
    vec3 bounce = reflect(ray,normalize(vec3(n.x*.30,1.,n.z*.30)));
    vec3 o = vec3(p.x,-uDrop.x,p.y);
    float b = dot(o,bounce);
    float h = b*b - dot(o,o) + uDrop.y*uDrop.y;
    if (h > 0. && b < 0.) {
      vec3 N = normalize(o + bounce*(-b-sqrt(h)));
      float edge = pow(1.-abs(dot(N,bounce)),2.);
      float cover = smoothstep(0.,.35,h/(uDrop.y*uDrop.y));
      col = mix(col, vec3(.006,.024,.036) + vec3(.075,.150,.190)*edge, .75*cover);
    }
  }
  // Light struggles to reach the bottom of the cavity.
  col *= 1. - .62*smoothstep(0.,.42,depth);
  // Distance dissolves into exactly the sky that meets it at the horizon.
  vec3 haze = dome(normalize(vec3(ray.x,.004,ray.z)),0.);
  return mix(col,haze*vec3(.62,.80,.92),1.-exp(-max(travel-9.,0.)*.011));
}

// Light folded by the waves above into a drifting web.
float web(vec2 uv) {
  float t = uTime*.34 + 23.;
  uv += .16*vec2(valueNoise(uv*1.3+t*.13),valueNoise(uv*1.3+9.-t*.11));
  vec2 p = mod(uv*TAU,TAU) - 250.;
  vec2 i = p;
  float c = 1.;
  for (int n=0; n<4; n++) {
    float s = t*(1.-3.5/float(n+1));
    i = p + vec2(cos(s-i.x)+sin(s+i.y), sin(s-i.y)+cos(s+i.x));
    c += 1./length(vec2(p.x/(sin(i.x+s)*200.), p.y/(cos(i.y+s)*200.)));
  }
  c = 1.17 - pow(c*.25,1.4);
  return min(pow(abs(c),8.),1.6);
}

// A light in the water, added up along the whole line of sight.
vec3 halo(vec3 eye, vec3 ray) {
  vec3 to = uOrb.xyz-eye;
  float along = dot(to,ray);
  float wide = max(length(to-ray*along),.30);
  float far = length(to);
  // From further off the water scatters it into a wider and softer glow.
  wide = sqrt(wide*wide+.0035*far*far);
  return ORB*uOrb.w*.115*(1.5708+atan(along/wide))/wide*exp(-ABSORB*vec3(.55,.48,.40)*max(far-3.,0.));
}

// The beam of his torch: how much of it the line of sight runs through.
vec3 beam(vec3 eye, vec3 ray) {
  const float K = .955;
  vec3 from = eye-uTorch.xyz;
  float vw = dot(ray,uTorchWay), dw = dot(from,uTorchWay), vd = dot(ray,from);
  float a = vw*vw-K*K, b = vw*dw-K*K*vd, c = dw*dw-K*K*dot(from,from);
  float root = b*b-a*c;
  if (root <= 0.) return vec3(0.);
  root = sqrt(root);
  float reach = 6.5;
  float near = max(0.,-vd-reach), far = max(0.,-vd+reach);
  float r1 = (-b-root)/a, r2 = (-b+root)/a;
  if (a < 0.) {
    near = max(near,min(r1,r2));
    far = min(far,max(r1,r2));
  } else if (vw > 0.) near = max(near,max(r1,r2));
  else far = min(far,min(r1,r2));
  if (far <= near) return vec3(0.);
  float sum = 0.;
  float hop = (far-near)/6.;
  for (int i=0; i<6; i++) {
    vec3 q = from + ray*(near+hop*(float(i)+.5));
    float r = max(length(q),.05);
    float lean = dot(q,uTorchWay)/r;
    sum += smoothstep(K,.995,lean)*exp(-r*.42)/(.10+r*r*.55);
  }
  float far2 = length(from);
  return LAMP*vec3(.82,.96,1.)*uTorch.w*.25*sum*hop*exp(-ABSORB*.36*far2);
}

// The bottom: long ripples of sand, there only where some light falls on it.
vec3 seabed(vec3 eye, vec3 ray, out float away) {
  away = (eye.y-(${BOTTOM.toFixed(2)}))/-ray.y;
  vec2 p = eye.xz + ray.xz*away;
  // Low dunes, and across them the small sharp ridges a current leaves.
  vec2 tilt = (vec2(valueNoise(p*.9),valueNoise(p*.9+19.))-.5)*.62;
  float bend = 5.2*valueNoise(p*.62+3.)+1.7*valueNoise(p*1.9+7.);
  float size = 1.-smoothstep(.7,1.9,away*away*uPixel*19./max(eye.y-(${BOTTOM.toFixed(2)}),.2));
  float ridge = p.x*7.+p.y*17.5+bend*2.2;
  ridge += .75*sin(ridge);
  tilt += vec2(.37,.93)*cos(ridge)*.52*size*(.35+.65*valueNoise(p*.8+40.));
  // Grains: noise turned out of its own grid, or it would show.
  vec2 g = mat2(.8,.6,-.6,.8)*p;
  tilt += (vec2(valueNoise(g*13.),valueNoise(g*13.+23.))-.5)*.30*size;
  vec3 N = normalize(vec3(-tilt.x,1.,-tilt.y));
  vec3 sand = vec3(.30,.27,.20)*(.80+.25*valueNoise(g*4.1)+.25*valueNoise(g*31.)*size);
  vec3 at = vec3(p.x,${BOTTOM.toFixed(2)},p.y);
  return sand*(lamplight(at,N)*1.7 + vec3(.05,.11,.14)*daylight(eye.y)*N.y);
}

vec3 depths(vec3 eye, vec3 ray, float split, float found) {
  float down = max(-eye.y,.02);
  // Where the light has reached, the water is as clear as just below the surface.
  float day = mix(daylight(eye.y+ray.y*3.),1.,found);
  vec3 col = openWater(ray.y)*day;
  if (ray.y > .03 && !uLive) {
    // Looking up through the moving surface. Inside the critical angle the
    // whole sky is squeezed into a bright window; outside it, the surface is a
    // mirror of the deep.
    float travel = down/ray.y;
    vec2 p = eye.xz + ray.xz*travel;
    vec3 n = waterNormal(p, .010+2.6*travel*uPixel/ray.y);
    n = normalize(vec3(n.x*1.35,n.y,n.z*1.35));
    vec3 mirror = reflect(ray,-n);
    vec3 above = openWater(mirror.y)*1.15;
    vec3 out3 = refract(ray,-n,1.46);
    if (dot(out3,out3) > 0.) {
      float leave = clamp(dot(out3,n),0.,1.);
      float pass = 1.-pow(1.-leave,3.4);
      vec3 bright = dome(out3,.035)*vec3(1.9,2.7,3.0) + vec3(.008,.036,.062);
      // Each wavelet is a lens too: slopes toward the moon gather its light.
      float gather = max(0.,dot(n.xz,normalize(MOON.xz)));
      bright *= .70 + 5.*gather;
      above = mix(above,bright,pass);
    }
    // Settles into plain open water as the page takes over.
    vec3 clear = exp(-ABSORB*travel*.62) * (1.-found);
    col = mix(col,above,clear);
    col += vec3(.05,.20,.27)*clear.g*.09*pow(max(ray.y,0.),3.);
  }
  // Light shafts: march the ray and ask, at each step, how much the waves
  // overhead focused the sun onto that point.
  const vec3 LIGHT = vec3(-.10,.89,-.445);
  float shaft = 0.;
  float jump = 5.6/float(SHAFT_STEPS);
  float s = jump*grain();
  // Found, the page is lit from up close, however deep it lies.
  float lift = ${DEEP.toFixed(1)}*found;
  for (int i=0; i<SHAFT_STEPS; i++) {
    vec3 q = eye + ray*s;
    if (q.y+lift > -.02) break;
    vec2 c = q.xz - LIGHT.xz/LIGHT.y*q.y;
    c.y += uScroll*.25;
    float a = valueNoise(c*2.1 + vec2(uTime*.13,-uTime*.09));
    float b = valueNoise(c*4.7 - vec2(uTime*.17,uTime*.05) + 31.);
    float focus = smoothstep(.36,.86,a*.64+b*.36);
    shaft += focus*focus*exp((q.y+lift)*.26 - s*.17);
    s += jump;
  }
  shaft *= jump;
  float glow = .55 + 1.3*pow(max(dot(ray,LIGHT),0.),3.);
  col += vec3(.0085,.056,.084)*shaft*glow*smoothstep(-.95,.35,ray.y);
  // The web of light only appears once there is a page for it to fall on.
  vec3 lines = vec3(0.);
  float lit = found;
  if (lit > 0.) {
    vec2 uv = ray.xy*vec2(.80,.98) + vec2(0.,uScroll*.06);
    lines = vec3(web(uv));
    if (split > .0001) {
      lines.r = web(uv+split*2.);
      lines.b = web(uv-split*2.);
    }
    lines *= lit*(.35+.65*smoothstep(-.6,.5,ray.y));
  }
  col += vec3(.010,.050,.062)*lines;
  if (!uLive && uSub > 1.) {
    if (ray.y < -.02 && eye.y < -6.) {
      float away;
      vec3 sand = seabed(eye,ray,away);
      col = mix(col,sand,exp(-ABSORB*vec3(.7,.9,.9)*away)*(1.-found));
    }
    col += (halo(eye,ray) + beam(eye,ray))*(1.-found);
  }
  return col;
}

// Drops flung onto the lens by the splash, sliding and drying before the dive.
vec2 lensDrops(vec2 screen, out float body) {
  body = 0.;
  vec2 bend = vec2(0.);
  float age = uAge - .12;
  if (age < 0. || uSub > -.12) return bend;
  for (int i=0; i<9; i++) {
    float k = float(i);
    vec2 seed = fract(sin(vec2(k*12.99+1.,k*78.23+4.))*43758.5);
    float born = age - .16*fract(k*.618);
    if (born < 0.) continue;
    vec2 at = (seed-.5)*vec2(1.7,.96);
    at += sign(at)*.10;
    at.y -= .020*born*born*(.4+seed.x);
    // Only in front of the water: nothing ever bends the sky.
    vec2 off = 2.*(at-screen);
    if (vRay.y + off.x*vRight.y*length(vUp)/length(vRight) + off.y*vUp.y > -.05) continue;
    float size = (.010+.021*seed.y*seed.y)*smoothstep(0.,.05,born);
    vec2 q = (screen-at)/size;
    q.x *= 1.+.16*q.y;
    q += .18*sin(q.yx*2.+k);
    float d = dot(q,q);
    if (d < 1.) {
      float inside = 1.-smoothstep(.72,1.,d);
      bend = -q*(.35+.65*d)*.34*inside;
      body = inside;
    }
  }
  return bend;
}

vec2 stirred(vec2 texels) { return textureLod(uDisplacement,vUv+texels/uResolution,0.).rg; }

// The swimmer's waves, and the eddies where he has just been.
vec3 rippleNormal(out float churn, out float crest) {
  vec2 a = stirred(vec2(-1.,.5)), b = stirred(vec2(1.,-.5));
  vec2 c = stirred(vec2(-1.,-.5)), d = stirred(vec2(1.,.5));
  vec2 e = stirred(vec2(.5,-1.)), f = stirred(vec2(-.5,1.));
  vec2 g = stirred(vec2(-.5,-1.)), h = stirred(vec2(.5,1.));
  vec2 gradient = .5*vec2(a.r+c.r-b.r-d.r, e.r+g.r-f.r-h.r);
  // A crest is a lens: it gathers the light from above into a thin line.
  crest = (stirred(vec2(0.)).r - .125*(a.r+b.r+c.r+d.r+e.r+f.r+g.r+h.r))*uRipples;
  churn = .5*(a.g+b.g)*uRipples;
  gradient *= 4.6*uRipples;
  if (churn > .004) {
    vec2 q = (vUv-.5)*vec2(length(vRight)/length(vUp),1.);
    vec2 roll = vec2(valueNoise(q*15.+vec2(uTime*.9,3.)),valueNoise(q*15.+vec2(9.,-uTime*.8)))-.5;
    q += roll*.075;
    vec2 eddy = vec2(valueNoise(q*38.+vec2(0.,uTime*1.3)),valueNoise(q*38.+vec2(21.,uTime*1.1)))-.5;
    gradient += (eddy*.95+roll*.6)*churn;
  }
  return normalize(vec3(gradient,1.));
}

/** The dark over the page, with everything lit left out of it. */
vec4 darken(vec4 water, vec2 at) {
  // Some light still comes down from above, enough to read the menu by.
  float lit = .9*smoothstep(.25,.50,at.y+.06*(valueNoise(at*2.3+uTime*.09)-.5));
  for (int i=0; i<${LAMPS}; i++) {
    float off = length(max(abs(at-uLamps[i].xy)-uLamps[i].zw,0.));
    lit = max(lit, uGlow[i].x*(1.-smoothstep(.0,max(uGlow[i].y,.01),off)));
  }
  // The lamp on his forehead lights what is round him, and a cone ahead.
  vec2 to = at-uHeadlamp.xy;
  float far = length(to);
  float ahead = dot(to/max(far,1e-3),uBeam.xy);
  float cone = uBeam.z*smoothstep(.72,.97,ahead)*(1.-smoothstep(.10,.66,far));
  float halo = 1.-smoothstep(.09,.27,far);
  float lamp = uHeadlamp.z*max(halo,cone*.9);
  lit = max(lit,lamp);

  float shut = uDark*(1.-lit);
  vec4 dim = vec4(water.rgb*(1.-.85*shut)+vec3(.003,.012,.020)*shut, 1.-(1.-water.a)*(1.-shut));
  // In its light the water itself shines, and so does what drifts in it.
  float haze = uHeadlamp.z*(.50*cone*(1.-smoothstep(.0,.55,far))+.55*exp(-far*13.));
  vec2 q = at*34.+vec2(uTime*.16,-uTime*.11);
  vec2 cell = floor(q);
  vec2 spot = textureLod(uWind,(cell+.5)/128.,0.).rg;
  float rare = step(.72,textureLod(uWind,(cell+vec2(37.5,11.5))/128.,0.).r);
  float mote = rare*(1.-smoothstep(.02,.075,length(q-cell-.2-.6*spot)));
  dim.rgb += uDark*(vec3(.030,.105,.115)*haze+vec3(.34,.62,.60)*mote*lamp*(.4+.6*spot.x));
  return dim;
}

void main() {
  vec3 N = vec3(0.,0.,1.);
  float churn = 0., crest = 0.;
  if (uLive && uRipples > 0.) N = rippleNormal(churn,crest);
  // The page lies under water, so his waves bend all of it. In the dive they are
  // out on the sea instead, and nothing ever bends the sky.
  vec3 ray = vRay + 2.*.065*(N.x*vRight + N.y*vUp);
  float split = .004*(abs(N.x)+abs(N.y));
  vec2 screen = (vUv-.5)*vec2(length(vRight)/length(vUp),1.);
  vec3 col = vec3(0.);
  vec3 eye = cameraPosition;
  bool below = uLive;
  // The light he touches spreads over the window and brings the page with it.
  float from = length(screen-uFound.xy);
  if (!uLive) from += .05*(valueNoise(screen*4.+uTime*.7)-.5);
  float found = uLive ? 1. : 1.-smoothstep(uFound.z-.32,uFound.z,from);
  float wet = 0.;
  float line = 0.;
  float near = 0.;
  float skim = 0.;

  if (!uLive) {
    vec2 lens = lensDrops(screen,wet);
    ray += lens.x*vRight + lens.y*vUp;

    // The waterline climbs the lens as a real edge, with a meniscus where the
    // water clings to the glass.
    line = lensLine(screen,vRay.y);
    near = 1.-smoothstep(.35,.85,abs(cameraPosition.y));
    below = line <= 0.;
    if (below) {
      // Just under the line the surface is seen edge-on, a dark silver mirror.
      skim = near*exp(line*7.);
      eye.y = min(eye.y,-.12);
      float shake = exp(-max(uSub,0.)*3.2)*smoothstep(-.3,.1,uSub);
      vec2 churn = vec2(valueNoise(screen*5.+vec2(0.,-uTime*3.)),
                        valueNoise(screen*5.+vec2(17.,-uTime*3.4)))-.5;
      ray += (churn.x*vRight+churn.y*vUp)*.26*shake + vUp*skim*.45;
    }
  }
  // One call serves the dive and the live page. Every further copy of it would
  // add about a second to the first compile on Windows.
  vec3 deep = vec3(0.);
  if (below) deep = depths(eye,normalize(ray),split,found);

  if (uLive) {
    col = develop(deep)*LIVE_GLOW*(1.-uDive*.52);
  } else {
    if (!below) {
      float cling = near*exp(-line*24.);
      vec3 bent = ray - vUp*cling*.62;
      eye.y = max(eye.y,.10);
      col = surface(eye,normalize(bent),12.*wet+5.*cling);
      // Behind the meniscus the lens looks through a wedge of water.
      col = mix(col, col*vec3(.26,.50,.60)+vec3(.002,.013,.021), cling);
      float broken = valueNoise(vec2(screen.x*5.+uTime*2.,3.+uTime));
      col += vec3(.42,.70,.80)*.55*near*bell((line-.012)*170.)*broken*broken;
      col += vec3(.05,.13,.17)*near*bell((line-.050)*46.)*broken;
    } else {
      col = mix(deep, deep*.55+vec3(.004,.036,.050), skim*.7);
      // The dive drags air down with it. Countless bubbles too fine to resolve
      // scatter the light into a pale haze that lifts away as they rise.
      float air = smoothstep(-.24,.04,uSub)*(1.-smoothstep(.02,.78,uSub));
      if (air > 0.) {
        // Turning each octave keeps the noise grid from lining up into blocks.
        const mat2 TURN = mat2(1.62,1.28,-1.28,1.62);
        vec2 q = screen*vec2(3.4,2.5) + vec2(0.,-uTime*1.5);
        float froth = valueNoise(q)*.42;
        q = TURN*q + vec2(uTime*.3,0.) + .5*froth;
        froth += valueNoise(q)*.27;
        q = TURN*q;
        froth += valueNoise(q)*.18;
        q = TURN*q;
        froth += valueNoise(q)*.13;
        float reach = .35 + .65*smoothstep(-.75,.45,vRay.y);
        float veil = air*reach*smoothstep(.12,.82,froth);
        col = mix(col, vec3(.040,.128,.172)*(.55+.9*froth), veil*.62);
      }
    }
    // A lit rim is all that separates a drop on glass from the view behind it.
    col += vec3(.16,.30,.36)*wet*(1.-wet)*.30*smoothstep(-.3,.3,screen.y+.25);
    if (uFound.z > 0.) {
      float edge = from-uFound.z+.10;
      col += ORB*(.55*bell(edge*7.)+.20*bell(edge*2.6))*exp(-.55*uFound.z);
    }
    col = develop(col);
    col *= 1.-.36*smoothstep(.30,1.15,length(screen));
    // Finish on exactly what the live page will show, so the hand-over is unseen.
    float settle = found;
    if (settle > 0.) {
      vec2 q = vec2(vUv.x-.63,1.-vUv.y-.12)/vec2(.95,.72);
      vec3 page = mix(vec3(.0314,.0980,.1608),vec3(.0275,.0431,.0784),clamp((1.-vUv.y)/.9,0.,1.));
      page = mix(vec3(.0510,.1686,.2196),page,clamp(length(q)/.92,0.,1.));
      // By now the lens is still and clear, so this is the live page's water.
      vec3 live = develop(deep)*LIVE_GLOW;
      col = mix(col,page*.945+live,settle);
    }
    col += (grain()-.5)/170.;
  }

  // Lit from above: crests catch the light on one side and shade the other.
  float deviation = length(N.xy);
  float shade = 0.;
  if (deviation > .004) {
    float lean = dot(N.xy,vec2(-.42,.91));
    float bright = max(lean,0.);
    // However hard he kicks, the light only gets so strong.
    bright /= 1.+1.6*bright;
    shade = max(-lean,0.);
    shade /= 1.+1.2*shade;
    float line = max(crest*70.,0.);
    line /= 1.+line;
    col += vec3(.26,.62,.70)*.52*bright;
    col += vec3(.52,.90,.95)*.58*line*(.35+.65*smoothstep(-.10,.25,lean));
    col += vec3(.08,.30,.36)*(.10*min(deviation,1.)+.20*churn);
  }
  gl_FragColor = vec4(col*(uLive ? 1. : 1.-.35*shade), uLive ? .055+.10*deviation+.34*shade : 1.);
  if (uLive && uDark > 0.) gl_FragColor = darken(gl_FragColor,screen+.05*N.xy);
}
`;
