import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { AppConfig } from '../config/env.js';

let cachedApp: App | null = null;
let cachedFirestore: Firestore | null = null;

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
