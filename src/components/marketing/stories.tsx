/* eslint-disable @next/next/no-img-element */
"use client";

import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";

import { circularOffset, dragSteps, loopCopies, wrapIndex } from "@/core/platform-site/carousel";
import { STORIES_SECTION, STORY_VIDEOS, type StoryVideo } from "@/data/marketing-stories";

import { H2, SECTION } from "./ui";

const ROUND = "grid size-12 place-items-center rounded-full border border-zinc-200 bg-white text-zinc-950 shadow-sm hover:border-zinc-950";
const GLASS = "grid place-items-center rounded-full bg-black/45 text-white backdrop-blur-md hover:bg-black/60";
/** Movimento mínimo para considerar arrasto (antes disso é toque/clique). */
const DRAG_START = 6;
/** Espaço entre os cartões, igual ao `1.5rem` do transform. */
const GAP = 24;

/** Vídeo do cartão central: toca sem som quando a seção está na tela; o visitante liga o som ou pausa. */
function Player({ story, active, visible }: { story: StoryVideo; active: boolean; visible: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!active) {
      setMuted(true);
      setPaused(false);
    }
    const video = ref.current;
    if (!video) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still && active) setPaused(true);
    if (active && visible && !paused && !still) void video.play().catch(() => setPaused(true));
    else if (!active || !visible || paused) video.pause();
  }, [active, visible, paused]);

  function togglePlay() {
    const video = ref.current;
    if (!video) return;
    if (video.paused) {
      setPaused(false);
      void video.play().catch(() => setPaused(true));
    } else {
      setPaused(true);
      video.pause();
    }
  }

  return (
    <>
      <video ref={ref} src={story.videoUrl ?? undefined} poster={story.posterUrl ?? undefined} muted={muted} loop playsInline preload="none" className="absolute inset-0 size-full object-cover" aria-label={`Vídeo: ${story.title}`} />
      {active ? (
        <>
          <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Ligar o som" : "Desligar o som"} className={`${GLASS} absolute left-1/2 top-1/2 size-16 -translate-x-1/2 -translate-y-1/2`}>
            {muted ? <VolumeX aria-hidden className="size-6" /> : <Volume2 aria-hidden className="size-6" />}
          </button>
          <button type="button" onClick={togglePlay} aria-label={paused ? "Tocar vídeo" : "Pausar vídeo"} className={`${GLASS} absolute right-3 top-3 size-11`}>
            {paused ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
          </button>
        </>
      ) : null}
    </>
  );
}

/** Cartão sem vídeo: carvão editorial com o botão de play estilizado. */
function Placeholder() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center rounded-3xl border border-white/10 bg-bk-dark text-center text-white">
      <div aria-hidden className="brasko-grid pointer-events-none absolute inset-0 opacity-70" />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_40%_at_50%_0%,rgba(234,88,12,0.3),transparent_70%)]" />
      <span aria-hidden className="relative grid size-16 place-items-center rounded-full bg-bk-accent shadow-lg shadow-orange-950/60 ring-8 ring-white/5">
        <Play className="ml-0.5 size-6 fill-current" />
      </span>
      <p className="relative mt-6 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">{STORIES_SECTION.placeholder}</p>
    </div>
  );
}

