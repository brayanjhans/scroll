import { useEffect, useRef, useState } from 'react';
import { ValleyEngine } from './valley/ValleyEngine';
import { VALLEY_LOOP_LENGTH, getHeroChapterState } from './valley/math';

interface HeroChapter {
  headline: string;
  captionLine1: string;
  captionLine2: string;
}

const HERO_CHAPTERS: HeroChapter[] = [
  {
    headline: 'Sigue adelante.',
    captionLine1: 'Incluso en la noche más calma,',
    captionLine2: 'tu luz abre camino.',
  },
  {
    headline: 'Confía en el salto.',
    captionLine1: 'Cuando el río cae con fuerza,',
    captionLine2: 'aprende a abrazar el vértigo.',
  },
  {
    headline: 'Atraviesa la caída.',
    captionLine1: 'Después de cada abismo profundo,',
    captionLine2: 'el agua vuelve a encontrar paz.',
  },
  {
    headline: 'Rompe tus miedos.',
    captionLine1: 'Ninguna caída es demasiado honda',
    captionLine2: 'si sabes fluir con el impulso.',
  },
  {
    headline: 'Respira y crea.',
    captionLine1: 'En la quietud del lago sereno,',
    captionLine2: 'nace tu verdadera claridad.',
  },
  {
    headline: 'Abraza cada cambio.',
    captionLine1: 'Como las hojas del otoño,',
    captionLine2: 'soltar también te hace florecer.',
  },
  {
    headline: 'Resiste en el frío.',
    captionLine1: 'Bajo el hielo más silencioso,',
    captionLine2: 'la corriente nunca deja de fluir.',
  },
  {
    headline: 'Danza con tu propia luz.',
    captionLine1: 'Bajo las auroras del norte,',
    captionLine2: 'hasta la noche más fría sabe brillar.',
  },
  {
    headline: 'Camina hacia el atardecer.',
    captionLine1: 'Cada cuesta te regala la altura',
    captionLine2: 'y un sol inmenso en tu horizonte.',
  },
  {
    headline: 'Brilla como las estrellas.',
    captionLine1: 'Incluso a millones de años luz,',
    captionLine2: 'una luz firme jamás se apaga.',
  },
  {
    headline: 'Traza tu propia órbita.',
    captionLine1: 'Como cada planeta en su curso,',
    captionLine2: 'tu constancia sostiene mundos enteros.',
  },
  {
    headline: 'Renace en la nebulosa.',
    captionLine1: 'Del polvo más intenso del cielo',
    captionLine2: 'nacen los astros más brillantes.',
  },
  {
    headline: 'Enciende tu instante.',
    captionLine1: 'Como un meteoro al cruzar la noche,',
    captionLine2: 'haz que tu paso deje huella.',
  },
  {
    headline: 'Expándete sin límites.',
    captionLine1: 'Llevas dentro la misma energía',
    captionLine2: 'que hace girar a las galaxias.',
  },
];

const BIOME_CHAPTER_SEGMENT = VALLEY_LOOP_LENGTH / HERO_CHAPTERS.length;

