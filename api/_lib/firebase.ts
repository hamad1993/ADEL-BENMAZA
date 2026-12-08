import type { AppConfig } from '../../backend/src/config/env.js';
import { hasFirebaseAdminCredentials, loadConfig } from '../../backend/src/config/env.js';
import { DevMemoryRepository } from '../../backend/src/database/devMemoryRepository.js';
import {
  getFirebaseFirestore,
  setFirebaseUserCustomClaims,
  verifyFirebaseIdToken,
} from '../../backend/src/database/firebaseAdmin.js';
import {
  createAdminFirestoreAdapter,
  FirestoreRepository,
} from '../../backend/src/database/firestoreRepository.js';
import type { MilevRepository } from '../../backend/src/database/types.js';
import type { FirebaseIdTokenVerifier } from '../../backend/src/middleware/requireAuth.js';

export interface ServerlessRuntime {
  config: AppConfig;
  repo: MilevRepository;
  verifyIdToken: FirebaseIdTokenVerifier;
  setCustomClaims?: (firebaseUid: string, role: 'pioneer' | 'admin') => Promise<void>;
}

let cachedRuntimePromise: Promise<ServerlessRuntime> | null = null;
let testRuntimeOverride: ServerlessRuntime | null = null;

export function setServerlessTestRuntimeOverride(override: ServerlessRuntime | null): void {
  testRuntimeOverride = override;
}

async function buildRuntime(): Promise<ServerlessRuntime> {
  const config = loadConfig(process.env);

  if (hasFirebaseAdminCredentials(config)) {
    const db = getFirebaseFirestore(config);
    const repo = new FirestoreRepository(createAdminFirestoreAdapter(db));
    await repo.seedSystemCommunityPosts();
    return {
      config,
      repo,
      verifyIdToken: (idToken: string) => verifyFirebaseIdToken(config, idToken),
      setCustomClaims: (firebaseUid: string, role: 'pioneer' | 'admin') =>
        setFirebaseUserCustomClaims(config, firebaseUid, role),
    };
  }

  if (config.nodeEnv === 'production') {
    throw new Error(
      'Firebase Admin credentials are required in production (set FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY).'
    );
  }

  const devRepo = new DevMemoryRepository();
  return {
    config,
    repo: devRepo,
    verifyIdToken: (idToken: string) => verifyFirebaseIdToken(config, idToken),
  };
}

export async function getServerlessRuntime(): Promise<ServerlessRuntime> {
  if (testRuntimeOverride) {
    return testRuntimeOverride;
  }

  if (!cachedRuntimePromise) {
    cachedRuntimePromise = buildRuntime().catch((err) => {
      cachedRuntimePromise = null;
      throw err;
    });
  }

  return cachedRuntimePromise;
}
