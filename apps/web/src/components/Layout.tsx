import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { formatMoney } from '@dh/shared';
import { BRAND } from '../brand';
import { useSession } from '../store';
import { AuthModal } from './AuthModal';
import { WalletModal } from './WalletModal';

const NAV = [
  { to: '/', label: 'Home', icon: '⌂' },
  { to: '/slots', label: 'Slots', icon: '🎰' },
  { to: '/originals', label: 'Originals', icon: '✦' },
  { to: '/bets', label: 'My bets', icon: '☰', auth: true },
  { to: '/fairness', label: 'Fairness', icon: '⚖' },
  { to: '/account', label: 'Account & limits', icon: '⚙', auth: true },
  { to: '/responsible', label: 'Responsible gaming', icon: '♡' },
];

export function Layout({ children }: { children: ReactNode }) {
  const s = useSession();
  const [navOpen, setNavOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setNavOpen(false), [loc.pathname]);

  return (
    <div className="shell">
      <header className="topbar">
        <button className="icon-btn burger" aria-label="Menu" onClick={() => setNavOpen((o) => !o)}>☰</button>
        <Link to="/" className="logo">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>{BRAND.name}</span>
        </Link>
        <div className="topbar-mid">
          {s.user && (
            <div className="balance-pill">
              <span className="balance">{formatMoney(s.balance)}</span>
              <button className="btn btn-green" onClick={() => s.openModal('wallet')}>Wallet</button>
            </div>
          )}
        </div>
        <div className="topbar-right">
          {!s.ready ? null : s.user ? (
            <>
              <Link className="user-chip" to="/account">{s.user.username}</Link>
              {s.user.role === 'admin' && <Link className="btn btn-ghost" to="/admin">Admin</Link>}
              <button className="btn btn-ghost" onClick={() => void s.logout()}>Log out</button>
            </>
          ) : (
            <>
              <button className="btn btn-ghost" onClick={() => s.openModal('login')}>Log in</button>
              <button className="btn btn-blue" onClick={() => s.openModal('register')}>Register</button>
            </>
          )}
        </div>
      </header>

      <aside className={`sidebar ${navOpen ? 'open' : ''}`}>
        <nav>
          {NAV.filter((n) => !n.auth || s.user).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <span className="nav-icon" aria-hidden>{n.icon}</span>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span className="age-badge">18+</span>
          <p>Play for fun, not to make money. Set limits in Account.</p>
        </div>
      </aside>

      <main className="content">{children}</main>

      {(s.modal === 'login' || s.modal === 'register') && <AuthModal mode={s.modal} />}
      {s.modal === 'wallet' && s.user && <WalletModal />}
      <div className="toasts" role="status" aria-live="polite">
        {s.toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>
        ))}
      </div>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
