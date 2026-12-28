import { useLanguage } from '../Language';
import { Icon } from '../ComplaintUI';

export function ReportSteps({ step, edit, busy }) {
  const { t } = useLanguage();
  return (
    <ol className="report-steps" aria-label={t('Report progress')}>
      {['Issue details', 'Location', 'Review'].map((label, index) => {
        const number = index + 1;
        const done = number < step;
        return (
          <li key={label} aria-current={step === number ? 'step' : undefined} className={done ? 'done' : ''}>
            <button disabled={busy || !done} type="button" onClick={() => edit(number)}>
              <i>{done ? <Icon name="check" size={16} /> : number}</i>
              {t(label)}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
