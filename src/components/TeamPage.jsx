import { useState, useEffect, useCallback } from 'react'
import { validateEmail, validateName } from '../utils/validation'
import OptimizedImage from './OptimizedImage'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const VALID_ROLES = ['admin', 'operations', 'sales', 'owner']

const ROLE_COLORS = {
  admin: 'bg-purple-50 text-purple-700 border-purple-200',
  operations: 'bg-blue-50 text-blue-700 border-blue-200',
  sales: 'bg-green-50 text-green-700 border-green-200',
  owner: 'bg-amber-50 text-amber-700 border-amber-200',
}

const ROLE_BG = {
  admin: 'from-purple-500 to-purple-600',
  operations: 'from-blue-500 to-blue-600',
  sales: 'from-emerald-500 to-emerald-600',
  owner: 'from-amber-500 to-orange-500',
}

const ONLINE_MS = 5 * 60_000
const AWAY_MS = 30 * 60_000

function ms(s) {
  if (s == null) return null
  const t = typeof s === 'number' ? s : new Date(s).getTime()
  return Number.isFinite(t) ? t : null
}

function getStatus(user, now) {
  if (user.is_active === false || user.status === 'suspended') {
    return { label: 'Suspended', dot: 'bg-rose-500', color: 'bg-rose-100 text-rose-700' }
  }
  if (user.status === 'invited') {
    return { label: 'Invite Pending', dot: 'bg-amber-500', color: 'bg-amber-100 text-amber-800' }
  }
  const t = ms(user.last_active_at)
  if (t == null) return { label: 'Offline', dot: 'bg-stone-400', color: 'bg-stone-100 text-stone-500' }
  const diff = Math.max(0, now - t)
  if (diff < ONLINE_MS) return { label: 'Online', dot: 'bg-emerald-500', color: 'bg-emerald-100 text-emerald-700' }
  if (diff < AWAY_MS) return { label: 'Away', dot: 'bg-amber-400', color: 'bg-amber-100 text-amber-700' }
  return { label: 'Offline', dot: 'bg-stone-400', color: 'bg-stone-100 text-stone-500' }
}

