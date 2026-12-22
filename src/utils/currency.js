const CURRENCY_META = {
  INR: { symbol: '₹', locale: 'en-IN', label: 'INR (₹)' },
  USD: { symbol: '$', locale: 'en-US', label: 'USD ($)' },
  EUR: { symbol: '€', locale: 'en-IE', label: 'EUR (€)' },
}

export function getCurrencySymbol(currency = 'INR') {
  const code = String(currency || 'INR').toUpperCase()
  return (CURRENCY_META[code] || CURRENCY_META.INR).symbol
}

export function getCurrencyLocale(currency = 'INR') {
  const code = String(currency || 'INR').toUpperCase()
  return (CURRENCY_META[code] || CURRENCY_META.INR).locale
}

export function formatCurrency(amount, currency = 'INR', options = {}) {
  const code = String(currency || 'INR').toUpperCase()
  const meta = CURRENCY_META[code] || CURRENCY_META.INR
  const numeric = Number(amount ?? 0)
  const safeNum = Number.isFinite(numeric) ? numeric : 0
  const isNegative = safeNum < 0
  const formatted = Math.abs(safeNum).toLocaleString(meta.locale, options)
  return `${isNegative ? '-' : ''}${meta.symbol}${formatted}`
}
