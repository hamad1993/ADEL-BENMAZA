import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { BRAND_ASSETS } from '../assets/brandAssets';
import { dictionaries, getDirection } from '../localization';
import type { TranslationSchema } from '../localization/en';
import {
  apiClient,
  ApiClientError,
  setIdTokenProvider,
  setMemoryCsrfToken,
  type BackendActivityItem,
  type BackendAuthResponse,
  type BackendCommunityPost,
} from '../services/apiClient';
import {
  buildVerifiedTelegramAuth,
  resolveDevDemoTransition,
  resolveFirebaseSessionSync,
  resolveInitialSessionRestore,
  resolveTelegramSignIn,
} from '../services/authState';
import {
  getCurrentFirebaseIdToken,
  mapFirebaseAuthError,
  refreshCurrentFirebaseUser,
  registerWithEmailFirebase,
  resendVerificationEmailFirebase,
  resolveGoogleRedirectResult,
  resolveTelegramChannelUrl,
  sendPasswordResetFirebase,
  signInWithEmailFirebase,
  signInWithGoogleFirebase,
  signOutFirebase,
  subscribeFirebaseIdToken,
} from '../services/firebase';
import {
  INITIAL_ACHIEVEMENTS,
  INITIAL_ASSETS,
  INITIAL_GROUPS,
  INITIAL_NOTIFICATIONS,
  INITIAL_POSTS,
  INITIAL_TASKS,
  INITIAL_TRANSACTIONS,
} from '../services/mockData';
import {
  applyTelegramChromeColors,
  getTelegramAuthContext,
  getTelegramColorScheme,
  getTelegramWebApp,
  initTelegramWebApp,
  playInteractionSound,
  syncTelegramViewportVars,
  triggerHaptic,
} from '../services/telegram';
import type {
  Achievement,
  AppNotification,
  AppRoute,
  AppSettings,
  BackendAuthStatus,
  CommunityGroup,
  CommunityPost,
  Language,
  MainTab,
  NavigateOptions,
  ResolvedTheme,
  RewardTask,
  TelegramAuthState,
  ThemePreference,
  WalletAsset,
  WalletTransaction,
} from '../types';

const SETTINGS_STORAGE_KEY = 'milev_phase1_settings_v1';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  language: 'en',
  notificationsEnabled: true,
  soundEnabled: false,
  batterySaver: false,
  hideBalances: false,
};

function loadInitialSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function mapActivityItem(item: BackendActivityItem): WalletTransaction {
  return {
    id: item.id,
    type: item.eventType,
    titleKey: item.titleKey,
    counterparty: item.counterparty,
    counterpartyKey: item.counterpartyKey ?? undefined,
    taskPlatform: item.taskPlatform ?? undefined,
    amount: item.amount,
    symbol: item.symbol,
    timestampKey: item.createdAt,
    status: item.status === 'demo_pending' ? 'demo_pending' : 'demo_completed',
  };
}

function mapCommunityPost(post: BackendCommunityPost): CommunityPost {
  return {
    id: post.id,
    authorName: post.authorName,
    authorHandle: post.authorHandle,
    authorVerified: post.authorVerified,
    authorRoleKey: post.authorRoleKey,
    timestampKey: post.createdAt,
    content: post.content,
    contentKey: post.contentKey ?? undefined,
    imageUrl: post.contentKey === 'official1' ? BRAND_ASSETS.communityBanner : undefined,
    likes: post.likesCount,
    likedByMe: post.likedByMe,
    shares: post.sharesCount,
    comments: post.comments.map((c) => ({
      id: c.id,
      authorName: c.authorName,
      authorHandle: c.authorHandle,
      text: c.text,
      textKey: c.textKey ?? undefined,
      timestampKey: c.createdAt,
    })),
  };
}

const MAIN_TABS: MainTab[] = ['home', 'wallet', 'explore', 'activity', 'profile'];

interface AppContextValue {
  route: AppRoute;
  activeTab: MainTab;
  isSubRoute: boolean;
  navigate: (nextRoute: AppRoute, options?: NavigateOptions) => void;
  goBack: () => void;
  pendingWalletAction: 'send' | 'receive' | null;
  clearPendingWalletAction: () => void;
  pendingExploreSection: 'modules' | 'roadmap' | null;
  clearPendingExploreSection: () => void;

  settings: AppSettings;
  resolvedTheme: ResolvedTheme;
  direction: 'rtl' | 'ltr';
  t: TranslationSchema;
  setTheme: (theme: ThemePreference) => void;
  setLanguage: (lang: Language) => void;
  toggleSetting: (key: 'notificationsEnabled' | 'soundEnabled' | 'batterySaver' | 'hideBalances') => void;
  resetDemoState: () => void;

  telegramAuth: TelegramAuthState;
  firebaseUser: FirebaseUser | null;
  telegramChannelUrl: string | null;
  backendAuthStatus: BackendAuthStatus;
  backendError: string | null;

  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<{ verificationSent: boolean }>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerification: () => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<void>;
  linkLegacyAccount: (payload: {
    recoveryCode?: string;
    telegramInitData?: string;
  }) => Promise<{ linked: boolean; alreadyLinked: boolean; milevBalance: number }>;

