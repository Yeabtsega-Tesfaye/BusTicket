import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';
import type {
  BusItem,
  DirectRouteItem,
  PaginationMeta,
  StaffAccount,
  TripManifestResponse,
  TripStaffAssignmentDetail,
  TripSummary,
} from '../../api/types';
import { useAuth } from '../../auth/authContextStore';

export function TripsPage() {
  const { operatorProfile } = useAuth();
  const isSuspended = operatorProfile?.status === 'SUSPENDED';

  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [routes, setRoutes] = useState<DirectRouteItem[]>([]);
  const [buses, setBuses] = useState<BusItem[]>([]);
  const [staff, setStaff] = useState<StaffAccount[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [routeId, setRouteId] = useState('');
  const [busId, setBusId] = useState('');
  const [depLocal, setDepLocal] = useState('');
  const [arrLocal, setArrLocal] = useState('');
  const [baseFareEtb, setBaseFareEtb] = useState(500);
  const [publishImmediately, setPublishImmediately] = useState(true);

  const [manifest, setManifest] = useState<TripManifestResponse | null>(null);
  const [selectedTripForStaff, setSelectedTripForStaff] =
    useState<TripSummary | null>(null);
  const [assignments, setAssignments] = useState<TripStaffAssignmentDetail[]>([]);
  const [assignStaffId, setAssignStaffId] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [tripsRes, routesRes, busesRes, staffRes] = await Promise.all([
        apiRequest<{ data: TripSummary[]; pagination: PaginationMeta }>(
          '/operator/trips',
          { query: { limit: 100 } },
        ),
        apiRequest<{ data: DirectRouteItem[]; pagination: PaginationMeta }>(
          '/operator/routes',
          { query: { limit: 100 } },
        ),
        apiRequest<{ data: BusItem[]; pagination: PaginationMeta }>(
          '/operator/buses',
          { query: { limit: 100 } },
        ),
        apiRequest<{ data: StaffAccount[]; pagination: PaginationMeta }>(
          '/operator/staff',
          { query: { limit: 100 } },
        ),
      ]);
      setTrips(tripsRes.data);
      const activeRoutes = routesRes.data.filter((r) => r.status === 'ACTIVE');
      const readyBuses = busesRes.data.filter(
        (b) => b.status === 'ACTIVE' && b.seatLayoutConfigured,
      );
      const activeStaff = staffRes.data.filter((s) => s.status === 'ACTIVE');
      setRoutes(activeRoutes);
      setBuses(readyBuses);
      setStaff(activeStaff);
      if (activeRoutes[0] && !routeId) setRouteId(activeRoutes[0].id);
      if (readyBuses[0] && !busId) setBusId(readyBuses[0].id);
      if (activeStaff[0] && !assignStaffId) setAssignStaffId(activeStaff[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load trips.');
    }
  }, [assignStaffId, busId, routeId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleScheduleTrip = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/operator/trips', {
        method: 'POST',
        body: {
          routeId,
          busId,
          departureTimeUtc: new Date(depLocal).toISOString(),
          estimatedArrivalTimeUtc: new Date(arrLocal).toISOString(),
          baseFareEtb: Number(baseFareEtb),
          publishImmediately,
        },
      });
      setNotice('Trip scheduled cleanly.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule trip.');
    }
  };

  const publishTrip = async (tripId: string) => {
    setError(null);
    try {
      await apiRequest(`/operator/trips/${tripId}/publish`, { method: 'PATCH' });
      setNotice('Trip published to passenger search.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed.');
    }
  };

  const cancelTrip = async (tripId: string) => {
    const reason = window.prompt('Enter cancellation reason (min 5 chars):');
    if (!reason || reason.trim().length < 5) {
      return;
    }
    setError(null);
    try {
      await apiRequest(`/operator/trips/${tripId}/cancel`, {
        method: 'POST',
        body: { reason: reason.trim() },
      });
      setNotice('Trip cancelled and 100% refunds queued automatically.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancellation failed.');
    }
  };

  const openManifest = async (tripId: string) => {
    setError(null);
    try {
      const data = await apiRequest<TripManifestResponse>(
        `/operator/trips/${tripId}/manifest`,
      );
      setManifest(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load manifest.');
    }
  };

  const openStaffAssignments = async (trip: TripSummary) => {
    setError(null);
    setSelectedTripForStaff(trip);
    try {
      const res = await apiRequest<{ data: TripStaffAssignmentDetail[] }>(
        `/operator/trips/${trip.id}/staff-assignments`,
      );
      setAssignments(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assignments.');
    }
  };

  const assignStaff = async () => {
    if (!selectedTripForStaff || !assignStaffId) return;
    setError(null);
    try {
      await apiRequest(
        `/operator/trips/${selectedTripForStaff.id}/staff-assignments`,
        {
          method: 'POST',
          body: { staffId: assignStaffId },
        },
      );
      await openStaffAssignments(selectedTripForStaff);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment failed.');
    }
  };

  const unassignStaff = async (staffId: string) => {
    if (!selectedTripForStaff) return;
    setError(null);
    try {
      await apiRequest(
        `/operator/trips/${selectedTripForStaff.id}/staff-assignments/${staffId}`,
        { method: 'DELETE' },
      );
      await openStaffAssignments(selectedTripForStaff);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unassign failed.');
    }
  };

  return (
    <>
      <section className="portal-card" aria-labelledby="trips-heading">
        <h1 id="trips-heading">Trip Scheduling &amp; Fleet Allocation</h1>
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

        <form onSubmit={(e) => void handleScheduleTrip(e)} className="grid-form">
          <div className="form-field">
            <label htmlFor="tr-route">Direct Route</label>
            <select
              id="tr-route"
              required
              value={routeId}
              onChange={(e) => setRouteId(e.target.value)}
            >
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.origin.nameEn} -&gt; {r.destination.nameEn}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="tr-bus">Bus (with Seat Layout)</label>
            <select
              id="tr-bus"
              required
              value={busId}
              onChange={(e) => setBusId(e.target.value)}
            >
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.plateNumber} ({b.seatCapacity} seats)
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="tr-dep">Departure (Local Time)</label>
            <input
              id="tr-dep"
              type="datetime-local"
              required
              value={depLocal}
              onChange={(e) => setDepLocal(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="tr-arr">Estimated Arrival</label>
            <input
              id="tr-arr"
              type="datetime-local"
              required
              value={arrLocal}
              onChange={(e) => setArrLocal(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="tr-fare">Base Fare (ETB)</label>
            <input
              id="tr-fare"
              type="number"
              min={1}
              step="0.01"
              required
              value={baseFareEtb}
              onChange={(e) => setBaseFareEtb(Number(e.target.value))}
            />
          </div>
          <div className="form-field">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={publishImmediately}
                onChange={(e) => setPublishImmediately(e.target.checked)}
              />
              <span>Publish Immediately</span>
            </label>
          </div>
          <div>
            <button type="submit" className="btn-primary" disabled={isSuspended}>
              Schedule Trip
            </button>
          </div>
        </form>
      </section>

      <section className="portal-card" aria-labelledby="trip-list-heading">
        <h2 id="trip-list-heading">Scheduled Trips ({trips.length})</h2>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Route</th>
                <th>Bus</th>
                <th>Departure (EAT)</th>
                <th>Fare (ETB)</th>
                <th>Seats</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {trips.map((trip) => (
                <tr key={trip.id}>
                  <td>
                    {trip.origin.nameEn} -&gt; {trip.destination.nameEn}
                  </td>
                  <td>{trip.bus.plateNumber}</td>
                  <td>{trip.departureTimeEat}</td>
                  <td>{trip.baseFareEtb.toFixed(2)}</td>
                  <td>
                    {trip.availableSeats} / {trip.totalSeats}
                  </td>
                  <td>{trip.status}</td>
                  <td className="row-actions">
                    {trip.status === 'DRAFT' && (
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        disabled={isSuspended}
                        onClick={() => void publishTrip(trip.id)}
                      >
                        Publish
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => void openManifest(trip.id)}
                    >
                      Manifest
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => void openStaffAssignments(trip)}
                    >
                      Staff
                    </button>
                    {(trip.status === 'DRAFT' || trip.status === 'PUBLISHED') && (
                      <button
                        type="button"
                        className="btn-danger btn-sm"
                        onClick={() => void cancelTrip(trip.id)}
                      >
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {selectedTripForStaff && (
        <section className="portal-card" aria-labelledby="assign-heading">
          <h2 id="assign-heading">
            Assigned Verification Staff: {selectedTripForStaff.origin.nameEn} -&gt;{' '}
            {selectedTripForStaff.destination.nameEn}
          </h2>
          <div className="row-actions" style={{ marginBottom: '1rem' }}>
            <select
              aria-label="Select Operator Staff"
              value={assignStaffId}
              onChange={(e) => setAssignStaffId(e.target.value)}
            >
              {staff.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.fullName} ({member.phone ?? member.email})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-primary btn-sm"
              disabled={isSuspended || !assignStaffId}
              onClick={() => void assignStaff()}
            >
              Assign Staff
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setSelectedTripForStaff(null)}
            >
              Close
            </button>
          </div>
          <ul className="stack-form">
            {assignments.map((a) => (
              <li key={a.id} className="row-actions">
                <span>
                  {a.staffFullName} ({a.staffPhone ?? a.staffEmail})
                </span>
                <button
                  type="button"
                  className="btn-danger btn-sm"
                  onClick={() => void unassignStaff(a.staffId)}
                >
                  Unassign
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {manifest && (
        <section className="portal-card" aria-labelledby="manifest-heading">
          <div className="section-header">
            <h2 id="manifest-heading">
              Passenger Manifest ({manifest.bus.plateNumber})
            </h2>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setManifest(null)}
            >
              Close
            </button>
          </div>
          <p className="muted-text">
            Boarded: {manifest.summary.usedTickets} | Pending:{' '}
            {manifest.summary.pendingTickets} | Total Confirmed:{' '}
            {manifest.summary.confirmedPassengers}
          </p>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Seat</th>
                  <th>Booking Ref</th>
                  <th>Passenger</th>
                  <th>Phone</th>
                  <th>Ticket ID</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {manifest.passengers.map((p) => (
                  <tr key={`${p.bookingId}-${p.seatLabel}`}>
                    <td>{p.seatLabel}</td>
                    <td>{p.bookingReference}</td>
                    <td>{p.passengerName}</td>
                    <td>{p.passengerPhone}</td>
                    <td>{p.ticketCode ?? '—'}</td>
                    <td>{p.ticketStatus ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
