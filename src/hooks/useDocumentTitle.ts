import { useSeo } from '../lib/seo'

/**
 * Page-title setter. Delegates to the SEO layer so every page that only cares
 * about `document.title` still gets correct Open Graph tags and a canonical
 * URL for free; pages that have a real description/path/image call `useSeo`
 * directly.
 */
export function useDocumentTitle(title: string | null | undefined) {
  useSeo(title ? { title } : {})
}
