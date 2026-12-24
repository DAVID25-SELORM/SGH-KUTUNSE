"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

const SECONDS_PER_SLIDE = 6;
// Horizontal finger travel, in pixels, that counts as a swipe rather than a tap or a scroll.
const SWIPE_DISTANCE = 40;

// Phones and tablets get a 4:3 crop shown above the headline; desktops show the photo beside it.
const slides = [
  { wide: "/images/hero/building-front.webp", tall: "/images/hero/building-front-mobile.webp", alt: "Satellite General Hospital building, main entrance and forecourt" },
  { wide: "/images/hero/building-entrance.webp", tall: "/images/hero/building-entrance-mobile.webp", alt: "Satellite General Hospital emergency triage and main entrance" },
  { wide: "/images/hospital/reception.jpg", tall: "/images/hospital/reception.jpg", alt: "Satellite General Hospital reception desk" },
];

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeToMotion(onChange: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function HeroSlideshow() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = useSyncExternalStore(subscribeToMotion, () => window.matchMedia(motionQuery).matches, () => false);
  const playing = !paused && !reducedMotion;
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const step = (by: number) => setActive((current) => (current + by + slides.length) % slides.length);

  function endSwipe(x: number, y: number) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const dx = x - start.x;
    if (Math.abs(dx) >= SWIPE_DISTANCE && Math.abs(dx) > Math.abs(y - start.y)) step(dx < 0 ? 1 : -1);
  }

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setActive((current) => (current + 1) % slides.length), SECONDS_PER_SLIDE * 1000);
    return () => window.clearTimeout(timer);
  }, [active, playing]);

  return (
    <div className="relative aspect-[3/2] w-full shrink-0 touch-pan-y touch-pinch-zoom lg:absolute lg:inset-y-0 lg:right-0 lg:aspect-auto lg:w-[62%]"
      onTouchStart={(event) => { touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }}
      onTouchEnd={(event) => endSwipe(event.changedTouches[0].clientX, event.changedTouches[0].clientY)}
      onTouchCancel={() => { touchStart.current = null; }}
    >
      {slides.map((slide, index) => (
        <picture key={slide.wide}>
          <source media="(max-width: 1023px)" srcSet={slide.tall} />
          <img
            src={slide.wide}
            alt={slide.alt}
            aria-hidden={index !== active}
            fetchPriority={index === 0 ? "high" : "low"}
            className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-1000 motion-reduce:transition-none ${index === active ? "opacity-100" : "opacity-0"}`}
          />
        </picture>
      ))}
      {/* Blends the photo into the purple panel: below it on phones, beside it on desktop. */}
      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-purple-dark to-transparent lg:inset-y-0 lg:right-auto lg:h-auto lg:w-2/5 lg:bg-gradient-to-r" />
      <div className="absolute bottom-3 right-3 z-20 lg:bottom-16 flex items-center gap-1 rounded-full bg-black/45 px-1 backdrop-blur-md">
        <button type="button" onClick={() => step(-1)} aria-label="Previous photo" className="grid h-11 w-10 place-items-center text-white">
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        {slides.map((slide, index) => (
          <button key={slide.wide} type="button" onClick={() => setActive(index)} aria-label={`Show photo ${index + 1}`} aria-current={index === active} className="grid h-11 w-8 place-items-center">
            <span className={`h-2.5 w-2.5 rounded-full ${index === active ? "bg-white" : "bg-white/45"}`} />
          </button>
        ))}
        <button type="button" onClick={() => step(1)} aria-label="Next photo" className="grid h-11 w-10 place-items-center text-white">
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
        {reducedMotion ? null : (
          <button type="button" onClick={() => setPaused((value) => !value)} aria-label={paused ? "Play slideshow" : "Pause slideshow"} className="grid h-11 w-9 place-items-center text-white">
            {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
          </button>
        )}
      </div>
    </div>
  );
}
