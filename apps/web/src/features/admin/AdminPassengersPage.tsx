import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import type { AdminPassengerProfile, PaginationMeta } from '../../api/types';

export function AdminPassengersPage() {
  const [passengers, setPassengers] = useState<AdminPassengerProfile[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPassengers = useCallback(async () => {
    try {
      const res = await apiRequest<{
        data: AdminPassengerProfile[];
        pagination: PaginationMeta;
      }>('/admin/passengers', {
        query: {
          limit: 50,
          query: query.trim() || undefined,
          status: statusFilter || undefined,
        },
      });
      setPassengers(res.data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load passengers.',
      );
    }
  }, [query, statusFilter]);

  useEffect(() => {
    void loadPassengers();
  }, [loadPassengers]);

  const toggleStatus = async (
    pax: AdminPassengerProfile,
    nextStatus: 'ACTIVE' | 'SUSPENDED',
  ) => {
    const reason = window.prompt(
      `Enter mandatory moderation reason (${nextStatus}, min 5 chars):`,
    );
    if (!reason || reason.trim().length < 5) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/admin/passengers/${pax.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, reason: reason.trim() },
      });
      setNotice(`Passenger ${pax.fullName} updated to ${nextStatus}.`);
      await loadPassengers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation failed.');
    }
  };

  return (
    <section className="portal-card" aria-labelledby="admin-pax-heading">
      <div className="section-header">
        <h1 id="admin-pax-heading">Passenger Directory &amp; Moderation</h1>
        <div className="row-actions">
          <div className="form-field">
            <label htmlFor="pax-search">Search Name/Email/Phone</label>
            <input
              id="pax-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="pax-status">Status</label>
            <select
              id="pax-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
            </select>
          </div>
        </div>
      </div>

      {notice && (
        <div role="status" className="alert-banner alert-success">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="alert-banner alert-danger">
          {error}
        </div>
      )}

      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Full Name</th>
              <th>Email</th>
              <th>Phone</th>
              <th>Lang</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {passengers.map((p) => (
              <tr key={p.id}>
                <td>{p.fullName}</td>
                <td>{p.email ?? '—'}</td>
                <td>{p.phone ?? '—'}</td>
                <td>{p.preferredLanguage}</td>
                <td>
                  <span
                    className={
                      p.status === 'ACTIVE'
                        ? 'badge badge-green'
                        : 'badge badge-red'
                    }
                  >
                    {p.status}
                  </span>
                </td>
                <td>
                  {p.status === 'SUSPENDED' ? (
                    <button
                      type="button"
                      className="btn-success btn-sm"
                      onClick={() => void toggleStatus(p, 'ACTIVE')}
                    >
                      Reactivate
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      onClick={() => void toggleStatus(p, 'SUSPENDED')}
                    >
                      Suspend
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
