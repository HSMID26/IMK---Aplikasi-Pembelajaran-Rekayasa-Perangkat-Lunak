import './RecentModules.css';

function formatDate(value) {
  if (!value) return 'Mulai belajar';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Tanggal tidak tersedia';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export default function RecentModules({ modules, loading, searchTerm, onViewAll, onOpenModule }) {
  const search = searchTerm.trim().toLocaleLowerCase('id');
  const visibleModules = modules.filter((module) => {
    const text = `${module.meeting_title || ''} ${module.submaterial_title || ''}`.toLocaleLowerCase('id');
    return text.includes(search);
  });

  return (
    <section className="dashboard-panel dashboard-recent-panel">
      <div className="dashboard-panel-heading">
        <h2>Modul Terakhir Diakses</h2>
        <button type="button" onClick={onViewAll}>
          Lihat Semua <span aria-hidden="true">›</span>
        </button>
      </div>

      {loading ? (
        <p className="dashboard-recent-empty">Memuat aktivitas belajar...</p>
      ) : visibleModules.length === 0 ? (
        <p className="dashboard-recent-empty">
          {search ? 'Materi yang dicari tidak ditemukan.' : 'Belum ada aktivitas belajar.'}
        </p>
      ) : (
        <ol className="dashboard-recent-list">
          {visibleModules.slice(0, 3).map((module, index) => {
            const meetingNumber = Number(module.meeting_number);
            const displayedNumber = module.meeting_number || index + 1;
            const rowContent = (
              <>
                <span className="dashboard-recent-number">{displayedNumber}</span>
                <div className="dashboard-recent-copy">
                  <strong>Modul {displayedNumber} - {module.meeting_title}</strong>
                  <span>{module.submaterial_title || 'Materi pembelajaran'}</span>
                </div>
                <time dateTime={module.completed_at || undefined}>
                  {formatDate(module.completed_at)}
                </time>
                <span className="dashboard-recent-chevron" aria-hidden="true">›</span>
              </>
            );

            return (
              <li key={`${module.meeting_id}-${module.submaterial_id || index}`}>
                {Number.isSafeInteger(meetingNumber) && meetingNumber > 0 ? (
                  <button
                    className="dashboard-recent-item"
                    type="button"
                    aria-label={`Buka Modul ${meetingNumber}`}
                    onClick={() => onOpenModule?.(meetingNumber)}
                  >
                    {rowContent}
                  </button>
                ) : (
                  <div className="dashboard-recent-item">{rowContent}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
