import { useState, type FormEvent } from 'react';
import { Button } from './ui/button';
import { Field, Input } from './ui/field';
import { uk } from '@/i18n/uk';

interface Props {
  initialName?: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<void>;
  onCancel?: () => void;
  big?: boolean;
}

export function ProfileForm({ initialName = '', submitLabel, onSubmit, onCancel, big }: Props) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError(uk.profile.nameRequired);
      return;
    }
    setBusy(true);
    try {
      await onSubmit(name.trim());
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label={uk.profile.nameLabel} error={error}>
        {(p) => (
          <Input
            {...p}
            value={name}
            autoComplete="off"
            placeholder={uk.profile.namePlaceholder}
            onChange={(e) => {
              setName(e.target.value);
              setError(undefined);
            }}
          />
        )}
      </Field>
      <div className="flex flex-col gap-3">
        <Button type="submit" block size={big ? 'lg' : 'default'} disabled={busy}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="secondary" block onClick={onCancel}>
            {uk.common.cancel}
          </Button>
        )}
      </div>
    </form>
  );
}
