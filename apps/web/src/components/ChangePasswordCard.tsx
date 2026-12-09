import { useState, type FormEvent } from 'react';
import { apiRequest } from '../api/client';

export function ChangePasswordCard() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setStatus(null);
    setError(null);
    try {
      await apiRequest('/auth/password/change', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setStatus('Password updated. Active refresh tokens were rotated cleanly.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change password.');
    }
  };

  return (
    <section className="portal-card" aria-labelledby="change-pw-heading">
      <h2 id="change-pw-heading">Security: Change Password</h2>
      {status && (
        <div role="status" className="alert-banner alert-success">
          {status}
        </div>
      )}
      {error && (
        <div role="alert" className="alert-banner alert-danger">
          {error}
        </div>
      )}
      <form onSubmit={(e) => void handleSubmit(e)} className="grid-form">
        <div className="form-field">
          <label htmlFor="pw-current">Current Password</label>
          <input
            id="pw-current"
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label htmlFor="pw-new">New Password (min 8 chars)</label>
          <input
            id="pw-new"
            type="password"
            minLength={8}
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </div>
        <div>
          <button type="submit" className="btn-secondary">
            Update Password
          </button>
        </div>
      </form>
    </section>
  );
}
