/** Light on solid things, the diver and the cliff. Follows waterWorld. */
export const solidLight = /* glsl */ `
// In air. The moon is behind the scene, so a cool fill keeps the near side readable.
vec3 airLight(vec3 N, vec3 V, vec3 paint, float gloss, float open) {
  const vec3 FILL = vec3(.330,.600,.729);
  vec3 light = mix(vec3(.030,.065,.088),vec3(.18,.28,.35),.5+.5*N.y)*open;
  light += vec3(.60,.71,.75)*pow(max(.42+.58*dot(N,FILL),0.),2.)*(.35+.65*open);
  light += vec3(1.5,1.75,1.9)*max(dot(N,MOON),0.)*open;
  vec3 col = paint*light;
  float facing = clamp(-dot(N,V),0.,1.);
  // Rough stone never turns into a mirror at its edges; wet and rubber things do.
  float fresnel = .03 + .97*gloss*pow(1.-facing,4.5);
  vec3 bounce = reflect(V,N);
  col += sky(vec3(bounce.x,abs(bounce.y),bounce.z),.10+.35*(1.-gloss))*fresnel*gloss*open;
  vec3 H = normalize(FILL-V);
  col += vec3(.75,.90,.95)*pow(max(dot(N,H),0.),mix(18.,120.,gloss))*gloss*.5*open;
  return col;
}

vec3 waterLight(vec3 N, vec3 V, vec3 at, vec3 paint, float away, float depth) {
  float web = valueNoise(at.xz*7.+vec2(uTime*.7,-uTime*.5)+at.y*2.)*.6
            + valueNoise(at.xz*15.-vec2(uTime*.9,uTime*.4))*.4;
  float caustic = smoothstep(.48,.80,web)*max(N.y,0.);
  vec3 light = mix(vec3(.050,.095,.130),vec3(.52,.74,.84),pow(.5+.5*N.y,1.6));
  light += vec3(.9,1.5,1.6)*caustic + vec3(.08,.18,.21)*pow(max(-dot(N,V),0.),2.);
  float day = daylight(at.y);
  // Eyes get used to the dark: what is solid never goes quite black in it.
  vec3 col = paint*(light*(.26+.74*day) + lamplight(at,N));
  // Even down there his outline catches the last of the light from above.
  col += vec3(.10,.34,.42)*pow(1.-clamp(-dot(N,V),0.,1.),3.)*smoothstep(-.4,.8,N.y)*(.42+.58*day);
  vec3 clear = exp(-ABSORB*vec3(.45,1.,1.)*(away*.55+.35*depth*(1.-uGloom)));
  return mix(openWater(V.y)*daylight(at.y),col,clear);
}
`;
