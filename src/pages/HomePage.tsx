import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Gift,
  Layers,
  ShoppingBag,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { BRAND_ASSETS } from '../assets/brandAssets';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Sparkline } from '../components/ui/Sparkline';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';
import type { AppRoute, NavigateOptions } from '../types';

export const HomePage: React.FC = () => {
  const { assets, transactions, xp, settings, toggleSetting, navigate } = useApp();
  const { t, isRtl, formatNum, formatTime } = useTranslation();
  const [heroImgError, setHeroImgError] = useState(false);

  const milevAsset = assets.find((a) => a.symbol === 'MILEV') ?? assets[0];
  const ChevronIcon = isRtl ? ChevronLeft : ChevronRight;

  const services: {
    id: string;
    route: AppRoute;
    options?: NavigateOptions;
    label: string;
    sub: string;
    icon: React.ComponentType<{ className?: string }>;
    tileBg: string;
    iconColor: string;
  }[] = [
    {
      id: 'exchange',
      route: 'exchange',
      label: t.home.services.exchange,
      sub: t.home.services.exchangeSub,
      icon: ArrowLeftRight,
      tileBg: 'bg-blue-500/12 dark:bg-blue-500/18 border-blue-500/25',
      iconColor: 'text-blue-600 dark:text-blue-400',
    },
    {
      id: 'rewards',
      route: 'rewards',
      label: t.home.services.rewards,
      sub: t.home.services.rewardsSub,
      icon: Gift,
      tileBg: 'bg-purple-500/12 dark:bg-purple-500/18 border-purple-500/25',
      iconColor: 'text-purple-600 dark:text-purple-400',
    },
    {
      id: 'marketplace',
      route: 'marketplace',
      label: t.home.services.marketplace,
      sub: t.home.services.marketplaceSub,
      icon: ShoppingBag,
      tileBg: 'bg-emerald-500/12 dark:bg-emerald-500/18 border-emerald-500/25',
      iconColor: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      id: 'invest',
      route: 'explore',
      options: { exploreSection: 'roadmap' },
      label: t.home.services.invest,
      sub: t.home.services.investSub,
      icon: TrendingUp,
      tileBg: 'bg-indigo-500/12 dark:bg-indigo-500/18 border-indigo-500/25',
      iconColor: 'text-indigo-600 dark:text-indigo-400',
    },
    {
      id: 'services',
      route: 'explore',
      options: { exploreSection: 'roadmap' },
      label: t.home.services.services,
      sub: t.home.services.servicesSub,
      icon: Layers,
      tileBg: 'bg-sky-500/12 dark:bg-sky-500/18 border-sky-500/25',
      iconColor: 'text-sky-600 dark:text-sky-400',
    },
    {
      id: 'community',
      route: 'community',
      label: t.home.services.community,
      sub: t.home.services.communitySub,
      icon: Users,
      tileBg: 'bg-orange-500/12 dark:bg-orange-500/18 border-orange-500/25',
      iconColor: 'text-orange-600 dark:text-orange-400',
    },
  ];

  const getCounterpartyLabel = (tx: (typeof transactions)[number]) => {
    if (tx.counterpartyKey === 'taskBonus') {
      return `${t.wallet.counterparties.taskBonus} (${tx.taskPlatform ?? ''})`;
    }
    if (tx.counterpartyKey) {
      return t.wallet.counterparties[tx.counterpartyKey];
    }
    return tx.counterparty;
  };

  return (
    <div>
      <ScreenHeader rightAction="notifications" />

      <div className="p-4 lg:p-6 space-y-5">
        {/* Top Welcome Banner + Main Balance Split on Desktop */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Welcome Card */}
          <section className="lg:col-span-5 relative overflow-hidden rounded-3xl bg-[#07142E] text-white border border-blue-500/25 min-h-[156px] flex flex-col justify-between p-5">
            {!heroImgError ? (
              <img
                src={BRAND_ASSETS.globeHero}
                alt="MILEV Global Ecosystem"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgError(true)}
                className="absolute inset-0 w-full h-full object-cover opacity-55"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-[#0B1E45] via-[#07142E] to-[#060D1E]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#060D1E]/95 via-[#060D1E]/55 to-transparent" />

            <div className="relative z-10 flex items-center justify-between">
              <span className="text-xs font-medium text-amber-300/95">
                {t.brand.demoNotice}
              </span>
            </div>

            <div className="relative z-10 mt-6">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-balance">
                {t.home.welcomeTitle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-200/90 mt-1 max-w-md leading-relaxed">
                {t.home.welcomeSubtitle}
              </p>
            </div>
          </section>

          {/* Main Asset Balance Card */}
          <section className="lg:col-span-7 rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>{t.home.currentBalance}</span>
                  <button
                    type="button"
                    onClick={() => toggleSetting('hideBalances')}
                    className="min-w-[44px] min-h-[44px] -my-2 flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    aria-label={t.settings.hideBalances}
                  >
                    {settings.hideBalances ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                    {settings.hideBalances
                      ? '••••••'
                      : formatNum(milevAsset.demoBalance, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                  </span>
                  <span className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                    MILEV
                  </span>
                </div>

                <div className="mt-1 flex items-center gap-2 text-xs">
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {t.home.change24h}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums" dir="ltr">
                    ≈ $
                    {settings.hideBalances
                      ? '••••'
                      : formatNum(milevAsset.demoBalance * milevAsset.usdRate, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                  </span>
                </div>
              </div>

              <div className="w-28 sm:w-32 shrink-0 pt-2">
                <Sparkline data={milevAsset.sparkline} color="emerald" height={48} width={128} />
              </div>
            </div>

            {/* Quick Actions: Receive (Electric Blue) & Send (Metallic Gold) */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => navigate('wallet', { walletAction: 'receive' })}
                className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all shadow-sm"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>{t.home.receive}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('wallet', { walletAction: 'send' })}
                className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 active:scale-[0.98] text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-all shadow-sm"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>{t.home.send}</span>
              </button>
            </div>
          </section>
        </div>

        {/* Ecosystem Service Shortcuts */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.home.servicesTitle}
            </h3>
            <button
              type="button"
              onClick={() => navigate('explore')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-xl hover:bg-blue-500/10"
            >
              <span>{t.common.seeAll}</span>
              <ChevronIcon className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
            {services.map((svc) => {
              const Icon = svc.icon;
              return (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => navigate(svc.route, svc.options)}
                  className="group p-3 rounded-2xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 hover:border-blue-500/40 transition-colors flex flex-col items-center text-center min-h-[96px] justify-center"
                >
                  <div
                    className={`w-11 h-11 rounded-2xl border flex items-center justify-center mb-2 ${svc.tileBg}`}
                  >
                    <Icon className={`w-5 h-5 ${svc.iconColor}`} />
                  </div>
                  <span className="text-xs font-semibold text-slate-900 dark:text-white truncate max-w-full">
                    {svc.label}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-full mt-0.5">
                    {svc.sub}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Daily Mission + Rewards Overview + Recent Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 space-y-4">
            {/* Mission Banner */}
            <section className="rounded-3xl p-5 bg-gradient-to-r from-[#1A1347] via-[#27175E] to-[#132247] text-white border border-purple-500/30 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                  <Trophy className="w-6 h-6 text-amber-400" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white">{t.home.missionTitle}</h3>
                  <p className="text-xs text-purple-100/85 mt-0.5 leading-relaxed">
                    {t.home.missionDesc}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('rewards')}
                className="shrink-0 min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
              >
                {t.home.missionCta}
              </button>
            </section>

            {/* Rewards Progress Card */}
            <section
              onClick={() => navigate('rewards')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && navigate('rewards')}
              className="rounded-2xl p-4 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 hover:border-purple-500/40 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-purple-500" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t.home.rewardsOverview}
                  </span>
                </div>
                <span className="text-xs font-semibold text-purple-600 dark:text-purple-400 tabular-nums">
                  {formatNum(xp)} / {formatNum(500)} {t.common.xp}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-purple-600 to-blue-500"
                  style={{ width: `${Math.min(100, Math.round((xp / 500) * 100))}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{t.rewards.levelLabel}</span>
                <span>{t.home.streakDays}</span>
              </div>
            </section>
          </div>

          {/* Recent Activity Card */}
          <section className="lg:col-span-6 rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.home.recentActivity}
              </h3>
              <button
                type="button"
                onClick={() => navigate('activity')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-xl hover:bg-blue-500/10"
              >
                <span>{t.common.seeAll}</span>
                <ChevronIcon className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {transactions.slice(0, 3).map((tx) => {
                const isPositive = tx.amount >= 0;
                const counterpartyLabel = getCounterpartyLabel(tx);
                return (
                  <div
                    key={tx.id}
                    className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isPositive
                            ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                            : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isPositive ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {t.wallet.txTypes[tx.type]}{' '}
                          {tx.type !== 'reward' && (
                            <span dir="ltr" className="inline-block">
                              {counterpartyLabel}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {formatTime(tx.timestampKey)} · {t.common.demoBadge}
                        </div>
                      </div>
                    </div>

                    <div
                      dir="ltr"
                      className={`text-sm font-semibold tabular-nums shrink-0 ${
                        isPositive
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {isPositive ? '+' : ''}
                      {formatNum(tx.amount, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      {tx.symbol}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
