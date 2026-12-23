import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, NormalBlending, ShaderMaterial, Vector3,
} from 'three';
import { rockGeometry } from '../gl/geometry';
import { clock } from '../sim/clock';
import { AU_UNITS, VISUAL_DIST } from '../sim/scale';
import { world } from '../sim/world';
import { QUALITY, useStore } from '../state/store';
import { shared } from './shared';

const TAU = Math.PI * 2;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 1.0;

interface Orbit {
  a: number; e: number; inc: number; node: number; M: number; peri: number; size: number;
}

/** Main belt with Kirkwood gaps, plus the Jupiter Trojans. */
function sampleAsteroid(): Orbit {
  if (Math.random() < 0.13) {
    // Trojans librate about 60° ahead of and behind Jupiter (mean longitude 34.4° at J2000).
    const camp = Math.random() < 0.58 ? 60 : -60;
    const lon = ((34.4 + camp + gauss() * 11) * Math.PI) / 180;
    const node = rand(0, TAU), peri = rand(0, TAU);
    return { a: 5.203, e: Math.abs(gauss()) * 0.06, inc: Math.abs(gauss()) * 0.22, node, peri, M: lon - node - peri, size: size() };
  }
  let a = 0;
  for (;;) {
    a = rand(2.1, 3.35);
    const gaps: [number, number][] = [[2.5, 0.022], [2.82, 0.016], [2.955, 0.018], [3.27, 0.035]];
    if (gaps.some(([c, w]) => Math.abs(a - c) < w * rand(0.8, 1.25))) continue;
    const density = a < 2.5 ? 0.62 : a < 2.82 ? 1 : a < 2.96 ? 0.55 : 0.85;
    if (Math.random() < density) break;
  }
  return { a, e: Math.min(0.32, Math.abs(gauss()) * 0.16 + 0.02), inc: Math.abs(gauss()) * 0.16, node: rand(0, TAU), M: rand(0, TAU), peri: rand(0, TAU), size: size() };
}
const size = () => 0.022 + 0.15 * Math.pow(Math.random(), 8);

/** Kuiper belt: classical population, 3:2 plutinos and the scattered disc. */
function sampleKuiper(): Orbit {
  const k = Math.random();
  const common = { node: rand(0, TAU), M: rand(0, TAU), peri: rand(0, TAU), size: rand(0.5, 1) + 1.6 * Math.pow(Math.random(), 9) };
  if (k < 0.5) return { ...common, a: 44.6 + gauss() * 2.1, e: Math.abs(gauss()) * 0.07, inc: Math.abs(gauss()) * 0.05 };
  if (k < 0.7) return { ...common, a: 44 + gauss() * 3.4, e: Math.abs(gauss()) * 0.13, inc: Math.abs(gauss()) * 0.32 };
  if (k < 0.88) return { ...common, a: 39.4 + gauss() * 0.25, e: rand(0.08, 0.3), inc: Math.abs(gauss()) * 0.25 };
  return { ...common, a: rand(48, 80), e: rand(0.2, 0.5), inc: Math.abs(gauss()) * 0.35 };
}

const ORBIT_GLSL = /* glsl */ `
uniform float uDays; uniform float uScientific; uniform vec3 uOrigin;
vec3 orbitScene(vec4 o, vec2 ph){
  float a = o.x, e = o.y, I = o.z, O = o.w;
  float M = mod(ph.x + uDays*0.01720209895/(a*sqrt(a)), 6.28318530718);
  float nu = M + 2.0*e*sin(M) + 1.25*e*e*sin(2.0*M);
  float r = a*(1.0-e*e)/(1.0+e*cos(nu));
  float u = nu + ph.y;
  float cu = cos(u), su = sin(u), cO = cos(O), sO = sin(O), cI = cos(I), sI = sin(I);
  vec3 p = r*vec3(cO*cu - sO*su*cI, su*sI, -(sO*cu + cO*su*cI));
  float d = uScientific > 0.5 ? r*${AU_UNITS.toFixed(1)} : ${VISUAL_DIST.offset.toFixed(1)} + ${VISUAL_DIST.gain.toFixed(1)}*pow(r, ${VISUAL_DIST.power});
  return p/r*d - uOrigin;
}
`;

const beltUniforms = () => ({
  uDays: { value: 0 },
  uScientific: { value: 0 },
  uOrigin: { value: new Vector3() },
  uTime: shared.uTime,
  uSunPos: shared.uSunPos,
  uPixelScale: shared.uPixelScale,
});

function syncBelt(m: ShaderMaterial) {
  m.uniforms.uDays.value = clock.days;
  m.uniforms.uScientific.value = useStore.getState().scientific ? 1 : 0;
  m.uniforms.uOrigin.value.copy(world.origin);
}

