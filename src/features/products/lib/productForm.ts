import { PRODUCT_LIMITS } from '../../../lib/constants'
import type { PricingConfig, PricingErrors, PricingType } from '../../../lib/pricing'
import {
  parseMoney,
  pricingConfigFromStrings,
  toMoneyInput,
  toPricingConfig,
  validatePricingConfig,
} from '../../../lib/pricing'
import type { ProductStatus } from '../../../lib/types'
import type { StatusTone } from '../../../components/ui/StatusPill'

export interface ProductFormValues {
  title: string
  description: string
  /** The pricing mode and its amounts, all as editable text. */
  pricing_type: string
  fixed_price: string
  minimum_price: string
  suggested_price: string
  /** Optional presented-as original price. Fixed-price products only. */
  compare_at_price: string
  thumbnail_url: string | null
  thumbnailFile: File | null
  file_path: string | null
  file: File | null
}

export type ProductFormErrors = Partial<
  Record<'title' | 'description' | 'file' | 'thumbnail', string>
> &
  PricingErrors

export const EMPTY_PRODUCT_FORM: ProductFormValues = {
  title: '',
  description: '',
  pricing_type: 'fixed',
  fixed_price: '',
  minimum_price: '',
  suggested_price: '',
  compare_at_price: '',
  thumbnail_url: null,
  thumbnailFile: null,
  file_path: null,
  file: null,
}

export const PRODUCT_STATUS_META: Record<ProductStatus, { label: string; tone: StatusTone }> = {
  draft: { label: 'Draft', tone: 'slate' },
  published: { label: 'Published', tone: 'green' },
  archived: { label: 'Archived', tone: 'amber' },
}

/**
 * The pricing config these form strings describe.
 *
 * Shared with the session form through `src/lib/pricing.ts`, so a product and a
 * session can never disagree about what a valid price is.
 */
export function toFormPricingConfig(values: {
  pricing_type: string
  fixed_price: string
  minimum_price: string
  suggested_price: string
  compare_at_price?: string
}): PricingConfig {
  return pricingConfigFromStrings(values)
}

/**
 * Validates the pricing block, including the "field is required" cases the
 * shared rule does not cover (it only reports range/relationship problems).
 * `PricingFields` re-renders the same messages, so the text lives in one place.
 */
export function validatePricingFields(values: {
  pricing_type: string
  fixed_price: string
  minimum_price: string
  suggested_price: string
  compare_at_price?: string
}): PricingErrors {
  const config = toFormPricingConfig(values)

  // Malformed text is rejected before the range rules run: the config mapper
  // coerces unparseable input to 0, which would otherwise slip through when
  // the minimum is also 0.
  const malformed: PricingErrors = {}
  const checkText = (field: 'fixed_price' | 'minimum_price' | 'suggested_price' | 'compare_at_price', raw: string | undefined) => {
    if (raw?.trim() && parseMoney(raw) === null) malformed[field] = 'Enter a valid amount (up to 2 decimals).'
  }
  if (config.type === 'fixed') {
    checkText('fixed_price', values.fixed_price)
    checkText('compare_at_price', values.compare_at_price)
  } else {
    checkText('minimum_price', values.minimum_price)
    checkText('suggested_price', values.suggested_price)
  }

  if (Object.keys(malformed).length > 0) return malformed

  const errors: PricingErrors = validatePricingConfig(config, { maxAmount: PRODUCT_LIMITS.maxPrice })

  if (config.type === 'fixed' && !values.fixed_price.trim()) {
    errors.fixed_price = 'Enter a price.'
  }
  if (config.type === 'customer_decides' && !values.minimum_price.trim()) {
    errors.minimum_price = 'Enter a minimum price.'
  }

  return errors
}

export function validateProductForm(
  values: ProductFormValues,
  options: { requireFile?: boolean } = {},
): ProductFormErrors {
  const errors: ProductFormErrors = {}

  const title = values.title.trim()
  if (!title) errors.title = 'Enter a title.'
  else if (title.length < PRODUCT_LIMITS.titleMin)
    errors.title = `Title needs at least ${PRODUCT_LIMITS.titleMin} characters.`
  else if (title.length > PRODUCT_LIMITS.title)
    errors.title = `Keep title under ${PRODUCT_LIMITS.title} characters.`

  if (values.description.length > PRODUCT_LIMITS.description)
    errors.description = `Keep description under ${PRODUCT_LIMITS.description} characters.`

  Object.assign(errors, validatePricingFields(values))

  if (options.requireFile && !values.file_path && !values.file)
    errors.file = 'Upload the file before publishing.'

  return errors
}

export interface ProductPayload {
  title: string
  description: string
  price: number
  pricing_type: PricingType
  minimum_price: number | null
  suggested_price: number | null
  compare_at_price: number | null
  thumbnail_url: string | null
  file_path: string | null
}

export function toProductPayload(
  values: ProductFormValues,
  resolved: { thumbnail_url: string | null; file_path: string | null },
): ProductPayload {
  const config = toFormPricingConfig(values)
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    // `price` stays the canonical fixed amount; the database CHECK forces 0 for
    // customer_decides, and `toPricingConfig` normalises it away on the way in.
    price: config.fixedPrice,
    pricing_type: config.type,
    minimum_price: config.type === 'customer_decides' ? config.minimumPrice : null,
    suggested_price: config.type === 'customer_decides' ? config.suggestedPrice : null,
    // Display-only, fixed-price only. Cleared the moment the mode switches.
    compare_at_price: config.type === 'fixed' ? config.compareAtPrice : null,
    thumbnail_url: resolved.thumbnail_url,
    file_path: resolved.file_path,
  }
}

export function productToFormValues(product: {
  title: string
  description: string | null
  price: number
  pricing_type?: PricingType | string | null
  minimum_price?: number | null
  suggested_price?: number | null
  compare_at_price?: number | null
  thumbnail_url: string | null
  file_path: string | null
}): ProductFormValues {
  const config = toPricingConfig(product)
  return {
    title: product.title,
    description: product.description ?? '',
    pricing_type: config.type,
    fixed_price: config.type === 'fixed' ? toMoneyInput(config.fixedPrice) : '',
    minimum_price: config.type === 'customer_decides' ? toMoneyInput(config.minimumPrice) : '',
    suggested_price:
      config.type === 'customer_decides' && config.suggestedPrice !== null
        ? toMoneyInput(config.suggestedPrice)
        : '',
    compare_at_price:
      config.type === 'fixed' && config.compareAtPrice !== null
        ? toMoneyInput(config.compareAtPrice)
        : '',
    thumbnail_url: product.thumbnail_url,
    thumbnailFile: null,
    file_path: product.file_path,
    file: null,
  }
}
