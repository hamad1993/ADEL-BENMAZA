export type ThemePreference = 'auto' | 'dark' | 'light';
export type LanguagePreference = 'en' | 'fr' | 'ar';

export interface UserRecord {
  id: string;
  firebaseUid?: string | null;
  telegramUserId: number | null;
  username: string | null;
  email?: string | null;
  emailVerified?: boolean;
  authProvider?: string | null;
  photoUrl?: string | null;
  firstName: string;
  lastName: string | null;
  languageCode: string | null;
  isPremium: boolean;
  role: string;
  legacyLinkedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string;
}

export interface UserPreferencesRecord {
  userId: string;
  theme: ThemePreference;
  language: LanguagePreference;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  batterySaver: boolean;
  hideBalances: boolean;
  updatedAt: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  csrfTokenHash: string;
  userAgent: string | null;
  ipHash: string | null;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  lastSeenAt: string;
}

export type ActivityEventType = 'receive' | 'send' | 'reward' | 'swap' | 'marketplace';

export interface ActivityEventRecord {
  id: string;
  userId: string;
  eventType: ActivityEventType;
  titleKey: string;
  counterparty: string;
  counterpartyKey: string | null;
  taskPlatform: string | null;
  amount: number;
  symbol: string;
  status: string;
  createdAt: string;
}

export interface AchievementProgressRecord {
  id: string;
  titleKey: string;
  descriptionKey: string;
  unlocked: boolean;
  progress: number;
  target: number;
  badgeColor: 'gold' | 'purple' | 'emerald' | 'blue';
}

export interface RewardProgressRecord {
  userId: string;
  xp: number;
  streakDays: number;
  lastDailyClaimAt: string | null;
  dailyClaimed: boolean;
  completedTaskIds: string[];
  achievements: AchievementProgressRecord[];
  updatedAt: string;
}

export interface CommunityCommentRecord {
  id: string;
  postId: string;
  authorUserId: string | null;
  authorName: string;
  authorHandle: string;
  text: string;
  textKey: string | null;
  createdAt: string;
}

export interface CommunityPostRecord {
  id: string;
  authorUserId: string | null;
  authorName: string;
  authorHandle: string;
  authorVerified: boolean;
  authorRoleKey: 'ecosystemTeam' | 'architecture' | 'pioneerMember';
  content: string;
  contentKey: string | null;
  likesCount: number;
  likedByMe: boolean;
  sharesCount: number;
  createdAt: string;
  comments: CommunityCommentRecord[];
}

export interface UserBalanceRecord {
  userId: string;
  milevBalance: number;
  updatedAt: string;
}

export interface BalanceTransferResult {
  alreadyProcessed: boolean;
  balance: UserBalanceRecord;
  senderEvent: ActivityEventRecord;
  recipientEvent?: ActivityEventRecord;
}

export interface ReferralRecord {
  referredUserId: string;
  referrerUserId: string;
  referralCode: string;
  rewardMilev: number;
  rewardXp: number;
  createdAt: string;
}

export interface ReferralSummaryRecord {
  referralCode: string;
  referredByUserId: string | null;
  totalReferrals: number;
  totalEarnedMilev: number;
}

export interface ApplyReferralResult {
  alreadyApplied: boolean;
  referral: ReferralRecord;
  balance: UserBalanceRecord;
  progress: RewardProgressRecord;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  titleKey: string;
  bodyKey: string;
  category: 'reward' | 'security' | 'referral' | 'system';
  read: boolean;
  createdAt: string;
}

export interface SystemConfigRecord {
  key: string;
  maintenanceMode: boolean;
  dailyBonusMilev: number;
  dailyBonusXp: number;
  referralRewardMilev: number;
  updatedByUserId: string | null;
  updatedAt: string;
}

