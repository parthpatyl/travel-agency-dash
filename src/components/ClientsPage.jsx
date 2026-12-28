import { useState, useEffect, useCallback, useRef } from 'react'
import { createPortal } from 'react-dom'
import * as XLSX from 'xlsx'
import { roleHas } from '../utils/permissions'
import ReadOnlyBanner from './ReadOnlyBanner'
import { validateEmail, validatePhone, validateName, sanitizeSpreadsheetRows } from '../utils/validation'
import { formatCurrency } from '../utils/currency'
import { DEFAULT_AVATAR_IMAGE } from '../utils/image'
import OptimizedImage from './OptimizedImage'
import TravellersSelector from './TravellersSelector'
import { syncChildAges, formatChildAgeLabel, formatChildAgeShort } from '../utils/travellers'
import useModalFocusTrap from '../utils/useModalFocusTrap'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import useIsWideScreen from '../hooks/useIsWideScreen'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const DEFAULT_AVATAR = DEFAULT_AVATAR_IMAGE

const calculatePassportStatus = (expiresStr) => {
  if (!expiresStr || expiresStr === 'Pending' || expiresStr === 'Not Listed') return 'Pending'
  const expDate = new Date(expiresStr)
  if (isNaN(expDate.getTime())) return 'Pending'
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  expDate.setHours(0, 0, 0, 0)
  if (expDate < today) return 'Expired'
  const sixMonths = new Date(today)
  sixMonths.setMonth(today.getMonth() + 6)
  if (expDate <= sixMonths) return 'Expiring Soon'
  return 'Valid'
}

// formatPhoneDisplay
const formatPhoneDisplay = (phone) => {
  if (!phone) return ''
  return phone
}

