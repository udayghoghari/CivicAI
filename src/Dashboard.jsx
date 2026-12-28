import { useLanguage } from './Language';
import { useState } from 'react';
import ActivityChart from './ActivityChart';
import { Glyph } from './Workspace';

const categories = {
  Roads: '#008864',
  Waste: '#e48a29',
  Water: '#248ed0',
  Drainage: '#8465cd',
  Streetlights: '#cd9a0e',
  Other: '#75869a',
};

function Totals({ complaints, citizen, filter }) {
  const { t, locale } = useLanguage();

  const total = complaints.length;
  const count = (status) => complaints.filter((item) => item.status === status).length;
  const resolved = count('Resolved');
  const percent = total ? (resolved / total) * 100 : 0;
  const tiles = [
    ['All', citizen ? t('My reports') : t('Total reports'), 'complaints', total],
    ['Pending', 'Pending', 'pending', count('Pending')],
    ['In Progress', 'In progress', 'progress', count('In Progress')],
    ['Resolved', 'Resolved', 'resolved', resolved],
  ];
  return (
    <div className="overview-strip">
      {tiles.map(([status, label, icon, value]) => (
        <button key={status} className={'metric metric-' + icon} onClick={() => filter(status)}>
          <span className="metric-icon">
            <Glyph name={icon} size={24} />
          </span>
          <span>{t(label)}</span>
          <span className="metric-arrow" aria-hidden="true"><Glyph name="arrow" size={16} /></span>
          <strong>{value.toLocaleString(locale)}</strong>
        </button>
      ))}
      <div className="completion">
        <div className="completion-ring">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="54" fill="none" stroke="#d5eae2" strokeWidth="8" />
            {!!resolved && (
              <circle
                cx="60"
                cy="60"
                r="54"
                fill="none"
                stroke="#04ae73"
                strokeWidth="8"
                pathLength="100"
                strokeDasharray={percent + ' 100'}
                strokeLinecap="round"
                transform="rotate(-90 60 60)"
              />
            )}
          </svg>
          <strong>{total ? percent.toLocaleString(locale, { maximumFractionDigits: 1 }) + '%' : '—'}</strong>
        </div>
        <span>{t('Resolution rate')}</span>
      </div>
    </div>
  );
}

