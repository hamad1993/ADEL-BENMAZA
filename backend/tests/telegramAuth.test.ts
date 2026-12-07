import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { loadConfig } from '../src/config/env.js';
import { loadMigrationFiles, validateMigrationSql } from '../src/database/migrations.js';
import {
  signTelegramInitDataForTest,
  verifyTelegramInitData,
} from '../src/security/telegramAuth.js';
import { AppError } from '../src/utils/errors.js';

const SYNTHETIC_TEST_TOKEN = '123456789:TEST_BOT_TOKEN_SYNTHETIC_UNIT_ONLY';

test('verifyTelegramInitData accepts valid HMAC-SHA256 signed initData', () => {
  const now = Math.floor(Date.now() / 1000);
  const initData = signTelegramInitDataForTest(
    {
      auth_date: String(now - 20),
      query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
      user: JSON.stringify({
        id: 99887766,
        first_name: 'Amira',
        last_name: 'Zidane',
        username: 'amira_milev',
        language_code: 'ar',
        is_premium: true,
      }),
    },
    SYNTHETIC_TEST_TOKEN
  );

  const verified = verifyTelegramInitData(initData, {
    botToken: SYNTHETIC_TEST_TOKEN,
    maxAgeSeconds: 300,
    nowSeconds: now,
  });

  assert.equal(verified.user.id, 99887766);
  assert.equal(verified.user.username, 'amira_milev');
  assert.equal(verified.user.is_premium, true);
  assert.equal(verified.authDate, now - 20);
});

test('verifyTelegramInitData rejects tampered payload with invalid hash', () => {
  const now = Math.floor(Date.now() / 1000);
  const initData = signTelegramInitDataForTest(
    {
      auth_date: String(now - 10),
      user: JSON.stringify({ id: 1001, first_name: 'Sami' }),
    },
    SYNTHETIC_TEST_TOKEN
  );

  // Tamper user id without re-signing
  const tampered = initData.replace('1001', '1002');

  assert.throws(
    () =>
      verifyTelegramInitData(tampered, {
        botToken: SYNTHETIC_TEST_TOKEN,
        maxAgeSeconds: 300,
        nowSeconds: now,
      }),
    (err: unknown) => err instanceof AppError && err.statusCode === 401
  );
});

test('verifyTelegramInitData rejects expired auth_date', () => {
  const now = Math.floor(Date.now() / 1000);
  const initData = signTelegramInitDataForTest(
    {
      auth_date: String(now - 600),
      user: JSON.stringify({ id: 2002, first_name: 'Nadia' }),
    },
    SYNTHETIC_TEST_TOKEN
  );

  assert.throws(
    () =>
      verifyTelegramInitData(initData, {
        botToken: SYNTHETIC_TEST_TOKEN,
        maxAgeSeconds: 300,
        nowSeconds: now,
      }),
    (err: unknown) =>
      err instanceof AppError && err.statusCode === 401 && err.code === 'EXPIRED_INIT_DATA'
  );
});

test('verifyTelegramInitData rejects malformed initData and duplicate keys', () => {
  const now = Math.floor(Date.now() / 1000);
  const duplicate = `auth_date=${now}&auth_date=${now}&hash=${'a'.repeat(64)}&user={}`;

  assert.throws(
    () =>
      verifyTelegramInitData(duplicate, {
        botToken: SYNTHETIC_TEST_TOKEN,
        maxAgeSeconds: 300,
        nowSeconds: now,
      }),
    (err: unknown) => err instanceof AppError && err.statusCode === 400
  );

  assert.throws(
    () =>
      verifyTelegramInitData('', {
        botToken: SYNTHETIC_TEST_TOKEN,
        maxAgeSeconds: 300,
        nowSeconds: now,
      }),
    (err: unknown) => err instanceof AppError && err.statusCode === 400
  );
});

test('loadConfig fails fast in production when required secrets are missing', () => {
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'production',
        PORT: '4000',
      }),
    /DATABASE_URL is required/
  );

  const validProd = loadConfig({
    NODE_ENV: 'production',
    PORT: '4000',
    DATABASE_URL: 'postgres://user:pass@localhost:5432/milev_test',
    TELEGRAM_BOT_TOKEN: SYNTHETIC_TEST_TOKEN,
    SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    APP_ORIGIN: 'https://miniapp.milev.example',
  });
  assert.equal(validProd.nodeEnv, 'production');
  assert.equal(validProd.trustProxy, true);
});

test('SQL migration files validate cleanly', async () => {
  const migrations = await loadMigrationFiles();
  assert.ok(migrations.length >= 1);
  for (const m of migrations) {
    const errors = validateMigrationSql(m);
    assert.deepEqual(errors, []);
  }
});
