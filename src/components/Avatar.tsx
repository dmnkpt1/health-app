import type { Profile } from '@/db/types';

export function Avatar({ profile, size = 'md' }: { profile: Profile; size?: 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'h-12 w-12 text-xl' : 'h-9 w-9 text-base';
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${cls}`}
      style={{ backgroundColor: profile.color }}
    >
      {profile.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
