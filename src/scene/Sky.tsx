import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CubeCamera, HalfFloatType, Mesh, Scene, ShaderMaterial, SphereGeometry,
  Vector3, WebGLCubeRenderTarget,
} from 'three';
import { CONSTELLATIONS } from '../data/constellations';
import { NOISE } from '../gl/noise';
import { equatorialDirection } from '../sim/ephemeris';
import { QUALITY, useStore } from '../state/store';
import { world } from '../sim/world';
import { cameraScale, daylight, shared } from './shared';

/** Galactic frame in scene axes (north pole and centre from their J2000 coordinates). */
const GAL_N = equatorialDirection(192.8595 / 15, 27.1283).normalize();
const GAL_C = equatorialDirection(266.405 / 15, -28.936).normalize();
GAL_C.addScaledVector(GAL_N, -GAL_C.dot(GAL_N)).normalize();
const GAL_E = new Vector3().crossVectors(GAL_N, GAL_C);

/** Places geometry at infinity: rotation only, pinned to the far plane. */
const INFINITE = /* glsl */ `
vec4 atInfinity(vec3 dir){
  vec4 p = projectionMatrix*vec4(mat3(viewMatrix)*dir*10.0, 1.0);
  p.z = p.w*0.999999;
  return p;
}
`;

/** The Milky Way, nebulae and nearby galaxies are painted once into a cube map. */
function useDeepSky() {
  const { gl, scene } = useThree();
  const quality = useStore((s) => s.quality);
  useEffect(() => {
    const size = quality === 'low' ? 512 : quality === 'medium' ? 1024 : 2048;
    const target = new WebGLCubeRenderTarget(size, { type: HalfFloatType, generateMipmaps: false });
    const material = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: {
        uN: { value: GAL_N }, uC: { value: GAL_C }, uE: { value: GAL_E },
        uOrion: { value: equatorialDirection(5.588, -5.39) }, uCarina: { value: equatorialDirection(10.75, -59.87) },
        uAndromeda: { value: equatorialDirection(0.712, 41.27) }, uLMC: { value: equatorialDirection(5.39, -69.75) }, uSMC: { value: equatorialDirection(0.877, -72.8) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        uniform vec3 uN; uniform vec3 uC; uniform vec3 uE; uniform vec3 uOrion; uniform vec3 uCarina; uniform vec3 uAndromeda; uniform vec3 uLMC; uniform vec3 uSMC;
        ${NOISE}
        float cloud(vec3 d, vec3 c, float w){ float q = acos(clamp(dot(d,c),-1.0,1.0))/w; return exp(-q*q); }
        float galaxy(vec3 d, vec3 c, float major, float minor, float tilt){
          vec3 u = normalize(cross(vec3(0.0,1.0,0.0), c)), v = cross(c,u);
          vec2 q = vec2(dot(d,u), dot(d,v));
          q = mat2(cos(tilt),-sin(tilt),sin(tilt),cos(tilt))*q;
          float r = length(q/vec2(major,minor));
          return dot(d,c) > 0.0 ? exp(-r*2.2) + 1.8*exp(-r*r*40.0) : 0.0;
        }
        void main(){
          vec3 d = normalize(vDir);
          float b = asin(clamp(dot(d,uN),-1.0,1.0));
          float l = atan(dot(d,uE), dot(d,uC));
          float n = fbm(d*3.0, 6), n2 = fbm(d*8.0 + 5.0, 6);
          float width = 0.13 + 0.05*cos(l) + n*0.05;
          float disc = exp(-pow(b/width, 2.0))*(0.55 + 0.35*cos(l))*(0.8 + n*0.9 + n2*0.7);
          float bulge = exp(-(l*l/0.18 + b*b/0.030));
          float lane = exp(-pow((b - n*0.055)/0.045, 2.0))*smoothstep(-0.25,0.45, n2 + 0.35 + 0.25*cos(l));
          float rift = smoothstep(0.05, 0.5, fbm(d*6.0 + 21.0, 6) + 0.15)*exp(-pow(b/0.12,2.0));
          vec3 col = vec3(0.0011,0.0014,0.0024);
          col += max(disc,0.0)*mix(vec3(0.050,0.057,0.080), vec3(0.094,0.077,0.060), exp(-l*l*0.6));
          col += bulge*vec3(0.17,0.125,0.080);
          col *= 1.0 - 0.82*lane;
          col *= 1.0 - 0.45*rift;
          float hii = smoothstep(0.45,0.9,snoise(d*30.0+3.0))*exp(-pow(b/0.05,2.0))*(0.6+n2);
          col += max(hii,0.0)*vec3(0.018,0.005,0.009);
          // faint nebulosity away from the plane
          float veil1 = smoothstep(0.12,0.75, fbm(d*1.7 + 9.0, 6));
          float veil2 = smoothstep(0.18,0.80, fbm(d*1.9 + 31.0, 6));
          col += veil1*vec3(0.0045,0.0070,0.0140) + veil2*vec3(0.0085,0.0040,0.0105);
          float tex = 0.6 + 0.9*fbm(d*40.0, 5);
          col += cloud(d,uOrion,0.030)*vec3(0.13,0.06,0.10)*tex + cloud(d,uOrion,0.12)*vec3(0.014,0.005,0.012)*(1.0+n2);
          col += cloud(d,uCarina,0.040)*vec3(0.12,0.05,0.06)*tex;
          col += galaxy(d,uAndromeda,0.030,0.0085,0.6)*vec3(0.10,0.093,0.105);
          col += cloud(d,uLMC,0.060)*vec3(0.055,0.058,0.075)*(0.7+fbm(d*30.0,4)) + cloud(d,uSMC,0.030)*vec3(0.040,0.043,0.055);
          for(int i=0;i<26;i++){
            vec3 h = hash33(vec3(float(i)*3.1, 7.7, 1.3))*2.0-1.0;
            vec3 c = normalize(h);
            vec3 k = hash33(vec3(float(i)*1.7, 2.2, 9.1));
            col += galaxy(d, c, 0.0045+0.005*k.x, 0.0015+0.003*k.y, k.z*6.28)*mix(vec3(0.05,0.045,0.04), vec3(0.035,0.042,0.06), k.y);
          }
          gl_FragColor = vec4(max(col, 0.0), 1.0);
        }`,
    });
    const sphere = new SphereGeometry(10, 32, 16);
    const bake = new Scene();
    bake.add(new Mesh(sphere, material));
    const cam = new CubeCamera(0.1, 100, target);
    cam.update(gl, bake);
    scene.background = target.texture;
    material.dispose();
    sphere.dispose();
    return () => {
      if (scene.background === target.texture) scene.background = null;
      target.dispose();
    };
  }, [gl, scene, quality]);
}

const PALETTE = [[0.62, 0.72, 1.0], [0.78, 0.85, 1.0], [1.0, 1.0, 1.0], [1.0, 0.95, 0.84], [1.0, 0.82, 0.62], [1.0, 0.68, 0.46]];

function Stars() {
  const quality = useStore((s) => s.quality);
  const count = QUALITY[quality].stars;
  const { geometry, material } = useMemo(() => {
    const named = CONSTELLATIONS.flatMap((c) => c.stars.map(([ra, dec]) => equatorialDirection(ra, dec)));
    const total = count + named.length;
    const pos = new Float32Array(total * 3), color = new Float32Array(total * 3), info = new Float32Array(total * 3);
    const d = new Vector3();
    for (let i = 0; i < total; i++) {
      let mag: number;
      if (i < named.length) {
        d.copy(named[i]);
        mag = 0.72 + Math.random() * 0.28;
      } else {
        d.randomDirection();
        // about half of the faint stars crowd toward the galactic plane
        if (Math.random() < 0.5) d.addScaledVector(GAL_N, -d.dot(GAL_N) * (0.72 + 0.26 * Math.random())).normalize();
        mag = Math.pow(Math.random(), 5.5) * 0.85 + 0.06;
      }
      d.toArray(pos, i * 3);
      const c = PALETTE[Math.floor(Math.pow(Math.random(), 0.9) * PALETTE.length)];
      color.set(c, i * 3);
      info.set([mag, Math.random() * 6.28, 0.6 + Math.random() * 2.6], i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(pos, 3));
    geometry.setAttribute('aColor', new BufferAttribute(color, 3));
    geometry.setAttribute('aInfo', new BufferAttribute(info, 3));
    const material = new ShaderMaterial({
      uniforms: { uClock: { value: 0 }, uDpr: { value: 1 }, uDaylight: daylight },
      vertexShader: /* glsl */ `
        uniform float uClock; uniform float uDpr; uniform float uDaylight; attribute vec3 aColor; attribute vec3 aInfo; varying vec3 vColor;
        ${INFINITE}
        void main(){
          gl_Position = atInfinity(position);
          float tw = 1.0 + 0.24*sin(uClock*aInfo.z + aInfo.y)*sin(uClock*aInfo.z*0.37 + aInfo.y*2.0);
          float m = aInfo.x;
          gl_PointSize = (1.35 + 3.1*m*m)*uDpr;
          vColor = aColor*(0.10 + 1.55*m*m)*tw*(1.0 - uDaylight);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main(){
          float r = length(gl_PointCoord - 0.5)*2.0;
          float a = exp(-r*r*3.5)*(1.0 - smoothstep(0.8,1.0,r));
          gl_FragColor = vec4(vColor*a*1.5, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    });
    return { geometry, material };
  }, [count]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ clock, gl, scene }) => {
    scene.backgroundIntensity = 1 - daylight.value;
    material.uniforms.uClock.value = clock.elapsedTime;
    material.uniforms.uDpr.value = gl.getPixelRatio();
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={-10} raycast={() => null} />;
}

function ConstellationLines() {
  const show = useStore((s) => s.toggles.constellations);
  const { geometry, material } = useMemo(() => {
    const pos: number[] = [];
    const a = new Vector3(), b = new Vector3();
    for (const c of CONSTELLATIONS) {
      for (const [i, j] of c.lines) {
        a.copy(equatorialDirection(...c.stars[i]));
        b.copy(equatorialDirection(...c.stars[j]));
        // stop short of the stars themselves
        const p = a.clone().lerp(b, 0.07).normalize(), q = b.clone().lerp(a, 0.07).normalize();
        pos.push(...p.toArray(), ...q.toArray());
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    const material = new ShaderMaterial({
      vertexShader: `${INFINITE} void main(){ gl_Position = atInfinity(position); }`,
      fragmentShader: `void main(){ gl_FragColor = vec4(0.16,0.30,0.55,1.0); }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    });
    return { geometry, material };
  }, []);
  return <lineSegments visible={show} geometry={geometry} material={material} frustumCulled={false} renderOrder={-9} raycast={() => null} />;
}

/** A sparse shell of dust motes around the camera, giving a sense of motion. */
function CosmicDust() {
  const { geometry, material } = useMemo(() => {
    const n = 500;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) pos[i] = Math.random();
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(pos, 3));
    const material = new ShaderMaterial({
      uniforms: { uCam: { value: new Vector3() }, uSpan: { value: 1 }, uPixelScale: shared.uPixelScale, uDaylight: daylight },
      vertexShader: /* glsl */ `
        uniform vec3 uCam; uniform float uSpan; uniform float uPixelScale; uniform float uDaylight; varying float vA;
        void main(){
          vec3 p = (fract(position - uCam/uSpan) - 0.5)*uSpan;
          vec4 mv = vec4(mat3(viewMatrix)*p, 1.0);
          gl_Position = projectionMatrix*mv;
          float r = length(p)/uSpan;
          vA = smoothstep(0.03,0.12,r)*(1.0 - smoothstep(0.3,0.5,r))*(1.0 - uDaylight);
          gl_PointSize = clamp(0.0011*uSpan*uPixelScale/max(-mv.z,1e-6), 1.0, 3.0);
        }`,
      fragmentShader: `varying float vA; void main(){ float a = max(0.0,1.0-length(gl_PointCoord-0.5)*2.0); gl_FragColor = vec4(vec3(0.42,0.50,0.62)*a*vA*0.30,1.0); }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    });
    return { geometry, material };
  }, []);
  useFrame(({ camera }) => {
    // quantise the span so motes do not swim while zooming
    const q = Math.pow(2, Math.round(Math.log2(Math.max(cameraScale.value, 1e-4) * 1.2)));
    const cam = material.uniforms.uCam.value as Vector3;
    cam.copy(camera.position);
    if (cameraScale.free) cam.add(world.origin);
    cam.set(cam.x % q, cam.y % q, cam.z % q);
    material.uniforms.uSpan.value = q;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}

export function Sky() {
  useDeepSky();
  return (
    <>
      <Stars />
      <ConstellationLines />
      <CosmicDust />
    </>
  );
}