function formatLastActive(s, now) {
  const t = ms(s)
  if (t == null) return ''
  const diff = Math.max(0, now - t)
  if (diff < 60_000) return 'Just now'
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)}h ago`
  return new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
}

export default function TeamPage({ addNotification, token, user: currentUser }) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [editing, setEditing] = useState(null)
  const [manualPasswordMode, setManualPasswordMode] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'operations', avatar_url: '' })
  const [fallbackInviteLink, setFallbackInviteLink] = useState(null)
  const [resetModal, setResetModal] = useState(null)
  const [resetForm, setResetForm] = useState({ password: '', confirmPassword: '' })
  const [resetError, setResetError] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
  }

  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/users`, { headers })
      if (res.ok) {
        setUsers(await res.json())
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  useEffect(() => { fetchUsers() }, [fetchUsers]) // eslint-disable-line react-hooks/set-state-in-effect

  // Live ticker — re-renders every 30s so status labels re-evaluate against now()
  // eslint-disable-next-line react-hooks/purity
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(i)
  }, [])

  const handleCreate = async (e) => {
    e.preventDefault()
    const nameCheck = validateName(form.name)
    if (!nameCheck.isValid) {
      addNotification?.(nameCheck.error, 'error')
      return
    }
    const emailCheck = validateEmail(form.email)
    if (!emailCheck.isValid) {
      addNotification?.(emailCheck.error, 'error')
      return
    }
    if (manualPasswordMode) {
      if (form.password.length < 8) {
        addNotification?.('Password must be at least 8 characters', 'error')
        return
      }
      if (!/[a-zA-Z]/.test(form.password) || !/[0-9]/.test(form.password)) {
        addNotification?.('Password must contain both letters and numbers (alphanumeric)', 'error')
        return
      }
    }

    const payload = {
      name: form.name,
      email: form.email,
      role: form.role,
      avatar_url: form.avatar_url,
      mode: manualPasswordMode ? 'password' : 'invite',
      ...(manualPasswordMode ? { password: form.password } : {}),
    }

    try {
      const res = await fetch(`${API_URL}/api/users`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      })
      if (res.ok) {
        const created = await res.json()
        setUsers(prev => [created, ...prev])
        setShowCreate(false)
        setManualPasswordMode(false)
        setForm({ name: '', email: '', password: '', role: 'operations', avatar_url: '' })

        if (created.inviteUrl) {
          setFallbackInviteLink({ name: created.name, email: created.email, url: created.inviteUrl })
          addNotification?.(`Account created for ${created.name}. Email unavailable — copy the invite link shown.`, 'warning')
        } else if (payload.mode === 'invite') {
          addNotification?.(`Invitation sent to ${created.email}`, 'success')
        } else {
          addNotification?.('Employee added successfully', 'success')
        }
      } else {
        const err = await res.json()
        addNotification?.(err.error || 'Failed to invite employee', 'error')
      }
    } catch {
      addNotification?.('Failed to add employee', 'error')
    }
  }

  const handleResendInvite = async (user) => {
    try {
      const res = await fetch(`${API_URL}/api/users/${user.id}/resend-invite`, {
        method: 'POST',
        headers,
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        if (data.inviteUrl) {
          setFallbackInviteLink({ name: user.name, email: user.email, url: data.inviteUrl })
          addNotification?.('Email delivery unavailable — copy the invite link shown.', 'warning')
        } else {
          addNotification?.(`Invitation resent to ${user.email}`, 'success')
        }
      } else {
        addNotification?.(data.error || 'Could not resend invitation', 'error')
      }
    } catch {
      addNotification?.('Failed to resend invitation', 'error')
    }
  }

  const handleToggleStatus = async (user) => {
    const currentlyActive = user.is_active !== false && user.status !== 'suspended'
    const nextActive = !currentlyActive
    const verb = nextActive ? 'reactivate' : 'suspend'
    if (!nextActive && !confirm(`Suspend ${user.name}? All of their active sessions will be signed out immediately.`)) {
      return
    }
    try {
      const res = await fetch(`${API_URL}/api/users/${user.id}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ isActive: nextActive }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setUsers(prev => prev.map(u => u.id === user.id ? { ...u, ...data } : u))
        addNotification?.(`${user.name} ${nextActive ? 'reactivated' : 'suspended'}`, nextActive ? 'success' : 'info')
      } else {
        addNotification?.(data.error || `Failed to ${verb} user`, 'error')
      }
    } catch {
      addNotification?.(`Failed to ${verb} user`, 'error')
    }
  }

  const handleRevokeSessions = async (user) => {
    try {
      const res = await fetch(`${API_URL}/api/users/${user.id}/revoke-sessions`, {
        method: 'POST',
        headers,
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setUsers(prev => prev.map(u => u.id === user.id ? { ...u, active_sessions: 0 } : u))
        addNotification?.(`Signed out all devices for ${user.name}`, 'info')
      } else {
        addNotification?.(data.error || 'Failed to revoke sessions', 'error')
      }
    } catch {
      addNotification?.('Failed to revoke sessions', 'error')
    }
  }

  const handleUpdate = async (id) => {
    try {
      const body = { role: editing.role }
      if (editing.name?.trim()) body.name = editing.name
      if (editing.avatar_url !== undefined) body.avatar_url = editing.avatar_url
      const res = await fetch(`${API_URL}/api/users/${id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(body)
      })
      if (res.ok) {
        const updated = await res.json()
        setUsers(prev => prev.map(u => u.id === id ? { ...u, ...updated } : u))
        setEditing(null)
        addNotification?.('User updated', 'success')
      } else {
        const err = await res.json()
        addNotification?.(err.error || 'Failed to update', 'error')
      }
    } catch {
      addNotification?.('Failed to update user', 'error')
    }
  }

  const handleDelete = async (id) => {
    if (!confirm('Are you sure you want to delete this user?')) return
    try {
      const res = await fetch(`${API_URL}/api/users/${id}`, {
        method: 'DELETE',
        headers
      })
      if (res.ok) {
        setUsers(prev => prev.filter(u => u.id !== id))
        addNotification?.('User deleted', 'info')
      } else {
        const err = await res.json()
        addNotification?.(err.error || 'Failed to delete', 'error')
      }
    } catch {
      addNotification?.('Failed to delete user', 'error')
    }
  }

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault()
    setResetError('')

    const { password, confirmPassword } = resetForm

    if (!password) {
      setResetError('Password is required')
      return
    }
    if (password.length < 8) {
      setResetError('Password must be at least 8 characters')
      return
    }
    if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      setResetError('Password must contain both letters and numbers (alphanumeric)')
      return
    }
    if (password !== confirmPassword) {
      setResetError('Passwords do not match')
      return
    }

    try {
      const res = await fetch(`${API_URL}/api/users/${resetModal.id}/reset-password`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ password })
      })
      if (res.ok) {
        setUsers(prev => prev.map(u => u.id === resetModal.id ? { ...u, active_sessions: 0, status: u.is_active === false ? 'suspended' : 'active' } : u))
        addNotification?.(`Password reset and sessions cleared for ${resetModal.name}`, 'success')
        setResetModal(null)
        setResetForm({ password: '', confirmPassword: '' })
      } else {
        const err = await res.json()
        setResetError(err.error || 'Failed to reset password')
      }
    } catch {
      setResetError('Failed to reset password')
    }
  }

  if (loading) return <div className="text-stone-400 text-sm p-8">Loading team...</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-stone-900 tracking-tight">Team Management</h2>
          <p className="text-xs text-stone-400">Invite staff, assign roles, control access status, and manage active sessions.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowCreate(!showCreate)}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            {showCreate ? 'Cancel' : '+ Invite Employee'}
          </button>
        </div>
      </div>

      {fallbackInviteLink && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-amber-900">
              Manual Invite Link for {fallbackInviteLink.name} ({fallbackInviteLink.email})
            </p>
            <button
              onClick={() => setFallbackInviteLink(null)}
              className="text-[10px] font-bold text-stone-500 hover:text-stone-700 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <p className="text-[11px] text-amber-800">
            SMTP email delivery is not active, so share this 48-hour setup link directly with your team member:
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 bg-white px-3 py-1.5 rounded-lg border border-amber-200 text-[11px] font-mono truncate">
              {fallbackInviteLink.url}
            </code>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(fallbackInviteLink.url)
                addNotification?.('Invite link copied!', 'success')
              }}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold rounded-lg cursor-pointer"
            >
              Copy Link
            </button>
          </div>
        </div>
      )}

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-stone-800">Invite Team Member</h3>
              <p className="text-[11px] text-stone-400">They will receive an invite link to set their own password or link Google Sign-In.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="text-[10px] font-bold text-stone-400 uppercase tracking-wide">Name</label>
              <input
                required
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="Priya Sharma"
                className="w-full mt-1 px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-300 focus:border-amber-400 outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-stone-400 uppercase tracking-wide">Work Email</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                placeholder="priya@kraftyourtrip.com"
                className="w-full mt-1 px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-300 focus:border-amber-400 outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-stone-400 uppercase tracking-wide">Role</label>
              <select
                value={form.role}
                onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
                className="w-full mt-1 px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-300 focus:border-amber-400 outline-none"
              >
                {VALID_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <label className="inline-flex items-center gap-2 text-[11px] text-stone-500 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={manualPasswordMode}
                onChange={e => setManualPasswordMode(e.target.checked)}
                className="rounded border-stone-300 text-amber-500 focus:ring-amber-500 w-3.5 h-3.5"
              />
              <span>Set initial password manually instead of sending an invite link</span>
            </label>

            {manualPasswordMode && (
              <div className="max-w-sm">
                <label className="text-[10px] font-bold text-stone-400 uppercase tracking-wide">Initial Password</label>
                <input
                  required
                  type="password"
                  value={form.password}
                  onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                  className="w-full mt-1 px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-300 focus:border-amber-400 outline-none"
                  placeholder="Min 8 characters, alphanumeric"
                />
              </div>
            )}
          </div>

          <button type="submit" className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer">
            {manualPasswordMode ? 'Create Account' : 'Send Invite Link'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {users.map(user => {
          const status = getStatus(user, now)
          const isSelf = currentUser?.id === user.id
          const isSuspended = user.is_active === false || user.status === 'suspended'
          const isInvited = user.status === 'invited' && !isSuspended
          const activeSessions = Number(user.active_sessions || 0)

          return (
            <div
              key={user.id}
              className={`bg-white border ${isSuspended ? 'border-rose-200 opacity-85' : 'border-stone-200'} rounded-2xl overflow-hidden hover:shadow-md transition-shadow`}
            >
              {/* Card top — gradient header with avatar */}
              <div className={`bg-gradient-to-r ${isSuspended ? 'from-stone-500 to-stone-600' : (ROLE_BG[user.role] || 'from-stone-500 to-stone-600')} p-5 flex items-center gap-4`}>
                <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur flex items-center justify-center text-white font-bold text-lg overflow-hidden shrink-0 ring-2 ring-white/30">
                  {user.avatar_url ? (
                    <OptimizedImage src={user.avatar_url} alt="" width={320} sizes="48px" className="w-full h-full object-cover" />
                  ) : (
                    user.name?.charAt(0) || '?'
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-white font-bold text-sm truncate">{user.name}{isSelf && <span className="text-white/60 text-[10px] ml-1">(you)</span>}</h3>
                  <p className="text-white/70 text-[10px] truncate">{user.email || 'info@kraftyourtrip.com'}</p>
                </div>
              </div>

              {/* Card body */}
              <div className="p-4 space-y-3">
                {/* Role + Status row */}
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 text-[9px] font-bold uppercase px-2 py-0.5 rounded border ${ROLE_COLORS[user.role] || 'bg-stone-100 text-stone-600'}`}>
                    {user.role}
                  </span>
                  <span className={`inline-flex items-center gap-1.5 text-[10px] font-medium px-2 py-0.5 rounded-full ${status.color || 'bg-stone-100 text-stone-500'}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                    {status.label}
                  </span>
                </div>

                {/* Activity & Active Sessions */}
                <div className="flex items-center justify-between text-[10px] text-stone-400">
                  <span>
                    {user.last_active_at ? (
                      <>Last active <span className="font-medium text-stone-500">{formatLastActive(user.last_active_at, now)}</span></>
                    ) : isInvited ? (
                      'Awaiting invite acceptance'
                    ) : (
                      'No activity yet'
                    )}
                  </span>
                  {activeSessions > 0 && (
                    <span className="font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                      {activeSessions} {activeSessions === 1 ? 'session' : 'sessions'}
                    </span>
                  )}
                </div>

                {/* Created date */}
                <div className="text-[10px] text-stone-300">
                  Joined {user.created_at ? new Date(user.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                </div>

                {/* Actions */}
                <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  {editing?.id === user.id ? (
                    <div className="flex items-center gap-2 w-full">
                      <select
                        value={editing.role}
                        onChange={e => setEditing({ ...editing, role: e.target.value })}
                        className="flex-1 px-2 py-1.5 border border-stone-200 rounded-lg text-xs"
                      >
                        {VALID_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                      <button onClick={() => handleUpdate(user.id)} className="text-xs font-bold text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer">Save</button>
                      <button onClick={() => setEditing(null)} className="text-xs text-stone-400 hover:text-stone-600 hover:underline cursor-pointer">Cancel</button>
                    </div>
                  ) : (
                    <>
                      <button
                        onClick={() => setEditing({ id: user.id, name: user.name, role: user.role, avatar_url: user.avatar_url })}
                        className="text-xs font-semibold text-amber-600 hover:text-amber-700 hover:underline transition-colors cursor-pointer py-0.5"
                      >
                        Edit
                      </button>

                      {isInvited && (
                        <button
                          onClick={() => handleResendInvite(user)}
                          className="text-xs font-semibold text-sky-600 hover:text-sky-700 hover:underline transition-colors cursor-pointer py-0.5"
                        >
                          Resend Invite
                        </button>
                      )}

                      {!isSelf && (
                        <button
                          onClick={() => handleToggleStatus(user)}
                          className={`text-xs font-medium hover:underline transition-colors cursor-pointer py-0.5 ${isSuspended ? 'text-emerald-600 hover:text-emerald-700' : 'text-amber-700 hover:text-amber-800'}`}
                        >
                          {isSuspended ? 'Reactivate' : 'Suspend'}
                        </button>
                      )}

                      {!isSelf && activeSessions > 0 && (
                        <button
                          onClick={() => handleRevokeSessions(user)}
                          className="text-xs font-medium text-stone-500 hover:text-stone-800 hover:underline transition-colors cursor-pointer py-0.5"
                          title="Force sign out all active devices"
                        >
                          Sign Out Devices
                        </button>
                      )}

                      {!isSelf && (
                        <button
                          onClick={() => {
                            setResetModal({ id: user.id, name: user.name })
                            setResetForm({ password: '', confirmPassword: '' })
                            setResetError('')
                          }}
                          className="text-xs font-medium text-stone-500 hover:text-stone-800 hover:underline transition-colors cursor-pointer py-0.5"
                          title="Reset employee password"
                        >
                          Reset Password
                        </button>
                      )}

                      {!isSelf && (
                        <button
                          onClick={() => handleDelete(user.id)}
                          className="text-xs font-semibold text-stone-400 hover:text-rose-600 hover:underline transition-colors ml-auto cursor-pointer py-0.5"
                        >
                          Delete
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {users.length === 0 && (
        <div className="text-center py-12 text-stone-400 text-xs">No users found. Invite a team member to get started.</div>
      )}

      {resetModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-md animate-fade-in">
          <div className="relative w-full max-w-sm bg-white border border-stone-200 rounded-2xl shadow-2xl p-5 space-y-4">
            <div>
              <h3 className="font-bold text-sm text-stone-900">Reset Password</h3>
              <p className="text-[11px] text-stone-400">Set a new secure password for <span className="font-semibold text-stone-700">{resetModal.name}</span>. Existing sessions will be signed out.</p>
            </div>

            {resetError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-[11px] rounded-xl font-medium">
                {resetError}
              </div>
            )}

            <form onSubmit={handleResetPasswordSubmit} className="space-y-3.5">
              <div>
                <label className="text-[9px] font-bold text-stone-400 uppercase tracking-wide">New Password</label>
                <input
                  required
                  type={showPasswords ? 'text' : 'password'}
                  value={resetForm.password}
                  onChange={e => setResetForm(f => ({ ...f, password: e.target.value }))}
                  className="w-full mt-1 px-3 py-1.5 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-300 focus:border-amber-400 outline-none"
                  placeholder="Min 8 characters, alphanumeric"
                />
              </div>

              <div>
                <label className="text-[9px] font-bold text-stone-400 uppercase tracking-wide">Confirm Password</label>
                <input
                  required
                  type={showPasswords ? 'text' : 'password'}
                  value={resetForm.confirmPassword}
                  onChange={e => setResetForm(f => ({ ...f, confirmPassword: e.target.value }))}
                  className="w-full mt-1 px-3 py-1.5 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-300 focus:border-amber-400 outline-none"
                  placeholder="Re-enter password"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  id="show-passwords"
                  checked={showPasswords}
                  onChange={e => setShowPasswords(e.target.checked)}
                  className="rounded border-stone-300 text-amber-500 focus:ring-amber-500 w-3.5 h-3.5"
                />
                <label htmlFor="show-passwords" className="text-[10px] text-stone-400 select-none">
                  Show passwords
                </label>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetModal(null)}
                  className="px-3.5 py-1.5 border border-stone-200 text-stone-400 hover:bg-stone-50 text-[11px] font-bold rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold rounded-xl transition-colors shadow-sm"
                >
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
