import { DuplicateChoice, Nearby } from './Community';
import { PinPicker } from './Maps';
import { useLanguage } from './Language';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ReportSteps } from './components/ReportSteps';
import { ReportReviewSummary } from './components/ReportReviewSummary';
import { request } from './api';
import { categories } from './complaintOptions';
import { emptyLocation, updateFormField, locationForSubmit } from './locations';
import { LocationFields } from './components/LocationFields';
import { PhotoDraft } from './components/PhotoDraft';
import { PhotoPicker } from './components/PhotoPicker';
import { usePhotoReview } from './hooks/usePhotoReview';
import { useCategorySuggestion } from './hooks/useCategorySuggestion';
import { Icon } from './ComplaintUI';
import { CategoryOptions, ReviewChoice } from './ReportReview';
import { AIReview } from './components/AIReview';

export function NewComplaint({ onDone, onSupported }) {
  const { t, language } = useLanguage();

  const [fields, setFields] = useState({
    title: '',
    description: '',
    category: '',
    ...emptyLocation,
    address: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const photo = usePhotoReview(language, setError);
  const { image, hash, checkingImage, imageCategory, setImageCategory, imageVerification,
    setImageVerification, photoDraft, setPhotoDraft } = photo;
  const { categorySuggestion, setCategorySuggestion, checkingText } = useCategorySuggestion(fields);
  const reviewedPhoto = Boolean(image && (checkingImage || imageCategory || imageVerification));
  const analysis = (
    <AIReview selected={fields.category} prediction={categorySuggestion}
      photo={imageCategory} screening={imageVerification} showPhoto={reviewedPhoto}
      loadingText={checkingText} loadingPhoto={checkingImage} />
  );
  const descriptionInput = useRef(null);
  const applyDraft = (description) => {
    setFields(current => ({ ...current, description }));
    setPhotoDraft(null);
    descriptionInput.current.focus();
    descriptionInput.current.scrollIntoView({ block: 'center' });
  };
  const [reviewChoice, setReviewChoice] = useState(null);
  const [duplicate, setDuplicate] = useState(null);
  const categoryInput = useRef(null);
  const [point, setPoint] = useState(null);
  const [shareTitle, setShareTitle] = useState(false);
  const navigate = useNavigate();
  const route = useLocation();
  const draftKey = useRef(route.key);
  const main = useRef(null);
  const alert = useRef(null);
  const location = locationForSubmit(fields);
  const needsSector = location.city === 'Navi Mumbai' && location.area === 'Kharghar';
  const detailsReady = image && photo.ready && fields.title.trim() && fields.description.trim() && fields.category;
  const locationReady = location.city.trim() && location.area.trim() &&
    (!(needsSector || fields.sector === '__custom__') || location.sector.trim());

  // Only step numbers go into history. A reload starts a fresh, empty draft.
  const requested = route.state?.draft === draftKey.current ? route.state.step : 1;
  const step = Math.min(requested, !detailsReady ? 1 : !locationReady ? 2 : 3);
  // Forward can point at a later step after a required field was cleared.
  useLayoutEffect(() => {
    if (requested > step) navigate(step - requested);
  }, [step, requested]);

  const previous = useRef(step);
  useLayoutEffect(() => {
    if (step === previous.current) return;
    previous.current = step;
    setError('');
    setReviewChoice(null);
    setDuplicate(null);
    main.current.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [step]);
  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: 'center' });
  }, [error]);

  function edit(target) {
    setDuplicate(null);
    setReviewChoice(null);
    if (target < step) navigate(target - step);
  }
  function advance(event) {
    event.preventDefault();
    if (busy || checkingImage) return;
    if (step === 3) return submit();
    if (step === 1 && !image) {
      setError('Please take a photo or choose one from your device before submitting.');
      return;
    }
    const blank = [...event.currentTarget.elements].find(input => input.required && !input.value.trim());
    if (blank) {
      blank.focus();
      setError('Please fill in all required fields.');
      return;
    }
    if (step === 2 && !locationReady) {
      setError('Choose a sector');
      return;
    }
    if (step === 1 && !detailsReady) return;
    navigate(route.pathname, { state: { step: step + 1, draft: draftKey.current } });
  }
  const chooseCategory = (category) => {
    setFields((current) => ({ ...current, category }));
    if (step === 3) return edit(1);
    requestAnimationFrame(() => categoryInput.current?.focus());
  };
  const change = (event) => {
    setError('');
    const { name, value } = event.target;
    if (['city', 'area', 'sector', 'customCity', 'customArea', 'customSector'].includes(name))
      setPoint(null);
    setFields((current) => updateFormField(current, name, value));
  };
  const submit = async (requestReview = false, separateFrom = '') => {
    if (busy || step !== 3) return;
    setDuplicate(null);
    setReviewChoice(null);
    setError('');
    if (!image) {
      setError('Please take a photo or choose one from your device before submitting.');
      return;
    }
    setBusy(true);
    const data = new FormData();
    if (point) {
      data.append('lat', point.lat);
      data.append('lng', point.lng);
    }
    data.append('shareTitle', String(shareTitle));
    if (requestReview) data.append('requestManualReview', 'true');
    if (separateFrom) data.append('separateFrom', separateFrom);
    data.append('language', language);
    data.append('title', fields.title);
    data.append('description', fields.description);
    data.append('category', fields.category);
    for (const [key, value] of Object.entries(location)) data.append(key, value);
    data.append('address', fields.address);
    if (image) data.append('image', image);
    try {
      const result = await request('/complaints', { method: 'POST', body: data });
      onDone(result.complaint);
    } catch (e) {
      if (e.duplicate) {
        setDuplicate({ report: e.duplicate, requestReview });
      } else if (e.reviewChoice) {
        setReviewChoice(e.reviewChoice);
        setImageCategory(e.reviewChoice.imageCategory);
        setImageVerification(e.reviewChoice.imageVerification);
        setCategorySuggestion(e.reviewChoice.prediction);
      } else setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="welcome-row compact">
        <div>
          <h1>{t('Report an issue')}</h1>
          <p>{t('Give us the details and we’ll get it to the right team.')}</p>
        </div>
      </div>
      <div className="form-layout">
        <div className="form-main report-wizard" tabIndex={-1} ref={main}>
          <ReportSteps step={step} edit={edit} busy={busy} />
          {duplicate && (
            <DuplicateChoice report={duplicate.report} edit={() => setDuplicate(null)}
              separate={() => submit(duplicate.requestReview, duplicate.report.id)}
              onSupported={onSupported} />
          )}
          {reviewChoice && (
            <ReviewChoice
              result={reviewChoice}
              selected={fields.category}
              choose={chooseCategory}
              edit={() => edit(1)}
              confirm={() => submit(true)}
            />
          )}
          <form className="report-form" data-step={step} onSubmit={advance} aria-busy={busy}>
            <fieldset disabled={busy} className="form-card">
              {step === 1 && (
                <>
                  <div className="form-card-title">
                    <span className="form-card-icon">
                      <Icon name="list" />
                    </span>
                    <div>
                      <h2>{t('What needs attention?')}</h2>
                      <p>{t('Analyze the photo for an editable draft, or write your own description.')}</p>
                    </div>
                  </div>
                  <PhotoPicker photo={photo} />
                  {error && <div className="auth-error" role="alert" ref={alert}>{t(error)}</div>}
                  {photoDraft && (
                    <PhotoDraft photoDraft={photoDraft} setPhotoDraft={setPhotoDraft}
                      description={fields.description} apply={applyDraft} />
                  )}
                  {reviewedPhoto ? analysis : image && (
                    <p className="review-hint">
                      {t('Photo ready. Analysis is optional. CivicAI checks your report when you submit it.')}
                    </p>
                  )}
                  <div className="form-divider" />
                  <label>
                    {t('Issue title')} <em>{t('Required')}</em>
                    <input
                      required
                      maxLength="120"
                      name="title"
                      value={fields.title}
                      onChange={change}
                      placeholder={t('e.g. Pothole near the school')}
                    />
                  </label>
                  <label>
                    {t('Complaint category')} <em>{t('Required')}</em>
                    <select
                      ref={categoryInput}
                      required
                      name="category"
                      value={fields.category}
                      onChange={change}
                    >
                      <option value="">{t('Choose a category')}</option>
                      <option value="AI">{t('Let CivicAI choose from the description')}</option>
                      {categories.map((category) => (
                        <option key={category} value={category}>
                          {t(category)}
                        </option>
                      ))}
                    </select>
                    <small className="field-helper">
                      {t('You can choose a category or let the AI classifier suggest one.')}
                    </small>
                  </label>
                  <CategoryOptions
                    selected={fields.category}
                    prediction={categorySuggestion}
                    photo={imageCategory}
                    choose={chooseCategory}
                  />
                  <label>
                    {t('Tell us more')} <em>{t('Required')}</em>
                    <textarea
                      ref={descriptionInput}
                      required
                      maxLength="3000"
                      rows="5"
                      name="description"
                      value={fields.description}
                      onChange={change}
                      placeholder={t(
                        'What happened? When did you first notice it? Any details that could help our team?'
                      )}
                    />
                    <small className="field-helper">{t('Write in English, Hindi, Marathi or a mix.')}</small>
                  </label>
                  {reviewedPhoto ? (
                    <div className="description-check" role="status">
                      {checkingText ? t('Checking the description…') : categorySuggestion && (
                        <>
                          <span>{t('AI category suggestion')} · <b>{t(categorySuggestion.category)}</b></span>
                          <button type="button" onClick={() => main.current.querySelector('.analysis')?.focus()}>
                            {t('View analysis')}
                          </button>
                        </>
                      )}
                    </div>
                  ) : analysis}
                </>
              )}
              {step === 2 && (
                <>
                  <div className="form-card-title">
                    <span className="form-card-icon peach-icon">
                      <Icon name="pin" />
                    </span>
                    <div>
                      <h2>{t('Where is the issue?')}</h2>
                      <p>{t('Help us find the right spot.')}</p>
                    </div>
                  </div>
                  <LocationFields fields={fields} change={change} report />
                  <label>
                    {t('Street address')} <small>{t('(Optional)')}</small>
                    <input
                      name="address"
                      value={fields.address}
                      onChange={change}
                      placeholder={t('Street, landmark or crossroad')}
                    />
                  </label>
                  <PinPicker key={JSON.stringify(location)} point={point} setPoint={setPoint} />
                  <label className="share-choice">
                    <input
                      type="checkbox"
                      checked={shareTitle}
                      onChange={(e) => setShareTitle(e.target.checked)}
                    />{' '}
                    {t(
                      'Share this title, category, area, sector, status and priority with signed-in residents for +1 support. Keep personal details out of the title.'
                    )}
                  </label>
                </>
              )}
              {step === 3 && (
                <>
                  <ReportReviewSummary fields={fields} preview={photo.preview} point={point}
                    shareTitle={shareTitle} edit={edit} />
                  {analysis}
                  <CategoryOptions selected={fields.category} prediction={categorySuggestion}
                    photo={imageCategory} choose={chooseCategory} />
                  <Nearby
                    fields={fields}
                    point={point}
                    hash={hash}
                    category={fields.category === 'AI' ? categorySuggestion?.category : fields.category}
                  />
                </>
              )}
              {step !== 1 && error && <div className="auth-error" role="alert" ref={alert}>{t(error)}</div>}
            </fieldset>
            <div className="form-actions">
              {step > 1 ? (
                <button type="button" className="outline-button step-back" disabled={busy}
                  onClick={() => edit(step - 1)}>
                  <Icon name="arrow" size={16} /> {t('Back')}
                </button>
              ) : (
                <span><span className="required-star">*</span> {t('Required fields')}</span>
              )}
              <button key={step} type="submit" className="primary-button"
                disabled={busy || checkingImage || (step === 1 && image && !photo.ready)}>
                {t(busy ? 'Checking…' : step === 3 ? 'Submit report' : step === 2 ? 'Review report' : 'Continue')}
                <Icon name="arrow" size={17} />
              </button>
            </div>
          </form>
        </div>
        <aside className="form-aside">
          <div className="aside-tip">
            <span className="tip-spark">✳</span>
            <div className="eyebrow">{t('A QUICK TIP')}</div>
            <h3>{t('Every detail makes a difference.')}</h3>
            <p>
              {t(
                'Adding a clear location and a photo can help the right department resolve your report sooner.'
              )}
            </p>
            <div className="tip-art">
              <span className="tip-cloud" />
              <span className="tip-sun" />
              <div className="tip-path" />
              <div className="tip-building building-one" />
              <div className="tip-building building-two" />
              <div className="tip-tree">✳</div>
            </div>
          </div>
          <div className="aside-note">
            <span>◎</span>
            <p>
              {t(
                'Shared reports hide your name, address and photos. Analyse your photo to check for similar images.'
              )}
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
