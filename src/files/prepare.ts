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
    // HEIC (фото iPhone) Safari декодує сам, і далі воно, як і будь-яке фото, перекодовується
    // в JPEG через canvas. Chrome на Android/комп'ютері HEIC не відкриває — пояснюємо, що робити.
    return await prepareImage(file);
  } catch (e) {
    if (e instanceof Error && e.name === 'PasswordException') throw new FileProblem(uk.errors.pdfProtected(file.name));
    throw new FileProblem(isHeic(file) ? uk.errors.heicUnsupported(file.name) : uk.errors.fileReadFailed(file.name));
  }
}

export function isHeic(file: { type: string; name: string }): boolean {
  return /^image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}
