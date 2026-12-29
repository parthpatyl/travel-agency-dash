import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { roleHas } from '../utils/permissions'
import ReadOnlyBanner from './ReadOnlyBanner'
import OptimizedImage from './OptimizedImage'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'

const defaultReviewForm = {
  name: '',
  location: '',
  avatar: '',
  images: [],
  rating: 5,
  text: '',
  package: '',
  role: 'Customer',
  status: 'approved'
}

export default function TestimonialsPage({ testimonials = [], setTestimonials, addNotification, packages = [], user }) {
  const canWriteTestimonial = roleHas(user?.role, 'write:testimonials')

  // 9:16 Review Videos state
  const [reviewVideos, setReviewVideos] = useState([])
  const [loadingVideos, setLoadingVideos] = useState(true)
  const [uploadingVideo, setUploadingVideo] = useState(false)
  const [videoGuestName, setVideoGuestName] = useState('')
  const [videoCaption, setVideoCaption] = useState('')

  // Guest Reviews & Website Moderation state (moved from Website / SettingsPage)
  const [reviewFilter, setReviewFilter] = useState('All')
  const [editingReview, setEditingReview] = useState(null)
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false)
  const [reviewPkgSearch, setReviewPkgSearch] = useState('')
  const [isReviewPkgDropdownOpen, setIsReviewPkgDropdownOpen] = useState(false)
  const [isCustomReviewPkg, setIsCustomReviewPkg] = useState(false)
  const [reviewForm, setReviewForm] = useState(defaultReviewForm)
  const [deleteTarget, setDeleteTarget] = useState(null)

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (isReviewModalOpen) {
          setIsReviewModalOpen(false)
          setEditingReview(null)
        } else if (deleteTarget) {
          setDeleteTarget(null)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isReviewModalOpen, deleteTarget])

  useEffect(() => {
    let active = true
    fetch(`${API_URL}/api/testimonials/videos`)
      .then((res) => (res.ok ? res.json() : { videos: [] }))
      .then((data) => {
        if (active && Array.isArray(data?.videos)) setReviewVideos(data.videos)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingVideos(false)
      })
    return () => { active = false }
  }, [])

  const persistReviewVideos = async (nextVideos) => {
    setReviewVideos(nextVideos)
    try {
      const token = localStorage.getItem('kraft_token')
      const res = await fetch(`${API_URL}/api/testimonials/videos`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ videos: nextVideos })
      })
      if (!res.ok) throw new Error('Failed to save review videos')
      const data = await res.json()
      if (Array.isArray(data?.videos)) setReviewVideos(data.videos)
      if (addNotification) addNotification('Review videos updated', 'success')
    } catch (err) {
      if (addNotification) addNotification(err.message || 'Failed to save review videos', 'error')
    }
  }

  const handleUploadReviewVideo = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 50 * 1024 * 1024) {
      if (addNotification) addNotification('Video must be under 50MB', 'error')
      e.target.value = ''
      return
    }
    setUploadingVideo(true)
    const formData = new FormData()
    formData.append('video', file)
    try {
      if (addNotification) addNotification('Uploading 9:16 review video...', 'info')
      const token = localStorage.getItem('kraft_token')
      const res = await fetch(`${API_URL}/api/upload/video`, {
        method: 'POST',
        headers: token ? { 'Authorization': `Bearer ${token}` } : {},
        body: formData
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || 'Failed to upload video')
      }
      const data = await res.json()
      const videoUrl = data.videoUrl || data.imageUrl || data.fullUrl
      const newItem = {
        id: `rv-${Date.now()}`,
        videoUrl,
        posterUrl: '',
        guestName: videoGuestName.trim(),
        caption: videoCaption.trim()
      }
      await persistReviewVideos([...reviewVideos, newItem])
      setVideoGuestName('')
      setVideoCaption('')
    } catch (err) {
      if (addNotification) addNotification(err.message || 'Video upload failed', 'error')
    } finally {
      setUploadingVideo(false)
      e.target.value = ''
    }
  }

  const handleMoveReviewVideo = (idx, targetIdx) => {
    if (targetIdx < 0 || targetIdx >= reviewVideos.length) return
    const next = [...reviewVideos]
    const [moved] = next.splice(idx, 1)
    next.splice(targetIdx, 0, moved)
    persistReviewVideos(next)
  }

  const handleDeleteReviewVideo = (id) => {
    persistReviewVideos(reviewVideos.filter((v) => v.id !== id))
  }

  const uploadImageFile = async (file, label = 'image') => {
    if (!file) return null
    if (file.size > 5 * 1024 * 1024) {
      if (addNotification) addNotification('File size exceeds the 5MB limit!', 'warning')
      return null
    }
    const formData = new FormData()
    formData.append('image', file)
    if (addNotification) addNotification(`Uploading ${label}...`, 'info')
    const authToken = localStorage.getItem('kraft_token')
    const response = await fetch(`${API_URL}/api/upload`, {
      headers: authToken ? { 'Authorization': `Bearer ${authToken}` } : {},
      method: 'POST',
      body: formData
    })
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}))
      throw new Error(errData.error || `Failed to upload ${label}`)
    }
    const data = await response.json()
    return data.imageUrl
  }

  const handleReviewAvatarUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const imageUrl = await uploadImageFile(file, 'guest avatar')
      if (!imageUrl) return
      setReviewForm(prev => ({ ...prev, avatar: imageUrl }))
      if (addNotification) addNotification('Guest avatar uploaded!', 'success')
    } catch (err) {
      if (addNotification) addNotification(err.message, 'error')
    } finally {
      e.target.value = ''
    }
  }

  const handleReviewGalleryUpload = async (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
    try {
      const uploadedUrls = []
      for (const file of files) {
        const imageUrl = await uploadImageFile(file, 'trip photo')
        if (imageUrl) uploadedUrls.push(imageUrl)
      }
      if (uploadedUrls.length > 0) {
        setReviewForm(prev => ({ ...prev, images: [...(prev.images || []), ...uploadedUrls] }))
        if (addNotification) addNotification(`Uploaded ${uploadedUrls.length} trip photo${uploadedUrls.length > 1 ? 's' : ''}!`, 'success')
      }
    } catch (err) {
      if (addNotification) addNotification(err.message, 'error')
    } finally {
      e.target.value = ''
    }
  }

  const toggleReviewStatus = (t) => {
    if (!canWriteTestimonial || !setTestimonials) return
    const nextStatus = t.status === 'approved' ? 'hidden' : 'approved'
    const updated = testimonials.map(item => item.id === t.id ? { ...item, status: nextStatus } : item)
    setTestimonials(updated)
    if (addNotification) {
      addNotification(
        `Review from "${t.name}" is now ${nextStatus === 'approved' ? 'Active on website' : 'Hidden from website'}`,
        'success'
      )
    }
  }

  const confirmDeleteReview = () => {
    if (!canWriteTestimonial || !setTestimonials || !deleteTarget) return
    setTestimonials(testimonials.filter(item => item.id !== deleteTarget.id))
    if (addNotification) addNotification(`Review from "${deleteTarget.name}" deleted`, 'info')
    setDeleteTarget(null)
  }

  const handleSaveReviewModal = (e) => {
    e.preventDefault()
    if (!canWriteTestimonial || !setTestimonials) return
    if (!reviewForm.name.trim() || !reviewForm.text.trim()) {
      if (addNotification) addNotification('Reviewer Name and Review Text are required', 'warning')
      return
    }
    if (editingReview) {
      const updated = testimonials.map(item => item.id === editingReview.id ? { ...item, ...reviewForm, images: reviewForm.images || [] } : item)
      setTestimonials(updated)
      if (addNotification) addNotification(`Review from "${reviewForm.name}" updated`, 'success')
    } else {
      const newReview = {
        id: Date.now().toString(),
        ...reviewForm,
        images: reviewForm.images || []
      }
      setTestimonials([newReview, ...testimonials])
      if (addNotification) addNotification(`Review from "${reviewForm.name}" added`, 'success')
    }
    setIsReviewModalOpen(false)
    setEditingReview(null)
    setReviewPkgSearch('')
    setIsReviewPkgDropdownOpen(false)
    setIsCustomReviewPkg(false)
    setReviewForm(defaultReviewForm)
  }

  const filteredReviews = testimonials.filter(t => {
    if (reviewFilter === 'Approved') return (t.status || 'approved') === 'approved'
    if (reviewFilter === 'Hidden') return t.status === 'hidden'
    return true
  })

  return (
    <div className="space-y-6">
      {!canWriteTestimonial && <ReadOnlyBanner message="View-only mode — you can view but not edit reviews or upload videos" />}

      {/* Header */}
      <div>
        <h2 className="text-xl font-bold text-stone-900 tracking-tight">Reviews &amp; Video Reels</h2>
        <p className="text-xs text-stone-400">
          Manage 9:16 vertical review videos and customer reviews displayed on the Kraft Your Trip website.
        </p>
      </div>

      {/* 9:16 Video Testimonials / Reels Section */}
      <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-stone-900">9:16 Video Testimonials / Reels</h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Upload vertical 9:16 MP4 or WebM videos (max 50MB). Displayed as an auto-playing muted carousel below written reviews.
            </p>
          </div>
          {canWriteTestimonial && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={videoGuestName}
                onChange={(e) => setVideoGuestName(e.target.value)}
                placeholder="Guest name (optional)"
                className="bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg px-3 py-2 text-xs text-stone-800 outline-none w-40"
              />
              <input
                type="text"
                value={videoCaption}
                onChange={(e) => setVideoCaption(e.target.value)}
                placeholder="Trip / caption (optional)"
                className="bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg px-3 py-2 text-xs text-stone-800 outline-none w-48"
              />
              <label className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors shrink-0 ${
                uploadingVideo ? 'bg-amber-400 cursor-wait' : 'bg-amber-600 hover:bg-amber-500 cursor-pointer'
              }`}>
                <span>{uploadingVideo ? 'Uploading...' : '+ Upload 9:16 Video'}</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  disabled={uploadingVideo}
                  onChange={handleUploadReviewVideo}
                  className="hidden"
                />
              </label>
            </div>
          )}
        </div>

        {loadingVideos ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="aspect-[9/16] rounded-2xl bg-stone-100 animate-pulse border border-stone-200" />
            ))}
          </div>
        ) : reviewVideos.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {reviewVideos.map((vid, idx) => (
              <div key={vid.id} className="bg-stone-50 border border-stone-200 rounded-2xl p-2 flex flex-col gap-2">
                <div className="relative aspect-[9/16] rounded-xl overflow-hidden bg-stone-900">
                  <video
                    src={vid.videoUrl}
                    poster={vid.posterUrl || undefined}
                    muted
                    loop
                    playsInline
                    controls
                    className="w-full h-full object-cover"
                  />
                </div>
                {(vid.guestName || vid.caption) && (
                  <div className="px-1">
                    {vid.guestName && <p className="text-xs font-bold text-stone-800 truncate">{vid.guestName}</p>}
                    {vid.caption && <p className="text-[11px] text-stone-500 truncate">{vid.caption}</p>}
                  </div>
                )}
                {canWriteTestimonial && (
                  <div className="flex items-center justify-between gap-1 pt-1 border-t border-stone-200/70">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveReviewVideo(idx, idx - 1)}
                        className="px-2 py-1 bg-white border border-stone-200 rounded text-[11px] font-bold text-stone-600 disabled:opacity-30 cursor-pointer"
                        title="Move Left"
                      >
                        &larr;
                      </button>
                      <button
                        type="button"
                        disabled={idx === reviewVideos.length - 1}
                        onClick={() => handleMoveReviewVideo(idx, idx + 1)}
                        className="px-2 py-1 bg-white border border-stone-200 rounded text-[11px] font-bold text-stone-600 disabled:opacity-30 cursor-pointer"
                        title="Move Right"
                      >
                        &rarr;
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteReviewVideo(vid.id)}
                      className="px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 border-2 border-dashed border-stone-200 rounded-xl text-center bg-stone-50/50">
            <p className="text-xs text-stone-500">No 9:16 review videos uploaded yet. The customer site displays 9:16 skeleton placeholders until you upload.</p>
          </div>
        )}
      </div>

      {/* Guest Reviews & Website Moderation (Moved from Website panel) */}
      <section className="bg-white border border-stone-200/80 rounded-2xl p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-4">
          <div>
            <h3 className="text-sm font-bold text-stone-900 tracking-tight flex items-center gap-2">
              <span>Guest Reviews &amp; Website Moderation</span>
              <span className="text-xs bg-amber-100 text-amber-800 font-extrabold px-2 py-0.5 rounded-full">
                {testimonials.filter(t => (t.status || 'approved') === 'approved').length} Active on Site
              </span>
            </h3>
            <p className="text-xs text-stone-500">
              Select which reviews to display on the rotating website carousel. Instantly hide, edit, or delete fake reviews.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-stone-100 p-0.5 rounded-lg border border-stone-200 text-xs font-semibold">
              {['All', 'Approved', 'Hidden'].map(f => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setReviewFilter(f)}
                  className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                    reviewFilter === f ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            {canWriteTestimonial && (
              <button
                type="button"
                onClick={() => {
                  setEditingReview(null)
                  setReviewPkgSearch('')
                  setIsReviewPkgDropdownOpen(false)
                  setIsCustomReviewPkg(false)
                  setReviewForm(defaultReviewForm)
                  setIsReviewModalOpen(true)
                }}
                className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer transition-all"
              >
                + Add Review
              </button>
            )}
          </div>
        </div>

        {/* Reviews List */}
        {filteredReviews.length === 0 ? (
          <div className="text-center py-12 text-stone-400 text-xs italic">
            No reviews found matching current filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredReviews.map((t) => {
              const isApproved = (t.status || 'approved') === 'approved'
              return (
                <div
                  key={t.id}
                  className={`p-4 rounded-xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    isApproved
                      ? 'bg-stone-50/60 border-stone-200/80 hover:bg-white'
                      : 'bg-stone-100/40 border-stone-200/50 opacity-60'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-xs font-bold text-stone-900">{t.name}</h4>
                      {t.location && (
                        <span className="text-[11px] text-stone-400 font-medium">({t.location})</span>
                      )}
                      <span className="text-amber-500 text-xs font-bold">
                        {'★'.repeat(t.rating || 5)}
                      </span>
                      {t.package && (
                        <span className="text-[10px] bg-amber-50 text-amber-800 font-semibold px-2 py-0.5 rounded">
                          {t.package}
                        </span>
                      )}
                      {isApproved ? (
                        <span className="text-[9px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Live on Website
                        </span>
                      ) : (
                        <span className="text-[9px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded bg-stone-200 text-stone-600">
                          Hidden
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-600 font-light italic leading-relaxed line-clamp-2">
                      &ldquo;{t.text}&rdquo;
                    </p>
                  </div>

                  {canWriteTestimonial && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleReviewStatus(t)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                          isApproved
                            ? 'bg-stone-200 hover:bg-stone-300 text-stone-700'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs'
                        }`}
                      >
                        {isApproved ? 'Hide from Site' : 'Show on Site'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const existingPkg = t.package || ''
                          const matchesCatalog = !existingPkg || packages.some(p => p.name === existingPkg)
                          setEditingReview(t)
                          setReviewPkgSearch(existingPkg)
                          setIsReviewPkgDropdownOpen(false)
                          setIsCustomReviewPkg(Boolean(existingPkg && !matchesCatalog))
                          setReviewForm({
                            name: t.name || '',
                            location: t.location || '',
                            avatar: t.avatar || '',
                            images: Array.isArray(t.images) ? t.images : [],
                            rating: t.rating || 5,
                            text: t.text || '',
                            package: existingPkg,
                            role: t.role || 'Customer',
                            status: t.status || 'approved'
                          })
                          setIsReviewModalOpen(true)
                        }}
                        className="px-3 py-1.5 bg-white border border-stone-200 hover:bg-stone-100 text-stone-700 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(t)}
                        className="px-3 py-1.5 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Add / Edit Review Modal */}
      {isReviewModalOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-stone-200 rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="font-bold text-stone-900 text-sm">
                  {editingReview ? 'Edit Guest Review' : 'Add Genuine Guest Review'}
                </h3>
                <p className="text-[11px] text-stone-400">Add guest avatar, trip photos, package link, and verified rating.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsReviewModalOpen(false)}
                className="text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveReviewModal} className="space-y-4">
              {/* Guest Avatar & Trip Gallery Uploads */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-stone-200/70 border border-stone-200 overflow-hidden shrink-0 flex items-center justify-center relative group">
                    {reviewForm.avatar ? (
                      <>
                        <OptimizedImage
                          src={reviewForm.avatar}
                          alt="Guest Avatar"
                          width={160}
                          sizes="48px"
                          loading="eager"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setReviewForm(prev => ({ ...prev, avatar: '' }))}
                          title="Remove avatar"
                          className="absolute inset-0 bg-stone-900/50 text-white text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer flex items-center justify-center"
                        >
                          ×
                        </button>
                      </>
                    ) : (
                      <span className="text-[10px] font-bold text-stone-400 uppercase">Photo</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block text-[11px] font-bold text-stone-700 mb-1">Guest Avatar</span>
                    <label className="inline-flex items-center px-3 py-1.5 bg-white hover:bg-stone-100 text-stone-700 text-[11px] font-semibold rounded-lg border border-stone-300 cursor-pointer transition-colors">
                      {reviewForm.avatar ? 'Change Avatar' : 'Upload Avatar'}
                      <input type="file" accept="image/*" onChange={handleReviewAvatarUpload} className="hidden" />
                    </label>
                  </div>
                </div>

                <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-stone-700">
                      Trip Gallery Photos ({(reviewForm.images || []).length})
                    </span>
                    <label className="inline-flex items-center px-3 py-1 bg-white hover:bg-stone-100 text-stone-700 text-[11px] font-semibold rounded-lg border border-stone-300 cursor-pointer transition-colors">
                      + Add Photos
                      <input type="file" accept="image/*" multiple onChange={handleReviewGalleryUpload} className="hidden" />
                    </label>
                  </div>
                  {(reviewForm.images || []).length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {reviewForm.images.map((url, idx) => (
                        <div key={idx} className="relative group w-10 h-10 rounded-lg overflow-hidden border border-stone-200 bg-stone-100">
                          <OptimizedImage src={url} alt={`Trip photo ${idx + 1}`} width={160} sizes="40px" loading="eager" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setReviewForm(prev => ({ ...prev, images: prev.images.filter((_, i) => i !== idx) }))}
                            title="Remove photo"
                            className="absolute inset-0 bg-stone-900/55 text-white text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer flex items-center justify-center"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-stone-400">Optional trip photos (max 5MB each)</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">Reviewer Name *</label>
                  <input
                    type="text"
                    value={reviewForm.name}
                    onChange={(e) => setReviewForm({ ...reviewForm, name: e.target.value })}
                    placeholder="e.g. Priya & Rahul"
                    className="w-full px-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">Location</label>
                  <input
                    type="text"
                    value={reviewForm.location}
                    onChange={(e) => setReviewForm({ ...reviewForm, location: e.target.value })}
                    placeholder="e.g. Mumbai, India"
                    className="w-full px-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Searchable Package Dropdown + Custom Trip Option */}
                <div className="relative">
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">Package / Tour</label>
                  {!isCustomReviewPkg ? (
                    <div className="relative">
                      <input
                        type="text"
                        value={reviewPkgSearch}
                        onFocus={() => setIsReviewPkgDropdownOpen(true)}
                        onChange={(e) => {
                          setReviewPkgSearch(e.target.value)
                          setIsReviewPkgDropdownOpen(true)
                          if (!e.target.value) {
                            setReviewForm(prev => ({ ...prev, package: '' }))
                          }
                        }}
                        placeholder="Search packages or pick custom..."
                        aria-label="Search packages"
                        className="w-full px-3 py-1.5 pr-7 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                      />
                      {reviewForm.package && (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewPkgSearch('')
                            setReviewForm(prev => ({ ...prev, package: '' }))
                          }}
                          aria-label="Clear selected package"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                      {isReviewPkgDropdownOpen && (
                        <div className="absolute left-0 right-0 mt-1 max-h-44 overflow-y-auto bg-white border border-stone-200 rounded-xl shadow-lg z-30 py-1">
                          {packages
                            .filter(p => {
                              const q = reviewPkgSearch.trim().toLowerCase()
                              if (!q) return true
                              return (p.name || '').toLowerCase().includes(q) || (p.region || '').toLowerCase().includes(q)
                            })
                            .map(p => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => {
                                  setReviewForm(prev => ({ ...prev, package: p.name }))
                                  setReviewPkgSearch(p.name)
                                  setIsReviewPkgDropdownOpen(false)
                                }}
                                className={`w-full text-left px-3 py-1.5 text-xs hover:bg-amber-50 flex items-center justify-between gap-2 cursor-pointer ${
                                  reviewForm.package === p.name ? 'bg-amber-50 font-semibold text-amber-900' : 'text-stone-700'
                                }`}
                              >
                                <span className="truncate">{p.name}</span>
                                {p.region && <span className="text-[10px] text-stone-400 shrink-0">{p.region}</span>}
                              </button>
                            ))}
                          <button
                            type="button"
                            onClick={() => {
                              setIsCustomReviewPkg(true)
                              setIsReviewPkgDropdownOpen(false)
                              setReviewForm(prev => ({
                                ...prev,
                                package: reviewPkgSearch.trim() || prev.package
                              }))
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 border-t border-stone-100 cursor-pointer"
                          >
                            + Custom / Other Trip{reviewPkgSearch.trim() ? `: "${reviewPkgSearch.trim()}"` : ''}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={reviewForm.package}
                        onChange={(e) => setReviewForm({ ...reviewForm, package: e.target.value })}
                        placeholder="Enter custom trip name..."
                        className="w-full px-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomReviewPkg(false)
                          setReviewPkgSearch(reviewForm.package || '')
                          setIsReviewPkgDropdownOpen(true)
                        }}
                        className="px-2 py-1.5 text-[11px] font-medium text-stone-600 hover:bg-stone-100 border border-stone-200 rounded-lg shrink-0 cursor-pointer"
                      >
                        List
                      </button>
                    </div>
                  )}
                </div>

                {/* Segmented 1-5 Pill Rating Selector */}
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">Rating (1–5)</label>
                  <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map(r => {
                      const isSelected = reviewForm.rating === r
                      return (
                        <button
                          key={r}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          aria-label={`${r} Star${r > 1 ? 's' : ''}`}
                          onClick={() => setReviewForm({ ...reviewForm, rating: r })}
                          className={`py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                            isSelected
                              ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                              : 'bg-stone-50 text-stone-600 border-stone-200 hover:border-amber-300 hover:bg-amber-50/50'
                          }`}
                        >
                          <span>★</span>
                          <span>{r}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Review Quote *</label>
                <textarea
                  rows={3}
                  value={reviewForm.text}
                  onChange={(e) => setReviewForm({ ...reviewForm, text: e.target.value })}
                  placeholder="Write the guest story or review here..."
                  className="w-full px-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Status</label>
                <select
                  value={reviewForm.status}
                  onChange={(e) => setReviewForm({ ...reviewForm, status: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                >
                  <option value="approved">Live on Website (Approved)</option>
                  <option value="hidden">Hidden from Website</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setIsReviewModalOpen(false)}
                  className="px-4 py-2 text-xs text-stone-600 hover:bg-stone-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 rounded-xl shadow-xs cursor-pointer"
                >
                  {editingReview ? 'Save Changes' : 'Publish Review'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Review Confirmation Modal */}
      {deleteTarget && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-[110] flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-stone-200 rounded-2xl shadow-2xl max-w-sm w-full p-6 space-y-4">
            <h3 className="text-sm font-bold text-stone-900">Delete Customer Review</h3>
            <p className="text-xs text-stone-600">
              Are you sure you want to permanently delete the review from &ldquo;{deleteTarget.name}&rdquo;?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs text-stone-600 hover:bg-stone-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteReview}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-xl cursor-pointer"
              >
                Delete Review
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
