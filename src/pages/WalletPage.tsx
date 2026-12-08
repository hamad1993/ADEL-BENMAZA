import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Info,
  QrCode,
  ShieldAlert,
} from 'lucide-react';
import { BottomSheet } from '../components/ui/BottomSheet';
import { MilevLogo } from '../components/ui/MilevLogo';
import { QrPlaceholder } from '../components/ui/QrPlaceholder';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Sparkline } from '../components/ui/Sparkline';
import { EmptyState } from '../components/ui/StateViews';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';
import { DEMO_WALLET_ADDRESS_FULL, DEMO_WALLET_ADDRESS_SHORT } from '../services/mockData';
import type { WalletAsset } from '../types';

export const WalletPage: React.FC = () => {
  const {
    assets,
    transactions,
    settings,
    sendMilevTransfer,
    showToast,
    pendingWalletAction,
    clearPendingWalletAction,
  } = useApp();
  const { t, formatNum, formatTime } = useTranslation();

  const [tab, setTab] = useState<'assets' | 'transactions'>('transactions');
  const [copied, setCopied] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<WalletAsset | null>(null);

  const [sendSymbol, setSendSymbol] = useState('MILEV');
  const [recipient, setRecipient] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (pendingWalletAction === 'send') {
      setSendOpen(true);
      clearPendingWalletAction();
    } else if (pendingWalletAction === 'receive') {
      setReceiveOpen(true);
      clearPendingWalletAction();
    }
  }, [pendingWalletAction, clearPendingWalletAction]);

  const totalUsdDemo = assets.reduce((sum, a) => sum + a.demoBalance * a.usdRate, 0);
  const milev = assets[0];

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(DEMO_WALLET_ADDRESS_FULL);
    } catch {
      // Clipboard API fallback not needed beyond UI feedback
    }
    setCopied(true);
    showToast(t.common.copied);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleSendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSending) return;
    const numeric = Number(amountInput);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setSendError(t.wallet.invalidAmount);
      return;
    }
    setSendError(null);
    setIsSending(true);
    try {
      const result = await sendMilevTransfer(sendSymbol, recipient.trim() || '@demo_friend', numeric);
      if (!result.ok) {
        setSendError(result.error ?? t.wallet.invalidAmount);
        return;
      }
      setAmountInput('');
      setRecipient('');
      setSendOpen(false);
      showToast(t.wallet.sendSuccess);
    } finally {
      setIsSending(false);
    }
  };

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
      <ScreenHeader title={t.wallet.title} rightAction="settings" />

      <div className="p-4 lg:p-6 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column: Asset Card + Actions + QR Address */}
          <div className="lg:col-span-5 space-y-4">
            <section className="rounded-3xl p-5 bg-gradient-to-br from-[#0F214D] via-[#0D1833] to-[#081024] text-white border border-blue-500/25 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-xs text-slate-300">{t.wallet.totalAssets}</span>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-3xl font-bold tabular-nums">
                      {settings.hideBalances
                        ? '••••••'
                        : formatNum(milev.demoBalance, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                    </span>
                    <span className="text-sm font-semibold text-amber-400">MILEV</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs">
                    <span className="text-emerald-400 font-semibold tabular-nums">+12.5%</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-300 tabular-nums" dir="ltr">
                      ≈ $
                      {settings.hideBalances
                        ? '••••'
                        : formatNum(totalUsdDemo, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{' '}
                      USD
                    </span>
                  </div>
                </div>
                <MilevLogo size="md" />
              </div>

              <div className="mt-3">
                <Sparkline data={milev.sparkline} color="gold" height={42} width={260} className="w-full h-10" />
              </div>

              <div className="grid grid-cols-2 gap-3 mt-4">
                <button
                  type="button"
                  onClick={() => setReceiveOpen(true)}
                  className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  <span>{t.wallet.receive}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSendOpen(true)}
                  className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <ArrowUpRight className="w-4 h-4" />
                  <span>{t.wallet.send}</span>
                </button>
              </div>
            </section>

            {/* Wallet Address & QR Preview */}
            <section className="rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 flex flex-col items-center text-center gap-3">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.wallet.yourAddress}
              </div>

              <button
                type="button"
                onClick={handleCopyAddress}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 hover:border-blue-500/40 transition-colors"
              >
                <span
                  dir="ltr"
                  className="font-mono-num text-sm text-slate-800 dark:text-slate-100 truncate"
                >
                  {DEMO_WALLET_ADDRESS_SHORT}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? t.common.copied : t.common.copy}</span>
                </span>
              </button>

              <div className="pt-1">
                <QrPlaceholder value={DEMO_WALLET_ADDRESS_FULL} size={148} />
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">{t.wallet.scanQr}</p>
            </section>
          </div>

          {/* Right Column: Segmented Assets / Transactions */}
          <div className="lg:col-span-7 space-y-4">
            <div className="p-1 rounded-2xl bg-slate-200/70 dark:bg-[#0D1833] border border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setTab('assets')}
                className={`min-h-[44px] rounded-xl text-sm font-semibold transition-colors ${
                  tab === 'assets'
                    ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.wallet.tabAssets}
              </button>
              <button
                type="button"
                onClick={() => setTab('transactions')}
                className={`min-h-[44px] rounded-xl text-sm font-semibold transition-colors ${
                  tab === 'transactions'
                    ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.wallet.tabTransactions}
              </button>
            </div>

            {tab === 'assets' ? (
              <div className="space-y-2.5">
                {assets.map((asset) => {
                  const positive = asset.change24h >= 0;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => setSelectedAsset(asset)}
                      className="w-full p-4 rounded-2xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 hover:border-blue-500/40 transition-colors flex items-center justify-between gap-3 text-start min-h-[68px]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#132247] border border-slate-200 dark:border-slate-700/60 flex items-center justify-center font-bold text-xs text-amber-600 dark:text-amber-400 shrink-0">
                          {asset.symbol}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {asset.symbol}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {t.wallet.assetsMeta[asset.nameKey]}
                          </div>
                        </div>
                      </div>

                      <div className="text-end shrink-0">
                        <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                          {settings.hideBalances
                            ? '••••'
                            : formatNum(asset.demoBalance, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                        </div>
                        <div
                          dir="ltr"
                          className={`text-xs font-medium tabular-nums ${
                            positive
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {positive ? '+' : ''}
                          {asset.change24h}%
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : transactions.length === 0 ? (
              <EmptyState />
            ) : (
              <div className="rounded-3xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80">
                {transactions.map((tx) => {
                  const isPos = tx.amount >= 0;
                  const counterpartyLabel = getCounterpartyLabel(tx);
                  return (
                    <div key={tx.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            isPos
                              ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                              : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {isPos ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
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
          </div>
        </div>
      </div>

      {/* Send Preview Sheet */}
      <BottomSheet open={sendOpen} onClose={() => setSendOpen(false)} title={t.wallet.sendPreviewTitle}>
        <form onSubmit={handleSendSubmit} className="space-y-4">
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{t.wallet.sendPreviewNote}</span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              {t.wallet.tabAssets}
            </label>
            <div className="grid grid-cols-4 gap-2">
              {assets.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSendSymbol(a.symbol)}
                  className={`min-h-[44px] rounded-xl text-xs font-semibold border transition-colors ${
                    sendSymbol === a.symbol
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {a.symbol}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              {t.wallet.sendRecipientLabel}
            </label>
            <input
              type="text"
              dir="ltr"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder={t.wallet.sendRecipientPlaceholder}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              {t.wallet.sendAmountLabel}
            </label>
            <input
              type="number"
              dir="ltr"
              step="any"
              min="0"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="25.00"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {sendError && <p className="text-xs text-rose-500 font-medium">{sendError}</p>}

          <button
            type="submit"
            disabled={isSending}
            className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-bold text-sm hover:from-amber-400 hover:to-yellow-400 disabled:opacity-60 transition-colors"
          >
            {isSending ? t.common.loading : t.wallet.sendSubmit}
          </button>
        </form>
      </BottomSheet>

      {/* Receive Preview Sheet */}
      <BottomSheet
        open={receiveOpen}
        onClose={() => setReceiveOpen(false)}
        title={t.wallet.receivePreviewTitle}
      >
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="w-11 h-11 rounded-2xl bg-blue-500/12 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <QrCode className="w-5 h-5" />
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {t.wallet.receiveInstruction}
          </p>
          <QrPlaceholder value={DEMO_WALLET_ADDRESS_FULL} size={172} />
          <div
            dir="ltr"
            className="w-full p-3 rounded-xl bg-slate-100 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 font-mono-num text-xs break-all text-slate-700 dark:text-slate-300"
          >
            {DEMO_WALLET_ADDRESS_FULL}
          </div>
          <button
            type="button"
            onClick={handleCopyAddress}
            className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? t.common.copied : t.common.copy}</span>
          </button>
        </div>
      </BottomSheet>

      {/* Asset Detail Sheet */}
      <BottomSheet
        open={Boolean(selectedAsset)}
        onClose={() => setSelectedAsset(null)}
        title={selectedAsset ? `${selectedAsset.symbol} · ${t.wallet.assetDetails}` : ''}
      >
        {selectedAsset && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold tabular-nums" dir="ltr">
                  {formatNum(selectedAsset.demoBalance, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  {selectedAsset.symbol}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.wallet.assetsMeta[selectedAsset.nameKey]}
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {t.common.demoBadge}
              </span>
            </div>

            <Sparkline data={selectedAsset.sparkline} color="emerald" height={64} width={320} className="w-full h-16" />

            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">{t.wallet.network}</span>
                <span className="font-medium">{t.wallet.assetsMeta[selectedAsset.networkKey]}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">{t.wallet.rateUsd}</span>
                <span className="font-mono-num" dir="ltr">
                  ${selectedAsset.usdRate.toFixed(4)}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#081024] flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <Info className="w-4 h-4 shrink-0 text-blue-500" />
              <span>{t.brand.simulationTag}</span>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
