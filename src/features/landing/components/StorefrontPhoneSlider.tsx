import { useEffect, useState } from "react";

const SLIDES = [
  "/slide1.png",
  "/slide2.png",
  "/slide3.png",
  "/slide4.png",
  "/slide5.png",
  "/slide6.png",
];

export function StorefrontPhoneSlider() {
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % SLIDES.length);
    }, 2500);

    return () => clearInterval(timer);
  }, []);

  return (
    <section id="example" className="scroll-mt-20 py-16 sm:py-20">
      <div className="mx-auto max-w-2xl px-4 text-center">
        <p className="inline-flex items-center rounded-full border border-border bg-surface-secondary px-3 py-1 text-xs font-medium leading-4 text-muted">
          Example
        </p>
        <h2 className="mt-4 text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">
          See what your PayPage could look like
        </h2>
        <p className="mt-2 text-sm leading-5 text-muted sm:text-base sm:leading-6">
          A preview of a creator storefront — mobile-first, themeable, and ready to sell. Illustrative example, not a real account.
        </p>
      </div>

      <div className="mt-10 flex w-full items-center justify-center px-2 sm:px-4">
        <div className="relative flex items-center justify-center">
          <div
            className="relative overflow-hidden bg-black p-[4px] sm:p-[5px] lg:p-[6px] flex items-center justify-center"
            style={{
              borderRadius: "44px",
              boxShadow:
                "0 0 0 1px #383b40, 0 0 0 3.5px #1c1d21, 0 0 0 5px #2d3035, 0 30px 70px -15px rgba(0, 0, 0, 0.45), 0 15px 35px -10px rgba(0, 0, 0, 0.25)",
              width: "clamp(280px, 75vw, 340px)",
              height: "calc(clamp(280px, 75vw, 340px) * 19 / 9)",
            }}
          >
            <div
              className="relative overflow-hidden bg-black w-full h-full"
              style={{ borderRadius: "40px" }}
            >
              <div
                className="flex transition-transform duration-[var(--motion-slow)] ease-[var(--motion-ease-out)] will-change-transform h-full"
                style={{
                  transform: `translateX(-${currentIndex * 100}%)`,
                }}
              >
                {SLIDES.map((src, index) => (
                  <div key={index} className="min-w-full h-full flex-shrink-0 relative">
                    <img
                      src={src}
                      alt={`PayPage storefront preview ${index + 1}`}
                      className="h-full w-full object-cover"
                      loading={index === 0 ? "eager" : "lazy"}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
