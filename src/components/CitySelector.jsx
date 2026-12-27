import { useState, useRef, useEffect } from 'react'

const REGION_TO_NAV_CONTINENT = {
  africa: ['africa'],
  asia: ['asia'],
  australia: ['australia', 'australia & new zealand'],
  europe: ['europe'],
  'north america': ['america'],
  'south america': ['america'],
  'middle east': ['middle_east', 'middle east'],
  antarctica: ['antarctica'],
}

const LOCATION_ALIASES = {
  'united states': ['usa', 'us', 'america'],
  usa: ['united states', 'us'],
  'united arab emirates (dubai)': ['united arab emirates', 'uae', 'dubai'],
  'united arab emirates': ['uae', 'dubai', 'united arab emirates (dubai)'],
  'united kingdom': ['uk', 'united kingdom & ireland', 'scotland'],
  'andaman & nicobar islands': ['andaman & nicobar', 'andaman'],
  puducherry: ['puducherry & daman', 'pondicherry'],
  delhi: ['punjab & delhi', 'new delhi'],
  punjab: ['punjab & delhi'],
  telangana: ['andhra & telangana'],
  'andhra pradesh': ['andhra & telangana'],
  'arunachal pradesh': ['arunachal & nagaland'],
  nagaland: ['arunachal & nagaland'],
  'daman & diu': ['puducherry & daman'],
}

function norm(s) {
  return typeof s === 'string' ? s.trim().toLowerCase() : ''
}

