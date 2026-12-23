import { Vector3 } from 'three';
import { clock, jumpTo } from '../sim/clock';
import { body, poleFrames, spinAt } from '../sim/world';
import { useStore, type EventId } from '../state/store';
import { veil } from '../scene/shared';

export interface Shot {
  /** Camera position relative to the focused body. */
  position: Vector3;
  /** Look-at point relative to the focused body. */
  look: Vector3;
  /** Which way is up at the end of the roll, and how far the camera has rolled toward it (0..1). */
  up: Vector3;
  roll: number;
}

export interface EventScript {
  title: string;
  blurb: string;
  focus: string;
  setup?: () => void;
  /** Scripted camera; when absent the viewer can orbit freely around `framing`. */
  shot?: (t: number, out: Shot) => void;
  framing?: () => { dir: Vector3; dist: number };
  tick?: (t: number) => string;
}

const Y = new Vector3(0, 1, 0);
const utc = (y: number, m: number, d: number, h: number, min: number) => new Date(Date.UTC(y, m - 1, d, h, min));
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** Direction from a body to the Sun, turned sideways and raised (degrees). */
export function litDirection(id: string, azimuth: number, elevation: number, out = new Vector3()): Vector3 {
  out.copy(body(id).position).negate();
  if (out.lengthSq() === 0) out.set(0.4, 0, 1);
  out.y = 0;
  out.normalize().applyAxisAngle(Y, (azimuth * Math.PI) / 180);
  const e = (elevation * Math.PI) / 180;
  return out.multiplyScalar(Math.cos(e)).setY(Math.sin(e)).normalize();
}

/** Smoothly interpolated keyframes: [time, ...values]. */
function track(keys: number[][], t: number): number[] {
  if (t <= keys[0][0]) return keys[0].slice(1);
  const last = keys[keys.length - 1];
  if (t >= last[0]) return last.slice(1);
  let i = 0;
  while (t > keys[i + 1][0]) i++;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(keys.length - 1, i + 2)];
  const h = k2[0] - k1[0], u = (t - k1[0]) / h;
  return k1.slice(1).map((_, j) => {
    const n = j + 1;
    const m1 = i === 0 ? 0 : ((k2[n] - k0[n]) / (k2[0] - k0[0])) * h;
    const m2 = i + 2 >= keys.length ? 0 : ((k3[n] - k1[n]) / (k3[0] - k1[0])) * h;
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * k1[n] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * k2[n] + (u3 - u2) * m2;
  });
}

function loopWindow(start: Date, end: Date) {
  const days = (d: Date) => (d.getTime() - Date.UTC(2000, 0, 1, 12)) / 86400000;
  if (clock.days > days(end) || clock.days < days(start) - 0.001) jumpTo(start);
}

const caption = (list: [number, string][], t: number) => list.reduce((c, [at, text]) => (t >= at ? text : c), list[0][1]);

const SOLAR: [Date, Date] = [utc(2027, 8, 2, 7, 40), utc(2027, 8, 2, 12, 35)];
const LUNAR: [Date, Date] = [utc(2026, 3, 3, 8, 50), utc(2026, 3, 3, 14, 15)];

// time, camera (r, azimuth°, height), look (r, azimuth°, height) in Saturn radii
const SATURN_PATH = [
  [0, 7.5, -62, 2.6, 0, 0, 0],
  [7, 3.7, -40, 0.75, 1.2, 0, 0],
  [13, 2.52, -14, 0.09, 1.75, 34, 0],
  [20, 2.24, 14, 0.030, 1.9, 58, 0.0],
  [27, 2.04, 36, 0.026, 1.75, 80, 0.0],
  [34, 1.78, 56, 0.028, 1.5, 98, 0.0],
  [41, 1.45, 72, 0.055, 1.0, 118, 0.05],
  [49, 2.9, 86, 0.85, 0.2, 60, 0],
  [58, 5.2, 96, 1.9, 0, 0, 0],
];

const EARTH_PATH = [
  // time, distance (radii), azimuth from the Sun, horizon blend
  [0, 42, 62, 0],
  [7, 5.5, 50, 0],
  [12, 1.55, 38, 0],
  [15.5, 1.035, 34, 0.12],
  [18, 1.0085, 32, 0.45],
  [20, 1.0050, 30, 0.8],
  [24, 1.0052, 24, 0.9],
  [27, 1.0090, 18, 0.9],
  [31, 1.055, 6, 0.85],
  [40, 1.16, -22, 0.72],
  [58, 1.24, -58, 0.62],
];

