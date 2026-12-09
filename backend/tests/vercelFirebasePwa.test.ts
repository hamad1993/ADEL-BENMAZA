import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import adminHandler from '../../api/admin/[...slug].js';
import authHandler from '../../api/auth/[...slug].js';
import communityHandler from '../../api/community/[...slug].js';
import healthHandler from '../../api/health.js';
import notificationsHandler from '../../api/notifications.js';
import referralsHandler from '../../api/referrals/[...slug].js';
import rewardsHandler from '../../api/rewards/[...slug].js';
import usersHandler from '../../api/users/[...slug].js';
import {
  setServerlessTestRuntimeOverride,
  type ServerlessRuntime,
} from '../../api/_lib/firebase.js';
import type { ServerlessRequest, ServerlessResponse } from '../../api/_lib/http.js';
import {
  createDefaultAuthSessionState,
  formatUserHandle,
  resolveFirebaseSessionSync,
  resolveSourceLabelKey,
} from '../../src/services/authState.js';
import { mapFirebaseAuthError } from '../../src/services/firebase.js';
import { loadConfig } from '../src/config/env.js';
import type { VerifiedFirebaseToken } from '../src/database/firebaseAdmin.js';
import {
  FirestoreRepository,
  type FirestoreAdapter,
  type FirestoreCollectionRef,
  type FirestoreDocRef,
  type FirestoreDocSnap,
  type FirestoreQuery,
  type FirestoreQuerySnap,
  type FirestoreTransaction,
  type FirestoreWhereOperator,
} from '../src/database/firestoreRepository.js';
import { UnauthorizedError } from '../src/utils/errors.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

interface QueryFilter {
  field: string;
  op: FirestoreWhereOperator;
  value: unknown;
}

class InMemoryFirestoreAdapter implements FirestoreAdapter {
  private docs = new Map<string, Record<string, unknown>>();
  private txQueue: Promise<unknown> = Promise.resolve();

  private cloneRecord(data: Record<string, unknown>): Record<string, unknown> {
    return structuredClone(data);
  }

  private matchesFilter(doc: Record<string, unknown>, filter: QueryFilter): boolean {
    const val = doc[filter.field];
    switch (filter.op) {
      case '==':
        return val === filter.value;
      case '<':
        return typeof val === 'number' && typeof filter.value === 'number' && val < filter.value;
      case '<=':
        return typeof val === 'number' && typeof filter.value === 'number' && val <= filter.value;
      case '>':
        return typeof val === 'number' && typeof filter.value === 'number' && val > filter.value;
      case '>=':
        return typeof val === 'number' && typeof filter.value === 'number' && val >= filter.value;
    }
  }

  private getDirectChildren(
    collectionPath: string,
    store: Map<string, Record<string, unknown>> = this.docs
  ): Array<{ id: string; data: Record<string, unknown> }> {
    const prefix = `${collectionPath}/`;
    const results: Array<{ id: string; data: Record<string, unknown> }> = [];
    for (const [fullPath, data] of store.entries()) {
      if (!fullPath.startsWith(prefix)) continue;
      const rest = fullPath.slice(prefix.length);
      if (rest.includes('/') || rest.length === 0) continue;
      results.push({ id: rest, data: this.cloneRecord(data) });
    }
    return results;
  }

  private makeQuery(
    collectionPath: string,
    filters: QueryFilter[] = [],
    order?: { field: string; direction: 'asc' | 'desc' },
    maxLimit?: number
  ): FirestoreQuery {
    return {
      where: (field, op, value) =>
        this.makeQuery(collectionPath, [...filters, { field, op, value }], order, maxLimit),
      orderBy: (field, direction = 'asc') =>
        this.makeQuery(collectionPath, filters, { field, direction }, maxLimit),
      limit: (count) => this.makeQuery(collectionPath, filters, order, count),
      get: async (): Promise<FirestoreQuerySnap> => {
        let items = this.getDirectChildren(collectionPath).filter((item) =>
          filters.every((f) => this.matchesFilter(item.data, f))
        );
        if (order) {
          items.sort((a, b) => {
            const av = String(a.data[order.field] ?? '');
            const bv = String(b.data[order.field] ?? '');
            const cmp = av.localeCompare(bv);
            return order.direction === 'desc' ? -cmp : cmp;
          });
        }
        if (typeof maxLimit === 'number') {
          items = items.slice(0, maxLimit);
        }
        return {
          empty: items.length === 0,
          docs: items.map((item) => ({
            id: item.id,
            exists: true,
            data: () => this.cloneRecord(item.data),
          })),
        };
      },
    };
  }

