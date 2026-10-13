import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import { Button, toast } from '@heroui/react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { EmptyState } from '../../../components/ui/EmptyState'
import { EMPTY_PRODUCT_FORM, type ProductFormValues } from '../lib/productForm'
import { ProductForm } from '../components/ProductForm'
import { CustomizePageButton } from '../../pages/components/CustomizePageButton'
import { useCreateProduct } from '../hooks/useProductMutations'
import confetti from 'canvas-confetti'

export function ProductNewPage() {
  const navigate = useNavigate()
  const createMutation = useCreateProduct()
  const [createdId, setCreatedId] = useState<string | null>(null)

  async function handleSubmit(values: ProductFormValues) {
    try {
      const product = await createMutation.mutateAsync({ values })
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#fef004', '#ffffff', '#111111']
      })
      toast.success('Product created successfully.')
      setCreatedId(product.id)
    } catch (error) {
      toast.danger(error instanceof Error ? error.message : 'Could not create the product.')
    }
  }

  if (createdId) {
    return (
      <div className="space-y-6">
        <Button variant="tertiary" size="md" className="min-h-11 self-start" onPress={() => navigate('/dashboard?view=products')}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to products
        </Button>
        <EmptyState
          icon={CheckCircle2}
          title="Your product is created"
          description="Design its public page so it looks the way you want before you share it. You can also do this any time from Page Studio."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <CustomizePageButton entityType="product" entityId={createdId} />
              <Button variant="tertiary" className="min-h-11" onPress={() => navigate('/dashboard?view=products')}>
                Back to products
              </Button>
            </div>
          }
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Button variant="tertiary" size="md" className="min-h-11 self-start" onPress={() => navigate('/dashboard?view=products')}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to products
      </Button>
      <PageHeader
        title="New product"
        description="Add the details buyers see, then publish it from your products list."
      />
      <ProductForm
        initialValues={EMPTY_PRODUCT_FORM}
        onSubmit={handleSubmit}
        isSubmitting={createMutation.isPending}
        submitLabel="Create product"
        onCancel={() => navigate('/dashboard?view=products')}
      />
    </div>
  )
}
