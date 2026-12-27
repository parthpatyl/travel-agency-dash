import { useState, useRef, useEffect } from 'react'

/**
 * Extracts visible city names from the navigation_menu structure matching the selected region/state/country.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function getSuggestedCitiesFromNav(navMenu, region, state, country) {
  if (!Array.isArray(navMenu) || navMenu.length === 0) return []

  const normalize = (s) => (typeof s === 'string' ? s.trim().toLowerCase() : '')
  const target = region === 'India' ? normalize(state) : normalize(country)
  if (!target) return []

  const menuId = region === 'India' ? 'india' : 'destinations'
  const rootItem = navMenu.find((m) => m.id === menuId)
  if (!rootItem || !Array.isArray(rootItem.continents)) return []

  const matchesTarget = (name) => {
    const n = normalize(name)
    if (!n) return false
    return n === target || n.includes(target) || target.includes(n)
  }

  const cities = []
  const seen = new Set()

  for (const continent of rootItem.continents) {
    if (!Array.isArray(continent.countries)) continue
    for (const c of continent.countries) {
      if (!matchesTarget(c.name)) continue
      if (!Array.isArray(c.cities)) continue
      for (const city of c.cities) {
        if (typeof city === 'object' && city !== null) {
          if (city.visible === false) continue
          const label = (city.label || '').trim()
          if (label && !seen.has(label.toLowerCase())) {
            seen.add(label.toLowerCase())
            cities.push(label)
          }
        } else if (typeof city === 'string') {
          const label = city.trim()
          if (label && !seen.has(label.toLowerCase())) {
            seen.add(label.toLowerCase())
            cities.push(label)
          }
        }
      }
    }
  }

  return cities
}

/**
 * Extracts all visible cities with their parent state/country context from navigation_menu.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function getAllNavCitiesWithContext(navMenu) {
  if (!Array.isArray(navMenu) || navMenu.length === 0) return []

  const result = []
  const seen = new Set()

  for (const rootItem of navMenu) {
    if (!Array.isArray(rootItem?.continents)) continue
    for (const continent of rootItem.continents) {
      if (!Array.isArray(continent?.countries)) continue
      for (const country of continent.countries) {
        if (!Array.isArray(country?.cities)) continue
        const context = (country.name || '').trim()
        for (const city of country.cities) {
          const isObj = typeof city === 'object' && city !== null
          if (isObj && city.visible === false) continue
          const label = (isObj ? city.label : typeof city === 'string' ? city : '').trim()
          if (!label) continue
          const key = label.toLowerCase()
          if (seen.has(key)) continue
          seen.add(key)
          result.push({ label, context })
        }
      }
    }
  }

  return result
}

export default function CitySelector({
  selectedCities = [],
  onChange,
  suggestedCities = [],
  allNavCities = []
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
  const suggestedSet = new Set(suggestedCities.map((c) => c.toLowerCase()))

  const filteredSuggested = suggestedCities.filter((c) =>
    !q || c.toLowerCase().includes(q)
  )

  const filteredOther = allNavCities.filter(
    (item) =>
      !suggestedSet.has(item.label.toLowerCase()) &&
      (!q || item.label.toLowerCase().includes(q) || item.context.toLowerCase().includes(q))
  )

  const hasExactMatch =
    q.length > 0 &&
    (suggestedCities.some((c) => c.toLowerCase() === q) ||
      allNavCities.some((item) => item.label.toLowerCase() === q) ||
      selectedCities.some((c) => c.toLowerCase() === q))

  return (
    <div ref={containerRef} className="md:col-span-2 relative">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
          Cities Covered
        </label>
        {selectedCities.length > 0 && (
          <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full">
            {selectedCities.length} selected
          </span>
        )}
      </div>

      {/* Unified Combobox Input + Capsules */}
      <div
        onClick={() => {
          setIsOpen(true)
          inputRef.current?.focus()
        }}
        className={`w-full min-h-[42px] bg-stone-50 border rounded-xl px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 cursor-text transition-colors ${
          isOpen ? 'border-amber-500 bg-white ring-2 ring-amber-500/15' : 'border-stone-200 hover:border-stone-300'
        }`}
      >
        {selectedCities.map((city) => (
          <span
            key={city}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-50 border border-amber-300/80 text-stone-800 rounded-full text-xs font-medium"
          >
            <span>{city}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                removeCity(city)
              }}
              aria-label={`Remove ${city}`}
              className="text-stone-400 hover:text-rose-600 font-bold leading-none cursor-pointer ml-0.5"
            >
              ×
            </button>
          </span>
        ))}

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
                  filteredSuggested.find((c) => c.toLowerCase() === q) ||
                  filteredOther.find((item) => item.label.toLowerCase() === q)?.label
                if (exact) {
                  toggleCity(exact)
                } else {
                  addCity(query)
                }
              }
            } else if (e.key === 'Backspace' && !query && selectedCities.length > 0) {
              removeCity(selectedCities[selectedCities.length - 1])
            } else if (e.key === 'Escape' && isOpen) {
              e.stopPropagation()
              setIsOpen(false)
            }
          }}
          placeholder={selectedCities.length === 0 ? 'Search or add cities...' : 'Add more...'}
          className="flex-1 min-w-[130px] bg-transparent text-xs text-stone-800 placeholder:text-stone-400 outline-none py-1"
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
          className="text-stone-400 hover:text-stone-700 p-1 rounded-md transition-colors cursor-pointer shrink-0"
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
          className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-stone-200 rounded-xl shadow-lg max-h-60 overflow-y-auto p-1.5 space-y-1"
        >
          {filteredSuggested.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] font-bold text-amber-700 uppercase tracking-wider">
                Suggested for Destination
              </div>
              {filteredSuggested.map((city) => {
                const active = isSelected(city)
                return (
                  <button
                    key={`sug-${city}`}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => toggleCity(city)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-50 text-amber-900 font-semibold'
                        : 'text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center text-[10px] border ${
                          active
                            ? 'bg-amber-600 border-amber-600 text-white'
                            : 'border-stone-300 bg-white text-transparent'
                        }`}
                      >
                        ✓
                      </span>
                      <span>{city}</span>
                    </span>
                    {active && (
                      <span className="text-[10px] font-semibold text-amber-700">Selected</span>
                    )}
                  </button>
                )
              })}
            </div>
          )}

          {filteredOther.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] font-bold text-stone-400 uppercase tracking-wider">
                {filteredSuggested.length > 0 ? 'All Other Destinations' : 'All Destinations'}
              </div>
              {filteredOther.map(({ label, context }) => {
                const active = isSelected(label)
                return (
                  <button
                    key={`all-${label}`}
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
                    {context && (
                      <span className="text-[10px] text-stone-400 shrink-0">{context}</span>
                    )}
                  </button>
                )
              })}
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

          {filteredSuggested.length === 0 && filteredOther.length === 0 && !query.trim() && (
            <div className="px-3 py-2.5 text-xs text-stone-400 text-center">
              Type a city name to search or add a custom city.
            </div>
          )}
        </div>
      )}
    </div>
  )
}