  private makeDocRef(fullPath: string): FirestoreDocRef {
    const parts = fullPath.split('/');
    const id = parts[parts.length - 1];
    return {
      id,
      path: fullPath,
      collection: (name) => this.makeCollectionRef(`${fullPath}/${name}`),
      get: async (): Promise<FirestoreDocSnap> => {
        const data = this.docs.get(fullPath);
        return {
          id,
          exists: Boolean(data),
          data: () => (data ? this.cloneRecord(data) : undefined),
        };
      },
      set: async (data, options) => {
        if (options?.merge && this.docs.has(fullPath)) {
          this.docs.set(fullPath, {
            ...this.docs.get(fullPath)!,
            ...this.cloneRecord(data),
          });
        } else {
          this.docs.set(fullPath, this.cloneRecord(data));
        }
      },
      update: async (data) => {
        const existing = this.docs.get(fullPath);
        if (!existing) {
          throw new Error(`Document not found at ${fullPath}`);
        }
        this.docs.set(fullPath, { ...existing, ...this.cloneRecord(data) });
      },
      delete: async () => {
        this.docs.delete(fullPath);
      },
    };
  }

  private makeCollectionRef(collectionPath: string): FirestoreCollectionRef {
    const query = this.makeQuery(collectionPath);
    return {
      ...query,
      doc: (id?: string) => this.makeDocRef(`${collectionPath}/${id ?? crypto.randomUUID()}`),
    };
  }

  public collection(name: string): FirestoreCollectionRef {
    return this.makeCollectionRef(name);
  }

  public doc(docPath: string): FirestoreDocRef {
    return this.makeDocRef(docPath);
  }

  public async runTransaction<T>(updateFn: (tx: FirestoreTransaction) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const working = new Map<string, Record<string, unknown>>();
      for (const [k, v] of this.docs.entries()) {
        working.set(k, this.cloneRecord(v));
      }
      const tx: FirestoreTransaction = {
        get: async (ref) => {
          const data = working.get(ref.path);
          return {
            id: ref.id,
            exists: Boolean(data),
            data: () => (data ? this.cloneRecord(data) : undefined),
          };
        },
        set: (ref, data, options) => {
          if (options?.merge && working.has(ref.path)) {
            working.set(ref.path, { ...working.get(ref.path)!, ...this.cloneRecord(data) });
          } else {
            working.set(ref.path, this.cloneRecord(data));
          }
        },
        update: (ref, data) => {
          const existing = working.get(ref.path);
          if (!existing) {
            throw new Error(`Document not found in transaction at ${ref.path}`);
          }
          working.set(ref.path, { ...existing, ...this.cloneRecord(data) });
        },
        delete: (ref) => {
          working.delete(ref.path);
        },
      };
      const result = await updateFn(tx);
      this.docs = working;
      return result;
    };

    const next = this.txQueue.then(run, run);
    this.txQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}

interface InvokeOptions {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
}

