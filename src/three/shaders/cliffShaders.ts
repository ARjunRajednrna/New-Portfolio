import { solidLight } from "./solidLight";
import { lensClip, waterWorld } from "./waterShaders";

export const cliffVertex = /* glsl */ `
${waterWorld}
attribute float _carve;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vOpen;
void main() {
  vec4 world = modelMatrix*vec4(position,1.);
  vNormal = normal;
  vOpen = _carve;
  vWorld = world.xyz;
  #ifdef MIRROR
  world.y = -world.y;
  #endif
  gl_Position = projectionMatrix*viewMatrix*world;
}
`;

export const cliffFragment = /* glsl */ `
${waterWorld}
${lensClip}
${solidLight}
uniform sampler2D uRock;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vOpen;

// Scanned stone laid on from three sides, so it never stretches down the face.
void stone(vec3 p, vec3 w, inout vec3 bump, inout float tone, float amount) {
  vec3 x = texture2D(uRock,p.zy).rgb*2.-1.;
  vec3 y = texture2D(uRock,p.xz).rgb*2.-1.;
  vec3 z = texture2D(uRock,p.xy).rgb*2.-1.;
  bump += amount*(w.x*vec3(0.,x.y,x.x) + w.y*vec3(y.x,0.,y.y) + w.z*vec3(z.x,z.y,0.));
  tone += amount*(w.x*x.z + w.y*y.z + w.z*z.z);
}

void main() {
  #ifdef MIRROR
  if (vWorld.y < -.02) discard;
  bool dry = true;
  #else
  bool dry = cameraPosition.y > .75 || (cameraPosition.y > -.75 && clipLine() > 0.);
  #endif
  vec3 eye = cameraPosition;
  #ifdef MIRROR
  eye.y = -eye.y;
  #endif
  vec3 toward = vWorld-eye;
  float away = length(toward);
  vec3 V = toward/away;
  vec3 N = normalize(vNormal);
  vec3 w = pow(abs(N),vec3(5.));
  w /= w.x+w.y+w.z;
  vec3 bump = vec3(0.);
  float tone = 0.;
  stone(vWorld*.31,w,bump,tone,1.);
  #ifndef MIRROR
  stone(vWorld*1.13+.37,w,bump,tone,.55);
  #endif
  N = normalize(N + bump*1.05);
  // A slope that tips past the edge of view would catch light from behind it.
  N = normalize(N - V*max(dot(N,V)+.06,0.));

  float patchy = valueNoise(vWorld.xz*.9+vWorld.y*1.3)*.6 + valueNoise(vWorld.zy*2.3+9.)*.4;
  vec3 paint = mix(vec3(.088,.068,.050),vec3(.215,.174,.132),patchy);
  paint *= clamp(1.+.95*tone,.10,2.3);
  // Cracks hold dirt; weed grows in a band just above the water.
  paint *= .38+.62*smoothstep(.08,.70,vOpen);
  float weed = smoothstep(1.5,.35,vWorld.y+1.1*(patchy-.5))*smoothstep(.35,.62,patchy+.15*tone);
  paint = mix(paint,vec3(.078,.088,.024),.6*weed);
  // Swash keeps the foot dark and shining.
  float wet = smoothstep(.95,.18,vWorld.y+.7*(patchy-.5));
  paint *= 1.-.55*wet;
  float gloss = .05+.42*wet;

  float r = length(vWorld.xz);
  float level = craterHeight(r) + .055*sin(uTime*.9+vWorld.x*1.7+vWorld.z*1.1);
  vec3 col;
  float alpha = 1.;
  if (dry) {
    col = airLight(N,V,paint,gloss,vOpen);
    float lap = vWorld.y-level;
    // Each wave climbs the rock, and what does not fall back at once runs down
    // it in white threads.
    vec3 b = breaker(vWorld.xz);
    vec2 along = vec2(dot(vWorld.xz,vec2(.8,-.6)),vWorld.y);
    float ragged = .30 + .75*valueNoise(vWorld.xz*2.7+floor(uTime/SET)*3.) + .45*valueNoise(vWorld.xz*7.3);
    float peak = b.y*.80*ragged;
    float climb = .05 + peak*smoothstep(0.,.18,b.x)*exp(-2.1*max(b.x-.18,0.));
    // While it climbs the water is torn upward, afterwards it streams down.
    float flow = mix(-1.9,1.3,smoothstep(.12,.40,b.x))*b.x;
    vec2 torn = along*vec2(5.1,2.6)+vec2(0.,flow*2.);
    torn += (valueNoise(along*3.1+uTime*.2)-.5)*1.4;
    float lace = (1.-abs(2.*valueNoise(torn)-1.))*.45 + (1.-abs(2.*valueNoise(torn*2.3+5.)-1.))*.33
               + (1.-abs(2.*valueNoise(torn*5.7)-1.))*.22;
    float sheet = 1.-smoothstep(climb*.15,climb*1.05,lap+.10*(lace-.5));
    // At rest only broken strings of bubbles cling to the edge.
    sheet *= mix(.38,1.,smoothstep(.02,.22,climb-.05));
    float foam = smoothstep(1.02-1.0*sheet,1.32-1.0*sheet,lace+.10)*step(.001,sheet);
    float threads = valueNoise(vec2(along.x*13.+1.4*valueNoise(along*2.7),along.y*1.6+uTime*1.15))*.65
                  + valueNoise(vec2(along.x*31.+2.*valueNoise(along*4.1),along.y*3.4+uTime*1.7))*.35;
    float drain = smoothstep(.12,.50,b.x)*exp(-1.05*b.x)*(1.-smoothstep(peak*.45,peak*1.0,lap));
    foam = max(foam,smoothstep(.70-.20*drain,.86-.14*drain,threads)*drain*.72);
    // Below the waterline it is the sea in front that is white, not the stone.
    foam *= smoothstep(-.09,.01,lap);
    // Lit like a cloud: soft, but its folds and the shape of the rock still show.
    float puff = .52 + .34*dot(N,vec3(.330,.600,.729)) + .30*(lace-.45);
    col = mix(col,vec3(.46,.60,.66)*clamp(puff,.18,1.1)*(.45+.55*vOpen),clamp(foam,0.,1.)*.94);
    // Spray and distance lift the far rocks toward the sky behind them.
    vec3 haze = dome(normalize(vec3(V.x,.05,V.z)),.4);
    col = mix(col,haze,1.-exp(-max(away-3.,0.)*.018));
    #ifndef MIRROR
    col = mix(col,vec3(.005,.034,.052),.75*smoothstep(0.,.14,-lap));
    alpha = exp(-max(-lap,0.)*7.);
    if (alpha < .02) discard;
    #endif
  } else {
    if (vWorld.y > .02) discard;
    col = waterLight(N,V,vWorld,paint*(.4+.6*vOpen),away*1.15,max(-vWorld.y,0.));
  }
  #ifdef MIRROR
  gl_FragColor = vec4(col,1.);
  #else
  gl_FragColor = vec4(develop(col),alpha);
  #endif
}
`;

