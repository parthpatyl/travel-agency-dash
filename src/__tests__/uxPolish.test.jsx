import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { TableRowSkeleton, EmptyState } from '../components/Skeletons'

function DebounceProbe({ value, delay = 250 }) {
  const debounced = useDebouncedValue(value, delay)
  return <span data-testid="debounced">{debounced}</span>
}

describe('Frontend UX Utilities (Admin Dashboard)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('useDebouncedValue delays updates until typing pauses', () => {
    const { rerender } = render(<DebounceProbe value="kash" delay={250} />)
    expect(screen.getByTestId('debounced').textContent).toBe('kash')

    rerender(<DebounceProbe value="kashmir" delay={250} />)
    expect(screen.getByTestId('debounced').textContent).toBe('kash')

    act(() => {
      vi.advanceTimersByTime(250)
    })
    expect(screen.getByTestId('debounced').textContent).toBe('kashmir')
  })

  it('renders TableRowSkeleton and EmptyState cleanly', () => {
    render(
      <div>
        <TableRowSkeleton columns={4} rows={2} />
        <EmptyState title="No bookings" description="No records match" />
      </div>
    )
    expect(screen.getByRole('status', { name: 'Loading records' })).toBeInTheDocument()
    expect(screen.getByText('No bookings')).toBeInTheDocument()
  })
})
