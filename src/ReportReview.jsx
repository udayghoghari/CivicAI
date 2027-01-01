import { useLanguage } from './Language';
import { useEffect, useRef } from 'react';
import { compareCategories } from './reviewFindings';

export function CategoryOptions({ selected, prediction, photo, choose }) {
  const { t } = useLanguage();
  const { text, visual, choice: current, alternatives } = compareCategories(selected, prediction, photo);
  if (!alternatives.length) return null;
  return (
    <div className="category-options">
      <strong>
        {t(
          text && visual && text !== visual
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
      {visual && (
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
        {t('Nothing has been submitted. You can edit your report or ask a Municipal Officer to check it.')}
      </p>
      <CategoryOptions
        selected={selected}
        prediction={result.prediction}
        photo={result.imageCategory}
        choose={choose}
      />
      <strong className="reason-title">{t('Why review is needed')}</strong>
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
