import { useEffect, useRef, useState } from 'react';
import { audio } from '../audio/engine';
import { EVENTS } from '../camera/events';
import { nearestShower } from '../scene/Meteors';
import { clock, dateFromDays, jumpTo, SPEEDS } from '../sim/clock';
import { useStore, type EventId, type Quality, type Toggle, type View } from '../state/store';

const VIEWS: [View, string, string][] = [
  ['overview', 'Solar System', 'See all the planets'],
  ['closeup', 'Planet', 'Close-up of the selected body'],
  ['moons', 'Moons', 'Selected planet with its moons'],
  ['science', 'Orbital map', 'Top-down view at true scale'],
  ['tour', 'Cinematic', 'Automatic guided tour'],
  ['free', 'Free flight', 'Fly with W A S D, drag to look'],
];

const LAYERS: [Toggle, string][] = [
  ['labels', 'Labels'], ['orbits', 'Orbital paths'], ['constellations', 'Constellation lines'], ['belts', 'Asteroid & Kuiper belts'],
  ['atmospheres', 'Atmospheres'], ['info', 'Educational panel'], ['magnetic', 'Solar magnetic field'], ['venusRadar', 'Venus radar view'],
];

const now = () => {
  jumpTo(new Date());
  useStore.setState({ speedIndex: 0, direction: 1, paused: false });
};

function DateReadout() {
  const ref = useRef<HTMLTimeElement>(null);
  const status = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const t = setInterval(() => {
      const d = dateFromDays(clock.days);
      if (ref.current) {
        ref.current.textContent = `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })}  ${d.toISOString().slice(11, 16)} UTC`;
        ref.current.dateTime = d.toISOString();
      }
      const s = useStore.getState();
      if (status.current) {
        const live = !s.paused && s.speedIndex === 0 && s.direction === 1 && Math.abs(Date.now() - d.getTime()) < 5000;
        const text = live ? 'Live: real-time positions' : s.paused ? 'Simulated time, paused' : `Simulated time${s.direction < 0 ? ', reversed' : ''}`;
        if (status.current.textContent !== text) status.current.textContent = text;
        status.current.classList.toggle('live', live);
      }
    }, 120);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="date">
      <time ref={ref} />
      <span ref={status} />
    </div>
  );
}

export function BottomBar() {
  const { paused, speedIndex, direction, view } = useStore();
  const s = useStore.getState();
  return (
    <div className="panel bottom">
      <div className="time">
        <button className={`round${direction < 0 && !paused ? ' on' : ''}`} aria-label="Run time backwards" title="Reverse" onClick={() => s.setDirection(direction < 0 ? 1 : -1)}>
          <svg viewBox="0 0 24 24"><path d="M11 6v12L3 12zM20 6v12l-8-6z" /></svg>
        </button>
        <button className="round play" aria-label={paused ? 'Play' : 'Pause'} title="Play / pause (Space)" onClick={s.togglePause}>
          <svg viewBox="0 0 24 24">{paused ? <path d="M7 4.5v15l12-7.5z" /> : <path d="M6.5 5h4v14h-4zM13.5 5h4v14h-4z" />}</svg>
        </button>
        <label className="speed">
          <span>{direction < 0 ? '−' : ''}{SPEEDS[speedIndex].label}</span>
          <input type="range" min={0} max={SPEEDS.length - 1} step={1} value={speedIndex} aria-label="Simulation speed" aria-valuetext={SPEEDS[speedIndex].label} onChange={(e) => s.setSpeed(+e.target.value)} />
        </label>
        <DateReadout />
        <button onClick={now} title="Return to the present at real-time speed">Now</button>
      </div>
      <div className="views" role="group" aria-label="Camera modes">
        {VIEWS.map(([id, label, hint]) => (
          <button key={id} title={hint} className={view === id ? 'on' : ''} aria-pressed={view === id} onClick={() => s.setView(id)}>{label}</button>
        ))}
        <button title="Return to the Sun" onClick={() => s.select('sun')}>Return to Sun</button>
        <button title="Reset camera (R)" onClick={() => s.setView('overview')}>Reset</button>
      </div>
    </div>
  );
}

function Menu({ label, children }: { label: string; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button aria-expanded={open} className={open ? 'on' : ''} onClick={() => setOpen(!open)}>{label}</button>
      {open && <div className="panel sheet">{children(() => setOpen(false))}</div>}
    </div>
  );
}

function Fps() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frames = 0, last = performance.now(), id = 0;
    const loop = (t: number) => {
      frames++;
      if (t - last > 1000) {
        if (ref.current) ref.current.textContent = `${Math.round((frames * 1000) / (t - last))} fps`;
        frames = 0;
        last = t;
      }
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
  return <span className="fps" ref={ref} />;
}

