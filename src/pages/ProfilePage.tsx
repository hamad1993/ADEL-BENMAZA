import React, { useState } from 'react';
import {
  BadgeCheck,
  BatteryCharging,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  HelpCircle,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  Settings,
  ShieldCheck,
  User,
} from 'lucide-react';
import { BottomSheet } from '../components/ui/BottomSheet';
import { MilevLogo } from '../components/ui/MilevLogo';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';

export const ProfilePage: React.FC = () => {
  const {
    authSession,
    firebaseUser,
    backendAuthStatus,
    backendError,
    retryBackendAuth,
    exitDevDemoMode,
    logoutSession,
    resendVerificationEmail,
    refreshEmailVerification,
    showToast,
    xp,
    transactions,
    settings,
    toggleSetting,
    navigate,
  } = useApp();
  const { t, isRtl, formatNum } = useTranslation();

  const [sheet, setSheet] = useState<'account' | 'security' | 'help' | null>(null);
  const [isSendingVerifyEmail, setIsSendingVerifyEmail] = useState(false);
  const [isRefreshingVerify, setIsRefreshingVerify] = useState(false);
  const [verifySent, setVerifySent] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const ChevronIcon = isRtl ? ChevronLeft : ChevronRight;

  const resolveSourceLabel = () => {
    switch (authSession.displayUser.sourceLabelKey) {
      case 'firebaseGoogleSource':
        return t.common.firebaseGoogle;
      case 'firebaseEmailSource':
        return t.common.firebaseEmail;
      default:
        return t.common.unverifiedClient;
    }
  };

  const handleSendOptionalVerification = async () => {
    if (isSendingVerifyEmail) return;
    setVerifyError(null);
    setVerifySent(false);
    setIsSendingVerifyEmail(true);
    try {
      await resendVerificationEmail();
      setVerifySent(true);
      showToast(t.auth.verificationResent);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : t.auth.authErrorTitle);
    } finally {
      setIsSendingVerifyEmail(false);
    }
  };

  const handleRefreshOptionalVerification = async () => {
    if (isRefreshingVerify) return;
    setVerifyError(null);
    setIsRefreshingVerify(true);
    try {
      const verified = await refreshEmailVerification();
      showToast(
        verified ? t.common.emailVerifiedBadge : t.profile.accountSheet.verificationPendingToast
      );
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : t.auth.authErrorTitle);
    } finally {
      setIsRefreshingVerify(false);
    }
  };

  return (
    <div>
      <ScreenHeader title={t.profile.title} rightAction="settings" />

      <div className="p-4 lg:p-6 space-y-5">
        {/* Identity Card */}
        <section className="rounded-3xl p-6 bg-gradient-to-br from-[#0F214D] via-[#0D1833] to-[#081024] text-white border border-blue-500/25 flex flex-col items-center text-center">
          <MilevLogo size="lg" />

          <div className="mt-3.5 flex items-center gap-1.5">
            <h2 className="text-lg font-bold tracking-tight">
              {authSession.displayUser.displayName}
            </h2>
            {authSession.isServerVerified ? (
              <BadgeCheck className="w-5 h-5 text-blue-400 shrink-0" />
            ) : (
              <span className="px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/35 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                DEMO ONLY
              </span>
            )}
          </div>

          <div dir="ltr" className="text-xs text-slate-300 mt-0.5 font-mono-num">
            {authSession.displayUser.handle}
          </div>

          <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
            <Crown className="w-4 h-4" />
            <span>{t.profile.premiumBadge}</span>
          </div>

          {/* 3 Clean Metric Columns */}
          <div className="w-full max-w-md mt-5 pt-4 border-t border-slate-700/60 grid grid-cols-3 gap-3">
            <div>
              <div className="text-base font-bold tabular-nums">{formatNum(xp)}</div>
              <div className="text-[11px] text-slate-300">{t.profile.stats.level}</div>
            </div>
            <div>
              <div className="text-base font-bold tabular-nums">
                {formatNum(transactions.length)}
              </div>
              <div className="text-[11px] text-slate-300">{t.profile.stats.contributions}</div>
            </div>
            <div>
              <div className="text-base font-bold tabular-nums">{formatNum(14)}</div>
              <div className="text-[11px] text-slate-300">{t.profile.stats.followers}</div>
            </div>
          </div>
        </section>

        {/* Menu Rows */}
        <section className="rounded-3xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          <button
            type="button"
            onClick={() => setSheet('account')}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-start"
          >
            <span className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <User className="w-4 h-4" />
              </span>
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                {t.profile.menu.account}
              </span>
            </span>
            <ChevronIcon className="w-4 h-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => setSheet('security')}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-start"
          >
            <span className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </span>
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                {t.profile.menu.security}
              </span>
            </span>
            <ChevronIcon className="w-4 h-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => navigate('notifications')}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-start"
          >
            <span className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-orange-500/12 text-orange-600 dark:text-orange-400 flex items-center justify-center">
                <Bell className="w-4 h-4" />
              </span>
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                {t.profile.menu.notifications}
              </span>
            </span>
            <ChevronIcon className="w-4 h-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => toggleSetting('batterySaver')}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-start"
          >
            <span className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-purple-500/12 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                <BatteryCharging className="w-4 h-4" />
              </span>
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                {t.profile.menu.battery}
              </span>
            </span>
            <span
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                settings.batterySaver ? 'bg-blue-600 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSheet('help')}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-start"
          >
            <span className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <HelpCircle className="w-4 h-4" />
              </span>
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                {t.profile.menu.help}
              </span>
            </span>
            <ChevronIcon className="w-4 h-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => navigate('settings')}
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-start"
          >
            <span className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Settings className="w-4 h-4" />
              </span>
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                {t.profile.menu.settings}
              </span>
            </span>
            <ChevronIcon className="w-4 h-4 text-slate-400" />
          </button>
        </section>
      </div>

      {/* Account Sheet */}
      <BottomSheet
        open={sheet === 'account'}
        onClose={() => setSheet(null)}
        title={t.profile.accountSheet.title}
      >
        <div className="space-y-4">
          {!authSession.isServerVerified && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
              {backendError ?? t.profile.accountSheet.authWarning}
            </div>
          )}
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {authSession.displayUser.email && (
              <div className="py-2.5 flex justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">
                  {t.profile.accountSheet.email}
                </span>
                <span dir="ltr" className="font-mono-num text-xs truncate">
                  {authSession.displayUser.email}
                </span>
              </div>
            )}
            <div className="py-2.5 flex justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">
                {t.profile.accountSheet.handle}
              </span>
              <span dir="ltr" className="font-mono-num">
                {authSession.displayUser.handle}
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">
                {t.profile.accountSheet.source}
              </span>
              <span className="text-end text-xs font-medium">{resolveSourceLabel()}</span>
            </div>
            {authSession.displayUser.email && (
              <div className="py-2.5 flex justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">
                  {t.profile.accountSheet.emailStatus}
                </span>
                <span
                  className={`text-end text-xs font-semibold ${
                    authSession.displayUser.emailVerified
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {authSession.displayUser.emailVerified
                    ? t.common.emailVerifiedBadge
                    : t.common.emailUnverifiedBadge}
                </span>
              </div>
            )}
            <div className="py-2.5 flex justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">
                {t.profile.accountSheet.status}
              </span>
              <span
                className={`text-end text-xs font-semibold ${
                  authSession.isServerVerified
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : backendAuthStatus === 'error'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {authSession.isServerVerified
                  ? t.common.serverVerified
                  : backendAuthStatus === 'dev_demo_fallback'
                    ? t.common.demoOnlyStatus
                    : backendAuthStatus === 'error'
                      ? t.common.authErrorStatus
                      : t.common.pendingServerVerification}
              </span>
            </div>
          </div>

          {backendAuthStatus === 'authenticated' &&
            firebaseUser &&
            authSession.displayUser.email &&
            !authSession.displayUser.emailVerified && (
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <Mail className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>{t.profile.accountSheet.optionalVerifyTitle}</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t.profile.accountSheet.optionalVerifyDesc}
                </p>
                {verifyError && <p className="text-[11px] text-rose-500 font-medium">{verifyError}</p>}
                {verifySent && (
                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.auth.verificationResent}</span>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSendOptionalVerification()}
                    disabled={isSendingVerifyEmail || isRefreshingVerify}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {isSendingVerifyEmail ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{t.profile.accountSheet.sendVerificationBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRefreshOptionalVerification()}
                    disabled={isSendingVerifyEmail || isRefreshingVerify}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800/60 disabled:opacity-60 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {isRefreshingVerify ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{t.profile.accountSheet.refreshVerificationBtn}</span>
                  </button>
                </div>
              </div>
            )}

          {backendAuthStatus === 'authenticated' && (
            <button
              type="button"
              onClick={() => {
                void logoutSession();
                setSheet(null);
              }}
              className="w-full min-h-[44px] rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold"
            >
              {t.common.signOut}
            </button>
          )}

          {backendAuthStatus === 'dev_demo_fallback' && (
            <button
              type="button"
              onClick={() => {
                exitDevDemoMode();
                setSheet(null);
              }}
              className="w-full min-h-[44px] rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-semibold"
            >
              {t.auth.backToSignIn}
            </button>
          )}

          {backendAuthStatus === 'error' && (
            <button
              type="button"
              onClick={() => void retryBackendAuth()}
              className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
            >
              {t.common.retry}
            </button>
          )}
        </div>
      </BottomSheet>

      {/* Security Sheet */}
      <BottomSheet
        open={sheet === 'security'}
        onClose={() => setSheet(null)}
        title={t.profile.securitySheet.title}
      >
        <div className="space-y-3">
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Lock className="w-4 h-4 text-emerald-500" />
              <span>{t.profile.securitySheet.serverVerifyTitle}</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t.profile.securitySheet.serverVerifyDesc}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="text-sm font-semibold">{t.profile.securitySheet.noKeysTitle}</div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t.profile.securitySheet.noKeysDesc}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="text-sm font-semibold">{t.profile.securitySheet.demoDataTitle}</div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t.profile.securitySheet.demoDataDesc}
            </p>
          </div>
        </div>
      </BottomSheet>

      {/* Help Sheet */}
      <BottomSheet
        open={sheet === 'help'}
        onClose={() => setSheet(null)}
        title={t.profile.helpSheet.title}
      >
        <div className="space-y-3">
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="text-sm font-semibold">{t.profile.helpSheet.faq1Q}</div>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t.profile.helpSheet.faq1A}</p>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="text-sm font-semibold">{t.profile.helpSheet.faq2Q}</div>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t.profile.helpSheet.faq2A}</p>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
