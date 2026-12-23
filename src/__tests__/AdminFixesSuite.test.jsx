import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import CorporatePackagesPage from '../components/CorporatePackagesPage'
import EnquiriesPage from '../components/EnquiriesPage'
import EnquiryDetailModal from '../components/EnquiryDetailModal'
import App from '../App'

describe('CorporatePackagesPage Currency Selector', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('renders INR/USD/EUR currency selector, updates price symbol dynamically, saves currency, and formats card prices', () => {
    const setCorporatePackages = vi.fn()
    const addNotification = vi.fn()

    render(
      <CorporatePackagesPage
        corporatePackages={[
          {
            id: 'CORP-1',
            destination: 'Zurich Summit',
            nights: '3 Nights / 4 Days',
            startingPrice: 2400,
            currency: 'EUR',
            category: 'international',
            highlights: [],
            itinerary: []
          }
        ]}
        setCorporatePackages={setCorporatePackages}
        addNotification={addNotification}
        user={{ id: 'U1', role: 'admin' }}
      />
    )

    // Card price formatted with EUR
    expect(screen.getByText(/Starting from €2,400/i)).toBeInTheDocument()

    // Open Add Modal
    fireEvent.click(screen.getByRole('button', { name: /Add Corporate Package/i }))
    const currencySelect = screen.getByLabelText('Corporate Package Currency')
    expect(currencySelect.value).toBe('INR')
    expect(screen.getByLabelText(/Starting Price \(₹\)/i)).toBeInTheDocument()

    // Switch to USD
    fireEvent.change(currencySelect, { target: { value: 'USD' } })
    expect(screen.getByLabelText(/Starting Price \(\$\)/i)).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/Goa Corporate Retreat/i), { target: { value: 'Singapore Offsite' } })
    fireEvent.change(screen.getByLabelText(/Starting Price \(\$\)/i), { target: { value: '3200' } })
    fireEvent.click(screen.getByRole('button', { name: /Create Package/i }))

    expect(setCorporatePackages).toHaveBeenCalledTimes(1)
    const updatedList = setCorporatePackages.mock.calls[0][0]
    const created = updatedList.find((p) => p.destination === 'Singapore Offsite')
    expect(created.currency).toBe('USD')
    expect(created.startingPrice).toBe(3200)

    // Edit existing EUR package populates currency
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }))
    expect(screen.getByLabelText('Corporate Package Currency').value).toBe('EUR')
  })
})

describe('App Toast Notifications (Success / Warning / Error)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('displays emerald Success toast when an action triggers addNotification(..., "success")', async () => {
    localStorage.setItem('kraft_token', 'test-admin-token')
    global.fetch = vi.fn().mockImplementation((url) => {
      if (String(url).includes('/api/auth/me')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ user: { name: 'Admin', role: 'admin', email: 'admin@kraft.com' } })
        })
      }
      if (String(url).includes('/api/health')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ status: 'OK' }) })
      }
      if (String(url).includes('/api/notifications')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
    })

    render(<App />)

    const corpNav = await screen.findByRole('button', { name: /Corporate Tours/i })
    fireEvent.click(corpNav)

    fireEvent.click(await screen.findByRole('button', { name: /Add Corporate Package/i }))
    fireEvent.change(screen.getByPlaceholderText(/Goa Corporate Retreat/i), { target: { value: 'Bali Offsite' } })
    fireEvent.click(screen.getByRole('button', { name: /Create Package/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Success')
    expect(alert).toHaveTextContent(/Corporate package for Bali Offsite created/i)
    expect(alert.className).toContain('border-l-emerald-600')
  })
})

