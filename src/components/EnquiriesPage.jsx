import { useState, useEffect, useCallback, useRef } from 'react'
import { createPortal } from 'react-dom'
import * as XLSX from 'xlsx'
import { validateEmail, validatePhone, validateName, sanitizeSpreadsheetRows } from '../utils/validation'
import { generateWhatsAppUrl, getPackageUrl } from '../utils/commsPipeline'
import EmailPreviewModal from './EmailPreviewModal'
import TravellersSelector from './TravellersSelector'
import { syncChildAges, formatChildAgeShort } from '../utils/travellers'
import { roleHas } from '../utils/permissions'
import useModalFocusTrap from '../utils/useModalFocusTrap'

const MailIcon = ({ className = 'w-3.5 h-3.5' }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
  </svg>
)

const WhatsAppIcon = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0012.04 2zm.01 18.25c-1.5 0-2.97-.4-4.25-1.16l-.3-.18-3.15.83.84-3.07-.2-.32a8.204 8.204 0 01-1.25-4.44c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.82 2.42a8.182 8.182 0 012.41 5.83c.01 4.54-3.69 8.23-8.22 8.23zm4.52-6.17c-.25-.12-1.47-.72-1.7-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.79.97-.14.17-.29.19-.54.07-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43s-.56-1.34-.76-1.84c-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.44.06-.66.31-.23.25-.88.86-.88 2.1 0 1.24.9 2.44 1.03 2.61.12.17 1.77 2.71 4.3 3.79.6.26 1.07.41 1.44.53.61.19 1.16.17 1.6.1.49-.07 1.47-.6 1.68-1.18.21-.58.21-1.07.15-1.18-.06-.11-.23-.17-.48-.29z" />
  </svg>
)

const STATUS_ORDER = ['logged', 'contacted', 'proposing', 'follow_up', 'finalized', 'converted']

const STATUS_OPTIONS = ['logged', 'contacted', 'reviewing', 'proposing', 'follow_up', 'finalized', 'converted', 'lost']

const STATUS_LABELS = {
  logged: 'Logged',
  contacted: 'Contacted',
  reviewing: 'Reviewing',
  proposing: 'Proposing',
  follow_up: 'Follow-up Scheduled',
  finalized: 'Finalized',
  converted: 'Converted to Booking',
  lost: 'Lost / Closed',
}

const STATUS_COLORS = {
  logged: 'bg-blue-50 text-blue-700 border-blue-200',
  contacted: 'bg-sky-50 text-sky-700 border-sky-200',
  reviewing: 'bg-amber-50 text-amber-700 border-amber-200',
  proposing: 'bg-purple-50 text-purple-700 border-purple-200',
  follow_up: 'bg-orange-50 text-orange-700 border-orange-200',
  finalized: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  converted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  lost: 'bg-stone-100 text-stone-600 border-stone-200',
}

