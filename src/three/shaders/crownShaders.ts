import { FINGERS } from "../splash/crown";
import { TRAIL, TRAIL_STEP } from "../splash/diverMotion";
import { lensClip, waterWorld } from "./waterShaders";

/** Both water sheets and the drop end here: position, normal, and how much
 *  liquid the ray crosses (0 is a thin film, 1 is a solid lens). */
const emit = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying float vThick;
varying float vFade;
varying float vPart;
`;

// A closed sheet: up the outside of the crown, over a rolled rim, down the inside.
export const wallVertex = /* glsl */ `
${waterWorld}
${emit}
vec3 wall(vec2 q) {
  float a = q.x*TAU;
  float k = clamp(1.-abs(2.*q.y-1.),0.,1.);
  float side = q.y < .5 ? 1. : -1.;
  float cell = a*FINGERS/TAU;
  // Surface tension gathers the rim into the fingers and scallops it between.
  float peak = 0.;
  for (float i=-1.; i<=1.; i++) {
    float id = floor(cell)+i;
    float x = cell-id-.5-jitter(mod(id,FINGERS));
    peak += exp(-x*x*26.);
  }
  float top = rimHeight(uAge)*lobes(a)*(.80+.25*peak);
  float y = mix(-.05,top,pow(k,.85));
  float r = mix(baseRadius(uAge),rimRadius(uAge),k*(.25+.75*k));
  float roll = bell((k-.95)*13.);
  float thick = (.014+.050*roll*(.7+.6*peak))*sqrt(max(0.,1.-pow(k,30.)));
  r += side*thick;
  // The foot of the sheet curves out into the surrounding surface.
  r += side*.30*exp(-k*10.)*smoothstep(0.,.2,top);
  r += (.020*sin(a*31.+2.*sin(a*5.))+.014*sin(a*53.+k*3.))*k*(1.-roll);
  return vec3(r*cos(a),y,r*sin(a));
}
void main() {
  vec3 p = wall(uv);
  const float e = .0022;
  vec3 du = wall(uv+vec2(e,0.))-wall(uv-vec2(e,0.));
  vec3 dv = wall(uv+vec2(0.,e))-wall(uv-vec2(0.,e));
  vNormal = normalize(cross(dv,du)+vec3(0.,1e-7,0.));
  float k = 1.-abs(2.*uv.y-1.);
  vThick = clamp(.10+.90*bell((k-.97)*8.)+.35*exp(-k*9.),0.,1.);
  vPart = 0.;
  // The foot melts into the surface instead of ending in a cut edge.
  vFade = smoothstep(.02,.16,rimHeight(uAge)) * step(0.,uAge) * smoothstep(0.,.16,k);
  vWorld = p;
  gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
}
`;

// One instanced tube serves every finger of the crown. Its upper part
// is the bead: when the neck closes, the bead leaves and the column falls back.
export const tubeVertex = /* glsl */ `
${waterWorld}
uniform vec4 uFingers[${FINGERS}];
uniform vec4 uFlights[${FINGERS}];
${emit}
const float SPLIT = .6;
vec3 root;
vec3 bead;
vec3 along;
float girth;
float flare;
float neck;
float beadRadius;
float column;

vec3 tube(vec2 q) {
  float a = q.x*TAU;
  vec3 U = normalize(cross(along,vec3(.31,.02,.95)));
  vec3 W = cross(along,U);
  vec3 ring = cos(a)*U + sin(a)*W;
  if (q.y <= SPLIT+.001) {
    float s = q.y/SPLIT;
    float r = girth*(1.-.42*s) + flare*pow(1.-s,6.);
    // Swellings travel up the column just before it breaks.
    r *= 1. + .10*sin(s*13.-uAge*17.)*s;
    r = mix(r,neck,smoothstep(.70,1.,s));
    return root + along*column*s + ring*r;
  }
  float s = clamp((q.y-SPLIT-ROW)/(1.-SPLIT-ROW),0.,1.);
  float since = sin(uAge*31.)*.13;
  float r = max(beadRadius*(1.-since)*sin(3.14159*s), neck*(1.-s)*(1.-s));
  return bead - along*beadRadius*(1.+since)*cos(3.14159*s) + ring*r;
}

