import { useState, type ReactNode } from 'react'
import { Button } from '@heroui/react'
import { FormField } from '../../../components/ui/FormField'
import { PricingFields } from '../../../components/ui/PricingFields'
import { TextareaField } from '../../../components/ui/TextareaField'
import { PRODUCT_LIMITS } from '../../../lib/constants'
import {
  validateProductForm,
  type ProductFormErrors,
  type ProductFormValues,
} from '../lib/productForm'
import { ThumbnailUploader } from './ThumbnailUploader'
import { FileUploader } from './FileUploader'

interface ProductFormProps {
  initialValues: ProductFormValues
  onSubmit: (values: ProductFormValues) => void
  isSubmitting: boolean
  submitLabel: string
  requireFile?: boolean
  extraActions?: ReactNode
  onCancel?: () => void
  cancelLabel?: string
}

export function ProductForm({
  initialValues,
  onSubmit,
  isSubmitting,
  submitLabel,
  requireFile = false,
  extraActions,
  onCancel,
  cancelLabel = 'Cancel',
}: ProductFormProps) {
  const [values, setValues] = useState<ProductFormValues>(initialValues)
  const [errors, setErrors] = useState<ProductFormErrors>({})

  function patch(next: Partial<ProductFormValues>) {
    setValues((current) => ({ ...current, ...next }))
    setErrors((current) => {
      if (Object.keys(current).length === 0) return current
      const cleared = { ...current }
      for (const key of Object.keys(next) as (keyof ProductFormErrors)[]) delete cleared[key]
      return cleared
    })
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const nextErrors = validateProductForm(values, { requireFile })
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    onSubmit(values)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <div className="space-y-5 rounded-xl border border-border bg-surface p-4 shadow-sm sm:p-6">
        <FormField
          id="product-title"
          label="Title"
          value={values.title}
          onChange={(value) => patch({ title: value })}
          error={errors.title}
          placeholder="e.g. AI SaaS Starter Kit"
          maxLength={PRODUCT_LIMITS.title}
          required
        />
        <TextareaField
          id="product-description"
          label="Description"
          value={values.description}
          onChange={(value) => patch({ description: value })}
          error={errors.description}
          placeholder="What buyers get, who it’s for, and what’s included."
          maxLength={PRODUCT_LIMITS.description}
          rows={5}
        />
        <PricingFields
          values={values}
          onChange={patch}
          errors={errors}
          maxAmount={PRODUCT_LIMITS.maxPrice}
          isDisabled={isSubmitting}
          showCompareAt
        />
      </div>

      <div className="space-y-5 rounded-xl border border-border bg-surface p-4 shadow-sm sm:p-6">
        <ThumbnailUploader
          currentUrl={values.thumbnail_url}
          file={values.thumbnailFile}
          onChange={({ file, url }) => patch({ thumbnailFile: file, thumbnail_url: url })}
          error={errors.thumbnail}
          isDisabled={isSubmitting}
        />
        <FileUploader
          currentPath={values.file_path}
          file={values.file}
          onChange={({ file, path }) => patch({ file, file_path: path })}
          error={errors.file}
          isDisabled={isSubmitting}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="min-h-11" isPending={isSubmitting}>
          {submitLabel}
        </Button>
        {extraActions}
        {onCancel ? (
          <Button type="button" variant="secondary" className="min-h-11" isDisabled={isSubmitting} onPress={onCancel}>
            {cancelLabel}
          </Button>
        ) : null}
      </div>
    </form>
  )
}
