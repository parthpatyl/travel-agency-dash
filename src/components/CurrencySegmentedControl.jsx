const CURRENCY_OPTIONS = [
  { code: 'INR', label: 'INR (₹)' },
  { code: 'USD', label: 'USD ($)' },
  { code: 'EUR', label: 'EUR (€)' },
]

export default function CurrencySegmentedControl({
  value = 'INR',
  onChange,
  ariaLabel = 'Currency',
  className = '',
}) {
  const selected = String(value || 'INR').toUpperCase()

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`inline-flex items-center rounded-full bg-stone-100 p-1 border border-stone-200 ${className}`.trim()}
    >
      {CURRENCY_OPTIONS.map((opt) => {
        const isChecked = selected === opt.code
        return (
          <button
            key={opt.code}
            type="button"
            role="radio"
            aria-checked={isChecked}
            onClick={() => onChange && onChange(opt.code)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
              isChecked
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
