import { Vector3, Vector4, type IUniform } from "three";

/** How much further down than its light the page lies: the camera comes to rest
 *  at the bottom, but the page is lit as if it were just below the surface. */
export const DEEP = 20;
/** Where the sand is. */
export const BOTTOM = -2.4 - DEEP - 2.1;

/**
 * What every shader of the water world reads alike. Set once a frame, see
 * DiveEffects.tsx, and shared by reference, so the water, the rock, the diver
 * and the bubbles can never disagree.
 */
export const sea = {
  /** Seconds at the pace of the scene: in slow motion the waves are slow too. */
  uTime: { value: 0 },
  /** How much of the daylight the depth takes: 1 in the dive, 0 on the page. */
  uGloom: { value: 1 },
  /** The light at the bottom: where it is, and how strongly it shines. */
  uOrb: { value: new Vector4(0, -24, -18, 0) },
  /** Where on the screen that light opens the page, and how far it has got. */
  uFound: { value: new Vector3(0, 0, -1) },
  /** The diver's torch: the lamp and how bright it is, and where it points. */
  uTorch: { value: new Vector4(0, 9, 0, 0) },
  uTorchWay: { value: new Vector3(0, -1, 0) },
};

/** A material declared in JSX gets copies of its uniforms. This hands it the
 *  shared ones back. */
export const share = (uniforms: Record<string, IUniform>) => Object.assign(uniforms, sea);
