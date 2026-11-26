import { useEffect, useState } from 'react';
import ChatbotLauncher from '../components/dashboard/ChatbotLauncher';
import Sidebar from '../components/Sidebar';
import Topbar from '../components/Topbar';
import LearningOverview from '../components/dashboard/LearningOverview';
import MotivationCard from '../components/dashboard/MotivationCard';
import OverviewCards from '../components/dashboard/OverviewCards';
import RecentModules from '../components/dashboard/RecentModules';
import WelcomeBanner from '../components/dashboard/WelcomeBanner';
import { api } from '../services/api';
import './DashboardPage.css';

export default function DashboardPage({ onLogout, onNavigate, onOpenRecentModule }) {
  const [dashboard, setDashboard] = useState(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    let isCurrent = true;

    async function loadDashboard() {
      const [healthResult, dashboardResult] = await Promise.allSettled([
        api.getHealth(),
        api.getDashboardSummary(),
      ]);

      if (!isCurrent) return;

      if (healthResult.status === 'fulfilled') {
        setBackendOnline(true);
      } else {
        setBackendOnline(false);
      }

      if (dashboardResult.status === 'fulfilled') {
        const summary = dashboardResult.value?.data;
        if (summary && typeof summary === 'object') {
          setDashboard(summary);
          setErrorMessage('');
        } else {
          setDashboard(null);
          setErrorMessage('Format data dashboard tidak sesuai.');
        }
      } else {
        setDashboard(null);
        setErrorMessage(
          dashboardResult.reason?.message || 'Gagal memuat ringkasan dashboard.'
        );
      }

      setIsLoading(false);
    }

    loadDashboard();

    return () => {
      isCurrent = false;
    };
  }, []);

  const userName = dashboard?.user?.name?.split(' ')[0] || 'Pelajar';
  const learningProgress = dashboard?.learning_progress;
  const examSummary = dashboard?.exam_summary;
  const recentModules = dashboard?.recent_modules || [];

  return (
    <div className="dashboard-shell">
      <Sidebar
        activePage="dashboard"
        onNavigate={onNavigate}
      />

      <div className="dashboard-main">
        <Topbar
          user={dashboard?.user}
          userName={userName}
          searchTerm={searchTerm}
          onSearch={setSearchTerm}
          onLogout={onLogout}
          onNavigate={onNavigate}
        />

        <main className="dashboard-content">
          <WelcomeBanner userName={userName} />

          {errorMessage && (
            <div className="dashboard-error" role="status">
              <span aria-hidden="true">!</span>
              <p>{errorMessage}</p>
            </div>
          )}

          <OverviewCards
            totalMeetings={learningProgress?.total_meetings || 0}
            totalExams={examSummary?.total_exams || 0}
            progress={learningProgress?.progress_percentage || 0}
          />

          <LearningOverview
            learningProgress={learningProgress}
            examSummary={examSummary}
          />

          <div className="dashboard-bottom-grid">
            <RecentModules
              modules={recentModules}
              loading={isLoading}
              searchTerm={searchTerm}
              onViewAll={() => onNavigate?.('materials')}
              onOpenModule={onOpenRecentModule}
            />
            <MotivationCard onNavigate={onNavigate} />
          </div>
        </main>
      </div>

      <ChatbotLauncher isDbConnected={backendOnline} />
    </div>
  );
}
