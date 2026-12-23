import { Vector3 } from 'three';

/**
 * Keplerian elements on the J2000 ecliptic.
 * Planets: JPL "Approximate Positions of the Planets" mean elements.
 * Dwarf planets and comets: rounded osculating elements (approximate positions).
 */
export interface Elements {
  a: number; // AU
  e: number;
  i: number; // deg
  node: number; // longitude of ascending node, deg
  peri: number; // longitude of perihelion (node + argument), deg
  L0: number; // mean longitude at J2000, deg
  rate: number; // deg per day
}

const D2R = Math.PI / 180;

export function solveKepler(M: number, e: number): number {
  let m = M % (Math.PI * 2);
  if (m > Math.PI) m -= Math.PI * 2;
  if (m < -Math.PI) m += Math.PI * 2;
  let E = e > 0.8 ? Math.PI * Math.sign(m || 1) : m + e * Math.sin(m);
  for (let k = 0; k < 30; k++) {
    const d = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-9) break;
  }
  return E;
}

/** Ecliptic (x, y, z) mapped to three.js coordinates (x, z, -y): ecliptic north is +Y. */
export function eclipticToScene(x: number, y: number, z: number, out = new Vector3()): Vector3 {
  return out.set(x, z, -y);
}

export function positionFromE(el: Elements, E: number, out = new Vector3()): Vector3 {
  const xo = el.a * (Math.cos(E) - el.e);
  const yo = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E);
  const w = (el.peri - el.node) * D2R;
  const O = el.node * D2R;
  const I = el.i * D2R;
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(I), sI = Math.sin(I);
  const x = (cw * cO - sw * sO * cI) * xo + (-sw * cO - cw * sO * cI) * yo;
  const y = (cw * sO + sw * cO * cI) * xo + (-sw * sO + cw * cO * cI) * yo;
  const z = sw * sI * xo + cw * sI * yo;
  return eclipticToScene(x, y, z, out);
}

/** Heliocentric position in AU (three.js axes). */
export function keplerPosition(el: Elements, days: number, out = new Vector3()): Vector3 {
  const M = (el.L0 + el.rate * days - el.peri) * D2R;
  return positionFromE(el, solveKepler(M, el.e), out);
}

/**
 * Geocentric Moon position (km, J2000 ecliptic, three.js axes) from the leading terms
 * of the lunar theory in Meeus, "Astronomical Algorithms" (accuracy of a few tenths of a degree).
 */
export function earthMoonPosition(days: number, out = new Vector3()): Vector3 {
  const T = days / 36525;
  const Lp = 218.316 + 13.176396 * days;
  const M = (134.963 + 13.064993 * days) * D2R;
  const F = (93.272 + 13.22935 * days) * D2R;
  const D = (297.85 + 12.190749 * days) * D2R;
  const Ms = (357.529 + 0.9856003 * days) * D2R;
  const lon =
    (Lp +
      6.289 * Math.sin(M) +
      1.274 * Math.sin(2 * D - M) +
      0.658 * Math.sin(2 * D) +
      0.214 * Math.sin(2 * M) -
      0.186 * Math.sin(Ms) -
      0.114 * Math.sin(2 * F) -
      1.397 * T) * // precession: equinox of date -> J2000
    D2R;
  const lat =
    (5.128 * Math.sin(F) +
      0.281 * Math.sin(M + F) +
      0.278 * Math.sin(M - F) +
      0.173 * Math.sin(2 * D - F)) *
    D2R;
  const r = 385001 - 20905 * Math.cos(M) - 3699 * Math.cos(2 * D - M) - 2956 * Math.cos(2 * D);
  const c = Math.cos(lat);
  return eclipticToScene(r * c * Math.cos(lon), r * c * Math.sin(lon), r * Math.sin(lat), out);
}

/** Unit vector for a direction given by ecliptic longitude/latitude in degrees. */
export function eclipticDirection(lonDeg: number, latDeg: number): Vector3 {
  const lon = lonDeg * D2R, lat = latDeg * D2R;
  return eclipticToScene(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat));
}

/** J2000 equatorial (RA hours, Dec degrees) to a three.js ecliptic unit vector. */
export function equatorialDirection(raHours: number, decDeg: number): Vector3 {
  const ra = raHours * 15 * D2R, dec = decDeg * D2R, eps = 23.4393 * D2R;
  const x = Math.cos(dec) * Math.cos(ra);
  const y = Math.cos(dec) * Math.sin(ra);
  const z = Math.sin(dec);
  return eclipticToScene(x, y * Math.cos(eps) + z * Math.sin(eps), -y * Math.sin(eps) + z * Math.cos(eps));
}
