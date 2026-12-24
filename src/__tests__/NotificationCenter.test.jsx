import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import NotificationCenter, {
  CriticalAlertBanner,
  InlineContextualNotice,
  groupNotifications,
  inferCategory,
  resolveNotificationTarget,
} from '../components/NotificationCenter';

const SAMPLE_NOTIFICATIONS = [
  {
    id: 'n-1',
    text: 'New booking inquiry from Aarav Sharma for Amalfi Coast (₹2,45,000)',
    time: '2m ago',
    unread: true,
    type: 'system',
    link_type: 'booking',
    link_url: 'booking:BK-101',
  },
  {
    id: 'n-2',
    text: 'New booking inquiry from Meera Patel for Swiss Alps (₹3,10,000)',
    time: '12m ago',
    unread: true,
    type: 'system',
    link_type: 'booking',
    link_url: 'booking:BK-102',
  },
  {
    id: 'n-3',
    text: 'Staff verification pending approval for parthpatyl+employee@gmail.com',
    time: '25m ago',
    unread: true,
    type: 'warning',
    link_type: 'approval',
  },
  {
    id: 'n-4',
    text: 'Payment gateway webhook failed for Booking #BK-099',
    time: '1h ago',
    unread: false,
    type: 'error',
  },
];

describe('NotificationCenter', () => {
  beforeEach(() => {
    const store = new Map();
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
        clear: () => store.clear(),
      },
      configurable: true,
    });
  });

  it('groups related informational booking alerts and allows expanding', () => {
    const grouped = groupNotifications(SAMPLE_NOTIFICATIONS);
    expect(grouped[0].isGrouped).toBe(true);
    expect(grouped[0].headline).toBe('2 booking updates');

    render(
      <NotificationCenter
        notifications={SAMPLE_NOTIFICATIONS}
        isOpen={true}
        onToggle={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText('2 booking updates')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Show 2'));
    expect(
      screen.getByText('New booking inquiry from Meera Patel for Swiss Alps (₹3,10,000)')
    ).toBeInTheDocument();
  });

  it('filters by Unread and Critical, and supports snoozing', () => {
    render(
      <NotificationCenter
        notifications={SAMPLE_NOTIFICATIONS}
        isOpen={true}
        onToggle={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Critical' }));
    expect(screen.queryByText('2 booking updates')).not.toBeInTheDocument();
    expect(
      screen.getByText('Payment gateway webhook failed for Booking #BK-099')
    ).toBeInTheDocument();

    const snoozeButtons = screen.getAllByText('Snooze 1h');
    fireEvent.click(snoozeButtons[0]);
    expect(
      screen.queryByText('Staff verification pending approval for parthpatyl+employee@gmail.com')
    ).not.toBeInTheDocument();
  });

  it('renders preferences panel and mutes selected categories', () => {
    render(
      <NotificationCenter
        notifications={SAMPLE_NOTIFICATIONS}
        isOpen={true}
        onToggle={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTitle('Notification Preferences'));
    expect(screen.getByText('Delivery Cadence')).toBeInTheDocument();

    const bookingsCheckbox = screen.getByLabelText('Bookings & Leads');
    fireEvent.click(bookingsCheckbox);

    fireEvent.click(screen.getByText('Back to feed'));
    expect(screen.queryByText('2 booking updates')).not.toBeInTheDocument();
  });

  it('renders loading skeleton and empty caught-up state', () => {
    const { rerender } = render(
      <NotificationCenter notifications={[]} isOpen={true} isLoading={true} onToggle={vi.fn()} />
    );
    expect(screen.getByLabelText('Loading notifications')).toBeInTheDocument();

    rerender(
      <NotificationCenter notifications={[]} isOpen={true} isLoading={false} onToggle={vi.fn()} />
    );
    expect(screen.getByText(/You’re all caught up/i)).toBeInTheDocument();
  });

  it('renders CriticalAlertBanner with assertive ARIA live region and InlineContextualNotice', () => {
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    render(
      <>
        <CriticalAlertBanner
          alerts={[
            {
              id: 'a-1',
              headline: '2 pending approval requests awaiting review',
              context: 'Review discount requests to unblock staff.',
              primaryLabel: 'Review Now',
            },
          ]}
          onAction={onAction}
          onDismiss={onDismiss}
        />
        <InlineContextualNotice
          tone="warning"
          title="Slot Limit"
          message="Only 2 seats remaining on this departure."
        />
      </>
    );

    const banner = screen.getByRole('alert');
    expect(banner).toHaveAttribute('aria-live', 'assertive');
    fireEvent.click(screen.getByText('Review Now'));
    expect(onAction).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Dismiss'));
    expect(onDismiss).toHaveBeenCalledWith('a-1');
    expect(screen.getByText('Only 2 seats remaining on this departure.')).toBeInTheDocument();
  });

  it('renders as a right sidebar drawer, expands full content on click, and redirects with auto-read', () => {
    const onClose = vi.fn();
    const onNavigate = vi.fn();
    const onToggleRead = vi.fn();

    render(
      <NotificationCenter
        notifications={[SAMPLE_NOTIFICATIONS[0], SAMPLE_NOTIFICATIONS[3]]}
        isOpen={true}
        onToggle={vi.fn()}
        onClose={onClose}
        onNavigate={onNavigate}
        onToggleRead={onToggleRead}
      />
    );

    const bellButton = screen.getByRole('button', { name: /Notifications/i });
    expect(bellButton).toHaveClass('rounded-xl');

    const drawer = screen.getByRole('dialog', { name: 'Notification Center' });
    expect(drawer).toHaveClass('fixed', 'inset-y-0', 'right-0', 'lg:static', 'lg:shrink-0');

    // Click the first notification card to open full-content dropdown
    const rows = drawer.querySelectorAll('[data-notif-row="true"]');
    fireEvent.click(rows[0]);

    expect(screen.getByText('Full Message')).toBeInTheDocument();
    const goToBtn = screen.getByRole('button', { name: /Go to Booking BK-101/i });
    fireEvent.click(goToBtn);

    expect(onToggleRead).toHaveBeenCalledWith('n-1');
    expect(onClose).toHaveBeenCalled();
    expect(onNavigate).toHaveBeenCalledWith('booking:BK-101');

    // Click the second notification (no explicit link_url) -> fallback destination
    fireEvent.click(rows[1]);
    const fallbackBtn = screen.getByRole('button', { name: /Go to Bookings & Payments/i });
    fireEvent.click(fallbackBtn);
    expect(onNavigate).toHaveBeenCalledWith('tab:bookings');
  });

  it('requires confirmation before archiving all notifications', () => {
    const onClearAll = vi.fn();

    render(
      <NotificationCenter
        notifications={SAMPLE_NOTIFICATIONS}
        isOpen={true}
        onToggle={vi.fn()}
        onClose={vi.fn()}
        onClearAll={onClearAll}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Archive all' }));
    expect(onClearAll).not.toHaveBeenCalled();
    expect(screen.getByText('Archive all?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });

  it('does not crash when a notification has a non-string text payload', () => {
    const malformed = { id: 'bad-1', text: { type: 'info', message: 'Booking update' }, unread: true };
    expect(inferCategory(malformed)).toBe('booking');
    expect(resolveNotificationTarget(malformed, 'booking')).toEqual({ link: 'tab:bookings', label: 'Bookings' });
  });
});
