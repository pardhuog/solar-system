import { advance } from '@react-three/fiber';
import gsap from 'gsap';
import { clock } from './sim/clock';
import { world } from './sim/world';
import { useStore } from './state/store';

/** Development helpers: `solar.run(seconds)` renders frames even while the tab is hidden. */
async function run(seconds: number) {
  const channel = new MessageChannel();
  const tick = () => new Promise<void>((r) => { channel.port1.onmessage = () => r(); channel.port2.postMessage(0); });
  const start = performance.now();
  let frames = 0;
  const gl = document.querySelector('canvas')!.getContext('webgl2')!;
  const px = new Uint8Array(4);
  if (gl.isContextLost()) return 'context lost';
  while (performance.now() - start < seconds * 1000) {
    gsap.ticker.tick();
    advance(performance.now());
    // block until the GPU has finished, otherwise queued frames pile up
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    frames++;
    await tick();
  }
  return `${Math.round(frames / seconds)} frames/s`;
}

Object.assign(window, { solar: { useStore, clock, world, run } });
