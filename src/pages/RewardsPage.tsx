import React, { useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  Gift,
  Play,
  Send,
  Share2,
  Star,
  UserPlus,
} from 'lucide-react';
import { BRAND_ASSETS } from '../assets/brandAssets';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';

export const RewardsPage: React.FC = () => {
  const {
    tasks,
    achievements,
    transactions,
    dailyClaimed,
    xp,
    referralCode,
    totalReferrals,
    referredByUserId,
    backendAuthStatus,
    claimDailyBonus,
    completeTask,
    applyReferralCode,
    showToast,
  } = useApp();
  const { t, formatNum, formatTime } = useTranslation();
  const [giftImgError, setGiftImgError] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const rewardHistory = transactions.filter((tx) => tx.type === 'reward');
  const activeReferralCode =
    backendAuthStatus === 'authenticated' && referralCode ? referralCode : t.rewards.referralCode;

  const handleCopyReferral = async () => {
    try {
      await navigator.clipboard.writeText(activeReferralCode);
    } catch {
      // ignore
    }
    setCopiedRef(true);
    showToast(t.common.copied);
    window.setTimeout(() => setCopiedRef(false), 1800);
  };

  const handleApplyReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inviteCodeInput.trim();
    if (!code || inviteSubmitting) return;
    setInviteError(null);
    setInviteSubmitting(true);
    try {
      const res = await applyReferralCode(code);
      if (!res.ok) {
        setInviteError(res.error ?? t.common.errorSimulated);
        return;
      }
      setInviteCodeInput('');
    } finally {
      setInviteSubmitting(false);
    }
  };

  const getTaskIcon = (platform: string) => {
    switch (platform) {
      case 'youtube':
        return <Play className="w-4 h-4 text-rose-500" />;
      case 'telegram':
        return <Send className="w-4 h-4 text-sky-500" />;
      case 'share':
        return <Share2 className="w-4 h-4 text-purple-500" />;
      default:
        return <Star className="w-4 h-4 text-amber-500" />;
    }
  };

  const getRewardLabel = (item: (typeof rewardHistory)[number]) => {
    if (item.counterpartyKey === 'taskBonus') {
      return `${t.wallet.counterparties.taskBonus} (${item.taskPlatform ?? ''})`;
    }
    if (item.counterpartyKey) {
      return t.wallet.counterparties[item.counterpartyKey];
    }
    return item.counterparty;
  };

  return (
    <div>
      <ScreenHeader title={t.rewards.title} showBack rightAction="notifications" />

      <div className="p-4 lg:p-6 space-y-5">
        {/* Hero + Daily Check-in */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-7 rounded-3xl p-5 bg-gradient-to-br from-[#23144D] via-[#1B1242] to-[#0D1833] text-white border border-purple-500/30 flex items-center justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <span className="text-xs font-medium text-amber-300">{t.common.demoBadge}</span>
              <h2 className="text-xl font-bold tracking-tight">{t.rewards.heroTitle}</h2>
              <p className="text-xs sm:text-sm text-purple-100/85 leading-relaxed">
                {t.rewards.heroSubtitle}
              </p>
            </div>
            <div className="w-24 h-24 rounded-2xl overflow-hidden border border-purple-400/30 bg-[#120E2E] shrink-0 flex items-center justify-center">
              {!giftImgError ? (
                <img
                  src={BRAND_ASSETS.rewardsGift}
                  alt={t.rewards.heroTitle}
                  referrerPolicy="no-referrer"
                  onError={() => setGiftImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Gift className="w-10 h-10 text-amber-400" />
              )}
            </div>
          </section>

          <section className="lg:col-span-5 rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.rewards.dailyCheckIn}
                </div>
                <div
                  dir="ltr"
                  className="text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5"
                >
                  +{formatNum(10)} MILEV
                </div>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-purple-500/12 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                <Gift className="w-5 h-5" />
              </div>
            </div>

            <button
              type="button"
              onClick={claimDailyBonus}
              disabled={dailyClaimed}
              className={`w-full min-h-[48px] rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
                dailyClaimed
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 cursor-default'
                  : 'bg-blue-600 hover:bg-blue-500 text-white'
              }`}
            >
              {dailyClaimed && <CheckCircle2 className="w-4 h-4" />}
              <span>{dailyClaimed ? t.rewards.claimedToday : t.rewards.claimDaily}</span>
            </button>
          </section>
        </div>

        {/* Available Tasks + Level & Referral */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-7 rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.rewards.availableTasks}
            </h3>

            <div className="space-y-2.5">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white dark:bg-[#0D1833] border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0">
                      {getTaskIcon(task.platform)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {t.rewards.tasks[task.titleKey as keyof typeof t.rewards.tasks]}
                      </div>
                      <div
                        dir="ltr"
                        className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums"
                      >
                        +{formatNum(task.rewardAmount)} MILEV
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={task.completed}
                    onClick={() => completeTask(task.id)}
                    className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                      task.completed
                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                        : 'bg-blue-600 hover:bg-blue-500 text-white'
                    }`}
                  >
                    {task.completed ? t.rewards.completed : t.rewards.startTask}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <div className="lg:col-span-5 space-y-4">
            {/* Level Progress */}
            <section className="rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {t.rewards.levelLabel}
                </span>
                <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  {formatNum(xp)} / {formatNum(500)} {t.common.xp}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-purple-500 to-blue-500"
                  style={{ width: `${Math.min(100, Math.round((xp / 500) * 100))}%` }}
                />
              </div>
            </section>

            {/* Referral Overview */}
            <section className="rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-blue-500" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t.rewards.referralTitle}
                  </h3>
                </div>
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {backendAuthStatus === 'authenticated'
                    ? formatNum(totalReferrals)
                    : t.rewards.invitedCount}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {t.rewards.referralDesc}
              </p>
              <button
                type="button"
                onClick={handleCopyReferral}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-mono-num"
              >
                <span dir="ltr" className="text-slate-800 dark:text-slate-200">
                  {activeReferralCode}
                </span>
                <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-sans font-semibold">
                  {copiedRef ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedRef ? t.common.copied : t.common.copy}
                </span>
              </button>

              {backendAuthStatus === 'authenticated' && !referredByUserId && (
                <form
                  onSubmit={handleApplyReferral}
                  className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2"
                >
                  <label
                    htmlFor="milev-apply-referral"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {t.rewards.applyReferralTitle}
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="milev-apply-referral"
                      type="text"
                      dir="ltr"
                      value={inviteCodeInput}
                      onChange={(e) => setInviteCodeInput(e.target.value)}
                      placeholder={t.rewards.applyReferralPlaceholder}
                      className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-700 text-xs font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={inviteSubmitting || !inviteCodeInput.trim()}
                      className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                    >
                      {t.rewards.applyReferralSubmit}
                    </button>
                  </div>
                  {inviteError && <p className="text-[11px] text-rose-500 font-medium">{inviteError}</p>}
                </form>
              )}

              {backendAuthStatus === 'authenticated' && referredByUserId && (
                <div className="pt-2 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.rewards.alreadyAppliedNotice}</span>
                </div>
              )}
            </section>
          </div>
        </div>

        {/* Achievements & Reward History */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-7 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.rewards.achievementsTitle}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {achievements.map((ach) => (
                <div
                  key={ach.id}
                  className={`p-4 rounded-2xl border ${
                    ach.unlocked
                      ? 'bg-white dark:bg-[#0D1833] border-amber-500/35'
                      : 'bg-slate-50 dark:bg-[#081024] border-slate-200 dark:border-slate-800 opacity-80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <Award
                        className={`w-4 h-4 ${
                          ach.unlocked ? 'text-amber-500' : 'text-slate-400'
                        }`}
                      />
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {t.rewards.achievements[ach.titleKey as keyof typeof t.rewards.achievements]}
                      </span>
                    </div>
                    <span dir="ltr" className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                      {formatNum(ach.progress)}/{formatNum(ach.target)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {
                      t.rewards.achievements[
                        ach.descriptionKey as keyof typeof t.rewards.achievements
                      ]
                    }
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="lg:col-span-5 rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.rewards.historyTitle}
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {rewardHistory.slice(0, 4).map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                      {getRewardLabel(item)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatTime(item.timestampKey)} · {t.common.demoTag}
                    </div>
                  </div>
                  <span
                    dir="ltr"
                    className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0"
                  >
                    +{formatNum(item.amount)} {item.symbol}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
