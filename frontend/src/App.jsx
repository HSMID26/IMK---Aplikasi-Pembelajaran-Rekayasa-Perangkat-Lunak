import { useEffect, useState } from 'react';
import DashboardPage from './pages/DashboardPage';
import ExamPage from './pages/ExamPage';
import LoginPage from './pages/LoginPage';
import MaterialsPage from './pages/MaterialsPage';
import ProfilePage from './pages/ProfilePage';
import RegistrationPage from './pages/RegistrationPage';

const CURRENT_PAGE_KEY = 'rplearn_current_page';
const AUTHENTICATED_PAGES = new Set(['dashboard', 'materials', 'exams', 'profile']);

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(
    () => Boolean(sessionStorage.getItem('rplearn_token'))
  );
  const [currentPage, setCurrentPage] = useState(() => {
    if (!sessionStorage.getItem('rplearn_token')) return 'login';

    const savedPage = sessionStorage.getItem(CURRENT_PAGE_KEY);
    return AUTHENTICATED_PAGES.has(savedPage) ? savedPage : 'dashboard';
  });
  const [previousPage, setPreviousPage] = useState(null);
  const [pendingMeetingNumber, setPendingMeetingNumber] = useState(null);

  useEffect(() => {
    localStorage.removeItem('rplearn_token');
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      sessionStorage.setItem(CURRENT_PAGE_KEY, currentPage);
    } else {
      sessionStorage.removeItem(CURRENT_PAGE_KEY);
    }
  }, [isAuthenticated, currentPage]);

  const handleLogout = () => {
    localStorage.removeItem('rplearn_token');
    sessionStorage.removeItem('rplearn_token');
    setPendingMeetingNumber(null);
    setIsAuthenticated(false);
    setCurrentPage('login');
  };

  const handleAuthenticated = () => {
    setIsAuthenticated(true);
    setCurrentPage('dashboard');
  };

  const handleNavigate = (page) => {
    if (page !== currentPage) {
      if (page !== 'materials') setPendingMeetingNumber(null);
      setPreviousPage(currentPage);
      setCurrentPage(page);
    }
  };

  const handleBackFromProfile = () => {
    const page = AUTHENTICATED_PAGES.has(previousPage) && previousPage !== 'profile'
      ? previousPage
      : 'dashboard';
    setCurrentPage(page);
  };

  const handleOpenRecentModule = (meetingNumber) => {
    setPendingMeetingNumber(meetingNumber);
    handleNavigate('materials');
  };

  const handleInitialMeetingHandled = () => {
    setPendingMeetingNumber(null);
  };

  if (!isAuthenticated) {
    if (currentPage === 'register') {
      return (
        <RegistrationPage
          onAuthenticated={handleAuthenticated}
          onLoginClick={() => setCurrentPage('login')}
        />
      );
    }

    return (
      <LoginPage
        onAuthenticated={handleAuthenticated}
        onRegisterClick={() => setCurrentPage('register')}
      />
    );
  }

  if (currentPage === 'materials') {
    return (
      <MaterialsPage
        onLogout={handleLogout}
        onNavigate={handleNavigate}
        initialMeetingNumber={pendingMeetingNumber}
        onInitialMeetingHandled={handleInitialMeetingHandled}
      />
    );
  }

  if (currentPage === 'exams') {
    return (
      <ExamPage
        onLogout={handleLogout}
        onNavigate={handleNavigate}
      />
    );
  }

  if (currentPage === 'profile') {
    return (
      <ProfilePage
        onLogout={handleLogout}
        onNavigate={handleNavigate}
        onBack={handleBackFromProfile}
      />
    );
  }

  return (
    <DashboardPage
      onLogout={handleLogout}
      onNavigate={handleNavigate}
      onOpenRecentModule={handleOpenRecentModule}
    />
  );
}
