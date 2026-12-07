import crypto from 'node:crypto';
import { z } from 'zod';
import { BadRequestError, UnauthorizedError } from '../utils/errors.js';

const telegramUserSchema = z.object({
  id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  first_name: z.string().trim().min(1).max(128),
  last_name: z.string().trim().max(128).optional(),
  username: z.string().trim().max(64).optional(),
  language_code: z.string().trim().max(16).optional(),
  is_premium: z.boolean().optional(),
});

export type VerifiedTelegramUser = z.infer<typeof telegramUserSchema>;

export interface VerifiedInitDataResult {
  user: VerifiedTelegramUser;
  authDate: number;
  queryId?: string;
}

export interface VerifyInitDataOptions {
  botToken: string;
  maxAgeSeconds: number;
  nowSeconds?: number;
}

const HEX_64_REGEX = /^[0-9a-f]{64}$/i;

/**
 * Verifies Telegram WebApp initData according to Telegram's official specification:
 * 1. secret_key = HMAC_SHA256(key = "WebAppData", message = bot_token)
 * 2. data_check_string = sorted key=value pairs (excluding "hash") joined by "\n"
 * 3. computed_hash = HMAC_SHA256(key = secret_key, message = data_check_string)
 * 4. Constant-time comparison against the provided hex hash
 * 5. Freshness check on auth_date and strict user payload validation
 */
export function verifyTelegramInitData(
  rawInitData: string,
  options: VerifyInitDataOptions
): VerifiedInitDataResult {
  if (!rawInitData || typeof rawInitData !== 'string') {
    throw new BadRequestError('INVALID_INIT_DATA', 'Missing Telegram initData payload.');
  }

  const trimmed = rawInitData.trim();
  if (trimmed.length === 0 || trimmed.length > 8192) {
    throw new BadRequestError('INVALID_INIT_DATA', 'Malformed Telegram initData length.');
  }

  if (!options.botToken || options.botToken.trim().length === 0) {
    throw new UnauthorizedError(
      'TELEGRAM_AUTH_UNCONFIGURED',
      'Telegram authentication is not configured on the server.'
    );
  }

  const params = new URLSearchParams(trimmed);
  const seenKeys = new Set<string>();
  const pairs: Array<[string, string]> = [];
  let providedHash = '';

  for (const [key, value] of params.entries()) {
    if (seenKeys.has(key)) {
      throw new BadRequestError('INVALID_INIT_DATA', 'Duplicate parameter in Telegram initData.');
    }
    seenKeys.add(key);

    if (key === 'hash') {
      providedHash = value;
    } else {
      pairs.push([key, value]);
    }
  }

  if (!providedHash || !HEX_64_REGEX.test(providedHash)) {
    throw new UnauthorizedError('INVALID_TELEGRAM_HASH', 'Invalid Telegram authentication signature.');
  }

  const authDateRaw = params.get('auth_date');
  if (!authDateRaw || !/^\d+$/.test(authDateRaw)) {
    throw new BadRequestError('INVALID_AUTH_DATE', 'Missing or malformed Telegram auth_date.');
  }

  const authDate = Number.parseInt(authDateRaw, 10);
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);

  // Reject timestamps significantly in the future (> 60s clock skew)
  if (!Number.isSafeInteger(authDate) || authDate <= 0 || authDate > nowSeconds + 60) {
    throw new UnauthorizedError('INVALID_AUTH_DATE', 'Telegram auth_date is invalid.');
  }

  if (nowSeconds - authDate > options.maxAgeSeconds) {
    throw new UnauthorizedError('EXPIRED_INIT_DATA', 'Telegram authentication data has expired.');
  }

  // Sort strictly by key codepoints
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(options.botToken)
    .digest();

  const expectedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest();

  const providedHashBuffer = Buffer.from(providedHash, 'hex');

  if (
    providedHashBuffer.length !== expectedHash.length ||
    !crypto.timingSafeEqual(providedHashBuffer, expectedHash)
  ) {
    throw new UnauthorizedError(
      'INVALID_TELEGRAM_SIGNATURE',
      'Telegram signature verification failed.'
    );
  }

  const rawUserJson = params.get('user');
  if (!rawUserJson) {
    throw new BadRequestError('MISSING_TELEGRAM_USER', 'Telegram user payload is required.');
  }

  let parsedUserObj: unknown;
  try {
    parsedUserObj = JSON.parse(rawUserJson);
  } catch {
    throw new BadRequestError('INVALID_TELEGRAM_USER', 'Malformed Telegram user JSON.');
  }

  const userValidation = telegramUserSchema.safeParse(parsedUserObj);
  if (!userValidation.success) {
    throw new BadRequestError('INVALID_TELEGRAM_USER', 'Telegram user fields failed validation.');
  }

  const queryId = params.get('query_id') ?? undefined;

  return {
    user: userValidation.data,
    authDate,
    queryId,
  };
}

/**
 * Helper used strictly in unit/integration tests to generate valid signed initData payloads
 * using a synthetic test bot token. Never used for production auth bypass.
 */
export function signTelegramInitDataForTest(
  fields: Record<string, string>,
  botToken: string
): string {
  const entries = Object.entries(fields)
    .filter(([k]) => k !== 'hash')
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const params = new URLSearchParams();
  for (const [k, v] of entries) {
    params.set(k, v);
  }
  params.set('hash', hash);
  return params.toString();
}
