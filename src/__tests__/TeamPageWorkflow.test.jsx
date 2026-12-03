import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import TeamPage from '../components/TeamPage'

const MOCK_USERS = [
  {
    id: 1,
    name: 'Aarav Mehta',
    email: 'aarav@kraftyourtrip.com',
    role: 'admin',
    status: 'active',
    is_active: true,
    auth_provider: 'password',
    active_sessions: 2,
    last_active_at: new Date().toISOString(),
    created_at: '2026-01-10T10:00:00Z',
  },
  {
    id: 2,
    name: 'Priya Nair',
    email: 'priya@kraftyourtrip.com',
    role: 'sales',
    status: 'invited',
    is_active: true,
    auth_provider: 'password',
    active_sessions: 0,
    last_active_at: null,
    created_at: '2026-02-14T10:00:00Z',
  },
  {
    id: 3,
    name: 'Rohan Kapoor',
    email: 'rohan@kraftyourtrip.com',
    role: 'operations',
    status: 'suspended',
    is_active: false,
    auth_provider: 'google',
    active_sessions: 0,
    last_active_at: null,
    created_at: '2026-02-20T10:00:00Z',
  },
]

describe('TeamPage Dense Operator Panel', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('renders KPI summary strip and dense member table with formatted roles and statuses', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => MOCK_USERS,
    })

    render(<TeamPage token="tok" user={{ id: 1, role: 'admin' }} addNotification={vi.fn()} />)

    expect(await screen.findByText('Aarav Mehta')).toBeInTheDocument()
    expect(screen.getByText('Priya Nair')).toBeInTheDocument()
    expect(screen.getByText('Rohan Kapoor')).toBeInTheDocument()

    // Role formatting
    expect(screen.getByText('Google SSO')).toBeInTheDocument()
    expect(screen.getByText('#001')).toBeInTheDocument()
    expect(screen.getByText('3 of 3')).toBeInTheDocument()
  })

  it('filters members by search query and role filter chip', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => MOCK_USERS,
    })

    render(<TeamPage token="tok" user={{ id: 1, role: 'admin' }} addNotification={vi.fn()} />)
    await screen.findByText('Aarav Mehta')

    fireEvent.click(screen.getByRole('button', { name: 'Sales' }))
    expect(screen.getByText('Priya Nair')).toBeInTheDocument()
    expect(screen.queryByText('Aarav Mehta')).not.toBeInTheDocument()
    expect(screen.getByText('1 of 3')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'All Roles' }))
    fireEvent.change(screen.getByLabelText(/Filter team members/i), { target: { value: 'rohan' } })
    expect(screen.getByText('Rohan Kapoor')).toBeInTheDocument()
    expect(screen.queryByText('Priya Nair')).not.toBeInTheDocument()
  })

  it('sends an invite without requiring a password and shows fallback link if returned', async () => {
    const addNotification = vi.fn()
    global.fetch = vi.fn().mockImplementation((url, opts) => {
      if (url.endsWith('/api/users') && (!opts?.method || opts.method === 'GET')) {
        return Promise.resolve({ ok: true, json: async () => MOCK_USERS })
      }
      if (url.endsWith('/api/users') && opts?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            id: 4,
            name: 'Neha Verma',
            email: 'neha@kraftyourtrip.com',
            role: 'operations',
            status: 'invited',
            is_active: true,
            active_sessions: 0,
            inviteUrl: 'https://agency.kraftyourtrip.com/?invite_token=abc',
          }),
        })
      }
      return Promise.resolve({ ok: true, json: async () => ({}) })
    })

    render(<TeamPage token="tok" user={{ id: 1, role: 'admin' }} addNotification={addNotification} />)
    await screen.findByText('Aarav Mehta')

    fireEvent.click(screen.getByRole('button', { name: /\+ Invite Employee/i }))
    fireEvent.change(screen.getByPlaceholderText('Priya Sharma'), { target: { value: 'Neha Verma' } })
    fireEvent.change(screen.getByPlaceholderText('priya@kraftyourtrip.com'), { target: { value: 'neha@kraftyourtrip.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Send Invite Link/i }))

    await waitFor(() => {
      expect(screen.getByText(/Manual Invite Link — Neha Verma/i)).toBeInTheDocument()
    })
  })

  it('keeps Administrator role immutable when editing an admin row', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => MOCK_USERS,
    })

    render(<TeamPage token="tok" user={{ id: 1, role: 'admin' }} addNotification={vi.fn()} />)
    await screen.findByText('Aarav Mehta')

    const editButtons = screen.getAllByRole('button', { name: 'Edit' })
    fireEvent.click(editButtons[0]) // Aarav Mehta (admin)

    expect(screen.getByLabelText(/Edit name for Aarav Mehta/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/Edit email for Aarav Mehta/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/Edit role for Aarav Mehta/i)).not.toBeInTheDocument()
    expect(screen.getByText('Full Access')).toBeInTheDocument()
  })
})
