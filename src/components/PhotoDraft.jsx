import { useLanguage } from '../Language';

export function PhotoDraft({ photoDraft, setPhotoDraft, description, apply }) {
  const { t, language } = useLanguage();
  const suggestion = photoDraft?.language === language ? photoDraft.text : '';
  const hasDescription = Boolean(description.trim());
  const combined = hasDescription ? description + '\n\n' + suggestion : suggestion;
  return (
    <section className="photo-draft" aria-live="polite">
      <strong>{t('Suggested description')}</strong>
      {suggestion ? (
        <>
          <p>{suggestion}</p>
          <small>{t('Check the details. You can edit the text before submitting.')}</small>
          {combined.length > 3000 ? (
            <p>{t('Shorten your description to make room for the draft.')}</p>
          ) : (
            <button type="button" className="outline-button" onClick={() => apply(combined)}>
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
  );
}
