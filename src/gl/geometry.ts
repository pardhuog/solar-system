import { BufferGeometry, IcosahedronGeometry, SphereGeometry, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SimplexNoise } from 'three/examples/jsm/math/SimplexNoise.js';

/** Shared unit spheres used as discrete levels of detail. */
export const SPHERE_LODS = [new SphereGeometry(1, 32, 16), new SphereGeometry(1, 72, 36), new SphereGeometry(1, 192, 96)];

/** Pick a level of detail from the on-screen radius in pixels. */
export const lodFor = (pixelRadius: number) => (pixelRadius < 14 ? 0 : pixelRadius < 110 ? 1 : 2);

function seeded(seed: number) {
  let s = seed * 16807 + 1;
  return { random: () => (s = (s * 16807) % 2147483647) / 2147483647 };
}

/** Irregular, non-spherical body (small moons, comet nuclei). Keeps equirectangular UVs. */
export function irregularGeometry(seed: number, roughness = 0.28, stretch: [number, number, number] = [1.25, 0.85, 1]): BufferGeometry {
  const g = new SphereGeometry(1, 96, 64);
  const noise = new SimplexNoise(seeded(seed));
  const p = g.attributes.position;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = noise.noise3d(v.x * 1.1, v.y * 1.1, v.z * 1.1) + 0.2 * noise.noise3d(v.x * 2.6, v.y * 2.6, v.z * 2.6) + 0.03 * noise.noise3d(v.x * 7, v.y * 7, v.z * 7);
    v.multiplyScalar(1 + n * roughness);
    p.setXYZ(i, v.x * stretch[0], v.y * stretch[1], v.z * stretch[2]);
  }
  g.computeVertexNormals();
  return g;
}

/** Low-poly lumpy rocks for instancing. Shared vertices give them smooth shading. */
export function rockGeometry(seed: number, detail = 1, roughness = 1): BufferGeometry {
  const source = new IcosahedronGeometry(1, detail);
  source.deleteAttribute('normal');
  source.deleteAttribute('uv');
  const g = mergeVertices(source, 1e-3);
  const noise = new SimplexNoise(seeded(seed));
  const p = g.attributes.position;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = 1 + roughness * (0.4 * noise.noise3d(v.x * 1.3, v.y * 1.3, v.z * 1.3) + 0.16 * noise.noise3d(v.x * 3, v.y * 3, v.z * 3));
    v.multiplyScalar(n);
    p.setXYZ(i, v.x, v.y * 0.75, v.z);
  }
  g.computeVertexNormals();
  return g;
}
