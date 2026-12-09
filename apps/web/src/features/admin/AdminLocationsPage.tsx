import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';
import type { LocationItem } from '../../api/types';

export function AdminLocationsPage() {
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({
    nameEn: '',
    nameAm: '',
    region: '',
    terminalNameEn: '',
    terminalNameAm: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadLocations = useCallback(async () => {
    try {
      const res = await apiRequest<{ data: LocationItem[] }>(
        '/admin/locations',
        { query: { search: search.trim() || undefined } },
      );
      setLocations(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load locations.');
    }
  }, [search]);

  useEffect(() => {
    void loadLocations();
  }, [loadLocations]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/admin/locations', {
        method: 'POST',
        body: form,
      });
      setForm({
        nameEn: '',
        nameAm: '',
        region: '',
        terminalNameEn: '',
        terminalNameAm: '',
      });
      setNotice('Bilingual location created.');
      await loadLocations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed.');
    }
  };

  const toggleStatus = async (loc: LocationItem) => {
    setError(null);
    try {
      await apiRequest(`/admin/locations/${loc.id}`, {
        method: 'PATCH',
        body: { status: loc.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' },
      });
      await loadLocations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  return (
    <>
      <section className="portal-card" aria-labelledby="admin-loc-heading">
        <h1 id="admin-loc-heading">Standardized Bilingual Locations (en / am)</h1>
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
            <label htmlFor="loc-en">City Name (EN)</label>
            <input
              id="loc-en"
              required
              value={form.nameEn}
              onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label htmlFor="loc-am">City Name (AM)</label>
            <input
              id="loc-am"
              required
              value={form.nameAm}
              onChange={(e) => setForm({ ...form, nameAm: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label htmlFor="loc-region">Region</label>
            <input
              id="loc-region"
              required
              value={form.region}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label htmlFor="loc-term-en">Terminal (EN)</label>
            <input
              id="loc-term-en"
              required
              value={form.terminalNameEn}
              onChange={(e) =>
                setForm({ ...form, terminalNameEn: e.target.value })
              }
            />
          </div>
          <div className="form-field">
            <label htmlFor="loc-term-am">Terminal (AM)</label>
            <input
              id="loc-term-am"
              required
              value={form.terminalNameAm}
              onChange={(e) =>
                setForm({ ...form, terminalNameAm: e.target.value })
              }
            />
          </div>
          <div>
            <button type="submit" className="btn-primary">
              Add Location
            </button>
          </div>
        </form>
      </section>

      <section className="portal-card" aria-labelledby="loc-dir-heading">
        <div className="section-header">
          <h2 id="loc-dir-heading">All Locations ({locations.length})</h2>
          <div className="form-field">
            <label htmlFor="loc-search">Search EN / AM</label>
            <input
              id="loc-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Addis or አዲስ"
            />
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>City (EN / AM)</th>
                <th>Terminal (EN / AM)</th>
                <th>Region</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {locations.map((loc) => (
                <tr key={loc.id}>
                  <td>
                    {loc.nameEn} / {loc.nameAm}
                  </td>
                  <td>
                    {loc.terminalNameEn} / {loc.terminalNameAm}
                  </td>
                  <td>{loc.region}</td>
                  <td>
                    <span
                      className={
                        loc.status === 'ACTIVE'
                          ? 'badge badge-green'
                          : 'badge badge-red'
                      }
                    >
                      {loc.status}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => void toggleStatus(loc)}
                    >
                      {loc.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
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
