import { useEffect, useRef, useState } from 'react';
import { request } from './api';
import { useLanguage } from './Language';
import { Glyph } from './Workspace';
import { locationForSubmit } from './locations';

function SharedReports({ items, setItems }) {
  const { t, place } = useLanguage();
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  async function support(id) {
    if (pending) return;
    setPending(id);
    setError('');
    try {
      const result = await request('/complaints/' + id + '/support', { method: 'POST' });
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
      <p className="support-guide">
        {t(
          'One vote per resident. The first +1 lifts Low to Medium. Three votes raise priority to High.'
        )}
      </p>
      {items.map((item) => (
        <article className="shared-row" key={item.id}>
          <div>
            <small>
              {[
                t(item.category),
                ...[item.city, item.area, item.sector].filter(Boolean).map(place),
              ].join(' · ')}
            </small>
            <h3>{item.title}</h3>
            {item.reasons?.length > 0 && (
              <strong>
                {t(item.strong ? 'Strong match' : 'Possible duplicate')} · {item.reasons.map(t).join(' · ')}
              </strong>
            )}
            <div className="shared-meta" aria-live="polite">
              <span>{t(item.status)}</span>
              <span className={'priority-badge priority-' + item.priority.toLowerCase()}>
                {t('Priority')} · {t(item.priority)}
              </span>
              <span>
                {item.count} {t('supporting')}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="vote"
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

export function Community() {
  const { t, place } = useLanguage();
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState('');
  const [onlySupported, setOnlySupported] = useState(false);
  const [state, setState] = useState('Loading complaints…');
  useEffect(() => {
    let active = true;
    request('/complaints/community')
      .then((result) => {
        if (active) {
          setItems(result.reports);
          setState('');
        }
      })
      .catch((error) => {
        if (active) setState(error.message);
      });
    return () => {
      active = false;
    };
  }, []);
  const visible = items.filter(
    (item) =>
      (!onlySupported || item.supported) &&
      [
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
  return (
    <section className="community-page">
      <div className="welcome-row compact">
        <div>
          <h1>{t('Community reports')}</h1>
          <p>
            {t(
              'Support an open issue instead of submitting it twice. Only reports shared by residents appear here.'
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
          {[false, true].map((value) => (
            <button
              key={String(value)}
              aria-pressed={value === onlySupported}
              className={value === onlySupported ? 'selected' : ''}
              onClick={() => setOnlySupported(value)}
            >
              {t(value ? 'Supported' : 'All')}
            </button>
          ))}
        </div>
      </div>
      <div className="desk-card shared-list">
        {state || !visible.length ? (
          <div className="dashboard-empty">{t(state || 'No shared reports in this view.')}</div>
        ) : (
          <SharedReports items={visible} setItems={setItems} />
        )}
      </div>
    </section>
  );
}

export function DuplicateChoice({ report, edit, separate, onSupported }) {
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
      <div className="photo-draft">
        <strong>{report.title}</strong>
        <p>{[report.area, report.sector].filter(Boolean).map(place).join(' · ')} · {t(report.status)}</p>
        <small>{report.reasons.map(t).join(' · ')}</small>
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
