import { Component, useEffect, type ReactNode } from 'react';
import { audio } from './audio/engine';
import { BODY } from './data/bodies';
import { Universe } from './scene/Universe';
import { useStore } from './state/store';
import { BottomBar, EventBanner, FlightHint, TopBar, useShortcuts } from './ui/Controls';
import { InfoPanel, LeftPanel } from './ui/Panels';

function Loading() {
  const { ready, progress, progressLabel } = useStore();
  return (
    <div className={`loading${ready ? ' done' : ''}`} aria-hidden={ready}>
      <div className="loading-orbit"><i /></div>
      <h1>Solar System</h1>
      <p role="status">{ready ? 'Ready' : `Painting ${progressLabel}`}</p>
      <progress max={1} value={progress} />
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="lost" role="alert">
      <div className="panel">
        <h2>{title}</h2>
        <p>{text}</p>
        <button onClick={() => location.reload()}>Reload</button>
      </div>
    </div>
  );
}

/** Shown instead of a blank page when the scene cannot start, most often because WebGL is unavailable. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <Notice title="3D graphics could not start" text="This experience needs WebGL 2. Turn on hardware acceleration in your browser settings, restart the browser, then reload." />;
  }
}

function useAudio() {
  const soundOn = useStore((s) => s.soundOn);
  const volume = useStore((s) => s.volume);
  const focus = useStore((s) => s.focus);
  useEffect(() => audio.setEnabled(soundOn, volume), [soundOn, volume]);
  useEffect(() => audio.select(BODY[focus].radiusKm), [focus]);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if ((e.target as Element).closest?.('button, input[type=checkbox]')) audio.click();
    };
    document.addEventListener('click', click);
    return () => document.removeEventListener('click', click);
  }, []);
}

export function App() {
  useShortcuts();
  useAudio();
  const hidden = useStore((s) => s.panelsHidden);
  const lost = useStore((s) => s.graphicsLost);
  return (
    <>
      <SceneBoundary><div className="stage"><Universe /></div></SceneBoundary>
      <div id="veil" />
      <div id="labels" />
      <main className={`hud${hidden ? ' hidden' : ''}`} inert={hidden}>
        <TopBar />
        <LeftPanel />
        <InfoPanel />
        <EventBanner />
        <FlightHint />
        <BottomBar />
      </main>
      {hidden && <button className="show-ui" onClick={() => useStore.getState().setPanelsHidden(false)}>Show interface (H)</button>}
      <Loading />
      {lost && <Notice title="The graphics driver stopped responding" text="Reload to restart the view. If it happens again, choose a lower graphics setting." />}
    </>
  );
}