export default function EnquiriesPage({ API_URL, authHeaders, addNotification, onSelectEnquiry, onEnquiryConverted, clients = [], setClients, packages = [], user = { role: 'admin' } }) {
  const canDelete = roleHas(user?.role, 'delete:bookings')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [isWideScreen, setIsWideScreen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1440 : false
  )

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const handleResize = () => setIsWideScreen(window.innerWidth >= 1440)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])
  const [enquiries, setEnquiries] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [updatingId, setUpdatingId] = useState(null)
  const [statusFilter, setStatusFilter] = useState('all') // 'all' | 'active' | 'converted'
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  // Modal states for Create Enquiry
  const [showAddForm, setShowAddForm] = useState(false)
  const addEnquiryModalRef = useModalFocusTrap(showAddForm)
  const [clientMode, setClientMode] = useState('existing') // 'existing' | 'new'
  const [selectedClient, setSelectedClient] = useState('')
  const [newClientName, setNewClientName] = useState('')
  const [newClientEmail, setNewClientEmail] = useState('')
  const [newClientPhone, setNewClientPhone] = useState('')
  const [newClientLocation, setNewClientLocation] = useState('')

  const [destination, setDestination] = useState('')
  const [travelDate, setTravelDate] = useState('')
  const [adults, setAdults] = useState('2')
  const [children, setChildren] = useState('0')
  const [childAges, setChildAges] = useState([])
  const [accommodations, setAccommodations] = useState('5-Star Luxury')
  const [notes, setNotes] = useState('')
  const [leadSource, setLeadSource] = useState('Instagram')
  const [referralName, setReferralName] = useState('')
  const [previewEmailEnquiry, setPreviewEmailEnquiry] = useState(null)

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && showAddForm) {
        setShowAddForm(false)
        setLeadSource('Instagram')
        setReferralName('')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showAddForm])

  const authHeadersRef = useRef(authHeaders)
  const addNotificationRef = useRef(addNotification)
  useEffect(() => {
    authHeadersRef.current = authHeaders
    addNotificationRef.current = addNotification
  }, [authHeaders, addNotification])

  const fetchEnquiries = useCallback(async (isSilent = false, optimisticItem = null) => {
    if (!isSilent) {
      setLoading(true)
    }
    try {
      const headers = typeof authHeadersRef.current === 'function' ? authHeadersRef.current() : (authHeadersRef.current || {})
      const res = await fetch(`${API_URL}/api/enquiries`, { headers })
      const json = await res.json()
      if (res.ok) {
        const serverRows = json.data || []
        if (optimisticItem && optimisticItem.id && !serverRows.some((item) => item.id === optimisticItem.id)) {
          setEnquiries([optimisticItem, ...serverRows])
        } else {
          setEnquiries(serverRows)
        }
      } else {
        if (!isSilent && addNotificationRef.current) addNotificationRef.current(json.message || 'Failed to load enquiries', 'error')
      }
    } catch (fetchErr) {
      console.error('Error loading enquiries:', fetchErr)
      if (!isSilent && addNotificationRef.current) addNotificationRef.current('Network error loading enquiries', 'error')
    } finally {
      if (!isSilent) {
        setLoading(false)
      }
    }
  }, [API_URL])

  useEffect(() => {
    fetchEnquiries(false)
  }, [fetchEnquiries])

  const updateStatus = async (id, newStatus) => {
    if (newStatus === 'converted') {
      return convertToBooking(id)
    }
    setUpdatingId(id)
    try {
      const res = await fetch(`${API_URL}/api/enquiries/${id}/status`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ status: newStatus }),
      })
      const json = await res.json()
      if (res.ok) {
        setEnquiries((prev) =>
          prev.map((e) => (e.id === id ? { ...e, status: newStatus } : e))
        )
        if (addNotification) addNotification(`Enquiry ${id} → ${STATUS_LABELS[newStatus]}`, 'success')
      } else {
        if (addNotification) addNotification(json.message || 'Failed to update status', 'error')
      }
    } catch { /* swallow — notification already shown if addNotification exists */
      if (addNotification) addNotification('Network error updating status', 'error')
    } finally {
      setUpdatingId(null)
    }
  }

  const convertToBooking = async (id) => {
    setUpdatingId(id)
    try {
      const res = await fetch(`${API_URL}/api/enquiries/${id}/convert-to-booking`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
      })
      const json = await res.json()
      if (res.ok) {
        setEnquiries((prev) =>
          prev.map((e) => (e.id === id ? { ...e, status: 'converted' } : e))
        )
        if (onEnquiryConverted) onEnquiryConverted(json.data?.booking || json.booking || null)
        if (addNotification) addNotification(`Enquiry ${id} pushed to Bookings as Booking #${json.data?.booking?.id || json.booking?.id || ''}!`, 'success')
      } else {
        if (addNotification) addNotification(json.message || 'Failed to convert enquiry to booking', 'error')
      }
    } catch {
      if (addNotification) addNotification('Network error converting enquiry to booking', 'error')
    } finally {
      setUpdatingId(null)
    }
  }

  const nextStatus = (current) => {
    const idx = STATUS_ORDER.indexOf(current)
    if (idx < STATUS_ORDER.length - 1) return STATUS_ORDER[idx + 1]
    return null
  }

  const prevStatus = (current) => {
    const idx = STATUS_ORDER.indexOf(current)
    if (idx > 0) return STATUS_ORDER[idx - 1]
    return null
  }

  const handleCreateEnquiry = async (e) => {
    e.preventDefault()

    if (!destination || !travelDate) {
      if (addNotification) addNotification('Please enter Destination and Travel Date', 'warning')
      return
    }

    const adultsCount = parseInt(adults, 10)
    const childrenCount = parseInt(children, 10)
    if (isNaN(adultsCount) || adultsCount < 1) {
      if (addNotification) addNotification('Adults must be at least 1', 'warning')
      return
    }
    if (isNaN(childrenCount) || childrenCount < 0) {
      if (addNotification) addNotification('Children cannot be negative', 'warning')
      return
    }
    const totalGuests = adultsCount + childrenCount
    const resolvedChildAges = childrenCount > 0 ? syncChildAges(childAges, childrenCount) : []

    let clientName
    let clientEmail
    let clientPhone

    if (clientMode === 'existing') {
      const c = clients.find(cl => cl.name === selectedClient)
      if (!c) {
        if (addNotification) addNotification('Please select a client', 'warning')
        return
      }
      clientName = c.name
      clientEmail = c.email
      clientPhone = (c.phone || '+919876543210').replace(/[\s()-]/g, '') || '+919876543210'
    } else {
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
      let formattedPhone = '+919876543210'
      if (newClientPhone.trim()) {
        const phoneCheck = validatePhone(newClientPhone)
        if (!phoneCheck.isValid) {
          if (addNotification) addNotification(phoneCheck.error, 'warning')
          return
        }
        formattedPhone = phoneCheck.formatted || newClientPhone.trim()
      }
      clientName = nameCheck.normalized
      clientEmail = emailCheck.normalized
      clientPhone = formattedPhone.replace(/[\s()-]/g, '')

      const existingClientMatch = clients.find(
        cl => (cl.email || '').trim().toLowerCase() === clientEmail.toLowerCase()
      )

      if (!existingClientMatch) {
        // Create new client profile (best-effort; never block enquiry creation)
        const newClientId = `CLI-${crypto.randomUUID()}`
        const newClientObj = {
          id: newClientId,
          name: clientName,
          email: clientEmail,
          phone: clientPhone,
          country: newClientLocation.trim() || 'United States',
          avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=250',
          tier: 'Silver',
          status: 'Inquiry',
          totalSpent: 0,
          tripsCount: 0,
          travelDestination: destination,
          travelDate,
          adults: adultsCount,
          children: childrenCount,
          guests: totalGuests,
          nextTrip: travelDate || 'Pending',
          lastContact: new Date().toISOString().split('T')[0],
          preferences: {
            accommodations,
            dietary: 'None',
            travelDestination: destination,
            travelDate,
            adults: adultsCount,
            children: childrenCount,
            ...(childrenCount > 0 ? { childAges: resolvedChildAges } : {})
          },
          logs: [
            {
              time: new Date().toISOString().replace('T', ' ').substring(0, 16),
              text: `Logged new Enquiry for ${destination}`
            }
          ]
        }

        if (setClients) {
          setClients([newClientObj, ...clients])
        } else {
          fetch(`${API_URL}/api/clients`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(typeof authHeaders === 'function' ? authHeaders() : (authHeaders || {}))
            },
            body: JSON.stringify(newClientObj)
          }).catch(() => {})
        }
      }
    }

    const cleanPhone = (clientPhone || '+919876543210').replace(/[\s()-]/g, '') || '+919876543210'

    const payload = {
      name: clientName,
      email: clientEmail,
      phone: cleanPhone,
      destination,
      travelDate,
      guests: totalGuests,
      adults: adultsCount,
      children: childrenCount,
      ...(childrenCount > 0 ? { childAges: resolvedChildAges } : {}),
      notes,
      preferences: {
        accommodations,
        adults: adultsCount,
        children: childrenCount,
        ...(childrenCount > 0 ? { childAges: resolvedChildAges } : {})
      },
      leadSource: leadSource || 'Instagram',
      referralName: leadSource === 'Referral' ? referralName.trim() : null
    }

    try {
      const res = await fetch(`${API_URL}/api/enquiries/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      const json = await res.json()
      if (res.ok) {
        const createdId = json.data?.id || json.data?.enquiryId || `ENQ-${Date.now()}`
        const createdEnquiry = {
          ...(json.data || {}),
          id: createdId,
          name: clientName,
          email: clientEmail,
          phone: cleanPhone,
          destination,
          travelDate,
          guests: totalGuests,
          adults: adultsCount,
          children: childrenCount,
          childAges: resolvedChildAges,
          notes,
          preferences: payload.preferences,
          status: json.data?.status || 'logged',
          leadSource: payload.leadSource,
          referralName: payload.referralName,
          submittedAt: json.data?.submittedAt || new Date().toISOString()
        }
        setEnquiries((prev) => [createdEnquiry, ...prev.filter((item) => item.id !== createdId)])
        if (statusFilter === 'converted') setStatusFilter('all')
        if (addNotification) addNotification(`Created Enquiry #${createdId} for ${clientName}`, 'success')
        fetchEnquiries(true, createdEnquiry)
        setShowAddForm(false)
        setSelectedClient('')
        setNewClientName('')
        setNewClientEmail('')
        setNewClientPhone('')
        setNewClientLocation('')
        setDestination('')
        setTravelDate('')
        setAdults('2')
        setChildren('0')
        setChildAges([])
        setAccommodations('5-Star Luxury')
        setNotes('')
        setLeadSource('Instagram')
        setReferralName('')
      } else {
        const errorMsg = json.errors?.[0]?.message || json.message || json.error || 'Failed to create enquiry'
        if (addNotification) addNotification(errorMsg, 'error')
      }
    } catch (createErr) {
      console.error('Error creating enquiry:', createErr)
      if (addNotification) addNotification('Network error creating enquiry', 'error')
    }
  }

  const filtered = enquiries.filter((e) => {
    if (statusFilter === 'active' && e.status === 'converted') return false
    if (statusFilter === 'converted' && e.status !== 'converted') return false
    if (fromDate) {
      const itemDate = (e.submittedAt || e.travelDate || '').substring(0, 10)
      if (itemDate && itemDate < fromDate) return false
    }
    if (toDate) {
      const itemDate = (e.submittedAt || e.travelDate || '').substring(0, 10)
      if (itemDate && itemDate > toDate) return false
    }
    if (!search) return true
    const q = search.toLowerCase()
    return (
      (e.id || '').toLowerCase().includes(q) ||
      (e.name || '').toLowerCase().includes(q) ||
      (e.destination || '').toLowerCase().includes(q) ||
      (e.email || '').toLowerCase().includes(q) ||
      (e.leadSource || '').toLowerCase().includes(q) ||
      (e.referralName || '').toLowerCase().includes(q)
    )
  })

  const handleExportExcel = () => {
    const exportData = filtered.map(e => ({
      'Enquiry ID': e.id,
      'Customer Name': e.name,
      'Email': e.email,
      'Phone': e.phone || '—',
      'Destination': e.destination,
      'Travel Date': e.travelDate,
      'Guests': e.guests,
      'Status': STATUS_LABELS[e.status] || e.status,
      'Lead Source': e.leadSource || (e.isItineraryDownload ? 'Itinerary Download' : 'Direct/Other'),
      'Referral Name': e.referralName || '—',
      'Notes': e.notes || '',
      'Submitted At': e.submittedAt || ''
    }))
    const worksheet = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRows(exportData))
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Enquiries')
    XLSX.writeFile(workbook, 'kraft_enquiries_report.xlsx')
    if (addNotification) {
      addNotification(`Exported ${exportData.length} enquiries to Excel`, 'success')
    }
  }

  const formatDate = (d) => {
    if (!d) return '—'
    try {
      return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    } catch {
      return d
    }
  }

  const handleDeleteEnquiry = async () => {
    if (!deleteTarget || deletingId) return
    setDeletingId(deleteTarget.id)
    try {
      const headers = typeof authHeadersRef.current === 'function' ? authHeadersRef.current() : (authHeadersRef.current || {})
      const res = await fetch(`${API_URL}/api/enquiries/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        headers,
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok) {
        setEnquiries((prev) => prev.filter((item) => item.id !== deleteTarget.id))
        if (addNotificationRef.current) addNotificationRef.current('Enquiry deleted successfully', 'success')
      } else if (addNotificationRef.current) {
        addNotificationRef.current(json.message || json.error || 'Failed to delete enquiry', 'error')
      }
    } catch {
      if (addNotificationRef.current) addNotificationRef.current('Network error deleting enquiry', 'error')
    } finally {
      setDeletingId(null)
      setDeleteTarget(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-2 border-amber-600 border-t-transparent rounded-full animate-spin" />
        <span className="ml-3 text-sm text-stone-500 font-light">Loading enquiries...</span>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Create Enquiry Overlay Modal */}
      {showAddForm && typeof document !== 'undefined' && createPortal(
        <div
          ref={addEnquiryModalRef}
          tabIndex={-1}
          className="fixed inset-0 bg-stone-900/60 backdrop-blur-md flex items-center justify-center z-[100] p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="enquiry-modal-title"
        >
          <div className="bg-white border border-stone-200/90 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col my-auto overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header (Fixed / Sticky) */}
            <div className="px-6 py-4 sm:px-8 sm:py-5 border-b border-stone-100 flex justify-between items-center bg-stone-50/50 shrink-0">
              <div>
                <h3 id="enquiry-modal-title" className="text-base sm:text-lg font-bold text-stone-900">Log New Custom Enquiry</h3>
                <p className="text-xs text-stone-500 font-light mt-0.5">Capture incoming travel leads and preferences</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(false)
                  setLeadSource('Instagram')
                  setReferralName('')
                }}
                className="p-1.5 rounded-lg hover:bg-stone-200/70 text-stone-400 hover:text-stone-600 transition-colors cursor-pointer"
                title="Close (Esc)"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleCreateEnquiry} className="flex flex-col min-h-0 flex-1 overflow-hidden">
              <div className="p-6 sm:p-8 overflow-y-auto overflow-x-hidden space-y-6 flex-1 min-w-0 custom-scrollbar">
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider">Client Profile</label>
                    <div className="flex gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setClientMode('existing')}
                        className={`px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer ${clientMode === 'existing' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                      >
                        Existing
                      </button>
                      <button
                        type="button"
                        onClick={() => setClientMode('new')}
                        className={`px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer ${clientMode === 'new' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                      >
                        + New Client
                      </button>
                    </div>
                  </div>

                  {clientMode === 'existing' ? (
                    <select
                      required={clientMode === 'existing'}
                      value={selectedClient}
                      onChange={(e) => setSelectedClient(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none transition-all"
                    >
                      <option value="">Select a client...</option>
                      {clients.map(c => (
                        <option key={c.id} value={c.name}>{c.name} ({c.email})</option>
                      ))}
                    </select>
                  ) : (
                    <div className="space-y-3 bg-amber-50/40 p-3.5 rounded-xl border border-amber-200/60">
                      <input
                        type="text"
                        required={clientMode === 'new'}
                        placeholder="Client Full Name *"
                        value={newClientName}
                        onChange={(e) => setNewClientName(e.target.value)}
                        className="w-full bg-white border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                      <input
                        type="email"
                        required={clientMode === 'new'}
                        placeholder="Email Address *"
                        value={newClientEmail}
                        onChange={(e) => setNewClientEmail(e.target.value)}
                        className="w-full bg-white border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          placeholder="Phone (e.g. +1 202-555-0199)"
                          value={newClientPhone}
                          onChange={(e) => setNewClientPhone(e.target.value)}
                          className="w-full bg-white border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Country / Location"
                          value={newClientLocation}
                          onChange={(e) => setNewClientLocation(e.target.value)}
                          className="w-full bg-white border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="enquiry-destination" className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Destination / Package</label>
                  <input
                    id="enquiry-destination"
                    type="text"
                    required
                    placeholder="e.g. Bali, Indonesia or Package Name"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none transition-all"
                  />
                </div>

                <div>
                  <label htmlFor="enquiry-travel-date" className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Travel Date</label>
                  <input
                    id="enquiry-travel-date"
                    type="date"
                    required
                    value={travelDate}
                    onChange={(e) => setTravelDate(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none transition-all"
                  />
                </div>

                <TravellersSelector
                  adults={adults}
                  childrenCount={children}
                  childAges={childAges}
                  idPrefix="enquiry"
                  onAdultsChange={(nextAdults) => setAdults(String(nextAdults))}
                  onChildrenChange={(nextChildren, nextAges) => {
                    setChildren(String(nextChildren))
                    setChildAges(nextAges)
                  }}
                  onChildAgesChange={setChildAges}
                />

                <div>
                  <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Accommodation Class</label>
                  <select
                    value={accommodations}
                    onChange={(e) => setAccommodations(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none transition-all"
                  >
                    <option value="5-Star Luxury">5-Star Luxury Resort</option>
                    <option value="4-Star Boutique">4-Star Boutique Hotel</option>
                    <option value="Private Villa">Private Villa / Estate</option>
                    <option value="Standard">Standard Comfort</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="lead-source-select" className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Lead Acquisition Source *</label>
                  <select
                    id="lead-source-select"
                    value={leadSource}
                    onChange={(e) => setLeadSource(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none transition-all"
                  >
                    {['Instagram', 'Facebook', 'LinkedIn', 'Google/Search', 'Referral', 'Walk-in', 'Direct/Other'].map(src => (
                      <option key={src} value={src}>{src}</option>
                    ))}
                  </select>
                </div>

                {leadSource === 'Referral' && (
                  <div className="animate-in fade-in duration-150">
                    <label className="block text-xs font-bold text-amber-800 uppercase tracking-wider mb-1.5">Referral Name *</label>
                    <input
                      type="text"
                      required={leadSource === 'Referral'}
                      placeholder="Name of referrer (client, partner, or agent)"
                      value={referralName}
                      onChange={(e) => setReferralName(e.target.value)}
                      className="w-full bg-amber-50/50 border border-amber-300 focus:border-amber-500 rounded-lg p-3 text-sm text-stone-855 outline-none transition-all"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Special Directives / Notes</label>
                  <textarea
                    rows="3"
                    placeholder="Specific preferences, dietary needs, honeymoon request..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none resize-none transition-all"
                  ></textarea>
                </div>
              </div>

              {/* Fixed / Sticky Action Footer */}
              <div className="px-6 py-4 border-t border-stone-100 flex justify-end gap-3 shrink-0 bg-stone-50/60 rounded-b-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false)
                    setLeadSource('Instagram')
                    setReferralName('')
                  }}
                  className="px-5 py-2.5 border border-stone-200 rounded-xl text-xs sm:text-sm font-semibold text-stone-600 hover:bg-stone-100 active:scale-95 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs sm:text-sm font-bold shadow active:scale-95 transition-all cursor-pointer"
                >
                  Submit Enquiry
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-stone-900 tracking-tight">Enquiries</h2>
          <p className="text-xs text-stone-500 font-light mt-0.5">
            {filtered.length} {filtered.length === 1 ? 'enquiry' : 'enquiries'}
            {search ? ' matched' : ' total'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 items-center">
          {/* Status Filter Tabs */}
          <div className="inline-flex rounded-xl bg-stone-100 p-1 border border-stone-200 text-xs font-semibold">
            {[
              { id: 'all', label: `All (${enquiries.length})` },
              { id: 'active', label: `Active (${enquiries.filter(e => e.status !== 'converted').length})` },
              { id: 'converted', label: `Converted (${enquiries.filter(e => e.status === 'converted').length})` }
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <input
              type="text"
              placeholder="Search enquiries..."
              aria-label="Search enquiries"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-48 pl-9 pr-3 py-2 border border-stone-200 rounded-xl text-xs font-medium placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400 bg-white"
            />
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>

          {/* Customizable Date Range Filtering */}
          <div className="flex items-center gap-1.5 bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-1 text-xs">
            <span className="text-[10px] font-bold text-stone-400 uppercase">From:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="bg-transparent text-stone-700 outline-none text-xs cursor-pointer"
              title="Filter from date"
              aria-label="Filter from date"
            />
            <span className="text-[10px] font-bold text-stone-400 uppercase ml-1">To:</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="bg-transparent text-stone-700 outline-none text-xs cursor-pointer"
              title="Filter to date"
              aria-label="Filter to date"
            />
            {(fromDate || toDate) && (
              <button
                type="button"
                onClick={() => { setFromDate(''); setToDate(''); }}
                className="text-stone-400 hover:text-stone-600 text-xs px-1 cursor-pointer font-bold"
                title="Clear date range"
              >
                ✕
              </button>
            )}
          </div>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={() => fetchEnquiries(false)}
            disabled={loading}
            className="p-2 border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 rounded-xl text-xs font-semibold shadow-xs active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Refresh enquiries"
          >
            <svg className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-600' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>

          {/* Export to Excel Button */}
          <button
            type="button"
            onClick={handleExportExcel}
            className="py-2 px-3 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold shadow-sm active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
            title="Export filtered enquiries to Excel (.xlsx)"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Export to Excel
          </button>

          <button
            onClick={() => setShowAddForm(true)}
            className="py-2 px-3.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow-sm active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Create Enquiry
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-12 text-center">
          <p className="text-sm text-stone-500 font-light">
            {search ? 'No enquiries match your search.' : 'No enquiries yet.'}
          </p>
        </div>
      ) : !isWideScreen ? (
        /* Card/row-list layout under 1440px to prevent horizontal scrolling */
        <div className="space-y-3">
          {filtered.map((enq) => {
            const isUpdating = updatingId === enq.id
            return (
              <article
                key={enq.id}
                onClick={() => onSelectEnquiry && onSelectEnquiry(enq.id)}
                className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 hover:border-amber-300 hover:shadow-sm transition-all cursor-pointer space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-stone-700 bg-stone-100 px-2 py-0.5 rounded-md" title={enq.id}>
                        {enq.shortRef || enq.id}
                      </span>
                      <span className="text-sm font-bold text-stone-900 truncate">{enq.name}</span>
                      {(enq.leadSource === 'Itinerary Download' || enq.isItineraryDownload || enq.source === 'itinerary_download') && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 text-purple-700 border border-purple-200">
                          Itinerary Download
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 mt-1 truncate">
                      {enq.email}{enq.phone ? ` • ${enq.phone}` : ''}
                    </p>
                  </div>
                  <span className="text-xs text-stone-500 whitespace-nowrap">{formatDate(enq.submittedAt)}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-stone-700 bg-stone-50/70 rounded-xl p-3 border border-stone-100">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-stone-400">Destination</span>
                    <span className="font-semibold text-stone-800 truncate block">{enq.destination || '—'}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-stone-400">Travel Date</span>
                    <span className="font-medium text-stone-700">{formatDate(enq.travelDate)}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-stone-400">Guests / Source</span>
                    {(() => {
                      const eAdults = enq.adults ?? enq.preferences?.adults
                      const eChildren = enq.children ?? enq.preferences?.children
                      const childrenCount = Number(eChildren ?? 0)
                      const rawChildAges = Array.isArray(enq.childAges) && enq.childAges.length > 0
                        ? enq.childAges
                        : (Array.isArray(enq.preferences?.childAges) ? enq.preferences.childAges : [])
                      const agesText = childrenCount > 0 && rawChildAges.length > 0
                        ? ` (${rawChildAges.slice(0, childrenCount).map(formatChildAgeShort).join(', ')})`
                        : ''
                      const hasSplit = eAdults !== undefined || eChildren !== undefined
                      return (
                        <div className="font-medium text-stone-700">
                          <span>{enq.guests} • {enq.leadSource || (enq.isItineraryDownload ? 'Itinerary Download' : 'Direct/Other')}</span>
                          {hasSplit && (
                            <span className="block text-[10px] text-stone-500">
                              {Number(eAdults ?? enq.guests ?? 1)}A · {childrenCount}C{agesText}
                            </span>
                          )}
                          {enq.leadSource === 'Referral' && enq.referralName && (
                            <span className="block text-[10px] text-amber-700 font-medium truncate">
                              via {enq.referralName}
                            </span>
                          )}
                        </div>
                      )
                    })()}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
                  <select
                    aria-label={`Status for ${enq.name}`}
                    value={enq.status || 'logged'}
                    disabled={isUpdating}
                    onChange={(e) => updateStatus(enq.id, e.target.value)}
                    className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border cursor-pointer outline-none ${STATUS_COLORS[enq.status] || STATUS_COLORS.logged}`}
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>{STATUS_LABELS[s] || s}</option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2">
                    {enq.phone && (
                      <a
                        href={generateWhatsAppUrl(enq, packages)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`WhatsApp ${enq.name}`}
                        aria-label={`WhatsApp ${enq.name}`}
                        className="p-2 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white border border-emerald-200/80 transition-all"
                      >
                        <WhatsAppIcon className="w-4 h-4 fill-current" />
                      </a>
                    )}
                    {enq.email && (
                      <button
                        type="button"
                        onClick={() => setPreviewEmailEnquiry(enq)}
                        title={`Preview Concierge Email for ${enq.name}`}
                        aria-label={`Preview Concierge Email for ${enq.name}`}
                        className="p-2 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-600 hover:text-white border border-amber-200/80 transition-all cursor-pointer"
                      >
                        <MailIcon className="w-4 h-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(enq)}
                        title={`Delete enquiry ${enq.shortRef || enq.id}`}
                        aria-label={`Delete enquiry ${enq.shortRef || enq.id}`}
                        className="p-2 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white border border-rose-200/80 transition-all cursor-pointer"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        /* Full table on wide monitors (>= 1440px) — 6 compact columns, zero horizontal scroll */
        <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-[11px]">
                  <th className="text-left px-3 py-3 font-bold text-stone-600 uppercase tracking-wider">Ref ID</th>
                  <th className="text-left px-3 py-3 font-bold text-stone-600 uppercase tracking-wider">Customer</th>
                  <th className="text-left px-3 py-3 font-bold text-stone-600 uppercase tracking-wider">Destination</th>
                  <th className="text-left px-3 py-3 font-bold text-stone-600 uppercase tracking-wider">Travel Date</th>
                  <th className="text-center px-3 py-3 font-bold text-stone-600 uppercase tracking-wider">Guests</th>
                  <th className="text-right px-3 py-3 font-bold text-stone-600 uppercase tracking-wider">Status & Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((enq) => {
                  const isUpdating = updatingId === enq.id

                  return (
                    <tr
                      key={enq.id}
                      className="hover:bg-stone-50/80 transition-colors cursor-pointer"
                      onClick={() => onSelectEnquiry && onSelectEnquiry(enq.id)}
                    >
                      <td className="px-3 py-3 font-mono text-xs text-stone-700 font-semibold whitespace-nowrap" title={enq.id}>
                        {enq.shortRef || enq.id}
                      </td>
                      <td className="px-3 py-3 max-w-[230px]">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-stone-800 truncate">{enq.name}</span>
                            {(enq.leadSource === 'Itinerary Download' || enq.isItineraryDownload || enq.source === 'itinerary_download') && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 text-purple-700 border border-purple-200">
                                Itinerary Download
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-stone-500 truncate">
                            <span className="truncate">{enq.email}</span>
                            {enq.phone && (
                              <>
                                <span aria-hidden="true">•</span>
                                <span className="font-mono tabular-nums shrink-0">{enq.phone}</span>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-stone-500 truncate">
                            <span className="font-semibold text-stone-600 truncate">
                              {enq.leadSource || (enq.isItineraryDownload ? 'Itinerary Download' : 'Direct/Other')}
                            </span>
                            {enq.leadSource === 'Referral' && enq.referralName && (
                              <span className="text-amber-700 font-medium truncate">
                                via {enq.referralName}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-stone-700 font-medium max-w-[180px]">
                        <span className="block truncate" title={enq.destination}>{enq.destination}</span>
                      </td>
                      <td className="px-3 py-3 text-stone-600 text-xs whitespace-nowrap">{formatDate(enq.travelDate)}</td>
                      <td className="px-3 py-3 text-center text-stone-600 whitespace-nowrap">
                        {(() => {
                          const eAdults = enq.adults ?? enq.preferences?.adults
                          const eChildren = enq.children ?? enq.preferences?.children
                          const childrenCount = Number(eChildren ?? 0)
                          const rawChildAges = Array.isArray(enq.childAges) && enq.childAges.length > 0
                            ? enq.childAges
                            : (Array.isArray(enq.preferences?.childAges) ? enq.preferences.childAges : [])
                          const agesText = childrenCount > 0 && rawChildAges.length > 0
                            ? ` (${rawChildAges.slice(0, childrenCount).map(formatChildAgeShort).join(', ')})`
                            : ''
                          const hasSplit = eAdults !== undefined || eChildren !== undefined
                          return (
                            <div>
                              <span className="font-semibold text-stone-800">{enq.guests}</span>
                              {hasSplit && (
                                <span className="block text-[10px] text-stone-500">
                                  {Number(eAdults ?? enq.guests ?? 1)}A · {childrenCount}C{agesText}
                                </span>
                              )}
                            </div>
                          )
                        })()}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex flex-col items-end gap-1" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <select
                              value={enq.status || 'logged'}
                              disabled={isUpdating}
                              onChange={(e) => updateStatus(enq.id, e.target.value)}
                              className={`text-[11px] font-bold px-2 py-1 rounded-lg border cursor-pointer outline-none transition-all ${STATUS_COLORS[enq.status] || STATUS_COLORS.logged}`}
                            >
                              {STATUS_OPTIONS.map((s) => (
                                <option key={s} value={s}>{STATUS_LABELS[s] || s}</option>
                              ))}
                            </select>

                            {enq.phone && (
                              <a
                                href={generateWhatsAppUrl(enq, packages)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                title={`WhatsApp ${enq.name}`}
                                className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white border border-emerald-200/80 transition-all cursor-pointer flex items-center justify-center shrink-0"
                              >
                                <WhatsAppIcon className="w-3.5 h-3.5 fill-current" />
                              </a>
                            )}

                            {enq.email && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setPreviewEmailEnquiry(enq)
                                }}
                                title={`Preview Concierge Email for ${enq.name}`}
                                className="p-1.5 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-600 hover:text-white border border-amber-200/80 transition-all cursor-pointer flex items-center justify-center shrink-0"
                              >
                                <MailIcon className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {canDelete && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setDeleteTarget(enq)
                                }}
                                title={`Delete enquiry ${enq.shortRef || enq.id}`}
                                aria-label={`Delete enquiry ${enq.shortRef || enq.id}`}
                                className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white border border-rose-200/80 transition-all cursor-pointer flex items-center justify-center shrink-0"
                              >
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            )}

                            {enq.status !== 'converted' ? (
                              <button
                                type="button"
                                disabled={isUpdating}
                                onClick={() => convertToBooking(enq.id)}
                                title="Push to Booking section"
                                className="px-2 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-[10px] font-bold shadow-xs active:scale-95 transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                {isUpdating ? (
                                  <span className="w-3 h-3 border border-current border-t-transparent rounded-full animate-spin" />
                                ) : (
                                  <span>Push to Booking</span>
                                )}
                              </button>
                            ) : (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/90 border border-emerald-200 px-2 py-0.5 rounded-md whitespace-nowrap">
                                ✓ In Bookings
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-stone-400 whitespace-nowrap">
                            Submitted {formatDate(enq.submittedAt)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Delete Enquiry Confirmation Modal (Admin only) */}
      {deleteTarget && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-sm">
          <div className="bg-white border border-stone-200 rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <h3 className="text-base font-bold text-stone-900">Delete Enquiry</h3>
            <p className="text-sm text-stone-600">
              Permanently delete enquiry <span className="font-mono font-semibold text-stone-900">{deleteTarget.shortRef || deleteTarget.id}</span> from <span className="font-semibold text-stone-900">{deleteTarget.name}</span>? This cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 border border-stone-200 text-stone-700 rounded-xl text-xs font-semibold hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={handleDeleteEnquiry}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {deletingId ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Styled Email Preview Modal */}
      {previewEmailEnquiry && (
        <EmailPreviewModal
          isOpen={!!previewEmailEnquiry}
          onClose={() => setPreviewEmailEnquiry(null)}
          enquiry={previewEmailEnquiry}
          packages={packages}
        />
      )}
    </div>
  )
}
