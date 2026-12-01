export default function OrdersLoading() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true">
      <div className="space-y-2">
        <div className="h-7 w-48 rounded-lg bg-black/[0.06]" />
        <div className="h-4 w-72 max-w-full rounded bg-black/[0.04]" />
      </div>
      <div className="divide-y divide-border rounded-xl border border-border bg-surface">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 px-5 py-4">
            <div className="flex-1 space-y-2">
              <div className="h-4 w-40 rounded bg-black/[0.06]" />
              <div className="h-3 w-56 max-w-full rounded bg-black/[0.04]" />
            </div>
            <div className="h-4 w-20 rounded bg-black/[0.06]" />
          </div>
        ))}
      </div>
    </div>
  );
}
