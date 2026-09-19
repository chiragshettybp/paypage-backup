import { PRODUCT_LIMITS } from '../../../lib/constants'
import type { ProductStatus } from '../../../lib/types'
import type { StatusTone } from '../../../components/ui/StatusPill'

export interface ProductFormValues {
  title: string
  description: string
  price: string
  thumbnail_url: string | null
  thumbnailFile: File | null
  file_path: string | null
  file: File | null
}

export type ProductFormErrors = Partial<
  Record<'title' | 'description' | 'price' | 'file' | 'thumbnail', string>
>

export const EMPTY_PRODUCT_FORM: ProductFormValues = {
  title: '',
  description: '',
  price: '',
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

export function parsePrice(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null
  const value = Number(trimmed)
  if (!Number.isFinite(value)) return null
  return value
}

export function validateProductForm(
  values: ProductFormValues,
  options: { requireFile?: boolean } = {},
): ProductFormErrors {
  const errors: ProductFormErrors = {}

  const title = values.title.trim()
  if (!title) errors.title = 'A title is required.'
  else if (title.length < PRODUCT_LIMITS.titleMin)
    errors.title = `Use at least ${PRODUCT_LIMITS.titleMin} characters.`
  else if (title.length > PRODUCT_LIMITS.title)
    errors.title = `Keep the title under ${PRODUCT_LIMITS.title} characters.`

  if (values.description.length > PRODUCT_LIMITS.description)
    errors.description = `Keep the description under ${PRODUCT_LIMITS.description} characters.`

  const price = parsePrice(values.price)
  if (!values.price.trim()) errors.price = 'A price is required.'
  else if (price === null) errors.price = 'Enter a valid amount (up to 2 decimals).'
  else if (price <= 0) errors.price = 'Price must be greater than ₹0.'
  else if (price > PRODUCT_LIMITS.maxPrice)
    errors.price = `Price can’t exceed ₹${PRODUCT_LIMITS.maxPrice.toLocaleString('en-IN')}.`

  if (options.requireFile && !values.file_path && !values.file)
    errors.file = 'Add the digital file before publishing.'

  return errors
}

export interface ProductPayload {
  title: string
  description: string
  price: number
  thumbnail_url: string | null
  file_path: string | null
}

export function toProductPayload(
  values: ProductFormValues,
  resolved: { thumbnail_url: string | null; file_path: string | null },
): ProductPayload {
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    price: parsePrice(values.price) ?? 0,
    thumbnail_url: resolved.thumbnail_url,
    file_path: resolved.file_path,
  }
}

export function productToFormValues(product: {
  title: string
  description: string | null
  price: number
  thumbnail_url: string | null
  file_path: string | null
}): ProductFormValues {
  return {
    title: product.title,
    description: product.description ?? '',
    price: String(product.price ?? ''),
    thumbnail_url: product.thumbnail_url,
    thumbnailFile: null,
    file_path: product.file_path,
    file: null,
  }
}
