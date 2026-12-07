import React, { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Bell, BellOff, CheckCheck, Gift } from 'lucide-react';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { EmptyState } from '../components/ui/StateViews';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';

export const ActivityPage: React.FC = () => {
  const { transactions, notifications, settings, markAllNotificationsRead } = useApp();
  const { t, formatNum, formatTime } = useTranslation();

  const [filter, setFilter] = useState<'all' | 'wallet' | 'rewards' | 'alerts'>('all');

  const filteredTx = transactions.filter((tx) => {
    if (filter === 'wallet') return tx.type === 'receive' || tx.type === 'send' || tx.type === 'swap';
    if (filter === 'rewards') return tx.type === 'reward';
    if (filter === 'alerts') return false;
    return true;
  });

  const showAlerts = (filter === 'all' || filter === 'alerts') && settings.notificationsEnabled;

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
      <ScreenHeader title={t.activity.title} rightAction="notifications" />

      <div className="p-4 lg:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.activity.subtitle}</p>
          {settings.notificationsEnabled && (
            <button
              type="button"
              onClick={markAllNotificationsRead}
              className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-[#0D1833] border border-slate-200 dark:border-slate-800 text-xs font-semibold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <CheckCheck className="w-4 h-4" />
              <span>{t.activity.markAllRead}</span>
            </button>
          )}
        </div>

        {/* Segmented Filter */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {(['all', 'wallet', 'rewards', 'alerts'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filter === key
                  ? 'bg-blue-600 text-white'
                  : 'bg-white dark:bg-[#0D1833] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
              }`}
            >
              {t.activity.filters[key]}
            </button>
          ))}
        </div>

        {!settings.notificationsEnabled && filter === 'alerts' && (
          <div className="p-4 rounded-2xl bg-slate-100 dark:bg-[#0D1833] border border-slate-200 dark:border-slate-800 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
            <BellOff className="w-4 h-4 text-slate-400 shrink-0" />
            <span>{t.activity.notificationsMuted}</span>
          </div>
        )}

        {showAlerts && notifications.length > 0 && (
          <section className="space-y-2.5">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 rounded-2xl border flex items-start gap-3 ${
                  n.read
                    ? 'bg-white dark:bg-[#0D1833] border-slate-200/80 dark:border-slate-800'
                    : 'bg-blue-500/8 border-blue-500/30'
                }`}
              >
                <div className="w-9 h-9 rounded-xl bg-orange-500/12 text-orange-500 flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {t.notifications.items[n.titleKey as keyof typeof t.notifications.items]}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                      {formatTime(n.timestampKey)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {t.notifications.items[n.bodyKey as keyof typeof t.notifications.items]}
                  </p>
                </div>
              </div>
            ))}
          </section>
        )}

        {filter !== 'alerts' && (
          <section className="space-y-2.5">
            {filteredTx.length === 0 ? (
              <EmptyState />
            ) : (
              <div className="rounded-3xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTx.map((tx) => {
                  const isPos = tx.amount >= 0;
                  const counterpartyLabel = getCounterpartyLabel(tx);
                  return (
                    <div key={tx.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            tx.type === 'reward'
                              ? 'bg-purple-500/12 text-purple-600 dark:text-purple-400'
                              : isPos
                                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                                : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {tx.type === 'reward' ? (
                            <Gift className="w-4 h-4" />
                          ) : isPos ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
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
                        className={`text-sm font-bold tabular-nums shrink-0 ${
                          isPos
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isPos ? '+' : ''}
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
            )}
          </section>
        )}
      </div>
    </div>
  );
};
