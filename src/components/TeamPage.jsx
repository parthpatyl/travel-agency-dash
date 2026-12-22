import { useState, useEffect, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { validateEmail, validateName } from '../utils/validation'
import OptimizedImage from './OptimizedImage'
import ConfirmDialog from './ConfirmDialog'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const VALID_ROLES = ['admin', 'operations', 'sales', 'owner']

const ROLE_LABELS = {
  admin: 'Administrator',
  operations: 'Operations',
  sales: 'Sales',
  owner: 'Owner',
}

const ROLE_BADGE_STYLES = {
  admin: 'text-stone-900 border-stone-300 bg-stone-100',
  operations: 'text-sky-700 border-sky-200 bg-sky-50/60',
  sales: 'text-emerald-700 border-emerald-200 bg-emerald-50/60',
  owner: 'text-amber-800 border-amber-200 bg-amber-50/60',
}

const AUTH_LABELS = {
  password: 'Password',
  google: 'Google SSO',
  both: 'Password + Google',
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
    return { key: 'suspended', label: 'Suspended', dot: 'bg-rose-500', text: 'text-rose-700' }
  }
  if (user.status === 'invited') {
    return { key: 'invited', label: 'Invite Pending', dot: 'bg-amber-500', text: 'text-amber-700' }
  }
  if (user.status === 'pending_approval') {
    return { key: 'pending_approval', label: 'Pending Approval', dot: 'bg-sky-500', text: 'text-sky-700' }
  }
  if (user.status === 'pending_verification') {
    return { key: 'pending_verification', label: 'Email Unverified', dot: 'bg-stone-400', text: 'text-stone-600' }
  }
  const t = ms(user.last_active_at)
  if (t == null) return { key: 'offline', label: 'Offline', dot: 'bg-stone-400', text: 'text-stone-500' }
  const diff = Math.max(0, now - t)
  if (diff < ONLINE_MS) return { key: 'online', label: 'Online', dot: 'bg-emerald-500', text: 'text-emerald-700' }
  if (diff < AWAY_MS) return { key: 'away', label: 'Away', dot: 'bg-amber-400', text: 'text-amber-700' }
  return { key: 'offline', label: 'Offline', dot: 'bg-stone-400', text: 'text-stone-500' }
}

