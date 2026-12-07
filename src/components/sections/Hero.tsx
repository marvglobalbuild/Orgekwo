import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ArrowDown, ArrowRight, Music2, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import heroImage from "@/assets/hero-piano.jpg";
import heroImageWebp from "@/assets/hero-piano.webp";
import heroImage640Webp from "@/assets/hero-piano-640.webp";
import { Button } from "@/components/ui/button";
import { RevealImage, WordReveal } from "@/components/motion/Reveal";
import { SectionLink } from "@/components/layout/SectionLink";
import { prefetchAudioEngine } from "@/lib/music/audio";
import { usePiano, type PhraseStep } from "@/lib/music/usePiano";
import { toggleBackgroundMusic } from "@/lib/music/backgroundMusic";
import { useMusic } from "@/lib/music/useMusic";
import { SECTION_IDS } from "@/content/site";
import { cn } from "@/lib/utils";

const ARPEGGIO = ["C4", "E4", "G4", "C5"];
const TAGLINE = ["Understand", "Read", "Hear", "Create"];

const HERO_NOTE_POSITIONS = [
  { index: 0, label: "C4 (Middle C)", x: 84, y: 100, stemUp: true, isChord: false },
  { index: 1, label: "E4", x: 132, y: 88, stemUp: true, isChord: false },
  { index: 2, label: "G4", x: 180, y: 76, stemUp: true, isChord: false },
  { index: 3, label: "C5", x: 228, y: 58, stemUp: false, isChord: false },
];

/**
 * Lightweight static-vector treble staff for the homepage Hero arpeggio preview.
 * Preserves the exact visual engraving & click-to-play UX without eagerly
 * downloading the ~790 KB VexFlow + Bravura font bundle on initial `/` paint.
 */
