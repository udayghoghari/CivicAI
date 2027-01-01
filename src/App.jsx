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
  const requested = pathScreens[location.pathname] || 'dashboard';
  const screen = ['new', 'community'].includes(requested) && user?.role !== 'citizen'
    ? 'dashboard' : requested;
  const [complaints, setComplaints] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadedView, setLoadedView] = useState('');
  const [toast, setToast] = useState('');
  const toastTimer = useRef();
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const status = new URLSearchParams(location.search).get('status');
  const filters = ['Pending', 'In Progress', 'Resolved', 'Overdue'];
  if (user?.role === 'admin') filters.push('Manual review');
  const statusFilter = screen === 'complaints' && filters.includes(status) ? status : 'All';
  const reviewOnly =
    screen === 'complaints' && statusFilter === 'Manual review' && user?.role === 'admin';
  const searchTerm = screen === 'complaints' ? query : '';
  // Never show the last page's rows while a new search or filter is loading.
  const view = JSON.stringify([screen, statusFilter, searchTerm]);
  const pending = loading || loadedView !== view;
  const generation = useRef(0);
  const [activeComplaint, setActiveComplaint] = useState(null);
  // History holds only the report ID. Forward and refresh recheck access with the API.
  const detailId = user && location.state?.complaintId;
  const detailRef = useRef(null);
  detailRef.current = detailId;
  useEffect(() => {
    if (!detailId) {
      setActiveComplaint(null);
      return;
    }
    if (activeComplaint?._id === detailId) return;
    const controller = new AbortController();
    request('/complaints/' + encodeURIComponent(detailId), { signal: controller.signal })
      .then(({ complaint }) => {
        if (!controller.signal.aborted) setActiveComplaint(complaint);
      })
      .catch(e => {
        if (!controller.signal.aborted) {
          setError(e.message);
          navigate(location.pathname + location.search, { replace: true });
        }
      });
    return () => controller.abort();
  }, [detailId]);
  const notify = (message) => {
    setToast(t(message));
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 4000);
  };
  const load = async (background = false) => {
    const current = ++generation.current;
    if (!user) return;
    const filter = screen === 'complaints' && !reviewOnly ? statusFilter : 'All';
    if (!background) setLoading(true);
    setError('');
    try {
      const [list, dashboard] = await Promise.all([
        request(
          `/complaints?status=${encodeURIComponent(filter)}&search=${encodeURIComponent(searchTerm)}${reviewOnly ? '&review=required' : ''}`
        ),
        ['admin', 'staff'].includes(user.role) ? request('/complaints/stats') : Promise.resolve(null),
      ]);
      if (current !== generation.current) return;
      setComplaints(list.complaints || []);
      if (dashboard) setStats(dashboard.stats);
    } catch (e) {
      if (current !== generation.current) return;
      setComplaints([]);
      setStats(null);
      setError(e.message);
    } finally {
      if (current === generation.current) {
        setLoadedView(view);
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (user && screen !== 'profile' && !(screen === 'community' && user.role === 'citizen')) load();
  }, [user, view, reviewOnly]);

  const navigateScreen = (nextScreen, status = 'All', { replace = false } = {}) => {
    const path = screenPaths[nextScreen] || '/';
    const search =
      nextScreen === 'complaints' && status !== 'All' ? `?status=${encodeURIComponent(status)}` : '';
    const destination = path + search;
    if (destination === location.pathname + location.search && !detailId) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    navigate(destination, { replace });
  };

  const logout = () => {
    generation.current++;
    setComplaints([]);
    setStats(null);
    setQuery('');
    setError('');
    setToast('');
    setLoading(false);
    setLoadedView('');
    setActiveComplaint(null);
    clearSession();
    setUser(null);
    navigateScreen('dashboard', 'All', { replace: true });
  };
  useEffect(() => {
    window.addEventListener('civicai:expired', logout);
    return () => window.removeEventListener('civicai:expired', logout);
  }, [logout]);

  const showComplaints = (status = 'All') => {
    setQuery('');
    navigateScreen('complaints', status);
  };
  const saveProfile = async (profile) => {
    setError('');
    try {
      const result = await request('/auth/profile', { method: 'PATCH', body: JSON.stringify(profile) });
      setUser(result.user);
      sessionStorage.setItem('civicai_user', JSON.stringify(result.user));
      notify('Profile saved');
      return result.user;
    } catch (e) {
      setError(e.message);
    }
  };
  const openComplaint = (complaint) => {
    if (complaint.community) {
      navigate(screenPaths.community, { state: { communityReference: complaint.reference } });
      return;
    }
    // Only the Municipal Officer detail endpoint includes reporter contact details.
    if (user.role === 'citizen') setActiveComplaint(complaint);
    navigate(location.pathname + location.search, { state: { complaintId: complaint._id } });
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
    if (detailRef.current === id) {
      navigate(-1);
      await load();
    }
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
          if (['dashboard', 'complaints', 'map'].includes(screen)) load(true);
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
          <ComplaintMap user={user} complaints={complaints} loading={pending} open={openComplaint} />
        ) : screen === 'community' && user.role === 'citizen' ? (
          <Community key={location.key} reference={location.state?.communityReference} />
        ) : screen === 'new' && user.role === 'citizen' ? (
          <NewComplaint user={user}
            onSupported={() => {
              navigateScreen('community');
              notify(t('Supported'));
            }}
            onDone={(result) => {
              showComplaints();
              notify(
                result.manualReviewRequired
                  ? t('Submitted for Municipal Officer review')
                  : t('Sent to') + ' ' + t(result.department)
              );
            }}
          />
        ) : screen === 'complaints' ? (
          <ComplaintsPage
            user={user}
            complaints={complaints}
            loading={pending}
            query={query}
            setQuery={setQuery}
            status={statusFilter}
            stats={stats}
            reviewOnly={reviewOnly}
            setStatus={(value) => navigateScreen('complaints', value, { replace: true })}
            open={openComplaint}
            go={navigateScreen}
          />
        ) : (
          <Dashboard
            user={user}
            complaints={complaints}
            stats={stats}
            loading={pending}
            open={openComplaint}
            go={navigateScreen}
            onFilter={showComplaints}
          />
        )}
      </Workspace>
      {detailId && activeComplaint?._id === detailId && (
        <ComplaintModal
          complaint={activeComplaint}
          user={user}
          onClose={() => navigate(-1)}
          onSave={updateComplaint}
        />
      )}
      {toast && (
          <div className="toast" role="status" aria-atomic="true">
          <span className="toast-check">
            <Icon name="check" size={14} />
          </span>
          {toast}
        </div>
      )}
    </>
  );
}
