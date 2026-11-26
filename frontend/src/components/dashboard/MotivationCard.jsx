import './MotivationCard.css';

export default function MotivationCard({ onNavigate }) {
  return (
    <section className="dashboard-motivation">
      <div className="dashboard-motivation-trophy" aria-hidden="true">
        <svg viewBox="0 0 48 48">
          <path d="M14 7h20v11c0 8-4.5 13-10 13s-10-5-10-13Z" />
          <path d="M14 11H7v5c0 6 3.5 9 9 9M34 11h7v5c0 6-3.5 9-9 9M24 31v8m-8 2h16m-12-2h8" />
        </svg>
      </div>
      <div className="dashboard-motivation-copy">
        <h2>Semangat Belajar!</h2>
        <p>Terus tingkatkan progres belajarmu untuk meraih hasil terbaik.</p>
        <button type="button" onClick={() => onNavigate?.('materials')}>
          Lanjutkan belajar <span aria-hidden="true">→</span>
        </button>
      </div>
    </section>
  );
}