function AsteroidBelt() {
  const quality = useStore((s) => s.quality);
  const visible = useStore((s) => s.toggles.belts);
  const count = QUALITY[quality].asteroids;

  const { geometries, material } = useMemo(() => {
    const variants = 4;
    const geometries = Array.from({ length: variants }, (_, v) => {
      const base = rockGeometry(20 + v * 7, v === 0 ? 1 : 0);
      const n = Math.floor(count / variants);
      const g = new InstancedBufferGeometry();
      g.setAttribute('position', base.getAttribute('position'));
      g.setAttribute('normal', base.getAttribute('normal'));
      const orbit = new Float32Array(n * 4), phase = new Float32Array(n * 4), axis = new Float32Array(n * 3), tint = new Float32Array(n * 3);
      const ax = new Vector3();
      for (let i = 0; i < n; i++) {
        const o = sampleAsteroid();
        orbit.set([o.a, o.e, o.inc, o.node], i * 4);
        phase.set([o.M, o.peri, o.size, rand(-1.2, 1.2)], i * 4);
        ax.randomDirection().toArray(axis, i * 3);
        // carbonaceous (dark) bodies dominate the outer belt, silicate (lighter, redder) the inner belt
        const dark = Math.random() < (o.a - 2) / 1.4;
        const b = dark ? rand(0.05, 0.1) : rand(0.15, 0.27);
        tint.set(dark ? [b, b * 0.96, b * 0.92] : [b * 1.12, b * 0.95, b * 0.78], i * 3);
      }
      g.setAttribute('aOrbit', new InstancedBufferAttribute(orbit, 4));
      g.setAttribute('aPhase', new InstancedBufferAttribute(phase, 4));
      g.setAttribute('aAxis', new InstancedBufferAttribute(axis, 3));
      g.setAttribute('aTint', new InstancedBufferAttribute(tint, 3));
      g.instanceCount = n;
      return g;
    });
    const material = new ShaderMaterial({
      uniforms: beltUniforms(),
      vertexShader: /* glsl */ `
        ${ORBIT_GLSL}
        uniform float uTime; uniform vec3 uSunPos; uniform float uPixelScale;
        attribute vec4 aOrbit; attribute vec4 aPhase; attribute vec3 aAxis; attribute vec3 aTint;
        varying vec3 vColor;
        void main(){
          vec3 c = orbitScene(aOrbit, aPhase.xy);
          float ang = uTime*aPhase.w, s = sin(ang), k = cos(ang);
          vec3 p = position*k + cross(aAxis,position)*s + aAxis*dot(aAxis,position)*(1.0-k);
          vec3 n = normal*k + cross(aAxis,normal)*s + aAxis*dot(aAxis,normal)*(1.0-k);
          float size = aPhase.z*(uScientific > 0.5 ? 0.35 : 1.0);
          vec4 vc = viewMatrix*vec4(c,1.0);
          // keep far rocks near half a pixel and fade them instead of letting them shimmer
          float px = size*uPixelScale/max(-vc.z,0.001);
          float grow = max(1.0, 0.75/px);
          vec4 w = vec4(c + p*size*grow, 1.0);
          float diff = max(dot(n, normalize(uSunPos - c)), 0.0);
          vColor = aTint*(diff*3.4 + 0.05)*clamp(1.6/grow, 0.25, 1.0);
          gl_Position = projectionMatrix*viewMatrix*w;
        }`,
      fragmentShader: `varying vec3 vColor; void main(){ gl_FragColor = vec4(vColor,1.0); }`,
    });
    return { geometries, material };
  }, [count]);

  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries]);
  useFrame(() => syncBelt(material));
  return (
    <group visible={visible}>
      {geometries.map((g, i) => (
        <mesh key={i} geometry={g} material={material} frustumCulled={false} raycast={() => null} />
      ))}
    </group>
  );
}

function KuiperBelt() {
  const quality = useStore((s) => s.quality);
  const visible = useStore((s) => s.toggles.belts);
  const count = QUALITY[quality].kuiper;
  const { geometry, material } = useMemo(() => {
    const orbit = new Float32Array(count * 4), phase = new Float32Array(count * 4), tint = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const o = sampleKuiper();
      orbit.set([o.a, o.e, o.inc, o.node], i * 4);
      phase.set([o.M, o.peri, o.size, Math.random()], i * 4);
      const red = Math.random();
      const b = rand(0.18, 0.6);
      tint.set(red < 0.45 ? [b, b * 0.8, b * 0.66] : [b * 0.8, b * 0.92, b], i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aOrbit', new BufferAttribute(orbit, 4));
    geometry.setAttribute('aPhase', new BufferAttribute(phase, 4));
    geometry.setAttribute('aTint', new BufferAttribute(tint, 3));
    const material = new ShaderMaterial({
      uniforms: beltUniforms(),
      vertexShader: /* glsl */ `
        ${ORBIT_GLSL}
        uniform float uPixelScale;
        attribute vec4 aOrbit; attribute vec4 aPhase; attribute vec3 aTint;
        varying vec3 vColor; varying float vSeed;
        void main(){
          vec3 c = orbitScene(aOrbit, aPhase.xy);
          vec4 mv = viewMatrix*vec4(c,1.0);
          gl_Position = projectionMatrix*mv;
          float world_ = aPhase.z*(uScientific > 0.5 ? 55.0 : 0.32);
          float px = world_*uPixelScale/max(-mv.z,0.001);
          gl_PointSize = clamp(px, 1.2, 9.0);
          vColor = aTint*clamp(px, 0.18, 1.0)*(0.7 + 0.3*aPhase.w);
          vSeed = aPhase.w*40.0;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor; varying float vSeed;
        void main(){
          vec2 q = gl_PointCoord*2.0 - 1.0;
          float a = atan(q.y,q.x);
          float edge = 0.72 + 0.16*sin(a*3.0+vSeed) + 0.10*sin(a*5.0+vSeed*2.3);
          float r = length(q);
          if(r > edge) discard;
          gl_FragColor = vec4(vColor*(1.0 - 0.55*smoothstep(-0.6,0.9,q.x*0.7+q.y*0.7)), 1.0);
        }`,
      blending: NormalBlending,
    });
    return { geometry, material };
  }, [count]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => syncBelt(material));
  return <points visible={visible} geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}

export function Belts() {
  return (
    <>
      <AsteroidBelt />
      <KuiperBelt />
    </>
  );
}
