import { useState, useEffect, useRef, useCallback } from 'react'
import logo from '../assets/logo.webp'
import OptimizedImage from './OptimizedImage'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const ENV_GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''

function readInitialTokenParam(paramName) {
  try {
    const params = new URLSearchParams(window.location.search)
    return params.get(paramName) || ''
  } catch {
    return ''
  }
}

function clearAuthQueryParams() {
  try {
    const url = new URL(window.location.href)
    url.searchParams.delete('invite_token')
    url.searchParams.delete('reset_token')
    url.searchParams.delete('verify_email_token')
    url.searchParams.delete('email_change_token')
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash)
  } catch {
    // ignore in test environments
  }
}

export default function LoginPage({ onLogin, initialNotice = '' }) {
  // Url-driven views: 'signin' | 'forgot' | 'reset' | 'invite' | 'admin-setup' | 'register' | 'verify-email'
  const [inviteToken, setInviteToken] = useState(() => readInitialTokenParam('invite_token'))
  const [resetToken, setResetToken] = useState(() => readInitialTokenParam('reset_token'))
  const [verifyEmailToken, setVerifyEmailToken] = useState(() => readInitialTokenParam('verify_email_token'))
  const [emailChangeToken] = useState(() => readInitialTokenParam('email_change_token'))
  const [view, setView] = useState(() => {
    if (readInitialTokenParam('invite_token')) return 'invite'
    if (readInitialTokenParam('reset_token')) return 'reset'
    if (readInitialTokenParam('verify_email_token')) return 'verify-email'
    return 'signin'
  })

  // Strip sensitive auth query tokens from the address bar and history immediately after capturing them in state
  useEffect(() => {
    if (inviteToken || resetToken || verifyEmailToken || emailChangeToken) {
      clearAuthQueryParams()
    }
  }, [inviteToken, resetToken, verifyEmailToken, emailChangeToken])

  // Portal tab: 'employee' | 'admin'
  const [portalMode, setPortalMode] = useState('employee')
  // Auth method inside signin: 'password' | 'otp'
  const [authMethod, setAuthMethod] = useState('password')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)

  // OTP state
  const [otpSent, setOtpSent] = useState(false)
  const [otpCode, setOtpCode] = useState('')

  // Forgot / Reset state
  const [forgotSent, setForgotSent] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [resetDone, setResetDone] = useState(false)

  // Invite state
  const [inviteInfo, setInviteInfo] = useState(null)
  const [inviteLoading, setInviteLoading] = useState(() => Boolean(readInitialTokenParam('invite_token')))
  const [inviteName, setInviteName] = useState('')

  // First-Time Admin Setup & Server Config state
  const [serverConfig, setServerConfig] = useState({
    loaded: false,
    reachable: true,
    dbConnected: true,
    needsAdminSetup: false,
  })
  const [setupName, setSetupName] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)

  // Self-registration & email verification state
  const [registerName, setRegisterName] = useState('')
  const [registerRole, setRegisterRole] = useState('sales')
  const [registerSent, setRegisterSent] = useState(false)
  const [verifyLoading, setVerifyLoading] = useState(() => Boolean(readInitialTokenParam('verify_email_token')))
  const [verifyResult, setVerifyResult] = useState(null)

  // Google Sign-In state
  const [googleClientId, setGoogleClientId] = useState(ENV_GOOGLE_CLIENT_ID)
  const [googleReady, setGoogleReady] = useState(false)
  const googleBtnRef = useRef(null)
  const inviteGoogleBtnRef = useRef(null)

  const [error, setError] = useState('')
  const [portalMismatch, setPortalMismatch] = useState(false)
  const [notice, setNotice] = useState(initialNotice)
  const [loading, setLoading] = useState(false)

  // Discover auth config, Google SSO, DB status, and First-Time Admin Setup status
  useEffect(() => {
    let active = true
    fetch(`${API_URL}/api/auth/config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return
        if (!data) {
          setServerConfig((prev) => ({ ...prev, loaded: true, reachable: false, dbConnected: false }))
          return
        }
        if (!ENV_GOOGLE_CLIENT_ID && data.googleEnabled && data.googleClientId) {
          setGoogleClientId(data.googleClientId)
        }
        setServerConfig({
          loaded: true,
          reachable: true,
          dbConnected: data.dbConnected !== false,
          needsAdminSetup: Boolean(data.needsAdminSetup),
        })
      })
      .catch(() => {
        if (active) {
          setServerConfig((prev) => ({ ...prev, loaded: true, reachable: false, dbConnected: false }))
        }
      })
    return () => { active = false }
  }, [])

  // Validate email verification token on mount if present
  useEffect(() => {
    if (view !== 'verify-email' || !verifyEmailToken) return
    let active = true
    setVerifyLoading(true)
    setError('')
    fetch(`${API_URL}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: verifyEmailToken }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'Verification link is invalid or has expired.')
        if (active) setVerifyResult(data)
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setVerifyLoading(false)
      })
    return () => { active = false }
  }, [view, verifyEmailToken])

  // Validate invite token on mount if present
  useEffect(() => {
    if (view !== 'invite' || !inviteToken) return
    let active = true
    fetch(`${API_URL}/api/auth/invite/${encodeURIComponent(inviteToken)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'Invitation link is invalid or expired.')
        return data
      })
      .then((data) => {
        if (!active) return
        setInviteInfo(data)
        setInviteName(data.name || '')
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setInviteLoading(false)
      })
    return () => { active = false }
  }, [view, inviteToken])

  // Confirm email change token on mount if present (?email_change_token=...)
  useEffect(() => {
    if (!emailChangeToken) return
    let active = true
    fetch(`${API_URL}/api/auth/confirm-email-change`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: emailChangeToken }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'Email verification link is invalid or expired.')
        return data
      })
      .then((data) => {
        if (!active) return
        clearAuthQueryParams()
        if (data.email) setEmail(data.email)
        setNotice(data.message || 'Email updated! Please sign in with your new email.')
      })
      .catch((err) => {
        if (active) {
          clearAuthQueryParams()
          setError(err.message)
        }
      })
    return () => { active = false }
  }, [emailChangeToken])

  const completeAuthSuccess = useCallback((data) => {
    clearAuthQueryParams()
    onLogin(data.user, data.token, {
      refreshToken: data.refreshToken || null,
      sessionId: data.sessionId || null,
      expiresAt: data.expiresAt || null,
    })
  }, [onLogin])

  const handleGoogleCredential = useCallback(async (credential) => {
    setError('')
    setPortalMismatch(false)
    setLoading(true)
    try {
      if (view === 'invite' && inviteToken) {
        const res = await fetch(`${API_URL}/api/auth/invite/accept`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: inviteToken,
            googleCredential: credential,
            name: inviteName.trim() || undefined,
            rememberMe,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'Could not accept invitation with Google.')
        completeAuthSuccess(data)
        return
      }

      const res = await fetch(`${API_URL}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential, portalMode, rememberMe }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (data.code === 'PORTAL_ROLE_MISMATCH') {
          setPortalMismatch(true)
        }
        throw new Error(data.error || 'Google sign-in failed.')
      }
      completeAuthSuccess(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [view, inviteToken, inviteName, portalMode, rememberMe, completeAuthSuccess])

  // Load Google Identity Services script and render button when client ID is available
  useEffect(() => {
    if (!googleClientId) return
    if (view !== 'signin' && !(view === 'invite' && inviteInfo)) return

    let cancelled = false
    const renderButton = () => {
      if (cancelled || !window.google?.accounts?.id) return
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response) => {
          if (response?.credential) {
            handleGoogleCredential(response.credential)
          }
        },
      })
      const targetEl = view === 'invite' ? inviteGoogleBtnRef.current : googleBtnRef.current
      if (targetEl) {
        targetEl.innerHTML = ''
        window.google.accounts.id.renderButton(targetEl, {
          theme: 'outline',
          size: 'large',
          width: 340,
          text: view === 'invite' ? 'continue_with' : 'signin_with',
          shape: 'pill',
        })
        setGoogleReady(true)
      }
    }

    if (window.google?.accounts?.id) {
      renderButton()
      return () => { cancelled = true }
    }

    const existingScript = document.querySelector('script[data-google-gsi="true"]')
    if (existingScript) {
      existingScript.addEventListener('load', renderButton)
      return () => {
        cancelled = true
        existingScript.removeEventListener('load', renderButton)
      }
    }

    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.dataset.googleGsi = 'true'
    script.onload = renderButton
    document.head.appendChild(script)

    return () => { cancelled = true }
  }, [googleClientId, view, inviteInfo, handleGoogleCredential])

  const handlePasswordLogin = async (e) => {
    e.preventDefault()
    setError('')
    setPortalMismatch(false)
    setLoading(true)

    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
          portalMode,
          rememberMe,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (data.code === 'PORTAL_ROLE_MISMATCH') {
          setPortalMismatch(true)
        }
        throw new Error(data.error || 'Invalid email or password. Please check your credentials and try again.')
      }

      completeAuthSuccess(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleRequestOtp = async (e) => {
    e.preventDefault()
    setError('')
    setPortalMismatch(false)
    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/api/auth/otp/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), portalMode }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not send sign-in code.')
      setOtpSent(true)
      setNotice(data.message || 'Check your inbox for a 6-digit sign-in code.')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyOtp = async (e) => {
    e.preventDefault()
    setError('')
    setPortalMismatch(false)
    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/api/auth/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          code: otpCode.trim(),
          portalMode,
          rememberMe,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (data.code === 'PORTAL_ROLE_MISMATCH') {
          setPortalMismatch(true)
        }
        throw new Error(data.error || 'Invalid or expired sign-in code.')
      }
      completeAuthSuccess(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleForgotSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed to request password reset.')
      setForgotSent(true)
      setNotice(data.message || 'If an active account matches that email, a reset link has been sent.')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleResetSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setError('Password must be at least 8 characters and include both letters and numbers.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, newPassword }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed to reset password.')
      clearAuthQueryParams()
      setResetToken('')
      setResetDone(true)
      setNotice('Password updated successfully! Sign in with your new password.')
      setView('signin')
      setAuthMethod('password')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleInviteSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setError('Password must be at least 8 characters and include both letters and numbers.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/api/auth/invite/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: inviteToken,
          password: newPassword,
          name: inviteName.trim() || undefined,
          rememberMe,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not complete account setup.')
      completeAuthSuccess(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleAdminSetupSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setError('Password must be at least 8 characters and include both letters and numbers.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/api/auth/admin-setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: setupName.trim(),
          email: email.trim(),
          password: newPassword,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not complete Admin Setup.')
      completeAuthSuccess(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleRegisterSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setNotice('')
    if (!registerName.trim()) {
      setError('Full name is required.')
      return
    }
    if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setError('Password must be at least 8 characters and include both letters and numbers.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: registerName.trim(),
          email: email.trim(),
          password: newPassword,
          requestedRole: registerRole,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not complete registration.')
      setRegisterSent(true)
      setNotice(data.message || 'Verification email sent. Please check your inbox.')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const switchPortal = (mode) => {
    setPortalMode(mode)
    setError('')
    setPortalMismatch(false)
  }

  return (
    <div className="min-h-screen bg-[#FDFCF7] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="relative bg-white border border-stone-200 rounded-3xl shadow-xl p-7 sm:p-8">
          {serverConfig.loaded && (
            <span
              className="absolute top-6 right-6 inline-flex h-2.5 w-2.5"
              role="status"
              aria-label={!serverConfig.reachable ? 'API Offline' : !serverConfig.dbConnected ? 'DB Disconnected' : 'Database Online'}
              title={!serverConfig.reachable ? 'API Offline' : !serverConfig.dbConnected ? 'DB Disconnected' : 'Database Online'}
            >
              <span
                className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  !serverConfig.reachable || !serverConfig.dbConnected
                    ? 'bg-rose-400'
                    : 'bg-emerald-400'
                }`}
              />
              <span
                className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                  !serverConfig.reachable || !serverConfig.dbConnected
                    ? 'bg-rose-500'
                    : 'bg-emerald-500'
                }`}
              />
            </span>
          )}
          {/* Header */}
          <div className="text-center mb-6">
            <div className="w-14 h-14 rounded-2xl overflow-hidden mx-auto mb-3.5 shadow-sm border border-stone-200 bg-white flex items-center justify-center">
              <OptimizedImage src={logo} alt="KRAFT YOUR TRIP" loading="eager" disablePlaceholder vercelOptimize={false} className="w-full h-full object-contain p-1" />
            </div>
            <h1 className="text-lg font-black tracking-tight text-stone-900 uppercase">
              KRAFT YOUR TRIP
            </h1>
            <p className="text-[11px] text-stone-500 font-semibold mt-0.5">
              {view === 'invite'
                ? 'Team Invitation — Complete Account Setup'
                : view === 'verify-email'
                  ? 'Email Verification'
                  : view === 'register'
                    ? 'Team Registration — Request Access'
                    : view === 'admin-setup'
                      ? 'First-Time Setup — Create Administrator'
                      : view === 'forgot'
                        ? 'Account Recovery — Reset Password'
                        : view === 'reset'
                          ? 'Set a New Password'
                          : 'Agency Portal — Secure Sign In'}
            </p>
          </div>

          {/* First-Time Admin Bootstrap Banner (only when DB is online and 0 admins exist) */}
          {view === 'signin' && serverConfig.needsAdminSetup && (
            <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-amber-900">First-Time Portal Setup Required</p>
                  <p className="text-[11px] text-amber-800 mt-0.5 leading-snug">
                    No administrator account exists in the database yet. Create the first Admin to unlock the portal.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setView('admin-setup')
                  setError('')
                  setNotice('')
                  setNewPassword('')
                  setConfirmPassword('')
                }}
                className="w-full py-2 px-3 bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-bold rounded-xl transition-colors cursor-pointer"
              >
                Set Up First Admin Account &rarr;
              </button>
            </div>
          )}

          {/* Notice Banner */}
          {notice && !error && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-medium">
              {notice}
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium space-y-2">
              <div className="flex items-start gap-2">
                <svg className="w-4 h-4 shrink-0 text-rose-500 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <div className="flex-1 text-[11px] leading-relaxed">
                  <span className="font-bold block text-rose-800">Authentication Failed</span>
                  {error}
                </div>
              </div>
              {portalMismatch && portalMode === 'admin' && (
                <button
                  type="button"
                  onClick={() => switchPortal('employee')}
                  className="w-full py-1.5 px-3 bg-white border border-rose-200 hover:bg-rose-100/50 text-rose-800 text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Switch to Employee Access &rarr;
                </button>
              )}
            </div>
          )}

          {/* VIEW 1: SIGN IN (with Admin Access vs Employee Access tabs + Segmented Method Pills) */}
          {view === 'signin' && (
            <div className="space-y-5">
              {/* Portal Mode Selector Tabs */}
              <div role="tablist" aria-label="Portal Access Type" className="grid grid-cols-2 gap-1.5 p-1 bg-stone-100 rounded-2xl border border-stone-200/70">
                <button
                  type="button"
                  role="tab"
                  aria-selected={portalMode === 'employee'}
                  onClick={() => switchPortal('employee')}
                  className={`py-2.5 px-3 rounded-xl text-left transition-all cursor-pointer ${
                    portalMode === 'employee'
                      ? 'bg-white text-stone-900 shadow-xs border border-stone-200/80'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  <span className="block text-[11px] font-bold leading-tight">Employee Access</span>
                  <span className="block text-[9px] text-stone-400 font-medium mt-0.5">Operations, Sales &amp; Owner</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={portalMode === 'admin'}
                  onClick={() => switchPortal('admin')}
                  className={`py-2.5 px-3 rounded-xl text-left transition-all cursor-pointer ${
                    portalMode === 'admin'
                      ? 'bg-stone-900 text-white shadow-xs border border-stone-900'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-[11px] font-bold leading-tight">
                    Admin Access
                    <span className={`w-1.5 h-1.5 rounded-full ${portalMode === 'admin' ? 'bg-amber-400' : 'bg-amber-500/50'}`} />
                  </span>
                  <span className={`block text-[9px] font-medium mt-0.5 ${portalMode === 'admin' ? 'text-stone-300' : 'text-stone-400'}`}>
                    Full Control &amp; Team
                  </span>
                </button>
              </div>

              {/* Google Sign-In Option (when configured) */}
              {googleClientId && (
                <div className="space-y-3">
                  <div ref={googleBtnRef} className="flex justify-center min-h-[40px]" />
                  {!googleReady && (
                    <div className="text-center text-[10px] text-stone-400">Loading Google Sign-In...</div>
                  )}
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-stone-200" />
                    <span className="shrink mx-3 text-[10px] font-bold uppercase tracking-wider text-stone-400">or sign in with email</span>
                    <div className="flex-grow border-t border-stone-200" />
                  </div>
                </div>
              )}

              {/* Segmented Auth Method Pills */}
              <div role="group" aria-label="Sign-in Method" className="grid grid-cols-2 gap-1 p-1 bg-stone-100/80 rounded-xl border border-stone-200/60">
                <button
                  type="button"
                  aria-pressed={authMethod === 'password'}
                  onClick={() => {
                    setAuthMethod('password')
                    setError('')
                    setNotice('')
                    setOtpSent(false)
                    setOtpCode('')
                  }}
                  className={`py-1.5 px-3 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    authMethod === 'password'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  Password
                </button>
                <button
                  type="button"
                  aria-pressed={authMethod === 'otp'}
                  onClick={() => {
                    setAuthMethod('otp')
                    setError('')
                    setNotice('')
                    setOtpSent(false)
                    setOtpCode('')
                  }}
                  className={`py-1.5 px-3 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    authMethod === 'otp'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  Email Code (OTP)
                </button>
              </div>

              {authMethod === 'password' ? (
                <form onSubmit={handlePasswordLogin} className="space-y-4">
                  <div>
                    <label htmlFor="portal-email" className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">
                      {portalMode === 'admin' ? 'Admin Email' : 'Work Email'}
                    </label>
                    <input
                      id="portal-email"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value)
                        if (error) setError('')
                      }}
                      placeholder={portalMode === 'admin' ? 'admin@kraftyourtrip.com' : 'you@kraftyourtrip.com'}
                      aria-label={portalMode === 'admin' ? 'Admin Email' : 'Work Email'}
                      className={`w-full bg-stone-50 border ${
                        error ? 'border-rose-400 focus:border-rose-500 ring-1 ring-rose-200 bg-rose-50/20' : 'border-stone-200 focus:border-amber-500'
                      } rounded-xl py-2.5 px-3.5 text-xs text-stone-800 placeholder-stone-400 outline-none focus:ring-1 focus:ring-amber-500 transition-all duration-300`}
                      required
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="portal-password" className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="text-[11px] text-stone-400 hover:text-stone-700 font-semibold px-1 cursor-pointer"
                      >
                        {showPassword ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    <input
                      id="portal-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value)
                        if (error) setError('')
                      }}
                      placeholder="Enter your password"
                      aria-label="Password"
                      className={`w-full bg-stone-50 border ${
                        error ? 'border-rose-400 focus:border-rose-500 ring-1 ring-rose-200 bg-rose-50/20' : 'border-stone-200 focus:border-amber-500'
                      } rounded-xl py-2.5 px-3.5 text-xs text-stone-800 placeholder-stone-400 outline-none focus:ring-1 focus:ring-amber-500 transition-all duration-300`}
                      required
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <label className="inline-flex items-center gap-2 text-stone-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-3.5 h-3.5"
                      />
                      <span>Keep me signed in</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setView('forgot')
                        setError('')
                        setNotice('')
                        setForgotSent(false)
                      }}
                      className="font-semibold text-amber-700 hover:text-amber-800 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className={`w-full py-2.5 text-white text-xs font-bold rounded-xl transition-all duration-300 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
                      portalMode === 'admin'
                        ? 'bg-stone-900 hover:bg-stone-800'
                        : 'bg-amber-600 hover:bg-amber-700'
                    }`}
                  >
                    {loading
                      ? 'Signing in...'
                      : portalMode === 'admin'
                        ? 'Sign In as Administrator'
                        : 'Sign In to Staff Portal'}
                  </button>
                </form>
              ) : (
                <form onSubmit={otpSent ? handleVerifyOtp : handleRequestOtp} className="space-y-4">
                  <div>
                    <label htmlFor="otp-email" className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">
                      {portalMode === 'admin' ? 'Admin Email' : 'Work Email'}
                    </label>
                    <input
                      id="otp-email"
                      type="email"
                      value={email}
                      disabled={otpSent}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={portalMode === 'admin' ? 'admin@kraftyourtrip.com' : 'you@kraftyourtrip.com'}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2.5 px-3.5 text-xs text-stone-800 placeholder-stone-400 outline-none focus:ring-1 focus:ring-amber-500 disabled:opacity-60"
                      required
                    />
                  </div>

                  {otpSent && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="otp-code" className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
                          6-Digit Sign-In Code
                        </label>
                        <button
                          type="button"
                          onClick={() => { setOtpSent(false); setOtpCode(''); setNotice('') }}
                          className="text-[10px] font-semibold text-stone-400 hover:text-stone-700 cursor-pointer"
                        >
                          Change email
                        </button>
                      </div>
                      <input
                        id="otp-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2.5 px-3.5 text-sm font-mono tracking-[0.35em] text-center text-stone-900 outline-none focus:ring-1 focus:ring-amber-500"
                        required
                      />
                    </div>
                  )}

                  <label className="inline-flex items-center gap-2 text-[11px] text-stone-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-3.5 h-3.5"
                    />
                    <span>Keep me signed in (30d)</span>
                  </label>

                  <button
                    type="submit"
                    disabled={loading}
                    className={`w-full py-2.5 text-white text-xs font-bold rounded-xl transition-all shadow-sm disabled:opacity-50 cursor-pointer ${
                      portalMode === 'admin'
                        ? 'bg-stone-900 hover:bg-stone-800'
                        : 'bg-amber-600 hover:bg-amber-700'
                    }`}
                  >
                    {loading ? 'Please wait...' : otpSent ? 'Verify Code & Sign In' : 'Send 6-Digit Sign-In Code'}
                  </button>
                </form>
              )}

              {/* Contextual Helper Footer */}
              <div className="pt-2 border-t border-stone-100 text-center text-[10px] text-stone-400 space-y-1.5">
                <span className="block">
                  {portalMode === 'admin'
                    ? 'Restricted to Administrator accounts'
                    : 'Use your invited team email to sign in'}
                </span>
                {portalMode === 'employee' && (
                  <button
                    type="button"
                    onClick={() => {
                      setView('register')
                      setRegisterSent(false)
                      setError('')
                      setNotice('')
                      setNewPassword('')
                      setConfirmPassword('')
                    }}
                    className="text-[11px] font-bold text-amber-700 hover:text-amber-800 cursor-pointer"
                  >
                    New team member? Register for access &rarr;
                  </button>
                )}
              </div>
            </div>
          )}

          {/* VIEW 2: FIRST-TIME ADMIN SETUP */}
          {view === 'admin-setup' && (
            <form onSubmit={handleAdminSetupSubmit} className="space-y-3.5">
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-[11px] text-stone-600 leading-relaxed">
                Create your Administrator account. This setup locks permanently once created.
              </div>

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                  Administrator Name
                </label>
                <input
                  type="text"
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  placeholder="Agency Owner"
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2 px-3.5 text-xs text-stone-800 outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                  Admin Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@kraftyourtrip.com"
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2 px-3.5 text-xs text-stone-800 outline-none"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
                    Create Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    aria-label={showNewPassword ? 'Hide passwords' : 'Show passwords'}
                    className="text-[11px] text-stone-400 hover:text-stone-700 font-semibold px-1 cursor-pointer"
                  >
                    {showNewPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 characters, letters & numbers"
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2 px-3.5 text-xs text-stone-800 outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                  Confirm Password
                </label>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2 px-3.5 text-xs text-stone-800 outline-none"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold rounded-xl transition-all shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'Creating Admin...' : 'Create Administrator & Sign In'}
              </button>

              <button
                type="button"
                onClick={() => { setView('signin'); setError(''); setNotice('') }}
                className="w-full py-1.5 text-xs font-bold text-stone-500 hover:text-stone-800 cursor-pointer"
              >
                &larr; Back to Sign In
              </button>
            </form>
          )}

          {/* VIEW 3: FORGOT PASSWORD */}
          {view === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <p className="text-xs text-stone-600 leading-relaxed">
                Enter your agency email address and we&apos;ll send a secure link to reset your password.
              </p>
              <div>
                <label htmlFor="forgot-email" className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">
                  Account Email
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@kraftyourtrip.com"
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2.5 px-3.5 text-xs text-stone-800 outline-none focus:ring-1 focus:ring-amber-500"
                  required
                />
              </div>
              {!forgotSent && (
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition-all shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Sending Reset Link...' : 'Send Reset Link'}
                </button>
              )}
              <button
                type="button"
                onClick={() => { setView('signin'); setError(''); setNotice('') }}
                className="w-full py-2 text-xs font-bold text-stone-500 hover:text-stone-800 cursor-pointer"
              >
                &larr; Back to Sign In
              </button>
            </form>
          )}

          {/* VIEW 4: RESET PASSWORD (from email link) */}
          {view === 'reset' && (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
                    New Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    aria-label={showNewPassword ? 'Hide passwords' : 'Show passwords'}
                    className="text-[11px] text-stone-400 hover:text-stone-700 font-semibold px-1 cursor-pointer"
                  >
                    {showNewPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 characters, letters & numbers"
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2.5 px-3.5 text-xs text-stone-800 outline-none focus:ring-1 focus:ring-amber-500"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">
                  Confirm New Password
                </label>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2.5 px-3.5 text-xs text-stone-800 outline-none focus:ring-1 focus:ring-amber-500"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition-all shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'Updating Password...' : 'Update Password'}
              </button>
              {!resetDone && (
                <button
                  type="button"
                  onClick={() => { clearAuthQueryParams(); setView('signin'); setError('') }}
                  className="w-full py-2 text-xs font-bold text-stone-500 hover:text-stone-800 cursor-pointer"
                >
                  Cancel &amp; Return to Sign In
                </button>
              )}
            </form>
          )}

          {/* VIEW 6: SELF-REGISTRATION */}
          {view === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              {!registerSent ? (
                <>
                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-[11px] text-stone-600 leading-relaxed">
                    We&apos;ll send a verification link to your email. Once verified, an administrator will approve your access.
                  </div>
                  <div>
                    <label htmlFor="register-name" className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                      Full Name
                    </label>
                    <input
                      id="register-name"
                      type="text"
                      value={registerName}
                      onChange={(e) => setRegisterName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2.5 px-3.5 text-xs text-stone-800 outline-none focus:ring-1 focus:ring-amber-500"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="register-email" className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                      Work Email
                    </label>
                    <input
                      id="register-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@kraftyourtrip.com"
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2.5 px-3.5 text-xs text-stone-800 outline-none focus:ring-1 focus:ring-amber-500"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="register-role" className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                      Requested Role
                    </label>
                    <select
                      id="register-role"
                      value={registerRole}
                      onChange={(e) => setRegisterRole(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2.5 px-3.5 text-xs text-stone-800 outline-none focus:ring-1 focus:ring-amber-500"
                    >
                      <option value="sales">Sales</option>
                      <option value="operations">Operations</option>
                      <option value="owner">Owner (Read-Only)</option>
                    </select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="register-password" className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        className="text-[11px] text-stone-400 hover:text-stone-700 font-semibold px-1 cursor-pointer"
                      >
                        {showNewPassword ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    <input
                      id="register-password"
                      type={showNewPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 8 characters, letters & numbers"
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2.5 px-3.5 text-xs text-stone-800 outline-none focus:ring-1 focus:ring-amber-500"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="register-confirm-password" className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                      Confirm Password
                    </label>
                    <input
                      id="register-confirm-password"
                      type={showNewPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2.5 px-3.5 text-xs text-stone-800 outline-none focus:ring-1 focus:ring-amber-500"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition-all shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {loading ? 'Sending Verification Link...' : 'Create Account & Verify Email'}
                  </button>
                </>
              ) : (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                  Check your inbox for the verification link. After you verify your email, an administrator will approve your account.
                </div>
              )}
              <button
                type="button"
                onClick={() => { setView('signin'); setError(''); setNotice('') }}
                className="w-full py-2 text-xs font-bold text-stone-500 hover:text-stone-800 cursor-pointer"
              >
                &larr; Back to Sign In
              </button>
            </form>
          )}

          {/* VIEW 7: EMAIL VERIFICATION RESULT */}
          {view === 'verify-email' && (
            <div className="space-y-4">
              {verifyLoading ? (
                <div className="py-8 text-center text-xs text-stone-500">Verifying your email address...</div>
              ) : verifyResult ? (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1.5 leading-relaxed">
                  <p className="font-bold">Email Verified</p>
                  <p>{verifyResult.message}</p>
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  clearAuthQueryParams()
                  setVerifyEmailToken(null)
                  setView('signin')
                  setError('')
                }}
                className="w-full py-2.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          )}

          {/* VIEW 5: ACCEPT INVITATION */}
          {view === 'invite' && (
            <div className="space-y-4">
              {inviteLoading ? (
                <div className="py-8 text-center text-xs text-stone-500">Validating your invitation...</div>
              ) : inviteInfo ? (
                <>
                  <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-stone-900">{inviteInfo.email}</span>
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                        {inviteInfo.role === 'admin' ? 'Administrator' : inviteInfo.role}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-600">
                      Set your password below{googleClientId ? ' or link your Google account' : ''} to activate your portal access.
                    </p>
                  </div>

                  {googleClientId && (
                    <div className="space-y-3">
                      <div ref={inviteGoogleBtnRef} className="flex justify-center min-h-[40px]" />
                      <div className="relative flex items-center py-1">
                        <div className="flex-grow border-t border-stone-200" />
                        <span className="shrink mx-3 text-[10px] font-bold uppercase tracking-wider text-stone-400">or set a password</span>
                        <div className="flex-grow border-t border-stone-200" />
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleInviteSubmit} className="space-y-3.5">
                    <div>
                      <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                        Display Name
                      </label>
                      <input
                        type="text"
                        value={inviteName}
                        onChange={(e) => setInviteName(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2 px-3.5 text-xs text-stone-800 outline-none"
                        required
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
                          Create Password
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                          aria-label={showNewPassword ? 'Hide passwords' : 'Show passwords'}
                          className="text-[11px] text-stone-400 hover:text-stone-700 font-semibold px-1 cursor-pointer"
                        >
                          {showNewPassword ? 'Hide' : 'Show'}
                        </button>
                      </div>
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Min 8 characters, letters & numbers"
                        className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2 px-3.5 text-xs text-stone-800 outline-none"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                        Confirm Password
                      </label>
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-xl py-2 px-3.5 text-xs text-stone-800 outline-none"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition-all shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      {loading ? 'Activating Account...' : 'Activate Account & Sign In'}
                    </button>
                  </form>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => { clearAuthQueryParams(); setInviteToken(''); setView('signin'); setError('') }}
                  className="w-full py-2.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Go to Sign In
                </button>
              )}
            </div>
          )}
        </div>

        <p className="text-center text-[10px] text-stone-400 font-medium mt-6">
          KRAFT YOUR TRIP Agency Portal • Role-Based Access Control
        </p>
      </div>
    </div>
  )
}
