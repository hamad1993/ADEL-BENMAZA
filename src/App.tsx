import React, { Suspense, lazy, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { MilevLogo } from './components/ui/MilevLogo';
import { LoadingState } from './components/ui/StateViews';
import { AppProvider, useApp } from './contexts/AppContext';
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
  const { backendAuthStatus, t } = useApp();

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

  if (backendAuthStatus === 'unauthenticated' || backendAuthStatus === 'error') {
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
    </AppProvider>
  );
}
