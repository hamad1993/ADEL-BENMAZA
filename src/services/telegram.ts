import { apiClient, ApiClientError, setMemoryCsrfToken, type BackendAuthResponse } from './apiClient';
import type { ResolvedTheme, TelegramAuthState, TelegramWebAppUser } from '../types';

interface TelegramSafeAreaInset {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

interface TelegramBackButton {
  isVisible: boolean;
  show: () => void;
  hide: () => void;
  onClick: (cb: () => void) => void;
  offClick: (cb: () => void) => void;
}

interface TelegramHapticFeedback {
  impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
  notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
  selectionChanged: () => void;
}

interface TelegramWebAppInstance {
  initData: string;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
    auth_date?: number;
    hash?: string;
  };
  colorScheme?: 'light' | 'dark';
  themeParams?: {
    bg_color?: string;
    secondary_bg_color?: string;
    text_color?: string;
    hint_color?: string;
    button_color?: string;
  };
  viewportHeight?: number;
  viewportStableHeight?: number;
  safeAreaInset?: TelegramSafeAreaInset;
  contentSafeAreaInset?: TelegramSafeAreaInset;
  BackButton?: TelegramBackButton;
  HapticFeedback?: TelegramHapticFeedback;
  ready: () => void;
  expand: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  onEvent?: (eventType: string, callback: () => void) => void;
  offEvent?: (eventType: string, callback: () => void) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  const wa = window.Telegram?.WebApp;
  // Telegram WebApp script injects an object even outside Telegram; initData or platform details distinguish real runtime
  if (!wa) return null;
  return wa;
}

export function isRunningInsideTelegram(): boolean {
  const wa = getTelegramWebApp();
  if (!wa) return false;
  return Boolean(wa.initData && wa.initData.length > 0) || Boolean(wa.initDataUnsafe?.user);
}

export function initTelegramWebApp(): void {
  const wa = getTelegramWebApp();
  if (!wa) return;
  try {
    wa.ready();
    wa.expand();
    syncTelegramViewportVars();
  } catch {
    // Graceful no-op outside Telegram container
  }
}

export function syncTelegramViewportVars(): void {
  if (typeof document === 'undefined') return;
  const wa = getTelegramWebApp();
  const root = document.documentElement;

  if (wa?.viewportStableHeight) {
    root.style.setProperty('--tg-viewport-height', `${wa.viewportStableHeight}px`);
  } else {
    root.style.setProperty('--tg-viewport-height', '100dvh');
  }

  const topInset =
    (wa?.safeAreaInset?.top ?? 0) + (wa?.contentSafeAreaInset?.top ?? 0);
  const bottomInset =
    (wa?.safeAreaInset?.bottom ?? 0) + (wa?.contentSafeAreaInset?.bottom ?? 0);

  if (topInset > 0) {
    root.style.setProperty('--tg-safe-top', `${topInset}px`);
  }
  if (bottomInset > 0) {
    root.style.setProperty('--tg-safe-bottom', `${bottomInset}px`);
  }
}

export function applyTelegramThemeParams(theme: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const wa = getTelegramWebApp();
  const root = document.documentElement;
  const params = wa?.themeParams;

  // Map Telegram themeParams only when running inside a real Telegram WebApp session
  // and keep fallback MILEV brand tokens intact to prevent contrast mismatches.
  if (isRunningInsideTelegram() && params && wa?.colorScheme === theme) {
    if (params.button_color) {
      root.style.setProperty('--tg-accent-button', params.button_color);
    }
    if (params.bg_color) {
      root.style.setProperty('--tg-surface-bg', params.bg_color);
    }
    if (params.secondary_bg_color) {
      root.style.setProperty('--tg-surface-secondary', params.secondary_bg_color);
    }
    if (params.text_color) {
      root.style.setProperty('--tg-text-primary', params.text_color);
    }
    if (params.hint_color) {
      root.style.setProperty('--tg-text-hint', params.hint_color);
    }
  } else {
    root.style.removeProperty('--tg-accent-button');
    root.style.removeProperty('--tg-surface-bg');
    root.style.removeProperty('--tg-surface-secondary');
    root.style.removeProperty('--tg-text-primary');
    root.style.removeProperty('--tg-text-hint');
  }
}

