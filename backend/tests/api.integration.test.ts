import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../src/app.js';
import type { AppConfig } from '../src/config/env.js';
import { DevMemoryRepository } from '../src/database/devMemoryRepository.js';
import type { MilevRepository } from '../src/database/types.js';
import { signTelegramInitDataForTest } from '../src/security/telegramAuth.js';

const SYNTHETIC_BOT_TOKEN = '987654321:TEST_BOT_TOKEN_INTEGRATION_ONLY';

function createTestConfig(): AppConfig {
  return {
    nodeEnv: 'test',
    port: 0,
    appOrigins: ['http://localhost:3000'],
    dbProvider: 'auto',
    databaseUrl: null,
    firebaseProjectId: 'milev-6d087',
    firebaseDatabaseId: null,
    firebaseServiceAccountJson: null,
    firebaseClientEmail: null,
    firebasePrivateKey: null,
    firebaseUseAdc: false,
    telegramBotToken: SYNTHETIC_BOT_TOKEN,
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    initDataMaxAgeSeconds: 300,
    sessionTtlHours: 24,
    trustProxy: false,
  };
}

async function startTestServer(repo: MilevRepository = new DevMemoryRepository()) {
  const config = createTestConfig();
  const app = createApp({ config, repo, enableRateLimit: false });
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

function buildSignedInitData(user: {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
}) {
  const now = Math.floor(Date.now() / 1000);
  return signTelegramInitDataForTest(
    {
      auth_date: String(now),
      query_id: `q-${user.id}`,
      user: JSON.stringify(user),
    },
    SYNTHETIC_BOT_TOKEN
  );
}

function extractSessionCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  assert.ok(raw, 'Expected Set-Cookie header');
  const match = /milev_session=([^;]+)/.exec(raw);
  assert.ok(match, 'Expected milev_session cookie');
  return `milev_session=${match[1]}`;
}

test('health endpoint returns ok', async () => {
  const srv = await startTestServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string; telegramConfigured: boolean };
    assert.equal(body.status, 'ok');
    assert.equal(body.telegramConfigured, true);
  } finally {
    await srv.close();
  }
});

test('Telegram auth establishes HttpOnly session, prevents duplicate users, and supports logout revocation', async () => {
  const srv = await startTestServer();
  try {
    const initData = buildSignedInitData({
      id: 424242,
      first_name: 'Mourad',
      last_name: 'Benmaza',
      username: 'milev_pioneer',
      language_code: 'fr',
      is_premium: true,
    });

    // First login
    const loginRes = await fetch(`${srv.baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    });
    assert.equal(loginRes.status, 200);
    const cookieHeader = extractSessionCookie(loginRes);
    assert.ok(loginRes.headers.get('set-cookie')?.includes('HttpOnly'));

    const loginBody = (await loginRes.json()) as {
      verificationMode: string;
      user: { id: string; telegramUserId: number };
      preferences: { language: string };
      csrfToken: string;
    };
    assert.equal(loginBody.verificationMode, 'server_verified');
    assert.equal(loginBody.user.telegramUserId, 424242);
    assert.equal(loginBody.preferences.language, 'fr');
    assert.ok(loginBody.csrfToken.length >= 20);

    // Second login with same Telegram ID must reuse exact same user.id (no duplicate user row)
    const login2Res = await fetch(`${srv.baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    });
    assert.equal(login2Res.status, 200);
    const login2Body = (await login2Res.json()) as { user: { id: string } };
    assert.equal(login2Body.user.id, loginBody.user.id);

    // GET /api/auth/me works with cookie
    const meRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as { user: { id: string }; csrfToken: string };
    assert.equal(meBody.user.id, loginBody.user.id);

    // Logout without CSRF fails (403)
    const logoutNoCsrf = await fetch(`${srv.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookieHeader },
    });
    assert.equal(logoutNoCsrf.status, 403);

    // Logout with valid CSRF revokes session (200)
    const logoutOk = await fetch(`${srv.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'X-CSRF-Token': meBody.csrfToken,
      },
    });
    assert.equal(logoutOk.status, 200);

    // Revoked session cookie must now be rejected (401)
    const afterLogoutMe = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(afterLogoutMe.status, 401);
  } finally {
    await srv.close();
  }
});

test('Rejects unauthorized requests and invalid payloads with strict status codes', async () => {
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

    // Invalid auth payload -> 400
    const badAuth = await fetch(`${srv.baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: '' }),
    });
    assert.equal(badAuth.status, 400);

    // Tampered initData -> 401
    const tampered = buildSignedInitData({ id: 555, first_name: 'Test' }).replace('555', '556');
    const badHashRes = await fetch(`${srv.baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: tampered }),
    });
    assert.equal(badHashRes.status, 401);
  } finally {
    await srv.close();
  }
});

test('Enforces strict user data isolation and Zod payload validation', async () => {
  const srv = await startTestServer();
  try {
    // Authenticate User A
    const resA = await fetch(`${srv.baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        initData: buildSignedInitData({ id: 10001, first_name: 'Alice', username: 'alice_a' }),
      }),
    });
    const cookieA = extractSessionCookie(resA);
    const bodyA = (await resA.json()) as { csrfToken: string };

    // Authenticate User B
    const resB = await fetch(`${srv.baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        initData: buildSignedInitData({ id: 20002, first_name: 'Bob', username: 'bob_b' }),
      }),
    });
    const cookieB = extractSessionCookie(resB);
    const bodyB = (await resB.json()) as { csrfToken: string };

    // User A updates language to 'ar' and claims daily bonus
    const prefResA = await fetch(`${srv.baseUrl}/api/users/me/preferences`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieA,
        'X-CSRF-Token': bodyA.csrfToken,
      },
      body: JSON.stringify({ language: 'ar', batterySaver: true }),
    });
    assert.equal(prefResA.status, 200);

    const claimResA = await fetch(`${srv.baseUrl}/api/rewards/daily-claim`, {
      method: 'POST',
      headers: {
        Cookie: cookieA,
        'X-CSRF-Token': bodyA.csrfToken,
      },
    });
    assert.equal(claimResA.status, 200);
    const claimBodyA = (await claimResA.json()) as { progress: { xp: number; dailyClaimed: boolean } };
    assert.equal(claimBodyA.progress.xp, 345);
    assert.equal(claimBodyA.progress.dailyClaimed, true);

    // User B remains unaffected (isolated preferences, rewards, and activity)
    const userResB = await fetch(`${srv.baseUrl}/api/users/me`, {
      headers: { Cookie: cookieB },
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
        Cookie: cookieB,
        'X-CSRF-Token': bodyB.csrfToken,
      },
      body: JSON.stringify({ language: 'es', extraAdminField: true }),
    });
    assert.equal(invalidPref.status, 400);

    // Zod rejects empty community post
    const emptyPost = await fetch(`${srv.baseUrl}/api/community/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieB,
        'X-CSRF-Token': bodyB.csrfToken,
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
    throw new Error('ECONNREFUSED postgres://secretuser:secretpass@10.0.0.1/milev');
  };

  const srv = await startTestServer(brokenRepo);
  try {
    const res = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(res.status, 500);
    const text = await res.text();
    assert.ok(!text.includes('secretpass'));
    assert.ok(!text.includes('ECONNREFUSED'));
    const parsed = JSON.parse(text) as { error: { code: string } };
    assert.equal(parsed.error.code, 'INTERNAL_SERVER_ERROR');
  } finally {
    await srv.close();
  }
});
