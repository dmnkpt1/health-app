import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './ErrorBoundary';
import { ProfileProvider, useProfiles } from './ProfileProvider';
import { ToastProvider } from './ToastProvider';
import { Layout } from './Layout';
import { Onboarding } from './Onboarding';
import { useFontScale } from './useFontScale';
import { uk } from '@/i18n/uk';
import Home from '@/pages/Home';

const Documents = lazy(() => import('@/pages/Documents'));
const DocumentView = lazy(() => import('@/pages/DocumentView'));
const AddDocument = lazy(() => import('@/pages/AddDocument'));
const Settings = lazy(() => import('@/pages/Settings'));
const Backup = lazy(() => import('@/pages/Backup'));
const Restore = lazy(() => import('@/pages/Restore'));
const Placeholder = lazy(() => import('@/pages/Placeholder'));

/** Кожна сторінка — у власному error boundary (SPEC §8). */
function Page({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary key={pathname}>
      <Suspense fallback={<p>{uk.common.loading}</p>}>{children}</Suspense>
    </ErrorBoundary>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function Gate() {
  const { loading, profiles } = useProfiles();
  useFontScale();
  if (loading) return null;
  if (profiles.length === 0) return <Onboarding />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Page><Home /></Page>} />
        <Route path="documents" element={<Page><Documents /></Page>} />
        <Route path="documents/:id" element={<Page><DocumentView /></Page>} />
        <Route path="documents/:id/edit" element={<Page><AddDocument /></Page>} />
        <Route path="add" element={<Page><AddDocument /></Page>} />
        <Route path="biomarkers" element={<Page><Placeholder title={uk.nav.biomarkers} /></Page>} />
        <Route path="doctor" element={<Page><Placeholder title={uk.nav.doctor} /></Page>} />
        <Route path="settings" element={<Page><Settings /></Page>} />
        <Route path="settings/backup" element={<Page><Backup /></Page>} />
        <Route path="settings/restore" element={<Page><Restore /></Page>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <HashRouter>
        <ScrollToTop />
        <ToastProvider>
          <ProfileProvider>
            <Gate />
          </ProfileProvider>
        </ToastProvider>
      </HashRouter>
    </ErrorBoundary>
  );
}
