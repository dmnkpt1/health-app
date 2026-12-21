// Формат файлу бекапу (SPEC §6):
// [4 байти magic "FHV1"][4 байти uint32 BE: довжина заголовка][заголовок JSON UTF-8][шифротекст]
import { BackupError } from './errors';

export const MAGIC = new Uint8Array([0x46, 0x48, 0x56, 0x31]); // "FHV1"
export const FORMAT_VERSION = 1;
export const MIN_ITERATIONS = 100_000;
export const MAX_ITERATIONS = 10_000_000;

export interface BackupHeader {
  format: number;
  createdAt: string;
  appVersion: string;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
}

export interface DecodedBackup {
  header: BackupHeader;
  /** Точні байти заголовка з файлу — саме вони є additionalData для AES-GCM. */
  headerBytes: Uint8Array<ArrayBuffer>;
  ciphertext: Uint8Array<ArrayBuffer>;
}

export function encodeHeader(header: BackupHeader): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify(header));
}

export function encodeBackupFile(headerBytes: Uint8Array, ciphertext: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(8 + headerBytes.length + ciphertext.length);
  out.set(MAGIC, 0);
  new DataView(out.buffer).setUint32(4, headerBytes.length, false);
  out.set(headerBytes, 8);
  out.set(ciphertext, 8 + headerBytes.length);
  return out;
}

export function decodeBackupFile(bytes: Uint8Array): DecodedBackup {
  if (bytes.length < 8 || !MAGIC.every((b, i) => bytes[i] === b)) throw new BackupError('bad-file');
  const len = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, false);
  if (len === 0 || 8 + len >= bytes.length) throw new BackupError('bad-file');
  const headerBytes = bytes.slice(8, 8 + len);
  const ciphertext = bytes.slice(8 + len);
  let header: unknown;
  try {
    header = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(headerBytes));
  } catch {
    throw new BackupError('bad-file');
  }
  return { header: validateHeader(header), headerBytes, ciphertext };
}

/**
 * Перевіряємо заголовок до розшифрування: несподівані алгоритми або занижена кількість
 * ітерацій PBKDF2 означають пошкоджений або підроблений файл.
 */
function validateHeader(h: unknown): BackupHeader {
  if (!h || typeof h !== 'object') throw new BackupError('bad-file');
  const x = h as Partial<BackupHeader>;
  if (typeof x.format !== 'number') throw new BackupError('bad-file');
  if (x.format > FORMAT_VERSION) throw new BackupError('newer-format');
  if (x.format !== FORMAT_VERSION) throw new BackupError('bad-file');
  const k = x.kdf;
  const c = x.cipher;
  if (
    !k ||
    k.name !== 'PBKDF2' ||
    k.hash !== 'SHA-256' ||
    typeof k.salt !== 'string' ||
    !Number.isInteger(k.iterations) ||
    k.iterations < MIN_ITERATIONS ||
    k.iterations > MAX_ITERATIONS ||
    !c ||
    c.name !== 'AES-GCM' ||
    typeof c.iv !== 'string' ||
    typeof x.createdAt !== 'string'
  ) {
    throw new BackupError('tampered');
  }
  return x as BackupHeader;
}
