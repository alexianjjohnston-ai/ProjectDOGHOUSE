export class HttpError extends Error {
  constructor(public readonly status: number, message: string, public readonly code = 'error') {
    super(message);
  }
}

export const badRequest = (msg: string, code = 'bad_request') => new HttpError(400, msg, code);
export const unauthorized = (msg = 'Please log in.') => new HttpError(401, msg, 'unauthorized');
export const forbidden = (msg = 'Not allowed.', code = 'forbidden') => new HttpError(403, msg, code);
export const notFound = (msg = 'Not found.') => new HttpError(404, msg, 'not_found');
export const conflict = (msg: string, code = 'conflict') => new HttpError(409, msg, code);
