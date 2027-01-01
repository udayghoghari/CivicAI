import { useLanguage } from '../Language';
import { maharashtraAreas, maharashtraCities, khargharSectors } from '../locations';

export function LocationFields({ fields, change, report = false, localityOnly = false }) {
  const { t, place } = useLanguage();
  const requiresSector = fields.city === 'Navi Mumbai' && fields.area === 'Kharghar';
  const locality = (
    <>
      <label>
        {t('City in Maharashtra')} {report && <em>{t('Required')}</em>}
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
            autoFocus={report}
            name="customCity"
            value={fields.customCity}
            onChange={change}
            placeholder={t('Enter city name')}
          />
        )}
      </label>
      <label>
        {t('Area / locality')} {report && <em>{t('Required')}</em>}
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
            autoFocus={report}
            name="customArea"
            value={fields.customArea}
            onChange={change}
            placeholder={t('Enter area or locality')}
          />
        )}
      </label>
    </>
  );

  if (localityOnly) return <div className="form-two-col">{locality}</div>;

  return (
    <>
      {report ? <div className="form-two-col">{locality}</div> : locality}
      <label>
        {t('Sector')}{' '}
        {requiresSector && <em>{t('Required')}</em>}
        <select
          name="sector"
          value={fields.sector}
          onChange={change}
          disabled={!fields.area}
          required={requiresSector}
        >
          <option value="">
            {fields.area ? t('Choose a sector') : t('Choose an area first')}
          </option>
          {requiresSector ? (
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
            autoFocus={report}
            name="customSector"
            value={fields.customSector}
            onChange={change}
            placeholder={t('Enter sector')}
          />
        )}
        {report && requiresSector && (
          <small className="field-helper">
            {t('Select the Kharghar sector number (1–46).')}
          </small>
        )}
      </label>
    </>
  );
}
