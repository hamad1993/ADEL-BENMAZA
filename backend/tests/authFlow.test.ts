import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config/env.js';
import { DevMemoryRepository } from '../src/database/devMemoryRepository.js';
import { signTelegramInitDataForTest } from '../src/security/telegramAuth.js';
import {
  buildApiUrl,
  resolveApiBaseUrl,
  type BackendAuthResponse,
} from '../../src/services/apiClient.js';
import {
  resolveDevDemoTransition,
  resolveInitialSessionRestore,
  resolveTelegramSignIn,
} from '../../src/services/authState.js';
import {
  firebaseApp,
  firebaseConfig,
  initFirebaseAnalytics,
  logMilevAnalyticsEvent,
} from '../../src/services/firebase.js';
import type { TelegramAuthState } from '../../src/types/index.js';

const BOT_TOKEN = '1122334455:TEST_BOT_TOKEN_AUTH_FLOW';

const BROWSER_BASE_AUTH: TelegramAuthState = {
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

const TELEGRAM_BASE_AUTH: TelegramAuthState = {
  isInsideTelegram: true,
  isServerVerified: false,
  verificationMode: 'unverified_telegram_init_data',
  rawInitDataPresent: true,
  displayUser: {
    displayName: 'Unverified Preview',
    handle: '@preview',
    isPremiumDemo: false,
    sourceLabelKey: 'telegramSource',
  },
};

const SAMPLE_AUTH_RESPONSE: BackendAuthResponse = {
  verificationMode: 'server_verified',
  user: {
    id: 'user-uuid-1',
    firebaseUid: null,
    telegramUserId: '987654321',
    email: null,
    emailVerified: null,
    authProvider: 'telegram',
    photoUrl: null,
    legacyLinkedAt: null,
    username: 'mourad_tg',
    firstName: 'Mourad',
    lastName: 'Benmaza',
    languageCode: 'ar',
    isPremium: true,
    role: 'pioneer',
    createdAt: '2026-12-07T00:00:00.000Z',
    lastLoginAt: '2026-12-07T12:00:00.000Z',
  },
  preferences: {
    theme: 'dark',
    language: 'ar',
    notificationsEnabled: true,
    soundEnabled: false,
    batterySaver: false,
    hideBalances: false,
  },
  csrfToken: 'csrf-token-sample-123456',
};

test('resolveInitialSessionRestore restores authenticated session from GET /api/auth/me', async () => {
  const result = await resolveInitialSessionRestore(
    { getAuthMe: async () => SAMPLE_AUTH_RESPONSE },
    BROWSER_BASE_AUTH
  );

  assert.equal(result.status, 'authenticated');
  assert.equal(result.error, null);
  assert.ok(result.auth);
  assert.equal(result.telegramAuth.isServerVerified, true);
  assert.equal(result.telegramAuth.verificationMode, 'server_verified');
  assert.equal(result.telegramAuth.displayUser.displayName, 'Mourad Benmaza');
  assert.equal(result.telegramAuth.displayUser.handle, '@mourad_tg');
});

test('resolveInitialSessionRestore transitions to unauthenticated on 401 without fabricating Telegram identity', async () => {
  const result = await resolveInitialSessionRestore(
    {
      getAuthMe: async () => {
        const err = new Error('Active session is required.') as Error & { status: number };
        err.status = 401;
        throw err;
      },
    },
    BROWSER_BASE_AUTH
  );

  assert.equal(result.status, 'unauthenticated');
  assert.equal(result.auth, null);
  assert.equal(result.error, null);
  assert.equal(result.telegramAuth.isServerVerified, false);
});

test('resolveInitialSessionRestore surfaces error when inside Telegram and backend returns 500', async () => {
  const result = await resolveInitialSessionRestore(
    {
      getAuthMe: async () => {
        const err = new Error('Service temporarily unavailable') as Error & { status: number };
        err.status = 500;
        throw err;
      },
    },
    TELEGRAM_BASE_AUTH
  );

  assert.equal(result.status, 'error');
  assert.equal(result.error, 'Service temporarily unavailable');
  assert.equal(result.telegramAuth.isServerVerified, false);
  assert.equal(result.telegramAuth.verificationMode, 'auth_error');
});

test('resolveTelegramSignIn verifies initData, rejects empty initData, and handles verification failures safely', async () => {
  let called = false;
  const emptyRes = await resolveTelegramSignIn(
    {
      authTelegram: async () => {
        called = true;
        return SAMPLE_AUTH_RESPONSE;
      },
    },
    '   ',
    BROWSER_BASE_AUTH
  );
  assert.equal(called, false);
  assert.equal(emptyRes.status, 'unauthenticated');
  assert.equal(emptyRes.telegramAuth.isServerVerified, false);

  const okRes = await resolveTelegramSignIn(
    {
      authTelegram: async (initData) => {
        assert.equal(initData, 'auth_date=1700000000&hash=abc');
        return SAMPLE_AUTH_RESPONSE;
      },
    },
    'auth_date=1700000000&hash=abc',
    TELEGRAM_BASE_AUTH
  );
  assert.equal(okRes.status, 'authenticated');
  assert.equal(okRes.telegramAuth.isServerVerified, true);
  assert.equal(okRes.auth?.csrfToken, SAMPLE_AUTH_RESPONSE.csrfToken);

  const failRes = await resolveTelegramSignIn(
    {
      authTelegram: async () => {
        throw new Error('Invalid Telegram signature.');
      },
    },
    'tampered_init_data',
    TELEGRAM_BASE_AUTH
  );
  assert.equal(failRes.status, 'error');
  assert.equal(failRes.error, 'Invalid Telegram signature.');
  assert.equal(failRes.telegramAuth.isServerVerified, false);
  assert.equal(failRes.telegramAuth.verificationMode, 'auth_error');
});

test('resolveDevDemoTransition allows DEMO ONLY entry strictly in development and blocks it in production', () => {
  const devResult = resolveDevDemoTransition(true, BROWSER_BASE_AUTH);
  assert.equal(devResult.allowed, true);
  assert.equal(devResult.status, 'dev_demo_fallback');
  assert.equal(devResult.telegramAuth.isServerVerified, false);

  const prodResult = resolveDevDemoTransition(false, BROWSER_BASE_AUTH);
  assert.equal(prodResult.allowed, false);
  assert.equal(prodResult.status, 'unauthenticated');
  assert.equal(prodResult.telegramAuth.isServerVerified, false);
});

test('End-to-end session restoration handles first-time user creation, returning user preferences, and session revocation', async () => {
  const repo = new DevMemoryRepository();
  const config: AppConfig = {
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
    telegramBotToken: BOT_TOKEN,
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    initDataMaxAgeSeconds: 300,
    sessionTtlHours: 24,
    trustProxy: false,
  };

  const app = createApp({ config, repo, enableRateLimit: false });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Initial unauthenticated visit -> 401 (shows Welcome Screen)
    const initialMe = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(initialMe.status, 401);

    // 2. First-time Telegram authentication creates user + defaults
    const initData = signTelegramInitDataForTest(
      {
        auth_date: String(Math.floor(Date.now() / 1000)),
        query_id: 'first-visit',
        user: JSON.stringify({
          id: 515151,
          first_name: 'Lina',
          username: 'lina_milev',
          language_code: 'fr',
        }),
      },
      BOT_TOKEN
    );

    const signInRes = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    });
    assert.equal(signInRes.status, 200);
    const cookieMatch = /milev_session=([^;]+)/.exec(signInRes.headers.get('set-cookie') || '');
    assert.ok(cookieMatch);
    const cookieHeader = `milev_session=${cookieMatch[1]}`;
    const signInBody = (await signInRes.json()) as BackendAuthResponse;
    assert.equal(signInBody.preferences.language, 'fr');

    // Update user preference to Arabic RTL + Light theme
    const patchRes = await fetch(`${baseUrl}/api/users/me/preferences`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': signInBody.csrfToken ?? '',
      },
      body: JSON.stringify({ language: 'ar', theme: 'light' }),
    });
    assert.equal(patchRes.status, 200);

    // 3. Subsequent visit restores session via GET /api/auth/me with saved preferences
    const restoreRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(restoreRes.status, 200);
    const restoredBody = (await restoreRes.json()) as BackendAuthResponse;
    assert.equal(restoredBody.user.id, signInBody.user.id);
    assert.equal(restoredBody.preferences.language, 'ar');
    assert.equal(restoredBody.preferences.theme, 'light');

    // 4. Logout revokes session and forces re-auth on subsequent /api/auth/me
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'X-CSRF-Token': restoredBody.csrfToken ?? '',
      },
    });
    assert.equal(logoutRes.status, 200);

    const postLogoutMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(postLogoutMe.status, 401);

    // 5. Returning user re-authenticates -> gets same user.id and preserved Arabic/Light preferences
    const reAuthRes = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    });
    assert.equal(reAuthRes.status, 200);
    const reAuthBody = (await reAuthRes.json()) as BackendAuthResponse;
    assert.equal(reAuthBody.user.id, signInBody.user.id);
    assert.equal(reAuthBody.preferences.language, 'ar');
    assert.equal(reAuthBody.preferences.theme, 'light');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('resolveApiBaseUrl defaults to same-origin in production, supports VITE_API_BASE_URL override, and keeps dev relative', () => {
  assert.equal(resolveApiBaseUrl({ PROD: true }), '');
  assert.equal(
    buildApiUrl('/api/auth/me', resolveApiBaseUrl({ PROD: true })),
    '/api/auth/me'
  );

  assert.equal(
    resolveApiBaseUrl({ PROD: true, VITE_API_BASE_URL: 'https://custom.milev.example/' }),
    'https://custom.milev.example'
  );
  assert.equal(
    buildApiUrl('/api/auth/me', resolveApiBaseUrl({ PROD: true, VITE_API_BASE_URL: 'https://custom.milev.example/' })),
    'https://custom.milev.example/api/auth/me'
  );
  assert.equal(resolveApiBaseUrl({ PROD: false }), '');
  assert.equal(buildApiUrl('/api/rewards/progress', ''), '/api/rewards/progress');

  assert.throws(
    () => resolveApiBaseUrl({ PROD: true, VITE_API_BASE_URL: 'javascript:alert(1)' }),
    /Invalid VITE_API_BASE_URL/
  );
});

