import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Nav from '../../src/components/Nav';

describe('Nav', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: '' },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('shows login when there is no stored token', async () => {
    render(<Nav />);

    expect(
      await screen.findByRole('link', { name: /login/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /dashboard/i })
    ).not.toBeInTheDocument();
  });

  it('shows workspace links when a token is stored', async () => {
    localStorage.setItem('phenol_token', 'token');

    render(<Nav />);

    expect(
      await screen.findByRole('link', { name: /dashboard/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /checklists/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /patients/i })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /process templates/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /medications/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /consumables/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /inventory/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /logout/i })).toBeInTheDocument();
  });

  it('clears auth state on logout', async () => {
    localStorage.setItem('phenol_token', 'token');
    localStorage.setItem('phenol_user', JSON.stringify({ id: 'user-1' }));
    render(<Nav />);

    fireEvent.click(await screen.findByRole('button', { name: /logout/i }));

    await waitFor(() => {
      expect(localStorage.getItem('phenol_token')).toBeNull();
      expect(localStorage.getItem('phenol_user')).toBeNull();
    });
    expect(window.location.href).toBe('/login');
  });
});
