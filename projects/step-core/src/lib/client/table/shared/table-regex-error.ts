import { HttpErrorResponse } from '@angular/common/http';
import { ApiError } from '../../generated/core/ApiError';

export class TableRegexError extends Error {}

export function rethrowTableRegexError(error: unknown): never {
  if (!(error instanceof HttpErrorResponse || error instanceof ApiError) || ![400, 422, 500].includes(error.status)) {
    throw error;
  }
  const payload = error instanceof HttpErrorResponse ? error.error : error.body;
  const body = payload instanceof ArrayBuffer ? new TextDecoder().decode(payload) : payload;
  const diagnostic =
    typeof body === 'string'
      ? body
      : [body?.code, body?.sqlState, body?.errorName, body?.errorMessage, body?.message].join(' ');
  const invalidRegex =
    /invalid\s*(?:regular expression|regex)|(?:regular expression|regex) (?:is invalid|compilation failed)|rejected (?:the )?regular expression|\b2201B\b/i;
  if (invalidRegex.test(diagnostic)) {
    throw new TableRegexError('The server rejected the regular expression.');
  }
  throw error;
}
