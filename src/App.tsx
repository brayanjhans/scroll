import { useEffect, useRef, useState } from 'react';
import { ValleyEngine } from './valley/ValleyEngine';
import { getHeroChapterState } from './valley/math';
import { SheetSection, StudioSheet } from './components/StudioSheet';

interface HeroChapter {
  headline: string;
  captionLine1: string;
  captionLine2: string;
  ctaLabel: string;
  targetSheet: SheetSection;
}

const HERO_CHAPTERS: HeroChapter[] = [
  {
    headline: 'Grown, not built.',
    captionLine1: 'Rooted in nature.',
    captionLine2: 'Built for what’s next.',
    ctaLabel: 'See our work',
    targetSheet: 'work',
  },
  {
    headline: 'Shaped by light.',
    captionLine1: 'Quiet digital worlds.',
    captionLine2: 'Designed to breathe.',
    ctaLabel: 'Explore our work',
    targetSheet: 'work',
  },
  {
    headline: 'Made to endure.',
    captionLine1: 'Living brand systems.',
    captionLine2: 'Crafted with care.',
    ctaLabel: 'About Fernhollow',
    targetSheet: 'about',
  },
  {
    headline: 'Wander further.',
    captionLine1: 'Every seed begins',
    captionLine2: 'with a conversation.',
    ctaLabel: 'Start a conversation',
    targetSheet: 'contact',
  },
];

export default function App() {
  const valleyRootRef = useRef<HTMLDivElement | null>(null);
  const vignetteRef = useRef<HTMLDivElement | null>(null);
  const heroCopyRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ValleyEngine | null>(null);
  const introShownRef = useRef(false);
  const chapterIndexRef = useRef(0);

  const [loaded, setLoaded] = useState(false);
  const [uiVisible, setUiVisible] = useState(false);
  const [soundPlaying, setSoundPlaying] = useState(false);
  const [activeSheet, setActiveSheet] = useState<SheetSection | null>(null);
  const [chapterIndex, setChapterIndex] = useState(0);

  useEffect(() => {
    const rootEl = valleyRootRef.current;
    if (!rootEl) return;

    const params = new URLSearchParams(window.location.search);
    const skipIntro = params.get('autostart') === '1';
    const rawProgress = Number(params.get('progress'));
    const initialProgress = Number.isFinite(rawProgress) ? rawProgress : 0;
    const reduceMotion = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    rootEl.dataset.chapter = '0';

    const engine = new ValleyEngine(rootEl, {
      vignetteEl: vignetteRef.current,
      skipIntro,
      initialProgress,
      onLoaded: () => {
        setLoaded(true);
      },
      onIntroDone: () => {
        if (!introShownRef.current) {
          introShownRef.current = true;
          setUiVisible(true);
        }
      },
      onProgress: (progress: number) => {
        const chapterState = getHeroChapterState(
          progress,
          HERO_CHAPTERS.length
        );

        if (chapterState.index !== chapterIndexRef.current) {
          chapterIndexRef.current = chapterState.index;
          rootEl.dataset.chapter = String(chapterState.index);
          setChapterIndex(chapterState.index);
        }

        const copyEl = heroCopyRef.current;
        if (copyEl) {
          copyEl.style.opacity = chapterState.opacity.toFixed(3);
          if (!reduceMotion) {
            copyEl.style.transform = `translate3d(0, ${chapterState.translateY.toFixed(1)}px, 0) scale(${chapterState.scale.toFixed(4)})`;
          }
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

  const activeChapter = HERO_CHAPTERS[chapterIndex] ?? HERO_CHAPTERS[0];
  const formattedChapter = `${String(chapterIndex + 1).padStart(2, '0')} / ${String(HERO_CHAPTERS.length).padStart(2, '0')}`;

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
            <div className="hero-copy" ref={heroCopyRef} aria-live="polite">
              <h1>{activeChapter.headline}</h1>
              <p className="cap">
                {activeChapter.captionLine1}
                <br />
                {activeChapter.captionLine2}
              </p>
            </div>
            <button
              type="button"
              className="go"
              id="go"
              aria-label={activeChapter.ctaLabel}
              onPointerEnter={handleGoPointerEnter}
              onPointerLeave={handleGoPointerLeave}
              onClick={() => setActiveSheet(activeChapter.targetSheet)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 12h16M14 6l6 6-6 6" />
              </svg>
            </button>
          </section>
        </main>

        <div className="corner">
          <span className="chapter-counter">{formattedChapter}</span>
          <i aria-hidden="true" />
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
