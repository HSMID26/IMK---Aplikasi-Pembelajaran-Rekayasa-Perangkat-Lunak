import logo from '../assets/rplearn-logo.png';
import sidebarMascot from '../assets/login-mascot.png';
import './Sidebar.css';

const navigationItems = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M3 9.2 10 3l7 6.2v7.3a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5Z" />
        <path d="M7.5 17v-5h5v5" />
      </svg>
    ),
  },
  {
    id: 'materials',
    label: 'Materi RPL',
    icon: (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M3.5 4.5c2.4-.8 4.5-.5 6.5 1v11c-2-1.5-4.1-1.8-6.5-1Z" />
        <path d="M16.5 4.5c-2.4-.8-4.5-.5-6.5 1v11c2-1.5 4.1-1.8 6.5-1Z" />
      </svg>
    ),
  },
  {
    id: 'exams',
    label: 'Exam',
    icon: (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="4" y="3.5" width="12" height="14" rx="1.5" />
        <path d="M7 3.5v-1h6v1M7 8h6M7 11h6M7 14h3" />
      </svg>
    ),
  },
];

export default function Sidebar({
  activePage = 'dashboard',
  onNavigate,
}) {
  return (
    <aside className="dashboard-sidebar">
      <a className="dashboard-sidebar-brand" href="/" aria-label="RPLearn">
        <img src={logo} alt="RPLearn" />
      </a>

      <nav className="dashboard-sidebar-nav" aria-label="Navigasi utama">
        {navigationItems.map((item) => (
          <button
            key={item.id}
            className={`dashboard-sidebar-link${activePage === item.id ? ' is-active' : ''}`}
            type="button"
            aria-current={activePage === item.id ? 'page' : undefined}
            onClick={() => onNavigate?.(item.id)}
          >
            <span className="dashboard-sidebar-icon">{item.icon}</span>
            <span className="dashboard-sidebar-label">{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="dashboard-sidebar-promo">
        <img src={sidebarMascot} alt="" />
        <p>Belajar hari ini,<br />untuk masa depan yang<br />lebih baik!</p>
      </div>
    </aside>
  );
}
