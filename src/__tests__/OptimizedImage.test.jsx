import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import OptimizedImage from '../components/OptimizedImage'
import {
  getImgUrl,
  getImgSrcSet,
  normalizeLegacyAssetPath,
  DEFAULT_FALLBACK_IMAGE,
} from '../utils/image'

describe('Image Optimization & Lazy Loading (Admin Dashboard)', () => {
  it('applies ImageKit f-auto, quality, and responsive srcSet for ik.imagekit.io URLs', () => {
    const url = 'https://ik.imagekit.io/kraft/kraft-your-trip/avatars/user.png'
    const optimized = getImgUrl(url, DEFAULT_FALLBACK_IMAGE, { width: 320, quality: 80 })
    expect(optimized).toContain('tr=f-auto%2Cq-80%2Cw-320')

    const srcSet = getImgSrcSet(url, [320, 640])
    expect(srcSet).toContain('w-320 320w')
    expect(srcSet).toContain('w-640 640w')
  })

  it('upgrades legacy .png/.jpg paths to .webp', () => {
    expect(normalizeLegacyAssetPath('/assets/unsplash-pkg-card.jpg')).toBe('/assets/unsplash-pkg-card.webp')
    expect(normalizeLegacyAssetPath('/assets/default-avatar.png')).toBe('/assets/default-avatar.webp')
    expect(normalizeLegacyAssetPath('/logo.png')).toBe('/logo.webp')
  })

  it('routes local static assets through Vercel Image Optimization when enabled, while skipping /logo.webp and fallback defaults', () => {
    const url = getImgUrl('/assets/unsplash-pkg-card.webp', DEFAULT_FALLBACK_IMAGE, {
      width: 500,
      quality: 75,
      forceVercel: true,
    })
    expect(url).toBe('/_vercel/image?url=%2Fassets%2Funsplash-pkg-card.webp&w=640&q=75')

    expect(getImgUrl('/logo.webp', DEFAULT_FALLBACK_IMAGE, { width: 320, quality: 75, forceVercel: true })).toBe('/logo.webp')
    expect(getImgUrl('', DEFAULT_FALLBACK_IMAGE, { width: 320, quality: 75, forceVercel: true })).toBe(DEFAULT_FALLBACK_IMAGE)
    expect(getImgUrl('', DEFAULT_FALLBACK_IMAGE)).toMatch(/^data:image\/svg\+xml,/)
    expect(getImgUrl('/assets/default-avatar.webp', DEFAULT_FALLBACK_IMAGE, { width: 320, quality: 75, forceVercel: true })).toBe('/assets/default-avatar.webp')
    expect(getImgSrcSet('/logo.webp', [320, 640], { forceVercel: true })).toBeUndefined()
  })

  it('renders OptimizedImage with lazy loading and async decoding by default and falls back on error', () => {
    render(
      <OptimizedImage
        src="https://ik.imagekit.io/kraft/missing.webp"
        fallback="/assets/unsplash-pkg-card.webp"
        alt="Package cover"
      />
    )
    const img = screen.getByAltText('Package cover')
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img).toHaveAttribute('decoding', 'async')

    fireEvent.error(img)
    expect(img).toHaveAttribute('src', '/assets/unsplash-pkg-card.webp')
  })
})
