import React from 'react';
import { ArrowLeft, ArrowRight, Bell, Globe, Settings } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useTranslation } from '../../hooks/useTranslation';
import type { Language } from '../../types';
import { MilevLogo } from './MilevLogo';

interface ScreenHeaderProps {
  title?: string;
  showBack?: boolean;
  rightAction?: 'notifications' | 'settings' | 'language' | 'none';
}

export const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  title,
  showBack = false,
  rightAction = 'notifications',
}) => {
  const { route, navigate, goBack, unreadNotificationsCount } = useApp();
  const { t, language, isRtl, setLanguage } = useTranslation();

  const cycleLanguage = () => {
    const order: Language[] = ['en', 'fr', 'ar'];
    const idx = order.indexOf(language);
    setLanguage(order[(idx + 1) % order.length]);
  };

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  return (
    <header className="sticky top-0 z-30 h-14 px-4 lg:px-6 flex items-center justify-between gap-3 bg-white/90 dark:bg-[#060D1E]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 pt-safe">
      <div className="flex items-center gap-2.5 min-w-0">
        {showBack ? (
          <button
            type="button"
            onClick={goBack}
            className="min-w-[44px] min-h-[44px] -ms-2 flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label={t.nav.back}
          >
            <BackIcon className="w-5 h-5" />
          </button>
        ) : (
          <div className="lg:hidden">
            <MilevLogo size="sm" />
          </div>
        )}

        {route === 'home' ? (
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              {t.brand.name}
            </span>
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate">
              · {t.brand.tagline}
            </span>
          </div>
        ) : (
          <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
            {title}
          </h1>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {rightAction === 'language' && (
          <button
            type="button"
            onClick={cycleLanguage}
            className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
            aria-label={t.settings.language}
          >
            <Globe className="w-4 h-4 text-blue-500" />
            <span>{language === 'ar' ? 'العربية' : language.toUpperCase()}</span>
          </button>
        )}

        {rightAction === 'notifications' && (
          <>
            {route === 'home' && (
              <button
                type="button"
                onClick={cycleLanguage}
                className="min-h-[44px] px-2.5 inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                aria-label={t.settings.language}
              >
                <Globe className="w-3.5 h-3.5 text-blue-500" />
                <span>{language === 'ar' ? 'AR' : language.toUpperCase()}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('notifications')}
              className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              aria-label={t.nav.notifications}
            >
              <Bell className="w-5 h-5" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-2 end-2 min-w-[16px] h-4 px-1 rounded-full bg-orange-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>
          </>
        )}

        {rightAction === 'settings' && (
          <button
            type="button"
            onClick={() => navigate('settings')}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label={t.nav.settings}
          >
            <Settings className="w-5 h-5" />
          </button>
        )}
      </div>
    </header>
  );
};
