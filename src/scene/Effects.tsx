import { useFrame } from '@react-three/fiber';
import { Bloom, DepthOfField, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { useMemo } from 'react';
import { AdditiveBlending, InstancedBufferAttribute, InstancedBufferGeometry, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from 'three';
import { body, world } from '../sim/world';
import { QUALITY, useStore } from '../state/store';
import { occluded } from './Labels';

/** Glare on the Sun plus a few faint ghosts mirrored through the screen centre. */
export function LensFlare() {
  const { geometry, material } = useMemo(() => {
    // position along the sun->centre axis, size, brightness, shape (0 glare, 1 disc, 2 ring)
    const ghosts = [
      [0, 0.34, 0.34, 0], [0.62, 0.045, 0.030, 1], [0.86, 0.022, 0.045, 1], [1.28, 0.075, 0.018, 1], [1.62, 0.13, 0.014, 2], [1.95, 0.05, 0.022, 1],
    ];
    const tints = [[1, 0.8, 0.55], [0.5, 0.8, 1], [1, 0.75, 0.45], [0.45, 0.6, 1], [0.7, 0.5, 1], [0.4, 0.95, 0.8]];
    const plane = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.getAttribute('position'));
    geometry.setAttribute('aGhost', new InstancedBufferAttribute(new Float32Array(ghosts.flat()), 4));
    geometry.setAttribute('aTint', new InstancedBufferAttribute(new Float32Array(tints.flat()), 3));
    geometry.instanceCount = ghosts.length;
    const material = new ShaderMaterial({
      uniforms: { uSun: { value: new Vector2() }, uAspect: { value: 1 }, uVis: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform vec2 uSun; uniform float uAspect; attribute vec4 aGhost; attribute vec3 aTint;
        varying vec2 vP; varying vec3 vC; varying float vShape;
        void main(){
          vP = position.xy; vC = aTint*aGhost.z; vShape = aGhost.w;
          vec2 c = uSun*(1.0 - aGhost.x);
          gl_Position = vec4(c + position.xy*aGhost.y*vec2(1.0/uAspect,1.0), 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uVis; varying vec2 vP; varying vec3 vC; varying float vShape;
        void main(){
          float r = length(vP);
          if(r > 1.0) discard;
          float a;
          if(vShape < 0.5){
            float star = pow(max(0.0, 1.0-abs(vP.y)*26.0),2.0)*pow(max(0.0,1.0-abs(vP.x)),4.0) + pow(max(0.0, 1.0-abs(vP.x)*26.0),2.0)*pow(max(0.0,1.0-abs(vP.y)),4.0);
            a = exp(-r*9.0)*1.6*(1.0-r) + star*0.22;
          } else if(vShape < 1.5) a = 0.6*exp(-r*r*3.2);
          else a = 0.35*exp(-pow((r-0.7)/0.13,2.0));
          a *= 1.0 - smoothstep(0.9,1.0,r);
          gl_FragColor = vec4(vC*a*uVis, 1.0);
        }`,
      transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
    });
    return { geometry, material };
  }, []);

  const v = useMemo(() => new Vector3(), []);
  const w = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }, dt) => {
    const sun = body('sun');
    w.copy(sun.position).sub(world.origin);
    const dist = w.distanceTo(camera.position);
    v.copy(w).project(camera);
    const px = sun.radius / dist;
    let vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && !occluded(camera.position, w, 'sun') ? 1 : 0;
    // The disc itself carries the brightness when it is large on screen.
    vis *= 1 - Math.min(1, Math.max(0, (px - 0.04) / 0.14)) * 0.95;
    const u = material.uniforms;
    u.uVis.value += (vis - u.uVis.value) * Math.min(1, dt * 9);
    u.uSun.value.set(v.x, v.y);
    u.uAspect.value = size.width / size.height;
  });
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={50} raycast={() => null} />;
}

const ORIGIN = new Vector3();

export function Effects() {
  const quality = useStore((s) => s.quality);
  const focus = useStore((s) => s.focus);
  const view = useStore((s) => s.view);
  const event = useStore((s) => s.event);
  const scientific = useStore((s) => s.scientific);
  const q = QUALITY[quality];
  // Depth of field only suits close-ups, where the focused body sits at the scene origin.
  const dof = q.dof && !event && !scientific && focus !== 'sun' && (view === 'closeup' || view === 'tour');
  return (
    <EffectComposer key={`${quality}-${dof}`} multisampling={q.msaa} enableNormalPass={false}>
      {dof ? <DepthOfField target={ORIGIN} worldFocusRange={body(focus).def.visualRadius * 9} bokehScale={2.2} resolutionScale={0.5} /> : <></>}
      <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.95} luminanceSmoothing={0.25} radius={0.72} levels={quality === 'low' ? 5 : 7} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.25} darkness={0.55} />
      {q.msaa === 0 ? <SMAA /> : <></>}
    </EffectComposer>
  );
}
