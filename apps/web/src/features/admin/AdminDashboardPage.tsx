import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';
import type {
  AdminDashboardOverview,
  FinancialReportSummary,
  OperatorProfile,
  PaginationMeta,
} from '../../api/types';
import { ChangePasswordCard } from '../../components/ChangePasswordCard';

function todayEat(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Addis_Ababa',
  }).format(new Date());
}

export function AdminDashboardPage() {
  const [overview, setOverview] = useState<AdminDashboardOverview | null>(null);
  const [operators, setOperators] = useState<OperatorProfile[]>([]);
  const [fromDate, setFromDate] = useState(todayEat);
  const [toDate, setToDate] = useState(todayEat);
  const [operatorId, setOperatorId] = useState('');
  const [report, setReport] = useState<FinancialReportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOverviewAndOps = useCallback(async () => {
    try {
      const [ov, ops] = await Promise.all([
        apiRequest<AdminDashboardOverview>('/admin/dashboard/overview'),
        apiRequest<{ data: OperatorProfile[]; pagination: PaginationMeta }>(
          '/admin/operators',
          { query: { limit: 100 } },
        ),
      ]);
      setOverview(ov);
      setOperators(ops.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load KPIs.');
    }
  }, []);

  const loadReport = useCallback(async () => {
    setError(null);
    try {
      const res = await apiRequest<FinancialReportSummary>(
        '/admin/reports/platform',
        {
          query: {
            fromDate,
            toDate,
            operatorId: operatorId || undefined,
          },
        },
      );
      setReport(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load platform report.',
      );
    }
  }, [fromDate, operatorId, toDate]);

  useEffect(() => {
    void loadOverviewAndOps();
    void loadReport();
  }, [loadOverviewAndOps, loadReport]);

  const handleReportSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadReport();
  };

  return (
    <>
      <section className="portal-card" aria-labelledby="admin-dash-heading">
        <p className="portal-badge">PLATFORM GOVERNANCE OVERVIEW</p>
        <h1 id="admin-dash-heading">System Administrator Dashboard</h1>

        {error && (
          <div role="alert" className="alert-banner alert-danger">
            {error}
          </div>
        )}

        {overview && (
          <div className="kpi-grid">
            <div className="kpi-card">
              <p className="kpi-label">Pending Operator Approvals</p>
              <p className="kpi-value">{overview.pendingOperatorApprovals}</p>
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Active Operators</p>
              <p className="kpi-value">{overview.activeOperators}</p>
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Today Published Trips</p>
              <p className="kpi-value">{overview.todayPublishedTrips}</p>
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Reconciliation Required</p>
              <p className="kpi-value">{overview.reconciliationRequiredCount}</p>
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Open Sync Conflicts</p>
              <p className="kpi-value">{overview.openSyncConflictsCount}</p>
            </div>
          </div>
        )}
      </section>

      <section className="portal-card" aria-labelledby="platform-rep-heading">
        <h2 id="platform-rep-heading">Platform Financial Summary</h2>
        <form
          onSubmit={handleReportSubmit}
          className="grid-form"
          style={{ marginBottom: '1.25rem' }}
        >
          <div className="form-field">
            <label htmlFor="plat-from">From Date (EAT)</label>
            <input
              id="plat-from"
              type="date"
              required
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="plat-to">To Date (EAT)</label>
            <input
              id="plat-to"
              type="date"
              required
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="plat-op">Optional Operator Filter</label>
            <select
              id="plat-op"
              value={operatorId}
              onChange={(e) => setOperatorId(e.target.value)}
            >
              <option value="">All Bus Operators</option>
              {operators.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.legalName} ({op.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <button type="submit" className="btn-primary">
              Compute Platform Report
            </button>
          </div>
        </form>

        {report && (
          <div className="kpi-grid">
            <div className="kpi-card">
              <p className="kpi-label">Gross Revenue (ETB)</p>
              <p className="kpi-value">{report.grossRevenueEtb.toFixed(2)}</p>
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Completed Refunds (ETB)</p>
              <p className="kpi-value">{report.completedRefundsEtb.toFixed(2)}</p>
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Net Revenue (ETB)</p>
              <p className="kpi-value">{report.netRevenueEtb.toFixed(2)}</p>
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Confirmed / Cancelled Bookings</p>
              <p className="kpi-value">
                {report.confirmedBookings} / {report.cancelledBookings}
              </p>
            </div>
          </div>
        )}
      </section>

      <ChangePasswordCard />
    </>
  );
}
