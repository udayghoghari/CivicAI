import { DuplicateChoice, Nearby } from './Community';
import { PinPicker } from './Maps';
import { useLanguage } from './Language';
import { useEffect, useRef, useState } from 'react';
import { request } from './api';
import { categories } from './complaintOptions';
import {
  maharashtraAreas,
  maharashtraCities,
  khargharSectors,
  updateFormField,
  locationForSubmit,
} from './locations';
import { Icon } from './ComplaintUI';
import { TextSummary, CategoryOptions, ReviewChoice, PhotoAnalysisTile } from './ReportReview';

export function NewComplaint({ onDone, onSupported }) {
  const { t, place, language } = useLanguage();

  const [fields, setFields] = useState({
    title: '',
    description: '',
    category: '',
    city: '',
    customCity: '',
    area: '',
    customArea: '',
    sector: '',
    customSector: '',
    address: '',
  });
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState('');
  const cameraInput = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const step =
    image && fields.city && fields.area
      ? 3
      : fields.title && fields.category && fields.description
        ? 2
        : 1;
  const [categorySuggestion, setCategorySuggestion] = useState(null);
  const [imageCategory, setImageCategory] = useState(null);
  const [imageVerification, setImageVerification] = useState(null);
  const [checkingImage, setCheckingImage] = useState(false);
  const [photoDraft, setPhotoDraft] = useState(null);
  const descriptionInput = useRef(null);
  const suggestion = photoDraft?.language === language ? photoDraft.text : '';
  const hasDescription = Boolean(fields.description.trim());
  const combined = hasDescription ? fields.description + '\n\n' + suggestion : suggestion;
  const useDraft = () => {
    if (!suggestion || combined.length > 3000) return;
    setFields(current => ({ ...current, description: combined }));
    setPhotoDraft(null);
    descriptionInput.current.focus();
    descriptionInput.current.scrollIntoView({ block: 'center' });
  };
  const imageCheckSequence = useRef(0);
  const [reviewChoice, setReviewChoice] = useState(null);
  const [duplicate, setDuplicate] = useState(null);
  const categoryInput = useRef(null);
  const chooseCategory = (category) => {
    setFields((current) => ({ ...current, category }));
    setReviewChoice(null);
    requestAnimationFrame(() => categoryInput.current?.focus());
  };
  const [point, setPoint] = useState(null);
  const [hash, setHash] = useState('');
  const [shareTitle, setShareTitle] = useState(false);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );
  const [checkingText, setCheckingText] = useState(false);
  const suggestionText = `${fields.title}. ${fields.description}`.trim();
  useEffect(() => {
    if (!/\p{L}/u.test(suggestionText) || suggestionText.replace(/[^\p{L}\p{M}]/gu, '').length < 3) {
      setCategorySuggestion(null);
      setCheckingText(false);
      return;
    }
    setCheckingText(true);
    let active = true;
    const controller = new AbortController();
    setCategorySuggestion(null);
    const timer = window.setTimeout(async () => {
      try {
        const result = await request('/complaints/suggest-category', {
          method: 'POST',
          signal: controller.signal,
          body: JSON.stringify({ title: fields.title, description: fields.description }),
        });
        if (active) setCategorySuggestion(result);
      } catch (_) {
        if (active) setCategorySuggestion(null);
      } finally {
        if (active) setCheckingText(false);
      }
    }, 900);
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [fields.title, fields.description]);
  const change = (event) => {
    const { name, value } = event.target;
    if (['city', 'area', 'sector', 'customCity', 'customArea', 'customSector'].includes(name))
      setPoint(null);
    setFields((current) => updateFormField(current, name, value));
  };
  const chooseFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    imageCheckSequence.current += 1;
    setPhotoDraft(null);
    setHash('');
    if (file.size > 10 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setImage(null);
      setPreview('');
      setImageCategory(null);
      setImageVerification(null);
      setError('Choose a JPG, PNG or WEBP photo up to 10 MB.');
      setCheckingImage(false);
      return;
    }
    setError('');
    setImage(file);
    setPreview(URL.createObjectURL(file));
    setImageVerification(null);
    setImageCategory(null);
    setCheckingImage(false);
  };
  const analyzeImage = async () => {
    if (!image || checkingImage) return;
    const sequence = ++imageCheckSequence.current;
    setPhotoDraft(null);
    setError('');
    setImageVerification(null);
    setImageCategory(null);
    setCheckingImage(true);
    const data = new FormData();
    data.append('image', image);
    data.append('language', language);
    try {
      const result = await request('/complaints/verify-image', { method: 'POST', body: data });
      if (sequence === imageCheckSequence.current) {
        setImageVerification(result.imageVerification);
        setImageCategory(result.imageCategory);
        setPhotoDraft({ language, text: result.draft || '' });
        setHash(result.hash || '');
      }
    } catch (e) {
      if (sequence === imageCheckSequence.current) {
        setError(e.message);
        setHash('');
        setImageVerification({ status: 'not_checked', aiGeneratedScore: null });
        setImageCategory(null);
      }
    } finally {
      if (sequence === imageCheckSequence.current) setCheckingImage(false);
    }
  };
  const openCamera = () => {
    if (cameraInput.current) {
      cameraInput.current.setAttribute('capture', 'environment');
      cameraInput.current.click();
    }
  };
  const openPhotoPicker = () => {
    if (cameraInput.current) {
      cameraInput.current.removeAttribute('capture');
      cameraInput.current.click();
    }
  };
  const submit = async (requestReview = false, separateFrom = '') => {
    if (busy) return;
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
    for (const [key, value] of Object.entries(locationForSubmit(fields))) data.append(key, value);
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
          <div className="eyebrow">
            <span /> {t('LET’S MAKE IT BETTER')}
          </div>
          <h1>{t('Report an issue')}</h1>
          <p>{t('Give us the details and we’ll get it to the right team.')}</p>
        </div>
      </div>
      <div className="form-layout">
        <div className="form-main">
          <div className="stepper">
            <div className={`step ${step >= 1 ? 'current' : ''}`}>
              <i>1</i>
              <span>{t('Issue details')}</span>
            </div>
            <b />
            <div className={`step ${step >= 2 ? 'current' : ''}`}>
              <i>2</i>
              <span>{t('Location & evidence')}</span>
            </div>
            <b />
            <div className={`step ${step >= 3 ? 'current' : ''}`}>
              <i>✓</i>
              <span>{t('Review')}</span>
            </div>
          </div>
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
              edit={() => setReviewChoice(null)}
              confirm={() => submit(true)}
            />
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
            className="report-form"
          >
            <fieldset disabled={busy} className="form-card">
              <div className="form-card-title">
                <span className="form-card-icon">
                  <Icon name="list" />
                </span>
                <div>
                  <h2>{t('What needs attention?')}</h2>
                  <p>{t('Describe the issue so the right team can help.')}</p>
                </div>
              </div>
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
                {!hasDescription && <small className="field-helper">{t('Or analyze a photo below to get an editable draft.')}</small>}
              </label>
              {(checkingText || categorySuggestion) && (
                <div className="text-prediction" role="status">
                  <b>{t('AI CATEGORY SUGGESTION')}</b>
                  {checkingText ? t('Checking…') : <TextSummary result={categorySuggestion} preview />}
                </div>
              )}
              <div className="form-divider" />
              <div className="form-card-title location-title">
                <span className="form-card-icon peach-icon">
                  <Icon name="pin" />
                </span>
                <div>
                  <h2>{t('Where is the issue?')}</h2>
                  <p>{t('Help us find the right spot.')}</p>
                </div>
              </div>
              <div className="form-two-col">
                <label>
                  {t('City in Maharashtra')} <em>{t('Required')}</em>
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
                      autoFocus
                      name="customCity"
                      value={fields.customCity}
                      onChange={change}
                      placeholder={t('Enter city name')}
                    />
                  )}
                </label>
                <label>
                  {t('Area / locality')} <em>{t('Required')}</em>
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
                      autoFocus
                      name="customArea"
                      value={fields.customArea}
                      onChange={change}
                      placeholder={t('Enter area or locality')}
                    />
                  )}
                </label>
              </div>
              <label>
                {t('Sector')}{' '}
                {fields.city === 'Navi Mumbai' && fields.area === 'Kharghar' && <em>{t('Required')}</em>}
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
                    autoFocus
                    name="customSector"
                    value={fields.customSector}
                    onChange={change}
                    placeholder={t('Enter sector')}
                  />
                )}
                {fields.city === 'Navi Mumbai' && fields.area === 'Kharghar' && (
                  <small className="field-helper">
                    {t('Select the Kharghar sector number (1–46).')}
                  </small>
                )}
              </label>
              <PinPicker point={point} setPoint={setPoint} />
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
              <label>
                {t('Street address')} <small>{t('(Optional)')}</small>
                <input
                  name="address"
                  value={fields.address}
                  onChange={change}
                  placeholder={t('Street, landmark or crossroad')}
                />
              </label>
              <div className="upload-label" role="group" aria-label={t('Required photo')}>
                {t('Add one photo')} <strong className="required-star">*</strong>{' '}
                <small>{t('(Required · JPG, PNG, WEBP · Up to 10 MB)')}</small>
                <div className={`upload-area ${preview ? 'has-image' : ''}`}>
                  {preview ? (
                    <>
                      <img src={preview} alt={t('Issue attachment preview')} />
                      <span className="upload-cover">
                        <Icon name="image" size={16} /> {image?.name}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="upload-icon">
                        <Icon name="camera" size={20} />
                      </span>
                      <b>{t('Photo required')}</b>
                      <small>{t('Take a photo or choose a saved image to continue.')}</small>
                    </>
                  )}
                </div>
                <input
                  hidden
                  ref={cameraInput}
                  className="photo-input-hidden"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={chooseFile}
                />
                <div className="photo-actions">
                  <button type="button" className="outline-button" onClick={openCamera}>
                    <Icon name="camera" size={15} /> {t('Take a photo')}
                  </button>
                  <button type="button" className="outline-button" onClick={openPhotoPicker}>
                    <Icon name="image" size={15} /> {t('Choose from device')}
                  </button>
                </div>
              </div>
              <button
                type="button"
                className="outline-button ai-review-button"
                onClick={analyzeImage}
                aria-busy={checkingImage}
                disabled={!image || checkingImage}
              >
                <Icon name="image" size={15} />
                {checkingImage
                  ? t('Analyzing photo…')
                  : imageVerification || imageCategory
                    ? t('Analyze photo again')
                    : t('Analyze photo')}
              </button>
              {photoDraft && (
                <section className="photo-draft" aria-live="polite">
                  <strong>{t('Suggested description')}</strong>
                  {suggestion ? (
                    <>
                      <p>{suggestion}</p>
                      <small>{t('Check the details. You can edit the text before submitting.')}</small>
                      {combined.length > 3000 ? (
                        <p>{t('Shorten your description to make room for the draft.')}</p>
                      ) : (
                        <button type="button" className="outline-button" onClick={useDraft}>
                          {t(hasDescription ? 'Add to my description' : 'Use and edit description')}
                        </button>
                      )}
                      <button type="button" className="skip-draft" onClick={() => setPhotoDraft(null)}>
                        {t('Dismiss')}
                      </button>
                    </>
                  ) : (
                    <p>{t(photoDraft.language !== language
                      ? 'Analyze the photo again for a draft in this language.'
                      : 'No draft available. Write your description or try a clearer photo.')}</p>
                  )}
                </section>
              )}
              <PhotoAnalysisTile
                selected={fields.category}
                category={categorySuggestion}
                categoryLoading={checkingText}
                imageCategory={imageCategory}
                image={imageVerification}
                imageLoading={checkingImage}
                hasImage={Boolean(image)}
              />
              <Nearby
                fields={fields}
                point={point}
                hash={hash}
                category={fields.category === 'AI' ? categorySuggestion?.category : fields.category}
              />
              {error && (
                <div className="auth-error" role="alert">
                  {t(error)}
                </div>
              )}
            </fieldset>
            <div className="form-actions">
              <span>
                <span className="required-star">*</span> {t('Required fields')}
              </span>
              <button type="submit" className="primary-button" disabled={busy || checkingImage}>
                {busy ? t('Checking…') : t('Submit report')} <Icon name="arrow" size={17} />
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
