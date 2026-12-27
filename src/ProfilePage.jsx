import { useLanguage } from './Language';
import { useState } from 'react';
import { Icon } from './ComplaintUI';

export function ProfilePage({ user, onSave }) {
  const { t } = useLanguage();

  const [fields, setFields] = useState({
    name: user.name || '',
    email: user.email || '',
    phone: user.phone || '',
    city: user.city || '',
    area: user.area || '',
    sector: user.sector || '',
  });
  const [saving, setSaving] = useState(false);
  const change = (event) =>
    setFields((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    await onSave(fields);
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
          <h2>{user.name}</h2>
          <p>{user.email}</p>
          <span>{t(user.role === 'staff' ? user.department : user.role)}</span>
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
              <div className="form-card-title location-title">
                <span className="form-card-icon peach-icon">
                  <Icon name="pin" />
                </span>
                <div>
                  <h2>{t('Community location')}</h2>
                  <p>{t('Helps staff understand which area your reports come from.')}</p>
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
    </>
  );
}
