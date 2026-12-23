import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Line, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { BODIES, type BodyDef } from '../data/bodies';
import { clock } from '../sim/clock';
import { positionFromE, solveKepler } from '../sim/ephemeris';
import { heliocentricToScene } from '../sim/scale';
import { body, world } from '../sim/world';
import { useStore } from '../state/store';
import { daylight } from './shared';

/** Orbit line whose brightness trails behind the moving body. */
function orbitMaterial(color: string) {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uHead: { value: 0 }, uAlpha: { value: 1 } },
    vertexShader: /* glsl */ `attribute float aT; varying float vT; void main(){ vT = aT; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uHead; uniform float uAlpha; varying float vT;
      void main(){
        float behind = fract(uHead - vT);
        gl_FragColor = vec4(uColor*(0.12 + 0.75*pow(1.0 - behind, 3.0))*uAlpha, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}


function PlanetOrbit({ def }: { def: BodyDef }) {
  const scientific = useStore((s) => s.scientific);
  const line = useMemo(() => {
    const N = 720;
    const pos = new Float32Array((N + 1) * 3), t = new Float32Array(N + 1);
    const p = new Vector3();
    for (let i = 0; i <= N; i++) {
      positionFromE(def.elements!, (i / N) * Math.PI * 2, p);
      const r = p.length();
      p.multiplyScalar(heliocentricToScene(r, scientific) / r).toArray(pos, i * 3);
      t[i] = i / N;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aT', new BufferAttribute(t, 1));
    const l = new Line(g, orbitMaterial(def.color));
    l.frustumCulled = false;
    l.raycast = () => {};
    return l;
  }, [def, scientific]);

  useFrame(() => {
    const s = useStore.getState();
    line.visible = s.toggles.orbits && world.alignment < 0.02 && daylight.value < 0.3;
    line.position.copy(world.origin).negate();
    const el = def.elements!;
    const E = solveKepler(((el.L0 + el.rate * clock.days - el.peri) * Math.PI) / 180, el.e);
    const u = (line.material as ShaderMaterial).uniforms;
    u.uHead.value = (E / (Math.PI * 2) + 1) % 1;
    const minor = def.kind !== 'planet';
    u.uAlpha.value = s.focus === def.id ? 0.95 : minor ? 0.22 : 0.55;
  });
  return <primitive object={line} />;
}

const UP = new Vector3(0, 1, 0);

function MoonOrbit({ def }: { def: BodyDef }) {
  const line = useMemo(() => {
    const N = 200;
    const pos = new Float32Array((N + 1) * 3), t = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      pos.set([Math.cos(a), 0, -Math.sin(a)], i * 3);
      t[i] = i / N;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aT', new BufferAttribute(t, 1));
    const l = new Line(g, orbitMaterial(def.color));
    l.frustumCulled = false;
    l.raycast = () => {};
    return l;
  }, [def]);
  const q = useRef(new Quaternion());
  const v = useRef(new Vector3());

  useFrame(({ camera }) => {
    const s = useStore.getState();
    const b = body(def.id), parent = body(def.parent!);
    line.position.copy(parent.position).sub(world.origin);
    const r = v.current.copy(b.position).sub(parent.position).length();
    const related = s.focus === def.id || s.focus === def.parent || body(s.focus).def.parent === def.parent;
    line.visible = s.toggles.orbits && daylight.value < 0.3 && (related || camera.position.distanceTo(line.position) < r * 14);
    if (!line.visible) return;
    line.quaternion.setFromUnitVectors(UP, b.normal);
    line.scale.setScalar(r);
    v.current.applyQuaternion(q.current.copy(line.quaternion).invert());
    const u = (line.material as ShaderMaterial).uniforms;
    u.uHead.value = (Math.atan2(-v.current.z, v.current.x) / (Math.PI * 2) + 1) % 1;
    u.uAlpha.value = s.focus === def.id ? 0.7 : 0.32;
  });
  return <primitive object={line} />;
}

export function Orbits() {
  return (
    <>
      {BODIES.filter((b) => b.elements).map((b) => <PlanetOrbit key={b.id} def={b} />)}
      {BODIES.filter((b) => b.kind === 'moon').map((b) => <MoonOrbit key={b.id} def={b} />)}
    </>
  );
}

