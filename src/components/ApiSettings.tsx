import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, KeyRound } from 'lucide-react';
import { db } from '@/db/schema';
import { deleteSetting, setSetting } from '@/db/repositories/settings';
import { DEFAULT_MODEL } from '@/extract/claude';
import { useToast } from '@/app/ToastProvider';
import { Button } from './ui/button';
import { Field, Input } from './ui/field';
import { uk } from '@/i18n/uk';

/** Ключ Claude API і модель (фаза 3). Ключ — лише на пристрої, не в бекапі. */
export function ApiSettings() {
  const toast = useToast();
  const saved = useLiveQuery(async () => ({
    key: (await db.settings.get('apiKey'))?.value as string | undefined,
    model: (await db.settings.get('claudeModel'))?.value as string | undefined,
  }));
  const [key, setKey] = useState('');
  const [model, setModel] = useState<string>();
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
      <details className="rounded-xl border-2 border-gray-300 px-3">
        <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">
          {uk.api.advanced}
          <ChevronDown aria-hidden="true" />
        </summary>
        <div className="pb-3">
          <Field label={uk.api.model}>
            {(p) => (
              <Input
                {...p}
                value={model ?? saved.model ?? DEFAULT_MODEL}
                autoComplete="off"
                onChange={(e) => setModel(e.target.value)}
                onBlur={() => model !== undefined && setSetting('claudeModel', model.trim() || DEFAULT_MODEL)}
              />
            )}
          </Field>
        </div>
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
