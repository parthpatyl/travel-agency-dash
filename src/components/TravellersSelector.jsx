import { syncChildAges } from '../utils/travellers'

export default function TravellersSelector({
  adults = 1,
  childrenCount = 0,
  childAges = [],
  onAdultsChange,
  onChildrenChange,
  onChildAgesChange,
  minAdults = 1,
  maxAdults = 50,
  maxChildren = 50,
  idPrefix = 'travellers',
  label = 'Travellers',
  showHeader = true,
}) {
  const safeAdults = Math.max(minAdults, parseInt(adults, 10) || minAdults)
  const safeChildren = Math.max(0, parseInt(childrenCount, 10) || 0)
  const totalGuests = safeAdults + safeChildren

  const handleDecreaseAdults = () => {
    const next = Math.max(minAdults, safeAdults - 1)
    if (onAdultsChange) onAdultsChange(next)
  }

  const handleIncreaseAdults = () => {
    const next = Math.min(maxAdults, safeAdults + 1)
    if (onAdultsChange) onAdultsChange(next)
  }

  const handleDecreaseChildren = () => {
    const nextCount = Math.max(0, safeChildren - 1)
    const nextAges = syncChildAges(childAges, nextCount)
    if (onChildrenChange) onChildrenChange(nextCount, nextAges)
  }

  const handleIncreaseChildren = () => {
    const nextCount = Math.min(maxChildren, safeChildren + 1)
    const nextAges = syncChildAges(childAges, nextCount)
    if (onChildrenChange) onChildrenChange(nextCount, nextAges)
  }

  const handleChildAgeSelect = (idx, rawValue) => {
    const parsed = parseInt(rawValue, 10)
    const nextAges = syncChildAges(childAges, safeChildren)
    nextAges[idx] = Number.isNaN(parsed) ? 1 : parsed
    if (onChildAgesChange) onChildAgesChange(nextAges)
  }

  return (
    <div className="space-y-2.5">
      {showHeader && (
        <div className="flex items-center justify-between gap-2">
          <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider">
            {label}
          </label>
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            Total Guests: {totalGuests}
          </span>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5">
          <span className="text-xs font-semibold text-stone-700">Adults</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Decrease adults"
              disabled={safeAdults <= minAdults}
              onClick={handleDecreaseAdults}
              className="w-7 h-7 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center text-stone-700 font-bold transition-colors cursor-pointer"
            >
              −
            </button>
            <span className="w-7 text-center text-xs font-bold text-stone-900 tabular-nums">
              {safeAdults}
            </span>
            <button
              type="button"
              aria-label="Increase adults"
              disabled={safeAdults >= maxAdults}
              onClick={handleIncreaseAdults}
              className="w-7 h-7 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center text-stone-700 font-bold transition-colors cursor-pointer"
            >
              +
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5">
          <div className="flex flex-col leading-tight">
            <span className="text-xs font-semibold text-stone-700">Children</span>
            <span className="text-[11px] text-stone-400 font-normal">0-17 years old</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Decrease children"
              disabled={safeChildren <= 0}
              onClick={handleDecreaseChildren}
              className="w-7 h-7 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center text-stone-700 font-bold transition-colors cursor-pointer"
            >
              −
            </button>
            <span className="w-7 text-center text-xs font-bold text-stone-900 tabular-nums">
              {safeChildren}
            </span>
            <button
              type="button"
              aria-label="Increase children"
              disabled={safeChildren >= maxChildren}
              onClick={handleIncreaseChildren}
              className="w-7 h-7 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center text-stone-700 font-bold transition-colors cursor-pointer"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {safeChildren > 0 && (
        <div className="pt-1">
          <span className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-2">
            Children Ages (at travel time)
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {Array.from({ length: safeChildren }, (_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2"
              >
                <label htmlFor={`${idPrefix}-child-age-${idx}`} className="text-xs font-semibold text-stone-700">
                  Child {idx + 1}
                </label>
                <select
                  id={`${idPrefix}-child-age-${idx}`}
                  aria-label={`Child ${idx + 1} age`}
                  value={childAges[idx] ?? 1}
                  onChange={(e) => handleChildAgeSelect(idx, e.target.value)}
                  className="bg-white border border-stone-300 focus:border-amber-500 rounded-md px-2.5 py-1 text-xs font-medium text-stone-800 outline-none"
                >
                  <option value={0}>Under 1 yr</option>
                  {Array.from({ length: 17 }, (_, ageIdx) => {
                    const age = ageIdx + 1
                    return (
                      <option key={age} value={age}>
                        {age} {age === 1 ? 'yr' : 'yrs'}
                      </option>
                    )
                  })}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
