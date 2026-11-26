import mascot from '../../assets/dashboard-mascot.png';
import './WelcomeBanner.css';

export default function WelcomeBanner({ userName }) {
  return (
    <section className="dashboard-welcome">
      <div className="dashboard-welcome-copy">
        <h1>Halo, {userName}! <span aria-hidden="true">👋</span></h1>
        <p>Selamat datang di RPLearn. Yuk lanjutkan pembelajaranmu dan capai tujuanmu!</p>
      </div>
      <div className="dashboard-welcome-art" aria-hidden="true">
        <span className="dashboard-welcome-orb dashboard-welcome-orb--one" />
        <span className="dashboard-welcome-orb dashboard-welcome-orb--two" />
        <img src={mascot} alt="" />
      </div>
    </section>
  );
}
