const SOCIAL_AVATARS = ['/r1.jpg', '/r2.jpg', '/r3.jpg', '/r4.jpg']

const STAR_PATH = 'm12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z'

export function LandingSocialProof() {
  return (
    <section className="pt-[var(--landing-reviews-pt)] pb-[5px]" data-purpose="social-proof">
      <div className="flex items-center justify-center divide-x divide-[#E2E3E5]">
        <div className="flex -space-x-3 pr-3">
          {SOCIAL_AVATARS.map((src, i) => (
            <img
              key={src}
              src={src}
              alt=""
              width={36}
              height={36}
              loading="lazy"
              className="size-9 rounded-full border-2 border-white object-cover transition hover:-translate-y-1"
              style={{ zIndex: i + 1 }}
            />
          ))}
        </div>

        <div className="min-w-0 pl-3">
          <div className="flex items-center">
            {Array.from({ length: 5 }).map((_, i) => (
              <svg
                key={i}
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="#F5D900"
                stroke="#F5D900"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d={STAR_PATH} />
              </svg>
            ))}
            <p className="ml-2 text-[13px] font-medium leading-none text-[#111111]">5.0</p>
          </div>
          <p className="mt-1 text-[13px] leading-tight text-[#777777]">
            Trusted by <span className="font-medium text-[#111111]">100,000+</span> creators
          </p>
        </div>
      </div>
    </section>
  )
}
