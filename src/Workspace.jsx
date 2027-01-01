import { roleNames, displayName } from './roles';
import { useLanguage, LanguagePicker } from './Language';
import { useEffect, useRef, useState } from 'react';
import { Brand, Waterfront } from './City';
import { useInbox, NotificationList } from './Notifications';

const icons = {
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15',
  community:
    'M15 21v-2a6 5 0 0 0-12 0v2M12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM16 4a3 3 0 0 1 0 6m1 4q5 1 4 7',
  menu: 'M3 5h18M3 12h13M3 19h18',
  dashboard: 'M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z',
  complaints: 'M8 5H5v16h14V5h-3M9 3h6v4H9zM9 12h6m-6 4h4',
  new: 'M12 5v14M5 12h14',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-1a8 6 0 0 1 16 0v1',
  logout: 'M11 3H4v18h7m-1-9h11m-5-5 5 5-5 5',
  review: 'M17 9V3H4v18h8M8 7h5M8 11h3m8.5 5a4 4 0 1 1-8 0 4 4 0 1 1 8 0Zm-1 3 3 3',
  overdue: 'M12 7v5m0 4v.1M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',
  pending: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',
  progress: 'M3 12a9 9 0 0 1 15-6l2 2m0-5v5h-5M21 12a9 9 0 0 1-15 6l-2-2m0 5v-5h5',
  resolved: 'M21 12a9 9 0 1 1-5-8M9 11l3 3 9-10',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  bell: 'M18 10a6 6 0 0 0-12 0c0 4-1 5-3 7h18c-2-2-3-3-3-7M12 2v2M10 20q2 3 4 0',
  down: 'm6 9 6 6 6-6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  close: 'M5 5l14 14M5 19 19 5',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  Roads: 'M8 3 3 21M16 3l5 18M12 4v2m0 5v2m0 5v2',
  Waste: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  Water: 'M12 2C10 6 5 10 5 14a7 7 0 0 0 14 0c0-4-5-8-7-12ZM9 14q0 3 3 3',
  Drainage: 'M3 8q2-3 5 0t5 0 5 0 4 0M3 13q2-3 5 0t5 0 5 0 4 0M3 18q2-3 5 0t5 0 5 0 4 0',
  Streetlights: 'M9 17h6m-5 4h4M9 14c0-2-3-2-3-6a6 6 0 0 1 12 0c0 4-3 4-3 6',
  Other: 'M3 12 12 3l9 9-9 9zM12 9v3m0 3v.1',
};
export function Glyph({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      aria-hidden="true"
    >
      <path d={icons[name] || icons.Other} />
    </svg>
  );
}

