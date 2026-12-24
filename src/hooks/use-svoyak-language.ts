'use client';

import { useEffect, useState } from 'react';
import type { Language } from '@application/dtos/svoyak.dto';

const STORAGE_KEY = 'svoyak:language';

/**
 * This device's language: `initial` comes from the browser's request, and a
 * choice made here earlier replaces it after mount.
 */
export function useSvoyakLanguage(initial: Language): {
  language: Language;
  setLanguage: (language: Language) => void;
} {
  const [language, setLanguage] = useState(initial);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'en' || stored === 'ru') setLanguage(stored);
    } catch {
      // No storage: the browser's language stays
    }
  }, []);

  return {
    language,
    setLanguage: (next) => {
      setLanguage(next);
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Lasts until the page closes
      }
    },
  };
}

/** The server names the page in the browser's language; this follows a switch. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
