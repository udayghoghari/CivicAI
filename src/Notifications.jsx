import { useEffect, useRef, useState } from 'react';
import { request } from './api';
import { useLanguage } from './Language';

export function useInbox(expanded, onChange) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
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
  }, [expanded]);

  async function markRead(ids) {
    if (!ids.length) return;
    try {
      const { marked } = await request('/notifications/read', {
        method: 'POST', body: JSON.stringify({ ids }),
      });
      revision.current++;
      setItems(list => list.map(item => marked.includes(item.id) ? { ...item, read: true } : item));
      setError('');
    } catch {
      setError('Could not mark notifications as read.');
    }
  }
  const unread = items.filter(item => !item.read).length;
  return { items, unread, markRead, error, loaded };
}

export function NotificationList({ inbox, open }) {
  const { t, activity, locale } = useLanguage();
  const [error, setError] = useState('');
  const { items, unread, markRead } = inbox;
  const active = useRef(null);
  useEffect(() => () => { active.current = null; }, []);

  async function view(item) {
    active.current = item.id;
    try {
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
      <div className="inbox-head">
        <strong>{t('Notifications')}</strong>
        {unread > 0 && (
          <button onClick={() => markRead(items.filter(i => !i.read).map(i => i.id))}>
            {t('Mark all as read')}
          </button>
        )}
      </div>
      {(error || inbox.error) && <p role="alert">{t(error || inbox.error)}</p>}
      {!items.length && !inbox.error && <p>{t(inbox.loaded ? 'No updates yet.' : 'Checking…')}</p>}
      {items.map(item => (
        <button key={item.id} className={item.read ? '' : 'inbox-unread'} onClick={() => view(item)}>
          <b>{item.title}</b>
          <span>{activity(item.message)}</span>
          <small>{!item.read && t('Unread') + ' · '}{item.reference} · {' '}
            {new Date(item.createdAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}
          </small>
        </button>
      ))}
    </section>
  );
}