function splitTokens(s) {
  return norm(s)
    .replace(/[()]/g, ' ')
    .split(/[&,/]+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

// eslint-disable-next-line react-refresh/only-export-components
export function matchesLocation(navName, selectedName) {
  const a = norm(navName)
  const b = norm(selectedName)
  if (!a || !b) return false
  if (a === b || a.includes(b) || b.includes(a)) return true

  const aliasesA = LOCATION_ALIASES[a] || []
  const aliasesB = LOCATION_ALIASES[b] || []
  if (aliasesA.includes(b) || aliasesB.includes(a)) return true

  const tokensA = splitTokens(a)
  const tokensB = splitTokens(b)
  return tokensA.some((ta) =>
    tokensB.some((tb) => ta === tb || (ta.length >= 4 && tb.includes(ta)) || (tb.length >= 4 && ta.includes(tb)))
  )
}

function getNavContinentsForRegion(navMenu, region) {
  if (!Array.isArray(navMenu) || navMenu.length === 0 || !region) return []
  const regKey = norm(region)

  if (regKey === 'india') {
    const indiaRoot = navMenu.find((m) => m.id === 'india')
    return Array.isArray(indiaRoot?.continents) ? indiaRoot.continents : []
  }

  const intlRoot = navMenu.find((m) => m.id === 'international' || m.id === 'destinations')
  if (!Array.isArray(intlRoot?.continents)) return []

  const targets = REGION_TO_NAV_CONTINENT[regKey] || [regKey]
  return intlRoot.continents.filter((cont) => {
    const cid = norm(cont.id)
    const cname = norm(cont.name)
    return targets.some((t) => cid === t || cname === t || cname.includes(t) || t.includes(cname))
  })
}

function extractVisibleCities(countryObj) {
  if (!Array.isArray(countryObj?.cities)) return []
  const out = []
  for (const city of countryObj.cities) {
    if (typeof city === 'object' && city !== null) {
      if (city.visible === false) continue
      const label = (city.label || '').trim()
      if (label) out.push(label)
    } else if (typeof city === 'string') {
      const label = city.trim()
      if (label) out.push(label)
    }
  }
  return out
}

/**
 * Merges static country/state options with visible countries/states from navigation_menu for the given region.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function getMergedCountriesForRegion(navMenu, region, baseList = []) {
  const result = [...baseList]
  const seen = new Set(baseList.map((item) => norm(item)))
  const continents = getNavContinentsForRegion(navMenu, region)

  for (const cont of continents) {
    if (!Array.isArray(cont?.countries)) continue
    for (const c of cont.countries) {
      if (c.visible === false) continue
      const name = (c.name || '').trim()
      if (!name) continue
      const key = norm(name)
      const alreadyCovered =
        seen.has(key) ||
        baseList.some((existing) => matchesLocation(name, existing))
      if (!alreadyCovered) {
        seen.add(key)
        result.push(name)
      }
    }
  }
  return result
}

/**
 * Categorizes visible navigation cities into:
 * - primaryCities: cities in the selected Country/State
 * - regionCities: cities in other countries/states of the same Region/Continent
 * - otherCities: cities in all other regions/continents
 */
// eslint-disable-next-line react-refresh/only-export-components
export function getCategorizedCities(navMenu, region, state, country) {
  if (!Array.isArray(navMenu) || navMenu.length === 0) {
    return { primaryCities: [], regionCities: [], otherCities: [] }
  }

  const targetLocation = norm(region) === 'india' ? state : country
  const regionContinents = getNavContinentsForRegion(navMenu, region)
  const regionContinentSet = new Set(regionContinents)

  const primaryCities = []
  const regionCities = []
  const otherCities = []
  const seenPrimary = new Set()
  const seenRegion = new Set()
  const seenOther = new Set()

  // 1. Collect primary & same-region cities
  for (const cont of regionContinents) {
    if (!Array.isArray(cont?.countries)) continue
    for (const c of cont.countries) {
      if (c.visible === false) continue
      const cName = (c.name || '').trim()
      const cities = extractVisibleCities(c)
      const isPrimary = Boolean(targetLocation) && matchesLocation(cName, targetLocation)

      for (const label of cities) {
        const key = norm(label)
        if (isPrimary) {
          if (!seenPrimary.has(key)) {
            seenPrimary.add(key)
            primaryCities.push(label)
          }
        } else if (!seenPrimary.has(key) && !seenRegion.has(key)) {
          seenRegion.add(key)
          regionCities.push({ label, context: cName })
        }
      }
    }
  }

  // 2. Collect cities from other regions/continents (used when searching)
  for (const rootItem of navMenu) {
    if (!Array.isArray(rootItem?.continents)) continue
    for (const cont of rootItem.continents) {
      if (regionContinentSet.has(cont)) continue
      if (!Array.isArray(cont?.countries)) continue
      for (const c of cont.countries) {
        if (c.visible === false) continue
        const cName = (c.name || '').trim()
        for (const label of extractVisibleCities(c)) {
          const key = norm(label)
          if (!seenPrimary.has(key) && !seenRegion.has(key) && !seenOther.has(key)) {
            seenOther.add(key)
            otherCities.push({ label, context: cName })
          }
        }
      }
    }
  }

  return { primaryCities, regionCities, otherCities }
}

export default function CitySelector({
  selectedCities = [],
  onChange,
  region = '',
  locationLabel = '',
  primaryCities = [],
  regionCities = [],
  otherCities = [],
}) {
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  const isSelected = (label) =>
    selectedCities.some((c) => c.toLowerCase() === label.toLowerCase())

  const toggleCity = (rawCity) => {
    const trimmed = (rawCity || '').trim()
    if (!trimmed) return
    if (isSelected(trimmed)) {
      onChange(selectedCities.filter((c) => c.toLowerCase() !== trimmed.toLowerCase()))
    } else {
      onChange([...selectedCities, trimmed])
    }
    setQuery('')
    inputRef.current?.focus()
  }

  const addCity = (rawCity) => {
    const trimmed = (rawCity || '').trim()
    if (!trimmed) return
    if (!isSelected(trimmed)) {
      onChange([...selectedCities, trimmed])
    }
    setQuery('')
    inputRef.current?.focus()
  }

  const removeCity = (cityToRemove) => {
    onChange(selectedCities.filter((c) => c !== cityToRemove))
  }

  const q = query.trim().toLowerCase()

  const filteredPrimary = primaryCities.filter((c) => !q || c.toLowerCase().includes(q))
  const filteredRegion = regionCities.filter(
    (item) => !q || item.label.toLowerCase().includes(q) || item.context.toLowerCase().includes(q)
  )
  // Soft hierarchy: hide other continents unless the user is actively searching
  const filteredOther = q
    ? otherCities.filter(
        (item) => item.label.toLowerCase().includes(q) || item.context.toLowerCase().includes(q)
      )
    : []

  const hasExactMatch =
    q.length > 0 &&
    (primaryCities.some((c) => c.toLowerCase() === q) ||
      regionCities.some((item) => item.label.toLowerCase() === q) ||
      otherCities.some((item) => item.label.toLowerCase() === q) ||
      selectedCities.some((c) => c.toLowerCase() === q))

  const renderOptionRow = (label, context, keyPrefix) => {
    const active = isSelected(label)
    return (
      <button
        key={`${keyPrefix}-${label}`}
        type="button"
        role="option"
        aria-selected={active}
        onClick={() => toggleCity(label)}
        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors cursor-pointer ${
          active
            ? 'bg-amber-50 text-amber-900 font-semibold'
            : 'text-stone-700 hover:bg-stone-50'
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <span
            className={`w-4 h-4 rounded flex items-center justify-center text-[10px] border shrink-0 ${
              active
                ? 'bg-amber-600 border-amber-600 text-white'
                : 'border-stone-300 bg-white text-transparent'
            }`}
          >
            ✓
          </span>
          <span className="truncate">{label}</span>
        </span>
        {active ? (
          <span className="text-[10px] font-semibold text-amber-700 shrink-0">Selected</span>
        ) : context ? (
          <span className="text-[10px] text-stone-400 shrink-0">{context}</span>
        ) : null}
      </button>
    )
  }

  return (
    <div ref={containerRef} className="md:col-span-2">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
          Cities Covered
        </label>
        <span className="text-[10px] text-stone-400">
          {selectedCities.length > 0
            ? `${selectedCities.length} selected · click a token to remove`
            : 'Select from dropdown or type a custom city'}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
        {/* Left: Searchable Dropdown Trigger + Popover */}
        <div className="md:col-span-5 relative">
          <div
            onClick={() => {
              setIsOpen(true)
              inputRef.current?.focus()
            }}
            className={`w-full bg-white border-b-2 rounded-t-lg px-2.5 py-2 flex items-center gap-2 cursor-text transition-colors ${
              isOpen
                ? 'border-amber-600 bg-amber-50/20'
                : 'border-stone-300 hover:border-stone-400'
            }`}
          >
            <input
              ref={inputRef}
              type="text"
              value={query}
              onFocus={() => setIsOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value)
                if (!isOpen) setIsOpen(true)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (query.trim()) {
                    const exact =
                      filteredPrimary.find((c) => c.toLowerCase() === q) ||
                      filteredRegion.find((item) => item.label.toLowerCase() === q)?.label ||
                      filteredOther.find((item) => item.label.toLowerCase() === q)?.label
                    if (exact) {
                      toggleCity(exact)
                    } else {
                      addCity(query)
                    }
                  }
                } else if (e.key === 'Escape' && isOpen) {
                  e.stopPropagation()
                  setIsOpen(false)
                }
              }}
              placeholder="Search or select a city..."
              className="flex-1 min-w-0 bg-transparent text-xs text-stone-800 placeholder:text-stone-400 outline-none"
            />

            <button
              type="button"
              tabIndex={-1}
              aria-label={isOpen ? 'Close cities dropdown' : 'Open cities dropdown'}
              onClick={(e) => {
                e.stopPropagation()
                setIsOpen((prev) => !prev)
                if (!isOpen) inputRef.current?.focus()
              }}
              className="text-stone-500 hover:text-stone-800 p-0.5 rounded transition-colors cursor-pointer shrink-0"
            >
              <svg
                className={`w-3.5 h-3.5 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.5}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </div>

          {/* Searchable Dropdown List */}
          {isOpen && (
            <div
              role="listbox"
              aria-multiselectable="true"
              className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-stone-200 rounded-xl shadow-lg max-h-60 overflow-y-auto p-1.5 space-y-1"
            >
              {filteredPrimary.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-bold text-amber-700 uppercase tracking-wider">
                    {locationLabel ? `Cities in ${locationLabel}` : 'Suggested for Destination'}
                  </div>
                  {filteredPrimary.map((city) => renderOptionRow(city, '', 'pri'))}
                </div>
              )}

              {filteredRegion.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-bold text-stone-400 uppercase tracking-wider">
                    {filteredPrimary.length > 0
                      ? `Other in ${region || 'Region'}`
                      : `Cities in ${region || 'Region'}`}
                  </div>
                  {filteredRegion.map(({ label, context }) => renderOptionRow(label, context, 'reg'))}
                </div>
              )}

              {filteredOther.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-bold text-stone-400 uppercase tracking-wider">
                    Other Continents
                  </div>
                  {filteredOther.map(({ label, context }) => renderOptionRow(label, context, 'oth'))}
                </div>
              )}

              {query.trim() && !hasExactMatch && (
                <button
                  type="button"
                  onClick={() => addCity(query)}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-amber-800 bg-amber-50/70 hover:bg-amber-100/80 transition-colors cursor-pointer"
                >
                  <span className="text-amber-600 font-bold">+</span>
                  <span>Add &ldquo;{query.trim()}&rdquo;</span>
                </button>
              )}

              {filteredPrimary.length === 0 &&
                filteredRegion.length === 0 &&
                filteredOther.length === 0 &&
                !query.trim() && (
                  <div className="px-3 py-2.5 text-xs text-stone-400 text-center">
                    Type a city name to search or add a custom city.
                  </div>
                )}
            </div>
          )}
        </div>

        {/* Right: Dashed Floating Token Panel */}
        <div
          data-testid="selected-cities-panel"
          className="md:col-span-7 min-h-[76px] border-2 border-dashed border-stone-300 bg-stone-50/70 rounded-xl p-2.5 flex flex-wrap gap-2 items-start content-start"
        >
          {selectedCities.length > 0 ? (
            selectedCities.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => removeCity(city)}
                aria-label={`Remove ${city}`}
                title={`Click to remove ${city}`}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold tracking-wide shadow-2xs transition-colors cursor-pointer"
              >
                <span className="text-amber-100 font-bold leading-none">×</span>
                <span>{city}</span>
              </button>
            ))
          ) : (
            <span className="text-xs text-stone-400 italic self-center mx-auto py-3">
              Selected cities will appear here
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
