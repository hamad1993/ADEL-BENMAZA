import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  Lock,
  Monitor,
  Moon,
  RefreshCw,
  Send,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { BRAND_ASSETS } from '../assets/brandAssets';
import { MilevLogo } from '../components/ui/MilevLogo';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';
import { LANGUAGE_OPTIONS } from '../localization';
import type { ThemePreference } from '../types';

function resolveTelegramMiniAppUrl(): string | null {
  const rawBot = (import.meta.env.VITE_TELEGRAM_BOT_USERNAME as string | undefined)?.trim();
  if (!rawBot) return null;
  const clean = rawBot.replace(/^@/, '');
  if (!/^[a-zA-Z0-9_]{3,64}$/.test(clean)) return null;
  return `https://t.me/${clean}`;
}

export const WelcomeAuthScreen: React.FC = () => {
  const {
    settings,
    setTheme,
    setLanguage,
    telegramAuth,
    backendAuthStatus,
    backendError,
    authenticateWithTelegram,
    retryBackendAuth,
    enterDevDemoMode,
  } = useApp();
  const { t, isRtl } = useTranslation();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [heroImgError, setHeroImgError] = useState(false);

  const isDev = import.meta.env.DEV;
  const telegramBotUrl = resolveTelegramMiniAppUrl();
  const hasTelegramInitData = telegramAuth.rawInitDataPresent;
  const isBusy = isSubmitting || backendAuthStatus === 'loading';
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  const themeOptions: {
    id: ThemePreference;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'auto', label: t.settings.themes.auto, icon: Monitor },
    { id: 'dark', label: t.settings.themes.dark, icon: Moon },
    { id: 'light', label: t.settings.themes.light, icon: Sun },
  ];

  const handleTelegramContinue = async () => {
    if (isBusy) return;
    setIsSubmitting(true);
    try {
      await authenticateWithTelegram();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetry = async () => {
    if (isBusy) return;
    setIsSubmitting(true);
    try {
      if (hasTelegramInitData) {
        await authenticateWithTelegram();
      } else {
        await retryBackendAuth();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyLink = async () => {
    if (typeof window === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <div className="min-h-[var(--tg-viewport-height)] bg-[#F4F7FC] dark:bg-[#060D1E] text-[#0B132B] dark:text-slate-50 flex flex-col pt-safe pb-safe transition-colors duration-200">
      {/* Top Utility Bar: Brand wordmark + Theme + Language Controls */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <MilevLogo size="sm" />
          <span className="text-base font-bold tracking-tight whitespace-nowrap shrink-0">
            {t.brand.name}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Theme Segmented Control */}
          <div
            role="group"
            aria-label={t.auth.themeLabel}
            className="inline-flex items-center p-1 rounded-xl bg-white dark:bg-[#0D1833] border border-slate-200/90 dark:border-slate-800"
          >
            {themeOptions.map((item) => {
              const Icon = item.icon;
              const active = settings.theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTheme(item.id)}
                  aria-pressed={active}
                  title={item.label}
                  className={`min-h-[44px] min-w-[44px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Language Segmented Control */}
          <div
            role="group"
            aria-label={t.auth.languageLabel}
            className="inline-flex items-center p-1 rounded-xl bg-white dark:bg-[#0D1833] border border-slate-200/90 dark:border-slate-800"
          >
            {LANGUAGE_OPTIONS.map((lang) => {
              const active = settings.language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  aria-pressed={active}
                  className={`min-h-[44px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center justify-center transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    active
                      ? 'bg-[#0B132B] dark:bg-amber-500 text-white dark:text-[#060D1E]'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lang.nativeLabel}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-10 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Column: Brand Identity & Ecosystem Overview */}
          <section className="lg:col-span-7 space-y-6">
            <div className="flex items-center gap-4">
              <div className="p-1 rounded-full bg-gradient-to-br from-amber-400/50 via-blue-500/30 to-transparent shrink-0">
                <MilevLogo size="lg" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  <span>{t.brand.tagline}</span>
                  <span aria-hidden="true">·</span>
                  <span>{t.auth.welcomeEyebrow}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-balance leading-tight">
                  {t.auth.welcomeHeadline}
                </h1>
              </div>
            </div>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              {t.auth.welcomeDescription}
            </p>

            {/* Clean Ecosystem Visual Anchor (with resilient fallback) */}
            <div className="hidden sm:block relative rounded-3xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-[#0A1633] h-40 lg:h-48">
              {!heroImgError ? (
                <img
                  src={BRAND_ASSETS.globeHero}
                  alt="MILEV Global Digital Ecosystem"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="w-full h-full object-cover opacity-85"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#0F214D] via-[#0A1533] to-[#060D1E] flex items-center justify-center">
                  <Globe className="w-12 h-12 text-amber-400/70" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#060D1E]/90 via-[#060D1E]/35 to-transparent flex items-end p-5">
                <div className="flex items-center gap-3 text-white">
                  <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0" />
                  <span className="text-sm font-medium">{t.auth.privacyTitle}</span>
                </div>
              </div>
            </div>

            {/* 3 Clean Ecosystem Pillars separated by hairline dividers */}
            <div className="rounded-3xl bg-white dark:bg-[#0D1833] border border-slate-200/90 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              <div className="p-4 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold">{t.auth.pillar1Title}</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {t.auth.pillar1Desc}
                  </p>
                </div>
              </div>

              <div className="p-4 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/12 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold">{t.auth.pillar2Title}</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {t.auth.pillar2Desc}
                  </p>
                </div>
              </div>

              <div className="p-4 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold">{t.auth.pillar3Title}</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {t.auth.pillar3Desc}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Right Column: Primary Authentication Surface */}
          <section className="lg:col-span-5 w-full">
            <div className="rounded-3xl p-6 sm:p-7 bg-white dark:bg-[#0D1833] border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-5">
              {/* Error / Session Alert Banner */}
              {(backendAuthStatus === 'error' || backendError) && (
                <div
                  role="alert"
                  className="rounded-2xl p-4 bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 space-y-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-1">
                      <div className="text-xs font-semibold">{t.auth.authErrorTitle}</div>
                      <p className="text-xs leading-relaxed">
                        {backendError ?? t.common.authErrorStatus}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRetry()}
                    disabled={isBusy}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                    <span>{t.common.retry}</span>
                  </button>
                </div>
              )}

              {/* Primary Action Area: Inside Telegram vs Standard Browser */}
              {hasTelegramInitData ? (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-bold tracking-tight">{t.home.welcomeTitle}</h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {t.auth.privacyDesc}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleTelegramContinue()}
                    disabled={isBusy}
                    className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] disabled:opacity-65 text-white font-semibold text-sm flex items-center justify-center gap-2.5 shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0D1833]"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>{t.auth.authenticating}</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4 shrink-0" />
                        <span>{t.auth.continueWithTelegram}</span>
                        <ArrowIcon className="w-4 h-4 shrink-0" />
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-bold tracking-tight">
                      {t.auth.browserNoticeTitle}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {t.auth.browserNoticeDesc}
                    </p>
                  </div>

                  <div className="rounded-2xl p-4 bg-slate-50 dark:bg-[#081024] border border-slate-200/80 dark:border-slate-800 space-y-3">
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {t.auth.openTelegramInstruction}
                    </p>

                    {telegramBotUrl ? (
                      <a
                        href={telegramBotUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <Send className="w-4 h-4 shrink-0" />
                        <span>{t.auth.launchTelegram}</span>
                        <ExternalLink className="w-4 h-4 shrink-0" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleCopyLink()}
                        className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-4 h-4 shrink-0" />
                            <span>{t.auth.linkCopied}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4 shrink-0" />
                            <span>{t.auth.copyAppLink}</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleRetry()}
                      disabled={isBusy}
                      className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800/70 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                      <span>{t.common.retry}</span>
                    </button>
                  </div>

                  {/* Development-Only Demo Preview Entry (Never rendered in production) */}
                  {isDev && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                      <button
                        type="button"
                        onClick={enterDevDemoMode}
                        className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                      >
                        <span>{t.auth.exploreDemo}</span>
                        <ArrowIcon className="w-3.5 h-3.5 shrink-0" />
                      </button>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center leading-relaxed">
                        {t.auth.demoActiveNotice}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Cryptographic Privacy Assurance Footer */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-semibold">{t.auth.privacyTitle}</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {t.auth.privacyDesc}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
