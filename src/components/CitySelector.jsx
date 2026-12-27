import { useState } from 'react'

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

export default function CitySelector({ selectedCities = [], onChange, suggestedCities = [] }) {
  const [cityInput, setCityInput] = useState('')

  const addCity = (rawCity) => {
    const trimmed = (rawCity || '').trim()
    if (!trimmed) return
    const exists = selectedCities.some((c) => c.toLowerCase() === trimmed.toLowerCase())
    if (exists) {
      setCityInput('')
      return
    }
    onChange([...selectedCities, trimmed])
    setCityInput('')
  }

  const removeCity = (cityToRemove) => {
    onChange(selectedCities.filter((c) => c !== cityToRemove))
  }

  const availableSuggestions = suggestedCities.filter(
    (s) => !selectedCities.some((c) => c.toLowerCase() === s.toLowerCase())
  )

  return (
    <div className="md:col-span-2 bg-stone-50/70 border border-stone-200 rounded-xl p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
          Cities Covered
        </label>
        {selectedCities.length > 0 && (
          <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full">
            {selectedCities.length} selected
          </span>
        )}
      </div>

      {selectedCities.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedCities.map((city) => (
            <span
              key={city}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-amber-300/80 text-stone-800 rounded-full text-xs font-medium shadow-2xs"
            >
              <span>{city}</span>
              <button
                type="button"
                onClick={() => removeCity(city)}
                aria-label={`Remove ${city}`}
                className="text-stone-400 hover:text-rose-600 font-bold leading-none cursor-pointer"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={cityInput}
          onChange={(e) => setCityInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addCity(cityInput)
            }
          }}
          placeholder="Type a city name and press Enter..."
          className="flex-1 bg-white border border-stone-200 focus:border-amber-500 rounded-lg px-2.5 py-2 text-xs text-stone-800 outline-none"
        />
        <button
          type="button"
          onClick={() => addCity(cityInput)}
          disabled={!cityInput.trim()}
          className="px-3 py-2 bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          Add
        </button>
      </div>

      {availableSuggestions.length > 0 ? (
        <div className="pt-1">
          <span className="block text-[10px] font-semibold text-stone-400 mb-1.5">
            Suggested from Navigation (click to add):
          </span>
          <div className="flex flex-wrap gap-1.5">
            {availableSuggestions.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => addCity(city)}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-white hover:bg-amber-50 border border-stone-200 hover:border-amber-300 text-stone-600 hover:text-amber-800 rounded-full text-[11px] font-medium transition-colors cursor-pointer"
              >
                <span className="text-amber-600 font-bold">+</span>
                <span>{city}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-[10px] text-stone-400">
          Select a State/Country to see navigation city suggestions, or type any city above.
        </p>
      )}
    </div>
  )
}