void main() {
  vec4 finger = uFingers[gl_InstanceID];
  vec4 flight = uFlights[gl_InstanceID];
  float a = finger.x;
  vec3 outward = vec3(cos(a),0.,sin(a));
  along = normalize(outward*.5+vec3(0.,.87,0.));
  float height = 1.03*rimHeight(uAge)*lobes(a);
  root = outward*rimRadius(uAge) + vec3(0.,height-.012,0.);
  float grow = smoothstep(.02,finger.y,uAge);
  float since = uAge-finger.y;
  beadRadius = finger.w*smoothstep(.04,finger.y,uAge);
  if (since < 0.) {
    bead = root + along*finger.z*grow;
    column = max(.001,finger.z*grow-beadRadius*.9);
  } else {
    bead = outward*(flight.x+flight.z*since)
         + vec3(0.,flight.y+flight.w*since-.5*G*since*since,0.);
    column = max(.001,finger.z*(1.-smoothstep(0.,.26,since))*.8);
  }
  // A finger that has fallen back into the rim leaves nothing behind.
  float body = smoothstep(.0,.075,column)*smoothstep(0.,.10,height);
  girth = .040*body;
  flare = .034*body;
  neck = .022*(1.-smoothstep(-.12,0.,since));
  float alive = step(.02,uAge);
  vPart = since > 0. ? 1. : 0.;
  vec3 p = tube(uv);
  const float e = .004;
  // Never difference across the break: the bead and the column are separate.
  bool top = uv.y > SPLIT+.001;
  float low = top ? max(uv.y-e,SPLIT+ROW) : max(uv.y-e,0.);
  float high = top ? min(uv.y+e,1.) : min(uv.y+e,SPLIT);
  // Marks the ring of triangles bridging the two, to be cut once they part.
  vPart *= top ? 1. : -1.;
  vec3 du = tube(vec2(uv.x+.01,uv.y))-tube(vec2(uv.x-.01,uv.y));
  vec3 dv = tube(vec2(uv.x,high))-tube(vec2(uv.x,low));
  vec3 n = cross(dv,du);
  vNormal = dot(n,n) > 1e-14 ? normalize(n) : along*(uv.y > .99 ? 1. : -1.);
  vThick = 1.;
  // The foot dissolves into the water it stands on instead of ending in a rim.
  vFade = alive*smoothstep(0.,.10,uv.y/SPLIT);
  vWorld = p;
  gl_Position = alive > 0. ? projectionMatrix*viewMatrix*vec4(p,1.) : vec4(2.,2.,2.,1.);
}
`;

// A falling drop is not a teardrop: it is a sphere that wobbles between
// slightly flat and slightly tall, and spreads as it meets the surface.
export const dropVertex = /* glsl */ `
${waterWorld}
uniform vec2 uDrop;
${emit}
void main() {
  float wobble = .075*sin(uAge*15.+.6) - .32*smoothstep(-.01,.10,uAge);
  vec3 scale = vec3(1.-.5*wobble,1.+wobble,1.-.5*wobble)*uDrop.y;
  float third = .022*sin(uAge*24.);
  vec3 dir = normalize(position);
  float r = 1. + third*dir.y*(5.*dir.y*dir.y-3.);
  vec3 p = dir*r*scale + vec3(0.,uDrop.x,0.);
  vNormal = normalize(dir/scale);
  vThick = 1.;
  vPart = 0.;
  vFade = step(.001,uDrop.y);
  vWorld = p;
  gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
}
`;

// Clear water in air. Solid parts are lenses that show the scene upside down;
// thin film only bends it a little and is read by its rim and reflections.
export const liquidFragment = /* glsl */ `
${waterWorld}
${lensClip}
${emit}
void main() {
  if (vFade <= 0. || vWorld.y < -.03 || (vPart != 0. && abs(vPart) < .995)) discard;
  if (cameraPosition.y < .75 && clipLine() < 0.) discard;
  vec3 V = normalize(vWorld-cameraPosition);
  vec3 N = normalize(vNormal);
  if (dot(N,V) > 0.) N = -N;
  vec2 q = vWorld.xz*9.+vWorld.y*vec2(5.,-7.);
  vec3 tremble = vec3(valueNoise(q),valueNoise(q+17.),valueNoise(q+41.))-.5;
  N = normalize(N + tremble*.20*(1.-vThick*.75));
  float facing = clamp(-dot(N,V),0.,1.);
  float fresnel = .026 + .974*pow(1.-facing,4.2);
  // Refract in, then out through the far side of a rounded body.
  vec3 inside = refract(V,N,.752);
  vec3 far = normalize(N-2.*dot(N,inside)*inside);
  vec3 lens = refract(inside,-far,1.33);
  if (dot(lens,lens) < .1) lens = reflect(inside,-far);
  vec3 through = normalize(mix(V+N*.10,lens,vThick));
  vec3 back = worldLight(vWorld,through);
  vec3 bounce = worldLight(vWorld,reflect(V,N));
  // The bright line where a lens gathers the moon onto its far edge.
  float gather = pow(max(dot(lens,normalize(vec3(MOON.x,.12,MOON.z))),0.),9.)*vThick;
  vec3 col = back*mix(vec3(.93,.97,1.),vec3(.80,.95,1.),vThick);
  col += vec3(.010,.050,.062)*(1.-facing)*(.4+.6*vThick);
  col = mix(col,bounce,fresnel) + vec3(.30,.48,.56)*gather*.55;
  float light = max(max(col.r,col.g),col.b);
  float alpha = mix(.20+.75*fresnel,1.,smoothstep(.12,.85,vThick));
  alpha = max(alpha,smoothstep(.10,.75,light));
  // The sheet sweeps through the lens; melt it there rather than slice it flat.
  float clear = smoothstep(.04,.55,distance(vWorld,cameraPosition));
  gl_FragColor = vec4(develop(col),clamp(alpha,0.,1.)*vFade*clear);
}
`;

// One points draw: fine spray off the crown, bubbles dragged under by the
// dive, and the motes that hang in the water afterwards. All in world space.
export const particleVertex = /* glsl */ `
${waterWorld}
uniform float uSub;
uniform float uFocus;
uniform vec3 uTrail[${TRAIL.length}];
varying float vKind;
varying float vLight;
varying float vSoft;
varying vec2 vStretch;
varying vec3 vWorld;
attribute vec3 extra;

