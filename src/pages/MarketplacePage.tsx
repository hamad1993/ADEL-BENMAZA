import React, { useMemo, useState } from 'react';
import { Cloud, Crown, Play, Search, Send, ShieldAlert, ShoppingBag } from 'lucide-react';
import { BottomSheet } from '../components/ui/BottomSheet';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { EmptyState } from '../components/ui/StateViews';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';
import { MARKETPLACE_ITEMS } from '../services/mockData';
import type { MarketplaceItem } from '../types';

export const MarketplacePage: React.FC = () => {
  const { assets, simulateMarketplaceOrder, showToast } = useApp();
  const { t, formatNum } = useTranslation();

  const [category, setCategory] = useState<'all' | 'digital' | 'services' | 'products'>('all');
  const [query, setQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<MarketplaceItem | null>(null);

  const milevBalance = assets.find((a) => a.symbol === 'MILEV')?.demoBalance ?? 0;

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MARKETPLACE_ITEMS.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      const title = t.marketplace.items[item.titleKey as keyof typeof t.marketplace.items];
      const sub = t.marketplace.items[item.subtitleKey as keyof typeof t.marketplace.items];
      return title.toLowerCase().includes(q) || sub.toLowerCase().includes(q);
    });
  }, [category, query, t]);

  const getItemIcon = (item: MarketplaceItem) => {
    switch (item.iconName) {
      case 'play':
        return <Play className="w-7 h-7 text-emerald-500" />;
      case 'send':
        return <Send className="w-7 h-7 text-sky-500" />;
      case 'cloud':
        return <Cloud className="w-7 h-7 text-purple-500" />;
      default:
        return <Crown className="w-7 h-7 text-amber-500" />;
    }
  };

  const handleConfirmPurchasePreview = () => {
    if (!selectedItem) return;
    const title = t.marketplace.items[selectedItem.titleKey as keyof typeof t.marketplace.items];
    const ok = simulateMarketplaceOrder(title, selectedItem.priceMilev);
    if (!ok) {
      showToast(t.wallet.invalidAmount);
      return;
    }
    setSelectedItem(null);
    showToast(t.marketplace.purchaseSuccess);
  };

  return (
    <div>
      <ScreenHeader title={t.marketplace.title} showBack rightAction="notifications" />

      <div className="p-4 lg:p-6 space-y-5">
        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.marketplace.searchPlaceholder}
            className="w-full min-h-[46px] ps-10 pe-4 rounded-2xl bg-white dark:bg-[#0D1833] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {(['all', 'digital', 'services', 'products'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                category === cat
                  ? 'bg-blue-600 text-white'
                  : 'bg-white dark:bg-[#0D1833] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
              }`}
            >
              {t.marketplace.categories[cat]}
            </button>
          ))}
        </div>

        {/* Product Grid */}
        {filteredItems.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {filteredItems.map((item) => {
              const title = t.marketplace.items[item.titleKey as keyof typeof t.marketplace.items];
              const sub = t.marketplace.items[item.subtitleKey as keyof typeof t.marketplace.items];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedItem(item)}
                  className="p-4 rounded-3xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 hover:border-blue-500/40 transition-colors flex flex-col justify-between text-start min-h-[192px]"
                >
                  <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-[#132247] border border-slate-200 dark:border-slate-700/50 flex items-center justify-center mb-3">
                    {getItemIcon(item)}
                  </div>

                  <div className="space-y-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                      {title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{sub}</div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1 w-full">
                    <span
                      dir="ltr"
                      className="text-sm font-bold text-amber-600 dark:text-amber-400 tabular-nums"
                    >
                      {formatNum(item.priceMilev)} MILEV
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                      {t.common.demoTag}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Promo Banner */}
        <section className="rounded-3xl p-5 bg-gradient-to-r from-[#0F2454] via-[#13295E] to-[#1D164B] text-white border border-blue-500/25 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-bold">{t.marketplace.promoTitle}</h3>
            <p className="text-xs text-slate-200/85 leading-relaxed">
              {t.marketplace.promoSubtitle}
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-6 h-6 text-amber-400" />
          </div>
        </section>
      </div>

      {/* Product Detail & Purchase Preview Sheet */}
      <BottomSheet
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title={t.marketplace.purchaseTitle}
      >
        {selectedItem && (
          <div className="space-y-4">
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-[#132247] flex items-center justify-center shrink-0">
                {getItemIcon(selectedItem)}
              </div>
              <div className="min-w-0">
                <h4 className="text-base font-bold text-slate-900 dark:text-white">
                  {t.marketplace.items[selectedItem.titleKey as keyof typeof t.marketplace.items]}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.marketplace.items[selectedItem.subtitleKey as keyof typeof t.marketplace.items]}
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.marketplace.items[selectedItem.descriptionKey as keyof typeof t.marketplace.items]}
            </p>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">{t.marketplace.delivery}</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {
                    t.marketplace.items[
                      selectedItem.deliveryTimeKey as keyof typeof t.marketplace.items
                    ]
                  }
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">{t.common.demoBadge}</span>
                <span
                  dir="ltr"
                  className="font-bold tabular-nums text-amber-600 dark:text-amber-400"
                >
                  {formatNum(selectedItem.priceMilev)} MILEV
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{t.marketplace.purchaseNotice}</span>
            </div>

            <button
              type="button"
              onClick={handleConfirmPurchasePreview}
              disabled={milevBalance < selectedItem.priceMilev}
              className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
            >
              {t.marketplace.previewPurchase} ({formatNum(selectedItem.priceMilev)} MILEV)
            </button>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
