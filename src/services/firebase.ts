import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onIdTokenChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type Auth,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
  logEvent,
  type Analytics,
} from 'firebase/analytics';
import type { Language } from '../types';

function readEnv(key: string): string | undefined {
  if (typeof import.meta.env === 'undefined') return undefined;
  const val = (import.meta.env as Record<string, unknown>)[key];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}

// Client-side Firebase Web configuration for project milev-6d087
export const firebaseConfig = {
  apiKey: readEnv('VITE_FIREBASE_API_KEY') ?? 'AIzaSyAVc0mr5knBJiIltzalmXHgDyFCah6gXTs',
  authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN') ?? 'milev-6d087.firebaseapp.com',
  projectId: readEnv('VITE_FIREBASE_PROJECT_ID') ?? 'milev-6d087',
  storageBucket: readEnv('VITE_FIREBASE_STORAGE_BUCKET') ?? 'milev-6d087.firebasestorage.app',
  messagingSenderId: readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') ?? '616517223072',
  appId: readEnv('VITE_FIREBASE_APP_ID') ?? '1:616517223072:web:328c0999c4fba6826ebfc5',
  measurementId: readEnv('VITE_FIREBASE_MEASUREMENT_ID') ?? 'G-90DYQ9T08D',
} as const;

export const DEFAULT_TELEGRAM_CHANNEL_URL = 'https://t.me/MILEV_Official';

export function resolveTelegramChannelUrl(rawValue?: string): string | null {
  const candidate = (rawValue ?? readEnv('VITE_TELEGRAM_CHANNEL_URL') ?? DEFAULT_TELEGRAM_CHANNEL_URL).trim();
  if (!candidate || candidate.toLowerCase() === 'none' || candidate.toLowerCase() === 'off') {
    return null;
  }
  try {
    const url = new URL(candidate);
    if (
      url.protocol === 'https:' &&
      (url.hostname === 't.me' || url.hostname === 'telegram.me') &&
      url.pathname.length > 1
    ) {
      return url.toString();
    }
  } catch {
    // Ignore malformed channel URL
  }
  return null;
}

export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const firebaseAuth: Auth | null =
  typeof window !== 'undefined' ? getAuth(firebaseApp) : null;

export const firebaseDb: Firestore = getFirestore(firebaseApp);

let analyticsPromise: Promise<Analytics | null> | null = null;
let persistencePromise: Promise<void> | null = null;

function ensureLocalPersistence(auth: Auth): Promise<void> {
  if (!persistencePromise) {
    persistencePromise = setPersistence(auth, browserLocalPersistence).catch(() => {
      // Fallback safely when storage restrictions apply
    });
  }
  return persistencePromise;
}

export function isStandaloneOrMobileBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  if (standalone) return true;
  const ua = window.navigator.userAgent.toLowerCase();
  return /android|iphone|ipad|ipod|mobile/.test(ua);
}

export function subscribeFirebaseIdToken(
  callback: (user: User | null) => void
): Unsubscribe {
  if (!firebaseAuth) {
    return () => undefined;
  }
  return onIdTokenChanged(firebaseAuth, callback);
}

export async function getCurrentFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  if (!firebaseAuth?.currentUser) return null;
  try {
    return await firebaseAuth.currentUser.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function resolveGoogleRedirectResult(): Promise<User | null> {
  if (!firebaseAuth) return null;
  try {
    await ensureLocalPersistence(firebaseAuth);
    const result = await getRedirectResult(firebaseAuth);
    return result?.user ?? null;
  } catch {
    return null;
  }
}

export async function signInWithGoogleFirebase(): Promise<{
  user: User | null;
  redirected: boolean;
}> {
  if (!firebaseAuth) {
    throw new Error('Firebase Auth is not initialized in this environment.');
  }
  await ensureLocalPersistence(firebaseAuth);

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const credential = await signInWithPopup(firebaseAuth, provider);
    return { user: credential.user, redirected: false };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    const shouldFallbackRedirect =
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      (isStandaloneOrMobileBrowser() && code === 'auth/popup-closed-by-user');

    if (shouldFallbackRedirect) {
      await signInWithRedirect(firebaseAuth, provider);
      return { user: null, redirected: true };
    }
    throw err;
  }
}

export async function registerWithEmailFirebase(
  email: string,
  password: string,
  displayName?: string
): Promise<{ user: User; verificationSent: boolean }> {
  if (!firebaseAuth) {
    throw new Error('Firebase Auth is not initialized in this environment.');
  }
  await ensureLocalPersistence(firebaseAuth);

  const credential = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
  const cleanName = displayName?.trim();
  if (cleanName) {
    await updateProfile(credential.user, { displayName: cleanName }).catch(() => {
      // Non-fatal profile name update
    });
  }

  let verificationSent = false;
  try {
    await sendEmailVerification(credential.user);
    verificationSent = true;
  } catch {
    verificationSent = false;
  }

  return { user: credential.user, verificationSent };
}

export async function signInWithEmailFirebase(email: string, password: string): Promise<User> {
  if (!firebaseAuth) {
    throw new Error('Firebase Auth is not initialized in this environment.');
  }
  await ensureLocalPersistence(firebaseAuth);
  const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
  return credential.user;
}

export async function resendVerificationEmailFirebase(): Promise<void> {
  if (!firebaseAuth?.currentUser) {
    throw new Error('No signed-in user available for verification.');
  }
  await sendEmailVerification(firebaseAuth.currentUser);
}

