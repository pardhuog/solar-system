/** Simulation time in days since J2000.0 (2000-01-01 12:00 UTC). */
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const DAY_MS = 86_400_000;

export const daysFromDate = (d: Date) => (d.getTime() - J2000_MS) / DAY_MS;
export const dateFromDays = (days: number) => new Date(J2000_MS + days * DAY_MS);

export const clock = {
  days: daysFromDate(new Date()),
  /** Pause-aware animation seconds used for surface/particle motion (runs backwards in reverse). */
  anim: 0,
  /** Incremented on every date jump so smoothed phase offsets can reset. */
  jumpId: 0,
};

export function jumpTo(date: Date) {
  clock.days = daysFromDate(date);
  clock.jumpId++;
}

export interface Speed {
  label: string;
  daysPerSecond: number;
}

export const SPEEDS: Speed[] = [
  { label: 'Real time', daysPerSecond: 1 / 86400 },
  { label: '1 min / s', daysPerSecond: 1 / 1440 },
  { label: '12 min / s', daysPerSecond: 1 / 120 },
  { label: '1 hour / s', daysPerSecond: 1 / 24 },
  { label: '6 hours / s', daysPerSecond: 0.25 },
  { label: '1 day / s', daysPerSecond: 1 },
  { label: '10 days / s', daysPerSecond: 10 },
  { label: '30 days / s', daysPerSecond: 30 },
  { label: '1 year / s', daysPerSecond: 365.25 },
  { label: '5 years / s', daysPerSecond: 1826.25 },
];

/** The simulation clock is limited to the validity range of the orbital elements (1800–2150). */
export const MIN_DAYS = daysFromDate(new Date(Date.UTC(1800, 0, 1)));
export const MAX_DAYS = daysFromDate(new Date(Date.UTC(2150, 0, 1)));
