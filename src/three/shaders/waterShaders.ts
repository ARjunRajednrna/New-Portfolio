import { FINGERS, crownKinematics } from "../splash/crown";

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
    float ripple = pow(1.0 - smoothstep(0.0, uRadius, dist), 2.0);

    for (float i = 0.0; i < 8.0; i++) {
      float t = i / 8.0;
      vec2 trailPos = mix(uPrevMouse, uMouse, t);
      float d = distance(vUv, trailPos);
      float trailRipple = pow(1.0 - smoothstep(0.0, uRadius * 0.7, d), 2.0);
      ripple = max(ripple, trailRipple);
    }

    wave += ripple * uIntensity * min(uMouseVelocity * 28.0, 1.0);
  }

  for (int i = 0; i < 8; i++) {
    if (float(i) >= uInjectCount) break;
    vec4 inj = uInjects[i];
    float d = distance(vUv, inj.xy);
    float stamp = pow(1.0 - smoothstep(0.0, inj.z, d), 2.0);
    wave += stamp * inj.w;
  }

  gl_FragColor = vec4(wave, wave, wave, 1.0);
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
uniform float uAge;
uniform vec2 uPixels;
uniform vec2 uLens;
uniform vec3 uHits[${FINGERS + 1}];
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

// Linear light. blur widens the lights to stand in for unresolved ripples.
vec3 dome(vec3 d, float blur) {
  float e = max(d.y, 0.);
  vec3 col = mix(vec3(.048,.122,.172), vec3(.013,.048,.086), smoothstep(0.,.34,e));
  col = mix(col, vec3(.006,.020,.040), smoothstep(.25,.9,e));
  float behind = .5 - .5*d.z/max(length(d.xz), .001);
  col *= .22 + .78*behind;
  vec2 c = d.xz/(e+.30);
  float cloud = valueNoise(c*1.7+3.)*.6 + valueNoise(c*4.1)*.4;
  col *= .50 + 1.05*cloud;
  float m = 1. - dot(d, MOON);
  float size = .0022 + blur*.085;
  col += vec3(.86,.95,1.) * 11. * (.0034/(.0012+size)) * (1.-smoothstep(.0013,.0013+size,m));
  col += vec3(.34,.62,.80) * (.62*exp(-m*(34./(1.+blur*9.))) + .085*exp(-m*5.));
  return col;
}

// Plus a soft overhead source. Calm water never mirrors it toward the camera,
// so it only lights slopes that face it: rings, crown and droplets.
vec3 overhead(vec3 d, float blur) {
  float o = 1. - dot(d, OVERHEAD);
  return vec3(.40,.68,.82) * 1.5 * (1.-smoothstep(.008,.050+blur*.25,o));
}
vec3 sky(vec3 d, float blur) { return dome(d,blur) + overhead(d,blur); }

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
  float speed = 1.15;
  float angle = .4;
  vec2 g = vec2(0.);
  for (int i=0; i<WAVES; i++) {
    vec2 dir = vec2(sin(angle), cos(angle));
    float x = dot(dir,p)*freq + uTime*speed;
    float slope = exp(sin(x)-1.)*cos(x);
    float k = freq*footprint;
    g += dir * slope * freq * weight * exp(-k*k) * (i > 5 ? gust : 1.);
    p += dir * slope * weight * .105;
    weight *= .79;
    freq *= 1.285;
    speed *= 1.10;
    angle += 2.399;
  }
  return g*.033;
}

float craterRadius() { return baseRadius(uAge)*1.04; }

