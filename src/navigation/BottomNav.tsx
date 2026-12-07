import React from 'react';
import { Activity, Compass, Home, User, Wallet } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';
import type { MainTab } from '../types';

export const BottomNav: React.FC = () => {
  const { activeTab, navigate, unreadNotificationsCount } = useApp();
  const { t } = useTranslation();

  const items: { id: MainTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'wallet', label: t.nav.wallet, icon: Wallet },
    { id: 'explore', label: t.nav.explore, icon: Compass },
    { id: 'activity', label: t.nav.activity, icon: Activity },
    { id: 'profile', label: t.nav.profile, icon: User },
  ];

  return (
    <nav
      aria-label="Primary Navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#091126]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800/90 pb-safe"
    >
      <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`relative flex flex-col items-center justify-center min-h-[44px] px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                isActive
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
              aria-current={isActive ? 'page' : undefined}
            >
              {isActive && (
                <span className="absolute top-0 w-8 h-0.5 rounded-full bg-blue-600 dark:bg-blue-400" />
              )}
              <div className="relative">
                <Icon className="w-5 h-5" />
                {item.id === 'activity' && unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -end-1.5 w-2 h-2 rounded-full bg-orange-500" />
                )}
              </div>
              <span className="text-[11px] font-medium tracking-tight mt-1 truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
