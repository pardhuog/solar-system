import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { CameraRig } from '../camera/CameraRig';
import { BODY } from '../data/bodies';
import { nextTask } from '../gl/nextTask';
import { TEXTURE_IDS, textures } from '../gl/textureLib';
import { QUALITY, useStore } from '../state/store';
import { Belts } from './Belts';
import { Bodies } from './Body';
import { Comets } from './Comets';
import { Effects, LensFlare } from './Effects';
import { Labels } from './Labels';
import { Meteors } from './Meteors';
import { Orbits } from './Orbits';
import { SimDriver } from './SimDriver';
import { Sky } from './Sky';
import { Sun } from './Sun';

const EXTRA: Record<string, string[]> = { earth: ['earthData', 'earthClouds'], venus: ['venusSurface'], halley: ['comet'], encke: ['comet'], churyumov: ['comet'] };

/** Bakes every surface at preview size, then sharpens whichever body is selected. */
function Assets() {
  const gl = useThree((s) => s.gl);
  const quality = useStore((s) => s.quality);
  const focus = useStore((s) => s.focus);
  const ready = useStore((s) => s.ready);

  useEffect(() => {
    let live = true;
    (async () => {
      const { setLoading, setReady } = useStore.getState();
      const width = QUALITY[useStore.getState().quality].tex;
      for (const id of TEXTURE_IDS) textures.prepare(gl, id);
      for (let i = 0; i < TEXTURE_IDS.length; i++) {
        const id = TEXTURE_IDS[i];
        setLoading(i / TEXTURE_IDS.length, BODY[id]?.name ?? (id.startsWith('earth') ? 'Earth' : id === 'comet' ? 'Comets' : 'Venus'));
        await textures.bake(gl, id, width);
        await nextTask();
        if (!live) return;
      }
      setLoading(1, 'Ready');
      setReady();
    })();
    return () => { live = false; };
  }, [gl]);

  useEffect(() => {
    if (!ready) return;
    // wait until the camera flight is under way before spending GPU time
    const t = setTimeout(() => {
      for (const id of [focus, ...(EXTRA[focus] ?? [])]) void textures.bake(gl, id, QUALITY[quality].focusTex);
    }, 900);
    return () => clearTimeout(t);
  }, [gl, focus, quality, ready]);
  return null;
}

export function Universe() {
  const quality = useStore((s) => s.quality);
  const [scale, setScale] = useState(1);
  useEffect(() => setScale(1), [quality]);
  const dpr = Math.min(window.devicePixelRatio || 1, QUALITY[quality].dpr) * scale;
  return (
    <Canvas
      dpr={dpr}
      camera={{ fov: 45, near: 0.1, far: 6000, position: [180, 330, 560] }}
      onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', () => useStore.setState({ graphicsLost: true }))}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
    >
      <PerformanceMonitor
        bounds={() => [42, 57]}
        flipflops={4}
        onDecline={() => setScale((v) => Math.max(0.6, v - 0.12))}
        onIncline={() => setScale((v) => Math.min(1, v + 0.08))}
      />
      <SimDriver />
      <CameraRig />
      <Assets />
      <Sky />
      <Sun />
      <Bodies />
      <Orbits />
      <Belts />
      <Comets />
      <Meteors />
      <Labels />
      <LensFlare />
      <Effects />
    </Canvas>
  );
}
