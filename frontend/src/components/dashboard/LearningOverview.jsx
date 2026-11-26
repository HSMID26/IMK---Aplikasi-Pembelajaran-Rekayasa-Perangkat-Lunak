import './LearningOverview.css';

export default function LearningOverview({ learningProgress, examSummary }) {
  const percentage = Math.min(
    100,
    Math.max(0, learningProgress?.progress_percentage || 0)
  );
  const completedMeetings = learningProgress?.completed_meetings || 0;
  const totalMeetings = learningProgress?.total_meetings || 0;
  const completedExams = examSummary?.completed_exams || 0;
  const totalExams = examSummary?.total_exams || 0;

  return (
    <section className="dashboard-learning-overview">
      <article className="dashboard-panel dashboard-progress-panel">
        <div className="dashboard-panel-heading">
          <h2>Progress Belajar</h2>
          <span aria-hidden="true">›</span>
        </div>
        <div className="dashboard-progress-content">
          <div
            className="dashboard-progress-ring"
            style={{ '--progress-value': `${percentage}%` }}
            role="img"
            aria-label={`Progress belajar ${percentage} persen`}
          >
            <div className="dashboard-progress-ring-center">
              <strong>{percentage}%</strong>
              <span>Selesai</span>
            </div>
          </div>
          <div className="dashboard-progress-details">
            <strong>{completedMeetings} dari {totalMeetings}</strong>
            <span>Modul selesai</span>
            <div className="dashboard-progress-bar" aria-hidden="true">
              <span style={{ width: `${percentage}%` }} />
            </div>
            <small>Terus lanjutkan, kamu sudah di jalur yang tepat!</small>
          </div>
        </div>
      </article>

      <article className="dashboard-panel dashboard-summary-panel">
        <div className="dashboard-panel-heading">
          <h2>Ringkasan</h2>
        </div>
        <div className="dashboard-summary-list">
          <div className="dashboard-summary-row">
            <span className="dashboard-summary-icon is-blue" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M3 18V5a2 2 0 0 1 2-2h3a4 4 0 0 1 4 4v14a4 4 0 0 0-4-4H4a1 1 0 0 1-1-1Z" />
                <path d="M21 18V5a2 2 0 0 0-2-2h-3a4 4 0 0 0-4 4v14a4 4 0 0 1 4-4h4a1 1 0 0 0 1-1Z" />
              </svg>
            </span>
            <span>Materi Selesai</span>
            <strong>{completedMeetings} / {totalMeetings}</strong>
            <span className="dashboard-summary-chevron" aria-hidden="true">›</span>
          </div>
          <div className="dashboard-summary-row">
            <span className="dashboard-summary-icon is-green" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <rect x="4" y="4" width="16" height="17" rx="2" />
                <path d="M9 4V2h6v2m-7 9 2.5 2.5L16 10" />
              </svg>
            </span>
            <span>Exam Selesai</span>
            <strong>{completedExams} / {totalExams}</strong>
            <span className="dashboard-summary-chevron" aria-hidden="true">›</span>
          </div>
          <div className="dashboard-summary-row">
            <span className="dashboard-summary-icon is-purple" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M8 21h8m-4-4v4M7 4h10v7a5 5 0 0 1-10 0zM7 7H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4" />
              </svg>
            </span>
            <span>Final Exam</span>
            <strong>{examSummary?.final_exam_completed ? '1 / 1' : '0 / 1'}</strong>
            <span className="dashboard-summary-chevron" aria-hidden="true">›</span>
          </div>
        </div>
      </article>
    </section>
  );
}
