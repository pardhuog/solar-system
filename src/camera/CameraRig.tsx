import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useMemo, useRef } from 'react';
import { Euler, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { moonsOf } from '../data/bodies';
import { cometActivity } from '../scene/Comets';
import { cameraScale, daylight, shared, veil } from '../scene/shared';
import { heliocentricToScene } from '../sim/scale';
import { body, poleFrames, world } from '../sim/world';
import { useStore, type View } from '../state/store';
import { alignmentFraming, EVENTS, litDirection, type Shot } from './events';

const TOUR = ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'io', 'saturn', 'titan', 'uranus', 'neptune', 'pluto'];
const TOUR_HOLD = 9;

interface Framing {
  dir: Vector3;
  dist: number;
}

interface Flight {
  progress: { p: number };
  tween: gsap.core.Tween;
  /** Start of the move: a body to track, or a fixed point when leaving free flight. */
  fromId: string | null;
  fromPoint: Vector3;
  fromDir: Vector3;
  fromDist: number;
  fromUp: Vector3;
  toId: string;
  to: () => Framing;
}

const UP = new Vector3(0, 1, 0);
const flatA = new Vector3();
const flatB = new Vector3();

/** Rolls smoothly about the viewing axis from one "up" direction to another. */
function rollUp(forward: Vector3, from: Vector3, to: Vector3, k: number, out: Vector3) {
  forward.normalize();
  flatA.copy(from).addScaledVector(forward, -from.dot(forward));
  flatB.copy(to).addScaledVector(forward, -to.dot(forward));
  if (flatA.lengthSq() < 1e-6 || flatB.lengthSq() < 1e-6) return out.copy(k < 0.5 ? from : to);
  flatA.normalize();
  flatB.normalize();
  const sin = out.crossVectors(flatA, flatB).dot(forward);
  return out.copy(flatA).applyAxisAngle(forward, Math.atan2(sin, flatA.dot(flatB)) * k);
}

/** Sunlit viewing direction, turned until no neighbouring body blocks the camera or the line of sight. */
function clearDirection(id: string, azimuth: number, elevation: number, dist: number): Vector3 {
  const b = body(id);
  const family = b.def.parent ? [b.def.parent, ...moonsOf(b.def.parent).map((m) => m.id)] : moonsOf(id).map((m) => m.id);
  const others = family.filter((o) => o !== id).map(body);
  const rel = new Vector3();
  for (const turn of [0, -2 * azimuth, 35, -2 * azimuth - 35, 75, -2 * azimuth - 75, 120]) {
    const dir = litDirection(id, azimuth + turn, elevation);
    const blocked = others.some((o) => {
      rel.copy(o.position).sub(b.position);
      const along = Math.min(dist, Math.max(0, rel.dot(dir)));
      return rel.addScaledVector(dir, -along).length() < o.radius * 1.25;
    });
    if (!blocked) return dir;
  }
  return litDirection(id, azimuth, elevation);
}

/** Moves the camera back on narrow screens so a staged view still fits the width. */
const fitted = (f: Framing, camera: PerspectiveCamera): Framing => ({ dir: f.dir, dist: f.dist * Math.max(1, 1.15 / camera.aspect) });

function frameView(id: string, view: View, camera: PerspectiveCamera): Framing {
  const { scientific } = useStore.getState();
  const b = body(id);
  const tanV = Math.tan((camera.fov * Math.PI) / 360);
  const tanH = tanV * camera.aspect;
  // Leave room for the side panels on wide screens, and fit the width on narrow ones.
  const fit = Math.max(1, 1.15 / camera.aspect);
  if (view === 'overview') {
    const R = heliocentricToScene(30.1, scientific);
    return { dir: new Vector3(0.25, 0.52, 0.86).normalize(), dist: (R / tanH) * 1.05 };
  }
  if (view === 'science') {
    const R = heliocentricToScene(30.4, scientific);
    return { dir: new Vector3(0, 1, 0.002).normalize(), dist: (R / Math.min(tanV, tanH)) * 1.08 };
  }
  if (id === 'sun') return { dir: new Vector3(0.45, 0.2, 0.9).normalize(), dist: b.radius * 4.1 * fit };
  if (view === 'moons') {
    const reach = Math.max(0, ...moonsOf(id).map((m) => body(m.id).position.distanceTo(b.position)));
    if (reach > 0) return { dir: litDirection(id, 32, 26), dist: (reach / Math.min(tanV, tanH)) * 1.12 };
  }
  if (b.def.kind === 'comet') {
    const act = cometActivity(b.helio.length());
    return { dir: litDirection(id, 78, 16), dist: (scientific ? 6 + 60 * act : 5 + 15 * act) * fit };
  }
  const zoom = id === 'saturn' ? 6.6 : id === 'uranus' ? 5.4 : id === 'haumea' ? 6 : 3.9;
  let elevation = 13;
  if (id === 'saturn') {
    // look at the sunlit face of the rings
    const n = new Vector3(0, 1, 0).applyQuaternion(poleFrames.get('saturn')!);
    elevation = n.dot(b.position) < 0 ? 24 : -20;
  }
  const dist = b.radius * zoom * fit;
  return { dir: clearDirection(id, 38, elevation, dist), dist };
}

