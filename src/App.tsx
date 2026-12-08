import React, { Suspense, lazy, useEffect } from 'react';
import { Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { MilevLogo } from './components/ui/MilevLogo';
import { PWAUpdateBanner } from './components/ui/PWAInstallPrompt';
import { LoadingState } from './components/ui/StateViews';
import { AppProvider, useApp } from './contexts/AppContext';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { AppShell } from './layouts/AppShell';
import { WelcomeAuthScreen } from './pages/WelcomeAuthScreen';
import { initFirebaseAnalytics } from './services/firebase';

const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })));
const WalletPage = lazy(() => import('./pages/WalletPage').then((m) => ({ default: m.WalletPage })));
const ExplorePage = lazy(() => import('./pages/ExplorePage').then((m) => ({ default: m.ExplorePage })));
const ActivityPage = lazy(() =>
  import('./pages/ActivityPage').then((m) => ({ default: m.ActivityPage }))
);
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const RewardsPage = lazy(() => import('./pages/RewardsPage').then((m) => ({ default: m.RewardsPage })));
const MarketplacePage = lazy(() =>
  import('./pages/MarketplacePage').then((m) => ({ default: m.MarketplacePage }))
);
const ExchangePage = lazy(() =>
  import('./pages/ExchangePage').then((m) => ({ default: m.ExchangePage }))
);
const CommunityPage = lazy(() =>
  import('./pages/CommunityPage').then((m) => ({ default: m.CommunityPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);

const RouteView: React.FC = () => {
  const { route } = useApp();

  switch (route) {
    case 'home':
      return <HomePage />;
    case 'wallet':
      return <WalletPage />;
    case 'explore':
      return <ExplorePage />;
    case 'activity':
      return <ActivityPage />;
    case 'profile':
      return <ProfilePage />;
    case 'rewards':
      return <RewardsPage />;
    case 'marketplace':
      return <MarketplacePage />;
    case 'exchange':
      return <ExchangePage />;
    case 'community':
      return <CommunityPage />;
    case 'settings':
      return <SettingsPage />;
    case 'notifications':
      return <NotificationsPage />;
    default:
      return <HomePage />;
  }
};

const RootGate: React.FC = () => {
  const { backendAuthStatus, retryBackendAuth, t } = useApp();
  const isOnline = useOnlineStatus();

  if (backendAuthStatus === 'loading') {
    return (
      <div className="min-h-[var(--tg-viewport-height)] bg-[#F4F7FC] dark:bg-[#060D1E] text-[#0B132B] dark:text-slate-50 flex flex-col items-center justify-center p-6 text-center gap-4">
        <MilevLogo size="lg" />
        <div className="space-y-1">
          <div className="text-lg font-bold tracking-tight">{t.brand.name}</div>
          <div className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
            <span>{t.auth.restoringSession}</span>
          </div>
        </div>
      </div>
    );
  }

  if (!isOnline && (backendAuthStatus === 'unauthenticated' || backendAuthStatus === 'error')) {
    return (
      <div className="min-h-[var(--tg-viewport-height)] bg-[#F4F7FC] dark:bg-[#060D1E] text-[#0B132B] dark:text-slate-50 flex flex-col items-center justify-center p-6 text-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
          <WifiOff className="w-7 h-7" />
        </div>
        <div className="max-w-sm space-y-1.5">
          <h1 className="text-lg font-bold tracking-tight">{t.pwa.offlineGateTitle}</h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {t.pwa.offlineGateDesc}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void retryBackendAuth()}
          className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{t.pwa.offlineRetry}</span>
        </button>
      </div>
    );
  }

  if (
    backendAuthStatus === 'email_unverified' ||
    backendAuthStatus === 'unauthenticated' ||
    backendAuthStatus === 'error'
  ) {
    return <WelcomeAuthScreen />;
  }

  return (
    <AppShell>
      <Suspense fallback={<LoadingState />}>
        <RouteView />
      </Suspense>
    </AppShell>
  );
};

export default function App() {
  useEffect(() => {
    void initFirebaseAnalytics();
  }, []);

  return (
    <AppProvider>
      <RootGate />
      <PWAUpdateBanner />
    </AppProvider>
  );
}
