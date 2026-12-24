import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import SettingsPage from '../components/SettingsPage'

describe('SettingsPage Guest Review Modal', () => {
  it('supports avatar/gallery uploads, searchable package dropdown + custom trip, and segmented 1-5 pill rating', () => {
    const setTestimonials = vi.fn()
    const packages = [
      { id: 'pkg-1', name: 'Kashmir Valley Escape', region: 'India' },
      { id: 'pkg-2', name: 'Swiss Alps Odyssey', region: 'Europe' }
    ]

    render(
      <SettingsPage
        settings={{}}
        setSettings={vi.fn()}
        testimonials={[]}
        setTestimonials={setTestimonials}
        packages={packages}
        user={{ role: 'admin' }}
        addNotification={vi.fn()}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Reviews/i }))
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Review/i }))

    // Image upload controls present
    expect(screen.getByText('Guest Avatar')).toBeInTheDocument()
    expect(screen.getByText(/Trip Gallery Photos/i)).toBeInTheDocument()

    // Searchable package dropdown filters and selects
    const pkgSearch = screen.getByLabelText('Search packages')
    fireEvent.focus(pkgSearch)
    fireEvent.change(pkgSearch, { target: { value: 'Swiss' } })
    expect(screen.queryByText('Kashmir Valley Escape')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Swiss Alps Odyssey'))

    // Segmented 1-5 pill rating
    const fourStars = screen.getByRole('radio', { name: '4 Stars' })
    fireEvent.click(fourStars)
    expect(fourStars).toHaveAttribute('aria-checked', 'true')

    // Fill name & quote and submit
    fireEvent.change(screen.getByPlaceholderText('e.g. Priya & Rahul'), { target: { value: 'Nitin' } })
    fireEvent.change(screen.getByPlaceholderText('Write the guest story or review here...'), { target: { value: 'Wonderful trip!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publish Review' }))

    expect(setTestimonials).toHaveBeenCalledTimes(1)
    const saved = setTestimonials.mock.calls[0][0][0]
    expect(saved.name).toBe('Nitin')
    expect(saved.package).toBe('Swiss Alps Odyssey')
    expect(saved.rating).toBe(4)
  })
})
