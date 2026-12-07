import React from 'react';
import {
  Activity,
  ArrowLeftRight,
  Compass,
  Gift,
  Home,
  Settings,
  ShoppingBag,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { MilevLogo } from '../components/ui/MilevLogo';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';
import type { AppRoute } from '../types';

export const DesktopSidebar: React.FC = () => {
  const { route, navigate, unreadNotificationsCount } = useApp();
  const { t } = useTranslation();

  const mainNav: { id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'wallet', label: t.nav.wallet, icon: Wallet },
    { id: 'explore', label: t.nav.explore, icon: Compass },
    { id: 'activity', label: t.nav.activity, icon: Activity },
    { id: 'profile', label: t.nav.profile, icon: User },
  ];

  const ecosystemNav: { id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'rewards', label: t.home.services.rewards, icon: Gift },
    { id: 'marketplace', label: t.home.services.marketplace, icon: ShoppingBag },
    { id: 'exchange', label: t.home.services.exchange, icon: ArrowLeftRight },
    { id: 'community', label: t.home.services.community, icon: Users },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  return (
    <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-e border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#091126] min-h-screen sticky top-0 h-screen p-5 justify-between">
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="flex items-center gap-3 text-start w-full group focus-visible:outline-none"
        >
          <MilevLogo size="md" />
          <div className="min-w-0">
            <div className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              {t.brand.name}
            </div>
            <div className="text-xs text-amber-600 dark:text-amber-400 font-medium truncate">
              {t.brand.tagline}
            </div>
          </div>
        </button>

        <nav aria-label="Main Desktop Navigation" className="space-y-1">
          {mainNav.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'activity' && unreadNotificationsCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-orange-500 text-white tabular-nums">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800/80 space-y-1">
          <div className="px-3.5 pb-1.5 text-xs font-semibold text-slate-400 dark:text-slate-500">
            {t.home.servicesTitle}
          </div>
          {ecosystemNav.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl p-3 bg-slate-50 dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
        {t.brand.demoNotice}
      </div>
    </aside>
  );
};
