import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ErrorBoundary } from './ErrorBoundary';
import { ProfileProvider, useProfiles } from './ProfileProvider';
import { ToastProvider } from './ToastProvider';
import { Layout } from './Layout';
import { Onboarding } from './Onboarding';
import { Intro } from './Intro';
import { PageFocus } from './pageFocus';
import { markIntroSeen } from './introFlag';
import { useFontScale } from './useFontScale';
import { uk } from '@/i18n/uk';
import Home from '@/pages/Home';

const Documents = lazy(() => import('@/pages/Documents'));
const DocumentView = lazy(() => import('@/pages/DocumentView'));
const AddDocument = lazy(() => import('@/pages/AddDocument'));
const Settings = lazy(() => import('@/pages/Settings'));
const Backup = lazy(() => import('@/pages/Backup'));
const Restore = lazy(() => import('@/pages/Restore'));
const MeasurementsForm = lazy(() => import('@/pages/MeasurementsForm'));
const ReviewExtraction = lazy(() => import('@/pages/ReviewExtraction'));
const Biomarkers = lazy(() => import('@/pages/Biomarkers'));
const BiomarkerView = lazy(() => import('@/pages/BiomarkerView'));
const DoctorMode = lazy(() => import('@/pages/DoctorMode'));
const DoctorTopic = lazy(() => import('@/pages/DoctorTopic'));
const Events = lazy(() => import('@/pages/Events'));
const EventForm = lazy(() => import('@/pages/EventForm'));
const Reminders = lazy(() => import('@/pages/Reminders'));
const CurrentMeds = lazy(() => import('@/components/CurrentMeds').then((m) => ({ default: m.CurrentMeds })));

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

/** Вступ, відкритий повторно з Налаштувань: повний екран без меню, після нього — назад у Налаштування. */
function IntroAgain() {
  const navigate = useNavigate();
  return (
    <Intro
      finishLabel={uk.intro.done}
      onDone={() => {
        markIntroSeen();
        navigate('/settings', { replace: true });
      }}
    />
  );
}

function Gate() {
  const { loading, profiles } = useProfiles();
  useFontScale();
  if (loading) return null;
  if (profiles.length === 0) return <Onboarding />;
  return (
    <Routes>
      <Route path="intro" element={<Page><IntroAgain /></Page>} />
      <Route element={<Layout />}>
        <Route index element={<Page><Home /></Page>} />
        <Route path="documents" element={<Page><Documents /></Page>} />
        <Route path="documents/:id" element={<Page><DocumentView /></Page>} />
        <Route path="documents/:id/edit" element={<Page><AddDocument /></Page>} />
        <Route path="add" element={<Page><AddDocument /></Page>} />
        <Route path="documents/:id/measurements" element={<Page><MeasurementsForm /></Page>} />
        <Route path="documents/:id/review" element={<Page><ReviewExtraction /></Page>} />
        <Route path="biomarkers" element={<Page><Biomarkers /></Page>} />
        <Route path="biomarkers/:key" element={<Page><BiomarkerView /></Page>} />
        <Route path="doctor" element={<Page><DoctorMode /></Page>} />
        <Route path="doctor/:topic" element={<Page><DoctorTopic extra={(pid) => <CurrentMeds profileId={pid} />} /></Page>} />
        <Route path="events" element={<Page><Events /></Page>} />
        <Route path="events/new" element={<Page><EventForm /></Page>} />
        <Route path="events/:id" element={<Page><EventForm /></Page>} />
        <Route path="reminders" element={<Page><Reminders /></Page>} />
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
        <PageFocus />
        <ToastProvider>
          <ProfileProvider>
            <Gate />
          </ProfileProvider>
        </ToastProvider>
      </HashRouter>
    </ErrorBoundary>
  );
}