void main() {
  vec3 seed = position;
  float a = TAU*seed.x;
  float radius = 0.;
  vec3 pos = vec3(0.);
  vec3 velocity = vec3(0.);
  vLight = 0.;
  vKind = 0.;
  vSoft = 0.;
  vStretch = vec2(0.);
  gl_Position = vec4(2.,2.,2.,1.);
  gl_PointSize = 1.;
  if (gl_VertexID < SPRAY) {
    // A third is the flat, fast sheet thrown out on contact. The rest tears
    // off the rim for as long as the crown is climbing.
    bool prompt = extra.x < .45;
    float born = prompt ? .05*seed.z : .05+.36*seed.z;
    float s = uAge-born;
    if (s <= 0. || uAge > 2.2) return;
    vec3 outward = vec3(cos(a),0.,sin(a));
    float out1 = prompt ? 2.5+7.5*seed.y : 1.2+5.*seed.y*seed.y;
    float up = prompt ? 1.+4.2*extra.y : 1.2+2.8*extra.y*extra.y+(4.-G*born)*.45;
    pos = outward*rimRadius(born) + vec3(0.,rimHeight(born)*lobes(a)+.02,0.);
    velocity = outward*out1 + vec3(0.,up,0.);
    // Fine droplets lose their speed to the air sooner than heavy ones.
    float drag = mix(1.5,.25,extra.z);
    float reach = (1.-exp(-drag*s))/drag;
    pos += velocity*vec3(reach,s,reach) - vec3(0.,.5*G*s*s,0.);
    velocity = velocity*vec3(exp(-drag*s),1.,exp(-drag*s)) - vec3(0.,G*s,0.);
    if (pos.y < 0.) return;
    radius = .005+.034*extra.z*extra.z*extra.z;
    vLight = smoothstep(0.,.04,s);
  } else if (gl_VertexID < BUBBLES) {
    vKind = 1.;
    float born = -.16+.30*seed.z;
    float s = uSub-born;
    if (s <= 0. || uSub > 2.75) return;
    // A power law: a few large wobbling bubbles in a cloud of fine ones.
    float size = pow(extra.x,11.);
    radius = .0022+.0085*extra.y*extra.y*extra.y+.046*size;
    float rise = .30+.55*sqrt(radius*22.);
    pos = vec3((seed.x-.5)*4.2, -.05-1.7*seed.y*seed.y, 1.35-3.6*extra.z);
    // Pulled down behind the lens first, then buoyancy wins.
    pos.y += -1.25*(1.-exp(-2.7*s))*(.5+seed.y) + rise*s;
    float sway = (.018+.045*size)*smoothstep(0.,.4,s);
    pos.x += sway*sin(s*(9.-4.*size)+a) ;
    pos.z += sway*cos(s*(8.-3.*size)+a*1.7);
    if (pos.y > -.02) return;
    velocity = vec3(0.,rise*.35,0.);
    vLight = smoothstep(0.,.10,s)*(1.-smoothstep(1.9+.7*seed.x,2.1+.65*seed.x,uSub));
  } else if (gl_VertexID < WAKE) {
    // Air carried down in his suit and hair, shed along the way he swam.
    vKind = 1.;
    float born = .06 + 5.0*seed.z*sqrt(seed.z);
    float s = uAge-born;
    if (s <= 0. || s > 3. || cameraPosition.y > .75) return;
    float step = born/${TRAIL_STEP.toFixed(2)};
    int i = int(step);
    float size = pow(extra.x,9.);
    radius = .0025+.009*extra.y*extra.y*extra.y+.026*size;
    float rise = .32+.60*sqrt(radius*22.);
    vec3 shed = normalize(vec3(cos(a),extra.z*2.-1.,sin(a)));
    pos = mix(uTrail[i],uTrail[i+1],step-float(i)) + shed*(.05+.26*seed.y*(1.-exp(-1.8*s)));
    velocity = (uTrail[i+1]-uTrail[i])/${TRAIL_STEP.toFixed(2)};
    pos += velocity*.11*(1.-exp(-5.*s));
    pos.y += rise*s;
    pos.x += (.02+.04*size)*sin(s*8.+a);
    if (pos.y > -.02) return;
    velocity = vec3(0.,rise*.35,0.);
    vLight = smoothstep(0.,.08,s)*(1.-smoothstep(2.0,3.0,s))*mix(1.,.45+.55*daylight(pos.y),uGloom)*uGloom;
  } else {
    if (cameraPosition.y > 0.) return;
    vKind = 2.;
    vec3 drift = vec3(.05*sin(uTime*.21+a), uTime*.018*(.4+seed.z), .05*cos(uTime*.17+a));
    pos = cameraPosition + (fract(seed+drift-cameraPosition/5.)-.5)*5.;
    if (pos.y > -.03) return;
    radius = .0016+.0032*extra.x*extra.x;
    vLight = (.16+.42*extra.y)*smoothstep(0.,1.,-cameraPosition.y);
    // In the dark they only show where a light finds them.
    vec3 lit = lamplight(pos,normalize(cameraPosition-pos));
    vLight = min(1.,vLight*mix(1.,.30+.70*daylight(pos.y),uGloom)+.35*lit.g*(.3+extra.y));
  }
  vec4 eye = viewMatrix*vec4(pos,1.);
  float depth = -eye.z;
  if (depth < .06) return;
  gl_Position = projectionMatrix*eye;
  vWorld = pos;
  float scale = projectionMatrix[1][1]*uPixels.y/depth;
  // Out of focus things spread their light over a wider disc.
  float blur = abs(1./depth-1./uFocus)*.0105*uPixels.y;
  float sharp = max(radius*scale,1.1);
  vec2 streak = (viewMatrix*vec4(velocity,0.)).xy*scale*.0035;
  if (vKind == 0.) vStretch = streak/sharp;
  if (vKind == 1.) vStretch = vec2(0.,-.10*smoothstep(.012,.05,radius));
  float full = sharp*(1.+length(vStretch))+blur;
  vSoft = clamp(blur/full,0.,1.);
  vLight *= mix(1.,sharp*sharp/(full*full),vSoft*.85);
  vLight *= smoothstep(.06,.30,depth)*min(1.,radius*scale/1.1+.25);
  gl_PointSize = clamp(full,1.5,uPixels.y*.16);
}
`;

export const particleFragment = /* glsl */ `
${waterWorld}
${lensClip}
varying float vKind;
varying float vLight;
varying float vSoft;
varying vec2 vStretch;
varying vec3 vWorld;

