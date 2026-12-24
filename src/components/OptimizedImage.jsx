import { useState } from 'react'
import {
  getImgUrl,
  getImgSrcSet,
  getRawImgUrl,
  DEFAULT_FALLBACK_IMAGE,
} from '../utils/image'

export default function OptimizedImage({
  src,
  alt = '',
  fallback = DEFAULT_FALLBACK_IMAGE,
  width,
  quality,
  sizes,
  widths,
  loading = 'lazy',
  decoding = 'async',
  fetchPriority,
  className = '',
  disablePlaceholder = false,
  vercelOptimize = true,
  onLoad,
  onError,
  ...rest
}) {
  const resolvedSrc = getImgUrl(src, fallback, { width, quality, vercelOptimize })
  const resolvedSrcSet = getImgSrcSet(src, widths, { quality, vercelOptimize })
  const rawFallbackSrc = getRawImgUrl(src, fallback)

  const [override, setOverride] = useState({
    forSrc: resolvedSrc,
    src: resolvedSrc,
    srcSet: resolvedSrcSet,
    loaded: false,
    attempt: 0,
  })

  const isSameTarget = override.forSrc === resolvedSrc
  const currentSrc = isSameTarget ? override.src : resolvedSrc
  const currentSrcSet = isSameTarget ? override.srcSet : resolvedSrcSet
  const loaded = isSameTarget ? override.loaded : false
  const attempt = isSameTarget ? override.attempt : 0

  const handleLoad = (e) => {
    setOverride({
      forSrc: resolvedSrc,
      src: currentSrc,
      srcSet: currentSrcSet,
      loaded: true,
      attempt,
    })
    if (onLoad) onLoad(e)
  }

  const handleError = (e) => {
    if (attempt === 0 && currentSrc.includes('/_vercel/image') && rawFallbackSrc && rawFallbackSrc !== currentSrc) {
      setOverride({
        forSrc: resolvedSrc,
        src: rawFallbackSrc,
        srcSet: undefined,
        loaded: false,
        attempt: 1,
      })
      return
    }
    if (attempt < 2 && fallback && currentSrc !== fallback) {
      setOverride({
        forSrc: resolvedSrc,
        src: fallback,
        srcSet: undefined,
        loaded: false,
        attempt: 2,
      })
      return
    }
    setOverride({
      forSrc: resolvedSrc,
      src: currentSrc,
      srcSet: currentSrcSet,
      loaded: true,
      attempt,
    })
    if (onError) onError(e)
  }

  const placeholderClasses =
    !loaded && !disablePlaceholder ? 'bg-stone-200/40 animate-pulse' : ''

  return (
    <img
      src={currentSrc}
      srcSet={currentSrcSet}
      sizes={currentSrcSet ? sizes || '100vw' : undefined}
      width={width}
      height={rest.height}
      alt={alt}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      className={`${className} ${placeholderClasses}`.trim()}
      onLoad={handleLoad}
      onError={handleError}
      {...rest}
    />
  )
}
