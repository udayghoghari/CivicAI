import { useLanguage } from './Language';
import { useEffect, useRef } from 'react';
import { categories } from './complaintOptions';

function textHeading(category, review) {
  return (
    {
      private: 'Possible private or household issue',
      no_issue: 'No active issue described',
      unclear: 'More detail needed',
    }[review?.state] || category
  );
}

export function TextSummary({ result, preview = false }) {
  const { t } = useLanguage();
  const review = result.textReview;
  const category = result.predictedCategory || result.category;
  const reason = {
    routine: 'Routine maintenance',
    disruption: 'Service disruption',
    hazard: 'Immediate hazard reported',
    electrical: 'Electrical hazard reported',
    inactive: 'No public repair identified',
    rules: 'Keyword priority estimate',
  }[review?.impact];
  return (
    <div className="text-summary">
      <strong>{t(textHeading(category, review))}</strong>
      {review?.priority && (
        <span>
          {t('Suggested priority')} · {t(review.priority)} · {t(reason)}
        </span>
      )}
      {review?.state === 'multiple' && <span>{t('Multiple issues described')}</span>}
      {review?.state === 'offline' && <span>{t('Local text analysis unavailable')}</span>}
      {review?.disagreement && <span>{t('Text models suggest different categories')}</span>}
      {review?.trainedCategory ? (
        <span>
          {t('Trained classifier')} · {t(review.trainedCategory)} ·{' '}
          {Math.round(review.trainedScore * 100)}%
        </span>
      ) : review?.state ? (
        <span>{t('Text classifier unavailable')}</span>
      ) : (
        <span>
          {result.confidence
            ? t('Model match score') + ' ' + Math.round(result.confidence * 100) + '%'
            : t('No score available')}
        </span>
      )}
      {preview && result.reviewRequired && (
        <span>{t('You can edit your report or request manual review.')}</span>
      )}
    </div>
  );
}

export function CategoryOptions({ selected, prediction, photo, choose }) {
  const { t } = useLanguage();
  const text = prediction?.category;
  const visual =
    !photo?.fallback && (photo?.evidence === 'clear' || photo?.confidence >= 0.4)
      ? photo.category
      : null;
  const current = selected === 'AI' ? text : selected;
  const suggestions = [...new Set([text, visual])].filter(
    (c) => categories.includes(c) && c !== 'Other'
  );
  const alternatives = suggestions.filter((c) => c !== current);
  if (!alternatives.length) return null;
  return (
    <div className="category-options">
      <strong>
        {t(
          suggestions.length > 1
            ? 'The photo and description suggest different categories.'
            : current
              ? 'The selected category may be incorrect.'
              : 'Suggested category'
        )}
      </strong>
      {current && (
        <span>
          {t('Complaint category')} · {t(current)}
        </span>
      )}
      {text && (
        <span>
          {t('Description ·')} {t(text)}
        </span>
      )}
      {visual && categories.includes(visual) && (
        <span>
          {t('Photo ·')} {t(visual)}
        </span>
      )}
      {alternatives.map((c) => (
        <button type="button" className="outline-button" key={c} onClick={() => choose(c)}>
          {t('Use category')} · {t(c)}
        </button>
      ))}
    </div>
  );
}

export function ReviewChoice({ result, selected, choose, edit, confirm }) {
  const { t } = useLanguage();
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      className="review-choice"
      ref={dialog}
      onCancel={edit}
      aria-labelledby="choice-title"
      aria-describedby="choice-info"
    >
      <h2 id="choice-title">{t('Check your report')}</h2>
      <p id="choice-info">
        {t('Nothing has been submitted. You can edit your report or ask an admin to check it.')}
      </p>
      <CategoryOptions
        selected={selected}
        prediction={result.prediction}
        photo={result.imageCategory}
        choose={choose}
      />
      <ul>
        {result.reasons.map((reason) => (
          <li key={reason}>{t(reason)}</li>
        ))}
      </ul>
      <button type="button" className="outline-button" onClick={edit}>
        {t('Edit report')}
      </button>
      <button type="button" className="primary-button" onClick={confirm}>
        {t('Submit for manual review')}
      </button>
    </dialog>
  );
}

export function PhotoResult({ result, preview = false }) {
  const { t } = useLanguage();
  if (!result?.category)
    return (
      <p>
        {t('Photo model unavailable.')}
        {preview && ' ' + t('You can edit your report or request manual review.')}
      </p>
    );
  const unrelated = result.category === 'Unrelated photo';
  const qwen = result.model === 'qwen3-vl:8b-instruct' || result.model === 'qwen3-vl:8b';
  const unclear =
    result.category === 'Unclear photo' ||
    (qwen
      ? result.evidence !== 'clear'
      : !Number.isFinite(result.confidence) || result.confidence < 0.4);
  return (
    <>
      {qwen && <small>Qwen3-VL 8B · {t('Local analysis')}</small>}
      {result.fallback && (
        <p className="photo-model-warning">
          {t('Qwen is offline. MobileCLIP provided a preliminary result for admin review.')}
        </p>
      )}
      {unrelated || unclear ? (
        <div className="photo-finding">
          <b>{t(unrelated ? 'No civic issue detected' : 'Not enough detail to identify an issue')}</b>
          {result.subject === 'personal_or_indoor' ? (
            <span>{t('Personal item or indoor scene')}</span>
          ) : (
            result.scene &&
            !['screen_or_document', 'indistinct'].includes(result.subject) && (
              <span>
                {t('Possible scene')} · {qwen ? result.scene : t(result.scene)}
              </span>
            )
          )}
          {preview && (
            <p>
              {t(
                result.subject === 'screen_or_document'
                  ? 'Upload the original photo instead of a screenshot or document.'
                  : unrelated
                    ? 'Take a photo of the public issue and its surroundings.'
                    : 'Try a wider photo showing the problem and its surroundings. You can still submit for admin review.'
              )}
            </p>
          )}
        </div>
      ) : (
        <>
          <p>
            {t('Photo ·')} <b>{t(result.category)}</b> ·{' '}
            {qwen
              ? t('Clear visual evidence')
              : Math.round(result.confidence * 100) + '% ' + t('relative match')}
          </p>
          {qwen && <p>{result.scene}</p>}
        </>
      )}
    </>
  );
}

