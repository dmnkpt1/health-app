import { uk } from '@/i18n/uk';

/**
 * Повернення з Dropbox відкрилося не там, де почали вхід: на iPhone іконка і Safari мають окремі сховища
 * (docs/research/ios-pwa-notes.md, розд. 2). `standalone` — без шапки й меню, коли профілів тут немає.
 */
export function DropboxElsewhere({ standalone }: { standalone?: boolean }) {
  const Title = standalone ? 'h1' : 'h2';
  const content = (
    <div data-testid="dropbox-elsewhere" className="space-y-3 rounded-xl border-2 border-warn-border bg-warn-bg p-4 text-warn">
      <Title className="text-xl font-bold">{uk.dropbox.elsewhereTitle}</Title>
      {uk.dropbox.elsewhereText.map((t) => (
        <p key={t}>{t}</p>
      ))}
    </div>
  );
  return standalone ? <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">{content}</main> : content;
}
