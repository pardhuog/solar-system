import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat } from 'three';

/** Radial ring profile: distances in km from the planet centre. */
interface Band {
  from: number;
  to: number;
  color: [number, number, number];
  opacity: number;
  structure?: number;
}

export interface RingSystem {
  inner: number; // planet radii
  outer: number;
  texture: DataTexture;
}

function hash(n: number) {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x: number) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
}

function build(planetKm: number, innerKm: number, outerKm: number, bands: Band[], gain = 1): RingSystem {
  const N = 4096;
  const data = new Uint8Array(N * 4);
  const texel = (outerKm - innerKm) / N;
  for (let i = 0; i < N; i++) {
    const km = innerKm + (i + 0.5) * texel;
    let r = 0, g = 0, b = 0, a = 0;
    for (const band of bands) {
      // coverage of this texel by the band (keeps narrow ringlets visible)
      const cover = Math.max(0, Math.min(km + texel / 2, band.to) - Math.max(km - texel / 2, band.from)) / texel;
      if (cover <= 0) continue;
      const s = band.structure ?? 0;
      const n = noise(km / 610) * 0.5 + noise(km / 140) * 0.32 + noise(km / 37) * 0.18;
      const o = Math.max(0, Math.min(1, band.opacity * (1 + s * (n - 0.5) * 2.4))) * cover;
      const shade = 1 + s * (noise(km / 260 + 9) - 0.5) * 0.5;
      r = band.color[0] * shade;
      g = band.color[1] * shade;
      b = band.color[2] * shade;
      a = o;
    }
    data.set([Math.min(255, r), Math.min(255, g), Math.min(255, b), Math.min(255, a * gain * 255)], i * 4);
  }
  const texture = new DataTexture(data, N, 1, RGBAFormat);
  texture.magFilter = LinearFilter;
  // mipmaps and anisotropy keep fine ringlets from shimmering at a distance
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 16;
  texture.needsUpdate = true;
  return { inner: innerKm / planetKm, outer: outerKm / planetKm, texture };
}

export const SATURN_RING_PARTS: { name: string; from: number; to: number }[] = [
  { name: 'D ring', from: 66900, to: 74510 },
  { name: 'C ring', from: 74658, to: 92000 },
  { name: 'B ring', from: 92000, to: 117580 },
  { name: 'Cassini Division', from: 117580, to: 122170 },
  { name: 'A ring (with Encke Gap)', from: 122170, to: 136775 },
  { name: 'F ring', from: 139900, to: 140500 },
];

export function saturnRings(): RingSystem {
  return build(58232, 66900, 140600, [
    { from: 66900, to: 74510, color: [120, 108, 95], opacity: 0.04, structure: 0.8 },
    { from: 74658, to: 92000, color: [138, 120, 102], opacity: 0.2, structure: 0.7 },
    { from: 77800, to: 77900, color: [20, 18, 16], opacity: 0.02 },
    { from: 87350, to: 87620, color: [30, 25, 20], opacity: 0.02 },
    { from: 92000, to: 99000, color: [190, 165, 128], opacity: 0.66, structure: 0.55 },
    { from: 99000, to: 110000, color: [236, 215, 176], opacity: 0.95, structure: 0.35 },
    { from: 110000, to: 117580, color: [218, 198, 162], opacity: 0.86, structure: 0.45 },
    { from: 117580, to: 122170, color: [112, 100, 90], opacity: 0.09, structure: 0.8 },
    { from: 117680, to: 117930, color: [10, 8, 6], opacity: 0.0 },
    { from: 122170, to: 133410, color: [204, 190, 164], opacity: 0.66, structure: 0.35 },
    { from: 133410, to: 133745, color: [40, 36, 30], opacity: 0.02 },
    { from: 133745, to: 136485, color: [198, 184, 158], opacity: 0.6, structure: 0.3 },
    { from: 136485, to: 136530, color: [10, 8, 6], opacity: 0.0 },
    { from: 136530, to: 136775, color: [194, 180, 154], opacity: 0.55 },
    { from: 140100, to: 140320, color: [215, 205, 190], opacity: 0.45 },
  ]);
}

export function uranusRings(): RingSystem {
  const c: [number, number, number] = [150, 158, 165];
  const thin = (km: number, w: number, opacity: number): Band => ({ from: km - w / 2, to: km + w / 2, color: c, opacity });
  return build(25362, 41000, 52000, [
    thin(41837, 60, 0.35), thin(42234, 70, 0.3), thin(42571, 70, 0.3), thin(44718, 110, 0.42), thin(45661, 110, 0.4),
    thin(47176, 60, 0.3), thin(47627, 70, 0.34), thin(48300, 80, 0.36), thin(51149, 260, 0.62),
  ]);
}

export function haumeaRing(): RingSystem {
  return build(800, 2200, 2360, [{ from: 2252, to: 2322, color: [150, 150, 156], opacity: 0.22 }]);
}