export async function sendPasswordResetFirebase(email: string): Promise<void> {
  if (!firebaseAuth) {
    throw new Error('Firebase Auth is not initialized in this environment.');
  }
  await sendPasswordResetEmail(firebaseAuth, email.trim());
}

export async function refreshCurrentFirebaseUser(): Promise<User | null> {
  if (!firebaseAuth?.currentUser) return null;
  await reload(firebaseAuth.currentUser);
  await firebaseAuth.currentUser.getIdToken(true);
  return firebaseAuth.currentUser;
}

export async function signOutFirebase(): Promise<void> {
  if (!firebaseAuth) return;
  await signOut(firebaseAuth);
}

export function mapFirebaseAuthError(err: unknown, language: Language): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';

  const messages: Record<string, Record<Language, string>> = {
    'auth/invalid-credential': {
      en: 'Incorrect email or password. Please verify your credentials.',
      fr: 'E-mail ou mot de passe incorrect. Veuillez vérifier vos identifiants.',
      ar: 'البريد الإلكتروني أو كلمة المرور غير صحيحة. يرجى التحقق والمحاولة مجدداً.',
    },
    'auth/wrong-password': {
      en: 'Incorrect email or password.',
      fr: 'E-mail ou mot de passe incorrect.',
      ar: 'كلمة المرور غير صحيحة.',
    },
    'auth/user-not-found': {
      en: 'No account found with this email address.',
      fr: 'Aucun compte trouvé avec cette adresse e-mail.',
      ar: 'لا يوجد حساب مسجل بهذا البريد الإلكتروني.',
    },
    'auth/email-already-in-use': {
      en: 'This email address is already registered. Try signing in instead.',
      fr: 'Cette adresse e-mail est déjà utilisée. Essayez de vous connecter.',
      ar: 'هذا البريد الإلكتروني مسجل مسبقاً. يرجى تسجيل الدخول بدلاً من ذلك.',
    },
    'auth/weak-password': {
      en: 'Password must be at least 6 characters long.',
      fr: 'Le mot de passe doit contenir au moins 6 caractères.',
      ar: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.',
    },
    'auth/invalid-email': {
      en: 'Please enter a valid email address.',
      fr: 'Veuillez saisir une adresse e-mail valide.',
      ar: 'يرجى إدخال عنوان بريد إلكتروني صالح.',
    },
    'auth/too-many-requests': {
      en: 'Too many attempts. Please wait a few moments before retrying.',
      fr: 'Trop de tentatives. Veuillez patienter quelques instants.',
      ar: 'تم تجاوز عدد المحاولات المسموح به. يرجى الانتظار قليلاً ثم المحاولة.',
    },
    'auth/network-request-failed': {
      en: 'Network error. Check your internet connection and try again.',
      fr: 'Erreur réseau. Vérifiez votre connexion Internet.',
      ar: 'تعذر الاتصال بالشبكة. تحقق من اتصال الإنترنت وحاول مجدداً.',
    },
    'auth/popup-closed-by-user': {
      en: 'Google sign-in popup was closed before finishing.',
      fr: 'La fenêtre de connexion Google a été fermée avant la fin.',
      ar: 'تم إغلاق نافذة تسجيل الدخول عبر Google قبل إتمام العملية.',
    },
    'auth/popup-blocked': {
      en: 'Popup was blocked by your browser. Redirecting or allow popups to continue.',
      fr: 'La fenêtre contextuelle a été bloquée par le navigateur.',
      ar: 'قام المتصفح بحظر النافذة المنبثقة. يرجى السماح بها للمتابعة.',
    },
    'auth/account-exists-with-different-credential': {
      en: 'An account already exists with a different sign-in method for this email.',
      fr: 'Un compte existe déjà avec une autre méthode de connexion pour cet e-mail.',
      ar: 'يوجد حساب بالفعل لهذا البريد باستخدام طريقة تسجيل دخول مختلفة.',
    },
    'auth/operation-not-allowed': {
      en: 'This sign-in method is not enabled in Firebase Authentication Console yet.',
      fr: "Cette méthode de connexion n'est pas encore activée dans Firebase Console.",
      ar: 'طريقة تسجيل الدخول هذه غير مفعّلة بعد في إعدادات Firebase Authentication.',
    },
  };

  if (code && messages[code]) {
    return messages[code][language];
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }

  if (language === 'ar') return 'تعذر إكمال المصادقة. يرجى المحاولة مجدداً.';
  if (language === 'fr') return 'Impossible de finaliser l’authentification. Réessayez.';
  return 'Authentication could not be completed. Please try again.';
}

export function initFirebaseAnalytics(): Promise<Analytics | null> {
  if (typeof window === 'undefined' || !firebaseConfig.measurementId) {
    return Promise.resolve(null);
  }
  if (!analyticsPromise) {
    analyticsPromise = isAnalyticsSupported()
      .then((supported) => (supported ? getAnalytics(firebaseApp) : null))
      .catch(() => null);
  }
  return analyticsPromise;
}

export async function logMilevAnalyticsEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): Promise<void> {
  try {
    const analytics = await initFirebaseAnalytics();
    if (!analytics) return;
    logEvent(analytics, eventName, params);
  } catch {
    // Graceful no-op when analytics is blocked or unsupported
  }
}

