import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { roleHas } from '../utils/permissions'
import ReadOnlyBanner from './ReadOnlyBanner'
import PackageBrochureModal from './PackageBrochureModal'
import EditableBulletList from './EditableBulletList'
import GoogleSerpPreview from './GoogleSerpPreview'
import { SmartMarkdown } from '../utils/markdownUtils'
import { formatTravelMarkdown, flattenBulletedItems } from '../utils/markdownHelpers'
import { validatePrice, validateInteger } from '../utils/validation'
import { formatCurrency, getCurrencySymbol } from '../utils/currency'
import CurrencySegmentedControl from './CurrencySegmentedControl'
import useModalFocusTrap from '../utils/useModalFocusTrap'
import OptimizedImage from './OptimizedImage'
import CitySelector, { getCategorizedCities, getMergedCountriesForRegion } from './CitySelector'

const PrinterIcon = ({ className = "w-4 h-4" }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4H7v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
  </svg>
)

const ShipIcon = ({ className = "w-4 h-4" }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9 1.2 5.6 3.1 7.5M12 10V4m0 0L9 7m3-3l3 3" />
  </svg>
)

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const YEAR_BADGE_OPTIONS = ['2025', '2026', '2027', '2028']

function YearBadgeSelect({ value, onChange }) {
  const isPreset = !value || YEAR_BADGE_OPTIONS.includes(value)
  const [customMode, setCustomMode] = useState(!isPreset)
  const selectVal = customMode ? '__custom__' : (value || '')

  return (
    <div>
      <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
        Year Badge (Optional)
      </label>
      <select
        value={selectVal}
        onChange={(e) => {
          const v = e.target.value
          if (v === '__custom__') {
            setCustomMode(true)
            if (YEAR_BADGE_OPTIONS.includes(value)) onChange('')
          } else {
            setCustomMode(false)
            onChange(v)
          }
        }}
        className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
      >
        <option value="">None</option>
        {YEAR_BADGE_OPTIONS.map((yr) => (
          <option key={yr} value={yr}>{yr}</option>
        ))}
        <option value="__custom__">Custom...</option>
      </select>
      {customMode && (
        <input
          type="text"
          maxLength={20}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="e.g. 2026-27"
          className="w-full mt-2 bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
        />
      )}
    </div>
  )
}

function CompareAtPriceField({ currency, basePrice, value, onChange, disabled }) {
  const base = parseFloat(String(basePrice || '').replace(/,/g, '')) || 0
  const cmp = parseFloat(String(value || '').replace(/,/g, '')) || 0
  const hasValidDiscount = !disabled && base > 0 && cmp > base
  const discountPct = hasValidDiscount ? Math.round(((cmp - base) / cmp) * 100) : 0

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
          Strikethrough Price ({currency}) · Optional
        </label>
        {hasValidDiscount && (
          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
            {discountPct}% OFF
          </span>
        )}
      </div>
      <input
        type="number"
        min="0"
        step="any"
        disabled={disabled}
        placeholder={disabled ? 'Disabled for Price on Request' : 'e.g. 42000'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg p-2.5 text-xs text-stone-800 outline-none"
      />
      {!disabled && cmp > 0 && cmp <= base && (
        <p className="text-[10px] text-amber-700 mt-1">
          Must be higher than retail price to show discount.
        </p>
      )}
    </div>
  )
}

function formatZeroPaddedDuration(days, nights) {
  const d = Math.max(1, parseInt(days, 10) || 1)
  const n = nights !== undefined && nights !== '' && !isNaN(parseInt(nights, 10))
    ? Math.max(0, parseInt(nights, 10))
    : Math.max(0, d - 1)
  return `${String(d).padStart(2, '0')} Days / ${String(n).padStart(2, '0')} Nights`
}

