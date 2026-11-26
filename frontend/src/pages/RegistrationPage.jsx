import RegistrationForm from '../components/RegistrationForm';
import logo from '../assets/rplearn-logo.png';
import mascot from '../assets/login-mascot.png';
import './RegistrationPage.css';

export default function RegistrationPage({ onAuthenticated, onLoginClick }) {
  return (
    <main className="registration-page">
      <div className="registration-decoration registration-decoration--top" aria-hidden="true" />
      <div className="registration-decoration registration-decoration--bottom" aria-hidden="true" />

      <div className="registration-layout">
        <section className="registration-card" aria-label="Daftar akun RPLearn">
          <img className="registration-logo" src={logo} alt="RPLearn" />
          <RegistrationForm
            onAuthenticated={onAuthenticated}
            onLoginClick={onLoginClick}
          />
        </section>

        <aside className="registration-illustration" aria-label="Selamat datang di RPLearn">
          <div className="registration-speech">
            Isi sesuai<br />data kamu ya
            <span className="registration-speech-tail" aria-hidden="true" />
          </div>
          <span className="registration-spark registration-spark--one" aria-hidden="true">⌁</span>
          <span className="registration-spark registration-spark--two" aria-hidden="true">✦</span>
          <img src={mascot} alt="Maskot RPLearn menunjukkan formulir pendaftaran" />
        </aside>
      </div>
    </main>
  );
}
