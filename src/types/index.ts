export type Language = 'en' | 'fr' | 'ar';
export type ThemePreference = 'auto' | 'dark' | 'light';
export type ResolvedTheme = 'dark' | 'light';

export type MainTab = 'home' | 'wallet' | 'explore' | 'activity' | 'profile';
export type SubRoute = 'rewards' | 'marketplace' | 'exchange' | 'community' | 'settings' | 'notifications';
export type AppRoute = MainTab | SubRoute;

export interface NavigateOptions {
  walletAction?: 'send' | 'receive';
  exploreSection?: 'modules' | 'roadmap';
}

export interface TelegramWebAppUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
}

export type BackendAuthStatus =
  | 'loading'
  | 'authenticated'
  | 'email_unverified'
  | 'unauthenticated'
  | 'error'
  | 'dev_demo_fallback';

export interface TelegramAuthState {
  isInsideTelegram: boolean;
  isServerVerified: boolean;
  verificationMode:
    | 'server_verified'
    | 'unverified_telegram_init_data'
    | 'development_fallback'
    | 'auth_error';
  rawInitDataPresent: boolean;
  displayUser: {
    displayName: string;
    handle: string;
    isPremiumDemo: boolean;
    sourceLabelKey:
      | 'firebaseGoogleSource'
      | 'firebaseEmailSource'
      | 'telegramSource'
      | 'fallbackSource';
    email?: string | null;
    emailVerified?: boolean | null;
    authProvider?: string;
    telegramLinked?: boolean;
    legacyLinkedAt?: string | null;
    role?: string;
  };
}

export interface WalletAsset {
  id: string;
  symbol: string;
  nameKey: 'milev' | 'usdt' | 'ton' | 'bnb';
  networkKey: 'milevNet' | 'tonJetton' | 'tonMain' | 'bscNet';
  demoBalance: number;
  usdRate: number;
  change24h: number;
  accentColor: 'gold' | 'emerald' | 'blue' | 'amber';
  sparkline: number[];
}

export type TransactionType = 'receive' | 'send' | 'reward' | 'swap' | 'marketplace';
export type TransactionStatus = 'demo_completed' | 'demo_pending';

export interface WalletTransaction {
  id: string;
  type: TransactionType;
  titleKey: string;
  counterparty: string;
  counterpartyKey?: 'dailyCheckIn' | 'rewardsCenter' | 'taskBonus';
  taskPlatform?: string;
  amount: number;
  symbol: string;
  timestampKey: string;
  status: TransactionStatus;
  note?: string;
}

export interface RewardTask {
  id: string;
  titleKey: string;
  platform: 'youtube' | 'x' | 'telegram' | 'share' | 'referral';
  rewardAmount: number;
  completed: boolean;
  url?: string;
}

export interface Achievement {
  id: string;
  titleKey: string;
  descriptionKey: string;
  unlocked: boolean;
  progress: number;
  target: number;
  badgeColor: 'gold' | 'purple' | 'emerald' | 'blue';
}

export interface MarketplaceItem {
  id: string;
  titleKey: string;
  subtitleKey: string;
  descriptionKey: string;
  category: 'digital' | 'services' | 'products';
  priceMilev: number;
  accent: 'blue' | 'emerald' | 'purple' | 'gold';
  iconName: 'play' | 'send' | 'cloud' | 'crown' | 'shield' | 'zap';
  deliveryTimeKey: string;
}

export interface CommunityComment {
  id: string;
  authorName: string;
  authorHandle: string;
  text: string;
  textKey?: string;
  timestampKey: string;
}

export interface CommunityPost {
  id: string;
  authorName: string;
  authorHandle: string;
  authorVerified: boolean;
  authorRoleKey: 'ecosystemTeam' | 'architecture' | 'pioneerMember';
  timestampKey: string;
  content: string;
  contentKey?: string;
  imageUrl?: string;
  likes: number;
  likedByMe: boolean;
  shares: number;
  comments: CommunityComment[];
}

export interface CommunityGroup {
  id: string;
  nameKey: string;
  topicKey: string;
  membersCount: string;
  joined: boolean;
}

export interface CommunityMember {
  id: string;
  name: string;
  handle: string;
  roleKey: 'coreEcosystem' | 'productContributor' | 'communityModerator' | 'ecosystemTeam' | 'architecture' | 'pioneerMember';
  level: number;
  verified: boolean;
  bioKey?: string;
  bioText?: string;
}

export interface AppNotification {
  id: string;
  titleKey: string;
  bodyKey: string;
  timestampKey: string;
  read: boolean;
  category: 'reward' | 'wallet' | 'community' | 'system' | 'security' | 'referral';
}

export interface AppSettings {
  theme: ThemePreference;
  language: Language;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  batterySaver: boolean;
  hideBalances: boolean;
}

