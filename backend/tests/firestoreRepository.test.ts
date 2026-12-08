import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { loadConfig, resolveActiveStorageBackend, type AppConfig } from '../src/config/env.js';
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
import { signTelegramInitDataForTest } from '../src/security/telegramAuth.js';
import { buildApiUrl, resolveApiBaseUrl } from '../../src/services/apiClient.js';

const BOT_TOKEN = '9988776655:TEST_FIRESTORE_BOT_TOKEN';

interface QueryFilter {
  field: string;
  op: FirestoreWhereOperator;
  value: unknown;
}

class FakeFirestoreAdapter implements FirestoreAdapter {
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
        const prev = this.docs.get(fullPath);
        const next =
          options?.merge && prev ? { ...prev, ...this.cloneRecord(data) } : this.cloneRecord(data);
        this.docs.set(fullPath, next);
      },
      update: async (data) => {
        const prev = this.docs.get(fullPath);
        if (!prev) {
          throw new Error(`Document not found for update: ${fullPath}`);
        }
        this.docs.set(fullPath, { ...prev, ...this.cloneRecord(data) });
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

  public doc(path: string): FirestoreDocRef {
    return this.makeDocRef(path);
  }

  public async runTransaction<T>(fn: (tx: FirestoreTransaction) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const staged = new Map<string, Record<string, unknown>>();
      for (const [k, v] of this.docs.entries()) {
        staged.set(k, this.cloneRecord(v));
      }

      let writesStarted = false;
      const pendingOps: Array<() => void> = [];

      const tx: FirestoreTransaction = {
        get: async (ref) => {
          if (writesStarted) {
            throw new Error(
              'Firestore transaction violation: all reads must execute before any writes.'
            );
          }
          const data = staged.get(ref.path);
          return {
            id: ref.id,
            exists: Boolean(data),
            data: () => (data ? this.cloneRecord(data) : undefined),
          };
        },
        set: (ref, data, options) => {
          writesStarted = true;
          pendingOps.push(() => {
            const prev = staged.get(ref.path);
            const next =
              options?.merge && prev
                ? { ...prev, ...this.cloneRecord(data) }
                : this.cloneRecord(data);
            staged.set(ref.path, next);
          });
        },
        update: (ref, data) => {
          writesStarted = true;
          pendingOps.push(() => {
            const prev = staged.get(ref.path);
            if (!prev) {
              throw new Error(`Missing document for tx.update: ${ref.path}`);
            }
            staged.set(ref.path, { ...prev, ...this.cloneRecord(data) });
          });
        },
        delete: (ref) => {
          writesStarted = true;
          pendingOps.push(() => {
            staged.delete(ref.path);
          });
        },
      };

      const result = await fn(tx);
      for (const op of pendingOps) {
        op();
      }
      this.docs = staged;
      return result;
    };

    const nextTask = this.txQueue.then(run, run);
    this.txQueue = nextTask.catch(() => undefined);
    return nextTask;
  }

  public rawDocsSnapshot(): Map<string, Record<string, unknown>> {
    return this.docs;
  }
}

function createFirestoreTestConfig(): AppConfig {
  return {
    nodeEnv: 'production',
    port: 0,
    appOrigins: ['https://timgad-tawny.vercel.app'],
    dbProvider: 'firestore',
    databaseUrl: null,
    firebaseProjectId: 'milev-6d087',
    firebaseDatabaseId: null,
    firebaseServiceAccountJson: '{"project_id":"milev-6d087","client_email":"test@milev-6d087.iam.gserviceaccount.com","private_key":"test"}',
    firebaseClientEmail: null,
    firebasePrivateKey: null,
    firebaseUseAdc: false,
    telegramBotToken: BOT_TOKEN,
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    initDataMaxAgeSeconds: 300,
    sessionTtlHours: 24,
    trustProxy: true,
  };
}

function buildSignedInitData(user: {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
}) {
  return signTelegramInitDataForTest(
    {
      auth_date: String(Math.floor(Date.now() / 1000)),
      query_id: `q-${user.id}`,
      user: JSON.stringify(user),
    },
    BOT_TOKEN
  );
}

function extractCookieHeader(res: Response): string {
  const raw = res.headers.get('set-cookie') || '';
  const match = /milev_session=([^;]+)/.exec(raw);
  assert.ok(match, 'Expected milev_session cookie');
  return `milev_session=${match[1]}`;
}

