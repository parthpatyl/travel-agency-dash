import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from '../App';

describe('Admin Dashboard App Component', () => {
  beforeEach(() => {
    global.fetch = vi.fn().mockImplementation((url) => {
      if (String(url).includes('/api/auth/me')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ user: { name: 'Admin', role: 'admin', email: 'admin@kraft.com' } }),
        });
      }
      if (String(url).includes('/api/health')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ status: 'OK' }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });
    localStorage.clear();
  });

  it('renders login prompt or main dashboard header', async () => {
    render(<App />);
    const appElements = await screen.findAllByText(/Kraft|Dashboard|Sign In|Login/i);
    expect(appElements.length).toBeGreaterThan(0);
  });

  it('auto-hides the header searchbar when an aria-modal dialog is active and portals Packages modal to document.body', async () => {
    localStorage.setItem('kraft_token', 'test-admin-token');
    render(<App />);

    const searchInput = await screen.findByPlaceholderText(/Search bookings, clients, packages/i);
    expect(searchInput).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Packages/i }));
    const addPkgBtn = await screen.findByRole('button', { name: /Add Package/i });
    fireEvent.click(addPkgBtn);

    await waitFor(() => {
      expect(screen.queryByPlaceholderText(/Search bookings, clients, packages/i)).not.toBeInTheDocument();
    });

    const dialog = screen.getByRole('dialog');
    expect(dialog.parentElement).toBe(document.body);

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Search bookings, clients, packages/i)).toBeInTheDocument();
    });
  });
});
