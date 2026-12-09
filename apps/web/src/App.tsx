import { Navigate, Route, Routes } from 'react-router-dom';
import type { UserRole } from './api/types';
import { useAuth } from './auth/authContextStore';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterOperatorPage,
} from './components/AuthPages';
import { PortalLayout } from './components/PortalLayout';
import { AdminAuditLogsPage } from './features/admin/AdminAuditLogsPage';
import { AdminDashboardPage } from './features/admin/AdminDashboardPage';
import { AdminLocationsPage } from './features/admin/AdminLocationsPage';
import { AdminOperatorsPage } from './features/admin/AdminOperatorsPage';
import { AdminPassengersPage } from './features/admin/AdminPassengersPage';
import { AdminPoliciesPage } from './features/admin/AdminPoliciesPage';
import { AdminTransactionsPage } from './features/admin/AdminTransactionsPage';
import { AdminUsersPage } from './features/admin/AdminUsersPage';
import { FleetBusesPage } from './features/operator/FleetBusesPage';
import { OperatorOverviewPage } from './features/operator/OperatorOverviewPage';
import { OperatorReportsPage } from './features/operator/OperatorReportsPage';
import { RoutesPage } from './features/operator/RoutesPage';
import { ScannerPage } from './features/operator/ScannerPage';
import { StaffPage } from './features/operator/StaffPage';
import { SyncConflictsPage } from './features/operator/SyncConflictsPage';
import { TripsPage } from './features/operator/TripsPage';

function homeRouteForRole(role: UserRole | undefined): string {
  if (role === 'SYSTEM_ADMIN') return '/admin';
  if (role === 'OPERATOR_STAFF') return '/operator/scanner';
  if (role === 'OPERATOR_MANAGER') return '/operator';
  return '/login';
}

function OperatorShell() {
  const { session } = useAuth();
  if (!session) {
    return <Navigate to="/login" replace />;
  }
  if (
    session.user.role !== 'OPERATOR_MANAGER' &&
    session.user.role !== 'OPERATOR_STAFF'
  ) {
    return <Navigate to={homeRouteForRole(session.user.role)} replace />;
  }

  const isManager = session.user.role === 'OPERATOR_MANAGER';
  const navItems = isManager
    ? [
        { to: '/operator', label: 'Overview' },
        { to: '/operator/buses', label: 'Fleet & Seats' },
        { to: '/operator/routes', label: 'Routes' },
        { to: '/operator/trips', label: 'Trips & Manifests' },
        { to: '/operator/staff', label: 'Staff' },
        { to: '/operator/scanner', label: 'QR Scanner (PWA)' },
        { to: '/operator/conflicts', label: 'Sync Conflicts' },
        { to: '/operator/reports', label: 'Reports' },
      ]
    : [{ to: '/operator/scanner', label: 'QR Scanner (PWA)' }];

  return (
    <PortalLayout
      title={isManager ? 'Operator Manager' : 'Operator Staff (PWA)'}
      navItems={navItems}
    >
      <Routes>
        <Route
          index
          element={
            isManager ? (
              <OperatorOverviewPage />
            ) : (
              <Navigate to="/operator/scanner" replace />
            )
          }
        />
        <Route path="scanner" element={<ScannerPage />} />
        {isManager && (
          <>
            <Route path="buses" element={<FleetBusesPage />} />
            <Route path="routes" element={<RoutesPage />} />
            <Route path="trips" element={<TripsPage />} />
            <Route path="staff" element={<StaffPage />} />
            <Route path="conflicts" element={<SyncConflictsPage />} />
            <Route path="reports" element={<OperatorReportsPage />} />
          </>
        )}
        <Route
          path="*"
          element={<Navigate to={homeRouteForRole(session.user.role)} replace />}
        />
      </Routes>
    </PortalLayout>
  );
}

function AdminShell() {
  const { session } = useAuth();
  if (!session) {
    return <Navigate to="/login" replace />;
  }
  if (session.user.role !== 'SYSTEM_ADMIN') {
    return <Navigate to={homeRouteForRole(session.user.role)} replace />;
  }

  const navItems = [
    { to: '/admin', label: 'Dashboard' },
    { to: '/admin/operators', label: 'Operators' },
    { to: '/admin/locations', label: 'Locations' },
    { to: '/admin/passengers', label: 'Passengers' },
    { to: '/admin/transactions', label: 'Transactions & Refunds' },
    { to: '/admin/policies', label: 'Policies' },
    { to: '/admin/users', label: 'Admin Users' },
    { to: '/admin/audit-logs', label: 'Audit Logs' },
  ];

  return (
    <PortalLayout title="System Administrator" navItems={navItems}>
      <Routes>
        <Route index element={<AdminDashboardPage />} />
        <Route path="operators" element={<AdminOperatorsPage />} />
        <Route path="locations" element={<AdminLocationsPage />} />
        <Route path="passengers" element={<AdminPassengersPage />} />
        <Route path="transactions" element={<AdminTransactionsPage />} />
        <Route path="policies" element={<AdminPoliciesPage />} />
        <Route path="users" element={<AdminUsersPage />} />
        <Route path="audit-logs" element={<AdminAuditLogsPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </PortalLayout>
  );
}

/**
 * Root router partitioning Public Auth, Operator PWA Dashboard, and System Admin Dashboard.
 */
export function App() {
  const { session } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/register-operator" element={<RegisterOperatorPage />} />
      <Route path="/operator/*" element={<OperatorShell />} />
      <Route path="/admin/*" element={<AdminShell />} />
      <Route
        path="/"
        element={<Navigate to={homeRouteForRole(session?.user.role)} replace />}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
