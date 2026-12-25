import { solidLight } from "./solidLight";
import { lensClip, waterWorld } from "./waterShaders";

export const diverVertex = /* glsl */ `
${waterWorld}
#include <skinning_pars_vertex>
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vPaint;
varying vec3 vBody;
uniform float uSurf;
void main() {
  vec3 transformed = position;
  // Nobody surfs in fins: they are drawn back into his boots.
  #ifdef USE_SKINNING
  if (uSurf > 0. && color.r > .7 && color.b < .2 && position.y < -.78) {
    transformed = mix(position,vec3(sign(position.x)*.15,-.86,.06),uSurf);
  }
  #endif
  vec3 objectNormal = normal;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 world = modelMatrix*vec4(transformed,1.);
  vNormal = mat3(modelMatrix)*objectNormal;
  #ifdef MIRROR
  world.y = -world.y;
  vNormal.y = -vNormal.y;
  #endif
  vWorld = world.xyz;
  vPaint = color;
  vBody = position;
  gl_Position = projectionMatrix*viewMatrix*world;
}
`;

export const diverFragment = /* glsl */ `
${waterWorld}
${lensClip}
${solidLight}
uniform float uPage;
uniform float uSurf;
uniform vec2 uHidden;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vPaint;
varying vec3 vBody;

void main() {
  #ifndef MIRROR
  // The waves in front of him have ragged edges.
  float line = gl_FragCoord.y/uPixels.y+.016*(valueNoise(gl_FragCoord.xy*.11+uTime*3.)-.5);
  if (line > uHidden.x && line < uHidden.y) discard;
  #endif
  vec3 toward = vWorld-cameraPosition;
  float away = length(toward);
  vec3 V = toward/away;
  vec3 N = normalize(vNormal);
  if (dot(N,V) > 0.) N = -N;
  #ifdef MIRROR
  // Drawn upside down for the water, which looks it up by its own slopes.
  if (vWorld.y > .02) discard;
  N.y = -N.y; V.y = -V.y;
  gl_FragColor = vec4(airLight(N,V,vPaint.rgb,vPaint.a,1.),1.);
  #else
  // The grain of neoprene, close up.
  float knit = valueNoise(vBody.xy*160.)+valueNoise(vBody.zy*160.)-1.;
  vec3 paint = vPaint.rgb*(1.+.16*knit);
  bool dry = cameraPosition.y > .75 || (cameraPosition.y > -.75 && clipLine() > 0.);
  vec3 col;
  float alpha = 1.;
  if (dry) {
    col = airLight(N,V,paint,vPaint.a,1.);
    // Water closes over him from the fingertips up.
    float under = craterHeight(length(vWorld.xz)) - vWorld.y;
    col = mix(col,vec3(.010,.060,.080),.65*smoothstep(0.,.12,under));
    alpha = exp(-max(under,0.)*5.);
  } else {
    if (vWorld.y > .02 && uPage < .01) discard;
    // On the page he is lit as if just below the surface, wherever he swims.
    col = waterLight(N,V,vWorld,paint,mix(away,1.1,uPage),mix(max(-vWorld.y,0.),.2,uPage));
    col += uPage*vec3(.10,.30,.34)*pow(1.-clamp(-dot(N,V),0.,1.),2.);
    // On a wave he is out in the open, with the white water throwing light at him.
    if (uSurf > 0.) {
      vec3 open = airLight(N,V,paint,vPaint.a,1.)*1.35 + paint*vec3(.34,.46,.50)*(.6+.4*N.z);
      col = mix(col,open,uSurf);
    }
  }
  if (alpha < .004) discard;
  gl_FragColor = vec4(develop(col),alpha);
  #endif
}
`;

/** Bubbles he breathes out on the page, and the fizz of his fins. Positions are in lens space; w is life. */
export const breathVertex = /* glsl */ `
uniform vec2 uPixels;
attribute vec4 air;
varying float vLife;
void main() {
  vLife = air.w;
  float vary = fract(float(gl_VertexID)*.618);
  bool fizz = gl_VertexID >= BREATHS;
  float size = fizz ? .008+.017*vary*vary : .018+.030*vary;
  gl_Position = air.w > 0. ? projectionMatrix*vec4(air.xyz,1.) : vec4(2.,2.,2.,1.);
  gl_PointSize = max(fizz ? 1.8 : 2.5,size*projectionMatrix[1][1]*uPixels.y/max(-air.z,.1));
}
`;

/** Water thrown up by the board. Held in lens space too. */
export const sprayVertex = /* glsl */ `
uniform vec2 uPixels;
attribute vec4 air;
varying float vLife;
varying float vMist;
void main() {
  vLife = air.w;
  float vary = fract(float(gl_VertexID)*.618);
  // One in six is a puff of mist rather than a drop.
  vMist = step(.84,vary);
  float size = mix(.010+.030*vary*vary*vary,.10+1.1*(vary-.84)+.16*(1.-air.w),vMist);
  gl_Position = air.w > 0. ? projectionMatrix*vec4(air.xyz,1.) : vec4(2.,2.,2.,1.);
  gl_PointSize = max(1.6,size*projectionMatrix[1][1]*uPixels.y/max(-air.z,.1));
}
`;

export const sprayFragment = /* glsl */ `
varying float vLife;
varying float vMist;
void main() {
  float d = length(gl_PointCoord*2.-1.);
  if (d > 1.) discard;
  float drop = 1.-smoothstep(.45,1.,d);
  float puff = (1.-d)*(1.-d)*.34;
  gl_FragColor = vec4(.88,.96,1.,mix(drop*.9,puff,vMist)*smoothstep(0.,.45,vLife));
}
`;

export const breathFragment = /* glsl */ `
varying float vLife;
void main() {
  vec2 q = gl_PointCoord*2.-1.;
  float d = length(q);
  if (d > 1.) discard;
  float rim = smoothstep(.55,.88,d)*(1.-smoothstep(.90,1.,d));
  float glint = 1.-smoothstep(.05,.30,length(q-vec2(-.30,-.38)));
  float life = smoothstep(0.,.25,vLife)*(1.-smoothstep(.92,1.,vLife));
  gl_FragColor = vec4(.72,.93,.96,(.06+.55*rim+.8*glint)*life);
}
`;
