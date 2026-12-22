export type ExtractErrorCode =
  | 'no-key'
  | 'auth'
  | 'rate-limit'
  | 'spend-limit'
  | 'tier-limit'
  | 'billing'
  | 'truncated'
  | 'invalid-response'
  | 'overloaded'
  | 'too-large'
  | 'bad-request'
  | 'network'
  | 'aborted'
  | 'refusal'
  | 'no-result'
  | 'server';

export class ExtractError extends Error {
  constructor(
    public readonly code: ExtractErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'ExtractError';
  }
}