test('loadConfig and resolveActiveStorageBackend select Firestore cleanly and preserve PostgreSQL rollback', () => {
  const firestoreCfg = loadConfig({
    NODE_ENV: 'production',
    DB_PROVIDER: 'firestore',
    FIREBASE_PROJECT_ID: 'milev-6d087',
    FIREBASE_CLIENT_EMAIL: 'firebase-adminsdk@milev-6d087.iam.gserviceaccount.com',
    FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nTEST\\n-----END PRIVATE KEY-----\\n',
    TELEGRAM_BOT_TOKEN: BOT_TOKEN,
    SESSION_SECRET: 's'.repeat(40),
  });
  assert.equal(resolveActiveStorageBackend(firestoreCfg), 'firestore');
  assert.equal(firestoreCfg.firebaseProjectId, 'milev-6d087');
  assert.deepEqual(firestoreCfg.appOrigins, ['https://timgad-tawny.vercel.app']);

  const autoFirestoreCfg = loadConfig({
    NODE_ENV: 'production',
    FIREBASE_SERVICE_ACCOUNT_JSON: '{"client_email":"svc@milev-6d087.iam.gserviceaccount.com","private_key":"k"}',
    DATABASE_URL: 'postgres://user:pass@localhost:5432/milev',
    TELEGRAM_BOT_TOKEN: BOT_TOKEN,
    SESSION_SECRET: 's'.repeat(40),
  });
  assert.equal(resolveActiveStorageBackend(autoFirestoreCfg), 'firestore');

  const rollbackPostgresCfg = loadConfig({
    NODE_ENV: 'production',
    DB_PROVIDER: 'postgres',
    DATABASE_URL: 'postgres://user:pass@localhost:5432/milev',
    TELEGRAM_BOT_TOKEN: BOT_TOKEN,
    SESSION_SECRET: 's'.repeat(40),
  });
  assert.equal(resolveActiveStorageBackend(rollbackPostgresCfg), 'postgres');

  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'production',
        DB_PROVIDER: 'firestore',
        TELEGRAM_BOT_TOKEN: BOT_TOKEN,
        SESSION_SECRET: 's'.repeat(40),
      }),
    /Firebase Admin credentials/
  );
});

