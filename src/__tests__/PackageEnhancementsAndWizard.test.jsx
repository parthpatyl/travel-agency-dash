import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import PackagesPage from '../components/PackagesPage'

const basePkg = {
  id: 'PKG-1',
  name: 'South Africa Safari',
  duration: '08 Days / 07 Nights',
  days: 8,
  nights: 7,
  currency: 'INR',
  basePrice: 157900,
  costPrice: 120000,
  region: 'Africa',
  category: 'standard',
  slots: { booked: 0, total: 15 },
  highlights: ['Big Five Safari'],
  inclusions: ['Hotel'],
  exclusions: ['Flights'],
  itinerary: [{ day: 1, title: 'Arrival', desc: 'Arrive in Johannesburg' }],
  specialNotes: 'Yellow fever vaccination is mandatory.',
  isPublished: true
}

describe('PackagesPage Wizard, Multi-Currency, Highlights Parity, Visibility & Repeatable Dates', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => []
    })
  })

  it('advances through all wizard steps (including Itinerary -> Inclusions & Terms) without prematurely submitting', async () => {
    const setPackages = vi.fn()
    const setGroupDepartures = vi.fn()
    const addNotification = vi.fn()

    render(
      <PackagesPage
        packages={[basePkg]}
        setPackages={setPackages}
        groupDepartures={[]}
        setGroupDepartures={setGroupDepartures}
        settings={{ defaultMarkup: 15, inrToUsdRate: 85, eurToInrRate: 92 }}
        addNotification={addNotification}
        user={{ id: 'U1', role: 'admin' }}
        token="test-token"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Add Package/i }))

    // Step 1: Basic
    fireEvent.change(screen.getByPlaceholderText(/Tuscan Gastronomy/i), { target: { value: 'Kenya Expedition' } })
    expect(screen.queryByText('Formatted')).not.toBeInTheDocument()
    const currencyGroup = screen.getByRole('radiogroup', { name: 'Package Currency' })
    const usdBtn = within(currencyGroup).getByRole('radio', { name: 'USD ($)' })
    fireEvent.click(usdBtn)
    expect(usdBtn).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText(/Base Price \(USD\)/i)).toBeInTheDocument()

    // Enable Scheduled Departure and add a second date range
    fireEvent.click(screen.getByLabelText(/Mark as Scheduled Departure/i))
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Date Range/i }))
    expect(screen.getAllByTitle('Remove date range').length).toBe(2)

    // Step 1 -> Step 2 (Overview)
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }))
    expect(screen.getByText(/Google Search \(SERP\) Preview/i)).toBeInTheDocument()

    // Test Trip Highlights edit & preview parity
    const highlightInput = screen.getByPlaceholderText(/Visit ancient temples/i)
    fireEvent.change(highlightInput, { target: { value: 'Balloon Safari' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add' })[0])
    expect(screen.getByText('Balloon Safari')).toBeInTheDocument()

    // Step 2 -> Step 3 (Itinerary)
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }))
    expect(screen.getByText(/Day-by-Day Itinerary Schedule/i)).toBeInTheDocument()

    // Step 3 -> Step 4 (Inclusions & Terms) — MUST NOT prematurely submit!
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }))
    expect(screen.getByText(/Special Notes \/ Important Information/i)).toBeInTheDocument()
    expect(setPackages).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Create Package/i })).toBeInTheDocument()
  })

  it('toggles package visibility (Hide / Republish) via PATCH /api/packages/:id/visibility', async () => {
    const setPackages = vi.fn()
    const addNotification = vi.fn()

    render(
      <PackagesPage
        packages={[basePkg]}
        setPackages={setPackages}
        settings={{}}
        addNotification={addNotification}
        user={{ id: 'U1', role: 'admin' }}
        token="test-token"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Hide' }))

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/packages/PKG-1/visibility'),
        expect.objectContaining({ method: 'PATCH' })
      )
    })
    expect(setPackages).toHaveBeenCalled()
  })
})