/** Altitude is interpolated logarithmically, so the path can never dip below the surface. */
const EARTH_TRACK = EARTH_PATH.map(([t, d, az, k]) => [t, Math.log(d - 1), az, k]);

const tmp = new Vector3();
const dir = new Vector3();

export const EVENTS: Record<EventId, EventScript> = {
  solar: {
    title: 'Total solar eclipse',
    blurb: 'The Moon passes between the Sun and Earth, and its shadow sweeps across the globe.',
    focus: 'earth',
    setup: () => {
      jumpTo(SOLAR[0]);
      useStore.setState({ speedIndex: 2 });
    },
    framing: () => ({ dir: litDirection('earth', 34, 13), dist: 13 }),
    tick: () => {
      loopWindow(...SOLAR);
      return 'The real eclipse of 2 August 2027, replayed at 12 minutes per second. The dark core is the umbra (total eclipse); the soft surround is the penumbra. The Moon is drawn closer and larger than in reality.';
    },
  },
  lunar: {
    title: 'Total lunar eclipse',
    blurb: 'Earth’s shadow falls across the full Moon and turns it copper-red.',
    focus: 'moon',
    setup: () => {
      jumpTo(LUNAR[0]);
      useStore.setState({ speedIndex: 2 });
    },
    framing: () => ({ dir: litDirection('moon', 36, 10), dist: 4.1 }),
    tick: () => {
      loopWindow(...LUNAR);
      return 'The real eclipse of 3 March 2026, replayed at 12 minutes per second. Sunlight bent through Earth’s atmosphere gives the shadowed Moon its red colour.';
    },
  },
  saturn: {
    title: 'Saturn ring fly-through',
    blurb: 'Descend to the ring plane and skim across the A ring, Cassini Division, B ring and C ring.',
    focus: 'saturn',
    setup: () => useStore.setState({ speedIndex: 1 }),
    shot: (t, out) => {
      const b = body('saturn');
      const frame = poleFrames.get('saturn')!;
      tmp.copy(b.position).negate().normalize().applyQuaternion(frame.clone().invert());
      const sunAz = Math.atan2(tmp.z, tmp.x);
      const side = Math.sign(tmp.y) || 1; // stay above the sunlit face
      const [r, az, h, lr, laz, lh] = track(SATURN_PATH, t);
      const drift = Math.max(0, t - 58) * 0.02;
      const a = sunAz + (az * Math.PI) / 180 + drift, l = sunAz + (laz * Math.PI) / 180 + drift;
      out.position.set(Math.cos(a) * r, h * side, Math.sin(a) * r).applyQuaternion(frame).multiplyScalar(b.radius);
      out.look.set(Math.cos(l) * lr, lh * side, Math.sin(l) * lr).applyQuaternion(frame).multiplyScalar(b.radius);
      // roll so the lit face of the rings lies below, like ground
      out.up.set(0, side, 0).applyQuaternion(frame);
      out.roll = smooth(t / 9);
    },
    tick: (t) =>
      caption([
        [0, 'Approaching the rings: about 280,000 km across, mostly only tens of metres thick.'],
        [11, 'A ring — crossed by the narrow Encke Gap, kept clear by the small moon Pan.'],
        [22, 'Cassini Division — a sparse 4,600 km region between the A and B rings.'],
        [29, 'B ring — the brightest and densest of the main rings.'],
        [38, 'C ring — faint and translucent, close to the planet.'],
        [47, 'Ring particles are mostly water ice. Those shown here are enlarged for visibility.'],
      ], t),
  },
  jupiter: {
    title: 'Jupiter and the Great Red Spot',
    blurb: 'Dive toward the cloud tops and hover over the largest storm in the Solar System.',
    focus: 'jupiter',
    setup: () => {
      // Choose the moment within the next rotation when the spot faces the Sun.
      const sun = tmp.copy(body('jupiter').position).negate().normalize().clone();
      let best = -2, at = clock.days;
      for (let i = 0; i < 160; i++) {
        const d = clock.days + (i / 160) * 0.4136;
        const dot = surfaceDir(-22, -42, dir).applyQuaternion(spinAt('jupiter', d)).dot(sun);
        if (dot > best) { best = dot; at = d; }
      }
      clock.days = at;
      clock.jumpId++;
      useStore.setState({ speedIndex: 1 });
    },
    shot: (t, out) => {
      const b = body('jupiter');
      const [dist, lat, lon] = track([[0, 9, 14, 20], [8, 4.2, 2, -12], [17, 1.95, -17, -27], [30, 1.62, -24, -31], [48, 1.85, -20, -38], [70, 2.6, -8, -48]], t);
      out.position.copy(surfaceDir(lat, lon, dir).applyQuaternion(b.quaternion)).multiplyScalar(dist * b.radius);
      const k = smooth((t - 6) / 10);
      out.look.copy(surfaceDir(-22, -30, dir).applyQuaternion(b.quaternion)).multiplyScalar(b.radius * 0.96 * k);
    },
    tick: (t) =>
      caption([
        [0, 'Jupiter’s stripes are clouds stretched by jet streams that alternate direction with latitude.'],
        [14, 'The Great Red Spot: an anticyclone wider than Earth, turning once in roughly six days.'],
        [34, 'It has been shrinking for more than a century. Cloud motion here is sped up for visibility.'],
      ], t),
  },
  earth: {
    title: 'Return to Earth',
    blurb: 'Fall from deep space, drop through the clouds and level out above the surface.',
    focus: 'earth',
    setup: () => {
      // Start within the next day, at the hour when the descent crosses Arabia and Africa.
      const over = litDirection('earth', 30, 16, new Vector3());
      let best = -2, at = clock.days;
      for (let i = 0; i < 144; i++) {
        const d = clock.days + i / 144;
        const dot = surfaceDir(18, 38, dir).applyQuaternion(spinAt('earth', d)).dot(over);
        if (dot > best) { best = dot; at = d; }
      }
      clock.days = at;
      clock.jumpId++;
      useStore.setState({ speedIndex: 1 });
    },
    shot: (t, out) => {
      const b = body('earth');
      const [logAltitude, az, k] = track(EARTH_TRACK, t);
      const d = 1 + Math.exp(logAltitude);
      litDirection('earth', az, 16, dir);
      out.position.copy(dir).multiplyScalar(d * b.radius);
      // forward along the direction of travel, blended from "straight down" to "toward the horizon"
      const ahead = tmp.crossVectors(Y, dir).normalize().negate();
      out.look.copy(dir).multiplyScalar(0.985 * k).addScaledVector(ahead, 0.55 * k).multiplyScalar(b.radius);
      // while looking straight down, the direction of travel is up; near the horizon, the sky is
      out.up.copy(dir).multiplyScalar(k + 0.02).addScaledVector(ahead, 1 - k);
      out.roll = smooth((t - 9) / 6);
      veil.value = t > 13 && t < 31 ? Math.exp(-(((d - 1.0085) / 0.0019) ** 2)) * 0.92 : 0;
    },
    tick: (t) =>
      caption([
        [0, 'Home, from about 270,000 km away.'],
        [9, 'The blue rim is sunlight scattered by an atmosphere only about 100 km deep.'],
        [15.5, 'Entering the cloud layer…'],
        [20, 'Below the clouds.'],
        [28, 'Climbing back to orbit, toward the day–night line.'],
      ], t),
  },
  alignment: {
    title: 'Planetary alignment',
    blurb: 'All eight planets drawn into one line. Choose a viewpoint.',
    focus: 'saturn',
    setup: () => useStore.setState({ speedIndex: 3 }),
    framing: () => alignmentFraming('side'),
    tick: () => 'A staged view: the real planets never line up this exactly, and orbital motion is held while it is shown.',
  },
  timetravel: {
    title: 'Solar System time travel',
    blurb: 'Speed up, slow down, reverse or jump to any date from 1800 to 2150.',
    focus: 'sun',
    setup: () => useStore.setState({ speedIndex: 7 }),
    tick: () => 'Positions are calculated from mean orbital elements — a good approximation, not a navigation-grade ephemeris.',
  },
};

function surfaceDir(latDeg: number, lonDeg: number, out: Vector3): Vector3 {
  const la = (latDeg * Math.PI) / 180, lo = (lonDeg * Math.PI) / 180;
  return out.set(Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo));
}

/** The staged line lies at heliocentric longitude 0.6 rad; Saturn sits near its middle. */
export function alignmentFraming(angle: 'side' | 'top' | 'line'): { dir: Vector3; dist: number } {
  const along = new Vector3(Math.cos(0.6), 0, -Math.sin(0.6));
  const across = new Vector3(-along.z, 0, along.x);
  if (angle === 'top') return { dir: new Vector3(0, 1, 0).addScaledVector(across, 0.02).normalize(), dist: 470 };
  if (angle === 'line') return { dir: along.clone().multiplyScalar(-1).addScaledVector(across, 0.34).setY(0.2).normalize(), dist: 235 };
  return { dir: across.clone().addScaledVector(along, -0.5).setY(0.26).normalize(), dist: 450 };
}
