import { useCallback } from 'react';
import { useApp } from '../contexts/AppContext';
import { formatLocalizedNumber, getLocaleCode } from '../localization';

export function useTranslation() {
  const { t, settings, direction, setLanguage } = useApp();

  const formatNum = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) =>
      formatLocalizedNumber(value, settings.language, options),
    [settings.language]
  );

  const formatTime = useCallback(
    (key: string) => {
      const table = t.time as Record<string, string>;
      if (table[key]) {
        return table[key];
      }
      if (/^\d{4}-\d{2}-\d{2}T/.test(key)) {
        const parsed = new Date(key);
        if (!Number.isNaN(parsed.getTime())) {
          try {
            return new Intl.DateTimeFormat(getLocaleCode(settings.language), {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            }).format(parsed);
          } catch {
            return key;
          }
        }
      }
      return key;
    },
    [t.time, settings.language]
  );

  return {
    t,
    language: settings.language,
    direction,
    isRtl: direction === 'rtl',
    setLanguage,
    formatNum,
    formatTime,
  };
}
