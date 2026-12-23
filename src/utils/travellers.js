export function syncChildAges(prevAges = [], nextCount = 0) {
  const count = Math.max(0, Math.min(50, parseInt(nextCount, 10) || 0))
  if (count === 0) return []
  const arr = Array.isArray(prevAges) ? prevAges : []
  const next = arr.slice(0, count).map((a) => {
    const n = Number(a)
    return Number.isInteger(n) && n >= 0 && n <= 17 ? n : 1
  })
  while (next.length < count) {
    next.push(1)
  }
  return next
}

export function formatChildAgeLabel(age) {
  const n = Number(age)
  if (n === 0) return 'Under 1 yr'
  return `${n} ${n === 1 ? 'yr' : 'yrs'}`
}

export function formatChildAgeShort(age) {
  const n = Number(age)
  if (n === 0) return '<1y'
  return `${n}y`
}
