import { useState } from 'react';
import { api } from '../services/api';
import { signInWithGoogle } from '../services/googleAuth';
import './RegistrationForm.css';

function UserIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="6.5" r="2.5" />
      <path d="M4.5 16v-1.5a5.5 5.5 0 0 1 11 0V16Z" />
    </svg>
  );
}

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

function PasswordToggle({ onClick, label }) {
  return (
    <button
      className="registration-password-toggle"
      type="button"
      onClick={onClick}
      aria-label={label}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M2.5 10s2.7-4.5 7.5-4.5 7.5 4.5 7.5 4.5-2.7 4.5-7.5 4.5S2.5 10 2.5 10Z" />
        <circle cx="10" cy="10" r="2" />
      </svg>
    </button>
  );
}

export default function RegistrationForm({ onAuthenticated, onLoginClick }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage('');

    if (password !== confirmation) {
      setMessage('Konfirmasi kata sandi tidak sama.');
      return;
    }

    setIsSubmitting(true);
    try {
      await api.register(name, email, password);
      onAuthenticated();
    } catch (error) {
      setMessage(error.message || 'Registrasi gagal. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleRegistration = async () => {
    setMessage('');
    setIsSubmitting(true);
    try {
      const accessToken = await signInWithGoogle();
      await api.googleLogin(accessToken);
      onAuthenticated();
    } catch (error) {
      setMessage(error.message || 'Registrasi dengan Google gagal.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="registration-form">
      <div className="registration-form-heading">
        <h1>Daftar Akun</h1>
        <p>Buat akun baru untuk mulai belajar RPL bersama RPLearn.</p>
      </div>

      <form onSubmit={handleSubmit}>
        <label className="registration-field">
          <span className="registration-field-icon"><UserIcon /></span>
          <span className="registration-field-label">Nama lengkap</span>
          <input
            autoComplete="name"
            minLength={2}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nama Lengkap"
          />
        </label>

        <label className="registration-field">
          <span className="registration-field-icon"><MailIcon /></span>
          <span className="registration-field-label">Email</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Email"
          />
        </label>

        <label className="registration-field">
          <span className="registration-field-icon"><LockIcon /></span>
          <span className="registration-field-label">Kata sandi</span>
          <input
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            minLength={6}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
          />
          <PasswordToggle
            onClick={() => setShowPassword((current) => !current)}
            label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
          />
        </label>

        <label className="registration-field">
          <span className="registration-field-icon"><LockIcon /></span>
          <span className="registration-field-label">Konfirmasi kata sandi</span>
          <input
            type={showConfirmation ? 'text' : 'password'}
            autoComplete="new-password"
            minLength={6}
            required
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            placeholder="Konfirmasi Password"
          />
          <PasswordToggle
            onClick={() => setShowConfirmation((current) => !current)}
            label={showConfirmation ? 'Sembunyikan konfirmasi kata sandi' : 'Tampilkan konfirmasi kata sandi'}
          />
        </label>

        {message && <p className="registration-message" role="status">{message}</p>}

        <button className="registration-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Memproses...' : 'Daftar'}
        </button>
      </form>

      <div className="registration-divider"><span>atau</span></div>
      <button
        className="registration-google"
        type="button"
        disabled={isSubmitting}
        onClick={handleGoogleRegistration}
      >
        Daftar dengan Google
      </button>

      <p className="registration-login-prompt">
        Sudah punya akun?{' '}
        <button type="button" onClick={onLoginClick}>Login</button>
      </p>
    </div>
  );
}
