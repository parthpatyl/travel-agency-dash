import { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import CorporatePackagesPage from '../components/CorporatePackagesPage'
import EnquiriesPage from '../components/EnquiriesPage'
import EnquiryDetailModal from '../components/EnquiryDetailModal'
import ClientsPage from '../components/ClientsPage'
import BookingsPage, { parseDateToInputFormat } from '../components/BookingsPage'
import TravellersSelector from '../components/TravellersSelector'
import CurrencySegmentedControl from '../components/CurrencySegmentedControl'
import GroupDeparturesPage from '../components/GroupDeparturesPage'
import useModalFocusTrap from '../utils/useModalFocusTrap'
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
    const currencyGroup = screen.getByRole('radiogroup', { name: 'Corporate Package Currency' })
    const inrRadio = within(currencyGroup).getByRole('radio', { name: 'INR (₹)' })
    const usdRadio = within(currencyGroup).getByRole('radio', { name: 'USD ($)' })
    expect(inrRadio).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText(/Starting Price \(₹\)/i)).toBeInTheDocument()

    // Switch to USD via capsule pill button
    fireEvent.click(usdRadio)
    expect(usdRadio).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText(/Starting Price \(\$\)/i)).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/Goa Corporate Retreat/i), { target: { value: 'Singapore Offsite' } })
    fireEvent.change(screen.getByLabelText(/Starting Price \(\$\)/i), { target: { value: '3200' } })
    fireEvent.click(screen.getByRole('button', { name: /Create Package/i }))

    expect(setCorporatePackages).toHaveBeenCalledTimes(1)
    const updatedList = setCorporatePackages.mock.calls[0][0]
    const created = updatedList.find((p) => p.destination === 'Singapore Offsite')
    expect(created.currency).toBe('USD')
    expect(created.startingPrice).toBe(3200)

    // Edit existing EUR package populates capsule radio
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }))
    const editGroup = screen.getByRole('radiogroup', { name: 'Corporate Package Currency' })
    expect(within(editGroup).getByRole('radio', { name: 'EUR (€)' })).toHaveAttribute('aria-checked', 'true')
  })

  it('renders CurrencySegmentedControl in GroupDeparturesPage new package mode and updates Price symbol', () => {
    render(
      <GroupDeparturesPage
        groupDepartures={[]}
        setGroupDepartures={vi.fn()}
        packages={[]}
        setPackages={vi.fn()}
        addNotification={vi.fn()}
        user={{ id: 'U1', role: 'admin' }}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Add Group Departure/i }))
    fireEvent.click(screen.getByRole('button', { name: /\+ Create New Package/i }))

    const currencyGroup = screen.getByRole('radiogroup', { name: 'New Package Currency' })
    const eurRadio = within(currencyGroup).getByRole('radio', { name: 'EUR (€)' })
    fireEvent.click(eurRadio)
    expect(eurRadio).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText(/Price \(€\)/i)).toBeInTheDocument()
  })

  it('CurrencySegmentedControl switches radiogroup state across INR, USD, and EUR', () => {
    const onChange = vi.fn()
    render(<CurrencySegmentedControl value="INR" onChange={onChange} ariaLabel="Test Currency" />)
    const group = screen.getByRole('radiogroup', { name: 'Test Currency' })
    expect(within(group).getByRole('radio', { name: 'INR (₹)' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(group).getByRole('radio', { name: 'EUR (€)' }))
    expect(onChange).toHaveBeenCalledWith('EUR')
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

describe('TravellersSelector Shared Component', () => {
  it('renders stacked Adults and Children (0-17 years old) rows and child age dropdowns', () => {
    const onAdultsChange = vi.fn()
    const onChildrenChange = vi.fn()
    const onChildAgesChange = vi.fn()

    const { rerender } = render(
      <TravellersSelector
        adults={2}
        childrenCount={0}
        childAges={[]}
        onAdultsChange={onAdultsChange}
        onChildrenChange={onChildrenChange}
        onChildAgesChange={onChildAgesChange}
      />
    )

    expect(screen.getByText('Adults')).toBeInTheDocument()
    expect(screen.getByText('Children')).toBeInTheDocument()
    expect(screen.getByText('0-17 years old')).toBeInTheDocument()
    expect(screen.getByText('Total Guests: 2')).toBeInTheDocument()
    expect(screen.queryByLabelText('Child 1 age')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Increase adults' }))
    expect(onAdultsChange).toHaveBeenCalledWith(3)

    fireEvent.click(screen.getByRole('button', { name: 'Increase children' }))
    expect(onChildrenChange).toHaveBeenCalledWith(1, [1])

    rerender(
      <TravellersSelector
        adults={2}
        childrenCount={2}
        childAges={[0, 7]}
        onAdultsChange={onAdultsChange}
        onChildrenChange={onChildrenChange}
        onChildAgesChange={onChildAgesChange}
      />
    )

    expect(screen.getByText('Total Guests: 4')).toBeInTheDocument()
    const c1 = screen.getByLabelText('Child 1 age')
    const c2 = screen.getByLabelText('Child 2 age')
    expect(c1.value).toBe('0')
    expect(c2.value).toBe('7')
    expect(c1.options[0].textContent).toBe('Under 1 yr')
    expect(c1.options[17].textContent).toBe('17 yrs')

    fireEvent.change(c2, { target: { value: '12' } })
    expect(onChildAgesChange).toHaveBeenCalledWith([0, 12])
  })
})

describe('EnquiriesPage Create Enquiry, Child Ages & Error Surfacing', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('cleans phone, shows child age dropdowns via TravellersSelector, prepends created enquiry even from converted filter, and displays child ages', async () => {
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

    const incChildren = screen.getByRole('button', { name: 'Increase children' })
    fireEvent.click(incChildren)
    fireEvent.click(incChildren)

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

  it('renders child ages in EnquiryDetailModal and forwards childAges in bookingDraft', async () => {
    const setBookingDraft = vi.fn()
    const setActiveTab = vi.fn()
    const onClose = vi.fn()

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
        onClose={onClose}
        token="tok"
        addNotification={vi.fn()}
        setBookingDraft={setBookingDraft}
        setActiveTab={setActiveTab}
      />
    )

    await waitFor(() => {
      expect(screen.getByText(/Child ages: Under 1 yr, 5 yrs/i)).toBeInTheDocument()
    })
    expect(screen.getByText('Children Ages')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Convert to Booking/i }))
    expect(setBookingDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        adults: 2,
        children: 2,
        childAges: [0, 5]
      })
    )
  })
})

describe('ClientsPage TravellersSelector & Child Ages', () => {
  it('saves childAges on Add Client, pre-fills and updates on Edit Client, and displays child ages in detail/card', () => {
    const setClients = vi.fn()
    const existingClient = {
      id: 'C-10',
      name: 'Riya Kapoor',
      email: 'riya@example.com',
      phone: '+919876543210',
      status: 'Active',
      tier: 'Gold',
      ltv: '₹1,20,000',
      bookingsCount: 1,
      adults: 2,
      children: 2,
      childAges: [2, 6],
      preferences: {
        airline: 'Emirates',
        seat: 'Window',
        room: 'Suite',
        dietary: 'Vegetarian',
        adults: 2,
        children: 2,
        childAges: [2, 6]
      },
      passport: { number: 'P1234567', expires: '2029-10-10', status: 'Valid' },
      visa: { country: 'Pending', expires: 'Pending', class: 'Tourist' },
      emergencyContact: { name: 'Not Listed', phone: 'Not Listed', relation: 'Not Listed' },
      logs: []
    }

    render(
      <ClientsPage
        clients={[existingClient]}
        setClients={setClients}
        bookings={[]}
        addNotification={vi.fn()}
        user={{ id: 'U1', role: 'admin' }}
      />
    )

    // Client card shows compact child ages
    expect(screen.getByText(/\(2y, 6y\)/)).toBeInTheDocument()

    // Add Client modal uses TravellersSelector
    fireEvent.click(screen.getByRole('button', { name: /Add Client Profile/i }))
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. John Evans/i), { target: { value: 'Neha Verma' } })
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. john\.evans@example\.com/i), { target: { value: 'neha@example.com' } })
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. \+44 7946 0912/i), { target: { value: '+919876543211' } })

    fireEvent.click(screen.getByRole('button', { name: 'Increase adults' }))
    fireEvent.click(screen.getByRole('button', { name: 'Increase children' }))
    fireEvent.change(screen.getByLabelText('Child 1 age'), { target: { value: '3' } })

    fireEvent.click(screen.getByRole('button', { name: /Create Client Profile/i }))

    expect(setClients).toHaveBeenCalledTimes(1)
    const savedClients = setClients.mock.calls[0][0]
    expect(savedClients[0].adults).toBe(2)
    expect(savedClients[0].children).toBe(1)
    expect(savedClients[0].childAges).toEqual([3])
    expect(savedClients[0].preferences.childAges).toEqual([3])

    // Newly created client detail opens automatically and shows child age
    expect(screen.getByText(/Child ages: 3 yrs/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Back to All Clients/i }))

    // Open Riya Kapoor detail & Edit Client modal
    fireEvent.click(screen.getByText('Riya Kapoor'))
    expect(screen.getByText(/Child ages: 2 yrs, 6 yrs/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Edit Profile/i }))
    expect(screen.getByLabelText('Child 1 age').value).toBe('2')
    expect(screen.getByLabelText('Child 2 age').value).toBe('6')
  })
})

