import type { Language } from '../types';
import { ar } from './ar';
import { en, type TranslationSchema } from './en';
import { fr } from './fr';

export const dictionaries: Record<Language, TranslationSchema> = {
  en,
  fr,
  ar,
};

export function getDirection(language: Language): 'rtl' | 'ltr' {
  return language === 'ar' ? 'rtl' : 'ltr';
}

export function getLocaleCode(language: Language): string {
  if (language === 'fr') return 'fr-FR';
  if (language === 'ar') return 'ar-u-nu-latn';
  return 'en-US';
}

export function formatLocalizedNumber(
  value: number,
  language: Language,
  options?: Intl.NumberFormatOptions
): string {
  try {
    return new Intl.NumberFormat(getLocaleCode(language), options).format(value);
  } catch {
    return value.toFixed(options?.maximumFractionDigits ?? 2);
  }
}

export const LANGUAGE_OPTIONS: { code: Language; label: string; nativeLabel: string }[] = [
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية' },
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
];