test('FirestoreRepository integrates with Express, reports /api/health, and supports Telegram login across Vercel <-> Render', async () => {
  const adapter = new FakeFirestoreAdapter();
  const repo = new FirestoreRepository(adapter);
  await Promise.all([repo.seedSystemCommunityPosts(), repo.seedSystemCommunityPosts()]);

  const config = createFirestoreTestConfig();
  const app = createApp({ config, repo, enableRateLimit: false });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const vercelOrigin = 'https://timgad-tawny.vercel.app';

  try {
    // 1. /api/health reports Firestore without leaking credentials
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthText = await healthRes.text();
    assert.ok(!healthText.includes('private_key'));
    const health = JSON.parse(healthText) as {
      status: string;
      storage: string;
      database: { connected: boolean; type: string; provider: string; projectId: string };
    };
    assert.equal(health.status, 'ok');
    assert.equal(health.storage, 'firestore');
    assert.deepEqual(health.database, {
      connected: true,
      type: 'firestore',
      provider: 'firebase-cloud-firestore',
      projectId: 'milev-6d087',
    });

    // 2. First Telegram login creates user, starter balance, referral code, preferences & welcome notification
    const initData = buildSignedInitData({
      id: 88990011,
      first_name: 'Adel',
      last_name: 'Benmaza',
      username: 'adel_milev',
      language_code: 'ar',
      is_premium: true,
    });

    const loginRes = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: {
        Origin: vercelOrigin,
        'Content-Type': 'application/json',
        'X-Forwarded-Proto': 'https',
      },
      body: JSON.stringify({ initData }),
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.headers.get('access-control-allow-origin'), vercelOrigin);
    assert.equal(loginRes.headers.get('access-control-allow-credentials'), 'true');
    const setCookie = loginRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('HttpOnly'));
    assert.ok(setCookie.includes('Secure'));
    assert.ok(setCookie.includes('SameSite=None'));
    assert.ok(setCookie.includes('Partitioned'));

    const cookie = extractCookieHeader(loginRes);
    const loginBody = (await loginRes.json()) as {
      user: { id: string; telegramUserId: number; role: string };
      preferences: { language: string; theme: string };
      csrfToken: string;
    };
    assert.equal(loginBody.user.telegramUserId, 88990011);
    assert.equal(loginBody.user.role, 'pioneer');
    assert.equal(loginBody.preferences.language, 'ar');

    // 3. Returning login keeps identical user ID and updates profile without duplication
    const login2Res = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { Origin: vercelOrigin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    });
    assert.equal(login2Res.status, 200);
    const login2Body = (await login2Res.json()) as { user: { id: string } };
    assert.equal(login2Body.user.id, loginBody.user.id);

    // 4. Preferences update persists
    const prefRes = await fetch(`${baseUrl}/api/users/me/preferences`, {
      method: 'PATCH',
      headers: {
        Origin: vercelOrigin,
        'Content-Type': 'application/json',
        Cookie: cookie,
        'X-CSRF-Token': loginBody.csrfToken,
      },
      body: JSON.stringify({ theme: 'light', hideBalances: true }),
    });
    assert.equal(prefRes.status, 200);

    const meRes = await fetch(`${baseUrl}/api/users/me`, {
      headers: { Origin: vercelOrigin, Cookie: cookie },
    });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as {
      preferences: { theme: string; hideBalances: boolean };
      summary: { milevBalance: number; referralCode: string; xp: number };
    };
    assert.equal(meBody.preferences.theme, 'light');
    assert.equal(meBody.preferences.hideBalances, true);
    assert.equal(meBody.summary.milevBalance, 150);
    assert.ok(meBody.summary.referralCode.startsWith('MILEV-'));

    // 5. Notifications list & mark read-all
    const notifRes = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Origin: vercelOrigin, Cookie: cookie },
    });
    assert.equal(notifRes.status, 200);
    const notifBody = (await notifRes.json()) as {
      items: Array<{ id: string; read: boolean; titleKey: string }>;
    };
    assert.equal(notifBody.items.length, 1);
    assert.equal(notifBody.items[0].read, false);

    const readAllRes = await fetch(`${baseUrl}/api/notifications/read-all`, {
      method: 'POST',
      headers: {
        Origin: vercelOrigin,
        Cookie: cookie,
        'X-CSRF-Token': loginBody.csrfToken,
      },
    });
    assert.equal(readAllRes.status, 200);
    const readAllBody = (await readAllRes.json()) as { updatedCount: number };
    assert.equal(readAllBody.updatedCount, 1);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('FirestoreRepository enforces atomic rewards, referrals, transfers, community, and RBAC + audit logs', async () => {
  const adapter = new FakeFirestoreAdapter();
  const repo = new FirestoreRepository(adapter);
  await repo.seedSystemCommunityPosts();

  const config = createFirestoreTestConfig();
  const app = createApp({ config, repo, enableRateLimit: false });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function signInUser(tgUser: { id: number; first_name: string; username: string }) {
    const res = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: buildSignedInitData(tgUser) }),
    });
    assert.equal(res.status, 200);
    const cookie = extractCookieHeader(res);
    const body = (await res.json()) as {
      user: { id: string; role: string };
      csrfToken: string;
    };
    return { ...body, cookie };
  }

  try {
    const alice = await signInUser({ id: 10001, first_name: 'Alice', username: 'alice_fs' });
    const bob = await signInUser({ id: 20002, first_name: 'Bob', username: 'bob_fs' });

    // 1. Concurrent daily bonus claims only reward once
    const [claim1, claim2] = await Promise.all([
      fetch(`${baseUrl}/api/rewards/daily-claim`, {
        method: 'POST',
        headers: { Cookie: alice.cookie, 'X-CSRF-Token': alice.csrfToken },
      }),
      fetch(`${baseUrl}/api/rewards/daily-claim`, {
        method: 'POST',
        headers: { Cookie: alice.cookie, 'X-CSRF-Token': alice.csrfToken },
      }),
    ]);
    assert.equal(claim1.status, 200);
    assert.equal(claim2.status, 200);
    const claimBodies = (await Promise.all([claim1.json(), claim2.json()])) as Array<{
      alreadyClaimed: boolean;
      progress: { xp: number; streakDays: number };
    }>;
    assert.deepEqual(claimBodies.map((b) => b.alreadyClaimed).sort(), [false, true]);

    // 2. Concurrent task completions only reward once
    const [task1, task2] = await Promise.all([
      fetch(`${baseUrl}/api/rewards/tasks/task-yt/complete`, {
        method: 'POST',
        headers: { Cookie: alice.cookie, 'X-CSRF-Token': alice.csrfToken },
      }),
      fetch(`${baseUrl}/api/rewards/tasks/task-yt/complete`, {
        method: 'POST',
        headers: { Cookie: alice.cookie, 'X-CSRF-Token': alice.csrfToken },
      }),
    ]);
    assert.equal(task1.status, 200);
    assert.equal(task2.status, 200);
    const taskBodies = (await Promise.all([task1.json(), task2.json()])) as Array<{
      alreadyCompleted: boolean;
    }>;
    assert.deepEqual(taskBodies.map((b) => b.alreadyCompleted).sort(), [false, true]);

    // Alice started at 150 + 10 (daily) + 5 (task-yt) = 165
    const aliceBalRes = await fetch(`${baseUrl}/api/users/me/balance`, {
      headers: { Cookie: alice.cookie },
    });
    assert.equal(aliceBalRes.status, 200);
    const aliceBal = (await aliceBalRes.json()) as { balance: { milevBalance: number } };
    assert.equal(aliceBal.balance.milevBalance, 165);

    // 3. Referrals: Alice gets code, self-referral blocked, Bob applies Alice's code, duplicate blocked
    const aliceRefRes = await fetch(`${baseUrl}/api/referrals/me`, {
      headers: { Cookie: alice.cookie },
    });
    assert.equal(aliceRefRes.status, 200);
    const aliceRef = (await aliceRefRes.json()) as {
      summary: { referralCode: string; totalReferrals: number };
    };

    const selfRefRes = await fetch(`${baseUrl}/api/referrals/apply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: alice.cookie,
        'X-CSRF-Token': alice.csrfToken,
      },
      body: JSON.stringify({ referralCode: aliceRef.summary.referralCode }),
    });
    assert.equal(selfRefRes.status, 400);

    const bobApplyRes = await fetch(`${baseUrl}/api/referrals/apply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: bob.cookie,
        'X-CSRF-Token': bob.csrfToken,
      },
      body: JSON.stringify({ referralCode: aliceRef.summary.referralCode }),
    });
    assert.equal(bobApplyRes.status, 200);
    const bobApplyBody = (await bobApplyRes.json()) as {
      alreadyApplied: boolean;
      balance: { milevBalance: number };
    };
    assert.equal(bobApplyBody.alreadyApplied, false);
    assert.equal(bobApplyBody.balance.milevBalance, 175); // 150 + 25

    const bobApplyAgainRes = await fetch(`${baseUrl}/api/referrals/apply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: bob.cookie,
        'X-CSRF-Token': bob.csrfToken,
      },
      body: JSON.stringify({ referralCode: aliceRef.summary.referralCode }),
    });
    assert.equal(bobApplyAgainRes.status, 200);
    const bobApplyAgainBody = (await bobApplyAgainRes.json()) as {
      alreadyApplied: boolean;
      balance: { milevBalance: number };
    };
    assert.equal(bobApplyAgainBody.alreadyApplied, true);
    assert.equal(bobApplyAgainBody.balance.milevBalance, 175);

    // 4. Transfers: validation, insufficient balance, atomic transfer, idempotencyKey deduplication
    const badTransferRes = await fetch(`${baseUrl}/api/users/me/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: alice.cookie,
        'X-CSRF-Token': alice.csrfToken,
      },
      body: JSON.stringify({
        recipient: '@bob_fs',
        amount: 99999,
        idempotencyKey: 'tx-too-large-1',
      }),
    });
    assert.equal(badTransferRes.status, 400);

    // Alice has 165 + 25 (referral) = 190. Transfer 40 to @bob_fs -> Alice 150, Bob 215
    const txPayload = {
      recipient: '@bob_fs',
      amount: 40,
      idempotencyKey: 'tx-alice-to-bob-001',
    };
    const txRes1 = await fetch(`${baseUrl}/api/users/me/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: alice.cookie,
        'X-CSRF-Token': alice.csrfToken,
      },
      body: JSON.stringify(txPayload),
    });
    assert.equal(txRes1.status, 200);
    const txBody1 = (await txRes1.json()) as {
      alreadyProcessed: boolean;
      balance: { milevBalance: number };
    };
    assert.equal(txBody1.alreadyProcessed, false);
    assert.equal(txBody1.balance.milevBalance, 150);

    // Duplicate idempotencyKey must not deduct again
    const txRes2 = await fetch(`${baseUrl}/api/users/me/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: alice.cookie,
        'X-CSRF-Token': alice.csrfToken,
      },
      body: JSON.stringify(txPayload),
    });
    assert.equal(txRes2.status, 200);
    const txBody2 = (await txRes2.json()) as {
      alreadyProcessed: boolean;
      balance: { milevBalance: number };
    };
    assert.equal(txBody2.alreadyProcessed, true);
    assert.equal(txBody2.balance.milevBalance, 150);

    // 5. Community posts, likes, comments
    const postRes = await fetch(`${baseUrl}/api/community/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: alice.cookie,
        'X-CSRF-Token': alice.csrfToken,
      },
      body: JSON.stringify({ content: 'Cloud Firestore migration active!' }),
    });
    assert.equal(postRes.status, 201);
    const { post } = (await postRes.json()) as { post: { id: string } };

    const likeRes = await fetch(`${baseUrl}/api/community/posts/${post.id}/like`, {
      method: 'POST',
      headers: { Cookie: bob.cookie, 'X-CSRF-Token': bob.csrfToken },
    });
    assert.equal(likeRes.status, 200);
    const likeBody = (await likeRes.json()) as { likedByMe: boolean; likesCount: number };
    assert.deepEqual(likeBody, { likedByMe: true, likesCount: 1 });

    const commentRes = await fetch(`${baseUrl}/api/community/posts/${post.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: bob.cookie,
        'X-CSRF-Token': bob.csrfToken,
      },
      body: JSON.stringify({ text: 'Verified end-to-end!' }),
    });
    assert.equal(commentRes.status, 201);

    // 6. RBAC: non-admin pioneer rejected with 403, promoted admin succeeds and records audit log
    const nonAdminRes = await fetch(`${baseUrl}/api/admin/config`, {
      headers: { Cookie: alice.cookie },
    });
    assert.equal(nonAdminRes.status, 403);

    // Promote Alice in authoritative Firestore document
    const rawUsers = adapter.rawDocsSnapshot();
    const aliceDoc = rawUsers.get(`users/${alice.user.id}`);
    assert.ok(aliceDoc);
    aliceDoc.role = 'admin';

    const adminPatchRes = await fetch(`${baseUrl}/api/admin/config`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: alice.cookie,
        'X-CSRF-Token': alice.csrfToken,
      },
      body: JSON.stringify({ dailyBonusMilev: 20, dailyBonusXp: 50 }),
    });
    assert.equal(adminPatchRes.status, 200);
    const adminConfigBody = (await adminPatchRes.json()) as {
      config: { dailyBonusMilev: number; dailyBonusXp: number; updatedByUserId: string };
    };
    assert.equal(adminConfigBody.config.dailyBonusMilev, 20);
    assert.equal(adminConfigBody.config.updatedByUserId, alice.user.id);

    const auditRes = await fetch(`${baseUrl}/api/admin/audit-logs`, {
      headers: { Cookie: alice.cookie },
    });
    assert.equal(auditRes.status, 200);
    const auditBody = (await auditRes.json()) as {
      items: Array<{ action: string; actorUserId: string }>;
    };
    assert.equal(auditBody.items.length, 1);
    assert.equal(auditBody.items[0].action, 'UPDATE_SYSTEM_CONFIG');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('apiClient builds production URLs pointing at Render backend for all migrated routes', () => {
  const prodBase = resolveApiBaseUrl({ PROD: true });
  assert.equal(prodBase, 'https://milev.onrender.com');
  assert.equal(
    buildApiUrl('/api/users/me/transfers', prodBase),
    'https://milev.onrender.com/api/users/me/transfers'
  );
  assert.equal(
    buildApiUrl('/api/referrals/apply', prodBase),
    'https://milev.onrender.com/api/referrals/apply'
  );
  assert.equal(
    buildApiUrl('/api/notifications', prodBase),
    'https://milev.onrender.com/api/notifications'
  );
});
