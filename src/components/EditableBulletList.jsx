import { useState } from 'react'
import { SmartMarkdownInline } from '../utils/markdownUtils'
import { splitBulletedItems } from '../utils/markdownHelpers'

function BulkItemPasteDrawer({ onAddItems, label = 'items' }) {
  const [open, setOpen] = useState(false)
  const [rawText, setRawText] = useState('')

  const previewItems = rawText.trim() ? splitBulletedItems(rawText) : []

  const handleApply = () => {
    if (previewItems.length > 0) {
      onAddItems(previewItems)
      setRawText('')
      setOpen(false)
    }
  }

  return (
    <div className="mt-1.5 text-xs">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="text-[11px] font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 cursor-pointer"
      >
        <span>{open ? '▼ Hide' : '▶ Bulk Paste & Auto-Split'}</span>
        <span className="text-stone-400 font-normal">({label} from brochure/PDF)</span>
      </button>

      {open && (
        <div className="mt-2 p-3 bg-stone-50 border border-stone-200 rounded-lg space-y-2">
          <p className="text-[11px] text-stone-500">
            Paste unformatted text, sentences, or bulleted paragraphs below. We will automatically detect sentence boundaries, periods, and travel bullet phrases.
          </p>
          <textarea
            rows={3}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`Paste raw ${label} text here...`}
            className="w-full bg-white border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none font-sans"
          />
          {rawText.trim() && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-stone-700">
                  ✨ Detected {previewItems.length} {previewItems.length === 1 ? 'item' : 'items'}:
                </span>
                <button
                  type="button"
                  onClick={handleApply}
                  disabled={previewItems.length === 0}
                  className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white rounded-md text-[11px] font-bold shadow-xs cursor-pointer"
                >
                  Add {previewItems.length} {previewItems.length === 1 ? 'Bullet' : 'Bullets'} to List
                </button>
              </div>
              <div className="max-h-28 overflow-y-auto space-y-1 p-2 bg-white rounded border border-stone-200">
                {previewItems.map((item, idx) => (
                  <div key={idx} className="flex items-start gap-1.5 text-[11px] text-stone-700">
                    <span className="text-stone-400 font-bold select-none">•</span>
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const TONE_CLASSES = {
  amber: 'bg-stone-100 border-stone-200 text-stone-700',
  emerald: 'bg-emerald-50 border-emerald-200 text-emerald-700',
  rose: 'bg-rose-50 border-rose-200 text-rose-700',
}

export default function EditableBulletList({
  label,
  items = [],
  onChange,
  inputValue,
  onInputChange,
  placeholder,
  tone = 'amber',
  bulkLabel = 'items',
}) {
  const [mode, setMode] = useState('edit') // 'edit' | 'preview'
  const [editingIdx, setEditingIdx] = useState(null)
  const [editingText, setEditingText] = useState('')

  const addFromInput = () => {
    if (!inputValue || !inputValue.trim()) return
    const split = splitBulletedItems(inputValue)
    if (split.length > 0) {
      onChange([...items, ...split])
      onInputChange('')
    }
  }

  const startEdit = (idx) => {
    setEditingIdx(idx)
    setEditingText(items[idx] || '')
  }

  const commitEdit = () => {
    if (editingIdx === null) return
    const trimmed = editingText.trim()
    if (!trimmed) {
      onChange(items.filter((_, idx) => idx !== editingIdx))
    } else {
      onChange(items.map((item, idx) => (idx === editingIdx ? trimmed : item)))
    }
    setEditingIdx(null)
    setEditingText('')
  }

  const chipTone = TONE_CLASSES[tone] || TONE_CLASSES.amber

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">
          {label}
        </label>
        <div className="flex items-center gap-1 text-[10px] font-bold">
          <button
            type="button"
            onClick={() => setMode('edit')}
            className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
              mode === 'edit' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => setMode('preview')}
            className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
              mode === 'preview' ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            Preview ({items.length})
          </button>
        </div>
      </div>

      {mode === 'edit' ? (
        <>
          <div className="flex gap-2 mb-2">
            <input
              type="text"
              value={inputValue}
              onChange={(e) => onInputChange(e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData?.getData('text') || ''
                if (pasted.length > 30 || pasted.includes('\n') || pasted.includes('•') || (pasted.includes('.') && pasted.split('.').length > 2)) {
                  e.preventDefault()
                  const split = splitBulletedItems(pasted)
                  if (split.length > 0) {
                    onChange([...items, ...split])
                    onInputChange('')
                  }
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addFromInput()
                }
              }}
              placeholder={placeholder}
              className="flex-1 bg-stone-50 border border-stone-200 focus:border-amber-500 rounded-lg p-2 text-xs text-stone-800 outline-none"
            />
            <button
              type="button"
              onClick={addFromInput}
              className="px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold shadow-sm cursor-pointer"
            >
              Add
            </button>
          </div>

          {items.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {items.map((item, i) =>
                editingIdx === i ? (
                  <div key={i} className="flex items-center gap-1 bg-amber-50 border border-amber-400 rounded px-2 py-0.5 w-full">
                    <input
                      type="text"
                      autoFocus
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          commitEdit()
                        } else if (e.key === 'Escape') {
                          e.preventDefault()
                          setEditingIdx(null)
                        }
                      }}
                      className="flex-1 bg-white border border-amber-300 rounded px-1.5 py-0.5 text-[11px] text-stone-800 outline-none"
                    />
                    <button
                      type="button"
                      onClick={commitEdit}
                      className="text-[10px] font-bold text-amber-700 hover:text-amber-900 px-1.5 cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingIdx(null)}
                      className="text-[10px] font-bold text-stone-400 hover:text-stone-700 px-1 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <span key={i} className={`inline-flex items-center gap-1.5 px-2 py-0.5 border rounded text-[10px] font-medium ${chipTone}`}>
                    <SmartMarkdownInline>{item}</SmartMarkdownInline>
                    <button
                      type="button"
                      onClick={() => startEdit(i)}
                      title="Edit item"
                      className="text-stone-400 hover:text-amber-700 cursor-pointer text-[10px]"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(items.filter((_, idx) => idx !== i))}
                      title="Remove item"
                      className="text-stone-400 hover:text-rose-600 cursor-pointer"
                    >
                      &times;
                    </button>
                  </span>
                )
              )}
            </div>
          )}

          <BulkItemPasteDrawer
            label={bulkLabel}
            onAddItems={(newItems) => onChange([...items, ...newItems])}
          />
        </>
      ) : (
        <div className="p-3 bg-stone-50 border border-stone-200 rounded-lg text-xs text-stone-700 min-h-[70px]">
          {items.length === 0 ? (
            <span className="text-stone-400 italic">No {bulkLabel.toLowerCase()} added yet.</span>
          ) : (
            <ul className="space-y-1.5 list-disc pl-4">
              {items.map((item, i) => (
                <li key={i} className="leading-relaxed">
                  <SmartMarkdownInline>{item}</SmartMarkdownInline>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
