import { useEffect, useRef, useState } from 'react';
import { ValleyEngine } from './valley/ValleyEngine';
import { SheetSection, StudioSheet } from './components/StudioSheet';

export default function App() {
  const valleyRootRef = useRef<HTMLDivElement | null>(null);
  const vignetteRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ValleyEngine | null>(null);
  const introShownRef = useRef(false);

  const [loaded, setLoaded] = useState(false);
  const [uiVisible, setUiVisible] = useState(false);
  const [soundPlaying, setSoundPlaying] = useState(false);
  const [activeSheet, setActiveSheet] = useState<SheetSection | null>(null);

  useEffect(() => {
    const rootEl = valleyRootRef.current;
    if (!rootEl) return;

    const params = new URLSearchParams(window.location.search);
    const skipIntro = params.get('autostart') === '1';

    const engine = new ValleyEngine(rootEl, {
      vignetteEl: vignetteRef.current,
      skipIntro,
      onLoaded: () => {
        setLoaded(true);
      },
      onIntroDone: () => {
        if (!introShownRef.current) {
          introShownRef.current = true;
          setUiVisible(true);
        }
      },
    });

    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (activeSheet) {
      engine.setScrollLocked(true);
      engine.startHoverTransition();
    } else {
      engine.setScrollLocked(false);
      engine.stopHoverTransition();
    }
  }, [activeSheet]);

  const handleToggleSound = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const store = engine.audioStore;
    if (!store.isInitialized) return;
    const muted = store.toggleMute();
    setSoundPlaying(!muted);
  };

  const handleGoPointerEnter = () => {
    if (!activeSheet) {
      engineRef.current?.startHoverTransition();
    }
  };

  const handleGoPointerLeave = () => {
    if (!activeSheet) {
      engineRef.current?.stopHoverTransition();
    }
  };

  return (
    <>
      <div
        id="valley"
        ref={valleyRootRef}
        data-testid="valley-canvas-root"
        aria-hidden="true"
      >
        <div className="js-canvas-container" />
      </div>

      <div
        ref={vignetteRef}
        className="valley-vignette"
        aria-hidden="true"
        style={{ opacity: 0.56 }}
      />

      <div className={`ui${uiVisible ? ' on' : ''}`} id="ui">
        <header className="fernhollow-header">
          <a
            className="logo"
            href="#top"
            aria-label="Fernhollow"
            onClick={(e) => {
              e.preventDefault();
              setActiveSheet(null);
            }}
          >
            Fernhollow
          </a>
          <nav className="fernhollow-nav" aria-label="Main">
            <button type="button" onClick={() => setActiveSheet('work')}>
              Work
            </button>
            <button type="button" onClick={() => setActiveSheet('about')}>
              About
            </button>
            <button type="button" onClick={() => setActiveSheet('journal')}>
              Journal
            </button>
            <button
              type="button"
              className="pill"
              onClick={() => setActiveSheet('contact')}
            >
              Let’s talk
            </button>
          </nav>
        </header>

        <main>
          <section className={`hero${activeSheet ? ' dimmed' : ''}`}>
            <h1>Grown, not built.</h1>
            <p className="cap">
              Rooted in nature.
              <br />
              Built for what’s next.
            </p>
            <button
              type="button"
              className="go"
              id="go"
              aria-label="See our work"
              onPointerEnter={handleGoPointerEnter}
              onPointerLeave={handleGoPointerLeave}
              onClick={() => setActiveSheet('work')}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 12h16M14 6l6 6-6 6" />
              </svg>
            </button>
          </section>
        </main>

        <div className="corner">
          <span>Scroll to wander</span>
          <i aria-hidden="true" />
          <button
            type="button"
            className="sound"
            id="sound"
            aria-pressed={soundPlaying}
            aria-label="Ambient sound"
            onClick={handleToggleSound}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5Z" />
              <path
                className="w"
                d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"
              />
              <path className="x" d="m16 10 4 4m0-4-4 4" />
            </svg>
          </button>
        </div>
      </div>

      {activeSheet && (
        <StudioSheet
          section={activeSheet}
          onClose={() => setActiveSheet(null)}
          onSwitchSection={(next) => setActiveSheet(next)}
        />
      )}

      <div
        className={`loader${loaded ? ' gone' : ''}`}
        id="loader"
        aria-hidden={loaded}
      >
        <span />
      </div>
    </>
  );
}
