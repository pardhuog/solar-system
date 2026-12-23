import { Matrix4, Quaternion, Vector3 } from 'three';
import { BODIES, BODY, type BodyDef } from '../data/bodies';
import { clock } from './clock';
import { earthMoonPosition, eclipticDirection, keplerPosition } from './ephemeris';
import { AU_KM, KM_PER_UNIT, SUN_RADIUS_KM, SUN_VISUAL_RADIUS, heliocentricToScene } from './scale';

export interface BodyState {
  def: BodyDef;
  /** True scene position in double precision. Rendered position = position − world.origin. */
  position: Vector3;
  radius: number;
  quaternion: Quaternion;
  /** Heliocentric position in AU. */
  helio: Vector3;
  /** Moons: vector from the parent in km (real geometry, used for shadows). */
  rel: Vector3;
  /** Moons: orbit-plane normal. */
  normal: Vector3;
}

export const world = {
  /** Floating origin: keeps the camera near (0,0,0) so tiny, distant bodies do not jitter. */
  origin: new Vector3(),
  bodies: new Map<string, BodyState>(),
  /** 0..1 blend that lines the planets up for the staged alignment view. */
  alignment: 0,
};

for (const def of BODIES) {
  world.bodies.set(def.id, { def, position: new Vector3(), radius: def.visualRadius, quaternion: new Quaternion(), helio: new Vector3(), rel: new Vector3(), normal: new Vector3(0, 1, 0) });
}

export const body = (id: string) => world.bodies.get(id)!;

const D2R = Math.PI / 180;
const Y = new Vector3(0, 1, 0);
const tmpQ = new Quaternion();
const tmpV = new Vector3();
const basis = new Matrix4();
const bx = new Vector3(), by = new Vector3(), bz = new Vector3();

/** Orientation of the equator frame: +Y = spin axis, +X = vernal equinox projected onto the equator. */
export const poleFrames = new Map<string, Quaternion>(
  BODIES.map((def) => {
    by.copy(eclipticDirection(def.pole[0], def.pole[1])).normalize();
    bx.set(1, 0, 0).addScaledVector(by, -by.x).normalize();
    bz.crossVectors(bx, by);
    return [def.id, new Quaternion().setFromRotationMatrix(basis.makeBasis(bx, by, bz))];
  }),
);

/** Phase offsets that cap strobing at very high simulation speeds, then relax back to the true phase. */
const offsets = new Map<string, number>();
let jumpSeen = -1;

function cappedPhase(key: string, exact: number, ratePerDay: number, dDays: number, dt: number, maxPerSecond: number): number {
  let off = offsets.get(key) ?? 0;
  const delta = ratePerDay * dDays;
  const max = maxPerSecond * dt;
  if (Math.abs(delta) > max) {
    off += Math.sign(delta) * max - delta;
    off %= 360;
  } else if (off !== 0 && Math.abs(ratePerDay * dDays) < max * 0.5) {
    if (off > 180) off -= 360;
    if (off < -180) off += 360;
    off *= Math.exp(-dt * 1.5);
    if (Math.abs(off) < 0.01) off = 0;
  }
  offsets.set(key, off);
  return exact + off;
}

/** Exact spin orientation at a given time (no strobing cap). */
export function spinAt(id: string, days: number, out = new Quaternion()): Quaternion {
  const def = BODY[id];
  const rateDeg = id === 'earth' ? 360.98564736629 : (360 * 24) / def.rotationHours;
  const angle = ((id === 'earth' ? 280.46061837 : 0) + rateDeg * days) % 360;
  return out.copy(poleFrames.get(id)!).multiply(tmpQ.setFromAxisAngle(Y, angle * D2R));
}

export function radiusOf(def: BodyDef, scientific: boolean): number {
  if (scientific) return def.radiusKm / KM_PER_UNIT;
  return def.id === 'sun' ? SUN_VISUAL_RADIUS : def.visualRadius;
}

