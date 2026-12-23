import * as THREE from "three";

// A repeatable two-channel noise tile for every water shader. Mips filter the
// finest ripples at grazing angles without extra per-frame simulation passes.
export function createWindNoise() {
  const size = 128;
  const data = new Uint8Array(size * size * 2);
  let seed = 149;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647;
    data[i] = seed >>> 23;
  }
  const noise = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = THREE.LinearFilter;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  return noise;
}