function formatLastActive(s, now) {
  const t = ms(s)
  if (t == null) return '—'
  const diff = Math.max(0, now - t)
  if (diff < 60_000) return 'Just now'
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)}h ago`
  return new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
}

function formatJoinedDate(s) {
  if (!s) return '—'
  return new Date(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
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
  const [confirmState, setConfirmState] = useState(null)

  // Dense operator filters
  const [searchQuery, setSearchQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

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

  // eslint-disable-next-line react-hooks/purity
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(i)
  }, [])

  const stats = useMemo(() => {
    let online = 0
    let invited = 0
    let suspended = 0
    let activeSessions = 0
    for (const u of users) {
      const st = getStatus(u, now)
      if (st.key === 'online') online++
      if (st.key === 'invited') invited++
      if (st.key === 'suspended') suspended++
      activeSessions += Number(u.active_sessions || 0)
    }
    return { total: users.length, online, invited, suspended, activeSessions }
  }, [users, now])

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false
      const st = getStatus(u, now)
      if (statusFilter !== 'all' && st.key !== statusFilter) return false
      if (q) {
        const matchName = (u.name || '').toLowerCase().includes(q)
        const matchEmail = (u.email || '').toLowerCase().includes(q)
        const matchId = String(u.id || '').includes(q)
        if (!matchName && !matchEmail && !matchId) return false
      }
      return true
    })
  }, [users, searchQuery, roleFilter, statusFilter, now])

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
          setFallbackInviteLink({ name: created.name, email: created.email, url: created.inviteUrl, error: created.emailError || '' })
          addNotification?.(`Account created for ${created.name}. Email unavailable, so copy the invite link shown.`, 'warning')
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
          setFallbackInviteLink({ name: user.name, email: user.email, url: data.inviteUrl, error: data.emailError || '' })
          addNotification?.('Email delivery unavailable, so copy the invite link shown.', 'warning')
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

  const handleApproveUser = async (user) => {
    try {
      const res = await fetch(`${API_URL}/api/users/${user.id}/approve`, {
        method: 'POST',
        headers,
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setUsers(prev => prev.map(u => u.id === user.id ? { ...u, ...data } : u))
        addNotification?.(`${user.name} approved and notified by email`, 'success')
      } else {
        addNotification?.(data.error || 'Could not approve user', 'error')
      }
    } catch {
      addNotification?.('Failed to approve user', 'error')
    }
  }

  const executeToggleStatus = async (user, nextActive) => {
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
        addNotification?.(data.error || 'Failed to update status', 'error')
      }
    } catch {
      addNotification?.('Failed to update status', 'error')
    }
  }

  const handleToggleStatus = async (user) => {
    const currentlyActive = user.is_active !== false && user.status !== 'suspended'
    const nextActive = !currentlyActive
    if (!nextActive) {
      setConfirmState({
        title: `Suspend ${user.name}`,
        message: `Suspend ${user.name}? All of their active sessions will be signed out immediately.`,
        confirmLabel: 'Suspend User',
        onConfirm: async () => {
          setConfirmState(null)
          await executeToggleStatus(user, nextActive)
        },
      })
      return
    }
    await executeToggleStatus(user, nextActive)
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
    const nameCheck = validateName(editing.name || '')
    if (!nameCheck.isValid) {
      addNotification?.(nameCheck.error, 'error')
      return
    }
    const emailCheck = validateEmail(editing.email || '')
    if (!emailCheck.isValid) {
      addNotification?.(emailCheck.error, 'error')
      return
    }
    try {
      const body = {
        name: editing.name.trim(),
        email: editing.email.trim().toLowerCase(),
      }
      if (editing.originalRole !== 'admin') {
        body.role = editing.role
      }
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
        addNotification?.('Team member updated', 'success')
      } else {
        const err = await res.json()
        addNotification?.(err.error || 'Failed to update', 'error')
      }
    } catch {
      addNotification?.('Failed to update user', 'error')
    }
  }

  const handleDelete = (id) => {
    setConfirmState({
      title: 'Delete Team Member',
      message: 'Are you sure you want to delete this user? This action cannot be undone.',
      confirmLabel: 'Delete User',
      onConfirm: async () => {
        setConfirmState(null)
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
      },
    })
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

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-stone-900 tracking-tight">Team Management</h2>
          <p className="text-xs text-stone-500">Invite staff, assign roles, control access status, and manage active sessions.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(!showCreate)}
          className="h-9 px-3.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
        >
          {showCreate ? 'Close Invite Form' : '+ Invite Employee'}
        </button>
      </div>

      {/* Dense KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <div className="bg-white border border-stone-200 rounded-lg p-3">
          <div className="text-[11px] font-medium text-stone-500">Total Members</div>
          <div className="text-lg font-semibold text-stone-900 tabular-nums mt-0.5">{stats.total}</div>
        </div>
        <div className="bg-white border border-stone-200 rounded-lg p-3">
          <div className="text-[11px] font-medium text-stone-500">Online Now</div>
          <div className="text-lg font-semibold text-emerald-700 tabular-nums mt-0.5">{stats.online}</div>
        </div>
        <div className="bg-white border border-stone-200 rounded-lg p-3">
          <div className="text-[11px] font-medium text-stone-500">Pending Invites</div>
          <div className="text-lg font-semibold text-amber-700 tabular-nums mt-0.5">{stats.invited}</div>
        </div>
        <div className="bg-white border border-stone-200 rounded-lg p-3">
          <div className="text-[11px] font-medium text-stone-500">Suspended</div>
          <div className="text-lg font-semibold text-rose-700 tabular-nums mt-0.5">{stats.suspended}</div>
        </div>
        <div className="bg-white border border-stone-200 rounded-lg p-3 col-span-2 sm:col-span-1">
          <div className="text-[11px] font-medium text-stone-500">Active Sessions</div>
          <div className="text-lg font-semibold text-stone-800 tabular-nums mt-0.5">{stats.activeSessions}</div>
        </div>
      </div>

      {/* Fallback Copyable Invite Link Banner */}
      {fallbackInviteLink && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-amber-900">
              Manual Invite Link — {fallbackInviteLink.name} ({fallbackInviteLink.email})
            </p>
            <button
              type="button"
              onClick={() => setFallbackInviteLink(null)}
              className="text-[11px] font-medium text-stone-500 hover:text-stone-800 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          {fallbackInviteLink.error && (
            <p className="text-[11px] text-rose-700 font-medium">
              Email failed: {fallbackInviteLink.error}
            </p>
          )}
          <div className="flex items-center gap-2">
            <code className="flex-1 bg-white px-2.5 py-1.5 rounded border border-amber-200 text-[11px] font-mono truncate">
              {fallbackInviteLink.url}
            </code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(fallbackInviteLink.url)
                addNotification?.('Invite link copied!', 'success')
              }}
              className="h-8 px-3 bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-semibold rounded cursor-pointer shrink-0"
            >
              Copy Link
            </button>
          </div>
        </div>
      )}

      {/* Inline Invite Form */}
      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm text-stone-900">Invite Team Member</h3>
              <p className="text-[11px] text-stone-500">Sends a 48-hour onboarding link so they can set a password or link Google Sign-In.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-stone-600 mb-1">Full Name</label>
              <input
                required
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="Priya Sharma"
                className="w-full h-9 px-3 border border-stone-200 rounded-lg text-xs focus:ring-1 focus:ring-amber-500 focus:border-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-stone-600 mb-1">Work Email</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                placeholder="priya@kraftyourtrip.com"
                className="w-full h-9 px-3 border border-stone-200 rounded-lg text-xs focus:ring-1 focus:ring-amber-500 focus:border-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-stone-600 mb-1">Role</label>
              <select
                value={form.role}
                onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
                className="w-full h-9 px-3 border border-stone-200 rounded-lg text-xs focus:ring-1 focus:ring-amber-500 focus:border-amber-500 outline-none bg-white"
              >
                {VALID_ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r] || r}</option>)}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-stone-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={manualPasswordMode}
                onChange={e => setManualPasswordMode(e.target.checked)}
                className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-3.5 h-3.5"
              />
              <span>Set initial password manually instead of invite link</span>
            </label>

            <button type="submit" className="h-9 px-4 bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer">
              {manualPasswordMode ? 'Create Account' : 'Send Invite Link'}
            </button>
          </div>

          {manualPasswordMode && (
            <div className="max-w-sm">
              <label className="block text-[11px] font-medium text-stone-600 mb-1">Initial Password</label>
              <input
                required
                type="password"
                value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                className="w-full h-9 px-3 border border-stone-200 rounded-lg text-xs focus:ring-1 focus:ring-amber-500 focus:border-amber-500 outline-none"
                placeholder="Min 8 characters, alphanumeric"
              />
            </div>
          )}
        </form>
      )}

      {/* Dense Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-stone-200 rounded-lg p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by name, email, or ID..."
            aria-label="Filter team members"
            className="h-8 w-56 px-2.5 bg-stone-50 border border-stone-200 rounded text-xs text-stone-800 placeholder-stone-400 outline-none focus:border-amber-500"
          />

          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by role">
            <button
              type="button"
              onClick={() => setRoleFilter('all')}
              className={`h-8 px-2.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                roleFilter === 'all'
                  ? 'border-amber-600 text-amber-800 bg-amber-50/60'
                  : 'border-stone-200 text-stone-600 hover:bg-stone-50'
              }`}
            >
              All Roles
            </button>
            {VALID_ROLES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`h-8 px-2.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                  roleFilter === r
                    ? 'border-amber-600 text-amber-800 bg-amber-50/60'
                    : 'border-stone-200 text-stone-600 hover:bg-stone-50'
                }`}
              >
                {ROLE_LABELS[r]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="h-8 px-2.5 bg-stone-50 border border-stone-200 rounded text-[11px] font-medium text-stone-700 outline-none focus:border-amber-500"
          >
            <option value="all">All Statuses</option>
            <option value="online">Online</option>
            <option value="invited">Invite Pending</option>
            <option value="pending_approval">Pending Approval</option>
            <option value="pending_verification">Email Unverified</option>
            <option value="suspended">Suspended</option>
            <option value="offline">Offline</option>
          </select>
          <span className="text-[11px] text-stone-400 tabular-nums pr-1">
            {filteredUsers.length} of {users.length}
          </span>
        </div>
      </div>

      {/* Dense Operator Table */}
      <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-medium text-stone-500">
                <th className="px-3 py-2 w-16">ID</th>
                <th className="px-3 py-2">Member</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Auth</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Sessions</th>
                <th className="px-3 py-2 text-right">Last Active</th>
                <th className="px-3 py-2 text-right">Joined</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-xs">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="px-3 py-2.5"><div className="h-3 w-8 bg-stone-100 rounded" /></td>
                    <td className="px-3 py-2.5"><div className="h-3 w-36 bg-stone-100 rounded" /></td>
                    <td className="px-3 py-2.5"><div className="h-4 w-20 bg-stone-100 rounded" /></td>
                    <td className="px-3 py-2.5"><div className="h-3 w-16 bg-stone-100 rounded" /></td>
                    <td className="px-3 py-2.5"><div className="h-3 w-20 bg-stone-100 rounded" /></td>
                    <td className="px-3 py-2.5"><div className="h-3 w-6 bg-stone-100 rounded ml-auto" /></td>
                    <td className="px-3 py-2.5"><div className="h-3 w-14 bg-stone-100 rounded ml-auto" /></td>
                    <td className="px-3 py-2.5"><div className="h-3 w-20 bg-stone-100 rounded ml-auto" /></td>
                    <td className="px-3 py-2.5"><div className="h-3 w-24 bg-stone-100 rounded ml-auto" /></td>
                  </tr>
                ))
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-xs text-stone-400">
                    No team members match the current filters.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('')
                        setRoleFilter('all')
                        setStatusFilter('all')
                      }}
                      className="text-amber-700 font-semibold hover:underline cursor-pointer"
                    >
                      Clear filters
                    </button>
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const status = getStatus(user, now)
                  const isSelf = currentUser?.id === user.id
                  const isSuspended = user.is_active === false || user.status === 'suspended'
                  const isInvited = user.status === 'invited' && !isSuspended
                  const isPendingApproval = (user.status === 'pending_approval' || user.status === 'pending_verification') && !isSuspended
                  const isEditing = editing?.id === user.id
                  const activeSessions = Number(user.active_sessions || 0)

                  return (
                    <tr
                      key={user.id}
                      className={`transition-colors duration-75 ${
                        isEditing
                          ? 'bg-amber-50/40 border-l-2 border-l-amber-600'
                          : isSuspended
                            ? 'bg-stone-50/50 text-stone-400 hover:bg-stone-100/60'
                            : 'hover:bg-stone-50'
                      }`}
                    >
                      <td className="px-3 py-2 font-mono tabular-nums text-[11px] text-stone-400">
                        #{String(user.id).padStart(3, '0')}
                      </td>

                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-md bg-stone-100 border border-stone-200 flex items-center justify-center text-[11px] font-semibold text-stone-700 overflow-hidden shrink-0">
                            {user.avatar_url ? (
                              <OptimizedImage src={user.avatar_url} alt="" width={128} sizes="28px" className="w-full h-full object-cover" />
                            ) : (
                              (user.name?.charAt(0) || '?').toUpperCase()
                            )}
                          </div>
                          {isEditing ? (
                            <div className="flex flex-col gap-1 min-w-[180px]">
                              <input
                                type="text"
                                value={editing.name}
                                onChange={e => setEditing({ ...editing, name: e.target.value })}
                                aria-label={`Edit name for ${user.name}`}
                                className="h-7 px-2 border border-stone-300 rounded text-xs bg-white outline-none focus:border-amber-500"
                              />
                              <input
                                type="email"
                                value={editing.email}
                                onChange={e => setEditing({ ...editing, email: e.target.value })}
                                aria-label={`Edit email for ${user.name}`}
                                className="h-7 px-2 border border-stone-300 rounded text-[11px] bg-white outline-none focus:border-amber-500"
                              />
                            </div>
                          ) : (
                            <div className="min-w-0">
                              <div className="font-medium text-stone-900 truncate">
                                {user.name}
                                {isSelf && <span className="ml-1.5 text-[10px] font-medium text-amber-700">(you)</span>}
                              </div>
                              <div className="text-[11px] text-stone-500 truncate">{user.email}</div>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-2">
                        {isEditing && user.role !== 'admin' ? (
                          <select
                            value={editing.role}
                            onChange={e => setEditing({ ...editing, role: e.target.value })}
                            aria-label={`Edit role for ${user.name}`}
                            className="h-7 px-2 border border-stone-300 rounded text-xs bg-white outline-none focus:border-amber-500"
                          >
                            {VALID_ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r] || r}</option>)}
                          </select>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-medium ${ROLE_BADGE_STYLES[user.role] || 'text-stone-600 border-stone-200 bg-stone-50'}`}>
                              {ROLE_LABELS[user.role] || user.role}
                            </span>
                            {user.role === 'admin' && (
                              <span className="text-[10px] text-stone-400 font-medium" title="Administrator role is immutable with full access">
                                Full Access
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2 text-[11px] text-stone-600 whitespace-nowrap">
                        {AUTH_LABELS[user.auth_provider] || 'Password'}
                      </td>

                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${status.text}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                          {status.label}
                        </span>
                      </td>

                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px] text-stone-700">
                        {activeSessions}
                      </td>

                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px] text-stone-500 whitespace-nowrap">
                        {formatLastActive(user.last_active_at, now)}
                      </td>

                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px] text-stone-400 whitespace-nowrap">
                        {formatJoinedDate(user.created_at)}
                      </td>

                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleUpdate(user.id)}
                              className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditing(null)}
                              className="text-[11px] text-stone-500 hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setEditing({
                                id: user.id,
                                name: user.name,
                                email: user.email,
                                role: user.role,
                                originalRole: user.role,
                                avatar_url: user.avatar_url,
                              })}
                              className="font-medium text-amber-700 hover:underline cursor-pointer"
                            >
                              Edit
                            </button>

                            {isInvited && (
                              <button
                                type="button"
                                onClick={() => handleResendInvite(user)}
                                className="font-medium text-sky-700 hover:underline cursor-pointer"
                              >
                                Resend
                              </button>
                            )}

                            {isPendingApproval && (
                              <button
                                type="button"
                                onClick={() => handleApproveUser(user)}
                                className="font-medium text-emerald-700 hover:underline cursor-pointer"
                              >
                                Approve
                              </button>
                            )}

                            {!isSelf && user.role !== 'admin' && (
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(user)}
                                className={`font-medium hover:underline cursor-pointer ${isSuspended ? 'text-emerald-700' : 'text-stone-600'}`}
                              >
                                {isSuspended ? 'Reactivate' : 'Suspend'}
                              </button>
                            )}

                            {!isSelf && activeSessions > 0 && (
                              <button
                                type="button"
                                onClick={() => handleRevokeSessions(user)}
                                className="font-medium text-stone-500 hover:text-stone-800 hover:underline cursor-pointer"
                                title="Force sign out all active devices"
                              >
                                Sign Out
                              </button>
                            )}

                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => {
                                  setResetModal({ id: user.id, name: user.name })
                                  setResetForm({ password: '', confirmPassword: '' })
                                  setResetError('')
                                }}
                                className="font-medium text-stone-500 hover:text-stone-800 hover:underline cursor-pointer"
                              >
                                Reset
                              </button>
                            )}

                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => handleDelete(user.id)}
                                className="font-medium text-stone-400 hover:text-rose-600 hover:underline cursor-pointer"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {resetModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-md animate-fade-in" role="dialog" aria-modal="true">
          <div className="relative w-full max-w-sm bg-white border border-stone-200 rounded-xl shadow-2xl p-5 space-y-4">
            <div>
              <h3 className="font-semibold text-sm text-stone-900">Reset Password</h3>
              <p className="text-[11px] text-stone-500">Set a new password for <span className="font-semibold text-stone-700">{resetModal.name}</span>. Existing sessions will be signed out.</p>
            </div>

            {resetError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-[11px] rounded-lg font-medium">
                {resetError}
              </div>
            )}

            <form onSubmit={handleResetPasswordSubmit} className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-stone-600 mb-1">New Password</label>
                <input
                  required
                  type={showPasswords ? 'text' : 'password'}
                  value={resetForm.password}
                  onChange={e => setResetForm(f => ({ ...f, password: e.target.value }))}
                  className="w-full h-9 px-3 border border-stone-200 rounded-lg text-xs focus:ring-1 focus:ring-amber-500 focus:border-amber-500 outline-none"
                  placeholder="Min 8 characters, alphanumeric"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-stone-600 mb-1">Confirm Password</label>
                <input
                  required
                  type={showPasswords ? 'text' : 'password'}
                  value={resetForm.confirmPassword}
                  onChange={e => setResetForm(f => ({ ...f, confirmPassword: e.target.value }))}
                  className="w-full h-9 px-3 border border-stone-200 rounded-lg text-xs focus:ring-1 focus:ring-amber-500 focus:border-amber-500 outline-none"
                  placeholder="Re-enter password"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-[11px] text-stone-500 select-none cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPasswords}
                  onChange={e => setShowPasswords(e.target.checked)}
                  className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-3.5 h-3.5"
                />
                <span>Show passwords</span>
              </label>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetModal(null)}
                  className="h-8 px-3 border border-stone-200 text-stone-600 hover:bg-stone-50 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-8 px-3.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        onConfirm={confirmState?.onConfirm}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  )
}
