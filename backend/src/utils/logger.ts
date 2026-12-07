const SENSITIVE_KEY_PATTERN =
  /token|secret|password|hash|initdata|cookie|authorization|databaseurl|database_url|apikey|api_key|privatekey|private_key/i;

function scrubStringSecrets(input: string): string {
  return input.replace(/([a-z][a-z0-9+.-]*:\/\/[^:\s/]+:)([^@\s]+)(@)/gi, '$1[REDACTED]$3');
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 5) {
    return '[TRUNCATED]';
  }
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return scrubStringSecrets(value);
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: scrubStringSecrets(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        output[key] = '[REDACTED]';
      } else {
        output[key] = sanitizeValue(val, depth + 1);
      }
    }
    return output;
  }
  return value;
}

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

function writeLog(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    service: 'milev-backend',
    msg: message,
    ...(meta ? { meta: sanitizeValue(meta) } : {}),
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else if (process.env.NODE_ENV !== 'test') {
    console.log(line);
  }
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => writeLog('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => writeLog('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => writeLog('error', message, meta),
  debug: (message: string, meta?: Record<string, unknown>) => {
    if (process.env.NODE_ENV === 'development') {
      writeLog('debug', message, meta);
    }
  },
  redact: sanitizeValue,
};
