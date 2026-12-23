import { create } from 'zustand';
import { SPEEDS, clock } from '../sim/clock';

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export type View = 'overview' | 'closeup' | 'moons' | 'science' | 'tour' | 'free';
export type EventId = 'solar' | 'lunar' | 'saturn' | 'jupiter' | 'earth' | 'alignment' | 'timetravel';
export type Toggle = 'labels' | 'orbits' | 'constellations' | 'belts' | 'atmospheres' | 'info' | 'magnetic' | 'venusRadar';

export interface CameraCommand {
  n: number;
  view: View;
  /** Fixed viewing direction for the alignment perspectives. */
  angle?: 'side' | 'top' | 'line';
}

export const QUALITY = {
  low: { dpr: 1, tex: 1024, focusTex: 1024, asteroids: 2500, kuiper: 2500, stars: 5000, sunParticles: 500, ringRocks: 3000, msaa: 0, dof: false },
  medium: { dpr: 1.25, tex: 1024, focusTex: 2048, asteroids: 6000, kuiper: 6000, stars: 8000, sunParticles: 1400, ringRocks: 8000, msaa: 2, dof: false },
  high: { dpr: 1.5, tex: 2048, focusTex: 4096, asteroids: 12000, kuiper: 10000, stars: 12000, sunParticles: 2600, ringRocks: 16000, msaa: 4, dof: false },
  ultra: { dpr: 2, tex: 2048, focusTex: 4096, asteroids: 24000, kuiper: 18000, stars: 18000, sunParticles: 4500, ringRocks: 32000, msaa: 8, dof: true },
} as const;

interface State {
  ready: boolean;
  progress: number;
  progressLabel: string;
  focus: string;
  view: View;
  camera: CameraCommand;
  speedIndex: number;
  direction: 1 | -1;
  paused: boolean;
  scientific: boolean;
  toggles: Record<Toggle, boolean>;
  quality: Quality;
  event: EventId | null;
  caption: string;
  soundOn: boolean;
  volume: number;
  panelsHidden: boolean;
  meteorBurst: number;
  graphicsLost: boolean;

  setLoading: (progress: number, label: string) => void;
  setReady: () => void;
  select: (id: string, view?: View) => void;
  setView: (view: View, angle?: CameraCommand['angle']) => void;
  setSpeed: (index: number) => void;
  setDirection: (d: 1 | -1) => void;
  togglePause: () => void;
  toggle: (t: Toggle) => void;
  setScientific: (v: boolean) => void;
  setQuality: (q: Quality) => void;
  startEvent: (e: EventId) => void;
  stopEvent: () => void;
  setCaption: (c: string) => void;
  setSound: (on: boolean, volume?: number) => void;
  setPanelsHidden: (v: boolean) => void;
  triggerMeteors: () => void;
}

let saved: Pick<State, 'speedIndex' | 'direction' | 'paused' | 'scientific'> | null = null;
let savedDays = 0;

export const useStore = create<State>((set, get) => ({
  ready: false,
  progress: 0,
  progressLabel: 'Starting',
  focus: 'sun',
  view: 'overview',
  camera: { n: 0, view: 'overview' },
  speedIndex: 5,
  direction: 1,
  paused: false,
  scientific: false,
  toggles: { labels: true, orbits: true, constellations: false, belts: true, atmospheres: true, info: true, magnetic: false, venusRadar: false },
  quality: 'high',
  event: null,
  caption: '',
  soundOn: false,
  volume: 0.5,
  panelsHidden: false,
  meteorBurst: 0,
  graphicsLost: false,

  setLoading: (progress, progressLabel) => set({ progress, progressLabel }),
  setReady: () => set({ ready: true }),

  select: (id, view) => {
    if (get().event) get().stopEvent();
    const v = view ?? 'closeup';
    set((s) => ({ focus: id, view: v, camera: { n: s.camera.n + 1, view: v } }));
  },
  setView: (view, angle) => {
    if (get().event && !(get().event === 'alignment' && angle)) get().stopEvent();
    if (view === 'science' && !get().scientific) set({ scientific: true });
    set((s) => ({
      view,
      focus: view === 'overview' || view === 'science' ? 'sun' : s.focus,
      camera: { n: s.camera.n + 1, view, angle },
    }));
  },
  setSpeed: (speedIndex) => set({ speedIndex: Math.max(0, Math.min(SPEEDS.length - 1, speedIndex)) }),
  setDirection: (direction) => set({ direction, paused: false }),
  togglePause: () => set((s) => ({ paused: !s.paused })),
  toggle: (t) => set((s) => ({ toggles: { ...s.toggles, [t]: !s.toggles[t] } })),
  setScientific: (scientific) => {
    if (get().event) get().stopEvent();
    set((s) => ({ scientific, camera: { n: s.camera.n + 1, view: s.view === 'free' ? 'overview' : s.view } }));
  },
  setQuality: (quality) => set({ quality }),

  startEvent: (event) => {
    const s = get();
    if (!saved) savedDays = clock.days;
    if (!saved) saved = { speedIndex: s.speedIndex, direction: s.direction, paused: s.paused, scientific: s.scientific };
    // Staged events use Visual Exploration so both bodies fit on screen.
    set({ event, caption: '', paused: false, direction: 1, scientific: event === 'timetravel' ? s.scientific : false });
  },
  stopEvent: () => {
    const s = get();
    if (!s.event) return;
    const restore = s.event === 'timetravel' ? {} : (saved ?? {});
    saved = null;
    if (s.event !== 'timetravel') clock.days = savedDays;
    clock.jumpId++;
    set({ event: null, caption: '', ...restore, camera: { n: s.camera.n + 1, view: s.view } });
  },
  setCaption: (caption) => {
    if (get().caption !== caption) set({ caption });
  },
  setSound: (soundOn, volume) => set((s) => ({ soundOn, volume: volume ?? s.volume })),
  setPanelsHidden: (panelsHidden) => set({ panelsHidden }),
  triggerMeteors: () => set((s) => ({ meteorBurst: s.meteorBurst + 1 })),
}));
