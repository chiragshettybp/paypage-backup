export function StorefrontFooter() {
  return (
    <footer className="border-t pt-6" style={{ borderColor: 'var(--storefront-card-border)' }}>
      <div className="flex flex-col items-center gap-2 text-center">
        <span
          className="flex items-center gap-1.5 text-xs font-bold"
          style={{ color: 'var(--storefront-primary-text)' }}
        >
          <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z"
              clipRule="evenodd"
            />
          </svg>
          Verified &amp; Secure Payments
        </span>
        <span
          className="flex items-center gap-1 text-xs font-medium leading-4"
          style={{ color: 'var(--storefront-secondary-text)' }}
        >
          Powered by{' '}
          <strong className="font-bold" style={{ color: 'var(--storefront-primary-text)' }}>
            PayPage
          </strong>
        </span>
      </div>
    </footer>
  )
}