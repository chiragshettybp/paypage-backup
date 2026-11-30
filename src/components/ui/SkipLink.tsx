/**
 * Keyboard escape hatch (Workstream H). Rendered once above the router so every
 * layout benefits without each one re-implementing it. Hidden until focused,
 * then pinned over the top-left corner; the target is the layout's
 * `<main id="main-content" tabIndex={-1}>`, which receives focus so the next Tab
 * moves into page content rather than the nav.
 */
export function SkipLink() {
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-focus"
    >
      Skip to content
    </a>
  )
}
