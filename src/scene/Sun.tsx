import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial,
  TubeGeometry, Vector3,
} from 'three';
import { NOISE } from '../gl/noise';
import { SPHERE_LODS } from '../gl/geometry';
import { body, world } from '../sim/world';
import { QUALITY, useStore } from '../state/store';
import { shared } from './shared';

const additive = { transparent: true, depthWrite: false, blending: AdditiveBlending } as const;

function photosphere() {
  return new ShaderMaterial({
    uniforms: { uTime: shared.uTime, uRadius: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vObj; varying vec3 vWorld; varying vec3 vN;
      void main(){
        vObj = normalize(position);
        vN = normalize(mat3(modelMatrix)*vObj);
        vec4 w = modelMatrix*vec4(position,1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uRadius;
      varying vec3 vObj; varying vec3 vWorld; varying vec3 vN;
      ${NOISE}
      // convection cells: distance to the two nearest drifting points
      float granules(vec3 p){
        vec3 i = floor(p - 0.5);
        float f1 = 9.0, f2 = 9.0;
        for(int x=0;x<=1;x++) for(int y=0;y<=1;y++) for(int z=0;z<=1;z++){
          vec3 c = i + vec3(float(x),float(y),float(z));
          vec3 h = hash33(c);
          vec3 q = c + 0.5 + 0.42*sin(uTime*(0.5+h.x*0.6) + h*6.2831) - p;
          float d = dot(q,q);
          if(d < f1){ f2 = f1; f1 = d; } else if(d < f2) f2 = d;
        }
        return smoothstep(0.0, 0.45, sqrt(f2) - sqrt(f1));
      }
      void main(){
        vec3 p = vObj;
        float t = uTime*0.045;
        vec3 warp = vec3(snoise(p*3.0 + t), snoise(p*3.0 + 7.0 - t), snoise(p*3.0 + 13.0 + t*0.7));
        float big = fbm(p*4.0 + warp*0.7 + t*0.4, 5);
        float mid = fbm(p*13.0 + warp*1.6 - t, 4);
        float dist = length(cameraPosition - vWorld)/uRadius;
        float heat = 0.44 + big*0.62 + mid*0.36;
        float fine = 1.0 - smoothstep(2.5, 9.0, dist);
        if(fine > 0.0) heat += (granules(p*62.0 + warp*0.6) - 0.6)*0.30*fine;
        if(dist < 1.2) heat += (granules(p*170.0) - 0.6)*0.22*(1.0 - smoothstep(0.4,1.2,dist));

        // sunspot groups stay within about 35 degrees of the equator
        float s = snoise(p*2.7 + vec3(0.0, t*0.05, t*0.03)) + 0.38*snoise(p*7.5) + 0.12*snoise(p*30.0 + warp);
        float band = smoothstep(0.62,0.38,abs(p.y))*smoothstep(0.03,0.12,abs(p.y));
        float penumbra = smoothstep(0.80,0.92,s)*band;
        float umbra = smoothstep(0.99,1.08,s)*band;
        float faculae = smoothstep(0.55,0.80,s)*(1.0-penumbra)*band;

        vec3 col = mix(vec3(0.42,0.045,0.002), vec3(0.95,0.23,0.010), smoothstep(0.12,0.55,heat));
        col = mix(col, vec3(1.0,0.50,0.06), smoothstep(0.50,0.84,heat));
        col = mix(col, vec3(1.0,0.82,0.34), smoothstep(0.82,1.15,heat));
        float fil = 0.5 + 0.5*snoise(p*55.0 + warp*5.0);
        col = mix(col, vec3(0.30,0.05,0.004)*(0.7+fil), penumbra*0.85);
        col = mix(col, vec3(0.05,0.008,0.0), umbra);

        float mu = max(dot(normalize(vN), normalize(cameraPosition - vWorld)), 0.0);
        float limb = 0.34 + 0.66*pow(mu, 0.55);
        col *= limb*1.95;
        col += vec3(1.0,0.75,0.3)*faculae*(1.0-mu)*0.9;
        col += vec3(1.4,0.30,0.03)*pow(1.0-mu, 3.0)*1.3;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function coronaMaterial() {
  return new ShaderMaterial({
    uniforms: { uTime: shared.uTime, uRadius: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uRadius; varying vec2 vP;
      void main(){
        vP = position.xy*10.0;
        vec4 mv = modelViewMatrix*vec4(0.0,0.0,0.0,1.0);
        mv.xy += position.xy*10.0*uRadius;
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vP;
      ${NOISE}
      void main(){
        float r = length(vP);
        if(r > 5.0 || r < 0.9) discard;
        vec2 u = vP/r;
        float s = fbm(vec3(u*2.3, r*0.55 - uTime*0.055), 4);
        float s2 = snoise(vec3(u*9.0, r*1.4 - uTime*0.11));
        float ray = snoise(vec3(u*4.5, uTime*0.025));
        float streamers = max(0.0, 0.75 + s*1.1 + s2*0.28 + ray*0.45);
        float inner = exp(-max(r-1.0,0.0)*11.0)*0.62;
        float outer = pow(1.0/max(r,1.0), 3.4)*0.30*streamers;
        float fade = 1.0 - smoothstep(2.6, 5.0, r);
        vec3 col = mix(vec3(1.0,0.34,0.05), vec3(1.0,0.70,0.34), exp(-(r-1.0)*3.0));
        gl_FragColor = vec4(col*(inner + outer)*fade*smoothstep(0.93,1.01,r), 1.0);
      }`,
    ...additive,
  });
}

/** Arched plasma loops that rise, erupt and fade, then reform elsewhere. */
function Prominences() {
  const arcs = useMemo(() => {
    const list = Array.from({ length: 11 }, (_, i) => {
      const a = new Vector3(1, 0, 0);
      const span = 0.14 + Math.random() * 0.34;
      const height = 0.08 + Math.random() * (i < 3 ? 0.42 : 0.2);
      const pts: Vector3[] = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        const angle = (t - 0.5) * span;
        const h = 0.985 + height * Math.pow(Math.sin(Math.PI * t), 0.8);
        pts.push(a.clone().applyAxisAngle(new Vector3(0, 0, 1), angle).multiplyScalar(h).add(new Vector3(0, 0, Math.sin(t * 9) * 0.012)));
      }
      const geometry = new TubeGeometry(new CatmullRomCurve3(pts), 64, 0.012 + Math.random() * 0.018, 10, false);
      const material = new ShaderMaterial({
        uniforms: { uTime: shared.uTime, uGrow: { value: 0 }, uAlpha: { value: 0 }, uSeed: { value: Math.random() * 50 } },
        vertexShader: /* glsl */ `
          uniform float uGrow; uniform float uTime; uniform float uSeed; varying vec2 vUv;
          ${NOISE}
          void main(){
            vUv = uv;
            float h = max(length(position) - 1.0, 0.0);
            vec3 p = normalize(position)*(min(length(position),1.0) + h*uGrow);
            p += 0.02*vec3(snoise(position*14.0 + uTime*0.4 + uSeed), snoise(position*14.0 - uTime*0.35), snoise(position*14.0 + 5.0 + uTime*0.3))*uGrow;
            gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform float uAlpha; uniform float uSeed; varying vec2 vUv;
          ${NOISE}
          void main(){
            float n = snoise(vec3(vUv.x*11.0 - uTime*0.9, vUv.y*5.0, uSeed)) + 0.5*snoise(vec3(vUv.x*34.0 - uTime*1.8, vUv.y*9.0, uSeed));
            float a = smoothstep(-0.5, 0.8, n)*uAlpha*(0.55 + 0.45*abs(cos(vUv.x*3.14159)));
            gl_FragColor = vec4(mix(vec3(1.3,0.17,0.02), vec3(2.3,0.8,0.14), smoothstep(0.2,1.0,n))*a, 1.0);
          }`,
        side: DoubleSide,
        ...additive,
      });
      return { geometry, material, life: Math.random(), period: 9 + Math.random() * 16 };
    });
    return list;
  }, []);
  const refs = useRef<(Mesh | null)[]>([]);

  const place = (m: Mesh) => {
    // Loops arise from the active latitudes.
    m.rotation.set((Math.random() - 0.5) * 1.3, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 1.1, 'YZX');
    m.rotateX(Math.random() * Math.PI);
  };
  const last = useRef(0);

  useFrame(() => {
    const dt = Math.abs(shared.uTime.value - last.current);
    last.current = shared.uTime.value;
    arcs.forEach((arc, i) => {
      const m = refs.current[i];
      if (!m) return;
      arc.life += dt / arc.period;
      if (arc.life >= 1) {
        arc.life = 0;
        place(m);
      }
      const t = arc.life;
      // rise, hold, then erupt outward while fading
      arc.material.uniforms.uGrow.value = t < 0.3 ? t / 0.3 : 1 + Math.max(0, t - 0.72) * 3.4;
      arc.material.uniforms.uAlpha.value = Math.min(1, t / 0.15) * (1 - Math.max(0, (t - 0.72) / 0.28));
    });
  });

  return (
    <>
      {arcs.map((arc, i) => (
        <mesh
          key={i}
          ref={(m) => {
            if (m && !refs.current[i]) place(m);
            refs.current[i] = m;
          }}
          geometry={arc.geometry}
          material={arc.material}
        />
      ))}
    </>
  );
}

function particleGeometry(count: number, fill: (dir: Vector3, seed: Float32Array, i: number) => void) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 2);
  const d = new Vector3();
  for (let i = 0; i < count; i++) {
    d.randomDirection();
    fill(d, seed, i);
    d.toArray(pos, i * 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new BufferAttribute(seed, 2));
  return g;
}

const SPARK_FRAGMENT = /* glsl */ `
  varying float vA; uniform vec3 uColor;
  void main(){
    float a = max(0.0, 1.0 - length(gl_PointCoord - 0.5)*2.0);
    gl_FragColor = vec4(uColor*a*vA, 1.0);
  }`;

/** Solar wind streaming outward plus periodic coronal mass ejections. Unit-radius space. */
function Ejecta() {
  const quality = useStore((s) => s.quality);
  const n = QUALITY[quality].sunParticles;
  const wind = useMemo(() => {
    const geometry = particleGeometry(n, (_, seed, i) => {
      seed[i * 2] = Math.random();
      seed[i * 2 + 1] = 0.5 + Math.random();
    });
    const material = new ShaderMaterial({
      uniforms: { uTime: shared.uTime, uPixelScale: shared.uPixelScale, uRadius: { value: 1 }, uColor: { value: new Vector3(1.5, 0.75, 0.25) } },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform float uPixelScale; uniform float uRadius; attribute vec2 aSeed; varying float vA;
        void main(){
          float t = fract(aSeed.x + uTime*0.028*aSeed.y);
          vec3 p = position*(1.02 + t*4.5);
          vec4 mv = modelViewMatrix*vec4(p,1.0);
          gl_Position = projectionMatrix*mv;
          gl_PointSize = clamp(0.008*uRadius*uPixelScale/-mv.z, 1.0, 3.5);
          vA = (1.0-t)*(1.0-t)*smoothstep(0.0,0.05,t)*0.6;
        }`,
      fragmentShader: SPARK_FRAGMENT,
      ...additive,
    });
    return { geometry, material };
  }, [n]);

  const cme = useMemo(() => {
    const geometry = particleGeometry(n, (d, seed, i) => {
      // a cone around +X: a bubble-shaped front with a trailing core
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.55;
      d.set(1, Math.cos(a) * r, Math.sin(a) * r).normalize();
      seed[i * 2] = Math.random() < 0.7 ? 0.9 + Math.random() * 0.15 : Math.random() * 0.8;
      seed[i * 2 + 1] = Math.random();
    });
    const material = new ShaderMaterial({
      uniforms: { uAge: { value: 0 }, uPixelScale: shared.uPixelScale, uRadius: { value: 1 }, uColor: { value: new Vector3(2.2, 0.7, 0.18) } },
      vertexShader: /* glsl */ `
        uniform float uAge; uniform float uPixelScale; uniform float uRadius; attribute vec2 aSeed; varying float vA;
        ${NOISE}
        void main(){
          float reach = uAge*2.6*aSeed.x;
          vec3 p = position*(1.0 + reach);
          p += vec3(snoise(position*5.0 + uAge*2.0), snoise(position*5.0 + 9.0), snoise(position*5.0 + 17.0))*0.16*reach;
          vec4 mv = modelViewMatrix*vec4(p,1.0);
          gl_Position = projectionMatrix*mv;
          gl_PointSize = clamp((0.012 + 0.030*uAge*aSeed.y)*uRadius*uPixelScale/-mv.z, 1.0, 14.0);
          vA = smoothstep(0.0,0.08,uAge)*(1.0-uAge)*(1.0-uAge)*(0.55-0.45*aSeed.y);
        }`,
      fragmentShader: SPARK_FRAGMENT,
      ...additive,
    });
    return { geometry, material };
  }, [n]);

  const burst = useRef<Mesh>(null);
  const state = useRef({ age: 0.15, wait: 0, last: 0 });

  useFrame(() => {
    const s = state.current;
    const dt = Math.abs(shared.uTime.value - s.last);
    s.last = shared.uTime.value;
    if (s.wait > 0) s.wait -= dt;
    else {
      s.age += dt / 8;
      if (s.age >= 1) {
        s.age = 0;
        s.wait = 3 + Math.random() * 7;
        burst.current?.rotation.set(0, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 1.4, 'YZX');
      }
    }
    cme.material.uniforms.uAge.value = s.wait > 0 ? 0 : s.age;
    wind.material.uniforms.uRadius.value = body('sun').radius;
    cme.material.uniforms.uRadius.value = body('sun').radius;
  });

  return (
    <>
      <points geometry={wind.geometry} material={wind.material} frustumCulled={false} />
      <points ref={burst as never} geometry={cme.geometry} material={cme.material} frustumCulled={false} />
    </>
  );
}

/** Schematic dipole and active-region field lines (illustrative, toggled off by default). */
function MagneticField() {
  const show = useStore((s) => s.toggles.magnetic);
  const { geometry, material } = useMemo(() => {
    const pos: number[] = [];
    const along: number[] = [];
    const push = (pts: Vector3[], phase: number) => {
      for (let i = 0; i < pts.length - 1; i++) {
        pos.push(...pts[i].toArray(), ...pts[i + 1].toArray());
        along.push(i / pts.length + phase, (i + 1) / pts.length + phase);
      }
    };
    for (let k = 0; k < 16; k++) {
      const lon = (k / 16) * Math.PI * 2;
      for (const L of [1.5, 2.1, 3.2, 5]) {
        const th0 = Math.asin(Math.sqrt(1 / L));
        const pts: Vector3[] = [];
        for (let i = 0; i <= 60; i++) {
          const th = th0 + (i / 60) * (Math.PI - 2 * th0);
          const r = L * Math.sin(th) ** 2;
          pts.push(new Vector3(r * Math.sin(th) * Math.cos(lon), r * Math.cos(th), r * Math.sin(th) * Math.sin(lon)));
        }
        push(pts, Math.random());
      }
    }
    for (let region = 0; region < 9; region++) {
      const c = new Vector3().randomDirection();
      c.y *= 0.45;
      c.normalize();
      const u = new Vector3(0, 1, 0).cross(c).normalize();
      const v = c.clone().cross(u);
      for (let k = 0; k < 7; k++) {
        const span = 0.1 + k * 0.025, height = 0.06 + k * 0.05;
        const pts: Vector3[] = [];
        for (let i = 0; i <= 30; i++) {
          const t = i / 30;
          const p = c.clone().addScaledVector(u, (t - 0.5) * span * 2).addScaledVector(v, (k - 3) * 0.018).normalize();
          pts.push(p.multiplyScalar(1 + height * Math.sin(Math.PI * t)));
        }
        push(pts, Math.random());
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geometry.setAttribute('aAlong', new BufferAttribute(new Float32Array(along), 1));
    const material = new ShaderMaterial({
      uniforms: { uTime: shared.uTime },
      vertexShader: /* glsl */ `
        attribute float aAlong; varying float vT; varying float vR;
        void main(){ vT = aAlong; vR = length(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; varying float vT; varying float vR;
        void main(){
          float pulse = pow(fract(vT*4.0 - uTime*0.35), 6.0);
          float a = (0.10 + pulse*0.8)/(0.6 + vR*0.35);
          gl_FragColor = vec4(vec3(0.35,0.65,1.4)*a, 1.0);
        }`,
      ...additive,
    });
    return { geometry, material };
  }, []);
  return <lineSegments visible={show} geometry={geometry} material={material} frustumCulled={false} />;
}

export function Sun() {
  const surface = useMemo(photosphere, []);
  const corona = useMemo(coronaMaterial, []);
  const plane = useMemo(() => new PlaneGeometry(1, 1), []);
  const group = useRef<Group>(null);
  const spin = useRef<Group>(null);
  const scaled = useRef<Group>(null);

  useFrame(() => {
    const b = body('sun');
    group.current!.position.copy(b.position).sub(world.origin);
    scaled.current!.scale.setScalar(b.radius);
    spin.current!.quaternion.copy(b.quaternion);
    surface.uniforms.uRadius.value = b.radius;
    corona.uniforms.uRadius.value = b.radius;
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4) return;
    e.stopPropagation();
    useStore.getState().select('sun');
  };

  return (
    <group ref={group}>
      <group ref={scaled}>
        <group ref={spin}>
          <mesh geometry={SPHERE_LODS[2]} material={surface} onClick={pick} />
          <Prominences />
          <MagneticField />
        </group>
        <Ejecta />
      </group>
      <mesh geometry={plane} material={corona} frustumCulled={false} raycast={() => null} />
    </group>
  );
}