export default function App() {
  const valleyRootRef = useRef<HTMLDivElement | null>(null);
  const vignetteRef = useRef<HTMLDivElement | null>(null);
  const sprayRef = useRef<HTMLDivElement | null>(null);
  const heroCopyRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ValleyEngine | null>(null);
  const introShownRef = useRef(false);
  const chapterIndexRef = useRef(-1);
  const phraseEnteredAtRef = useRef<number>(0);
  const userExplicitMuteRef = useRef(false);
  const reduceMotionRef = useRef(false);

  const [loaded, setLoaded] = useState(false);
  const [uiVisible, setUiVisible] = useState(false);
  const [soundPlaying, setSoundPlaying] = useState(false);
  const [cleanView, setCleanView] = useState(false);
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
    reduceMotionRef.current = Boolean(reduceMotion);

    rootEl.dataset.chapter = '0';

    const engine = new ValleyEngine(rootEl, {
      vignetteEl: vignetteRef.current,
      sprayEl: sprayRef.current,
      skipIntro,
      initialProgress,
      onLoaded: () => {
        setLoaded(true);
      },
      onIntroDone: () => {
        if (!introShownRef.current) {
          introShownRef.current = true;
          phraseEnteredAtRef.current = performance.now();
          setUiVisible(true);
        }
      },
      onProgress: (progress: number) => {
        const chapterState = getHeroChapterState(
          progress,
          HERO_CHAPTERS.length,
          BIOME_CHAPTER_SEGMENT
        );

        if (chapterState.index !== chapterIndexRef.current) {
          chapterIndexRef.current = chapterState.index;
          rootEl.dataset.chapter = String(chapterState.index);
          phraseEnteredAtRef.current = performance.now();
          setChapterIndex(chapterState.index);
        }
      },
    });

    engineRef.current = engine;

    // Smooth entry-only station phrase lifecycle:
    // Fade in cleanly (0 -> 0.55s), stay readable (0.55s -> 3.45s), then dissolve to transparent (3.45s -> 4.95s) and disappear!
    let rafId = 0;
    const FADE_IN_MS = 550;
    const HOLD_END_MS = 3450;
    const FADE_OUT_MS = 1500;
    const TOTAL_MS = HOLD_END_MS + FADE_OUT_MS;

    const tickPhraseOpacity = (now: number) => {
      const copyEl = heroCopyRef.current;
      if (copyEl) {
        if (!introShownRef.current || phraseEnteredAtRef.current <= 0) {
          copyEl.style.opacity = '0';
          copyEl.style.visibility = 'hidden';
        } else {
          const elapsedMs = Math.max(0, now - phraseEnteredAtRef.current);
          let alpha = 0;
          let yOffset = 0;
          if (elapsedMs < FADE_IN_MS) {
            const t = elapsedMs / FADE_IN_MS;
            const eased = t * t * (3 - 2 * t);
            alpha = eased;
            yOffset = (1 - eased) * 16;
          } else if (elapsedMs < HOLD_END_MS) {
            alpha = 1;
            yOffset = 0;
          } else if (elapsedMs < TOTAL_MS) {
            const t = (elapsedMs - HOLD_END_MS) / FADE_OUT_MS;
            const eased = t * t * (3 - 2 * t);
            alpha = 1 - eased;
            yOffset = -eased * 14;
          } else {
            alpha = 0;
            yOffset = -14;
          }

          copyEl.style.opacity = alpha.toFixed(3);
          copyEl.style.visibility = alpha > 0.005 ? 'visible' : 'hidden';
          if (!reduceMotionRef.current) {
            const scale = 1 - (1 - alpha) * 0.025;
            copyEl.style.transform = `translate3d(0, ${yOffset.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
          }
        }
      }
      rafId = window.requestAnimationFrame(tickPhraseOpacity);
    };
    rafId = window.requestAnimationFrame(tickPhraseOpacity);

    // Keep the sound button 100% synchronized with the live Web Audio state (desktop & mobile)
    engine.audioStore.setRunningChangeListener((running) => {
      if (running) {
        setSoundPlaying(true);
        removeUnlockListeners();
      } else if (userExplicitMuteRef.current) {
        setSoundPlaying(false);
      }
    });

    // Synchronous mobile-safe audio unlock on trusted user gestures (iOS Safari requires touchend/click!)
    const tryUnlockAudio = (ev: Event) => {
      if (userExplicitMuteRef.current) return;
      const target = ev.target;
      if (target instanceof Element && target.closest('#sound')) return;
      const eng = engineRef.current;
      if (!eng) return;
      if (eng.audioStore.isAudioRunning()) {
        setSoundPlaying(true);
        removeUnlockListeners();
        return;
      }
      const runningNow = eng.audioStore.unlockSync();
      if (runningNow && !userExplicitMuteRef.current) {
        setSoundPlaying(true);
        removeUnlockListeners();
      }
    };

    const removeUnlockListeners = () => {
      window.removeEventListener('touchend', tryUnlockAudio, true);
      window.removeEventListener('click', tryUnlockAudio, true);
      window.removeEventListener('pointerup', tryUnlockAudio, true);
      window.removeEventListener('keydown', tryUnlockAudio, true);
    };

    window.addEventListener('touchend', tryUnlockAudio, true);
    window.addEventListener('click', tryUnlockAudio, true);
    window.addEventListener('pointerup', tryUnlockAudio, true);
    window.addEventListener('keydown', tryUnlockAudio, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      removeUnlockListeners();
      engine.audioStore.setRunningChangeListener(null);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'h') {
        setCleanView((prev) => {
          const next = !prev;
          if (!next) phraseEnteredAtRef.current = performance.now();
          return next;
        });
      } else if (key === 'm') {
        const engine = engineRef.current;
        if (engine) {
          const muted = engine.audioStore.toggleMute();
          userExplicitMuteRef.current = muted;
          setSoundPlaying(!muted);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleToggleSound = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const muted = engine.audioStore.toggleMute();
    userExplicitMuteRef.current = muted;
    setSoundPlaying(!muted);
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

      <div
        ref={sprayRef}
        className="waterfall-spray"
        aria-hidden="true"
        style={{ opacity: 0 }}
      />

      <div className={`ui${uiVisible ? ' on' : ''}`} id="ui">
        <main>
          <section
            className={`hero${cleanView ? ' dimmed' : ''}`}
            aria-hidden={cleanView}
          >
            <div className="hero-copy" ref={heroCopyRef} aria-live="polite">
              <h1>{activeChapter.headline}</h1>
              <p className="cap">
                {activeChapter.captionLine1}{' '}
                <br />
                {activeChapter.captionLine2}
              </p>
            </div>
          </section>
        </main>

        <div className="corner">
          <span className="chapter-counter">{formattedChapter}</span>
          <i aria-hidden="true" />
          <span>Desliza para avanzar</span>
          <i aria-hidden="true" />
          <button
            type="button"
            className="view-toggle"
            aria-pressed={cleanView}
            aria-label={cleanView ? 'Mostrar frases' : 'Ocultar frases'}
            title={cleanView ? 'Mostrar frases (H)' : 'Modo paisaje puro (H)'}
            onClick={() =>
              setCleanView((prev) => {
                const next = !prev;
                if (!next) phraseEnteredAtRef.current = performance.now();
                return next;
              })
            }
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {cleanView ? (
                <>
                  <path d="M3 12s3.8-6 9-6 9 6 9 6-3.8 6-9 6-9-6-9-6Z" />
                  <path d="M4 4l16 16" />
                </>
              ) : (
                <>
                  <path d="M3 12s3.8-6 9-6 9 6 9 6-3.8 6-9 6-9-6-9-6Z" />
                  <circle cx="12" cy="12" r="2.6" />
                </>
              )}
            </svg>
          </button>
          <button
            type="button"
            className="sound"
            id="sound"
            aria-pressed={soundPlaying}
            aria-label={soundPlaying ? 'Silenciar música y sonido' : 'Activar música y sonido ambiental'}
            title={soundPlaying ? 'Silenciar música y ambiente (M)' : 'Activar canción y sonido ambiental (M)'}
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
