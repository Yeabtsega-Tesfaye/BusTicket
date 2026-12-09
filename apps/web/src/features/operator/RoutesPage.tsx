import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';
import type {
  DirectRouteItem,
  LocationItem,
  PaginationMeta,
} from '../../api/types';
import { useAuth } from '../../auth/authContextStore';

export function RoutesPage() {
  const { operatorProfile } = useAuth();
  const isSuspended = operatorProfile?.status === 'SUSPENDED';

  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [routes, setRoutes] = useState<DirectRouteItem[]>([]);
  const [originId, setOriginId] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(390);
  const [distanceKm, setDistanceKm] = useState(355);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [locRes, routeRes] = await Promise.all([
        apiRequest<{ data: LocationItem[] }>('/locations'),
        apiRequest<{ data: DirectRouteItem[]; pagination: PaginationMeta }>(
          '/operator/routes',
          { query: { limit: 100 } },
        ),
      ]);
      setLocations(locRes.data);
      setRoutes(routeRes.data);
      if (locRes.data.length >= 2 && !originId) {
        setOriginId(locRes.data[0]!.id);
        setDestinationId(locRes.data[1]!.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load routes.');
    }
  }, [originId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (originId === destinationId) {
      setError('Origin and destination must differ (Direct Routes Only, BR-013).');
      return;
    }
    try {
      await apiRequest('/operator/routes', {
        method: 'POST',
        body: {
          originLocationId: originId,
          destinationLocationId: destinationId,
          estimatedDurationMinutes: Number(durationMinutes),
          distanceKm: Number(distanceKm),
        },
      });
      setNotice('Direct route created.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create route.');
    }
  };

  const toggleStatus = async (route: DirectRouteItem) => {
    setError(null);
    try {
      await apiRequest(`/operator/routes/${route.id}`, {
        method: 'PATCH',
        body: {
          status: route.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
        },
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status toggle failed.');
    }
  };

  return (
    <>
      <section className="portal-card" aria-labelledby="routes-heading">
        <h1 id="routes-heading">Direct Intercity Routes (Zero Intermediate Stops)</h1>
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

        <form onSubmit={(e) => void handleCreate(e)} className="grid-form">
          <div className="form-field">
            <label htmlFor="route-origin">Origin Terminal</label>
            <select
              id="route-origin"
              value={originId}
              onChange={(e) => setOriginId(e.target.value)}
            >
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.nameEn} ({loc.terminalNameEn})
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="route-dest">Destination Terminal</label>
            <select
              id="route-dest"
              value={destinationId}
              onChange={(e) => setDestinationId(e.target.value)}
            >
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.nameEn} ({loc.terminalNameEn})
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="route-duration">Duration (Minutes)</label>
            <input
              id="route-duration"
              type="number"
              min={15}
              max={2880}
              required
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
            />
          </div>
          <div className="form-field">
            <label htmlFor="route-distance">Distance (km)</label>
            <input
              id="route-distance"
              type="number"
              min={1}
              value={distanceKm}
              onChange={(e) => setDistanceKm(Number(e.target.value))}
            />
          </div>
          <div>
            <button type="submit" className="btn-primary" disabled={isSuspended}>
              Add Direct Route
            </button>
          </div>
        </form>
      </section>

      <section className="portal-card" aria-labelledby="route-list-heading">
        <h2 id="route-list-heading">Configured Routes ({routes.length})</h2>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Origin</th>
                <th>Destination</th>
                <th>Duration</th>
                <th>Distance</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {routes.map((route) => (
                <tr key={route.id}>
                  <td>
                    {route.origin.nameEn} ({route.origin.terminalNameEn})
                  </td>
                  <td>
                    {route.destination.nameEn} ({route.destination.terminalNameEn})
                  </td>
                  <td>{route.estimatedDurationMinutes} min</td>
                  <td>{route.distanceKm ?? '—'} km</td>
                  <td>{route.status}</td>
                  <td>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={isSuspended}
                      onClick={() => void toggleStatus(route)}
                    >
                      {route.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
