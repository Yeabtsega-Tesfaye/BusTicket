import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';
import type { AuditLogEntry, PaginationMeta } from '../../api/types';

export function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [actionType, setActionType] = useState('');
  const [operatorId, setOperatorId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setError(null);
    try {
      const res = await apiRequest<{
        data: AuditLogEntry[];
        pagination: PaginationMeta;
      }>('/admin/audit-logs', {
        query: {
          limit: 50,
          actionType: actionType.trim() || undefined,
          operatorId: operatorId.trim() || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        },
      });
      setLogs(res.data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to query audit logs.',
      );
    }
  }, [actionType, fromDate, operatorId, toDate]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleFilter = (e: FormEvent) => {
    e.preventDefault();
    void loadLogs();
  };

  return (
    <section className="portal-card" aria-labelledby="audit-heading">
      <p className="portal-badge">APPEND-ONLY IMMUTABLE LEDGER (FR-102)</p>
      <h1 id="audit-heading">Immutable Audit Logs</h1>

      {error && (
        <div role="alert" className="alert-banner alert-danger">
          {error}
        </div>
      )}

      <form
        onSubmit={handleFilter}
        className="grid-form"
        style={{ marginBottom: '1.25rem' }}
      >
        <div className="form-field">
          <label htmlFor="aud-action">Action Type</label>
          <input
            id="aud-action"
            value={actionType}
            onChange={(e) => setActionType(e.target.value)}
            placeholder="OPERATOR_APPROVED"
          />
        </div>
        <div className="form-field">
          <label htmlFor="aud-op">Operator UUID</label>
          <input
            id="aud-op"
            value={operatorId}
            onChange={(e) => setOperatorId(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label htmlFor="aud-from">From Date</label>
          <input
            id="aud-from"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label htmlFor="aud-to">To Date</label>
          <input
            id="aud-to"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>
        <div>
          <button type="submit" className="btn-primary">
            Search Logs
          </button>
        </div>
      </form>

      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Timestamp (UTC)</th>
              <th>Action</th>
              <th>Actor</th>
              <th>Target</th>
              <th>Metadata</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((entry) => (
              <tr key={entry.id}>
                <td>{entry.timestampUtc}</td>
                <td>
                  <strong>{entry.actionType}</strong>
                </td>
                <td>
                  {entry.actorRole ?? 'SYSTEM'}
                  {entry.actorId ? ` (${entry.actorId.slice(0, 8)}...)` : ''}
                </td>
                <td>
                  {entry.targetEntityType}
                  {entry.targetEntityId
                    ? ` (${entry.targetEntityId.slice(0, 8)}...)`
                    : ''}
                </td>
                <td>
                  <code>{JSON.stringify(entry.metadata)}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
