import { Fragment } from 'react'
import { Check, X } from 'lucide-react'
import { APP_NAME } from '../../../lib/constants'
import { cn } from '../../../lib/utils'
import { COMPARISON_GROUPS, type ComparisonCell } from '../lib/comparison'

/**
 * Coral eyebrow / muted body / charcoal heading — the reference palette.
 * Kept local because this marketing section is the only surface that uses it.
 */
const CORAL = '#EF5A45'
const CHARCOAL = '#111111'
const BODY = '#6B7280'
const LABEL = '#3F3F46'
const ROW_LINE = '#EFEFF2'
const GROUP_LINE = '#E4E4E7'

/** Faint PayPage yellow wash that marks the promoted column without a panel. */
const PAYPAGE_COLUMN = 'bg-[#FFFCEC]'
const PAYPAGE_HEADER = 'bg-[#FFF6CC]'

/** Muted colour shared by every un-promoted piece of text. */
const MUTED = '#71717A'

const COMPETITOR_BRAND: Record<string, { logo: string }> = {
  Calendly: { logo: '/calendly.svg' },
  Gumroad: { logo: '/gumroad.svg' },
}

function PayPageMark() {
  return (
    <span className="flex flex-col items-center gap-1 sm:flex-row sm:justify-center sm:gap-1.5">
      <img
        src="/logo.png"
        alt=""
        width={256}
        height={256}
        loading="lazy"
        decoding="async"
        className="h-5 w-auto object-contain"
      />
      <span className="text-[12px] font-extrabold tracking-tight sm:text-sm" style={{ color: CHARCOAL }}>
        {APP_NAME}
      </span>
    </span>
  )
}

function CompetitorMark({ name }: { name: string }) {
  const brand = COMPETITOR_BRAND[name]
  return (
    <span className="flex flex-col items-center gap-1 sm:flex-row sm:justify-center sm:gap-1.5">
      {brand ? (
        <img
          src={brand.logo}
          alt=""
          width={24}
          height={24}
          loading="lazy"
          decoding="async"
          className="size-5 shrink-0 object-contain"
        />
      ) : null}
      <span className="text-[12px] font-semibold tracking-tight sm:text-sm" style={{ color: MUTED }}>
        {name}
      </span>
    </span>
  )
}

/** Blue tick that marks the promoted PayPage column. */
function BlueCheck() {
  return (
    <span
      aria-hidden="true"
      className="mx-auto inline-flex size-[18px] items-center justify-center rounded-full bg-[#2563EB] text-white sm:size-5"
    >
      <Check className="size-3 sm:size-3.5" strokeWidth={3.5} />
    </span>
  )
}

/** Cement cross that marks the competitor columns. */
function CrossMark() {
  return (
    <span
      aria-hidden="true"
      className="mx-auto inline-flex size-[18px] items-center justify-center rounded-full bg-[#A8A29E] text-white sm:size-5"
    >
      <X className="size-3 sm:size-3.5" strokeWidth={3.5} />
    </span>
  )
}

function Indicator({ cell }: { cell: ComparisonCell }) {
  switch (cell.kind) {
    case 'check':
      return (
        <>
          <span className="sr-only">Available</span>
          <BlueCheck />
        </>
      )
    case 'cross':
      return (
        <>
          <span className="sr-only">Not available</span>
          <CrossMark />
        </>
      )
    case 'dash':
      return (
        <>
          <span className="sr-only">Not applicable</span>
          <span aria-hidden="true" className="text-[14px] font-semibold text-[#C4C4CC]">
            —
          </span>
        </>
      )
  }
}

/**
 * Comparison section rendered directly below `LandingShowcase`.
 *
 * A semantic, fixed-layout table: a left-aligned feature column plus three
 * centred product columns (PayPage, Calendly, Gumroad) that all stay visible on
 * phones — no horizontal scrolling. The PayPage column carries the brand yellow
 * as a faint wash plus heavier type to mark it as the promoted product.
 */
