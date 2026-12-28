import { useEffect, useState } from 'react';
import { request } from '../api';

export function useCategorySuggestion(fields) {
  const [categorySuggestion, setCategorySuggestion] = useState(null);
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
  return { categorySuggestion, setCategorySuggestion, checkingText };
}