export function applyTelegramChromeColors(theme: ResolvedTheme): void {
  const wa = getTelegramWebApp();
  applyTelegramThemeParams(theme);
  if (!wa) return;
  const bg =
    isRunningInsideTelegram() && wa.colorScheme === theme && wa.themeParams?.bg_color
      ? wa.themeParams.bg_color
      : theme === 'dark'
        ? '#060d1e'
        : '#f4f7fc';
  try {
    wa.setHeaderColor?.(bg);
    wa.setBackgroundColor?.(bg);
  } catch {
    // Supported in Telegram WebApp 6.1+
  }
}

export function getTelegramColorScheme(): ResolvedTheme {
  const wa = getTelegramWebApp();
  if (wa?.colorScheme === 'light' || wa?.colorScheme === 'dark') {
    return wa.colorScheme;
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function triggerHaptic(type: 'tap' | 'success' | 'warning' = 'tap'): void {
  const wa = getTelegramWebApp();
  try {
    if (type === 'tap') {
      wa?.HapticFeedback?.impactOccurred('light');
    } else if (type === 'success') {
      wa?.HapticFeedback?.notificationOccurred('success');
    } else {
      wa?.HapticFeedback?.notificationOccurred('warning');
    }
  } catch {
    // Safe fallback outside Telegram
  }
}

let sharedAudioCtx: AudioContext | null = null;

/**
 * Plays subtle UI sound feedback only when invoked directly from user interaction.
 */
export function playInteractionSound(kind: 'tap' | 'success' = 'tap'): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.type = 'sine';
    const now = sharedAudioCtx.currentTime;
    if (kind === 'success') {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    } else {
      osc.frequency.setValueAtTime(420, now);
      gain.gain.setValueAtTime(0.02, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    }
  } catch {
    // Graceful no-op if Web Audio is unavailable
  }
}

/**
 * Security boundary:
 * Never trust client-provided initDataUnsafe.user for authentication or balances.
 * In Phase 02, `initData` must be transmitted to a secure backend endpoint
 * to validate the HMAC-SHA256 signature against the bot token.
 */
export function getTelegramAuthContext(): TelegramAuthState {
  const wa = getTelegramWebApp();
  const inside = isRunningInsideTelegram();
  const unsafeUser = wa?.initDataUnsafe?.user;

  if (inside && unsafeUser) {
    const fullName = [unsafeUser.first_name, unsafeUser.last_name].filter(Boolean).join(' ');
    return {
      isInsideTelegram: true,
      isServerVerified: false,
      verificationMode: 'unverified_telegram_init_data',
      rawInitDataPresent: Boolean(wa?.initData),
      displayUser: {
        displayName: fullName || 'Telegram Preview User',
        handle: unsafeUser.username ? `@${unsafeUser.username}` : `tg_${unsafeUser.id}`,
        isPremiumDemo: Boolean(unsafeUser.is_premium),
        sourceLabelKey: 'telegramSource',
      },
    };
  }

  return {
    isInsideTelegram: false,
    isServerVerified: false,
    verificationMode: 'development_fallback',
    rawInitDataPresent: false,
    displayUser: {
      displayName: 'Benmaza Mourad',
      handle: '@MILEV240731',
      isPremiumDemo: true,
      sourceLabelKey: 'fallbackSource',
    },
  };
}

/**
 * Phase 02 integration:
 * Exchanges Telegram WebApp initData for an HttpOnly authenticated session.
 */
export async function verifyTelegramSessionWithBackend(initData: string): Promise<{
  verified: boolean;
  reason?: string;
  auth?: BackendAuthResponse;
}> {
  if (!initData || !initData.trim()) {
    return {
      verified: false,
      reason: 'Missing Telegram WebApp initData.',
    };
  }
  try {
    const auth = await apiClient.authTelegram(initData);
    setMemoryCsrfToken(auth.csrfToken);
    return {
      verified: true,
      auth,
    };
  } catch (err) {
    setMemoryCsrfToken(null);
    if (err instanceof ApiClientError) {
      return {
        verified: false,
        reason: err.message,
      };
    }
    return {
      verified: false,
      reason: 'Unable to reach verification server.',
    };
  }
}
