import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';

function PortalOverview({
  title,
  roleLabel,
  summary,
}: {
  title: string;
  roleLabel: string;
  summary: string;
}) {
  return (
    <section className="portal-card" aria-labelledby="portal-heading">
      <p className="portal-badge">{roleLabel}</p>
      <h1 id="portal-heading">{title}</h1>
      <p>{summary}</p>
      <p className="portal-note">
        Slice 0 scaffold ready. Authentication, RBAC, and domain modules will be
        wired in Slices 1–8.
      </p>
    </section>
  );
}

/**
 * Root React Router shell partitioning Operator PWA and System Admin web portals.
 */
export function App() {
  const location = useLocation();
  const isOperator = location.pathname.startsWith('/operator');
  const isAdmin = location.pathname.startsWith('/admin');

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <header className="top-bar">
        <div className="brand">BusTicket Ethiopia</div>
        <nav aria-label="Portal Navigation" className="portal-nav">
          <Link
            to="/operator"
            aria-current={isOperator ? 'page' : undefined}
            className={isOperator ? 'nav-link active' : 'nav-link'}
          >
            Operator Portal (PWA)
          </Link>
          <Link
            to="/admin"
            aria-current={isAdmin ? 'page' : undefined}
            className={isAdmin ? 'nav-link active' : 'nav-link'}
          >
            Administrator Portal
          </Link>
        </nav>
      </header>

      <main id="main-content" className="main-area" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Navigate to="/operator" replace />} />
          <Route
            path="/operator/*"
            element={
              <PortalOverview
                roleLabel="OPERATOR_MANAGER / OPERATOR_STAFF"
                title="Operator Web Dashboard & Offline QR Scanner"
                summary="Manage buses, direct routes, scheduled trips, staff trip assignments, offline boarding manifests, and sync conflict resolution."
              />
            }
          />
          <Route
            path="/admin/*"
            element={
              <PortalOverview
                roleLabel="SYSTEM_ADMIN"
                title="System Administrator Governance Portal"
                summary="Approve bus operators, standardize bilingual Ethiopian locations, manage platform policies, oversee reconciliations, and inspect audit logs."
              />
            }
          />
        </Routes>
      </main>
    </div>
  );
}
