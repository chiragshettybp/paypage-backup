// Ruixen Gradient Footer
"use client";

import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";

type Stop = { offset: number; color: string };

const VBW = 1271;
const VBH = 599;

// Yellow-themed gradient stops for PayPage - warm yellows/oranges/ambers
const RUIXEN_STOPS: Stop[] = [
  { offset: 0, color: "#4A4400" },
  { offset: 0.15, color: "#6B6300" },
  { offset: 0.3, color: "#8F8500" },
  { offset: 0.5, color: "#F5DE00" },
  { offset: 0.7, color: "#FEF004" },
  { offset: 0.85, color: "#FFF52A" },
  { offset: 1, color: "#FFFF6300" },
];

function bellHeights(n: number, peak: number, valley: number): number[] {
  const out: number[] = [];
  const mid = (n - 1) / 2;
  for (let i = 0; i < n; i++) {
    const t = mid === 0 ? 0 : Math.abs(i - mid) / mid;
    const eased = 1 - Math.pow(t, 1.24);
    out.push(peak * VBH * (valley + (1 - valley) * eased));
  }
  return out;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export interface RuixenGradientFooterProps {
  children?: ReactNode;
  gradientHeight?: string;
  minReveal?: number;
  bars?: number;
  blur?: number;
  peak?: number;
  valley?: number;
  stops?: Stop[];
  className?: string;
  style?: CSSProperties;
}

export function RuixenGradientFooter({
  children,
  gradientHeight = "45vh",
  minReveal = 0.01,
  bars = 6,
  blur = 10,
  peak = 0.95,
  valley = 0.6,
  stops = RUIXEN_STOPS,
  className,
  style,
}: RuixenGradientFooterProps) {
const uid = useId().replace(/:/g, "");
  const footerRef = useRef<HTMLElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const footer = footerRef.current;
    const band = bandRef.current;
    if (!footer || !band) return;
    const doc = footer.ownerDocument;
    const win = doc?.defaultView;
    if (!win || typeof win.addEventListener !== 'function') return;
    const measure = () => {
      const scrollY = win.scrollY || 0;
      const windowHeight = win.innerHeight || 0;
      const rect = footer.getBoundingClientRect();
      const footerTop = rect.top + scrollY;
      const footerBottom = rect.bottom + scrollY;
      const maxScroll = Math.max(0, doc.documentElement.scrollHeight - windowHeight);
      const start = footerTop - windowHeight;
      const end = Math.max(start + 1, Math.min(footerBottom - windowHeight, maxScroll));
      const t = clamp01((scrollY - start) / (end - start));
      const progress = minReveal + (1 - minReveal) * t;
      band.style.transform = `scaleY(${progress})`;
      band.style.visibility = progress <= 0.001 ? "hidden" : "visible";
    };
    measure();
    win.addEventListener("scroll", measure, { passive: true });
    win.addEventListener("resize", measure, { passive: true });
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(footer);
    }
    return () => {
      win.removeEventListener("scroll", measure);
      win.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [minReveal]);

  const colW = VBW / bars;

  return (
<footer
      ref={footerRef}
      className={className}
      style={{ paddingBottom: gradientHeight, ...style }}
    >
      {children}

      <div
        ref={bandRef}
        aria-hidden
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          height: gradientHeight,
          pointerEvents: "none",
transformOrigin: "bottom",
          transform: `scaleY(${minReveal})`,
          visibility: minReveal <= 0.001 ? "hidden" : "visible",
          willChange: "transform",
        }}
      >
        <svg
          style={{ height: "100%", width: "100%", display: "block" }}
          viewBox={`0 0 ${VBW} ${VBH}`}
          preserveAspectRatio="none"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id={`grad-${uid}`} x1="0" y1="1" x2="0" y2="0">
              {stops.map((s, i) => (
                <stop key={i} offset={s.offset} stopColor={s.color} />
              ))}
            </linearGradient>
            <filter
              id={`blur-${uid}`}
              x="-50%"
              y="-50%"
              width="200%"
              height="200%"
            >
              <feGaussianBlur stdDeviation={blur} />
            </filter>
          </defs>
          {bellHeights(bars, peak, valley).map((barH, i) => (
            <g key={i} filter={`url(#blur-${uid})`}>
              <rect
                x={i * colW}
                y={VBH - barH}
                width={colW * 1.23}
                height={barH}
                fill={`url(#grad-${uid})`}
              />
            </g>
          ))}
        </svg>
      </div>
    </footer>
  );
}