vec3 lit(float y) {
  vec3 c = mix(vec3(.002,.012,.024),vec3(.030,.165,.230),smoothstep(-.35,.75,y));
  return c + vec3(.85,1.15,1.2)*smoothstep(.70,.95,y);
}

void main() {
  if (vKind > .5 && abs(cameraPosition.y) < .75 && clipLine() > 0.) discard;
  vec2 q = gl_PointCoord*2.-1.;
  q.y = -q.y;
  if (vKind > 1.5) {
    float d = dot(q,q);
    if (d > 1.) discard;
    gl_FragColor = vec4(.52,.80,.86,(1.-d)*(1.-d)*vLight);
    return;
  }
  float pull = length(vStretch);
  if (pull > .001) {
    // Squeeze across the direction of travel so fast droplets streak.
    vec2 dir = vStretch/pull;
    float along = dot(q,dir);
    float across = dot(q,vec2(-dir.y,dir.x));
    q = dir*along + vec2(-dir.y,dir.x)*across*(1.+pull);
  }
  float d = length(q);
  if (d > 1.) discard;
  float edge = 1.-smoothstep(mix(.86,.10,vSoft),1.,d);
  vec3 N = normalize(vec3(q,sqrt(max(0.,1.-d*d)))*mat3(viewMatrix));
  vec3 V = normalize(vWorld-cameraPosition);
  float facing = clamp(-dot(N,V),0.,1.);
  if (vKind < .5) {
    vec3 inside = refract(V,N,.752);
    vec3 far = normalize(N-2.*dot(N,inside)*inside);
    vec3 lens = refract(inside,-far,1.33);
    if (dot(lens,lens) < .1) lens = inside;
    vec3 bounce = reflect(V,N);
    vec3 col = lens.y > 0. ? sky(lens,.05)*1.4 : vec3(.010,.036,.052);
    // Backlit by the moon, every droplet carries a bright lower edge.
    col += vec3(.55,.85,.95)*bell((d-.74)*5.)*smoothstep(.05,.8,-q.y)*.55;
    col = mix(col,sky(vec3(bounce.x,abs(bounce.y),bounce.z),.03),.03+.97*pow(1.-facing,4.));
    float light = max(col.r,max(col.g,col.b));
    gl_FragColor = vec4(develop(col),edge*vLight*(.30+.70*smoothstep(.02,.4,light)));
    return;
  }
  // Air in water. Past about three quarters of the radius light cannot enter,
  // so the edge is a mirror; the middle is almost perfectly clear.
  float mirror = smoothstep(.60,.90,d);
  vec3 bounce = reflect(V,N);
  vec3 col = lit(bounce.y)*mirror;
  // The surface overhead, seen again as a small bright patch near the bottom.
  vec3 through = refract(V,N,1.33);
  float low = dot(through,through) > 0. ? smoothstep(.55,.95,through.y) : 0.;
  col += vec3(.55,.85,.92)*low*.7;
  float glint = 1.-smoothstep(.03,.20,length(q-vec2(-.22,.52)));
  col += vec3(1.1,1.4,1.45)*glint;
  float alpha = .05 + .74*mirror + glint*.9 + low*.30;
  gl_FragColor = vec4(develop(col),clamp(alpha,0.,1.)*edge*vLight);
}
`;
