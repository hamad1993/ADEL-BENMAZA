import type { IncomingMessage, ServerResponse } from 'node:http';
import { ZodError, type ZodType } from 'zod';
import type { AppConfig } from '../../backend/src/config/env.js';
import { AppError, BadRequestError, ForbiddenError } from '../../backend/src/utils/errors.js';
import { logger } from '../../backend/src/utils/logger.js';

export interface ServerlessRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export type ServerlessResponse = ServerResponse<IncomingMessage>;

const MAX_JSON_BODY_BYTES = 32 * 1024;

export function applySecurityHeaders(res: ServerlessResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
}

export function applyCorsAndPreflight(
  req: ServerlessRequest,
  res: ServerlessResponse,
  config: AppConfig
): boolean {
  res.setHeader('Vary', 'Origin');
  const originHeader = req.headers.origin;
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;

  if (origin) {
    const allowSet = new Set(config.appOrigins);
    const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
    const rawHost = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
    const hostValue = typeof rawHost === 'string' ? rawHost.split(',')[0].trim() : undefined;
    const isSameOrigin =
      typeof hostValue === 'string' &&
      hostValue.length > 0 &&
      (origin === `https://${hostValue}` ||
        (config.nodeEnv !== 'production' && origin === `http://${hostValue}`));

    if (!allowSet.has(origin) && !isSameOrigin) {
      throw new ForbiddenError('ORIGIN_NOT_ALLOWED', 'Cross-origin request blocked.');
    }

    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-CSRF-Token, X-Requested-With'
    );
    res.setHeader('Access-Control-Max-Age', '86400');
  }

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }

  return false;
}

export function sendJson(res: ServerlessResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function sendError(
  req: ServerlessRequest,
  res: ServerlessResponse,
  err: unknown,
  nodeEnv: AppConfig['nodeEnv'] = 'production'
): void {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error('Serverless application error', {
        code: err.code,
        statusCode: err.statusCode,
        url: req.url,
        method: req.method,
      });
    }
    sendJson(res, err.statusCode, {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  logger.error('Unhandled serverless error', {
    url: req.url,
    method: req.method,
    error: err instanceof Error ? err.message : String(err),
    ...(nodeEnv === 'development' && err instanceof Error ? { stack: err.stack } : {}),
  });

  sendJson(res, 500, {
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected server error occurred.',
    },
  });
}

export async function readJsonBody<T>(req: ServerlessRequest, schema?: ZodType<T>): Promise<T> {
  let rawParsed: unknown;

  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      try {
        rawParsed = JSON.parse(req.body);
      } catch {
        throw new BadRequestError('INVALID_JSON', 'Request body must be valid JSON.');
      }
    } else if (Buffer.isBuffer(req.body)) {
      try {
        rawParsed = JSON.parse(req.body.toString('utf8'));
      } catch {
        throw new BadRequestError('INVALID_JSON', 'Request body must be valid JSON.');
      }
    } else {
      rawParsed = req.body;
    }
  } else {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_JSON_BODY_BYTES) {
        throw new BadRequestError('PAYLOAD_TOO_LARGE', 'Request payload exceeds 32KB limit.');
      }
      chunks.push(buf);
    }

    const rawText = Buffer.concat(chunks).toString('utf8').trim();
    if (!rawText) {
      rawParsed = {};
    } else {
      try {
        rawParsed = JSON.parse(rawText);
      } catch {
        throw new BadRequestError('INVALID_JSON', 'Request body must be valid JSON.');
      }
    }
  }

  if (!schema) {
    return rawParsed as T;
  }

  try {
    return schema.parse(rawParsed);
  } catch (err) {
    if (err instanceof ZodError) {
      throw new BadRequestError(
        'VALIDATION_ERROR',
        err.issues[0]?.message ?? 'Invalid request payload.',
        err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        }))
      );
    }
    throw err;
  }
}

export function getRequestUrl(req: ServerlessRequest): URL {
  const rawUrl = req.url || '/';
  return new URL(rawUrl, 'http://localhost');
}

export function getRouteSegments(req: ServerlessRequest, basePrefix: string): string[] {
  const url = getRequestUrl(req);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const normalizedPrefix = basePrefix.replace(/\/+$/, '');

  if (pathname === normalizedPrefix) {
    return [];
  }

  if (pathname.startsWith(`${normalizedPrefix}/`)) {
    const remainder = pathname.slice(normalizedPrefix.length + 1);
    return remainder ? remainder.split('/').filter(Boolean).map(decodeURIComponent) : [];
  }

  // Fallback for runtimes forwarding catch-all query params without full prefix
  const querySlug = req.query?.slug ?? url.searchParams.getAll('slug');
  if (Array.isArray(querySlug) && querySlug.length > 0) {
    return querySlug.flatMap((part) => String(part).split('/')).filter(Boolean);
  }
  if (typeof querySlug === 'string' && querySlug.trim()) {
    return querySlug.split('/').filter(Boolean);
  }

  return [];
}

export function getClientIp(req: ServerlessRequest): string | undefined {
  const xff = req.headers['x-forwarded-for'];
  const raw = Array.isArray(xff) ? xff[0] : xff;
  if (typeof raw === 'string' && raw.trim()) {
    return raw.split(',')[0].trim();
  }
  return req.socket?.remoteAddress;
}