/**
 * White water thrown up by the swell. Every drop belongs to a place on the
 * waterline and flies whenever a wave breaks there, so nothing needs to be
 * remembered between frames.
 */
export const surfVertex = /* glsl */ `
${waterWorld}
attribute vec4 place;
attribute vec4 chance;
varying float vLight;
varying float vMist;
varying vec2 vStretch;
void main() {
  gl_Position = vec4(2.,2.,2.,1.);
  gl_PointSize = 1.;
  vLight = 0.;
  vStretch = vec2(0.);
  vMist = step(.80,chance.w);
  vec3 b = breaker(place.xy);
  // The sheet comes off the rock at once, the rest tears off after it.
  float s = b.x - .42*chance.x*chance.x;
  if (s <= 0. || s > 2.4) return;
  vec2 side = vec2(-place.w,place.z);
  float power = b.y*(.55+.45*valueNoise(place.xy*3.1+floor(uTime/SET)));
  float up = (.9+3.3*chance.y*chance.y)*(.30+.85*power);
  float apart = (fract(chance.x*7.3)-.5);
  vec2 flat2 = place.zw*(.18+1.15*chance.z*chance.z)*(.5+power) + side*apart*1.5;
  vec3 v = vec3(flat2.x,up,flat2.y);
  float drag = mix(2.6,.35,fract(chance.w*5.7))*mix(1.,1.6,vMist);
  float reach = (1.-exp(-drag*s))/drag;
  vec3 pos = vec3(place.x,.02,place.y) + vec3(side.x,0.,side.y)*(fract(chance.z*9.1)-.5)*.75
           + vec3(v.x*reach,v.y*mix(reach,s,.55),v.z*reach);
  float fall = mix(4.6,1.3,vMist);
  pos.y -= .5*fall*s*s;
  // The breeze takes the fine part along.
  pos.x += vMist*.10*s*s;
  if (pos.y < 0.) return;
  vec4 eye = viewMatrix*vec4(pos,1.);
  if (-eye.z < .3) return;
  gl_Position = projectionMatrix*eye;
  float scale = projectionMatrix[1][1]*uPixels.y/-eye.z;
  float radius = mix(.0055+.019*pow(chance.z,3.),.09+.20*chance.z+.20*s,vMist);
  vec3 now = vec3(v.x,v.y-fall*s,v.z)*exp(-drag*s*.5);
  vec2 streak = (viewMatrix*vec4(now,0.)).xy*.012/max(radius,.004);
  vStretch = vMist > .5 ? vec2(0.) : streak*min(1.,1.6/max(length(streak),1.6));
  float size = radius*scale*(1.+length(vStretch));
  vLight = mix(min(1.,radius*scale/.9)*.95,.24*pow(1.-s/2.4,2.)*smoothstep(0.,.10,s),vMist)*smoothstep(.15,.45,power+.1);
  gl_PointSize = clamp(size,1.4,uPixels.y*.2);
}
`;

export const surfFragment = /* glsl */ `
${waterWorld}
varying float vLight;
varying float vMist;
varying vec2 vStretch;
void main() {
  vec2 q = gl_PointCoord*2.-1.;
  q.y = -q.y;
  float pull = length(vStretch);
  if (pull > .001) {
    vec2 dir = vStretch/pull;
    q = dir*dot(q,dir) + vec2(-dir.y,dir.x)*dot(q,vec2(-dir.y,dir.x))*(1.+pull);
  }
  float d = length(q);
  if (d > 1.) discard;
  float soft = mix(1.-smoothstep(.35,1.,d),(1.-d)*(1.-d),vMist);
  vec3 col = mix(vec3(.46,.60,.66),vec3(.62,.76,.82),smoothstep(-.4,.8,q.y));
  gl_FragColor = vec4(develop(col),soft*vLight);
}
`;
