import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { AppConfig } from '../config/env.js';

export interface VerifiedFirebaseToken {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
  signInProvider: string | null;
  customClaims: Record<string, unknown>;
}

let cachedApp: App | null = null;
let cachedFirestore: Firestore | null = null;
let cachedAuth: Auth | null = null;

function parseServiceAccountJson(raw: string): ServiceAccount {
  const trimmed = raw.trim();
  const jsonText = trimmed.startsWith('{')
    ? trimmed
    : Buffer.from(trimmed, 'base64').toString('utf8');
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;

  const projectId =
    typeof parsed.project_id === 'string'
      ? parsed.project_id
      : typeof parsed.projectId === 'string'
        ? parsed.projectId
        : undefined;
  const clientEmail =
    typeof parsed.client_email === 'string'
      ? parsed.client_email
      : typeof parsed.clientEmail === 'string'
        ? parsed.clientEmail
        : undefined;
  const rawPrivateKey =
    typeof parsed.private_key === 'string'
      ? parsed.private_key
      : typeof parsed.privateKey === 'string'
        ? parsed.privateKey
        : undefined;

  if (!clientEmail || !rawPrivateKey) {
    throw new Error(
      'Invalid FIREBASE_SERVICE_ACCOUNT_JSON: missing client_email or private_key.'
    );
  }

  return {
    projectId,
    clientEmail,
    privateKey: rawPrivateKey.replace(/\\n/g, '\n'),
  };
}

export function getOrInitFirebaseAdminApp(config: AppConfig): App {
  if (cachedApp) {
    return cachedApp;
  }

  const existing = getApps();
  if (existing.length > 0) {
    cachedApp = existing[0];
    return cachedApp;
  }

  if (config.firebaseServiceAccountJson) {
    const serviceAccount = parseServiceAccountJson(config.firebaseServiceAccountJson);
    cachedApp = initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.projectId || config.firebaseProjectId,
    });
    return cachedApp;
  }

  if (config.firebaseClientEmail && config.firebasePrivateKey) {
    cachedApp = initializeApp({
      credential: cert({
        projectId: config.firebaseProjectId,
        clientEmail: config.firebaseClientEmail,
        privateKey: config.firebasePrivateKey,
      }),
      projectId: config.firebaseProjectId,
    });
    return cachedApp;
  }

  if (config.firebaseUseAdc) {
    cachedApp = initializeApp({
      credential: applicationDefault(),
      projectId: config.firebaseProjectId,
    });
    return cachedApp;
  }

  throw new Error(
    'Firebase Admin credentials are not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON, FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY, or GOOGLE_APPLICATION_CREDENTIALS.'
  );
}

export function getFirebaseFirestore(config: AppConfig): Firestore {
  if (cachedFirestore) {
    return cachedFirestore;
  }

  const app = getOrInitFirebaseAdminApp(config);
  const db = config.firebaseDatabaseId
    ? getFirestore(app, config.firebaseDatabaseId)
    : getFirestore(app);

  try {
    db.settings({ ignoreUndefinedProperties: true });
  } catch {
    // Ignore if settings were already applied on this Firestore instance
  }

  cachedFirestore = db;
  return cachedFirestore;
}

export function getFirebaseAuth(config: AppConfig): Auth {
  if (cachedAuth) {
    return cachedAuth;
  }
  const app = getOrInitFirebaseAdminApp(config);
  cachedAuth = getAuth(app);
  return cachedAuth;
}

function mapDecodedToken(decoded: DecodedIdToken): VerifiedFirebaseToken {
  const firebaseMeta =
    decoded.firebase && typeof decoded.firebase === 'object'
      ? (decoded.firebase as { sign_in_provider?: string })
      : undefined;

  return {
    uid: decoded.uid,
    email: typeof decoded.email === 'string' ? decoded.email : null,
    emailVerified: Boolean(decoded.email_verified),
    name: typeof decoded.name === 'string' ? decoded.name : null,
    picture: typeof decoded.picture === 'string' ? decoded.picture : null,
    signInProvider:
      typeof firebaseMeta?.sign_in_provider === 'string' ? firebaseMeta.sign_in_provider : null,
    customClaims: decoded as unknown as Record<string, unknown>,
  };
}

export async function verifyFirebaseIdToken(
  config: AppConfig,
  idToken: string
): Promise<VerifiedFirebaseToken> {
  const auth = getFirebaseAuth(config);
  const decoded = await auth.verifyIdToken(idToken, true);
  return mapDecodedToken(decoded);
}

export async function setFirebaseUserCustomClaims(
  config: AppConfig,
  firebaseUid: string,
  role: 'pioneer' | 'admin'
): Promise<void> {
  const auth = getFirebaseAuth(config);
  await auth.setCustomUserClaims(firebaseUid, {
    admin: role === 'admin',
    role,
  });
}
