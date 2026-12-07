const SENSITIVE_KEY_PATTERN = /token|secret|password|hash|initdata|cookie|authorization|databaseurl|database_url|apikey|api_key|privatekey|private_key/i;
function scrubStringSecrets(input) {
    return input.replace(/([a-z][a-z0-9+.-]*:\/\/[^:\s/]+:)([^@\s]+)(@)/gi, '$1[REDACTED]$3');
}
function sanitizeValue(value, depth = 0) {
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
        const output = {};
        for (const [key, val] of Object.entries(value)) {
            if (SENSITIVE_KEY_PATTERN.test(key)) {
                output[key] = '[REDACTED]';
            }
            else {
                output[key] = sanitizeValue(val, depth + 1);
            }
        }
        return output;
    }
    return value;
}
function writeLog(level, message, meta) {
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
    }
    else if (level === 'warn') {
        console.warn(line);
    }
    else if (process.env.NODE_ENV !== 'test') {
        console.log(line);
    }
}
export const logger = {
    info: (message, meta) => writeLog('info', message, meta),
    warn: (message, meta) => writeLog('warn', message, meta),
    error: (message, meta) => writeLog('error', message, meta),
    debug: (message, meta) => {
        if (process.env.NODE_ENV === 'development') {
            writeLog('debug', message, meta);
        }
    },
    redact: sanitizeValue,
};
