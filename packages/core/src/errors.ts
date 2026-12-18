export class DomainError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}
export const notFound = (what: string) => new DomainError('not_found', `${what} not found`, 404);
export const forbidden = (msg = 'not allowed') => new DomainError('forbidden', msg, 403);
export const conflict = (code: string, msg: string) => new DomainError(code, msg, 409);