function HeroArpeggioStaff({
  selectedIndex,
  onSelect,
}: {
  selectedIndex: number | null;
  onSelect: (index: number) => void;
}) {
  const chordLit = selectedIndex === 4;
  return (
    <svg
      viewBox="0 0 340 130"
      className="h-[130px] w-full text-foreground select-none"
      role="group"
      aria-label="C major arpeggio — C, E, G, C — followed by the full chord"
    >
      {/* Five treble staff lines */}
      {[40, 52, 64, 76, 88].map((y) => (
        <line key={y} x1="12" x2="328" y1={y} y2={y} stroke="currentColor" strokeWidth="1" opacity="0.45" />
      ))}
      <line x1="12" y1="40" x2="12" y2="88" stroke="currentColor" strokeWidth="1.2" opacity="0.6" />
      <line x1="322" y1="40" x2="322" y2="88" stroke="currentColor" strokeWidth="1" opacity="0.6" />
      <line x1="327" y1="40" x2="327" y2="88" stroke="currentColor" strokeWidth="2.2" opacity="0.75" />

      {/* Classical G clef glyph */}
      <text x="18" y="83" fontSize="58" className="font-display fill-foreground opacity-85" aria-hidden>
        𝄞
      </text>

      {/* Ledger line for C4 */}
      <line x1="72" x2="96" y1="100" y2="100" stroke="currentColor" strokeWidth="1.1" opacity="0.7" />
      <line x1="274" x2="298" y1="100" y2="100" stroke="currentColor" strokeWidth="1.1" opacity="0.7" />

      {/* Four arpeggio quarter notes */}
      {HERO_NOTE_POSITIONS.map((n) => {
        const active = selectedIndex === n.index;
        return (
          <g
            key={n.index}
            role="button"
            tabIndex={0}
            aria-label={`Play ${n.label}`}
            aria-pressed={active}
            onClick={() => onSelect(n.index)}
            onPointerEnter={prefetchAudioEngine}
            onFocus={prefetchAudioEngine}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(n.index);
              }
            }}
            className="cursor-pointer outline-none"
          >
            <circle cx={n.x} cy={n.y} r="14" fill="transparent" />
            <ellipse
              cx={n.x}
              cy={n.y}
              rx="6.2"
              ry="4.4"
              transform={`rotate(-20 ${n.x} ${n.y})`}
              className={cn(
                "transition-colors duration-150",
                active ? "fill-primary" : "fill-foreground hover:fill-primary",
              )}
            />
            <line
              x1={n.stemUp ? n.x + 5.4 : n.x - 5.4}
              x2={n.stemUp ? n.x + 5.4 : n.x - 5.4}
              y1={n.y}
              y2={n.stemUp ? n.y - 31 : n.y + 31}
              stroke="currentColor"
              strokeWidth="1.35"
              className={active ? "text-primary" : "text-foreground"}
            />
          </g>
        );
      })}

      {/* Whole-note C major chord */}
      <g
        role="button"
        tabIndex={0}
        aria-label="Play full C major chord"
        aria-pressed={chordLit}
        onClick={() => onSelect(4)}
        onPointerEnter={prefetchAudioEngine}
        onFocus={prefetchAudioEngine}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(4);
          }
        }}
        className="cursor-pointer outline-none"
      >
        <rect x="270" y="46" width="32" height="62" fill="transparent" />
        {[100, 88, 76, 58].map((cy) => (
          <g key={cy}>
            <ellipse
              cx={286}
              cy={cy}
              rx="6.8"
              ry="4.6"
              fill="none"
              strokeWidth="1.9"
              transform={`rotate(-14 286 ${cy})`}
              className={cn(
                "transition-colors duration-150",
                chordLit ? "stroke-primary" : "stroke-foreground hover:stroke-primary",
              )}
            />
          </g>
        ))}
      </g>
    </svg>
  );
}

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const [isWide, setIsWide] = useState(false);
  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const cardY = useTransform(scrollYProgress, [0, 1], reduce || !isWide ? [0, 0] : [0, -70]);
  const piano = usePiano();
  const music = useMusic();
  const [lit, setLit] = useState<number | null>(null);

  const hearIt = () => {
    const steps: PhraseStep[] = [
      ...ARPEGGIO.map((n, i) => ({ notes: [n], at: i * 0.42, duration: 0.9 })),
      { notes: ARPEGGIO, at: ARPEGGIO.length * 0.42 + 0.1, duration: 1.8 },
    ];
    piano.playPhrase(steps, (s) => setLit(s ? steps.indexOf(s) : null));
  };

  const playOne = (index: number) => {
    const notes = index < ARPEGGIO.length ? [ARPEGGIO[index]!] : ARPEGGIO;
    piano.playPhrase([{ notes, at: 0, duration: 1.2 }], (s) => setLit(s ? index : null));
  };

  return (
    <section
      ref={ref}
      id={SECTION_IDS.top}
      className="relative overflow-hidden pt-24 md:pt-32 lg:pt-36"
    >
      <div className="container-editorial grid items-end gap-10 md:gap-12 lg:grid-cols-12 lg:gap-10">
        <div className="relative z-10 pb-4 lg:col-span-6 lg:pb-24">
          <p className="eyebrow flex items-center gap-3 text-muted-foreground">
            <span aria-hidden className="h-px w-10 bg-crimson" />
            Classical music theory, interactive
          </p>

          <WordReveal
            as="h1"
            animateOnMount
            text="Music theory, understood differently."
            emphasis={["understood"]}
            className="type-display-xl mt-7 max-w-[11ch] text-foreground"
          />

          <div>
            <p className="type-lede measure mt-8 text-muted-foreground">
              Explore the language of music through interactive lessons, visual demonstrations and
              listening experiences designed to make every concept come alive.
            </p>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button asChild size="lg">
                <Link to="/register">
                  Start learning <ArrowRight />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="hover:[&_svg]:translate-x-0 hover:[&_svg]:translate-y-0.5"
              >
                <SectionLink hash={SECTION_IDS.experience}>
                  Explore the experience <ArrowDown />
                </SectionLink>
              </Button>
            </div>
            <button
              type="button"
              onClick={toggleBackgroundMusic}
              onPointerEnter={prefetchAudioEngine}
              onFocus={prefetchAudioEngine}
              aria-pressed={music.playing}
              className="group mt-7 inline-flex items-center gap-3 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              <span className="inline-flex size-8 items-center justify-center rounded-full border border-primary/30 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                {music.playing ? <Pause className="size-3.5" /> : <Music2 className="size-3.5" />}
              </span>
              {music.playing ? "Pause Bach" : "Listen to Bach’s Prelude in C while you explore"}
            </button>
          </div>
        </div>

        <div className="relative lg:col-span-6">
          <RevealImage
            priority
            src={heroImage}
            webpSrcSet={`${heroImage640Webp} 640w, ${heroImageWebp} 1200w`}
            sizes="(max-width: 1024px) 100vw, 50vw"
            alt="A grand piano keyboard in warm light with an open score on the music stand"
            width={1200}
            height={1504}
            className="aspect-[4/3] w-full sm:aspect-[16/11] lg:aspect-[4/5]"
            imgClassName="object-[50%_70%]"
          />

          {/* Score card: visible immediately, playable on tap without blocking initial JS */}
          <motion.figure
            {...(mounted && isWide && !reduce ? { style: { y: cardY } } : {})}
            className="relative z-10 mx-4 -mt-16 border border-border bg-paper p-4 shadow-[var(--shadow-lift)] sm:mx-auto sm:max-w-sm lg:absolute lg:bottom-14 lg:-left-24 lg:mx-0 lg:mt-0 lg:w-[22rem]"
          >
            <HeroArpeggioStaff selectedIndex={lit} onSelect={playOne} />
            <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 sm:flex-nowrap sm:gap-4">
              <span className="text-xs leading-snug text-muted-foreground">
                <span className="font-display text-base italic text-foreground">C major</span>,
                broken then together — tap a note
              </span>
              <button
                type="button"
                onClick={hearIt}
                onPointerEnter={prefetchAudioEngine}
                onFocus={prefetchAudioEngine}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border border-primary/30 px-3 py-1.5 text-xs text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
              >
                <Play className="size-3" aria-hidden /> Hear it
              </button>
            </figcaption>
          </motion.figure>
        </div>
      </div>

      {/* Tagline: four verbs on a hairline */}
      <div className="container-editorial mt-16 md:mt-24">
        <ul className="grid grid-cols-2 border-t border-border md:grid-cols-4">
          {TAGLINE.map((word, i) => (
            <li
              key={word}
              className="flex items-baseline gap-3 border-border py-4 sm:py-5 md:border-l md:pl-6 md:first:border-l-0 md:first:pl-0 [&:nth-child(even)]:border-l [&:nth-child(even)]:pl-4 sm:[&:nth-child(even)]:pl-5 md:[&:nth-child(even)]:pl-6 [&:nth-child(n+3)]:border-t md:[&:nth-child(n+3)]:border-t-0"
            >
              <span className="text-xs tabular-nums text-crimson-deep">0{i + 1}</span>
              <span className="font-display text-xl sm:text-2xl md:text-[1.7rem]">
                {word} <span className="italic text-muted-foreground">music.</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
