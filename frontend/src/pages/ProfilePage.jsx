import { useEffect, useState } from 'react';
import Topbar from '../components/Topbar';
import logo from '../assets/rplearn-logo.png';
import { api } from '../services/api';
import './DashboardPage.css';
import './ProfilePage.css';

function ProfileIcon({ name }) {
  const icons = {
    calendar: <><rect x="3.5" y="5" width="13" height="12" rx="1.5" /><path d="M6.5 3.5v3M13.5 3.5v3M3.5 8.5h13" /></>,
    camera: <><path d="M3 7h3l1.5-2h5L14 7h3v9H3z" /><circle cx="10" cy="11.5" r="2.5" /></>,
    clock: <><circle cx="10" cy="10" r="7" /><path d="M10 6v4l2.5 1.5" /></>,
    download: <><path d="M10 3v9m-3-3 3 3 3-3M4 13v4h12v-4" /></>,
    edit: <><path d="m4 13.5-.8 3.3 3.3-.8L16 6.5 13.5 4z" /><path d="m11.8 5.7 2.5 2.5" /></>,
    email: <><rect x="3" y="4.5" width="14" height="11" rx="1.5" /><path d="m4 6 6 4.5L16 6" /></>,
    file: <><path d="M5 2.5h7l4 4V17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1Z" /><path d="M12 2.5v4h4M7 11h6M7 14h6" /></>,
    modules: <><path d="M3 5.5 10 2l7 3.5-7 3.5zM3 10l7 3.5 7-3.5M3 14.5 10 18l7-3.5" /></>,
    activity: <><path d="M2.5 10h3l2-4.5 4 9 2.5-6 1.5 2h2" /><circle cx="10" cy="10" r="8" /></>,
    star: <path d="m10 2.5 2.3 4.7 5.2.8-3.8 3.7.9 5.2-4.6-2.5-4.6 2.5.9-5.2-3.8-3.7 5.2-.8z" />,
    back: <><path d="m11.5 4-6 6 6 6" /><path d="M6 10h9" /></>,
  };
  return <svg viewBox="0 0 20 20" aria-hidden="true">{icons[name]}</svg>;
}

function formatDate(value) {
  if (!value) return 'Belum ditentukan';
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return 'Belum ditentukan';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function validImageUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value, window.location.origin);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function GradeReport({ data }) {
  const stats = data.statistics || {};
  const modules = data.modules || [];
  return (
    <section className="profile-print-report" aria-label="Daftar nilai">
      <header className="profile-print-header">
        <div>
          <img src={logo} alt="RPLearn" />
          <span>Platform Pembelajaran Rekayasa Perangkat Lunak</span>
        </div>
        <p>Dibuat {formatDate(data.generated_at)}</p>
      </header>
      <div className="profile-print-title">
        <h1>Daftar Nilai</h1>
        <p>RPLearn - Mahasiswa Perangkat Lunak</p>
      </div>
      <div className="profile-print-student">
        <div className="profile-print-student-name">
          <span className="profile-print-student-avatar" aria-hidden="true">
            {(data.student?.name || 'M').slice(0, 1).toUpperCase()}
          </span>
          <div>
            <strong>{data.student?.name || 'Mahasiswa'}</strong>
            <span>{data.student?.student_code || data.student?.email || 'Mahasiswa'}</span>
          </div>
        </div>
        <div className="profile-print-period">
          <span>Periode Belajar</span>
          <strong>{formatDate(data.student?.study_start_date)} – {formatDate(data.student?.study_end_date)}</strong>
        </div>
      </div>
      <table>
        <thead>
          <tr><th>No</th><th>Kode / Pertemuan</th><th>Mata Kuliah / Topik</th><th>Nilai</th></tr>
        </thead>
        <tbody>
          {modules.map((module, index) => (
            <tr key={module.meeting_number}>
              <td>{index + 1}</td>
              <td>Modul {module.meeting_number}</td>
              <td>{module.title}</td>
              <td><span className={`profile-print-score${module.score == null ? ' is-empty' : ''}`}>{module.score == null ? '—' : Number(module.score).toFixed(0)}</span></td>
            </tr>
          ))}
          {data.final_exam && (
            <tr>
              <td>{modules.length + 1}</td>
              <td>Final Exam</td>
              <td>{data.final_exam.title}</td>
              <td><span className={`profile-print-score${data.final_exam.score == null ? ' is-empty' : ''}`}>{data.final_exam.score == null ? '—' : Number(data.final_exam.score).toFixed(0)}</span></td>
            </tr>
          )}
          {modules.length === 0 && !data.final_exam && (
            <tr><td colSpan="4">Belum ada nilai yang dapat ditampilkan.</td></tr>
          )}
        </tbody>
      </table>
      <div className="profile-print-summary">
        <div>
          <span>Rata-rata Nilai</span>
          <strong>{Number(stats.average_score || 0).toFixed(1)}</strong>
        </div>
        <div>
          <span>Predikat</span>
          <strong>{stats.gpa_predicate || 'Belum ada predikat'}</strong>
        </div>
      </div>
      <footer className="profile-print-footer">
        Nilai dihitung berdasarkan hasil ujian terbaik pada setiap modul.
      </footer>
    </section>
  );
}

