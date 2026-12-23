import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, Group, Mesh, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import { BODIES, moonsOf, type BodyDef } from '../data/bodies';
import { irregularGeometry, lodFor, SPHERE_LODS } from '../gl/geometry';
import { haumeaRing, saturnRings, uranusRings, type RingSystem } from '../gl/ringTextures';
import { textures } from '../gl/textureLib';
import { clock } from '../sim/clock';
import { body, shadowGeometry, world, type Occluder } from '../sim/world';
import { useStore } from '../state/store';
import { PLANET_FRAGMENT, PLANET_VERTEX } from './planetShader';
import { Plumes } from './Plumes';
import { Rings } from './Rings';
import { occluderUniforms, useAtmosphereMaterial, useCloudMaterial } from './shells';
import { daylight, shared } from './shared';

interface Look {
  bump?: number;
  disp?: number;
  wrap?: number;
  atm?: [color: string, rim: number, outer: number, halo: number];
  defines?: Record<string, string>;
  wind?: number;
  /** Exposure trim for very bright cloud decks. */
  gain?: number;
  /** lat, lon, half-width, half-height (degrees), colour, core colour, pale collar */
  storm?: [number, number, number, number, string, string, number];
}

const LOOKS: Record<string, Look> = {
  mercury: { bump: 0.08, disp: 0.012 },
  venus: { wrap: 0.18, atm: ['#f3c978', 0.75, 1.07, 0.9], defines: { GAS: '' }, wind: 0.0011, gain: 0.72 },
  earth: { bump: 0.028, atm: ['#4f97ff', 0.85, 1.075, 1.5], defines: { EARTH: '', DETAIL: '' } },
  moon: { bump: 0.075, disp: 0.014, defines: { DETAIL: '' } },
  mars: { bump: 0.085, disp: 0.024, atm: ['#e89a70', 0.45, 1.05, 0.65], defines: { DUST: '', DETAIL: '' } },
  jupiter: { wrap: 0.08, atm: ['#d9c3a5', 0.4, 1.028, 0.55], defines: { GAS: '', STORM: '' }, wind: 0.00045, gain: 0.62, storm: [-22, -30, 13, 7.5, '#c98663', '#b4603f', 0.75] },
  saturn: { wrap: 0.08, atm: ['#ecd9a4', 0.35, 1.028, 0.45], defines: { GAS: '' }, wind: 0.00022, gain: 0.62 },
  uranus: { wrap: 0.12, atm: ['#9fe8ef', 0.55, 1.05, 0.75], defines: { GAS: '' }, wind: 0.00035, gain: 0.72 },
  neptune: { wrap: 0.1, atm: ['#5b8cff', 0.6, 1.055, 0.95], defines: { GAS: '', STORM: '' }, wind: 0.0009, storm: [-20, 40, 12, 7, '#16275f', '#0d1a47', 0.28] },
  io: { bump: 0.02, gain: 0.68, defines: { VOLCANO: '' } },
  europa: { bump: 0.015, gain: 0.74 },
  ganymede: { bump: 0.045, gain: 0.85 },
  callisto: { bump: 0.04 },
  titan: { wrap: 0.2, atm: ['#f0a948', 0.8, 1.14, 0.9] },
  enceladus: { bump: 0.03, gain: 0.6 },
  rhea: { bump: 0.045 },
  iapetus: { bump: 0.045 },
  triton: { bump: 0.03, atm: ['#c9d4ff', 0.15, 1.03, 0.2] },
  pluto: { bump: 0.035, atm: ['#7f9ed6', 0.15, 1.05, 0.35] },
  phobos: { bump: 0.05 },
  deimos: { bump: 0.03 },
  haumea: { bump: 0.02, gain: 0.7 },
  makemake: { bump: 0.02 },
  eris: { bump: 0.02, gain: 0.7 },
};

const ENCELADUS_VENTS = [-0.3, -0.1, 0.1, 0.3].map((x, i) => ({ lat: -80 + Math.abs(x) * 12, lon: i * 85, height: 0.95, spread: 0.3 }));
const IO_VENTS = [
  { lat: -19, lon: 50, height: 0.16, spread: 0.13 },
  { lat: 45, lon: 100, height: 0.2, spread: 0.16 },
  { lat: 13, lon: -50, height: 0.12, spread: 0.1 },
];