describe('EnquiriesPage Create Enquiry, Child Ages & Error Surfacing', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('cleans phone, shows child age dropdowns, prepends created enquiry even from converted filter, and displays child ages', async () => {
    let postedPayload = null
    const addNotification = vi.fn()
    global.fetch = vi.fn().mockImplementation((url, opts) => {
      if (String(url).includes('/api/enquiries/submit')) {
        postedPayload = JSON.parse(opts.body)
        return Promise.resolve({
          ok: true,
          json: async () => ({
            status: 'success',
            data: {
              enquiryId: 'ENQ-CHILD-01',
              destination: postedPayload.destination,
              travelDate: postedPayload.travelDate,
              guests: postedPayload.guests,
              adults: postedPayload.adults,
              children: postedPayload.children
            }
          })
        })
      }
      if (String(url).includes('/api/enquiries')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ data: [] })
        })
      }
      return Promise.resolve({ ok: true, json: async () => ({}) })
    })

    render(
      <EnquiriesPage
        API_URL="http://localhost:5000"
        authHeaders={() => ({})}
        addNotification={addNotification}
        clients={[{ id: 'CLI-1', name: 'Aarav Mehta', email: 'aarav@example.com', phone: '+91 98765-43210' }]}
        setClients={vi.fn()}
      />
    )

    await waitFor(() => expect(screen.queryByText(/loading enquiries/i)).not.toBeInTheDocument())

    // Switch filter to Converted so we verify submitting resets filter to show the newly logged enquiry
    fireEvent.click(screen.getByRole('button', { name: /Converted/i }))

    fireEvent.click(screen.getByRole('button', { name: /Create Enquiry/i }))
    const modal = screen.getByRole('dialog')

    fireEvent.change(modal.querySelector('select'), { target: { value: 'Aarav Mehta' } })
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Bali/i), { target: { value: 'Swiss Alps' } })
    fireEvent.change(modal.querySelector('input[type="date"]'), { target: { value: '2026-11-10' } })

    const numberInputs = modal.querySelectorAll('input[type="number"]')
    fireEvent.change(numberInputs[1], { target: { value: '2' } })

    const child1Age = screen.getByLabelText('Child 1 age')
    const child2Age = screen.getByLabelText('Child 2 age')
    fireEvent.change(child1Age, { target: { value: '0' } })
    fireEvent.change(child2Age, { target: { value: '4' } })

    fireEvent.click(screen.getByRole('button', { name: /Submit Enquiry/i }))

    await waitFor(() => {
      expect(postedPayload).not.toBeNull()
    })

    expect(postedPayload.phone).toBe('+919876543210')
    expect(postedPayload.children).toBe(2)
    expect(postedPayload.childAges).toEqual([0, 4])

    await waitFor(() => {
      expect(screen.getByText('ENQ-CHILD-01')).toBeInTheDocument()
      expect(screen.getByText(/2A · 2C \(<1y, 4y\)/)).toBeInTheDocument()
    })
    expect(addNotification).toHaveBeenCalledWith('Created Enquiry #ENQ-CHILD-01 for Aarav Mehta', 'success')
  })

  it('surfaces backend validation errors via addNotification(..., "error")', async () => {
    const addNotification = vi.fn()
    global.fetch = vi.fn().mockImplementation((url) => {
      if (String(url).includes('/api/enquiries/submit')) {
        return Promise.resolve({
          ok: false,
          status: 400,
          json: async () => ({
            status: 'error',
            message: 'Validation failed',
            errors: [{ field: 'phone', message: 'Phone must be a valid E.164 number' }]
          })
        })
      }
      return Promise.resolve({ ok: true, json: async () => ({ data: [] }) })
    })

    render(
      <EnquiriesPage
        API_URL="http://localhost:5000"
        authHeaders={() => ({})}
        addNotification={addNotification}
        clients={[{ id: 'CLI-1', name: 'Aarav Mehta', email: 'aarav@example.com', phone: '+919876543210' }]}
        setClients={vi.fn()}
      />
    )

    await waitFor(() => expect(screen.queryByText(/loading enquiries/i)).not.toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /Create Enquiry/i }))
    const modal = screen.getByRole('dialog')
    fireEvent.change(modal.querySelector('select'), { target: { value: 'Aarav Mehta' } })
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Bali/i), { target: { value: 'Japan' } })
    fireEvent.change(modal.querySelector('input[type="date"]'), { target: { value: '2026-12-01' } })
    fireEvent.click(screen.getByRole('button', { name: /Submit Enquiry/i }))

    await waitFor(() => {
      expect(addNotification).toHaveBeenCalledWith('Phone must be a valid E.164 number', 'error')
    })
  })

  it('renders child ages in EnquiryDetailModal Group Size and Bespoke Preferences', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'success',
        data: {
          id: 'ENQ-DETAIL-1',
          name: 'Priya Nair',
          email: 'priya@example.com',
          phone: '+919876543210',
          destination: 'Maldives',
          travelDate: '2026-08-20',
          guests: 4,
          adults: 2,
          children: 2,
          childAges: [0, 5],
          preferences: {
            accommodations: '5-Star Luxury',
            childAges: [0, 5]
          },
          status: 'logged'
        }
      })
    })

    render(
      <EnquiryDetailModal
        enquiryId="ENQ-DETAIL-1"
        isOpen={true}
        onClose={vi.fn()}
        token="tok"
        addNotification={vi.fn()}
        setBookingDraft={vi.fn()}
        setActiveTab={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(screen.getByText(/Child ages: Under 1 yr, 5 yrs/i)).toBeInTheDocument()
    })
    expect(screen.getByText('Children Ages')).toBeInTheDocument()
  })
})
