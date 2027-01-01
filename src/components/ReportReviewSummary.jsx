import { useLanguage } from '../Language';
import { Icon } from '../ComplaintUI';
import { locationForSubmit } from '../locations';

export function ReportReviewSummary({ fields, preview, point, user, edit }) {
  const { t, place } = useLanguage();
  const { city, area, sector } = locationForSubmit(fields);
  const location = [place(city), place(area), t(sector)].filter(Boolean).join(' · ');

  return (
    <div className="report-summary">
      <div className="form-card-title">
        <span className="form-card-icon"><Icon name="check" /></span>
        <div>
          <h2>{t('Review your report')}</h2>
          <p>{t('Check the photo, description and location before submitting.')}</p>
        </div>
      </div>
      <section>
        <header>
          <h3>{t('Issue details')}</h3>
          <button type="button" onClick={() => edit(1)}>{t('Edit details')}</button>
        </header>
        <img src={preview} alt={t('Issue attachment preview')} />
        <strong>{fields.title.trim()}</strong>
        <span>{t(fields.category === 'AI' ? 'Let CivicAI choose from the description' : fields.category)}</span>
        <p dir="auto">{fields.description.trim()}</p>
      </section>
      <section>
        <header>
          <h3>{t('Location')}</h3>
          <button type="button" onClick={() => edit(2)}>{t('Edit location')}</button>
        </header>
        <strong>{location}</strong>
        {fields.address.trim() && <p>{fields.address.trim()}</p>}
        {point && <p>{t('Map pin')} · {point.lat}, {point.lng}</p>}
      </section>
      <div className="report-visibility">
        <Icon name="list" size={18} />
        <div>
          <strong>{user.anonymousMode ? user.anonymousAlias : t('Name visible to Department Officers')}</strong>
          {!user.anonymousMode && (user.showName || user.showLocality) && (
            <div>{t('Reporter')} · {[user.showName && user.name, user.showLocality && user.area,
              user.showLocality && user.sector].filter(Boolean).join(' · ')}</div>
          )}
          <div>{t('The community sees a summary after routing. Manage anonymous mode in your profile.')}</div>
        </div>
      </div>
    </div>
  );
}