/** Carrossel de vídeos verticais, com o cartão central em destaque. */
export function Stories({ items = STORY_VIDEOS }: { items?: StoryVideo[] }) {
  const videos = items.filter((s) => s.videoUrl);
  const stories = videos.length ? videos : items;
  const total = stories.length;
  const slides = Array.from({ length: loopCopies(total) }, () => stories).flat();
  const count = slides.length;
  /* A posição anterior diz qual cartão está dando a volta e não deve deslizar. */
  const [position, setPosition] = useState({ active: 0, previous: 0 });
  const [drag, setDrag] = useState(0);
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const { active, previous } = position;

  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.5 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  if (!total) return null;
  const move = (step: number) => setPosition((p) => ({ active: wrapIndex(p.active, step, count), previous: p.active }));

  /* Arrasto com o dedo ou o mouse: os cartões acompanham e, ao soltar, deslizam até o lugar. */
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || count < 2) return;
    gesture.current = { x: event.clientX, moved: false };
    dragged.current = false;
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current) return;
    const delta = event.clientX - current.x;
    if (!current.moved && Math.abs(delta) < DRAG_START) return;
    if (!current.moved) {
      current.moved = true;
      dragged.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setPosition((p) => ({ active: p.active, previous: p.active }));
    }
    setDrag(delta);
  };
  const endDrag = (event: PointerEvent, cancelled = false) => {
    const current = gesture.current;
    gesture.current = null;
    if (!current?.moved) return;
    setDrag(0);
    const card = ref.current?.querySelector<HTMLElement>("[data-slide]");
    const steps = cancelled || !card ? 0 : dragSteps(event.clientX - current.x, card.offsetWidth + GAP);
    if (steps) move(steps);
  };
  const [first, ...rest] = STORIES_SECTION.title.split("*");

  return (
    <section id="historias" className={`overflow-hidden border-t border-zinc-200/80 bg-bk-alt ${SECTION}`}>
      <div className="mx-auto w-full max-w-4xl px-6 text-center">
        <p className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-600">
          <i aria-hidden className="size-1.5 rounded-full bg-bk-accent" />
          {STORIES_SECTION.eyebrow}
        </p>
        <h2 className={`${H2} mt-6 text-balance text-zinc-950 lg:text-6xl`}>
          {first}
          <span className="brasko-hl block">{rest.join("")}</span>
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-balance leading-relaxed text-zinc-600">{videos.length ? STORIES_SECTION.text : STORIES_SECTION.emptyText}</p>
      </div>

      <div
        ref={ref}
        role="group"
        aria-roledescription="carrossel"
        aria-label="Vídeos"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endDrag(e)}
        onPointerCancel={(e) => endDrag(e, true)}
        onClickCapture={(e) => {
          if (!dragged.current) return;
          dragged.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
        onDragStart={(e) => e.preventDefault()}
        style={{ "--drag": `${drag}px` } as CSSProperties}
        className={`relative mt-14 h-[calc(var(--w)*16/9+1rem)] touch-pan-y select-none [--w:min(17.5rem,66vw)] ${count > 1 ? "cursor-grab active:cursor-grabbing" : ""}`}
      >
        {slides.map((story, i) => {
          const offset = circularOffset(i, active, count);
          const current = offset === 0;
          /* O cartão que dá a volta troca de lado sem atravessar a tela. O deslize responde a um toque do visitante, então
             continua com "reduzir movimento" ligado; o vídeo é que deixa de tocar sozinho. */
          const wrapped = Math.abs(offset - circularOffset(i, previous, count)) > count / 2;
          const still = wrapped || drag !== 0;
          return (
            <div
              key={i}
              data-slide
              aria-hidden={current ? undefined : true}
              style={{ "--o": offset, zIndex: count - Math.abs(offset) } as CSSProperties}
              className={`absolute left-1/2 top-2 aspect-[9/16] w-[var(--w)] overflow-hidden rounded-3xl bg-bk-dark shadow-xl shadow-zinc-900/10 will-change-transform [transform:translateX(calc(-50%+var(--o)*(var(--w)+1.5rem)+var(--drag)))_scale(var(--s))] ${still ? "" : "transition-[transform,filter] duration-700 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]"} ${current ? "[--s:1]" : "brightness-[0.8] [--s:0.9]"}`}
            >
              {story.videoUrl ? <Player story={story} active={current} visible={visible} /> : <Placeholder />}
              <p className="pointer-events-none absolute left-3 top-3 rounded-full border border-white/10 bg-black/50 px-3 py-1.5 text-xs font-extrabold text-white backdrop-blur-md">{story.segment}</p>
              <div className="pointer-events-none absolute inset-x-0 bottom-0 rounded-b-3xl bg-gradient-to-t from-black/85 to-transparent p-4 pt-16 text-white">
                {story.metricHighlight ? <p className="text-lg font-extrabold leading-tight text-orange-400">{story.metricHighlight}</p> : null}
                <p className="mt-1 text-sm font-semibold leading-snug">{story.title}</p>
              </div>
              {current ? null : <button type="button" tabIndex={-1} aria-label={`Ver ${story.title}`} onClick={() => move(offset)} className="absolute inset-0" />}
            </div>
          );
        })}
      </div>

      {count > 1 ? (
        <div className="mt-8 flex items-center justify-center gap-4">
          <button type="button" onClick={() => move(-1)} aria-label="Vídeo anterior" className={ROUND}>
            <ChevronLeft aria-hidden className="size-5" />
          </button>
          <p aria-live="polite" className="min-w-16 text-center font-mono text-xs font-bold text-zinc-500">
            {(active % total) + 1} / {total}
          </p>
          <button type="button" onClick={() => move(1)} aria-label="Próximo vídeo" className={ROUND}>
            <ChevronRight aria-hidden className="size-5" />
          </button>
        </div>
      ) : null}
    </section>
  );
}
