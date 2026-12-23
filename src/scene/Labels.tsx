import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { Vector3 } from 'three';
import { BODIES } from '../data/bodies';
import { CONSTELLATIONS } from '../data/constellations';
import { equatorialDirection } from '../sim/ephemeris';
import { body, world } from '../sim/world';
import { useStore } from '../state/store';
import { daylight } from './shared';

interface Label {
  id: string;
  el: HTMLElement;
  text: HTMLElement;
  sub: HTMLElement;
  rank: number;
  width: number;
}

const RANK = { star: 1, planet: 2, moon: 3, comet: 4, dwarf: 4 } as const;

/** Is the straight line from the camera to `target` blocked by a body other than `skip`? */
export function occluded(camera: Vector3, target: Vector3, skip: string): boolean {
  const dir = target.clone().sub(camera);
  const len = dir.length();
  dir.divideScalar(len);
  const c = new Vector3();
  for (const b of world.bodies.values()) {
    if (b.def.id === skip) continue;
    c.copy(b.position).sub(world.origin).sub(camera);
    const t = c.dot(dir);
    if (t <= 0 || t >= len) continue;
    if (c.lengthSq() - t * t < b.radius * b.radius * 0.96) return true;
  }
  return false;
}

/** DOM labels are positioned imperatively, avoiding React work in the frame loop. */
export function Labels() {
  const labels = useMemo<Label[]>(() => [], []);
  const stars = useMemo<{ el: HTMLElement; dir: Vector3 }[]>(() => [], []);

  useEffect(() => {
    const root = document.getElementById('labels')!;
    for (const def of BODIES) {
      const el = document.createElement('button');
      el.className = `label ${def.kind}`;
      el.type = 'button';
      el.tabIndex = -1;
      el.style.setProperty('--c', def.color);
      const text = document.createElement('span');
      text.textContent = def.name;
      const sub = document.createElement('small');
      el.append(document.createElement('i'), text, sub);
      el.onclick = () => useStore.getState().select(def.id);
      root.append(el);
      labels.push({ id: def.id, el, text, sub, rank: RANK[def.kind], width: 26 + def.name.length * 7 });
    }
    for (const c of CONSTELLATIONS) {
      const dir = new Vector3();
      for (const [ra, dec] of c.stars) dir.add(equatorialDirection(ra, dec));
      const el = document.createElement('div');
      el.className = 'label constellation';
      el.textContent = c.name;
      root.append(el);
      stars.push({ el, dir: dir.normalize() });
    }
    return () => {
      root.replaceChildren();
      labels.length = stars.length = 0;
    };
  }, [labels, stars]);

  const v = useMemo(() => new Vector3(), []);
  const p = useMemo(() => new Vector3(), []);
  const taken = useMemo<number[][]>(() => [], []);

  useFrame(({ camera, size }) => {
    const s = useStore.getState();
    const show = s.toggles.labels && s.ready && daylight.value < 0.3;
    const focus = body(s.focus);
    const family = focus.def.kind === 'moon' ? focus.def.parent! : focus.def.id;
    taken.length = 0;
    labels.sort((a, b) => (a.id === s.focus ? 0 : a.rank) - (b.id === s.focus ? 0 : b.rank));

    for (const l of labels) {
      const b = body(l.id);
      p.copy(b.position).sub(world.origin);
      const dist = p.distanceTo(camera.position);
      v.copy(p).project(camera);
      const px = (b.radius / dist) * size.height * 1.2;
      let visible = show && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      if (visible && b.def.kind === 'moon') {
        const parent = body(b.def.parent!);
        const sep = (parent.position.distanceTo(b.position) / dist) * size.height * 1.2;
        visible = sep > 34 && (b.def.parent === family || sep > 110);
      }
      // The label is redundant when the body fills the view.
      if (visible && px > size.height * 0.24) visible = false;
      if (visible && occluded(camera.position, p, l.id)) visible = false;
      if (!visible) {
        l.el.style.visibility = 'hidden';
        continue;
      }
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height + Math.min(px, size.height * 0.3);
      const clash = taken.some(([tx, ty, w]) => Math.abs(tx - x) < (w + l.width) / 2 && Math.abs(ty - y) < 19);
      l.el.style.visibility = 'visible';
      l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      l.el.classList.toggle('compact', clash);
      l.el.classList.toggle('dot', px < 3.2);
      l.el.classList.toggle('active', l.id === s.focus);
      if (!clash) taken.push([x, y, l.width]);
      const sub = s.view === 'science' && b.def.elements ? `${b.helio.length().toFixed(2)} AU` : '';
      if (l.sub.textContent !== sub) l.sub.textContent = sub;
    }

    for (const c of stars) {
      v.copy(c.dir).multiplyScalar(1000 * Math.max(1, camera.position.length())).add(camera.position);
      v.project(camera);
      const visible = show && s.toggles.constellations && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
      c.el.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) c.el.style.transform = `translate(${((v.x * 0.5 + 0.5) * size.width).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * size.height).toFixed(1)}px)`;
    }
  });
  return null;
}
