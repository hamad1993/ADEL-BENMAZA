import React from 'react';
import {
  BatteryCharging,
  Bell,
  ExternalLink,
  EyeOff,
  Globe,
  Monitor,
  Moon,
  RotateCcw,
  Send,
  Smartphone,
  Sun,
  Volume2,
} from 'lucide-react';
import { PWAInstallButton } from '../components/ui/PWAInstallPrompt';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { useApp } from '../contexts/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useTranslation } from '../hooks/useTranslation';
import { LANGUAGE_OPTIONS } from '../localization';
import type { ThemePreference } from '../types';

export const SettingsPage: React.FC = () => {
  const { settings, setTheme, setLanguage, toggleSetting, resetDemoState, telegramChannelUrl } =
    useApp();
  const { isInstallable, isInstalled, isIOS } = usePWAInstall();
  const { t } = useTranslation();

  const themes: {
    id: ThemePreference;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    previewClass: string;
  }[] = [
    {
      id: 'light',
      label: t.settings.themes.light,
      icon: Sun,
      previewClass: 'bg-slate-100 border-slate-300 text-slate-900',
    },
    {
      id: 'dark',
      label: t.settings.themes.dark,
      icon: Moon,
      previewClass: 'bg-[#08132B] border-blue-500/40 text-white',
    },
    {
      id: 'auto',
      label: t.settings.themes.auto,
      icon: Monitor,
      previewClass: 'bg-gradient-to-br from-slate-100 via-blue-950 to-[#060D1E] border-amber-400/40 text-white',
    },
  ];

  return (
    <div>
      <ScreenHeader title={t.settings.title} showBack rightAction="none" />

      <div className="p-4 lg:p-6 space-y-5">
        {/* Appearance Selector */}
        <section className="rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t.settings.appearance}
          </h2>
          <div className="grid grid-cols-3 gap-3">
            {themes.map((item) => {
              const Icon = item.icon;
              const active = settings.theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTheme(item.id)}
                  className={`p-3 rounded-2xl border text-center transition-all ${
                    active
                      ? 'border-blue-600 ring-2 ring-blue-500/25 bg-blue-500/5'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div
                    className={`h-14 rounded-xl border mb-2.5 flex items-center justify-center ${item.previewClass}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Language Selection (Arabic RTL, English, French) */}
        <section className="rounded-3xl p-5 bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-blue-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.settings.language}
            </h2>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {LANGUAGE_OPTIONS.map((lang) => {
              const active = settings.language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  className={`min-h-[48px] px-3 py-2 rounded-2xl border text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-slate-50 dark:bg-[#081024] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {lang.nativeLabel}
                </button>
              );
            })}
          </div>
        </section>

        {/* Preference Toggles */}
        <section className="rounded-3xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          <ToggleRow
            icon={Bell}
            iconClass="bg-orange-500/12 text-orange-500"
            label={t.settings.notifications}
            checked={settings.notificationsEnabled}
            onToggle={() => toggleSetting('notificationsEnabled')}
          />
          <ToggleRow
            icon={Volume2}
            iconClass="bg-blue-500/12 text-blue-500"
            label={t.settings.sound}
            checked={settings.soundEnabled}
            onToggle={() => toggleSetting('soundEnabled')}
          />
          <ToggleRow
            icon={BatteryCharging}
            iconClass="bg-purple-500/12 text-purple-500"
            label={t.settings.batterySaver}
            description={t.settings.batterySaverDesc}
            checked={settings.batterySaver}
            onToggle={() => toggleSetting('batterySaver')}
          />
          <ToggleRow
            icon={EyeOff}
            iconClass="bg-emerald-500/12 text-emerald-500"
            label={t.settings.hideBalances}
            checked={settings.hideBalances}
            onToggle={() => toggleSetting('hideBalances')}
          />
        </section>

        {/* PWA Install & Official Telegram Channel */}
        {(isInstalled || isInstallable || isIOS || telegramChannelUrl) && (
          <section className="rounded-3xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {(isInstalled || isInstallable || isIOS) && (
              <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white">
                      {t.settings.appInstallTitle}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      {t.settings.appInstallDesc}
                    </p>
                  </div>
                </div>
                <PWAInstallButton variant="settings" />
              </div>
            )}

            {telegramChannelUrl && (
              <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <Send className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white">
                      {t.settings.telegramChannelTitle}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      {t.settings.telegramChannelDesc}
                    </p>
                  </div>
                </div>
                <a
                  href={telegramChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>{t.settings.openChannel}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </section>
        )}

        {/* Reset Demo State */}
        <button
          type="button"
          onClick={resetDemoState}
          className="w-full min-h-[48px] rounded-2xl border border-rose-500/30 bg-rose-500/8 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
          <span>{t.settings.resetDemo}</span>
        </button>

        <div className="text-center text-xs text-slate-500 dark:text-slate-400 pt-1">
          {t.settings.version}
        </div>
      </div>
    </div>
  );
};

interface ToggleRowProps {
  icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
  label: string;
  description?: string;
  checked: boolean;
  onToggle: () => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  icon: Icon,
  iconClass,
  label,
  description,
  checked,
  onToggle,
}) => (
  <button
    type="button"
    onClick={onToggle}
    className="w-full px-4 py-3.5 min-h-[58px] flex items-center justify-between gap-3 text-start"
    role="switch"
    aria-checked={checked}
  >
    <div className="flex items-start gap-3 min-w-0">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconClass}`}>
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0">
        <div className="text-sm font-medium text-slate-900 dark:text-white">{label}</div>
        {description && (
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            {description}
          </div>
        )}
      </div>
    </div>

    <span
      className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
        checked ? 'bg-blue-600 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
      }`}
    >
      <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
    </span>
  </button>
);
