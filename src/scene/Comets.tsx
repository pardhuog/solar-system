import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, Mesh, PlaneGeometry, ShaderMaterial, SphereGeometry, MeshBasicMaterial, Vector3 } from 'three';
import { BODIES, type BodyDef } from '../data/bodies';
import { irregularGeometry } from '../gl/geometry';
import { textures } from '../gl/textureLib';
import { clock } from '../sim/clock';
import { keplerPosition } from '../sim/ephemeris';
import { body, world } from '../sim/world';
import { useStore } from '../state/store';
import { PLANET_FRAGMENT, PLANET_VERTEX } from './planetShader';
import { occluderUniforms } from './shells';
import { shared } from './shared';

const additive = { transparent: true, depthWrite: false, blending: AdditiveBlending } as const;
const TAIL = 6000;

/** Sublimation switches on as the comet comes inside roughly 4 AU. */
export const cometActivity = (au: number) => Math.pow(Math.min(1, Math.max(0, (4 - au) / 3)), 1.4);

function tailMaterial(kind: 'ion' | 'dust') {
  return new ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uPixelScale: shared.uPixelScale,
      uAnti: { value: new Vector3(1, 0, 0) },
      uTrail: { value: new Vector3() },
      uLength: { value: 1 },
      uAct: { value: 0 },
      uColor: { value: kind === 'ion' ? new Vector3(0.28, 0.6, 1.5) : new Vector3(1.25, 0.95, 0.6) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uPixelScale; uniform vec3 uAnti; uniform vec3 uTrail; uniform float uLength; uniform float uAct;
      attribute vec4 aSeed; varying float vA;
      void main(){
        ${kind === 'ion'
          ? `float s = fract(aSeed.x + uTime*0.11*(0.8+0.4*aSeed.w));
             vec3 lateral = position*(0.010 + 0.045*s);
             // solar-wind kinks travelling down the plasma tail
             lateral += vec3(sin(s*16.0 - uTime*1.6), cos(s*13.0 - uTime*1.3), sin(s*11.0 - uTime*1.1))*0.010*s;
             vec3 p = (uAnti*s + lateral)*uLength;`
          : `float s = fract(aSeed.x + uTime*0.035*(0.7+0.6*aSeed.w));
             vec3 p = (uAnti*s*0.68 + uTrail*s*s*0.42 + position*(0.012 + 0.10*s))*uLength;`}
        vec4 mv = modelViewMatrix*vec4(p,1.0);
        gl_Position = projectionMatrix*mv;
        gl_PointSize = clamp(uLength*${kind === 'ion' ? '0.008' : '0.013'}*(0.4 + s)*uPixelScale/-mv.z, 1.0, 34.0);
        vA = pow(1.0 - s, 1.5)*uAct*smoothstep(0.0,0.02,s)*(0.4+0.6*aSeed.z);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vA;
      void main(){
        float a = max(0.0, 1.0 - length(gl_PointCoord-0.5)*2.0);
        gl_FragColor = vec4(uColor*a*a*vA*0.16, 1.0);
      }`,
    ...additive,
  });
}

function tailGeometry() {
  const pos = new Float32Array(TAIL * 3), seed = new Float32Array(TAIL * 4);
  const v = new Vector3();
  for (let i = 0; i < TAIL; i++) {
    v.randomDirection().multiplyScalar(Math.pow(Math.random(), 0.8)).toArray(pos, i * 3);
    seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new BufferAttribute(seed, 4));
  return g;
}

function Comet({ def }: { def: BodyDef }) {
  const group = useRef<Group>(null);
  const nucleus = useRef<Mesh>(null);
  const hit = useRef<Mesh>(null);
  const res = useMemo(() => {
    const nucleusMaterial = new ShaderMaterial({
      uniforms: {
        uMap: { value: null }, uDisp: { value: 0 }, uBump: { value: 0.05 }, uTime: shared.uTime, uSunPos: shared.uSunPos,
        uCenter: { value: new Vector3() }, uRadius: { value: 1 }, uAmbient: { value: 0.03 }, uWrap: { value: 0 },
        uAtmColor: { value: new Vector3() }, uAtm: { value: 0 }, uRingMap: { value: null }, uRingNormal: { value: new Vector3(0, 1, 0) },
        uRingRange: { value: [0, 1] }, uRingOn: { value: 0 }, uWind: { value: 0 }, uGain: { value: 1 }, ...occluderUniforms(),
      },
      vertexShader: PLANET_VERTEX,
      fragmentShader: PLANET_FRAGMENT,
    });
    const coma = new ShaderMaterial({
      uniforms: { uSize: { value: 1 }, uAct: { value: 0 }, uTime: shared.uTime },
      vertexShader: /* glsl */ `
        uniform float uSize; varying vec2 vP;
        void main(){ vP = position.xy*2.0; vec4 mv = modelViewMatrix*vec4(0.0,0.0,0.0,1.0); mv.xy += position.xy*2.0*uSize; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: /* glsl */ `
        uniform float uAct; uniform float uTime; varying vec2 vP;
        void main(){
          float r = length(vP);
          float g = pow(max(0.0,1.0-r), 3.6)*0.55 + 0.02/(r*r*18.0 + 0.03)*max(0.0,1.0-r);
          g *= 0.93 + 0.07*sin(uTime*2.3);
          gl_FragColor = vec4(mix(vec3(0.45,1.0,0.85), vec3(0.95,1.0,1.0), g)*g*uAct, 1.0);
        }`,
      ...additive,
    });
    return {
      nucleusMaterial, coma, ion: tailMaterial('ion'), dust: tailMaterial('dust'), ionGeo: tailGeometry(), dustGeo: tailGeometry(),
      shape: irregularGeometry(def.id === 'churyumov' ? 14 : def.id === 'halley' ? 31 : 44, def.id === 'churyumov' ? 0.4 : 0.3, def.id === 'halley' ? [1.6, 0.8, 0.85] : [1.3, 0.85, 0.95]),
      plane: new PlaneGeometry(1, 1), sphere: new SphereGeometry(1, 12, 8), invisible: new MeshBasicMaterial({ visible: false }),
    };
  }, [def.id]);

  const next = useMemo(() => new Vector3(), []);
  useFrame(() => {
    const b = body(def.id);
    const sci = useStore.getState().scientific;
    const g = group.current!;
    g.position.copy(b.position).sub(world.origin);
    const act = cometActivity(b.helio.length());
    const length = sci ? 18 + 160 * act : 5 + 24 * act;
    const u = res.nucleusMaterial.uniforms;
    u.uMap.value = textures.get('comet').value;
    u.uCenter.value.copy(g.position);
    u.uRadius.value = b.radius;
    nucleus.current!.scale.setScalar(b.radius);
    nucleus.current!.quaternion.copy(b.quaternion);
    // The clickable area is larger than the tiny nucleus.
    hit.current!.scale.setScalar(sci ? Math.max(b.radius * 4, 2) : 1.3);
    res.coma.uniforms.uSize.value = sci ? 0.4 + 2.2 * act : 0.9 + 2.0 * act;
    res.coma.uniforms.uAct.value = act;
    // Tails stream away from the Sun; the dust tail also lags behind the orbital motion.
    keplerPosition(def.elements!, clock.days + 0.5, next).sub(b.helio).normalize().negate();
    for (const m of [res.ion, res.dust]) {
      m.uniforms.uAnti.value.copy(b.helio).normalize();
      m.uniforms.uTrail.value.copy(next);
      m.uniforms.uLength.value = length;
      m.uniforms.uAct.value = act;
    }
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4) return;
    e.stopPropagation();
    useStore.getState().select(def.id);
  };

  return (
    <group ref={group}>
      <mesh ref={nucleus} geometry={res.shape} material={res.nucleusMaterial} />
      <mesh ref={hit} geometry={res.sphere} material={res.invisible} onClick={pick} />
      <mesh geometry={res.plane} material={res.coma} frustumCulled={false} raycast={() => null} />
      <points geometry={res.dustGeo} material={res.dust} frustumCulled={false} raycast={() => null} />
      <points geometry={res.ionGeo} material={res.ion} frustumCulled={false} raycast={() => null} />
    </group>
  );
}

export function Comets() {
  return (
    <>
      {BODIES.filter((b) => b.kind === 'comet').map((b) => (
        <Comet key={b.id} def={b} />
      ))}
    </>
  );
}
