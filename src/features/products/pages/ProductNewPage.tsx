import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Button, toast } from '@heroui/react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { EMPTY_PRODUCT_FORM, type ProductFormValues } from '../lib/productForm'
import { ProductForm } from '../components/ProductForm'
import { useCreateProduct } from '../hooks/useProductMutations'
import confetti from 'canvas-confetti'

export function ProductNewPage() {
  const navigate = useNavigate()
  const createMutation = useCreateProduct()

  async function handleSubmit(values: ProductFormValues) {
    try {
      await createMutation.mutateAsync({ values })
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#fef004', '#ffffff', '#111111']
      })
      toast.success('Product created successfully.')
      navigate('/dashboard?view=products')
    } catch (error) {
      toast.danger(error instanceof Error ? error.message : 'Could not create the product.')
    }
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
