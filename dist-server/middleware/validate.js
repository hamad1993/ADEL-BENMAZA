import { BadRequestError } from '../utils/errors.js';
export function validateBody(schema) {
    return (req, _res, next) => {
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            const issues = parsed.error.issues.map((issue) => ({
                path: issue.path.join('.'),
                message: issue.message,
            }));
            next(new BadRequestError('VALIDATION_ERROR', 'Invalid request payload.', issues));
            return;
        }
        req.body = parsed.data;
        next();
    };
}
