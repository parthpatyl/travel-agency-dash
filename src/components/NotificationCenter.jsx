import React, { useState, useMemo, useEffect, useRef } from 'react';

const PREFS_STORAGE_KEY = 'kraft_notification_prefs_v1';
const SNOOZE_STORAGE_KEY = 'kraft_notification_snoozed_v1';

export const DEFAULT_NOTIFICATION_PREFS = {
  deliveryMode: 'realtime', // 'realtime' | 'digest'
  quietHoursEnabled: false,
  quietStart: '22:00',
  quietEnd: '08:00',
  mutedCategories: {
    booking: false,
    approval: false,
    payment: false,
    system: false,
  },
};

export function loadNotificationPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_PREFS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_NOTIFICATION_PREFS,
      ...parsed,
      mutedCategories: {
        ...DEFAULT_NOTIFICATION_PREFS.mutedCategories,
        ...(parsed?.mutedCategories || {}),
      },
    };
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

export function saveNotificationPrefs(prefs) {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSnoozedMap() {
  try {
    const raw = localStorage.getItem(SNOOZE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const now = Date.now();
    return Object.fromEntries(
      Object.entries(parsed).filter(([, until]) => typeof until === 'number' && until > now)
    );
  } catch {
    return {};
  }
}

export function saveSnoozedMap(map) {
  try {
    localStorage.setItem(SNOOZE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function inferCategory(notif) {
  if (notif?.category) return notif.category;
  const raw = notif?.text ?? notif?.title ?? '';
  const text = (typeof raw === 'string' ? raw : String(raw?.message ?? raw?.text ?? '')).toLowerCase();
  if (notif.type === 'error' || text.includes('payment') || text.includes('failed') || text.includes('overdue')) {
    return 'payment';
  }
  if (text.includes('approval') || text.includes('verify') || text.includes('pending') || notif.link_type === 'approval') {
    return 'approval';
  }
  if (text.includes('booking') || text.includes('inquiry') || text.includes('enquiry') || notif.link_type === 'booking' || notif.link_type === 'enquiry') {
    return 'booking';
  }
  return 'system';
}

export function inferSeverity(notif) {
  if (notif.severity) return notif.severity;
  if (notif.type === 'error' || notif.type === 'critical') return 'critical';
  if (notif.type === 'warning' || inferCategory(notif) === 'approval') return 'action';
  return 'info';
}

/**
 * Resolves a navigation target (`link_url` or inferred tab link) and human-readable destination label.
 */
export function resolveNotificationTarget(notif, category) {
  if (notif?.link_url) {
    const [path] = notif.link_url.split('?');
    const [kind, id] = path.split(':');
    const labels = {
      booking: id ? `Booking ${id}` : 'Bookings',
      client: 'Client Profile',
      package: 'Packages',
      approval: 'Approvals',
      enquiry: 'Enquiry Details',
      tab: id ? `${id.charAt(0).toUpperCase()}${id.slice(1)}` : 'Workspace',
    };
    return {
      link: notif.link_url,
      label: labels[kind] || 'Open Record',
    };
  }

  const raw = notif?.text ?? notif?.title ?? '';
  const text = (typeof raw === 'string' ? raw : String(raw?.message ?? raw?.text ?? '')).toLowerCase();
  const cat = category || inferCategory(notif || {});

  if (notif?.link_type === 'booking' || notif?.link_type === 'enquiry' || cat === 'booking') {
    return { link: 'tab:bookings', label: 'Bookings' };
  }
  if (notif?.link_type === 'approval' || cat === 'approval') {
    if (text.includes('staff') || text.includes('team') || text.includes('verification')) {
      return { link: 'tab:team', label: 'Team Approvals' };
    }
    return { link: 'tab:approvals', label: 'Approvals' };
  }
  if (cat === 'payment' || text.includes('payment') || text.includes('invoice')) {
    return { link: 'tab:bookings', label: 'Bookings & Payments' };
  }
  if (text.includes('departure') || text.includes('group')) {
    return { link: 'tab:group-departures', label: 'Group Departures' };
  }
  if (text.includes('package') || text.includes('itinerary')) {
    return { link: 'tab:packages', label: 'Packages' };
  }
  if (text.includes('client') || text.includes('passport') || text.includes('visa')) {
    return { link: 'tab:clients', label: 'Clients' };
  }
  if (text.includes('settings') || text.includes('weather') || text.includes('backup')) {
    return { link: 'tab:settings', label: 'Settings' };
  }

  return null;
}

/**
 * Groups consecutive or same-groupKey notifications to prevent alert fatigue.
 */
export function groupNotifications(items) {
  const groups = new Map();
  const ordered = [];

  for (const item of items) {
    const category = inferCategory(item);
    const severity = inferSeverity(item);
    const groupKey = item.groupKey || (severity === 'info' ? `cat:${category}:${item.link_type || 'general'}` : `single:${item.id}`);

    if (!groups.has(groupKey)) {
      const entry = {
        key: groupKey,
        category,
        severity,
        items: [item],
      };
      groups.set(groupKey, entry);
      ordered.push(entry);
    } else {
      groups.get(groupKey).items.push(item);
    }
  }

  return ordered.map((group) => {
    const primary = group.items[0];
    const unreadCount = group.items.filter((i) => i.unread).length;
    const isGrouped = group.items.length > 1;
    const categoryLabels = {
      booking: 'booking updates',
      approval: 'pending approvals',
      payment: 'payment alerts',
      system: 'system sync updates',
    };
    return {
      ...group,
      primary,
      unreadCount,
      isGrouped,
      headline: isGrouped
        ? `${group.items.length} ${categoryLabels[group.category] || 'notifications'}`
        : primary.headline || primary.text,
      context: isGrouped
        ? `Latest: ${primary.text}`
        : primary.context || (primary.link_type ? `Related to ${primary.link_type}` : 'Operations Portal'),
    };
  });
}

function CategoryIcon({ category, severity }) {
  const color =
    severity === 'critical'
      ? 'text-rose-600 bg-rose-50 border-rose-200'
      : severity === 'action'
      ? 'text-amber-700 bg-amber-50 border-amber-200'
      : 'text-stone-700 bg-stone-100 border-stone-200';

  return (
    <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${color}`}>
      {category === 'payment' || severity === 'critical' ? (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m0 3.75h.007v.008H12v-.008ZM10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
        </svg>
      ) : category === 'approval' ? (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
        </svg>
      ) : category === 'booking' ? (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
        </svg>
      ) : (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
        </svg>
      )}
    </span>
  );
}

/**
 * Persistent top-of-workspace banner for Critical / Action-Required domain alerts.
 */
export function CriticalAlertBanner({ alerts = [], onAction, onDismiss }) {
  if (!alerts || alerts.length === 0) return null;
  const top = alerts[0];

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-none border border-rose-300 border-l-4 border-l-rose-600 bg-rose-50/90 px-4 py-3 text-stone-900"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 inline-block bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
          Action Required
        </span>
        <div>
          <p className="text-xs font-bold text-stone-900">{top.headline || top.text}</p>
          {top.context && <p className="text-[11px] text-stone-600">{top.context}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {top.primaryLabel && (
          <button
            type="button"
            onClick={() => onAction?.(top)}
            className="rounded-none bg-stone-900 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white hover:bg-stone-800 cursor-pointer"
          >
            {top.primaryLabel}
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={() => onDismiss(top.id)}
            className="rounded-none border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-stone-600 hover:bg-stone-100 cursor-pointer"
          >
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Inline contextual notice for placing directly inside cards or forms instead of floating globally.
 */
export function InlineContextualNotice({ tone = 'info', title, message, actionLabel, onAction }) {
  const styles =
    tone === 'critical'
      ? 'border-rose-300 border-l-rose-600 bg-rose-50 text-rose-900'
      : tone === 'warning'
      ? 'border-amber-300 border-l-amber-600 bg-amber-50 text-amber-900'
      : 'border-stone-300 border-l-stone-700 bg-stone-50 text-stone-800';

  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 rounded-none border border-l-4 px-3.5 py-2.5 text-xs ${styles}`}>
      <div>
        {title && <span className="font-bold mr-1.5">{title}:</span>}
        <span>{message}</span>
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="rounded-none border border-current px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider hover:opacity-80 cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function NotificationSidebar({
  notifications = [],
  isOpen,
  isLoading = false,
  onClose,
  onMarkAllRead,
  onToggleRead,
  onArchive,
  onClearAll,
  onNavigate,
  onOpenTeamApprovals,
  sidebarRef,
}) {
  const [filter, setFilter] = useState('all'); // 'all' | 'unread' | 'critical'
  const [expandedGroups, setExpandedGroups] = useState({});
  const [expandedItems, setExpandedItems] = useState({});
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState(loadNotificationPrefs);
  const [snoozedMap, setSnoozedMap] = useState(loadSnoozedMap);
  const listRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        if (confirmClearAll) setConfirmClearAll(false);
        else if (showPrefs) setShowPrefs(false);
        else onClose?.();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, showPrefs, confirmClearAll, onClose]);

  const activeNotifications = useMemo(() => {
    const now = Date.now();
    return notifications.filter((n) => {
      const cat = inferCategory(n);
      if (prefs.mutedCategories[cat]) return false;
      const snoozeUntil = snoozedMap[n.id];
      if (snoozeUntil && snoozeUntil > now) return false;
      return true;
    });
  }, [notifications, prefs.mutedCategories, snoozedMap]);

  const unreadCount = useMemo(
    () => activeNotifications.filter((n) => n.unread).length,
    [activeNotifications]
  );

  const filteredNotifications = useMemo(() => {
    if (filter === 'unread') return activeNotifications.filter((n) => n.unread);
    if (filter === 'critical') {
      return activeNotifications.filter((n) => {
        const sev = inferSeverity(n);
        return sev === 'critical' || sev === 'action';
      });
    }
    return activeNotifications;
  }, [activeNotifications, filter]);

  const groupedFeed = useMemo(
    () => groupNotifications(filteredNotifications),
    [filteredNotifications]
  );

  const handleSnooze = (id, minutes = 60) => {
    const next = { ...snoozedMap, [id]: Date.now() + minutes * 60 * 1000 };
    setSnoozedMap(next);
    saveSnoozedMap(next);
  };

  const updatePrefs = (updater) => {
    setPrefs((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      saveNotificationPrefs(next);
      return next;
    });
  };

  const toggleItemExpanded = (key) => {
    setExpandedItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleRedirect = (group, target) => {
    if (!target?.link) return;
    group.items.forEach((item) => {
      if (item.unread) {
        onToggleRead?.(item.id);
      }
    });
    onClose?.();
    onNavigate?.(target.link);
  };

  const handleListKeyDown = (e) => {
    if (!listRef.current) return;
    const items = Array.from(listRef.current.querySelectorAll('[data-notif-row="true"]'));
    const idx = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1) % Math.max(items.length, 1)]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % Math.max(items.length, 1)]?.focus();
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Mobile Backdrop (desktop squeezes main content instead of overlaying) */}
      <div
        aria-hidden="true"
        onClick={() => {
          setConfirmClearAll(false);
          onClose?.();
        }}
        className="fixed inset-0 z-40 bg-stone-950/40 backdrop-blur-[1px] transition-opacity lg:hidden"
      />

      {/* Designated Right Sidebar Panel */}
      <aside
        ref={sidebarRef}
        role="dialog"
        aria-modal="false"
        aria-label="Notification Center"
        className="fixed inset-y-0 right-0 z-50 flex w-full sm:w-[400px] lg:static lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-[400px] xl:w-[420px] lg:shrink-0 flex-col border-l border-stone-300 bg-white shadow-2xl lg:shadow-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-amber-600 bg-stone-900 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <h5 className="text-xs font-bold uppercase tracking-[0.14em]">Notification Center</h5>
            {unreadCount > 0 && (
              <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold text-white">
                {unreadCount} new
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPrefs((v) => !v)}
              className={`rounded-md border px-2 py-1 text-[10px] font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                showPrefs
                  ? 'border-amber-500 bg-amber-600 text-white'
                  : 'border-stone-700 bg-stone-800 text-stone-300 hover:text-white'
              }`}
              aria-pressed={showPrefs}
              title="Notification Preferences"
            >
              Preferences
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmClearAll(false);
                onClose?.();
              }}
              className="rounded-md p-1 text-stone-400 hover:text-white cursor-pointer"
              aria-label="Close notification center"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {showPrefs ? (
          <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs text-stone-700">
            <div className="flex items-center justify-between border-b border-stone-200 pb-2">
              <span className="font-bold uppercase tracking-wider text-stone-900">Alert Controls</span>
              <button
                type="button"
                onClick={() => setShowPrefs(false)}
                className="text-[11px] font-semibold text-amber-700 hover:underline cursor-pointer"
              >
                Back to feed
              </button>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">Delivery Cadence</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'realtime', label: 'Real-time' },
                  { id: 'digest', label: 'Hourly Digest' },
                ].map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => updatePrefs({ deliveryMode: mode.id })}
                    className={`rounded-md border px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                      prefs.deliveryMode === mode.id
                        ? 'border-stone-900 bg-stone-900 text-white'
                        : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">Mute Categories</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'booking', label: 'Bookings & Leads' },
                  { id: 'approval', label: 'Staff Approvals' },
                  { id: 'payment', label: 'Payments' },
                  { id: 'system', label: 'System & Sync' },
                ].map((cat) => (
                  <label
                    key={cat.id}
                    className="flex items-center justify-between rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1.5 cursor-pointer"
                  >
                    <span className="text-[11px] font-medium">{cat.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(prefs.mutedCategories[cat.id])}
                      onChange={(e) =>
                        updatePrefs((p) => ({
                          ...p,
                          mutedCategories: { ...p.mutedCategories, [cat.id]: e.target.checked },
                        }))
                      }
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="border-t border-stone-200 pt-3">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-700">Quiet Hours</span>
                <input
                  type="checkbox"
                  checked={prefs.quietHoursEnabled}
                  onChange={(e) => updatePrefs({ quietHoursEnabled: e.target.checked })}
                />
              </label>
              {prefs.quietHoursEnabled && (
                <div className="mt-2 flex items-center gap-2 text-[11px]">
                  <input
                    type="time"
                    value={prefs.quietStart}
                    onChange={(e) => updatePrefs({ quietStart: e.target.value })}
                    className="rounded-md border border-stone-300 px-2 py-1"
                  />
                  <span>to</span>
                  <input
                    type="time"
                    value={prefs.quietEnd}
                    onChange={(e) => updatePrefs({ quietEnd: e.target.value })}
                    className="rounded-md border border-stone-300 px-2 py-1"
                  />
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Filter Tabs + Bulk Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-4 py-2">
              <div className="flex items-center gap-1" role="tablist" aria-label="Notification filters">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'unread', label: 'Unread' },
                  { id: 'critical', label: 'Critical' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === tab.id}
                    onClick={() => setFilter(tab.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                      filter === tab.id
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-600 hover:bg-stone-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-[10px] font-bold uppercase tracking-wider text-amber-700 hover:text-amber-600 cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
                {activeNotifications.length > 0 && (
                  confirmClearAll ? (
                    <div className="flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5">
                      <span className="text-[10px] font-bold text-rose-700">Archive all?</span>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmClearAll(false);
                          onClearAll?.();
                        }}
                        className="text-[10px] font-bold uppercase tracking-wider text-rose-700 hover:underline cursor-pointer"
                      >
                        Yes
                      </button>
                      <span className="text-stone-300">/</span>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="text-[10px] font-semibold text-stone-600 hover:text-stone-900 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(true)}
                      className="text-[10px] font-bold uppercase tracking-wider text-rose-600 hover:text-rose-500 cursor-pointer"
                    >
                      Archive all
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Feed Body */}
            <div
              ref={listRef}
              onKeyDown={handleListKeyDown}
              className="flex-1 divide-y divide-stone-100 overflow-y-auto"
            >
              {isLoading ? (
                <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading notifications">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="flex animate-pulse gap-3">
                      <div className="h-8 w-8 rounded-lg bg-stone-200" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3 w-3/4 bg-stone-200" />
                        <div className="h-2.5 w-1/2 bg-stone-100" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : groupedFeed.length > 0 ? (
                groupedFeed.map((group) => {
                  const notif = group.primary;
                  const isGroupExpanded = Boolean(expandedGroups[group.key]);
                  const isDetailExpanded = Boolean(expandedItems[group.key]);
                  const target = resolveNotificationTarget(notif, group.category);

                  return (
                    <div
                      key={group.key}
                      data-notif-row="true"
                      tabIndex={0}
                      aria-expanded={isDetailExpanded}
                      onClick={() => toggleItemExpanded(group.key)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleItemExpanded(group.key);
                        }
                      }}
                      className={`cursor-pointer p-3.5 transition-colors focus:bg-amber-50/40 focus:outline-none ${
                        group.unreadCount > 0 ? 'bg-amber-50/30 hover:bg-amber-50/60' : 'bg-white hover:bg-stone-50'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <CategoryIcon category={group.category} severity={group.severity} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className={`text-xs leading-snug ${group.unreadCount > 0 ? 'font-bold text-stone-900' : 'font-medium text-stone-700'}`}>
                              {group.headline}
                            </p>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {group.unreadCount > 0 && (
                                <span className="h-2 w-2 rounded-full bg-amber-600" aria-label="Unread" />
                              )}
                              <svg
                                className={`h-3.5 w-3.5 text-stone-400 transition-transform ${isDetailExpanded ? 'rotate-180 text-stone-700' : ''}`}
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                                strokeWidth={2}
                              >
                                <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                              </svg>
                            </div>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-stone-500">{group.context}</p>

                          <div
                            className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="text-stone-400">{notif.time || 'Just now'}</span>
                            <div className="flex items-center gap-2">
                              {group.category === 'approval' && onOpenTeamApprovals && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onOpenTeamApprovals();
                                    onClose?.();
                                  }}
                                  className="rounded-md bg-stone-900 px-2 py-0.5 font-bold uppercase tracking-wider text-white hover:bg-stone-800 cursor-pointer"
                                >
                                  Approve
                                </button>
                              )}
                              {group.isGrouped && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedGroups((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                                  }
                                  className="font-semibold text-stone-600 hover:text-stone-900 cursor-pointer"
                                >
                                  {isGroupExpanded ? 'Collapse' : `Show ${group.items.length}`}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleSnooze(notif.id, 60)}
                                className="text-stone-500 hover:text-stone-900 cursor-pointer"
                                title="Snooze for 1 hour"
                              >
                                Snooze 1h
                              </button>
                              <button
                                type="button"
                                onClick={() => onToggleRead?.(notif.id)}
                                className="text-stone-500 hover:text-stone-900 cursor-pointer"
                              >
                                {notif.unread ? 'Read' : 'Unread'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onArchive?.(notif.id)}
                                className="text-stone-400 hover:text-rose-600 cursor-pointer"
                              >
                                Archive
                              </button>
                            </div>
                          </div>

                          {/* Full-content Dropdown Panel */}
                          {isDetailExpanded && (
                            <div
                              className="mt-3 space-y-2.5 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                                  Full Message
                                </p>
                                <p className="mt-1 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-stone-800">
                                  {notif.text || group.headline}
                                </p>
                              </div>

                              <div className="grid grid-cols-2 gap-2 border-t border-stone-200 pt-2 text-[11px]">
                                <div>
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Category</span>
                                  <p className="font-semibold capitalize text-stone-700">{group.category}</p>
                                </div>
                                <div>
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Priority</span>
                                  <p className="font-semibold capitalize text-stone-700">{group.severity}</p>
                                </div>
                              </div>

                              {target && (
                                <div className="flex items-center justify-end border-t border-stone-200 pt-2">
                                  <button
                                    type="button"
                                    onClick={() => handleRedirect(group, target)}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white hover:bg-amber-700 transition-colors cursor-pointer"
                                  >
                                    Go to {target.label} &rarr;
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {group.isGrouped && isGroupExpanded && (
                            <ul
                              className="mt-2.5 space-y-1.5 border-l-2 border-stone-200 pl-2.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {group.items.map((sub) => {
                                const subTarget = resolveNotificationTarget(sub, group.category);
                                return (
                                  <li key={sub.id} className="flex items-center justify-between gap-2 text-[11px] text-stone-600">
                                    <span className="break-words">{sub.text}</span>
                                    <div className="flex shrink-0 items-center gap-2">
                                      {subTarget && (
                                        <button
                                          type="button"
                                          onClick={() => handleRedirect({ items: [sub] }, subTarget)}
                                          className="font-bold text-amber-700 hover:underline cursor-pointer"
                                        >
                                          Open &rarr;
                                        </button>
                                      )}
                                      <span className="text-[10px] text-stone-400">{sub.time}</span>
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="px-6 py-10 text-center">
                  <p className="text-xs font-bold uppercase tracking-wider text-stone-700">You&rsquo;re all caught up</p>
                  <p className="mt-1 text-[11px] text-stone-400">
                    No {filter !== 'all' ? `${filter} ` : ''}alerts in your queue.
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </aside>
    </>
  );
}

export default function NotificationCenter({
  notifications = [],
  isOpen,
  isLoading = false,
  onToggle,
  onClose,
  onMarkAllRead,
  onToggleRead,
  onArchive,
  onClearAll,
  onNavigate,
  onOpenTeamApprovals,
  containerRef,
  renderPanel = true,
}) {
  const [prefs] = useState(loadNotificationPrefs);
  const [snoozedMap] = useState(loadSnoozedMap);

  const unreadCount = useMemo(() => {
    const now = Date.now();
    return notifications.filter((n) => {
      if (!n.unread) return false;
      const cat = inferCategory(n);
      if (prefs.mutedCategories[cat]) return false;
      const snoozeUntil = snoozedMap[n.id];
      if (snoozeUntil && snoozeUntil > now) return false;
      return true;
    }).length;
  }, [notifications, prefs.mutedCategories, snoozedMap]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-haspopup="true"
        aria-label={`Notifications (${unreadCount} unread)`}
        className={`relative rounded-xl border p-2 transition-colors cursor-pointer ${
          isOpen
            ? 'border-amber-500 bg-amber-50 text-amber-800'
            : 'border-stone-300 bg-white text-stone-600 hover:bg-stone-50 hover:text-stone-900'
        }`}
        title="Notifications"
      >
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex h-4.5 min-w-[18px] items-center justify-center rounded-full border border-white bg-amber-600 px-1 text-[9px] font-bold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {renderPanel && (
        <NotificationSidebar
          notifications={notifications}
          isOpen={isOpen}
          isLoading={isLoading}
          onClose={onClose}
          onMarkAllRead={onMarkAllRead}
          onToggleRead={onToggleRead}
          onArchive={onArchive}
          onClearAll={onClearAll}
          onNavigate={onNavigate}
          onOpenTeamApprovals={onOpenTeamApprovals}
        />
      )}
    </div>
  );
}
