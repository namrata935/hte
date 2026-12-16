import { Skeleton } from '@/components/ui/primitives'

export function PageSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading simulation">
      <Skeleton className="h-14 w-full" />
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-[190px] !rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-[420px] !rounded-2xl" />
    </div>
  )
}