export function updateWorld(dDays: number, dt: number, scientific: boolean) {
  if (jumpSeen !== clock.jumpId) {
    offsets.clear();
    jumpSeen = clock.jumpId;
  }
  const days = clock.days;

  for (const state of world.bodies.values()) {
    const def = state.def;
    state.radius = radiusOf(def, scientific);
    if (def.kind === 'moon') continue;

    if (def.elements) {
      keplerPosition(def.elements, days, state.helio);
      if (def.kind === 'planet' && world.alignment > 0) {
        const lon = Math.atan2(-state.helio.z, state.helio.x);
        let d = 0.6 - lon;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        state.helio.applyAxisAngle(Y, d * world.alignment);
        state.helio.y *= 1 - world.alignment;
      }
      const r = state.helio.length();
      state.position.copy(state.helio).multiplyScalar(heliocentricToScene(r, scientific) / r);
    }

    // Spin
    const rateDeg = def.id === 'earth' ? 360.98564736629 : (360 * 24) / def.rotationHours;
    const exact = ((def.id === 'earth' ? 280.46061837 : 0) + rateDeg * days) % 360;
    const angle = cappedPhase(def.id, exact, rateDeg, dDays, dt, 22);
    state.quaternion.copy(poleFrames.get(def.id)!).multiply(tmpQ.setFromAxisAngle(Y, angle * D2R));
  }

  for (const state of world.bodies.values()) {
    const def = state.def;
    if (def.kind !== 'moon') continue;
    const parent = body(def.parent!);
    const o = def.orbit!;

    if (def.id === 'moon') {
      earthMoonPosition(days, state.rel);
      // Orbit normal of the Moon's inclined, precessing orbit
      const node = (125.045 - 0.0529538 * days) * D2R;
      by.set(Math.sin(5.145 * D2R) * Math.sin(node), Math.cos(5.145 * D2R), Math.sin(5.145 * D2R) * Math.cos(node)).normalize();
    } else {
      const rateDeg = 360 / o.periodDays;
      const phase = cappedPhase(def.id, (o.phase + rateDeg * days) % 360, rateDeg, dDays, dt, 110) * D2R;
      const frame = poleFrames.get(parent.def.id)!;
      const inc = o.incl * D2R;
      state.rel.set(Math.cos(phase), Math.sin(phase) * Math.sin(inc), -Math.sin(phase) * Math.cos(inc)).multiplyScalar(o.aKm).applyQuaternion(frame);
      by.set(0, Math.cos(inc), Math.sin(inc)).applyQuaternion(frame);
    }

    state.normal.copy(by);
    const sceneDist = scientific ? state.rel.length() / KM_PER_UNIT : o.visualDist;
    state.position.copy(state.rel).normalize().multiplyScalar(sceneDist).add(parent.position);
    state.helio.copy(parent.helio).addScaledVector(state.rel, 1 / AU_KM);

    // Tidal lock: texture longitude 0 (+X) faces the parent.
    bx.copy(state.rel).normalize().negate();
    by.addScaledVector(bx, -by.dot(bx)).normalize();
    bz.crossVectors(bx, by);
    state.quaternion.setFromRotationMatrix(basis.makeBasis(bx, by, bz));
  }
}

export interface Occluder {
  center: Vector3;
  umbra: number;
  penumbra: number;
  depth: number;
  red: number;
}

/**
 * Analytic eclipse shadow of `occluderId` on `receiverId`, built from real km geometry and expressed
 * in receiver-radius units, so eclipses happen at the right moments even in the compressed view.
 */
const shadowProbe: Occluder = { center: new Vector3(), umbra: 0, penumbra: 0, depth: 1, red: 0 };
const tmpS = new Vector3();

/** Name of the planet whose full shadow currently covers the centre of a moon, if any. */
export function eclipsedBy(id: string): string | null {
  const b = body(id);
  if (b.def.kind !== 'moon') return null;
  const o = shadowGeometry(id, b.def.parent!, shadowProbe);
  const toSun = tmpS.copy(b.position).negate().normalize();
  const v = tmpV.copy(o.center).add(world.origin).sub(b.position);
  const along = v.dot(toSun);
  if (along <= 0) return null;
  return v.addScaledVector(toSun, -along).length() < o.umbra ? body(b.def.parent!).def.name : null;
}

export function shadowGeometry(receiverId: string, occluderId: string, out: Occluder): Occluder {
  const rec = body(receiverId);
  const occ = body(occluderId);
  const rel = occ.def.kind === 'moon' && occ.def.parent === receiverId ? tmpV.copy(occ.rel) : tmpV.copy(rec.rel).negate();
  const d = rel.length();
  const sunDist = rec.helio.length() * AU_KM;
  const Ro = occ.def.radiusKm;
  const umbraKm = Ro - (d * (SUN_RADIUS_KM - Ro)) / sunDist;
  const penumbraKm = Ro + (d * (SUN_RADIUS_KM + Ro)) / sunDist;
  const k = rec.radius / rec.def.radiusKm;
  out.center.copy(rec.position).sub(world.origin).addScaledVector(rel, k);
  out.umbra = Math.max(umbraKm, penumbraKm * 0.04) * k;
  out.penumbra = penumbraKm * k;
  const sunAtOccluder = (d * SUN_RADIUS_KM) / sunDist;
  out.depth = umbraKm > 0 ? 1 : Math.min(1, (Ro / sunAtOccluder) ** 2);
  out.red = receiverId === 'moon' && occluderId === 'earth' ? 1 : 0;
  return out;
}
