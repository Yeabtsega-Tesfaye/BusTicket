import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiClientError, apiRequest } from '../api/client';
import { useAuth } from '../auth/authContextStore';

function roleHomePath(role: string): string {
  if (role === 'SYSTEM_ADMIN') {
    return '/admin';
  }
  if (role === 'OPERATOR_STAFF') {
    return '/operator/scanner';
  }
  return '/operator';
}

export function LoginPage() {
  const { login, pendingSyncCount } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const auth = await login(identifier.trim(), password);
      if (auth.user.role === 'PASSENGER') {
        setError(
          'Passenger accounts must sign in using the BusTicket Ethiopia Android mobile app.',
        );
        return;
      }
      navigate(roleHomePath(auth.user.role), { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? `${err.message} (${err.code})`
          : 'Unable to sign in right now.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <main id="main-content" className="auth-card" tabIndex={-1}>
        <p className="portal-badge">OPERATOR &amp; ADMINISTRATOR PORTAL</p>
        <h1>Sign in to BusTicket Ethiopia</h1>
        <p className="muted-text">
          Sign in with your Operator Manager, Operator Staff, or System
          Administrator credentials.
        </p>

        {pendingSyncCount > 0 && (
          <div role="status" className="alert-banner alert-warning">
            <span>
              <strong>{pendingSyncCount} offline scan record(s)</strong> are
              preserved locally and will sync once authenticated online.
            </span>
          </div>
        )}

        {error && (
          <div role="alert" className="alert-banner alert-danger">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="stack-form">
          <div className="form-field">
            <label htmlFor="login-identifier">Email or Phone Number</label>
            <input
              id="login-identifier"
              type="text"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="manager@selambus.et"
            />
          </div>

          <div className="form-field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="auth-links">
          <Link to="/forgot-password">Forgot password?</Link>
          <Link to="/register-operator">Apply as Bus Operator</Link>
        </div>
      </main>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRequest = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/auth/password/forgot', {
        method: 'POST',
        skipAuth: true,
        body: { identifier: identifier.trim() },
      });
      setStep('reset');
      setMessage('If an account matches, a recovery code was dispatched.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    }
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/auth/password/reset', {
        method: 'POST',
        skipAuth: true,
        body: {
          identifier: identifier.trim(),
          token: token.trim(),
          newPassword,
        },
      });
      setStep('done');
      setMessage('Password reset succeeded. You may now sign in.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    }
  };

  return (
    <div className="auth-page">
      <main id="main-content" className="auth-card" tabIndex={-1}>
        <h1>Password Recovery</h1>
        {message && (
          <div role="status" className="alert-banner alert-info">
            {message}
          </div>
        )}
        {error && (
          <div role="alert" className="alert-banner alert-danger">
            {error}
          </div>
        )}

        {step === 'request' && (
          <form onSubmit={(e) => void handleRequest(e)} className="stack-form">
            <div className="form-field">
              <label htmlFor="recover-id">Registered Email</label>
              <input
                id="recover-id"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </div>
            <button type="submit" className="btn-primary">
              Send Reset Code
            </button>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={(e) => void handleReset(e)} className="stack-form">
            <div className="form-field">
              <label htmlFor="reset-token">Recovery Token / Code</label>
              <input
                id="reset-token"
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="reset-password">New Password (min 8 chars)</label>
              <input
                id="reset-password"
                type="password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <button type="submit" className="btn-primary">
              Reset Password
            </button>
          </form>
        )}

        <div className="auth-links">
          <Link to="/login">Back to Sign In</Link>
        </div>
      </main>
    </div>
  );
}

export function RegisterOperatorPage() {
  const [form, setForm] = useState({
    legalName: '',
    licenseNumber: '',
    contactEmail: '',
    contactPhone: '',
    headquartersAddress: '',
    managerFullName: '',
    managerEmail: '',
    managerPassword: '',
  });
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest<{ id: string }>('/operators/register', {
        method: 'POST',
        skipAuth: true,
        body: {
          legalName: form.legalName,
          licenseNumber: form.licenseNumber,
          contactEmail: form.contactEmail,
          contactPhone: form.contactPhone,
          headquartersAddress: form.headquartersAddress || undefined,
          managerFullName: form.managerFullName,
          managerEmail: form.managerEmail,
          managerPassword: form.managerPassword,
        },
      });
      setSubmittedId(res.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    }
  };

  return (
    <div className="auth-page">
      <main id="main-content" className="auth-card auth-card-wide" tabIndex={-1}>
        <p className="portal-badge">NEW OPERATOR APPLICATION</p>
        <h1>Apply to Operate Intercity Bus Routes</h1>
        {submittedId ? (
          <div role="status" className="alert-banner alert-info">
            Application submitted in <strong>PENDING_APPROVAL</strong> state (ID:{' '}
            <code>{submittedId}</code>). You can sign in once a System
            Administrator approves your operator license.
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="grid-form">
            {error && (
              <div role="alert" className="alert-banner alert-danger full-span">
                {error}
              </div>
            )}
            <div className="form-field">
              <label htmlFor="op-legal">Company Legal Name</label>
              <input
                id="op-legal"
                required
                value={form.legalName}
                onChange={(e) => setForm({ ...form, legalName: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="op-license">Transport License Number</label>
              <input
                id="op-license"
                required
                value={form.licenseNumber}
                onChange={(e) =>
                  setForm({ ...form, licenseNumber: e.target.value })
                }
              />
            </div>
            <div className="form-field">
              <label htmlFor="op-email">Official Contact Email</label>
              <input
                id="op-email"
                type="email"
                required
                value={form.contactEmail}
                onChange={(e) =>
                  setForm({ ...form, contactEmail: e.target.value })
                }
              />
            </div>
            <div className="form-field">
              <label htmlFor="op-phone">Official Phone (+251/0)</label>
              <input
                id="op-phone"
                required
                value={form.contactPhone}
                onChange={(e) =>
                  setForm({ ...form, contactPhone: e.target.value })
                }
              />
            </div>
            <div className="form-field full-span">
              <label htmlFor="op-hq">Headquarters Address</label>
              <input
                id="op-hq"
                value={form.headquartersAddress}
                onChange={(e) =>
                  setForm({ ...form, headquartersAddress: e.target.value })
                }
              />
            </div>
            <div className="form-field">
              <label htmlFor="mgr-name">Manager Full Name</label>
              <input
                id="mgr-name"
                required
                value={form.managerFullName}
                onChange={(e) =>
                  setForm({ ...form, managerFullName: e.target.value })
                }
              />
            </div>
            <div className="form-field">
              <label htmlFor="mgr-email">Manager Login Email</label>
              <input
                id="mgr-email"
                type="email"
                required
                value={form.managerEmail}
                onChange={(e) =>
                  setForm({ ...form, managerEmail: e.target.value })
                }
              />
            </div>
            <div className="form-field full-span">
              <label htmlFor="mgr-pass">Manager Password (min 8 chars)</label>
              <input
                id="mgr-pass"
                type="password"
                minLength={8}
                required
                value={form.managerPassword}
                onChange={(e) =>
                  setForm({ ...form, managerPassword: e.target.value })
                }
              />
            </div>
            <div className="full-span">
              <button type="submit" className="btn-primary">
                Submit Application
              </button>
            </div>
          </form>
        )}
        <div className="auth-links">
          <Link to="/login">Back to Sign In</Link>
        </div>
      </main>
    </div>
  );
}