  authenticateWithTelegram: () => Promise<void>;
  retryBackendAuth: () => Promise<void>;
  enterDevDemoMode: () => void;
  exitDevDemoMode: () => void;
  logoutSession: () => Promise<void>;

  assets: WalletAsset[];
  transactions: WalletTransaction[];
  tasks: RewardTask[];
  achievements: Achievement[];
  posts: CommunityPost[];
  groups: CommunityGroup[];
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  dailyClaimed: boolean;
  xp: number;
  referralCode: string;
  referredByUserId: string | null;
  totalReferrals: number;

  toastMessage: string | null;
  showToast: (msg: string, isAlert?: boolean) => void;

  claimDailyBonus: () => void;
  completeTask: (taskId: string) => void;
  applyReferralCode: (code: string) => Promise<{ ok: boolean; alreadyApplied?: boolean; error?: string }>;
  sendMilevTransfer: (
    symbol: string,
    recipient: string,
    amount: number
  ) => Promise<{ ok: boolean; error?: string }>;
  simulateSend: (symbol: string, recipient: string, amount: number) => boolean;
  simulateSwap: (fromSymbol: string, toSymbol: string, fromAmount: number, toAmount: number) => void;
  simulateMarketplaceOrder: (itemTitle: string, priceMilev: number) => boolean;
  togglePostLike: (postId: string) => void;
  addPostComment: (postId: string, text: string) => void;
  createCommunityPost: (text: string) => void;
  toggleJoinGroup: (groupId: string) => void;
  markAllNotificationsRead: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [routeStack, setRouteStack] = useState<AppRoute[]>(['home']);
  const [systemScheme, setSystemScheme] = useState<ResolvedTheme>(() => getTelegramColorScheme());
  const [telegramAuth, setTelegramAuth] = useState<TelegramAuthState>(() => getTelegramAuthContext());
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [backendAuthStatus, setBackendAuthStatus] = useState<BackendAuthStatus>('loading');
  const [backendError, setBackendError] = useState<string | null>(null);

