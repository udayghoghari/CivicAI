import { useLanguage } from '../Language';
import { Icon, locationLabel, repairState } from '../ComplaintUI';
import { AIReview } from './AIReview';

const repairLabels = {
  fixed: 'The photos appear to show a repair at the same spot.',
  partial: 'Some work is visible, but the repair may be incomplete.',
  still_visible: 'The original problem still appears visible.',
  different_site: 'The photos may show different places or subjects.',
  uncertain: 'The photos do not clearly show the same area and repair.',
  unavailable: 'Local AI comparison was unavailable.',
  missing_original: 'The original photo is unavailable for comparison.',
};

const repairHeadings = {
  fixed: 'Repair appears complete',
  partial: 'Partial repair',
  still_visible: 'Issue still visible',
  different_site: 'Location mismatch',
  uncertain: 'Comparison inconclusive',
  unavailable: 'Comparison unavailable',
  missing_original: 'Missing original photo',
};

export function RepairFinding({ result, note, checkedAt, pending = false }) {
  const { t, date } = useLanguage();
  if (!repairLabels[result]) return null;
  return (
    <div role="status" className={'repair-finding' + (result === 'fixed' ? ' positive' : '')}>
      <div className="repair-label">
        <Icon name={result === 'fixed' ? 'check' : 'search'} size={16} />
        {t('AI repair comparison')}
      </div>
      <strong>{t(repairHeadings[result])}</strong>
      <p>{t(repairLabels[result])}</p>
      {pending && <p>{t('Replace the after-photo or explain what you verified on site.')}</p>}
      {checkedAt && <small>{date(checkedAt)}</small>}
      {note && <p>{t('Update note')} · {note}</p>}
      <small>{t('Check both photos. AI cannot confirm the repair.')}</small>
    </div>
  );
}

export function ComplaintDetails({ complaint, canEdit, before, after }) {
  const { t, place, date, activity } = useLanguage();
  return (
    <div className="detail-main">
      <div className="detail-block">
        <small>{t('DESCRIPTION')}</small>
        <p>{complaint.description}</p>
      </div>
      <div className="detail-two">
        <div className="detail-block">
          <small>{t('LOCATION')}</small>
          <p>
            <Icon name="pin" size={15} /> {locationLabel(complaint, place, true)}
          </p>
          {complaint.point && (
            <a
              className="pin-link"
              target="_blank"
              rel="noreferrer"
              href={
                'https://www.openstreetmap.org/?mlat=' +
                complaint.point.lat +
                '&mlon=' +
                complaint.point.lng +
                '#map=18/' +
                complaint.point.lat +
                '/' +
                complaint.point.lng
              }
            >
              {t('View pin')}
            </a>
          )}
        </div>
        <div className="detail-block">
          <small>{t('REPORTED BY')}</small>
          <p>{complaint.citizen?.name || t('You')}</p>
        </div>
      </div>
      <AIReview saved selected={complaint.category}
        prediction={complaint.predictedCategory ? complaint : null}
        photo={complaint.imageCategory} screening={complaint.imageVerification}
        showPhoto={Boolean(complaint.imageUrl || complaint.imageCategory?.category)}
        showOrigin={canEdit && Boolean(complaint.imageUrl || complaint.imageVerification?.checkedAt)}
        held={complaint.manualReviewRequired} />
      {(complaint.imageUrl || complaint.resolutionPhoto) && (
        <section className="detail-block">
          <small>{t('PHOTO EVIDENCE')}</small>
          {(before.failed || after.failed) && <p role="alert">{t('Photo unavailable')}</p>}
          <div className="proof-pair">
            {before.url && (
              <figure>
                <figcaption>{t('Before repair')}</figcaption>
                <a target="_blank" rel="noreferrer" href={before.url}>
                  <img src={before.url} alt={t('Resident-submitted evidence')} />
                </a>
              </figure>
            )}
            {after.url && (
              <figure>
                <figcaption>
                  {t(complaint.status === 'Resolved' ? 'AFTER REPAIR' : 'PREVIOUS REPAIR')}
                </figcaption>
                <a target="_blank" rel="noreferrer" href={after.url}>
                  <img src={after.url} alt={t('Repair evidence')} />
                </a>
              </figure>
            )}
          </div>
          <RepairFinding result={complaint.repairReview?.result}
            checkedAt={complaint.repairReview?.checkedAt} note={complaint.repairReview?.staffNote} />
          {complaint.status === 'Resolved' && <p>{t(repairState(complaint))}</p>}
        </section>
      )}
      <div className="detail-block">
        <small>{t('ACTIVITY')}</small>
        <div className="timeline">
          <div className="timeline-line" />
          <div className="timeline-entry">
            <i />
            <div>
              <b>{t('Report submitted')}</b>
              <span>{date(complaint.createdAt)}</span>
            </div>
          </div>
          {(complaint.updates || [])
            .slice()
            .reverse()
            .map((item, i) => (
              <div className="timeline-entry" key={i}>
                <i className={i === 0 ? 'latest' : ''} />
                <div>
                  <b>{activity(item.message)}</b>
                  <span>
                    {date(item.createdAt)}
                    {item.by?.name ? ` · ${item.by.name}` : ''}
                  </span>
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
