import { Skeleton } from '@heroui/react'

export function StorefrontSkeleton() {
  return (
    <div aria-hidden="true" className="mx-auto w-full max-w-md px-4 pb-12 pt-6">
      <div className="flex flex-col items-center gap-3 pb-8 text-center">
        <Skeleton className="size-24 rounded-full" />
        <Skeleton className="h-6 w-44 rounded-lg" />
        <Skeleton className="h-3.5 w-24 rounded-md" />
      </div>
      <Skeleton className="mb-5 h-10 w-full rounded-2xl" />
      <div className="flex gap-3 overflow-hidden pb-8">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-52 w-40 shrink-0 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="mb-3 h-5 w-28 rounded-md" />
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-28 w-full rounded-2xl" />
        ))}
      </div>
    </div>
  )
}