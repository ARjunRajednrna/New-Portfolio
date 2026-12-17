/**
 * Procedural droplet impact, drawn on a single fullscreen quad.
 *
 * - The water is a heightfield: a crater that rebounds, plus chirped ring
 *   trains that spread from every impact. Its look comes from mirroring a
 *   studio-like environment, which is what gives ripples their crisp bands.
 * - The falling drop, the rebound jet and the droplets it sheds are signed
 *   distance shapes, blended into the surface so they merge like liquid.
 */

export const splashVertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const splashFragmentShader = /* glsl */ `
uniform vec2 uRes;
uniform float uTime;
uniform float uTau;
uniform float uExposure;
uniform float uDolly;
uniform vec3 uMacro;       // crater amplitude, radius, height bound
uniform vec2 uDrops[6];    // height on the axis, radius
uniform vec4 uStem;        // tip height, base radius, tip radius, enabled
uniform vec2 uSources[5];  // ring train birth time, strength
uniform float uCoreTop;
uniform float uCoreActive;
uniform float uRevealRadius;   // expanding clear window (UV space)
uniform float uRevealWidth;    // soft rim thickness
uniform float uRevealStrength; // specular rim energy
uniform float uCurtainAlpha;   // overall curtain opacity

varying vec2 vUv;

const float PI = 3.14159265359;
const float R_CORE = 0.34;
const float R_MID = 1.55;
const vec3 BODY = vec3(0.004, 0.011, 0.026);
const vec3 HAZE = vec3(0.085, 0.135, 0.205);

// Lower edge of the overhead softbox. Set per frame so calm water never
// mirrors it, only ripples steep enough to tilt toward it.
float gBoxLow;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

/* ── Environment ─────────────────────────────────────── */

vec3 skyEnv(vec3 d, float blur) {
  float e = max(d.y, 0.0);
  float az = atan(d.x, -d.z + 1e-5);
  float aaz = abs(az);

  vec3 col = mix(
    vec3(0.150, 0.225, 0.340),
    vec3(0.052, 0.120, 0.250),
    smoothstep(0.02, 0.36, e)
  );
  col = mix(col, vec3(0.006, 0.016, 0.040), smoothstep(0.30, 0.80, e));

  // Light sits behind the subject and falls away toward the camera.
  float back = 0.5 + 0.5 * cos(az);
  col *= mix(0.16, 1.0, back * sqrt(back));

  // Soft mottling near the horizon, like out of focus highlights.
  float mott = sin(az * 9.0 + 1.7) * sin(az * 4.3 - 0.6 + e * 7.0);
  col *= 1.0 + 0.16 * mott * (1.0 - smoothstep(0.0, 0.5, e));

  // Overhead softbox: the source of the white bands on steep ripples.
  float b = 0.03 + blur;
  float box = smoothstep(gBoxLow, gBoxLow + 0.16 + b, e) *
    (1.0 - smoothstep(0.78, 0.985, e));
  float facing = max(cos(az), 0.0);
  box *= facing * sqrt(facing);
  col += vec3(0.80, 0.90, 1.0) * 2.2 * box;

  // Two side strips for glints along the flanks of each ring.
  float strip = 1.0 - smoothstep(0.08, 0.20 + b, abs(aaz - 1.25));
  strip *= smoothstep(0.14 - b, 0.22 + b, e) *
    (1.0 - smoothstep(0.50, 0.62 + b, e));
  col += vec3(0.50, 0.68, 0.92) * 0.8 * strip;

  return col;
}

// Looking down means looking at calm water mirroring the same sky.
vec3 worldEnv(vec3 d) {
  if (d.y >= 0.0) return skyEnv(d, 0.02);
  float fres = 0.06 + 0.94 * pow(1.0 + d.y, 3.5);
  return mix(BODY, skyEnv(vec3(d.x, -d.y, d.z), 0.06), fres);
}

/* ── Water heightfield ───────────────────────────────── */

float macroH(float r) {
  float x = r / uMacro.y;
  float x2 = x * x;
  return uMacro.x * (1.0 - x2) * exp(-0.5 * x2);
}

float macroDr(float r) {
  float x = r / uMacro.y;
  float x2 = x * x;
  return uMacro.x * x * (x2 - 3.0) * exp(-0.5 * x2) / uMacro.y;
}

// Radial slope of every ring train. Wavelength grows behind each front, so
// fine ripples lead and broad swells follow, as capillary waves do.
float ringsDr(float r, float footprint) {
  float inner = smoothstep(0.36, 0.75, r);
  if (inner <= 0.0) return 0.0;

  float g = 0.0;
  for (int i = 0; i < 5; i++) {
    float age = uTau - uSources[i].x;
    float strength = uSources[i].y;
    if (age <= 0.0 || strength <= 0.0) continue;

    float s = 0.2 + 1.35 * age - r;
    if (s <= 0.0) continue;

    float lam = 0.065 + 0.15 * s;
    float phase = (2.0 * PI / 0.15) * log(1.0 + 0.15 * s / 0.065);

    float env = smoothstep(0.0, 0.3, s) * (1.0 - smoothstep(1.5, 2.6, s));
    env *= mix(0.35, 1.0, smoothstep(0.0, 1.0, s));
    env *= exp(-0.42 * age);

    // Fade ripples thinner than a few pixels instead of letting them alias.
    float aa = smoothstep(1.2, 3.5, lam / footprint);
    g -= strength * 0.42 * env * aa * cos(phase);
  }
  return g * inner;
}

vec2 ambientGrad(vec2 p) {
  vec2 g = vec2(0.8, 0.6) * cos(dot(p, vec2(0.8, 0.6)) * 1.7 + uTime * 0.5) * 0.012;
  g += vec2(-0.5, 0.86) * cos(dot(p, vec2(-0.5, 0.86)) * 2.9 - uTime * 0.7) * 0.008;
  g += vec2(0.2, -0.98) * cos(dot(p, vec2(0.2, -0.98)) * 4.6 + uTime * 0.9) * 0.005;
  return g;
}

vec3 waterNormal(vec3 p, float footprint) {
  float r = length(p.xz);
  vec2 rhat = p.xz / max(r, 1e-4);
  vec2 grad = rhat * (macroDr(r) + ringsDr(r, footprint)) + ambientGrad(p.xz);
  return normalize(vec3(-grad.x, 1.0, -grad.y));
}

/* ── Drop, jet and droplets ──────────────────────────── */

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float dObjects(vec3 p) {
  float d = 1e3;
  for (int i = 0; i < 6; i++) {
    vec2 drop = uDrops[i];
    if (drop.y > 0.0) {
      d = min(d, length(p - vec3(0.0, drop.x, 0.0)) - drop.y);
    }
  }
  if (uStem.w > 0.5) {
    float y0 = uMacro.x - 0.12;
    float h = clamp((p.y - y0) / (uStem.x - y0), 0.0, 1.0);
    float ds = length(p - vec3(0.0, mix(y0, uStem.x, h), 0.0)) -
      mix(uStem.y, uStem.z, h);
    d = smin(d, ds, 0.05);
  }
  return d;
}

float mapCore(vec3 p) {
  float dw = (p.y - macroH(length(p.xz))) * 0.72;
  return smin(dw, dObjects(p), 0.085);
}

vec3 coreNormal(vec3 p) {
  const vec2 k = vec2(1.0, -1.0);
  const float e = 0.002;
  return normalize(
    k.xyy * mapCore(p + k.xyy * e) +
    k.yyx * mapCore(p + k.yyx * e) +
    k.yxy * mapCore(p + k.yxy * e) +
    k.xxx * mapCore(p + k.xxx * e)
  );
}

/* ── Shading ─────────────────────────────────────────── */

// A drop is a ball lens: it shows the world upside down, wrapped in a
// mirror-like rim.
vec3 shadeLiquid(vec3 n, vec3 rd) {
  float cosi = clamp(dot(-rd, n), 0.0, 1.0);
  float fres = 0.04 + 0.96 * pow(1.0 - cosi, 5.0);
  vec3 refl = reflect(rd, n);

  vec3 d1 = refract(rd, n, 0.752);
  vec3 n2 = reflect(n, d1);
  vec3 d2 = refract(d1, -n2, 1.33);
  if (dot(d2, d2) < 0.5) d2 = reflect(d1, -n2);

  vec3 col = worldEnv(d2) * vec3(0.90, 0.96, 1.0) * (1.0 - fres);
  col += worldEnv(refl) * fres;

  vec3 key = normalize(vec3(-0.25, 0.80, 0.55));
  col += vec3(6.0) * pow(max(dot(refl, key), 0.0), 320.0);
  return col;
}

float sphIntersect(vec3 ro, vec3 rd, float cy, float rad) {
  vec3 oc = ro - vec3(0.0, cy, 0.0);
  float b = dot(oc, rd);
  float h = b * b - dot(oc, oc) + rad * rad;
  if (h < 0.0) return -1.0;
  return -b - sqrt(h);
}

// Droplets hanging over the surface show up in its reflection.
vec3 reflectDrops(vec3 p, vec3 dir, vec3 base) {
  if (uCoreActive < 0.5) return base;
  float perp = abs(p.x * dir.z - p.z * dir.x) / max(length(dir.xz), 1e-4);
  if (perp > 0.14) return base;

  float best = 1e9;
  vec2 hit = vec2(0.0);
  for (int i = 0; i < 6; i++) {
    vec2 drop = uDrops[i];
    if (drop.y <= 0.0 || drop.x <= 0.0) continue;
    float t = sphIntersect(p, dir, drop.x, drop.y);
    if (t > 0.0 && t < best) {
      best = t;
      hit = drop;
    }
  }
  if (best > 1e8) return base;

  vec3 q = p + dir * best;
  return shadeLiquid((q - vec3(0.0, hit.x, 0.0)) / hit.y, dir);
}

vec3 shadeWater(vec3 p, vec3 n, vec3 rd, float blur) {
  float cosi = clamp(dot(-rd, n), 0.0, 1.0);
  float fres = 0.06 + 0.94 * pow(1.0 - cosi, 3.5);
  vec3 refl = reflect(rd, n);
  refl.y = abs(refl.y);
  vec3 mirror = reflectDrops(p, refl, skyEnv(refl, blur));
  return mix(BODY, mirror, fres);
}

vec2 cylinder(vec3 ro, vec3 rd, float radius) {
  float a = dot(rd.xz, rd.xz);
  float b = dot(ro.xz, rd.xz);
  float h = b * b - a * (dot(ro.xz, ro.xz) - radius * radius);
  if (h < 0.0 || a < 1e-6) return vec2(1.0, -1.0);
  h = sqrt(h);
  return vec2((-b - h) / a, (-b + h) / a);
}

vec3 aces(vec3 x) {
  return clamp(
    (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14),
    0.0,
    1.0
  );
}

void main() {
  // Low camera looking across the surface. Narrow screens pitch down and
  // widen so the whole impact still fits.
  float aspect = uRes.x / uRes.y;
  float tanV = max(0.27, 0.21 / aspect);
  float pitch = max(0.310, atan(tanV) + 0.05);
  float dist = 5.46 * mix(1.06, 0.965, uDolly);
  vec3 fwd = vec3(0.0, -sin(pitch), -cos(pitch));
  vec3 up = vec3(0.0, cos(pitch), -sin(pitch));
  vec3 ro = vec3(0.0, 0.34, 0.0) - fwd * dist;
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rd = normalize(
    fwd + vec3(1.0, 0.0, 0.0) * ndc.x * tanV * aspect + up * ndc.y * tanV
  );
  float px = 2.0 * tanV / uRes.y;
  gBoxLow = min(sin(pitch + atan(tanV)) + 0.10, 0.90);

  vec3 col = HAZE;

  if (rd.y < -0.003) {
    // 1. Water surface. Only the crater zone needs a real march.
    float tWater = -ro.y / rd.y;

    if (uMacro.z > 0.006) {
      vec2 span = cylinder(ro, rd, R_MID);
      float tA = max(span.x, (uMacro.z - ro.y) / rd.y);
      float tBottom = (-uMacro.z - ro.y) / rd.y;
      float tB = min(span.y, tBottom);
      if (span.y > 0.0 && tA < tB) {
        float t = tA;
        float gap = 0.0;
        bool inside = true;
        float denom = 0.95 * length(rd.xz) - rd.y;
        for (int i = 0; i < 44; i++) {
          vec3 q = ro + rd * t;
          gap = q.y - macroH(length(q.xz));
          if (gap < 0.0008) break;
          // The floor on the step keeps rays that skim a crest moving.
          t += max(gap / denom, 0.004);
          if (t > tB) {
            inside = false;
            break;
          }
        }
        // Rays that leave through the side carry on to the calm plane.
        if (inside) {
          tWater = min(t + max(gap, 0.0) / max(-rd.y, 0.05), tB);
        }
      }
    }

    // 2. Drop, jet and droplets: sphere traced inside a thin column.
    bool coreHit = false;
    float tCore = tWater;
    float nearRatio = 1e3;
    float tNear = 0.0;

    if (uCoreActive > 0.5) {
      vec2 span = cylinder(ro, rd, R_CORE);
      float t0 = max(max(span.x, (uCoreTop - ro.y) / rd.y), 0.0);
      float t1 = min(span.y, tWater + 0.03);
      if (span.y > 0.0 && t0 < t1) {
        float t = t0;
        for (int i = 0; i < 56; i++) {
          float d = mapCore(ro + rd * t);
          if (d < 0.0012) {
            coreHit = true;
            break;
          }
          float ratio = d / (t * px);
          if (ratio < nearRatio) {
            nearRatio = ratio;
            tNear = t;
          }
          t += d * 0.9;
          if (t > t1) break;
        }
        if (coreHit) tCore = t;
      }
    }

    float tHit = coreHit ? tCore : tWater;
    float blur = clamp((tHit - 7.0) * 0.012, 0.0, 0.10) +
      clamp((4.6 - tHit) * 0.05, 0.0, 0.08);

    if (coreHit) {
      vec3 p = ro + rd * tCore;
      vec3 n = coreNormal(p);
      float liquid = 1.0 - smoothstep(0.004, 0.07, dObjects(p));
      vec2 amb = ambientGrad(p.xz);
      n = normalize(n + (1.0 - liquid) * vec3(-amb.x, 0.0, -amb.y));
      col = mix(shadeWater(p, n, rd, blur), shadeLiquid(n, rd), liquid);
    } else {
      vec3 p = ro + rd * tWater;
      float footprint = tWater * px / max(-rd.y, 0.03);
      col = shadeWater(p, waterNormal(p, footprint), rd, blur);

      // Feather droplet silhouettes that this ray only grazed.
      if (nearRatio < 1.2) {
        vec3 pn = ro + rd * tNear;
        float liquid = 1.0 - smoothstep(0.004, 0.07, dObjects(pn));
        float cover = (1.0 - smoothstep(0.0, 1.2, nearRatio)) * liquid;
        if (cover > 0.01) {
          col = mix(col, shadeLiquid(coreNormal(pn), rd), cover);
        }
      }
    }

    float fog = 1.0 - exp(-max(tHit - 8.0, 0.0) * 0.03);
    col = mix(col, HAZE, fog);
  }

  col = aces(col * 1.85 * uExposure);
  col = pow(col, vec3(0.4545));

  float edge = length((vUv - 0.5) * vec2(1.0, 1.1));
  col *= 1.0 - 0.5 * smoothstep(0.28, 0.80, edge);
  col += (hash12(gl_FragCoord.xy + uTime * 61.0) - 0.5) * 0.016;

  // ── Circular reveal window (reference: portfolio through the splash) ──
  // Screen-space circle around the impact; inside → transparent so the
  // mounted DOM shows through with a refractive chromatic rim.
  float revealAspect = uRes.x / max(uRes.y, 1.0);
  vec2 revealUv = (vUv - 0.5) * vec2(revealAspect, 1.0);
  float revealDist = length(revealUv);

  float rim = exp(
    -pow(abs(revealDist - uRevealRadius), 2.0) /
      max(uRevealWidth * uRevealWidth * 2.2, 1e-5)
  );
  float rim2 = exp(
    -pow(abs(revealDist - uRevealRadius * 0.78), 2.0) /
      max(uRevealWidth * 1.6, 1e-5)
  );
  float rings = (rim + rim2 * 0.4) * uRevealStrength;

  // Specular water rim + subtle RGB fringe
  col += vec3(0.62, 0.82, 1.0) * rings;
  col.r += rings * 0.12;
  col.b += rings * 0.08;

  float inside = 1.0 - smoothstep(
    uRevealRadius - uRevealWidth,
    uRevealRadius + uRevealWidth * 0.4,
    revealDist
  );
  float reveal = inside * step(0.001, uRevealRadius);
  float alpha = uCurtainAlpha * (1.0 - reveal);

  // Fully open centre: drop the fragment so the DOM reads crisp (no dark film).
  if (alpha < 0.004) discard;

  gl_FragColor = vec4(col, max(alpha, 0.0));
}
`;
