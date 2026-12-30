import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { validateEmail, validatePhone, validateName } from '../utils/validation'
import TravellersSelector from './TravellersSelector'
import { syncChildAges } from '../utils/travellers'
import useModalFocusTrap from '../utils/useModalFocusTrap'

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

const LEAD_SOURCES = ['Instagram', 'Facebook', 'LinkedIn', 'Google/Search', 'Referral', 'Walk-in', 'Direct/Other']

export default function EnquiryFormModal({
  isOpen,
  onClose,
  API_URL,
  authHeaders,
  addNotification,
  clients = [],
  setClients,
  editingEnquiry = null,
  onCreated,
  onUpdated,
}) {
  const isEditMode = Boolean(editingEnquiry)
  const modalRef = useModalFocusTrap(isOpen)

  const initialAdults = editingEnquiry
    ? (editingEnquiry.adults ?? editingEnquiry.preferences?.adults ?? editingEnquiry.guests ?? 1)
    : 2
  const initialChildren = editingEnquiry
    ? (editingEnquiry.children ?? editingEnquiry.preferences?.children ?? 0)
    : 0
  const initialChildAges = editingEnquiry
    ? syncChildAges(
        Array.isArray(editingEnquiry.childAges) && editingEnquiry.childAges.length > 0
          ? editingEnquiry.childAges
          : (Array.isArray(editingEnquiry.preferences?.childAges) ? editingEnquiry.preferences.childAges : []),
        Number(initialChildren) || 0
      )
    : []

  const [clientMode, setClientMode] = useState('existing')
  const [selectedClient, setSelectedClient] = useState('')
  const [newClientName, setNewClientName] = useState(editingEnquiry?.name || '')
  const [newClientEmail, setNewClientEmail] = useState(editingEnquiry?.email || '')
  const [newClientPhone, setNewClientPhone] = useState(editingEnquiry?.phone || '')
  const [newClientLocation, setNewClientLocation] = useState('')

  const [destination, setDestination] = useState(editingEnquiry?.destination || '')
  const [travelDate, setTravelDate] = useState(editingEnquiry?.travelDate ? String(editingEnquiry.travelDate).slice(0, 10) : '')
  const [adults, setAdults] = useState(String(initialAdults))
  const [children, setChildren] = useState(String(initialChildren))
  const [childAges, setChildAges] = useState(initialChildAges)
  const [accommodations, setAccommodations] = useState(editingEnquiry?.preferences?.accommodations || '5-Star Luxury')
  const [notes, setNotes] = useState(editingEnquiry?.notes || '')
  const [leadSource, setLeadSource] = useState(editingEnquiry ? (editingEnquiry.leadSource || editingEnquiry.preferences?.leadSource || 'Direct/Other') : 'Instagram')
  const [referralName, setReferralName] = useState(editingEnquiry?.referralName || editingEnquiry?.preferences?.referralName || '')
  const [status, setStatus] = useState(editingEnquiry?.status || 'logged')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && !saving) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, saving, onClose])

  if (!isOpen || typeof document === 'undefined') return null

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return

    if (!destination.trim()) {
      if (addNotification) addNotification('Please enter a Destination / Package', 'warning')
      return
    }
    if (!isEditMode && !travelDate) {
      if (addNotification) addNotification('Please enter Destination and Travel Date', 'warning')
      return
    }

    const adultsCount = parseInt(adults, 10)
    const childrenCount = parseInt(children, 10)
    if (isNaN(adultsCount) || adultsCount < 0) {
      if (addNotification) addNotification('Adults cannot be negative', 'warning')
      return
    }
    if (isNaN(childrenCount) || childrenCount < 0) {
      if (addNotification) addNotification('Children cannot be negative', 'warning')
      return
    }
    const totalGuests = adultsCount + childrenCount
    if (totalGuests < 1) {
      if (addNotification) addNotification('At least 1 traveller (adults + children) is required', 'warning')
      return
    }
    if (!isEditMode && adultsCount < 1) {
      if (addNotification) addNotification('Adults must be at least 1', 'warning')
      return
    }
    const resolvedChildAges = childrenCount > 0 ? syncChildAges(childAges, childrenCount) : []

    if (isEditMode) {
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
      const phoneCheck = validatePhone(newClientPhone)
      if (!phoneCheck.isValid) {
        if (addNotification) addNotification(phoneCheck.error, 'warning')
        return
      }

      const payload = {
        name: nameCheck.normalized,
        email: emailCheck.normalized,
        phone: (phoneCheck.formatted || newClientPhone.trim()).replace(/[\s()-]/g, ''),
        destination: destination.trim(),
        travelDate: travelDate || null,
        guests: totalGuests,
        adults: adultsCount,
        children: childrenCount,
        childAges: resolvedChildAges,
        notes,
        preferences: {
          ...(editingEnquiry.preferences || {}),
          accommodations,
          adults: adultsCount,
          children: childrenCount,
          childAges: resolvedChildAges,
        },
        leadSource: leadSource || 'Direct/Other',
        referralName: leadSource === 'Referral' ? (referralName.trim() || null) : null,
        status,
      }

      setSaving(true)
      try {
        const headers = typeof authHeaders === 'function' ? authHeaders() : (authHeaders || {})
        const res = await fetch(`${API_URL}/api/enquiries/${encodeURIComponent(editingEnquiry.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify(payload),
        })
        const json = await res.json().catch(() => ({}))
        if (res.ok) {
          const updated = json.data || { ...editingEnquiry, ...payload }
          if (addNotification) addNotification(`Updated Enquiry ${editingEnquiry.shortRef || editingEnquiry.id}`, 'success')
          if (onUpdated) onUpdated(updated)
          onClose()
        } else {
          const errorMsg = json.errors?.[0]?.message || json.message || json.error || 'Failed to update enquiry'
          if (addNotification) addNotification(errorMsg, 'error')
        }
      } catch (err) {
        console.error('Error updating enquiry:', err)
        if (addNotification) addNotification('Network error updating enquiry', 'error')
      } finally {
        setSaving(false)
      }
      return
    }

    // Create mode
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
        const newClientId = `CLI-${crypto.randomUUID()}`
        const newClientObj = {
          id: newClientId,
          name: clientName,
          email: clientEmail,
          phone: clientPhone,
          country: newClientLocation.trim() || 'United States',
          avatar: '',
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
          logs: [{ time: new Date().toISOString().replace('T', ' ').substring(0, 16), text: 'System: Client profile created via New Enquiry' }]
        }
        if (setClients) {
          setClients(prev => [newClientObj, ...prev])
        }
      }
    }

    const cleanPhone = clientPhone.replace(/[\s()-]/g, '')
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

    setSaving(true)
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
        if (addNotification) addNotification(`Created Enquiry #${createdId} for ${clientName}`, 'success')
        if (onCreated) onCreated(createdEnquiry)
        onClose()
      } else {
        const errorMsg = json.errors?.[0]?.message || json.message || json.error || 'Failed to create enquiry'
        if (addNotification) addNotification(errorMsg, 'error')
      }
    } catch (createErr) {
      console.error('Error creating enquiry:', createErr)
      if (addNotification) addNotification('Network error creating enquiry', 'error')
    } finally {
      setSaving(false)
    }
  }

  return createPortal(
    <div
      ref={modalRef}
      tabIndex={-1}
      className="fixed inset-0 bg-stone-900/60 backdrop-blur-md flex items-center justify-center z-[100] p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="enquiry-modal-title"
    >
      <div className="bg-white border border-stone-200/90 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col my-auto overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="px-6 py-4 sm:px-8 sm:py-5 border-b border-stone-100 flex justify-between items-center bg-stone-50/50 shrink-0">
          <div>
            <h3 id="enquiry-modal-title" className="text-base sm:text-lg font-bold text-stone-900">
              {isEditMode ? 'Edit Enquiry' : 'Log New Custom Enquiry'}
            </h3>
            <p className="text-xs text-stone-500 font-light mt-0.5">
              {isEditMode
                ? `Update enquiry details for ${editingEnquiry.shortRef || editingEnquiry.id}`
                : 'Capture incoming travel leads and preferences'}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-stone-200/70 text-stone-400 hover:text-stone-600 transition-colors cursor-pointer disabled:opacity-50"
            title="Close (Esc)"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1 overflow-hidden">
          <div className="p-6 sm:p-8 overflow-y-auto overflow-x-hidden space-y-6 flex-1 min-w-0 custom-scrollbar">
            {isEditMode ? (
              <div className="space-y-3 bg-stone-50/70 p-4 rounded-xl border border-stone-200/70">
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider">Traveller Contact</label>
                <div>
                  <label htmlFor="edit-enquiry-name" className="block text-[11px] font-semibold text-stone-600 mb-1">Full Name *</label>
                  <input
                    id="edit-enquiry-name"
                    type="text"
                    required
                    placeholder="Client Full Name *"
                    value={newClientName}
                    onChange={(e) => setNewClientName(e.target.value)}
                    className="w-full bg-white border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="edit-enquiry-email" className="block text-[11px] font-semibold text-stone-600 mb-1">Email Address *</label>
                    <input
                      id="edit-enquiry-email"
                      type="email"
                      required
                      placeholder="Email Address *"
                      value={newClientEmail}
                      onChange={(e) => setNewClientEmail(e.target.value)}
                      className="w-full bg-white border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-enquiry-phone" className="block text-[11px] font-semibold text-stone-600 mb-1">Phone *</label>
                    <input
                      id="edit-enquiry-phone"
                      type="text"
                      required
                      placeholder="Phone (e.g. +1 202-555-0199)"
                      value={newClientPhone}
                      onChange={(e) => setNewClientPhone(e.target.value)}
                      className="w-full bg-white border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                    />
                  </div>
                </div>
              </div>
            ) : (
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
            )}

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

            <div className={isEditMode ? 'grid grid-cols-1 sm:grid-cols-2 gap-4' : ''}>
              <div>
                <label htmlFor="enquiry-travel-date" className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                  Travel Date {isEditMode && <span className="font-normal text-stone-400 normal-case">(optional)</span>}
                </label>
                <input
                  id="enquiry-travel-date"
                  type="date"
                  required={!isEditMode}
                  value={travelDate}
                  onChange={(e) => setTravelDate(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none transition-all"
                />
              </div>

              {isEditMode && (
                <div>
                  <label htmlFor="edit-enquiry-status" className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Status</label>
                  <select
                    id="edit-enquiry-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none transition-all"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>{STATUS_LABELS[s] || s}</option>
                    ))}
                  </select>
                </div>
              )}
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
                {(isEditMode && leadSource === 'Itinerary Download' ? [...LEAD_SOURCES, 'Itinerary Download'] : LEAD_SOURCES).map(src => (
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

          <div className="px-6 py-4 border-t border-stone-100 flex justify-end gap-3 shrink-0 bg-stone-50/60 rounded-b-2xl">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-5 py-2.5 border border-stone-200 rounded-xl text-xs sm:text-sm font-semibold text-stone-600 hover:bg-stone-100 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs sm:text-sm font-bold shadow active:scale-95 transition-all cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : (isEditMode ? 'Save Changes' : 'Submit Enquiry')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}