export default function Workspace({
  user,
  screen,
  status,
  stats,
  onInboxChange,
  go,
  filter,
  search,
  open,
  logout,
  children,
}) {
  const { t } = useLanguage();

  const [compact, setCompact] = useState(false);
  const [panel, setPanel] = useState('');
  const searchField = useRef(null);
  const drawer = useRef(null);
  const header = useRef(null);
  const page = useRef(null);
  const trigger = useRef(null);
  const previousScreen = useRef(screen);
  const citizen = user.role === 'citizen';
  const admin = user.role === 'admin';
  const queue = citizen ? 'My complaints' : admin ? 'All complaints' : 'Department queue';
  const overview = screen === 'dashboard';
  const titles = {
    map: 'Complaint map',
    community: 'Community reports',
    dashboard: 'Overview',
    complaints: queue,
    new: 'Report an issue',
    profile: 'My profile',
  };
  const shortcuts = [
    ...(admin ? [{ icon: 'review', label: 'Manual review', count: stats?.manualReview }] : []),
    ...(!citizen ? [{ icon: 'overdue', label: 'Overdue', count: stats?.overdueCount }] : []),
  ];
  const selected =
    screen === 'complaints' ? shortcuts.find((link) => link.label === status)?.icon || screen : screen;
  const mobileLinks = [
    ['dashboard', 'Home', () => go('dashboard')],
    ['complaints', citizen ? 'Reports' : 'Queue', () => filter()],
    ...(citizen
      ? [['new', 'Report', () => go('new')], ['community', 'Community', () => go('community')]]
      : [...(admin ? [['review', 'Review', () => filter('Manual review')]] : []),
        ['overdue', 'Overdue', () => filter('Overdue')]]),
    ['map', 'Map', () => go('map')],
  ];
  function toggle(key, button) {
    trigger.current = button;
    setPanel(panel === key ? '' : key);
  }
  const pageTitle = t(titles[screen]);
  useEffect(() => {
    const originalTitle = document.title;
    document.title = pageTitle + ' | CivicAI';
    return () => { document.title = originalTitle; };
  }, [pageTitle]);
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 900px)');
    function resetNavigation() {
      drawer.current.close();
      setPanel(current => current === 'search' ? '' : current);
    }
    mobile.addEventListener('change', resetNavigation);
    return () => mobile.removeEventListener('change', resetNavigation);
  }, []);
  useEffect(() => {
    setPanel('');
    drawer.current.close();
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (previousScreen.current !== screen && !document.querySelector('dialog[open]')) {
      page.current.focus({ preventScroll: true });
    }
    previousScreen.current = screen;
  }, [screen, status]);
  useEffect(() => {
    if (!panel) return;
    const target = panel === 'search' ? searchField.current :
      header.current.querySelector('.inbox-filters button[aria-pressed=true], .account-panel button');
    target?.focus({ preventScroll: true });
    const dismiss = (e) => {
      if (e.key === 'Escape') {
        setPanel('');
        trigger.current?.focus({ preventScroll: true });
      } else if (!header.current?.contains(e.target)) setPanel('');
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, [panel]);
  function menuButton(icon, label, action, count) {
    return (
      <button
        key={icon}
        onClick={() => {
          drawer.current.close();
          setPanel('');
          action();
        }}
        aria-current={selected === icon ? 'page' : undefined}
        title={t(label)}
        aria-label={t(label)}
        className="desk-link"
      >
        <Glyph name={icon} size={21} />
        <span>{t(label)}</span>
        {count != null && <b>{count}</b>}
      </button>
    );
  }
  const navigation = (
    <>
      <div className="desk-brand">
        <Brand />
        <button
          className="desk-control dismiss-drawer"
          aria-label={t('Close navigation')}
          onClick={() => drawer.current.close()}
        >
          <Glyph name="close" />
        </button>
      </div>
      <nav aria-label={t('Main')}>
        <small>{t('Workspace')}</small>
        {menuButton('dashboard', 'Dashboard', () => go('dashboard'))}
        {menuButton('complaints', queue, () => filter())}
        {citizen && menuButton('new', 'Report an issue', () => go('new'))}
        {citizen && menuButton('community', 'Community reports', () => go('community'))}
        {menuButton('map', 'Complaint map', () => go('map'))}
        {shortcuts.map((item) =>
          menuButton(item.icon, item.label, () => filter(item.label), item.count)
        )}
        <small>{t('Account')}</small>
        {menuButton('profile', 'My profile', () => go('profile'))}
        {menuButton('logout', 'Sign out', logout)}
      </nav>
      <Waterfront />
    </>
  );
  const inbox = useInbox(panel === 'updates', onInboxChange);
  return (
    <div className={'desk' + (compact ? ' compact-rail' : '')}>
      <a className="skip-content" href="#workspace-content" onClick={event => {
        event.preventDefault();
        page.current.focus();
        window.scrollTo({ top: 0, behavior: 'instant' });
      }}>{t('Skip to content')}</a>
      <aside className="desk-rail">{navigation}</aside>
      <dialog
        ref={drawer}
        aria-label={t('Navigation')}
        className="desk-drawer"
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current.close();
        }}
      >
        <div className="desk-rail">{navigation}</div>
      </dialog>
      <main className="desk-main">
        <header className="desk-top" ref={header}>
          <button
            className="desk-control"
            aria-label={t('Toggle navigation')}
            onClick={() => {
              setPanel('');
              if (window.matchMedia('(max-width: 900px)').matches) drawer.current.showModal();
              else setCompact(!compact);
            }}
          >
            <Glyph name="menu" size={22} />
          </button>
          <strong className="desk-title">
            <span className="page-label">{pageTitle}</span>
            {overview && <span className="home-label">{t('Home')}</span>}
          </strong>
          {overview && (
            <>
              <button
                className="desk-control mobile-search"
                aria-label={t('Search complaints')}
                aria-expanded={panel === 'search'}
                onClick={event => toggle('search', event.currentTarget)}
              >
                <Glyph name="search" />
              </button>
              <form
                role="search"
                className={'desk-search' + (panel === 'search' ? ' expanded' : '')}
                onSubmit={(e) => {
                  e.preventDefault();
                  search(e.currentTarget.elements.term.value.trim());
                }}
              >
                <Glyph name="search" size={19} />
                <input
                  ref={searchField}
                  name="term"
                  type="search"
                  aria-label={t('Search complaints')}
                  placeholder={t('Search by issue, area or ID')}
                />
              </form>
            </>
          )}
          <div className="desk-tools">
            <LanguagePicker />
              <button
                className="desk-control inbox-button"
                aria-label={t('Notifications') + ' · ' + inbox.unread + ' ' + t('Unread')}
                title={t('Notifications')}
                aria-expanded={panel === 'updates'}
                onClick={event => toggle('updates', event.currentTarget)}
              >
                <Glyph name="bell" size={22} />
                {inbox.unread > 0 && <span className="inbox-count">{inbox.unread}</span>}
              </button>
            <button
              className="desk-account"
              aria-expanded={panel === 'account'}
              aria-label={t('Account menu')}
              onClick={event => toggle('account', event.currentTarget)}
            >
              <span>
                {displayName(user)
                  .trim()
                  .split(/\s+/)
                  .map((part) => part[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <div>
                <b>{displayName(user)}</b>
                <small>{t(roleNames[user.role])}</small>
              </div>
              <Glyph name="down" size={16} />
            </button>
          </div>
          {panel === 'account' && (
            <div className="desk-popup account-panel">
              <button
                onClick={() => {
                  setPanel('');
                  go('profile');
                }}
              >
                <Glyph name="profile" />
                {t('My profile')}
              </button>
              <button onClick={logout}>
                <Glyph name="logout" />
                {t('Sign out')}
              </button>
            </div>
          )}
          {panel === 'updates' && (
            <NotificationList inbox={inbox} open={report => {
              trigger.current?.focus({ preventScroll: true });
              setPanel('');
              open(report);
            }} />
          )}
        </header>
        <div key={screen} className="desk-page" ref={page} id="workspace-content" tabIndex={-1}
          role="region" aria-label={pageTitle}>
          {children}
        </div>
      </main>
      <nav className="mobile-dock" aria-label={t('Quick navigation')}>
        {mobileLinks.map(([icon, label, action]) => (
          <button
            key={icon}
            className={'dock-' + icon}
            aria-current={selected === icon ? 'page' : undefined}
            onClick={() => { setPanel(''); action(); }}
          >
            <Glyph name={icon} size={21} />
            <span>{t(label)}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
