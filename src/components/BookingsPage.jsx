import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { roleHas } from '../utils/permissions'
import ReadOnlyBanner from './ReadOnlyBanner'
import { validateEmail, validatePhone, validateName, validatePrice, validateGuests } from '../utils/validation'
import { formatCurrency } from '../utils/currency'
import TravellersSelector from './TravellersSelector'
import { syncChildAges, formatChildAgeLabel } from '../utils/travellers'
import useModalFocusTrap from '../utils/useModalFocusTrap'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import useIsWideScreen from '../hooks/useIsWideScreen'

const MONTHS_MAP = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
}

export function parseDateToInputFormat(dateStr) {
  if (!dateStr) return ''
  const raw = String(dateStr).trim()
  if (!raw) return ''

  // Direct ISO YYYY-MM-DD (or ISO timestamp prefix) — avoid UTC/timezone shift
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/)
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`
  }

  // Parse "10 Jan 2027" / "10-Jan-2027" / "10 January 2027" before Date.parse so UTC never shifts -1 day
  const dmyTextMatch = raw.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,})[\s-]+(\d{4})$/)
  if (dmyTextMatch) {
    const day = dmyTextMatch[1].padStart(2, '0')
    const month = MONTHS_MAP[dmyTextMatch[2].slice(0, 3).toLowerCase()]
    const year = dmyTextMatch[3]
    if (month && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`
    }
  }

  // Parse "DD/MM/YYYY"
  const slashMatch = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (slashMatch) {
    const day = slashMatch[1].padStart(2, '0')
    const month = slashMatch[2].padStart(2, '0')
    const year = slashMatch[3]
    return `${year}-${month}-${day}`
  }

  const parsed = Date.parse(raw)
  if (isNaN(parsed)) return ''
  const dateObj = new Date(parsed)
  const y = dateObj.getFullYear()
  const m = String(dateObj.getMonth() + 1).padStart(2, '0')
  const d = String(dateObj.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const formatUSD = (price) => price != null ? `$${Number(price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''

const BOOKING_STATUS_OPTIONS = ['Pending', 'Quote Sent', 'Deposit Paid', 'Confirmed', 'In Progress', 'Paid', 'Completed', 'Cancelled']
const SLOT_CONSUMING_STATUSES = new Set(['Confirmed', 'Deposit Paid', 'In Progress', 'Paid', 'Completed'])

const BOOKING_STATUS_COLORS = {
  'Pending': 'bg-amber-50 text-amber-700 border-amber-200',
  'Quote Sent': 'bg-sky-50 text-sky-700 border-sky-200',
  'Deposit Paid': 'bg-teal-50 text-teal-700 border-teal-200',
  'Confirmed': 'bg-blue-50 text-blue-700 border-blue-200',
  'In Progress': 'bg-purple-50 text-purple-700 border-purple-200',
  'Paid': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Completed': 'bg-emerald-100 text-emerald-800 border-emerald-300',
  'Cancelled': 'bg-stone-100 text-stone-500 border-stone-200',
}

const defaultProgress = {
  quoteSent: true,
  depositPaid: false,
  flightsConfirmed: false,
  finalPayment: false
};

const timelineSteps = [
  { key: 'quoteSent', step: 'Quote Sent', defaultDate: 'Date of inquiry' },
  { key: 'depositPaid', step: 'Deposit Paid', getSubtitle: (progress) => progress.depositPaid ? 'Confirmed' : 'Awaiting' },
  { key: 'flightsConfirmed', step: 'Flights Confirmed', getSubtitle: (progress) => progress.flightsConfirmed ? 'PNR Assigned' : 'Awaiting payment' },
  { key: 'finalPayment', step: 'Final Payment', getSubtitle: (progress) => progress.finalPayment ? 'Completed' : 'Awaiting' }
];

export default function BookingsPage({ 
  bookings = [], 
  setBookings, 
  clients = [], 
  setClients, 
  packages = [], 
  settings, 
  addNotification,
  bookingDraft,
  setBookingDraft,
  initialSelectedBookingId,
  onSelectBooking,
  user = { role: 'admin' },
  token
}) {
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 250)
  const isWideScreen = useIsWideScreen(1440)
  const searchInputRef = useRef(null)
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedBooking, setSelectedBooking] = useState(null)
  const [showAddForm, setShowAddForm] = useState(false)
  
  // Edit & Delete States
  const [editBookingObj, setEditBookingObj] = useState(null)
  const [showEditModal, setShowEditModal] = useState(false)
  const addBookingModalRef = useModalFocusTrap(showAddForm)
  const editBookingModalRef = useModalFocusTrap(showEditModal)
  const [bookingToDelete, setBookingToDelete] = useState(null)
  const [pendingApprovalBookings, setPendingApprovalBookings] = useState(new Set())
  const [showContactAccordion, setShowContactAccordion] = useState(true)

  // Cancellation Reason Prompt State
  const [cancellationModal, setCancellationModal] = useState({
    isOpen: false,
    booking: null,
    reason: 'Price too high / Budget constraints',
    customReason: ''
  })
  const [editCancellationReason, setEditCancellationReason] = useState('')

  const canWriteBooking = roleHas(user?.role, 'write:bookings')

  const [editClient, setEditClient] = useState('')
  const [editPackage, setEditPackage] = useState('')
  const [editAmount, setEditAmount] = useState('')
  const [editDiscount, setEditDiscount] = useState('')
  const [editDate, setEditDate] = useState('')
  const [editAdults, setEditAdults] = useState('1')
  const [editChildren, setEditChildren] = useState('0')
  const [editChildAges, setEditChildAges] = useState([])
  const [editStatus, setEditStatus] = useState('Pending')
  const [editDirectives, setEditDirectives] = useState('')

  // Form States
  const [newClient, setNewClient] = useState('')
  const [newPackage, setNewPackage] = useState('')
  const [pkgSearch, setPkgSearch] = useState('')
  const [showPkgDropdown, setShowPkgDropdown] = useState(false)
  const [newAmount, setNewAmount] = useState('')
  const [newDiscount, setNewDiscount] = useState('')
  const [newDate, setNewDate] = useState('')
  const [newAdults, setNewAdults] = useState('1')
  const [newChildren, setNewChildren] = useState('0')
  const [newChildAges, setNewChildAges] = useState([])
  const [newStatus, setNewStatus] = useState('Pending')
  const [newPaymentMethod, setNewPaymentMethod] = useState('Bank Transfer')
  const [newPaymentStatus, setNewPaymentStatus] = useState('Pending')
  const [newDirectives, setNewDirectives] = useState('')
  const [clientMode, setClientMode] = useState('existing') // 'existing' | 'new'
  const [newClientName, setNewClientName] = useState('')
  const [newClientEmail, setNewClientEmail] = useState('')
  const [newClientPhone, setNewClientPhone] = useState('')
  const [slotAlert, setSlotAlert] = useState(null)
  const [newClientLocation, setNewClientLocation] = useState('')

  // Keyboard Shortcuts (Esc, Arrow keys, J/K navigation, / search focus)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showAddForm) setShowAddForm(false)
        else if (showEditModal) setShowEditModal(false)
        else if (bookingToDelete) setBookingToDelete(null)
        else if (selectedBooking) setSelectedBooking(null)
        return
      }

      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return

      if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key === 'k')) {
        e.preventDefault()
        searchInputRef.current?.focus()
        return
      }

      if (['ArrowDown', 'j'].includes(e.key)) {
        e.preventDefault()
        if (bookings.length === 0) return
        const currentIndex = bookings.findIndex(b => b.id === selectedBooking?.id)
        const nextIndex = currentIndex < bookings.length - 1 ? currentIndex + 1 : 0
        setSelectedBooking(bookings[nextIndex])
      } else if (['ArrowUp', 'k'].includes(e.key)) {
        e.preventDefault()
        if (bookings.length === 0) return
        const currentIndex = bookings.findIndex(b => b.id === selectedBooking?.id)
        const prevIndex = currentIndex > 0 ? currentIndex - 1 : bookings.length - 1
        setSelectedBooking(bookings[prevIndex])
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showAddForm, showEditModal, bookingToDelete, selectedBooking, bookings])

  // Sidebar Inline Tag Editor State
  const [newTagInput, setNewTagInput] = useState('')
  const [isAddingTag, setIsAddingTag] = useState(false)

  // Consume incoming bookingDraft from cross-tab quick actions
  useEffect(() => {
    if (!bookingDraft) return
    if (bookingDraft.client) {
      // Match by email first, fall back to name
      const byEmail = bookingDraft.clientEmail
        ? clients.find(c => c.email === bookingDraft.clientEmail)
        : null
      /* eslint-disable react-hooks/set-state-in-effect */
      setNewClient(byEmail ? byEmail.name : bookingDraft.client)
    }
    const draftAdults = bookingDraft.adults !== undefined
      ? Math.max(1, parseInt(bookingDraft.adults, 10) || 1)
      : Math.max(1, parseInt(bookingDraft.guests || 1, 10) || 1)
    const draftChildren = bookingDraft.children !== undefined
      ? Math.max(0, parseInt(bookingDraft.children, 10) || 0)
      : 0
    if (bookingDraft.guests || bookingDraft.adults !== undefined || bookingDraft.children !== undefined) {
      setNewAdults(String(draftAdults))
      setNewChildren(String(draftChildren))
      const draftAges = Array.isArray(bookingDraft.childAges) ? bookingDraft.childAges : []
      setNewChildAges(draftChildren > 0 ? syncChildAges(draftAges, draftChildren) : [])
    }
    if (bookingDraft.package) {
      setNewPackage(bookingDraft.package)
      const matchedPkg = packages.find(p => p.name === bookingDraft.package)
      if (matchedPkg) {
        const guests = (bookingDraft.adults !== undefined || bookingDraft.children !== undefined)
          ? (draftAdults + draftChildren)
          : (parseInt(bookingDraft.guests, 10) || (Math.max(1, parseInt(newAdults, 10) || 1) + Math.max(0, parseInt(newChildren, 10) || 0)))
        setNewAmount((matchedPkg.basePrice * guests).toString())
      }
    }
    setShowAddForm(true)
    /* eslint-enable react-hooks/set-state-in-effect */
    if (setBookingDraft) setBookingDraft(null)
  }, [bookingDraft]) // eslint-disable-line react-hooks/exhaustive-deps

  // Deep-link: auto-select a booking when navigated from dashboard
  useEffect(() => {
    if (!initialSelectedBookingId) return
    const match = bookings.find(b => b.id === initialSelectedBookingId)
    if (match) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedBooking(match)
    }
    if (onSelectBooking) onSelectBooking(null)
  }, [initialSelectedBookingId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Utility Date Formatters
  const formatDate = (dateStr) => {
    if (!dateStr) return ''
    if (isNaN(Date.parse(dateStr))) return dateStr
    const dateObj = new Date(dateStr)
    return dateObj.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC'
    })
  }

  const formatDateDisplay = (dateStr) => {
    if (!dateStr) return ''
    if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
      const [y, m, d] = dateStr.substring(0, 10).split('-')
      return `${d}/${m}/${y}${dateStr.substring(10)}`
    }
    return dateStr
  }

  const parseDateDisplay = (str) => {
    if (!str) return ''
    const parts = str.split('/')
    if (parts.length === 3) {
      const [d, m, y] = parts
      if (d.length >= 1 && d.length <= 2 && m.length >= 1 && m.length <= 2 && y.length === 4) {
        return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
      }
    }
    return str
  }

  // Fetch pending approval booking IDs for operations users
  useEffect(() => {
    if (!user || !roleHas(user.role, 'submit:approvals') || !token) return
    const fetchPending = async () => {
      try {
        const res = await fetch(`${API_URL}/api/approvals?status=mine`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
        if (res.ok) {
          const data = await res.json()
          const pendingIds = data
            .filter(a => a.status === 'pending')
            .map(a => a.entity_id)
          setPendingApprovalBookings(new Set(pendingIds))
        }
      } catch { /* swallow — pending approvals polling */ }
    }
    fetchPending()
    const interval = setInterval(fetchPending, 30000)
    return () => clearInterval(interval)
  }, [user, token])

  const handleSaveEditBooking = async (e) => {
    e.preventDefault()
    if (!editBookingObj || !editClient || !editPackage || !editAmount || !editDate) return

    const editAmountCheck = validatePrice(editAmount, 'Booking amount')
    if (!editAmountCheck.isValid) {
      if (addNotification) addNotification(editAmountCheck.error, 'warning')
      return
    }
    const editAdultsNum = parseInt(editAdults, 10)
    const editChildrenNum = parseInt(editChildren, 10)
    if (isNaN(editAdultsNum) || editAdultsNum < 1) {
      if (addNotification) addNotification('Adults must be at least 1', 'warning')
      return
    }
    if (isNaN(editChildrenNum) || editChildrenNum < 0) {
      if (addNotification) addNotification('Children cannot be negative', 'warning')
      return
    }
    const newGuestCount = editAdultsNum + editChildrenNum
    const editGuestsCheck = validateGuests(newGuestCount)
    if (!editGuestsCheck.isValid) {
      if (addNotification) addNotification(editGuestsCheck.error, 'warning')
      return
    }
    if (editDiscount !== undefined && editDiscount !== '') {
      const editDiscCheck = validatePrice(editDiscount, 'Discount amount')
      if (!editDiscCheck.isValid) {
        if (addNotification) addNotification(editDiscCheck.error, 'warning')
        return
      }
    }

    // Slot validation guard (read-only check; only confirmed/active bookings consume slots)
    const wasConfirmed = SLOT_CONSUMING_STATUSES.has(editBookingObj.status)
    const willBeConfirmed = SLOT_CONSUMING_STATUSES.has(editStatus)
    if (willBeConfirmed && (!wasConfirmed || editBookingObj.package !== editPackage || newGuestCount !== (editBookingObj.guests || 1))) {
      const targetPkg = packages.find(p => p.name === editPackage)
      if (targetPkg) {
        const slotsLeft = targetPkg.slots.total - targetPkg.slots.booked
        if (!wasConfirmed || editBookingObj.package !== editPackage) {
          // Full re-check for newly confirmed or new package
          if (slotsLeft < newGuestCount) {
            if (addNotification) {
              addNotification(`Error: Not enough slots for ${newGuestCount} guests in ${editPackage}. Only ${slotsLeft} left.`, 'warning')
            }
            return
          }
        } else {
          // Already confirmed on same package, guests changed — check delta
          const oldGuests = editBookingObj.guests || 1
          const delta = newGuestCount - oldGuests
          if (delta > 0 && slotsLeft < delta) {
            if (addNotification) {
              addNotification(`Error: Cannot add ${delta} more guests. Only ${slotsLeft} slots left.`, 'warning')
            }
            return
          }
        }
      }
    }

    const formattedDate = formatDate(editDate)

    const parsedDirectives = editDirectives
      ? editDirectives.split(',').map(s => s.trim()).filter(Boolean)
      : []

    const resolvedEditChildAges = editChildrenNum > 0 ? syncChildAges(editChildAges, editChildrenNum) : []

    // For operations: detect pricing changes — if amount or discount changed, route through approval
    const isOperations = user && roleHas(user.role, 'write:bookings') && !roleHas(user.role, 'write:bookings.pricing')
    if (isOperations) {
      const amountChanged = parseFloat(editAmount) !== editBookingObj.amount
      const discountChanged = (editDiscount ? parseFloat(editDiscount) : 0) !== (editBookingObj.discountValue || 0)

      if (amountChanged || discountChanged) {
        // Don't update local state — create approval request via API
        try {
          const res = await fetch(`${API_URL}/api/bookings/${editBookingObj.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
              client: editClient,
              package: editPackage,
              amount: parseFloat(editAmount) || 0,
              discountType: editDiscount ? 'fixed' : null,
              discountValue: editDiscount ? parseFloat(editDiscount) : 0,
              date: formattedDate,
              status: editStatus,
              guests: newGuestCount,
              adults: editAdultsNum,
              children: editChildrenNum,
              childAges: resolvedEditChildAges,
              notes: 'Pricing change — requires admin approval',
              specialDirectives: parsedDirectives
            })
          })

          if (res.status === 202) {
            await res.json()
            if (addNotification) addNotification('Pricing change requires admin approval. Request submitted.', 'info')
            setShowEditModal(false)
            return
          } else if (res.ok) {
            // 200 — fall through to normal update (unlikely for ops but handle gracefully)
          } else if (res.status === 403) {
            const err = await res.json()
            if (addNotification) addNotification(err.error || 'Insufficient permissions', 'error')
            return
          } else {
            const err = await res.json()
            if (addNotification) addNotification(err.error || 'Failed to submit approval request', 'error')
            return
          }
        } catch {
          if (addNotification) addNotification('Network error submitting approval request', 'error')
          return
        }
      }
    }

    const currentProgress = editBookingObj.progress || defaultProgress
    const updatedProgress = editStatus === 'Paid'
      ? { ...currentProgress, depositPaid: true, finalPayment: true }
      : { ...currentProgress, finalPayment: false }

    const finalReason = editStatus === 'Cancelled'
      ? (editCancellationReason.trim() || 'Budget constraints')
      : null

    const updatedBooking = {
      ...editBookingObj,
      client: editClient,
      package: editPackage,
      amount: parseFloat(editAmount) || 0,
      discountValue: editDiscount ? parseFloat(editDiscount) : 0,
      date: formattedDate,
      status: editStatus,
      guests: newGuestCount,
      adults: editAdultsNum,
      children: editChildrenNum,
      childAges: resolvedEditChildAges,
      specialDirectives: parsedDirectives,
      progress: updatedProgress,
      ...(finalReason ? { cancellationReason: finalReason } : {})
    }

    setBookings(bookings.map(b => b.id === editBookingObj.id ? updatedBooking : b))
    setSelectedBooking(updatedBooking)
    setShowEditModal(false)

    if (setClients) {
      setClients(clients.map(c => {
        if ((c.name || '').toLowerCase() === (editClient || '').toLowerCase()) {
          const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 16)
          const otherActive = bookings.filter(b =>
            b.id !== editBookingObj.id &&
            (b.client || '').toLowerCase() === (editClient || '').toLowerCase() &&
            (b.status || '').toLowerCase() !== 'cancelled'
          )
          const newClientStatus = editStatus === 'Cancelled' && otherActive.length === 0 ? 'Cancelled' : c.status
          return {
            ...c,
            status: newClientStatus,
            lastContact: timestamp.split(' ')[0],
            logs: [
              {
                time: timestamp,
                text: `System: Updated booking details for ${editBookingObj.id} (Package: ${editPackage}, Departure: ${formattedDate}, Status: ${editStatus})${editStatus === 'Cancelled' && finalReason ? `. Reason: ${finalReason}` : ''}`
              },
              ...(c.logs || [])
            ]
          }
        }
        return c
      }))
    }

    try {
      const token = localStorage.getItem('kraft_token')
      await fetch(`${API_URL}/api/bookings/${editBookingObj.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          client: editClient,
          package: editPackage,
          amount: parseFloat(editAmount) || 0,
          discountValue: editDiscount ? parseFloat(editDiscount) : 0,
          date: formattedDate,
          status: editStatus,
          guests: newGuestCount,
          adults: editAdultsNum,
          children: editChildrenNum,
          childAges: resolvedEditChildAges,
          specialDirectives: parsedDirectives,
          cancellationReason: finalReason || editBookingObj.cancellationReason
        })
      })
    } catch {
      // offline sync
    }

    if (addNotification) {
      addNotification(`Booking ${editBookingObj.id} successfully updated`, 'success')
    }
  }

  const confirmDeleteBooking = async () => {
    if (!bookingToDelete) return

    // Operations users route through approval
    const isOperations = user && roleHas(user.role, 'write:bookings') && !roleHas(user.role, 'delete:bookings')
    if (isOperations) {
      try {
        const res = await fetch(`${API_URL}/api/bookings/${bookingToDelete.id}`, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          }
        })
        if (res.status === 202) {
          const data = await res.json()
          setPendingApprovalBookings(prev => new Set([...prev, bookingToDelete.id]))
          setBookingToDelete(null)
          if (addNotification) addNotification(data.message || 'Deletion request submitted for admin approval.', 'info')
          return
        } else if (res.ok) {
          // 200 — fall through to normal delete (admin context or similar)
        } else if (res.status === 403) {
          const err = await res.json()
          if (addNotification) addNotification(err.error || 'Insufficient permissions', 'error')
          setBookingToDelete(null)
          return
        } else {
          const err = await res.json()
          if (addNotification) addNotification(err.error || 'Failed to submit deletion request', 'error')
          setBookingToDelete(null)
          return
        }
      } catch {
        if (addNotification) addNotification('Network error submitting deletion request', 'error')
        setBookingToDelete(null)
        return
      }
    }

    // Admin flow: direct delete via sync
    setBookings(bookings.filter(b => b.id !== bookingToDelete.id))
    setSelectedBooking(null)
    setBookingToDelete(null)

    setClients(clients.map(c => {
      if (c.name === bookingToDelete.client) {
        const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 16)
        return {
          ...c,
          lastContact: timestamp.split(' ')[0],
          logs: [
            {
              time: timestamp,
              text: `System: Deleted booking ${bookingToDelete.id} for package "${bookingToDelete.package}"`
            },
            ...c.logs
          ]
        }
      }
      return c
    }))

    if (addNotification) {
      addNotification(`Successfully deleted booking ${bookingToDelete.id}`, 'info')
    }
  }

  const handleQuickStatusChange = async (booking, newStatus) => {
    if (!canWriteBooking) {
      if (addNotification) addNotification('You do not have permission to modify bookings', 'error')
      return
    }

    if (newStatus === 'Cancelled') {
      setCancellationModal({
        isOpen: true,
        booking,
        reason: 'Price too high / Budget constraints',
        customReason: ''
      })
      return
    }

    await applyBookingStatusChange(booking, newStatus)
  }

  const applyBookingStatusChange = async (booking, newStatus, cancellationReason = null) => {
    const currentProgress = booking.progress || defaultProgress
    const updatedProgress = newStatus === 'Paid'
      ? { ...currentProgress, depositPaid: true, finalPayment: true }
      : { ...currentProgress, finalPayment: false }

    const updatedBooking = {
      ...booking,
      status: newStatus,
      progress: updatedProgress,
      ...(cancellationReason ? { cancellationReason } : {})
    }

    setBookings(bookings.map(b => b.id === booking.id ? updatedBooking : b))
    if (selectedBooking?.id === booking.id) {
      setSelectedBooking(updatedBooking)
    }

    // R6: When booking is marked as cancelled, immediately synchronize the client profile in frontend state
    if (newStatus === 'Cancelled' && setClients) {
      setClients(prevClients => prevClients.map(c => {
        if ((c.name || '').toLowerCase() === (booking.client || '').toLowerCase()) {
          const otherActive = bookings.filter(b =>
            b.id !== booking.id &&
            (b.client || '').toLowerCase() === (booking.client || '').toLowerCase() &&
            (b.status || '').toLowerCase() !== 'cancelled'
          )
          const newClientStatus = otherActive.length === 0 ? 'Cancelled' : c.status
          const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 16)
          const cancellationLog = {
            time: timestamp,
            text: `System: Booking ${booking.id} cancelled.${cancellationReason ? ` Reason: ${cancellationReason}` : ''}`
          }
          return {
            ...c,
            status: newClientStatus,
            logs: [cancellationLog, ...(c.logs || [])]
          }
        }
        return c
      }))
    }

    try {
      const token = localStorage.getItem('kraft_token')
      await fetch(`${API_URL}/api/bookings/${booking.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          client: booking.client,
          package: booking.package,
          amount: booking.amount,
          discountValue: booking.discountValue || 0,
          date: booking.date,
          status: newStatus,
          guests: booking.guests || 1,
          specialDirectives: booking.specialDirectives || [],
          cancellationReason: cancellationReason || booking.cancellationReason
        })
      })
    } catch {
      // offline / queue sync fallback
    }

    if (addNotification) addNotification(`Booking #${booking.id} status updated to "${newStatus}"`, 'success')
  }

  const handleAddBooking = (e) => {
    e.preventDefault()

    const newAdultsNum = parseInt(newAdults, 10)
    const newChildrenNum = parseInt(newChildren, 10)
    if (isNaN(newAdultsNum) || newAdultsNum < 1) {
      if (addNotification) addNotification('Adults must be at least 1', 'warning')
      return
    }
    if (isNaN(newChildrenNum) || newChildrenNum < 0) {
      if (addNotification) addNotification('Children cannot be negative', 'warning')
      return
    }
    const totalGuestCount = newAdultsNum + newChildrenNum
    const resolvedNewChildAges = newChildrenNum > 0 ? syncChildAges(newChildAges, newChildrenNum) : []
    
    let activeClientName = newClient
    if (clientMode === 'new') {
      const nameCheck = validateName(newClientName)
      if (!nameCheck.isValid) {
        if (addNotification) addNotification(nameCheck.error, 'warning')
        return
      }
      const emailCheck = validateEmail(newClientEmail)
      if (!emailCheck.isValid) {
        if (addNotification) addNotification(emailCheck.error, 'warning')
        return
      }
      if (newClientPhone.trim()) {
        const phoneCheck = validatePhone(newClientPhone)
        if (!phoneCheck.isValid) {
          if (addNotification) addNotification(phoneCheck.error, 'warning')
          return
        }
      }
      activeClientName = newClientName.trim()

      // Create new client object
      const newClientId = `CLI-${crypto.randomUUID()}`
      const newClientObj = {
        id: newClientId,
        name: activeClientName,
        email: newClientEmail.trim(),
        phone: newClientPhone.trim() || '+1 555-0100',
        country: newClientLocation.trim() || 'United States',
        avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=250',
        tier: 'Silver',
        status: 'Inquiry',
        totalSpent: parseFloat(newAmount) || 0,
        tripsCount: 1,
        travelDestination: newPackage,
        travelDate: newDate,
        adults: newAdultsNum,
        children: newChildrenNum,
        childAges: resolvedNewChildAges,
        guests: totalGuestCount,
        nextTrip: newDate ? formatDate(newDate) : 'Pending',
        lastContact: new Date().toISOString().split('T')[0],
        preferences: { accommodations: '5-Star Luxury', dietary: 'None', travelDestination: newPackage, travelDate: newDate, adults: newAdultsNum, children: newChildrenNum, childAges: resolvedNewChildAges },
        logs: [
          {
            time: new Date().toISOString().replace('T', ' ').substring(0, 16),
            text: `Manual Inquiry / Booking created for package "${newPackage}"`
          }
        ]
      }

      setClients([newClientObj, ...clients])
    }

    if (!activeClientName || !newPackage || !newAmount || !newDate) {
      if (addNotification) addNotification('Please fill in all required booking fields', 'warning')
      return
    }

    const amountCheck = validatePrice(newAmount, 'Booking amount')
    if (!amountCheck.isValid) {
      if (addNotification) addNotification(amountCheck.error, 'warning')
      return
    }

    const guestsCheck = validateGuests(totalGuestCount)
    if (!guestsCheck.isValid) {
      if (addNotification) addNotification(guestsCheck.error, 'warning')
      return
    }

    if (newDiscount !== undefined && newDiscount !== '') {
      const discCheck = validatePrice(newDiscount, 'Discount amount')
      if (!discCheck.isValid) {
        if (addNotification) addNotification(discCheck.error, 'warning')
        return
      }
    }
    
    // Check package availability (per-guest slot consumption — only confirmed/active bookings reserve slots)
    const targetPkg = packages.find(p => p.name === newPackage)
    if (targetPkg && SLOT_CONSUMING_STATUSES.has(newStatus)) {
      const slotsLeft = targetPkg.slots.total - targetPkg.slots.booked
      if (slotsLeft < totalGuestCount) {
        const msg = `Error: Not enough slots for ${totalGuestCount} guests in ${newPackage}. Only ${slotsLeft} left.`
        if (addNotification) {
          addNotification(msg, 'warning')
        } else {
          setSlotAlert(msg)
          setTimeout(() => setSlotAlert(null), 4000)
        }
        return
      }
    }
    
    const newId = `BK-${crypto.randomUUID()}`
    const guestCount = totalGuestCount

    const parsedDirectives = newDirectives
      ? newDirectives.split(',').map(s => s.trim()).filter(Boolean)
      : []

    const initialProgress = newStatus === 'Paid'
      ? { quoteSent: true, depositPaid: true, flightsConfirmed: true, finalPayment: true }
      : { quoteSent: true, depositPaid: false, flightsConfirmed: false, finalPayment: false }

    const newBookingObj = {
      id: newId,
      client: activeClientName,
      package: newPackage,
      currency: targetPkg?.currency || 'INR',
      amount: parseFloat(newAmount) || 0,
      discountValue: newDiscount ? parseFloat(newDiscount) : 0,
      date: formatDate(newDate),
      status: newStatus,
      guests: guestCount,
      adults: newAdultsNum,
      children: newChildrenNum,
      childAges: resolvedNewChildAges,
      specialDirectives: parsedDirectives,
      progress: initialProgress
    }

    setBookings([newBookingObj, ...bookings])

    // Log to client profile logs
    if (clientMode === 'existing') {
      setClients(clients.map(c => {
        if (c.name === activeClientName) {
          const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 16)
          const datePart = timestamp.split(' ')[0]
          return {
            ...c,
            lastContact: datePart,
            logs: [
              {
                time: timestamp,
                text: `System: Created new booking ${newId} for package "${newPackage}" (Departure: ${newDate}, Status: ${newStatus})`
              },
              ...(c.logs || [])
            ]
          }
        }
        return c
      }))
    }
    
    if (addNotification) {
      addNotification(`Successfully created booking ${newId} for ${activeClientName}`, 'success')
    }
    
    // Reset Form
    setNewClient('')
    setNewClientName('')
    setNewClientEmail('')
    setNewClientPhone('')
    setNewClientLocation('')
    setClientMode('existing')
    setNewPackage('')
    setNewAmount('')
    setNewDiscount('')
    setNewDate('')
    setNewAdults('1')
    setNewChildren('0')
    setNewChildAges([])
    setNewStatus('Pending')
    setNewDirectives('')
    setShowAddForm(false)
  }

  const getBookingCurrency = (booking) => {
    if (booking?.currency) return booking.currency
    const pkg = packages.find(p => p.name === booking?.package || (booking?.package_id && p.id === booking.package_id))
    return pkg?.currency || 'INR'
  }

  const filtered = bookings.filter(b => {
    const q = debouncedSearch.toLowerCase()
    const matchesSearch = (b.client || '').toLowerCase().includes(q) || 
                          (b.package || '').toLowerCase().includes(q) ||
                          (b.shortRef || '').toLowerCase().includes(q) ||
                          (b.id || '').toLowerCase().includes(q)
    
    const matchesStatus = statusFilter === 'All' || b.status === statusFilter
    
    return matchesSearch && matchesStatus
  })

  const handleAddDirective = (tag) => {
    if (!tag || !tag.trim() || !selectedBooking) return;
    if (!canWriteBooking) {
      if (addNotification) addNotification('You do not have permission to edit bookings', 'error');
      return;
    }
    const currentTags = selectedBooking.specialDirectives || [];
    if (currentTags.includes(tag.trim())) {
      if (addNotification) addNotification('Directive already exists', 'warning');
      return;
    }
    const updatedTags = [...currentTags, tag.trim()];
    const updatedBooking = {
      ...selectedBooking,
      specialDirectives: updatedTags
    };
    setBookings(bookings.map(b => b.id === selectedBooking.id ? updatedBooking : b));
    setSelectedBooking(updatedBooking);
    if (addNotification) addNotification('Directive added successfully', 'success');
  };

  const handleRemoveDirective = (tagToRemove) => {
    if (!selectedBooking) return;
    if (!canWriteBooking) {
      if (addNotification) addNotification('You do not have permission to edit bookings', 'error');
      return;
    }
    const currentTags = selectedBooking.specialDirectives || [];
    const updatedTags = currentTags.filter(t => t !== tagToRemove);
    const updatedBooking = {
      ...selectedBooking,
      specialDirectives: updatedTags
    };
    setBookings(bookings.map(b => b.id === selectedBooking.id ? updatedBooking : b));
    setSelectedBooking(updatedBooking);
    if (addNotification) addNotification('Directive removed successfully', 'success');
  };

  const handleToggleProgressStep = (stepKey, value) => {
    if (!canWriteBooking) {
      if (addNotification) addNotification('You do not have permission to edit bookings', 'error');
      return;
    }
    const currentProgress = selectedBooking.progress || defaultProgress;
    const updatedProgress = {
      ...currentProgress,
      [stepKey]: value
    };

    // Logical dependencies between depositPaid and finalPayment
    if (stepKey === 'finalPayment' && value) {
      updatedProgress.depositPaid = true;
    } else if (stepKey === 'depositPaid' && !value) {
      updatedProgress.finalPayment = false;
    }

    // Status is 'Paid' only when finalPayment is true
    const newStatus = updatedProgress.finalPayment ? 'Paid' : 'Pending';

    const updatedBooking = {
      ...selectedBooking,
      progress: updatedProgress,
      status: newStatus
    };

    setBookings(bookings.map(b => b.id === selectedBooking.id ? updatedBooking : b));
    setSelectedBooking(updatedBooking);

    // Update client logs
    setClients(clients.map(c => {
      if (c.name === selectedBooking.client) {
        const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 16);
        return {
          ...c,
          lastContact: timestamp.split(' ')[0],
          logs: [
            {
              time: timestamp,
              text: `System: Updated progress step "${stepKey}" to ${value ? 'completed' : 'pending'} for booking ${selectedBooking.id}`
            },
            ...c.logs
          ]
        };
      }
      return c;
    }));

    if (addNotification) {
      addNotification(`Booking progress updated successfully.`, 'success');
    }
  };

  return (
    <div className="space-y-6 relative">
      {/* Top action row */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900 tracking-tight">Reservations Portal</h2>
          <p className="text-xs text-stone-500">Manage, review, and create agency bookings.</p>
        </div>
        {canWriteBooking && (
          <button
            onClick={() => setShowAddForm(true)}
            className="py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow-sm active:scale-[0.98] transition-all duration-300 flex items-center gap-2 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Create Booking
          </button>
        )}
      </div>

      {/* Filter and Full-Width Content */}
      <div className="space-y-4">
        {/* Bookings List Panel (100% width — details open in a slide-over drawer) */}
        <div className="min-w-0 space-y-4">
          <div className="bg-white border border-stone-200/80 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            {/* Search */}
            <div className="relative w-full md:w-64 lg:w-72 min-w-0">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <svg className="h-4 w-4 text-stone-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </span>
              <input
                ref={searchInputRef}
                type="text"
                aria-label="Search bookings"
                placeholder="Search Client, Ref, or Package..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg py-2 pl-9 pr-3 text-xs sm:text-sm text-stone-800 placeholder-stone-500 outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
              />
            </div>
            
            {/* Status tabs */}
            <div className="flex flex-wrap gap-1 bg-stone-100 p-1 rounded-lg self-stretch md:self-auto">
              {['All', 'Paid', 'Pending', 'Confirmed', 'Cancelled'].map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    statusFilter === status
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-stone-200/80 rounded-2xl shadow-sm overflow-hidden">
            {!isWideScreen ? (
              <div className="divide-y divide-stone-100">
                {filtered.length > 0 ? (
                  filtered.map((b) => {
                    const bCurrency = getBookingCurrency(b)
                    return (
                      <article
                        key={b.id}
                        onClick={() => setSelectedBooking(b)}
                        className={`p-4 space-y-2.5 text-xs cursor-pointer transition-colors hover:bg-stone-50/70 ${
                          selectedBooking?.id === b.id ? 'bg-amber-500/5' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-stone-900 text-sm truncate">{b.client}</span>
                              {(b.leadSource === 'Itinerary Download' || b.isItineraryDownload || b.source === 'itinerary_download') && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 text-purple-700 border border-purple-200">
                                  Itinerary Download
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-stone-500 mt-0.5" title={b.id}>
                              {b.shortRef || b.id}
                              {b.guests > 1 && <span className="ml-1.5 text-[10px] text-stone-500">· {b.guests} guests</span>}
                            </div>
                          </div>
                          <span className="font-bold text-stone-900 tabular-nums shrink-0 text-sm">
                            {formatCurrency(b.amount, bCurrency)}
                            {bCurrency === 'INR' && b.usdAmount != null && (
                              <span className="block text-right text-[10px] text-stone-500 font-medium">{formatUSD(b.usdAmount)}</span>
                            )}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-stone-600">
                          <span className="truncate font-medium" title={b.package}>{b.package}</span>
                          <span className="text-[11px] text-stone-500 whitespace-nowrap">{b.date}</span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {canWriteBooking ? (
                              <select
                                aria-label={`Booking status for ${b.id}`}
                                value={b.status || 'Pending'}
                                onChange={(e) => handleQuickStatusChange(b, e.target.value)}
                                className={`text-[11px] font-bold px-2 py-1 rounded-lg border cursor-pointer outline-none transition-all ${
                                  BOOKING_STATUS_COLORS[b.status] || BOOKING_STATUS_COLORS['Pending']
                                }`}
                              >
                                {BOOKING_STATUS_OPTIONS.map((st) => (
                                  <option key={st} value={st}>{st}</option>
                                ))}
                              </select>
                            ) : (
                              <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                BOOKING_STATUS_COLORS[b.status] || BOOKING_STATUS_COLORS['Pending']
                              }`}>
                                {b.status}
                              </span>
                            )}
                            {pendingApprovalBookings.has(b.id) && (
                              <span className="inline-flex px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-blue-50 text-blue-600 border border-blue-200/40">
                                Pending Approval
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="text-amber-700 hover:text-amber-600 font-bold transition-all cursor-pointer"
                            onClick={(e) => {
                              e.stopPropagation()
                              setSelectedBooking(b)
                            }}
                          >
                            Inspect
                          </button>
                        </div>
                      </article>
                    )
                  })
                ) : (
                  <div className="py-12 text-center text-stone-500 text-xs">
                    No bookings match the search criteria.
                  </div>
                )}
              </div>
            ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-stone-50/50 border-b border-stone-200/50 text-[10px] font-bold text-stone-600 uppercase tracking-wider">
                    <th className="py-2.5 px-3">ID</th>
                    <th className="py-2.5 px-3">Client</th>
                    <th className="py-2.5 px-3">Package</th>
                    <th className="py-2.5 px-3">Amount</th>
                    <th className="py-2.5 px-3">Departure</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filtered.length > 0 ? (
                    filtered.map((b) => (
                      <tr 
                        key={b.id} 
                        onClick={() => setSelectedBooking(b)}
                        className={`hover:bg-stone-50/50 transition-colors duration-200 text-xs cursor-pointer ${
                          selectedBooking?.id === b.id ? 'bg-amber-500/5 hover:bg-amber-500/5' : ''
                        }`}
                      >
                        <td className="py-2.5 px-3 font-mono text-[11px] text-stone-500 whitespace-nowrap" title={b.id}>
                          {b.shortRef || b.id}
                          {b.guests > 1 && <span className="ml-1.5 text-[9px] text-stone-500">· {b.guests} guests</span>}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-stone-900 max-w-[160px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="truncate" title={b.client}>{b.client}</span>
                            {(b.leadSource === 'Itinerary Download' || b.isItineraryDownload || b.source === 'itinerary_download') && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 text-purple-700 border border-purple-200">
                                Itinerary Download
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-stone-600 max-w-[150px]">
                          <span className="block truncate" title={b.package}>{b.package}</span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-stone-800 whitespace-nowrap">
                          {(() => {
                            const bCurrency = getBookingCurrency(b)
                            return (
                              <>
                                {formatCurrency(b.amount, bCurrency)}
                                {bCurrency === 'INR' && b.usdAmount != null && (
                                  <span className="ml-1 text-[9px] text-stone-500 font-medium">{formatUSD(b.usdAmount)}</span>
                                )}
                              </>
                            )
                          })()}
                        </td>
                        <td className="py-2.5 px-3 text-stone-600 whitespace-nowrap">{b.date}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            {canWriteBooking ? (
                              <select
                                aria-label={`Booking status for ${b.id}`}
                                value={b.status || 'Pending'}
                                onChange={(e) => handleQuickStatusChange(b, e.target.value)}
                                className={`text-[11px] font-bold px-2 py-1 rounded-lg border cursor-pointer outline-none transition-all ${
                                  BOOKING_STATUS_COLORS[b.status] || BOOKING_STATUS_COLORS['Pending']
                                }`}
                              >
                                {BOOKING_STATUS_OPTIONS.map((st) => (
                                  <option key={st} value={st}>{st}</option>
                                ))}
                              </select>
                            ) : (
                              <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                BOOKING_STATUS_COLORS[b.status] || BOOKING_STATUS_COLORS['Pending']
                              }`}>
                                {b.status}
                              </span>
                            )}
                            {pendingApprovalBookings.has(b.id) && (
                              <span className="inline-flex px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-blue-50 text-blue-600 border border-blue-200/40">
                                Pending Approval
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button 
                            type="button"
                            className="text-amber-700 hover:text-amber-600 font-bold transition-all cursor-pointer"
                            onClick={(e) => {
                              e.stopPropagation()
                              setSelectedBooking(b)
                            }}
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="7" className="py-12 text-center text-stone-500 text-xs">
                        No bookings match the search criteria.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            )}
          </div>
        </div>

        {/* Selected Booking Slide-Over Drawer */}
        {selectedBooking && typeof document !== 'undefined' && createPortal(
          <div className="fixed inset-0 z-[90] flex justify-end">
            <div
              className="fixed inset-0 bg-stone-900/40 backdrop-blur-[2px]"
              onClick={() => setSelectedBooking(null)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Booking details for ${selectedBooking.shortRef || selectedBooking.id}`}
              className="relative z-10 w-full max-w-md bg-white border-l border-stone-200/80 shadow-2xl h-full overflow-y-auto p-5 space-y-6 animate-in slide-in-from-right duration-200"
            >
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[10px] font-mono text-stone-400" title={selectedBooking.id}>{selectedBooking.shortRef || selectedBooking.id}</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-stone-900 tracking-tight">{selectedBooking.client}</h3>
                    {(selectedBooking.leadSource === 'Itinerary Download' || selectedBooking.isItineraryDownload || selectedBooking.source === 'itinerary_download') && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 text-purple-700 border border-purple-200">
                        Itinerary Download
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-500">{selectedBooking.package}</p>
                </div>
                <button 
                  onClick={() => setSelectedBooking(null)}
                  className="p-1 rounded-lg hover:bg-stone-100 text-stone-400 hover:text-stone-600 cursor-pointer"
                >
                  <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {/* Cancelled Booking Reason Display */}
              {selectedBooking.status === 'Cancelled' && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-rose-700 uppercase tracking-wider block">Cancellation Reason</span>
                  <p className="text-xs font-semibold text-rose-900">
                    {selectedBooking.cancellationReason || 'Budget constraints / Not specified'}
                  </p>
                </div>
              )}

              {/* Expandable Client Contact Details Accordion */}
              {(() => {
                const clientObj = clients.find(c => (selectedBooking.client_id && c.id === selectedBooking.client_id) || c.name === selectedBooking.client);
                const email = selectedBooking.clientEmail || clientObj?.email || '';
                const phone = selectedBooking.clientPhone || clientObj?.phone || '';
                const tier = selectedBooking.clientTier || clientObj?.tier || 'Silver';
                const status = selectedBooking.clientStatus || clientObj?.status || 'Active';
                const cleanPhone = phone.replace(/[^\d+]/g, '');
                const waNumber = cleanPhone.replace(/^\+/, '');

                return (
                  <div className="border border-stone-200/90 rounded-xl overflow-hidden bg-stone-50/50">
                    <button
                      type="button"
                      onClick={() => setShowContactAccordion(!showContactAccordion)}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-stone-100/60 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-stone-800 uppercase tracking-wider">Client Contact Details</span>
                        {email || phone ? (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Contact info verified" />
                        ) : null}
                      </div>
                      <svg
                        className={`w-4 h-4 text-stone-400 transition-transform duration-200 ${showContactAccordion ? 'rotate-180' : ''}`}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>

                    {showContactAccordion && (
                      <div className="p-3.5 space-y-2.5 bg-white border-t border-stone-200/60 animate-in fade-in duration-150">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-stone-800">{selectedBooking.client}</span>
                          <span className="text-[9px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                            {tier} &bull; {status}
                          </span>
                        </div>

                        {phone ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-stone-50 rounded-lg border border-stone-100">
                            <div className="min-w-0 flex-1">
                              <span className="text-[9px] font-bold text-stone-500 uppercase tracking-wider block">Phone</span>
                              <span className="text-xs font-semibold text-stone-800 tabular-nums block truncate" title={phone}>{phone}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 flex-wrap">
                              <a
                                href={`https://wa.me/${waNumber}?text=${encodeURIComponent(`Hi ${selectedBooking.client}, following up on your Kraft Your Trip booking (${selectedBooking.id}) for ${selectedBooking.package}.`)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:underline inline-flex items-center gap-1 transition-colors cursor-pointer py-1 px-1.5 rounded-md hover:bg-emerald-50"
                                title="Chat on WhatsApp"
                              >
                                <span aria-hidden="true">💬</span> WhatsApp
                              </a>
                              <span className="text-stone-300 text-xs" aria-hidden="true">|</span>
                              <a
                                href={`tel:${cleanPhone}`}
                                className="text-[11px] font-semibold text-stone-600 hover:text-stone-900 hover:underline inline-flex items-center gap-1 transition-colors cursor-pointer py-1 px-1.5 rounded-md hover:bg-stone-100"
                                title="Call client"
                              >
                                <span aria-hidden="true">📞</span> Call
                              </a>
                            </div>
                          </div>
                        ) : (
                          <div className="text-[11px] text-stone-500 italic p-2 bg-stone-50 rounded-lg">
                            No phone number recorded
                          </div>
                        )}

                        {email ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-stone-50 rounded-lg border border-stone-100">
                            <div className="min-w-0 flex-1">
                              <span className="text-[9px] font-bold text-stone-500 uppercase tracking-wider block">Email</span>
                              <span className="text-xs font-semibold text-stone-800 truncate block" title={email}>{email}</span>
                            </div>
                            <a
                              href={`mailto:${email}?subject=${encodeURIComponent(`Kraft Your Trip — Booking Update: ${selectedBooking.package} (${selectedBooking.id})`)}`}
                              className="text-[11px] font-semibold text-amber-700 hover:text-amber-800 hover:underline inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer py-1 px-1.5 rounded-md hover:bg-amber-50"
                              title="Send Email"
                            >
                              <span>✉️</span> Email
                            </a>
                          </div>
                        ) : (
                          <div className="text-[11px] text-stone-400 italic p-2 bg-stone-50 rounded-lg">
                            No email address recorded
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-stone-100 text-stone-500">
                          {(() => {
                            const bAdults = Number(selectedBooking.adults ?? selectedBooking.guests ?? 1)
                            const bChildren = Number(selectedBooking.children ?? 0)
                            const bChildAges = Array.isArray(selectedBooking.childAges) ? selectedBooking.childAges : []
                            const bTotal = (selectedBooking.adults !== undefined || selectedBooking.children !== undefined)
                              ? (bAdults + bChildren)
                              : (Number(selectedBooking.guests) || 1)
                            return (
                              <div>
                                <span className="font-bold text-stone-400 text-[9px] uppercase tracking-wider block">Guests</span>
                                <span className="font-semibold text-stone-800 block">
                                  {bTotal} {bTotal === 1 ? 'Guest' : 'Guests'}
                                </span>
                                <span className="text-[10px] text-stone-500 font-medium">
                                  {bAdults} {bAdults === 1 ? 'Adult' : 'Adults'}, {bChildren} {bChildren === 1 ? 'Child' : 'Children'}
                                </span>
                                {bChildren > 0 && bChildAges.length > 0 && (
                                  <span className="block text-[10px] text-amber-700 font-medium mt-0.5">
                                    Child ages: {bChildAges.slice(0, bChildren).map(formatChildAgeLabel).join(', ')}
                                  </span>
                                )}
                              </div>
                            )
                          })()}
                          <div>
                            <span className="font-bold text-stone-400 text-[9px] uppercase tracking-wider block">Travel Date</span>
                            <span className="font-semibold text-stone-800">{selectedBooking.date || 'Flexible'}</span>
                          </div>
                        </div>

                        {selectedBooking.notes && (
                          <div className="p-2 bg-amber-50/50 border border-amber-200/50 rounded-lg text-[11px] text-amber-900 leading-snug">
                            <span className="font-bold uppercase text-[9px] text-amber-700 tracking-wider block mb-0.5">Booking Notes</span>
                            {selectedBooking.notes}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Status workflow */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">Flight & Booking Lifecycle</h4>
                  <span className="text-[10px] bg-stone-100 text-stone-600 px-2 py-0.5 rounded-full font-mono font-semibold">
                    {Object.values(selectedBooking.progress || defaultProgress).filter(Boolean).length} / {timelineSteps.length} Done
                  </span>
                </div>
                <div className="relative space-y-2 py-1">
                  {timelineSteps.map((step, idx) => {
                    const progressVal = selectedBooking.progress || defaultProgress;
                    const isCompleted = progressVal[step.key] ?? false;
                    const subtitle = step.getSubtitle ? step.getSubtitle(progressVal) : step.defaultDate;

                    return (
                      <div 
                        key={idx} 
                        className={`relative flex items-center justify-between p-3 rounded-xl border transition-all duration-300 ${
                          isCompleted 
                            ? 'bg-emerald-50/40 border-emerald-100 shadow-[0_2px_8px_-3px_rgba(16,185,129,0.08)]' 
                            : 'bg-white hover:bg-stone-50/50 border-stone-100 hover:border-stone-200/80'
                        }`}
                      >
                        <div className="flex items-center space-x-3">
                          {/* Timeline dot custom checkbox */}
                          <label className="relative flex items-center justify-center cursor-pointer group">
                            <input
                              type="checkbox"
                              checked={isCompleted}
                              disabled={!canWriteBooking}
                              onChange={(e) => handleToggleProgressStep(step.key, e.target.checked)}
                              className="sr-only"
                            />
                            {/* Outer Ring */}
                            <span className={`w-8 h-8 rounded-xl flex items-center justify-center border transition-all duration-300 ${
                              isCompleted 
                                ? 'bg-gradient-to-br from-emerald-400 to-teal-500 border-transparent shadow-sm shadow-emerald-400/25 scale-100' 
                                : 'bg-stone-50 border-stone-200 group-hover:border-stone-350 group-hover:scale-105 group-hover:rotate-6'
                            } group-focus-within:ring-2 group-focus-within:ring-amber-500/40`}>
                              {isCompleted ? (
                                <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={4}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                </svg>
                              ) : (
                                <span className="text-[11px] font-bold text-stone-400 group-hover:text-stone-600 transition-colors">
                                  {idx + 1}
                                </span>
                              )}
                            </span>
                          </label>
                          
                          <div>
                            <p className={`text-xs font-bold transition-colors ${
                              isCompleted ? 'text-emerald-950' : 'text-stone-700'
                            }`}>
                              {step.step}
                            </p>
                            <p className="text-[10px] text-stone-400 font-medium">{subtitle}</p>
                          </div>
                        </div>

                        {/* Status indicators */}
                        <div>
                          {isCompleted ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800">
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold bg-stone-100 text-stone-400">
                              Pending
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Special Info */}
              <div className="border-t border-stone-100 pt-4 space-y-2">
                <div className="flex justify-between items-center">
                  <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">Staff Special Directives</h4>
                  {canWriteBooking && !isAddingTag && (
                    <button
                      onClick={() => setIsAddingTag(true)}
                      className="text-[10px] text-amber-600 hover:text-amber-500 font-bold transition-colors cursor-pointer"
                    >
                      + Add tag
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 items-center">
                  {(selectedBooking.specialDirectives || []).map((tag, idx) => {
                    const colors = [
                      { bg: 'bg-rose-50/85', text: 'text-rose-700', border: 'border-rose-100/50' },
                      { bg: 'bg-amber-50/85', text: 'text-amber-700', border: 'border-amber-100/50' },
                      { bg: 'bg-emerald-50/85', text: 'text-emerald-700', border: 'border-emerald-100/50' },
                      { bg: 'bg-blue-50/85', text: 'text-blue-700', border: 'border-blue-100/50' },
                      { bg: 'bg-stone-50/85', text: 'text-stone-700', border: 'border-stone-200/50' },
                    ];
                    const c = colors[tag.length % colors.length];
                    return (
                      <span
                        key={idx}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 ${c.bg} ${c.text} border ${c.border} rounded-lg text-[10px] font-semibold transition-all duration-300 hover:scale-[1.02]`}
                      >
                        {tag}
                        {canWriteBooking && (
                          <button
                            onClick={() => handleRemoveDirective(tag)}
                            className="hover:bg-black/5 rounded-full p-0.5 transition-colors cursor-pointer ml-0.5 text-[11px] leading-none text-stone-400 hover:text-stone-700"
                            title="Remove directive"
                          >
                            &times;
                          </button>
                        )}
                      </span>
                    );
                  })}
                  {isAddingTag && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (newTagInput.trim()) {
                          handleAddDirective(newTagInput);
                          setNewTagInput('');
                        }
                        setIsAddingTag(false);
                      }}
                      className="inline-flex items-center"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                        onBlur={() => {
                          setTimeout(() => {
                            if (newTagInput.trim()) {
                              handleAddDirective(newTagInput);
                              setNewTagInput('');
                            }
                            setIsAddingTag(false);
                          }, 150);
                        }}
                        placeholder="Type tag..."
                        className="px-2 py-0.5 text-[10px] bg-white border border-stone-300 focus:border-amber-500 rounded-lg outline-none max-w-[120px] transition-all"
                      />
                    </form>
                  )}
                  {(!selectedBooking.specialDirectives || selectedBooking.specialDirectives.length === 0) && !isAddingTag && (
                    <span className="text-[10px] text-stone-400 italic">No directives recorded for this booking.</span>
                  )}
                </div>
              </div>

              {/* Dynamic Invoicing Breakdown — Client View */}
              {(() => {
                const bookingPkg = packages.find(p => p.name === selectedBooking.package || (selectedBooking.package_id && p.id === selectedBooking.package_id))
                const bookingCurrency = selectedBooking.currency || bookingPkg?.currency || 'INR'
                const fmtMoney = (val) => formatCurrency(Math.round(val), bookingCurrency)
                const perGuestPrice = bookingPkg?.basePrice || Number(selectedBooking.amount) || 0
                const costPerGuest = bookingPkg?.costPrice || 0
                const guestCount = selectedBooking.guests || 1
                const grossSubtotal = perGuestPrice * guestCount
                const totalCost = costPerGuest * guestCount
                const discountAmount = Number(selectedBooking.discountValue) || 0
                const taxRate = bookingPkg?.taxRate ?? 0
                const taxableAmount = grossSubtotal - discountAmount
                const gstAmount = taxableAmount * (taxRate / 100)
                const netTotal = taxableAmount + gstAmount
                const depositPct = parseFloat(settings?.depositPercent ?? 20)
                const progressVal = selectedBooking.progress || defaultProgress
                const hasFinalPayment = progressVal.finalPayment ?? false
                const hasDepositPaid = progressVal.depositPaid ?? false

                let depositCollected = 0
                if (hasFinalPayment) {
                  depositCollected = netTotal
                } else if (hasDepositPaid) {
                  depositCollected = Math.round(netTotal * (depositPct / 100))
                }

                const outstandingBalance = Math.round(netTotal) - Math.round(depositCollected)
                const grossMargin = grossSubtotal - totalCost
                const _markupPct = parseFloat(settings?.rules?.markup ?? settings?.defaultMarkup ?? '15') // eslint-disable-line no-unused-vars
                const splitPct = parseFloat(settings?.rules?.agentSplit ?? settings?.defaultAgentSplit ?? '40')
                const agentCommissionSplit = grossMargin * (splitPct / 100)
                const agencyNetMargin = grossMargin - agentCommissionSplit
                const inrToUsdRate = parseFloat(settings?.inrToUsdRate ?? 0)
                const toUSD = (inr) => inrToUsdRate > 0 ? inr / inrToUsdRate : null // eslint-disable-line no-unused-vars
                const usd = (inr) => bookingCurrency === 'INR' && inrToUsdRate > 0 && inr != null ? formatUSD(inr / inrToUsdRate) : ''

                return (
                  <div className="border-t border-stone-100 pt-4 space-y-2">
                    <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">Invoice Breakdown</h4>
                    <div className="flex justify-between text-xs">
                      <span className="text-stone-500 font-medium">Gross Subtotal <span className="text-[9px] text-stone-400">({guestCount} × {formatCurrency(perGuestPrice, bookingCurrency)})</span></span>
                      <span className="font-semibold text-stone-800">{fmtMoney(grossSubtotal)}{usd(grossSubtotal) && <span className="ml-1 text-[9px] text-stone-400">{usd(grossSubtotal)}</span>}</span>
                    </div>
                    {discountAmount > 0 && (
                      <div className="flex justify-between text-xs">
                        <span className="text-emerald-600 font-medium">Applied Discount</span>
                        <span className="font-semibold text-emerald-700">−{fmtMoney(discountAmount)}{usd(discountAmount) && <span className="ml-1 text-[9px] text-emerald-400">{usd(discountAmount)}</span>}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-xs">
                      <span className="text-stone-500 font-medium">GST / Taxes <span className="text-[9px] text-stone-400">({taxRate}%)</span></span>
                      <span className="font-semibold text-stone-800">{fmtMoney(gstAmount)}{usd(gstAmount) && <span className="ml-1 text-[9px] text-stone-400">{usd(gstAmount)}</span>}</span>
                    </div>
                    <div className="flex justify-between text-xs border-t border-stone-200/50 pt-2">
                      <span className="text-stone-800 font-bold">Net Total</span>
                      <span className="font-extrabold text-stone-900">{fmtMoney(netTotal)}{usd(netTotal) && <span className="ml-1 text-[9px] text-stone-500">{usd(netTotal)}</span>}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-stone-500 font-medium">
                        {hasFinalPayment ? 'Total Paid' : 'Deposit Collected'}{' '}
                        <span className="text-[9px] text-stone-400 font-normal">
                          ({hasFinalPayment ? '100%' : hasDepositPaid ? `${depositPct}% advance` : `0% of ${depositPct}% advance`})
                        </span>
                      </span>
                      <span className="font-semibold text-stone-800">{fmtMoney(depositCollected)}{usd(depositCollected) && <span className="ml-1 text-[9px] text-stone-400">{usd(depositCollected)}</span>}</span>
                    </div>
                    <div className="flex justify-between text-xs border-t border-stone-100 pb-2">
                      <span className="text-stone-800 font-bold">Outstanding Balance</span>
                      <span className={`font-bold ${outstandingBalance <= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {outstandingBalance <= 0 ? formatCurrency(0, bookingCurrency) : formatCurrency(outstandingBalance, bookingCurrency)}{usd(outstandingBalance) && outstandingBalance > 0 && <span className="ml-1 text-[9px] text-stone-400">{usd(outstandingBalance)}</span>}
                      </span>
                    </div>

                    {/* Margin & Commission — Internal View */}
                    {costPerGuest > 0 && (
                      <>
                        <div className="border-t border-dashed border-stone-200/60 pt-2 space-y-1.5">
                          <h4 className="text-[10px] font-bold text-stone-700 uppercase tracking-wider">Margin &amp; Commission</h4>
                          <div className="flex justify-between text-[10px]">
                            <span className="text-stone-500">Supplier Cost <span className="text-[8px] text-stone-400">({guestCount} × {fmtMoney(costPerGuest)})</span></span>
                            <span className="font-semibold text-stone-600">{fmtMoney(totalCost)}{usd(totalCost) && <span className="ml-1 text-[8px] text-stone-400">{usd(totalCost)}</span>}</span>
                          </div>
                          <div className="flex justify-between text-[10px]">
                            <span className="text-stone-500">Gross Margin</span>
                            <span className="font-semibold text-emerald-600">{fmtMoney(grossMargin)}{usd(grossMargin) && <span className="ml-1 text-[8px] text-emerald-400">{usd(grossMargin)}</span>}</span>
                          </div>
                          <div className="flex justify-between text-[10px]">
                            <span className="text-stone-500">Agent Commission <span className="text-[8px] text-stone-400">({splitPct}% of margin)</span></span>
                            <span className="font-semibold text-stone-600">{fmtMoney(agentCommissionSplit)}{usd(agentCommissionSplit) && <span className="ml-1 text-[8px] text-stone-400">{usd(agentCommissionSplit)}</span>}</span>
                          </div>
                          <div className="flex justify-between text-[10px] font-bold border-t border-stone-200/60 pt-1">
                            <span className="text-amber-700">Agency Net Margin</span>
                            <span className="text-amber-800">{fmtMoney(agencyNetMargin)}{usd(agencyNetMargin) && <span className="ml-1 text-[8px] text-stone-500">{usd(agencyNetMargin)}</span>}</span>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )
              })()}
              {/* Group Members */}
              {selectedBooking.groupMembers?.length > 1 && (
                <div className="border-t border-stone-100 pt-4 space-y-2.5">
                  <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">
                    Group Members ({selectedBooking.guests} travellers)
                  </h4>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {selectedBooking.groupMembers.map((m, i) => (
                      <div key={i} className="flex items-center gap-2 text-xs bg-stone-50 rounded-lg px-3 py-2">
                        <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center text-[9px] font-bold shrink-0">
                          {i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-stone-800 block truncate">{m.name || `Guest ${i + 1}`}</span>
                          <span className="text-[10px] text-stone-400">
                            {m.dietary !== 'None' && <span className="mr-2">Diet: {m.dietary}</span>}
                            {m.seat && <span>Seat: {m.seat}</span>}
                            {m.passport && <span className="ml-2">Passport: {m.passport}</span>}
                            {!m.dietary && !m.seat && !m.passport && 'No details'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button 
                  onClick={() => {
                    const newStatus = selectedBooking.status === 'Paid' ? 'Pending' : 'Paid'
                    const currentProgress = selectedBooking.progress || defaultProgress
                    const updatedProgress = newStatus === 'Paid'
                      ? { ...currentProgress, depositPaid: true, finalPayment: true }
                      : { ...currentProgress, finalPayment: false }

                    const updatedBooking = {
                      ...selectedBooking,
                      status: newStatus,
                      progress: updatedProgress
                    }

                    setBookings(bookings.map(b => b.id === selectedBooking.id ? updatedBooking : b))
                    setSelectedBooking(updatedBooking)

                    // Log status change to client logs
                    setClients(clients.map(c => {
                      if (c.name === selectedBooking.client) {
                        const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 16)
                        return {
                          ...c,
                          lastContact: timestamp.split(' ')[0],
                          logs: [
                            {
                              time: timestamp,
                              text: `System: Booking ${selectedBooking.id} status changed to ${newStatus}`
                            },
                            ...c.logs
                          ]
                        }
                      }
                      return c
                    }))

                    if (addNotification) {
                      addNotification(`Booking ${selectedBooking.id} marked as ${newStatus}`, 'success')
                    }
                  }}
                  className="py-2 bg-stone-100 hover:bg-stone-200 border border-stone-300/40 text-stone-700 font-bold text-[10px] rounded-lg active:scale-95 transition-all text-center cursor-pointer"
                >
                  {selectedBooking.status === 'Paid' ? 'Set Pending' : 'Mark As Paid'}
                </button>
                <button className="py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold text-[10px] rounded-lg active:scale-95 transition-all text-center cursor-pointer">
                  Email Invoice
                </button>
              </div>

              {/* CRUD Actions: Edit / Delete */}
              <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-stone-100">
                <button 
                  onClick={() => {
                    if (!canWriteBooking) {
                      if (addNotification) addNotification('You do not have permission to edit bookings', 'error')
                      return
                    }
                    setEditBookingObj(selectedBooking)
                    setEditClient(selectedBooking.client)
                    setEditPackage(selectedBooking.package)
                    setEditAmount(String(selectedBooking.amount))
                    setEditDiscount(String(selectedBooking.discountValue ?? ''))
                    setEditDate(parseDateToInputFormat(selectedBooking.date))
                    const editChildNum = Number(selectedBooking.children ?? 0)
                    setEditAdults(String(selectedBooking.adults ?? selectedBooking.guests ?? 1))
                    setEditChildren(String(editChildNum))
                    setEditChildAges(editChildNum > 0 ? syncChildAges(selectedBooking.childAges || [], editChildNum) : [])
                    setEditStatus(selectedBooking.status)
                    setEditCancellationReason(selectedBooking.cancellationReason || 'Price too high / Budget constraints')
                    setEditDirectives((selectedBooking.specialDirectives || []).join(', '))
                    setShowEditModal(true)
                  }}
                  className="py-2 bg-stone-100 hover:bg-stone-200 border border-stone-300/40 text-stone-700 font-bold text-[10px] rounded-lg active:scale-95 transition-all text-center cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <svg className="w-3.5 h-3.5 text-stone-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                  Edit Booking
                </button>
                <button 
                  onClick={() => {
                    setBookingToDelete(selectedBooking)
                  }}
                  className={`py-2 border font-bold text-[10px] rounded-lg active:scale-95 transition-all text-center cursor-pointer flex items-center justify-center gap-1.5 ${
                    user && roleHas(user.role, 'write:bookings') && !roleHas(user.role, 'delete:bookings')
                      ? 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-700'
                      : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-600'
                  }`}
                  style={
                    user && !roleHas(user.role, 'write:bookings') && !roleHas(user.role, 'submit:approvals')
                      ? { display: 'none' } : {}
                  }
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  {user && roleHas(user.role, 'write:bookings') && !roleHas(user.role, 'delete:bookings') ? 'Request Deletion' : 'Delete Booking'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      </div>

      {/* Add Booking Modal */}
      {showAddForm && typeof document !== 'undefined' && createPortal(
        <div
          ref={addBookingModalRef}
          tabIndex={-1}
          className="fixed inset-0 bg-stone-900/60 backdrop-blur-md flex items-center justify-center z-[100] p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-booking-modal-title"
        >
          <div className="bg-white border border-stone-200/90 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col my-auto overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header (Fixed / Sticky) */}
            <div className="px-6 py-4 sm:px-8 sm:py-5 border-b border-stone-100 flex justify-between items-center bg-stone-50/50 shrink-0">
              <div>
                <h3 id="add-booking-modal-title" className="text-base sm:text-lg font-bold text-stone-900">Create New Client Reservation</h3>
                <p className="text-xs text-stone-500 font-light mt-0.5">Log custom reservation and payment details</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1.5 rounded-lg hover:bg-stone-200/70 text-stone-400 hover:text-stone-600 transition-colors cursor-pointer"
              >
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <form onSubmit={handleAddBooking} className="flex flex-col min-h-0 flex-1 overflow-hidden">
              <div className="p-6 sm:p-8 overflow-y-auto overflow-x-hidden space-y-5 flex-1 min-w-0 custom-scrollbar">
                {!canWriteBooking && <ReadOnlyBanner message="View-only mode — you can view but not edit bookings" />}
                <fieldset disabled={!canWriteBooking} className="space-y-5 min-w-0 w-full">
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">Client Profile</label>
                    <div className="flex gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setClientMode('existing')}
                        className={`px-2 py-0.5 rounded font-bold transition-all cursor-pointer ${clientMode === 'existing' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                      >
                        Existing
                      </button>
                      <button
                        type="button"
                        onClick={() => setClientMode('new')}
                        className={`px-2 py-0.5 rounded font-bold transition-all cursor-pointer ${clientMode === 'new' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                      >
                        + New Client
                      </button>
                    </div>
                  </div>

                  {clientMode === 'existing' ? (
                    <select
                      required={clientMode === 'existing'}
                      value={newClient}
                      onChange={(e) => setNewClient(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none transition-all"
                    >
                      <option value="">Select a client...</option>
                      {clients.map(c => (
                        <option key={c.id} value={c.name}>{c.name} ({c.id})</option>
                      ))}
                    </select>
                  ) : (
                    <div className="space-y-2 bg-amber-50/40 p-3 rounded-xl border border-amber-200/60">
                      <input
                        type="text"
                        required={clientMode === 'new'}
                        placeholder="Client Full Name *"
                        value={newClientName}
                        onChange={(e) => setNewClientName(e.target.value)}
                        className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                      />
                      <input
                        type="email"
                        required={clientMode === 'new'}
                        placeholder="Email Address *"
                        value={newClientEmail}
                        onChange={(e) => setNewClientEmail(e.target.value)}
                        className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Phone (e.g. +1 555-0199)"
                          value={newClientPhone}
                          onChange={(e) => setNewClientPhone(e.target.value)}
                          className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Country / Location"
                          value={newClientLocation}
                          onChange={(e) => setNewClientLocation(e.target.value)}
                          className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="relative">
                  <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Selected Package</label>
                  <input
                    type="text"
                    required={!newPackage}
                    placeholder="Search packages by name, region, or duration..."
                    value={showPkgDropdown ? pkgSearch : (newPackage || pkgSearch)}
                    onFocus={() => {
                      setPkgSearch('')
                      setShowPkgDropdown(true)
                    }}
                    onBlur={() => setTimeout(() => setShowPkgDropdown(false), 180)}
                    onChange={(e) => {
                      setPkgSearch(e.target.value)
                      setShowPkgDropdown(true)
                      if (!e.target.value) setNewPackage('')
                    }}
                    className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none transition-all"
                  />
                  {showPkgDropdown && (
                    <div className="absolute z-50 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-stone-200 rounded-xl shadow-lg divide-y divide-stone-100">
                      {packages
                        .filter((p) => {
                          const q = pkgSearch.toLowerCase().trim()
                          if (!q) return true
                          return `${p.name || ''} ${p.region || ''} ${p.state || ''} ${p.duration || ''}`.toLowerCase().includes(q)
                        })
                        .map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault()
                              setNewPackage(p.name)
                              setPkgSearch('')
                              setShowPkgDropdown(false)
                              const total = (Math.max(1, parseInt(newAdults, 10) || 1)) + (Math.max(0, parseInt(newChildren, 10) || 0))
                              setNewAmount(p.basePrice ? String(p.basePrice * total) : '')
                            }}
                            className={`w-full text-left px-3 py-2 text-xs hover:bg-amber-50 transition-colors cursor-pointer ${newPackage === p.name ? 'bg-amber-50/70 font-semibold text-amber-800' : 'text-stone-800'}`}
                          >
                            <span className="block truncate">{p.name}</span>
                            <span className="text-[10px] text-stone-500">
                              {p.region}{p.state ? ` · ${p.state}` : ''} · {p.duration} · {Number(p.basePrice) > 0 ? formatCurrency(p.basePrice, p.currency || 'INR') : 'Price on Request'}
                            </span>
                          </button>
                        ))}
                      {packages.filter((p) => `${p.name || ''} ${p.region || ''} ${p.state || ''} ${p.duration || ''}`.toLowerCase().includes(pkgSearch.toLowerCase().trim())).length === 0 && (
                        <div className="px-3 py-3 text-xs text-stone-400 text-center">No packages match "{pkgSearch}"</div>
                      )}
                    </div>
                  )}
                </div>

                {(() => {
                  const selectedNewPkg = packages.find(p => p.name === newPackage)
                  const newCurrency = selectedNewPkg?.currency || 'INR'
                  const totalNewGuests = (Math.max(1, parseInt(newAdults, 10) || 1)) + (Math.max(0, parseInt(newChildren, 10) || 0))
                  return (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="new-booking-amount" className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1.5">Amount ({newCurrency})</label>
                          <input
                            id="new-booking-amount"
                            type="number"
                            required
                            placeholder="4500"
                            value={newAmount}
                            onChange={(e) => setNewAmount(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg px-3.5 py-2.5 text-sm text-stone-800 outline-none transition-all"
                          />
                        </div>
                        <div>
                          <label htmlFor="new-booking-discount" className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1.5">Discount ({newCurrency})</label>
                          <input
                            id="new-booking-discount"
                            type="number"
                            min="0"
                            placeholder="0"
                            value={newDiscount}
                            onChange={(e) => setNewDiscount(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg px-3.5 py-2.5 text-sm text-stone-800 outline-none transition-all"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="new-booking-date" className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1.5">Travel Date</label>
                          <input
                            id="new-booking-date"
                            type="date"
                            required
                            value={newDate}
                            onChange={(e) => setNewDate(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg px-3.5 py-2.5 text-sm text-stone-800 outline-none transition-all"
                          />
                        </div>
                      </div>

                      <TravellersSelector
                        adults={newAdults}
                        childrenCount={newChildren}
                        childAges={newChildAges}
                        idPrefix="new-booking"
                        onAdultsChange={(nextAdults) => {
                          setNewAdults(String(nextAdults))
                          if (selectedNewPkg) {
                            const nextChildren = Math.max(0, parseInt(newChildren, 10) || 0)
                            setNewAmount(String((selectedNewPkg.basePrice || 0) * (nextAdults + nextChildren)))
                          }
                        }}
                        onChildrenChange={(nextChildren, nextAges) => {
                          setNewChildren(String(nextChildren))
                          setNewChildAges(nextAges)
                          if (selectedNewPkg) {
                            const nextAdults = Math.max(1, parseInt(newAdults, 10) || 1)
                            setNewAmount(String((selectedNewPkg.basePrice || 0) * (nextAdults + nextChildren)))
                          }
                        }}
                        onChildAgesChange={setNewChildAges}
                      />
                    </>
                  )
                })()}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Payment Method</label>
                    <select
                      value={newPaymentMethod}
                      onChange={(e) => setNewPaymentMethod(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none transition-all"
                    >
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Credit Card">Credit Card</option>
                      <option value="UPI / GPay">UPI / GPay</option>
                      <option value="Cash">Cash</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Payment Status</label>
                    <select
                      value={newPaymentStatus}
                      onChange={(e) => setNewPaymentStatus(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none transition-all"
                    >
                      <option value="Paid">Paid (Full)</option>
                      <option value="Partial">Partial (Deposit)</option>
                      <option value="Pending">Pending</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Booking Status</label>
                  <div className="flex gap-4 items-center bg-stone-50 p-2.5 rounded-lg border border-stone-200 text-xs">
                    {['Confirmed', 'Pending', 'Cancelled'].map((status) => (
                      <label key={status} className="flex items-center gap-1.5 cursor-pointer text-stone-700">
                        <input
                          type="radio"
                          name="status"
                          checked={newStatus === status}
                          onChange={() => setNewStatus(status)}
                          className="text-amber-600 focus:ring-amber-500"
                        />
                        {status}
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Special Directives (comma-separated)</label>
                  <input
                    type="text"
                    placeholder="e.g. VIP Priority Lounge, Gluten-Free"
                    value={newDirectives}
                    onChange={(e) => setNewDirectives(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none transition-all"
                  />
                </div>
                </fieldset>
              </div>

              {/* Fixed / Sticky Action Footer */}
              <div className="px-6 py-4 border-t border-stone-100 flex justify-end gap-3 shrink-0 bg-stone-50/60 rounded-b-2xl">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-4 py-2 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-100 active:scale-95 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canWriteBooking}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow active:scale-95 transition-all cursor-pointer"
                >
                  Create Booking
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Booking Overlay Modal */}
      {showEditModal && typeof document !== 'undefined' && createPortal(
        <div
          ref={editBookingModalRef}
          tabIndex={-1}
          className="fixed inset-0 bg-stone-900/50 backdrop-blur-sm flex items-center justify-center z-[100] p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-booking-modal-title"
        >
          <div className="bg-white border border-stone-200 rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in duration-200">
            <div className="flex justify-between items-center px-6 py-4 sm:px-8 sm:py-5 border-b border-stone-100 shrink-0">
              <h3 id="edit-booking-modal-title" className="text-base font-bold text-stone-900">Edit Client Reservation</h3>
              <button 
                type="button"
                aria-label="Close modal"
                onClick={() => setShowEditModal(false)}
                className="p-1 rounded-lg hover:bg-stone-100 text-stone-500 cursor-pointer"
              >
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <form onSubmit={handleSaveEditBooking} className="p-6 sm:p-8 space-y-5 overflow-y-auto overflow-x-hidden flex-1 min-w-0">
              {!canWriteBooking && <ReadOnlyBanner message="View-only mode — you can view but not edit bookings" />}
              <fieldset disabled={!canWriteBooking} className="space-y-5 min-w-0 w-full">
              <div>
                <label htmlFor="edit-booking-client" className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1.5">Client Full Name</label>
                <select
                  id="edit-booking-client"
                  required
                  value={editClient}
                  onChange={(e) => setEditClient(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none transition-all"
                >
                  <option value="">Select a client...</option>
                  {clients.map(c => (
                    <option key={c.id} value={c.name}>{c.name} ({c.id})</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="edit-booking-package" className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1.5">Travel Package</label>
                <select
                  id="edit-booking-package"
                  required
                  value={editPackage}
                  onChange={(e) => {
                    const pkgName = e.target.value
                    setEditPackage(pkgName)
                    const selectedPkg = packages.find(p => p.name === pkgName)
                    if (selectedPkg) {
                      const guests = (Math.max(1, parseInt(editAdults, 10) || 1)) + (Math.max(0, parseInt(editChildren, 10) || 0))
                      setEditAmount((selectedPkg.basePrice * guests).toString())
                    }
                  }}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none transition-all"
                >
                  <option value="">Select a package...</option>
                  {packages.map(p => (
                    <option key={p.id} value={p.name}>{p.name} ({p.duration} - {formatCurrency(p.basePrice, p.currency || 'INR')})</option>
                  ))}
                </select>
              </div>

              {(() => {
                const selectedEditPkg = packages.find(p => p.name === editPackage)
                const editCurrency = selectedEditPkg?.currency || editBookingObj?.currency || 'INR'
                const totalEditGuests = (Math.max(1, parseInt(editAdults, 10) || 1)) + (Math.max(0, parseInt(editChildren, 10) || 0))
                return (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="edit-booking-amount" className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1.5">Amount ({editCurrency})</label>
                        <input
                          id="edit-booking-amount"
                          type="number"
                          required
                          placeholder="4500"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg px-3.5 py-2.5 text-sm text-stone-800 outline-none transition-all"
                        />
                      </div>
                      <div>
                        <label htmlFor="edit-booking-discount" className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1.5">Discount ({editCurrency})</label>
                        <input
                          id="edit-booking-discount"
                          type="number"
                          min="0"
                          placeholder="0"
                          value={editDiscount}
                          onChange={(e) => setEditDiscount(e.target.value)}
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg px-3.5 py-2.5 text-sm text-stone-800 outline-none transition-all"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label htmlFor="edit-booking-date" className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1.5">Departure Date</label>
                        <input
                          id="edit-booking-date"
                          type="text"
                          placeholder="DD/MM/YYYY"
                          required
                          value={formatDateDisplay(editDate)}
                          onChange={(e) => setEditDate(parseDateDisplay(e.target.value))}
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg px-3.5 py-2.5 text-sm text-stone-800 outline-none transition-all"
                        />
                      </div>
                    </div>

                    <TravellersSelector
                      adults={editAdults}
                      childrenCount={editChildren}
                      childAges={editChildAges}
                      idPrefix="edit-booking"
                      onAdultsChange={(nextAdults) => {
                        setEditAdults(String(nextAdults))
                        if (selectedEditPkg) {
                          const nextChildren = Math.max(0, parseInt(editChildren, 10) || 0)
                          setEditAmount((selectedEditPkg.basePrice * (nextAdults + nextChildren)).toString())
                        }
                      }}
                      onChildrenChange={(nextChildren, nextAges) => {
                        setEditChildren(String(nextChildren))
                        setEditChildAges(nextAges)
                        if (selectedEditPkg) {
                          const nextAdults = Math.max(1, parseInt(editAdults, 10) || 1)
                          setEditAmount((selectedEditPkg.basePrice * (nextAdults + nextChildren)).toString())
                        }
                      }}
                      onChildAgesChange={setEditChildAges}
                    />
                  </>
                )
              })()}

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Status</label>
                <div className="flex flex-wrap gap-4">
                  {['Pending', 'Confirmed', 'Paid', 'Cancelled'].map(status => (
                    <label key={status} className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="radio"
                        name="editStatus"
                        checked={editStatus === status}
                        onChange={() => setEditStatus(status)}
                        className="text-amber-600 focus:ring-amber-500"
                      />
                      {status}
                    </label>
                  ))}
                </div>
              </div>

              {editStatus === 'Cancelled' && (
                <div className="space-y-1 animate-in fade-in duration-150">
                  <label className="block text-[10px] font-bold text-rose-600 uppercase tracking-wider mb-1">
                    Cancellation Reason *
                  </label>
                  <select
                    value={editCancellationReason}
                    onChange={(e) => setEditCancellationReason(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 focus:border-rose-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none transition-all"
                  >
                    <option value="Price too high / Budget constraints">Price too high / Budget constraints</option>
                    <option value="Dates / Schedule mismatch">Dates / Schedule mismatch</option>
                    <option value="Found alternative provider / Competitor">Found alternative provider / Competitor</option>
                    <option value="Personal emergency / Health reasons">Personal emergency / Health reasons</option>
                    <option value="Visa / Documentation rejection">Visa / Documentation rejection</option>
                    <option value="Destination weather / Safety concern">Destination weather / Safety concern</option>
                    <option value="Lost contact / Unresponsive">Lost contact / Unresponsive</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Special Directives (comma-separated)</label>
                <input
                  type="text"
                  placeholder="e.g. VIP Priority Lounge, Gluten-Free"
                  value={editDirectives}
                  onChange={(e) => setEditDirectives(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none transition-all"
                />
              </div>

              <div className="pt-4 border-t border-stone-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 active:scale-95 transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold shadow active:scale-95 transition-all"
                >
                  Save Changes
                </button>
              </div>
              </fieldset>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Reservation Confirmation Modal */}
      {bookingToDelete && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-in fade-in duration-200" role="dialog" aria-modal="true">
          <div className="bg-white border border-stone-200 rounded-2xl shadow-xl w-full max-w-sm p-6 animate-in zoom-in duration-200 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center border border-rose-200">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <h3 className="text-sm font-bold text-stone-900">
                {user && roleHas(user.role, 'write:bookings') && !roleHas(user.role, 'delete:bookings') ? 'Request Deletion' : 'Delete Reservation'}
              </h3>
            </div>
            
            <p className="text-xs text-stone-500 leading-normal">
              {user && roleHas(user.role, 'write:bookings') && !roleHas(user.role, 'delete:bookings') ? (
                <>Submit a request to delete booking <strong className="text-stone-800 font-bold">{bookingToDelete.id}</strong> for <strong className="text-stone-800 font-bold">{bookingToDelete.client}</strong>? An admin must approve this before it takes effect.</>
              ) : (
                <>Are you sure you want to permanently delete booking <strong className="text-stone-800 font-bold">{bookingToDelete.id}</strong> for <strong className="text-stone-800 font-bold">{bookingToDelete.client}</strong>? This will release the package slot and cannot be undone.</>
              )}
            </p>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBookingToDelete(null)}
                className="px-4 py-2 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 active:scale-95 transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteBooking}
                className={`px-4 py-2 text-white rounded-lg text-xs font-bold shadow active:scale-95 transition-all ${
                  user && roleHas(user.role, 'write:bookings') && !roleHas(user.role, 'delete:bookings')
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {user && roleHas(user.role, 'write:bookings') && !roleHas(user.role, 'delete:bookings') ? 'Request Approval' : 'Delete Booking'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Cancellation Reason Modal Dialog */}
      {cancellationModal.isOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-in fade-in duration-200" role="dialog" aria-modal="true">
          <div className="bg-white border border-stone-200 rounded-2xl shadow-xl w-full max-w-md p-6 animate-in zoom-in duration-200 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center border border-rose-200">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <h3 className="text-sm font-bold text-stone-900">Cancel Booking #{cancellationModal.booking?.id}</h3>
                <p className="text-[11px] text-stone-500">Client: {cancellationModal.booking?.client}</p>
              </div>
            </div>

            <p className="text-xs text-stone-600 leading-normal">
              Please specify the reason for cancelling this booking. This reason will be recorded for conversion analysis and lost lead reporting in Executive Reports.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">
                  Cancellation Reason
                </label>
                <select
                  value={cancellationModal.reason}
                  onChange={(e) => setCancellationModal(prev => ({ ...prev, reason: e.target.value }))}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-rose-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none transition-all"
                >
                  <option value="Price too high / Budget constraints">Price too high / Budget constraints</option>
                  <option value="Dates / Schedule mismatch">Dates / Schedule mismatch</option>
                  <option value="Found alternative provider / Competitor">Found alternative provider / Competitor</option>
                  <option value="Personal emergency / Health reasons">Personal emergency / Health reasons</option>
                  <option value="Visa / Documentation rejection">Visa / Documentation rejection</option>
                  <option value="Destination weather / Safety concern">Destination weather / Safety concern</option>
                  <option value="Lost contact / Unresponsive">Lost contact / Unresponsive</option>
                  <option value="Other">Other (specify below)</option>
                </select>
              </div>

              {cancellationModal.reason === 'Other' && (
                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">
                    Custom Reason Details
                  </label>
                  <input
                    type="text"
                    placeholder="Enter reason..."
                    value={cancellationModal.customReason}
                    onChange={(e) => setCancellationModal(prev => ({ ...prev, customReason: e.target.value }))}
                    className="w-full bg-stone-50 border border-stone-200 focus:border-rose-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none transition-all"
                  />
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancellationModal({ isOpen: false, booking: null, reason: 'Price too high / Budget constraints', customReason: '' })}
                className="px-4 py-2 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 active:scale-95 transition-all cursor-pointer"
              >
                Keep Booking
              </button>
              <button
                type="button"
                onClick={async () => {
                  const finalReason = cancellationModal.reason === 'Other'
                    ? (cancellationModal.customReason.trim() || 'Other / Not specified')
                    : cancellationModal.reason
                  const targetBooking = cancellationModal.booking
                  setCancellationModal({ isOpen: false, booking: null, reason: 'Price too high / Budget constraints', customReason: '' })
                  if (targetBooking) {
                    await applyBookingStatusChange(targetBooking, 'Cancelled', finalReason)
                  }
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold shadow active:scale-95 transition-all cursor-pointer"
              >
                Confirm Cancellation
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {slotAlert && (
        <div
          role="alert"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-none border border-rose-300 border-l-4 border-l-rose-600 bg-white px-4 py-3 text-xs font-semibold text-stone-900 shadow-lg"
        >
          <span>{slotAlert}</span>
          <button
            type="button"
            onClick={() => setSlotAlert(null)}
            className="rounded-none text-stone-400 hover:text-stone-700"
            aria-label="Dismiss alert"
          >
            &times;
          </button>
        </div>
      )}
    </div>
  )
}