export default function PackagesPage({ packages, setPackages, groupDepartures = [], setGroupDepartures, settings, addNotification, onBookForPackage, user, token, initialSelectedPackageId, onSelectPackage, onManagePackageDates }) {
  const [selectedPackage, setSelectedPackage] = useState(null)
  const [filterRegion, setFilterRegion] = useState('All')
  const [filterCategory, setFilterCategory] = useState('All')
  const [filterVisibility, setFilterVisibility] = useState('all')
  const [showAddPackageForm, setShowAddPackageForm] = useState(false)
  const [bespokeMode, setBespokeMode] = useState(false)
  const [brochurePkg, setBrochurePkg] = useState(null)

  // Deep-link: auto-open package detail when navigated via notification click
  useEffect(() => {
    if (!initialSelectedPackageId || packages.length === 0) return
    const pkg = packages.find(p => p.id === initialSelectedPackageId)
    if (pkg) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedPackage(pkg)
      if (onSelectPackage) onSelectPackage(null)
    }
  }, [initialSelectedPackageId, packages, onSelectPackage])

  const canWritePackage = roleHas(user?.role, 'write:packages')
  const canCreatePackage = roleHas(user?.role, 'create:packages')

  // Dynamic Regions Management State
  const [customRegions, setCustomRegions] = useState(() => {
    try {
      const saved = localStorage.getItem('kraft_custom_regions')
      if (saved) return JSON.parse(saved)
    } catch { /* ignore */ }
    return ['Africa', 'Asia', 'Australia', 'Europe', 'North America', 'South America', 'Middle East', 'India']
  })
  const [newRegionInput, setNewRegionInput] = useState('')
  const [showManageRegions, setShowManageRegions] = useState(false)

  const handleAddRegion = () => {
    const trimmed = newRegionInput.trim()
    if (!trimmed) return
    if (!customRegions.includes(trimmed)) {
      const updated = [...customRegions, trimmed]
      setCustomRegions(updated)
      try { localStorage.setItem('kraft_custom_regions', JSON.stringify(updated)) } catch { /* ignore */ }
      if (addNotification) addNotification(`Region "${trimmed}" added`, 'success')
    }
    setNewRegionInput('')
  }

  const handleRemoveRegion = (regToRemove) => {
    const updated = customRegions.filter(r => r !== regToRemove)
    setCustomRegions(updated)
    try { localStorage.setItem('kraft_custom_regions', JSON.stringify(updated)) } catch { /* ignore */ }
    if (filterRegion === regToRemove) setFilterRegion('All')
    if (addNotification) addNotification(`Region "${regToRemove}" removed`, 'info')
  }

  const handleToggleHighDemand = async (pkg, e) => {
    if (e) e.stopPropagation()
    if (!canWritePackage) {
      if (addNotification) addNotification('Permission required to modify package', 'error')
      return
    }
    const isCurrentlyHigh = pkg.trend === 'High Demand' || (pkg.ctaBadge && pkg.ctaBadge.includes('High Demand'))
    const updatedTrend = isCurrentlyHigh ? 'Popular' : 'High Demand'
    const updatedCta = isCurrentlyHigh ? '' : '🔥 High Demand'
    const updatedPkg = { ...pkg, trend: updatedTrend, ctaBadge: updatedCta }

    setPackages(packages.map(p => p.id === pkg.id ? updatedPkg : p))
    if (selectedPackage?.id === pkg.id) {
      setSelectedPackage(updatedPkg)
    }

    try {
      await fetch(`${API_URL}/api/packages/${pkg.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          trend: updatedTrend,
          ctaBadge: updatedCta
        })
      })
    } catch {
      // offline fallback
    }

    if (addNotification) {
      addNotification(
        !isCurrentlyHigh ? `Package "${pkg.name}" marked as 🔥 High Demand` : `Removed High Demand from "${pkg.name}"`,
        'success'
      )
    }
  }

  // New Package Form States
  const [pkgName, setPkgName] = useState('')
  const [pkgDays, setPkgDays] = useState('5')
  const [pkgNights, setPkgNights] = useState('4')
  const [pkgCurrency, setPkgCurrency] = useState('INR')
  const [pkgPrice, setPkgPrice] = useState('3000')
  const [pkgCompareAtPrice, setPkgCompareAtPrice] = useState('')
  const [pkgPriceOnRequest, setPkgPriceOnRequest] = useState(false)
  const [pkgCostPrice, setPkgCostPrice] = useState('')
  const INDIAN_STATES = [
    'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
    'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu & Kashmir',
    'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Madhya Pradesh',
    'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
    'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
    'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
    'Andaman & Nicobar Islands', 'Chandigarh', 'Delhi', 'Lakshadweep', 'Puducherry',
  ]
  const CONTINENT_COUNTRIES = {
    'Asia': ['Vietnam', 'Thailand', 'Indonesia (Bali)', 'Japan', 'South Korea', 'China', 'Taiwan', 'Singapore', 'Malaysia', 'Cambodia', 'Laos', 'Myanmar', 'Philippines', 'Sri Lanka', 'Nepal', 'Bhutan', 'Maldives', 'Kazakhstan', 'Uzbekistan', 'Azerbaijan', 'Georgia', 'Armenia', 'India'],
    'Europe': ['France', 'Italy', 'Switzerland', 'United Kingdom', 'Spain', 'Portugal', 'Germany', 'Austria', 'Netherlands', 'Belgium', 'Greece', 'Turkey', 'Norway', 'Sweden', 'Finland', 'Denmark', 'Iceland', 'Czech Republic', 'Hungary', 'Poland', 'Croatia', 'Ireland', 'Scotland'],
    'Africa': ['Kenya', 'Tanzania', 'South Africa', 'Egypt', 'Morocco', 'Mauritius', 'Seychelles', 'Namibia', 'Botswana', 'Zambia', 'Zimbabwe', 'Madagascar', 'Tunisia', 'Ethiopia'],
    'North America': ['United States', 'Canada', 'Mexico', 'Costa Rica', 'Jamaica', 'Bahamas', 'Cuba', 'Dominican Republic'],
    'South America': ['Peru', 'Brazil', 'Argentina', 'Chile', 'Colombia', 'Ecuador', 'Bolivia'],
    'Australia': ['Australia', 'New Zealand', 'Fiji', 'Tahiti'],
    'Middle East': ['United Arab Emirates (Dubai)', 'Oman', 'Jordan', 'Saudi Arabia', 'Qatar', 'Bahrain', 'Israel'],
    'Antarctica': ['Antarctica Peninsula', 'South Georgia', 'Falkland Islands'],
  }
  const [pkgRegion, setPkgRegion] = useState('Asia')
  const [pkgState, setPkgState] = useState('')
  const [pkgCountry, setPkgCountry] = useState('')
  const [pkgCustomCountry, setPkgCustomCountry] = useState('')
  const [pkgCities, setPkgCities] = useState([])
  const isAddingPkgRef = useRef(false)
  const [isAddingPkg, setIsAddingPkg] = useState(false)
  const [pkgWeatherCity, setPkgWeatherCity] = useState('')
  const [pkgYear, setPkgYear] = useState('')
  const [pkgCategory, setPkgCategory] = useState('standard')
  const [pkgSlots, setPkgSlots] = useState('15')
  const [pkgCardImage, setPkgCardImage] = useState('')
  const [pkgHeroImage, setPkgHeroImage] = useState('')
  const [pkgInclusions, setPkgInclusions] = useState({
    hotel: true,
    sightseeing: true,
    guide: true,
    airportTransfer: true,
    flight: false,
    cruise: false
  })
  const [pkgDescription, setPkgDescription] = useState('')
  const [pkgTerms, setPkgTerms] = useState('')
  const [pkgTermsTab, setPkgTermsTab] = useState('write')
  const [pkgSpecialNotes, setPkgSpecialNotes] = useState('')
  const [pkgSpecialNotesTab, setPkgSpecialNotesTab] = useState('write')
  const [pkgHighlights, setPkgHighlights] = useState([])
  const [pkgHighlightInput, setPkgHighlightInput] = useState('')
  const [pkgInclusionsList, setPkgInclusionsList] = useState([])
  const [pkgInclusionInput, setPkgInclusionInput] = useState('')
  const [pkgExclusions, setPkgExclusions] = useState([])
  const [pkgExclusionInput, setPkgExclusionInput] = useState('')
  const [isScheduledDeparture, setIsScheduledDeparture] = useState(false)
  const [pkgDepartureRanges, setPkgDepartureRanges] = useState([{ departureDate: '', returnDate: '', slotsTotal: '' }])
  // Add Package Form Itinerary States
  const [pkgFormItinerary, setPkgFormItinerary] = useState([])
  const [pkgFormDayNum, setPkgFormDayNum] = useState('1')
  const [pkgFormDayTitle, setPkgFormDayTitle] = useState('')
  const [pkgFormDayDesc, setPkgFormDayDesc] = useState('')
  const [editingPkgFormDayIdx, setEditingPkgFormDayIdx] = useState(null)


  // Edit Package Form States
  const [showEditPackageForm, setShowEditPackageForm] = useState(false)
  const addPkgModalRef = useModalFocusTrap(showAddPackageForm)
  const editPkgModalRef = useModalFocusTrap(showEditPackageForm)

  // Lock body scroll while Create/Edit Package modals are open to prevent scroll-chaining jumps
  useEffect(() => {
    if (!showAddPackageForm && !showEditPackageForm) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [showAddPackageForm, showEditPackageForm])
  const [editPkgName, setEditPkgName] = useState('')
  const [editPkgDays, setEditPkgDays] = useState('5')
  const [editPkgNights, setEditPkgNights] = useState('4')
  const [editPkgCurrency, setEditPkgCurrency] = useState('INR')
  const [editPkgPrice, setEditPkgPrice] = useState('3000')
  const [editPkgCompareAtPrice, setEditPkgCompareAtPrice] = useState('')
  const [editPkgPriceOnRequest, setEditPkgPriceOnRequest] = useState(false)
  const [editPkgCostPrice, setEditPkgCostPrice] = useState('')
  const [editPkgRegion, setEditPkgRegion] = useState('Asia')
  const [editPkgState, setEditPkgState] = useState('')
  const [editPkgCountry, setEditPkgCountry] = useState('')
  const [editPkgCustomCountry, setEditPkgCustomCountry] = useState('')
  const [editPkgCities, setEditPkgCities] = useState([])
  const [editPkgWeatherCity, setEditPkgWeatherCity] = useState('')
  const [editPkgYear, setEditPkgYear] = useState('')
  const [editPkgCategory, setEditPkgCategory] = useState('standard')
  const [editPkgSlots, setEditPkgSlots] = useState('15')
  const [editPkgCardImage, setEditPkgCardImage] = useState('')
  const [editPkgHeroImage, setEditPkgHeroImage] = useState('')
  const [editPkgInclusions, setEditPkgInclusions] = useState({
    hotel: true,
    sightseeing: true,
    guide: true,
    airportTransfer: true,
    flight: false,
    cruise: false
  })
  const [editPkgDescription, setEditPkgDescription] = useState('')
  const [editPkgTerms, setEditPkgTerms] = useState('')
  const [editPkgTermsTab, setEditPkgTermsTab] = useState('write')
  const [editPkgSpecialNotes, setEditPkgSpecialNotes] = useState('')
  const [editPkgSpecialNotesTab, setEditPkgSpecialNotesTab] = useState('write')
  const [editPkgIsPublished, setEditPkgIsPublished] = useState(true)
  const [editPkgHighlights, setEditPkgHighlights] = useState([])
  const [editPkgHighlightInput, setEditPkgHighlightInput] = useState('')
  const [editPkgInclusionsList, setEditPkgInclusionsList] = useState([])
  const [editPkgInclusionInput, setEditPkgInclusionInput] = useState('')
  const [editPkgExclusions, setEditPkgExclusions] = useState([])
  const [editPkgExclusionInput, setEditPkgExclusionInput] = useState('')
  const [editPkgIsBespoke, setEditPkgIsBespoke] = useState(false)
  const [editPkgNewDepartureRanges, setEditPkgNewDepartureRanges] = useState([])
  // Edit Package Form Itinerary States
  const [editPkgFormItinerary, setEditPkgFormItinerary] = useState([])
  const [editPkgFormDayNum, setEditPkgFormDayNum] = useState('1')
  const [editPkgFormDayTitle, setEditPkgFormDayTitle] = useState('')
  const [editPkgFormDayDesc, setEditPkgFormDayDesc] = useState('')
  const [editingEditPkgFormDayIdx, setEditingEditPkgFormDayIdx] = useState(null)

  const [packageToDelete, setPackageToDelete] = useState(null)

  // UX Tab Navigation States
  const [sidebarTab, setSidebarTab] = useState('itinerary')
  const [addFormTab, setAddFormTab] = useState('basic')
  const [editFormTab, setEditFormTab] = useState('basic')

  const [specialityCategories, setSpecialityCategories] = useState([])
  const [pkgCategoryIds, setPkgCategoryIds] = useState([])
  const [editPkgCategoryIds, setEditPkgCategoryIds] = useState([])
  const [navigationMenu, setNavigationMenu] = useState([])

  useEffect(() => {
    let active = true
    fetch(`${API_URL}/api/navigation`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (active && Array.isArray(data)) setNavigationMenu(data)
      })
      .catch(() => {})
    return () => { active = false }
  }, [])

  // Modal Itinerary Day Helpers
  const handleAddPkgFormItineraryDay = (e) => {
    if (e) e.preventDefault()
    if (!pkgFormDayNum || !pkgFormDayTitle || !pkgFormDayDesc) return
    const dayNum = parseInt(pkgFormDayNum) || 1
    let updated = [...pkgFormItinerary]
    if (editingPkgFormDayIdx !== null && editingPkgFormDayIdx < updated.length) {
      updated[editingPkgFormDayIdx] = { day: dayNum, title: pkgFormDayTitle.trim(), desc: pkgFormDayDesc.trim() }
      setEditingPkgFormDayIdx(null)
    } else {
      const existingIdx = updated.findIndex(item => item.day === dayNum)
      if (existingIdx >= 0) {
        updated[existingIdx] = { day: dayNum, title: pkgFormDayTitle.trim(), desc: pkgFormDayDesc.trim() }
      } else {
        updated.push({ day: dayNum, title: pkgFormDayTitle.trim(), desc: pkgFormDayDesc.trim() })
      }
    }
    updated.sort((a, b) => a.day - b.day)
    setPkgFormItinerary(updated)
    setPkgFormDayNum((updated.length + 1).toString())
    setPkgFormDayTitle('')
    setPkgFormDayDesc('')
  }

  const handleRemovePkgFormItineraryDay = (dayNum) => {
    setPkgFormItinerary(pkgFormItinerary.filter(item => item.day !== dayNum))
  }

  const handleAddEditPkgFormItineraryDay = (e) => {
    if (e) e.preventDefault()
    if (!editPkgFormDayNum || !editPkgFormDayTitle || !editPkgFormDayDesc) return
    const dayNum = parseInt(editPkgFormDayNum) || 1
    let updated = [...editPkgFormItinerary]
    if (editingEditPkgFormDayIdx !== null && editingEditPkgFormDayIdx < updated.length) {
      updated[editingEditPkgFormDayIdx] = { day: dayNum, title: editPkgFormDayTitle.trim(), desc: editPkgFormDayDesc.trim() }
      setEditingEditPkgFormDayIdx(null)
    } else {
      const existingIdx = updated.findIndex(item => item.day === dayNum)
      if (existingIdx >= 0) {
        updated[existingIdx] = { day: dayNum, title: editPkgFormDayTitle.trim(), desc: editPkgFormDayDesc.trim() }
      } else {
        updated.push({ day: dayNum, title: editPkgFormDayTitle.trim(), desc: editPkgFormDayDesc.trim() })
      }
    }
    updated.sort((a, b) => a.day - b.day)
    setEditPkgFormItinerary(updated)
    setEditPkgFormDayNum((updated.length + 1).toString())
    setEditPkgFormDayTitle('')
    setEditPkgFormDayDesc('')
  }

  const handleRemoveEditPkgFormItineraryDay = (dayNum) => {
    setEditPkgFormItinerary(editPkgFormItinerary.filter(item => item.day !== dayNum))
  }

  useEffect(() => {
    fetch(`${API_URL}/api/speciality-categories`)
      .then(res => res.ok ? res.json() : [])
      .then(data => setSpecialityCategories(data))
      .catch(() => {})
  }, [])

  // Margin Calculator Tool State
  const [calcClient, setCalcClient] = useState('')
  const [calcPackageId, setCalcPackageId] = useState('')
  const [calcCost, setCalcCost] = useState('3000')
  const [calcMarkup, setCalcMarkup] = useState(settings?.rules?.markup ?? settings?.defaultMarkup?.toString() ?? '15')
  const [calcProfit, setCalcProfit] = useState('450')
  const [calcLastEdited, setCalcLastEdited] = useState('markup')
  const [calcSplit, setCalcSplit] = useState(settings?.rules?.agentSplit ?? settings?.defaultAgentSplit?.toString() ?? '40') // Agent split %

  // Itinerary Builder State
  const [newDayNum, setNewDayNum] = useState('')
  const [newDayTitle, setNewDayTitle] = useState('')
  const [newDayDesc, setNewDayDesc] = useState('')
  const [editingDayNum, setEditingDayNum] = useState(null)
  const [itineraryError, setItineraryError] = useState('')

  // Keybindings for Esc closing modals and deselecting
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showAddPackageForm) setShowAddPackageForm(false)
        else if (showEditPackageForm) setShowEditPackageForm(false)
        else if (packageToDelete) setPackageToDelete(null)
        else if (selectedPackage) setSelectedPackage(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showAddPackageForm, showEditPackageForm, packageToDelete, selectedPackage])

  // Ref for smooth-scrolling to calculator from Quick Quote
  const calculatorRef = useRef(null)


  // Filter package catalog
  const filteredPackages = packages.filter(p => {
    if (filterRegion !== 'All' && p.region !== filterRegion) return false
    if (filterCategory !== 'All' && (p.category || 'standard') !== filterCategory) return false
    if (filterVisibility === 'published' && p.isPublished === false) return false
    if (filterVisibility === 'hidden' && p.isPublished !== false) return false
    return true
  })

  const handleToggleVisibility = async (pkg, e) => {
    if (e) e.stopPropagation()
    if (!canWritePackage) {
      if (addNotification) addNotification('You do not have permission to update package visibility', 'error')
      return
    }
    const nextPublished = pkg.isPublished === false
    const updatedPkg = { ...pkg, isPublished: nextPublished }
    setPackages(prev => prev.map(p => p.id === pkg.id ? updatedPkg : p))
    if (selectedPackage?.id === pkg.id) {
      setSelectedPackage(updatedPkg)
    }
    try {
      await fetch(`${API_URL}/api/packages/${pkg.id}/visibility`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ isPublished: nextPublished })
      })
    } catch {
      // offline fallback
    }
    if (addNotification) {
      addNotification(
        nextPublished ? `Package "${pkg.name}" republished to live site` : `Package "${pkg.name}" hidden from live site`,
        'success'
      )
    }
  }

  const getScheduledDeparturesCount = (pkgId) =>
    (groupDepartures || []).filter(
      d => String(d.packageId) === String(pkgId) && (!d.status || d.status === 'scheduled' || d.status === 'confirmed')
    ).length

  // Calculates Margin metrics
  const selectedCalcPackage = calcPackageId ? packages.find(p => String(p.id) === String(calcPackageId)) : null
  const calcCurrency = selectedCalcPackage?.currency || 'INR'
  const calcCurrencySymbol = getCurrencySymbol(calcCurrency)
  const cost = parseFloat(calcCost) || 0
  const markupPercent = parseFloat(calcMarkup) || 0
  const profitAmount = parseFloat(calcProfit) || 0
  const splitPercent = parseFloat(calcSplit) || 0

  const retailPrice = calcLastEdited === 'profit'
    ? cost + profitAmount
    : cost * (1 + markupPercent / 100)
  const totalMargin = retailPrice - cost
  const marginPercent = retailPrice > 0 ? (totalMargin / retailPrice) * 100 : 0
  const agentCommission = totalMargin * (splitPercent / 100)
  const agencyRevenue = totalMargin - agentCommission

  const handlePackageSelectChange = (packageId) => {
    setCalcPackageId(packageId)
    const pkg = packages.find(p => p.id === packageId)
    if (pkg) {
      const c = pkg.costPrice || pkg.basePrice
      setCalcCost(c.toString())
      const derivedMarkup = c > 0 ? ((pkg.basePrice - c) / c) * 100 : 0
      setCalcMarkup(derivedMarkup.toFixed(2))
      setCalcProfit((pkg.basePrice - c).toFixed(2))
      setCalcLastEdited('markup')
    }
  }

  const handlePackageImageUpload = async (e, isEdit = false) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 5 * 1024 * 1024) {
      if (addNotification) addNotification('File size exceeds the 5MB limit!', 'warning')
      return
    }

    const formData = new FormData()
    formData.append('image', file)

    try {
      if (addNotification) addNotification('Uploading image...', 'info')
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const YEAR_BADGE_OPTIONS = ['2025', '2026', '2027', '2028']

function YearBadgeSelect({ value, onChange }) {
  const isPreset = !value || YEAR_BADGE_OPTIONS.includes(value)
  const [customMode, setCustomMode] = useState(!isPreset)
  const selectVal = customMode ? '__custom__' : (value || '')

  return (
    <div>
      <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
        Year Badge (Optional)
      </label>
      <select
        value={selectVal}
        onChange={(e) => {
          const v = e.target.value
          if (v === '__custom__') {
            setCustomMode(true)
            if (YEAR_BADGE_OPTIONS.includes(value)) onChange('')
          } else {
            setCustomMode(false)
            onChange(v)
          }
        }}
        className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
      >
        <option value="">None</option>
        {YEAR_BADGE_OPTIONS.map((yr) => (
          <option key={yr} value={yr}>{yr}</option>
        ))}
        <option value="__custom__">Custom...</option>
      </select>
      {customMode && (
        <input
          type="text"
          maxLength={20}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="e.g. 2026-27"
          className="w-full mt-2 bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
        />
      )}
    </div>
  )
}

function CompareAtPriceField({ currency, basePrice, value, onChange, disabled }) {
  const base = parseFloat(String(basePrice || '').replace(/,/g, '')) || 0
  const cmp = parseFloat(String(value || '').replace(/,/g, '')) || 0
  const hasValidDiscount = !disabled && base > 0 && cmp > base
  const discountPct = hasValidDiscount ? Math.round(((cmp - base) / cmp) * 100) : 0

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
          Strikethrough Price ({currency}) · Optional
        </label>
        {hasValidDiscount && (
          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
            {discountPct}% OFF
          </span>
        )}
      </div>
      <input
        type="number"
        min="0"
        step="any"
        disabled={disabled}
        placeholder={disabled ? 'Disabled for Price on Request' : 'e.g. 42000'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg p-2.5 text-xs text-stone-800 outline-none"
      />
      {!disabled && cmp > 0 && cmp <= base && (
        <p className="text-[10px] text-amber-700 mt-1">
          Must be higher than retail price to show discount.
        </p>
      )}
    </div>
  )
};
      const token = localStorage.getItem('kraft_token')
      const response = await fetch(`${API_URL}/api/upload`, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {},
        method: 'POST',
        body: formData
      })

      if (!response.ok) {
        const errData = await response.json()
        throw new Error(errData.error || 'Failed to upload image')
      }

      const data = await response.json()
      if (isEdit) {
        setEditPkgCardImage(data.imageUrl)
        setEditPkgHeroImage(data.imageUrl)
      } else {
        setPkgCardImage(data.imageUrl)
        setPkgHeroImage(data.imageUrl)
      }
      if (addNotification) addNotification('Image uploaded successfully!', 'success')
    } catch (err) {
      console.error(err)
      if (addNotification) addNotification(err.message || 'Image upload failed', 'error')
    }
  }

  const handleOpenEditPackage = (pkg) => {
    if (!canWritePackage) {
      if (addNotification) addNotification('You do not have permission to edit packages', 'error')
      return
    }
    setEditPkgName(pkg.name)
    const durationStr = pkg.duration || ''
    const dayMatch = durationStr.match(/(\d+)\s*Day/i)
    const nightMatch = durationStr.match(/(\d+)\s*Night/i)
    const parsedDays = pkg.days != null ? String(pkg.days) : (dayMatch ? dayMatch[1] : durationStr.replace(/\D/g, ''))
    const numericDays = Math.max(1, parseInt(parsedDays, 10) || 5)
    const parsedNights = pkg.nights != null ? String(pkg.nights) : (nightMatch ? nightMatch[1] : String(Math.max(0, numericDays - 1)))
    setEditPkgDays(String(numericDays))
    setEditPkgNights(parsedNights)
    setEditPkgCurrency(pkg.currency || 'INR')
    const hasPrice = pkg.basePrice != null && Number(pkg.basePrice) > 0
    setEditPkgPriceOnRequest(!hasPrice)
    setEditPkgPrice(hasPrice ? pkg.basePrice.toString() : '')
    setEditPkgCompareAtPrice(pkg.compareAtPrice != null && Number(pkg.compareAtPrice) > 0 ? String(pkg.compareAtPrice) : '')
    setEditPkgCostPrice(pkg.costPrice != null ? pkg.costPrice.toString() : '')
    const initRegion = pkg.region || 'Asia'
    setEditPkgRegion(initRegion)
    setEditPkgState(pkg.state || '')
    const initCountry = pkg.country || ''
    const knownCountries = CONTINENT_COUNTRIES[initRegion] || []
    if (initRegion !== 'India' && initCountry && !knownCountries.includes(initCountry)) {
      setEditPkgCountry('__other__')
      setEditPkgCustomCountry(initCountry)
    } else {
      setEditPkgCountry(initCountry)
      setEditPkgCustomCountry('')
    }
    setEditPkgSlots(pkg.slots?.total != null ? pkg.slots.total.toString() : '10')
    setEditPkgCardImage(pkg.cardImage || '')
    setEditPkgHeroImage(pkg.heroImage || '')
    setEditPkgInclusions(pkg.inclusionsSelection || {
      hotel: false,
      sightseeing: false,
      guide: false,
      airportTransfer: false,
      flight: false,
      cruise: false
    })
    setEditPkgDescription(pkg.description || '')
    setEditPkgTerms(pkg.termsAndConditions || '')
    setEditPkgSpecialNotes(pkg.specialNotes || '')
    setEditPkgIsPublished(pkg.isPublished !== false)
    setEditPkgHighlights(pkg.highlights || [])
    setEditPkgHighlightInput('')
    setEditPkgInclusionsList(pkg.inclusions || [])
    setEditPkgInclusionInput('')
    setEditPkgExclusions(pkg.exclusions || [])
    setEditPkgExclusionInput('')
    setEditPkgIsBespoke(pkg.isBespoke || false)
    setEditPkgCategory(pkg.category || 'standard')
    setEditPkgWeatherCity(pkg.weatherCity || '')
    setEditPkgYear(pkg.year || '')
    setEditPkgCategoryIds(pkg.categoryIds || [])
    setEditPkgCities(Array.isArray(pkg.cities) ? pkg.cities : [])
    setEditPkgFormItinerary(pkg.itinerary || [])
    setEditPkgFormDayNum(((pkg.itinerary || []).length + 1).toString())
    setEditPkgFormDayTitle('')
    setEditPkgFormDayDesc('')
    setEditingEditPkgFormDayIdx(null)
    setEditPkgNewDepartureRanges([])
    setShowEditPackageForm(true)
  }

  const handleSaveEditPackage = async (e) => {
    e.preventDefault()
    if (editFormTab !== 'terms') return
    if (!editPkgName || !editPkgDays || (!editPkgPriceOnRequest && !editPkgPrice) || !editPkgDescription || (!editPkgIsBespoke && !editPkgSlots)) {
      if (addNotification) {
        const missing = []
        if (!editPkgName) missing.push('Package Name')
        if (!editPkgDays) missing.push('Duration')
        if (!editPkgPriceOnRequest && !editPkgPrice) missing.push('Price')
        if (!editPkgDescription) missing.push('Description')
        if (!editPkgIsBespoke && !editPkgSlots) missing.push('Total Slots')
        addNotification(`Please fill in required fields: ${missing.join(', ')}`, 'warning')
      }
      return
    }

    if (!editPkgPriceOnRequest) {
      const priceCheck = validatePrice(String(editPkgPrice).replace(/,/g, ''), 'Retail price')
      if (!priceCheck.isValid) {
        if (addNotification) addNotification(priceCheck.error, 'warning')
        return
      }
    }

    const daysCheck = validateInteger(editPkgDays, { min: 1, fieldName: 'Duration (days)' })
    if (!daysCheck.isValid) {
      if (addNotification) addNotification(daysCheck.error, 'warning')
      return
    }

    if (!editPkgIsBespoke) {
      const slotsCheck = validateInteger(editPkgSlots, { min: 0, fieldName: 'Total slots' })
      if (!slotsCheck.isValid) {
        if (addNotification) addNotification(slotsCheck.error, 'warning')
        return
      }
    }

    if (editPkgCostPrice !== '' && editPkgCostPrice !== null && editPkgCostPrice !== undefined) {
      const costCheck = validatePrice(String(editPkgCostPrice).replace(/,/g, ''), 'Cost price')
      if (!costCheck.isValid) {
        if (addNotification) addNotification(costCheck.error, 'warning')
        return
      }
    }

    const updated = {
      ...selectedPackage,
      name: editPkgName,
      duration: formatZeroPaddedDuration(editPkgDays, editPkgNights),
      days: parseInt(editPkgDays, 10) || 1,
      nights: parseInt(editPkgNights, 10) || 0,
      currency: editPkgCurrency || 'INR',
      basePrice: editPkgPriceOnRequest ? 0 : (parseFloat((editPkgPrice || '').replace(/,/g, '')) || 0),
      compareAtPrice: !editPkgPriceOnRequest && editPkgCompareAtPrice ? (parseFloat((editPkgCompareAtPrice || '').replace(/,/g, '')) || null) : null,
      costPrice: editPkgCostPrice ? parseFloat((editPkgCostPrice || '').replace(/,/g, '')) : (selectedPackage.costPrice != null ? selectedPackage.costPrice : null),
      region: editPkgRegion,
      state: editPkgRegion === 'India' ? editPkgState : '',
      country: editPkgRegion === 'India' ? 'India' : (editPkgCountry === '__other__' ? editPkgCustomCountry.trim() : editPkgCountry),
      category: editPkgCategory,
      slots: editPkgIsBespoke ? { booked: 0, total: 999 } : { ...(selectedPackage.slots || { booked: 0 }), total: parseInt(editPkgSlots) >= 0 ? parseInt(editPkgSlots) : 10 },
      inclusionsSelection: editPkgInclusions,
      cardImage: editPkgCardImage,
      heroImage: editPkgHeroImage,
      description: editPkgDescription,
      termsAndConditions: editPkgTerms,
      specialNotes: editPkgSpecialNotes,
      isPublished: editPkgIsPublished,
      highlights: editPkgHighlights,
      inclusions: editPkgInclusionsList,
      exclusions: editPkgExclusions,
      itinerary: editPkgFormItinerary,
      isBespoke: editPkgIsBespoke,
      weatherCity: editPkgWeatherCity.trim(),
      year: editPkgYear.trim(),
      categoryIds: editPkgCategoryIds,
      cities: editPkgCities
    }

    if (user && !roleHas(user.role, 'write:packages.pricing')) {
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      }
      const res = await fetch(`${API_URL}/api/packages/${updated.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(updated)
      })

      if (res.status === 202) {
        setShowEditPackageForm(false)
        if (addNotification) addNotification('Pricing change requires admin approval. Request submitted.', 'info')
        return
      } else if (res.ok) {
        const serverPkg = await res.json()
        setPackages(packages.map(p => p.id === serverPkg.id ? { ...updated, ...serverPkg } : p))
        setSelectedPackage({ ...updated, ...serverPkg })
        const validNewRanges = editPkgNewDepartureRanges.filter(r => r.departureDate && r.returnDate)
        if (validNewRanges.length > 0) {
          const createdDeps = []
          for (let idx = 0; idx < validNewRanges.length; idx++) {
            const range = validNewRanges[idx]
            const batchSlots = parseInt(range.slotsTotal, 10) || serverPkg.slots?.total || parseInt(editPkgSlots, 10) || 15
            try {
              const depRes = await fetch(`${API_URL}/api/group-departures`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  packageId: serverPkg.id,
                  packageCurrency: serverPkg.currency || editPkgCurrency || 'INR',
                  title: `${serverPkg.name} — Batch ${getScheduledDeparturesCount(serverPkg.id) + idx + 1}`,
                  departureDate: range.departureDate,
                  returnDate: range.returnDate,
                  slotsTotal: batchSlots,
                  costPrice: parseFloat(editPkgCostPrice) || 0,
                  ctaBadge: 'Guaranteed Departure',
                  inclusions: editPkgInclusionsList,
                  exclusions: editPkgExclusions,
                  highlights: editPkgHighlights,
                  itinerary: editPkgFormItinerary || [],
                  termsAndConditions: editPkgTerms,
                  status: 'scheduled',
                  priceModifier: 0,
                  notes: serverPkg.description
                })
              })
              if (depRes.ok) createdDeps.push(await depRes.json())
            } catch (err) {
              console.error('Failed to persist group departure:', err)
            }
          }
          if (createdDeps.length > 0 && setGroupDepartures) {
            setGroupDepartures(prev => [...(prev || groupDepartures || []), ...createdDeps])
          }
        }
        setEditPkgNewDepartureRanges([])
        setShowEditPackageForm(false)
        if (addNotification) addNotification(`Package ${updated.name} updated successfully`, 'success')
        return
      } else if (res.status === 403) {
        const err = await res.json()
        if (addNotification) addNotification(err.error || 'Insufficient permissions', 'error')
        return
      } else {
        const err = await res.json()
        if (addNotification) addNotification(err.error || 'Failed to update package', 'error')
        return
      }
    }

    console.log(`[DEBUG] handleSaveEditPackage: id=${updated.id}, newBasePrice=${updated.basePrice}, oldBasePrice=${selectedPackage.basePrice}, pkgName=${updated.name}`)
    setPackages(packages.map(p => p.id === selectedPackage.id ? updated : p))
    setSelectedPackage(updated)
    setShowEditPackageForm(false)
    if (addNotification) {
      addNotification(`Package ${updated.name} updated successfully`, 'success')
    }
  }

  const handleDeletePackage = (pkgId) => {
    setPackageToDelete(pkgId)
  }

  const confirmDeletePackage = () => {
    if (!packageToDelete) return
    if (user && !roleHas(user.role, 'delete:packages')) {
      if (addNotification) addNotification('You do not have permission to delete packages', 'error')
      setPackageToDelete(null)
      return
    }
    const deletedPkg = packages.find(p => p.id === packageToDelete)
    setPackages(packages.filter(p => p.id !== packageToDelete))
    if (selectedPackage?.id === packageToDelete) {
      setSelectedPackage(null)
    }
    setPackageToDelete(null)
    if (addNotification) {
      addNotification(`Package ${deletedPkg?.name || 'Deleted'} removed successfully`, 'success')
    }
  }

  const handleAddPackage = async (e) => {
    if (!canCreatePackage) {
      if (addNotification) addNotification('You do not have permission to create packages', 'error')
      return
    }
    e.preventDefault()
    if (addFormTab !== 'terms') return
    if (isAddingPkgRef.current) return
    if (!pkgName || !pkgDays || (!pkgPriceOnRequest && !pkgPrice) || !pkgDescription || (!bespokeMode && !pkgSlots)) {
      if (addNotification) {
        const missing = []
        if (!pkgName) missing.push('Package Name')
        if (!pkgDays) missing.push('Duration')
        if (!pkgPriceOnRequest && !pkgPrice) missing.push('Price')
        if (!pkgDescription) missing.push('Description')
        if (!bespokeMode && !pkgSlots) missing.push('Total Slots')
        addNotification(`Please fill in required fields: ${missing.join(', ')}`, 'warning')
      }
      return
    }

    if (!pkgPriceOnRequest) {
      const priceCheck = validatePrice(String(pkgPrice).replace(/,/g, ''), 'Retail price')
      if (!priceCheck.isValid) {
        if (addNotification) addNotification(priceCheck.error, 'warning')
        return
      }
    }

    const daysCheck = validateInteger(pkgDays, { min: 1, fieldName: 'Duration (days)' })
    if (!daysCheck.isValid) {
      if (addNotification) addNotification(daysCheck.error, 'warning')
      return
    }

    if (!bespokeMode) {
      const slotsCheck = validateInteger(pkgSlots, { min: 0, fieldName: 'Total slots' })
      if (!slotsCheck.isValid) {
        if (addNotification) addNotification(slotsCheck.error, 'warning')
        return
      }
    }

    if (pkgCostPrice !== '' && pkgCostPrice !== null && pkgCostPrice !== undefined) {
      const costCheck = validatePrice(String(pkgCostPrice).replace(/,/g, ''), 'Cost price')
      if (!costCheck.isValid) {
        if (addNotification) addNotification(costCheck.error, 'warning')
        return
      }
    }

    const newPkgObj = {
      id: `PKG-${crypto.randomUUID()}`,
      name: pkgName,
      duration: formatZeroPaddedDuration(pkgDays, pkgNights),
      days: parseInt(pkgDays, 10) || 1,
      nights: parseInt(pkgNights, 10) || 0,
      currency: pkgCurrency || 'INR',
      basePrice: pkgPriceOnRequest ? 0 : (parseFloat((pkgPrice || '').replace(/,/g, '')) || 0),
      compareAtPrice: !pkgPriceOnRequest && pkgCompareAtPrice ? (parseFloat((pkgCompareAtPrice || '').replace(/,/g, '')) || null) : null,
      costPrice: pkgCostPrice ? parseFloat((pkgCostPrice || '').replace(/,/g, '')) : null,
      region: pkgRegion,
      state: pkgRegion === 'India' ? pkgState : '',
      country: pkgRegion === 'India' ? 'India' : (pkgCountry === '__other__' ? pkgCustomCountry.trim() : pkgCountry),
      category: pkgCategory,
      slots: bespokeMode ? { booked: 0, total: 999 } : { booked: 0, total: parseInt(pkgSlots) || 10 },
      trend: 'New',
      inclusionsSelection: pkgInclusions,
      heroImage: pkgHeroImage,
      cardImage: pkgCardImage,
      itinerary: pkgFormItinerary,
      description: pkgDescription,
      termsAndConditions: pkgTerms,
      specialNotes: pkgSpecialNotes,
      isPublished: true,
      highlights: pkgHighlights,
      inclusions: pkgInclusionsList,
      exclusions: pkgExclusions,
      isBespoke: bespokeMode,
      weatherCity: pkgWeatherCity.trim(),
      year: pkgYear.trim(),
      categoryIds: pkgCategoryIds,
      cities: pkgCities
    }

    isAddingPkgRef.current = true
    setIsAddingPkg(true)
    setPackages([newPkgObj, ...packages])
    setSelectedPackage(newPkgObj)
    setShowAddPackageForm(false)
    setAddFormTab('basic')

    // Save package to backend API, then persist any scheduled departure batches
    const validRanges = isScheduledDeparture
      ? pkgDepartureRanges.filter(r => r.departureDate && r.returnDate)
      : []

    try {
      const pkgRes = await fetch(`${API_URL}/api/packages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(newPkgObj)
      })
      const savedPkg = pkgRes.ok ? await pkgRes.json() : newPkgObj

      if (validRanges.length > 0) {
        const createdDepartures = []
        for (let idx = 0; idx < validRanges.length; idx++) {
          const range = validRanges[idx]
          const batchSlots = parseInt(range.slotsTotal, 10) || savedPkg.slots?.total || parseInt(pkgSlots, 10) || 15
          const depPayload = {
            packageId: savedPkg.id,
            packageCurrency: savedPkg.currency || pkgCurrency || 'INR',
            title: validRanges.length > 1
              ? `${savedPkg.name} — Batch ${idx + 1}`
              : `${savedPkg.name} Scheduled Departure`,
            departureDate: range.departureDate,
            returnDate: range.returnDate,
            slotsTotal: batchSlots,
            costPrice: parseFloat(pkgCostPrice) || 0,
            ctaBadge: 'Guaranteed Departure',
            inclusions: pkgInclusionsList,
            exclusions: pkgExclusions,
            highlights: pkgHighlights,
            itinerary: pkgFormItinerary || [],
            termsAndConditions: pkgTerms,
            status: 'scheduled',
            priceModifier: 0,
            notes: savedPkg.description
          }
          try {
            const depRes = await fetch(`${API_URL}/api/group-departures`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify(depPayload)
            })
            if (depRes.ok) {
              createdDepartures.push(await depRes.json())
            }
          } catch (err) {
            console.error('Failed to persist group departure:', err)
          }
        }
        if (createdDepartures.length > 0 && setGroupDepartures) {
          setGroupDepartures(prev => [...(prev || groupDepartures || []), ...createdDepartures])
        }
      }
    } catch (err) {
      console.error('Failed to persist package:', err)
    } finally {
      isAddingPkgRef.current = false
      setIsAddingPkg(false)
    }

    if (addNotification) {
      addNotification(`Package ${newPkgObj.name} created successfully`, 'success')
    }

    // Reset fields
    setPkgName('')
    setPkgDays('5')
    setPkgNights('4')
    setPkgCurrency('INR')
    setPkgPrice('3000')
    setPkgCompareAtPrice('')
    setPkgPriceOnRequest(false)
    setPkgCostPrice('')
    setPkgRegion('Asia')
    setPkgState('')
    setPkgCountry('')
    setPkgCustomCountry('')
    setPkgCities([])
    setPkgWeatherCity('')
    setPkgYear('')
    setPkgCategory('standard')
    setPkgSlots('15')
    setPkgCategoryIds([])
    setIsScheduledDeparture(false)
    setPkgDepartureRanges([{ departureDate: '', returnDate: '', slotsTotal: '' }])
    setPkgSpecialNotes('')
    setPkgFormItinerary([])
    setPkgFormDayNum('1')
    setPkgFormDayTitle('')
    setPkgFormDayDesc('')
    setEditingPkgFormDayIdx(null)
    setPkgCardImage('')
    setPkgHeroImage('')
    setPkgInclusions({
      hotel: true,
      sightseeing: true,
      guide: true,
      airportTransfer: true,
      flight: false
    })
    setPkgDescription('')
    setPkgHighlights([])
    setPkgHighlightInput('')
    setPkgInclusionsList([])
    setPkgInclusionInput('')
    setPkgExclusions([])
    setPkgExclusionInput('')
    setBespokeMode(false)
  }

  const handleAddItineraryDay = (e) => {
    e.preventDefault()
    if (!newDayNum || !newDayTitle || !newDayDesc || !selectedPackage) {
      if (addNotification) {
        const missing = []
        if (!selectedPackage) missing.push('a selected package')
        if (!newDayNum) missing.push('Day Number')
        if (!newDayTitle) missing.push('Day Title')
        if (!newDayDesc) missing.push('Day Description')
        addNotification(`Please fill in required itinerary fields: ${missing.join(', ')}`, 'warning')
      }
      return
    }
    setItineraryError('')

    const dayNum = parseInt(newDayNum)
    const maxDays = parseInt(selectedPackage.duration) || 10

    // Duration Guardrail
    if (dayNum > maxDays || dayNum < 1) {
      const errMsg = `This package duration is restricted to ${maxDays} Days. Cannot add Day ${dayNum}.`
      setItineraryError(errMsg)
      if (addNotification) addNotification(errMsg, 'warning')
      return
    }

    // Update or add day
    const existingIndex = selectedPackage.itinerary.findIndex(item => item.day === dayNum || item.day === editingDayNum)
    let newItinerary = [...selectedPackage.itinerary]
    if (existingIndex >= 0) {
      newItinerary[existingIndex] = { day: dayNum, title: newDayTitle, desc: newDayDesc }
    } else {
      newItinerary.push({ day: dayNum, title: newDayTitle, desc: newDayDesc })
    }
    newItinerary.sort((a, b) => a.day - b.day)

    const updatedPackage = {
      ...selectedPackage,
      itinerary: newItinerary
    }

    setPackages(packages.map(p => p.id === selectedPackage.id ? updatedPackage : p))
    setSelectedPackage(updatedPackage)

    // Reset day inputs
    setNewDayNum('')
    setNewDayTitle('')
    setNewDayDesc('')
    setEditingDayNum(null)
    setItineraryError('')
  }

  const handleRemoveItineraryDay = (dayToRemove) => {
    if (!selectedPackage) return

    const updatedPackage = {
      ...selectedPackage,
      itinerary: selectedPackage.itinerary.filter(item => item.day !== dayToRemove)
    }

    setPackages(packages.map(p => p.id === selectedPackage.id ? updatedPackage : p))
    setSelectedPackage(updatedPackage)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900 tracking-tight">Luxury Travel Catalog</h2>
          <p className="text-xs text-stone-400">Review itineraries, check booking slots, and calculate commissions splits in real time.</p>
        </div>
        <div className="flex gap-2">
          {canCreatePackage && (
          <button
            onClick={() => { setBespokeMode(false); setShowAddPackageForm(true) }}
            className="py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow-sm active:scale-[0.98] transition-all duration-300 flex items-center gap-2 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Add Package
          </button>
          )}
          {canCreatePackage && (
          <button
            onClick={() => { setBespokeMode(true); setShowAddPackageForm(true) }}
            className="py-2.5 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold shadow-sm active:scale-[0.98] transition-all duration-300 flex items-center gap-2 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            Add Bespoke
          </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Packages List & Calculator (2 cols) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Destination Category & Region Filters */}
          <div className="space-y-3 border-b border-stone-200 pb-3">
            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider mr-2">Regions:</span>
              {['All', ...customRegions].map(reg => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => setFilterRegion(reg)}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer ${filterRegion === reg
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                    }`}
                >
                  {reg === 'All' ? 'All Regions' : reg}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowManageRegions(!showManageRegions)}
                className="px-2 py-1 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200 ml-1 transition-all flex items-center gap-1 cursor-pointer"
              >
                <span>⚙ Manage Regions</span>
              </button>
            </div>

            {/* Manage Regions Panel */}
            {showManageRegions && (
              <div className="p-3 bg-amber-50/50 border border-amber-200 rounded-xl space-y-2 animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-amber-900">Add or Remove Custom Regions</span>
                  <button
                    type="button"
                    onClick={() => setShowManageRegions(false)}
                    className="text-stone-400 hover:text-stone-600 text-xs font-bold"
                  >
                    Done ✕
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter new region name (e.g. Middle East, Scandinavia)..."
                    value={newRegionInput}
                    onChange={(e) => setNewRegionInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddRegion(); } }}
                    className="flex-1 px-3 py-1.5 bg-white border border-stone-200 rounded-lg text-xs outline-none focus:ring-1 focus:ring-amber-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddRegion}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    + Add Region
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {customRegions.map(reg => (
                    <span
                      key={reg}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-stone-200 text-[10px] font-semibold text-stone-700"
                    >
                      <span>{reg}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveRegion(reg)}
                        className="text-stone-400 hover:text-rose-600 text-xs font-bold cursor-pointer leading-none ml-0.5"
                        title={`Remove ${reg}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider mr-2">Categories:</span>
              {['All', 'standard', 'luxury', 'weekend', 'event'].map(cat => (
                <button
                  key={cat}
                  onClick={() => setFilterCategory(cat)}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer ${filterCategory === cat
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                    }`}
                >
                  {cat === 'All' ? 'All Categories' : cat.charAt(0).toUpperCase() + cat.slice(1)}
                </button>
              ))}
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider ml-3 mr-1">Visibility:</span>
              {[
                { key: 'all', label: 'All' },
                { key: 'published', label: 'Published' },
                { key: 'hidden', label: 'Hidden' },
              ].map(v => (
                <button
                  key={v.key}
                  onClick={() => setFilterVisibility(v.key)}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer ${filterVisibility === v.key
                    ? 'bg-stone-800 text-white shadow-sm'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                    }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          {/* Packages List */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPackages.map(pkg => {
              const spotsLeft = pkg.slots.total - pkg.slots.booked
              const isLowAllotment = spotsLeft <= 3
              const isHighDemand = pkg.trend === 'High Demand' || (pkg.ctaBadge && pkg.ctaBadge.includes('High Demand'))
              return (
                <div
                  key={pkg.id}
                  onClick={() => setSelectedPackage(pkg)}
                  className={`bg-white border rounded-2xl p-5 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group relative ${selectedPackage?.id === pkg.id ? 'ring-1 ring-amber-500 border-amber-300' : 'border-stone-200'
                    }`}
                >
                  <div>
                    {/* Header: badges, quick toggles, and price summary */}
                    <div className="flex flex-wrap justify-between items-center gap-2 mb-2.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-stone-100 text-stone-700 border border-stone-200">
                          {pkg.region}{(pkg.country || pkg.state) ? ` · ${pkg.country || pkg.state}` : ''}
                        </span>
                        {pkg.year && (
                          <span className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-stone-900 text-amber-300 border border-stone-800">
                            {pkg.year}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleToggleHighDemand(pkg, e)}
                          title={isHighDemand ? 'Remove High Demand flag' : 'Mark as High Demand'}
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-0.5 rounded-full border transition-colors cursor-pointer ${
                            isHighDemand
                              ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                              : 'bg-stone-50 text-stone-500 border-stone-200 hover:text-stone-800 hover:bg-stone-100'
                          }`}
                        >
                          {isHighDemand ? '🔥 High Demand' : '+ High Demand'}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleToggleVisibility(pkg, e)}
                          title={pkg.isPublished === false ? 'Republish to live site' : 'Hide from live site'}
                          className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border transition-colors cursor-pointer ${
                            pkg.isPublished === false
                              ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                              : 'bg-stone-50 text-stone-500 border-stone-200 hover:text-stone-800 hover:bg-stone-100'
                          }`}
                        >
                          {pkg.isPublished === false ? 'Hidden · Republish' : 'Hide'}
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-stone-400 bg-stone-50 px-2.5 py-1 rounded-full border border-stone-200/70 max-w-full shrink-0">
                        <span className="text-xs font-bold text-stone-800">{formatCurrency(pkg.basePrice, pkg.currency)}</span>
                        {pkg.compareAtPrice > 0 && pkg.basePrice > 0 && pkg.compareAtPrice > pkg.basePrice && (
                          <>
                            <span className="text-[10px] text-stone-400 line-through">
                              {formatCurrency(pkg.compareAtPrice, pkg.currency)}
                            </span>
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded-full">
                              {Math.round(((pkg.compareAtPrice - pkg.basePrice) / pkg.compareAtPrice) * 100)}% OFF
                            </span>
                          </>
                        )}
                        {pkg.costPrice > 0 && (
                          <span className="text-[10px] text-emerald-600 font-bold">
                            +{Math.round((pkg.basePrice - pkg.costPrice) / pkg.costPrice * 100)}%
                          </span>
                        )}
                        {pkg.inclusionsSelection?.hotel && (
                          <svg className="w-3.5 h-3.5 text-stone-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" title="Hotel Included">
                            <path d="M3 21V9a2 2 0 012-2h14a2 2 0 012 2v12M10 21v-4a2 2 0 014 0v4" />
                          </svg>
                        )}
                        {pkg.inclusionsSelection?.sightseeing && (
                          <svg className="w-3.5 h-3.5 text-stone-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" title="Sightseeing Included">
                            <circle cx="12" cy="12" r="10" />
                            <polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8" fill="currentColor" className="fill-stone-400" />
                          </svg>
                        )}
                        {pkg.inclusionsSelection?.guide && (
                          <svg className="w-3.5 h-3.5 text-stone-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" title="Guide Included">
                            <path d="M19 21v-2a4 4 0 00-4-4H9a4 4 0 00-4 4v2" />
                            <circle cx="12" cy="7" r="4" />
                          </svg>
                        )}
                        {pkg.inclusionsSelection?.airportTransfer && (
                          <svg className="w-3.5 h-3.5 text-stone-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" title="Airport Transfer Included">
                            <path d="M19 17h2c.6 0 1-.4 1-1v-3a2 2 0 00-2-2h-3l-3-4H7L4 11H3c-.6 0-1 .4-1 1v4c0 .6.4 1 1 1h2" />
                            <circle cx="7" cy="17" r="2" />
                            <circle cx="17" cy="17" r="2" />
                            <path d="M9 17h6" />
                          </svg>
                        )}
                        {pkg.inclusionsSelection?.flight && (
                          <svg className="w-3.5 h-3.5 text-stone-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" title="Flight Included">
                            <path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3.5S19 4 17.5 5.5L14 9L5.8 7.2L3 8.6L11 13l-4 4H3.8L3 21l4-.8l4-4l4.4 8l1.4-2.8z" />
                          </svg>
                        )}
                        {pkg.inclusionsSelection?.cruise && (
                          <ShipIcon className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                        )}
                      </div>
                    </div>
                    <h3 className="text-sm font-bold text-stone-900 group-hover:text-amber-700 transition-colors leading-tight">
                      {pkg.name}
                    </h3>
                    <p className="text-[10px] text-stone-400 font-semibold mt-0.5">Duration: {pkg.duration}</p>
                  </div>

                  {/* Allotment Details & Visual Progress Bar */}
                  <div className="border-t border-stone-100 mt-4 pt-3 text-xs">
                    {pkg.isBespoke || pkg.slots.total >= 999 ? (
                      <div className="flex justify-between items-center">
                        <div>
                          <span className="text-[9px] text-stone-400 font-bold uppercase block">Availability</span>
                          <span className="font-semibold text-stone-700">Bespoke On Request</span>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[9px] font-extrabold uppercase border bg-blue-50 text-blue-700 border-blue-200">
                          Custom
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between items-center mb-1.5">
                          <div>
                            <span className="text-[9px] text-stone-400 font-bold uppercase block">Allotment Filled</span>
                            <span className="font-semibold text-stone-700">{pkg.slots.booked}/{pkg.slots.total} Spaces</span>
                          </div>
                          <span className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase border ${isLowAllotment
                            ? 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}>
                            {isLowAllotment ? `${spotsLeft} Slots Left!` : 'Available'}
                          </span>
                        </div>
                        <div className="w-full bg-stone-100 rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${isLowAllotment ? 'bg-rose-500' : 'bg-amber-500'}`}
                            style={{ width: `${pkg.slots.total > 0 ? (pkg.slots.booked / pkg.slots.total) * 100 : 0}%` }}
                          ></div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Quick CTAs on Card */}
                  <div className="flex gap-2 mt-4 pt-3 border-t border-stone-100/60">
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        if (onBookForPackage) {
                          onBookForPackage(pkg.name)
                        }
                      }}
                      className="flex-1 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-[10px] font-bold shadow-sm active:scale-[0.98] transition-all cursor-pointer text-center"
                    >
                      Book Now
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        // Pre-fill the margin calculator with this package and scroll to it
                        handlePackageSelectChange(pkg.id)
                        setTimeout(() => {
                          calculatorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                        }, 100)
                      }}
                      className="flex-1 py-1.5 bg-white hover:bg-stone-50 border border-stone-200/70 text-stone-700 rounded-lg text-[10px] font-bold shadow-sm active:scale-[0.98] transition-all cursor-pointer text-center"
                    >
                      Quick Quote
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Pricing Calculator Panel */}
          <div ref={calculatorRef} className="bg-white border border-stone-200/85 rounded-2xl p-5 shadow-sm space-y-4">
            <div>
              <h3 className="text-sm font-bold text-stone-900 tracking-tight">Dynamic Commission & Margin Calculator</h3>
              <p className="text-[11px] text-stone-400">Estimate agency commission splits and retail cost margin limits.</p>
            </div>

            {/* Traceable Client & Package Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-stone-100 pb-4">
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Target Client Name</label>
                <input
                  type="text"
                  placeholder="e.g. Sophia Loren"
                  value={calcClient}
                  onChange={(e) => setCalcClient(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Link Vacation Package</label>
                <select
                  value={calcPackageId}
                  onChange={(e) => handlePackageSelectChange(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                >
                  <option value="">-- Choose Package --</option>
                  {packages.map(p => (
                    <option key={p.id} value={p.id}>{p.name} ({formatCurrency(p.basePrice, p.currency)})</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 border-b border-stone-100 pb-4">
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Supplier Cost ({calcCurrency} {calcCurrencySymbol})</label>
                <input
                  type="number"
                  value={calcCost}
                  onChange={(e) => {
                    setCalcCost(e.target.value)
                    if (calcLastEdited === 'profit') {
                      const newCost = parseFloat(e.target.value) || 0
                      setCalcMarkup(newCost > 0 ? ((profitAmount / newCost) * 100).toFixed(2) : '0')
                    } else {
                      const newCost = parseFloat(e.target.value) || 0
                      setCalcProfit((newCost * (markupPercent / 100)).toFixed(2))
                    }
                  }}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Markup Percentage (%)</label>
                <div className="flex items-center gap-3 mt-1">
                  <input
                    type="number"
                    value={calcMarkup}
                    onChange={(e) => {
                      setCalcMarkup(e.target.value)
                      setCalcLastEdited('markup')
                      const newMarkup = parseFloat(e.target.value) || 0
                      setCalcProfit((cost * (newMarkup / 100)).toFixed(2))
                    }}
                    className="w-16 bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Desired Profit ({calcCurrency} {calcCurrencySymbol})</label>
                <input
                  type="number"
                  value={calcProfit}
                  onChange={(e) => {
                    setCalcProfit(e.target.value)
                    setCalcLastEdited('profit')
                    const newProfit = parseFloat(e.target.value) || 0
                    setCalcMarkup(cost > 0 ? ((newProfit / cost) * 100).toFixed(2) : '0')
                  }}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Agent Split (%)</label>
                <input
                  type="number"
                  value={calcSplit}
                  onChange={(e) => setCalcSplit(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 text-center">
              <div className="bg-[#FAF9F5] p-3 rounded-xl border border-stone-200/40">
                <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">Retail Price</span>
                <span className="text-sm font-extrabold text-stone-900">{formatCurrency(retailPrice, calcCurrency, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
              <div className="bg-[#FAF9F5] p-3 rounded-xl border border-stone-200/40">
                <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">Total Margin</span>
                <div className="flex flex-col items-center">
                  <span className="text-sm font-extrabold text-amber-700">{formatCurrency(totalMargin, calcCurrency, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  <span className="text-[9px] text-stone-500 font-bold mt-0.5">{marginPercent.toFixed(1)}% of retail</span>
                </div>
              </div>
              <div className="bg-[#FAF9F5] p-3 rounded-xl border border-stone-200/40">
                <span className="text-[9px] font-bold text-stone-400 block uppercase mb-1">Agent Yield</span>
                <span className="text-sm font-extrabold text-stone-800">{formatCurrency(agentCommission, calcCurrency, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
              <div className="bg-amber-600/5 p-3 rounded-xl border border-amber-600/10">
                <span className="text-[9px] font-bold text-amber-700 block uppercase mb-1">Agency Net</span>
                <span className="text-sm font-extrabold text-amber-800">{formatCurrency(agencyRevenue, calcCurrency, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
            </div>
            {/* Margin Warning */}
            {(() => {
              const agencyMarkup = parseInt(settings?.rules?.markup ?? settings?.defaultMarkup ?? '15')
              return marginPercent > 0 && marginPercent < agencyMarkup ? (
                <div className="flex items-center gap-2.5 p-3 bg-rose-50 border border-rose-200/60 rounded-xl animate-in fade-in duration-300">
                  <svg className="w-4.5 h-4.5 text-rose-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <div>
                    <p className="text-[11px] font-bold text-rose-800">Low Margin Warning</p>
                    <p className="text-[10px] text-rose-600">Current margin ({marginPercent.toFixed(1)}%) is below the agency standard of {agencyMarkup}%. Consider adjusting the markup.</p>
                  </div>
                </div>
              ) : null
            })()}

            {calcPackageId && (
              <div className="border-t border-stone-100 pt-3 flex justify-end">
                <button
                  onClick={() => {
                    const pkg = packages.find(p => p.id === calcPackageId)
                    if (pkg) {
                      setPackages(packages.map(p => p.id === calcPackageId ? {
                        ...p,
                        costPrice: parseFloat(calcCost) || 0,
                        basePrice: parseFloat(retailPrice.toFixed(2)) || p.basePrice
                      } : p))
                      if (addNotification) addNotification(`Cost & retail saved to ${pkg.name}`, 'success')
                    }
                  }}
                  className="py-2 px-4 bg-amber-600 hover:bg-amber-500 text-white font-bold text-[10px] rounded-lg transition-all cursor-pointer"
                >
                  Save Cost & Retail to Package
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Itinerary Builder Sidebar (1 col) */}
        <div className="lg:col-span-1">
          {selectedPackage ? (
            <div className="bg-white border border-stone-200/80 rounded-2xl p-5 shadow-sm space-y-6 animate-in fade-in duration-200 sticky top-24">
              <div className="flex flex-col gap-2.5 min-w-0">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-stone-900 tracking-tight break-words">{selectedPackage.name}</h3>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="text-[11px] font-extrabold text-stone-800">{formatCurrency(selectedPackage.basePrice, selectedPackage.currency)}</span>
                    <span className="text-[10px] text-stone-400 font-semibold">· {selectedPackage.duration} Plan</span>
                    {selectedPackage.isBespoke && (
                      <span className="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200/60">Bespoke</span>
                    )}
                    <span className="text-[10px] text-stone-500 font-bold ml-auto truncate max-w-full">{selectedPackage.id}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {canWritePackage && (
                    <button
                      type="button"
                      onClick={(e) => handleToggleVisibility(selectedPackage, e)}
                      className={`p-1.5 px-2.5 rounded-lg border font-semibold transition-all cursor-pointer text-[11px] ${
                        selectedPackage.isPublished === false
                          ? 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                          : 'border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-600'
                      }`}
                      title={selectedPackage.isPublished === false ? 'Republish to live site' : 'Hide from live site'}
                    >
                      {selectedPackage.isPublished === false ? 'Republish' : 'Hide'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBrochurePkg(selectedPackage)}
                    className="p-1.5 px-2.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold transition-all cursor-pointer flex items-center gap-1.5 text-[11px]"
                    title="Print / Save PDF Brochure"
                  >
                    <PrinterIcon className="w-3.5 h-3.5 text-amber-700" />
                    <span>Print PDF</span>
                  </button>
                  {canWritePackage && (
                    <button
                      type="button"
                      onClick={() => handleOpenEditPackage(selectedPackage)}
                      className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-500 hover:text-stone-700 transition-all cursor-pointer"
                      title="Edit Package"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
              {/* Shortcut to Manage Departure Dates */}
              {(() => {
                const depCount = getScheduledDeparturesCount(selectedPackage.id)
                return (
                  <button
                    type="button"
                    onClick={() => onManagePackageDates && onManagePackageDates(selectedPackage.id)}
                    className="w-full py-2 px-3 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 rounded-xl text-xs font-bold transition-all flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <span>Manage Departure Dates</span>
                    </span>
                    {depCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-extrabold">
                        {depCount} scheduled
                      </span>
                    )}
                  </button>
                )
              })()}
              {/* Sidebar Sub-Tab Bar */}
              <div className="flex border border-stone-200 bg-stone-100/70 rounded-xl p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setSidebarTab('itinerary')}
                  className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                    sidebarTab === 'itinerary'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/60'
                  }`}
                >
                  Itinerary ({selectedPackage.itinerary?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('overview')}
                  className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                    sidebarTab === 'overview'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/60'
                  }`}
                >
                  Overview & Info
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('terms')}
                  className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                    sidebarTab === 'terms'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/60'
                  }`}
                >
                  Details & Terms
                </button>
              </div>

              {/* Sub-Tab 1: Itinerary Schedule & Builder */}
              {sidebarTab === 'itinerary' && (
                <div className="space-y-4">
                  {/* Day Timeline with Deletion */}
                  <div className="space-y-4 max-h-64 overflow-y-auto pr-1">
                    {selectedPackage.itinerary.length > 0 ? (
                      selectedPackage.itinerary.map(item => (
                        <div key={item.day} className="flex gap-3 text-xs items-start group relative">
                          <span className="w-6 h-6 rounded-full bg-amber-500/10 border border-amber-300 text-amber-700 flex items-center justify-center font-bold shrink-0">
                            D{item.day}
                          </span>
                          <div className="space-y-0.5 flex-1 pr-12">
                            <h4 className="font-bold text-stone-800">{item.title}</h4>
                            <SmartMarkdown content={item.desc} className="text-[11px] text-stone-500 leading-relaxed" />
                          </div>
                          {/* Action buttons (Edit + Delete) */}
                          <div className="absolute right-0 top-0.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDayNum(item.day)
                                setNewDayNum(item.day.toString())
                                setNewDayTitle(item.title)
                                setNewDayDesc(item.desc)
                              }}
                              className="p-1 rounded hover:bg-amber-50 text-stone-400 hover:text-amber-600 cursor-pointer"
                              title={`Edit Day ${item.day}`}
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveItineraryDay(item.day)}
                              className="p-1 rounded hover:bg-rose-50 text-stone-400 hover:text-rose-600 cursor-pointer"
                              title={`Remove Day ${item.day}`}
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-stone-400 italic">No itinerary days added yet. Use the form below to append Day 1.</p>
                    )}
                  </div>

                  {/* Form to Add / Edit Day */}
                  <div className="border-t border-stone-100 pt-4 space-y-3">
                    <div className="flex justify-between items-center">
                      <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">
                        {editingDayNum !== null ? `Edit Day ${editingDayNum} Event` : 'Add Day Itinerary Event'}
                      </h4>
                      <span className="text-[10px] text-stone-500 font-bold bg-stone-100 px-1.5 py-0.5 rounded">
                        Limit: {selectedPackage.itinerary.length}/{parseInt(selectedPackage.duration)}
                      </span>
                    </div>
                    {itineraryError && (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-600 rounded-lg text-[11px] font-medium flex items-center gap-2">
                        <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                        {itineraryError}
                      </div>
                    )}
                    <form onSubmit={handleAddItineraryDay} className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="sm:col-span-1">
                          <label className="block text-[9px] font-bold text-stone-400 uppercase tracking-wider mb-1">Day No.</label>
                          <input
                            type="number"
                            required
                            placeholder="e.g. 4"
                            value={newDayNum}
                            onChange={(e) => setNewDayNum(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[9px] font-bold text-stone-400 uppercase tracking-wider mb-1">Title Header</label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. Free Time & Shopping"
                            value={newDayTitle}
                            onChange={(e) => setNewDayTitle(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label className="block text-[9px] font-bold text-stone-400 uppercase tracking-wider">Day Description (Markdown Supported)</label>
                          {newDayDesc && (
                            <button
                              type="button"
                              onClick={() => setNewDayDesc(formatTravelMarkdown(newDayDesc))}
                              className="px-2 py-0.5 text-[9px] font-bold rounded bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-all cursor-pointer"
                              title="Auto-format inline bullets (•) and labels"
                            >
                              Clean Formatting
                            </button>
                          )}
                        </div>
                        <textarea
                          required
                          rows="4"
                          placeholder="Details on hotels, restaurants, excursions... (Use • or - for bullets, or click Clean Formatting)"
                          value={newDayDesc}
                          onChange={(e) => setNewDayDesc(e.target.value)}
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none resize-y"
                        ></textarea>
                        {newDayDesc && (
                          <div className="mt-1 p-2 bg-stone-50 border border-stone-200 rounded text-[11px] text-stone-600 leading-relaxed">
                            <SmartMarkdown content={newDayDesc} />
                          </div>
                        )}
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="flex-1 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                          </svg>
                          {editingDayNum !== null ? `Update Day ${editingDayNum}` : 'Append Itinerary Day'}
                        </button>
                        {editingDayNum !== null && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDayNum(null)
                              setNewDayNum((selectedPackage.itinerary.length + 1).toString())
                              setNewDayTitle('')
                              setNewDayDesc('')
                            }}
                            className="px-3 py-2 bg-stone-200 hover:bg-stone-300 text-stone-700 rounded-xl text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* Sub-Tab 2: Overview & Highlights */}
              {sidebarTab === 'overview' && (
                <div className="space-y-4">
                  {/* Quick Inclusions Icons */}
                  <div className="p-3 bg-stone-50 rounded-xl border border-stone-200/80">
                    <h4 className="text-[10px] font-bold text-stone-400 uppercase tracking-wider mb-2">Selected Inclusions</h4>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { key: 'hotel', label: 'Hotel Stay', icon: '🏨' },
                        { key: 'flight', label: 'Flights', icon: '✈️' },
                        { key: 'cruise', label: 'Cruise / Boat', icon: '🚢' },
                        { key: 'sightseeing', label: 'Sightseeing', icon: '🗺️' },
                        { key: 'airportTransfer', label: 'Transfers', icon: '🚘' },
                        { key: 'guide', label: 'Tour Guide', icon: '🤠' }
                      ].map(inc => {
                        const isIncluded = selectedPackage.inclusionsSelection?.[inc.key]
                        return (
                          <div
                            key={inc.key}
                            className={`p-2 rounded-lg text-center transition-all border ${
                              isIncluded
                                ? 'bg-white border-amber-300 text-stone-800 shadow-sm'
                                : 'bg-stone-100/50 border-stone-200 text-stone-350 line-through opacity-50'
                            }`}
                          >
                            <span className="text-base block mb-0.5">{inc.icon}</span>
                            <span className="text-[10px] font-bold block">{inc.label}</span>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Trip Overview Description */}
                  {selectedPackage.description && (
                    <div className="p-3 bg-white rounded-xl border border-stone-200/80">
                      <h4 className="text-[10px] font-bold text-stone-400 uppercase tracking-wider mb-1.5">Trip Overview</h4>
                      <SmartMarkdown content={selectedPackage.description} className="text-xs text-stone-600 leading-relaxed" />
                      {Array.isArray(selectedPackage.cities) && selectedPackage.cities.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-3 pt-2.5 border-t border-stone-100">
                          {selectedPackage.cities.map((city) => (
                            <span
                              key={city}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-stone-100 text-stone-700 border border-stone-200/80 rounded-full text-[11px] font-medium"
                            >
                              {city}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Highlights List */}
                  {selectedPackage.highlights && selectedPackage.highlights.length > 0 && (
                    <div className="p-3 bg-amber-50/50 rounded-xl border border-amber-200/60">
                      <h4 className="text-[10px] font-bold text-amber-800 uppercase tracking-wider mb-2">
                        Experience Highlights
                      </h4>
                      <ul className="space-y-1.5">
                        {flattenBulletedItems(selectedPackage.highlights).map((hl, idx) => (
                          <li key={idx} className="text-xs text-stone-700 flex items-start gap-2">
                            <span className="text-amber-500 font-bold">•</span>
                            <SmartMarkdownInline className="flex-1">{hl}</SmartMarkdownInline>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Package Metadata */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-200">
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">Best Season</span>
                      <span className="font-bold text-stone-800">{selectedPackage.bestMonth || 'All Year Round'}</span>
                    </div>
                    <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-200">
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">Promo Badge</span>
                      <span className="font-bold text-amber-700">{selectedPackage.ctaBadge || 'None'}</span>
                    </div>
                    <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-200">
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">Year Badge</span>
                      <span className="font-bold text-stone-800">{selectedPackage.year || 'None'}</span>
                    </div>
                    {selectedPackage.compareAtPrice > 0 && selectedPackage.basePrice > 0 && selectedPackage.compareAtPrice > selectedPackage.basePrice && (
                      <div className="p-2.5 bg-emerald-50/60 rounded-xl border border-emerald-200/80 col-span-2">
                        <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">Strikethrough &amp; Discount</span>
                        <span className="font-bold text-stone-500 line-through mr-2">
                          {formatCurrency(selectedPackage.compareAtPrice, selectedPackage.currency)}
                        </span>
                        <span className="text-xs font-bold text-emerald-700">
                          {Math.round(((selectedPackage.compareAtPrice - selectedPackage.basePrice) / selectedPackage.compareAtPrice) * 100)}% OFF
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Sub-Tab 3: Detailed Inclusions, Exclusions & Terms */}
              {sidebarTab === 'terms' && (
                <div className="space-y-4">
                  {/* Detailed Inclusions */}
                  <div className="p-3 bg-emerald-50/50 rounded-xl border border-emerald-200/60">
                    <h4 className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider mb-2 flex items-center gap-1">
                      <span>✅</span> Included Services
                    </h4>
                    {selectedPackage.inclusions && selectedPackage.inclusions.length > 0 ? (
                      <ul className="space-y-1 text-xs text-stone-700">
                        {flattenBulletedItems(selectedPackage.inclusions).map((inc, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="text-emerald-600 font-bold shrink-0">✓</span>
                            <SmartMarkdownInline className="flex-1">{inc}</SmartMarkdownInline>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-stone-400 italic">No specific inclusions listed.</p>
                    )}
                  </div>

                  {/* Exclusions */}
                  <div className="p-3 bg-rose-50/50 rounded-xl border border-rose-200/60">
                    <h4 className="text-[10px] font-bold text-rose-800 uppercase tracking-wider mb-2 flex items-center gap-1">
                      <span>❌</span> Package Exclusions
                    </h4>
                    {selectedPackage.exclusions && selectedPackage.exclusions.length > 0 ? (
                      <ul className="space-y-1 text-xs text-stone-700">
                        {flattenBulletedItems(selectedPackage.exclusions).map((exc, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="text-rose-500 font-bold shrink-0">✕</span>
                            <SmartMarkdownInline className="flex-1">{exc}</SmartMarkdownInline>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-stone-400 italic">No specific exclusions listed.</p>
                    )}
                  </div>

                  {/* Terms & Conditions */}
                  <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                    <h4 className="text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-2 flex items-center gap-1">
                      <span>📜</span> Terms & Conditions
                    </h4>
                    {selectedPackage.termsAndConditions ? (
                      <SmartMarkdown content={selectedPackage.termsAndConditions} className="text-xs text-stone-600 leading-relaxed" />
                    ) : (
                      <p className="text-xs text-stone-400 italic">Standard agency terms and conditions apply.</p>
                    )}
                  </div>
                </div>
              )}

              {/* Delete Package Button */}
              {user && roleHas(user.role, 'delete:packages') && (
                <div className="border-t border-stone-100 pt-4">
                  <button
                    onClick={() => handleDeletePackage(selectedPackage.id)}
                    className="w-full py-2 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 hover:border-rose-350 rounded-xl text-xs font-bold shadow-sm active:scale-[0.98] transition-all duration-300 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    Delete Vacation Package
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-stone-50 border border-dashed border-stone-300/60 rounded-2xl p-12 text-center text-stone-400 text-xs">
              <svg className="w-10 h-10 mx-auto text-stone-300 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8m-9-3.5h12M3 21h18a2.25 2.25 0 002.25-2.25V5.25A2.25 2.25 0 0021 3H3a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 003 21z" />
              </svg>
              Select a vacation package from the grid to modify its day-by-day itinerary sequence or edit traveler schedules.
            </div>
          )}
        </div>
      </div>

      {/* Add Package Modal */}
      {showAddPackageForm && typeof document !== 'undefined' && createPortal(
        <div
          ref={addPkgModalRef}
          tabIndex={-1}
          className="fixed inset-0 bg-stone-900/60 backdrop-blur-md flex items-center justify-center z-[100] p-4 sm:p-6 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-pkg-modal-title"
        >
          <div className="bg-white border border-stone-200/90 rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col h-[90vh] max-h-[90vh] my-auto overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center px-6 py-4 sm:px-8 sm:py-5 border-b border-stone-100 shrink-0">
              <h3 id="add-pkg-modal-title" className="text-base font-bold text-stone-900">{bespokeMode ? 'Add Bespoke Package' : 'Add Vacation Package'}</h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => { setShowAddPackageForm(false); setBespokeMode(false); setAddFormTab('basic'); }}
                className="p-1 rounded-lg hover:bg-stone-100 text-stone-500 cursor-pointer"
              >
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <form
              onSubmit={handleAddPackage}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && addFormTab !== 'terms' && e.target.tagName !== 'TEXTAREA') {
                  e.preventDefault()
                }
              }}
              className="flex flex-col flex-1 min-h-0 min-w-0 overflow-hidden p-6 sm:p-8 pt-5"
            >
              {/* Modal Step Navigation Bar */}
              <div className="flex border border-stone-200 bg-stone-100/70 rounded-xl p-1 gap-1 mb-4 shrink-0">
                <button
                  type="button"
                  onClick={() => setAddFormTab('basic')}
                  className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                    addFormTab === 'basic'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/60'
                  }`}
                >
                  1. Basic & Pricing
                </button>
                <button
                  type="button"
                  onClick={() => setAddFormTab('overview')}
                  className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                    addFormTab === 'overview'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/60'
                  }`}
                >
                  2. Overview & Highlights
                </button>
                <button
                  type="button"
                  onClick={() => setAddFormTab('itinerary')}
                  className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                    addFormTab === 'itinerary'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/60'
                  }`}
                >
                  3. Itinerary ({pkgFormItinerary.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAddFormTab('terms')}
                  className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                    addFormTab === 'terms'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/60'
                  }`}
                >
                  4. Inclusions & Terms
                </button>
              </div>

              <div className="space-y-6 overflow-y-auto overflow-x-hidden overscroll-contain flex-1 min-h-0 min-w-0 pr-1 pb-2" style={{ overflowAnchor: 'auto' }}>
                {/* Step 1: Basic & Pricing */}
                {addFormTab === 'basic' && (
                  <div className="space-y-5 min-w-0">
                    {/* Package Image Upload */}
                    <div className="p-3 bg-stone-50/50 border border-stone-200 rounded-xl">
                      <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Package Image (Cover & Hero)</label>
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-12 rounded-lg bg-stone-100 p-0.5 border border-stone-200 shrink-0 relative overflow-hidden">
                          <OptimizedImage src={pkgCardImage || pkgHeroImage} alt="Preview" width={320} sizes="64px" loading="eager" className="w-full h-full object-cover rounded" />
                        </div>
                        <div className="relative overflow-hidden flex-grow">
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handlePackageImageUpload(e, false)}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                          />
                          <button
                            type="button"
                            className="px-3 py-1.5 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg text-xs font-semibold text-stone-600 transition-all cursor-pointer"
                          >
                            Choose Image
                          </button>
                          <p className="text-[9px] text-stone-400 mt-1">This image will be used for both card cover and detail page header.</p>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="add-pkg-name" className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1">Package Name <span className="text-rose-500">*</span></label>
                      <input
                        id="add-pkg-name"
                        type="text"
                        required
                        placeholder="e.g. Tuscan Gastronomy Experience"
                        value={pkgName}
                        onChange={(e) => setPkgName(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="add-pkg-days" className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1">Days <span className="text-rose-500">*</span></label>
                        <input
                          id="add-pkg-days"
                          type="number"
                          required
                          min="1"
                          max="60"
                          placeholder="e.g. 8"
                          value={pkgDays}
                          onChange={(e) => {
                            const val = e.target.value
                            setPkgDays(val)
                            const d = parseInt(val, 10)
                            if (!isNaN(d) && d >= 1) {
                              setPkgNights(String(Math.max(0, d - 1)))
                            }
                          }}
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="add-pkg-nights" className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1">Nights <span className="text-rose-500">*</span></label>
                        <input
                          id="add-pkg-nights"
                          type="number"
                          required
                          min="0"
                          max="60"
                          placeholder="e.g. 7"
                          value={pkgNights}
                          onChange={(e) => setPkgNights(e.target.value)}
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Currency</label>
                      <CurrencySegmentedControl
                        value={pkgCurrency}
                        onChange={setPkgCurrency}
                        ariaLabel="Package Currency"
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50/70 px-3 py-2">
                      <div>
                        <span className="block text-xs font-semibold text-stone-800">Price on Request</span>
                        <span className="block text-[10px] text-stone-500">Leave price blank — hides ₹0 on the customer site</span>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pkgPriceOnRequest}
                          onChange={(e) => {
                            setPkgPriceOnRequest(e.target.checked)
                            if (e.target.checked) setPkgPrice('')
                          }}
                          className="sr-only peer"
                          aria-label="Price on Request"
                        />
                        <div className="w-9 h-5 bg-stone-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-amber-500/40 rounded-full peer peer-checked:bg-amber-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-4" />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                          Base Price ({pkgCurrency}) · Retail {!pkgPriceOnRequest && <span className="text-rose-500">*</span>}
                        </label>
                        <input
                          type="number"
                          required={!pkgPriceOnRequest}
                          disabled={pkgPriceOnRequest}
                          min="1"
                          placeholder={pkgPriceOnRequest ? 'Hidden on site' : 'e.g. 3500'}
                          value={pkgPrice}
                          onChange={(e) => setPkgPrice(e.target.value)}
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                        />
                      </div>
                      <CompareAtPriceField
                        currency={pkgCurrency}
                        basePrice={pkgPrice}
                        value={pkgCompareAtPrice}
                        onChange={setPkgCompareAtPrice}
                        disabled={pkgPriceOnRequest}
                      />
                      <div>
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                          Cost Price ({pkgCurrency}) · Supplier
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder="e.g. 2500"
                          value={pkgCostPrice}
                          onChange={(e) => setPkgCostPrice(e.target.value)}
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                        />
                      </div>
                    </div>

                    {/* Live margin preview */}
                    {(() => {
                      const base = parseFloat((pkgPrice || '').replace(/,/g, '')) || 0
                      const cost = parseFloat((pkgCostPrice || '').replace(/,/g, '')) || 0
                      const marginAmt = base - cost
                      const marginPct = cost > 0 ? (marginAmt / cost) * 100 : 0
                      const defaultMarkupPct = parseFloat(settings?.rules?.markup ?? settings?.defaultMarkup ?? '15') || 0
                      const applyDefault = () => {
                        if (cost <= 0) return
                        const newBase = (cost * (1 + defaultMarkupPct / 100)).toFixed(2)
                        setPkgPrice(newBase)
                      }
                      return (
                        <div className="flex items-center justify-between p-2.5 bg-[#FAF9F5] border border-stone-200/60 rounded-lg">
                          <span className="text-[11px] text-stone-600 font-semibold">
                            Margin: <span className="text-amber-700 font-bold">{formatCurrency(marginAmt, pkgCurrency, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            {cost > 0 && <span className="text-stone-400 ml-1">({marginPct.toFixed(1)}% over cost)</span>}
                          </span>
                          <button
                            type="button"
                            onClick={applyDefault}
                            disabled={cost <= 0}
                            title={cost <= 0 ? 'Enter Cost Price first' : `Apply agency default markup of ${defaultMarkupPct}%`}
                            className="px-2.5 py-1 text-[10px] font-bold rounded-md border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                          >
                            Apply Default Markup ({defaultMarkupPct}%)
                          </button>
                        </div>
                      )
                    })()}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Destination Region</label>
                        <select
                          value={pkgRegion}
                          onChange={(e) => {
                            setPkgRegion(e.target.value)
                            if (e.target.value !== 'India') setPkgState('')
                            setPkgCountry('')
                            setPkgCustomCountry('')
                          }}
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                        >
                          {customRegions.map(reg => (
                            <option key={reg} value={reg}>{reg}</option>
                          ))}
                        </select>
                      </div>
                      {pkgRegion === 'India' ? (
                        <div>
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">State / UT</label>
                          <select
                            value={pkgState}
                            onChange={(e) => setPkgState(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                          >
                            <option value="">Select state...</option>
                            {getMergedCountriesForRegion(navigationMenu, 'India', INDIAN_STATES).map((st) => (
                              <option key={st} value={st}>{st}</option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div>
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Country</label>
                          <select
                            value={pkgCountry}
                            onChange={(e) => {
                              setPkgCountry(e.target.value)
                              if (e.target.value !== '__other__') setPkgCustomCountry('')
                            }}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                          >
                            <option value="">Select country...</option>
                            {getMergedCountriesForRegion(navigationMenu, pkgRegion, CONTINENT_COUNTRIES[pkgRegion] || []).map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                            <option value="__other__">Other / Custom...</option>
                          </select>
                          {pkgCountry === '__other__' && (
                            <input
                              type="text"
                              value={pkgCustomCountry}
                              onChange={(e) => setPkgCustomCountry(e.target.value)}
                              placeholder="Enter country name..."
                              className="w-full mt-2 bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                            />
                          )}
                        </div>
                      )}
                      <div>
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Category</label>
                        <select
                          value={pkgCategory}
                          onChange={(e) => setPkgCategory(e.target.value)}
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                        >
                          <option value="standard">Standard</option>
                          <option value="luxury">Luxury</option>
                          <option value="weekend">Weekend Getaway</option>
                          <option value="event">Events & Festivals</option>
                        </select>
                      </div>
                      <CitySelector
                        selectedCities={pkgCities}
                        onChange={setPkgCities}
                        region={pkgRegion}
                        locationLabel={
                          pkgRegion === 'India'
                            ? pkgState
                            : (pkgCountry === '__other__' ? pkgCustomCountry : pkgCountry)
                        }
                        {...getCategorizedCities(
                          navigationMenu,
                          pkgRegion,
                          pkgState,
                          pkgCountry === '__other__' ? pkgCustomCountry : pkgCountry
                        )}
                      />
                      {!bespokeMode && (
                        <div>
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Total Allotment Slots <span className="text-rose-500">*</span></label>
                          <input
                            type="number"
                            required
                            min="1"
                            placeholder="e.g. 20"
                            value={pkgSlots}
                            onChange={(e) => setPkgSlots(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                          />
                        </div>
                      )}
                    </div>

                    {/* Destination / Weather City & Year Badge */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-2">
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                          Weather City / Region (Optional)
                        </label>
                        <input
                          type="text"
                          value={pkgWeatherCity}
                          onChange={(e) => setPkgWeatherCity(e.target.value)}
                          placeholder="e.g. Shillong, Srinagar, Leh, Bali, Kyoto (leave empty to auto-detect from package title)"
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                        />
                        <p className="text-[10px] text-stone-400 mt-1">Controls the 12-month climate guide displayed on the customer site package page.</p>
                      </div>
                      <YearBadgeSelect value={pkgYear} onChange={setPkgYear} />
                    </div>

                    {/* Scheduled Departure Toggle & Repeatable Date Ranges */}
                    <div className="p-3 bg-amber-50/50 border border-amber-200/80 rounded-xl space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs font-bold text-stone-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isScheduledDeparture}
                            onChange={(e) => setIsScheduledDeparture(e.target.checked)}
                            className="w-4 h-4 text-amber-600 rounded focus:ring-amber-500"
                          />
                          Mark as Scheduled Departure (Group Tour)
                        </label>
                        {isScheduledDeparture && (
                          <button
                            type="button"
                            onClick={() => setPkgDepartureRanges([...pkgDepartureRanges, { departureDate: '', returnDate: '', slotsTotal: '' }])}
                            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                          >
                            + Add Date Range
                          </button>
                        )}
                      </div>
                      {isScheduledDeparture && (
                        <div className="space-y-2.5 pt-1">
                          {pkgDepartureRanges.map((range, idx) => (
                            <div key={idx} className="grid grid-cols-12 gap-2 items-end bg-white/80 p-2 rounded-lg border border-amber-200/60">
                              <div className="col-span-5">
                                <label className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1">Departure Date <span className="text-rose-500">*</span></label>
                                <input
                                  type="date"
                                  required={isScheduledDeparture}
                                  value={range.departureDate}
                                  onChange={(e) => {
                                    const next = [...pkgDepartureRanges]
                                    next[idx] = { ...next[idx], departureDate: e.target.value }
                                    setPkgDepartureRanges(next)
                                  }}
                                  className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                                />
                              </div>
                              <div className="col-span-4">
                                <label className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1">Return Date <span className="text-rose-500">*</span></label>
                                <input
                                  type="date"
                                  required={isScheduledDeparture}
                                  value={range.returnDate}
                                  onChange={(e) => {
                                    const next = [...pkgDepartureRanges]
                                    next[idx] = { ...next[idx], returnDate: e.target.value }
                                    setPkgDepartureRanges(next)
                                  }}
                                  className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                                />
                              </div>
                              <div className="col-span-2">
                                <label className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1">Slots</label>
                                <input
                                  type="number"
                                  min="1"
                                  placeholder={pkgSlots || '15'}
                                  value={range.slotsTotal}
                                  onChange={(e) => {
                                    const next = [...pkgDepartureRanges]
                                    next[idx] = { ...next[idx], slotsTotal: e.target.value }
                                    setPkgDepartureRanges(next)
                                  }}
                                  className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                                />
                              </div>
                              <div className="col-span-1 flex justify-end">
                                {pkgDepartureRanges.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => setPkgDepartureRanges(pkgDepartureRanges.filter((_, i) => i !== idx))}
                                    title="Remove date range"
                                    className="p-2 text-stone-400 hover:text-rose-600 font-bold text-xs cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {specialityCategories.length > 0 && (
                      <div className="pt-2">
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-2">Speciality Experience Tags</label>
                        <div className="flex flex-wrap gap-2">
                          {specialityCategories.map(cat => {
                            const isChecked = pkgCategoryIds.includes(cat.id)
                            return (
                              <label
                                key={cat.id}
                                className={`relative inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-all ${
                                  isChecked
                                    ? 'bg-amber-600 text-white border-amber-650 shadow-xs'
                                    : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setPkgCategoryIds([...pkgCategoryIds, cat.id])
                                    } else {
                                      setPkgCategoryIds(pkgCategoryIds.filter(id => id !== cat.id))
                                    }
                                  }}
                                  className="sr-only"
                                />
                                <span>{cat.name}</span>
                              </label>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Step 2: Overview & Highlights */}
                {addFormTab === 'overview' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-2">Package Inclusions Selection</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-stone-50 p-3 rounded-xl border border-stone-200">
                        <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pkgInclusions.hotel}
                            onChange={(e) => setPkgInclusions(prev => ({ ...prev, hotel: e.target.checked }))}
                            className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                          />
                          <span>Hotel</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pkgInclusions.sightseeing}
                            onChange={(e) => setPkgInclusions(prev => ({ ...prev, sightseeing: e.target.checked }))}
                            className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                          />
                          <span>Sightseeing</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pkgInclusions.guide}
                            onChange={(e) => setPkgInclusions(prev => ({ ...prev, guide: e.target.checked }))}
                            className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                          />
                          <span>Guide</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pkgInclusions.airportTransfer}
                            onChange={(e) => setPkgInclusions(prev => ({ ...prev, airportTransfer: e.target.checked }))}
                            className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                          />
                          <span>Airport Transfer</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pkgInclusions.flight}
                            onChange={(e) => setPkgInclusions(prev => ({ ...prev, flight: e.target.checked }))}
                            className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                          />
                          <span>Flight</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pkgInclusions.cruise}
                            onChange={(e) => setPkgInclusions(prev => ({ ...prev, cruise: e.target.checked }))}
                            className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                          />
                          <span>Cruise</span>
                        </label>
                      </div>
                    </div>

                    {/* Description */}
                    <div>
                      <div className="flex justify-between items-center mb-1">
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">Overview / Description <span className="text-rose-500">*</span></label>
                        {pkgDescription && (
                          <button
                            type="button"
                            onClick={() => setPkgDescription(formatTravelMarkdown(pkgDescription))}
                            className="px-2 py-0.5 text-[9px] font-bold rounded bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-all cursor-pointer"
                            title="Auto-format inline bullets (•) and labels"
                          >
                            Clean Formatting
                          </button>
                        )}
                      </div>
                      <textarea
                        rows="4"
                        value={pkgDescription}
                        onChange={(e) => setPkgDescription(e.target.value)}
                        placeholder="Describe the travel package experience..."
                        className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none resize-y"
                      />
                      {pkgDescription && (
                        <details className="mt-1.5 group">
                          <summary className="text-[9px] font-bold text-stone-400 uppercase tracking-wider cursor-pointer hover:text-amber-600 select-none">Preview</summary>
                          <div className="mt-1.5 p-3 bg-stone-50 border border-stone-200 rounded-lg text-xs text-stone-700 leading-relaxed">
                            <SmartMarkdown content={pkgDescription} />
                          </div>
                        </details>
                      )}
                    </div>

                    {/* Highlights (Edit & Preview Parity) */}
                    <EditableBulletList
                      label="Trip Highlights (pasting multiple bullets splits automatically)"
                      items={pkgHighlights}
                      onChange={setPkgHighlights}
                      inputValue={pkgHighlightInput}
                      onInputChange={setPkgHighlightInput}
                      placeholder="e.g. Visit ancient temples • Cable car ride"
                      tone="amber"
                      bulkLabel="Highlights"
                    />

                    {/* Google SERP Preview */}
                    <GoogleSerpPreview
                      siteName={settings?.agencyName || 'Kraft Your Trip'}
                      title={pkgName || 'New Luxury Package'}
                      description={pkgDescription}
                    />
                  </div>
                )}

                {/* Step 3: Itinerary Schedule */}
                {addFormTab === 'itinerary' && (
                  <div className="space-y-3 p-3.5 bg-stone-50 border border-stone-200/80 rounded-xl">
                    <div className="flex justify-between items-center">
                      <div>
                        <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">
                          Day-by-Day Itinerary Schedule
                        </h4>
                        <p className="text-[10px] text-stone-500">
                          Add day-by-day travel events directly to this package.
                        </p>
                      </div>
                      <span className="text-[10px] text-amber-700 font-bold bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                        {pkgFormItinerary.length} Days Added
                      </span>
                    </div>

                    {/* Existing Days Timeline List */}
                    {pkgFormItinerary.length > 0 && (
                      <div className="space-y-3 min-w-0">
                        {pkgFormItinerary.map((item, idx) => (
                          editingPkgFormDayIdx === idx ? (
                            <div key={item.day} className="p-3 bg-amber-50/60 border-2 border-amber-400 rounded-xl space-y-2.5 animate-in fade-in duration-200 shadow-xs">
                              <div className="flex items-center justify-between">
                                <span className="px-2 py-0.5 bg-amber-600 text-white font-bold text-[9px] uppercase tracking-wider rounded">
                                  Editing Day {pkgFormDayNum}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPkgFormDayIdx(null)
                                    setPkgFormDayNum((pkgFormItinerary.length + 1).toString())
                                    setPkgFormDayTitle('')
                                    setPkgFormDayDesc('')
                                  }}
                                  className="text-stone-400 hover:text-stone-700 text-xs cursor-pointer font-bold"
                                >
                                  ✕ Cancel
                                </button>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-3">
                                <div className="min-w-0">
                                  <label className="block text-[9px] font-bold text-stone-500 uppercase tracking-wider mb-1">Day No.</label>
                                  <input
                                    type="number"
                                    value={pkgFormDayNum}
                                    onChange={(e) => setPkgFormDayNum(e.target.value)}
                                    className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <label className="block text-[9px] font-bold text-stone-500 uppercase tracking-wider mb-1">Day Title</label>
                                  <input
                                    type="text"
                                    autoFocus
                                    value={pkgFormDayTitle}
                                    onChange={(e) => setPkgFormDayTitle(e.target.value)}
                                    className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs font-semibold text-stone-800 outline-none"
                                    placeholder="e.g. Arrival & Hotel Check-in"
                                  />
                                </div>
                              </div>

                              <div>
                                <div className="flex justify-between items-center mb-1">
                                  <label className="block text-[9px] font-bold text-stone-500 uppercase tracking-wider">Day Description</label>
                                  {pkgFormDayDesc && (
                                    <button
                                      type="button"
                                      onClick={() => setPkgFormDayDesc(formatTravelMarkdown(pkgFormDayDesc))}
                                      className="px-2 py-0.5 text-[9px] font-bold rounded bg-white text-amber-700 border border-amber-300 hover:bg-amber-100 transition-all cursor-pointer shadow-2xs"
                                    >
                                      Clean Formatting
                                    </button>
                                  )}
                                </div>
                                <textarea
                                  rows="3"
                                  value={pkgFormDayDesc}
                                  onChange={(e) => setPkgFormDayDesc(e.target.value)}
                                  className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none resize-y"
                                  placeholder="Details on schedule, meals, transport... (Use • for bullets)"
                                />
                              </div>

                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={handleAddPkgFormItineraryDay}
                                  className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1"
                                >
                                  <span>✓</span> Save Day {pkgFormDayNum}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPkgFormDayIdx(null)
                                    setPkgFormDayNum((pkgFormItinerary.length + 1).toString())
                                    setPkgFormDayTitle('')
                                    setPkgFormDayDesc('')
                                  }}
                                  className="px-3 py-1.5 bg-stone-200 hover:bg-stone-300 text-stone-700 rounded-lg text-xs font-bold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div key={item.day} className="p-2.5 bg-white border border-stone-200 rounded-lg relative group space-y-1">
                              <div className="flex justify-between items-center pr-16">
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 bg-amber-600 text-white font-bold text-[9px] uppercase tracking-wider rounded">
                                    Day {item.day}
                                  </span>
                                  <h5 className="text-xs font-bold text-stone-800">{item.title}</h5>
                                </div>
                              </div>
                              <SmartMarkdown content={item.desc} className="text-[11px] text-stone-600 leading-relaxed pl-1" />
                              
                              <div className="absolute right-2 top-2 flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPkgFormDayIdx(idx)
                                    setPkgFormDayNum(item.day.toString())
                                    setPkgFormDayTitle(item.title)
                                    setPkgFormDayDesc(item.desc)
                                  }}
                                  className="p-1 rounded hover:bg-amber-50 text-stone-400 hover:text-amber-600 cursor-pointer"
                                  title="Edit Day"
                                >
                                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125" />
                                  </svg>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemovePkgFormItineraryDay(item.day)}
                                  className="p-1 rounded hover:bg-rose-50 text-stone-400 hover:text-rose-600 cursor-pointer"
                                  title="Remove Day"
                                >
                                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                  </svg>
                                </button>
                              </div>
                            </div>
                          )
                        ))}
                      </div>
                    )}

                    {/* Form to Add New Day inside Modal (shown when not editing inline) */}
                    {editingPkgFormDayIdx === null && (
                      <div className="pt-2 border-t border-stone-200/60 space-y-2">
                        <h5 className="text-[11px] font-bold text-stone-700">+ Add Next Itinerary Day (Day {pkgFormDayNum})</h5>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="sm:col-span-1">
                            <label className="block text-[9px] font-bold text-stone-400 uppercase tracking-wider mb-1">Day No.</label>
                            <input
                              type="number"
                              placeholder="1"
                              value={pkgFormDayNum}
                              onChange={(e) => setPkgFormDayNum(e.target.value)}
                              className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[9px] font-bold text-stone-400 uppercase tracking-wider mb-1">Day Title</label>
                            <input
                              type="text"
                              placeholder="e.g. Arrival & Hotel Check-in"
                              value={pkgFormDayTitle}
                              onChange={(e) => setPkgFormDayTitle(e.target.value)}
                              className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex justify-between items-center mb-1">
                            <label className="block text-[9px] font-bold text-stone-400 uppercase tracking-wider">Day Description (Markdown Supported)</label>
                            {pkgFormDayDesc && (
                              <button
                                type="button"
                                onClick={() => setPkgFormDayDesc(formatTravelMarkdown(pkgFormDayDesc))}
                                className="px-2 py-0.5 text-[9px] font-bold rounded bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-all cursor-pointer"
                                title="Auto-format inline bullets (•) and labels"
                              >
                                Clean Formatting
                              </button>
                            )}
                          </div>
                          <textarea
                            rows="3"
                            placeholder="Details on schedule, meals, transport... (Use • for bullets)"
                            value={pkgFormDayDesc}
                            onChange={(e) => setPkgFormDayDesc(e.target.value)}
                            className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none resize-y"
                          />
                          {pkgFormDayDesc && (
                            <div className="mt-1 p-2 bg-white border border-stone-200 rounded text-[11px] text-stone-600 leading-relaxed">
                              <SmartMarkdown content={pkgFormDayDesc} />
                            </div>
                          )}
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={handleAddPkgFormItineraryDay}
                            className="flex-1 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold shadow-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1"
                          >
                            <span>+</span>
                            Add Day {pkgFormDayNum} Event
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Step 4: Inclusions & Terms */}
                {addFormTab === 'terms' && (
                  <div className="space-y-4">
                    <EditableBulletList
                      label="Inclusions (detailed list, pasting bullets splits automatically)"
                      items={pkgInclusionsList}
                      onChange={setPkgInclusionsList}
                      inputValue={pkgInclusionInput}
                      onInputChange={setPkgInclusionInput}
                      placeholder="e.g. 5-star hotel accommodation • Breakfast included"
                      tone="emerald"
                      bulkLabel="Inclusions"
                    />

                    <EditableBulletList
                      label="Exclusions (pasting bullets splits automatically)"
                      items={pkgExclusions}
                      onChange={setPkgExclusions}
                      inputValue={pkgExclusionInput}
                      onInputChange={setPkgExclusionInput}
                      placeholder="e.g. International flights • Personal expenses"
                      tone="rose"
                      bulkLabel="Exclusions"
                    />

                    {/* Special Notes / Important Information */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">Special Notes / Important Information</label>
                        <div className="flex items-center gap-1 text-[10px] font-bold">
                          <button
                            type="button"
                            onClick={() => setPkgSpecialNotesTab('write')}
                            className={`px-2 py-0.5 rounded transition-all cursor-pointer ${pkgSpecialNotesTab === 'write' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                          >
                            Write
                          </button>
                          <button
                            type="button"
                            onClick={() => setPkgSpecialNotesTab('preview')}
                            className={`px-2 py-0.5 rounded transition-all cursor-pointer ${pkgSpecialNotesTab === 'preview' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                          >
                            Preview
                          </button>
                        </div>
                      </div>
                      {pkgSpecialNotesTab === 'write' ? (
                        <textarea
                          rows="3"
                          value={pkgSpecialNotes}
                          onChange={(e) => setPkgSpecialNotes(e.target.value)}
                          placeholder="e.g. Yellow fever vaccination is mandatory for travelers visiting Africa."
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none resize-y overscroll-contain"
                        />
                      ) : (
                        <div className="p-3 bg-amber-50/50 border border-amber-200/60 rounded-lg text-xs text-stone-700 leading-relaxed min-h-[70px]">
                          {pkgSpecialNotes.trim() ? (
                            <SmartMarkdown content={pkgSpecialNotes} />
                          ) : (
                            <span className="text-stone-400 italic">No special notes entered yet.</span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Terms & Conditions (Markdown Support) */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">Terms & Conditions (Markdown Supported)</label>
                        <div className="flex items-center gap-1 text-[10px] font-bold">
                          {pkgTerms && (
                            <button
                              type="button"
                              onClick={() => setPkgTerms(formatTravelMarkdown(pkgTerms))}
                              className="mr-1 px-2 py-0.5 text-[9px] font-bold rounded bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-all cursor-pointer"
                              title="Auto-format inline bullets (•) and headers"
                            >
                              Clean Formatting
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPkgTermsTab('write')}
                            className={`px-2 py-0.5 rounded transition-all cursor-pointer ${pkgTermsTab === 'write' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                          >
                            Write
                          </button>
                          <button
                            type="button"
                            onClick={() => setPkgTermsTab('preview')}
                            className={`px-2 py-0.5 rounded transition-all cursor-pointer ${pkgTermsTab === 'preview' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                          >
                            Preview
                          </button>
                        </div>
                      </div>
                      {pkgTermsTab === 'write' ? (
                        <textarea
                          rows="4"
                          value={pkgTerms}
                          onChange={(e) => setPkgTerms(e.target.value)}
                          placeholder="Enter terms & conditions in markdown format (e.g. CONTRACT: ... or use • for bullets)"
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none font-mono resize-y overscroll-contain"
                        />
                      ) : (
                        <div className="p-3 bg-amber-50/50 border border-amber-200/60 rounded-lg text-xs text-stone-700 leading-relaxed min-h-[90px]">
                          {pkgTerms.trim() ? (
                            <SmartMarkdown content={pkgTerms} />
                          ) : (
                            <span className="text-stone-400 italic">No terms entered yet.</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Step Navigation Buttons Footer */}
              <div className="pt-3 border-t border-stone-100 flex justify-between items-center shrink-0">
                <div>
                  {addFormTab !== 'basic' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (addFormTab === 'overview') setAddFormTab('basic')
                        else if (addFormTab === 'itinerary') setAddFormTab('overview')
                        else if (addFormTab === 'terms') setAddFormTab('itinerary')
                      }}
                      className="px-3.5 py-1.5 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 cursor-pointer"
                    >
                      Previous Step
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setShowAddPackageForm(false); setBespokeMode(false); setAddFormTab('basic'); setPkgCategoryIds([]); }}
                    className="px-4 py-1.5 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  {addFormTab !== 'terms' ? (
                    <button
                      key="add-next-step-btn"
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        if (addFormTab === 'basic') setAddFormTab('overview')
                        else if (addFormTab === 'overview') setAddFormTab('itinerary')
                        else if (addFormTab === 'itinerary') setAddFormTab('terms')
                      }}
                      className="px-4 py-1.5 bg-stone-800 hover:bg-stone-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Next Step
                    </button>
                  ) : (
                    <button
                      key="add-submit-pkg-btn"
                      type="submit"
                      disabled={isAddingPkg}
                      className="px-5 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-xs font-bold shadow-sm cursor-pointer"
                    >
                      {isAddingPkg ? 'Creating...' : 'Create Package'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Package Modal */}
      {showEditPackageForm && typeof document !== 'undefined' && createPortal(
        <div
          ref={editPkgModalRef}
          tabIndex={-1}
          className="fixed inset-0 bg-stone-900/60 backdrop-blur-md flex items-center justify-center z-[100] p-4 sm:p-6 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-pkg-modal-title"
        >
          <div className="bg-white border border-stone-200/90 rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col h-[90vh] max-h-[90vh] my-auto overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center px-6 py-4 sm:px-8 sm:py-5 border-b border-stone-100 shrink-0">
              <h3 id="edit-pkg-modal-title" className="text-base font-bold text-stone-900">Edit Vacation Package</h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => { setShowEditPackageForm(false); setEditFormTab('basic'); }}
                className="p-1 rounded-lg hover:bg-stone-100 text-stone-500 cursor-pointer"
              >
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form
              onSubmit={handleSaveEditPackage}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && editFormTab !== 'terms' && e.target.tagName !== 'TEXTAREA') {
                  e.preventDefault()
                }
              }}
              className="flex flex-col flex-1 min-h-0 min-w-0 overflow-hidden p-6 sm:p-8 pt-5"
            >
              {!canWritePackage && <ReadOnlyBanner message="View-only mode — you can view but not edit this package" />}
              <fieldset disabled={!canWritePackage} className="flex flex-col flex-1 min-h-0 min-w-0 w-full overflow-hidden space-y-5">
                {/* Modal Step Navigation Bar */}
                <div className="flex border border-stone-200 bg-stone-100/70 rounded-xl p-1 gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditFormTab('basic')}
                    className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                      editFormTab === 'basic'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/60'
                    }`}
                  >
                    1. Basic & Pricing
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditFormTab('overview')}
                    className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                      editFormTab === 'overview'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/60'
                    }`}
                  >
                    2. Overview & Highlights
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditFormTab('itinerary')}
                    className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                      editFormTab === 'itinerary'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/60'
                    }`}
                  >
                    3. Itinerary ({editPkgFormItinerary.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditFormTab('terms')}
                    className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                      editFormTab === 'terms'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/60'
                    }`}
                  >
                    4. Inclusions & Terms
                  </button>
                </div>

                <div className="space-y-6 overflow-y-auto overflow-x-hidden overscroll-contain flex-1 min-h-0 min-w-0 pr-1 pb-2" style={{ overflowAnchor: 'auto' }}>
                  {/* Step 1: Basic & Pricing */}
                  {editFormTab === 'basic' && (
                    <div className="space-y-5 min-w-0">
                      {/* Package Image Upload */}
                      <div className="p-3 bg-stone-50/50 border border-stone-200 rounded-xl">
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Package Image (Cover & Hero)</label>
                        <div className="flex items-center gap-3">
                          <div className="w-16 h-12 rounded-lg bg-stone-100 p-0.5 border border-stone-200 shrink-0 relative overflow-hidden">
                            <OptimizedImage src={editPkgCardImage || editPkgHeroImage} alt="Preview" width={320} sizes="64px" loading="eager" className="w-full h-full object-cover rounded" />
                          </div>
                          <div className="relative overflow-hidden flex-grow">
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handlePackageImageUpload(e, true)}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                            />
                            <button
                              type="button"
                              className="px-3 py-1.5 bg-white border border-stone-200 hover:bg-stone-50 rounded-lg text-xs font-semibold text-stone-600 transition-all cursor-pointer"
                            >
                              Choose Image
                            </button>
                            <p className="text-[9px] text-stone-400 mt-1">This image will be used for both card cover and detail page header.</p>
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Package Name <span className="text-rose-500">*</span></label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Tuscan Gastronomy Experience"
                          value={editPkgName}
                          onChange={(e) => setEditPkgName(e.target.value)}
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Days <span className="text-rose-500">*</span></label>
                          <input
                            type="number"
                            required
                            min="1"
                            max="60"
                            placeholder="e.g. 8"
                            value={editPkgDays}
                            onChange={(e) => {
                              const val = e.target.value
                              setEditPkgDays(val)
                              const d = parseInt(val, 10)
                              if (!isNaN(d) && d >= 1) {
                                setEditPkgNights(String(Math.max(0, d - 1)))
                              }
                            }}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Nights <span className="text-rose-500">*</span></label>
                          <input
                            type="number"
                            required
                            min="0"
                            max="60"
                            placeholder="e.g. 7"
                            value={editPkgNights}
                            onChange={(e) => setEditPkgNights(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Currency</label>
                        <CurrencySegmentedControl
                          value={editPkgCurrency}
                          onChange={setEditPkgCurrency}
                          ariaLabel="Edit Package Currency"
                        />
                      </div>

                      <div className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50/70 px-3 py-2">
                        <div>
                          <span className="block text-xs font-semibold text-stone-800">Price on Request</span>
                          <span className="block text-[10px] text-stone-500">Leave price blank — hides ₹0 on the customer site</span>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editPkgPriceOnRequest}
                            onChange={(e) => {
                              setEditPkgPriceOnRequest(e.target.checked)
                              if (e.target.checked) setEditPkgPrice('')
                            }}
                            className="sr-only peer"
                            aria-label="Price on Request"
                          />
                          <div className="w-9 h-5 bg-stone-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-amber-500/40 rounded-full peer peer-checked:bg-amber-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-4" />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                            Base Price ({editPkgCurrency}) · Retail {!editPkgPriceOnRequest && <span className="text-rose-500">*</span>}
                          </label>
                          <input
                            type="number"
                            required={!editPkgPriceOnRequest}
                            disabled={editPkgPriceOnRequest}
                            min="0"
                            step="any"
                            placeholder={editPkgPriceOnRequest ? 'Hidden on site' : 'e.g. 35000'}
                            value={editPkgPrice}
                            onChange={(e) => setEditPkgPrice(e.target.value)}
                            className="w-full min-w-0 bg-stone-50 border border-stone-200 focus:border-amber-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                          />
                        </div>
                        <CompareAtPriceField
                          currency={editPkgCurrency}
                          basePrice={editPkgPrice}
                          value={editPkgCompareAtPrice}
                          onChange={setEditPkgCompareAtPrice}
                          disabled={editPkgPriceOnRequest}
                        />
                        <div>
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                            Cost Price ({editPkgCurrency}) · Supplier
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="e.g. 25000"
                            value={editPkgCostPrice}
                            onChange={(e) => setEditPkgCostPrice(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                          />
                        </div>
                      </div>

                      {/* Live margin preview */}
                      {(() => {
                        const base = parseFloat((editPkgPrice || '').replace(/,/g, '')) || 0
                        const cost = parseFloat((editPkgCostPrice || '').replace(/,/g, '')) || 0
                        const marginAmt = base - cost
                        const marginPct = cost > 0 ? (marginAmt / cost) * 100 : 0
                        const defaultMarkupPct = parseFloat(settings?.rules?.markup ?? settings?.defaultMarkup ?? '15') || 0
                        const applyDefault = () => {
                          if (cost <= 0) return
                          const newBase = (cost * (1 + defaultMarkupPct / 100)).toFixed(2)
                          setEditPkgPrice(newBase)
                        }
                        return (
                          <div className="flex items-center justify-between p-2.5 bg-[#FAF9F5] border border-stone-200/60 rounded-lg">
                            <span className="text-[11px] text-stone-600 font-semibold">
                              Margin: <span className="text-amber-700 font-bold">{formatCurrency(marginAmt, editPkgCurrency, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                              {cost > 0 && <span className="text-stone-400 ml-1">({marginPct.toFixed(1)}% over cost)</span>}
                            </span>
                            <button
                              type="button"
                              onClick={applyDefault}
                              disabled={cost <= 0}
                              title={cost <= 0 ? 'Enter Cost Price first' : `Apply agency default markup of ${defaultMarkupPct}%`}
                              className="px-2.5 py-1 text-[10px] font-bold rounded-md border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                            >
                              Apply Default Markup ({defaultMarkupPct}%)
                            </button>
                          </div>
                        )
                      })()}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Destination Region</label>
                          <select
                            value={editPkgRegion}
                            onChange={(e) => {
                              setEditPkgRegion(e.target.value)
                              if (e.target.value !== 'India') setEditPkgState('')
                              setEditPkgCountry('')
                              setEditPkgCustomCountry('')
                            }}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                          >
                            {customRegions.map(reg => (
                              <option key={reg} value={reg}>{reg}</option>
                            ))}
                          </select>
                        </div>
                        {editPkgRegion === 'India' ? (
                          <div>
                            <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">State / UT</label>
                            <select
                              value={editPkgState}
                              onChange={(e) => setEditPkgState(e.target.value)}
                              className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                            >
                              <option value="">Select state...</option>
                              {getMergedCountriesForRegion(navigationMenu, 'India', INDIAN_STATES).map((st) => (
                                <option key={st} value={st}>{st}</option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div>
                            <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Country</label>
                            <select
                              value={editPkgCountry}
                              onChange={(e) => {
                                setEditPkgCountry(e.target.value)
                                if (e.target.value !== '__other__') setEditPkgCustomCountry('')
                              }}
                              className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                            >
                              <option value="">Select country...</option>
                              {getMergedCountriesForRegion(navigationMenu, editPkgRegion, CONTINENT_COUNTRIES[editPkgRegion] || []).map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                              <option value="__other__">Other / Custom...</option>
                            </select>
                            {editPkgCountry === '__other__' && (
                              <input
                                type="text"
                                value={editPkgCustomCountry}
                                onChange={(e) => setEditPkgCustomCountry(e.target.value)}
                                placeholder="Enter country name..."
                                className="w-full mt-2 bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                              />
                            )}
                          </div>
                        )}
                        <div>
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Category</label>
                          <select
                            value={editPkgCategory}
                            onChange={(e) => setEditPkgCategory(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                          >
                            <option value="standard">Standard</option>
                            <option value="luxury">Luxury</option>
                            <option value="weekend">Weekend Getaway</option>
                            <option value="event">Events & Festivals</option>
                          </select>
                        </div>
                        <CitySelector
                          selectedCities={editPkgCities}
                          onChange={setEditPkgCities}
                          region={editPkgRegion}
                          locationLabel={
                            editPkgRegion === 'India'
                              ? editPkgState
                              : (editPkgCountry === '__other__' ? editPkgCustomCountry : editPkgCountry)
                          }
                          {...getCategorizedCities(
                            navigationMenu,
                            editPkgRegion,
                            editPkgState,
                            editPkgCountry === '__other__' ? editPkgCustomCountry : editPkgCountry
                          )}
                        />
                        <div>
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Total Allotment Slots <span className="text-rose-500">*</span></label>
                          {editPkgIsBespoke ? (
                            <div className="h-[38px] flex items-center px-3 bg-stone-50 border border-stone-200 rounded-lg text-xs text-stone-400 font-medium">Unlimited</div>
                          ) : (
                            <input
                              type="number"
                              required
                              min="1"
                              placeholder="e.g. 20"
                              value={editPkgSlots}
                              onChange={(e) => setEditPkgSlots(e.target.value)}
                              className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                            />
                          )}
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">Package Type</label>
                          <div className="flex bg-stone-50 border border-stone-200 rounded-lg overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setEditPkgIsBespoke(false)}
                              className={`flex-1 text-xs font-bold py-2 transition-all ${!editPkgIsBespoke ? 'bg-amber-600 text-white shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}
                            >
                              Standard
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditPkgIsBespoke(true)}
                              className={`flex-1 text-xs font-bold py-2 transition-all ${editPkgIsBespoke ? 'bg-amber-600 text-white shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}
                            >
                              Bespoke
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Inline Scheduled Departure Dates + Shortcut to Group Departures */}
                      {selectedPackage && (() => {
                        const existingDeps = (groupDepartures || []).filter(g => String(g.packageId) === String(selectedPackage.id))
                        const depCount = existingDeps.length
                        return (
                          <div className="p-3 bg-amber-50/60 border border-amber-200/70 rounded-xl space-y-3">
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <span className="text-xs font-bold text-stone-800 block">Scheduled Group Departures</span>
                                <span className="text-[10px] text-stone-500">
                                  {depCount > 0
                                    ? `${depCount} scheduled departure${depCount === 1 ? '' : 's'} linked to this package`
                                    : 'Add or manage fixed departure dates and slot capacity'}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setEditPkgNewDepartureRanges(prev => [...prev, { departureDate: '', returnDate: '', slotsTotal: '' }])}
                                  className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                                >
                                  + Add Date Range
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowEditPackageForm(false)
                                    setEditFormTab('basic')
                                    if (onManagePackageDates) onManagePackageDates(selectedPackage.id)
                                  }}
                                  className="px-2.5 py-1.5 bg-white hover:bg-stone-50 border border-amber-300 text-amber-800 rounded-lg text-[10px] font-bold cursor-pointer"
                                >
                                  Manage Departure Dates ({depCount})
                                </button>
                              </div>
                            </div>

                            {existingDeps.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {existingDeps.map(depItem => {
                                  const d1 = depItem.departureDate ? String(depItem.departureDate).split('T')[0] : 'TBD'
                                  const d2 = depItem.returnDate ? String(depItem.returnDate).split('T')[0] : 'TBD'
                                  return (
                                    <span key={depItem.id} className="px-2.5 py-1 rounded-lg bg-white border border-amber-200/80 text-[11px] font-semibold text-stone-700">
                                      {d1} → {d2} ({depItem.slots?.booked ?? depItem.slotsBooked ?? 0}/{depItem.slots?.total ?? depItem.slotsTotal ?? 20})
                                    </span>
                                  )
                                })}
                              </div>
                            )}

                            {editPkgNewDepartureRanges.length > 0 && (
                              <div className="space-y-2 pt-1">
                                {editPkgNewDepartureRanges.map((range, idx) => (
                                  <div key={idx} className="grid grid-cols-12 gap-2 items-end bg-white/80 p-2 rounded-lg border border-amber-200/60">
                                    <div className="col-span-5">
                                      <label className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1">Departure Date</label>
                                      <input
                                        type="date"
                                        required
                                        value={range.departureDate}
                                        onChange={(e) => {
                                          const next = [...editPkgNewDepartureRanges]
                                          next[idx] = { ...next[idx], departureDate: e.target.value }
                                          setEditPkgNewDepartureRanges(next)
                                        }}
                                        className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                                      />
                                    </div>
                                    <div className="col-span-4">
                                      <label className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1">Return Date</label>
                                      <input
                                        type="date"
                                        required
                                        value={range.returnDate}
                                        onChange={(e) => {
                                          const next = [...editPkgNewDepartureRanges]
                                          next[idx] = { ...next[idx], returnDate: e.target.value }
                                          setEditPkgNewDepartureRanges(next)
                                        }}
                                        className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                                      />
                                    </div>
                                    <div className="col-span-2">
                                      <label className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1">Slots</label>
                                      <input
                                        type="number"
                                        min="1"
                                        placeholder={editPkgSlots || '15'}
                                        value={range.slotsTotal}
                                        onChange={(e) => {
                                          const next = [...editPkgNewDepartureRanges]
                                          next[idx] = { ...next[idx], slotsTotal: e.target.value }
                                          setEditPkgNewDepartureRanges(next)
                                        }}
                                        className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                                      />
                                    </div>
                                    <div className="col-span-1 flex justify-end">
                                      <button
                                        type="button"
                                        onClick={() => setEditPkgNewDepartureRanges(editPkgNewDepartureRanges.filter((_, i) => i !== idx))}
                                        title="Remove date range"
                                        className="p-2 text-stone-400 hover:text-rose-600 font-bold text-xs cursor-pointer"
                                      >
                                        ✕
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )
                      })()}

                      {/* Destination / Weather City & Year Badge */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="md:col-span-2">
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1">
                            Weather City / Region (Optional)
                          </label>
                          <input
                            type="text"
                            value={editPkgWeatherCity}
                            onChange={(e) => setEditPkgWeatherCity(e.target.value)}
                            placeholder="e.g. Shillong, Srinagar, Leh, Bali, Kyoto (leave empty to auto-detect from package title)"
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none"
                          />
                          <p className="text-[10px] text-stone-400 mt-1">Controls the 12-month climate guide displayed on the customer site package page.</p>
                        </div>
                        <YearBadgeSelect value={editPkgYear} onChange={setEditPkgYear} />
                      </div>

                      {specialityCategories.length > 0 && (
                        <div className="pt-2">
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-2">Speciality Experience Tags</label>
                          <div className="flex flex-wrap gap-2">
                            {specialityCategories.map(cat => {
                              const isChecked = editPkgCategoryIds.includes(cat.id)
                              return (
                                <label
                                  key={cat.id}
                                  className={`relative inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-all ${
                                    isChecked
                                      ? 'bg-amber-600 text-white border-amber-650 shadow-xs'
                                      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setEditPkgCategoryIds([...editPkgCategoryIds, cat.id])
                                      } else {
                                        setEditPkgCategoryIds(editPkgCategoryIds.filter(id => id !== cat.id))
                                      }
                                    }}
                                    className="sr-only"
                                  />
                                  <span>{cat.name}</span>
                                </label>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Step 2: Overview & Highlights */}
                  {editFormTab === 'overview' && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-2">Package Inclusions Selection</label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-stone-50 p-3 rounded-xl border border-stone-200">
                          <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editPkgInclusions.hotel}
                              onChange={(e) => setEditPkgInclusions(prev => ({ ...prev, hotel: e.target.checked }))}
                              className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                            />
                            <span>Hotel</span>
                          </label>
                          <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editPkgInclusions.sightseeing}
                              onChange={(e) => setEditPkgInclusions(prev => ({ ...prev, sightseeing: e.target.checked }))}
                              className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                            />
                            <span>Sightseeing</span>
                          </label>
                          <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editPkgInclusions.guide}
                              onChange={(e) => setEditPkgInclusions(prev => ({ ...prev, guide: e.target.checked }))}
                              className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                            />
                            <span>Guide</span>
                          </label>
                          <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editPkgInclusions.airportTransfer}
                              onChange={(e) => setEditPkgInclusions(prev => ({ ...prev, airportTransfer: e.target.checked }))}
                              className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                            />
                            <span>Airport Transfer</span>
                          </label>
                          <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editPkgInclusions.flight}
                              onChange={(e) => setEditPkgInclusions(prev => ({ ...prev, flight: e.target.checked }))}
                              className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                            />
                            <span>Flight</span>
                          </label>
                          <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editPkgInclusions.cruise}
                              onChange={(e) => setEditPkgInclusions(prev => ({ ...prev, cruise: e.target.checked }))}
                              className="rounded border-stone-300 text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                            />
                            <span>Cruise</span>
                          </label>
                        </div>
                      </div>

                      {/* Description */}
                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">Overview / Description <span className="text-rose-500">*</span></label>
                          {editPkgDescription && (
                            <button
                              type="button"
                              onClick={() => setEditPkgDescription(formatTravelMarkdown(editPkgDescription))}
                              className="px-2 py-0.5 text-[9px] font-bold rounded bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-all cursor-pointer"
                              title="Auto-format inline bullets (•) and labels"
                            >
                              Clean Formatting
                            </button>
                          )}
                        </div>
                        <textarea
                          rows="4"
                          value={editPkgDescription}
                          onChange={(e) => setEditPkgDescription(e.target.value)}
                          placeholder="Describe the travel package experience..."
                          className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none resize-y"
                        />
                        {editPkgDescription && (
                          <details className="mt-1.5 group">
                            <summary className="text-[9px] font-bold text-stone-400 uppercase tracking-wider cursor-pointer hover:text-amber-600 select-none">Preview</summary>
                            <div className="mt-1.5 p-3 bg-stone-50 border border-stone-200 rounded-lg text-xs text-stone-700 leading-relaxed">
                              <SmartMarkdown content={editPkgDescription} />
                            </div>
                          </details>
                        )}
                      </div>

                      {/* Highlights (Edit & Preview Parity) */}
                      <EditableBulletList
                        label="Trip Highlights (pasting multiple bullets splits automatically)"
                        items={editPkgHighlights}
                        onChange={setEditPkgHighlights}
                        inputValue={editPkgHighlightInput}
                        onInputChange={setEditPkgHighlightInput}
                        placeholder="e.g. Visit ancient temples • Cable car ride"
                        tone="amber"
                        bulkLabel="Highlights"
                      />

                      {/* Google SERP Preview */}
                      <GoogleSerpPreview
                        siteName={settings?.agencyName || 'Kraft Your Trip'}
                        title={editPkgName || 'Luxury Package'}
                        description={editPkgDescription}
                      />
                    </div>
                  )}

                  {/* Step 3: Itinerary Schedule */}
                  {editFormTab === 'itinerary' && (
                    <div className="space-y-3 p-3.5 bg-stone-50 border border-stone-200/80 rounded-xl">
                      <div className="flex justify-between items-center">
                        <div>
                          <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider">
                            Day-by-Day Itinerary Schedule
                          </h4>
                          <p className="text-[10px] text-stone-500">
                            Manage day-by-day travel events for this package.
                          </p>
                        </div>
                        <span className="text-[10px] text-amber-700 font-bold bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                          {editPkgFormItinerary.length} Days Configured
                        </span>
                      </div>

                      {/* Existing Days Timeline List */}
                      {editPkgFormItinerary.length > 0 && (
                        <div className="space-y-3 min-w-0">
                          {editPkgFormItinerary.map((item, idx) => (
                            editingEditPkgFormDayIdx === idx ? (
                              <div key={item.day} className="p-3 bg-amber-50/60 border-2 border-amber-400 rounded-xl space-y-2.5 animate-in fade-in duration-200 shadow-xs">
                                <div className="flex items-center justify-between">
                                  <span className="px-2 py-0.5 bg-amber-600 text-white font-bold text-[9px] uppercase tracking-wider rounded">
                                    Editing Day {editPkgFormDayNum}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingEditPkgFormDayIdx(null)
                                      setEditPkgFormDayNum((editPkgFormItinerary.length + 1).toString())
                                      setEditPkgFormDayTitle('')
                                      setEditPkgFormDayDesc('')
                                    }}
                                    className="text-stone-400 hover:text-stone-700 text-xs cursor-pointer font-bold"
                                  >
                                    ✕ Cancel
                                  </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-3">
                                  <div className="min-w-0">
                                    <label className="block text-[9px] font-bold text-stone-500 uppercase tracking-wider mb-1">Day No.</label>
                                    <input
                                      type="number"
                                      value={editPkgFormDayNum}
                                      onChange={(e) => setEditPkgFormDayNum(e.target.value)}
                                      className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <label className="block text-[9px] font-bold text-stone-500 uppercase tracking-wider mb-1">Day Title</label>
                                    <input
                                      type="text"
                                      autoFocus
                                      value={editPkgFormDayTitle}
                                      onChange={(e) => setEditPkgFormDayTitle(e.target.value)}
                                      className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs font-semibold text-stone-800 outline-none"
                                      placeholder="e.g. Arrival in Denpasar & Ubud Jungle Resort"
                                    />
                                  </div>
                                </div>

                                <div>
                                  <div className="flex justify-between items-center mb-1">
                                    <label className="block text-[9px] font-bold text-stone-500 uppercase tracking-wider">Day Description</label>
                                    {editPkgFormDayDesc && (
                                      <button
                                        type="button"
                                        onClick={() => setEditPkgFormDayDesc(formatTravelMarkdown(editPkgFormDayDesc))}
                                        className="px-2 py-0.5 text-[9px] font-bold rounded bg-white text-amber-700 border border-amber-300 hover:bg-amber-100 transition-all cursor-pointer shadow-2xs"
                                      >
                                        Clean Formatting
                                      </button>
                                    )}
                                  </div>
                                  <textarea
                                    rows="3"
                                    value={editPkgFormDayDesc}
                                    onChange={(e) => setEditPkgFormDayDesc(e.target.value)}
                                    className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none resize-y"
                                    placeholder="Details on schedule, meals, transport... (Use • for bullets)"
                                  />
                                </div>

                                <div className="flex items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={handleAddEditPkgFormItineraryDay}
                                    className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1"
                                  >
                                    <span>✓</span> Save Day {editPkgFormDayNum}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingEditPkgFormDayIdx(null)
                                      setEditPkgFormDayNum((editPkgFormItinerary.length + 1).toString())
                                      setEditPkgFormDayTitle('')
                                      setEditPkgFormDayDesc('')
                                    }}
                                    className="px-3 py-1.5 bg-stone-200 hover:bg-stone-300 text-stone-700 rounded-lg text-xs font-bold cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div key={item.day} className="p-2.5 bg-white border border-stone-200 rounded-lg relative group space-y-1">
                                <div className="flex justify-between items-center pr-16">
                                  <div className="flex items-center gap-2">
                                    <span className="px-2 py-0.5 bg-amber-600 text-white font-bold text-[9px] uppercase tracking-wider rounded">
                                      Day {item.day}
                                    </span>
                                    <h5 className="text-xs font-bold text-stone-800">{item.title}</h5>
                                  </div>
                                </div>
                                <SmartMarkdown content={item.desc} className="text-[11px] text-stone-600 leading-relaxed pl-1" />
                                
                                <div className="absolute right-2 top-2 flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingEditPkgFormDayIdx(idx)
                                      setEditPkgFormDayNum(item.day.toString())
                                      setEditPkgFormDayTitle(item.title)
                                      setEditPkgFormDayDesc(item.desc)
                                    }}
                                    className="p-1 rounded hover:bg-amber-50 text-stone-400 hover:text-amber-600 cursor-pointer"
                                    title="Edit Day"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125" />
                                    </svg>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveEditPkgFormItineraryDay(item.day)}
                                    className="p-1 rounded hover:bg-rose-50 text-stone-400 hover:text-rose-600 cursor-pointer"
                                    title="Remove Day"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                    </svg>
                                  </button>
                                </div>
                              </div>
                            )
                          ))}
                        </div>
                      )}

                      {/* Form to Add New Day inside Modal (shown when not editing inline) */}
                      {editingEditPkgFormDayIdx === null && (
                        <div className="pt-2 border-t border-stone-200/60 space-y-2">
                          <h5 className="text-[11px] font-bold text-stone-700">+ Add Next Itinerary Day (Day {editPkgFormDayNum})</h5>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div className="sm:col-span-1">
                              <label className="block text-[9px] font-bold text-stone-400 uppercase tracking-wider mb-1">Day No.</label>
                              <input
                                type="number"
                                placeholder="1"
                                value={editPkgFormDayNum}
                                onChange={(e) => setEditPkgFormDayNum(e.target.value)}
                                className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                              />
                            </div>
                            <div className="col-span-2">
                              <label className="block text-[9px] font-bold text-stone-400 uppercase tracking-wider mb-1">Day Title</label>
                              <input
                                type="text"
                                placeholder="e.g. Arrival & Hotel Check-in"
                                value={editPkgFormDayTitle}
                                onChange={(e) => setEditPkgFormDayTitle(e.target.value)}
                                className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
                              />
                            </div>
                          </div>

                          <div>
                            <div className="flex justify-between items-center mb-1">
                              <label className="block text-[9px] font-bold text-stone-400 uppercase tracking-wider">Day Description (Markdown Supported)</label>
                              {editPkgFormDayDesc && (
                                <button
                                  type="button"
                                  onClick={() => setEditPkgFormDayDesc(formatTravelMarkdown(editPkgFormDayDesc))}
                                  className="px-2 py-0.5 text-[9px] font-bold rounded bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-all cursor-pointer"
                                  title="Auto-format inline bullets (•) and labels"
                                >
                                  Clean Formatting
                                </button>
                              )}
                            </div>
                            <textarea
                              rows="3"
                              placeholder="Details on schedule, meals, transport... (Use • for bullets)"
                              value={editPkgFormDayDesc}
                              onChange={(e) => setEditPkgFormDayDesc(e.target.value)}
                              className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none resize-y"
                            />
                            {editPkgFormDayDesc && (
                              <div className="mt-1 p-2 bg-white border border-stone-200 rounded text-[11px] text-stone-600 leading-relaxed">
                                <SmartMarkdown content={editPkgFormDayDesc} />
                              </div>
                            )}
                          </div>

                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={handleAddEditPkgFormItineraryDay}
                              className="flex-1 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold shadow-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1"
                            >
                              <span>+</span>
                              Add Day {editPkgFormDayNum} Event
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Step 4: Inclusions & Terms */}
                  {editFormTab === 'terms' && (
                    <div className="space-y-4">
                      <EditableBulletList
                        label="Inclusions (detailed list, pasting bullets splits automatically)"
                        items={editPkgInclusionsList}
                        onChange={setEditPkgInclusionsList}
                        inputValue={editPkgInclusionInput}
                        onInputChange={setEditPkgInclusionInput}
                        placeholder="e.g. 5-star hotel accommodation • Breakfast included"
                        tone="emerald"
                        bulkLabel="Inclusions"
                      />

                      <EditableBulletList
                        label="Exclusions (pasting bullets splits automatically)"
                        items={editPkgExclusions}
                        onChange={setEditPkgExclusions}
                        inputValue={editPkgExclusionInput}
                        onInputChange={setEditPkgExclusionInput}
                        placeholder="e.g. International flights • Personal expenses"
                        tone="rose"
                        bulkLabel="Exclusions"
                      />

                      {/* Special Notes / Important Information */}
                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center">
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">Special Notes / Important Information</label>
                          <div className="flex items-center gap-1 text-[10px] font-bold">
                            <button
                              type="button"
                              onClick={() => setEditPkgSpecialNotesTab('write')}
                              className={`px-2 py-0.5 rounded transition-all cursor-pointer ${editPkgSpecialNotesTab === 'write' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                            >
                              Write
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditPkgSpecialNotesTab('preview')}
                              className={`px-2 py-0.5 rounded transition-all cursor-pointer ${editPkgSpecialNotesTab === 'preview' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                            >
                              Preview
                            </button>
                          </div>
                        </div>
                        {editPkgSpecialNotesTab === 'write' ? (
                          <textarea
                            rows="3"
                            value={editPkgSpecialNotes}
                            onChange={(e) => setEditPkgSpecialNotes(e.target.value)}
                            placeholder="e.g. Yellow fever vaccination is mandatory for travelers visiting Africa."
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none resize-y overscroll-contain"
                          />
                        ) : (
                          <div className="p-3 bg-amber-50/50 border border-amber-200/60 rounded-lg text-xs text-stone-700 leading-relaxed min-h-[70px]">
                            {editPkgSpecialNotes.trim() ? (
                              <SmartMarkdown content={editPkgSpecialNotes} />
                            ) : (
                              <span className="text-stone-400 italic">No special notes entered yet.</span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Terms & Conditions (Markdown Support) */}
                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center">
                          <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">Terms & Conditions (Markdown Supported)</label>
                          <div className="flex items-center gap-1 text-[10px] font-bold">
                            {editPkgTerms && (
                              <button
                                type="button"
                                onClick={() => setEditPkgTerms(formatTravelMarkdown(editPkgTerms))}
                                className="mr-1 px-2 py-0.5 text-[9px] font-bold rounded bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-all cursor-pointer"
                                title="Auto-format inline bullets (•) and headers"
                              >
                                Clean Formatting
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditPkgTermsTab('write')}
                              className={`px-2 py-0.5 rounded transition-all cursor-pointer ${editPkgTermsTab === 'write' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                            >
                              Write
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditPkgTermsTab('preview')}
                              className={`px-2 py-0.5 rounded transition-all cursor-pointer ${editPkgTermsTab === 'preview' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                            >
                              Preview
                            </button>
                          </div>
                        </div>
                        {editPkgTermsTab === 'write' ? (
                          <textarea
                            rows="4"
                            value={editPkgTerms}
                            onChange={(e) => setEditPkgTerms(e.target.value)}
                            placeholder="Enter terms & conditions in markdown format..."
                            className="w-full bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-800 outline-none font-mono resize-y overscroll-contain"
                          />
                        ) : (
                          <div className="p-3 bg-amber-50/50 border border-amber-200/60 rounded-lg text-xs text-stone-700 leading-relaxed min-h-[90px]">
                            {editPkgTerms.trim() ? (
                              <SmartMarkdown content={editPkgTerms} />
                            ) : (
                              <span className="text-stone-400 italic">No terms entered yet.</span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Step Navigation Buttons Footer */}
                <div className="pt-3 border-t border-stone-100 flex justify-between items-center shrink-0">
                  <div>
                    {editFormTab !== 'basic' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (editFormTab === 'overview') setEditFormTab('basic')
                          else if (editFormTab === 'itinerary') setEditFormTab('overview')
                          else if (editFormTab === 'terms') setEditFormTab('itinerary')
                        }}
                        className="px-3.5 py-1.5 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 cursor-pointer"
                      >
                        Previous Step
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setShowEditPackageForm(false); setEditFormTab('basic'); }}
                      className="px-4 py-1.5 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    {editFormTab !== 'terms' ? (
                      <button
                        key="edit-next-step-btn"
                        type="button"
                        onClick={(e) => {
                          e.preventDefault()
                          if (editFormTab === 'basic') setEditFormTab('overview')
                          else if (editFormTab === 'overview') setEditFormTab('itinerary')
                          else if (editFormTab === 'itinerary') setEditFormTab('terms')
                        }}
                        className="px-4 py-1.5 bg-stone-800 hover:bg-stone-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                      >
                        Next Step
                      </button>
                    ) : (
                      <button
                        key="edit-submit-pkg-btn"
                        type="submit"
                        className="px-5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold shadow-sm cursor-pointer"
                      >
                        Save Changes
                      </button>
                    )}
                  </div>
                </div>
              </fieldset>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Confirmation Modal */}
      {packageToDelete && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-in fade-in duration-200" role="dialog" aria-modal="true">
          <div className="bg-white border border-stone-200 rounded-2xl shadow-xl w-full max-w-sm p-6 animate-in zoom-in duration-200">
            <h3 className="text-base font-bold text-stone-900 mb-2">Delete Vacation Package?</h3>
            <p className="text-xs text-stone-500 mb-6 leading-relaxed">
              Are you sure you want to delete this vacation package? This action is permanent and cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPackageToDelete(null)}
                className="px-4 py-2 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 active:scale-95 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={confirmDeletePackage}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold shadow active:scale-95 transition-all cursor-pointer"
              >
                Delete Package
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {/* Package Brochure Print Modal */}
      <PackageBrochureModal
        pkg={brochurePkg}
        isOpen={!!brochurePkg}
        onClose={() => setBrochurePkg(null)}
        settings={settings}
      />
    </div>
  )
}
