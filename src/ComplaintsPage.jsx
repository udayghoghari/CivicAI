import { useLanguage } from './Language';
import { useState } from 'react';
import { QueueFilters, filterQueue } from './components/QueueFilters';
import { Glyph } from './Workspace';
import { Icon, initials, locationLabel, repairState, StatusBadge, PriorityBadge } from './ComplaintUI';

export function ComplaintsPage({
  user,
  complaints,
  loading,
  query,
  setQuery,
  status,
  stats,
  reviewOnly,
  setStatus,
  open,
  go,
}) {
  const { t } = useLanguage();

  const [filters, setFilters] = useState({});
  const personal = user.role === 'citizen';
  const queue = personal ? complaints : filterQueue(complaints, filters);
  return (
    <>
      <div className="welcome-row compact">
        <div>
          <div className="eyebrow">
            <span /> {user.role === 'citizen' ? t('YOUR REPORTS') : t('COMMUNITY INBOX')}
          </div>
          <h1>
            {user.role === 'citizen'
              ? t('My complaints')
              : user.role === 'admin'
                ? t('All complaints')
                : t('Department queue')}
          </h1>
          <p>
            {user.role === 'citizen'
              ? t('Track every issue you’ve reported in one place.')
              : t('Review reports, coordinate a response, and keep citizens in the loop.')}
          </p>
        </div>
        {user.role === 'citizen' && (
          <button className="primary-button report-button" onClick={() => go('new')}>
            <Icon name="plus" /> {t('New report')}
          </button>
        )}
      </div>
      <div className="filter-bar">
        <div className="search-box">
          <Icon name="search" size={17} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            type="search"
            aria-label={t('Search complaints')}
            placeholder={t('Search by issue, area or ID…')}
          />
        </div>
        <div className="filter-tabs">
          {user.role === 'admin' && (
            <button
              className={reviewOnly ? 'selected' : ''}
              aria-pressed={reviewOnly}
              onClick={() => {
                setStatus('Manual review');
              }}
            >{`${t('Manual review')}${stats?.manualReview ? ` (${stats.manualReview})` : ''}`}</button>
          )}
          {['All', 'Pending', 'In Progress', 'Resolved', 'Overdue'].map((item) => (
            <button
              key={item}
              className={!reviewOnly && status === item ? 'selected' : ''}
              aria-pressed={!reviewOnly && status === item}
              onClick={() => {
                setStatus(item);
              }}
            >
              {t(item)}
            </button>
          ))}
        </div>
      </div>
      {!personal && (
        <QueueFilters admin={user.role === 'admin'} filters={filters} onChange={setFilters}
          count={loading ? null : queue.length} total={complaints.length} />
      )}
      <section
        className={user.role === 'citizen' ? 'table-card full-table personal' : 'table-card full-table'}
      >
        <div className="table-head">
          <span>{t('ISSUE')}</span>
          {user.role !== 'citizen' && <span>{t('CITIZEN')}</span>}
          <span>{t('AREA')}</span>
          <span>{t('REPORTED')}</span>
          <span>{t('STATUS')}</span>
          <span>{t('PRIORITY')}</span>
          <span />
        </div>
        {loading ? (
          <div className="empty-row" role="status">{t('Loading complaints…')}</div>
        ) : queue.length ? (
          queue.map((item) => (
            <ComplaintRow
              key={item._id}
              complaint={item}
              open={open}
              showCitizen={user.role !== 'citizen'}
            />
          ))
        ) : (
          <div className="empty-row" role="status">{t('No complaints match this view.')}</div>
        )}
      </section>
      {!personal && !loading && queue.length > 0 && (
        <div className="queue-footnote">
          <span className="queue-dot" /> {t('Showing')} {queue.length}{' '}
          {t('complaints · Click a row to review and update')}
        </div>
      )}
    </>
  );
}

function ComplaintRow({ complaint, open, showCitizen = false }) {
  const { t, place, date } = useLanguage();

  return (
    <button className="table-row" onClick={() => open(complaint)}>
      <div className="issue-cell">
        <span className={`issue-glyph cat-${(complaint.category || 'other').toLowerCase()}`}>
          <Glyph name={complaint.category} size={19} />
        </span>
        <span className="issue-text">
          <b>{complaint.title}</b>
          <small>
            {complaint.reference} <i /> {t(complaint.category)}
          </small>
          {showCitizen && !complaint.manualReviewRequired && (
            <small className="queue-owner">
              {t(complaint.department)} · {complaint.assignedTo?.name || t('Unassigned')}
            </small>
          )}
          <small>
            {complaint.status === 'Resolved'
              ? t(repairState(complaint))
              : complaint.dueAt
                ? new Date(complaint.dueAt) < new Date()
                  ? t(complaint.escalatedAt ? 'Escalated' : 'Overdue')
                  : (complaint.warnedAt ? t('Deadline approaching') : t('Due')) + ' · ' + date(complaint.dueAt)
                : ''}
            {complaint.supportCount > 0 && ' · ' + complaint.supportCount + ' ' + t('supporting')}
            {complaint.manualReviewRequired && (
              <em className="review-needed-chip">{t('MANUAL REVIEW')}</em>
            )}
          </small>
        </span>
      </div>
      {showCitizen && (
        <div className="resident-cell">
          <span className="mini-avatar">{initials(complaint.citizen?.name || 'C')}</span>
          {complaint.citizen?.name || complaint.anonymousAlias || t(complaint.hideIdentity ? 'Anonymous citizen' : 'Citizen')}
        </div>
      )}
      <span className="table-area">
        <Icon name="pin" size={13} />
        {locationLabel(complaint, place)}
      </span>
      <span className="table-date">{date(complaint.createdAt)}</span>
      <StatusBadge status={complaint.status} />
      <PriorityBadge priority={complaint.priority} />
      <span className="row-chevron">
        <Icon name="arrow" size={16} />
      </span>
    </button>
  );
}
