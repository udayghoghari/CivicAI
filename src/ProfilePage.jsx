import { roleNames, displayName } from './roles';
import { useLanguage } from './Language';
import { useEffect, useState } from 'react';
import { AreaSubscriptions, areaFields, savedArea } from './components/AreaSubscriptions';
import { Jurisdiction } from './components/Jurisdiction';
import { request } from './api';
import { Icon } from './ComplaintUI';

function MyComplaintSummary() {
  const { t } = useLanguage();
  const [counts, setCounts] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    request('/complaints/my-summary', { signal: controller.signal })
      .then(setCounts)
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);

  return (
    <section className="profile-counts" aria-live="polite">
      <h3>{t('My complaints')}</h3>
      {failed ? <p>{t('Complaint totals unavailable')}</p> : !counts ? <p>{t('Loading complaints…')}</p> : (
        <>
          <dl>
            <div><dt>{t('Submitted')}</dt><dd>{counts.submitted}</dd></div>
            <div><dt>{t('Resolved')}</dt><dd>{counts.resolved}</dd></div>
            <div><dt>{t('Still open')}</dt><dd>{counts.open}</dd></div>
          </dl>
          <progress aria-label={t('Resolved')} value={counts.resolved} max={counts.submitted || 1} />
        </>
      )}
    </section>
  );
}

