import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import messages from './translations.json';
import places from './places.json';
import { previousMessages } from './roles';

const Language = createContext(null);
const names = { en: 'English', hi: 'हिन्दी', mr: 'मराठी' };
export const useLanguage = () => useContext(Language);

export function LanguageProvider({ children }) {
  const [language, change] = useState(() => {
    const saved = localStorage.getItem('civicai_language');
    return Object.hasOwn(names, saved) ? saved : 'en';
  });
  useEffect(() => {
    document.documentElement.lang = language;
    localStorage.setItem('civicai_language', language);
  }, [language]);
  const value = useMemo(() => {
    function t(key) {
      if (key === 'Admin Review') key = 'Municipal Officer review';
      if (language === 'en' || !key) return key;
      if (/^Sector \d+$/.test(key)) return t('Sector') + key.slice(6);
      const id = key.toLowerCase();
      return Object.hasOwn(messages, id) ? messages[id][language === 'mr' ? 1 : 0] : key;
    }
    const place = (name) => {
      if (!name || language === 'en') return name;
      if (/^Sector \d+$/.test(name)) return t(name);
      return Object.hasOwn(places, name) ? places[name] : name;
    };
    const locale = language + '-IN';
    const date = (day) =>
      day
        ? new Date(day).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
        : '—';
    function activity(message) {
      if (!message) return message;
      if (t(message) !== message) return t(message);
      const review = [
        'Report submitted and sent to admin for manual review: ',
        'Report submitted and sent to the Municipal Officer for manual review: ',
      ].find(prefix => message.startsWith(prefix));
      if (review)
        return (
          t('Submitted for Municipal Officer review') +
          ' · ' +
          message.slice(review.length, -1).split('; ').map(t).join(' · ')
        );
      // Translate known entries and preserve any appended note.
      const parts = [];
      let rest = message;
      while (rest) {
        const end = rest.indexOf('. ');
        const sentence = end < 0 ? rest : rest.slice(0, end + 1);
        let translated = t(previousMessages.get(sentence) || sentence);
        const action = [
          'Status set to',
          'Priority changed to',
          'Category changed to',
          'Assigned to',
        ].find((prefix) => sentence.startsWith(prefix + ' '));
        if (action && sentence.endsWith('.') && language !== 'en')
          translated = t(action) + ' · ' + t(sentence.slice(action.length + 1, -1));
        if (translated === sentence && !action && !Object.hasOwn(messages, sentence.toLowerCase())) {
          parts.push(rest);
          break;
        }
        parts.push(translated);
        rest = end < 0 ? '' : rest.slice(end + 2);
      }
      return parts.join(' ');
    }
    return { t, language, change, locale, date, activity, place };
  }, [language]);
  return <Language.Provider value={value}>{children}</Language.Provider>;
}

export function LanguagePicker() {
  const { language, change } = useLanguage();
  return (
    <label className="language-picker">
      <svg
        viewBox="0 0 24 24"
        width="17"
        height="17"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <ellipse cx="12" cy="12" rx="4.5" ry="10" />
        <path d="M2 12h20" />
      </svg>
      <select value={language} aria-label="Language / भाषा" onChange={(e) => change(e.target.value)}>
        {Object.entries(names).map(([id, name]) => (
          <option lang={id} key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
