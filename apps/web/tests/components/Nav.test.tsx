import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

  it('hides the menu behind a hamburger when there is no stored token', async () => {
    render(<Nav />);

    const trigger = await screen.findByRole('button', { name: /open menu/i });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: /login/i })).not.toBeInTheDocument();

    fireEvent.click(trigger);

    expect(
      await screen.findByRole('link', { name: /login/i })
    ).toBeInTheDocument();
  });

  it('reveals the workspace links and logout when a token is stored', async () => {
    localStorage.setItem('phenol_token', 'token');

    render(<Nav />);

    fireEvent.click(await screen.findByRole('button', { name: /open menu/i }));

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

    const menu = document.getElementById('primary-menu');
    const nav = menu?.querySelector('nav');
    expect(nav?.lastElementChild).toHaveTextContent(/logout/i);
  });

  it('closes the menu after following the login link', async () => {
    render(<Nav />);

    fireEvent.click(await screen.findByRole('button', { name: /open menu/i }));
    fireEvent.click(await screen.findByRole('link', { name: /login/i }));

    expect(
      screen.queryByRole('link', { name: /login/i })
    ).not.toBeInTheDocument();
  });

  it('closes the menu after following a workspace link', async () => {
    localStorage.setItem('phenol_token', 'token');
    render(<Nav />);

    fireEvent.click(await screen.findByRole('button', { name: /open menu/i }));
    fireEvent.click(await screen.findByRole('link', { name: /dashboard/i }));

    expect(
      screen.queryByRole('link', { name: /dashboard/i })
    ).not.toBeInTheDocument();
  });

  it('clears auth state on logout', async () => {
    localStorage.setItem('phenol_token', 'token');
    localStorage.setItem('phenol_user', JSON.stringify({ id: 'user-1' }));
    render(<Nav />);

    fireEvent.click(await screen.findByRole('button', { name: /open menu/i }));
    fireEvent.click(
      within(document.getElementById('primary-menu') as HTMLElement).getByRole(
        'button',
        { name: /logout/i }
      )
    );

    await waitFor(() => {
      expect(localStorage.getItem('phenol_token')).toBeNull();
      expect(localStorage.getItem('phenol_user')).toBeNull();
    });
    expect(window.location.href).toBe('/login');
  });
});
