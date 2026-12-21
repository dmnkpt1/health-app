import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pencil, Share2, Trash2 } from 'lucide-react';
import { db } from '@/db/schema';
import { deleteDocument } from '@/db/repositories/documents';
import type { MedDocument, StoredFile } from '@/db/types';
import { formatDate } from '@/domain/dates';
import { isBodyArea } from '@/data/bodyAreas';
import { PageViewer } from '@/components/PageViewer';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useToast } from '@/app/ToastProvider';
import { uk } from '@/i18n/uk';
import { shareOrDownload } from '@/lib/share';

function fileName(doc: MedDocument, f: StoredFile, i: number, total: number): string {
  const ext = f.mime === 'application/pdf' ? 'pdf' : f.mime === 'image/png' ? 'png' : 'jpg';
  const base = `${doc.title} ${formatDate(doc.date)}`.replace(/[\\/:*?"<>|]+/g, ' ').trim();
  return total > 1 ? `${base} (${i + 1}).${ext}` : `${base}.${ext}`;
}

export default function DocumentView() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const data = useLiveQuery(async () => {
    const doc = await db.documents.get(id);
    if (!doc) return { doc: undefined, files: [] as StoredFile[] };
    const files = (await db.files.bulkGet(doc.fileIds)).filter((f): f is StoredFile => !!f);
    return { doc, files };
  }, [id]);

  if (!data) return <p>{uk.common.loading}</p>;
  const { doc, files } = data;
  if (!doc) {
    return (
      <div className="space-y-4">
        <p role="alert">{uk.errors.notFound}</p>
        <Link to="/documents" className={buttonVariants({ variant: 'secondary' })}>
          {uk.nav.documents}
        </Link>
      </div>
    );
  }

  async function share() {
    if (!doc) return;
    const list = files.map((f, i) => new File([f.blob], fileName(doc, f, i, files.length), { type: f.mime }));
    await shareOrDownload(list, doc.title);
  }

  async function remove() {
    setBusy(true);
    try {
      await deleteDocument(id);
      toast(uk.document.deleted);
      navigate('/documents', { replace: true });
    } catch {
      toast(uk.errors.generic, 'error');
      setBusy(false);
    }
  }

  const rows: [string, string | undefined][] = [
    [uk.document.fields.kind, uk.kinds[doc.kind]],
    [uk.document.fields.date, formatDate(doc.date)],
    [uk.document.fields.institution, doc.institution],
    [uk.document.fields.doctor, doc.doctor],
    [uk.document.fields.bodyAreas, doc.bodyAreas.filter(isBodyArea).map((a) => uk.bodyAreas[a]).join(', ') || undefined],
    [uk.document.fields.summary, doc.summary],
    [uk.document.fields.notes, doc.notes],
  ];

  return (
    <article className="space-y-5">
      <h1 className="break-words text-2xl font-bold">{doc.title}</h1>
      {files.length > 0 && <PageViewer files={files} />}
      <dl className="space-y-3">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt className="font-semibold text-ink-muted">{k}</dt>
              <dd className="whitespace-pre-wrap break-words text-lg">{v}</dd>
            </div>
          ))}
      </dl>
      <div className="flex flex-col gap-3">
        <Link to={`/documents/${doc.id}/edit`} className={buttonVariants({ variant: 'secondary', block: true })}>
          <Pencil aria-hidden="true" /> {uk.common.edit}
        </Link>
        {files.length > 0 && (
          <Button variant="secondary" block onClick={share}>
            <Share2 aria-hidden="true" /> {uk.document.share}
          </Button>
        )}
        <Button variant="dangerOutline" block onClick={() => setConfirm(true)}>
          <Trash2 aria-hidden="true" /> {uk.common.delete}
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        title={uk.document.deleteTitle}
        text={uk.document.deleteText}
        confirmLabel={uk.common.delete}
        danger
        busy={busy}
        onConfirm={remove}
        onCancel={() => setConfirm(false)}
      />
    </article>
  );
}
