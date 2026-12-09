import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';
import type { PlatformPolicies } from '../../api/types';

export function AdminPoliciesPage() {
  const [policy, setPolicy] = useState<PlatformPolicies | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPolicy = useCallback(async () => {
    try {
      const res = await apiRequest<PlatformPolicies>('/admin/policies');
      setPolicy(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load policies.');
    }
  }, []);

  useEffect(() => {
    void loadPolicy();
  }, [loadPolicy]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!policy) return;
    setError(null);
    setNotice(null);
    if (policy.fullRefundHours < policy.cancellationDeadlineHours) {
      setError(
        'fullRefundHours must be greater than or equal to cancellationDeadlineHours.',
      );
      return;
    }
    try {
      const updated = await apiRequest<PlatformPolicies>('/admin/policies', {
        method: 'PATCH',
        body: policy,
      });
      setPolicy(updated);
      setNotice('Platform policies updated and logged to immutable audit trail.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  return (
    <section className="portal-card" aria-labelledby="policies-heading">
      <h1 id="policies-heading">Platform Policy Configuration</h1>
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

      {policy && (
        <form onSubmit={(e) => void handleSave(e)} className="grid-form">
          <div className="form-field">
            <label htmlFor="pol-hold">Seat Hold Duration (min 1..60)</label>
            <input
              id="pol-hold"
              type="number"
              min={1}
              max={60}
              required
              value={policy.seatHoldDurationMinutes}
              onChange={(e) =>
                setPolicy({
                  ...policy,
                  seatHoldDurationMinutes: Number(e.target.value),
                })
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="pol-max-pax">Max Passengers / Booking (1..5)</label>
            <input
              id="pol-max-pax"
              type="number"
              min={1}
              max={5}
              required
              value={policy.maxPassengersPerBooking}
              onChange={(e) =>
                setPolicy({
                  ...policy,
                  maxPassengersPerBooking: Number(e.target.value),
                })
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="pol-cutoff">Booking Cutoff Minutes (15..360)</label>
            <input
              id="pol-cutoff"
              type="number"
              min={15}
              max={360}
              required
              value={policy.bookingCutoffMinutes}
              onChange={(e) =>
                setPolicy({
                  ...policy,
                  bookingCutoffMinutes: Number(e.target.value),
                })
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="pol-cancel-hrs">
              Cancellation Deadline Hours (1..168)
            </label>
            <input
              id="pol-cancel-hrs"
              type="number"
              min={1}
              max={168}
              required
              value={policy.cancellationDeadlineHours}
              onChange={(e) =>
                setPolicy({
                  ...policy,
                  cancellationDeadlineHours: Number(e.target.value),
                })
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="pol-full-hrs">Full Refund Hours (1..336)</label>
            <input
              id="pol-full-hrs"
              type="number"
              min={1}
              max={336}
              required
              value={policy.fullRefundHours}
              onChange={(e) =>
                setPolicy({ ...policy, fullRefundHours: Number(e.target.value) })
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="pol-partial-pct">
              Partial Refund Percent (0..100)
            </label>
            <input
              id="pol-partial-pct"
              type="number"
              min={0}
              max={100}
              required
              value={policy.partialRefundPercent}
              onChange={(e) =>
                setPolicy({
                  ...policy,
                  partialRefundPercent: Number(e.target.value),
                })
              }
            />
          </div>
          <div className="full-span">
            <button type="submit" className="btn-primary">
              Save Policy Parameters
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
