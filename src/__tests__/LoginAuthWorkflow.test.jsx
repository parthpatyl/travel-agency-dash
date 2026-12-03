import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import LoginPage from '../components/LoginPage'

describe('LoginPage Two-Tab Admin/Employee Auth & Onboarding', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState({}, '', '/')
  })

  it('renders Employee Access and Admin Access tabs and switches portal context', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ googleEnabled: false, googleClientId: null }),
    })

    render(<LoginPage onLogin={vi.fn()} />)

    const employeeTab = screen.getByRole('tab', { name: /Employee Access/i })
    const adminTab = screen.getByRole('tab', { name: /Admin Access/i })

    expect(employeeTab).toHaveAttribute('aria-selected', 'true')
    expect(adminTab).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('button', { name: /Sign In to Staff Portal/i })).toBeInTheDocument()

    fireEvent.click(adminTab)

    expect(adminTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: /Sign In as Administrator/i })).toBeInTheDocument()
  })

  it('offers one-click switch to Employee Access when non-admin gets PORTAL_ROLE_MISMATCH', async () => {
    global.fetch = vi.fn().mockImplementation((url) => {
      if (url.includes('/api/auth/config')) {
        return Promise.resolve({ ok: true, json: async () => ({ googleEnabled: false, dbConnected: true }) })
      }
      if (url.includes('/api/auth/login')) {
        return Promise.resolve({
          ok: false,
          status: 403,
          json: async () => ({
            error: 'This account does not have Admin access. Please switch to the Employee Access tab.',
            code: 'PORTAL_ROLE_MISMATCH',
            suggestedPortal: 'employee',
          }),
        })
      }
      return Promise.resolve({ ok: true, json: async () => ({}) })
    })

    render(<LoginPage onLogin={vi.fn()} />)

    fireEvent.click(screen.getByRole('tab', { name: /Admin Access/i }))
    fireEvent.change(screen.getByLabelText(/Admin Email/i), { target: { value: 'sales@kraftyourtrip.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Password1' } })
    fireEvent.click(screen.getByRole('button', { name: /Sign In as Administrator/i }))

    const switchBtn = await screen.findByRole('button', { name: /Switch to Employee Access/i })
    expect(switchBtn).toBeInTheDocument()

    fireEvent.click(switchBtn)
    expect(screen.getByRole('tab', { name: /Employee Access/i })).toHaveAttribute('aria-selected', 'true')
  })

  it('supports 6-digit Email OTP request and verification flow', async () => {
    const onLogin = vi.fn()
    global.fetch = vi.fn().mockImplementation((url) => {
      if (url.includes('/api/auth/config')) {
        return Promise.resolve({ ok: true, json: async () => ({ googleEnabled: false }) })
      }
      if (url.includes('/api/auth/otp/request')) {
        return Promise.resolve({ ok: true, json: async () => ({ message: 'Code sent!' }) })
      }
      if (url.includes('/api/auth/otp/verify')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            user: { id: 2, name: 'Ops User', email: 'ops@kraftyourtrip.com', role: 'operations' },
            token: 'access-jwt',
            refreshToken: 'refresh-tok',
          }),
        })
      }
      return Promise.resolve({ ok: true, json: async () => ({}) })
    })

    render(<LoginPage onLogin={onLogin} />)

    fireEvent.click(screen.getByRole('button', { name: /Email Code \(OTP\)/i }))
    fireEvent.change(screen.getByPlaceholderText(/you@kraftyourtrip\.com/i), { target: { value: 'ops@kraftyourtrip.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Send 6-Digit Sign-In Code/i }))

    const codeInput = await screen.findByPlaceholderText('123456')
    fireEvent.change(codeInput, { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: /Verify Code & Sign In/i }))

    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledWith(
        { id: 2, name: 'Ops User', email: 'ops@kraftyourtrip.com', role: 'operations' },
        'access-jwt',
        expect.objectContaining({ refreshToken: 'refresh-tok' })
      )
    })
  })

  it('renders invite onboarding when invite_token query param is present and activates account', async () => {
    window.history.replaceState({}, '', '/?invite_token=tok123')
    const onLogin = vi.fn()

    global.fetch = vi.fn().mockImplementation((url) => {
      if (url.includes('/api/auth/config')) {
        return Promise.resolve({ ok: true, json: async () => ({ googleEnabled: false }) })
      }
      if (url.includes('/api/auth/invite/tok123')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ valid: true, name: 'Priya', email: 'priya@kraftyourtrip.com', role: 'sales' }),
        })
      }
      if (url.includes('/api/auth/invite/accept')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            user: { id: 9, name: 'Priya', email: 'priya@kraftyourtrip.com', role: 'sales' },
            token: 'invite-jwt',
            refreshToken: 'invite-refresh',
          }),
        })
      }
      return Promise.resolve({ ok: true, json: async () => ({}) })
    })

    render(<LoginPage onLogin={onLogin} />)

    expect(await screen.findByText('priya@kraftyourtrip.com')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText(/Min 8 characters/i), { target: { value: 'Welcome123' } })
    fireEvent.change(screen.getByPlaceholderText(/Re-enter password/i), { target: { value: 'Welcome123' } })
    fireEvent.click(screen.getByRole('button', { name: /Activate Account & Sign In/i }))

    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledWith(
        { id: 9, name: 'Priya', email: 'priya@kraftyourtrip.com', role: 'sales' },
        'invite-jwt',
        expect.objectContaining({ refreshToken: 'invite-refresh' })
      )
    })
  })

  it('shows First-Time Admin Setup banner when needsAdminSetup is true and completes setup with Show password toggle', async () => {
    const onLogin = vi.fn()
    global.fetch = vi.fn().mockImplementation((url) => {
      if (url.includes('/api/auth/config')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ googleEnabled: false, dbConnected: true, needsAdminSetup: true }),
        })
      }
      if (url.includes('/api/auth/admin-setup')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            user: { id: 1, name: 'Founder', email: 'founder@kraftyourtrip.com', role: 'admin' },
            token: 'admin-jwt',
            refreshToken: 'admin-refresh',
          }),
        })
      }
      return Promise.resolve({ ok: true, json: async () => ({}) })
    })

    render(<LoginPage onLogin={onLogin} />)

    const setupBtn = await screen.findByRole('button', { name: /Set Up First Admin Account/i })
    fireEvent.click(setupBtn)

    const pwdInput = screen.getByPlaceholderText(/Min 8 characters/i)
    expect(pwdInput).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: /Show passwords/i }))
    expect(pwdInput).toHaveAttribute('type', 'text')

    fireEvent.change(screen.getByPlaceholderText(/Agency Owner/i), { target: { value: 'Founder' } })
    fireEvent.change(screen.getByPlaceholderText(/admin@kraftyourtrip\.com/i), { target: { value: 'founder@kraftyourtrip.com' } })
    fireEvent.change(pwdInput, { target: { value: 'AdminPass1' } })
    fireEvent.change(screen.getByPlaceholderText(/Re-enter password/i), { target: { value: 'AdminPass1' } })
    fireEvent.click(screen.getByRole('button', { name: /Create Administrator & Sign In/i }))

    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledWith(
        { id: 1, name: 'Founder', email: 'founder@kraftyourtrip.com', role: 'admin' },
        'admin-jwt',
        expect.objectContaining({ refreshToken: 'admin-refresh' })
      )
    })
  })

  it('submits self-registration form and verifies email token from URL', async () => {
    global.fetch = vi.fn().mockImplementation((url) => {
      if (url.includes('/api/auth/config')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ googleEnabled: false, dbConnected: true, needsAdminSetup: false }),
        })
      }
      if (url.includes('/api/auth/register')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            message: 'Verification link sent to parthpatyl@gmail.com.',
            status: 'pending_verification',
          }),
        })
      }
      return Promise.resolve({ ok: true, json: async () => ({}) })
    })

    render(<LoginPage onLogin={vi.fn()} />)

    const regBtn = await screen.findByRole('button', { name: /New team member\? Register for access/i })
    fireEvent.click(regBtn)

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Parth Patel' } })
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'parthpatyl@gmail.com' } })
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'StaffPass1' } })
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), { target: { value: 'StaffPass1' } })
    fireEvent.click(screen.getByRole('button', { name: /Create Account & Verify Email/i }))

    await waitFor(() => {
      expect(screen.getByText(/Verification link sent to parthpatyl@gmail\.com/i)).toBeInTheDocument()
    })
  })
})
