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
    headline: 'Sube hacia el alba.',
    captionLine1: 'Cada cuesta te regala la altura',
    captionLine2: 'que merece tu horizonte.',
  },
  {
    headline: 'Traza tu propia órbita.',
    captionLine1: 'Como cada planeta en su curso,',
    captionLine2: 'tu constancia sostiene mundos enteros.',
  },
  {
    headline: 'Brilla como las estrellas.',
    captionLine1: 'Incluso a millones de años luz,',
    captionLine2: 'una luz firme jamás se apaga.',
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
  const chapterIndexRef = useRef(0);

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
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'h') {
        setCleanView((prev) => !prev);
      } else if (key === 'm') {
        const engine = engineRef.current;
        if (engine && engine.audioStore.isInitialized) {
          const muted = engine.audioStore.toggleMute();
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
    const store = engine.audioStore;
    if (!store.isInitialized) return;
    const muted = store.toggleMute();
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
            onClick={() => setCleanView((prev) => !prev)}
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
