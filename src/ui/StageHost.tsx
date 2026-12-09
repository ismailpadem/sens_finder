/** Puts the stage into the page and draws the text layer on top of it. */
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Runner, RunnerSnapshot } from '../app/runner';
import type { Engine } from '../render/engine';

function StageOverlay({ snapshot }: { snapshot: RunnerSnapshot }): ReactNode {
  if (snapshot.phase === 'idle') return null;
  if (snapshot.phase === 'entering') {
    return <div className="stage-message">Tam ekran ve fare kilidi isteniyor…</div>;
  }
  if (snapshot.phase === 'waiting-click') {
    return (
      <div className="stage-message">
        <p>{snapshot.notice}</p>
        <button type="button" data-stage-cancel>
          Vazgeç
        </button>
      </div>
    );
  }
  const hud = snapshot.hud;
  if (!hud) return null;
  if (hud.layout === 'edge') {
    // While a trial runs: one small line at the edge, nothing in the middle (spec section 8).
    return (
      <div className="stage-edge" data-stage-layout="edge">
        <span>
          {hud.title}
          {hud.progress ? ` · ${hud.progress}` : ''}
        </span>
        {hud.lines.map((line, index) => (
          <span key={index} className="stage-edge-note">
            {line}
          </span>
        ))}
        <span className="stage-edge-hint">{hud.hint}</span>
      </div>
    );
  }
  if (hud.layout === 'center') {
    // Between trials only: the instruction card of the next task.
    return (
      <div className="stage-card" data-stage-layout="center">
        <div className="stage-panel-title">
          <span>{hud.title}</span>
          <span className="stage-panel-progress">{hud.progress}</span>
        </div>
        {hud.lines.map((line, index) => (
          <p key={index}>{line}</p>
        ))}
        <p className="stage-panel-hint">{hud.hint}</p>
      </div>
    );
  }
  return (
    <div className="stage-panel">
      <div className="stage-panel-title">
        <span>{hud.title}</span>
        <span className="stage-panel-progress">{hud.progress}</span>
      </div>
      {hud.lines.map((line, index) => (
        <p key={index}>{line}</p>
      ))}
      <p className="stage-panel-hint">{hud.hint}</p>
    </div>
  );
}

export function StageHost({ engine, runner }: { engine: Engine; runner: Runner }): ReactNode {
  const hostRef = useRef<HTMLDivElement>(null);
  const snapshot = useSyncExternalStore(runner.subscribe, runner.getSnapshot);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.append(engine.stage);
    engine.relayout();
    engine.start();
    return () => {
      engine.stop();
      engine.stage.remove();
    };
  }, [engine]);

  return (
    <>
      <div
        ref={hostRef}
        className="stage-host"
        style={{ aspectRatio: `${window.screen.width} / ${window.screen.height}` }}
      />
      {createPortal(<StageOverlay snapshot={snapshot} />, engine.hud)}
    </>
  );
}

/** True while a step holds or is acquiring the stage. */
export function useRunnerBusy(runner: Runner): boolean {
  return useSyncExternalStore(runner.subscribe, () => runner.getSnapshot().phase !== 'idle');
}
