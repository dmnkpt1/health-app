export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export type FileClass = 'image' | 'pdf';

export function classifyFile(file: { type: string; name: string }): FileClass | null {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(name)) return 'image';
  return null;
}