export interface AdminAuditLogRecord {
  id: string;
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface LegacyRecoveryCodeIssueResult {
  code: string;
  codeHash: string;
  targetUserId: string;
  telegramUserId: number;
  expiresAt: string;
}

export interface LinkLegacyAccountResult {
  linked: boolean;
  alreadyLinked: boolean;
  user: UserRecord;
  preferences: UserPreferencesRecord;
  milevBalance: number;
}

export interface UpsertFirebaseUserInput {
  firebaseUid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoUrl: string | null;
  signInProvider: string | null;
  languageCode?: string | null;
}

export interface UpsertFirebaseUserResult {
  user: UserRecord;
  preferences: UserPreferencesRecord;
  isNewUser: boolean;
}

export interface UpsertTelegramUserInput {
  telegramUserId: number;
  username: string | null;
  firstName: string;
  lastName: string | null;
  languageCode: string | null;
  isPremium: boolean;
}

export interface UpsertTelegramUserResult {
  user: UserRecord;
  preferences: UserPreferencesRecord;
  isNewUser: boolean;
}

export interface CreateSessionInput {
  userId: string;
  tokenHash: string;
  csrfTokenHash: string;
  userAgent: string | null;
  ipHash: string | null;
  expiresAt: Date;
}

export interface UpdatePreferencesInput {
  theme?: ThemePreference;
  language?: LanguagePreference;
  notificationsEnabled?: boolean;
  soundEnabled?: boolean;
  batterySaver?: boolean;
  hideBalances?: boolean;
}

export interface MilevRepository {
  readonly kind: 'firestore' | 'postgres' | 'memory';
  healthCheck(): Promise<boolean>;
  upsertFirebaseUser?(input: UpsertFirebaseUserInput): Promise<UpsertFirebaseUserResult>;
  issueLegacyRecoveryCode?(
    actorUserId: string,
    targetUserIdOrTelegramId: string | number,
    ttlMinutes?: number
  ): Promise<LegacyRecoveryCodeIssueResult>;
  linkLegacyTelegramAccount?(
    firebaseUid: string,
    proof: { recoveryCode?: string; verifiedTelegramUserId?: number }
  ): Promise<LinkLegacyAccountResult>;
  upsertTelegramUser(input: UpsertTelegramUserInput): Promise<UpsertTelegramUserResult>;
  getUserById(userId: string): Promise<UserRecord | null>;
  createSession(input: CreateSessionInput): Promise<SessionRecord>;
  findActiveSessionByTokenHash(tokenHash: string): Promise<{
    session: SessionRecord;
    user: UserRecord;
  } | null>;
  touchSession(sessionId: string): Promise<void>;
  revokeSession(sessionId: string): Promise<void>;
  getPreferences(userId: string): Promise<UserPreferencesRecord>;
  updatePreferences(userId: string, patch: UpdatePreferencesInput): Promise<UserPreferencesRecord>;
  listActivityForUser(userId: string, limit?: number): Promise<ActivityEventRecord[]>;
  getRewardProgress(userId: string): Promise<RewardProgressRecord>;
  claimDailyBonus(userId: string): Promise<{
    alreadyClaimed: boolean;
    progress: RewardProgressRecord;
    activityEvent?: ActivityEventRecord;
  }>;
  completeRewardTask(
    userId: string,
    taskId: string,
    rewardAmount: number,
    platform: string
  ): Promise<{
    alreadyCompleted: boolean;
    progress: RewardProgressRecord;
    activityEvent?: ActivityEventRecord;
  }>;
  listCommunityPosts(viewerUserId: string, limit?: number): Promise<CommunityPostRecord[]>;
  createCommunityPost(userId: string, content: string): Promise<CommunityPostRecord>;
  toggleCommunityPostLike(
    userId: string,
    postId: string
  ): Promise<{ likedByMe: boolean; likesCount: number }>;
  addCommunityPostComment(
    userId: string,
    postId: string,
    text: string
  ): Promise<CommunityCommentRecord>;
  getBalance?(userId: string): Promise<UserBalanceRecord>;
  transferMilev?(
    fromUserId: string,
    recipientIdentifier: string,
    amount: number,
    idempotencyKey: string
  ): Promise<BalanceTransferResult>;
  getReferralSummary?(userId: string): Promise<ReferralSummaryRecord>;
  applyReferralCode?(userId: string, referralCode: string): Promise<ApplyReferralResult>;
  listNotifications?(userId: string, limit?: number): Promise<NotificationRecord[]>;
  markAllNotificationsRead?(userId: string): Promise<number>;
  getSystemConfig?(): Promise<SystemConfigRecord>;
  updateSystemConfig?(
    actorUserId: string,
    patch: Partial<Pick<SystemConfigRecord, 'maintenanceMode' | 'dailyBonusMilev' | 'dailyBonusXp' | 'referralRewardMilev'>>
  ): Promise<SystemConfigRecord>;
  updateUserRole?(
    actorUserId: string,
    targetUserId: string,
    role: 'pioneer' | 'admin'
  ): Promise<UserRecord>;
  listAuditLogs?(limit?: number): Promise<AdminAuditLogRecord[]>;
  close?(): Promise<void>;
}

export const DEFAULT_ACHIEVEMENTS: AchievementProgressRecord[] = [
  {
    id: 'ach-1',
    titleKey: 'earlyAdopter',
    descriptionKey: 'earlyAdopterDesc',
    unlocked: true,
    progress: 1,
    target: 1,
    badgeColor: 'gold',
  },
  {
    id: 'ach-2',
    titleKey: 'streakMaster',
    descriptionKey: 'streakMasterDesc',
    unlocked: true,
    progress: 5,
    target: 5,
    badgeColor: 'purple',
  },
  {
    id: 'ach-3',
    titleKey: 'socialConnector',
    descriptionKey: 'socialConnectorDesc',
    unlocked: false,
    progress: 2,
    target: 5,
    badgeColor: 'emerald',
  },
  {
    id: 'ach-4',
    titleKey: 'explorer',
    descriptionKey: 'explorerDesc',
    unlocked: false,
    progress: 3,
    target: 5,
    badgeColor: 'blue',
  },
];

export function isSameUtcDay(isoTimestamp: string | null, referenceDate = new Date()): boolean {
  if (!isoTimestamp) return false;
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return false;
  return (
    date.getUTCFullYear() === referenceDate.getUTCFullYear() &&
    date.getUTCMonth() === referenceDate.getUTCMonth() &&
    date.getUTCDate() === referenceDate.getUTCDate()
  );
}