const occ: Occluder = { center: new Vector3(), umbra: 0, penumbra: 0, depth: 1, red: 0 };

export function fillOccluders(uniforms: Record<string, { value: any }>, receiver: string, sources: string[]) {
  const n = Math.min(4, sources.length);
  for (let i = 0; i < n; i++) {
    shadowGeometry(receiver, sources[i], occ);
    (uniforms.uOcc.value as Vector4[])[i].set(occ.center.x, occ.center.y, occ.center.z, occ.penumbra);
    (uniforms.uOccP.value as Vector4[])[i].set(occ.umbra, occ.depth, occ.red, 0);
  }
  uniforms.uOccCount.value = n;
}

function makeMaterial(def: BodyDef, look: Look, ring: RingSystem | null) {
  const uniforms: Record<string, { value: unknown }> = {
    uMap: { value: null },
    uDisp: { value: look.disp ?? 0 },
    uBump: { value: look.bump ?? 0 },
    uTime: shared.uTime,
    uSunPos: shared.uSunPos,
    uCenter: { value: new Vector3() },
    uRadius: { value: 1 },
    uAmbient: { value: 0.012 },
    uWrap: { value: look.wrap ?? 0 },
    uAtmColor: { value: new Color(look.atm?.[0] ?? '#000000') },
    uAtm: { value: look.atm?.[1] ?? 0 },
    uRingMap: { value: ring?.texture ?? null },
    uRingNormal: { value: new Vector3(0, 1, 0) },
    uRingRange: { value: new Vector2(ring?.inner ?? 0, ring?.outer ?? 1) },
    uRingOn: { value: ring ? 1 : 0 },
    uWind: { value: look.wind ?? 0 },
    uGain: { value: look.gain ?? 1 },
    ...occluderUniforms(),
  };
  if (def.id === 'earth') Object.assign(uniforms, { uData: { value: null }, uClouds: { value: null }, uCloudShift: { value: 0 } });
  if (look.storm) {
    const [lat, lon, a, b, color, core, collar] = look.storm;
    const d = Math.PI / 180;
    // Colours stay in display space; the shader linearises them.
    const raw = (hex: string) => new Vector3(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
    Object.assign(uniforms, {
      uSpot: { value: new Vector4(lat * d, lon * d, a * d, b * d) },
      uSpotColor: { value: raw(color) },
      uSpotCore: { value: raw(core) },
      uCollar: { value: collar },
    });
  }
  return new ShaderMaterial({ uniforms, vertexShader: PLANET_VERTEX, fragmentShader: PLANET_FRAGMENT, defines: { ...look.defines } });
}

const RING_SYSTEMS: Record<string, () => RingSystem> = { saturn: saturnRings, uranus: uranusRings, haumea: haumeaRing };

function Body({ def }: { def: BodyDef }) {
  const look = LOOKS[def.id];
  const ring = useMemo(() => RING_SYSTEMS[def.id]?.() ?? null, [def.id]);
  const material = useMemo(() => makeMaterial(def, look, ring), [def, look, ring]);
  const atmosphere = useAtmosphereMaterial(look.atm?.[0] ?? '#000000', look.atm?.[3] ?? 0);
  const clouds = useCloudMaterial();
  const irregular = useMemo(() => {
    if (def.id === 'phobos') return irregularGeometry(3, 0.10, [1.25, 0.86, 0.98]);
    if (def.id === 'deimos') return irregularGeometry(9, 0.07, [1.2, 0.84, 0.95]);
    if (def.id === 'haumea') return irregularGeometry(5, 0.015, [1.32, 0.66, 1.0]);
    return null;
  }, [def.id]);

  const group = useRef<Group>(null);
  const surface = useRef<Mesh>(null);
  const halo = useRef<Mesh>(null);
  const cloudMesh = useRef<Mesh>(null);
  const sources = useMemo(() => (def.kind === 'moon' ? [def.parent!] : moonsOf(def.id).map((m) => m.id)), [def]);

  useFrame(({ camera, size }) => {
    const b = body(def.id);
    const g = group.current!;
    g.position.copy(b.position).sub(world.origin);
    const dist = camera.position.distanceTo(g.position);
    const pixels = (b.radius / Math.max(dist, 1e-9)) * (size.height * 1.2);
    // Cull bodies that would cover less than a fraction of a pixel.
    g.visible = pixels > 0.25 && (daylight.value < 0.5 || def.id === 'earth' || def.id === 'moon');
    if (!g.visible) return;
    const toggles = useStore.getState().toggles;

    const u = material.uniforms;
    const mapId = def.id === 'venus' && toggles.venusRadar ? 'venusSurface' : def.id;
    u.uMap.value = textures.get(mapId).value;
    u.uCenter.value.copy(g.position);
    u.uRadius.value = b.radius;
    u.uRingNormal.value.set(0, 1, 0).applyQuaternion(b.quaternion);
    const radar = def.id === 'venus' && toggles.venusRadar;
    u.uWind.value = radar ? 0 : (look.wind ?? 0);
    u.uBump.value = radar ? 0.04 : (look.bump ?? 0);
    u.uAtm.value = toggles.atmospheres && !radar ? (look.atm?.[1] ?? 0) : 0;
    fillOccluders(u, def.id, sources);

    const mesh = surface.current!;
    mesh.quaternion.copy(b.quaternion);
    mesh.scale.setScalar(b.radius);
    if (!irregular) mesh.geometry = SPHERE_LODS[lodFor(pixels)];

    if (halo.current) {
      halo.current.visible = toggles.atmospheres && !radar && pixels > 1.5;
      halo.current.scale.setScalar(b.radius * look.atm![2]);
      atmosphere.uniforms.uCenter.value.copy(g.position);
      atmosphere.uniforms.uR.value = b.radius;
      atmosphere.uniforms.uOuter.value = b.radius * look.atm![2];
    }

    if (def.id === 'earth') {
      const shift = clock.anim * 0.0005;
      u.uData.value = textures.get('earthData').value;
      u.uClouds.value = textures.get('earthClouds').value;
      u.uCloudShift.value = shift;
      const c = cloudMesh.current!;
      c.quaternion.copy(b.quaternion);
      c.scale.setScalar(b.radius * 1.008);
      c.geometry = mesh.geometry;
      clouds.uniforms.uMap.value = textures.get('earthClouds').value;
      clouds.uniforms.uShift.value = shift;
      clouds.uniforms.uRadius.value = b.radius;
      fillOccluders(clouds.uniforms, def.id, sources);
    }
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4) return;
    e.stopPropagation();
    useStore.getState().select(def.id);
  };

  return (
    <>
      <group ref={group}>
        <mesh ref={surface} geometry={irregular ?? SPHERE_LODS[1]} material={material} onClick={pick} />
        {look.atm && <mesh ref={halo} geometry={SPHERE_LODS[1]} material={atmosphere} renderOrder={3} />}
        {def.id === 'earth' && <mesh ref={cloudMesh} geometry={SPHERE_LODS[1]} material={clouds} renderOrder={1} />}
        {def.id === 'enceladus' && <Attached id={def.id}><Plumes vents={ENCELADUS_VENTS} color="#a9d4f5" perVent={1400} size={0.011} strength={0.16} radius={() => body('enceladus').radius} /></Attached>}
        {def.id === 'io' && <Attached id={def.id}><Plumes vents={IO_VENTS} color="#ffcf8a" radius={() => body('io').radius} /></Attached>}
      </group>
      {ring && <Rings id={def.id} system={ring} particles={def.id === 'saturn'} />}
    </>
  );
}

/** Keeps children in the body's rotating, radius-scaled frame. */
function Attached({ id, children }: { id: string; children: React.ReactNode }) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    const b = body(id);
    ref.current!.quaternion.copy(b.quaternion);
    ref.current!.scale.setScalar(b.radius);
  });
  return <group ref={ref}>{children}</group>;
}

export function Bodies() {
  return (
    <>
      {BODIES.filter((d) => d.kind === 'planet' || d.kind === 'moon' || d.kind === 'dwarf').map((d) => (
        <Body key={d.id} def={d} />
      ))}
    </>
  );
}
