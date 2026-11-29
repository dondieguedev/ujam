export class AppError extends Error {
  constructor(status, code, message, details) { super(message); this.status = status; this.code = code; this.details = details; }
}
export const bad = (msg, code = 'BAD_REQUEST', details) => new AppError(400, code, msg, details);
export const unauthorized = (msg = 'Connexion requise', code = 'UNAUTHORIZED') => new AppError(401, code, msg);
export const forbidden = (msg = 'Action non autorisée', code = 'FORBIDDEN') => new AppError(403, code, msg);
export const notFound = (msg = 'Ressource introuvable') => new AppError(404, 'NOT_FOUND', msg);
export const conflict = (msg, code = 'CONFLICT', details) => new AppError(409, code, msg, details);
export const tooMany = (msg = 'Trop de tentatives, réessayez plus tard') => new AppError(429, 'RATE_LIMITED', msg);
