/** 1 astronomical unit = 1000 scene units in Scientific Scale. */
export const AU_KM = 149_597_870.7;
export const AU_UNITS = 1000;
export const KM_PER_UNIT = AU_KM / AU_UNITS;
export const SUN_RADIUS_KM = 695_700;
export const SUN_VISUAL_RADIUS = 12;

/** Visual Exploration compresses heliocentric distance. Keep in sync with the belt shader. */
export const VISUAL_DIST = { offset: 22, gain: 38, power: 0.62 };

export function visualDistance(au: number): number {
  return VISUAL_DIST.offset + VISUAL_DIST.gain * Math.pow(Math.max(au, 0), VISUAL_DIST.power);
}

export function heliocentricToScene(au: number, scientific: boolean): number {
  return scientific ? au * AU_UNITS : visualDistance(au);
}
