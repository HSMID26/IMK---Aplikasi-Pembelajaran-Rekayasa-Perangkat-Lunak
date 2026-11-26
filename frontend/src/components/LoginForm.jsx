import { useState } from 'react';
import { api } from '../services/api';
import { signInWithGoogle } from '../services/googleAuth';
import './LoginForm.css';

function MailIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <rect x="3" y="4.5" width="14" height="11" rx="1.5" />
      <path d="m4 6 6 4.5L16 6" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <rect x="4" y="8.5" width="12" height="8" rx="1.5" />
      <path d="M6.5 8.5V6a3.5 3.5 0 0 1 7 0v2.5M10 11.5v2" />
    </svg>
  );
}

export default function LoginForm({ onAuthenticated, onRegisterClick }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('error');

  const showNotice = (notice, type = 'error') => {
    setMessage(notice);
    setMessageType(type);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage('');
    setIsSubmitting(true);

    try {
      await api.login(email, password);
      onAuthenticated();
    } catch (error) {
      showNotice(error.message || 'Terjadi kesalahan. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setMessage('');
    setIsSubmitting(true);
    try {
      const accessToken = await signInWithGoogle();
      await api.googleLogin(accessToken);
      onAuthenticated();
    } catch (error) {
      showNotice(error.message || 'Login dengan Google gagal.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login-form">
      <div className="login-form-heading">
        <h1>Selamat Datang!</h1>
        <p>Silakan login untuk melanjutkan ke aplikasi.</p>
      </div>

      <form onSubmit={handleSubmit}>
        <label className="login-field">
          <span className="login-field-icon"><MailIcon /></span>
          <span className="login-field-label">Email</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Email"
          />
        </label>

        <label className="login-field">
          <span className="login-field-icon"><LockIcon /></span>
          <span className="login-field-label">Kata sandi</span>
          <input
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Kata sandi"
          />
          <button
            className="login-password-toggle"
            type="button"
            onClick={() => setShowPassword((current) => !current)}
            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M2.5 10s2.7-4.5 7.5-4.5 7.5 4.5 7.5 4.5-2.7 4.5-7.5 4.5S2.5 10 2.5 10Z" />
              <circle cx="10" cy="10" r="2" />
            </svg>
          </button>
        </label>

        {message && (
          <p className={`login-message login-message--${messageType}`} role="status">
            {message}
          </p>
        )}

        <button
          className="login-forgot"
          type="button"
          onClick={() => showNotice('Fitur reset kata sandi belum tersedia.', 'info')}
        >
          Lupa password?
        </button>

        <button className="login-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Memproses...' : 'Login'}
        </button>
      </form>

      <div className="login-divider"><span>atau</span></div>
      <button
        className="login-google"
        type="button"
        disabled={isSubmitting}
        onClick={handleGoogleLogin}
      >
        <svg className="login-google-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.31v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.09Z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.38c1.62 0 3.06.56 4.21 1.65l3.16-3.16C17.45 1.09 14.97 0 12 0A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 4.38 12 4.38Z"
          />
        </svg>
        Login dengan Google
      </button>

      <p className="login-register-prompt">
        Belum punya akun?{' '}
        <button type="button" onClick={onRegisterClick}>
          Daftar di sini
        </button>
      </p>
    </div>
  );
}