export default function ClientsPage({ clients = [], setClients, bookings = [], initialSelectedClientId = null, onSelectClient = null, onBookForClient = null, user = { role: 'admin' }, addNotification }) {
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 250)
  const isWideScreen = useIsWideScreen(1440)
  const searchInputRef = useRef(null)
  const [selectedClient, setSelectedClient] = useState(() => {
    if (initialSelectedClientId) {
      return clients.find(c => c.id === initialSelectedClientId) || null
    }
    return null
  })

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    if (initialSelectedClientId) {
      const found = clients.find(c => c.id === initialSelectedClientId)
      if (found && (!selectedClient || selectedClient.id !== initialSelectedClientId)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSelectedClient(found)
      }
    }
  }, [initialSelectedClientId, clients]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (onSelectClient) {
      onSelectClient(selectedClient ? selectedClient.id : null)
    }
  }, [selectedClient, onSelectClient])
  const [toast, setToast] = useState(null)
  const showToast = useCallback((message, type = 'warning') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3500)
  }, [])
  const canWriteClient = roleHas(user?.role, 'write:clients.profile')
  const canDeleteClient = roleHas(user?.role, 'delete:clients')
  const [showAddForm, setShowAddForm] = useState(false)
  const [showEditForm, setShowEditForm] = useState(false)
  const addClientModalRef = useModalFocusTrap(showAddForm)
  const editClientModalRef = useModalFocusTrap(showEditForm)
  const [logClient, setLogClient] = useState(null)
  const [logText, setLogText] = useState('')

  // Comprehensive keybindings for ClientsPage (Esc to close modal/deselect, / or Cmd+K search focus, Arrow key / J / K list navigation)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showAddForm) setShowAddForm(false)
        else if (showEditForm) setShowEditForm(false)
        else if (logClient) setLogClient(null)
        else if (selectedClient) setSelectedClient(null)
        return
      }

      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return

      if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key === 'k')) {
        e.preventDefault()
        searchInputRef.current?.focus()
        return
      }

      const filtered = clients.filter(c => 
        (c.name || '').toLowerCase().includes(search.toLowerCase()) || 
        (c.id || '').toLowerCase().includes(search.toLowerCase()) || 
        ((c.email || '').toLowerCase().includes(search.toLowerCase()))
      )

      if (['ArrowDown', 'j'].includes(e.key)) {
        e.preventDefault()
        if (filtered.length === 0) return
        const currentIndex = filtered.findIndex(c => c.id === selectedClient?.id)
        const nextIndex = currentIndex < filtered.length - 1 ? currentIndex + 1 : 0
        setSelectedClient(filtered[nextIndex])
      } else if (['ArrowUp', 'k'].includes(e.key)) {
        e.preventDefault()
        if (filtered.length === 0) return
        const currentIndex = filtered.findIndex(c => c.id === selectedClient?.id)
        const prevIndex = currentIndex > 0 ? currentIndex - 1 : filtered.length - 1
        setSelectedClient(filtered[prevIndex])
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showAddForm, showEditForm, logClient, selectedClient, clients, search])

  const formatDateDisplay = (dateStr) => {
    if (!dateStr) return dateStr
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

  const toDateInputValue = (val) => {
    if (!val || val === 'Pending' || val === 'Not scheduled') return ''
    if (/^\d{4}-\d{2}-\d{2}/.test(val)) return val.substring(0, 10)
    const parsed = Date.parse(val)
    if (!isNaN(parsed)) return new Date(parsed).toISOString().split('T')[0]
    return ''
  }

  const getClientTripSummary = (client) => {
    const clientBookings = bookings.filter(b => b?.client && b.client.toLowerCase() === (client.name || '').toLowerCase())
    const activeBookings = clientBookings.filter(b => (b.status || '').toLowerCase() !== 'cancelled')
    const pool = activeBookings.length > 0 ? activeBookings : clientBookings
    const sortedBookings = [...pool].sort((a, b) => {
      const ta = Date.parse(a?.date || '')
      const tb = Date.parse(b?.date || '')
      if (!isNaN(ta) && !isNaN(tb)) return tb - ta
      return 0
    })
    const latestBooking = sortedBookings[0] || null

    const travelDestination = (
      client.travelDestination ||
      client.preferences?.travelDestination ||
      latestBooking?.package ||
      ''
    ).trim()

    const travelDate = (
      client.travelDate ||
      client.preferences?.travelDate ||
      latestBooking?.date ||
      ''
    ).trim()

    const explicitAdults = client.adults ?? client.preferences?.adults
    const explicitChildren = client.children ?? client.preferences?.children
    const adults = explicitAdults !== undefined && explicitAdults !== null && explicitAdults !== ''
      ? Math.max(1, parseInt(explicitAdults, 10) || 1)
      : Math.max(1, parseInt(latestBooking?.adults ?? latestBooking?.guests ?? 1, 10) || 1)
    const children = explicitChildren !== undefined && explicitChildren !== null && explicitChildren !== ''
      ? Math.max(0, parseInt(explicitChildren, 10) || 0)
      : Math.max(0, parseInt(latestBooking?.children ?? 0, 10) || 0)
    const totalGuests = adults + children
    const rawChildAges = Array.isArray(client.childAges) && client.childAges.length > 0
      ? client.childAges
      : (Array.isArray(client.preferences?.childAges)
          ? client.preferences.childAges
          : (Array.isArray(latestBooking?.childAges) ? latestBooking.childAges : []))
    const childAges = children > 0 ? syncChildAges(rawChildAges, children) : []
    const guestBreakdown = `${totalGuests} ${totalGuests === 1 ? 'Guest' : 'Guests'} · ${adults} ${adults === 1 ? 'Adult' : 'Adults'}, ${children} ${children === 1 ? 'Child' : 'Children'}`

    return {
      travelDestination,
      travelDate,
      adults,
      children,
      childAges,
      totalGuests,
      guestBreakdown,
      clientBookings,
    }
  }

  const getClientStats = (clientName) => {
    const clientBookings = bookings.filter(b => (b.client || '').toLowerCase() === (clientName || '').toLowerCase())
    const activeBookings = clientBookings.filter(b => (b.status || '').toLowerCase() !== 'cancelled')
    const currentCount = clientBookings.length
    const currentVolume = clientBookings.reduce((sum, b) => sum + (Number(b.amount) || 0), 0)
    
    let nextTrip = 'None scheduled'
    const futureBookings = [...activeBookings].sort((a, b) => new Date(a.date) - new Date(b.date))
    if (futureBookings.length > 0) {
      nextTrip = `${futureBookings[0].package} (${futureBookings[0].date})`
    }
    
    return {
      count: currentCount,
      volume: currentVolume,
      nextTrip,
      hasBookings: clientBookings.length > 0,
      activeCount: activeBookings.length
    }
  }

  const clientsWithStats = clients.map(client => {
    const stats = getClientStats(client.name)
    const totalCount = (client.historicalBookingsCount ?? 0) + stats.count
    const totalLtv = (client.historicalLtv ?? 0) + stats.volume
    const currentPassport = client.passport ?? { number: 'Pending', expires: 'Pending', status: 'Valid' }
    const dynamicPassportStatus = calculatePassportStatus(currentPassport.expires)

    // R6: when a client has bookings and all of their bookings are marked as Cancelled, derive client status = 'Cancelled'
    let derivedStatus = client.status || 'Active'
    if (stats.hasBookings && stats.activeCount === 0) {
      derivedStatus = 'Cancelled'
    } else if (stats.activeCount > 0 && (client.status || '').toLowerCase() === 'cancelled') {
      derivedStatus = 'Active'
    }

    return {
      ...client,
      status: derivedStatus,
      bookingsCount: totalCount,
      ltv: `₹${totalLtv.toLocaleString('en-IN')}`,
      nextTrip: stats.nextTrip,
      passport: {
        ...currentPassport,
        status: dynamicPassportStatus !== 'Pending' ? dynamicPassportStatus : (currentPassport.status ?? 'Valid')
      }
    }
  })


  // New Client Creation Form States
  const [newName, setNewName] = useState('')
  const [newAvatar, setNewAvatar] = useState(DEFAULT_AVATAR)
  const [newEmail, setNewEmail] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newTravelDestination, setNewTravelDestination] = useState('')
  const [newTravelDate, setNewTravelDate] = useState('')
  const [newAdults, setNewAdults] = useState('1')
  const [newChildren, setNewChildren] = useState('0')
  const [newChildAges, setNewChildAges] = useState([])
  const [prefAirline, setPrefAirline] = useState('')
  const [prefSeat, setPrefSeat] = useState('Window')
  const [prefRoom, setPrefRoom] = useState('')
  const [prefDietary, setPrefDietary] = useState('None')
  const [passNo, setPassNo] = useState('')
  const [passExp, setPassExp] = useState('')
  const [visaCountry, setVisaCountry] = useState('')
  const [visaExp, setVisaExp] = useState('')
  const [visaClass, setVisaClass] = useState('')
  const [emergName, setEmergName] = useState('')
  const [emergPhone, setEmergPhone] = useState('')
  const [emergRelation, setEmergRelation] = useState('')
  const [agentNotes, setAgentNotes] = useState('')

  // Edit Client Form States
  const [editName, setEditName] = useState('')
  const [editAvatar, setEditAvatar] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editTravelDestination, setEditTravelDestination] = useState('')
  const [editTravelDate, setEditTravelDate] = useState('')
  const [editAdults, setEditAdults] = useState('1')
  const [editChildren, setEditChildren] = useState('0')
  const [editChildAges, setEditChildAges] = useState([])
  const [editPrefAirline, setEditPrefAirline] = useState('')
  const [editPrefSeat, setEditPrefSeat] = useState('Window')
  const [editPrefRoom, setEditPrefRoom] = useState('')
  const [editPrefDietary, setEditPrefDietary] = useState('None')
  const [editPassNo, setEditPassNo] = useState('')
  const [editPassExp, setEditPassExp] = useState('')
  const [editVisaCountry, setEditVisaCountry] = useState('')
  const [editVisaExp, setEditVisaExp] = useState('')
  const [editVisaClass, setEditVisaClass] = useState('')
  const [editEmergName, setEditEmergName] = useState('')
  const [editEmergPhone, setEditEmergPhone] = useState('')
  const [editEmergRelation, setEditEmergRelation] = useState('')
  const [editAgentNotes, setEditAgentNotes] = useState('')

  const handleAvatarUpload = async (e, isEdit = false) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 5 * 1024 * 1024) {
      if (addNotification) addNotification('File size exceeds the 5MB limit!', 'warning')
      return
    }

    const formData = new FormData()
    formData.append('image', file)

    try {
      if (addNotification) addNotification('Uploading avatar...', 'info')
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
      const token = localStorage.getItem('kraft_token')
      const response = await fetch(`${API_URL}/api/upload`, { headers: token ? { 'Authorization': `Bearer ${token}` } : {},
        method: 'POST',
        body: formData
      })

      if (!response.ok) {
        const errData = await response.json()
        throw new Error(errData.error || 'Failed to upload image')
      }

      const data = await response.json()
      if (isEdit) {
        setEditAvatar(data.imageUrl)
      } else {
        setNewAvatar(data.imageUrl)
      }
      if (addNotification) addNotification('Avatar uploaded successfully!', 'success')
    } catch (err) {
      console.error(err)
      if (addNotification) addNotification(err.message || 'Avatar upload failed', 'error')
    }
  }

  const handleAddClient = (e) => {
    e.preventDefault()
    const nameCheck = validateName(newName)
    if (!nameCheck.isValid) {
      showToast(nameCheck.error)
      return
    }
    const emailCheck = validateEmail(newEmail)
    if (!emailCheck.isValid) {
      showToast(emailCheck.error)
      return
    }
    const phoneCheck = validatePhone(newPhone)
    if (!phoneCheck.isValid) {
      showToast(phoneCheck.error)
      return
    }
    const adultsNum = parseInt(newAdults, 10)
    if (isNaN(adultsNum) || adultsNum < 1) {
      showToast('Adults must be at least 1.')
      return
    }
    const childrenNum = parseInt(newChildren, 10)
    if (isNaN(childrenNum) || childrenNum < 0) {
      showToast('Children cannot be negative.')
      return
    }
    if (passNo.trim() && !passExp) {
      showToast('Please provide the passport expiry date.')
      return
    }
    if (passExp && !passNo.trim()) {
      showToast('Please provide the passport number.')
      return
    }
    if (visaCountry.trim() && !visaExp) {
      showToast('Please provide the visa expiry date.')
      return
    }
    if (visaExp && !visaCountry.trim()) {
      showToast('Please provide the visa target country.')
      return
    }
    if (emergPhone.trim()) {
      const emergCheck = validatePhone(emergPhone)
      if (!emergCheck.isValid) {
        showToast(`Emergency contact: ${emergCheck.error}`)
        return
      }
    }

    const calculatedStatus = calculatePassportStatus(passExp)
    const destTrimmed = newTravelDestination.trim()
    const dateTrimmed = newTravelDate.trim()

    const resolvedNewChildAges = childrenNum > 0 ? syncChildAges(newChildAges, childrenNum) : []

    const newClientObj = {
      id: `C-${crypto.randomUUID()}`,
      name: newName,
      email: newEmail,
      phone: newPhone,
      status: 'Active',
      tier: 'Silver',
      ltv: '₹0',
      bookingsCount: 0,
      avatar: newAvatar,
      travelDestination: destTrimmed,
      travelDate: dateTrimmed,
      adults: adultsNum,
      children: childrenNum,
      childAges: resolvedNewChildAges,
      guests: adultsNum + childrenNum,
      preferences: {
        airline: prefAirline || 'Standard Carrier',
        seat: prefSeat,
        room: prefRoom || 'Standard King',
        dietary: prefDietary,
        travelDestination: destTrimmed,
        travelDate: dateTrimmed,
        adults: adultsNum,
        children: childrenNum,
        childAges: resolvedNewChildAges
      },
      passport: {
        number: passNo || 'Pending',
        expires: passExp || 'Pending',
        status: calculatedStatus
      },
      visa: {
        country: visaCountry || 'Pending',
        expires: visaExp || 'Pending',
        class: visaClass || 'Tourist'
      },
      emergencyContact: {
        name: emergName || 'Not Listed',
        phone: emergPhone || 'Not Listed',
        relation: emergRelation || 'Not Listed'
      },
      notes: agentNotes || 'No notes added yet.',
      lastContact: new Date().toISOString().split('T')[0],
      nextTrip: destTrimmed && dateTrimmed ? `${destTrimmed} (${dateTrimmed})` : (destTrimmed || 'None scheduled'),
      logs: [
        { time: new Date().toISOString().replace('T', ' ').substring(0, 16), text: 'System: Client profile initialized' }
      ]
    }

    setClients([newClientObj, ...clients])
    setSelectedClient(newClientObj)
    setShowAddForm(false)
    if (addNotification) {
      addNotification(`Client ${newClientObj.name} initialized successfully`, 'success')
    }

    // Reset creation fields
    setNewName('')
    setNewAvatar(DEFAULT_AVATAR)
    setNewEmail('')
    setNewPhone('')
    setNewTravelDestination('')
    setNewTravelDate('')
    setNewAdults('1')
    setNewChildren('0')
    setNewChildAges([])
    setPrefAirline('')
    setPrefSeat('Window')
    setPrefRoom('')
    setPrefDietary('None')
    setPassNo('')
    setPassExp('')
    setVisaCountry('')
    setVisaExp('')
    setVisaClass('')
    setEmergName('')
    setEmergPhone('')
    setEmergRelation('')
    setAgentNotes('')
  }

  const handleOpenEdit = (client) => {
    if (!canWriteClient) {
      if (addNotification) addNotification('You do not have permission to edit clients', 'error')
      return
    }
    setEditName(client.name)
    setEditAvatar(client.avatar || '')
    setEditEmail(client.email)
    setEditPhone(client.phone)
    setEditTravelDestination(client.travelDestination || client.preferences?.travelDestination || '')
    setEditTravelDate(toDateInputValue(client.travelDate || client.preferences?.travelDate || ''))
    const initAdults = client.adults ?? client.preferences?.adults ?? 1
    const initChildren = Number(client.children ?? client.preferences?.children ?? 0)
    const initAges = Array.isArray(client.childAges) && client.childAges.length > 0
      ? client.childAges
      : (Array.isArray(client.preferences?.childAges) ? client.preferences.childAges : [])
    setEditAdults(String(initAdults))
    setEditChildren(String(initChildren))
    setEditChildAges(initChildren > 0 ? syncChildAges(initAges, initChildren) : [])
    setEditPrefAirline(client.preferences?.airline || '')
    setEditPrefSeat(client.preferences?.seat || 'Window')
    setEditPrefRoom(client.preferences?.room || '')
    setEditPrefDietary(client.preferences?.dietary || 'None')
    setEditPassNo(client.passport?.number || '')
    setEditPassExp(client.passport?.expires || '')
    setEditVisaCountry(client.visa?.country || '')
    setEditVisaExp(client.visa?.expires || '')
    setEditVisaClass(client.visa?.class || '')
    setEditEmergName(client.emergencyContact?.name || '')
    setEditEmergPhone(client.emergencyContact?.phone || '')
    setEditEmergRelation(client.emergencyContact?.relation || '')
    setEditAgentNotes(client.notes || '')
    setShowEditForm(true)
  }

  const handleSaveEdit = (e) => {
    e.preventDefault()
    const nameCheck = validateName(editName)
    if (!nameCheck.isValid) {
      showToast(nameCheck.error)
      return
    }
    const emailCheck = validateEmail(editEmail)
    if (!emailCheck.isValid) {
      showToast(emailCheck.error)
      return
    }
    const phoneCheck = validatePhone(editPhone)
    if (!phoneCheck.isValid) {
      showToast(phoneCheck.error)
      return
    }
    const adultsNum = parseInt(editAdults, 10)
    if (isNaN(adultsNum) || adultsNum < 1) {
      showToast('Adults must be at least 1.')
      return
    }
    const childrenNum = parseInt(editChildren, 10)
    if (isNaN(childrenNum) || childrenNum < 0) {
      showToast('Children cannot be negative.')
      return
    }
    if (editPassNo.trim() && !editPassExp) {
      showToast('Please provide the passport expiry date.')
      return
    }
    if (editPassExp && !editPassNo.trim()) {
      showToast('Please provide the passport number.')
      return
    }
    if (editVisaCountry.trim() && !editVisaExp) {
      showToast('Please provide the visa expiry date.')
      return
    }
    if (editVisaExp && !editVisaCountry.trim()) {
      showToast('Please provide the visa target country.')
      return
    }
    if (editEmergPhone.trim()) {
      const emergCheck = validatePhone(editEmergPhone)
      if (!emergCheck.isValid) {
        showToast(`Emergency contact: ${emergCheck.error}`)
        return
      }
    }

    const calculatedStatus = calculatePassportStatus(editPassExp)
    const destTrimmed = editTravelDestination.trim()
    const dateTrimmed = editTravelDate.trim()

    const resolvedEditChildAges = childrenNum > 0 ? syncChildAges(editChildAges, childrenNum) : []

    const updated = {
      ...selectedClient,
      name: editName,
      email: editEmail,
      phone: editPhone,
      avatar: editAvatar,
      travelDestination: destTrimmed,
      travelDate: dateTrimmed,
      adults: adultsNum,
      children: childrenNum,
      childAges: resolvedEditChildAges,
      guests: adultsNum + childrenNum,
      preferences: {
        ...(selectedClient.preferences || {}),
        airline: editPrefAirline || 'Standard Carrier',
        seat: editPrefSeat,
        room: editPrefRoom || 'Standard King',
        dietary: editPrefDietary,
        travelDestination: destTrimmed,
        travelDate: dateTrimmed,
        adults: adultsNum,
        children: childrenNum,
        childAges: resolvedEditChildAges
      },
      passport: {
        number: editPassNo || 'Pending',
        expires: editPassExp || 'Pending',
        status: calculatedStatus
      },
      visa: {
        country: editVisaCountry || 'Pending',
        expires: editVisaExp || 'Pending',
        class: editVisaClass || 'Tourist'
      },
      emergencyContact: {
        name: editEmergName || 'Not Listed',
        phone: editEmergPhone || 'Not Listed',
        relation: editEmergRelation || 'Not Listed'
      },
      notes: editAgentNotes,
      logs: [
        { time: new Date().toISOString().replace('T', ' ').substring(0, 16), text: 'System: Client profile details updated by agent' },
        ...(selectedClient.logs || [])
      ]
    }

    setClients(clients.map(c => c.id === selectedClient.id ? updated : c))
    setSelectedClient(updated)
    setShowEditForm(false)
    if (addNotification) {
      addNotification(`Client ${updated.name} updated successfully`, 'success')
    }
  }

  const [clientToDelete, setClientToDelete] = useState(null)

  const handleDeleteClient = (clientId) => {
    if (!canDeleteClient) {
      if (addNotification) addNotification('You do not have permission to delete clients', 'error')
      return
    }
    setClientToDelete(clientId)
  }

  const confirmDeleteClient = () => {
    if (!clientToDelete) return
    const deletedClient = clients.find(c => c.id === clientToDelete)
    setClients(clients.filter(c => c.id !== clientToDelete))
    setSelectedClient(null)
    setClientToDelete(null)
    if (addNotification && deletedClient) {
      addNotification(`Client ${deletedClient.name} deleted successfully`, 'info')
    }
  }


  const filtered = clientsWithStats.filter(c => {
    const q = debouncedSearch.toLowerCase()
    return (c.name || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q) ||
      (c.id || '').toLowerCase().includes(q)
  })

  const getTierColor = (tier) => {
    switch (tier) {
      case 'Platinum':
        return 'bg-purple-50 text-purple-755 border-purple-200/50'
      case 'Gold':
        return 'bg-amber-50 text-amber-700 border-amber-200/50'
      case 'Corporate':
        return 'bg-blue-50 text-blue-700 border-blue-200/50'
      default:
        return 'bg-stone-100 text-stone-700 border-stone-200/50'
    }
  }

  const activeSelectedClient = selectedClient
    ? (clientsWithStats.find(c => c.id === selectedClient.id || (c.name || '').toLowerCase() === (selectedClient.name || '').toLowerCase()) || selectedClient)
    : null

  const handleExportExcel = () => {
    const listToExport = filtered.length > 0 ? filtered : clientsWithStats
    if (listToExport.length === 0) {
      if (addNotification) addNotification('No customers available to export', 'warning')
      return
    }
    const rows = listToExport.map((c) => {
      const details = getClientTravelDetails(c)
      const passport = c.passport || {}
      const visa = c.visa || {}
      return {
        'Client ID': c.id || '',
        'Name': c.name || '',
        'Email': c.email || '',
        'Phone': c.phone || '',
        'Tier': c.tier || 'Silver',
        'Status': c.derivedStatus || c.status || 'Active',
        'Total Bookings': c.totalCount ?? 0,
        'LTV': c.totalLtv ?? 0,
        'Travel Destination': details.travelDestination || '',
        'Travel Date': details.travelDate || '',
        'Adults': details.adults ?? 1,
        'Children': details.children ?? 0,
        'Child Ages': (details.childAges || []).join(', '),
        'Passport Number': passport.number || 'Pending',
        'Passport Status': c.dynamicPassportStatus || passport.status || 'Pending',
        'Passport Expiry': passport.expires || 'Pending',
        'Visa Country': visa.country || 'Pending',
        'Visa Class': visa.class || 'Tourist',
        'Visa Expiry': visa.expires || 'Pending',
        'Last Contact': c.lastContact || '',
        'Notes': c.notes || '',
      }
    })
    const ws = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRows(rows))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Customers')
    XLSX.writeFile(wb, `kraft_customers_report_${new Date().toISOString().substring(0, 10)}.xlsx`)
    if (addNotification) {
      addNotification(`Exported ${listToExport.length} customer record(s) to Excel`, 'success')
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900 tracking-tight">Customer Accounts & CRM</h2>
          <p className="text-xs text-stone-400">Access profiles, travel preferences, and compliance documentation.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportExcel}
            className="py-2.5 px-4 bg-white hover:bg-stone-50 text-stone-700 border border-stone-200 rounded-xl text-xs font-bold shadow-xs active:scale-[0.98] transition-all duration-300 flex items-center gap-2 cursor-pointer"
          >
            <svg className="w-4 h-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            Export to Excel
          </button>
          {canWriteClient && (
          <button
            onClick={() => setShowAddForm(true)}
            className="py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow-sm active:scale-[0.98] transition-all duration-300 flex items-center gap-2 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
            </svg>
            Add Client Profile
          </button>
          )}
        </div>
      </div>

      {selectedClient ? (
        /* FULL-PAGE CLIENT PROFILE WORKSPACE */
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Top navigation & action bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-stone-200/80 rounded-2xl p-5 shadow-xs">
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-xs active:scale-95"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
                <span>Back to All Clients</span>
              </button>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl p-0.5 bg-stone-100 shadow-sm shrink-0">
                  <OptimizedImage src={selectedClient.avatar} fallback={DEFAULT_AVATAR} alt={selectedClient.name} width={320} sizes="48px" className="w-full h-full object-cover rounded-[10px]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-stone-900 leading-tight">{selectedClient.name}</h3>
                    <span className={`inline-flex px-2 py-0.5 rounded text-[9px] font-extrabold uppercase border ${getTierColor(selectedClient.tier)}`}>
                      {selectedClient.tier}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-stone-500 mt-0.5">
                    {activeSelectedClient.id && (
                      <>
                        <span className="font-mono text-[11px] font-semibold">{activeSelectedClient.id}</span>
                        <span aria-hidden="true">•</span>
                      </>
                    )}
                    <span>Status: <strong className={activeSelectedClient.status === 'Cancelled' ? 'text-rose-600' : 'text-emerald-700'}>{activeSelectedClient.status || 'Active'}</strong></span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {onBookForClient && (
                <button
                  type="button"
                  onClick={() => onBookForClient(selectedClient.name)}
                  className="py-2 px-3.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow-xs active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  Book Trip
                </button>
              )}
              {canWriteClient && (
                <button
                  type="button"
                  onClick={() => handleOpenEdit(selectedClient)}
                  className="py-2 px-3 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                  title="Edit Profile"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                  Edit Profile
                </button>
              )}
              {canDeleteClient && (
                <button
                  type="button"
                  onClick={() => handleDeleteClient(selectedClient.id)}
                  className="py-2 px-3 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                  title="Delete Client"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  Delete
                </button>
              )}
            </div>
          </div>

          {/* Full-width 2-column workspace */}
          {(() => {
            const detailClient = activeSelectedClient || selectedClient
            const tripSummary = getClientTripSummary(detailClient)
            const clientBookings = tripSummary.clientBookings
            const contactLocation = tripSummary.travelDestination || detailClient.country || 'Global'
            const displayDestination = tripSummary.travelDestination || 'Not specified'
            const displayTravelDate = tripSummary.travelDate ? formatDateDisplay(tripSummary.travelDate) : 'Not scheduled'

            return (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                {/* Left Column: Contact Channels, Financial Summary, Emergency Contact, Agent Directives */}
                <div className="space-y-6">
                  {/* Contact Channels */}
                  <div className="bg-white border border-stone-200/80 rounded-2xl p-5 shadow-xs space-y-3">
                    <span className="text-[10px] text-stone-400 font-bold uppercase tracking-wider block">Contact Channels</span>
                    <div className="flex items-center gap-3 text-xs text-stone-800">
                      <svg className="w-4 h-4 text-stone-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                      <a href={`mailto:${detailClient.email}`} className="text-amber-700 hover:underline font-semibold">{detailClient.email}</a>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-stone-800">
                      <svg className="w-4 h-4 text-stone-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                      </svg>
                      <a href={`tel:${detailClient.phone}`} className="font-semibold hover:underline">{detailClient.phone}</a>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-stone-800">
                      <svg className="w-4 h-4 text-stone-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                      </svg>
                      <span className="font-semibold text-stone-700">{contactLocation}</span>
                    </div>
                  </div>

                  {/* Financial Summary */}
                  <div className="bg-white border border-stone-200/80 rounded-2xl p-5 shadow-xs space-y-4">
                    <span className="text-[10px] text-stone-400 font-bold uppercase tracking-wider block">Financial Summary</span>
                    <div className="bg-[#FAF9F5] border border-stone-200/60 p-3.5 rounded-xl text-center">
                      <span className="text-[9px] text-stone-400 font-bold uppercase block mb-1">Lifetime Value (LTV)</span>
                      <span className="text-base font-extrabold text-stone-900">{detailClient.ltv}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs text-stone-600 border-t border-stone-100 pt-3">
                      <span className="font-semibold">Completed Bookings:</span>
                      <span className="font-bold text-stone-900">{detailClient.bookingsCount || 0}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs text-stone-600">
                      <span className="font-semibold">Last Contact:</span>
                      <span className="font-medium text-stone-800">{formatDateDisplay(detailClient.lastContact)}</span>
                    </div>
                  </div>

                  {/* Emergency Contact */}
                  <div className="bg-white border border-stone-200/80 rounded-2xl p-5 shadow-xs space-y-3">
                    <span className="text-[10px] text-stone-500 font-bold uppercase tracking-wider block">Emergency Contact</span>
                    <div className="p-3.5 rounded-xl border border-stone-200 bg-stone-50/40 text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="text-stone-500">Full Name:</span>
                        <span className="font-bold text-stone-800">{detailClient.emergencyContact?.name || 'Not Listed'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">Phone No:</span>
                        {detailClient.emergencyContact?.phone && detailClient.emergencyContact.phone !== 'Not Listed' ? (
                          <a href={`tel:${detailClient.emergencyContact.phone}`} className="font-semibold text-amber-700 hover:underline">
                            {detailClient.emergencyContact.phone}
                          </a>
                        ) : (
                          <span className="font-medium text-stone-600">Not Listed</span>
                        )}
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">Relationship:</span>
                        <span className="font-medium text-stone-600">{detailClient.emergencyContact?.relation || 'Not Listed'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Agent Directives & Notes */}
                  <div className="bg-white border border-stone-200/80 rounded-2xl p-5 shadow-xs space-y-3">
                    <span className="text-[10px] text-stone-400 font-bold uppercase tracking-wider block">Agent Directives & Notes</span>
                    <div className="p-3.5 bg-amber-50/20 border border-amber-200/50 rounded-xl text-xs text-stone-700 leading-relaxed italic whitespace-pre-wrap">
                      {detailClient.notes || 'No operational notes entered.'}
                    </div>
                  </div>
                </div>

                {/* Right Column: Trip & Traveller Overview, Bookings, Preferences, Documents & Activity Logs */}
                <div className="lg:col-span-2 space-y-6">
                  {/* Prominent Trip & Traveller Overview */}
                  <div className="bg-white border border-amber-200/80 rounded-2xl p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">Trip &amp; Traveller Overview</h4>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        {tripSummary.guestBreakdown}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="bg-[#FAF9F5] border border-stone-200/60 p-3.5 rounded-xl">
                        <span className="text-[9px] text-stone-400 font-bold uppercase block mb-1">No. of Guests</span>
                        <span className="text-xs font-bold text-stone-900 block">{tripSummary.guestBreakdown}</span>
                        {tripSummary.children > 0 && tripSummary.childAges.length > 0 && (
                          <span className="text-[10px] text-amber-700 font-medium block mt-1">
                            Child ages: {tripSummary.childAges.map(formatChildAgeLabel).join(', ')}
                          </span>
                        )}
                      </div>
                      <div className="bg-[#FAF9F5] border border-stone-200/60 p-3.5 rounded-xl">
                        <span className="text-[9px] text-stone-400 font-bold uppercase block mb-1">Travel Destination</span>
                        <span className="text-xs font-bold text-stone-900 block">{displayDestination}</span>
                      </div>
                      <div className="bg-[#FAF9F5] border border-stone-200/60 p-3.5 rounded-xl">
                        <span className="text-[9px] text-stone-400 font-bold uppercase block mb-1">Travel Date</span>
                        <span className="text-xs font-bold text-stone-900 block">{displayTravelDate}</span>
                      </div>
                    </div>
                  </div>

                  {/* Associated Bookings for this Client */}
                  <div className="bg-white border border-stone-200/80 rounded-2xl p-5 shadow-xs space-y-3">
                    <div className="flex justify-between items-center">
                      <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">Client Trips & Bookings</h4>
                      <span className="text-[11px] font-bold text-stone-500">
                        {clientBookings.length} records
                      </span>
                    </div>
                    {clientBookings.length === 0 ? (
                      <p className="text-xs text-stone-400 py-3 italic">No bookings recorded for this client yet.</p>
                    ) : !isWideScreen ? (
                      <div className="divide-y divide-stone-100">
                        {clientBookings.map(bk => (
                          <article key={bk.id} className="py-3 space-y-1.5 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-semibold text-stone-800 truncate">{bk.package}</div>
                                <div className="font-mono text-[10px] text-stone-500 font-semibold">{bk.id}</div>
                              </div>
                              <span className="font-bold text-stone-900 tabular-nums shrink-0">{formatCurrency(bk.amount || 0, bk.currency || 'INR')}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-stone-600 text-[11px]">{bk.date}</span>
                              <span className={`inline-flex px-2 py-0.5 rounded-full text-[9px] font-bold border ${
                                bk.status === 'Paid' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}>
                                {bk.status}
                              </span>
                            </div>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-stone-100 text-stone-400 text-left">
                              <th className="py-2 pr-3 font-bold uppercase text-[9px]">ID</th>
                              <th className="py-2 px-3 font-bold uppercase text-[9px]">Package</th>
                              <th className="py-2 px-3 font-bold uppercase text-[9px]">Departure</th>
                              <th className="py-2 px-3 font-bold uppercase text-[9px]">Amount</th>
                              <th className="py-2 pl-3 font-bold uppercase text-[9px]">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-100">
                            {clientBookings.map(bk => (
                              <tr key={bk.id} className="hover:bg-stone-50/60">
                                <td className="py-2.5 pr-3 font-mono text-[10px] text-stone-500 font-semibold">{bk.id}</td>
                                <td className="py-2.5 px-3 font-semibold text-stone-800">{bk.package}</td>
                                <td className="py-2.5 px-3 text-stone-600">{bk.date}</td>
                                <td className="py-2.5 px-3 font-bold text-stone-900">{formatCurrency(bk.amount || 0, bk.currency || 'INR')}</td>
                                <td className="py-2.5 pl-3">
                                  <span className={`inline-flex px-2 py-0.5 rounded-full text-[9px] font-bold border ${
                                    bk.status === 'Paid' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                                  }`}>
                                    {bk.status}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Preferences Matrix */}
                  <div className="bg-white border border-stone-200/80 rounded-2xl p-5 shadow-xs space-y-3">
                    <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">Client Preferences Matrix</h4>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="bg-[#FAF9F5] border border-stone-200/60 p-3 rounded-xl">
                        <span className="text-[9px] text-stone-400 font-bold uppercase block mb-1">Pref Airline</span>
                        <span className="text-xs font-semibold text-stone-800">{detailClient.preferences?.airline || 'Any'}</span>
                      </div>
                      <div className="bg-[#FAF9F5] border border-stone-200/60 p-3 rounded-xl">
                        <span className="text-[9px] text-stone-400 font-bold uppercase block mb-1">Seat Class</span>
                        <span className="text-xs font-semibold text-stone-800">{detailClient.preferences?.seat || 'Any'}</span>
                      </div>
                      <div className="bg-[#FAF9F5] border border-stone-200/60 p-3 rounded-xl">
                        <span className="text-[9px] text-stone-400 font-bold uppercase block mb-1">Room Pref</span>
                        <span className="text-xs font-semibold text-stone-800">{detailClient.preferences?.room || 'Standard King'}</span>
                      </div>
                      <div className="bg-[#FAF9F5] border border-stone-200/60 p-3 rounded-xl">
                        <span className="text-[9px] text-stone-400 font-bold uppercase block mb-1">Dietary Details</span>
                        <span className={`text-xs font-semibold ${detailClient.preferences?.dietary !== 'None' ? 'text-amber-700' : 'text-stone-800'}`}>
                          {detailClient.preferences?.dietary || 'None'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Compliance Documents Vault */}
                  <div className="bg-white border border-stone-200/80 rounded-2xl p-5 shadow-xs space-y-3">
                    <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">Compliance Documents Vault</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl border border-stone-200 bg-stone-50/30 flex justify-between items-center">
                        <div>
                          <span className="text-[9px] text-stone-400 font-bold uppercase block">Passport Scans</span>
                          <span className="text-xs font-semibold text-stone-800">No: {detailClient.passport?.number || 'Pending'}</span>
                          <span className="text-[10px] text-stone-500 block">Expires: {formatDateDisplay(detailClient.passport?.expires)}</span>
                        </div>
                        <span className={`px-2.5 py-1 text-[9px] font-bold rounded-lg border ${
                          detailClient.passport?.status === 'Expiring Soon'
                            ? 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}>
                          {detailClient.passport?.status || 'Valid'}
                        </span>
                      </div>

                      <div className="p-3.5 rounded-xl border border-stone-200 bg-stone-50/30 flex justify-between items-center">
                        <div>
                          <span className="text-[9px] text-stone-400 font-bold uppercase block">Visa Clearances</span>
                          <span className="text-xs font-semibold text-stone-800">Class: {detailClient.visa?.class || 'Tourist'}</span>
                          <span className="text-[10px] text-stone-500 block">Country: {detailClient.visa?.country || 'Pending'}</span>
                          <span className="text-[10px] text-stone-500 block">Expires: {formatDateDisplay(detailClient.visa?.expires) || 'Pending'}</span>
                        </div>
                        <span className="px-2.5 py-1 text-[9px] font-bold rounded-lg border bg-stone-100 text-stone-700 border-stone-200">
                          Standard
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Activity Timeline */}
                  <div className="bg-white border border-stone-200/80 rounded-2xl p-5 shadow-xs space-y-4">
                    <div className="flex justify-between items-center border-b border-stone-100 pb-3">
                      <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">Activity Notes & CRM Log</h4>
                      <button
                        type="button"
                        onClick={() => {
                          setLogClient(selectedClient)
                          setLogText('')
                        }}
                        className="text-xs font-bold text-amber-700 hover:text-amber-600 px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 flex items-center gap-1 cursor-pointer transition-all hover:scale-105"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                        </svg>
                        Add Log Note
                      </button>
                    </div>
                    
                    <div className="max-h-96 overflow-y-auto pr-1 space-y-1">
                      {(detailClient.logs || []).map((log, index) => {
                        const isSystem = log.text.includes('System:') || log.text.includes('initialized')
                        const isBooking = log.text.includes('Booking') || log.text.includes('BK-')
                        const isUpdate = log.text.includes('updated') || log.text.includes('details') || log.text.includes('details updated')
                        
                        let iconBg = 'bg-stone-100 text-stone-600 border-stone-200'
                        let iconSvg = (
                          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                          </svg>
                        )

                        if (isSystem) {
                          iconBg = 'bg-blue-50 text-blue-600 border-blue-200/60'
                          iconSvg = (
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                          )
                        } else if (isBooking) {
                          iconBg = 'bg-emerald-50 text-emerald-600 border-emerald-200/60'
                          iconSvg = (
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                          )
                        } else if (isUpdate) {
                          iconBg = 'bg-amber-50 text-amber-600 border-amber-200/60'
                          iconSvg = (
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                            </svg>
                          )
                        }

                        return (
                          <div key={index} className="relative pl-7 pb-4 last:pb-1">
                            {index < (detailClient.logs || []).length - 1 && (
                              <span className="absolute left-[11px] top-6 bottom-0 w-0.5 bg-stone-200/50"></span>
                            )}
                            <span className={`absolute left-0 top-1 w-6 h-6 rounded-full border flex items-center justify-center shadow-sm ${iconBg}`}>
                              {iconSvg}
                            </span>
                            
                            <div className="bg-[#FAF9F5]/45 border border-stone-200/40 rounded-xl p-2.5 ml-1 space-y-1 hover:bg-[#FAF9F5]/80 transition-all">
                              <div className="flex justify-between items-center">
                                <span className="text-[9px] text-stone-400 font-bold">{formatDateDisplay(log.time)}</span>
                                <span className={`text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                  isSystem ? 'bg-blue-50/50 text-blue-600 border-blue-100' :
                                  isBooking ? 'bg-emerald-50/50 text-emerald-600 border-emerald-100' :
                                  isUpdate ? 'bg-amber-50/50 text-amber-600 border-amber-100' :
                                  'bg-stone-50 text-stone-550 border-stone-100'
                                }`}>
                                  {isSystem ? 'System' : isBooking ? 'Booking' : isUpdate ? 'Update' : 'Note'}
                                </span>
                              </div>
                              <p className="text-stone-700 text-[11px] leading-relaxed font-semibold">{log.text}</p>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )
          })()}
        </div>
      ) : (
        /* PROFILES LIST & SEARCH (FULL WIDTH) */
        <div className="space-y-4">
          {/* Search bar */}
          <div className="bg-white border border-stone-200/80 rounded-2xl p-4 shadow-sm relative">
            <span className="absolute inset-y-0 left-4 pl-3.5 flex items-center pointer-events-none">
              <svg className="h-4.5 w-4.5 text-stone-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search clients by name, ID, or email... (⌘K / Esc to close)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl py-2.5 pl-12 pr-4 text-xs sm:text-sm text-stone-800 outline-none transition-all duration-300"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map(client => (
              <div
                key={client.id}
                onClick={() => setSelectedClient(client)}
                className={`bg-white border border-stone-200 rounded-2xl p-5 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group relative overflow-hidden ${
                  selectedClient?.id === client.id ? 'ring-1 ring-amber-500 border-amber-300' : ''
                }`}
              >
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-stone-100 p-0.5 shadow-inner shrink-0">
                    <OptimizedImage src={client.avatar} fallback={DEFAULT_AVATAR} alt={client.name} width={320} sizes="48px" className="w-full h-full object-cover rounded-[10px]" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-stone-900 leading-tight group-hover:text-amber-700 transition-colors">
                      {client.name}
                    </h3>
                    <p className="text-[10px] text-stone-400 font-semibold">{client.id}</p>
                    <span className={`inline-flex px-2 py-0.5 rounded text-[9px] font-extrabold uppercase border ${getTierColor(client.tier)}`}>
                      {client.tier}
                    </span>
                  </div>
                </div>

                {/* Last Contact, Trip & Travellers block */}
                {(() => {
                  const cardTrip = getClientTripSummary(client)
                  return (
                    <div className="mt-3.5 space-y-1.5 text-[11px] text-stone-600 border-t border-stone-100/60 pt-3">
                      <div className="flex justify-between items-center">
                        <span className="text-stone-400 font-semibold">Last Contact:</span>
                        <span className="font-semibold text-stone-800">{formatDateDisplay(client.lastContact)}</span>
                      </div>
                      <div className="flex justify-between items-start gap-2">
                        <span className="text-stone-400 font-semibold shrink-0">Next Trip:</span>
                        <span className="font-medium text-stone-800 truncate max-w-[150px]" title={client.nextTrip}>
                          {client.nextTrip || 'None scheduled'}
                        </span>
                      </div>
                      {cardTrip.travelDestination && (
                        <div className="flex justify-between items-start gap-2">
                          <span className="text-stone-400 font-semibold shrink-0">Destination:</span>
                          <span className="font-medium text-stone-800 truncate max-w-[150px]" title={cardTrip.travelDestination}>
                            {cardTrip.travelDestination}
                          </span>
                        </div>
                      )}
                      {cardTrip.travelDate && (
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-stone-400 font-semibold shrink-0">Travel Date:</span>
                          <span className="font-medium text-stone-800">{formatDateDisplay(cardTrip.travelDate)}</span>
                        </div>
                      )}
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-stone-400 font-semibold shrink-0">Travellers:</span>
                        <span className="font-semibold text-amber-800 text-right">
                          {cardTrip.adults} {cardTrip.adults === 1 ? 'Adult' : 'Adults'}, {cardTrip.children} {cardTrip.children === 1 ? 'Child' : 'Children'}
                          {cardTrip.children > 0 && cardTrip.childAges.length > 0 && (
                            <span className="block text-[10px] text-stone-500 font-medium">
                              ({cardTrip.childAges.map(formatChildAgeShort).join(', ')})
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  )
                })()}

                {/* Bottom summaries with LTV */}
                <div className="grid grid-cols-3 gap-2 border-t border-stone-100 mt-3 pt-3 text-center">
                  <div>
                    <span className="text-[9px] font-bold text-stone-400 block uppercase">Bookings</span>
                    <span className="text-xs font-extrabold text-stone-800">{client.bookingsCount}</span>
                  </div>
                  <div>
                    <span className="text-[9px] font-bold text-stone-400 block uppercase">LTV</span>
                    <span className="text-xs font-extrabold text-amber-700">{client.ltv}</span>
                  </div>
                  <div>
                    <span className="text-[9px] font-bold text-stone-400 block uppercase">Status</span>
                    <span className={`text-xs font-extrabold ${client.status === 'Cancelled' ? 'text-rose-600' : 'text-emerald-600'}`}>{client.status}</span>
                  </div>
                </div>

                {/* Quick Actions Hover Overlay */}
                <div className="absolute inset-0 bg-[#FAF9F5]/90 opacity-0 group-hover:opacity-100 transition-all duration-300 flex items-center justify-center gap-2.5 backdrop-blur-[2px]">
                  <a
                    href={`tel:${client.phone}`}
                    onClick={(e) => e.stopPropagation()}
                    className="w-9 h-9 rounded-xl bg-white border border-stone-200 text-stone-600 hover:text-amber-700 hover:border-amber-300 shadow flex items-center justify-center transition-all hover:scale-105"
                    title="Call Client"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                  </a>
                  <a
                    href={`mailto:${client.email}`}
                    onClick={(e) => e.stopPropagation()}
                    className="w-9 h-9 rounded-xl bg-white border border-stone-200 text-stone-600 hover:text-amber-700 hover:border-amber-300 shadow flex items-center justify-center transition-all hover:scale-105"
                    title="Email Client"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </a>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      setLogClient(client)
                      setLogText('')
                    }}
                    className="w-9 h-9 rounded-xl bg-white border border-stone-200 text-stone-600 hover:text-amber-700 hover:border-amber-300 shadow flex items-center justify-center transition-all hover:scale-105 cursor-pointer"
                    title="Add Note Log"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Client Modal */}
      {showAddForm && typeof document !== 'undefined' && createPortal(
        <div
          ref={addClientModalRef}
          tabIndex={-1}
          className="fixed inset-0 bg-stone-900/60 backdrop-blur-md flex items-center justify-center z-[100] p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-client-heading"
        >
          <div className="bg-white border border-stone-200/90 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col my-auto overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header (Fixed / Sticky) */}
            <div className="px-6 py-4 sm:px-8 sm:py-5 border-b border-stone-100 flex justify-between items-center bg-stone-50/50 shrink-0">
              <div>
                <h3 id="add-client-heading" className="text-base sm:text-lg font-bold text-stone-900">Add New CRM Profile</h3>
                <p className="text-xs text-stone-500 font-light mt-0.5">Register client details, passport data, and preferences</p>
              </div>
              <button 
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1.5 rounded-lg hover:bg-stone-200/70 text-stone-400 hover:text-stone-600 transition-colors cursor-pointer"
                aria-label="Close modal (Esc)"
                title="Close (Esc)"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <form onSubmit={handleAddClient} className="flex flex-col min-h-0 flex-1 overflow-hidden">
              <div className="p-6 sm:p-8 overflow-y-auto overflow-x-hidden space-y-6 flex-1 min-w-0 custom-scrollbar">
                {!canWriteClient && <ReadOnlyBanner message="View-only mode — you can view but not edit client profiles" />}
                <fieldset disabled={!canWriteClient} className="space-y-6 min-w-0 w-full">
                {toast && (
                  <div className={`px-4 py-2.5 rounded-xl text-xs font-bold border ${
                    toast.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-amber-50 border-amber-200 text-amber-700'
                  }`}>
                    {toast.message || toast.msg}
                  </div>
                )}

                {/* Avatar Upload */}
                <div className="flex items-center gap-4 p-3.5 bg-stone-50/60 border border-stone-200 rounded-xl">
                  <div className="w-12 h-12 rounded-xl bg-stone-100 p-0.5 shadow-inner shrink-0 relative overflow-hidden">
                    <OptimizedImage src={newAvatar} fallback={DEFAULT_AVATAR} alt="Avatar Preview" width={320} sizes="48px" loading="eager" className="w-full h-full object-cover rounded-[10px]" />
                  </div>
                  <div className="flex-grow">
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">Client Photo / Avatar</label>
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleAvatarUpload(e, false)}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                        <button
                          type="button"
                          className="px-3.5 py-1.5 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg text-xs font-bold text-stone-700 shadow-sm transition-all cursor-pointer"
                        >
                          Choose Image
                        </button>
                      </div>
                      <span className="text-[11px] text-stone-400">Max 5MB</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="new-client-name" className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                      Full Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="new-client-name"
                      type="text"
                      required
                      placeholder="e.g. John Evans"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-client-email" className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                      Email Address <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="new-client-email"
                      type="email"
                      required
                      placeholder="e.g. john.evans@example.com"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="new-client-phone" className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                    Phone Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="new-client-phone"
                    type="tel"
                    required
                    placeholder="e.g. +44 7946 0912"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none transition-all"
                  />
                </div>

                {/* Trip & Traveller Details Section */}
                <div className="border-t border-stone-100 pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-stone-900 uppercase tracking-wider">Trip &amp; Traveller Details</h4>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                      Total Guests: {(Math.max(1, parseInt(newAdults, 10) || 1)) + (Math.max(0, parseInt(newChildren, 10) || 0))}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Travel Destination</label>
                      <input
                        type="text"
                        placeholder="e.g. Kenya / Masai Mara"
                        value={newTravelDestination}
                        onChange={(e) => setNewTravelDestination(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Travel Date</label>
                      <input
                        type="date"
                        value={newTravelDate}
                        onChange={(e) => setNewTravelDate(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                  </div>
                  <TravellersSelector
                    adults={newAdults}
                    childrenCount={newChildren}
                    childAges={newChildAges}
                    idPrefix="new-client"
                    showHeader={false}
                    onAdultsChange={(nextAdults) => setNewAdults(String(nextAdults))}
                    onChildrenChange={(nextChildren, nextAges) => {
                      setNewChildren(String(nextChildren))
                      setNewChildAges(nextAges)
                    }}
                    onChildAgesChange={setNewChildAges}
                  />
                </div>

                {/* Preferences Section */}
                <div className="border-t border-stone-100 pt-4 space-y-3">
                  <h4 className="text-xs font-bold text-stone-900 uppercase tracking-wider">Traveler Preferences Matrix</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Preferred Airline</label>
                      <input
                        type="text"
                        placeholder="e.g. Emirates / Qatar Airways"
                        value={prefAirline}
                        onChange={(e) => setPrefAirline(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Seat Preference</label>
                      <select
                        value={prefSeat}
                        onChange={(e) => setPrefSeat(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      >
                        <option value="Window">Window</option>
                        <option value="Aisle">Aisle</option>
                        <option value="Middle">Middle (No preference)</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Lodging Preference</label>
                      <input
                        type="text"
                        placeholder="e.g. Suite / High Floor / Quiet Room"
                        value={prefRoom}
                        onChange={(e) => setPrefRoom(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Dietary Requirement</label>
                      <select
                        value={prefDietary}
                        onChange={(e) => setPrefDietary(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      >
                        <option value="None">None</option>
                        <option value="Gluten-Free">Gluten-Free</option>
                        <option value="Vegetarian">Vegetarian</option>
                        <option value="Vegan">Vegan</option>
                        <option value="Nut Allergy">Nut Allergy</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Compliance Passport Section */}
                <div className="border-t border-stone-100 pt-4 space-y-3">
                  <h4 className="text-xs font-bold text-stone-900 uppercase tracking-wider">Compliance Passport Details</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Passport Number</label>
                      <input
                        type="text"
                        placeholder="e.g. US4829103"
                        value={passNo}
                        onChange={(e) => setPassNo(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Passport Expiry Date</label>
                      <input
                        type="text"
                        placeholder="DD/MM/YYYY"
                        value={formatDateDisplay(passExp)}
                        onChange={(e) => setPassExp(parseDateDisplay(e.target.value))}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Visa Section */}
                <div className="border-t border-stone-100 pt-5 space-y-4">
                  <h4 className="text-xs font-bold text-stone-900 uppercase tracking-wider">Active Visa Clearance</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Target Country</label>
                      <input
                        type="text"
                        placeholder="e.g. Japan"
                        value={visaCountry}
                        onChange={(e) => setVisaCountry(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Visa Expiry</label>
                      <input
                        type="text"
                        placeholder="DD/MM/YYYY"
                        value={formatDateDisplay(visaExp)}
                        onChange={(e) => setVisaExp(parseDateDisplay(e.target.value))}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Visa Class</label>
                      <input
                        type="text"
                        placeholder="e.g. Tourist B1/B2"
                        value={visaClass}
                        onChange={(e) => setVisaClass(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Emergency Contact Section */}
                <div className="border-t border-stone-100 pt-5 space-y-4">
                  <h4 className="text-xs font-bold text-stone-900 uppercase tracking-wider">Emergency Contact Information</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Full Name</label>
                      <input
                        type="text"
                        placeholder="e.g. Sarah Evans"
                        value={emergName}
                        onChange={(e) => setEmergName(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Phone Number</label>
                      <input
                        type="tel"
                        placeholder="e.g. +44 7946 000"
                        value={emergPhone}
                        onChange={(e) => setEmergPhone(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 uppercase tracking-wider mb-1">Relationship</label>
                      <input
                        type="text"
                        placeholder="e.g. Spouse"
                        value={emergRelation}
                        onChange={(e) => setEmergRelation(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-xs sm:text-sm text-stone-800 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Agent Notes */}
                <div className="border-t border-stone-100 pt-4">
                  <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Agent Notes & Directives</label>
                  <textarea
                    rows="3"
                    placeholder="Insert any relevant context here (e.g. preferred departure hours, room upgrades requests, allergy alerts...)"
                    value={agentNotes}
                    onChange={(e) => setAgentNotes(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-855 outline-none resize-none transition-all"
                  ></textarea>
                </div>
                </fieldset>
              </div>

              {/* Fixed / Sticky Action Footer */}
              <div className="px-6 py-4 border-t border-stone-100 flex justify-end gap-3 shrink-0 bg-stone-50/60 rounded-b-2xl">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-5 py-2.5 border border-stone-200 rounded-xl text-xs sm:text-sm font-semibold text-stone-600 hover:bg-stone-100 active:scale-95 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canWriteClient}
                  className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-bold shadow active:scale-95 transition-all cursor-pointer"
                >
                  Create Client Profile
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Client Modal */}
      {showEditForm && typeof document !== 'undefined' && createPortal(
        <div
          ref={editClientModalRef}
          tabIndex={-1}
          className="fixed inset-0 bg-stone-900/50 backdrop-blur-sm flex items-center justify-center z-[100] p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-client-heading"
        >
          <div className="bg-white border border-stone-200 rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in duration-200">
            <div className="flex justify-between items-center px-6 py-4 sm:px-8 sm:py-5 border-b border-stone-100 shrink-0">
              <h3 id="edit-client-heading" className="text-base font-bold text-stone-900">Edit Client CRM Profile</h3>
              <button 
                type="button"
                aria-label="Close modal"
                onClick={() => setShowEditForm(false)}
                className="p-1 rounded-lg hover:bg-stone-100 text-stone-500 cursor-pointer"
              >
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <form onSubmit={handleSaveEdit} className="p-6 sm:p-8 space-y-5 overflow-y-auto overflow-x-hidden flex-1 min-w-0">
              {!canWriteClient && <ReadOnlyBanner message="View-only mode — you can view but not edit client profiles" />}
              <fieldset disabled={!canWriteClient} className="space-y-5 min-w-0 w-full">
              {toast && (
                <div className={`px-4 py-2.5 rounded-xl text-xs font-bold border ${
                  toast.type === 'warning' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                  'bg-rose-50 text-rose-700 border-rose-200'
                }`}>
                  {toast.message}
                </div>
              )}
              {/* Avatar Upload */}
              <div className="flex items-center gap-4 p-3 bg-stone-50/50 border border-stone-200 rounded-xl">
                <div className="w-12 h-12 rounded-xl bg-stone-100 p-0.5 shadow-inner shrink-0 relative group overflow-hidden">
                  <OptimizedImage src={editAvatar} fallback={DEFAULT_AVATAR} alt="Avatar Preview" width={320} sizes="48px" loading="eager" className="w-full h-full object-cover rounded-[10px]" />
                </div>
                <div className="flex-grow">
                  <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Client Photo / Avatar</label>
                  <div className="relative">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleAvatarUpload(e, true)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <button
                      type="button"
                      className="px-3 py-1.5 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg text-xs font-semibold text-stone-600 transition-all cursor-pointer"
                    >
                      Choose Image
                    </button>
                    <span className="text-[9px] text-stone-400 ml-2">Max 5MB</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Full Name <span className="text-rose-500">*</span></label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. John Doe"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Email Address <span className="text-rose-500">*</span></label>
                  <input
                    type="email"
                    required
                    placeholder="e.g. john@doe.com"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Contact Phone <span className="text-rose-500">*</span></label>
                <input
                  type="tel"
                  required
                  placeholder="e.g. +1 (555) 012-3456"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                />
              </div>

              {/* Trip & Traveller Details Section */}
              <div className="border-t border-stone-100 pt-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-stone-900">Trip &amp; Traveller Details</h4>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                    Total Guests: {(Math.max(1, parseInt(editAdults, 10) || 1)) + (Math.max(0, parseInt(editChildren, 10) || 0))}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Travel Destination</label>
                    <input
                      type="text"
                      placeholder="e.g. Kenya / Masai Mara"
                      value={editTravelDestination}
                      onChange={(e) => setEditTravelDestination(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Travel Date</label>
                    <input
                      type="date"
                      value={editTravelDate}
                      onChange={(e) => setEditTravelDate(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                </div>
                <TravellersSelector
                  adults={editAdults}
                  childrenCount={editChildren}
                  childAges={editChildAges}
                  idPrefix="edit-client"
                  showHeader={false}
                  onAdultsChange={(nextAdults) => setEditAdults(String(nextAdults))}
                  onChildrenChange={(nextChildren, nextAges) => {
                    setEditChildren(String(nextChildren))
                    setEditChildAges(nextAges)
                  }}
                  onChildAgesChange={setEditChildAges}
                />
              </div>

              {/* Preferences Section */}
              <div className="border-t border-stone-100 pt-3">
                <h4 className="text-xs font-bold text-stone-900 mb-2">Traveler Preferences Matrix</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Preferred Airline</label>
                    <input
                      type="text"
                      placeholder="e.g. Emirates"
                      value={editPrefAirline}
                      onChange={(e) => setEditPrefAirline(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Seat Option</label>
                    <select
                      value={editPrefSeat}
                      onChange={(e) => setEditPrefSeat(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    >
                      <option value="Window">Window</option>
                      <option value="Aisle">Aisle</option>
                      <option value="Middle">Middle (No preference)</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Lodging Preference</label>
                    <input
                      type="text"
                      placeholder="e.g. Suite / High Floor"
                      value={editPrefRoom}
                      onChange={(e) => setEditPrefRoom(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Dietary Restriction</label>
                    <select
                      value={editPrefDietary}
                      onChange={(e) => setEditPrefDietary(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    >
                      <option value="None">None</option>
                      <option value="Gluten-Free">Gluten-Free</option>
                      <option value="Vegetarian">Vegetarian</option>
                      <option value="Vegan">Vegan</option>
                      <option value="Nut Allergy">Nut Allergy</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Compliance Passport Section */}
              <div className="border-t border-stone-100 pt-3">
                <h4 className="text-xs font-bold text-stone-900 mb-2">Compliance Passport Details</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Passport Number</label>
                    <input
                      type="text"
                      placeholder="e.g. US4829103"
                      value={editPassNo}
                      onChange={(e) => setEditPassNo(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Passport Expiry Date</label>
                    <input
                      type="text"
                      placeholder="DD/MM/YYYY"
                      value={formatDateDisplay(editPassExp)}
                      onChange={(e) => setEditPassExp(parseDateDisplay(e.target.value))}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Visa Clearances Section */}
              <div className="border-t border-stone-100 pt-4">
                <h4 className="text-xs font-bold text-stone-900 mb-3">Active Visa Clearance</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Target Country</label>
                    <input
                      type="text"
                      placeholder="e.g. Japan"
                      value={editVisaCountry}
                      onChange={(e) => setEditVisaCountry(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Visa Expiry</label>
                    <input
                      type="text"
                      placeholder="DD/MM/YYYY"
                      value={formatDateDisplay(editVisaExp)}
                      onChange={(e) => setEditVisaExp(parseDateDisplay(e.target.value))}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Visa Class</label>
                    <input
                      type="text"
                      placeholder="e.g. B1/B2"
                      value={editVisaClass}
                      onChange={(e) => setEditVisaClass(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Emergency Contact Section */}
              <div className="border-t border-stone-100 pt-4">
                <h4 className="text-xs font-bold text-stone-900 mb-3">Emergency Contact Information</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Full Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Sarah Evans"
                      value={editEmergName}
                      onChange={(e) => setEditEmergName(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Phone Number</label>
                    <input
                      type="tel"
                      placeholder="e.g. +44 7946 000"
                      value={editEmergPhone}
                      onChange={(e) => setEditEmergPhone(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Relationship</label>
                    <input
                      type="text"
                      placeholder="e.g. Spouse"
                      value={editEmergRelation}
                      onChange={(e) => setEditEmergRelation(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Agent context Notes textfield */}
              <div className="border-t border-stone-100 pt-3">
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Agent Notes & Directives</label>
                <textarea
                  rows="3"
                  placeholder="Insert any relevant context here (e.g. preferred departure hours, room upgrades requests, allergy alerts...)"
                  value={editAgentNotes}
                  onChange={(e) => setEditAgentNotes(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none resize-none"
                ></textarea>
              </div>

              </fieldset>
              <div className="pt-4 border-t border-stone-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditForm(false)}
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
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Confirmation Modal */}
      {clientToDelete && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-in fade-in duration-200" role="dialog" aria-modal="true">
          <div className="bg-white border border-stone-200 rounded-2xl shadow-xl w-full max-w-sm p-6 animate-in zoom-in duration-200 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center border border-rose-200">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <h3 className="text-sm font-bold text-stone-900">Delete Client Profile</h3>
            </div>
            
            <p className="text-xs text-stone-500 leading-normal">
              Are you sure you want to permanently delete this client profile? All details, documents, and logs will be lost. This action cannot be undone.
            </p>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClientToDelete(null)}
                className="px-4 py-2 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 active:scale-95 transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteClient}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold shadow active:scale-95 transition-all"
              >
                Delete Profile
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Custom Note Log Modal */}
      {logClient && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-in fade-in duration-200" role="dialog" aria-modal="true">
          <div className="bg-white border border-stone-200 rounded-2xl shadow-xl w-full max-w-md p-6 animate-in zoom-in duration-200">
            <div className="flex justify-between items-center pb-4 border-b border-stone-100">
              <h3 className="text-sm font-bold text-stone-900">Add Log Entry for {logClient.name}</h3>
              <button 
                onClick={() => setLogClient(null)}
                className="p-1 rounded-lg hover:bg-stone-100 text-stone-400 cursor-pointer"
              >
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <div className="space-y-4 pt-4">
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Activity Notes</label>
                <textarea
                  rows="4"
                  required
                  placeholder="Enter customer call notes, booking updates, visa status checks..."
                  value={logText}
                  onChange={(e) => setLogText(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none resize-none transition-all"
                ></textarea>
              </div>
              
              <div className="pt-4 border-t border-stone-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLogClient(null)}
                  className="px-4 py-2 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 active:scale-95 transition-all"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!logText.trim()) return
                    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 16)
                    const updatedLogs = [{ time: timestamp, text: logText }, ...logClient.logs]
                    setClients(clients.map(c => c.id === logClient.id ? { ...c, logs: updatedLogs, lastContact: timestamp.split(' ')[0] } : c))
                    if (selectedClient?.id === logClient.id) {
                      setSelectedClient({ ...selectedClient, logs: updatedLogs, lastContact: timestamp.split(' ')[0] })
                    }
                    if (addNotification) {
                      addNotification(`Added activity log for ${logClient.name}`, 'success')
                    }
                    setLogClient(null)
                    setLogText('')
                  }}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold shadow active:scale-95 transition-all"
                >
                  Save Entry
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
