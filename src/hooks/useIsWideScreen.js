import { useEffect, useState } from 'react'

/**
 * Returns true when viewport width is at or above the breakpoint (default 1440px).
 * Used for single-mount responsive switching between card lists and wide data tables.
 */
export default function useIsWideScreen(breakpoint = 1440) {
  const [isWide, setIsWide] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= breakpoint : false
  )

  useEffect(() => {
    const handleResize = () => setIsWide(window.innerWidth >= breakpoint)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [breakpoint])

  return isWide
}
