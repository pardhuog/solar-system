import { Vector3 } from 'three';

/** Uniform objects shared by reference across materials and updated once per frame. */
export const shared = {
  uTime: { value: 0 },
  uSunPos: { value: new Vector3() },
  /** Pixels per unit at distance 1: converts world sizes to gl_PointSize. */
  uPixelScale: { value: 1000 },
};

/** 0..1 brightness of Earth's daytime sky around the camera; hides the stars, as real daylight does. */
export const daylight = { value: 0 };

/** Characteristic viewing distance, maintained by the camera rig. */
export const cameraScale = { value: 100, free: false };

/** 0..1 white-out used when the camera passes through Earth's clouds. */
export const veil = { value: 0 };
