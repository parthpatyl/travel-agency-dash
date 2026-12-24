export function TableRowSkeleton({ columns = 6, rows = 5 }) {
  return (
    <div className="space-y-3 p-4" role="status" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div
          key={rIdx}
          className="grid gap-4 items-center py-3 px-4 rounded-xl bg-white border border-stone-200/70 animate-pulse"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }).map((__, cIdx) => (
            <div
              key={cIdx}
              className={`h-4 rounded bg-stone-200/80 ${cIdx === 0 ? 'w-3/4' : 'w-full'}`}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

export function CardGridSkeleton({ cards = 6 }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" role="status" aria-label="Loading cards">
      {Array.from({ length: cards }).map((_, idx) => (
        <div
          key={idx}
          className="bg-white border border-stone-200/80 rounded-2xl overflow-hidden animate-pulse"
        >
          <div className="aspect-[16/9] w-full bg-stone-200/70" />
          <div className="p-4 space-y-3">
            <div className="h-4 w-2/3 bg-stone-200 rounded" />
            <div className="h-3 w-full bg-stone-100 rounded" />
            <div className="h-8 w-24 bg-stone-200 rounded-lg mt-2" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description, actionLabel, onAction }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6 rounded-2xl border border-dashed border-stone-300 bg-stone-50/70">
      {Icon && (
        <div className="w-11 h-11 rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-500 mb-3">
          <Icon className="w-5 h-5" />
        </div>
      )}
      <h3 className="text-base font-semibold text-stone-900 mb-1">{title}</h3>
      {description && (
        <p className="text-sm text-stone-500 max-w-md mb-4">{description}</p>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}
