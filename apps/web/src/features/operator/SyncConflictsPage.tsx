import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';
import type {
  ConflictResolutionOutcome,
  PaginationMeta,
  SyncConflictRecord,
} from '../../api/types';

export function SyncConflictsPage() {
  const [conflicts, setConflicts] = useState<SyncConflictRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED'>(
    'OPEN',
  );
  const [resolving, setResolving] = useState<SyncConflictRecord | null>(null);
  const [outcome, setOutcome] = useState<ConflictResolutionOutcome>(
    'ACCEPTED_OPERATIONAL_ERROR',
  );
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadConflicts = useCallback(async () => {
    setError(null);
    try {
      const res = await apiRequest<{
        data: SyncConflictRecord[];
        pagination: PaginationMeta;
      }>('/operator/sync-conflicts', {
        query: {
          limit: 50,
          status: statusFilter === 'ALL' ? undefined : statusFilter,
        },
      });
      setConflicts(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conflicts.');
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadConflicts();
  }, [loadConflicts]);

  const handleResolve = async (e: FormEvent) => {
    e.preventDefault();
    if (!resolving) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/operator/sync-conflicts/${resolving.id}/resolve`, {
        method: 'PATCH',
        body: {
          resolutionOutcome: outcome,
          resolutionNote: note.trim(),
        },
      });
      setNotice(`Conflict for ${resolving.ticketId} resolved and audited.`);
      setResolving(null);
      setNote('');
      await loadConflicts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resolution failed.');
    }
  };

  return (
    <>
      <section className="portal-card" aria-labelledby="conflicts-heading">
        <div className="section-header">
          <div>
            <p className="portal-badge">FIRST-TIMESTAMP-WINS (OD-008)</p>
            <h1 id="conflicts-heading">Offline Sync Conflict Resolution</h1>
          </div>
          <div className="form-field">
            <label htmlFor="conflict-filter">Filter Status</label>
            <select
              id="conflict-filter"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | 'OPEN' | 'RESOLVED')
              }
            >
              <option value="OPEN">OPEN</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="ALL">ALL</option>
            </select>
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
                <th>Conflict Type</th>
                <th>Ticket &amp; Passenger</th>
                <th>Primary Scan</th>
                <th>Conflicting Scan</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {conflicts.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span className="badge badge-red">{item.conflictType}</span>
                  </td>
                  <td>
                    <strong>{item.ticketId}</strong>
                    <div>
                      {item.travelerName} (Seat {item.seatLabel})
                    </div>
                  </td>
                  <td>
                    <code>{JSON.stringify(item.primaryScan)}</code>
                  </td>
                  <td>
                    <code>{JSON.stringify(item.conflictingScan)}</code>
                  </td>
                  <td>
                    <span
                      className={
                        item.status === 'OPEN'
                          ? 'badge badge-amber'
                          : 'badge badge-green'
                      }
                    >
                      {item.status}
                    </span>
                  </td>
                  <td>
                    {item.status === 'OPEN' ? (
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => setResolving(item)}
                      >
                        Resolve
                      </button>
                    ) : (
                      <span>{item.resolutionOutcome}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {resolving && (
        <section className="portal-card" aria-labelledby="resolve-form-heading">
          <h2 id="resolve-form-heading">
            Resolve Conflict: {resolving.ticketId} ({resolving.conflictType})
          </h2>
          <form onSubmit={(e) => void handleResolve(e)} className="stack-form">
            <div className="form-field">
              <label htmlFor="res-outcome">Resolution Outcome</label>
              <select
                id="res-outcome"
                value={outcome}
                onChange={(e) =>
                  setOutcome(e.target.value as ConflictResolutionOutcome)
                }
              >
                <option value="ACCEPTED_OPERATIONAL_ERROR">
                  ACCEPTED_OPERATIONAL_ERROR
                </option>
                <option value="FLAGGED_UNAUTHORIZED_BOARDING">
                  FLAGGED_UNAUTHORIZED_BOARDING
                </option>
                <option value="CONFIRMED_CANCELLED_BOARDING">
                  CONFIRMED_CANCELLED_BOARDING
                </option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="res-note">
                Mandatory Audit Note (min 5 chars)
              </label>
              <textarea
                id="res-note"
                rows={3}
                minLength={5}
                required
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <div className="row-actions">
              <button type="submit" className="btn-primary">
                Close Conflict &amp; Write Audit Log
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setResolving(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