describe('BookingsPage TravellersSelector, Draft & Child Ages', () => {
  it('consumes bookingDraft.childAges, recalculates package amount via steppers, saves childAges, and displays them in detail', () => {
    const setBookings = vi.fn()
    const setBookingDraft = vi.fn()
    const pkg = {
      id: 'PKG-1',
      name: 'Maldives Retreat',
      duration: '5 Days',
      basePrice: 50000,
      currency: 'INR',
      slots: { booked: 0, total: 20 }
    }
    const existingClient = {
      id: 'C-1',
      name: 'Priya Nair',
      email: 'priya@example.com',
      phone: '+919876543210',
      logs: []
    }
    const existingBooking = {
      id: 'BK-900',
      client: 'Priya Nair',
      package: 'Maldives Retreat',
      currency: 'INR',
      amount: 200000,
      date: '20 Aug 2026',
      status: 'Confirmed',
      guests: 4,
      adults: 2,
      children: 2,
      childAges: [0, 5],
      progress: { quoteSent: true, depositPaid: false, flightsConfirmed: false, finalPayment: false }
    }

    render(
      <BookingsPage
        bookings={[existingBooking]}
        setBookings={setBookings}
        clients={[existingClient]}
        setClients={vi.fn()}
        packages={[pkg]}
        addNotification={vi.fn()}
        bookingDraft={{
          client: 'Priya Nair',
          clientEmail: 'priya@example.com',
          package: 'Maldives Retreat',
          adults: 2,
          children: 1,
          childAges: [4],
          guests: 3
        }}
        setBookingDraft={setBookingDraft}
        user={{ id: 'U1', role: 'admin' }}
        token="tok"
      />
    )

    // Modal auto-opens from bookingDraft with pre-filled child age & calculated amount (3 * 50000 = 150000)
    expect(screen.getByLabelText('Child 1 age').value).toBe('4')
    const amountInput = screen.getByPlaceholderText('4500')
    expect(amountInput.value).toBe('150000')

    // Increment children via stepper -> recalculates amount (4 * 50000 = 200000) and adds Child 2 age
    fireEvent.click(screen.getByRole('button', { name: 'Increase children' }))
    expect(amountInput.value).toBe('200000')
    fireEvent.change(screen.getByLabelText('Child 2 age'), { target: { value: '8' } })

    const modal = screen.getByRole('dialog')
    fireEvent.change(modal.querySelector('input[type="date"]'), { target: { value: '2027-02-15' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Create Booking/i })[1])

    expect(setBookings).toHaveBeenCalledTimes(1)
    const createdList = setBookings.mock.calls[0][0]
    expect(createdList[0].adults).toBe(2)
    expect(createdList[0].children).toBe(2)
    expect(createdList[0].childAges).toEqual([4, 8])

    // Click existing booking row to view detail & verify child ages display
    fireEvent.click(screen.getByText('BK-900'))
    expect(screen.getByText(/Child ages: Under 1 yr, 5 yrs/i)).toBeInTheDocument()

    // Open Edit Booking modal and verify pre-filled child ages
    fireEvent.click(screen.getByRole('button', { name: /Edit Booking/i }))
    expect(screen.getByLabelText('Child 1 age').value).toBe('0')
    expect(screen.getByLabelText('Child 2 age').value).toBe('5')
  })
})

