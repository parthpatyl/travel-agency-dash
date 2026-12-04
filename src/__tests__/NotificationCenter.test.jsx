import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import NotificationCenter, {
  CriticalAlertBanner,
  InlineContextualNotice,
  groupNotifications,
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
});
