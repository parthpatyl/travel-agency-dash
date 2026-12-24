import { useEffect, useRef } from 'react'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function isElementFocusable(el) {
  if (!el || el.disabled) return false
  if (el.closest('[hidden], [aria-hidden="true"]')) return false
  return true
}

/**
 * Traps Tab / Shift+Tab focus inside a modal dialog container while `isOpen` is true,
 * and restores focus to the previously focused element on close.
 */
export default function useModalFocusTrap(isOpen) {
  const containerRef = useRef(null)
  const previousFocusRef = useRef(null)

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return undefined

    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null

    const container = containerRef.current
    if (container && !container.contains(document.activeElement)) {
      const focusable = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isElementFocusable)
      if (focusable.length > 0 && typeof focusable[0].focus === 'function') {
        focusable[0].focus({ preventScroll: true })
      } else if (typeof container.focus === 'function') {
        container.focus({ preventScroll: true })
      }
    }

    const handleKeyDown = (e) => {
      if (e.key !== 'Tab' || !containerRef.current) return

      const focusable = Array.from(containerRef.current.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isElementFocusable)
      if (focusable.length === 0) {
        e.preventDefault()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]

      if (e.shiftKey) {
        if (document.activeElement === first || !containerRef.current.contains(document.activeElement)) {
          e.preventDefault()
          last.focus()
        }
      } else if (document.activeElement === last || !containerRef.current.contains(document.activeElement)) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      const prev = previousFocusRef.current
      if (prev && typeof prev.focus === 'function' && prev.isConnected !== false) {
        prev.focus({ preventScroll: true })
      }
    }
  }, [isOpen])

  return containerRef
}