async function invokeServerless(
  handler: (req: ServerlessRequest, res: ServerlessResponse) => Promise<void>,
  opts: InvokeOptions
): Promise<{
  status: number;
  headers: Record<string, string | number | string[]>;
  json: Record<string, any>;
}> {
  const payload = opts.body !== undefined ? JSON.stringify(opts.body) : '';
  const stream = Readable.from(payload ? [Buffer.from(payload, 'utf8')] : []) as Readable &
    ServerlessRequest;
  stream.method = opts.method;
  stream.url = opts.url;
  stream.headers = {
    host: 'timgad-tawny.vercel.app',
    ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
    ...(opts.headers ?? {}),
  };

  let statusCode = 200;
  const responseHeaders: Record<string, string | number | string[]> = {};
  let rawBody = '';

  const resMock = {
    setHeader(name: string, value: string | number | readonly string[]) {
      responseHeaders[name.toLowerCase()] = Array.isArray(value)
        ? Array.from(value).map(String)
        : (value as string | number);
      return res;
    },
    getHeader(name: string) {
      return responseHeaders[name.toLowerCase()];
    },
    end(chunk?: unknown) {
      if (chunk) {
        rawBody += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      }
      return res;
    },
  };

  Object.defineProperty(resMock, 'statusCode', {
    get: () => statusCode,
    set: (v: number) => {
      statusCode = v;
    },
  });

  const res = resMock as unknown as ServerlessResponse;

  await handler(stream, res);

  return {
    status: statusCode,
    headers: responseHeaders,
    json: rawBody ? (JSON.parse(rawBody) as Record<string, any>) : {},
  };
}

function buildTestRuntime(tokens: Record<string, VerifiedFirebaseToken>): {
  runtime: ServerlessRuntime;
  repo: FirestoreRepository;
  claimsSynced: Array<{ uid: string; role: string }>;
} {
  const adapter = new InMemoryFirestoreAdapter();
  const repo = new FirestoreRepository(adapter);
  const claimsSynced: Array<{ uid: string; role: string }> = [];
  const config = loadConfig({
    NODE_ENV: 'production',
    PORT: '3000',
    APP_ORIGIN: 'https://timgad-tawny.vercel.app',
    DB_PROVIDER: 'firestore',
    FIREBASE_PROJECT_ID: 'milev-6d087',
    FIREBASE_CLIENT_EMAIL: 'test@milev-6d087.iam.gserviceaccount.com',
    FIREBASE_PRIVATE_KEY: 'test-private-key',
  });

  const runtime: ServerlessRuntime = {
    config,
    repo,
    verifyIdToken: async (idToken: string) => {
      const match = tokens[idToken];
      if (!match) {
        throw new UnauthorizedError('INVALID_FIREBASE_TOKEN', 'Invalid Firebase ID token.');
      }
      return match;
    },
    setCustomClaims: async (uid, role) => {
      claimsSynced.push({ uid, role });
    },
  };

  return { runtime, repo, claimsSynced };
}

