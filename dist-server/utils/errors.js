export class AppError extends Error {
    statusCode;
    code;
    details;
    constructor(statusCode, code, message, details) {
        super(message);
        this.name = 'AppError';
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
    }
}
export class BadRequestError extends AppError {
    constructor(code, message, details) {
        super(400, code, message, details);
    }
}
export class UnauthorizedError extends AppError {
    constructor(code = 'UNAUTHORIZED', message = 'Authentication required.') {
        super(401, code, message);
    }
}
export class ForbiddenError extends AppError {
    constructor(code = 'FORBIDDEN', message = 'Access denied.') {
        super(403, code, message);
    }
}
export class MethodNotAllowedError extends AppError {
    constructor(code = 'METHOD_NOT_ALLOWED', message = 'Method not allowed.') {
        super(405, code, message);
    }
}
export class NotFoundError extends AppError {
    constructor(code = 'NOT_FOUND', message = 'Resource not found.') {
        super(404, code, message);
    }
}
export class ConflictError extends AppError {
    constructor(code = 'CONFLICT', message = 'Resource state conflict.') {
        super(409, code, message);
    }
}
export class TooManyRequestsError extends AppError {
    constructor(message = 'Too many requests. Please try again shortly.') {
        super(429, 'RATE_LIMITED', message);
    }
}
export class ServiceUnavailableError extends AppError {
    constructor(code = 'SERVICE_UNAVAILABLE', message = 'Service temporarily unavailable.') {
        super(503, code, message);
    }
}
