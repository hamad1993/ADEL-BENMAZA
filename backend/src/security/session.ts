import crypto from 'node:crypto';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'milev_session';

export interface GeneratedSessionTokens {
  rawSessionToken: string;
  sessionTokenHash: string;
  rawCsrfToken: string;
  csrfTokenHash: string;
  expiresAt: Date;
}

export function hashSecretToken(rawToken: string, sessionSecret: string): string {
  return crypto
    .createHmac('sha256', sessionSecret)
    .update(rawToken)
    .digest('hex');
}

export function hashIpAddress(ip: string | undefined): string | null {
  if (!ip) return null;
  return crypto.createHash('sha256').update(ip).digest('hex');
}

export function deriveSessionCsrfToken(sessionTokenHash: string, sessionSecret: string): string {
  return crypto
    .createHmac('sha256', sessionSecret)
    .update(`csrf:${sessionTokenHash}`)
    .digest('base64url');
}

export function generateSessionTokens(
  sessionSecret: string,
  ttlHours: number
): GeneratedSessionTokens {
  const rawSessionToken = crypto.randomBytes(32).toString('base64url');
  const sessionTokenHash = hashSecretToken(rawSessionToken, sessionSecret);
  const rawCsrfToken = deriveSessionCsrfToken(sessionTokenHash, sessionSecret);
  const csrfTokenHash = hashSecretToken(rawCsrfToken, sessionSecret);
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

  return {
    rawSessionToken,
    sessionTokenHash,
    rawCsrfToken,
    csrfTokenHash,
    expiresAt,
  };
}

export function timingSafeEqualHex(aHex: string, bHex: string): boolean {
  if (!/^[0-9a-f]+$/i.test(aHex) || !/^[0-9a-f]+$/i.test(bHex)) {
    return false;
  }
  const aBuf = Buffer.from(aHex, 'hex');
  const bBuf = Buffer.from(bHex, 'hex');
  if (aBuf.length === 0 || aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isHttpsRequest(req: Request, isProduction: boolean): boolean {
  if (isProduction || req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return false;
}

export function setSessionCookie(
  req: Request,
  res: Response,
  rawSessionToken: string,
  expiresAt: Date,
  isProduction: boolean
): void {
  const secure = isHttpsRequest(req, isProduction);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawSessionToken)}`,
    'Path=/api',
    'HttpOnly',
    `Expires=${expiresAt.toUTCString()}`,
    `Max-Age=${Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000))}`,
  ];

  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(
  req: Request,
  res: Response,
  isProduction: boolean
): void {
  const secure = isHttpsRequest(req, isProduction);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/api',
    'HttpOnly',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'Max-Age=0',
  ];

  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.append('Set-Cookie', parts.join('; '));
}