test('Vercel Serverless API enforces Firebase Auth, optional email verification, Custom Claims RBAC, and removes legacy routes', async () => {
  const tokens: Record<string, VerifiedFirebaseToken> = {
    firebase_test_token_verified_1: {
      uid: 'fb_uid_verified_1',
      email: 'pioneer1@example.com',
      emailVerified: true,
      name: 'Pioneer One',
      picture: null,
      signInProvider: 'google.com',
      customClaims: {},
    },
    firebase_test_token_verified_2: {
      uid: 'fb_uid_verified_2',
      email: 'pioneer2@example.com',
      emailVerified: true,
      name: 'Pioneer Two',
      picture: null,
      signInProvider: 'password',
      customClaims: {},
    },
    firebase_test_token_unverified: {
      uid: 'fb_uid_unverified',
      email: 'unverified@example.com',
      emailVerified: false,
      name: 'Unverified User',
      picture: null,
      signInProvider: 'password',
      customClaims: {},
    },
    firebase_test_token_admin_role: {
      uid: 'fb_uid_admin',
      email: 'admin@milev.app',
      emailVerified: true,
      name: 'MILEV Admin',
      picture: null,
      signInProvider: 'google.com',
      customClaims: { admin: true, role: 'admin' },
    },
  };

  const { runtime, repo, claimsSynced } = buildTestRuntime(tokens);
  await repo.seedSystemCommunityPosts();
  setServerlessTestRuntimeOverride(runtime);

  try {
    // 1. Health check reports Firebase Auth + Firestore cleanly (no Telegram status)
    const healthRes = await invokeServerless(healthHandler, {
      method: 'GET',
      url: '/api/health',
    });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.json.authMode, 'firebase-auth');
    assert.equal(healthRes.json.database.provider, 'firebase-cloud-firestore');
    assert.equal(healthRes.json.database.projectId, 'milev-6d087');
    assert.equal('telegramConfigured' in healthRes.json, false);

    // 2. Removed legacy routes respond 404
    const removedTelegramRoute = await invokeServerless(authHandler, {
      method: 'POST',
      url: '/api/auth/telegram',
      body: { initData: 'test' },
    });
    assert.equal(removedTelegramRoute.status, 404);

    const removedLegacyRoute = await invokeServerless(authHandler, {
      method: 'POST',
      url: '/api/auth/link-legacy',
      headers: { authorization: 'Bearer firebase_test_token_verified_1' },
      body: { recoveryCode: 'ABC123' },
    });
    assert.equal(removedLegacyRoute.status, 404);

    const removedAdminCodeRoute = await invokeServerless(adminHandler, {
      method: 'POST',
      url: '/api/admin/legacy-recovery-codes',
      headers: { authorization: 'Bearer firebase_test_token_admin_role' },
      body: { targetUserId: '123' },
    });
    assert.equal(removedAdminCodeRoute.status, 404);

    // 3. Create two verified Firebase sessions & sync profiles
    const s1 = await invokeServerless(authHandler, {
      method: 'POST',
      url: '/api/auth/session',
      headers: { authorization: 'Bearer firebase_test_token_verified_1' },
      body: { language: 'ar' },
    });
    assert.equal(s1.status, 200);
    assert.equal(s1.json.user.email, 'pioneer1@example.com');
    assert.equal(s1.json.user.emailVerified, true);
    assert.equal(s1.json.user.firebaseUid, 'fb_uid_verified_1');
    assert.equal('telegramUserId' in s1.json.user, false);

    const s2 = await invokeServerless(authHandler, {
      method: 'POST',
      url: '/api/auth/session',
      headers: { authorization: 'Bearer firebase_test_token_verified_2' },
    });
    assert.equal(s2.status, 200);

    // 4. Unverified email user (emailVerified: false) enters directly and is NOT blocked by API mutations
    const su = await invokeServerless(authHandler, {
      method: 'POST',
      url: '/api/auth/session',
      headers: { authorization: 'Bearer firebase_test_token_unverified' },
    });
    assert.equal(su.status, 200);
    assert.equal(su.json.user.emailVerified, false);
    assert.equal(su.json.emailVerified, false);

    const unverifiedClaim = await invokeServerless(rewardsHandler, {
      method: 'POST',
      url: '/api/rewards/daily-claim',
      headers: { authorization: 'Bearer firebase_test_token_unverified' },
      body: {},
    });
    assert.equal(unverifiedClaim.status, 200);

    const unverifiedTransfer = await invokeServerless(usersHandler, {
      method: 'POST',
      url: '/api/users/me/transfers',
      headers: { authorization: 'Bearer firebase_test_token_unverified' },
      body: { recipient: s2.json.user.id, amount: 10, idempotencyKey: 'key-unverified-1' },
    });
    assert.equal(unverifiedTransfer.status, 200);
    assert.equal(unverifiedTransfer.json.balance.milevBalance, 150);

    const unverifiedReferral = await invokeServerless(referralsHandler, {
      method: 'POST',
      url: '/api/referrals/apply',
      headers: { authorization: 'Bearer firebase_test_token_unverified' },
      body: { referralCode: s1.json.summary.referralCode },
    });
    assert.equal(unverifiedReferral.status, 200);

    const unverifiedPost = await invokeServerless(communityHandler, {
      method: 'POST',
      url: '/api/community/posts',
      headers: { authorization: 'Bearer firebase_test_token_unverified' },
      body: { content: 'Allowed without mandatory email verification' },
    });
    assert.equal(unverifiedPost.status, 201);

    // 5. Verified user claims daily reward, transfers, checks notifications & mark-all-read
    const s1BeforeRes = await invokeServerless(usersHandler, {
      method: 'GET',
      url: '/api/users/me/balance',
      headers: { authorization: 'Bearer firebase_test_token_verified_1' },
    });
    assert.equal(s1BeforeRes.status, 200);
    const s1BeforeBalance = Number(s1BeforeRes.json.balance.milevBalance);

    const claimRes = await invokeServerless(rewardsHandler, {
      method: 'POST',
      url: '/api/rewards/daily-claim',
      headers: { authorization: 'Bearer firebase_test_token_verified_1' },
      body: {},
    });
    assert.equal(claimRes.status, 200);

    const transferRes = await invokeServerless(usersHandler, {
      method: 'POST',
      url: '/api/users/me/transfers',
      headers: { authorization: 'Bearer firebase_test_token_verified_1' },
      body: { recipient: 'pioneer2@example.com', amount: 25, idempotencyKey: 'tx-vercel-1' },
    });
    assert.equal(transferRes.status, 200);
    assert.equal(transferRes.json.balance.milevBalance, s1BeforeBalance + 10 - 25);

    const recipientBalanceRes = await invokeServerless(usersHandler, {
      method: 'GET',
      url: '/api/users/me/balance',
      headers: { authorization: 'Bearer firebase_test_token_verified_2' },
    });
    assert.equal(recipientBalanceRes.status, 200);
    assert.equal(recipientBalanceRes.json.balance.milevBalance, 185);

    const notifList = await invokeServerless(notificationsHandler, {
      method: 'GET',
      url: '/api/notifications',
      headers: { authorization: 'Bearer firebase_test_token_verified_1' },
    });
    assert.equal(notifList.status, 200);
    assert.ok(notifList.json.items.length >= 1);

    const notifReadAll = await invokeServerless(notificationsHandler, {
      method: 'POST',
      url: '/api/notifications?action=read-all',
      headers: { authorization: 'Bearer firebase_test_token_verified_1' },
    });
    assert.equal(notifReadAll.status, 200);
    assert.equal(notifReadAll.json.ok, true);

    // 6. Non-admin & DB-only admin without Custom Claim strictly rejected
    const nonAdminRes = await invokeServerless(adminHandler, {
      method: 'GET',
      url: '/api/admin/config',
      headers: { authorization: 'Bearer firebase_test_token_verified_1' },
    });
    assert.equal(nonAdminRes.status, 403);

    const adminSynced = await repo.upsertFirebaseUser({
      firebaseUid: 'fb_uid_admin',
      email: 'admin@milev.app',
      emailVerified: true,
      displayName: 'MILEV Admin',
      photoUrl: null,
      signInProvider: 'google.com',
    });
    await repo.updateUserRole(adminSynced.user.id, adminSynced.user.id, 'admin');
    await repo.updateUserRole(adminSynced.user.id, s1.json.user.id, 'admin');

    const missingClaimRes = await invokeServerless(adminHandler, {
      method: 'GET',
      url: '/api/admin/config',
      headers: { authorization: 'Bearer firebase_test_token_verified_1' },
    });
    assert.equal(missingClaimRes.status, 403);
    assert.equal(missingClaimRes.json.error.code, 'ADMIN_CLAIM_REQUIRED');

    const promoteRes = await invokeServerless(adminHandler, {
      method: 'PATCH',
      url: `/api/admin/users/${s2.json.user.id}/role`,
      headers: { authorization: 'Bearer firebase_test_token_admin_role' },
      body: { role: 'admin' },
    });
    assert.equal(promoteRes.status, 200);
    assert.equal(promoteRes.json.user.role, 'admin');
    assert.ok(claimsSynced.some((c) => c.uid === 'fb_uid_verified_2' && c.role === 'admin'));
  } finally {
    setServerlessTestRuntimeOverride(null);
  }
});

