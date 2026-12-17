export default function GoogleSerpPreview({
  siteName = 'Kraft Your Trip',
  url = 'https://kraftyourtrip.com',
  breadcrumb = 'packages',
  title = '',
  description = '',
}) {
  const cleanTitle = (title || 'Luxury Travel Package').slice(0, 65)
  const rawDesc = (description || 'Handcrafted luxury travel experiences curated by Kraft Your Trip.').replace(/[#*_`•]/g, ' ').replace(/\s+/g, ' ').trim()
  const cleanDesc = rawDesc.length > 160 ? `${rawDesc.slice(0, 157)}...` : rawDesc
  const displayHost = url.replace(/^https?:\/\//, '').replace(/\/+$/, '')

  return (
    <div className="p-3.5 bg-white border border-stone-200 rounded-xl space-y-1.5">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">
          Google Search (SERP) Preview
        </span>
        <span className="text-[10px] text-stone-400 tabular-nums">
          {rawDesc.length}/160 chars
        </span>
      </div>
      <div className="flex items-center gap-2.5">
        <div className="w-7 h-7 rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center text-[11px] font-bold text-amber-700 shrink-0">
          K
        </div>
        <div className="leading-tight min-w-0">
          <div className="text-[12px] text-[#202124] font-medium truncate">{siteName}</div>
          <div className="text-[11px] text-[#4d5156] truncate">
            https://{displayHost} › {breadcrumb}
          </div>
        </div>
      </div>
      <div className="text-[17px] text-[#1a0dab] font-normal leading-snug hover:underline cursor-default truncate pt-0.5">
        {cleanTitle} | {siteName}
      </div>
      <p className="text-[12px] text-[#4d5156] leading-relaxed line-clamp-2">
        {cleanDesc}
      </p>
    </div>
  )
}
