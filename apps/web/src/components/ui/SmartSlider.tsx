import { useRef } from "react";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import "./SmartSlider.css";

interface SmartSliderProps {
  title?: string;
  children: ReactNode;
}

export default function SmartSlider({
  title,
  children,
}: SmartSliderProps) {
  const track = useRef<HTMLDivElement>(null);

  function slide(direction: number) {
    const element = track.current;

    if (!element) return;

    element.scrollBy({
      left: direction * element.clientWidth * 0.8,
      behavior: window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches ? "auto" : "smooth",
    });
  }

  return (
    <section
      className="sd-smart-slider"
      aria-label={title || "Summary cards"}
    >
      <div className="sd-slider-header">
        <h3>{title || "Overview"}</h3>

        <div className="sd-slider-controls">
          <button
            type="button"
            aria-label="Previous cards"
            onClick={() => slide(-1)}
          >
            <ChevronLeft size={20} />
          </button>

          <button
            type="button"
            aria-label="Next cards"
            onClick={() => slide(1)}
          >
            <ChevronRight size={20} />
          </button>
        </div>
      </div>

      <div
        className="sd-slider-track"
        ref={track}
        tabIndex={0}
        aria-label="Scrollable summary cards"
      >
        {children}
      </div>
    </section>
  );
}