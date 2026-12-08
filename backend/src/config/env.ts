import crypto from 'node:crypto';
import { z } from 'zod';

export type NodeEnv = 'development' | 'test' | 'production';

export interface AppConfig {
  nodeEnv: NodeEnv;
  port: number;
  appOrigins: string[];
  databaseUrl: string | null;
  telegramBotToken: string | null;
  sessionSecret: string;
  initDataMaxAgeSeconds: number;
  sessionTtlHours: number;
  trustProxy: boolean;
}

export const DEFAULT_PRODUCTION_APP_ORIGIN = 'https://timgad-tawny.vercel.app';

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_ORIGIN: z.string().optional(),
  FRONTEND_URL: z.string().optional(),
  APP_URL: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  INIT_DATA_MAX_AGE_SECONDS: z.coerce.number().int().min(30).max(86400).default(300),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  TRUST_PROXY: z.enum(['true', 'false', '1', '0']).optional(),
});

function parseOrigins(
  rawOrigin?: string,
  rawFrontendUrl?: string,
  fallbackAppUrl?: string,
  nodeEnv: NodeEnv = 'development'
): string[] {
  const candidates: string[] = [];

  if (rawOrigin) {
    for (const part of rawOrigin.split(',')) {
      const trimmed = part.trim();
      if (trimmed) candidates.push(trimmed);
    }
  }
  if (rawFrontendUrl) {
    for (const part of rawFrontendUrl.split(',')) {
      const trimmed = part.trim();
      if (trimmed) candidates.push(trimmed);
    }
  }

  if (candidates.length === 0) {
    if (fallbackAppUrl && fallbackAppUrl !== 'MY_APP_URL') {
      candidates.push(fallbackAppUrl.trim());
    }
    if (nodeEnv === 'production') {
      candidates.push(DEFAULT_PRODUCTION_APP_ORIGIN);
    } else if (candidates.length === 0) {
      candidates.push('http://localhost:3000', 'http://127.0.0.1:3000');
    }
  }

  const validOrigins: string[] = [];
  for (const item of candidates) {
    const parsed = new URL(item);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Invalid APP_ORIGIN protocol: ${item}`);
    }
    validOrigins.push(parsed.origin);
  }
  return Array.from(new Set(validOrigins));
}

export function loadConfig(envSource: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = rawEnvSchema.parse(envSource);
  const nodeEnv = parsed.NODE_ENV;

  const databaseUrl = parsed.DATABASE_URL?.trim() || null;
  const telegramBotToken = parsed.TELEGRAM_BOT_TOKEN?.trim() || null;
  const rawSessionSecret = parsed.SESSION_SECRET?.trim() || '';

  const appOrigins = parseOrigins(
    parsed.APP_ORIGIN,
    parsed.FRONTEND_URL,
    parsed.APP_URL,
    nodeEnv
  );

  if (nodeEnv === 'production') {
    if (!databaseUrl) {
      throw new Error('Production configuration error: DATABASE_URL is required.');
    }
    if (!telegramBotToken) {
      throw new Error('Production configuration error: TELEGRAM_BOT_TOKEN is required.');
    }
    if (rawSessionSecret.length < 32) {
      throw new Error(
        'Production configuration error: SESSION_SECRET must be at least 32 characters.'
      );
    }
    if (appOrigins.length === 0) {
      throw new Error('Production configuration error: APP_ORIGIN is required.');
    }
  }

  // In non-production environments when SESSION_SECRET is unset, generate an ephemeral
  // per-process secret in memory so no hardcoded fallback ever exists in source code.
  const sessionSecret =
    rawSessionSecret.length >= 32
      ? rawSessionSecret
      : crypto.randomBytes(32).toString('hex');

  return {
    nodeEnv,
    port: parsed.PORT,
    appOrigins,
    databaseUrl,
    telegramBotToken,
    sessionSecret,
    initDataMaxAgeSeconds: parsed.INIT_DATA_MAX_AGE_SECONDS,
    sessionTtlHours: parsed.SESSION_TTL_HOURS,
    trustProxy: parsed.TRUST_PROXY === 'true' || parsed.TRUST_PROXY === '1' || nodeEnv === 'production',
  };
}
