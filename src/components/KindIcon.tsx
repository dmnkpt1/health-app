import { ClipboardList, FileHeart, FileText, Pill, ScanLine, TestTube } from 'lucide-react';
import type { DocumentKind } from '@/db/types';

const ICONS = {
  lab: TestTube,
  imaging: ScanLine,
  conclusion: ClipboardList,
  discharge: FileHeart,
  prescription: Pill,
  other: FileText,
} satisfies Record<DocumentKind, unknown>;

export function KindIcon({ kind, className }: { kind: DocumentKind; className?: string }) {
  const Icon = ICONS[kind];
  return <Icon aria-hidden="true" className={className} />;
}
