import { Community } from './Community';
import { ComplaintMap } from './Maps';
import { useLanguage } from './Language';
import Workspace from './Workspace';
import Dashboard from './Dashboard';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { clearSession, getUser, request, setSession } from './api';
import { Icon } from './ComplaintUI';
import { AuthPage } from './AuthPage';
import { ComplaintsPage } from './ComplaintsPage';
import { ProfilePage } from './ProfilePage';
import { NewComplaint } from './NewComplaint';
import { ComplaintModal } from './ComplaintModal';

const screenPaths = {
  dashboard: '/',
  map: '/map',
  community: '/community',
  complaints: '/complaints',
  new: '/report',
  profile: '/profile',
};

const pathScreens = Object.fromEntries(
  Object.entries(screenPaths).map(([screen, path]) => [path, screen])
);

export default function App() {
  const { t } = useLanguage();

  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(getUser());
  const [screen, setScreen] = useState(() => pathScreens[location.pathname] || 'dashboard');
  const [complaints, setComplaints] = useState([]);
  const [stats, setStats] = useState(null);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const reviewOnly =
    screen === 'complaints' && statusFilter === 'Manual review' && user?.role === 'admin';
  const generation = useRef(0);
  const [activeComplaint, setActiveComplaint] = useState(null);
  const [modal, setModal] = useState(false);
  const notify = (message) => {
    setToast(t(message));
    window.setTimeout(() => setToast(''), 3200);
  };
  const load = async () => {
    const current = ++generation.current;
    if (!user) return;
    const filter = screen === 'complaints' && !reviewOnly ? statusFilter : 'All';
    setLoading(true);
    setError('');
    try {
      const [list, dashboard] = await Promise.all([
        request(
          `/complaints?status=${encodeURIComponent(filter)}&search=${encodeURIComponent(screen === 'complaints' ? query : '')}${reviewOnly ? '&review=required' : ''}`
        ),
        ['admin', 'staff'].includes(user.role) ? request('/complaints/stats') : Promise.resolve(null),
      ]);
      if (current !== generation.current) return;
      setComplaints(list.complaints || []);
      if (dashboard) setStats(dashboard.stats);
      if (user.role === 'admin') {
        const team = await request('/complaints/staff');
        if (current === generation.current) setStaff(team.staff || []);
      }
    } catch (e) {
      if (current !== generation.current) return;
      setComplaints([]);
      setStats(null);
      setStaff([]);
      setError(e.message);
    } finally {
      if (current === generation.current) setLoading(false);
    }
  };

  useEffect(() => {
    const nextScreen = pathScreens[location.pathname] || 'dashboard';
    setScreen(nextScreen);
    if (nextScreen === 'complaints') {
      const requestedStatus = new URLSearchParams(location.search).get('status') || 'All';
      setStatusFilter(
        ['All', 'Pending', 'In Progress', 'Resolved', 'Overdue', 'Manual review'].includes(
          requestedStatus
        )
          ? requestedStatus
          : 'All'
      );
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (user && screen !== 'profile' && !(screen === 'community' && user.role === 'citizen')) load();
  }, [user, screen, statusFilter, query, reviewOnly]);

  const navigateScreen = (nextScreen, status = 'All', { replace = false } = {}) => {
    setScreen(nextScreen);
    if (nextScreen === 'complaints') {
      setStatusFilter(status);
    }
    const path = screenPaths[nextScreen] || '/';
    const search =
      nextScreen === 'complaints' && status !== 'All' ? `?status=${encodeURIComponent(status)}` : '';
    navigate(`${path}${search}`, { replace });
  };

  const logout = () => {
    generation.current++;
    setComplaints([]);
    setStats(null);
    setStaff([]);
    setQuery('');
    setModal(false);
    setError('');
    setToast('');
    setLoading(false);
    setActiveComplaint(null);
    clearSession();
    setUser(null);
    navigateScreen('dashboard', 'All', { replace: true });
  };
  const showComplaints = (status = 'All') => {
    setQuery('');
    navigateScreen('complaints', status);
  };
  const saveProfile = async (profile) => {
    try {
      const result = await request('/auth/profile', { method: 'PATCH', body: JSON.stringify(profile) });
      setUser(result.user);
      localStorage.setItem('civicai_user', JSON.stringify(result.user));
      notify('Profile saved');
    } catch (e) {
      setError(e.message);
    }
  };
  const openComplaint = (complaint) => {
    setActiveComplaint(complaint);
    setModal(true);
  };

  const updateComplaint = async (id, data, feedback = false) => {
    await request(`/complaints/${id}${feedback ? '/feedback' : ''}`, {
      method: feedback ? 'POST' : 'PATCH',
      body: feedback ? JSON.stringify(data) : data,
    });
    notify(
      feedback
        ? data.action === 'confirm'
          ? t('Repair confirmed')
          : t('Report reopened')
        : t('Complaint updated')
    );
    setModal(false);
    setActiveComplaint(null);
    await load();
  };

  if (!user)
    return (
      <AuthPage
        onAuth={(data) => {
          setSession(data);
          setUser(data.user);
          navigateScreen('dashboard', 'All', { replace: true });
        }}
      />
    );

  return (
    <>
      <Workspace
        user={user}
        screen={screen}
        status={statusFilter}
        stats={stats}
        onInboxChange={() => {
          if (['dashboard', 'complaints', 'map'].includes(screen)) load();
        }}
        go={navigateScreen}
        filter={showComplaints}
        logout={logout}
        open={openComplaint}
        search={(text) => {
          setQuery(text);
          navigateScreen('complaints');
        }}
      >
        {error && (
          <div className="alert-error" role="alert">
            {t(error)}
            <button onClick={() => setError('')}>{t('Dismiss')}</button>
          </div>
        )}
        {screen === 'profile' ? (
          <ProfilePage user={user} onSave={saveProfile} />
        ) : screen === 'map' ? (
          <ComplaintMap user={user} complaints={complaints} loading={loading} open={openComplaint} />
        ) : screen === 'community' && user.role === 'citizen' ? (
          <Community />
        ) : screen === 'new' && user.role === 'citizen' ? (
          <NewComplaint
            onSupported={() => {
              navigateScreen('community');
              notify(t('Supported'));
            }}
            onDone={(result) => {
              showComplaints();
              notify(
                result.manualReviewRequired
                  ? t('Submitted for admin review')
                  : t('Sent to') + ' ' + t(result.department)
              );
            }}
          />
        ) : screen === 'complaints' ? (
          <ComplaintsPage
            user={user}
            complaints={complaints}
            loading={loading}
            query={query}
            setQuery={setQuery}
            status={statusFilter}
            stats={stats}
            reviewOnly={reviewOnly}
            setStatus={(value) => navigateScreen('complaints', value, { replace: true })}
            open={openComplaint}
            onQuickUpdate={updateComplaint}
            go={navigateScreen}
          />
        ) : (
          <Dashboard
            user={user}
            complaints={complaints}
            stats={stats}
            loading={loading}
            open={openComplaint}
            go={navigateScreen}
            onFilter={showComplaints}
          />
        )}
      </Workspace>
      {modal && activeComplaint && (
        <ComplaintModal
          complaint={activeComplaint}
          user={user}
          staff={staff}
          onClose={() => setModal(false)}
          onSave={updateComplaint}
        />
      )}
      {toast && (
        <div className="toast">
          <span className="toast-check">
            <Icon name="check" size={14} />
          </span>
          {toast}
        </div>
      )}
    </>
  );
}
