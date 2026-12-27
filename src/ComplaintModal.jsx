import { useLanguage } from './Language';
import { useEffect, useState } from 'react';
import { categories, departments } from './complaintOptions';
import { Icon, locationLabel, repairState, StatusBadge, PriorityBadge } from './ComplaintUI';
import { TextSummary, PhotoResult, ImageScreening } from './ReportReview';

const repairLabels = {
  fixed: 'The photos appear to show a repair at the same spot.',
  partial: 'Some work is visible, but the repair may be incomplete.',
  still_visible: 'The original problem still appears visible.',
  different_site: 'The photos may show different places or subjects.',
  uncertain: 'The photos do not clearly show the same area and repair.',
  unavailable: 'Local AI comparison was unavailable.',
  missing_original: 'The original photo is unavailable for comparison.',
};

function RepairFinding({ result, note }) {
  const { t } = useLanguage();
  if (!repairLabels[result]) return null;
  return (
    <div role="status" className={'repair-finding' + (result === 'fixed' ? ' positive' : '')}>
      <strong>{t('AI repair comparison')}</strong>
      <p>{t(repairLabels[result])}</p>
      {note && <p>{t('Update note')} · {note}</p>}
      <small>{t('Check both photos. AI cannot confirm the repair.')}</small>
    </div>
  );
}

