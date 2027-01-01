import { displayName } from '../roles';
import { useEffect, useState } from 'react';
import { useLanguage } from '../Language';

function Timestamp({ value }) {
  const { locale } = useLanguage();
  if (!value) return null;
  return (
    <time dateTime={value}>
      {new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
    </time>
  );
}

export function Deadline({ complaint }) {
  const { t } = useLanguage();
  const [now, setNow] = useState(Date.now);
  const active = complaint.dueAt && complaint.status !== 'Resolved';
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, [active]);
  if (!active) return null;
  const due = Date.parse(complaint.dueAt);
  const start = Date.parse(complaint.deadlineStartedAt || complaint.createdAt);
  const elapsed = due > start ? Math.max(0, Math.min(1, (now - start) / (due - start))) : 1;
  const state = now >= due ? 'late' : elapsed >= 0.75 ? 'soon' : 'scheduled';
  return (
    <div className={'report-deadline ' + state}>
      <strong>{t(state === 'late' ? 'Overdue since' : state === 'soon' ? 'Deadline approaching' : 'Target date')}</strong>
      <Timestamp value={complaint.dueAt} />
      {state !== 'late' && <>
        <progress value={elapsed} max="1" aria-label={t('Resolution time used')} />
        <span>{t('Resolution time used')} · {Math.floor(elapsed * 100)}%</span>
      </>}
      {complaint.escalatedAt && (
        <div><strong>{t('Escalated')}</strong><Timestamp value={complaint.escalatedAt} /></div>
      )}
    </div>
  );
}

export function ActivityTimeline({ complaint }) {
  const { t, activity } = useLanguage();
  const [oldestFirst, setOldestFirst] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const events = [...(complaint.updates || [])];
  // Older records may have no submission event. Keep the original routing details when present.
  if (!events[0]?.message?.startsWith('Report submitted')) {
    events.unshift({ message: 'Report submitted', createdAt: complaint.createdAt });
  }
  events.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const latest = events.at(-1);
  if (!oldestFirst) events.reverse();
  const limit = 5;
  return (
    <section className="detail-block activity-log">
      <div className="activity-heading">
        <strong>{t('Activity')} · {events.length}</strong>
        {events.length > 1 && (
          <select aria-label={t('Sort by')} value={oldestFirst ? 'oldest' : 'newest'}
            onChange={e => setOldestFirst(e.target.value === 'oldest')}>
            <option value="newest">{t('Newest first')}</option>
            <option value="oldest">{t('Oldest first')}</option>
          </select>
        )}
      </div>
      <ol className="timeline">
        {(expanded ? events : events.slice(0, limit)).map((item, index) => (
          <li className="timeline-entry" key={item._id || index}>
            <i className={item === latest ? 'latest' : ''} />
            <div>
              {item.escalation && <strong className="escalation-label">{t('Escalated')}</strong>}
              <b>{activity(item.message)}</b>
              <span><Timestamp value={item.createdAt} />{item.by?.name && ' · ' + displayName(item.by)}</span>
            </div>
          </li>
        ))}
      </ol>
      {events.length > limit && (
        <button className="outline-button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {t(expanded ? 'Show fewer updates' : 'Show all updates')}
        </button>
      )}
    </section>
  );
}
