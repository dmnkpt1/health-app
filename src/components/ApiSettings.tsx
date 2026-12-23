import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, KeyRound } from 'lucide-react';
import { db } from '@/db/schema';
import { deleteSetting, setSetting } from '@/db/repositories/settings';
import { CLAUDE_MODELS, DEFAULT_MODEL, isClaudeModel } from '@/extract/claude';
import { useToast } from '@/app/ToastProvider';
import { Button } from './ui/button';
import { Field, Input } from './ui/field';
import { cn } from '@/lib/cn';
import { uk } from '@/i18n/uk';

/** Ключ Claude API і модель (фаза 3). Ключ — лише на пристрої, не в бекапі. */
export function ApiSettings() {
  const toast = useToast();
  const saved = useLiveQuery(async () => ({
    key: (await db.settings.get('apiKey'))?.value as string | undefined,
    model: (await db.settings.get('claudeModel'))?.value as string | undefined,
  }));
  const [key, setKey] = useState('');
  const [error, setError] = useState<string>();
  if (!saved) return null;
  const hasKey = !!saved.key;

  return (
    <section aria-labelledby="api" className="space-y-3">
      <h2 id="api" className="text-xl font-bold">
        {uk.api.title}
      </h2>
      <p>{uk.api.text}</p>
      {hasKey ? (
        <p className="flex items-center gap-2 font-semibold text-ok" data-testid="api-key-saved">
          <KeyRound aria-hidden="true" /> {uk.api.keySaved} (…{saved.key!.slice(-4)})
        </p>
      ) : (
        <Field label={uk.api.key} error={error}>
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => {
                setKey(e.target.value);
                setError(undefined);
              }}
            />
          )}
        </Field>
      )}
      {/* Модель потрібна рідко — ховаємо, щоб не лякати технічним полем. */}
      <details className="rounded-xl border-2 border-gray-300 px-2">
        <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">
          {uk.api.advanced}
          <ChevronDown aria-hidden="true" />
        </summary>
        <fieldset className="space-y-2 pb-3">
          <legend className="mb-2 font-semibold">{uk.api.model}</legend>
          {CLAUDE_MODELS.map((m) => {
            const current = isClaudeModel(saved.model) ? saved.model : DEFAULT_MODEL;
            return (
              <label
                key={m}
                className={cn(
                  'flex min-h-touch cursor-pointer items-start gap-2 rounded-xl border-2 p-2',
                  current === m ? 'border-brand bg-brand-light' : 'border-gray-300',
                )}
              >
                <input
                  type="radio"
                  name="claude-model"
                  value={m}
                  checked={current === m}
                  onChange={() => setSetting('claudeModel', m)}
                  className="mt-1 h-6 w-6 shrink-0 accent-brand"
                />
                {/* min-w-0: на 360 px зі шрифтом 130 % «Рекомендовано.» інакше виходить за картку. */}
                <span className="min-w-0 break-words">
                  <span className="block font-semibold">{uk.api.models[m].name}</span>
                  <span className="block text-ink-muted">{uk.api.models[m].hint}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
      </details>
      {hasKey ? (
        <Button
          variant="dangerOutline"
          block
          onClick={async () => {
            await deleteSetting('apiKey');
            toast(uk.api.removed);
          }}
        >
          {uk.api.remove}
        </Button>
      ) : (
        <Button
          variant="secondary"
          block
          onClick={async () => {
            if (!key.trim()) {
              setError(uk.api.keyRequired);
              return;
            }
            await setSetting('apiKey', key.trim());
            setKey('');
            toast(uk.api.keySaved);
          }}
        >
          {uk.api.save}
        </Button>
      )}
    </section>
  );
}