function Breakdown({ complaints, stats, citizen }) {
  const { t, place } = useLanguage();

  const [group, setGroup] = useState('Category');
  const groups = new Map();
  for (const item of complaints) groups.set(item.category, (groups.get(item.category) || 0) + 1);
  const items =
    group === 'Category'
      ? Array.from(groups, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
      : (stats?.['by' + group] || []).map(({ _id, count }) => ({
          name:
            typeof _id === 'string'
              ? place(_id)
              : [...new Set([_id?.area, _id?.sector, _id?.city].filter(Boolean))].map(place).join(' · '),
          count,
        }));
  return (
    <section className="desk-card distribution">
      <div className="panel-heading">
        <h2>{citizen ? t('Reports by category') : t('Breakdown')}</h2>
        {!citizen && (
          <label className="period-select">
            <select
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              aria-label={t('Group complaints by')}
            >
              <option value="Category">{t('Category')}</option>
              <option value="City">{t('City')}</option>
              <option value="Sector">{t('Sector')}</option>
            </select>
            <Glyph name="down" size={14} />
          </label>
        )}
      </div>
      {items.length ? (
        <div className="distribution-list">
          {items.map(({ name, count }, i) => {
            const share = (count / (complaints.length || 1)) * 100;
            return (
              <div key={i} className="distribution-item">
                <span>{group === 'Category' ? t(name) : name || t('Unspecified')}</span>
                <b>{count}</b>
                <small>{Math.round(share)}%</small>
                <div>
                  <i style={{ width: share + '%', background: categories[name] || '#00986d' }} />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="dashboard-empty">{t('No data yet.')}</div>
      )}
    </section>
  );
}

function Recent({ complaints, open, filter, citizen, go }) {
  const { t, locale, place } = useLanguage();

  return (
    <section className="desk-card recent">
      <div className="panel-heading">
        <h2>{t('Recent complaints')}</h2>
        <button onClick={() => filter()}>
          {t('View all')} <Glyph name="arrow" size={16} />
        </button>
      </div>
      {complaints.length ? (
        <>
          <div className="recent-grid recent-labels">
            <span>{t('Issue')}</span>
            <span>{t('Reported')}</span>
            <span>{t('Status')}</span>
          </div>
          {complaints.slice(0, 5).map((item) => (
            <button key={item._id} onClick={() => open(item)} className="recent-grid recent-entry">
              <span className="recent-subject">
                <span className="subject-icon" style={{ color: categories[item.category] }}>
                  <Glyph name={item.category} size={18} />
                </span>
                <span>
                  <b>{item.title}</b>
                  <small>{[t(item.category), place(item.area)].filter(Boolean).join(' · ')}</small>
                </span>
              </span>
              <time>
                {new Date(item.createdAt).toLocaleDateString(locale, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </time>
              <span className={'status-badge status-' + item.status.toLowerCase().replace(' ', '-')}>
                <i />
                {t(item.status)}
              </span>
            </button>
          ))}
        </>
      ) : (
        <div className="dashboard-empty">
          {citizen ? (
            <>
              {t('You haven’t reported an issue yet.')}
              <button className="primary-button" onClick={() => go('new')}>
                {t('Report an issue')}
              </button>
            </>
          ) : (
            t('No complaints yet.')
          )}
        </div>
      )}
    </section>
  );
}

export default function Dashboard({ user, complaints, stats, loading, open, go, onFilter }) {
  const { t, locale } = useLanguage();
  const citizen = user.role === 'citizen';
  const admin = user.role === 'admin';
  const openCount = complaints.filter(item => item.status !== 'Resolved').length;
  const overdueCount = stats?.overdueCount ?? complaints.filter(item =>
    item.status !== 'Resolved' && item.dueAt && new Date(item.dueAt) <= new Date()
  ).length;
  const heading = citizen ? 'My complaints' : admin ? 'All complaints' : 'Department queue';
  if (loading)
    return (
      <div className="overview-loading" role="status">
        <span>{t('Loading complaints…')}</span>
        <div aria-hidden="true">{[1,2,3,4].map(n => <i key={n} />)}</div>
        <i aria-hidden="true" />
      </div>
    );
  return (
    <div className="overview">
      <div className="report-action">
        <div>
          <h1>{t(heading)}</h1>
          <p className="overview-context">
            {t('Open complaints')} <b>{openCount.toLocaleString(locale)}</b>
            <span className="overview-period">· {t('All time')}</span>
          </p>
        </div>
        <div className="dashboard-actions">
          {admin && stats?.manualReview > 0 && (
            <button className="action-review" onClick={() => onFilter('Manual review')}>
              <Glyph name="review" size={17} />{t('Manual review')} ({stats.manualReview})
            </button>
          )}
          {overdueCount > 0 && (
            <button className="action-late" onClick={() => onFilter('Overdue')}>
              <Glyph name="overdue" size={17} />{t('Overdue')} ({overdueCount})
            </button>
          )}
          <button className="primary-button" onClick={() => citizen ? go('new') : onFilter()}>
            <Glyph name={citizen ? 'new' : 'complaints'} size={19} />
            {t(citizen ? 'Report an issue' : admin ? 'View complaints' : 'View queue')}
          </button>
        </div>
      </div>
      <div className="desk-card summary">
        <Totals complaints={complaints} citizen={citizen} filter={onFilter} />
        <ActivityChart complaints={complaints} />
      </div>
      <div className="overview-grid">
        <Recent complaints={complaints} open={open} filter={onFilter} citizen={citizen} go={go} />
        <Breakdown complaints={complaints} stats={stats} citizen={citizen} />
      </div>
    </div>
  );
}
