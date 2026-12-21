import { createContext, useContext, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/schema';
import type { Profile } from '@/db/types';
import { setSetting } from '@/db/repositories/settings';

interface ProfileState {
  loading: boolean;
  profiles: Profile[];
  active: Profile | undefined;
  setActive: (id: string) => Promise<void>;
}

const Ctx = createContext<ProfileState>({
  loading: true,
  profiles: [],
  active: undefined,
  setActive: async () => {},
});

export const useProfiles = () => useContext(Ctx);

/** Активний профіль. Усі вкладки читають дані через нього, тож перемикання змінює їх вміст. */
export function useActiveProfile(): Profile {
  const { active } = useContext(Ctx);
  if (!active) throw new Error('No active profile');
  return active;
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const data = useLiveQuery(async () => {
    const profiles = (await db.profiles.toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const activeId = (await db.settings.get('activeProfileId'))?.value as string | undefined;
    return { profiles, active: profiles.find((p) => p.id === activeId) ?? profiles[0] };
  });
  const value: ProfileState = {
    loading: data === undefined,
    profiles: data?.profiles ?? [],
    active: data?.active,
    setActive: (id) => setSetting('activeProfileId', id),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
