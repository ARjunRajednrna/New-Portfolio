"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { DoubleSide, MathUtils, ShaderMaterial, Vector2, type Group } from "three";
import { lightGraphics } from "@/surge/surgePass";
import { splashLandings } from "../shaders/waterShaders";
import { IMPACT, type Shot } from "./dive";

// Roll a subdivided strip into an open sheet. Only the lip flares outward.
const crownVertex = /* glsl */ `
uniform float uAge;
varying vec2 vSheet;
varying vec3 vPosition;
void main() {
  float a = uv.x * 6.2831853;
  float h = uv.y;
  #ifdef REBOUND
    // As the cavity closes, a thin jet rises and pinches off at the neck.
    float lift = smoothstep(.23,.44,uAge)*(1.-smoothstep(.46,.76,uAge));
    float neck = smoothstep(.4,.51,uAge);
    float r = .055 + .31*pow(1.-h,4.) + .036*exp(-110.*(h-.88)*(h-.88));
    r *= (1.-smoothstep(.92,1.,h))*(1.-neck*.62*h)*lift;
    r *= 1.+.08*sin(5.*a + 9.*h);
    vec3 pos = vec3(r*cos(a)-.018*h,.94*lift*h,r*sin(a));
  #else
    float lift = smoothstep(0.,.125,uAge)*(1.-smoothstep(.16,.57+.072*sin(5.*a),uAge));
    float points = pow(.5+.5*cos(15.*a + 1.5*sin(4.*a) + .65*cos(9.*a)), 7.);
    float lip = .41 + .092*sin(7.*a) + points*(.24+.12*sin(3.*a));
    float r = .25 + .51*smoothstep(0.,.53,uAge) + lift*(.21*h*h+.023*sin(12.*a));
    vec3 pos = vec3(r*cos(a), lift*h*lip, r*sin(a));
  #endif
  vec4 eye = modelViewMatrix * vec4(pos,1.);
  vPosition = eye.xyz;
  vSheet = vec2(a,h);
  gl_Position = projectionMatrix * eye;
}
`;

const crownFragment = /* glsl */ `
varying vec2 vSheet;
varying vec3 vPosition;
void main() {
  vec3 N = normalize(cross(dFdx(vPosition),dFdy(vPosition)));
  vec3 V = normalize(-vPosition);
  float glint = pow(max(0.,1.-abs(dot(N,V))),3.);
  float lip = smoothstep(.91,.99,vSheet.y);
  float folds = pow(.5+.5*sin(vSheet.x*34.+vSheet.y*4.),6.);
  vec3 reflected = reflect(-V,N);
  float streak = exp(-90.*pow(abs(reflected.y-.44),2.));
  vec3 water = vec3(.035,.15,.20) + vec3(.72,.94,1.) *
    (.72*glint + lip*(.52+.28*folds) + folds*.17 + .51*streak);
  gl_FragColor = vec4(water, .46 + .5*max(max(glint,lip),streak));
}
`;

// A single points draw covers ballistic spray, nearby bubbles and distant plankton.
const particleVertex = /* glsl */ `
uniform float uAge;
uniform float uDrift;
uniform vec2 uPixels;
varying float vLight;
varying float vFine;
varying float vSpray;
${splashLandings}
void main() {
  vec3 seed = position;
  float a = 6.2831853*seed.x;
  float size = 0.;
  vLight = 0.;
  vFine = 0.;
  vSpray = 0.;
  gl_Position = vec4(2.,2.,2.,1.);
  if (gl_VertexID < 80) {
    float s = uAge - .1*seed.z;
    vSpray = 1.;
    if (s > 0. && s < .94) {
      float speed = 1.1 + 2.6*seed.y;
      vec3 pos = vec3(cos(a),0.,sin(a)) * (.32 + s*speed);
      pos.y = .12 + s * (2.1 + 3.6*seed.z - 6.6*s);
      // A handful break away from the crown directly toward the lens.
      if (gl_VertexID < 12) pos += vec3(0.,1.,1.)*s*s*4.7;
      vec4 eye = modelViewMatrix*vec4(pos,1.);
      gl_Position = projectionMatrix*eye;
      size = (.009+.05*seed.y*seed.y)*uPixels.y/max(.25,-eye.z);
      vLight = smoothstep(0.,.07,pos.y)*(1.-smoothstep(.76,.94,s));
    }
  } else if (gl_VertexID < 229 && gl_VertexID >= 205) {
    // Six heavy drops, each followed by three short-lived satellite splashes.
    int index = gl_VertexID - 205;
    vec3 hit = landing(float(index % 6));
    bool primary = index < 6;
    float duration = primary ? hit.z : .12+.14*seed.z;
    float s = (uAge-.09-(primary ? 0. : hit.z))/duration;
    if (s > 0. && s < 1.) {
      vec2 p = primary ? mix(normalize(hit.xy)*.44,hit.xy,s)
                       : hit.xy + vec2(cos(a),sin(a))*.29*s;
      float h = (1.-s)*((primary ? .38 : 0.) + 8.6*duration*duration*s);
      vec4 eye = modelViewMatrix*vec4(p.x,h,p.y,1.);
      gl_Position = projectionMatrix*eye;
      size = (primary ? .075 : .031)*uPixels.y/max(.25,-eye.z);
      vLight = smoothstep(0.,.05,s)*(1.-smoothstep(.94,1.,s));
      vSpray = 1.;
    }
  } else if (gl_VertexID < 205) {
    float s = uAge - 1.41 - seed.z*.51;
    if (s > 0. && s < .97) {
      float distanceToEye = max(.2, 1.4-1.48*s);
      vec2 p = vec2((seed.x-.5)*2.65 + .034*sin(13.*s+a),
                    -1.5 + s*(2.55+seed.y*2.2));
      gl_Position = vec4(p/distanceToEye,0.,1.);
      size = uPixels.y*(.005 + .034*seed.y*seed.y)/distanceToEye;
      vLight = .83*smoothstep(0.,.12,s);
    }
  } else if (cameraPosition.y < 0.) {
    vec2 p = fract(seed.xy + vec2(.012*sin(a+uDrift*.23),uDrift*.009) *
      (.4+seed.z) - cameraPosition.yz*.04);
    gl_Position = vec4(2.*p-1.,0.,1.);
    size = 1. + uPixels.y*.002*seed.z;
    vFine = 1.;
    vLight = (.13+.31*seed.z)*smoothstep(0.,1.,-cameraPosition.y);
  }
  gl_PointSize = clamp(size,1.,uPixels.y*.12);
}
`;

