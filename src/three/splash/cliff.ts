import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Points,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  Vector3,
  type DataTexture,
  type PerspectiveCamera,
  type Texture,
} from "three";
import { lightGraphics } from "@/surge/surgePass";
import { cliffFragment, cliffVertex, surfFragment, surfVertex } from "../shaders/cliffShaders";
import { BEADS } from "./crown";
import { LEDGE } from "./diverMotion";
import { sea } from "./sea";
import { INSET, readShore, spread, type Landing } from "./shore";

/** Turned-over copies of the cliff and the diver, seen only by the water. */
export const MIRROR_LAYER = 1;

/**
 * The cliff: public/models/cliff.glb. The shape was made for this site; its
 * surface is "Rock Boulder Dry" from Poly Haven (CC0 1.0). The file carries two
 * images: the surface (normal in rg, tone in b) and a map of the distance to the
 * rock along the waterline, for the waves that break on it.
 */
const MODEL_LEDGE = new Vector3(-2.9, 3.12, 0.95);
/** Moves the model so its ledge is under the diver's feet. */
const SHIFT = LEDGE.clone().sub(MODEL_LEDGE);
/** The corner of the shore map, world x and z. In the model its picture starts
 *  at x -12, z -6. */
const CORNER = new Vector2(-12 + SHIFT.x - INSET.x, -6 + SHIFT.z - INSET.y);

/** Where the calm view is from. No need to break waves where it cannot see. */
const VIEWER = { x: -1.45, z: 7.6 };

/** White water flung up wherever a wave breaks on the rock. */
function surfSpray(landings: Landing[], count: number) {
  const seen = landings.filter(([x, z, outX, outZ]) => {
    const away = Math.hypot(VIEWER.x - x, VIEWER.z - z);
    return away < 13 && ((VIEWER.x - x) * outX + (VIEWER.z - z) * outZ) / away > -0.1;
  });
  const places = spread(seen, 22);
  const where = new Float32Array(count * 4);
  const chance = new Float32Array(count * 4);
  let seed = 90533;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) {
    where.set(places[Math.floor(random() * places.length)] ?? [0, 0, 1, 0], i * 4);
    chance.set([random(), random(), random(), random()], i * 4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("place", new BufferAttribute(where, 4));
  geometry.setAttribute("chance", new BufferAttribute(chance, 4));
  geometry.setDrawRange(0, places.length ? count : 0);
  return geometry;
}

export type Cliff = {
  group: Group;
  shore: Texture;
  /** World x and z of the corner of the shore map, see shore.ts. */
  shoreOrigin: Vector2;
  show: (visible: boolean) => void;
  update: (age: number, camera: PerspectiveCamera, pixels: Vector2) => void;
  dispose: () => void;
};

/** Resolves to null when the model cannot be used; the water drop then falls. */
export async function loadCliff(wind: DataTexture): Promise<Cliff | null> {
  try {
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const { scene } = await new GLTFLoader().loadAsync("/models/cliff.glb");
    const rock = scene.getObjectByName("Cliff");
    if (!(rock instanceof Mesh) || !(rock.material instanceof MeshStandardMaterial)) return null;
    const imported = rock.material;
    const { normalMap: surface, aoMap: picture } = imported;
    if (!surface || !picture) return null;
    surface.wrapS = surface.wrapT = RepeatWrapping;
    surface.anisotropy = 4;
    const shore = readShore(picture.image as CanvasImageSource, CORNER);
    if (!shore) return null;

    const uniforms = {
      ...sea,
      uWind: { value: wind },
      uRock: { value: surface },
      uAge: { value: -2 },
      uHits: { value: BEADS.hits },
      uPixels: { value: new Vector2() },
      uLens: { value: new Vector2() },
    };
    const make = (defines: Record<string, number>) => new ShaderMaterial({
      defines, uniforms, vertexShader: cliffVertex, fragmentShader: cliffFragment,
      transparent: true, toneMapped: false,
    });
    const materials = [make({ WAVES: 6 }), make({ WAVES: 6, MIRROR: 1 })];
    rock.material = materials[0];
    rock.renderOrder = -0.5;
    rock.frustumCulled = false;
    const mirror = new Mesh(rock.geometry, materials[1]);
    mirror.position.copy(rock.position);
    mirror.scale.copy(rock.scale);
    mirror.frustumCulled = false;
    mirror.layers.set(MIRROR_LAYER);
    // Turning it over also turns its triangles inside out.
    materials[1].side = BackSide;
    const sprayMaterial = new ShaderMaterial({
      uniforms, vertexShader: surfVertex, fragmentShader: surfFragment,
      transparent: true, depthWrite: false, toneMapped: false,
    });
    const spray = new Points(surfSpray(shore.landings, lightGraphics() ? 900 : 3600), sprayMaterial);
    spray.frustumCulled = false;
    spray.renderOrder = 0.5;
    const group = new Group();
    group.add(rock, mirror, spray);
    group.position.copy(SHIFT);

    return {
      group,
      shore: shore.map,
      shoreOrigin: CORNER,
      show(visible) {
        group.visible = visible;
      },
      update(age, camera, pixels) {
        const lens = camera.projectionMatrixInverse.elements;
        uniforms.uAge.value = age;
        spray.visible = age < 0.6;
        uniforms.uPixels.value.copy(pixels);
        uniforms.uLens.value.set(lens[0], lens[5]);
      },
      dispose() {
        rock.geometry.dispose();
        spray.geometry.dispose();
        surface.dispose();
        picture.dispose();
        shore.map.dispose();
        imported.dispose();
        sprayMaterial.dispose();
        materials.forEach((material) => material.dispose());
      },
    };
  } catch {
    return null;
  }
}
