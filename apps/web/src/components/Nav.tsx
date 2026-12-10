'use client';

import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';

const links = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/checklists', label: 'Checklists' },
  { href: '/patients', label: 'Patients' },
  { href: '/process-templates', label: 'Process templates' },
  { href: '/medications', label: 'Medications' },
  { href: '/consumables', label: 'Consumables' },
  { href: '/inventory', label: 'Inventory' },
];

const itemClassName =
  'block rounded-sm px-3 py-2 text-left text-sm font-medium text-popover-foreground transition-colors hover:bg-muted hover:text-foreground';

export default function Nav() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const checkAuth = () => {
      const token = localStorage.getItem('phenol_token');
      setIsLoggedIn(!!token);
      if (!token) {
        setIsOpen(false);
      }
    };

    checkAuth();

    window.addEventListener('storage', checkAuth);

    const interval = setInterval(checkAuth, 1000);

    return () => {
      window.removeEventListener('storage', checkAuth);
      clearInterval(interval);
    };
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('phenol_token');
    localStorage.removeItem('phenol_user');
    setIsLoggedIn(false);
    setIsOpen(false);
    window.location.href = '/login';
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-label={isOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={isOpen}
        aria-controls="primary-menu"
        className="inline-flex h-11 w-11 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        {isOpen ? (
          <X className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Menu className="h-5 w-5" aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <div
          id="primary-menu"
          className="absolute right-0 top-full z-50 mt-2 w-56 rounded-md border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          <nav className="flex flex-col" aria-label="Main menu">
            {!isLoggedIn && (
              <a
                href="/login"
                onClick={() => setIsOpen(false)}
                className={itemClassName}
              >
                Login
              </a>
            )}
            {isLoggedIn && (
              <>
                {links.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    onClick={() => setIsOpen(false)}
                    className={itemClassName}
                  >
                    {link.label}
                  </a>
                ))}
                <div className="my-1 h-px bg-border" />
                <button
                  type="button"
                  onClick={handleLogout}
                  className={`w-full ${itemClassName}`}
                >
                  Logout
                </button>
              </>
            )}
          </nav>
        </div>
      )}
    </div>
  );
}
