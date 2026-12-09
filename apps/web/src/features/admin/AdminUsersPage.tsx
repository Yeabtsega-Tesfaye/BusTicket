import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';
import type { AdminUserAccount } from '../../api/types';
import { useAuth } from '../../auth/authContextStore';

export function AdminUsersPage() {
  const { session } = useAuth();
  const [admins, setAdmins] = useState<AdminUserAccount[]>([]);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAdmins = useCallback(async () => {
    try {
      const res = await apiRequest<{ data: AdminUserAccount[] }>('/admin/users');
      setAdmins(res.data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load system admins.',
      );
    }
  }, []);

  useEffect(() => {
    void loadAdmins();
  }, [loadAdmins]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/admin/users', {
        method: 'POST',
        body: { fullName, email, phone, password },
      });
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setNotice('System Administrator provisioned.');
      await loadAdmins();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed.');
    }
  };

  const toggleStatus = async (admin: AdminUserAccount) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/admin/users/${admin.id}`, {
        method: 'PATCH',
        body: { status: admin.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' },
      });
      setNotice(`Administrator ${admin.fullName} updated.`);
      await loadAdmins();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action rejected.');
    }
  };

  return (
    <>
      <section className="portal-card" aria-labelledby="admin-users-heading">
        <h1 id="admin-users-heading">System Administrator Accounts</h1>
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
            <label htmlFor="adm-name">Full Name</label>
            <input
              id="adm-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="adm-email">Email</label>
            <input
              id="adm-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="adm-phone">Phone (+251/0)</label>
            <input
              id="adm-phone"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+251911223344"
            />
          </div>
          <div className="form-field">
            <label htmlFor="adm-pass">Initial Password (min 8 chars)</label>
            <input
              id="adm-pass"
              type="password"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div>
            <button type="submit" className="btn-primary">
              Create Admin
            </button>
          </div>
        </form>
      </section>

      <section className="portal-card" aria-labelledby="adm-dir-heading">
        <h2 id="adm-dir-heading">Administrators ({admins.length})</h2>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {admins.map((a) => {
                const isSelf = a.id === session?.user.id;
                return (
                  <tr key={a.id}>
                    <td>
                      {a.fullName} {isSelf && <span className="badge">You</span>}
                    </td>
                    <td>{a.email ?? '—'}</td>
                    <td>{a.phone ?? '—'}</td>
                    <td>
                      <span
                        className={
                          a.status === 'ACTIVE'
                            ? 'badge badge-green'
                            : 'badge badge-red'
                        }
                      >
                        {a.status}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        disabled={isSelf && a.status === 'ACTIVE'}
                        onClick={() => void toggleStatus(a)}
                      >
                        {a.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
