import React, { useEffect, useRef } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Gift,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';
import type { AppRoute } from '../types';

export const ExplorePage: React.FC = () => {
  const { navigate, pendingExploreSection, clearPendingExploreSection } = useApp();
  const { t, isRtl } = useTranslation();
  const roadmapRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (pendingExploreSection === 'roadmap') {
      roadmapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      clearPendingExploreSection();
    } else if (pendingExploreSection === 'modules') {
      clearPendingExploreSection();
    }
  }, [pendingExploreSection, clearPendingExploreSection]);

  const ChevronIcon = isRtl ? ChevronLeft : ChevronRight;

  const coreModules: {
    id: AppRoute;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
  }[] = [
    {
      id: 'rewards',
      title: t.home.services.rewards,
      desc: t.explore.modules.rewardsDesc,
      icon: Gift,
      accentClass: 'bg-purple-500/12 text-purple-600 dark:text-purple-400 border-purple-500/25',
    },
    {
      id: 'marketplace',
      title: t.home.services.marketplace,
      desc: t.explore.modules.marketplaceDesc,
      icon: ShoppingBag,
      accentClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    },
    {
      id: 'exchange',
      title: t.home.services.exchange,
      desc: t.explore.modules.exchangeDesc,
      icon: ArrowLeftRight,
      accentClass: 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/25',
    },
    {
      id: 'community',
      title: t.home.services.community,
      desc: t.explore.modules.communityDesc,
      icon: Users,
      accentClass: 'bg-orange-500/12 text-orange-600 dark:text-orange-400 border-orange-500/25',
    },
  ];

  return (
    <div>
      <ScreenHeader title={t.explore.title} rightAction="notifications" />

      <div className="p-4 lg:p-6 space-y-6">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {t.explore.discoveryTitle}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {t.explore.subtitle}
          </p>
        </div>

        {/* Core Ecosystem Modules */}
        <section>
          <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
            {t.explore.featuredTitle}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {coreModules.map((mod) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => navigate(mod.id)}
                  className="p-4 rounded-3xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 hover:border-blue-500/40 transition-colors text-start flex items-start justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${mod.accentClass}`}
                    >
                      <Icon className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-slate-900 dark:text-white">
                        {mod.title}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                        {mod.desc}
                      </p>
                    </div>
                  </div>
                  <div className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 dark:bg-[#132247] flex items-center justify-center text-slate-500 dark:text-slate-300 shrink-0 self-center">
                    <ChevronIcon className="w-4 h-4" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Roadmap / Phase 02 Previews */}
        <section ref={roadmapRef} className="scroll-mt-16">
          <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
            {t.explore.upcomingTitle}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {t.explore.growTitle}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {t.explore.growDesc}
                  </div>
                </div>
              </div>
              <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400 shrink-0">
                {t.explore.previewOnly}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Cloud className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {t.explore.servicesTitle}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {t.explore.servicesDesc}
                  </div>
                </div>
              </div>
              <span className="text-xs font-medium text-sky-600 dark:text-sky-400 shrink-0">
                {t.explore.previewOnly}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
