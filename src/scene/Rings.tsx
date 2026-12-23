import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Quaternion, RingGeometry, ShaderMaterial, Vector3,
} from 'three';
import { NOISE } from '../gl/noise';
import { rockGeometry } from '../gl/geometry';
import type { RingSystem } from '../gl/ringTextures';
import { body, world } from '../sim/world';
import { QUALITY, useStore } from '../state/store';
import { occluderUniforms } from './shells';
import { ECLIPSE } from './planetShader';
import { shared } from './shared';

export function Rings({ id, system, particles = false }: { id: string; system: RingSystem; particles?: boolean }) {
  const { geometry, material } = useMemo(() => {
    const geometry = new RingGeometry(system.inner, system.outer, 256, 1);
    geometry.rotateX(-Math.PI / 2);
    const material = new ShaderMaterial({
      uniforms: {
        uMap: { value: system.texture },
        uRange: { value: [system.inner, system.outer] },
        uCenter: { value: new Vector3() },
        uNormal: { value: new Vector3(0, 1, 0) },
        uRadius: { value: 1 },
        uTime: shared.uTime,
        uSunPos: shared.uSunPos,
        ...occluderUniforms(),
      },
      vertexShader: /* glsl */ `
        varying vec3 vLocal; varying vec3 vWorld;
        void main(){
          vLocal = position;
          vec4 w = modelMatrix * vec4(position,1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform vec2 uRange; uniform vec3 uCenter; uniform vec3 uNormal; uniform float uRadius; uniform float uTime; uniform vec3 uSunPos;
        varying vec3 vLocal; varying vec3 vWorld;
        ${NOISE}
        ${ECLIPSE}
        void main(){
          float r = length(vLocal.xz);
          float u = (r - uRange.x)/(uRange.y - uRange.x);
          vec4 t = texture(uMap, vec2(u, 0.5));
          if(t.a < 0.004) discard;
          float camDist = length(cameraPosition - vWorld)/uRadius;
          vec3 base = pow(t.rgb, vec3(2.2));
          float aa = fwidth(r);
          float alpha = t.a*smoothstep(uRange.x, uRange.x + aa*2.0, r)*(1.0 - smoothstep(uRange.y - aa*2.0, uRange.y, r));
          if(camDist < 2.5){
            // particle clumps orbiting at Keplerian speeds
            float k = 1.0 - smoothstep(0.6, 2.5, camDist);
            float ang = atan(vLocal.z, vLocal.x) + uTime*0.22*pow(r,-1.5);
            float g = snoise(vec3(cos(ang)*r*46.0, sin(ang)*r*46.0, r*130.0));
            float g2 = snoise(vec3(r*420.0, 1.0, 1.0));
            base *= 1.0 + (g*0.20 + g2*0.22)*k;
            alpha = clamp(alpha*(1.0 + (g*0.22 + g2*0.35)*k), 0.0, 1.0);
          }
          vec3 L = normalize(uSunPos - vWorld);
          vec3 V = normalize(cameraPosition - vWorld);
          float sl = dot(uNormal, L), sv = dot(uNormal, V);
          float lit = sl*sv >= 0.0 ? 1.0 : 0.38*(1.0 - t.a*0.6);
          lit *= 0.45 + 0.55*sqrt(abs(sl));
          vec3 oc = vWorld - uCenter;
          float b = dot(oc, L);
          float shade = 1.0;
          if(b < 0.0) shade = smoothstep(0.985, 1.015, length(oc - L*b)/uRadius);
          vec3 col = base*(lit*1.15*shade*eclipseLight(vWorld,L) + 0.012);
          alpha *= mix(0.35, 1.0, smoothstep(0.02, 0.30, camDist));
          gl_FragColor = vec4(col, alpha);
        }`,
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    return { geometry, material };
  }, [system]);

  const group = useRef<Group>(null);
  useFrame(() => {
    const b = body(id);
    const g = group.current!;
    g.position.copy(b.position).sub(world.origin);
    g.quaternion.copy(b.quaternion);
    g.scale.setScalar(b.radius);
    material.uniforms.uCenter.value.copy(g.position);
    material.uniforms.uNormal.value.set(0, 1, 0).applyQuaternion(b.quaternion);
    material.uniforms.uRadius.value = b.radius;
  });

  return (
    <group ref={group}>
      <mesh geometry={geometry} material={material} renderOrder={2} />
      {particles && <RingParticles id={id} system={system} />}
    </group>
  );
}

/**
 * Rocks in a tile that wraps around the camera, so the ring stays dense wherever you fly.
 * Sizes are enlarged for visibility: real ring particles are mostly centimetres to metres.
 */
function RingParticles({ id, system }: { id: string; system: RingSystem }) {
  const quality = useStore((s) => s.quality);
  const count = QUALITY[quality].ringRocks;
  const mesh = useRef<Mesh>(null);

  const { geometry, material } = useMemo(() => {
    const base = rockGeometry(11, 1, 0.7);
    const geometry = new InstancedBufferGeometry();
    geometry.index = base.index;
    geometry.setAttribute('position', base.getAttribute('position'));
    geometry.setAttribute('normal', base.getAttribute('normal'));
    const data = new Float32Array(count * 4);
    for (let i = 0; i < count * 4; i++) data[i] = Math.random();
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(data, 4));
    geometry.instanceCount = count;
    const material = new ShaderMaterial({
      uniforms: {
        uMap: { value: system.texture },
        uRange: { value: [system.inner, system.outer] },
        uCam: { value: new Vector3() },
        uRadius: { value: 1 },
        uCenter: { value: new Vector3() },
        uTime: shared.uTime,
        uSunPos: shared.uSunPos,
      },
      vertexShader: /* glsl */ `
        uniform sampler2D uMap; uniform vec2 uRange; uniform vec3 uCam; uniform float uTime; uniform vec3 uSunPos; uniform vec3 uCenter; uniform float uRadius;
        attribute vec4 aSeed;
        varying vec3 vColor;
        const float TILE = 0.42;
        void main(){
          float rc = length(uCam.xz), tc = atan(uCam.z, uCam.x);
          float r = rc + mod(aSeed.x*TILE - rc + TILE*0.5, TILE) - TILE*0.5;
          float s = mod(aSeed.y*TILE + uTime*0.22*pow(r,-0.5) - tc*r + TILE*0.5, TILE) - TILE*0.5;
          float th = tc + s/r;
          float u = (r - uRange.x)/(uRange.y - uRange.x);
          vec4 t = textureLod(uMap, vec2(clamp(u,0.0,1.0), 0.5), 0.0);
          float present = step(0.0,u)*step(u,1.0)*step(fract(aSeed.z*13.7), t.a*1.1);
          vec3 c = vec3(r*cos(th), (aSeed.w - 0.5)*0.009, r*sin(th));
          float edge = 1.0 - smoothstep(0.6, 1.0, length(vec2(r-rc, s))/(TILE*0.5));
          float nearPlane = 1.0 - smoothstep(0.25, 0.6, abs(uCam.y));
          float size = (0.0005 + 0.0019*pow(aSeed.z, 6.0))*present*edge*nearPlane;
          float a = uTime*(aSeed.w - 0.5)*2.0;
          vec3 p = position;
          p.xy = mat2(cos(a), -sin(a), sin(a), cos(a))*p.xy;
          p.yz = mat2(cos(a*0.7), -sin(a*0.7), sin(a*0.7), cos(a*0.7))*p.yz;
          vec4 w = modelMatrix * vec4(c + p*size, 1.0);
          vec3 n = normalize(mat3(modelMatrix)*normal);
          vec3 L = normalize(uSunPos - w.xyz);
          vec3 oc = w.xyz - uCenter;
          float b = dot(oc,L);
          float shade = b < 0.0 ? smoothstep(0.985,1.015,length(oc - L*b)/uRadius) : 1.0;
          vColor = pow(mix(t.rgb, vec3(0.88,0.92,0.98), 0.25), vec3(2.2))*(0.06 + 1.5*max(dot(n,L),0.0)*shade)*(0.7+0.6*aSeed.y);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `varying vec3 vColor; void main(){ gl_FragColor = vec4(vColor, 1.0); }`,
    });
    return { geometry, material };
  }, [count, system]);

  const inverse = useMemo(() => new Quaternion(), []);
  useFrame(({ camera }) => {
    const b = body(id);
    const center = material.uniforms.uCenter.value as Vector3;
    center.copy(b.position).sub(world.origin);
    const local = material.uniforms.uCam.value as Vector3;
    local.copy(camera.position).sub(center).applyQuaternion(inverse.copy(b.quaternion).invert()).divideScalar(b.radius);
    material.uniforms.uRadius.value = b.radius;
    mesh.current!.visible = Math.abs(local.y) < 0.6 && Math.hypot(local.x, local.z) < system.outer + 0.3;
  });

  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} />;
}
