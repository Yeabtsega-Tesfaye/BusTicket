import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import type {
  AdminTransactionRecord,
  PaginationMeta,
  RefundRecord,
} from '../../api/types';

export function AdminTransactionsPage() {
  const [transactions, setTransactions] = useState<AdminTransactionRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTransactions = useCallback(async () => {
    try {
      const res = await apiRequest<{
        data: AdminTransactionRecord[];
        pagination: PaginationMeta;
      }>('/admin/transactions', {
        query: {
          limit: 50,
          status: statusFilter || undefined,
        },
      });
      setTransactions(res.data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load transactions.',
      );
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadTransactions();
  }, [loadTransactions]);

  const completeRefund = async (refund: RefundRecord) => {
    const ref = window.prompt(
      'Enter Chapa/Bank disbursement reference (min 3 chars):',
    );
    if (!ref || ref.trim().length < 3) return;
    const note = window.prompt('Optional settlement note:') ?? undefined;

    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/admin/refunds/${refund.id}/complete`, {
        method: 'POST',
        body: {
          disbursementReference: ref.trim(),
          note: note?.trim() || undefined,
        },
      });
      setNotice(
        `Refund ${refund.id} settled (${refund.refundAmountEtb.toFixed(2)} ETB).`,
      );
      await loadTransactions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refund completion failed.');
    }
  };

  return (
    <section className="portal-card" aria-labelledby="admin-tx-heading">
      <div className="section-header">
        <h1 id="admin-tx-heading">
          Cross-Operator Transactions &amp; Refund Settlement
        </h1>
        <div className="form-field">
          <label htmlFor="tx-status-filter">Payment Status</label>
          <select
            id="tx-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="RECONCILIATION_REQUIRED">
              RECONCILIATION_REQUIRED
            </option>
            <option value="SUCCESSFUL">SUCCESSFUL</option>
            <option value="PARTIALLY_REFUNDED">PARTIALLY_REFUNDED</option>
            <option value="REFUNDED">REFUNDED</option>
            <option value="PENDING">PENDING</option>
            <option value="FAILED">FAILED</option>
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
              <th>Tx Ref</th>
              <th>Amount (ETB)</th>
              <th>Payment / Booking</th>
              <th>Refund Queue</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => (
              <tr key={tx.paymentId}>
                <td>
                  <code>{tx.txRef}</code>
                  <div className="muted-text">{tx.createdAtUtc}</div>
                </td>
                <td>{tx.amountEtb.toFixed(2)}</td>
                <td>
                  <span
                    className={
                      tx.paymentStatus === 'RECONCILIATION_REQUIRED'
                        ? 'badge badge-red'
                        : 'badge'
                    }
                  >
                    {tx.paymentStatus}
                  </span>
                  <div className="muted-text">Booking: {tx.bookingStatus}</div>
                </td>
                <td>
                  {tx.refunds.length === 0
                    ? '—'
                    : tx.refunds.map((rf) => (
                        <div key={rf.id} className="row-actions">
                          <span>
                            {rf.refundAmountEtb.toFixed(2)} ETB ({rf.refundPercentage}%) —{' '}
                            <strong>{rf.status}</strong>
                          </span>
                          {(rf.status === 'PENDING' || rf.status === 'FAILED') && (
                            <button
                              type="button"
                              className="btn-primary btn-sm"
                              onClick={() => void completeRefund(rf)}
                            >
                              Complete Refund
                            </button>
                          )}
                        </div>
                      ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
