import React from 'react';
import { Bell, BellOff, CheckCheck, Gift, Users } from 'lucide-react';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { EmptyState } from '../components/ui/StateViews';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';

export const NotificationsPage: React.FC = () => {
  const { notifications, settings, markAllNotificationsRead } = useApp();
  const { t, formatTime } = useTranslation();

  const getIcon = (cat: string) => {
    if (cat === 'reward' || cat === 'referral') return <Gift className="w-4 h-4 text-purple-500" />;
    if (cat === 'community') return <Users className="w-4 h-4 text-orange-500" />;
    return <Bell className="w-4 h-4 text-blue-500" />;
  };

  return (
    <div>
      <ScreenHeader title={t.notifications.title} showBack rightAction="none" />

      <div className="p-4 lg:p-6 space-y-4">
        {!settings.notificationsEnabled ? (
          <div className="p-5 rounded-2xl bg-slate-100 dark:bg-[#0D1833] border border-slate-200 dark:border-slate-800 flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
            <BellOff className="w-5 h-5 text-slate-400 shrink-0" />
            <span>{t.notifications.mutedNotice}</span>
          </div>
        ) : (
          <>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0D1833] border border-slate-200 dark:border-slate-800 text-xs font-semibold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1.5"
              >
                <CheckCheck className="w-4 h-4" />
                <span>{t.activity.markAllRead}</span>
              </button>
            </div>

            {notifications.length === 0 ? (
              <EmptyState />
            ) : (
              <div className="space-y-2.5">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-4 rounded-2xl border flex items-start gap-3 ${
                      n.read
                        ? 'bg-white dark:bg-[#0D1833] border-slate-200/80 dark:border-slate-800'
                        : 'bg-blue-500/8 border-blue-500/30'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#132247] flex items-center justify-center shrink-0">
                      {getIcon(n.category)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {t.notifications.items[n.titleKey as keyof typeof t.notifications.items] ??
                            n.titleKey}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                          {formatTime(n.timestampKey)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                        {t.notifications.items[n.bodyKey as keyof typeof t.notifications.items] ??
                          n.bodyKey}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