test('Frontend auth helpers format Firebase handles cleanly and allow direct session sync when emailVerified is false', async () => {
  const sampleUser = {
    id: 'u1',
    firebaseUid: 'fb1',
    email: 'adem.benmaza@example.com',
    emailVerified: false,
    authProvider: 'password',
    photoUrl: null,
    username: null,
    firstName: 'Adem',
    lastName: null,
    languageCode: 'en',
    isPremium: false,
    role: 'pioneer',
    createdAt: '2026-12-08T00:00:00.000Z',
    lastLoginAt: '2026-12-08T00:00:00.000Z',
  };

  let syncCalled = false;
  const unverifiedSync = await resolveFirebaseSessionSync(
    {
      syncFirebaseSession: async () => {
        syncCalled = true;
        return {
          verificationMode: 'server_verified',
          authMethod: 'firebase',
          emailVerified: false,
          user: sampleUser,
          preferences: {
            theme: 'auto',
            language: 'en',
            notificationsEnabled: true,
            soundEnabled: true,
            batterySaver: false,
            hideBalances: false,
          },
        };
      },
    },
    { emailVerified: false, providerId: 'password' },
    createDefaultAuthSessionState()
  );
  assert.equal(syncCalled, true);
  assert.equal(unverifiedSync.status, 'authenticated');
  assert.equal(unverifiedSync.authSession.displayUser.emailVerified, false);

  const googleUser = {
    ...sampleUser,
    emailVerified: true,
    authProvider: 'google.com',
  };
  assert.equal(formatUserHandle(googleUser), 'adem.benmaza@example.com');
  assert.equal(resolveSourceLabelKey(googleUser), 'firebaseGoogleSource');
  assert.match(mapFirebaseAuthError({ code: 'auth/wrong-password' }, 'en'), /Incorrect/i);
  assert.match(mapFirebaseAuthError({ code: 'auth/email-already-in-use' }, 'ar'), /مسجل/);
});

