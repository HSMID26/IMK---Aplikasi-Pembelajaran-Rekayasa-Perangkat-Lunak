import ChatbotLauncher from '../components/dashboard/ChatbotLauncher';
import Sidebar from '../components/Sidebar';
import Topbar from '../components/Topbar';
import './DashboardPage.css';
import './FinalExamPage.css';

function FinalExamIcon({ kind = 'clipboard' }) {
  if (kind === 'book') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4.5 5.5c2.8-.9 5.3-.4 7.5 1.4v12c-2.2-1.8-4.7-2.3-7.5-1.4z" />
        <path d="M19.5 5.5c-2.8-.9-5.3-.4-7.5 1.4v12c2.2-1.8 4.7-2.3 7.5-1.4z" />
      </svg>
    );
  }

  if (kind === 'clock') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }

  if (kind === 'chart') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4.5 4.5v15h15" />
        <path d="M8 16v-4m4 4V7m4 9v-7" />
      </svg>
    );
  }

  if (kind === 'info') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5m0-8h.01" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="3.5" width="14" height="17" rx="2" />
      <path d="M9 3.5v-1h6v1M8.5 10l2 2 5-5M8.5 16h7" />
    </svg>
  );
}

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
}

export default function FinalExamPage({
  user,
  userName,
  onLogout,
  onNavigate,
  backendOnline,
  exam,
  questions,
  currentQuestionIndex,
  onQuestionChange,
  answers,
  onAnswerSelect,
  timeLeft,
  answeredCount,
  progressWidth,
  actionError,
  isSubmitting,
  onSubmit,
  onBack,
}) {
  const activeQuestion = questions[currentQuestionIndex] || null;
  const answeredPercent = questions.length
    ? (answeredCount / questions.length) * 100
    : 0;

  return (
    <div className="dashboard-shell exam-shell final-exam-shell">
      <Sidebar activePage="exams" onNavigate={onNavigate} />

      <div className="dashboard-main exam-main final-exam-main">
        <Topbar
          user={user}
          userName={userName}
          searchTerm=""
          onSearch={() => {}}
          onLogout={onLogout}
          onNavigate={onNavigate}
        />

        <main className="final-exam-layout">
          <section className="final-exam-main-column">
            <nav className="final-exam-breadcrumbs" aria-label="Breadcrumb">
              <button type="button" onClick={onBack} aria-label="Kembali ke ujian">
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="m3 9 7-6 7 6M5 8v9h10V8M8 17v-5h4v5" />
                </svg>
              </button>
              <span>›</span>
              <button type="button" onClick={onBack}>Exam</button>
              <span>›</span>
              <strong>Final Exam</strong>
            </nav>

            <section className="final-exam-title-card">
              <span className="final-exam-title-icon"><FinalExamIcon /></span>
              <div className="final-exam-title-copy">
                <h1>Final Exam</h1>
                <p>Uji pemahaman seluruh materi RPL melalui Final Exam.</p>
              </div>
              <span className="final-exam-mode-pill">
                <FinalExamIcon kind="info" /> Kerjakan dengan Teliti
              </span>
              <div className="final-exam-metadata">
                <span><FinalExamIcon kind="book" /> {questions.length} soal</span>
                <span><FinalExamIcon kind="clock" /> {exam.duration_minutes} menit</span>
                <span><FinalExamIcon kind="chart" /> Nilai minimal {exam.passing_score}%</span>
              </div>
            </section>

            {actionError && (
              <div className="dashboard-error final-exam-error" role="alert">
                <span aria-hidden="true">!</span>
                <p>{actionError}</p>
              </div>
            )}

            {activeQuestion && (
              <>
                <section className="final-exam-question-card">
                  <div className="final-exam-progress-heading">
                    <strong>Soal {currentQuestionIndex + 1} dari {questions.length}</strong>
                    <span><FinalExamIcon kind="clock" /> {formatTime(timeLeft)}</span>
                  </div>
                  <div
                    className="final-exam-progress-track"
                    role="progressbar"
                    aria-label="Progres pengerjaan Final Exam"
                    aria-valuemin="0"
                    aria-valuemax={questions.length}
                    aria-valuenow={currentQuestionIndex + 1}
                  >
                    <i style={{ width: progressWidth }} />
                  </div>
                  <span className="final-exam-question-type">◉ Pilihan Ganda</span>
                  <h2>{activeQuestion.question_text}</h2>
                  <div className="final-exam-options">
                    {(activeQuestion.options || []).map((option) => {
                      const isSelected = answers[activeQuestion.id] === option.id;
                      return (
                        <button
                          className={`final-exam-option${isSelected ? ' is-selected' : ''}`}
                          key={option.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => onAnswerSelect(activeQuestion.id, option.id)}
                        >
                          <span className="final-exam-radio" />
                          <strong>{option.option_key}.</strong>
                          <span>{option.option_text}</span>
                        </button>
                      );
                    })}
                  </div>
                  <aside className="final-exam-question-hint">
                    <FinalExamIcon kind="info" />
                    <div>
                      <strong>Petunjuk</strong>
                      <p>Pilih salah satu jawaban yang paling tepat. Pastikan Anda memahami konsep yang telah dipelajari pada modul terkait.</p>
                    </div>
                  </aside>
                </section>

                <div className="final-exam-actions">
                  <button
                    className="final-exam-button final-exam-button-secondary"
                    type="button"
                    disabled={currentQuestionIndex === 0}
                    onClick={() => onQuestionChange((index) => Math.max(0, index - 1))}
                  >
                    <span aria-hidden="true">←</span> Sebelumnya
                  </button>
                  {currentQuestionIndex < questions.length - 1 ? (
                    <button
                      className="final-exam-button final-exam-button-primary"
                      type="button"
                      onClick={() => onQuestionChange((index) => Math.min(questions.length - 1, index + 1))}
                    >
                      Selanjutnya <span aria-hidden="true">→</span>
                    </button>
                  ) : (
                    <button
                      className="final-exam-button final-exam-button-primary"
                      type="button"
                      disabled={isSubmitting}
                      onClick={onSubmit}
                    >
                      {isSubmitting ? 'Mengirim...' : 'Selesaikan Ujian'} <span aria-hidden="true">✓</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </section>

          <aside className="final-exam-sidebar">
            <section className="final-exam-info-card">
              <h2>Informasi Exam</h2>
              <div className="final-exam-info-content">
                <div
                  className="final-exam-ring"
                  style={{ '--final-exam-progress': `${answeredPercent}%` }}
                  role="img"
                  aria-label={`${answeredCount} dari ${questions.length} soal terjawab`}
                >
                  <div>
                    <strong>{answeredCount}/{questions.length}</strong>
                    <span>Soal Terjawab</span>
                  </div>
                </div>
                <div className="final-exam-stats">
                  <span><i className="is-answered" /> Terjawab <b>{answeredCount}</b></span>
                  <span><i className="is-current" /> Belum Dijawab <b>{questions.length - answeredCount}</b></span>
                  <span className="final-exam-time">
                    <FinalExamIcon kind="clock" />
                    <span>Waktu Tersisa<strong>{formatTime(timeLeft)}</strong></span>
                  </span>
                </div>
              </div>
              <div className="final-exam-info-track"><i style={{ width: `${answeredPercent}%` }} /></div>
            </section>

            <section className="final-exam-navigation-card">
              <h2>Navigasi Soal</h2>
              <div className="final-exam-number-grid">
                {questions.map((question, index) => {
                  const isAnswered = answers[question.id] != null;
                  return (
                    <button
                      className={[
                        index === currentQuestionIndex ? 'is-current' : '',
                        isAnswered ? 'is-answered' : '',
                      ].filter(Boolean).join(' ')}
                      key={question.id}
                      type="button"
                      aria-label={`Ke soal ${index + 1}${isAnswered ? ', sudah dijawab' : ', belum dijawab'}`}
                      aria-current={index === currentQuestionIndex ? 'step' : undefined}
                      onClick={() => onQuestionChange(index)}
                    >
                      {index + 1}
                    </button>
                  );
                })}
              </div>
              <div className="final-exam-legend">
                <span><i className="is-answered" /> Sudah dijawab</span>
                <span><i className="is-current" /> Sedang dikerjakan</span>
                <span><i className="is-unanswered" /> Belum dijawab</span>
              </div>
              <p className="final-exam-reminder">
                <FinalExamIcon kind="info" />
                <span>Pastikan Anda menyelesaikan semua soal sebelum waktu habis.</span>
              </p>
            </section>
          </aside>
        </main>
      </div>

      <ChatbotLauncher isDbConnected={backendOnline} />
    </div>
  );
}
