import { useEffect, useRef, useState } from 'react';
import { request } from './api';
import { useLanguage } from './Language';

export function useInbox(expanded, onChange) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [marking, setMarking] = useState(false);
  const revision = useRef(0);
  const latest = useRef();
  const refreshPage = useRef(onChange);
  useEffect(() => { refreshPage.current = onChange; }, [onChange]);
  useEffect(() => {
    async function refresh() {
      if (document.hidden) return;
      const id = ++revision.current;
      try {
        const result = await request('/notifications');
        if (id !== revision.current) return;
        const newest = result.items[0]?.id || null;
        if (latest.current !== undefined && newest !== latest.current) refreshPage.current();
        latest.current = newest;
        setItems(result.items);
        setLoaded(true);
        setError('');
      } catch {
        if (id === revision.current) setError('Could not refresh notifications.');
      }
    }
    refresh();
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      revision.current++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [expanded, attempt]);

  async function markRead(ids) {
    if (!ids.length) return;
    setMarking(true);
    try {
      const { marked } = await request('/notifications/read', {
        method: 'POST', body: JSON.stringify({ ids }),
      });
      revision.current++;
      setItems(list => list.map(item => marked.includes(item.id) ? { ...item, read: true } : item));
      setError('');
    } catch {
      setError('Could not mark notifications as read.');
    } finally {
      setMarking(false);
    }
  }
  const unread = items.filter(item => !item.read).length;
  return { items, unread, markRead, marking, error, loaded, refresh: () => setAttempt(n => n + 1) };
}

export function NotificationList({ inbox, open }) {
  const { t, activity, locale, place } = useLanguage();
  const [error, setError] = useState('');
  const { items, markRead } = inbox;
  const [filter, setFilter] = useState('All');
  const groups = {
    All: items,
    Unread: items.filter(item => !item.read),
    ...(items.some(item => item.community) && {
      'My areas': items.filter(item => item.nearby),
      Following: items.filter(item => item.followed),
    }),
    Escalations: items.filter(item => item.escalation),
  };
  const visible = groups[filter] || [];
  useEffect(() => {
    if (!items.some(item => item.community) && ['Following', 'My areas'].includes(filter)) setFilter('All');
  }, [items, filter]);
  const unreadIds = visible.filter(item => !item.read).map(item => item.id);
  const active = useRef(null);
  useEffect(() => () => { active.current = null; }, []);

  async function view(item) {
    setError('');
    active.current = item.id;
    try {
      if (item.community) {
        if (!item.read) markRead([item.id]);
        open(item);
        return;
      }
      const { complaint } = await request('/complaints/' + item.complaintId);
      if (active.current !== item.id) return;
      if (!item.read) markRead([item.id]);
      open(complaint);
    } catch {
      if (active.current === item.id) setError('Could not open this complaint.');
    }
  }
  return (
    <section className="desk-popup desk-updates" aria-label={t('Notifications')}>
      <div className="inbox-toolbar">
        <div className="inbox-head">
          <strong>{t('Notifications')}</strong>
          {unreadIds.length > 0 && (
            <button disabled={inbox.marking} onClick={() => markRead(unreadIds)}>
              {t(!['All', 'Unread'].includes(filter) ? 'Mark shown as read' : 'Mark all as read')}
            </button>
          )}
        </div>
        <div className="inbox-filters">
          {Object.entries(groups).map(([key, group]) => (
            <button key={key} aria-pressed={filter === key}
              onClick={() => { setFilter(key); setError(''); }}>
              {t(key)} · {group.length}
            </button>
          ))}
        </div>
      </div>
      {(error || inbox.error) && <p role="alert">{t(error || inbox.error)}</p>}
      {inbox.error && <button onClick={inbox.refresh}>{t('Refresh')}</button>}
      {!visible.length && !inbox.error && <p role="status">{t(!inbox.loaded ? 'Checking…'
        : filter === 'Unread' ? 'No unread notifications.'
        : filter === 'Escalations' ? 'No recent escalations.' : 'No updates yet.')}</p>}
      {visible.map(item => (
        <button key={item.id} className={'inbox-item' + (item.read ? '' : ' inbox-unread')}
          onClick={() => view(item)}>
          {item.escalation && <strong className="escalation-label">{t('Escalated')}</strong>}
          <b>{item.title}</b>
          <span>{activity(item.message)}</span>
          {item.community && <small>{[t(item.followed ? 'Following' : 'My areas'), place(item.city), place(item.area),
            place(item.sector)].filter(Boolean).join(' · ')}</small>}
          <small>{!item.read && t('Unread') + ' · '}{item.reference} · {' '}
            {new Date(item.createdAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}
          </small>
        </button>
      ))}
    </section>
  );
}