test('Vercel config and built PWA artifacts match production security requirements', () => {
  const vercelRaw = fs.readFileSync(path.join(ROOT_DIR, 'vercel.json'), 'utf8');
  const vercelCfg = JSON.parse(vercelRaw) as {
    buildCommand: string;
    outputDirectory: string;
    rewrites: Array<{ source: string; destination: string }>;
  };
  assert.equal(vercelCfg.buildCommand, 'npm run build');
  assert.equal(vercelCfg.outputDirectory, 'dist');
  assert.ok(
    vercelCfg.rewrites.some((r) => r.destination === '/index.html' && r.source.includes('manifest'))
  );

  for (const iconFile of [
    'public/icon.svg',
    'public/pwa-192x192.png',
    'public/pwa-512x512.png',
    'public/pwa-maskable-512x512.png',
    'public/apple-touch-icon.png',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT_DIR, iconFile)), `Missing PWA asset: ${iconFile}`);
  }

  const distDir = path.join(ROOT_DIR, 'dist');
  if (fs.existsSync(distDir)) {
    const manifestPath = path.join(distDir, 'manifest.webmanifest');
    const swPath = path.join(distDir, 'sw.js');
    assert.ok(fs.existsSync(manifestPath), 'Expected dist/manifest.webmanifest');
    assert.ok(fs.existsSync(swPath), 'Expected dist/sw.js');

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      short_name: string;
      display: string;
      start_url: string;
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
    };
    assert.equal(manifest.short_name, 'MILEV');
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.start_url, '/');
    assert.ok(manifest.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'));

    const swCode = fs.readFileSync(swPath, 'utf8');
    assert.ok(swCode.includes('\\/api\\/'), 'Expected /api/ exclusion in Workbox sw.js');
    assert.ok(swCode.includes('NetworkOnly'), 'Expected NetworkOnly strategy in Workbox sw.js');

    const assetsDir = path.join(distDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      for (const file of fs.readdirSync(assetsDir)) {
        if (!file.endsWith('.js')) continue;
        const js = fs.readFileSync(path.join(assetsDir, file), 'utf8');
        assert.equal(
          js.includes('FIREBASE_SERVICE_ACCOUNT_JSON'),
          false,
          `Client bundle ${file} must never reference FIREBASE_SERVICE_ACCOUNT_JSON`
        );
      }
    }
  }
});