export default function ProfilePage({ onLogout, onNavigate, onBack }) {
  const [dashboard, setDashboard] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [printData, setPrintData] = useState(null);
  const [draft, setDraft] = useState({ name: '', avatar_url: '', study_start_date: '', study_end_date: '' });
  const user = dashboard?.user;

  useEffect(() => {
    let active = true;
    api.getDashboardSummary()
      .then((response) => {
        if (!active) return;
        if (!response?.data?.user) throw new Error('Data profil tidak tersedia.');
        setDashboard(response.data);
      })
      .catch((error) => {
        if (active) setPageError(error.message || 'Gagal memuat profil.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!printData) return undefined;
    const clearPrintData = () => setPrintData(null);
    window.addEventListener('afterprint', clearPrintData);
    const timeoutId = window.setTimeout(() => window.print(), 0);
    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener('afterprint', clearPrintData);
    };
  }, [printData]);

  function openEditor() {
    setActionError('');
    setSuccessMessage('');
    setDraft({
      name: user?.name || '',
      avatar_url: user?.avatar_url || '',
      study_start_date: user?.study_start_date ? String(user.study_start_date).slice(0, 10) : '',
      study_end_date: user?.study_end_date ? String(user.study_end_date).slice(0, 10) : '',
    });
    setIsEditing(true);
  }

  async function saveProfile(event) {
    event.preventDefault();
    setActionError('');
    if (draft.study_start_date && draft.study_end_date && draft.study_end_date < draft.study_start_date) {
      setActionError('Tanggal akhir belajar harus sama atau setelah tanggal mulai.');
      return;
    }

    setIsSaving(true);
    try {
      const response = await api.updateProfile({
        ...draft,
        avatar_url: draft.avatar_url || user?.avatar_url || null,
      });
      const updatedUser = response.data?.user || response.data;
      if (!updatedUser?.id) throw new Error('Data profil dari server tidak sesuai.');
      setDashboard((current) => ({ ...current, user: updatedUser }));
      setIsEditing(false);
      setSuccessMessage('Profil berhasil diperbarui.');
    } catch (error) {
      setActionError(error.message || 'Gagal memperbarui profil.');
    } finally {
      setIsSaving(false);
    }
  }

  async function downloadGrades() {
    setActionError('');
    setSuccessMessage('');
    setIsDownloading(true);
    try {
      const response = await api.getGradeReportPDFData();
      if (!response?.data?.student || !Array.isArray(response.data.modules)) {
        throw new Error('Format transkrip nilai dari server tidak sesuai.');
      }
      setPrintData(response.data);
    } catch (error) {
      setActionError(error.message || 'Gagal memuat transkrip nilai.');
    } finally {
      setIsDownloading(false);
    }
  }

  const completedModules = Number(dashboard?.learning_progress?.completed_meetings) || 0;
  const totalModules = Number(dashboard?.learning_progress?.total_meetings) || 0;
  const moduleProgress = totalModules ? Math.min(100, Math.round((completedModules / totalModules) * 100)) : 0;
  const completedExams = Number(dashboard?.exam_summary?.completed_exams) || 0;
  const averageScore = Number(dashboard?.exam_summary?.average_score) || 0;
  const imageUrl = validImageUrl(user?.avatar_url);

  return (
    <div className={`dashboard-shell profile-shell${printData ? ' is-printing-report' : ''}`}>
      <div className="dashboard-main profile-main">
        <Topbar
          user={user}
          userName={user?.name?.split(' ')[0] || 'Pelajar'}
          searchTerm=""
          onSearch={() => {}}
          onLogout={onLogout}
          onNavigate={onNavigate}
          showBrand
        />
        <main className="profile-content">
          <button className="profile-back-button" type="button" onClick={onBack || (() => onNavigate?.('dashboard'))}>
            <ProfileIcon name="back" /> Kembali
          </button>
          {pageError && <div className="dashboard-error profile-alert" role="alert"><span>!</span><p>{pageError}</p></div>}
          {!isEditing && actionError && <div className="dashboard-error profile-alert" role="alert"><span>!</span><p>{actionError}</p></div>}
          {successMessage && <div className="profile-success" role="status">{successMessage}</div>}

          {isLoading ? (
            <div className="profile-loading" role="status">Memuat profil...</div>
          ) : user ? (
            <div className="profile-grid">
              <div className="profile-main-column">
                <section className="profile-identity-card">
                  <div className="profile-avatar">
                    {imageUrl ? (
                      <img src={imageUrl} alt="" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
                    ) : (
                      <svg className="profile-avatar-illustration" viewBox="0 0 96 96" aria-hidden="true">
                        <circle cx="48" cy="48" r="48" fill="#dbeaff" stroke="none" />
                        <path d="M17 96c2-20 13-29 31-29s29 9 31 29" fill="#2388e9" stroke="none" />
                        <path d="M39 61h18v15H39z" fill="#eaa57e" stroke="none" />
                        <path d="M29 40c0-17 8-27 19-27s19 10 19 27v10c0 12-8 21-19 21S29 62 29 50z" fill="#f3b58f" stroke="none" />
                        <path d="M28 42c-3-18 5-30 20-30 14 0 22 10 20 29l-5-7-7-8c-6 7-14 10-28 10z" fill="#24395c" stroke="none" />
                        <path d="M37 45h.1M58 45h.1" fill="none" stroke="#273d5f" strokeWidth="4" />
                        <path d="M42 56c4 4 9 4 13 0" fill="none" stroke="#b65c53" strokeWidth="2" />
                      </svg>
                    )}
                    <button type="button" aria-label="Ubah profil dan foto" onClick={openEditor}>
                      <ProfileIcon name="camera" />
                    </button>
                  </div>
                  <div className="profile-identity-copy">
                    <h1>{user.name}</h1>
                    <span className="profile-role">{user.role === 'student' ? 'Mahasiswa' : user.role || 'Pelajar'}</span>
                    <p><ProfileIcon name="email" /> {user.email}</p>
                  </div>
                  <button className="profile-edit-button" type="button" onClick={openEditor}>
                    <ProfileIcon name="edit" /> Ubah Profil
                  </button>
                </section>

                <section className="profile-learning-card">
                  <h2><ProfileIcon name="modules" /> Informasi Pembelajaran</h2>
                  <div className="profile-study-dates">
                    <div><span><ProfileIcon name="calendar" /> Tanggal Mulai Belajar</span><strong>{formatDate(user.study_start_date)}</strong></div>
                    <div><span><ProfileIcon name="calendar" /> Tanggal Akhir Belajar</span><strong>{formatDate(user.study_end_date)}</strong></div>
                  </div>
                  <div className="profile-download-card">
                    <span className="profile-download-icon"><ProfileIcon name="file" /></span>
                    <div>
                      <h3>Unduh Nilai</h3>
                      <p>Unduh ringkasan nilai dan progres belajar dalam format PDF.</p>
                      <button type="button" disabled={isDownloading} onClick={downloadGrades}>
                        <ProfileIcon name="download" /> {isDownloading ? 'Menyiapkan...' : 'Unduh Nilai'}
                      </button>
                    </div>
                  </div>
                </section>
              </div>

              <aside className="profile-activity-card">
                <h2><ProfileIcon name="activity" /> Ringkasan Aktivitas</h2>
                <div className="profile-activity-item">
                  <span className="profile-activity-icon is-blue"><ProfileIcon name="modules" /></span>
                  <div className="profile-activity-details">
                    <div><span>Modul Selesai</span><strong>{completedModules} / {totalModules}</strong></div>
                    <div className="profile-progress-track"><i style={{ width: `${moduleProgress}%` }} /></div>
                    <small>{moduleProgress}%</small>
                  </div>
                </div>
                <div className="profile-activity-item">
                  <span className="profile-activity-icon is-green"><ProfileIcon name="star" /></span>
                  <div className="profile-activity-details profile-score-details">
                    <span>Nilai Rata-rata</span>
                    <strong className={completedExams ? '' : 'is-empty'}>{completedExams ? `${averageScore.toFixed(0)} / 100` : 'Belum ada nilai'}</strong>
                    {completedExams > 0 && <div className="profile-score-track"><i style={{ width: `${Math.min(100, averageScore)}%` }} /></div>}
                  </div>
                </div>
                <div className="profile-activity-item">
                  <span className="profile-activity-icon is-blue"><ProfileIcon name="clock" /></span>
                  <div className="profile-activity-details profile-time-details">
                    <span>Total Waktu Belajar</span>
                    <strong className="is-empty">Belum tercatat</strong>
                  </div>
                </div>
              </aside>
            </div>
          ) : null}
        </main>
      </div>

      {isEditing && (
        <div className="profile-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !isSaving) setIsEditing(false);
        }}>
          <section className="profile-edit-modal" role="dialog" aria-modal="true" aria-labelledby="profile-edit-title">
            <header>
              <div><h2 id="profile-edit-title">Ubah Profil</h2><p>Perbarui nama, foto, dan periode belajar.</p></div>
              <button type="button" aria-label="Tutup" disabled={isSaving} onClick={() => setIsEditing(false)}>×</button>
            </header>
            <form onSubmit={saveProfile}>
              <label>Nama lengkap
                <input required minLength="2" maxLength="100" value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />
              </label>
              <label>URL foto profil
                <input type="url" maxLength="255" placeholder="https://contoh.com/foto.jpg" value={draft.avatar_url} onChange={(event) => setDraft((current) => ({ ...current, avatar_url: event.target.value }))} />
              </label>
              <div className="profile-modal-date-grid">
                <label>Tanggal mulai belajar
                  <input type="date" value={draft.study_start_date} onChange={(event) => setDraft((current) => ({ ...current, study_start_date: event.target.value }))} />
                </label>
                <label>Tanggal akhir belajar
                  <input type="date" value={draft.study_end_date} onChange={(event) => setDraft((current) => ({ ...current, study_end_date: event.target.value }))} />
                </label>
              </div>
              {actionError && <p className="profile-modal-error" role="alert">{actionError}</p>}
              <footer>
                <button type="button" disabled={isSaving} onClick={() => setIsEditing(false)}>Batal</button>
                <button type="submit" disabled={isSaving}>{isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}</button>
              </footer>
            </form>
          </section>
        </div>
      )}
      {printData && <GradeReport data={printData} />}
    </div>
  );
}
