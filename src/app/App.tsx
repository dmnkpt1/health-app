import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ErrorBoundary } from './ErrorBoundary';
import { ProfileProvider, useProfiles } from './ProfileProvider';
import { ToastProvider } from './ToastProvider';
import { Layout } from './Layout';
import { Onboarding } from './Onboarding';
import { Intro } from './Intro';
import { markIntroSeen } from './introFlag';
import { useFontScale } from './useFontScale';
import { uk } from '@/i18n/uk';
import Home from '@/pages/Home';
import { DROPBOX_APP_KEY } from '@/config/dropbox';
import { arrivedFromDropbox } from '@/dropbox/returnUrl';

const Documents = lazy(() => import('@/pages/Documents'));
const DocumentView = lazy(() => import('@/pages/DocumentView'));
const AddDocument = lazy(() => import('@/pages/AddDocument'));
const Settings = lazy(() => import('@/pages/Settings'));
const Backup = lazy(() => import('@/pages/Backup'));
const Restore = lazy(() => import('@/pages/Restore'));
const Dropbox = lazy(() => import('@/pages/Dropbox'));
const DropboxElsewhere = lazy(() => import('@/components/DropboxElsewhere').then((m) => ({ default: m.DropboxElsewhere })));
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
  if (profiles.length === 0) {
    // Вхід у Dropbox почали з іконки на iPhone, а повернення відкрилося в Safari з порожнім сховищем.
    // Екран «Створіть профіль» тут виглядав би так, ніби всі документи зникли.
    if (arrivedFromDropbox()) return <Page><DropboxElsewhere standalone /></Page>;
    return <Onboarding />;
  }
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
        {DROPBOX_APP_KEY && <Route path="settings/dropbox" element={<Page><Dropbox /></Page>} />}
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
