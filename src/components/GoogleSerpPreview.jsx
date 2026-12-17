import { useState } from 'react'
import logo from '../assets/logo.webp'

export default function GoogleSerpPreview({
  siteName = 'Kraft Your Trip',
  url = 'https://www.kraftyourtrip.com',
  breadcrumb = '',
  title = '',
  description = '',
  logoUrl = logo,
  thumbnailUrl = logo,
  onSave,
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [draftTitle, setDraftTitle] = useState(title)
  const [draftDescription, setDraftDescription] = useState(description)

  const cleanTitle = (title || 'Luxury Travel Experiences').slice(0, 65)
  const displayTitle = cleanTitle.toLowerCase().includes(siteName.toLowerCase())
    ? cleanTitle
    : `${cleanTitle} | ${siteName}`

  const rawDesc = (
    description ||
    "Kraft your perfect journey. Handcrafted travel to the world's most extraordinary places from ancient temples in Kyoto to overwater villas in the Maldives."
  )
    .replace(/[#*_`•]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const cleanDesc = rawDesc.length > 160 ? `${rawDesc.slice(0, 157)}...` : rawDesc
  const displayHost = url.replace(/^https?:\/\//, '').replace(/\/+$/, '')

  const handleSave = () => {
    onSave?.({ title: draftTitle.trim(), description: draftDescription.trim() })
    setIsEditing(false)
  }

  return (
    <div className="p-3.5 bg-white border border-stone-200 rounded-xl space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">
          Google Search (SERP) Preview
        </span>
        <div className="flex items-center gap-2.5">
          <span className="text-[10px] text-stone-400 tabular-nums">
            {rawDesc.length}/160 chars
          </span>
          {onSave && !isEditing && (
            <button
              type="button"
              onClick={() => {
                setDraftTitle(title)
                setDraftDescription(description)
                setIsEditing(true)
              }}
              className="text-[10px] font-bold uppercase tracking-wider text-amber-700 hover:underline cursor-pointer"
            >
              Edit
            </button>
          )}
        </div>
      </div>

      {isEditing ? (
        <div className="space-y-2.5 pt-1">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1">
              SEO Title
            </label>
            <input
              type="text"
              value={draftTitle}
              maxLength={70}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder={`${siteName} | Luxury Travel Experiences`}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs text-stone-900 focus:border-amber-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1">
              Meta Description ({draftDescription.length}/160)
            </label>
            <textarea
              rows={2}
              value={draftDescription}
              maxLength={200}
              onChange={(e) => setDraftDescription(e.target.value)}
              placeholder="Handcrafted travel to the world's most extraordinary places..."
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs text-stone-900 focus:border-amber-600 focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDraftTitle(title)
                setDraftDescription(description)
                setIsEditing(false)
              }}
              className="rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-semibold text-stone-600 hover:bg-stone-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-lg bg-stone-900 px-3 py-1 text-[11px] font-bold text-white hover:bg-amber-700 cursor-pointer"
            >
              Apply
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2.5">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={siteName}
                  className="w-7 h-7 rounded-full object-contain bg-white border border-stone-200 p-0.5 shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center text-[11px] font-bold text-amber-700 shrink-0">
                  {siteName.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="leading-tight min-w-0">
                <div className="text-[12px] text-[#202124] font-medium truncate">{siteName}</div>
                <div className="text-[11px] text-[#4d5156] truncate">
                  https://{displayHost}{breadcrumb ? ` › ${breadcrumb}` : ''}
                </div>
              </div>
            </div>
            <div className="text-[17px] text-[#1a0dab] font-normal leading-snug hover:underline cursor-default truncate pt-0.5">
              {displayTitle}
            </div>
            <p className="text-[12px] text-[#4d5156] leading-relaxed line-clamp-2">
              {cleanDesc}
            </p>
          </div>
          {thumbnailUrl && (
            <img
              src={thumbnailUrl}
              alt={`${siteName} preview`}
              className="w-16 h-16 rounded-lg object-contain bg-white border border-stone-200 p-1 shrink-0 hidden sm:block"
            />
          )}
        </div>
      )}
    </div>
  )
}
