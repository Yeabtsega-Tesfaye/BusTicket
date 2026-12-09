import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/authContextStore';
import { ChangePasswordCard } from '../../components/ChangePasswordCard';

export function OperatorOverviewPage() {
  const { operatorProfile, refreshOperatorProfile } = useAuth();
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [headquartersAddress, setHeadquartersAddress] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (operatorProfile) {
      setContactEmail(operatorProfile.contactEmail);
      setContactPhone(operatorProfile.contactPhone);
      setHeadquartersAddress(operatorProfile.headquartersAddress ?? '');
    }
  }, [operatorProfile]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await apiRequest('/operator/profile', {
        method: 'PATCH',
        body: {
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim(),
          headquartersAddress: headquartersAddress.trim() || undefined,
        },
      });
      await refreshOperatorProfile();
      setMessage('Operator profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  return (
    <>
      <section className="portal-card" aria-labelledby="op-profile-heading">
        <p className="portal-badge">OPERATOR TENANT WORKSPACE</p>
        <h1 id="op-profile-heading">
          {operatorProfile?.legalName ?? 'Operator Profile'}
        </h1>
        {operatorProfile && (
          <div className="kpi-grid" style={{ marginBottom: '1rem' }}>
            <div className="kpi-card">
              <p className="kpi-label">License Number</p>
              <p className="kpi-value" style={{ fontSize: '1.1rem' }}>
                {operatorProfile.licenseNumber}
              </p>
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Lifecycle Status</p>
              <p className="kpi-value" style={{ fontSize: '1.1rem' }}>
                {operatorProfile.status}
              </p>
            </div>
          </div>
        )}

        {message && (
          <div role="status" className="alert-banner alert-success">
            {message}
          </div>
        )}
        {error && (
          <div role="alert" className="alert-banner alert-danger">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSave(e)} className="grid-form">
          <div className="form-field">
            <label htmlFor="op-prof-email">Contact Email</label>
            <input
              id="op-prof-email"
              type="email"
              required
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor="op-prof-phone">Contact Phone</label>
            <input
              id="op-prof-phone"
              required
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
            />
          </div>
          <div className="form-field full-span">
            <label htmlFor="op-prof-hq">Headquarters Address</label>
            <input
              id="op-prof-hq"
              value={headquartersAddress}
              onChange={(e) => setHeadquartersAddress(e.target.value)}
            />
          </div>
          <div>
            <button type="submit" className="btn-primary">
              Save Contact Details
            </button>
          </div>
        </form>
      </section>

      <ChangePasswordCard />
    </>
  );
}