export function ComplaintModal({ complaint, user, staff, onClose, onSave }) {
  const { t, place, date, activity } = useLanguage();

  const [status, setStatus] = useState(complaint.status);
  const [priority, setPriority] = useState(complaint.priority);
  const [department, setDepartment] = useState(complaint.department);
  const [category, setCategory] = useState(complaint.category);
  const [assignedTo, setAssignedTo] = useState(complaint.assignedTo?._id || '');
  const [message, setMessage] = useState('');
  const canEdit = user.role !== 'citizen';
  const [proof, setProof] = useState(null);
  const [comparison, setComparison] = useState('');
  const [preview, setPreview] = useState('');
  useEffect(() => {
    setComparison('');
    setProblem('');
    const url = proof ? URL.createObjectURL(proof) : '';
    setPreview(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [proof, category, status]);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const resolving =
    status === 'Resolved' && (complaint.status !== 'Resolved' || !complaint.resolutionPhoto);
  const review = complaint.manualReviewRequired;
  const save = async (action) => {
    if (saving) return;
    setSaving(true);
    setProblem('');
    try {
      if (action) {
        await onSave(complaint._id, { action, note: message }, true);
      } else {
        const data = new FormData();
        for (const [key, value] of Object.entries({
          status,
          ...(priority !== complaint.priority ? { priority } : {}),
          department,
          category,
          assignedTo,
          message,
          manualReviewComplete: Boolean(review),
        }))
          data.append(key, value);
        if (resolving && proof) data.append('proof', proof);
        if (resolving && comparison) data.append('acknowledgeRepair', comparison);
        await onSave(complaint._id, data);
      }
    } catch (error) {
      setComparison(error.repairCheck || '');
      setProblem(error.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="detail-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div>
            <div className="eyebrow">
              <span /> {t('COMPLAINT DETAILS')}
            </div>
            <h2>{complaint.title}</h2>
            <p>
              {complaint.reference} <i /> {t('Reported')} {date(complaint.createdAt)}
            </p>
          </div>
          <button className="modal-close" aria-label={t('Close')} onClick={onClose}>
            ×
          </button>
        </div>
        <div className="modal-statusline">
          <StatusBadge status={complaint.status} />
          <PriorityBadge priority={complaint.priority} />
          <span className="modal-category">{t(complaint.category)}</span>
          {complaint.manualReviewRequired && (
            <span className="review-needed-chip">{t('ADMIN MANUAL REVIEW REQUIRED')}</span>
          )}
        </div>
        {complaint.manualReviewRequired && (
          <div className="manual-review-banner">
            <b>{t('AI could not confidently route this report.')}</b>
            <span>{complaint.manualReviewReason?.split('. ').map(t).join(' · ')}</span>
          </div>
        )}
        <div className="detail-content">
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
            <div className="ai-suggestion">
              <span className="ai-spark">✳</span>
              <div>
                <small>{t('AI CATEGORY SUGGESTION')}</small>
                <TextSummary result={complaint} />
              </div>
              <span className="review-tag">{t('REVIEWABLE')}</span>
            </div>
            {complaint.imageCategory?.category && (
              <div className="ai-suggestion photo-analysis-tile">
                <span className="ai-spark">✳</span>
                <div>
                  <small>{t('PHOTO CATEGORY SUGGESTION')}</small>
                  <PhotoResult result={complaint.imageCategory} />
                </div>
              </div>
            )}
            {canEdit && <ImageScreening result={complaint.imageVerification} />}
            {(complaint.imageUrl || complaint.resolutionPhoto) && (
              <section className="detail-block">
                <small>{t('PHOTO EVIDENCE')}</small>
                <div className="proof-pair">
                  {complaint.imageUrl && (
                    <figure>
                      <figcaption>{t('Before repair')}</figcaption>
                      <a target="_blank" rel="noreferrer" href={complaint.imageUrl}>
                        <img src={complaint.imageUrl} alt={t('Resident-submitted evidence')} />
                      </a>
                    </figure>
                  )}
                  {complaint.resolutionPhoto && (
                    <figure>
                      <figcaption>
                        {t(complaint.status === 'Resolved' ? 'AFTER REPAIR' : 'PREVIOUS REPAIR')}
                      </figcaption>
                      <a target="_blank" rel="noreferrer" href={complaint.resolutionPhoto}>
                        <img src={complaint.resolutionPhoto} alt={t('Repair evidence')} />
                      </a>
                    </figure>
                  )}
                </div>
                <RepairFinding result={complaint.repairReview?.result} note={complaint.repairReview?.staffNote} />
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
          <aside className="detail-side">
            <div className="detail-block">
              <small>{t('CURRENT TEAM')}</small>
              <p className="team-name">{review ? t('Admin review') : t(complaint.department)}</p>
              {complaint.assignedTo?.name && (
                <p>
                  {t('Assigned to')} {complaint.assignedTo.name}
                </p>
              )}
              {complaint.dueAt && complaint.status !== 'Resolved' && (
                <p>
                  {new Date(complaint.dueAt) < new Date() ? t('Overdue since') : t('Target date')}{' '}
                  {date(complaint.dueAt)}
                </p>
              )}
              {complaint.escalatedAt && complaint.status !== 'Resolved' && (
                <p className="review-needed-chip">{t('Escalated')} · {date(complaint.escalatedAt)}</p>
              )}
              {complaint.supportCount > 0 && (
                <p>
                  {t('Residents supporting this issue ·')} {complaint.supportCount}
                </p>
              )}
            </div>
            {complaint.confirmedAt ? (
              <p>
                {t('Resident confirmed the repair on')} {date(complaint.confirmedAt)}.
              </p>
            ) : canEdit ? (
              <div className="edit-controls" inert={saving ? '' : undefined}>
                {!review && (
                  <label>
                    {t('Update status')}
                    <select
                      value={status}
                      onChange={(e) => {
                        setStatus(e.target.value);
                        setProof(null);
                      }}
                    >
                      <option value="Pending">{t('Pending')}</option>
                      <option value="In Progress">{t('In Progress')}</option>
                      <option value="Resolved">{t('Resolved')}</option>
                    </select>
                  </label>
                )}
                {resolving && (
                  <label>
                    {t('After-photo (required, up to 10 MB)')}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => setProof(e.target.files[0])}
                    />
                  </label>
                )}
                {resolving && preview && (
                  <div className="proof-pair">
                    {complaint.imageUrl && <img src={complaint.imageUrl} alt={t('Before repair')} />}
                    <img src={preview} alt={t('Repair evidence')} />
                  </div>
                )}
                {user.role === 'admin' && (
                  <>
                    <label>
                      {t('Confirm category')}
                      <select
                        value={category}
                        onChange={(e) => {
                          setCategory(e.target.value);
                          setDepartment(departments[categories.indexOf(e.target.value)]);
                          setAssignedTo('');
                        }}
                      >
                        {categories.map((item) => (
                          <option key={item} value={item}>
                            {t(item)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {t('Priority')}
                      <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                        <option value="Low">{t('Low')}</option>
                        <option value="Medium">{t('Medium')}</option>
                        <option value="High">{t('High')}</option>
                      </select>
                    </label>
                    <label>
                      {t('Department')}
                      <select
                        value={department}
                        onChange={(e) => {
                          setDepartment(e.target.value);
                          setAssignedTo('');
                        }}
                      >
                        {review && (
                          <option value="Admin Review" disabled>
                            {t('Choose department')}
                          </option>
                        )}
                        {departments.map((d) => (
                          <option key={d} value={d}>
                            {t(d)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {t('Assign staff member')}
                      <select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
                        <option value="">{t('Unassigned')}</option>
                        {staff
                          .filter((person) => person.department === department)
                          .map((person) => (
                            <option key={person._id} value={person._id}>
                              {person.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  </>
                )}
                <RepairFinding result={comparison} />
                <label>
                  {comparison ? t('Explain what you checked before resolving') : t('Update note')}
                  <textarea
                    rows="3"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={t('Add a note for the resident')}
                  />
                </label>
                <button
                  className="primary-button save-update"
                  disabled={
                    saving || (review && !departments.includes(department)) || (resolving && !proof) ||
                    (comparison && !message.trim())
                  }
                  onClick={() => save()}
                >
                  {saving
                    ? t(resolving ? 'Comparing photos…' : 'Saving…')
                    : comparison ? t('Resolve with my explanation')
                    : resolving ? t('Check repair and save')
                    : review
                      ? t('Complete review & route report')
                      : t('Save update')}
                </button>
              </div>
            ) : complaint.status === 'Resolved' ? (
              <div className="edit-controls">
                <strong>{t('Has this issue been fixed?')}</strong>
                <label>
                  {t('Feedback (required to reopen)')}
                  <textarea
                    rows="3"
                    maxLength={500}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={t('What still needs attention?')}
                  />
                </label>
                {!complaint.resolutionPhoto && (
                  <p>{t('Waiting for the department to upload a repair photo.')}</p>
                )}
                <button
                  className="primary-button"
                  disabled={saving || !complaint.resolutionPhoto}
                  onClick={() => save('confirm')}
                >
                  {t('Confirm and close')}
                </button>
                <button
                  className="outline-button"
                  disabled={saving || !message.trim()}
                  onClick={() => save('reopen')}
                >
                  {t('Reopen report')}
                </button>
              </div>
            ) : (
              <p>
                {review
                  ? t('An administrator will check your report before assignment.')
                  : t('Check the activity timeline for updates.')}
              </p>
            )}
            {problem && (
              <p role="alert" className="auth-error">
                {t(problem)}
              </p>
            )}
          </aside>
        </div>
      </section>
    </div>
  );
}
