import { useEffect, useState } from 'react';
import { request } from '../api';
import { useLanguage } from '../Language';
import { AreaSubscriptions, areaFields, savedArea } from './AreaSubscriptions';

function CoverageForm({ officer, onSaved }) {
  const { t } = useLanguage();
  const [wide, setWide] = useState(!officer.jurisdiction.length);
  const [rows, setRows] = useState(() => officer.jurisdiction.length
    ? officer.jurisdiction.map(areaFields) : [areaFields()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [released, setReleased] = useState(null);

  async function save(event) {
    event.preventDefault();
    const jurisdiction = wide ? [] : rows.map(savedArea);
    setReleased(null);
    setError('');
    if (!wide && (!rows.length || jurisdiction.includes(null))) {
      setError('Choose distinct areas and valid sectors.');
      return;
    }
    setBusy(true);
    try {
      const result = await request('/complaints/staff/' + officer._id + '/jurisdiction', {
        method: 'PATCH', body: JSON.stringify({ jurisdiction, departmentWide: wide }),
      });
      onSaved(result.officer);
      setReleased(result.released);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} onChange={() => setReleased(null)}>
      <fieldset disabled={busy}>
        <label>{t('Coverage')}
          <select name="coverage" value={wide ? 'all' : 'areas'} onChange={e => setWide(e.target.value === 'all')}>
            <option value="all">{t('Entire department')}</option>
            <option value="areas">{t('Selected areas and sectors')}</option>
          </select>
        </label>
        {!wide && <AreaSubscriptions jurisdiction rows={rows} setRows={next => {
          setRows(next);
          setReleased(null);
        }} />}
        {error && <p role="alert" className="auth-error">{t(error)}</p>}
        <button type="submit" className="primary-button">{t(busy ? 'Saving…' : 'Save jurisdiction')}</button>
        {released !== null && <p role="status">{t('Jurisdiction saved')} · {t('Assignments removed')} {released}</p>}
      </fieldset>
    </form>
  );
}

export function Jurisdiction({ admin }) {
  const { t } = useLanguage();
  const [team, setTeam] = useState([]);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    request(admin ? '/complaints/staff' : '/auth/me', { signal: controller.signal })
      .then(data => setTeam(admin ? data.staff : [data.user]))
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [admin]);
  const officer = admin ? team.find(person => person._id === selected) : team[0];
  return (
    <section className="form-card jurisdiction">
      <h2>{t('Officer jurisdiction')}</h2>
      {error && <p role="alert">{t(error)}</p>}
      {admin && <label>{t('Department Officer')}
        <select name="officer" value={selected} onChange={e => setSelected(e.target.value)}>
          <option value="">{t('Choose an officer')}</option>
          {team.map(person => <option key={person._id} value={person._id}>
            {person.name} · {t(person.department)}
          </option>)}
        </select>
      </label>}
      {officer && <>
        <strong>{t(officer.department)}</strong>
        {officer.jurisdiction.length ? <ul>{officer.jurisdiction.map(row =>
          <li key={JSON.stringify([row.city, row.area])}>{row.city} · {row.area} · {row.sectors.join(', ') || t('Whole area')}</li>
        )}</ul> : <span>{t('Entire department')}</span>}
        {admin && <CoverageForm key={selected} officer={officer}
          onSaved={updated => setTeam(old => old.map(person => person._id === updated._id ? updated : person))} />}
      </>}
    </section>
  );
}
