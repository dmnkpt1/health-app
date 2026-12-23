import { Outlet } from 'react-router-dom';
import { Header } from './Header';
import { BottomNav } from './BottomNav';
import { DbLostBanner } from '@/components/DbLostBanner';

export function Layout() {
  return (
    <div className="min-h-screen">
      <Header />
      <main id="main" className="mx-auto max-w-2xl px-4 pb-32 pt-4">
        <DbLostBanner />
        <Outlet />
      </main>
      <BottomNav />
    </div>
  );
}