export function PhotoAnalysisTile({
  selected,
  category,
  categoryLoading,
  imageCategory,
  image,
  imageLoading,
  hasImage,
}) {
  const { t } = useLanguage();

  const score = Number.isFinite(image?.aiGeneratedScore)
    ? Math.round(Number(image.aiGeneratedScore) * 100)
    : null;
  let authenticity = 'Upload a photo to check if it may be AI-generated';
  let authenticityConfidence = 'The local model will screen the photo';
  if (!hasImage) return null;
  if (!imageLoading && !image)
    return (
      <p className="review-hint">
        {t('Photo ready. Analysis is optional. CivicAI checks your report when you submit it.')}
      </p>
    );
  if (imageLoading) {
    authenticity = 'Checking the photo…';
    authenticityConfidence = 'Running the local image model';
  } else if (image?.status === 'suspected_ai' && score !== null) {
    authenticity = 'Possible AI-generated image';
    authenticityConfidence = `${t('AI signal score')}: ${score}%`;
  } else if (image?.status === 'no_strong_ai_signal' && score !== null) {
    authenticity = 'No strong AI signal';
    authenticityConfidence = `${t('AI signal score')}: ${score}%`;
  } else if (image?.status === 'uncertain' && score !== null) {
    authenticity = 'Uncertain — please review manually';
    authenticityConfidence = `${t('AI signal score')}: ${score}%`;
  } else if (image?.status === 'not_checked' || (hasImage && !imageLoading && !image)) {
    authenticity = 'Photo could not be checked';
    authenticityConfidence = 'Please review it manually';
  }
  const hasMatch =
    categories.includes(imageCategory?.category) &&
    !imageCategory.fallback &&
    (imageCategory.evidence === 'clear' || imageCategory.confidence >= 0.4);
  const reliableText =
    category && !category.fallback && !category.ambiguous && category.confidence >= 0.45;
  const mismatch =
    hasMatch &&
    ((reliableText && category.category !== imageCategory.category) ||
      (selected && selected !== 'AI' && selected !== imageCategory.category));
  return (
    <div className="nearby" aria-live="polite">
      <strong>{t('AI photo review')}</strong>
      {imageLoading ? <p>{t('Checking…')}</p> : <PhotoResult result={imageCategory} preview />}
      <p>
        {t('Description ·')}{' '}
        {category
          ? t(textHeading(category.category, category.textReview)) +
            (category.fallback
              ? ' (' + t('keyword estimate') + ')'
              : category.ambiguous || category.confidence < 0.45
                ? ' (' + t('Review') + ')'
                : ' (' + Math.round(category.confidence * 100) + '% ' + t('Model match score') + ')')
          : categoryLoading
            ? t('Checking…')
            : t('Add more detail')}
      </p>
      {mismatch && (
        <p className="photo-model-warning">
          {t('The photo may not match the issue. You can replace it or submit for admin review.')}
        </p>
      )}
      {!imageLoading && !mismatch && reliableText && hasMatch && (
        <p>{t('Your photo and description suggest the same category.')}</p>
      )}
      <strong>{t(authenticity)}</strong>
      <p>
        {t(authenticityConfidence)}
        {t('. This cannot prove a photo’s origin.')}
      </p>
    </div>
  );
}

export function ImageScreening({ result }) {
  const { t } = useLanguage();

  const checked = result || { status: 'not_checked' };
  const labels = {
    suspected_ai: 'AI signal detected — review manually',
    uncertain: 'Uncertain result — review manually',
    no_strong_ai_signal: 'No strong AI signal detected',
    not_checked: 'Not checked — local detector unavailable',
  };
  const percent = Number.isFinite(checked.aiGeneratedScore)
    ? Math.round(Number(checked.aiGeneratedScore) * 100)
    : null;
  return (
    <div className={`image-screening screening-${checked.status || 'not_checked'}`}>
      <span className="ai-spark">✳</span>
      <div>
        <small>{t('AI IMAGE SCREENING')}</small>
        <b>{t(labels[checked.status] || labels.not_checked)}</b>
        <span>
          {percent === null ? t('No score available') : `${t('AI signal score')} ${percent}%`} ·{' '}
          {checked.model || t('Local CPU model')}
        </span>
        <p>
          {t(
            'Screening can be wrong and does not prove where a photo came from. Do not reject a report from this score alone.'
          )}
        </p>
      </div>
    </div>
  );
}