  const [assets, setAssets] = useState<WalletAsset[]>(INITIAL_ASSETS);
  const [transactions, setTransactions] = useState<WalletTransaction[]>(INITIAL_TRANSACTIONS);
  const [tasks, setTasks] = useState<RewardTask[]>(INITIAL_TASKS);
  const [achievements, setAchievements] = useState<Achievement[]>(INITIAL_ACHIEVEMENTS);
  const [posts, setPosts] = useState<CommunityPost[]>(INITIAL_POSTS);
  const [groups, setGroups] = useState<CommunityGroup[]>(INITIAL_GROUPS);
  const [notifications, setNotifications] = useState<AppNotification[]>(INITIAL_NOTIFICATIONS);
  const [dailyClaimed, setDailyClaimed] = useState(false);
  const [xp, setXp] = useState(320);
  const [referralCode, setReferralCode] = useState('MILEV-PIONEER-24');
  const [referredByUserId, setReferredByUserId] = useState<string | null>(null);
  const [totalReferrals, setTotalReferrals] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pendingWalletAction, setPendingWalletAction] = useState<'send' | 'receive' | null>(null);
  const [pendingExploreSection, setPendingExploreSection] = useState<'modules' | 'roadmap' | null>(
    null
  );

  const backendAuthStatusRef = useRef<BackendAuthStatus>(backendAuthStatus);
  backendAuthStatusRef.current = backendAuthStatus;
  const languageRef = useRef<Language>(settings.language);
  languageRef.current = settings.language;

  const telegramChannelUrl = useMemo(() => resolveTelegramChannelUrl(), []);

  const route = routeStack[routeStack.length - 1] ?? 'home';
  const isSubRoute = !MAIN_TABS.includes(route as MainTab);

  const activeTab: MainTab = useMemo(() => {
    for (let i = routeStack.length - 1; i >= 0; i--) {
      const r = routeStack[i];
      if (MAIN_TABS.includes(r as MainTab)) {
        return r as MainTab;
      }
    }
    return 'home';
  }, [routeStack]);

  const resolvedTheme: ResolvedTheme = settings.theme === 'auto' ? systemScheme : settings.theme;
  const direction = getDirection(settings.language);
  const t = dictionaries[settings.language];

  const showToast = useCallback(
    (msg: string, isAlert = false) => {
      if (isAlert && !settings.notificationsEnabled) return;
      setToastMessage(msg);
    },
    [settings.notificationsEnabled]
  );

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const updateAuthoritativeMilevBalance = useCallback((balanceAmount: number) => {
    setAssets((prev) =>
      prev.map((a) =>
        a.symbol === 'MILEV' ? { ...a, demoBalance: Number(balanceAmount.toFixed(2)) } : a
      )
    );
  }, []);

  const applyAuthenticatedState = useCallback(
    async (auth: BackendAuthResponse) => {
      setMemoryCsrfToken(auth.csrfToken);
      setTelegramAuth(
        buildVerifiedTelegramAuth(auth, Boolean(getTelegramWebApp()?.initData))
      );

      setSettings({
        theme: auth.preferences.theme,
        language: auth.preferences.language,
        notificationsEnabled: auth.preferences.notificationsEnabled,
        soundEnabled: auth.preferences.soundEnabled,
        batterySaver: auth.preferences.batterySaver,
        hideBalances: auth.preferences.hideBalances,
      });

      const [userMeRes, activityRes, rewardsRes, communityRes, referralsRes, notificationsRes] =
        await Promise.all([
          apiClient.getUserMe().catch(() => null),
          apiClient.getActivity(),
          apiClient.getRewardsProgress(),
          apiClient.getCommunityPosts(),
          apiClient.getReferralSummary().catch(() => null),
          apiClient.getNotifications().catch(() => null),
        ]);

      const authoritativeBalance =
        userMeRes?.summary?.milevBalance ?? auth.summary?.milevBalance;
      if (typeof authoritativeBalance === 'number') {
        updateAuthoritativeMilevBalance(authoritativeBalance);
      }

      if (referralsRes?.summary) {
        setReferralCode(referralsRes.summary.referralCode);
        setReferredByUserId(referralsRes.summary.referredByUserId);
        setTotalReferrals(referralsRes.summary.totalReferrals);
      } else if (userMeRes?.summary?.referralCode) {
        setReferralCode(userMeRes.summary.referralCode);
      }

      setTransactions(activityRes.items.map(mapActivityItem));
      setXp(rewardsRes.progress.xp);
      setDailyClaimed(rewardsRes.progress.dailyClaimed);
      setTasks(
        INITIAL_TASKS.map((task) => ({
          ...task,
          completed: rewardsRes.progress.completedTaskIds.includes(task.id),
        }))
      );
      if (rewardsRes.progress.achievements.length > 0) {
        setAchievements(rewardsRes.progress.achievements);
      }
      if (communityRes.posts.length > 0) {
        setPosts(communityRes.posts.map(mapCommunityPost));
      }
      if (notificationsRes?.items) {
        setNotifications(
          notificationsRes.items.map((item) => ({
            id: item.id,
            titleKey: item.titleKey,
            bodyKey: item.bodyKey,
            timestampKey: item.createdAt,
            read: item.read,
            category: item.category,
          }))
        );
      }

      setBackendAuthStatus('authenticated');
      setBackendError(null);
    },
    [updateAuthoritativeMilevBalance]
  );

  const syncSignedInFirebaseUser = useCallback(
    async (user: FirebaseUser) => {
      setBackendAuthStatus('loading');
      setBackendError(null);

      const syncResult = await resolveFirebaseSessionSync(
        { syncFirebaseSession: apiClient.syncFirebaseSession },
        {
          emailVerified: user.emailVerified,
          providerId: user.providerData[0]?.providerId ?? null,
        },
        getTelegramAuthContext()
      );

      if (syncResult.status === 'email_unverified') {
        setMemoryCsrfToken(null);
        setBackendAuthStatus('email_unverified');
        setBackendError(null);
        return;
      }

      if (syncResult.status === 'authenticated' && syncResult.auth) {
        try {
          await applyAuthenticatedState(syncResult.auth);
          return;
        } catch (loadErr) {
          setMemoryCsrfToken(null);
          setBackendAuthStatus('error');
          setBackendError(
            loadErr instanceof Error ? loadErr.message : 'Failed to load user workspace.'
          );
          return;
        }
      }

      setMemoryCsrfToken(null);
      setTelegramAuth(syncResult.telegramAuth);
      setBackendAuthStatus(syncResult.status);
      setBackendError(syncResult.error);
    },
    [applyAuthenticatedState]
  );

  const hydrateLegacyOrUnauthenticated = useCallback(async () => {
    setBackendAuthStatus('loading');
    setBackendError(null);

    const restored = await resolveInitialSessionRestore(
      { getAuthMe: apiClient.getAuthMe },
      getTelegramAuthContext()
    );

    if (restored.status === 'authenticated' && restored.auth) {
      try {
        await applyAuthenticatedState(restored.auth);
        return;
      } catch (loadErr) {
        setBackendAuthStatus('error');
        setBackendError(
          loadErr instanceof Error ? loadErr.message : 'Failed to load user workspace.'
        );
        return;
      }
    }

    setMemoryCsrfToken(null);
    setTelegramAuth(restored.telegramAuth);
    setBackendAuthStatus(restored.status);
    setBackendError(restored.error);
  }, [applyAuthenticatedState]);

  const retryBackendAuth = useCallback(async () => {
    if (firebaseUser) {
      await syncSignedInFirebaseUser(firebaseUser);
      return;
    }
    await hydrateLegacyOrUnauthenticated();
  }, [firebaseUser, syncSignedInFirebaseUser, hydrateLegacyOrUnauthenticated]);

  const signInWithGoogle = useCallback(async () => {
    setBackendError(null);
    try {
      const result = await signInWithGoogleFirebase();
      if (result.user) {
        setFirebaseUser(result.user);
        await syncSignedInFirebaseUser(result.user);
      }
    } catch (err) {
      const msg = mapFirebaseAuthError(err, languageRef.current);
      setBackendError(msg);
      throw new Error(msg);
    }
  }, [syncSignedInFirebaseUser]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      setBackendError(null);
      try {
        const user = await signInWithEmailFirebase(email, password);
        setFirebaseUser(user);
        await syncSignedInFirebaseUser(user);
      } catch (err) {
        const msg = mapFirebaseAuthError(err, languageRef.current);
        setBackendError(msg);
        throw new Error(msg);
      }
    },
    [syncSignedInFirebaseUser]
  );

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName?: string) => {
      setBackendError(null);
      try {
        const result = await registerWithEmailFirebase(email, password, displayName);
        setFirebaseUser(result.user);
        await syncSignedInFirebaseUser(result.user);
        return { verificationSent: result.verificationSent };
      } catch (err) {
        const msg = mapFirebaseAuthError(err, languageRef.current);
        setBackendError(msg);
        throw new Error(msg);
      }
    },
    [syncSignedInFirebaseUser]
  );

  const resendVerificationEmail = useCallback(async () => {
    try {
      await resendVerificationEmailFirebase();
    } catch (err) {
      const msg = mapFirebaseAuthError(err, languageRef.current);
      throw new Error(msg);
    }
  }, []);

  const refreshEmailVerification = useCallback(async (): Promise<boolean> => {
    const refreshed = await refreshCurrentFirebaseUser();
    if (!refreshed) return false;
    setFirebaseUser(refreshed);
    if (refreshed.emailVerified) {
      await syncSignedInFirebaseUser(refreshed);
      return true;
    }
    return false;
  }, [syncSignedInFirebaseUser]);

  const sendPasswordReset = useCallback(async (email: string) => {
    try {
      await sendPasswordResetFirebase(email);
    } catch (err) {
      const msg = mapFirebaseAuthError(err, languageRef.current);
      throw new Error(msg);
    }
  }, []);

  const linkLegacyAccount = useCallback(
    async (payload: { recoveryCode?: string; telegramInitData?: string }) => {
      const result = await apiClient.linkLegacyAccount(payload);
      updateAuthoritativeMilevBalance(result.milevBalance);
      const [activityRes, rewardsRes] = await Promise.all([
        apiClient.getActivity().catch(() => null),
        apiClient.getRewardsProgress().catch(() => null),
      ]);
      if (activityRes?.items) {
        setTransactions(activityRes.items.map(mapActivityItem));
      }
      if (rewardsRes?.progress) {
        setXp(rewardsRes.progress.xp);
        setDailyClaimed(rewardsRes.progress.dailyClaimed);
      }
      setTelegramAuth((prev) => ({
        ...prev,
        displayUser: {
          ...prev.displayUser,
          telegramLinked: Boolean(result.user.telegramUserId),
          legacyLinkedAt: result.user.legacyLinkedAt,
        },
      }));
      return {
        linked: result.linked,
        alreadyLinked: result.alreadyLinked,
        milevBalance: result.milevBalance,
      };
    },
    [updateAuthoritativeMilevBalance]
  );

  const authenticateWithTelegram = useCallback(async () => {
    const wa = getTelegramWebApp();
    const rawInitData = wa?.initData?.trim() || '';

    setBackendAuthStatus('loading');
    setBackendError(null);

    const signInResult = await resolveTelegramSignIn(
      { authTelegram: apiClient.authTelegram },
      rawInitData,
      getTelegramAuthContext()
    );

    if (signInResult.status === 'authenticated' && signInResult.auth) {
      try {
        await applyAuthenticatedState(signInResult.auth);
        setRouteStack(['home']);
        if (typeof window !== 'undefined') {
          window.history.replaceState({ milevStack: ['home'] }, '');
        }
        return;
      } catch (loadErr) {
        setMemoryCsrfToken(null);
        setBackendAuthStatus('error');
        setBackendError(
          loadErr instanceof Error ? loadErr.message : 'Failed to load user workspace.'
        );
        return;
      }
    }

    setMemoryCsrfToken(null);
    setTelegramAuth(signInResult.telegramAuth);
    setBackendAuthStatus(signInResult.status);
    setBackendError(signInResult.error);
  }, [applyAuthenticatedState]);

  const enterDevDemoMode = useCallback(() => {
    const transition = resolveDevDemoTransition(import.meta.env.DEV, getTelegramAuthContext());
    if (!transition.allowed) return;
    setMemoryCsrfToken(null);
    setTelegramAuth(transition.telegramAuth);
    setBackendError(null);
    setBackendAuthStatus(transition.status);
    setRouteStack(['home']);
  }, []);

  const exitDevDemoMode = useCallback(() => {
    setMemoryCsrfToken(null);
    setTelegramAuth(getTelegramAuthContext());
    setBackendError(null);
    setBackendAuthStatus('unauthenticated');
    setRouteStack(['home']);
    if (typeof window !== 'undefined') {
      window.history.replaceState({ milevStack: ['home'] }, '');
    }
  }, []);

  // Register Firebase Bearer token provider & subscribe to Firebase Auth lifecycle
  useEffect(() => {
    setIdTokenProvider((forceRefresh) => getCurrentFirebaseIdToken(Boolean(forceRefresh)));

    let cancelled = false;
    void resolveGoogleRedirectResult();

    const unsubscribe = subscribeFirebaseIdToken((fbUser) => {
      if (cancelled) return;
      setFirebaseUser(fbUser);

      if (fbUser) {
        void syncSignedInFirebaseUser(fbUser);
      } else if (backendAuthStatusRef.current !== 'dev_demo_fallback') {
        void hydrateLegacyOrUnauthenticated();
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
      setIdTokenProvider(null);
    };
  }, [syncSignedInFirebaseUser, hydrateLegacyOrUnauthenticated]);

  // Initialize Telegram SDK display helpers (viewport/theme chrome only when inside Telegram)
  useEffect(() => {
    initTelegramWebApp();

    const wa = getTelegramWebApp();
    const handleViewport = () => syncTelegramViewportVars();
    const handleTheme = () => setSystemScheme(getTelegramColorScheme());

    wa?.onEvent?.('viewportChanged', handleViewport);
    wa?.onEvent?.('themeChanged', handleTheme);
    window.addEventListener('resize', handleViewport);

    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
    const handleMedia = () => {
      if (!wa?.colorScheme) {
        setSystemScheme(mediaQuery.matches ? 'dark' : 'light');
      }
    };
    mediaQuery?.addEventListener?.('change', handleMedia);

    return () => {
      wa?.offEvent?.('viewportChanged', handleViewport);
      wa?.offEvent?.('themeChanged', handleTheme);
      window.removeEventListener('resize', handleViewport);
      mediaQuery?.removeEventListener?.('change', handleMedia);
    };
  }, []);

  // Synchronize browser history & Android system back button with routeStack
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.history.state || !Array.isArray(window.history.state.milevStack)) {
      window.history.replaceState({ milevStack: ['home'] }, '');
    }

    const handlePopState = (event: PopStateEvent) => {
      const stack = event.state?.milevStack as AppRoute[] | undefined;
      if (Array.isArray(stack) && stack.length > 0) {
        setRouteStack(stack);
      } else {
        setRouteStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : ['home']));
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Persist settings and sync document root classes (theme, RTL/LTR, battery saver)
  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota issues
    }

    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    root.lang = settings.language;
    root.dir = direction;

    if (settings.batterySaver) {
      root.classList.add('battery-saver');
    } else {
      root.classList.remove('battery-saver');
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolvedTheme === 'dark' ? '#060D1E' : '#F4F7FC');
    }

    applyTelegramChromeColors(resolvedTheme);
  }, [settings, resolvedTheme, direction]);

  const navigate = useCallback(
    (nextRoute: AppRoute, options?: NavigateOptions) => {
      if (!settings.batterySaver) {
        triggerHaptic('tap');
      }
      if (settings.soundEnabled) {
        playInteractionSound('tap');
      }

      if (options?.walletAction) {
        setPendingWalletAction(options.walletAction);
      }
      if (options?.exploreSection) {
        setPendingExploreSection(options.exploreSection);
      }

      setRouteStack((prev) => {
        const current = prev[prev.length - 1];
        if (current === nextRoute) {
          return prev;
        }
        const nextStack: AppRoute[] = MAIN_TABS.includes(nextRoute as MainTab)
          ? [nextRoute]
          : [...prev, nextRoute];

        if (typeof window !== 'undefined') {
          window.history.pushState({ milevStack: nextStack }, '');
        }
        return nextStack;
      });

      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [settings.batterySaver, settings.soundEnabled]
  );

  const clearPendingWalletAction = useCallback(() => setPendingWalletAction(null), []);
  const clearPendingExploreSection = useCallback(() => setPendingExploreSection(null), []);

  const goBack = useCallback(() => {
    if (settings.soundEnabled) {
      playInteractionSound('tap');
    }
    setRouteStack((prev) => {
      if (prev.length <= 1) return ['home'];
      const next = prev.slice(0, -1);
      if (typeof window !== 'undefined') {
        window.history.replaceState({ milevStack: next }, '');
      }
      return next;
    });
  }, [settings.soundEnabled]);

  // Sync Telegram BackButton visibility with authenticated sub-routes only
  useEffect(() => {
    const wa = getTelegramWebApp();
    if (!wa?.BackButton) return;
    const isWorkspaceVisible =
      backendAuthStatus === 'authenticated' || backendAuthStatus === 'dev_demo_fallback';
    if (isWorkspaceVisible && isSubRoute) {
      wa.BackButton.show();
      wa.BackButton.onClick(goBack);
      return () => {
        wa.BackButton?.offClick(goBack);
      };
    } else {
      wa.BackButton.hide();
    }
  }, [backendAuthStatus, isSubRoute, goBack]);

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiClientError && err.status === 401) {
        const expiredMsg = dictionaries[settings.language].auth.sessionExpired;
        setMemoryCsrfToken(null);
        setTelegramAuth(getTelegramAuthContext());
        setBackendAuthStatus('unauthenticated');
        setBackendError(expiredMsg);
        setRouteStack(['home']);
        if (typeof window !== 'undefined') {
          window.history.replaceState({ milevStack: ['home'] }, '');
        }
        showToast(expiredMsg, true);
        return;
      }
      if (err instanceof ApiClientError && err.message) {
        showToast(err.message, true);
        return;
      }
      showToast(dictionaries[settings.language].common.errorSimulated);
    },
    [settings.language, showToast]
  );

  const persistPreferencesPatch = useCallback(
    (patch: Partial<AppSettings>) => {
      if (backendAuthStatus !== 'authenticated') return;
      void apiClient.updatePreferences(patch).catch(handleApiError);
    },
    [backendAuthStatus, handleApiError]
  );

  const setTheme = useCallback(
    (theme: ThemePreference) => {
      setSettings((prev) => ({ ...prev, theme }));
      persistPreferencesPatch({ theme });
    },
    [persistPreferencesPatch]
  );

  const setLanguage = useCallback(
    (language: Language) => {
      setSettings((prev) => ({ ...prev, language }));
      persistPreferencesPatch({ language });
    },
    [persistPreferencesPatch]
  );

  const toggleSetting = useCallback(
    (key: 'notificationsEnabled' | 'soundEnabled' | 'batterySaver' | 'hideBalances') => {
      setSettings((prev) => {
        const nextVal = !prev[key];
        if (key === 'soundEnabled' && nextVal) {
          playInteractionSound('tap');
        } else if (prev.soundEnabled && key !== 'soundEnabled') {
          playInteractionSound('tap');
        }
        persistPreferencesPatch({ [key]: nextVal });
        return { ...prev, [key]: nextVal };
      });
    },
    [persistPreferencesPatch]
  );

  const logoutSession = useCallback(async () => {
    try {
      await apiClient.logout();
    } catch {
      // Non-fatal logout API error
    }
    try {
      await signOutFirebase();
    } catch {
      // Non-fatal Firebase signOut error
    }
    setFirebaseUser(null);
    setMemoryCsrfToken(null);
    setTelegramAuth(getTelegramAuthContext());
    setBackendError(null);
    setBackendAuthStatus('unauthenticated');
    setRouteStack(['home']);
    if (typeof window !== 'undefined') {
      window.history.replaceState({ milevStack: ['home'] }, '');
    }
    showToast(dictionaries[settings.language].common.signedOut);
  }, [settings.language, showToast]);

  const resetDemoState = useCallback(() => {
    setAssets(INITIAL_ASSETS);
    setTransactions(INITIAL_TRANSACTIONS);
    setTasks(INITIAL_TASKS);
    setAchievements(INITIAL_ACHIEVEMENTS);
    setPosts(INITIAL_POSTS);
    setGroups(INITIAL_GROUPS);
    setNotifications(INITIAL_NOTIFICATIONS);
    setDailyClaimed(false);
    setXp(320);
    setSettings(DEFAULT_SETTINGS);
    persistPreferencesPatch(DEFAULT_SETTINGS);
    showToast(dictionaries[settings.language].settings.resetConfirm);
  }, [settings.language, showToast, persistPreferencesPatch]);

  const creditDemoMilev = useCallback((amount: number) => {
    setAssets((prev) =>
      prev.map((a) =>
        a.symbol === 'MILEV' ? { ...a, demoBalance: Number((a.demoBalance + amount).toFixed(2)) } : a
      )
    );
  }, []);

  const claimDailyBonus = useCallback(() => {
    if (dailyClaimed) return;
    if (backendAuthStatus === 'authenticated') {
      void apiClient
        .claimDailyBonus()
        .then((res) => {
          setDailyClaimed(res.progress.dailyClaimed);
          setXp(res.progress.xp);
          if (!res.alreadyClaimed) {
            creditDemoMilev(10);
            if (res.activityEvent) {
              setTransactions((prev) => [mapActivityItem(res.activityEvent!), ...prev]);
            }
            triggerHaptic('success');
            if (settings.soundEnabled) playInteractionSound('success');
          }
        })
        .catch(handleApiError);
      return;
    }

    setDailyClaimed(true);
    creditDemoMilev(10);
    setXp((prev) => prev + 25);
    setTransactions((prev) => [
      {
        id: `tx-${Date.now()}`,
        type: 'reward',
        titleKey: 'reward',
        counterparty: '',
        counterpartyKey: 'dailyCheckIn',
        amount: 10,
        symbol: 'MILEV',
        timestampKey: 'justNow',
        status: 'demo_completed',
      },
      ...prev,
    ]);
    triggerHaptic('success');
    if (settings.soundEnabled) playInteractionSound('success');
  }, [dailyClaimed, backendAuthStatus, creditDemoMilev, settings.soundEnabled, handleApiError]);

  const completeTask = useCallback(
    (taskId: string) => {
      const target = tasks.find((tk) => tk.id === taskId);
      if (!target || target.completed) return;

      if (backendAuthStatus === 'authenticated') {
        void apiClient
          .completeRewardTask(taskId)
          .then((res) => {
            setTasks((prev) =>
              prev.map((tk) => ({
                ...tk,
                completed: res.progress.completedTaskIds.includes(tk.id),
              }))
            );
            setXp(res.progress.xp);
            if (!res.alreadyCompleted) {
              creditDemoMilev(target.rewardAmount);
              if (res.activityEvent) {
                setTransactions((prev) => [mapActivityItem(res.activityEvent!), ...prev]);
              }
              triggerHaptic('success');
              if (settings.soundEnabled) playInteractionSound('success');
            }
          })
          .catch(handleApiError);
        return;
      }

      setTasks((prev) => prev.map((tk) => (tk.id === taskId ? { ...tk, completed: true } : tk)));
      creditDemoMilev(target.rewardAmount);
      setXp((prev) => prev + 20);
      setTransactions((prev) => [
        {
          id: `tx-${Date.now()}`,
          type: 'reward',
          titleKey: 'reward',
          counterparty: '',
          counterpartyKey: 'taskBonus',
          taskPlatform: target.platform.toUpperCase(),
          amount: target.rewardAmount,
          symbol: 'MILEV',
          timestampKey: 'justNow',
          status: 'demo_completed',
        },
        ...prev,
      ]);
      triggerHaptic('success');
      if (settings.soundEnabled) playInteractionSound('success');
    },
    [tasks, backendAuthStatus, creditDemoMilev, settings.soundEnabled, handleApiError]
  );

  const applyReferralCode = useCallback(
    async (code: string): Promise<{ ok: boolean; alreadyApplied?: boolean; error?: string }> => {
      const trimmed = code.trim();
      if (!trimmed) {
        return { ok: false, error: 'Referral code is required.' };
      }

      if (backendAuthStatus !== 'authenticated') {
        return { ok: false, error: 'Sign in with a verified account to apply referral codes.' };
      }

      try {
        const res = await apiClient.applyReferralCode(trimmed);
        updateAuthoritativeMilevBalance(res.balance.milevBalance);
        setXp(res.progress.xp);
        setReferredByUserId(res.referral.referrerUserId);
        triggerHaptic('success');
        if (settings.soundEnabled) playInteractionSound('success');
        return { ok: true, alreadyApplied: res.alreadyApplied };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to apply referral code.';
        return { ok: false, error: message };
      }
    },
    [backendAuthStatus, settings.soundEnabled, updateAuthoritativeMilevBalance]
  );

  const simulateSend = useCallback(
    (symbol: string, recipient: string, amount: number) => {
      const asset = assets.find((a) => a.symbol === symbol);
      if (!asset || amount <= 0 || amount > asset.demoBalance) {
        return false;
      }
      setAssets((prev) =>
        prev.map((a) =>
          a.symbol === symbol ? { ...a, demoBalance: Number((a.demoBalance - amount).toFixed(4)) } : a
        )
      );
      setTransactions((prev) => [
        {
          id: `tx-${Date.now()}`,
          type: 'send',
          titleKey: 'send',
          counterparty: recipient || '@demo_recipient',
          amount: -amount,
          symbol,
          timestampKey: 'justNow',
          status: 'demo_completed',
        },
        ...prev,
      ]);
      triggerHaptic('success');
      if (settings.soundEnabled) playInteractionSound('success');
      return true;
    },
    [assets, settings.soundEnabled]
  );

  const sendMilevTransfer = useCallback(
    async (
      symbol: string,
      recipient: string,
      amount: number
    ): Promise<{ ok: boolean; error?: string }> => {
      if (backendAuthStatus === 'authenticated' && symbol === 'MILEV') {
        try {
          const cleanRecipient = recipient.trim();
          const idempotencyKey =
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `tx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

          const res = await apiClient.transferMilev({
            recipient: cleanRecipient,
            amount,
            idempotencyKey,
          });
          updateAuthoritativeMilevBalance(res.balance.milevBalance);
          if (res.senderEvent) {
            setTransactions((prev) => [mapActivityItem(res.senderEvent), ...prev]);
          }
          triggerHaptic('success');
          if (settings.soundEnabled) playInteractionSound('success');
          return { ok: true };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : dictionaries[settings.language].wallet.invalidAmount,
          };
        }
      }

      const ok = simulateSend(symbol, recipient, amount);
      return ok ? { ok: true } : { ok: false, error: dictionaries[settings.language].wallet.invalidAmount };
    },
    [
      backendAuthStatus,
      settings.language,
      settings.soundEnabled,
      simulateSend,
      updateAuthoritativeMilevBalance,
    ]
  );

  const simulateSwap = useCallback(
    (fromSymbol: string, toSymbol: string, fromAmount: number, toAmount: number) => {
      setAssets((prev) =>
        prev.map((a) => {
          if (a.symbol === fromSymbol) {
            return { ...a, demoBalance: Math.max(0, Number((a.demoBalance - fromAmount).toFixed(4))) };
          }
          if (a.symbol === toSymbol) {
            return { ...a, demoBalance: Number((a.demoBalance + toAmount).toFixed(4)) };
          }
          return a;
        })
      );
      setTransactions((prev) => [
        {
          id: `tx-${Date.now()}`,
          type: 'swap',
          titleKey: 'swap',
          counterparty: `${fromSymbol} → ${toSymbol}`,
          amount: toAmount,
          symbol: toSymbol,
          timestampKey: 'justNow',
          status: 'demo_completed',
        },
        ...prev,
      ]);
      triggerHaptic('success');
      if (settings.soundEnabled) playInteractionSound('success');
    },
    [settings.soundEnabled]
  );

  const simulateMarketplaceOrder = useCallback(
    (itemTitle: string, priceMilev: number) => {
      const milev = assets.find((a) => a.symbol === 'MILEV');
      if (!milev || milev.demoBalance < priceMilev) {
        return false;
      }
      setAssets((prev) =>
        prev.map((a) =>
          a.symbol === 'MILEV' ? { ...a, demoBalance: Number((a.demoBalance - priceMilev).toFixed(2)) } : a
        )
      );
      setTransactions((prev) => [
        {
          id: `tx-${Date.now()}`,
          type: 'marketplace',
          titleKey: 'marketplace',
          counterparty: itemTitle,
          amount: -priceMilev,
          symbol: 'MILEV',
          timestampKey: 'justNow',
          status: 'demo_completed',
        },
        ...prev,
      ]);
      triggerHaptic('success');
      if (settings.soundEnabled) playInteractionSound('success');
      return true;
    },
    [assets, settings.soundEnabled]
  );

  const togglePostLike = useCallback(
    (postId: string) => {
      if (settings.soundEnabled) playInteractionSound('tap');

      if (backendAuthStatus === 'authenticated') {
        void apiClient
          .togglePostLike(postId)
          .then((res) => {
            setPosts((prev) =>
              prev.map((p) =>
                p.id === postId ? { ...p, likedByMe: res.likedByMe, likes: res.likesCount } : p
              )
            );
          })
          .catch(handleApiError);
        return;
      }

      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                likedByMe: !p.likedByMe,
                likes: p.likedByMe ? p.likes - 1 : p.likes + 1,
              }
            : p
        )
      );
    },
    [backendAuthStatus, settings.soundEnabled, handleApiError]
  );

  const addPostComment = useCallback(
    (postId: string, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (settings.soundEnabled) playInteractionSound('tap');

      if (backendAuthStatus === 'authenticated') {
        void apiClient
          .addPostComment(postId, trimmed)
          .then((res) => {
            setPosts((prev) =>
              prev.map((p) =>
                p.id === postId
                  ? {
                      ...p,
                      comments: [
                        ...p.comments,
                        {
                          id: res.comment.id,
                          authorName: res.comment.authorName,
                          authorHandle: res.comment.authorHandle,
                          text: res.comment.text,
                          textKey: res.comment.textKey ?? undefined,
                          timestampKey: res.comment.createdAt,
                        },
                      ],
                    }
                  : p
              )
            );
          })
          .catch(handleApiError);
        return;
      }

      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                comments: [
                  ...p.comments,
                  {
                    id: `c-${Date.now()}`,
                    authorName: telegramAuth.displayUser.displayName,
                    authorHandle: telegramAuth.displayUser.handle,
                    text: trimmed,
                    timestampKey: 'justNow',
                  },
                ],
              }
            : p
        )
      );
    },
    [backendAuthStatus, telegramAuth.displayUser, settings.soundEnabled, handleApiError]
  );

  const createCommunityPost = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      if (backendAuthStatus === 'authenticated') {
        void apiClient
          .createCommunityPost(trimmed)
          .then((res) => {
            setPosts((prev) => [mapCommunityPost(res.post), ...prev]);
            triggerHaptic('success');
            if (settings.soundEnabled) playInteractionSound('success');
          })
          .catch(handleApiError);
        return;
      }

      const newPost: CommunityPost = {
        id: `post-${Date.now()}`,
        authorName: telegramAuth.displayUser.displayName,
        authorHandle: telegramAuth.displayUser.handle,
        authorVerified: false,
        authorRoleKey: 'pioneerMember',
        timestampKey: 'justNow',
        content: trimmed,
        likes: 1,
        likedByMe: true,
        shares: 0,
        comments: [],
      };
      setPosts((prev) => [newPost, ...prev]);
      triggerHaptic('success');
      if (settings.soundEnabled) playInteractionSound('success');
    },
    [backendAuthStatus, telegramAuth.displayUser, settings.soundEnabled, handleApiError]
  );

  const toggleJoinGroup = useCallback(
    (groupId: string) => {
      if (settings.soundEnabled) playInteractionSound('tap');
      setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, joined: !g.joined } : g)));
    },
    [settings.soundEnabled]
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (backendAuthStatus === 'authenticated') {
      void apiClient.markAllNotificationsRead().catch(handleApiError);
    }
  }, [backendAuthStatus, handleApiError]);

  const unreadNotificationsCount = useMemo(
    () => (settings.notificationsEnabled ? notifications.filter((n) => !n.read).length : 0),
    [notifications, settings.notificationsEnabled]
  );

  const value: AppContextValue = {
    route,
    activeTab,
    isSubRoute,
    navigate,
    goBack,
    pendingWalletAction,
    clearPendingWalletAction,
    pendingExploreSection,
    clearPendingExploreSection,
    settings,
    resolvedTheme,
    direction,
    t,
    setTheme,
    setLanguage,
    toggleSetting,
    resetDemoState,
    telegramAuth,
    firebaseUser,
    telegramChannelUrl,
    backendAuthStatus,
    backendError,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resendVerificationEmail,
    refreshEmailVerification,
    sendPasswordReset,
    linkLegacyAccount,
    authenticateWithTelegram,
    retryBackendAuth,
    enterDevDemoMode,
    exitDevDemoMode,
    logoutSession,
    assets,
    transactions,
    tasks,
    achievements,
    posts,
    groups,
    notifications,
    unreadNotificationsCount,
    dailyClaimed,
    xp,
    referralCode,
    referredByUserId,
    totalReferrals,
    toastMessage,
    showToast,
    claimDailyBonus,
    completeTask,
    applyReferralCode,
    sendMilevTransfer,
    simulateSend,
    simulateSwap,
    simulateMarketplaceOrder,
    togglePostLike,
    addPostComment,
    createCommunityPost,
    toggleJoinGroup,
    markAllNotificationsRead,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
