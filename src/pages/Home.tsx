import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera } from 'lucide-react';
import { useActiveProfile } from '@/app/ProfileProvider';
import { recentDocuments } from '@/db/repositories/documents';
import { BackupBanner } from '@/components/BackupBanner';
import { AttentionBlock } from '@/components/AttentionBlock';
import { DocumentCard } from '@/components/DocumentCard';
import { IosInstallHint } from '@/components/IosInstallHint';
import { buttonVariants } from '@/components/ui/button';
import { uk } from '@/i18n/uk';

export default function Home() {
  const profile = useActiveProfile();
  const recent = useLiveQuery(() => recentDocuments(profile.id, 5), [profile.id]);
  return (
    <div className="space-y-5">
      <h1 className="sr-only">{uk.nav.home}</h1>
      <Link to="/add" className={buttonVariants({ size: 'lg', block: true })}>
        <Camera aria-hidden="true" className="h-8 w-8" />
        {uk.home.addDocument}
      </Link>
      <AttentionBlock profileId={profile.id} />
      <BackupBanner />
      <IosInstallHint />
      <section aria-labelledby="recent" className="space-y-3">
        <h2 id="recent" className="text-xl font-bold">
          {uk.home.recentTitle}
        </h2>
        {recent && recent.length === 0 && <p className="text-ink-muted">{uk.home.noDocuments}</p>}
        <ul className="space-y-2">
          {recent?.map((d) => (
            <li key={d.id}>
              <DocumentCard doc={d} />
            </li>
          ))}
        </ul>
        {recent && recent.length > 0 && (
          <Link to="/documents" className={buttonVariants({ variant: 'secondary', block: true })}>
            {uk.home.allDocuments}
          </Link>
        )}
      </section>
    </div>
  );
}
