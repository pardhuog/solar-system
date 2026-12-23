import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, ShaderMaterial, Vector3 } from 'three';
import { body, world } from '../sim/world';
import { useStore } from '../state/store';
import { cameraScale } from './shared';

const MAX = 90;

interface Meteor {
  life: number;
  duration: number;
  delay: number;
  start: Vector3;
  dir: Vector3;
  length: number;
  tail: number;
  bright: number;
}

/** Major annual showers: peak month/day and name. */
const SHOWERS: [number, number, string][] = [
  [1, 3, 'Quadrantids'], [4, 22, 'Lyrids'], [5, 6, 'Eta Aquariids'], [7, 30, 'Southern Delta Aquariids'], [8, 12, 'Perseids'],
  [10, 21, 'Orionids'], [11, 17, 'Leonids'], [12, 14, 'Geminids'], [12, 22, 'Ursids'],
];

export function nearestShower(date: Date): string | null {
  const day = (m: number, d: number) => Date.UTC(2001, m - 1, d) / 86400000;
  const now = day(date.getUTCMonth() + 1, date.getUTCDate());
  for (const [m, d, name] of SHOWERS) {
    const diff = Math.abs(now - day(m, d));
    if (Math.min(diff, 365 - diff) <= 4) return name;
  }
  return null;
}

/** Bursts of parallel glowing streaks: over Earth's atmosphere when Earth is in focus, otherwise across the view. */
export function Meteors() {
  const trigger = useStore((s) => s.meteorBurst);
  const pool = useRef<Meteor[]>([]);
  const timer = useRef(9);
  const manual = useRef(false);
  useEffect(() => {
    if (trigger > 0) {
      timer.current = 0;
      manual.current = true;
    }
  }, [trigger]);

  const { geometry, material } = useMemo(() => {
    const geometry = new BufferGeometry();
    // each meteor is a camera-facing ribbon: 4 vertices, 2 triangles
    const attr = (n: number) => new BufferAttribute(new Float32Array(MAX * 4 * n), n).setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', attr(3));
    geometry.setAttribute('aOther', attr(3));
    geometry.setAttribute('aInfo', attr(3)); // side, tail(0)/head(1), brightness
    const index: number[] = [];
    for (let i = 0; i < MAX; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    geometry.setIndex(index);
    const material = new ShaderMaterial({
      uniforms: { uAspect: { value: 1 }, uWidth: { value: 0.004 } },
      vertexShader: /* glsl */ `
        uniform float uAspect; uniform float uWidth;
        attribute vec3 aOther; attribute vec3 aInfo; varying vec3 vInfo;
        void main(){
          vInfo = aInfo;
          vec4 a = projectionMatrix*viewMatrix*vec4(position,1.0);
          vec4 b = projectionMatrix*viewMatrix*vec4(aOther,1.0);
          vec2 d = (b.xy/b.w - a.xy/a.w)*vec2(uAspect,1.0)*(aInfo.y > 0.5 ? -1.0 : 1.0);
          d = normalize(d + 1e-6);
          vec2 n = vec2(-d.y, d.x)/vec2(uAspect,1.0);
          a.xy += n*aInfo.x*uWidth*(0.35 + 0.65*aInfo.y)*a.w;
          gl_Position = a;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vInfo;
        void main(){
          float across = 1.0 - abs(vInfo.x);
          float a = pow(vInfo.y, 2.2)*across*across*vInfo.z;
          vec3 col = mix(vec3(0.35,0.75,1.2), vec3(1.6,1.35,1.0), pow(vInfo.y,6.0));
          gl_FragColor = vec4(col*a*2.2, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    });
    return { geometry, material };
  }, []);

  const tmp = useMemo(() => ({ r: new Vector3(), u: new Vector3(), f: new Vector3(), c: new Vector3(), head: new Vector3(), tail: new Vector3() }), []);

  useFrame(({ camera, size }, delta) => {
    const dt = Math.min(delta, 0.05);
    const st = useStore.getState();
    material.uniforms.uAspect.value = size.width / size.height;
    timer.current -= dt;

    if (timer.current <= 0) {
      const near = st.focus === 'earth';
      const count = manual.current ? 70 : 22;
      manual.current = false;
      timer.current = 22 + Math.random() * 24;
      const { r, u, f, c } = tmp;
      camera.matrixWorld.extractBasis(r, u, f);
      const earth = body('earth');
      c.copy(earth.position).sub(world.origin);
      // one shared radiant direction makes the streaks parallel, as in a real shower
      const radiant = new Vector3().addScaledVector(r, -0.8 + Math.random() * 0.4).addScaledVector(u, -0.55).addScaledVector(f, -0.15).normalize();
      const reach = Math.max(cameraScale.value, 1e-4);
      for (let i = 0; i < count; i++) {
        const start = new Vector3(), dir = radiant.clone();
        let length: number, tail: number;
        if (near) {
          // entry points on the hemisphere facing the camera
          const n = new Vector3().randomDirection();
          if (n.dot(f) < 0) n.negate();
          dir.addScaledVector(n, -dir.dot(n)).normalize().addScaledVector(n, -0.10).normalize();
          start.copy(c).addScaledVector(n, earth.radius * 1.06);
          length = earth.radius * (0.18 + Math.random() * 0.25);
          tail = length * 0.55;
        } else {
          const d = reach * (0.35 + Math.random() * 0.35);
          start.copy(camera.position).addScaledVector(f, -d).addScaledVector(r, (Math.random() * 1.6 - 0.3) * d).addScaledVector(u, (Math.random() * 0.9 - 0.1) * d);
          length = d * (0.35 + Math.random() * 0.5);
          tail = length * 0.35;
        }
        if (pool.current.length < MAX) pool.current.push({ life: 0, duration: 0.7 + Math.random() * 0.9, delay: Math.random() * 6, start, dir, length, tail, bright: 0.35 + Math.random() * 0.65 });
      }
    }

    pool.current = pool.current.filter((m) => m.life < 1);
    const pos = geometry.attributes.position as BufferAttribute;
    const other = geometry.attributes.aOther as BufferAttribute;
    const info = geometry.attributes.aInfo as BufferAttribute;
    let n = 0;
    for (const m of pool.current) {
      if (m.delay > 0) {
        m.delay -= dt;
        continue;
      }
      m.life += dt / m.duration;
      const t = Math.min(m.life, 1);
      tmp.head.copy(m.start).addScaledVector(m.dir, m.length * t);
      tmp.tail.copy(tmp.head).addScaledVector(m.dir, -m.tail * Math.min(1, t * 3));
      const glow = m.bright * Math.sin(Math.PI * t);
      for (let k = 0; k < 4; k++) {
        const isHead = k >= 2;
        const p = isHead ? tmp.head : tmp.tail, q = isHead ? tmp.tail : tmp.head;
        pos.setXYZ(n * 4 + k, p.x, p.y, p.z);
        other.setXYZ(n * 4 + k, q.x, q.y, q.z);
        info.setXYZ(n * 4 + k, k % 2 ? 1 : -1, isHead ? 1 : 0, glow);
      }
      n++;
    }
    geometry.setDrawRange(0, n * 6);
    pos.needsUpdate = other.needsUpdate = info.needsUpdate = true;
  });

  return <mesh geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}
