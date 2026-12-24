import { Link } from 'react-router-dom';
import { buttonVariants } from './ui/button';

/** Запису немає (видалили, старе посилання): пояснення і вихід, а не порожній екран. */
export function NotFound({ text, to, label }: { text: string; to: string; label: string }) {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{text}</h1>
      <Link to={to} className={buttonVariants({ variant: 'secondary' })}>
        {label}
      </Link>
    </div>
  );
}
