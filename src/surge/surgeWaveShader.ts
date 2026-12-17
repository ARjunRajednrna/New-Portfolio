export const surgeVertex = /* glsl */ `
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = position * .5 + .5;
  gl_Position = vec4(position, 0., 1.);
}`;

export const surgeWaveShader = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uWaveProgress;
uniform float uTime;
uniform float uAspect;
uniform float uSettle;
uniform sampler2D uSurf;

const vec3 deep = vec3(7.,11.,20.)/255.;
const vec3 teal = vec3(13.,43.,56.)/255.;
const vec3 mint = vec3(127.,255.,212.)/255.;
const vec3 froth = vec3(224.,247.,250.)/255.;

float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031,.103,.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x), f.y);
}
float fbm(vec2 p) {
  float n = 0., w = .54;
  for(int i=0;i<OCTAVES;i++) {
    n += w*noise(p);
    p = mat2(1.61,-1.26,1.26,1.61)*p + 6.4;
    w *= .49;
  }
  return n;
}
float bubbles(vec2 p) {
  vec2 id = floor(p);
  float h = hash(id);
  vec2 q = fract(p) - .5 + .32*(vec2(h,hash(id+17.))-.5);
  float d = length(q) - (.042 + .23*h*h);
  return smoothstep(.48,.96,h)*(1.-smoothstep(.015,.055,abs(d)))*(.63+q.y);
}
float glow(float x) { return exp(-abs(x)); }

void main() {
  float p = uWaveProgress;
  float t = uTime;
  vec2 uv = vUv;
  vec2 st = vec2((uv.x-.5)*uAspect,uv.y);
  if (p <= 0. || p >= 1.) {
    float r = length(st-vec2(.0,.37)) - (1.-uSettle)*.71;
    float light = glow(r*6.) * (.5+.5*cos(r*76.))*uSettle*.085;
    gl_FragColor = vec4(mint*light,light);
    return;
  }

  // Two boundaries of one moving body, in bottom-up screen coordinates.
  float rise = smoothstep(0.,.48,p);
  float wash = smoothstep(.52,1.,p);
  float peak = smoothstep(.24,.45,p)*(1.-smoothstep(.55,.76,p));
  float swell = (.086*sin(uv.x*5.4-1.1+p*3.) + .032*sin(uv.x*11.+p*6.))*(1.-.68*peak);
  float front = mix(-.28,1.29,rise) + swell - .08*uv.x;
  float back = mix(-.28,1.29,wash) - .7*swell + .04*uv.x;
  if (uv.y > front+.16 || uv.y < back-.16) {
    gl_FragColor = vec4(0.);
    return;
  }

  // Rotate the flow into a tight barrel at the breaking lip.
  vec2 pivot = vec2((.36-.23*p)*uAspect,front-.32-.38*peak);
  vec2 q = st-pivot;
  float dist = length(q);
  float curl = 4.9*exp(-dist*4.6)*(.24+.76*peak);
  vec2 flow = pivot + mat2(cos(curl),sin(curl),-sin(curl),cos(curl))*q;
  vec2 f = vec2(flow.x,flow.y-front);
  float bend = fbm(f*vec2(4.,6.)+vec2(-t*.21,p*2.));
  vec2 warped = f+vec2(.12,.18)*(bend-.48);
  float chop = fbm(warped*vec2(14.,24.)+vec2(t*.14,-p*4.));
  float drift = .14*(bend-.48) + .054*(chop-.48);
  float leading = front + drift - uv.y;
  float trailing = uv.y - back + drift*.67;
  float edge = min(leading,trailing);
  float barrel = abs(f.y + .68 + .18*(f.x-pivot.x) + drift)*.85 + .12*max(0.,dist-.32);
  float seam = min(abs(edge),mix(1.,barrel,peak));
  float fill = smoothstep(-.012,.055,edge);
  float translucency = smoothstep(-.075,.0,edge)*.24;
  float layer = .5+.5*sin(22.*warped.y + 6.*chop + 3.*bend);
  vec3 color = mix(deep,teal,clamp(.23+.55*bend+.22*layer,0.,1.));
  color += vec3(.015,.085,.093)*glow(seam*6.)*(.36+layer);
  color += vec3(.015,.042,.055)*peak*glow((dist-.24)*7.)*(.35+layer);
  float alpha = max(fill,translucency);
  // Advect the cropped break as a luminance mask, not a flat photographic layer.
  float depth = leading - peak*.46;
  vec2 surfUV = vec2(.04+uv.x*.92 + .043*(bend-.5) + .026*sin(t*.44),
                     1.-(depth+.08)*1.32 + drift*.37);
  float surf = texture2D(uSurf,clamp(surfUV,.001,.999)).r;
  float band = smoothstep(-.06,.09,depth)*(1.-smoothstep(.28,.65,depth));
  float whitewater = smoothstep(.54,.88,surf+.12*(chop-.52))*band;
  color += mix(vec3(.012,.19,.19),mint,whitewater)*band*surf*.48;
  color = mix(color,froth,whitewater*whitewater*.65);
  if (seam < .21) {
    vec2 laceUV = warped*vec2(58.,87.) + vec2(3.*chop, -t*.47);
    float strands = fbm(laceUV);
    float lace = smoothstep(.50,.68,strands+.32*(chop-.45)-seam*1.5);
    float spray = bubbles(laceUV*1.22) + .46*bubbles(laceUV*2.4+4.);
    float foam = (lace*1.55 + .74*spray)*glow(seam*14.);
    float rim = glow(seam*130.)*(.48+.52*strands);
    float light = clamp(foam+rim,0.,1.);
    color += mint * (.23*glow(seam*24.) + .08*foam);
    color = mix(color,mix(mint,froth,smoothstep(.05,.83,light)),light);
    color.rb += vec2(glow((seam+.002)*180.),glow((seam-.002)*180.))*.24;
    alpha = max(alpha,light);
  }
  gl_FragColor = vec4(color*alpha,alpha);
}`;