export function TopBar() {
  const { toggles, scientific, quality, soundOn, volume } = useStore();
  const s = useStore.getState();
  return (
    <header>
      <div className="brand">
        <h1>Solar System</h1>
        <button className="scale" onClick={() => s.setScientific(!scientific)} title="Switch scale">
          <b>{scientific ? 'Scientific scale' : 'Visual scale'}</b>
          {scientific ? 'Sizes and distances in true proportion. Planets are specks: follow the labels.' : 'Distances compressed, bodies enlarged.'}
        </button>
      </div>
      <div className="tools">
        <Menu label="Experiences">
          {(close) =>
            (Object.keys(EVENTS) as EventId[]).map((id) => (
              <button key={id} className="card" onClick={() => { s.startEvent(id); audio.event(id); close(); }}>
                <b>{EVENTS[id].title}</b>
                <span>{EVENTS[id].blurb}</span>
              </button>
            ))
          }
        </Menu>
        <Menu label="Layers">
          {() => (
            <>
              {LAYERS.map(([key, label]) => (
                <label className="switch" key={key}>
                  <input type="checkbox" checked={toggles[key]} onChange={() => s.toggle(key)} /> {label}
                </label>
              ))}
              <label className="switch">
                <input type="checkbox" checked={scientific} onChange={() => s.setScientific(!scientific)} /> Scientific scale
              </label>
            </>
          )}
        </Menu>
        <Menu label="Settings">
          {() => (
            <>
              <h3>Graphics <Fps /></h3>
              <div className="segmented" role="group" aria-label="Graphics quality">
                {(['low', 'medium', 'high', 'ultra'] as Quality[]).map((q) => (
                  <button key={q} className={quality === q ? 'on' : ''} aria-pressed={quality === q} onClick={() => s.setQuality(q)}>{q}</button>
                ))}
              </div>
              <p className="note">Resolution adapts automatically if the frame rate drops.</p>
              <h3>Sound</h3>
              <label className="switch">
                <input type="checkbox" checked={soundOn} onChange={(e) => s.setSound(e.target.checked)} /> Ambience, music and effects
              </label>
              <label className="volume">
                Volume
                <input type="range" min={0} max={1} step={0.01} value={volume} onChange={(e) => s.setSound(soundOn, +e.target.value)} />
              </label>
              <h3>Shortcuts</h3>
              <p className="note">Space pause · 0–8 Sun and planets · L labels · O orbits · F free flight · R reset · H hide interface</p>
            </>
          )}
        </Menu>
        <button aria-pressed={soundOn} className={soundOn ? 'on' : ''} onClick={() => s.setSound(!soundOn)}>{soundOn ? 'Sound on' : 'Sound off'}</button>
      </div>
    </header>
  );
}

function TimeTravel() {
  const [value, setValue] = useState(() => dateFromDays(clock.days).toISOString().slice(0, 10));
  const [error, setError] = useState('');
  const go = () => {
    const d = new Date(`${value}T12:00:00Z`);
    const y = d.getUTCFullYear();
    if (Number.isNaN(d.getTime()) || y < 1800 || y >= 2150) return setError('Choose a date from 1800 to 2149.');
    setError('');
    jumpTo(d);
  };
  const run = (direction: 1 | -1, speedIndex: number) => useStore.setState({ direction, speedIndex, paused: false });
  return (
    <div className="travel">
      <form onSubmit={(e) => { e.preventDefault(); go(); }}>
        <input type="date" min="1800-01-01" max="2149-12-31" value={value} aria-label="Date to visit" onChange={(e) => setValue(e.target.value)} />
        <button type="submit">Jump to date</button>
      </form>
      <button onClick={() => run(-1, 8)}>Rewind a year per second</button>
      <button onClick={() => run(1, 8)}>Advance a year per second</button>
      <button onClick={now}>Now</button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function EventBanner() {
  const event = useStore((s) => s.event);
  const caption = useStore((s) => s.caption);
  const s = useStore.getState();
  if (!event) return null;
  return (
    <section className="panel banner" aria-live="polite">
      <h2>{EVENTS[event].title}</h2>
      <p key={caption}>{caption || EVENTS[event].blurb}</p>
      <div className="actions">
        {event === 'alignment' && (
          <>
            <button onClick={() => s.setView('overview', 'side')}>Side view</button>
            <button onClick={() => s.setView('overview', 'top')}>From above</button>
            <button onClick={() => s.setView('overview', 'line')}>Down the line</button>
          </>
        )}
        {event === 'timetravel' && <TimeTravel />}
        <button className="exit" onClick={s.stopEvent}>Exit</button>
      </div>
    </section>
  );
}

export function FlightHint() {
  const view = useStore((s) => s.view);
  const event = useStore((s) => s.event);
  const burst = useStore((s) => s.meteorBurst);
  const [shower, setShower] = useState('');
  useEffect(() => {
    if (!burst) return;
    const name = nearestShower(dateFromDays(clock.days));
    setShower(name ? `Meteor shower: the ${name} are active around this date` : 'Meteor shower: illustrative, no major shower peaks at this date');
    const t = setTimeout(() => setShower(''), 7000);
    return () => clearTimeout(t);
  }, [burst]);
  if (event) return null;
  const text = shower || (view === 'free' ? 'W A S D to fly · Q E down and up · drag to look · Shift to boost · scroll to change speed' : view === 'tour' ? 'Cinematic tour. Drag or scroll to take control.' : '');
  return text ? <p className="hint">{text}</p> : null;
}

export function useShortcuts() {
  useEffect(() => {
    const order = ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      const s = useStore.getState();
      if (!s.ready) return;
      const digit = /^Digit([0-8])$/.exec(e.code);
      if (digit) return s.select(order[+digit[1]]);
      switch (e.code) {
        case 'Space': e.preventDefault(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); return s.togglePause();
        case 'KeyL': return s.toggle('labels');
        case 'KeyO': return s.toggle('orbits');
        case 'KeyR': return s.setView('overview');
        case 'KeyF': return s.setView('free');
        case 'KeyH': return s.setPanelsHidden(!s.panelsHidden);
        case 'Escape': if (s.event) s.stopEvent(); else if (s.panelsHidden) s.setPanelsHidden(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
