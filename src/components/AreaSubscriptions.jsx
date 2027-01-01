import { useLanguage } from '../Language';
import { emptyLocation, khargharSectors, locationForSubmit, maharashtraAreas, maharashtraCities, updateFormField } from '../locations';
import { LocationFields } from './LocationFields';
import './area-subscriptions.css';

export function areaFields({ city = '', area = '', sectors = [] } = {}) {
  const knownCity = maharashtraCities.includes(city);
  const knownArea = knownCity && maharashtraAreas[city].includes(area);
  return {
    ...emptyLocation,
    city: !city || knownCity ? city : '__custom__',
    customCity: knownCity ? '' : city,
    area: !area || knownArea ? area : '__custom__',
    customArea: knownArea ? '' : area,
    whole: sectors.length === 0,
    names: sectors.join(', '),
  };
}

function split(text) {
  const names = text.split(',').map(s => s.trim()).filter(Boolean);
  return [...new Set(names.map(name => {
    const match = name.match(/^(?:(?:sector|sec\.?|सेक्टर)[ -]*)?0*([0-9०-९]+)$/i);
    if (!match) return name;
    const digits = match[1].replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 2406));
    return 'Sector ' + digits;
  }))];
}

export function savedArea(row) {
  const { city, area } = locationForSubmit(row);
  const sectors = split(row.names);
  // Never silently widen an empty specific-sector selection to a whole locality.
  if (!city.trim() || !area.trim() || (!row.whole && !sectors.length)) return null;
  return { city, area, sectors: row.whole ? [] : sectors };
}

export function AreaSubscriptions({ rows, setRows, jurisdiction = false }) {
  const { t } = useLanguage();
  const update = (index, row) => setRows(rows.map((old, i) => i === index ? row : old));
  return (
    <section className="area-subscriptions" aria-labelledby="subscriptions-title">
      <h2 id="subscriptions-title">{t(jurisdiction ? 'Assigned areas' : 'Area subscriptions')}</h2>
      <p>{t(jurisdiction ? 'Open complaints outside these areas will become unassigned.' : 'Save areas to filter Community reports and the map. Only you can see this list.')}</p>
      {rows.map((row, index) => {
        const selected = split(row.names);
        const kharghar = row.city === 'Navi Mumbai' && row.area === 'Kharghar';
        const patch = changes => update(index, { ...row, ...changes });
        function change({ target }) {
          const next = updateFormField(row, target.name, target.value);
          if (target.name === 'customCity') {
            next.area = '';
            next.customArea = '';
          }
          update(index, { ...next, whole: true, names: '' });
        }
        return (
          <fieldset className="follow-area" key={index}>
            <legend>{t('Area')} {index + 1}</legend>
            <LocationFields fields={row} change={change} localityOnly />
            <div className="area-range" role="group" aria-label={t('Sector')}>
              <button type="button" aria-pressed={row.whole} onClick={() => patch({ whole: true })}>
                {t('Whole area')}
              </button>
              <button type="button" aria-pressed={!row.whole} disabled={!row.area}
                onClick={() => patch({ whole: false })}>{t('Choose sectors')}</button>
            </div>
            {!row.whole && <>
              {kharghar && <div className="sector-grid">
                {khargharSectors.map((sector, number) => {
                  const active = selected.includes(sector);
                  return <button key={sector} type="button" aria-pressed={active}
                    aria-label={t(sector)} onClick={() => patch({
                      names: (active ? selected.filter(s => s !== sector) : [...selected, sector]).join(', '),
                    })}>{number + 1}</button>;
                })}
              </div>}
              <label>
                {t('Selected sectors')}
                <input name="sectorNames" value={row.names} required
                  placeholder={t('e.g. 19, 20, 21, Central Park')}
                  onChange={e => patch({ names: e.target.value })} />
                <small>{t('Separate sector numbers or names with commas.')}</small>
              </label>
            </>}
            <button className="remove-area" type="button" onClick={() => setRows(rows.filter((_, i) => i !== index))}>
              {t('Remove area')}
            </button>
          </fieldset>
        );
      })}
      <button className="outline-button" type="button" onClick={() => setRows([...rows, areaFields()])}>
        + {t('Add area')}
      </button>
    </section>
  );
}
