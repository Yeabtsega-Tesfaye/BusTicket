import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiDownloadFile, apiRequest } from '../../api/client';
import type {
  FinancialReportSummary,
  PaginationMeta,
  TripSummary,
} from '../../api/types';

function currentEatToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Addis_Ababa',
  }).format(new Date());
}

export function OperatorReportsPage() {
  const [fromDate, setFromDate] = useState(currentEatToday);
  const [toDate, setToDate] = useState(currentEatToday);
  const [tripId, setTripId] = useState('');
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [summary, setSummary] = useState<FinancialReportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTrips = useCallback(async () => {
    try {
      const res = await apiRequest<{
        data: TripSummary[];
        pagination: PaginationMeta;
      }>('/operator/trips', { query: { limit: 50 } });
      setTrips(res.data);
    } catch {
      // Ignore optional dropdown failure
    }
  }, []);

  const fetchSummary = useCallback(async () => {
    setError(null);
    try {
      const data = await apiRequest<FinancialReportSummary>(
        '/operator/reports/summary',
        {
          query: {
            fromDate,
            toDate,
            tripId: tripId || undefined,
          },
        },
      );
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch report.');
    }
  }, [fromDate, toDate, tripId]);

  useEffect(() => {
    void loadTrips();
    void fetchSummary();
  }, [fetchSummary, loadTrips]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void fetchSummary();
  };

  const handleExport = async (
    reportType: 'REVENUE_SUMMARY' | 'TRIP_MANIFEST',
    format: 'csv' | 'pdf',
  ) => {
    setError(null);
    try {
      await apiDownloadFile(
        '/operator/reports/export',
        {
          reportType,
          format,
          ...(reportType === 'REVENUE_SUMMARY'
            ? { fromDate, toDate, tripId: tripId || undefined }
            : { tripId }),
        },
        `${reportType.toLowerCase()}.${format}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  return (
    <section className="portal-card" aria-labelledby="op-reports-heading">
      <p className="portal-badge">TRANSACTION-BACKED REPORTING (BR-071)</p>
      <h1 id="op-reports-heading">Financial &amp; Operational Reports</h1>

      {error && (
        <div role="alert" className="alert-banner alert-danger">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="grid-form"
        style={{ marginBottom: '1.25rem' }}
      >
        <div className="form-field">
          <label htmlFor="rep-from">From Date (EAT)</label>
          <input
            id="rep-from"
            type="date"
            required
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label htmlFor="rep-to">To Date (EAT)</label>
          <input
            id="rep-to"
            type="date"
            required
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label htmlFor="rep-trip">Optional Trip Filter / Manifest</label>
          <select
            id="rep-trip"
            value={tripId}
            onChange={(e) => setTripId(e.target.value)}
          >
            <option value="">All Operator Trips</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.origin.nameEn} -&gt; {t.destination.nameEn} ({t.departureTimeEat})
              </option>
            ))}
          </select>
        </div>
        <div>
          <button type="submit" className="btn-primary">
            Refresh Summary
          </button>
        </div>
      </form>

      {summary && (
        <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
          <div className="kpi-card">
            <p className="kpi-label">Gross Revenue (ETB)</p>
            <p className="kpi-value">{summary.grossRevenueEtb.toFixed(2)}</p>
          </div>
          <div className="kpi-card">
            <p className="kpi-label">Completed Refunds (ETB)</p>
            <p className="kpi-value">{summary.completedRefundsEtb.toFixed(2)}</p>
          </div>
          <div className="kpi-card">
            <p className="kpi-label">Net Revenue (ETB)</p>
            <p className="kpi-value">{summary.netRevenueEtb.toFixed(2)}</p>
          </div>
          <div className="kpi-card">
            <p className="kpi-label">Occupancy %</p>
            <p className="kpi-value">
              {summary.averageOccupancyPercent.toFixed(1)}%
            </p>
          </div>
          <div className="kpi-card">
            <p className="kpi-label">Confirmed / Cancelled</p>
            <p className="kpi-value">
              {summary.confirmedBookings} / {summary.cancelledBookings}
            </p>
          </div>
        </div>
      )}

      <div className="row-actions">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void handleExport('REVENUE_SUMMARY', 'csv')}
        >
          Export Revenue CSV
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void handleExport('REVENUE_SUMMARY', 'pdf')}
        >
          Export Revenue PDF
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={!tripId}
          onClick={() => void handleExport('TRIP_MANIFEST', 'csv')}
        >
          Export Selected Trip Manifest CSV
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={!tripId}
          onClick={() => void handleExport('TRIP_MANIFEST', 'pdf')}
        >
          Export Selected Trip Manifest PDF
        </button>
      </div>
    </section>
  );
}