export function PayPageComparison() {
  return (
    <section
      className="border-t border-[#E7E7E9] bg-white px-[clamp(16px,5vw,40px)] py-[clamp(48px,9vh,96px)]"
      data-purpose="paypage-comparison"
    >
      <div className="mx-auto w-full max-w-3xl">
        <p
          className="text-[12px] font-bold uppercase tracking-[0.18em] sm:text-[13px]"
          style={{ color: CORAL }}
        >
          Side by side
        </p>
        <h2
          className="mt-3 text-[clamp(26px,7vw,32px)] font-extrabold leading-[1.1] tracking-[-0.03em]"
          style={{ color: CHARCOAL }}
        >
          Where PayPage pulls ahead
        </h2>
        <p
          className="mt-3 max-w-[52ch] text-[clamp(14px,3.8vw,15.5px)] leading-[1.65]"
          style={{ color: BODY }}
        >
          We lined up our fees and creator tools beside Calendly&apos;s and Gumroad&apos;s — so you can
          see at a glance what you actually pay and what each product gives back.
        </p>

        <table className="mt-[clamp(28px,6vh,44px)] w-full table-fixed border-separate border-spacing-0 text-center">
          <caption className="sr-only">{APP_NAME} compared with Calendly and Gumroad</caption>
          <colgroup>
            <col className="w-[40%] sm:w-[38%]" />
            <col className="w-[20%]" />
            <col className="w-[20%]" />
            <col className="w-[20%]" />
          </colgroup>

          <thead>
            <tr>
              <th scope="col" className="pb-3 align-bottom">
                <span className="sr-only">Feature</span>
              </th>
              <th
                scope="col"
                className={cn('rounded-t-[14px] px-1 pb-3 pt-3 align-bottom', PAYPAGE_HEADER)}
              >
                <PayPageMark />
              </th>
              <th scope="col" className="px-1 pb-3 align-bottom">
                <CompetitorMark name="Calendly" />
              </th>
              <th scope="col" className="px-1 pb-3 align-bottom">
                <CompetitorMark name="Gumroad" />
              </th>
            </tr>
          </thead>

          <tbody>
            {COMPARISON_GROUPS.map((group) => (
              <Fragment key={group.heading}>
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={4}
                    className="pb-2 text-left text-[11px] font-bold uppercase tracking-[0.12em] sm:text-[12px]"
                    style={{
                      color: MUTED,
                      borderBottom: `1px solid ${GROUP_LINE}`,
                      paddingTop: 'clamp(18px,3.6vh,30px)',
                    }}
                  >
                    {group.heading}
                  </th>
                </tr>

                {group.rows.map((row) => (
                  <tr key={row.feature} className="group/row">
                    <th
                      scope="row"
                      className="py-[clamp(13px,2.8vh,18px)] pr-3 text-left text-[12.5px] font-semibold leading-snug transition-colors duration-150 group-hover/row:bg-[#F8F8FA] sm:text-[13.5px]"
                      style={{ color: LABEL, borderBottom: `1px solid ${ROW_LINE}` }}
                    >
                      {row.feature}
                    </th>
                    {row.cells.map((cell, index) => {
                      const isPayPage = index === 0
                      return (
                        <td
                          key={`${row.feature}-${index}`}
                          className={cn(
                            'px-1 py-[clamp(13px,2.8vh,18px)] text-center align-middle transition-colors duration-150',
                            isPayPage && PAYPAGE_COLUMN,
                            !isPayPage && 'group-hover/row:bg-[#F8F8FA]',
                          )}
                          style={{ borderBottom: `1px solid ${ROW_LINE}` }}
                        >
                          {cell.kind === 'text' ? (
                            <span className="flex flex-col items-center justify-center gap-1.5">
                              {isPayPage ? <BlueCheck /> : <CrossMark />}
                              <span
                                className="block break-words text-[12.5px] leading-[1.35] sm:text-[13.5px]"
                                style={{
                                  color: isPayPage ? '#111827' : MUTED,
                                  fontWeight: isPayPage ? 700 : 500,
                                }}
                              >
                                {cell.text}
                              </span>
                            </span>
                          ) : (
                            <Indicator cell={cell} />
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>

        <p className="mt-5 text-[12px] leading-relaxed" style={{ color: MUTED }}>
          {APP_NAME}&apos;s platform fee is 8% of each completed sale; Razorpay payment processing
          (0–2%, by method) is charged separately. Competitor fees come from Calendly and Gumroad
          public pricing as of October 2026 and can change. Withdrawals are processed within 12
          hours. A blue check means it&apos;s offered; a cement cross means it isn&apos;t.
        </p>
      </div>
    </section>
  )
}
