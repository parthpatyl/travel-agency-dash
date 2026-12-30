import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import EnquiriesPage from '../components/EnquiriesPage'
import EnquiryDetailModal from '../components/EnquiryDetailModal'

describe('Enquiry Editing UI (EnquiriesPage & EnquiryDetailModal)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('EnquiriesPage opens Edit modal, submits PATCH /api/enquiries/:id, and updates the row', async () => {
    const initialEnquiry = {
      id: 'ENQ-EDIT-1',
      shortRef: 'ENQ-E1',
      name: 'Riya Sharma',
      email: 'riya@example.com',
      phone: '+919876543210',
      destination: 'Bali',
      travelDate: '2026-09-12',
      guests: 2,
      adults: 2,
      children: 0,
      childAges: [],
      notes: 'Honeymoon',
      preferences: { accommodations: '5-Star Luxury' },
      status: 'logged',
      leadSource: 'Instagram',
      referralName: null,
      submittedAt: '2026-08-01T10:00:00.000Z',
    }

    const updatedEnquiry = {
      ...initialEnquiry,
      destination: 'Bali & Ubud Private Villa',
      notes: 'Updated honeymoon request',
    }

    global.fetch = vi.fn((url, opts = {}) => {
      if (url.includes('/api/enquiries/ENQ-EDIT-1') && opts.method === 'PATCH') {
        return Promise.resolve({
          ok: true,
          json: async () => ({ status: 'success', data: updatedEnquiry }),
        })
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ status: 'success', data: [initialEnquiry] }),
      })
    })

    const addNotification = vi.fn()
    render(
      <EnquiriesPage
        API_URL="http://localhost:5000"
        authHeaders={() => ({ Authorization: 'Bearer tok' })}
        addNotification={addNotification}
        clients={[]}
        packages={[]}
        user={{ role: 'admin' }}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('Riya Sharma')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /Edit enquiry ENQ-E1/i }))

    expect(screen.getByText('Edit Enquiry')).toBeInTheDocument()
    const destInput = screen.getByLabelText(/Destination \/ Package/i)
    expect(destInput.value).toBe('Bali')

    fireEvent.change(destInput, { target: { value: 'Bali & Ubud Private Villa' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }))

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:5000/api/enquiries/ENQ-EDIT-1',
        expect.objectContaining({ method: 'PATCH' })
      )
    })

    await waitFor(() => {
      expect(screen.getByText('Bali & Ubud Private Villa')).toBeInTheDocument()
    })
    expect(addNotification).toHaveBeenCalledWith('Updated Enquiry ENQ-E1', 'success')
  })

  it('EnquiriesPage hides Edit button for viewer role', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'success',
        data: [{
          id: 'ENQ-VIEW-1',
          shortRef: 'ENQ-V1',
          name: 'Viewer Test',
          email: 'v@example.com',
          phone: '+919876543210',
          destination: 'Goa',
          travelDate: '2026-09-12',
          guests: 1,
          status: 'logged',
          submittedAt: '2026-08-01T10:00:00.000Z',
        }],
      }),
    })

    render(
      <EnquiriesPage
        API_URL="http://localhost:5000"
        authHeaders={() => ({ Authorization: 'Bearer tok' })}
        addNotification={vi.fn()}
        clients={[]}
        packages={[]}
        user={{ role: 'viewer' }}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('Viewer Test')).toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: /Edit enquiry/i })).not.toBeInTheDocument()
  })

  it('EnquiryDetailModal opens Edit modal when canEdit=true and updates displayed details', async () => {
    const initialEnquiry = {
      id: 'ENQ-DETAIL-EDIT',
      shortRef: 'ENQ-DE1',
      name: 'Kabir Rao',
      email: 'kabir@example.com',
      phone: '+919876543210',
      destination: 'Iceland',
      travelDate: '2026-10-10',
      guests: 2,
      adults: 2,
      children: 0,
      childAges: [],
      notes: 'Northern lights',
      preferences: { accommodations: '5-Star Luxury' },
      status: 'logged',
    }

    const updatedEnquiry = {
      ...initialEnquiry,
      destination: 'Iceland & Norway',
    }

    global.fetch = vi.fn((url, opts = {}) => {
      if (opts.method === 'PATCH') {
        return Promise.resolve({
          ok: true,
          json: async () => ({ status: 'success', data: updatedEnquiry }),
        })
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ status: 'success', data: initialEnquiry }),
      })
    })

    const onUpdated = vi.fn()
    render(
      <EnquiryDetailModal
        enquiryId="ENQ-DETAIL-EDIT"
        isOpen={true}
        onClose={vi.fn()}
        token="tok"
        addNotification={vi.fn()}
        setBookingDraft={vi.fn()}
        setActiveTab={vi.fn()}
        canEdit={true}
        onUpdated={onUpdated}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('Kabir Rao')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /^Edit Enquiry$/i }))
    const destInput = screen.getByLabelText(/Destination \/ Package/i)
    fireEvent.change(destInput, { target: { value: 'Iceland & Norway' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }))

    await waitFor(() => {
      expect(onUpdated).toHaveBeenCalledWith(expect.objectContaining({ destination: 'Iceland & Norway' }))
    })
    expect(screen.getByText('Iceland & Norway')).toBeInTheDocument()
  })
})
