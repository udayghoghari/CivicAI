import { useLanguage } from '../Language';

export function ReportFilters({ items, city, category, setCity, setCategory }) {
  const { t, place } = useLanguage();
  const cities = [...new Set(items.map(item => item.city).filter(Boolean))].sort();
  const categories = [...new Set(items.map(item => item.category).filter(Boolean))].sort();
  return (
    <>
      <select name="city" aria-label={t('City')} value={city} onChange={e => setCity(e.target.value)}>
        <option value="">{t('All cities')}</option>
        {cities.map(name => <option value={name} key={name}>{place(name)}</option>)}
      </select>
      <select name="category" aria-label={t('Category')} value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">{t('All categories')}</option>
        {categories.map(name => <option value={name} key={name}>{t(name)}</option>)}
      </select>
    </>
  );
}
