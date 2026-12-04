import React, { useEffect } from 'react';

/**
 * Sharp 0px confirmation dialog replacing native window.confirm() popups in the Admin Dashboard.
 */
export default function ConfirmDialog({
  isOpen,
  title = 'Confirm Action',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onCancel?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const isDanger = tone === 'danger';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-none border border-stone-300 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex items-center justify-between border-b-2 bg-stone-900 px-5 py-3.5 text-white ${
            isDanger ? 'border-rose-600' : 'border-amber-600'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <svg
              className={`h-4 w-4 ${isDanger ? 'text-rose-400' : 'text-amber-400'}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
              />
            </svg>
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-stone-200">
              {isDanger ? 'Destructive Action' : 'Confirmation Required'}
            </span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-none p-1 text-stone-400 transition-colors hover:bg-stone-800 hover:text-white"
            aria-label="Close confirmation dialog"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-6">
          <h3 id="confirm-dialog-title" className="text-base font-bold text-stone-900">
            {title}
          </h3>
          {message && (
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              {message}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 bg-stone-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-none border border-stone-300 bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-stone-700 transition-colors hover:bg-stone-100"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-none px-4 py-2 text-xs font-bold uppercase tracking-wider text-white transition-colors ${
              isDanger
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