export function ProfilePage({ user, onSave }) {
  const { t } = useLanguage();

  const [fields, setFields] = useState({
    areaAlerts: user.areaAlerts || 'all',
    showName: Boolean(user.showName),
    showLocality: Boolean(user.showLocality),
    anonymousMode: Boolean(user.anonymousMode),
    name: displayName(user) || '',
    email: user.email || '',
    phone: user.phone || '',
    city: user.city || '',
    area: user.area || '',
    sector: user.sector || '',
  });
  const [areas, setAreas] = useState(() => (user.subscriptions || []).map(areaFields));
  const [areaError, setAreaError] = useState('');
  const [saving, setSaving] = useState(false);
  const change = (event) =>
    setFields((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    const subscriptions = areas.map(savedArea);
    if (subscriptions.includes(null)) {
      setAreaError('Choose an area and at least one sector, or select Whole area.');
      return;
    }
    setAreaError('');
    setSaving(true);
    const saved = await onSave(user.role === 'citizen' ? { ...fields, subscriptions } : fields);
    if (saved?.subscriptions) setAreas(saved.subscriptions.map(areaFields));
    setSaving(false);
  };
  return (
    <>
      <div className="welcome-row compact">
        <div>
          <div className="eyebrow">
            <span /> {t('ACCOUNT SETTINGS')}
          </div>
          <h1>{t('Your profile')}</h1>
          <p>{t('Keep your contact details and community location up to date.')}</p>
        </div>
      </div>
      <div className="profile-layout">
        <aside className="profile-summary">
          <div className="profile-large-avatar">
            <Icon name="user" size={29} />
          </div>
          <h2>{displayName(user)}</h2>
          <p>{user.email}</p>
          <span>{t(roleNames[user.role])}</span>
          {user.role === 'citizen' && <MyComplaintSummary />}
          {user.role === 'staff' && <p>{t(user.department)}</p>}
        </aside>
        <form className="form-card profile-editor" onSubmit={submit}>
          <div className="form-card-title">
            <span className="form-card-icon">
              <Icon name="user" />
            </span>
            <div>
              <h2>{t('Basic information')}</h2>
              <p>{t('These details are used on your CivicAI account.')}</p>
            </div>
          </div>
          <label>
            {t('Full name')} <em>{t('Required')}</em>
            <input
              required
              maxLength="80"
              name="name"
              value={fields.name}
              onChange={change}
              autoComplete="name"
            />
          </label>
          <div className="form-two-col">
            <label>
              {t('Email address')} <em>{t('Required')}</em>
              <input
                required
                type="email"
                name="email"
                value={fields.email}
                onChange={change}
                autoComplete="email"
              />
            </label>
            <label>
              {t('Phone number')} <small>{t('(Optional)')}</small>
              <input
                type="tel"
                maxLength="30"
                name="phone"
                value={fields.phone}
                onChange={change}
                autoComplete="tel"
                placeholder={t('Add a contact number')}
              />
            </label>
          </div>
          {user.role === 'citizen' && (
            <>
              <div className="form-divider" />
              <div className="privacy-options">
                <label className="anonymous-setting">
                  <input type="checkbox" role="switch" name="anonymousMode"
                    checked={fields.anonymousMode}
                    onChange={e => setFields({ ...fields, anonymousMode: e.target.checked,
                      showName: false, showLocality: false })} />
                  <strong>{t('Anonymous mode')}</strong>
                </label>
                <p>{t('On new reports, Department Officers and citizens see your alias. Only the Municipal Officer can see your identity. Earlier reports stay unchanged.')}</p>
                {!fields.anonymousMode && <>
                  <p>{t('Department Officers see your name. Choose what other citizens see on new reports.')}</p>
                  {[
                    ['showName', 'Show my name to other citizens'],
                    ['showLocality', 'Show my profile area and sector']
                  ].map(([key, label]) => (
                    <label className="anonymous-setting" key={key}>
                      <input type="checkbox" role="switch" name={key} checked={fields[key]}
                        onChange={e => setFields({ ...fields, [key]: e.target.checked })} />
                      {t(label)}
                    </label>
                  ))}
                </>}
                {fields.anonymousMode && <strong className="alias-preview">
                  {user.anonymousAlias || t('Save your profile to get your alias.')}
                </strong>}
              </div>
              <div className="form-divider" />
              <div className="form-card-title location-title">
                <span className="form-card-icon peach-icon">
                  <Icon name="pin" />
                </span>
                <div>
                  <h2>{t('Community location')}</h2>
                  <p>{t('Enter only your area and sector. Leave out your home address.')}</p>
                </div>
              </div>
              <div className="form-two-col">
                <label>
                  {t('City')} <small>{t('(Optional)')}</small>
                  <input
                    maxLength="100"
                    name="city"
                    value={fields.city}
                    onChange={change}
                    placeholder={t('e.g. Navi Mumbai')}
                  />
                </label>
                <label>
                  {t('Area / locality')} <small>{t('(Optional)')}</small>
                  <input
                    maxLength="100"
                    name="area"
                    value={fields.area}
                    onChange={change}
                    placeholder={t('e.g. Kharghar')}
                  />
                </label>
              </div>
              <label>
                {t('Sector')} <small>{t('(Optional)')}</small>
                <input
                  maxLength="100"
                  name="sector"
                  value={fields.sector}
                  onChange={change}
                  placeholder={t('e.g. Sector 12')}
                />
              </label>
              <AreaSubscriptions rows={areas} setRows={rows => { setAreas(rows); setAreaError(''); }} />
              {!!areas.length && <label>
                {t('Area alerts')}
                <select name="areaAlerts" value={fields.areaAlerts} onChange={change}>
                  <option value="all">{t('All area updates')}</option>
                  <option value="urgent">{t('High priority and escalations only')}</option>
                  <option value="off">{t('Off')}</option>
                </select>
                <small>{t('Reports you follow still send updates, even with area alerts off.')}</small>
              </label>}
              {areaError && <p role="alert" className="auth-error">{t(areaError)}</p>}
            </>
          )}
          <div className="form-actions">
            <span>{t('Your password is not changed here.')}</span>
            <button type="submit" className="primary-button" disabled={saving}>
              {saving ? t('Saving…') : t('Save profile')} <Icon name="check" size={16} />
            </button>
          </div>
        </form>
      </div>
      {user.role !== 'citizen' && <Jurisdiction admin={user.role === 'admin'} />}
    </>
  );
}
