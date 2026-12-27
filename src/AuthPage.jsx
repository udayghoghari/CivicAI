import { useLanguage, LanguagePicker } from './Language';
import { Glyph } from './Workspace';
import { Brand, Waterfront } from './City';
import { useState } from 'react';
import { request } from './api';
import {
  maharashtraAreas,
  maharashtraCities,
  khargharSectors,
  updateFormField,
  locationForSubmit,
} from './locations';
import { Icon } from './ComplaintUI';

export function AuthPage({ onAuth }) {
  const { t, place } = useLanguage();

  const [mode, setMode] = useState('login');
  const [fields, setFields] = useState({
    name: '',
    email: '',
    password: '',
    city: '',
    customCity: '',
    area: '',
    customArea: '',
    sector: '',
    customSector: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [demoRole, setDemoRole] = useState('admin');
  const change = (event) => {
    const { name, value } = event.target;
    setFields((current) => updateFormField(current, name, value));
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const path = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        mode === 'login'
          ? { email: fields.email, password: fields.password }
          : {
              name: fields.name,
              email: fields.email,
              password: fields.password,
              ...locationForSubmit(fields),
            };
      onAuth(await request(path, { method: 'POST', body: JSON.stringify(payload) }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const demoLogin = async (role) => {
    const demoPassword = window.prompt('Enter the local demo password');
    if (!demoPassword) return;
    const emails = {
      admin: 'admin@civicai.local',
      staff: 'roads@civicai.local',
      citizen: 'maya@civicai.local',
    };
    setBusy(true);
    setError('');
    try {
      onAuth(
        await request('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: emails[role], password: demoPassword }),
        })
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-layout">
      <section className="auth-visual">
        <Brand />
        <div className="auth-copy">
          <h1>
            {t('Better streets.')}
            <br />
            <em>{t('Better cities.')}</em>
          </h1>
          <p>
            {t('Report a local issue, follow the response and confirm the repair. All in one place.')}
          </p>
        </div>
        <Waterfront />
      </section>
      <section className="auth-panel">
        <div className="auth-form-wrap">
          <div className="auth-tools">
            <div className="mobile-brand">
              <Brand />
            </div>
            <LanguagePicker />
          </div>
          <div className="eyebrow">
            <span /> {t('YOUR CIVIC DESK')}
          </div>
          <h2>{mode === 'login' ? t('Welcome back') : t('Join your neighborhood')}</h2>
          <p className="form-subtitle">
            {mode === 'login'
              ? t('Sign in to pick up where you left off.')
              : t('Create an account to start making a difference.')}
          </p>
          {error && <div className="auth-error">{t(error)}</div>}
          <form onSubmit={submit} className="auth-form">
            {mode === 'register' && (
              <>
                <label>
                  {t('Full name')}
                  <div className="input-wrap">
                    <input
                      required
                      value={fields.name}
                      onChange={(e) => setFields({ ...fields, name: e.target.value })}
                      placeholder={t('e.g. Aisha Patel')}
                    />
                  </div>
                </label>
                <label>
                  {t('City in Maharashtra')}
                  <select required name="city" value={fields.city} onChange={change}>
                    <option value="">{t('Choose a city')}</option>
                    {maharashtraCities.map((city) => (
                      <option key={city} value={city}>
                        {place(city)}
                      </option>
                    ))}
                    <option value="__custom__">{t('＋ Add custom city')}</option>
                  </select>
                  {fields.city === '__custom__' && (
                    <input
                      required
                      name="customCity"
                      value={fields.customCity}
                      onChange={change}
                      placeholder={t('Enter city name')}
                    />
                  )}
                </label>
                <label>
                  {t('Area / locality')}
                  <select
                    required
                    name="area"
                    value={fields.area}
                    onChange={change}
                    disabled={!fields.city}
                  >
                    <option value="">
                      {fields.city ? t('Choose an area / locality') : t('Choose a city first')}
                    </option>
                    {(maharashtraAreas[fields.city] || []).map((area) => (
                      <option key={area} value={area}>
                        {place(area)}
                      </option>
                    ))}
                    <option value="__custom__">{t('＋ Add custom area')}</option>
                  </select>
                  {fields.area === '__custom__' && (
                    <input
                      required
                      name="customArea"
                      value={fields.customArea}
                      onChange={change}
                      placeholder={t('Enter area or locality')}
                    />
                  )}
                </label>
                <label>
                  {t('Sector')}{' '}
                  {fields.city === 'Navi Mumbai' && fields.area === 'Kharghar' && (
                    <em>{t('Required')}</em>
                  )}
                  <select
                    name="sector"
                    value={fields.sector}
                    onChange={change}
                    disabled={!fields.area}
                    required={fields.city === 'Navi Mumbai' && fields.area === 'Kharghar'}
                  >
                    <option value="">
                      {fields.area ? t('Choose a sector') : t('Choose an area first')}
                    </option>
                    {fields.city === 'Navi Mumbai' && fields.area === 'Kharghar' ? (
                      khargharSectors.map((sector) => (
                        <option key={sector} value={sector}>
                          {t(sector)}
                        </option>
                      ))
                    ) : (
                      <option value="__none__">{t('No sector / not applicable')}</option>
                    )}
                    <option value="__custom__">{t('＋ Add custom sector')}</option>
                  </select>
                  {fields.sector === '__custom__' && (
                    <input
                      required
                      name="customSector"
                      value={fields.customSector}
                      onChange={change}
                      placeholder={t('Enter sector')}
                    />
                  )}
                </label>
              </>
            )}
            <label>
              {t('Email address')}
              <div className="input-wrap">
                <span className="field-icon">
                  <Glyph name="mail" size={18} />
                </span>
                <input
                  type="email"
                  required
                  value={fields.email}
                  onChange={(e) => setFields({ ...fields, email: e.target.value })}
                  placeholder="you@example.com"
                  autoComplete="email"
                />
              </div>
            </label>
            <label>
              {t('Password')}
              <div className="input-wrap">
                <span className="field-icon">
                  <Glyph name="lock" size={18} />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength="8"
                  value={fields.password}
                  onChange={(e) => setFields({ ...fields, password: e.target.value })}
                  placeholder={
                    mode === 'register' ? t('At least 8 characters') : t('Enter your password')
                  }
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
                <button
                  className="show-password"
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? t('Hide') : t('Show')}
                </button>
              </div>
            </label>
            <button className="primary-button auth-submit" disabled={busy}>
              {busy ? t('Please wait…') : mode === 'login' ? t('Sign in') : t('Create account')}{' '}
              <Icon name="arrow" size={17} />
            </button>
          </form>
          <div className="auth-switch">
            {mode === 'login' ? t('New to CivicAI?') : t('Already have an account?')}{' '}
            <button
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError('');
              }}
            >
              {mode === 'login' ? t('Create an account') : t('Sign in')}
            </button>
          </div>
          <div className="demo-box">
            <div className="demo-head">
              <span className="demo-spark">✳</span>
              <div>
                <b>{t('Explore the demo')}</b>
                <small>{t('Try the app with a sample role')}</small>
              </div>
            </div>
            <div className="demo-actions">
              <select
                value={demoRole}
                onChange={(e) => setDemoRole(e.target.value)}
                aria-label={t('Demo role')}
              >
                <option value="admin">{t('Admin dashboard')}</option>
                <option value="staff">{t('Department staff')}</option>
                <option value="citizen">{t('Citizen account')}</option>
              </select>
              <button onClick={() => demoLogin(demoRole)} disabled={busy}>
                {t('Try demo')} <Icon name="arrow" size={15} />
              </button>
            </div>
          </div>
        </div>
        <div className="auth-bottom">
          © 2026 CivicAI <span>·</span> {t('Maharashtra')}
        </div>
      </section>
    </div>
  );
}
