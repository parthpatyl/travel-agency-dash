import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import CitySelector, {
  matchesLocation,
  getMergedCountriesForRegion,
  getCategorizedCities,
} from '../components/CitySelector'

const SAMPLE_NAV = [
  {
    id: 'india',
    continents: [
      {
        id: 'north',
        name: 'North India',
        countries: [
          {
            name: 'Punjab & Delhi',
            visible: true,
            cities: [
              { label: 'New Delhi', visible: true },
              { label: 'Amritsar', visible: true },
            ],
          },
          {
            name: 'Rajasthan',
            visible: true,
            cities: [{ label: 'Jaipur', visible: true }],
          },
        ],
      },
    ],
  },
  {
    id: 'international',
    continents: [
      {
        id: 'asia',
        name: 'Asia',
        countries: [
          {
            name: 'Vietnam & Cambodia',
            visible: true,
            cities: [
              { label: 'Hanoi', visible: true },
              { label: 'Siem Reap', visible: true },
            ],
          },
          {
            name: 'Thailand',
            visible: true,
            cities: [{ label: 'Bangkok', visible: true }],
          },
        ],
      },
      {
        id: 'europe',
        name: 'Europe',
        countries: [
          {
            name: 'France',
            visible: true,
            cities: [{ label: 'Paris', visible: true }],
          },
          {
            name: 'Finland',
            visible: true,
            cities: [{ label: 'Helsinki', visible: true }],
          },
        ],
      },
    ],
  },
]

describe('CitySelector smart categorization', () => {
  it('matches compound and alias location names', () => {
    expect(matchesLocation('Vietnam & Cambodia', 'Vietnam')).toBe(true)
    expect(matchesLocation('Punjab & Delhi', 'Delhi')).toBe(true)
    expect(matchesLocation('United Arab Emirates', 'United Arab Emirates (Dubai)')).toBe(true)
    expect(matchesLocation('France', 'Thailand')).toBe(false)
  })

  it('merges new navigation countries without duplicating aliased ones', () => {
    const mergedEurope = getMergedCountriesForRegion(SAMPLE_NAV, 'Europe', ['France', 'Italy'])
    expect(mergedEurope).toEqual(['France', 'Italy', 'Finland'])

    const mergedAsia = getMergedCountriesForRegion(SAMPLE_NAV, 'Asia', ['Vietnam', 'Thailand'])
    expect(mergedAsia).toEqual(['Vietnam', 'Thailand'])
  })

  it('categorizes cities into primary, same-region, and other-continent buckets', () => {
    const cat = getCategorizedCities(SAMPLE_NAV, 'Asia', '', 'Vietnam')
    expect(cat.primaryCities).toEqual(['Hanoi', 'Siem Reap'])
    expect(cat.regionCities).toEqual([{ label: 'Bangkok', context: 'Thailand' }])
    expect(cat.otherCities.map((c) => c.label)).toEqual(
      expect.arrayContaining(['New Delhi', 'Paris', 'Helsinki'])
    )
  })

  it('hides other continents until searching and supports toggling + custom add', () => {
    const onChange = vi.fn()
    const cat = getCategorizedCities(SAMPLE_NAV, 'Asia', '', 'Vietnam')

    render(
      <CitySelector
        selectedCities={[]}
        onChange={onChange}
        region="Asia"
        locationLabel="Vietnam"
        {...cat}
      />
    )

    const input = screen.getByPlaceholderText('Search or select a city...')
    expect(screen.getByText('Selected cities will appear here')).toBeInTheDocument()
    fireEvent.focus(input)

    expect(screen.getByText('Hanoi')).toBeInTheDocument()
    expect(screen.getByText('Bangkok')).toBeInTheDocument()
    expect(screen.queryByText('Paris')).not.toBeInTheDocument()

    // Searching reveals matching city from another continent
    fireEvent.change(input, { target: { value: 'Par' } })
    expect(screen.getByText('Paris')).toBeInTheDocument()

    // Custom city option appears when unmatched
    fireEvent.change(input, { target: { value: 'Da Nang' } })
    fireEvent.click(screen.getByText(/Add “Da Nang”/i))
    expect(onChange).toHaveBeenCalledWith(['Da Nang'])
  })

  it('renders selected tokens in dashed panel and removes on token click', () => {
    const onChange = vi.fn()
    render(
      <CitySelector
        selectedCities={['Hanoi', 'Bangkok']}
        onChange={onChange}
        region="Asia"
        locationLabel="Vietnam"
        primaryCities={['Hanoi']}
        regionCities={[{ label: 'Bangkok', context: 'Thailand' }]}
        otherCities={[]}
      />
    )

    const tokenBtn = screen.getByRole('button', { name: 'Remove Hanoi' })
    fireEvent.click(tokenBtn)
    expect(onChange).toHaveBeenCalledWith(['Bangkok'])
  })
})
