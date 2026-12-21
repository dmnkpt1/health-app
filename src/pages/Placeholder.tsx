import { uk } from '@/i18n/uk';

export default function Placeholder({ title }: { title: string }) {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-lg">{uk.common.comingSoon}</p>
    </div>
  );
}
