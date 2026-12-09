import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/authContextStore';

interface NavLinkItem {
  to: string;
  label: string;
}

export function PortalLayout({
  title,
  navItems,
  children,
}: {
  title: string;
  navItems: NavLinkItem[];
  children: ReactNode;
}) {
  const {
    session,
    operatorProfile,
    pendingSyncCount,
    isOnline,
    sessionExpiredNotice,
    requestLogout,
    logoutPromptOpen,
    cancelLogoutPrompt,
    confirmForcedLogout,
    syncNowFromBanner,
    dismissExpiredNotice,
  } = useAuth();
  const location = useLocation();
  const [syncError, setSyncError] = useState<string | null>(null);
  const [clearAlso, setClearAlso] = useState(false);

  const handleBannerSync = async () => {
    setSyncError(null);
    try {
      await syncNowFromBanner();
    } catch (error) {
      setSyncError(
        error instanceof Error
          ? error.message
          : 'Failed to synchronize offline records.',
      );
    }
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <header className="top-bar">
        <div className="top-bar-brand-group">
          <div className="brand">BusTicket Ethiopia</div>
          <span className="role-pill">{title}</span>
        </div>

        <nav aria-label="Portal Navigation" className="portal-nav">
          {navItems.map((item) => {
            const active =
              location.pathname === item.to ||
              (item.to !== '/operator' &&
                item.to !== '/admin' &&
                location.pathname.startsWith(item.to));
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={active ? 'nav-link active' : 'nav-link'}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="top-bar-actions">
          <span
            className={isOnline ? 'status-chip status-online' : 'status-chip status-offline'}
            aria-live="polite"
          >
            {isOnline ? 'Online' : 'Offline Mode'}
          </span>

          {pendingSyncCount > 0 && (
            <button
              type="button"
              className="status-chip status-warning"
              onClick={() => void handleBannerSync()}
              title="Click to sync offline verification records"
            >
              Pending Sync: {pendingSyncCount}
            </button>
          )}

          {session && (
            <div className="user-controls">
              <span className="user-label">{session.user.fullName}</span>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={requestLogout}
              >
                Logout
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="banners-container">
        {sessionExpiredNotice && (
          <div role="alert" className="alert-banner alert-warning">
            <span>
              Your session expired while offline. Sign in again to resume syncing
              — all {pendingSyncCount} local scan log(s) remain safely stored in
              IndexedDB.
            </span>
            <div className="alert-actions">
              <Link className="btn-primary btn-sm" to="/login">
                Re-authenticate
              </Link>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={dismissExpiredNotice}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {operatorProfile?.status === 'SUSPENDED' && (
          <div role="alert" className="alert-banner alert-danger">
            <strong>Operator Account Suspended (BR-008):</strong> Creating or
            publishing new trips, buses, and routes is disabled. Pre-confirmed
            boarding verification, manifests, and conflict resolution remain
            active.
          </div>
        )}

        {syncError && (
          <div role="alert" className="alert-banner alert-danger">
            <span>{syncError}</span>
          </div>
        )}
      </div>

      <main id="main-content" className="main-area" tabIndex={-1}>
        {children}
      </main>

      {logoutPromptOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-guard-title"
        >
          <div className="modal-card">
            <h2 id="logout-guard-title">Unsynchronized Offline Scans Detected</h2>
            <p>
              You currently have <strong>{pendingSyncCount}</strong> offline ticket
              verification record(s) with <code>PENDING_SYNC</code> status stored
              on this device. Sync before signing out so boarding logs are not
              delayed or stranded.
            </p>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={clearAlso}
                onChange={(e) => setClearAlso(e.target.checked)}
              />
              <span>Also erase local IndexedDB manifests and pending logs</span>
            </label>

            <div className="modal-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={!isOnline}
                onClick={() => void handleBannerSync()}
              >
                Sync Now ({pendingSyncCount})
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={() => void confirmForcedLogout(clearAlso)}
              >
                Confirm Logout Anyway
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setClearAlso(false);
                  cancelLogoutPrompt();
                }}
              >
                Stay Signed In
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
