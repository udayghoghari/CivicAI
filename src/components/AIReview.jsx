import { useLanguage } from '../Language';
import { Icon } from '../ComplaintUI';
import { compareCategories, photoFinding, scorePercent } from '../reviewFindings';

const textStates = {
  private: 'Possible private or household issue',
  no_issue: 'No active issue described',
  unclear: 'More detail needed',
  multiple: 'Multiple issues described',
  offline: 'Local text analysis unavailable',
};

const priorityReasons = {
  routine: 'Routine maintenance', disruption: 'Service disruption',
  hazard: 'Immediate hazard reported', electrical: 'Electrical hazard reported',
  inactive: 'No public repair identified', rules: 'Keyword priority estimate',
};

function Score({ label, value, category }) {
  const { t, locale } = useLanguage();
  const percent = scorePercent(value);
  if (percent === null) return <small>{t('No score available')}</small>;
  return (
    <div className="analysis-score">
      <span>{t(label)}{category && ' · ' + t(category)}</span>
      <b>{percent.toLocaleString(locale)}%</b>
      <div aria-hidden="true"><i style={{ width: percent + '%' }} /></div>
    </div>
  );
}

function DescriptionFinding({ prediction }) {
  const { t } = useLanguage();
  const review = prediction.textReview;
  const category = prediction.predictedCategory || prediction.category;
  const trained = review?.trainedCategory;
  const fallback = prediction.fallback || (review?.state && !trained);
  const state = textStates[review?.state];
  return (
    <div className="analysis-row">
      <h4><Icon name="list" size={16} />{t('Description')}</h4>
      <strong>{t(category)}</strong>
      {state && <p>{t(state)}</p>}
      {review?.disagreement && <p className="analysis-warning">{t('Text models suggest different categories')}</p>}
      {fallback ? (
        <small>{t(prediction.fallback || review?.state === 'offline' ? 'Keyword estimate' : 'Text classifier unavailable')}</small>
      ) : (
        <Score label={trained ? 'Trained classifier' : 'Model match score'}
          category={trained} value={trained ? review.trainedScore : prediction.confidence} />
      )}
      {review?.priority && (
        <p>{t('Suggested priority')} · <b>{t(review.priority)}</b>
          {priorityReasons[review.impact] && ' · ' + t(priorityReasons[review.impact])}
        </p>
      )}
    </div>
  );
}

function PhotoFinding({ photo, preview }) {
  const { t } = useLanguage();
  const kind = photoFinding(photo);
  const headline = {
    unavailable: 'Photo model unavailable.',
    unrelated: 'No civic issue detected',
    unclear: 'Not enough detail to identify an issue',
    clear: photo?.category,
  }[kind];
  const screenshot = photo?.subject === 'screen_or_document';
  const scene = photo?.subject === 'personal_or_indoor' ? t('Personal item or indoor scene')
    : !screenshot && photo?.subject !== 'indistinct' && photo?.scene;
  return (
    <div className="analysis-row">
      <h4><Icon name="image" size={16} />{t('Photo relevance')}</h4>
      <strong>{t(headline)}</strong>
      {photo?.evidence && <small>Qwen3-VL · {t(kind === 'clear' ? 'Clear visual evidence' : 'Local analysis')}</small>}
      {scene && <p dir="auto">{photo.evidence ? scene : t(scene)}</p>}
      {photo?.secondaryCategory && (
        <p className="analysis-warning">
          {t('Possible category for review')} · <b>{t(photo.secondaryCategory)}</b>
          <br />{t('The photo needs a closer look. Check the category before submitting.')}
        </p>
      )}
      {photo?.fallback && <p className="analysis-warning">{t('Preliminary MobileCLIP result. Qwen is unavailable.')}</p>}
      {kind === 'clear' && !photo.evidence && (
        <>
          <Score label="Relative match" value={photo.confidence} />
          <small>{t('Relative match across CivicAI categories, not a calibrated probability.')}</small>
        </>
      )}
      {preview && (kind === 'unrelated' || kind === 'unclear') && (
        <p className="analysis-warning">
          {t(screenshot
            ? 'Upload the original photo instead of a screenshot or document.'
            : 'Take a photo of the public issue and its surroundings.')}
        </p>
      )}
    </div>
  );
}

const originLabels = {
  suspected_ai: 'Possible AI-generated image',
  uncertain: 'Uncertain — please review manually',
  no_strong_ai_signal: 'No strong AI signal',
};

function OriginFinding({ screening }) {
  const { t } = useLanguage();
  const available = Object.hasOwn(originLabels, screening?.status) &&
    scorePercent(screening.aiGeneratedScore) !== null;
  return (
    <div className="analysis-row origin-finding">
      <h4><Icon name="search" size={16} />{t('Photo origin')}</h4>
      <strong>{t(available ? originLabels[screening.status] : 'Photo could not be checked')}</strong>
      {available && <Score label="AI signal score" value={screening.aiGeneratedScore} />}
      <small>{t(available
        ? 'Screening can be wrong and does not prove where a photo came from. Do not reject a report from this score alone.'
        : 'Please review it manually')}</small>
      {available && screening.model && <small>{screening.model}</small>}
    </div>
  );
}

function verdict({ selected, prediction, photo, screening, showPhoto, showOrigin, held }) {
  const { conflict, match } = compareCategories(selected, prediction, photo);
  if (held) return ['review', 'Manual review'];
  if (showPhoto && photoFinding(photo) === 'unrelated') return ['review', 'Check the photo'];
  if (conflict) return ['review', 'Category mismatch'];
  if (showPhoto && (photoFinding(photo) !== 'clear' || photo?.fallback)) return ['review', 'Check the photo'];
  if (showOrigin && (screening?.status !== 'no_strong_ai_signal' ||
    scorePercent(screening.aiGeneratedScore) === null)) return ['review', 'Check photo origin'];
  if (prediction?.textReview?.disagreement || prediction?.reviewRequired || prediction?.ambiguous)
    return ['review', 'Review'];
  if (match) return ['match', 'Categories agree'];
  if (textStates[prediction?.textReview?.state]) return ['review', 'Review'];
  return ['neutral', 'Suggestion'];
}

export function AIReview({ selected, prediction, photo, screening, showPhoto = false,
  showOrigin = showPhoto, loadingPhoto, loadingText, saved = false, held = false }) {
  const { t } = useLanguage();
  const pending = loadingPhoto || loadingText;
  if (!pending && !prediction && !showPhoto) return null;
  const [tone, label] = pending ? ['neutral', 'Checking…'] :
    verdict({ selected, prediction, photo, screening, showPhoto, showOrigin, held });
  return (
    <section className="analysis" tabIndex={-1} data-tone={tone} aria-label={t('AI analysis')}>
      <header>
        <h3>{t('AI analysis')}</h3>
        <span role="status"><Icon name={pending ? 'clock' : tone === 'match' ? 'check' : 'search'} size={15} />
          {t(label)}
        </span>
      </header>
      {loadingPhoto ? <p className="analysis-wait">{t('Running the local image model')}</p>
        : showPhoto && <PhotoFinding photo={photo} preview={!saved} />}
      {loadingText ? <p className="analysis-wait">{t('Checking the description…')}</p>
        : prediction && <DescriptionFinding prediction={prediction} />}
      {!loadingPhoto && showOrigin && <OriginFinding screening={screening} />}
    </section>
  );
}
