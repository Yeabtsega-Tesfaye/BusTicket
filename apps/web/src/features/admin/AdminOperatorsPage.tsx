import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import type {
  OperatorProfile,
  OperatorStatus,
  PaginationMeta,
} from '../../api/types';

export function AdminOperatorsPage() {
  const [operators, setOperators] = useState<OperatorProfile[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadOperators = useCallback(async () => {
    try {
      const res = await apiRequest<{
        data: OperatorProfile[];
        pagination: PaginationMeta;
      }>('/admin/operators', {
        query: {
          limit: 100,
          status: statusFilter || undefined,
        },
      });
      setOperators(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load operators.');
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadOperators();
  }, [loadOperators]);

  const reviewOperator = async (
    op: OperatorProfile,
    decision: 'APPROVE' | 'REJECT',
  ) => {
    let rejectionReason: string | undefined;
    if (decision === 'REJECT') {
      const input = window.prompt('Enter mandatory rejection reason:');
      if (!input || input.trim().length < 3) return;
      rejectionReason = input.trim();
    }
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/admin/operators/${op.id}/review`, {
        method: 'POST',
        body: { decision, rejectionReason },
      });
      setNotice(`Operator ${op.legalName} reviewed (${decision}).`);
      await loadOperators();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed.');
    }
  };

  const toggleStatus = async (
    op: OperatorProfile,
    nextStatus: Extract<OperatorStatus, 'APPROVED' | 'SUSPENDED'>,
  ) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/admin/operators/${op.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setNotice(`Operator ${op.legalName} status updated to ${nextStatus}.`);
      await loadOperators();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  return (
    <section className="portal-card" aria-labelledby="admin-ops-heading">
      <div className="section-header">
        <h1 id="admin-ops-heading">Bus Operator Governance</h1>
        <div className="form-field">
          <label htmlFor="admin-op-filter">Filter Status</label>
          <select
            id="admin-op-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
            <option value="APPROVED">APPROVED</option>
            <option value="SUSPENDED">SUSPENDED</option>
            <option value="REJECTED">REJECTED</option>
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
              <th>Legal Name</th>
              <th>License</th>
              <th>Contact</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {operators.map((op) => (
              <tr key={op.id}>
                <td>{op.legalName}</td>
                <td>{op.licenseNumber}</td>
                <td>
                  <div>{op.contactEmail}</div>
                  <div>{op.contactPhone}</div>
                </td>
                <td>
                  <span
                    className={
                      op.status === 'APPROVED'
                        ? 'badge badge-green'
                        : op.status === 'PENDING_APPROVAL'
                          ? 'badge badge-amber'
                          : 'badge badge-red'
                    }
                  >
                    {op.status}
                  </span>
                </td>
                <td className="row-actions">
                  {op.status === 'PENDING_APPROVAL' && (
                    <>
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => void reviewOperator(op, 'APPROVE')}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="btn-danger btn-sm"
                        onClick={() => void reviewOperator(op, 'REJECT')}
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {op.status === 'APPROVED' && (
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      onClick={() => void toggleStatus(op, 'SUSPENDED')}
                    >
                      Suspend
                    </button>
                  )}
                  {op.status === 'SUSPENDED' && (
                    <button
                      type="button"
                      className="btn-success btn-sm"
                      onClick={() => void toggleStatus(op, 'APPROVED')}
                    >
                      Reactivate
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
