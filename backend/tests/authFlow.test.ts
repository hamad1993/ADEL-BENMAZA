import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../src/app.js';
import type { AppConfig } from '../src/config/env.js';
import { DevMemoryRepository } from '../src/database/devMemoryRepository.js';
import { signTelegramInitDataForTest } from '../src/security/telegramAuth.js';
import type { BackendAuthResponse } from '../../src/services/apiClient.js';
import {
  resolveDevDemoTransition,
  resolveInitialSessionRestore,
  resolveTelegramSignIn,
} from '../../src/services/authState.js';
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
    telegramUserId: 987654321,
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
    databaseUrl: null,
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
        'X-CSRF-Token': signInBody.csrfToken,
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
        'X-CSRF-Token': restoredBody.csrfToken,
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
