export type BackupErrorCode = 'bad-file' | 'tampered' | 'newer-format' | 'wrong-password';

export class BackupError extends Error {
  constructor(
    public readonly code: BackupErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'BackupError';
  }
}
