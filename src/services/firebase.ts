import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
  logEvent,
  type Analytics,
} from 'firebase/analytics';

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

export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const firebaseAuth: Auth | null =
  typeof window !== 'undefined' ? getAuth(firebaseApp) : null;

export const firebaseDb: Firestore = getFirestore(firebaseApp);

let analyticsPromise: Promise<Analytics | null> | null = null;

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
