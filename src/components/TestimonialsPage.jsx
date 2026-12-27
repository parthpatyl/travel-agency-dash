import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { roleHas } from '../utils/permissions'
import ReadOnlyBanner from './ReadOnlyBanner'
import { validateName, validateRating, validateInteger, validatePercentage } from '../utils/validation'
import { DEFAULT_AVATAR_IMAGE } from '../utils/image'
import OptimizedImage from './OptimizedImage'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const DEFAULT_AVATAR = DEFAULT_AVATAR_IMAGE

const MAX_TEXT_LENGTH = 2000
const defaultForm = { name: '', location: '', avatar: '', rating: 5, text: '', package: '', images: [], role: 'Customer', status: 'approved' }

const ROLE_OPTIONS = ['Customer', 'Tour Leader', 'Travel Specialist', 'Local Guide']

export default function TestimonialsPage({ testimonials, setTestimonials, addNotification, packages, user }) {
  const standardPackages = (packages || []).filter(p => !p.isBespoke)
  const bespokePackages = (packages || []).filter(p => p.isBespoke)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(defaultForm)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [filterRole, setFilterRole] = useState('All')
  const [filterStatus, setFilterStatus] = useState('All')
  const canWriteTestimonial = roleHas(user?.role, 'write:testimonials')
  const [previewSlides, setPreviewSlides] = useState(null)
  const [previewIndex, setPreviewIndex] = useState(0)
  const fileInputRef = useRef(null)
  const imageInputRef = useRef(null)

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showForm) {
          setShowForm(false)
          setEditing(null)
        } else if (previewSlides) {
          setPreviewSlides(null)
        } else if (deleteTarget) {
          setDeleteTarget(null)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showForm, previewSlides, deleteTarget])

  // 9:16 Review Videos state (dashboard upload-only)
  const [reviewVideos, setReviewVideos] = useState([])
  const [loadingVideos, setLoadingVideos] = useState(true)
  const [uploadingVideo, setUploadingVideo] = useState(false)
  const [videoGuestName, setVideoGuestName] = useState('')
  const [videoCaption, setVideoCaption] = useState('')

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

  // Stats management state
  const [stats, setStats] = useState({ tripsCrafted: '500+', satisfaction: '98%', destinations: '50+' })
  const [statsForm, setStatsForm] = useState({ tripsCrafted: '', satisfaction: '', destinations: '' })
  const [editingStats, setEditingStats] = useState(false)

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const res = await fetch(`${API_URL}/api/stats`)
        if (res.ok) {
          const data = await res.json()
          setStats(data)
          setStatsForm(data)
        }
      } catch (err) {
        console.error('Failed to fetch stats:', err)
      }
    }
    fetchStats()
  }, [])

  const handleSaveStats = async (e) => {
    e.preventDefault();
    const trips = String(statsForm.tripsCrafted || '').trim();
    const sat = String(statsForm.satisfaction || '').trim();
    const dest = String(statsForm.destinations || '').trim();

    if (!trips || !sat || !dest) {
      if (addNotification) addNotification('Please fill in all stat fields', 'warning');
      return;
    }

    const tripsCheck = validateInteger(trips, { min: 0, fieldName: 'Trips Crafted' });
    if (!tripsCheck.isValid) {
      if (addNotification) addNotification(tripsCheck.error, 'warning');
      return;
    }

    const satCheck = validatePercentage(sat, 'Satisfaction Rate');
    if (!satCheck.isValid) {
      if (addNotification) addNotification(satCheck.error, 'warning');
      return;
    }

    const destCheck = validateInteger(dest, { min: 0, fieldName: 'Destinations Explored' });
    if (!destCheck.isValid) {
      if (addNotification) addNotification(destCheck.error, 'warning');
      return;
    }

    try {
      const token = localStorage.getItem('kraft_token');
      const response = await fetch(`${API_URL}/api/stats`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify(statsForm)
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Failed to update stats');
      }

      const updated = await response.json();
      setStats(updated);
      setEditingStats(false);
      if (addNotification) addNotification('Hero statistics updated successfully!', 'success');
    } catch (err) {
      console.error(err);
      if (addNotification) addNotification(err.message || 'Failed to save stats', 'error');
    }
  }

  const openAdd = () => {
    if (!canWriteTestimonial) {
      if (addNotification) addNotification('You do not have permission to add testimonials', 'error')
      return
    }
    setForm(defaultForm)
    setEditing(null)
    setShowForm(true)
  }

  const openEdit = (t) => {
    if (!canWriteTestimonial) {
      if (addNotification) addNotification('You do not have permission to edit testimonials', 'error')
      return
    }
    setForm({
      name: t.name || '',
      location: t.location || '',
      avatar: t.avatar || '',
      rating: t.rating || 5,
      text: t.text || '',
      package: t.package || '',
      images: t.images || [],
      role: t.role || 'Customer',
      status: t.status || 'approved'
    })
    setEditing(t)
    setShowForm(true)
  }

  const toggleStatus = (t) => {
    if (!canWriteTestimonial) return
    const newStatus = t.status === 'approved' ? 'pending' : 'approved'
    setTestimonials(testimonials.map(item => item.id === t.id ? { ...item, status: newStatus } : item))
    if (addNotification) addNotification(`Status for story from "${t.name}" updated to ${newStatus}`, 'info')
  }

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    const formData = new FormData()
    formData.append('image', file)

    try {
      if (addNotification) addNotification('Uploading avatar...', 'info')
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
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
      setForm({ ...form, avatar: data.imageUrl })
      if (addNotification) addNotification('Avatar uploaded successfully!', 'success')
    } catch (err) {
      console.error(err)
      if (addNotification) addNotification(err.message || 'Avatar upload failed', 'error')
    }
  }

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    const formData = new FormData()
    formData.append('image', file)

    try {
      if (addNotification) addNotification('Uploading image...', 'info')
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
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
      setForm(prev => ({ ...prev, images: [...prev.images, data.imageUrl] }))
      if (addNotification) addNotification('Image uploaded successfully!', 'success')
    } catch (err) {
      console.error(err)
      if (addNotification) addNotification(err.message || 'Image upload failed', 'error')
    }
    if (imageInputRef.current) imageInputRef.current.value = ''
  }

  const removeImage = (index) => {
    setForm({ ...form, images: form.images.filter((_, i) => i !== index) })
  }

  const removeAvatar = () => {
    setForm({ ...form, avatar: '' })
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleSave = (e) => {
    e.preventDefault()
    if (!form.name.trim() || !form.text.trim()) {
      if (addNotification) {
        const missing = []
        if (!form.name.trim()) missing.push('Reviewer Name')
        if (!form.text.trim()) missing.push('Testimonial Text')
        addNotification(`Please fill in required fields: ${missing.join(', ')}`, 'warning')
      }
      return
    }

    const nameCheck = validateName(form.name)
    if (!nameCheck.isValid) {
      if (addNotification) addNotification(nameCheck.error, 'warning')
      return
    }

    const ratingCheck = validateRating(form.rating)
    if (!ratingCheck.isValid) {
      if (addNotification) addNotification(ratingCheck.error, 'warning')
      return
    }

    if (editing) {
      setTestimonials(testimonials.map(t => t.id === editing.id ? { ...t, ...form } : t))
      if (addNotification) addNotification(`Testimonial from ${form.name} updated`, 'success')
    } else {
      const newT = { id: crypto.randomUUID(), ...form }
      setTestimonials([newT, ...testimonials])
      if (addNotification) addNotification(`Testimonial from ${form.name} created`, 'success')
    }
    setShowForm(false)
    setForm(defaultForm)
    setEditing(null)
  }

  const confirmDelete = () => {
    if (!deleteTarget) return
    setTestimonials(testimonials.filter(t => t.id !== deleteTarget.id))
    if (addNotification) addNotification(`Testimonial from ${deleteTarget.name} deleted`, 'info')
    setDeleteTarget(null)
  }

  const filteredList = testimonials.filter(t => {
    if (filterRole !== 'All' && (t.role || 'Customer') !== filterRole) return false
    if (filterStatus !== 'All' && (t.status || 'approved') !== filterStatus) return false
    return true
  })

  const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900 tracking-tight">Trip Stories, Reviews & Gallery</h2>
          <p className="text-xs text-stone-400">Manage traveler and team field reviews displayed on Kraft Your Trip site.</p>
        </div>
        {canWriteTestimonial && (
          <button onClick={openAdd} className="py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow-sm active:scale-[0.98] transition-all duration-300 flex items-center gap-2 cursor-pointer">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Add Story / Review
          </button>
        )}
      </div>

      {/* Dynamic Stats Management Panel */}
      <div className="bg-white border border-stone-200/80 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <h3 className="text-sm font-bold tracking-tight text-stone-900 flex items-center gap-2">
              <svg className="w-4 h-4 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
              Hero Section Statistics
            </h3>
            <p className="text-[11px] text-stone-400">Configure key stats displayed in the hero banner of the customer site.</p>
          </div>
          {canWriteTestimonial && !editingStats && (
            <button
              onClick={() => { setStatsForm(stats); setEditingStats(true); }}
              className="py-1.5 px-3 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-semibold border border-stone-200 transition-all cursor-pointer"
            >
              Edit Stats
            </button>
          )}
        </div>

        {editingStats ? (
          <form onSubmit={handleSaveStats} className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-stone-50 p-4 rounded-xl border border-stone-200">
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">Trips Crafted</label>
              <input
                type="number"
                required
                value={statsForm.tripsCrafted}
                onChange={(e) => setStatsForm({ ...statsForm, tripsCrafted: e.target.value })}
                placeholder="e.g. 500"
                className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-850 outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">Satisfaction Rate</label>
              <input
                type="number"
                required
                value={statsForm.satisfaction}
                onChange={(e) => setStatsForm({ ...statsForm, satisfaction: e.target.value })}
                placeholder="e.g. 98"
                className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-850 outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">Destinations</label>
              <input
                type="number"
                required
                value={statsForm.destinations}
                onChange={(e) => setStatsForm({ ...statsForm, destinations: e.target.value })}
                placeholder="e.g. 50"
                className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2.5 text-xs text-stone-850 outline-none"
              />
            </div>
            <div className="sm:col-span-3 flex justify-end gap-2 pt-2 border-t border-stone-200">
              <button
                type="button"
                onClick={() => setEditingStats(false)}
                className="px-3 py-1.5 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold shadow transition-all cursor-pointer"
              >
                Save Stats
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-3 gap-2 text-center bg-stone-50/50 p-4 rounded-xl border border-stone-200 divide-x divide-stone-200">
            <div className="space-y-0.5">
              <span className="text-lg sm:text-xl font-bold font-mono text-stone-900">{stats.tripsCrafted || '—'}</span>
              <p className="text-[10px] text-stone-500 font-medium uppercase tracking-wider">Trips Crafted</p>
            </div>
            <div className="space-y-0.5">
              <span className="text-lg sm:text-xl font-bold font-mono text-stone-900">{stats.satisfaction || '—'}</span>
              <p className="text-[10px] text-stone-500 font-medium uppercase tracking-wider">Satisfaction</p>
            </div>
            <div className="space-y-0.5">
              <span className="text-lg sm:text-xl font-bold font-mono text-stone-900">{stats.destinations || '—'}</span>
              <p className="text-[10px] text-stone-500 font-medium uppercase tracking-wider">Destinations</p>
            </div>
          </div>
        )}
      </div>

      {/* Admin Filter Chips */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-stone-200/80 shadow-xs">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider">Role Filter:</span>
          {['All', ...ROLE_OPTIONS].map(role => (
            <button
              key={role}
              onClick={() => setFilterRole(role)}
              className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors ${
                filterRole === role
                  ? 'bg-stone-900 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {role}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider">Status:</span>
          {['All', 'approved', 'pending'].map(st => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1 text-xs font-semibold rounded-lg capitalize transition-colors ${
                filterStatus === st
                  ? 'bg-amber-600 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Testimonials Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredList.length === 0 && (
          <div className="md:col-span-2 xl:col-span-3 py-16 text-center text-stone-400 text-sm">
            No testimonials found for selected filters.
          </div>
        )}
        {filteredList.map(t => {
          const imageList = Array.isArray(t.images)
            ? t.images
            : (typeof t.images === 'string' ? JSON.parse(t.images || '[]') : [])
          const roleLabel = t.role || 'Customer'
          const isApproved = (t.status || 'approved') === 'approved'

          return (
            <div key={t.id} className="bg-white border border-stone-200/80 rounded-2xl p-5 shadow-sm space-y-3 relative group">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full overflow-hidden bg-stone-100 shrink-0 border border-stone-200">
                    <OptimizedImage
                      src={t.avatar}
                      fallback={DEFAULT_AVATAR}
                      alt={t.name}
                      width={320}
                      sizes="40px"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold text-stone-900 truncate">{t.name}</h4>
                    {t.location && <span className="text-[10px] text-stone-400">{t.location}</span>}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1">
                  <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-stone-100 text-stone-700 border border-stone-200">
                    {roleLabel}
                  </span>
                  <button
                    onClick={() => toggleStatus(t)}
                    className={`px-2 py-0.5 text-[9px] font-bold rounded-md cursor-pointer transition-colors ${
                      isApproved
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-100 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {isApproved ? 'Approved' : 'Pending'}
                  </button>
                </div>
              </div>

              <div className="text-amber-500 text-xs tracking-wider">{stars(Math.min(Math.max(t.rating || 5, 1), 5))}</div>
              {t.text && <p className="text-xs text-stone-600 leading-relaxed line-clamp-3">{t.text}</p>}

              {imageList.length > 0 && (
                <div className="flex gap-1 pt-1">
                  {imageList.slice(0, 3).map((url, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => { setPreviewSlides(imageList); setPreviewIndex(idx) }}
                      className="w-12 h-12 rounded-lg overflow-hidden bg-stone-100 border border-stone-200 shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
                    >
                      <OptimizedImage src={url} alt="" width={320} sizes="48px" className="w-full h-full object-cover" />
                    </button>
                  ))}
                  {imageList.length > 3 && (
                    <button
                      type="button"
                      onClick={() => { setPreviewSlides(imageList); setPreviewIndex(0) }}
                      className="w-12 h-12 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-[10px] font-bold text-stone-500 cursor-pointer hover:bg-stone-200 transition-colors shrink-0"
                    >
                      +{imageList.length - 3}
                    </button>
                  )}
                </div>
              )}

              {t.package && <span className="inline-block px-2 py-0.5 bg-stone-100 rounded text-[9px] text-stone-500 font-semibold">{t.package}</span>}
              <div className="flex gap-2 pt-2 border-t border-stone-100">
                {canWriteTestimonial && (
                  <button onClick={() => openEdit(t)} className="flex-1 py-1.5 bg-stone-100 hover:bg-stone-200 rounded-lg text-[10px] font-bold text-stone-700 cursor-pointer transition-all">Edit</button>
                )}
                {canWriteTestimonial && (
                  <button onClick={() => setDeleteTarget(t)} className="flex-1 py-1.5 bg-rose-50 hover:bg-rose-100 rounded-lg text-[10px] font-bold text-rose-600 cursor-pointer transition-all">Delete</button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* 9:16 Video Testimonials / Reels Section (Upload via Dashboard Only) */}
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

      {/* Add / Edit Modal */}
      {showForm && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-md flex items-center justify-center z-[100] p-4 sm:p-6 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="testimonial-modal-title">
          <div className="bg-white border border-stone-200/90 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col my-auto overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-4 sm:px-8 sm:py-5 border-b border-stone-100 flex justify-between items-center bg-stone-50/50 shrink-0">
              <div>
                <h3 id="testimonial-modal-title" className="text-base sm:text-lg font-bold text-stone-900">{editing ? 'Edit Story / Review' : 'Add Story / Review'}</h3>
                <p className="text-xs text-stone-500 font-light mt-0.5">Manage customer reviews and team field stories</p>
              </div>
              <button 
                type="button" 
                onClick={() => { setShowForm(false); setEditing(null) }} 
                className="p-1.5 rounded-lg hover:bg-stone-200/70 text-stone-400 hover:text-stone-600 transition-colors cursor-pointer"
                title="Close (Esc)"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSave} className="flex flex-col min-h-0 flex-1 overflow-hidden">
              <div className="p-6 sm:p-8 overflow-y-auto overflow-x-hidden space-y-6 flex-1 min-w-0 custom-scrollbar">
                {!canWriteTestimonial && <ReadOnlyBanner message="View-only mode — you can view but not edit testimonials" />}
                <fieldset disabled={!canWriteTestimonial} className="space-y-6 min-w-0 w-full">
                  
                  {/* Role & Status selectors */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Submitter Role</label>
                      <select
                        value={form.role}
                        onChange={(e) => setForm({ ...form, role: e.target.value })}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-sm text-stone-850 outline-none"
                      >
                        {ROLE_OPTIONS.map(r => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Publish Status</label>
                      <select
                        value={form.status}
                        onChange={(e) => setForm({ ...form, status: e.target.value })}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 rounded-lg p-2.5 text-sm text-stone-850 outline-none"
                      >
                        <option value="approved">Approved / Live</option>
                        <option value="pending">Pending Review</option>
                      </select>
                    </div>
                  </div>

                  {/* Avatar Upload */}
                  <div className="flex items-center gap-4 p-4 bg-stone-50/70 border border-stone-200 rounded-xl">
                    <div className="w-14 h-14 rounded-xl bg-stone-100 p-0.5 shadow-inner shrink-0 relative group overflow-hidden border border-stone-200">
                      <OptimizedImage
                        src={form.avatar}
                        fallback={DEFAULT_AVATAR}
                        alt="Avatar Preview"
                        width={320}
                        sizes="56px"
                        loading="eager"
                        className="w-full h-full object-cover rounded-lg"
                      />
                      {form.avatar && (
                        <button
                          type="button"
                          onClick={removeAvatar}
                          className="absolute top-1 right-1 w-5 h-5 bg-rose-500 text-white rounded-full flex items-center justify-center text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-xs"
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <div className="flex-grow">
                      <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">Avatar Photo</label>
                      <div className="relative flex items-center gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleAvatarUpload}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                        <button
                          type="button"
                          className="px-3.5 py-2 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg text-xs font-semibold text-stone-700 shadow-xs transition-all cursor-pointer"
                        >
                          Choose Image
                        </button>
                        <span className="text-xs text-stone-400">Max 5MB</span>
                      </div>
                    </div>
                  </div>

                  {/* Slideshow / Gallery Images */}
                  <div className="p-4 bg-stone-50/70 border border-stone-200 rounded-xl space-y-3">
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider">Gallery Photos</label>
                    {form.images.length > 0 ? (
                      <div className="flex flex-wrap gap-2.5">
                        {form.images.map((url, idx) => (
                          <div key={idx} className="relative group w-16 h-16 rounded-lg overflow-hidden bg-stone-100 border border-stone-200 shrink-0">
                            <OptimizedImage src={url} alt={`Slide ${idx + 1}`} width={320} sizes="64px" loading="eager" className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() => removeImage(idx)}
                              className="absolute top-1 right-1 w-5 h-5 bg-rose-500 text-white rounded-full flex items-center justify-center text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-xs"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-stone-400 italic">No images added yet.</p>
                    )}
                    <div className="relative flex items-center gap-2">
                      <input
                        ref={imageInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      <button
                        type="button"
                        className="px-3.5 py-2 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg text-xs font-semibold text-stone-700 shadow-xs transition-all cursor-pointer"
                      >
                        Add Gallery Image
                      </button>
                      <span className="text-xs text-stone-400">Max 5MB each</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Name <span className="text-rose-500">*</span></label>
                      <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Sarah Johnson" className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-850 outline-none transition-all" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Location</label>
                      <input type="text" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="e.g. New York, USA" className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-850 outline-none transition-all" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Rating</label>
                      <div className="flex gap-1 mt-1">
                        {[1, 2, 3, 4, 5].map(n => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setForm({ ...form, rating: n })}
                            className={`text-xl transition-all cursor-pointer ${n <= form.rating ? 'text-amber-500' : 'text-stone-300 hover:text-amber-400'}`}
                          >
                            ★
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">Package</label>
                      <select
                        value={form.package}
                        onChange={(e) => setForm({ ...form, package: e.target.value })}
                        className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-850 outline-none transition-all"
                      >
                        <option value="">— Select Package —</option>
                        {standardPackages.length > 0 && (
                          <optgroup label="Standard Packages">
                            {standardPackages.map(p => (
                              <option key={p.id} value={p.name}>{p.name}</option>
                            ))}
                          </optgroup>
                        )}
                        {bespokePackages.length > 0 && (
                          <optgroup label="Bespoke Packages">
                            {bespokePackages.map(p => (
                              <option key={p.id} value={p.name}>{p.name} (Bespoke)</option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                      Review / Story Text
                      <span className="font-normal text-stone-400 ml-1">({form.text.length}/{MAX_TEXT_LENGTH})</span>
                    </label>
                    <textarea
                      rows="4"
                      maxLength={MAX_TEXT_LENGTH}
                      value={form.text}
                      onChange={(e) => setForm({ ...form, text: e.target.value })}
                      placeholder="Share the story or review details..."
                      className="w-full bg-stone-50 border border-stone-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-lg p-3 text-sm text-stone-850 outline-none resize-none transition-all"
                    />
                  </div>

                </fieldset>
              </div>

              {/* Sticky Action Footer */}
              <div className="px-6 py-4 border-t border-stone-100 flex justify-end gap-3 shrink-0 bg-stone-50/60 rounded-b-2xl">
                <button 
                  type="button" 
                  onClick={() => { setShowForm(false); setEditing(null) }} 
                  className="px-5 py-2.5 border border-stone-200 rounded-xl text-xs sm:text-sm font-semibold text-stone-600 hover:bg-stone-100 active:scale-95 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs sm:text-sm font-bold shadow active:scale-95 transition-all cursor-pointer"
                >
                  {editing ? 'Save Changes' : 'Add Story'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Slideshow Preview Modal */}
      {previewSlides && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-stone-900/80 backdrop-blur-sm flex items-center justify-center z-[100] p-4" role="dialog" aria-modal="true" onClick={() => setPreviewSlides(null)}>
          <div className="relative max-w-2xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setPreviewSlides(null)}
              className="absolute -top-10 right-0 text-white/70 hover:text-white text-xs font-semibold cursor-pointer z-10"
            >
              Close
            </button>
            <div className="relative aspect-video bg-stone-800 rounded-2xl overflow-hidden">
              <OptimizedImage
                src={previewSlides[previewIndex]}
                alt={`Slide ${previewIndex + 1}`}
                width={1200}
                loading="eager"
                className="w-full h-full object-contain"
              />
              {previewSlides.length > 1 && (
                <>
                  <button
                    onClick={() => setPreviewIndex((prev) => (prev - 1 + previewSlides.length) % previewSlides.length)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-sm cursor-pointer transition-all border border-white/15"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
                  </button>
                  <button
                    onClick={() => setPreviewIndex((prev) => (prev + 1) % previewSlides.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-sm cursor-pointer transition-all border border-white/15"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
                  </button>
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                    {previewSlides.map((_, idx) => (
                      <button
                        key={idx}
                        onClick={() => setPreviewIndex(idx)}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${idx === previewIndex ? 'bg-amber-300 w-5' : 'bg-white/40 hover:bg-white/70 w-1.5'}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
            <p className="text-center text-white/60 text-xs mt-2">{previewIndex + 1} / {previewSlides.length}</p>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Confirmation */}
      {deleteTarget && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-in fade-in duration-200" role="dialog" aria-modal="true">
          <div className="bg-white border border-stone-200 rounded-2xl shadow-xl w-full max-w-sm p-6 animate-in zoom-in duration-200 space-y-4">
            <h3 className="text-base font-bold text-stone-900">Delete Story / Review?</h3>
            <p className="text-xs text-stone-500 leading-relaxed">Are you sure you want to delete the story from <strong className="text-stone-800">{deleteTarget.name}</strong>? This cannot be undone.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 border border-stone-200 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-50 active:scale-95 transition-all cursor-pointer">Cancel</button>
              <button onClick={confirmDelete} className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold shadow active:scale-95 transition-all cursor-pointer">Delete</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
