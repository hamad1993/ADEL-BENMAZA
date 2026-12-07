import React from 'react';
import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';

export const LoadingState: React.FC<{ message?: string }> = ({ message }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <Loader2 className="w-7 h-7 text-blue-500 animate-spin mb-3" />
      <p className="text-sm text-slate-600 dark:text-slate-400">{message ?? t.common.loading}</p>
    </div>
  );
};

export const EmptyState: React.FC<{ title?: string; subtitle?: string }> = ({
  title,
  subtitle,
}) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
      <div className="w-11 h-11 rounded-2xl bg-slate-200/70 dark:bg-slate-800 flex items-center justify-center mb-3 text-slate-500 dark:text-slate-400">
        <Inbox className="w-5 h-5" />
      </div>
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
        {title ?? t.common.emptyTitle}
      </p>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
        {subtitle ?? t.common.emptySubtitle}
      </p>
    </div>
  );
};

export const ErrorState: React.FC<{ message?: string; onRetry?: () => void }> = ({
  message,
  onRetry,
}) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center py-10 px-4 text-center rounded-2xl border border-rose-500/25 bg-rose-500/5">
      <AlertCircle className="w-7 h-7 text-rose-500 mb-2.5" />
      <p className="text-sm text-slate-800 dark:text-slate-200 mb-3">
        {message ?? t.common.errorSimulated}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{t.common.retry}</span>
        </button>
      )}
    </div>
  );
};
