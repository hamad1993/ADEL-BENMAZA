import React, { useMemo, useState } from 'react';
import { ArrowUpDown, RefreshCw, ShieldAlert } from 'lucide-react';
import { BottomSheet } from '../components/ui/BottomSheet';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Sparkline } from '../components/ui/Sparkline';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';

export const ExchangePage: React.FC = () => {
  const { assets, simulateSwap, showToast } = useApp();
  const { t, formatNum } = useTranslation();

  const [tab, setTab] = useState<'swap' | 'markets' | 'charts'>('swap');
  const [fromSymbol, setFromSymbol] = useState('MILEV');
  const [toSymbol, setToSymbol] = useState('USDT');
  const [amountStr, setAmountStr] = useState('100');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const fromAsset = assets.find((a) => a.symbol === fromSymbol) ?? assets[0];
  const toAsset = assets.find((a) => a.symbol === toSymbol) ?? assets[1];

  const numericAmount = useMemo(() => {
    const n = Number(amountStr);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [amountStr]);

  const conversionRate = fromAsset.usdRate / toAsset.usdRate;
  const estimatedFeeUsd = numericAmount * fromAsset.usdRate * 0.002;
  const estimatedOutput = Math.max(0, numericAmount * conversionRate * 0.998);

  const handleFlip = () => {
    setFromSymbol(toSymbol);
    setToSymbol(fromSymbol);
  };

  const handleConfirmSwapPreview = () => {
    if (numericAmount <= 0 || numericAmount > fromAsset.demoBalance) {
      showToast(t.wallet.invalidAmount);
      setConfirmOpen(false);
      return;
    }
    simulateSwap(fromAsset.symbol, toAsset.symbol, numericAmount, estimatedOutput);
    setConfirmOpen(false);
    showToast(t.exchange.confirmSuccess);
  };

  return (
    <div>
      <ScreenHeader title={t.exchange.title} showBack rightAction="notifications" />

      <div className="p-4 lg:p-6 space-y-5">
        {/* Segmented Control: Swap | Markets | Charts */}
        <div className="p-1 rounded-2xl bg-slate-200/70 dark:bg-[#0D1833] border border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-1">
          {(['swap', 'markets', 'charts'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                tab === key
                  ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.exchange.tabs[key]}
            </button>
          ))}
        </div>

        {/* Prototype Safety Banner */}
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center gap-2.5 text-xs text-amber-700 dark:text-amber-300">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{t.exchange.disclaimer}</span>
        </div>

        {tab === 'swap' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className="lg:col-span-7 rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 space-y-3">
              {/* From Card */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{t.exchange.from}</span>
                  <button
                    type="button"
                    onClick={() => setAmountStr(String(fromAsset.demoBalance))}
                    className="min-h-[32px] font-medium text-blue-600 dark:text-blue-400 hover:underline tabular-nums"
                  >
                    {t.exchange.balance}:{' '}
                    <span dir="ltr">
                      {formatNum(fromAsset.demoBalance, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      {fromAsset.symbol}
                    </span>{' '}
                    · {t.exchange.max}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <select
                    dir="ltr"
                    value={fromSymbol}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === toSymbol) setToSymbol(fromSymbol);
                      setFromSymbol(val);
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#132247] border border-slate-200 dark:border-slate-700 font-bold text-sm text-slate-900 dark:text-white"
                    aria-label="From asset"
                  >
                    {assets.map((a) => (
                      <option key={a.id} value={a.symbol}>
                        {a.symbol}
                      </option>
                    ))}
                  </select>

                  <div className="text-end flex-1 min-w-0">
                    <input
                      type="number"
                      dir="ltr"
                      min="0"
                      step="any"
                      value={amountStr}
                      onChange={(e) => setAmountStr(e.target.value)}
                      className="w-full text-end bg-transparent text-2xl font-bold font-mono-num text-slate-900 dark:text-white focus:outline-none"
                      aria-label="Swap amount"
                    />
                    <div dir="ltr" className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      ≈ $
                      {formatNum(numericAmount * fromAsset.usdRate, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Flip Button */}
              <div className="flex justify-center -my-1 relative z-10">
                <button
                  type="button"
                  onClick={handleFlip}
                  className="w-11 h-11 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white shadow-md flex items-center justify-center transition-transform active:scale-95"
                  aria-label="Switch assets"
                >
                  <ArrowUpDown className="w-4 h-4" />
                </button>
              </div>

              {/* To Card */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{t.exchange.to}</span>
                  <span className="tabular-nums">
                    {t.exchange.balance}:{' '}
                    <span dir="ltr">
                      {formatNum(toAsset.demoBalance, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      {toAsset.symbol}
                    </span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <select
                    dir="ltr"
                    value={toSymbol}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === fromSymbol) setFromSymbol(toSymbol);
                      setToSymbol(val);
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#132247] border border-slate-200 dark:border-slate-700 font-bold text-sm text-slate-900 dark:text-white"
                    aria-label="To asset"
                  >
                    {assets.map((a) => (
                      <option key={a.id} value={a.symbol}>
                        {a.symbol}
                      </option>
                    ))}
                  </select>

                  <div className="text-end flex-1 min-w-0">
                    <div
                      dir="ltr"
                      className="text-2xl font-bold font-mono-num text-emerald-600 dark:text-emerald-400 truncate"
                    >
                      {formatNum(estimatedOutput, {
                        minimumFractionDigits: 4,
                        maximumFractionDigits: 4,
                      })}
                    </div>
                    <div dir="ltr" className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      ≈ $
                      {formatNum(estimatedOutput * toAsset.usdRate, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Rate & Fee Breakdown */}
              <div className="pt-2 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">{t.exchange.rateLabel}</span>
                  <span dir="ltr" className="font-mono-num text-slate-800 dark:text-slate-200">
                    1 {fromAsset.symbol} ≈ {conversionRate.toFixed(4)} {toAsset.symbol}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">{t.exchange.feeLabel}</span>
                  <span dir="ltr" className="font-mono-num text-slate-800 dark:text-slate-200">
                    ≈ ${estimatedFeeUsd.toFixed(4)} (0.2%)
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                disabled={numericAmount <= 0}
                className="w-full min-h-[48px] mt-2 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-sm transition-colors"
              >
                {t.exchange.previewButton}
              </button>
            </section>

            {/* Quick Markets */}
            <section className="lg:col-span-5 rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {t.exchange.quickMarkets}
                </h3>
                <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5">
                {assets.map((asset) => {
                  const pos = asset.change24h >= 0;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => {
                        setFromSymbol(asset.symbol);
                        setToSymbol(asset.symbol === 'USDT' ? 'MILEV' : 'USDT');
                      }}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 hover:border-blue-500/40 text-start transition-colors"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {asset.symbol}
                      </div>
                      <div dir="ltr" className="text-xs font-mono-num text-slate-500 dark:text-slate-400 mt-0.5">
                        ${asset.usdRate.toFixed(2)}
                      </div>
                      <div
                        dir="ltr"
                        className={`text-[11px] font-semibold mt-1 tabular-nums ${
                          pos ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {pos ? '+' : ''}
                        {asset.change24h}%
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {tab === 'markets' && (
          <div className="rounded-3xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {assets.map((asset) => {
              const pos = asset.change24h >= 0;
              return (
                <div key={asset.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div dir="ltr" className="text-sm font-bold text-slate-900 dark:text-white inline-block">
                      {asset.symbol} / USD
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {t.wallet.assetsMeta[asset.nameKey]}
                    </div>
                  </div>

                  <div className="w-20">
                    <Sparkline
                      data={asset.sparkline}
                      color={pos ? 'emerald' : 'rose'}
                      height={32}
                      width={80}
                    />
                  </div>

                  <div className="text-end shrink-0">
                    <div dir="ltr" className="text-sm font-bold font-mono-num text-slate-900 dark:text-white">
                      ${asset.usdRate.toFixed(4)}
                    </div>
                    <div
                      dir="ltr"
                      className={`text-xs font-semibold tabular-nums ${
                        pos ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {pos ? '+' : ''}
                      {asset.change24h}%
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'charts' && (
          <section className="rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {t.exchange.chartTitle}
              </h3>
              <span dir="ltr" className="text-sm font-bold text-emerald-500 tabular-nums">
                +12.5%
              </span>
            </div>
            <Sparkline
              data={assets[0].sparkline}
              color="gold"
              height={160}
              width={600}
              className="w-full h-44"
            />
          </section>
        )}
      </div>

      {/* Confirmation Preview Modal */}
      <BottomSheet
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t.exchange.confirmTitle}
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {t.exchange.confirmDesc}
          </p>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">{t.exchange.from}</span>
              <span dir="ltr" className="font-bold font-mono-num">
                {formatNum(numericAmount)} {fromAsset.symbol}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">{t.exchange.to}</span>
              <span dir="ltr" className="font-bold font-mono-num text-emerald-600 dark:text-emerald-400">
                {formatNum(estimatedOutput, {
                  minimumFractionDigits: 4,
                  maximumFractionDigits: 4,
                })}{' '}
                {toAsset.symbol}
              </span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">{t.exchange.feeLabel}</span>
              <span dir="ltr" className="font-mono-num">
                ≈ ${estimatedFeeUsd.toFixed(4)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleConfirmSwapPreview}
            className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm transition-colors"
          >
            {t.common.confirm}
          </button>
        </div>
      </BottomSheet>
    </div>
  );
};