test('Cross-origin Vercel frontend -> Render backend preserves CORS, Secure SameSite=None Partitioned cookies, CSRF, and Telegram auth', async () => {
  const repo = new DevMemoryRepository();
  const prodConfig = loadConfig({
    NODE_ENV: 'production',
    PORT: '4000',
    DATABASE_URL: 'postgres://user:pass@localhost:5432/milev_test',
    TELEGRAM_BOT_TOKEN: BOT_TOKEN,
    SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
  });

  assert.deepEqual(prodConfig.appOrigins, ['https://timgad-tawny.vercel.app']);
  assert.equal(prodConfig.trustProxy, true);

  const app = createApp({ config: prodConfig, repo, enableRateLimit: false });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const vercelOrigin = 'https://timgad-tawny.vercel.app';

  try {
    // 1. Preflight OPTIONS from Vercel origin succeeds
    const preflightRes = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'OPTIONS',
      headers: {
        Origin: vercelOrigin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, X-CSRF-Token',
      },
    });
    assert.equal(preflightRes.status, 204);
    assert.equal(preflightRes.headers.get('access-control-allow-origin'), vercelOrigin);
    assert.equal(preflightRes.headers.get('access-control-allow-credentials'), 'true');
    assert.ok(preflightRes.headers.get('access-control-allow-headers')?.includes('X-CSRF-Token'));

    // 2. Telegram initData sign-in from Vercel origin issues HttpOnly Secure SameSite=None Partitioned cookie
    const initData = signTelegramInitDataForTest(
      {
        auth_date: String(Math.floor(Date.now() / 1000)),
        query_id: 'vercel-render-e2e',
        user: JSON.stringify({
          id: 778899,
          first_name: 'Adel',
          username: 'adel_milev',
          language_code: 'ar',
        }),
      },
      BOT_TOKEN
    );

    const authRes = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: {
        Origin: vercelOrigin,
        'Content-Type': 'application/json',
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Host': 'milev.onrender.com',
      },
      body: JSON.stringify({ initData }),
    });
    assert.equal(authRes.status, 200);
    assert.equal(authRes.headers.get('access-control-allow-origin'), vercelOrigin);
    assert.equal(authRes.headers.get('access-control-allow-credentials'), 'true');

    const setCookie = authRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('HttpOnly'));
    assert.ok(setCookie.includes('Secure'));
    assert.ok(setCookie.includes('SameSite=None'));
    assert.ok(setCookie.includes('Partitioned'));

    const cookieMatch = /milev_session=([^;]+)/.exec(setCookie);
    assert.ok(cookieMatch);
    const cookieHeader = `milev_session=${cookieMatch[1]}`;
    const authBody = (await authRes.json()) as BackendAuthResponse;

    // 3. Authenticated cross-origin GET + PATCH with cookie and CSRF token succeed
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: {
        Origin: vercelOrigin,
        Cookie: cookieHeader,
      },
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.headers.get('access-control-allow-origin'), vercelOrigin);

    const patchRes = await fetch(`${baseUrl}/api/users/me/preferences`, {
      method: 'PATCH',
      headers: {
        Origin: vercelOrigin,
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': authBody.csrfToken ?? '',
      },
      body: JSON.stringify({ theme: 'light' }),
    });
    assert.equal(patchRes.status, 200);

    // 4. Untrusted origin is strictly rejected
    const blockedRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: {
        Origin: 'https://evil-attacker.example',
        Cookie: cookieHeader,
      },
    });
    assert.equal(blockedRes.status, 403);
    assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('Firebase SDK initializes milev-6d087 cleanly and guards analytics outside browser DOM', async () => {
  assert.equal(firebaseConfig.projectId, 'milev-6d087');
  assert.equal(firebaseConfig.measurementId, 'G-90DYQ9T08D');
  assert.equal(firebaseApp.options.projectId, 'milev-6d087');

  const analytics = await initFirebaseAnalytics();
  assert.equal(analytics, null);
  await logMilevAnalyticsEvent('milev_test_event', { env: 'node' });
});