export function CameraRig() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const dom = useThree((s) => s.gl.domElement);
  const controls = useRef<OrbitControlsImpl>(null);
  const flight = useRef<Flight | null>(null);
  const anchor = useRef('sun');
  const free = useRef({ on: false, euler: new Euler(0, 0, 0, 'YXZ'), velocity: new Vector3(), boost: 1 });
  const script = useRef<{ id: string | null; t: number }>({ id: null, t: 0 });
  const tour = useRef({ t: 0, index: 0 });
  const keys = useRef(new Set<string>());
  const tmp = useMemo(() => ({ a: new Vector3(), b: new Vector3(), q: new Quaternion(), qs: new Quaternion(), shot: { position: new Vector3(), look: new Vector3(), up: new Vector3(0, 1, 0), roll: 0 } as Shot }), []);

  const fly = (toId: string, to: () => Framing, duration?: number) => {
    flight.current?.tween.kill();
    const f = free.current;
    const fromPoint = new Vector3();
    const fromDir = new Vector3();
    let fromDist: number;
    let fromId: string | null = anchor.current;
    if (f.on || flight.current || script.current.id) {
      // leave from wherever the camera is now, looking the way it looks now
      const forward = camera.getWorldDirection(tmp.a);
      fromDist = f.on ? Math.max(cameraScale.value, 1e-3) : camera.position.length();
      fromPoint.copy(world.origin).add(camera.position).addScaledVector(forward, fromDist);
      fromDir.copy(forward).negate();
      fromId = null;
      f.on = false;
      cameraScale.free = false;
    } else {
      fromDist = Math.max(camera.position.length(), 1e-4);
      fromDir.copy(camera.position).normalize();
    }
    const progress = { p: 0 };
    const tween = gsap.to(progress, {
      p: 1,
      duration: duration ?? (toId === anchor.current ? 1.9 : 3.1),
      ease: 'power2.inOut',
    });
    flight.current = { progress, tween, fromId, fromPoint, fromDir, fromDist, fromUp: new Vector3(0, 1, 0).applyQuaternion(camera.quaternion), toId, to };
  };

  const enterFree = () => {
    flight.current?.tween.kill();
    flight.current = null;
    const f = free.current;
    f.on = true;
    f.velocity.set(0, 0, 0);
    f.euler.setFromQuaternion(camera.quaternion, 'YXZ');
    world.origin.add(camera.position);
    camera.position.set(0, 0, 0);
    cameraScale.free = true;
  };

  // Camera commands from the interface
  const command = useStore((s) => s.camera);
  const event = useStore((s) => s.event);
  useEffect(() => {
    if (command.n === 0) return;
    const s = useStore.getState();
    if (command.view === 'free') return enterFree();
    if (s.event === 'alignment' && command.angle) return fly('saturn', () => fitted(alignmentFraming(command.angle!), camera), 2.4);
    if (command.view === 'tour') {
      tour.current = { t: 0, index: 0 };
      useStore.setState({ focus: TOUR[0] });
      return fly(TOUR[0], () => frameView(TOUR[0], 'closeup', camera));
    }
    fly(s.focus, () => frameView(s.focus, command.view, camera));
  }, [command]);

  useEffect(() => {
    veil.value = 0;
    script.current = { id: null, t: 0 };
    if (!event) return;
    const e = EVENTS[event];
    e.setup?.();
    useStore.setState({ focus: e.focus, view: event === 'alignment' || event === 'timetravel' ? 'overview' : 'closeup' });
    if (e.shot) {
      // glide from the present view to the first scripted frame
      const first: Shot = { position: new Vector3(), look: new Vector3(), up: new Vector3(0, 1, 0), roll: 0 };
      script.current = { id: event, t: 0 };
      fly(e.focus, () => {
        e.shot!(0, first);
        return { dir: first.position.clone().normalize(), dist: first.position.length() };
      }, 2.6);
    } else {
      fly(e.focus, () => (e.framing ? fitted(e.framing(), camera) : frameView('sun', 'overview', camera)));
    }
  }, [event]);

  // Free-flight look and movement
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!(e.target instanceof HTMLInputElement)) keys.current.add(e.code);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => keys.current.clear();
    const move = (e: PointerEvent) => {
      if (!free.current.on || e.buttons === 0) return;
      const k = 0.0028;
      free.current.euler.y += e.movementX * k;
      free.current.euler.x = Math.max(-1.5, Math.min(1.5, free.current.euler.x + e.movementY * k));
    };
    const takeOver = () => {
      // touching the view during the tour hands control to the viewer
      if (useStore.getState().view === 'tour' && !flight.current) useStore.setState({ view: 'closeup' });
    };
    const wheel = (e: WheelEvent) => {
      if (free.current.on) free.current.boost = Math.max(0.1, Math.min(12, free.current.boost * Math.exp(-e.deltaY * 0.0012)));
      takeOver();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    dom.addEventListener('pointermove', move);
    dom.addEventListener('pointerdown', takeOver);
    dom.addEventListener('wheel', wheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      dom.removeEventListener('pointermove', move);
      dom.removeEventListener('pointerdown', takeOver);
      dom.removeEventListener('wheel', wheel);
    };
  }, [dom]);

  useFrame(({ size, gl }, delta) => {
    const dt = Math.min(delta, 0.05);
    const s = useStore.getState();
    const c = controls.current!;
    const { a, b, q, qs, shot } = tmp;

    if (s.event) {
      script.current.t += s.paused || flight.current ? 0 : dt;
      const text = EVENTS[s.event].tick?.(script.current.t);
      if (text) s.setCaption(text);
    }

    const F = flight.current;
    if (F) {
      const { p } = F.progress;
      const target = F.to();
      const from = F.fromId ? body(F.fromId).position : F.fromPoint;
      const to = body(F.toId).position;
      // The point of interest arrives before the zoom finishes, so the target stays centred.
      const k = Math.min(1, p / 0.72);
      const travel = k * k * (3 - 2 * k);
      world.origin.lerpVectors(from, to, travel);
      // Pull back mid-flight in proportion to the distance covered.
      const arc = from.distanceTo(to) * 0.22 * Math.sin(Math.PI * Math.min(1, p / 0.8)) ** 2 * (p < 0.8 ? 1 : 0);
      const dist = Math.exp(Math.log(F.fromDist) * (1 - p) + Math.log(target.dist) * p) + arc;
      qs.identity().slerp(q.setFromUnitVectors(F.fromDir, target.dir), p);
      camera.position.copy(F.fromDir).applyQuaternion(qs).normalize().multiplyScalar(dist);
      rollUp(a.copy(camera.position).negate(), F.fromUp, UP, Math.min(1, p / 0.6), camera.up);
      camera.lookAt(0, 0, 0);
      c.enabled = false;
      if (p >= 1) {
        anchor.current = F.toId;
        flight.current = null;
      }
    } else if (free.current.on) {
      const f = free.current;
      c.enabled = false;
      camera.quaternion.setFromEuler(f.euler);
      const k = keys.current;
      const axis = (pos: string[], neg: string[]) => (pos.some((x) => k.has(x)) ? 1 : 0) - (neg.some((x) => k.has(x)) ? 1 : 0);
      a.set(axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']), axis(['KeyE'], ['KeyQ']), axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']));
      const speed = cameraScale.value * 0.55 * f.boost * (k.has('ShiftLeft') || k.has('ShiftRight') ? 4 : 1);
      if (a.lengthSq() > 0) a.normalize().multiplyScalar(speed);
      a.applyQuaternion(camera.quaternion);
      f.velocity.lerp(a, 1 - Math.exp(-dt * 4));
      world.origin.addScaledVector(f.velocity, dt);
      camera.position.set(0, 0, 0);
      // stay outside solid bodies
      for (const other of world.bodies.values()) {
        b.copy(world.origin).sub(other.position);
        const min = other.radius * 1.03;
        if (b.lengthSq() < min * min) world.origin.copy(other.position).add(b.normalize().multiplyScalar(min));
      }
    } else if (s.event && script.current.id === s.event) {
      const e = EVENTS[s.event];
      anchor.current = e.focus;
      world.origin.copy(body(e.focus).position);
      e.shot!(script.current.t, shot);
      camera.position.copy(shot.position);
      rollUp(a.copy(shot.look).sub(shot.position), UP, shot.up, shot.roll, camera.up);
      camera.lookAt(shot.look);
      c.enabled = false;
    } else {
      world.origin.copy(body(anchor.current).position);
      camera.up.set(0, 1, 0);
      const r = body(anchor.current).radius;
      c.minDistance = r * 1.12;
      c.maxDistance = s.scientific ? 220_000 : 1800;
      c.enabled = true;
      if (s.view === 'tour') {
        const T = tour.current;
        T.t += dt;
        camera.position.applyAxisAngle(a.set(0, 1, 0), dt * 0.055).multiplyScalar(1 - dt * 0.012);
        if (T.t > TOUR_HOLD) {
          T.t = 0;
          T.index = (T.index + 1) % TOUR.length;
          const id = TOUR[T.index];
          useStore.setState({ focus: id });
          fly(id, () => frameView(id, 'closeup', camera), 4.2);
        }
      }
    }

    // A camera inside another body would collapse the near plane, so slide it out along that body's surface.
    if (!free.current.on && !(s.event && !flight.current && script.current.id === s.event)) {
      let moved = false;
      for (const other of world.bodies.values()) {
        a.copy(other.position).sub(world.origin);
        b.copy(camera.position).sub(a);
        const min = other.radius * 1.06;
        if (b.lengthSq() < min * min) {
          camera.position.copy(a).add(b.normalize().multiplyScalar(min));
          moved = true;
        }
      }
      if (moved) camera.lookAt(0, 0, 0);
    }

    // Distance to the nearest surface drives the near plane and free-flight speed.
    let nearest = Infinity;
    for (const other of world.bodies.values()) {
      const d = a.copy(other.position).sub(world.origin).distanceTo(camera.position) - other.radius;
      if (d < nearest) nearest = d;
    }
    const saturn = body('saturn');
    a.copy(saturn.position).sub(world.origin).sub(camera.position).applyQuaternion(q.copy(poleFrames.get('saturn')!).invert());
    if (Math.hypot(a.x, a.z) < saturn.radius * 2.5) nearest = Math.min(nearest, Math.max(Math.abs(a.y), saturn.radius * 0.02));
    nearest = Math.max(nearest, 1e-6);
    cameraScale.value = free.current.on ? Math.max(nearest, 1e-4) : camera.position.length();
    const near = Math.min(Math.max(nearest * 0.12, 2e-7), 2);
    const far = s.scientific ? 400_000 : 6000;
    if (Math.abs(near / camera.near - 1) > 0.02 || camera.far !== far) {
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    // On phones the lower half is covered by the panels, so centre the subject in the space above them.
    const lift = size.width < 760 && !s.panelsHidden && (s.toggles.info || s.event) && !free.current.on ? size.height * 0.15 : 0;
    const shown = camera.view?.enabled ? camera.view.offsetY : 0;
    if (Math.abs(lift - shown) > 0.5 || (camera.view?.enabled && camera.view.fullWidth !== size.width)) {
      const y = shown + (lift - shown) * Math.min(1, dt * 5);
      camera.setViewOffset(size.width, size.height, 0, y, size.width, size.height);
    } else if (lift === 0 && camera.view?.enabled) camera.clearViewOffset();

    camera.updateMatrixWorld();

    // Earth's sky hides the stars when the camera is inside the sunlit atmosphere.
    const earth = body('earth');
    a.copy(world.origin).add(camera.position).sub(earth.position);
    const altitude = a.length() / earth.radius - 1;
    const sunUp = a.normalize().dot(b.copy(earth.position).normalize().negate());
    daylight.value = s.toggles.atmospheres ? (1 - MathUtils.smoothstep(altitude, 0.008, 0.045)) * MathUtils.smoothstep(sunUp, -0.12, 0.12) : 0;

    shared.uSunPos.value.copy(world.origin).negate();
    shared.uPixelScale.value = (size.height * gl.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const v = document.getElementById('veil');
    if (v) v.style.opacity = veil.value.toFixed(3);
  }, -50);

  return <OrbitControls ref={controls} enableDamping dampingFactor={0.06} enablePan={false} zoomSpeed={0.8} rotateSpeed={0.55} />;
}
