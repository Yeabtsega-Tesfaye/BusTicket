import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';
import type { PaginationMeta, StaffAccount } from '../../api/types';
import { useAuth } from '../../auth/authContextStore';

export function StaffPage() {
  const { operatorProfile } = useAuth();
  const isSuspended = operatorProfile?.status === 'SUSPENDED';

  const [staffList, setStaffList] = useState<StaffAccount[]>([]);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStaff = useCallback(async () => {
    try {
      const res = await apiRequest<{
        data: StaffAccount[];
        pagination: PaginationMeta;
      }>('/operator/staff', { query: { limit: 100 } });
      setStaffList(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load staff.');
    }
  }, []);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/operator/staff', {
        method: 'POST',
        body: { fullName, email, phone, password },
      });
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setNotice('Operator Staff account provisioned.');
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create staff.');
    }
  };

  const toggleStatus = async (member: StaffAccount) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/operator/staff/${member.id}`, {
        method: 'PATCH',
        body: { status: member.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' },
      });
      setNotice(
        `Staff account ${member.fullName} updated (${member.status === 'ACTIVE' ? 'deactivated & refresh tokens revoked' : 'reactivated'}).`,
      );
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update staff.');
    }
  };

  return (
    <>
      <section className="portal-card" aria-labelledby="staff-heading">
        <h1 id="staff-heading">Operator Staff Accounts</h1>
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
            <label htmlFor="st-name">Full Name</label>
            <input
              id="st-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="st-email">Email</label>
            <input
              id="st-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="st-phone">Phone (+251/0)</label>
            <input
              id="st-phone"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+251911223344"
            />
          </div>
          <div className="form-field">
            <label htmlFor="st-pass">Initial Password (min 8 chars)</label>
            <input
              id="st-pass"
              type="password"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div>
            <button type="submit" className="btn-primary" disabled={isSuspended}>
              Create Staff Account
            </button>
          </div>
        </form>
      </section>

      <section className="portal-card" aria-labelledby="staff-list-heading">
        <h2 id="staff-list-heading">Directory ({staffList.length})</h2>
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
              {staffList.map((member) => (
                <tr key={member.id}>
                  <td>{member.fullName}</td>
                  <td>{member.email ?? '—'}</td>
                  <td>{member.phone ?? '—'}</td>
                  <td>
                    <span
                      className={
                        member.status === 'ACTIVE' ? 'badge badge-green' : 'badge badge-red'
                      }
                    >
                      {member.status}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={isSuspended}
                      onClick={() => void toggleStatus(member)}
                    >
                      {member.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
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
