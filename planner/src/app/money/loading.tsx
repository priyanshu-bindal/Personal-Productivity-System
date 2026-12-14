export default function MoneyLoading() {
  return (
    <div
      aria-label="Loading money dashboard"
      className="p-4 sm:p-6 md:p-8 lg:p-10 max-w-6xl mx-auto space-y-5 pb-24 md:pb-10 min-w-0 w-full"
    >
      {/* Header Skeleton */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-8 w-36 rounded-lg money-skeleton-bar" />
          <div className="h-4 w-64 rounded-md money-skeleton-bar" />
        </div>
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-44 rounded-full money-skeleton-bar" />
          <div className="h-9 w-32 rounded-full money-skeleton-bar" />
        </div>
      </div>

      {/* Nav Skeleton */}
      <div className="flex items-center justify-between gap-2">
        <div className="h-10 w-80 max-w-full rounded-full money-skeleton-bar" />
        <div className="h-9 w-28 rounded-full money-skeleton-bar" />
      </div>

      {/* Bento Skeleton Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-2xl border border-white/[0.07] bg-[#0c0c0e] p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-3">
              <div className="h-3 w-28 rounded money-skeleton-bar" />
              <div className="h-11 w-48 rounded-lg money-skeleton-bar" />
              <div className="h-3.5 w-64 rounded money-skeleton-bar" />
            </div>
            <div className="h-8 w-40 rounded-full money-skeleton-bar" />
          </div>
          <div className="h-[220px] w-full rounded-xl money-skeleton-bar" />
        </div>

        <div className="lg:col-span-4 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="h-28 rounded-2xl border border-white/[0.07] bg-[#0c0c0e] p-4 space-y-3">
              <div className="h-3 w-12 rounded money-skeleton-bar" />
              <div className="h-7 w-20 rounded money-skeleton-bar" />
              <div className="h-3 w-16 rounded money-skeleton-bar" />
            </div>
            <div className="h-28 rounded-2xl border border-white/[0.07] bg-[#0c0c0e] p-4 space-y-3">
              <div className="h-3 w-20 rounded money-skeleton-bar" />
              <div className="h-7 w-24 rounded money-skeleton-bar" />
              <div className="h-3 w-16 rounded money-skeleton-bar" />
            </div>
          </div>
          <div className="flex-1 min-h-[168px] rounded-2xl border border-white/[0.07] bg-[#0c0c0e] p-5 space-y-4">
            <div className="h-3 w-28 rounded money-skeleton-bar" />
            <div className="flex items-center gap-4">
              <div className="size-14 rounded-full money-skeleton-bar shrink-0" />
              <div className="space-y-2 flex-1">
                <div className="h-6 w-24 rounded money-skeleton-bar" />
                <div className="h-3 w-36 rounded money-skeleton-bar" />
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 h-[360px] rounded-2xl border border-white/[0.07] bg-[#0c0c0e] p-5 space-y-4">
          <div className="h-4 w-36 rounded money-skeleton-bar" />
          <div className="mx-auto size-44 rounded-full money-skeleton-bar" />
          <div className="space-y-2.5 pt-2">
            <div className="h-6 w-full rounded money-skeleton-bar" />
            <div className="h-6 w-full rounded money-skeleton-bar" />
          </div>
        </div>

        <div className="lg:col-span-7 h-[360px] rounded-2xl border border-white/[0.07] bg-[#0c0c0e] p-5 space-y-3">
          <div className="h-4 w-40 rounded money-skeleton-bar" />
          <div className="h-12 w-full rounded-xl money-skeleton-bar" />
          <div className="h-12 w-full rounded-xl money-skeleton-bar" />
          <div className="h-12 w-full rounded-xl money-skeleton-bar" />
          <div className="h-12 w-full rounded-xl money-skeleton-bar" />
        </div>
      </div>
    </div>
  )
}
