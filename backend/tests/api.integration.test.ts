import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../src/app.js';
import type { AppConfig } from '../src/config/env.js';
import { DevMemoryRepository } from '../src/database/devMemoryRepository.js';
import type { VerifiedFirebaseToken } from '../src/database/firebaseAdmin.js';
import type { MilevRepository } from '../src/database/types.js';
import { UnauthorizedError } from '../src/utils/errors.js';

function createTestConfig(): AppConfig {
  return {
    nodeEnv: 'test',
    port: 0,
    appOrigins: ['http://localhost:3000'],
    dbProvider: 'auto',
    firebaseProjectId: 'milev-6d087',
    firebaseDatabaseId: null,
    firebaseServiceAccountJson: null,
    firebaseClientEmail: null,
    firebasePrivateKey: null,
    firebaseUseAdc: false,
    trustProxy: false,
  };
}

async function startTestServer(
  repo: MilevRepository = new DevMemoryRepository(),
  tokens: Record<string, VerifiedFirebaseToken> = {}
) {
  const config = createTestConfig();
  const app = createApp({
    config,
    repo,
    enableRateLimit: false,
    verifyIdToken: async (idToken: string) => {
      const match = tokens[idToken];
      if (!match) {
        throw new UnauthorizedError('INVALID_FIREBASE_TOKEN', 'Invalid Firebase ID token.');
      }
      return match;
    },
  });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    repo,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

test('health endpoint returns ok with Firebase Auth metadata', async () => {
  const srv = await startTestServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.status, 'ok');
    assert.equal(body.authMode, 'firebase-auth');
    assert.equal('telegramConfigured' in body, false);
  } finally {
    await srv.close();
  }
});

