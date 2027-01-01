import { useEffect, useRef, useState } from 'react';
import { request } from './api';
import { useLanguage } from './Language';
import { Glyph } from './Workspace';
import { locationForSubmit } from './locations';
import { ReportFilters } from './components/ReportFilters';

function MatchReasons({ report }) {
  const { t } = useLanguage();
  if (!report.reasons?.length) return null;
  return (
    <div className="match-reasons">
      <strong>{t(report.strong ? 'Strong match' : 'Possible duplicate')}</strong>
      {report.reasons.map(reason => <span key={reason}>{t(reason)}</span>)}
    </div>
  );
}

export function SharedReports({ items, setItems, compact = false }) {
  const { t, place } = useLanguage();
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  async function toggleFollow(item) {
    if (pending) return;
    setPending('follow-' + item.id);
    setError('');
    try {
      const { following } = await request('/complaints/' + item.id + '/follow', {
        method: item.following ? 'DELETE' : 'PUT',
      });
      setItems(list => list.map(row => row.id === item.id ? { ...row, following } : row));
    } catch (e) {
      setError(e.message);
    } finally {
      setPending('');
    }
  }
  async function support(id) {
    if (pending) return;
    setPending(id);
    setSaved('');
    setError('');
    try {
      const result = await request('/complaints/' + id + '/support', { method: 'POST' });
      setSaved(id);
      setItems((list) =>
        list.map((item) => (item.id === id ? { ...item, ...result, supported: true } : item))
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setPending('');
    }
  }
  return (
    <>
      {!compact && <p className="support-guide">
        {t(
          'One vote per citizen. The first +1 lifts Low to Medium. Three votes raise priority to High.'
        )}
      </p>}
      {items.map((item) => (
        <article className="shared-row" key={item.id}>
          <div>
            <small>
              {[
                item.reference,
                t(item.category),
                ...[item.city, item.area, item.sector].filter(Boolean).map(place),
              ].filter(Boolean).join(' · ')}
            </small>
            <h3>{item.title}</h3>
            {(item.anonymousAlias || item.publicName || item.publicLocality) && (
              <small>{t('Reporter')} · {[item.anonymousAlias || item.publicName, item.publicLocality].filter(Boolean).join(' · ')}</small>
            )}
            <MatchReasons report={item} />
            <div className="shared-meta" aria-live="polite">
              <span>{t(item.status)}</span>
              <span className={'priority-badge priority-' + item.priority.toLowerCase()}>
                {t('Priority')} · {t(item.priority)}
              </span>
              <span>
                {item.count} {t('supporting')}
              </span>
            </div>
            {saved === item.id && <p className="vote-saved" role="status">{t('Your support was added.')}</p>}
          </div>
          <div className="community-actions">
          {item.status === 'Resolved' ? (
            <span className="vote-closed">{t('Voting closed')}</span>
          ) : (
          <button
            type="button"
            className="vote"
            aria-label={t(item.mine ? 'Your report' : item.supported ? 'Supported' : 'Support') + ' · ' + item.title}
            disabled={item.mine || item.supported || !!pending}
            onClick={() => support(item.id)}
          >
            {item.mine
              ? t('Your report')
              : item.supported
                ? '✓ ' + t('Supported')
                : pending === item.id
                  ? t('Saving…')
                  : '+1 ' + t('Support')}
          </button>
          )}
          {!item.mine && typeof item.following === 'boolean' && (item.following || item.status !== 'Resolved') && (
            <button type="button" className="follow-report" aria-pressed={item.following}
              aria-label={t(item.following ? 'Unfollow' : 'Follow') + ' · ' + item.title}
              disabled={!!pending} onClick={() => toggleFollow(item)}>
              {pending === 'follow-' + item.id ? t('Saving…') : t(item.following ? 'Unfollow' : 'Follow')}
            </button>
          )}
          </div>
        </article>
      ))}
      {error && (
        <p role="alert" className="auth-error">
          {t(error)}
        </p>
      )}
    </>
  );
}

export function Community({ reference = '' }) {
  const { t, place } = useLanguage();
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState(reference);
  const [view, setView] = useState('All');
  const [hasSubscriptions, setHasSubscriptions] = useState(false);
  const [city, setCity] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('Recent activity');
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState('Loading complaints…');
  useEffect(() => {
    let active = true;
    setState('Loading complaints…');
    request('/complaints/community')
      .then((result) => {
        if (active) {
          setItems(result.reports);
          setHasSubscriptions(result.hasSubscriptions);
          setState('');
        }
      })
      .catch((error) => {
        if (active) setState(error.message);
      });
    return () => {
      active = false;
    };
  }, [retry]);
  const matches = items.filter(
    (item) =>
      (!city || item.city === city) && (!category || item.category === category) &&
      [
        item.reference,
        item.title,
        item.city,
        item.area,
        item.sector,
        item.category,
        t(item.category),
        place(item.city),
        place(item.area),
        place(item.sector),
      ]
        .join(' ')
        .toLowerCase()
        .normalize()
        .includes(query.trim().toLowerCase().normalize())
  );
  const groups = {
    All: matches,
    Supported: matches.filter(item => item.supported),
    Following: matches.filter(item => item.following),
    ...(hasSubscriptions && { 'My areas': matches.filter(item => item.inMyAreas) }),
    'Your reports': matches.filter(item => item.mine),
  };
  const visible = groups[view] || groups.All;
  if (sort === 'Most supported') visible.sort((a, b) => b.count - a.count);
  function reset() {
    setQuery('');
    setCity('');
    setCategory('');
    setView('All');
    setSort('Recent activity');
  }
  return (
    <section className="community-page">
      <div className="welcome-row compact">
        <div>
          <h1>{t('Community reports')}</h1>
          <p>
            {t(
              'Follow a report for updates. Use +1 if the same issue affects you.'
            )}
          </p>
        </div>
      </div>
      <div className="filter-bar">
        <div className="search-box">
          <Glyph name="search" size={17} />
          <input
            type="search"
            value={query}
            placeholder={t('Search by issue or area')}
            aria-label={t('Search complaints')}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="filter-tabs">
          {Object.keys(groups).map((value) => (
            <button
              key={String(value)}
              aria-pressed={value === view}
              className={value === view ? 'selected' : ''}
              onClick={() => setView(value)}
            >
              {t(value)} · {groups[value].length}
            </button>
          ))}
        </div>
      </div>
      <div className="geo-actions report-filters">
        <ReportFilters items={items} {...{ city, category, setCity, setCategory }} />
        <select aria-label={t('Sort by')} name="sort" value={sort} onChange={e => setSort(e.target.value)}>
          {['Recent activity', 'Most supported'].map(key => <option key={key} value={key}>{t(key)}</option>)}
        </select>
        <button type="button" className="remove-pin" onClick={reset}>{t('Reset filters')}</button>
      </div>
      <div className="desk-card shared-list">
        {state || !visible.length ? (
          <div className="dashboard-empty" role="status">
            {t(state || 'No shared reports in this view.')}
            {state && state !== 'Loading complaints…' && (
              <button className="remove-pin" onClick={() => setRetry(n => n + 1)}>{t('Try again')}</button>
            )}
          </div>
        ) : (
          <SharedReports items={visible} setItems={setItems} />
        )}
      </div>
    </section>
  );
}

export function DuplicateChoice({ report, draft, edit, separate, onSupported }) {
  const { t, place } = useLanguage();
  const dialog = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function supportInstead() {
    setPending(true);
    try {
      await request('/complaints/' + report.id + '/support', { method: 'POST' });
      onSupported();
    } catch (e) {
      setError(e.message);
      setPending(false);
    }
  }

  return (
    <dialog className="review-choice" ref={dialog} aria-labelledby="duplicate-title"
      onCancel={event => pending ? event.preventDefault() : edit()}>
      <h2 id="duplicate-title">{t('Is this the same issue?')}</h2>
      <p>{t('Your report has not been submitted.')}</p>
      <div className="duplicate-comparison">
        <section>
          <small>{t('Your draft')}</small>
          <strong>{draft.title}</strong>
          <span>{[draft.city, draft.area, draft.sector].filter(Boolean).map(place).join(' · ')}</span>
        </section>
        <section>
          <small>{t('Existing report')} · {t(report.status)}</small>
          <strong>{report.title}</strong>
          <span>{[report.city, report.area, report.sector].filter(Boolean).map(place).join(' · ')}</span>
          <span>{t(report.category)} · {report.count} {t('supporting')}</span>
          <MatchReasons report={report} />
        </section>
      </div>
      {report.mine || report.supported ? (
        <p>{t(report.mine ? 'Your report' : 'Supported')}</p>
      ) : (
        <button disabled={pending} className="primary-button" onClick={supportInstead}>
          {pending ? t('Saving…') : t('+1 Support instead and close draft')}
        </button>
      )}
      <button disabled={pending} className="outline-button" onClick={edit}>{t('Edit report')}</button>
      <button disabled={pending} className="outline-button" onClick={separate}>
        {t('Different issue — submit separately')}
      </button>
      {error && <p role="alert">{t(error)}</p>}
    </dialog>
  );
}

export function Nearby({ fields, category, point, hash }) {
  const { t } = useLanguage();
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const { city, area, sector } = locationForSubmit(fields);
  const { title, description, address } = fields;
  useEffect(() => {
    setItems([]);
    setError('');
    if (!city || !area || !category || (area === 'Kharghar' && !sector)) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const body = JSON.stringify({ city, area, sector, category, title, description, address, ...point, hash: hash || '' });
        const result = await request('/complaints/nearby', { method: 'POST', body });
        if (active) setItems(result.reports);
      } catch {
        if (active) setError('Nearby reports unavailable. You can still submit.');
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [city, area, sector, category, title, description, address, point, hash]);
  if (!items.length && !error) return null;
  return (
    <section className="nearby-matches" aria-live="polite">
      <strong>{t('Similar open reports')}</strong>
      <p>{t('Same issue? Support it here without submitting another report.')}</p>
      {items.length > 0 && <SharedReports items={items} setItems={setItems} />}
      {error && <p>{t(error)}</p>}
    </section>
  );
}
