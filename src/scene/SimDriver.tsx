import { useFrame } from '@react-three/fiber';
import { clock, MAX_DAYS, MIN_DAYS, SPEEDS } from '../sim/clock';
import { updateWorld, world } from '../sim/world';
import { useStore } from '../state/store';
import { shared } from './shared';

/** Runs first each frame: advances the clock, then recomputes every body in double precision. */
export function SimDriver() {
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const s = useStore.getState();
    let dDays = s.paused ? 0 : SPEEDS[s.speedIndex].daysPerSecond * s.direction * dt;
    const next = clock.days + dDays;
    if (next < MIN_DAYS || next > MAX_DAYS) {
      dDays = 0;
      if (!s.paused) useStore.setState({ paused: true });
      clock.days = Math.min(MAX_DAYS, Math.max(MIN_DAYS, clock.days));
    }
    clock.days += dDays;
    if (!s.paused) clock.anim += dt * s.direction;
    shared.uTime.value = clock.anim;

    const target = s.event === 'alignment' ? 1 : 0;
    world.alignment += (target - world.alignment) * (1 - Math.exp(-dt * 1.6));
    if (Math.abs(target - world.alignment) < 0.0005) world.alignment = target;

    updateWorld(dDays, dt, s.scientific);
  }, -100);
  return null;
}
