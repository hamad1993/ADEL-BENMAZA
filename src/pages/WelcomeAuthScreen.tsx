import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Monitor,
  Moon,
  RefreshCw,
  Send,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { BRAND_ASSETS } from '../assets/brandAssets';
import { MilevLogo } from '../components/ui/MilevLogo';
import { PWAInstallButton } from '../components/ui/PWAInstallPrompt';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';
import { LANGUAGE_OPTIONS } from '../localization';
import type { ThemePreference } from '../types';

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.86c2.26-2.08 3.58-5.15 3.58-8.85Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.86-3c-1.07.72-2.45 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.26v3.09A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.25 14.27A7.2 7.2 0 0 1 4.88 12c0-.79.14-1.55.37-2.27V6.64H1.26A12 12 0 0 0 0 12c0 1.94.46 3.77 1.26 5.36l3.99-3.09Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.64l3.99 3.09c.95-2.85 3.61-4.97 6.75-4.97Z"
    />
  </svg>
);

export const WelcomeAuthScreen: React.FC = () => {
  const {
    settings,
    setTheme,
    setLanguage,
    firebaseUser,
    telegramChannelUrl,
    backendAuthStatus,
    backendError,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resendVerificationEmail,
    refreshEmailVerification,
    sendPasswordReset,
    logoutSession,
    enterDevDemoMode,
  } = useApp();
  const { t, isRtl } = useTranslation();

  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [forgotMode, setForgotMode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [verificationResent, setVerificationResent] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [heroImgError, setHeroImgError] = useState(false);

  const isDev = import.meta.env.DEV;
  const isBusy = isSubmitting || backendAuthStatus === 'loading';
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;
  const activeError = localError || backendError;

  const themeOptions: {
    id: ThemePreference;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'auto', label: t.settings.themes.auto, icon: Monitor },
    { id: 'dark', label: t.settings.themes.dark, icon: Moon },
    { id: 'light', label: t.settings.themes.light, icon: Sun },
  ];

  const handleGoogleContinue = async () => {
    if (isBusy) return;
    setLocalError(null);
    setIsSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t.auth.authErrorTitle);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setLocalError(null);
    setIsSubmitting(true);
    try {
      if (authTab === 'signin') {
        await signInWithEmail(email, password);
      } else {
        await registerWithEmail(email, password, displayName);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t.auth.authErrorTitle);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setLocalError(null);
    setResetSent(false);
    setIsSubmitting(true);
    try {
      await sendPasswordReset(email);
      setResetSent(true);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t.auth.authErrorTitle);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (isBusy) return;
    setLocalError(null);
    setVerificationResent(false);
    setIsSubmitting(true);
    try {
      await resendVerificationEmail();
      setVerificationResent(true);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t.auth.authErrorTitle);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (isBusy) return;
    setLocalError(null);
    setIsSubmitting(true);
    try {
      await refreshEmailVerification();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t.auth.authErrorTitle);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    if (isBusy) return;
    setLocalError(null);
    setVerificationResent(false);
    setIsSubmitting(true);
    try {
      await logoutSession();
    } finally {
      setIsSubmitting(false);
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

            {/* Ecosystem Visual Banner */}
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

            {/* 3 Ecosystem Pillars */}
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

          {/* Right Column: Primary Firebase Auth Card */}
          <section className="lg:col-span-5 w-full space-y-4">
            <div className="rounded-3xl p-6 sm:p-7 bg-white dark:bg-[#0D1833] border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-5">
              {/* Inline Error Banner */}
              {activeError && (
                <div
                  role="alert"
                  className="rounded-2xl p-3.5 bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-start gap-2.5"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-semibold">{t.auth.authErrorTitle}</div>
                    <p className="text-xs leading-relaxed">{activeError}</p>
                  </div>
                </div>
              )}

              {/* State A: Email Verification Pending Gate */}
              {backendAuthStatus === 'email_unverified' && firebaseUser ? (
                <div className="space-y-4">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-bold tracking-tight">{t.auth.verifyEmailTitle}</h2>
                    {firebaseUser.email && (
                      <div dir="ltr" className="text-xs font-mono-num font-semibold text-blue-600 dark:text-blue-400">
                        {firebaseUser.email}
                      </div>
                    )}
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {t.auth.verifyEmailDesc}
                    </p>
                  </div>

                  {verificationResent && (
                    <div className="rounded-2xl p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center gap-2 text-xs font-medium">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{t.auth.verificationResent}</span>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => void handleRefreshVerification()}
                      disabled={isBusy}
                      className="w-full min-h-[48px] px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      {isBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <RefreshCw className="w-4 h-4 shrink-0" />
                      )}
                      <span>{t.auth.iveVerifiedRefresh}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleResendVerification()}
                      disabled={isBusy}
                      className="w-full min-h-[44px] px-4 rounded-2xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800/60 disabled:opacity-60 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <Mail className="w-4 h-4 shrink-0" />
                      <span>{t.auth.resendVerification}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      disabled={isBusy}
                      className="w-full min-h-[44px] px-4 rounded-2xl text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span>{t.common.signOut}</span>
                    </button>
                  </div>
                </div>
              ) : forgotMode ? (
                /* State B: Password Reset Flow */
                <form onSubmit={handleForgotSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-bold tracking-tight">{t.auth.forgotPassword}</h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {t.auth.resetLinkSentDesc}
                    </p>
                  </div>

                  {resetSent && (
                    <div className="rounded-2xl p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 space-y-1">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{t.auth.resetLinkSentTitle}</span>
                      </div>
                      <p className="text-[11px] leading-relaxed">{t.auth.resetLinkSentDesc}</p>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="milev-reset-email"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      {t.auth.emailLabel}
                    </label>
                    <input
                      id="milev-reset-email"
                      type="email"
                      required
                      dir="ltr"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t.auth.emailPlaceholder}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isBusy}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    {isBusy && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                    <span>{t.auth.sendResetLink}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(false);
                      setLocalError(null);
                      setResetSent(false);
                    }}
                    className="w-full min-h-[44px] rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    {t.auth.backToSignInForm}
                  </button>
                </form>
              ) : (
                /* State C: Google OAuth + Email/Password Sign In / Sign Up */
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold tracking-tight">{t.auth.browserNoticeTitle}</h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {t.auth.browserNoticeDesc}
                    </p>
                  </div>

                  {/* Primary Google Sign-In */}
                  <button
                    type="button"
                    onClick={() => void handleGoogleContinue()}
                    disabled={isBusy}
                    className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-95 disabled:opacity-60 font-semibold text-sm flex items-center justify-center gap-2.5 shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    {isBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <GoogleMark />
                    )}
                    <span>{t.auth.continueWithGoogle}</span>
                  </button>

                  {/* Divider */}
                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                    <span className="px-3 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {t.auth.orDivider}
                    </span>
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  </div>

                  {/* Sign In / Create Account Tabs */}
                  <div className="p-1 rounded-2xl bg-slate-100 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('signin');
                        setLocalError(null);
                      }}
                      className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors ${
                        authTab === 'signin'
                          ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {t.auth.tabSignIn}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('signup');
                        setLocalError(null);
                      }}
                      className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors ${
                        authTab === 'signup'
                          ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {t.auth.tabCreateAccount}
                    </button>
                  </div>

                  {/* Email/Password Form */}
                  <form onSubmit={handleEmailAuthSubmit} className="space-y-3">
                    {authTab === 'signup' && (
                      <div>
                        <label
                          htmlFor="milev-auth-name"
                          className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                        >
                          {t.auth.fullNameLabel}
                        </label>
                        <input
                          id="milev-auth-name"
                          type="text"
                          autoComplete="name"
                          maxLength={80}
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder={t.auth.fullNamePlaceholder}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="milev-auth-email"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                      >
                        {t.auth.emailLabel}
                      </label>
                      <input
                        id="milev-auth-email"
                        type="email"
                        required
                        dir="ltr"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={t.auth.emailPlaceholder}
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="milev-auth-password"
                          className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                        >
                          {t.auth.passwordLabel}
                        </label>
                        {authTab === 'signin' && (
                          <button
                            type="button"
                            onClick={() => {
                              setForgotMode(true);
                              setLocalError(null);
                            }}
                            className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {t.auth.forgotPassword}
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="milev-auth-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          dir="ltr"
                          autoComplete={authTab === 'signin' ? 'current-password' : 'new-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={t.auth.passwordPlaceholder}
                          className="w-full min-h-[44px] ps-3.5 pe-11 rounded-xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute inset-y-0 end-0 px-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isBusy}
                      className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] disabled:opacity-65 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      {isBusy ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          <span>{t.auth.authenticating}</span>
                        </>
                      ) : (
                        <>
                          <span>
                            {authTab === 'signin' ? t.auth.signInSubmit : t.auth.createAccountSubmit}
                          </span>
                          <ArrowIcon className="w-4 h-4 shrink-0" />
                        </>
                      )}
                    </button>
                  </form>

                  {/* Optional Official Telegram Channel Link */}
                  {telegramChannelUrl && (
                    <a
                      href={telegramChannelUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 hover:border-blue-500/40 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2 truncate">
                        <Send className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        <span className="truncate">{t.auth.openOfficialChannel}</span>
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </a>
                  )}

                  {/* Development-Only Demo Preview Entry */}
                  {isDev && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                      <button
                        type="button"
                        onClick={enterDevDemoMode}
                        className="w-full min-h-[44px] px-4 py-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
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

              {/* Privacy Assurance Footer */}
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

            {/* PWA Install Banner */}
            <PWAInstallButton variant="banner" />
          </section>
        </div>
      </main>
    </div>
  );
};
