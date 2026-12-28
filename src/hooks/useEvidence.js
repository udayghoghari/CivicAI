import { useEffect, useState } from 'react';
import { fetchEvidence } from '../api';

export function useEvidence(path) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let url;
    fetchEvidence(path, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setResult({ path, url });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ path, failed: true });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  return result?.path === path && result ? result : {};
}
