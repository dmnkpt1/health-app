import type { PreparedFile } from '@/db/repositories/documents';
import { uk } from '@/i18n/uk';
import { classifyFile, MAX_FILE_BYTES } from './limits';

export class FileProblem extends Error {}

/** Перевіряє розмір/тип і готує файл до збереження. Повідомлення — для користувача. */
export async function prepareFile(file: File): Promise<PreparedFile> {
  if (file.size > MAX_FILE_BYTES) throw new FileProblem(uk.errors.fileTooBig(file.name));
  const kind = classifyFile(file);
  if (!kind) throw new FileProblem(uk.errors.fileUnsupported(file.name));
  try {
    if (kind === 'pdf') {
      const { preparePdf } = await import('@/pdf/pdfjs');
      return await preparePdf(file);
    }
    const { prepareImage } = await import('./image');
    return await prepareImage(file);
  } catch {
    throw new FileProblem(uk.errors.fileReadFailed(file.name));
  }
}
