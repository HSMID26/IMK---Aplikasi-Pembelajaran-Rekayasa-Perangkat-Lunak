import { useEffect, useRef, useState } from 'react';
import logo from '../assets/rplearn-logo.png';
import './Topbar.css';

export default function Topbar({
  user,
  userName,
  searchTerm,
  onSearch,
  onLogout,
  onNavigate,
  showBrand = false,
  searchPlaceholder = 'Cari materi, topik, atau fitur...',
  notifications: notificationItems,
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [notifications, setNotifications] = useState(
    notificationItems || [
      { id: 1, title: 'Materi baru tersedia', message: 'Materi pembelajaran terbaru sudah dapat dipelajari.', time: 'Baru saja', unread: true },
      { id: 2, title: 'Exam Check', message: 'Exam Check pada modul terbaru siap dikerjakan.', time: '1 jam lalu', unread: true },
      { id: 3, title: 'Progres belajar', message: 'Lanjutkan pembelajaran untuk mencapai targetmu.', time: 'Kemarin', unread: false },
    ]
  );
  const topbarUserRef = useRef(null);

  useEffect(() => {
    function closeMenus(event) {
      if (topbarUserRef.current?.contains(event.target)) return;
      setIsNotificationOpen(false);
      setIsMenuOpen(false);
      setIsProfileOpen(false);
    }

    document.addEventListener('mousedown', closeMenus);
    return () => document.removeEventListener('mousedown', closeMenus);
  }, []);

  useEffect(() => {
    if (notificationItems) setNotifications(notificationItems);
  }, [notificationItems]);

  const unreadCount = notifications.filter((notification) => notification.unread).length;

  return (
    <header className={`dashboard-topbar${showBrand ? ' has-brand' : ''}`}>
      {showBrand && (
        <a className="dashboard-topbar-brand" href="/" aria-label="RPLearn">
          <img src={logo} alt="RPLearn" />
        </a>
      )}
      <label className="dashboard-search">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4 4" />
        </svg>
        <input
          type="search"
          value={searchTerm}
          onChange={(event) => onSearch(event.target.value)}
          placeholder={searchPlaceholder}
          aria-label="Cari materi dan topik"
        />
      </label>

      <div className="dashboard-topbar-user" ref={topbarUserRef}>
        <div className="dashboard-notification-menu">
          <button
            className="dashboard-notification"
            type="button"
            aria-label={`Notifikasi${unreadCount ? `, ${unreadCount} belum dibaca` : ''}`}
            aria-haspopup="dialog"
            aria-expanded={isNotificationOpen}
            onClick={() => {
              setIsNotificationOpen((current) => !current);
              setIsMenuOpen(false);
              setIsProfileOpen(false);
            }}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M15.5 8a5.5 5.5 0 0 0-11 0c0 6-2 6-2 7.5h15C17.5 14 15.5 14 15.5 8ZM8 18h4" />
            </svg>
            {unreadCount > 0 && <i>{unreadCount > 9 ? '9+' : unreadCount}</i>}
          </button>

          {isNotificationOpen && (
            <section className="dashboard-notification-card" role="dialog" aria-label="Daftar notifikasi">
              <div className="dashboard-notification-header">
                <strong>Notifikasi</strong>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setNotifications((current) =>
                        current.map((notification) => ({ ...notification, unread: false }))
                      )
                    }
                  >
                    Tandai dibaca
                  </button>
                )}
              </div>

              <div className="dashboard-notification-list">
                {notifications.length > 0 ? notifications.map((notification) => (
                  <button
                    className={`dashboard-notification-item${notification.unread ? ' is-unread' : ''}`}
                    type="button"
                    key={notification.id}
                    onClick={() =>
                      setNotifications((current) =>
                        current.map((item) =>
                          item.id === notification.id ? { ...item, unread: false } : item
                        )
                      )
                    }
                  >
                    <span className="dashboard-notification-item-icon" aria-hidden="true">
                      <svg viewBox="0 0 20 20">
                        <path d="M10 2.5a6.5 6.5 0 0 1 6.5 6.5v3l1.5 2.5H2L3.5 12V9A6.5 6.5 0 0 1 10 2.5ZM7.5 16.5h5" />
                      </svg>
                    </span>
                    <span className="dashboard-notification-item-copy">
                      <strong>{notification.title}</strong>
                      <span>{notification.message}</span>
                      <small>{notification.time}</small>
                    </span>
                    {notification.unread && <i aria-label="Belum dibaca" />}
                  </button>
                )) : (
                  <div className="dashboard-notification-empty">Belum ada notifikasi.</div>
                )}
              </div>
            </section>
          )}
        </div>
        <div className="dashboard-user-menu">
          <button
            className="dashboard-user-trigger"
            type="button"
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            onClick={() => {
              setIsMenuOpen((current) => !current);
              setIsProfileOpen(false);
            }}
          >
            <span className="dashboard-user-avatar" aria-hidden="true">
              <svg viewBox="0 0 20 20">
                <circle cx="10" cy="7" r="3" />
                <path d="M4.5 17a5.5 5.5 0 0 1 11 0" />
              </svg>
            </span>
            <span className="dashboard-user-name">Halo, {userName}</span>
            <span className="dashboard-user-chevron" aria-hidden="true">
              <svg viewBox="0 0 16 16">
                <path d="m4 6 4 4 4-4" />
              </svg>
            </span>
          </button>

          {isMenuOpen && (
            <div className="dashboard-user-dropdown" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsMenuOpen(false);
                  if (onNavigate) {
                    onNavigate('profile');
                  } else {
                    setIsProfileOpen(true);
                  }
                }}
              >
                Lihat Profil
              </button>
              <button
                className="dashboard-user-logout"
                type="button"
                role="menuitem"
                onClick={onLogout}
              >
                Keluar
              </button>
            </div>
          )}

          {isProfileOpen && (
            <section className="dashboard-profile-card" aria-label="Profil pengguna">
              <button
                className="dashboard-profile-close"
                type="button"
                onClick={() => setIsProfileOpen(false)}
                aria-label="Tutup profil"
              >
                ×
              </button>
              <span className="dashboard-profile-avatar" aria-hidden="true">
                <svg viewBox="0 0 20 20">
                  <circle cx="10" cy="7" r="3" />
                  <path d="M4.5 17a5.5 5.5 0 0 1 11 0" />
                </svg>
              </span>
              <strong>{user?.name || userName}</strong>
              <span>{user?.email || 'Email belum tersedia'}</span>
              <small>{user?.role || 'Pelajar'}</small>
            </section>
          )}
        </div>
      </div>
    </header>
  );
}
