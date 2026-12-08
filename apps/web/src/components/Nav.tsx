'use client';

import { useState, useEffect } from 'react';

export default function Nav() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    const checkAuth = () => {
      const token = localStorage.getItem('phenol_token');
      setIsLoggedIn(!!token);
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
    window.location.href = '/login';
  };

  return (
    <nav className="nav">
      {!isLoggedIn && <a href="/login">Login</a>}
      {isLoggedIn && (
        <>
          <a href="/dashboard">Dashboard</a>
          <a href="/checklists">Checklists</a>
          <a href="/patients">Patients</a>
          <a href="/process-templates">Process templates</a>
          <a href="/medications">Medications</a>
          <a href="/consumables">Consumables</a>
          <a href="/inventory">Inventory</a>
          <button
            onClick={handleLogout}
            className="nav-link"
            style={{ background: 'none', border: 'none', cursor: 'pointer' }}
          >
            Logout
          </button>
        </>
      )}
    </nav>
  );
}