describe('Live Admin Fixes & Accessibility Suite', () => {
  it('parseDateToInputFormat avoids UTC -1 day shift for "10 Jan 2027" and ISO/slash formats', () => {
    expect(parseDateToInputFormat('10 Jan 2027')).toBe('2027-01-10')
    expect(parseDateToInputFormat('05 Feb 2027')).toBe('2027-02-05')
    expect(parseDateToInputFormat('2027-01-10')).toBe('2027-01-10')
    expect(parseDateToInputFormat('2027-01-10T00:00:00.000Z')).toBe('2027-01-10')
    expect(parseDateToInputFormat('10/01/2027')).toBe('2027-01-10')
    expect(parseDateToInputFormat('')).toBe('')
  })

  it('ClientsPage renders plain span (not tel: link) for "Not Listed" emergency phone and clean header separator', () => {
    const clientWithNotListed = {
      id: 'C-99',
      name: 'Kabir Shah',
      email: 'kabir@example.com',
      phone: '+919876543210',
      status: 'Active',
      tier: 'Silver',
      ltv: '₹0',
      bookingsCount: 0,
      adults: 1,
      children: 0,
      preferences: {},
      passport: { number: 'Pending', expires: 'Pending', status: 'Pending' },
      visa: { country: 'Pending', expires: 'Pending', class: 'Tourist' },
      emergencyContact: { name: 'Not Listed', phone: 'Not Listed', relation: 'Not Listed' },
      logs: []
    }

    render(
      <ClientsPage
        clients={[clientWithNotListed]}
        setClients={vi.fn()}
        bookings={[]}
        addNotification={vi.fn()}
        user={{ id: 'U1', role: 'admin' }}
      />
    )

    fireEvent.click(screen.getByText('Kabir Shah'))
    const notListedNodes = screen.getAllByText('Not Listed')
    expect(notListedNodes.length).toBeGreaterThanOrEqual(3)
    notListedNodes.forEach((node) => {
      expect(node.tagName).toBe('SPAN')
      expect(node.closest('a')).toBeNull()
    })
    expect(document.querySelector('a[href^="tel:Not Listed"]')).toBeNull()
    expect(screen.getByText('C-99')).toBeInTheDocument()
  })

  it('BookingsPage uses non-clipping min-w-0 panels, flex-wrap Cancelled filter pill, and non-overlapping contact row', () => {
    const { container } = render(
      <BookingsPage
        bookings={[
          {
            id: 'BK-501',
            client: 'Ananya Rao',
            package: 'Swiss Alps Grand Tour',
            currency: 'INR',
            amount: 180000,
            date: '10 Jan 2027',
            status: 'Confirmed',
            guests: 2,
            adults: 2,
            children: 0,
            clientPhone: '+91 98765 43210',
            clientEmail: 'ananya@example.com',
            progress: { quoteSent: true, depositPaid: false, flightsConfirmed: false, finalPayment: false }
          }
        ]}
        setBookings={vi.fn()}
        clients={[]}
        setClients={vi.fn()}
        packages={[]}
        addNotification={vi.fn()}
        user={{ id: 'U1', role: 'admin' }}
      />
    )

    const cancelledBtn = screen.getByRole('button', { name: 'Cancelled' })
    expect(cancelledBtn.className).toContain('text-stone-600')
    expect(cancelledBtn.parentElement.className).toContain('flex-wrap')

    expect(container.querySelector('.min-w-0.space-y-4')).not.toBeNull()

    fireEvent.click(screen.getByText('BK-501'))
    expect(screen.getByRole('dialog', { name: /Booking details for BK-501/i })).not.toBeNull()
    const phoneNode = screen.getByText('+91 98765 43210')
    expect(phoneNode.className).toContain('truncate')
    expect(phoneNode.closest('.flex-wrap')).not.toBeNull()
  })

  it('useModalFocusTrap traps Tab/Shift+Tab inside dialog and restores focus on close', () => {
    function TrapHarness() {
      const [open, setOpen] = useState(false)
      const modalRef = useModalFocusTrap(open)
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>Open Trap</button>
          {open && (
            <div ref={modalRef} role="dialog" aria-modal="true" tabIndex={-1}>
              <button type="button">First Btn</button>
              <button type="button" onClick={() => setOpen(false)}>Close Btn</button>
            </div>
          )}
        </div>
      )
    }

    render(<TrapHarness />)
    const trigger = screen.getByRole('button', { name: 'Open Trap' })
    trigger.focus()
    fireEvent.click(trigger)

    const firstBtn = screen.getByRole('button', { name: 'First Btn' })
    const closeBtn = screen.getByRole('button', { name: 'Close Btn' })
    expect(document.activeElement).toBe(firstBtn)

    // Shift+Tab from first wraps to last
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(closeBtn)

    // Tab from last wraps back to first
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: false })
    expect(document.activeElement).toBe(firstBtn)

    // Closing restores focus to trigger button
    fireEvent.click(closeBtn)
    expect(document.activeElement).toBe(trigger)
  })
})
