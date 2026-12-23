import { useEffect, useRef, useState } from 'react';
import { BODIES, BODY, moonsOf } from '../data/bodies';
import { jumpTo } from '../sim/clock';
import { body, eclipsedBy } from '../sim/world';
import { useStore } from '../state/store';

const primary = BODIES.filter((b) => b.kind === 'star' || b.kind === 'planet');
const minor = BODIES.filter((b) => b.kind === 'dwarf' || b.kind === 'comet');

function Item({ id, child = false }: { id: string; child?: boolean }) {
  const def = BODY[id];
  const active = useStore((s) => s.focus === id);
  return (
    <button className={`body-item${active ? ' active' : ''}${child ? ' child' : ''}`} aria-current={active} onClick={() => useStore.getState().select(id)}>
      <i style={{ background: def.color, color: def.color }} />
      {def.name}
    </button>
  );
}

export function LeftPanel() {
  const focus = useStore((s) => s.focus);
  const [showMinor, setShowMinor] = useState(false);
  const open = BODY[focus].parent ?? focus;
  const minorOpen = showMinor || minor.some((b) => b.id === focus);
  return (
    <nav className="panel left" aria-label="Celestial bodies">
      {primary.map((b) => (
        <div key={b.id}>
          <Item id={b.id} />
          {open === b.id && moonsOf(b.id).map((m) => <Item key={m.id} id={m.id} child />)}
        </div>
      ))}
      <button className="group" aria-expanded={minorOpen} onClick={() => setShowMinor(!minorOpen)}>
        Dwarf planets &amp; comets <span>{minorOpen ? '−' : '+'}</span>
      </button>
      {minorOpen && minor.map((b) => <Item key={b.id} id={b.id} />)}
    </nav>
  );
}

/** Explains why a moon has gone dark while it crosses its planet's shadow. */
function ShadowNote({ id }: { id: string }) {
  const [by, setBy] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setBy(eclipsedBy(id));
    read();
    const t = setInterval(read, 250);
    return () => clearInterval(t);
  }, [id]);
  return by ? <p className="shadow-note" role="status">In {by}’s shadow right now</p> : null;
}

/** Polls the simulation at 4 Hz and writes straight to the DOM, bypassing React. */
function LiveDistance({ id }: { id: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const write = () => {
      if (ref.current) ref.current.textContent = `${body(id).helio.length().toFixed(3)} AU`;
    };
    write();
    const t = setInterval(write, 250);
    return () => clearInterval(t);
  }, [id]);
  return <dd ref={ref} />;
}

export function InfoPanel() {
  const focus = useStore((s) => s.focus);
  const show = useStore((s) => s.toggles.info);
  const radar = useStore((s) => s.toggles.venusRadar);
  const event = useStore((s) => s.event);
  const def = BODY[focus];
  if (!show || event) return null;
  const { info } = def;
  const rows: [string, string][] = [
    ['Diameter', info.diameter],
    ['Mass', info.mass],
    [def.kind === 'moon' ? 'Orbital distance' : 'Distance from Sun', info.distance],
    ['Orbital period', info.orbit],
    ['Rotation period', info.rotation],
    ['Axial tilt', def.tilt],
    ['Temperature', info.temperature],
    ...(def.kind === 'moon' || def.kind === 'comet' ? [] : [[def.kind === 'star' ? 'Planets' : 'Known moons', info.moons] as [string, string]]),
  ];
  return (
    <aside className="panel right" key={focus} aria-label={`${def.name} information`}>
      <p className="type">{info.type}</p>
      <h2>{def.name}</h2>
      <p>{info.description}</p>
      {def.kind === 'moon' && <ShadowNote id={focus} />}
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        {def.kind !== 'star' && (
          <div className="live">
            <dt>Distance from Sun at this date</dt>
            <LiveDistance id={focus} />
          </div>
        )}
      </dl>
      <h3>Worth knowing</h3>
      <ul>{info.facts.map((f) => <li key={f}>{f}</li>)}</ul>
      <div className="actions">
        <button onClick={() => useStore.getState().select(focus, 'closeup')}>Close-up</button>
        {moonsOf(focus).length > 0 && focus !== 'sun' && <button onClick={() => useStore.getState().select(focus, 'moons')}>Show moons</button>}
        {focus === 'venus' && (
          <button className={radar ? 'on' : ''} aria-pressed={radar} onClick={() => useStore.getState().toggle('venusRadar')}>Venus radar view</button>
        )}
        {focus === 'sun' && <MagneticButton />}
        {focus === 'earth' && <button onClick={() => useStore.getState().triggerMeteors()}>Meteor shower</button>}
        {focus === 'halley' && <PerihelionButtons />}
      </div>
    </aside>
  );
}

function MagneticButton() {
  const on = useStore((s) => s.toggles.magnetic);
  return <button className={on ? 'on' : ''} aria-pressed={on} onClick={() => useStore.getState().toggle('magnetic')}>Magnetic field</button>;
}

function PerihelionButtons() {
  const go = (y: number, m: number, d: number) => {
    jumpTo(new Date(Date.UTC(y, m, d)));
    useStore.getState().setSpeed(5);
    // let the clock settle for a frame so the camera frames the comet's new position
    requestAnimationFrame(() => useStore.getState().select('halley'));
  };
  return (
    <>
      <button onClick={() => go(1986, 0, 12)}>Jump to 1986 return</button>
      <button onClick={() => go(2061, 4, 1)}>Jump to 2061 return</button>
    </>
  );
}
