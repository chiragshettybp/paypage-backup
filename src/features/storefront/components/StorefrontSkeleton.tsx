import { Skeleton } from '@heroui/react'

export function StorefrontSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-8">
      <div className="flex flex-col items-center gap-4 px-4 pb-10 pt-12">
        <Skeleton className="size-24 rounded-full" />
        <Skeleton className="h-7 w-48 rounded-lg" />
        <Skeleton className="h-4 w-28 rounded-md" />
        <Skeleton className="h-4 w-64 max-w-full rounded-md" />
      </div>
      <div className="mx-auto max-w-5xl px-4">
        <Skeleton className="mb-4 h-5 w-32 rounded-md" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-64 rounded-2xl" />
          ))}
        </div>
      </div>
    </div>
  )
}