// The cavity opens with the crown, closes, and swells up into the jet.
float craterHeight(float r) {
  float open = smoothstep(0.,.30,uAge) * (1.-smoothstep(.46,.92,uAge));
  float x = r/craterRadius();
  float h = -.47*open*exp(-1.15*x*x*x*x) + .085*open*bell((x-1.20)*4.);
  float lift = smoothstep(.72,1.,uAge) * (1.-smoothstep(1.40,2.0,uAge));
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
  if (uAge < 2.1 && r < 2.6) {
    g += dir*(craterHeight(bent+.012)-craterHeight(bent-.012))/.024;
  }
  float behind = .24 + 1.72*uAge - bent;
  float inner = smoothstep(craterRadius()*mix(1.,.2,smoothstep(.8,1.3,uAge)), craterRadius()*1.45, r);
  float strength = .50*inner*exp(-1.75*max(behind,0.) - .38*uAge)/(.62+.38*r);
  strength *= .35 + 1.3*valueNoise(vec2(angle*2.6+20.,uAge*.7+r*1.1));
  g += dir*strength*train(behind,.055,.25,footprint);
  if (r < 4.2) {
    for (int i=0; i<${FINGERS + 1}; i++) {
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
  vec3 body = vec3(.0025,.0135,.0230);
  float through = max(0., dot(normalize(vec3(ray.x,0.,ray.z)), n));
  body += vec3(.010,.085,.105) * through * (.35+.65*max(0.,dot(ray,normalize(vec3(MOON.x,-.35,MOON.z)))));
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
uniform float uPixel;
uniform float uDive;
uniform float uScroll;
uniform float uSub;
uniform bool uLive;
uniform float uRipples;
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

// soften widens the pixel where the lens itself squeezes the view.
vec3 surface(vec3 eye, vec3 ray, float soften) {
  if (ray.y > -.004) return dome(normalize(vec3(ray.x,max(ray.y,.004),ray.z)),0.);
  float travel = eye.y/-ray.y;
  vec2 p = eye.xz + ray.xz*travel;
  float depth = 0.;
  if (uAge > 0. && uAge < 1.7 && dot(p,p) < 5.) {
    // The cavity is deep enough to hide its own far wall, so march it.
    float t = max(0.,(eye.y-.20)/-ray.y);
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
  vec3 n = waterNormal(p,footprint);
  float blur = .012 + .20*smoothstep(3.,40.,travel);
  vec3 col = shadeWater(n,ray,blur);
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
  return mix(col,haze,1.-exp(-max(travel-7.,0.)*.030));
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

const vec3 ABSORB = vec3(.44,.115,.080);

// The colour of open water in a direction: bright above, falling to blue-black.
vec3 openWater(float y) {
  vec3 col = mix(vec3(.0010,.0050,.0140), vec3(.0036,.028,.052), smoothstep(-.75,.30,y));
  return mix(col, vec3(.0085,.076,.118), smoothstep(.10,1.,y));
}

vec3 depths(vec3 eye, vec3 ray, float split) {
  float down = max(-eye.y,.02);
  vec3 col = openWater(ray.y);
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
    vec3 clear = exp(-ABSORB*travel*.62) * (1.-smoothstep(3.7,4.9,uAge));
    col = mix(col,above,clear);
    col += vec3(.05,.20,.27)*clear.g*.09*pow(max(ray.y,0.),3.);
  }
  // Light shafts: march the ray and ask, at each step, how much the waves
  // overhead focused the sun onto that point.
  const vec3 LIGHT = vec3(-.10,.89,-.445);
  float shaft = 0.;
  float jump = 5.6/float(SHAFT_STEPS);
  float s = jump*grain();
  for (int i=0; i<SHAFT_STEPS; i++) {
    vec3 q = eye + ray*s;
    if (q.y > -.02) break;
    vec2 c = q.xz - LIGHT.xz/LIGHT.y*q.y;
    c.y += uScroll*.25;
    float a = valueNoise(c*2.1 + vec2(uTime*.13,-uTime*.09));
    float b = valueNoise(c*4.7 - vec2(uTime*.17,uTime*.05) + 31.);
    float focus = smoothstep(.36,.86,a*.64+b*.36);
    shaft += focus*focus*exp(q.y*.26 - s*.17);
    s += jump;
  }
  shaft *= jump;
  float glow = .55 + 1.3*pow(max(dot(ray,LIGHT),0.),3.);
  col += vec3(.0085,.056,.084)*shaft*glow*smoothstep(-.95,.35,ray.y);
  // The web of light only appears once there is a page for it to fall on.
  vec3 lines = vec3(0.);
  float lit = smoothstep(3.7,4.9,uAge);
  if (lit > 0.) {
    vec2 uv = ray.xy*vec2(.80,.98) + vec2(0.,uScroll*.06);
    lines = vec3(web(uv));
    if (split > .0001) {
      lines.r = web(uv+split*2.);
      lines.b = web(uv-split*2.);
    }
    lines *= lit*(.35+.65*smoothstep(-.6,.5,ray.y));
  }
  return (col + vec3(.010,.050,.062)*lines);
}

// Drops flung onto the lens by the splash, sliding and drying before the dive.
vec2 lensDrops(vec2 screen, out float body) {
  body = 0.;
  vec2 bend = vec2(0.);
  float age = uAge - .24;
  if (age < 0. || uSub > -.12) return bend;
  for (int i=0; i<9; i++) {
    float k = float(i);
    vec2 seed = fract(sin(vec2(k*12.99+1.,k*78.23+4.))*43758.5);
    float born = age - .55*fract(k*.618);
    if (born < 0.) continue;
    vec2 at = (seed-.5)*vec2(1.7,.96);
    at += sign(at)*.10;
    at.y -= .020*born*born*(.4+seed.x);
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

vec3 rippleNormal() {
  vec2 dx = vec2(1./uResolution.x, 0.);
  vec2 gradient = vec2(
    texture2D(uDisplacement,vUv-dx).r - texture2D(uDisplacement,vUv+dx).r,
    texture2D(uDisplacement,vUv-dx.yx).r - texture2D(uDisplacement,vUv+dx.yx).r);
  return normalize(vec3(gradient*50.*uRipples,1.));
}

void main() {
  vec3 N = vec3(0.,0.,1.);
  if (uRipples > 0.) N = rippleNormal();
  // Offset the whole scene in viewport UVs, including the surface and shafts.
  vec3 ray = vRay + 2.*.065*(N.x*vRight + N.y*vUp);
  float split = .004*(abs(N.x)+abs(N.y));
  vec2 screen = (vUv-.5)*vec2(length(vRight)/length(vUp),1.);
  vec3 col;

  if (uLive) {
    col = develop(depths(cameraPosition,normalize(ray),split))*LIVE_GLOW*(1.-uDive*.52);
  } else {
    float wet;
    vec2 lens = lensDrops(screen,wet);
    ray += lens.x*vRight + lens.y*vUp;

    // The waterline climbs the lens as a real edge, with a meniscus where the
    // water clings to the glass.
    float line = lensLine(screen,vRay.y);
    float near = 1.-smoothstep(.35,.85,abs(cameraPosition.y));

    if (line > 0.) {
      float cling = near*exp(-line*24.);
      vec3 bent = ray - vUp*cling*.62;
      vec3 eye = vec3(cameraPosition.x,max(cameraPosition.y,.10),cameraPosition.z);
      col = surface(eye,normalize(bent),12.*wet+5.*cling);
      // Behind the meniscus the lens looks through a wedge of water.
      col = mix(col, col*vec3(.26,.50,.60)+vec3(.002,.013,.021), cling);
      float broken = valueNoise(vec2(screen.x*5.+uTime*2.,3.+uTime));
      col += vec3(.42,.70,.80)*.55*near*bell((line-.012)*170.)*broken*broken;
      col += vec3(.05,.13,.17)*near*bell((line-.050)*46.)*broken;
    } else {
      // Just under the line the surface is seen edge-on, a dark silver mirror.
      float skim = near*exp(line*7.);
      vec3 eye = vec3(cameraPosition.x,min(cameraPosition.y,-.12),cameraPosition.z);
      float shake = exp(-max(uSub,0.)*3.2)*smoothstep(-.3,.1,uSub);
      vec2 churn = vec2(valueNoise(screen*5.+vec2(0.,-uTime*3.)),
                        valueNoise(screen*5.+vec2(17.,-uTime*3.4)))-.5;
      vec3 bent = ray + (churn.x*vRight+churn.y*vUp)*.26*shake + vUp*skim*.45;
      col = depths(eye,normalize(bent),split);
      col = mix(col, col*.55+vec3(.004,.036,.050), skim*.7);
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
    col = develop(col);
    col *= 1.-.36*smoothstep(.30,1.15,length(screen));
    // Finish on exactly what the live page will show, so the hand-over is unseen.
    float settle = smoothstep(4.15,5.05,uAge);
    if (settle > 0.) {
      vec2 q = vec2(vUv.x-.63,1.-vUv.y-.12)/vec2(.95,.72);
      vec3 page = mix(vec3(.0314,.0980,.1608),vec3(.0275,.0431,.0784),clamp((1.-vUv.y)/.9,0.,1.));
      page = mix(vec3(.0510,.1686,.2196),page,clamp(length(q)/.92,0.,1.));
      vec3 live = develop(depths(cameraPosition,normalize(vRay),0.))*LIVE_GLOW;
      col = mix(col,page*.945+live,settle);
    }
    col += (grain()-.5)/170.;
  }

  float deviation = length(N.xy);
  float mask = smoothstep(.01,.1,deviation);
  if (mask > 0.) {
    vec3 halfDir = normalize(normalize(vec3(.5,.5,1.))+vec3(0.,0.,1.));
    float specular = pow(max(dot(N,halfDir),0.),7.2);
    float fresnel = (1.-N.z)*(1.-N.z);
    col += vec3(.39,.78,.87)*.18*mask*(specular+.12*fresnel);
    col += vec3(.12,.48,.60)*.14*deviation;
  }
  gl_FragColor = vec4(col,uLive ? .055+.14*deviation : 1.);
}
`;
