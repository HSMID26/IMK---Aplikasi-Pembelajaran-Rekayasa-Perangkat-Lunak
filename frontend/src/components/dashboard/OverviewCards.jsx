import './OverviewCards.css';

const cards = [
  {
    id: 'materials',
    title: 'Materi RPL',
    accent: 'blue',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3.5 5.5c3-.9 5.8-.5 8.5 1.4v13c-2.7-1.9-5.5-2.3-8.5-1.4Z" />
        <path d="M20.5 5.5c-3-.9-5.8-.5-8.5 1.4v13c2.7-1.9 5.5-2.3 8.5-1.4Z" />
      </svg>
    ),
  },
  {
    id: 'exams',
    title: 'Exam',
    accent: 'green',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="5" y="4" width="14" height="17" rx="2" />
        <path d="M9 4V2.5h6V4M8.5 11l2.2 2.2 4.8-5" />
      </svg>
    ),
  },
  {
    id: 'progress',
    title: 'Progress Belajar',
    accent: 'purple',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 20V12M10 20V7M16 20V10M22 20V4" />
      </svg>
    ),
  },
];

export default function OverviewCards({ totalMeetings, totalExams, progress }) {
  const values = {
    materials: `${totalMeetings} Materi`,
    exams: `${totalExams} Tersedia`,
    progress: `${progress}% Selesai`,
  };

  return (
    <section className="dashboard-overview-cards" aria-label="Ringkasan pembelajaran">
      {cards.map((card) => (
        <article className={`dashboard-overview-card is-${card.accent}`} key={card.id}>
          <span className="dashboard-overview-icon">{card.icon}</span>
          <div className="dashboard-overview-copy">
            <h2>{card.title}</h2>
            <p>{values[card.id]}</p>
          </div>
          <span className="dashboard-overview-arrow" aria-hidden="true">›</span>
        </article>
      ))}
    </section>
  );
}
