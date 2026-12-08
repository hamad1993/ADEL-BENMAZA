import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { OfflineIndicator } from '../components/ui/PWAInstallPrompt';
import { useApp } from '../contexts/AppContext';
import { BottomNav } from '../navigation/BottomNav';
import { DesktopSidebar } from '../navigation/DesktopSidebar';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    toastMessage,
    backendAuthStatus,
    backendError,
    telegramAuth,
    retryBackendAuth,
    exitDevDemoMode,
    t,
  } = useApp();

  const showDemoBanner =
    !telegramAuth.isServerVerified && backendAuthStatus === 'dev_demo_fallback';
  const showAuthAlert =
    !telegramAuth.isServerVerified &&
    (backendAuthStatus === 'error' || backendAuthStatus === 'unauthenticated');

  return (
    <div className="min-h-[var(--tg-viewport-height)] bg-[var(--milev-bg-canvas)] text-[var(--milev-text-primary)] flex flex-col lg:flex-row">
      <DesktopSidebar />

      <div className="flex-1 min-w-0 flex flex-col">
        <OfflineIndicator />
        {showDemoBanner && (
          <div
            role="status"
            className="w-full bg-amber-500/12 border-b border-amber-500/25 px-4 py-1.5 flex flex-wrap items-center justify-center gap-3 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
          >
            <span>{t.common.demoOnlyBanner}</span>
            <button
              type="button"
              onClick={exitDevDemoMode}
              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/35 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {t.auth.backToSignIn}
            </button>
          </div>
        )}
        {showAuthAlert && (
          <div
            role="alert"
            className="w-full bg-rose-500/12 border-b border-rose-500/25 px-4 py-2 flex items-center justify-center gap-3 text-xs font-medium text-rose-700 dark:text-rose-300"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{backendError ?? t.common.authErrorStatus}</span>
            <button
              type="button"
              onClick={() => void retryBackendAuth()}
              className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold"
            >
              {t.common.retry}
            </button>
          </div>
        )}
        <main className="flex-1 w-full max-w-5xl mx-auto pb-24 lg:pb-10">{children}</main>
      </div>

      <BottomNav />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 inset-x-4 md:inset-x-auto md:end-6 z-50 md:max-w-sm bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-3 rounded-2xl shadow-xl border border-slate-700/40 dark:border-slate-300 flex items-center gap-2.5 text-sm font-medium"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
