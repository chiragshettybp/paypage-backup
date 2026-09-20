import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import { useAuth } from '../../../hooks/useAuth'
import { errorMessage } from '../../../lib/validators'
import { queryKeys } from '../../../lib/queryClient'
import {
  countPaidOrdersForProduct,
  createProduct,
  deleteProduct,
  fetchMyProducts,
  fetchProduct,
  onlyTagPatch,
  removePublicUrlObject,
  removeStorageObject,
  updateProduct,
  uploadProductFile,
  uploadPublicFile,
  type TagToggleInput,
} from '../../../lib/api'
import { STORAGE_BUCKETS } from '../../../lib/constants'
import type { Product, ProductStatus } from '../../../lib/types'
import {
  toProductPayload,
  type ProductFormValues,
} from '../lib/productForm'

function requireUserId(userId: string | null): string {
  if (!userId) throw new Error('You need to be signed in to do that.')
  return userId
}

function invalidateProductRelated(
  client: ReturnType<typeof useQueryClient>,
  productId?: string,
) {
  client.invalidateQueries({ queryKey: ['products'] })
  client.invalidateQueries({ queryKey: ['overview'] })
  client.invalidateQueries({ queryKey: ['storefront'] })
  client.invalidateQueries({ queryKey: ['storefront-header'] })
  client.invalidateQueries({ queryKey: ['public-product'] })
  if (productId) client.invalidateQueries({ queryKey: ['product', productId] })
}

export function useMyProducts(): UseQueryResult<Product[], Error> {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery<Product[]>({
    queryKey: queryKeys.products(userId),
    queryFn: () => fetchMyProducts(userId as string),
    enabled: Boolean(userId),
  })
}

export function useProduct(id: string | undefined): UseQueryResult<Product | null, Error> {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery<Product | null>({
    queryKey: queryKeys.product(id ?? '', userId),
    queryFn: () => fetchProduct(id as string, userId as string),
    enabled: Boolean(userId && id),
  })
}

export interface SaveProductInput {
  values: ProductFormValues
  previous?: Product | null
}

export function useCreateProduct() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async ({ values }: SaveProductInput) => {
      const id = requireUserId(userId)
      let uploadedThumbnail: string | null = null
      let uploadedFile: string | null = null
      try {
        if (values.thumbnailFile) {
          uploadedThumbnail = await uploadPublicFile(STORAGE_BUCKETS.thumbnails, id, values.thumbnailFile)
        }
        if (values.file) {
          uploadedFile = await uploadProductFile(id, values.file)
        }
        const payload = toProductPayload(values, {
          thumbnail_url: uploadedThumbnail ?? values.thumbnail_url,
          file_path: uploadedFile ?? values.file_path,
        })
        return await createProduct({ ...payload, creator_id: id, status: 'draft' })
      } catch (error) {
        if (uploadedThumbnail) await removePublicUrlObject(STORAGE_BUCKETS.thumbnails, uploadedThumbnail).catch(() => {})
        if (uploadedFile) await removeStorageObject(STORAGE_BUCKETS.productFiles, uploadedFile).catch(() => {})
        throw error
      }
    },
    onSuccess: (data: Product) => {
      client.setQueryData(queryKeys.product(data.id, userId), data)
      invalidateProductRelated(client, data.id)
    },
  })
}

export function useUpdateProduct() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async ({ values, previous }: SaveProductInput) => {
      const id = requireUserId(userId)
      if (!previous) throw new Error('That product could not be found.')

      let uploadedThumbnail: string | null = null
      let uploadedFile: string | null = null
      try {
        if (values.thumbnailFile) {
          uploadedThumbnail = await uploadPublicFile(STORAGE_BUCKETS.thumbnails, id, values.thumbnailFile)
        }
        if (values.file) {
          uploadedFile = await uploadProductFile(id, values.file)
        }
        const payload = toProductPayload(values, {
          thumbnail_url: uploadedThumbnail ?? values.thumbnail_url,
          file_path: uploadedFile ?? values.file_path,
        })
        const updated = await updateProduct(previous.id, payload)

        if (uploadedThumbnail && previous.thumbnail_url && previous.thumbnail_url !== uploadedThumbnail) {
          await removePublicUrlObject(STORAGE_BUCKETS.thumbnails, previous.thumbnail_url).catch(() => {})
        }
        if (uploadedFile && previous.file_path && previous.file_path !== uploadedFile) {
          await removeStorageObject(STORAGE_BUCKETS.productFiles, previous.file_path).catch(() => {})
        }
        return updated
      } catch (error) {
        if (uploadedThumbnail) await removePublicUrlObject(STORAGE_BUCKETS.thumbnails, uploadedThumbnail).catch(() => {})
        if (uploadedFile) await removeStorageObject(STORAGE_BUCKETS.productFiles, uploadedFile).catch(() => {})
        throw error
      }
    },
    onSuccess: (data: Product) => {
      client.setQueryData(queryKeys.product(data.id, userId), data)
      invalidateProductRelated(client, data.id)
    },
  })
}

export interface ProductStatusInput {
  product: Product
  status: ProductStatus
}

export function useProductStatus() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async ({ product, status }: ProductStatusInput) => {
      requireUserId(userId)
      return updateProduct(product.id, { status })
    },
    onSuccess: (data: Product) => {
      client.setQueryData(queryKeys.product(data.id, userId), data)
      invalidateProductRelated(client, data.id)
    },
  })
}

/**
 * Marks or unmarks a digital product as Featured / Bestseller. Updates are
 * optimistic (list + single-item cache flip instantly); failures invalidate
 * the cached rows so they resync with the DB. Only the whitelisted tag flags
 * can ever be written.
 */
export function useProductTags() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async ({ item, tag, on }: TagToggleInput<Product>) => {
      requireUserId(userId)
      return updateProduct(item.id, onlyTagPatch({ [tag]: on }) as Partial<Product>)
    },
    onMutate: async ({ item, tag, on }: TagToggleInput<Product>) => {
      await client.cancelQueries({ queryKey: ['products'] })
      await client.cancelQueries({ queryKey: ['product', item.id] })
      client.setQueriesData({ queryKey: ['products'] }, (previous?: Product[] | null) =>
        previous == null
          ? previous
          : previous.map((product) => (product.id === item.id ? { ...product, [tag]: on } : product)),
      )
      client.setQueryData(queryKeys.product(item.id, userId), { ...item, [tag]: on })
      return { ...item, [tag]: on }
    },
    onError: (error: unknown, { item }: TagToggleInput<Product>) => {
      invalidateProductRelated(client, item.id)
      toast.danger(errorMessage(error))
    },
    onSuccess: (data: Product, { tag, on }: TagToggleInput<Product>) => {
      client.setQueryData(queryKeys.product(data.id, userId), { ...data, [tag]: on })
      invalidateProductRelated(client, data.id)
    },
  })
}

export function useDeleteProduct() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async (product: Product) => {
      requireUserId(userId)
      const paidCount = await countPaidOrdersForProduct(product.id)
      if (paidCount > 0) {
        throw new Error(
          'This product already has sales, so it can’t be deleted. Archive it instead to hide it from your page.',
        )
      }
      await deleteProduct(product.id)
      await removePublicUrlObject(STORAGE_BUCKETS.thumbnails, product.thumbnail_url).catch(() => {})
      if (product.file_path) {
        await removeStorageObject(STORAGE_BUCKETS.productFiles, product.file_path).catch(() => {})
      }
    },
    onSuccess: (_data: void, product: Product) => {
      client.removeQueries({ queryKey: queryKeys.product(product.id, userId) })
      invalidateProductRelated(client)
    },
  })
}