test('Firebase auth session sync is idempotent, allows unverified email, and supports logout', async () => {
  const tokens: Record<string, VerifiedFirebaseToken> = {
    firebase_test_token_pioneer_1: {
      uid: 'fb_uid_mourad',
      email: 'mourad@milev.app',
      emailVerified: false,
      name: 'Mourad Benmaza',
      picture: null,
      signInProvider: 'password',
      customClaims: {},
    },
  };
  const srv = await startTestServer(new DevMemoryRepository(), tokens);
  try {
    // First login
    const loginRes = await fetch(`${srv.baseUrl}/api/auth/session`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer firebase_test_token_pioneer_1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.headers.get('set-cookie'), null);

    const loginBody = (await loginRes.json()) as {
      verificationMode: string;
      authMethod: string;
      emailVerified: boolean;
      user: { id: string; firebaseUid: string; email: string };
      preferences: { language: string };
    };
    assert.equal(loginBody.verificationMode, 'server_verified');
    assert.equal(loginBody.authMethod, 'firebase');
    assert.equal(loginBody.emailVerified, false);
    assert.equal(loginBody.user.firebaseUid, 'fb_uid_mourad');
    assert.equal(loginBody.preferences.language, 'en');

    // Second login with same Firebase UID must reuse exact same user.id (no duplicate user row)
    const login2Res = await fetch(`${srv.baseUrl}/api/auth/session`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer firebase_test_token_pioneer_1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(login2Res.status, 200);
    const login2Body = (await login2Res.json()) as { user: { id: string } };
    assert.equal(login2Body.user.id, loginBody.user.id);

    // GET /api/auth/me works with Bearer token
    const meRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer firebase_test_token_pioneer_1' },
    });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as { user: { id: string } };
    assert.equal(meBody.user.id, loginBody.user.id);

    // Authenticated logout returns ok
    const logoutRes = await fetch(`${srv.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: 'Bearer firebase_test_token_pioneer_1' },
    });
    assert.equal(logoutRes.status, 200);
    const logoutBody = (await logoutRes.json()) as { ok: boolean };
    assert.equal(logoutBody.ok, true);
  } finally {
    await srv.close();
  }
});

test('Rejects unauthorized requests and returns 404 for removed legacy endpoints', async () => {
  const srv = await startTestServer();
  try {
    const protectedEndpoints = [
      { method: 'GET', path: '/api/auth/me' },
      { method: 'GET', path: '/api/users/me' },
      { method: 'PATCH', path: '/api/users/me/preferences' },
      { method: 'GET', path: '/api/activity' },
      { method: 'GET', path: '/api/rewards/progress' },
      { method: 'GET', path: '/api/community/posts' },
    ];

    for (const ep of protectedEndpoints) {
      const res = await fetch(`${srv.baseUrl}${ep.path}`, { method: ep.method });
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${ep.method} ${ep.path}`);
    }

    // Invalid Bearer token -> 401
    const badBearer = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer invalid_firebase_bearer_token_123' },
    });
    assert.equal(badBearer.status, 401);

    // Removed legacy routes -> 404
    for (const legacyPath of ['/api/auth/telegram', '/api/auth/link-legacy', '/api/admin/legacy-recovery-codes']) {
      const res = await fetch(`${srv.baseUrl}${legacyPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(res.status, 404, `Expected 404 for removed route ${legacyPath}`);
    }
  } finally {
    await srv.close();
  }
});

test('Enforces strict user data isolation and Zod payload validation', async () => {
  const tokens: Record<string, VerifiedFirebaseToken> = {
    firebase_test_token_alice_1: {
      uid: 'fb_alice',
      email: 'alice@example.com',
      emailVerified: true,
      name: 'Alice',
      picture: null,
      signInProvider: 'google.com',
      customClaims: {},
    },
    firebase_test_token_bob_1: {
      uid: 'fb_bob',
      email: 'bob@example.com',
      emailVerified: false,
      name: 'Bob',
      picture: null,
      signInProvider: 'password',
      customClaims: {},
    },
  };
  const srv = await startTestServer(new DevMemoryRepository(), tokens);
  try {
    // Authenticate User A & User B
    const resA = await fetch(`${srv.baseUrl}/api/auth/session`, {
      method: 'POST',
      headers: { Authorization: 'Bearer firebase_test_token_alice_1', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(resA.status, 200);

    const resB = await fetch(`${srv.baseUrl}/api/auth/session`, {
      method: 'POST',
      headers: { Authorization: 'Bearer firebase_test_token_bob_1', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(resB.status, 200);

    // User A updates language to 'ar' and claims daily bonus
    const prefResA = await fetch(`${srv.baseUrl}/api/users/me/preferences`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer firebase_test_token_alice_1',
      },
      body: JSON.stringify({ language: 'ar', batterySaver: true }),
    });
    assert.equal(prefResA.status, 200);

    const claimResA = await fetch(`${srv.baseUrl}/api/rewards/daily-claim`, {
      method: 'POST',
      headers: { Authorization: 'Bearer firebase_test_token_alice_1' },
    });
    assert.equal(claimResA.status, 200);
    const claimBodyA = (await claimResA.json()) as { progress: { xp: number; dailyClaimed: boolean } };
    assert.equal(claimBodyA.progress.xp, 345);
    assert.equal(claimBodyA.progress.dailyClaimed, true);

    // User B remains unaffected (isolated preferences, rewards, and activity)
    const userResB = await fetch(`${srv.baseUrl}/api/users/me`, {
      headers: { Authorization: 'Bearer firebase_test_token_bob_1' },
    });
    assert.equal(userResB.status, 200);
    const userBodyB = (await userResB.json()) as {
      preferences: { language: string; batterySaver: boolean };
      summary: { xp: number };
    };
    assert.equal(userBodyB.preferences.language, 'en');
    assert.equal(userBodyB.preferences.batterySaver, false);
    assert.equal(userBodyB.summary.xp, 320);

    // Zod rejects unknown fields / invalid enum values on preferences
    const invalidPref = await fetch(`${srv.baseUrl}/api/users/me/preferences`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer firebase_test_token_bob_1',
      },
      body: JSON.stringify({ language: 'es', extraAdminField: true }),
    });
    assert.equal(invalidPref.status, 400);

    // Zod rejects empty community post
    const emptyPost = await fetch(`${srv.baseUrl}/api/community/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer firebase_test_token_bob_1',
      },
      body: JSON.stringify({ content: '   ' }),
    });
    assert.equal(emptyPost.status, 400);
  } finally {
    await srv.close();
  }
});

test('Sanitizes unexpected database errors without leaking stack traces', async () => {
  const brokenRepo = new DevMemoryRepository();
  brokenRepo.healthCheck = async () => {
    throw new Error('ECONNREFUSED secret_internal_firestore_endpoint');
  };

  const srv = await startTestServer(brokenRepo);
  try {
    const res = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(res.status, 500);
    const text = await res.text();
    assert.ok(!text.includes('secret_internal_firestore_endpoint'));
    assert.ok(!text.includes('ECONNREFUSED'));
    const parsed = JSON.parse(text) as { error: { code: string } };
    assert.equal(parsed.error.code, 'INTERNAL_SERVER_ERROR');
  } finally {
    await srv.close();
  }
});