const particleFragment = /* glsl */ `
varying float vLight;
varying float vFine;
varying float vSpray;
void main() {
  vec2 q = gl_PointCoord*2.-1.;
  q.x *= 1.+.29*vSpray;
  float d = length(q);
  if (d > 1.) discard;
  float rim = smoothstep(.55,.94,d);
  float glint = 1.-smoothstep(.07,.31,length(q+vec2(.33,.54)));
  float caustic = exp(-55.*pow(abs(d-.69),2.))*smoothstep(.1,.65,q.y);
  float alpha = mix(.08 + (.74-.39*vSpray)*rim + glint + .65*caustic, 1.-d*d, vFine);
  gl_FragColor = vec4(vec3(.68,.9,1.) + glint*.3, alpha*vLight);
}
`;

function particleSeeds() {
  const values = new Float32Array((lightGraphics() ? 380 : 720) * 3);
  let seed = 71;
  for (let i = 0; i < values.length; i++) {
    seed = (seed * 16807) % 2147483647;
    values[i] = seed / 2147483647;
  }
  return values;
}

export default function DiveEffects({ shot }: { shot: Shot }) {
  const seeds = useMemo(() => particleSeeds(), []);
  const sheets = useRef<Group>(null);
  const crown = useRef<ShaderMaterial>(null);
  const jet = useRef<ShaderMaterial>(null);
  const spray = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({
    uAge: { value: -2 },
    uDrift: { value: 0 },
    uPixels: { value: new Vector2() },
  }), []);

  useFrame(({ camera, gl, clock }) => {
    const age = shot.time - IMPACT;
    const shake = age > 0 && age < .28 ? .033 * (1 - age / .28) ** 2 : 0;
    camera.position.set(shake * Math.sin(age * 97), shot.y + shake * Math.sin(age * 135), shot.z);
    camera.rotation.x = MathUtils.degToRad(shot.pitch);
    if (sheets.current) sheets.current.visible = age < .77;
    if (!crown.current || !jet.current || !spray.current) return;
    crown.current.uniforms.uAge.value = age;
    jet.current.uniforms.uAge.value = age;
    spray.current.uniforms.uAge.value = age;
    spray.current.uniforms.uDrift.value = clock.elapsedTime;
    gl.getDrawingBufferSize(spray.current.uniforms.uPixels.value);
  }, -1);

  return (
    <>
      <group ref={sheets}>
        <mesh frustumCulled={false}>
          <planeGeometry args={[1, 1, 64, 32]} />
          <shaderMaterial
            ref={jet}
            defines={{ REBOUND: 1 }}
            uniforms={uniforms} vertexShader={crownVertex} fragmentShader={crownFragment}
            transparent depthWrite={false} side={DoubleSide} forceSinglePass
          />
        </mesh>
        <mesh frustumCulled={false}>
          <planeGeometry args={[1, 1, 256, 8]} />
          <shaderMaterial
            ref={crown}
            uniforms={uniforms} vertexShader={crownVertex} fragmentShader={crownFragment}
            transparent depthWrite={false} side={DoubleSide} forceSinglePass
          />
        </mesh>
      </group>
      <points frustumCulled={false} renderOrder={1}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[seeds, 3]} />
        </bufferGeometry>
        <shaderMaterial
          ref={spray}
          uniforms={uniforms} vertexShader={particleVertex} fragmentShader={particleFragment}
          transparent depthWrite={false}
        />
      </points>
    </>
  );
}
