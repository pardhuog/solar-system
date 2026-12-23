import { useMemo } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, ShaderMaterial, Vector3 } from 'three';
import { shared } from './shared';

interface Vent {
  lat: number;
  lon: number;
  height: number; // body radii
  spread: number;
}

/** Ballistic particle jets (Enceladus geysers, Io volcanic plumes), drawn in body-local space. */
export function Plumes({ vents, color, perVent = 260, size = 0.022, strength = 0.55, radius }: { vents: Vent[]; color: string; perVent?: number; size?: number; strength?: number; radius: () => number }) {
  const { geometry, material } = useMemo(() => {
    const n = vents.length * perVent;
    const dir = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const seed = new Float32Array(n * 2);
    const d = new Vector3(), r = new Vector3();
    let i = 0;
    for (const v of vents) {
      const la = (v.lat * Math.PI) / 180, lo = (v.lon * Math.PI) / 180;
      d.set(Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo));
      for (let k = 0; k < perVent; k++, i++) {
        r.randomDirection().addScaledVector(d, -r.dot(d)).multiplyScalar(v.spread * Math.random());
        d.toArray(dir, i * 3);
        r.addScaledVector(d, v.height * (0.7 + 0.3 * Math.random())).toArray(vel, i * 3);
        seed[i * 2] = Math.random();
        seed[i * 2 + 1] = 0.6 + Math.random() * 0.8;
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(dir, 3));
    geometry.setAttribute('aVel', new BufferAttribute(vel, 3));
    geometry.setAttribute('aSeed', new BufferAttribute(seed, 2));
    const material = new ShaderMaterial({
      uniforms: { uTime: shared.uTime, uPixelScale: shared.uPixelScale, uRadius: { value: 1 }, uColor: { value: new Color(color) } },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform float uPixelScale; uniform float uRadius;
        attribute vec3 aVel; attribute vec2 aSeed;
        varying float vA;
        void main(){
          float t = fract(uTime*0.16*aSeed.y + aSeed.x);
          vec3 p = position*(1.0 - 0.55*t*t*dot(aVel,position)) + aVel*t;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min(${size.toFixed(4)}*uRadius*uPixelScale/-mv.z*(0.5+t), 24.0);
          vA = (1.0-t)*(1.0-t)*smoothstep(0.0,0.05,t);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying float vA;
        void main(){
          float a = max(0.0, 1.0 - length(gl_PointCoord - 0.5)*2.0);
          gl_FragColor = vec4(uColor*a*a*vA*${strength.toFixed(3)}, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    return { geometry, material };
  }, [vents, color, perVent, size, strength]);

  return <points geometry={geometry} material={material} frustumCulled={false} onBeforeRender={() => (material.uniforms.uRadius.value = radius())} />;
}
