import type { StorefrontTheme } from '../../../lib/types'

interface StorefrontFooterProps {
  theme: StorefrontTheme
}

export function StorefrontFooter({ theme }: StorefrontFooterProps) {
  return (
    <footer className="flex items-center justify-center pt-4 text-center">
      <div className="flex flex-col items-center space-y-1.5">
        <span className="flex items-center space-x-1 text-[10px] font-medium" style={{ color: theme.secondaryText }}>
          <svg className="h-3 w-3" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z"
              clipRule="evenodd"
            />
          </svg>
          <span>Verified &amp; Secure Payments</span>
        </span>
        <span className="flex items-center gap-1 text-[11px] font-medium" style={{ color: theme.secondaryText }}>
          Powered by{' '}
          <strong className="font-bold" style={{ color: theme.primaryText }}>
            PayPage
          </strong>
        </span>
      </div>
    </footer>
  )
}