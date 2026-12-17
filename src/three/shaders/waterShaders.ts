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

// Shared by the ballistic spray and the water surface: xz landing point and
// flight duration. The smaller waves start exactly where the heavy drops land.
export const splashLandings = /* glsl */ `
vec3 landing(float i) {
  float angle = .42 + i*2.4;
  float reach = 1.18 + .94*fract(.62*i+.23);
  return vec3(vec2(cos(angle),sin(angle))*reach, .38 + .066*i);
}
`;

export const waterVertexShader = /* glsl */ `
uniform float uAge;
varying vec3 vBead;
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
  // The bead separates from the tip of the rebound column, then falls back.
  float dt = clamp(uAge-.55,-.3,.31);
  vec4 bead = projectionMatrix * viewMatrix * vec4(.11*dt,1.12-12.*dt*dt,0.,1.);
  vBead = vec3(bead.xy, .096*projectionMatrix[1][1]) / max(bead.w,.1);
  gl_Position = vec4(position.xy, 0., 1.);
}
`;

export const waterFragmentShader = /* glsl */ `
uniform sampler2D uDisplacement;
uniform sampler2D uWind;
uniform vec2 uResolution;
uniform float uTime;
uniform float uDive;
uniform float uScroll;
uniform float uAge;
uniform float uFall;
uniform bool uLive;
uniform float uRipples;
varying vec3 vBead;
varying vec2 vUv;
varying vec3 vRay;
varying vec3 vRight;
varying vec3 vUp;

const vec3 ice = vec3(.77,.94,1.);
const vec3 navy = vec3(.025,.074,.122);
float bell(float x) { return exp(-x*x); }

${splashLandings}

vec2 wake(vec2 p, float age, float speed, float width) {
  if (age < 0. || age > .65) return vec2(0.);
  float r = length(p);
  float x = (r - age*speed) / (width + .06*age);
  return -p / max(r,.001) * x * bell(x) * (1.-smoothstep(.08,.65,age));
}

vec2 fbm(vec2 uv) {
  return (texture2D(uWind,uv).rg - .5)
       + (texture2D(uWind,uv*2.07).rg - .5)*.5
       + (texture2D(uWind,uv*4.13).rg - .5)*.25;
}

// Wind-driven slopes, with the finer wavelengths filtered out at the horizon.
vec2 slope(vec2 p) {
  float t = uTime * .46;
  vec2 q = p + .21 * sin(p.yx * 2.7 + t) + .11*cos(p*3.8-t);
  vec2 a = sin(q * vec2(3.7, 6.) + q.yx * 1.5 + t);
  vec2 b = cos(q * vec2(8., 16.) - q.yx * 3. + t * 1.4 + 1.2*a);
  vec2 wind = fbm(q*vec2(.043,.11) + t*vec2(.009,-.024));
  vec2 chop = fbm(p.yx*vec2(.23,.09) + .003*a + t*vec2(.017,.01));
  return a * .029 + b * .015 + wind * .042 + chop * .021;
}

// The same submerged light field stays visible through the moving interface.
float caustics(vec3 ray) {
  float t = uTime * .19;
  vec2 c = ray.xy * vec2(10., 15.) + cameraPosition.xy * 1.2
         + vec2(t*.21, t*.37 + uScroll*.35 + cameraPosition.z);
  c += 1.1*sin(c.yx*.71+t) + .38*cos(c*.95-t);
  return bell((sin(c.x) + cos(c.y) + .43*sin(c.x+c.y+t))*19.);
}

vec3 surface(vec3 ray) {
  float travel = max(cameraPosition.y, .12) / max(-ray.y, .025);
  vec2 p = cameraPosition.xz + ray.xz * travel;
  float r = length(p);
  vec2 n = slope(p) * (1. - smoothstep(7., 21., travel));
  float ridge = 0.;
  float crest = 0.;
  float pit = 0.;
  if (uAge > 0. && uAge < 1.45) {
    float width = .083 + .08*uAge;
    float x = (r + .24*n.y - .17 - 6.35*uAge) / width;
    float decay = 1. - smoothstep(.68, 1.45, uAge);
    // Opposite slopes on the two sides of one traveling crest bend light in
    // opposite directions. The ring has no emissive outline.
    ridge = -x * bell(x) * decay;
    crest = bell(x * 2.5) * decay;
    float craterRadius = .25 + .46 * smoothstep(0., .52, uAge);
    float cavity = smoothstep(0., .09, uAge) * (1. - smoothstep(.18, .44, uAge));
    pit = cavity * bell(r / craterRadius);
    float wall = cavity * bell((r - craterRadius) * 8.);
    n += p / max(.001,r) * (wall * .63 + pit * r + .91*ridge);
    if (r < 3.5 && uAge > .24) {
      n += .48*wake(p,uAge-.24,4.2,.11);
      n += .38*wake(p,uAge-.85,3.6,.066);
      for (int i=0; i<6; i++) {
        vec3 hit = landing(float(i));
        n += .34*wake(p-hit.xy, uAge-.09-hit.z, 2.05,.048);
      }
    }
  }
  vec3 reflected = reflect(ray, normalize(vec3(-n.x,1.,-n.y)));
  // Soft overhead strip reflected on the facets, not a flat blue specular wash.
  float strip = bell((reflected.y - .54) * 19.) * bell(reflected.x * 3.);
  float sheen = bell((reflected.y - .48) * 4.) * bell(reflected.x * 2.1);
  vec3 col = navy * (.66 + .55*(1. + ray.y));
  vec3 transmitted = refract(ray, normalize(vec3(-n.x,1.,-n.y)), .75);
  col += vec3(.013,.045,.056) * caustics(transmitted);
  col += vec3(.08,.20,.26)*sheen + ice*strip*.43;
  float grazing = 1. - smoothstep(.03,.49,abs(reflected.y));
  float flank = bell((abs(reflected.x)-.48)*12.);
  col += ice * (grazing*.46 + flank*.31 + crest*.078) * min(1.,abs(ridge)*5.+crest);
  col *= 1. - .63*pit;
  return mix(col, navy + vec3(.025,.085,.125), smoothstep(9., 28., travel));
}

vec3 drop(vec3 water, vec2 screen) {
  float aspect = length(vRight)/length(vUp);
  bool rebound = uAge > .3;
  float sink = smoothstep(.0,.074,uAge);
  float stretch = uFall + .065*sin(uAge*19.)*(1.-uFall);
  vec2 center = vec2(0., .424*(1.-uFall) - .032*sink);
  vec2 size = (.06/1.35) * mix(vec2(1.),vec2(.85,1.35),stretch);
  if (rebound) {
    center = .5*vBead.xy*vec2(aspect,1.);
    size = .5*vBead.z*vec2(.93,1.09)*smoothstep(.36,.45,uAge)
         * (1.-smoothstep(.83,.87,uAge));
    stretch = .15;
  } else {
    size *= vec2(1.+.67*sink,1.-sink);
    vec2 mirror = (screen + vec2(0.,center.y*.71+.081)) / vec2(size.x,.031);
    mirror.y += .12*sin(11.*mirror.x + 14.*mirror.y + uTime);
    float reflection = .20*bell((length(mirror)-.87)*6.)
                     + .23*bell((mirror.x+.38)*5.)*bell((mirror.y+.45)*7.);
    water += ice*reflection*(1.-sink);
  }
  vec2 q = (screen-center) / max(size, vec2(.0001));
  // Surface tension rounds the base while the upper shoulder narrows in flight.
  q.x *= 1. + .16*stretch*q.y + .024*sin(5.*q.y + uAge*14.);
  float d = dot(q,q);
  if (d >= 1.) return water;
  vec3 N = normalize(vec3(q.x,q.y*size.x/max(.0001,size.y)+.13*stretch*q.x*q.x,sqrt(1.-d)));
  float fresnel = pow(1. - N.z, 3.);
  // Bend the ray on entry and again on exit. The inverted strip of sky at
  // the base follows the actual surface highlights as the droplet falls.
  vec3 I = vec3(0.,0.,-1.);
  vec3 through = refract(I, N, 1./1.333);
  vec3 exitNormal = normalize(N - 2.*dot(N,through)*through);
  vec3 outRay = refract(through,-exitNormal,1.333);
  vec3 lens = normalize(vRay + .99*(outRay.x*vRight/aspect + outRay.y*vUp));
  vec3 glass = .85*surface(lens) + .15*navy;
  vec3 R = reflect(I,N);
  float key = bell((R.x+.47)*3.4)*bell((R.y-.69)*14.)*smoothstep(-.1,.25,R.z);
  float side = bell((R.x-.81)*19.)*bell((R.y-.17)*2.6);
  float focus = bell((length(q-vec2(.06,.11))-.97)*25.) * smoothstep(.3,.86,-q.y);
  glass += vec3(.22,.53,.64)*bell((d-.84)*8.)*(.56-.40*q.x);
  glass += ice*(1.6*fresnel + key*1.38 + side*.46 + focus*.92);
  return mix(water,glass,1.-smoothstep(.95,1.,d));
}

vec3 rippleNormal() {
  vec2 dx = vec2(1./uResolution.x, 0.);
  vec2 gradient = vec2(
    texture2D(uDisplacement,vUv-dx).r - texture2D(uDisplacement,vUv+dx).r,
    texture2D(uDisplacement,vUv-dx.yx).r - texture2D(uDisplacement,vUv+dx.yx).r);
  return normalize(vec3(gradient*50.*uRipples,1.));
}

vec3 depths(vec3 ray, float split) {
  float t = uTime * .19;
  float top = smoothstep(-.62, .76, ray.y);
  vec3 col = mix(vec3(.009,.038,.092), vec3(.035,.23,.35), top);
  vec3 lines = vec3(caustics(ray));
  if (split > .0001) {
    lines.r = caustics(ray+vRight*split);
    lines.b = caustics(ray-vRight*split);
  }
  // Rays converge overhead as the observer looks back through the surface.
  vec2 beam = ray.xz / (.62 + .38*ray.y);
  float shafts = sin(beam.x*15.+beam.y*6.+t) + .46*sin(beam.x*39.-t);
  col += vec3(.023,.095,.125) * top * (.65 + .35*shafts);
  if (ray.y > .75) {
    vec2 uv = ray.xz / ray.y;
    vec2 waves = slope(uv*3. + cameraPosition.xz);
    float radius = min(.405, .42 * length(vRight)/length(vUp));
    float edge = length(uv + waves*.49) - radius;
    vec3 sky = vec3(.14,.35,.44) + ice * (.11 + waves.y*1.65);
    float shimmer = bell((waves.x+.014)*46.) * bell((waves.y-.01)*30.);
    col += (sky + ice*.21*shimmer) * (1. - smoothstep(-.018,.008,edge));
    col += vec3(.32,.45,.49)*vec3(bell((edge+.004)*105.),bell(edge*105.),bell((edge-.004)*105.));
    col += vec3(.08,.19,.24) * bell(edge*11.);
  }
  // Only the base tint is translucent. Keep refracted caustics at full strength.
  if (uLive) col *= .32;
  return (col + vec3(.12,.48,.60)*.09*lines) * (1. - uDive*.52);
}

void main() {
  vec3 N = vec3(0.,0.,1.);
  if (uRipples > 0.) N = rippleNormal();
  // Offset the whole scene in viewport UVs, including the surface and shafts.
  vec3 ray = normalize(vRay + 2.*.065*(N.x*vRight + N.y*vUp));
  float split = .004*(abs(N.x)+abs(N.y));
  vec2 screen = (vUv-.5)*vec2(length(vRight)/length(vUp),1.);
  // Height at the front of the lens: a moving curved boundary, not an opacity tween.
  float line = cameraPosition.y + .90*vRay.y +
    .032*sin(13.*screen.x + uTime*5.) + .014*sin(31.*screen.x - uTime*7.);
  ray.y += .084 * bell(line*17.) * sin(9.*screen.x + 30.*line);
  ray = normalize(ray);
  vec3 col;
  if (line > 0.) {
    col = surface(ray);
    if ((uAge >= -1.301 && uAge < .074) || (uAge > .36 && uAge < .87)) {
      col = drop(col,screen);
    }
  } else {
    col = depths(ray,split);
  }
  // At the plunge speed the lens traverses this 0.98-unit band in 120ms.
  float pulse = 1. - smoothstep(.08,.49,abs(cameraPosition.y));
  vec3 fringe = vec3(line) + vec3(.004,0.,-.004)*pulse;
  float focus = mix(92.,46.,pulse);
  col += ice * (.50*exp(-fringe*fringe*focus*focus) + .105*bell(line*21.));
  col *= 1. - .30*smoothstep(.29,1.15,length(screen));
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
