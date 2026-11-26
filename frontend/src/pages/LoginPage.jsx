import LoginForm from '../components/LoginForm';
import logo from '../assets/rplearn-logo.png';
import mascot from '../assets/login-mascot.png';
import './LoginPage.css';

export default function LoginPage({ onAuthenticated, onRegisterClick }) {
  return (
    <main className="login-page">
      <div className="login-decoration login-decoration--top" aria-hidden="true" />
      <div className="login-decoration login-decoration--right" aria-hidden="true" />
      <div className="login-decoration login-decoration--bottom" aria-hidden="true" />

      <section className="login-card" aria-label="Masuk ke RPLearn">
        <aside className="login-brand-panel">
          <a className="login-brand" href="/" aria-label="RPLearn beranda">
            <img className="login-brand-logo" src={logo} alt="RPLearn" />
          </a>
          <p className="login-tagline">Belajar RPL, Raih Masa Depan</p>
          <img className="login-mascot" src={mascot} alt="Maskot RPLearn membawa buku" />
        </aside>

        <section className="login-form-panel">
          <LoginForm
            onAuthenticated={onAuthenticated}
            onRegisterClick={onRegisterClick}
          />
        </section>
      </section>
    </main>
  );
}
