import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { BODY, BODIES } from '../data/bodies';
import { daysFromDate } from './clock';
import { earthMoonPosition, keplerPosition, solveKepler } from './ephemeris';
import { visualDistance } from './scale';

const deg = (r: number) => (r * 180) / Math.PI;
const at = (iso: string) => daysFromDate(new Date(iso));
const sunFromEarth = (d: number) => keplerPosition(BODY.earth.elements!, d).negate();

describe('ephemeris', () => {
  it('solves Kepler’s equation, including near-parabolic orbits', () => {
    for (const e of [0, 0.2, 0.85, 0.967])
      for (let M = -3; M <= 3; M += 0.37) {
        const E = solveKepler(M, e);
        expect(E - e * Math.sin(E)).toBeCloseTo(M, 7);
      }
  });

  it('aligns Moon and Sun at the total solar eclipse of 2027-08-02 10:07 UTC', () => {
    const d = at('2027-08-02T10:07:00Z');
    expect(deg(earthMoonPosition(d).angleTo(sunFromEarth(d)))).toBeLessThan(0.45);
  });

  it('opposes Moon and Sun at the total lunar eclipse of 2026-03-03 11:33 UTC', () => {
    const d = at('2026-03-03T11:33:00Z');
    expect(180 - deg(earthMoonPosition(d).angleTo(sunFromEarth(d)))).toBeLessThan(0.7);
  });

  it('has no eclipse at an ordinary new moon (2027-05-06)', () => {
    const d = at('2027-05-06T10:58:00Z');
    expect(deg(earthMoonPosition(d).angleTo(sunFromEarth(d)))).toBeGreaterThan(1.6);
  });

  it('puts Earth at perihelion in early January', () => {
    const r = (iso: string) => keplerPosition(BODY.earth.elements!, at(iso)).length();
    expect(r('2026-01-03T17:00:00Z')).toBeCloseTo(0.9833, 3);
    expect(r('2026-07-06T17:00:00Z')).toBeCloseTo(1.0167, 3);
  });

  it('reproduces the Jupiter–Saturn great conjunction of 2020-12-21', () => {
    const d = at('2020-12-21T18:00:00Z');
    const earth = keplerPosition(BODY.earth.elements!, d);
    const from = (id: string) => keplerPosition(BODY[id].elements!, d, new Vector3()).sub(earth);
    expect(deg(from('jupiter').angleTo(from('saturn')))).toBeLessThan(0.35);
  });

  it('brings Halley to perihelion in February 1986', () => {
    expect(keplerPosition(BODY.halley.elements!, at('1986-02-09T11:00:00Z')).length()).toBeCloseTo(0.586, 2);
  });

  it('orders visual distances and keeps moon systems apart', () => {
    const planets = BODIES.filter((b) => b.kind === 'planet');
    for (let i = 1; i < planets.length; i++) {
      const reach = (b: typeof planets[0]) => Math.max(b.visualRadius, ...BODIES.filter((m) => m.parent === b.id).map((m) => m.orbit!.visualDist));
      const gap = visualDistance(planets[i].elements!.a) - visualDistance(planets[i - 1].elements!.a);
      expect(gap).toBeGreaterThan(reach(planets[i]) + reach(planets[i - 1]));
    }
  });
});
