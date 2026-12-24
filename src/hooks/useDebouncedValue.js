import { useState, useEffect } from 'react'

/**
 * Returns a debounced copy of `value` after `delay` milliseconds.
 * Prevents redundant filtering or API calls on every keystroke.
 */
export function useDebouncedValue(value, delay = 250) {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])

  return debounced
}

export default useDebouncedValue
