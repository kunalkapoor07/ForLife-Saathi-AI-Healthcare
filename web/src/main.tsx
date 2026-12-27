import { Component, lazy, StrictMode, Suspense, useEffect, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { About } from './About.tsx';
import { Landing } from './Landing.tsx';
import { Link, usePath } from './lib/router.tsx';
import { PrototypeLabel, Wordmark } from './ui/common.tsx';
import './styles.css';

function lazyRoute<T extends ComponentType>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      return await load();
    } catch (error) {
      // A tab already open during deployment can request a retired route asset.
      const assetFailed = error instanceof Error &&
        /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i.test(error.message);
      if (assetFailed && navigator.onLine) {
        try {
          const key = `saathi:asset-refresh:${window.location.pathname}`;
          const now = Date.now();
          const lastRefresh = Number(sessionStorage.getItem(key));
          if (now - lastRefresh >= 30_000) {
            sessionStorage.setItem(key, String(now));
            window.location.reload();
            // Keep the loading view visible while the new document starts.
            return await new Promise<never>(() => {});
          }
        } catch {
          // If storage or navigation is unavailable, render the manual recovery page.
        }
      }
      throw error;
    }
  });
}

const AccountPages = lazyRoute(() => import('./clinic/AccountPages.tsx').then(m => ({ default: m.AccountPages })));
const Workspace = lazyRoute(() => import('./clinic/Workspace.tsx').then(m => ({ default: m.Workspace })));
const ClinicApp = lazyRoute(() => import('./clinic/ClinicApp.tsx').then(m => ({ default: m.ClinicApp })));
const DemoLanding = lazyRoute(() => import('./DemoLanding.tsx').then(m => ({ default: m.DemoLanding })));
const PatientApp = lazyRoute(() => import('./patient/PatientApp.tsx').then(m => ({ default: m.PatientApp })));
const PrintCard = lazyRoute(() => import('./patient/PrintCard.tsx').then(m => ({ default: m.PrintCard })));

function App() {
  const path = usePath();
  if (path === '/') return <Landing />;
  if (path === '/demo') return <DemoLanding />;
  if (path === '/admin' || path === '/demo-login') return <Workspace key={path}/>;
  if (path === '/login' || path === '/signup' || path === '/recover') return <AccountPages key={path}/>;
  if (path === '/about') return <About />;
  if (path === '/clinic' || path.startsWith('/clinic/')) return <ClinicApp />;
  if (path === '/p/print') return <PrintCard />;
  if (path === '/p') return <PatientApp />;
  return <NotFound />;
}

function NotFound() {
  useEffect(() => { document.title = 'Page not found | ForLife Saathi (prototype)'; }, []);
  return (
    <>
      <PrototypeLabel />
      <main className="mx-auto max-w-[600px] px-5 py-10">
        <Wordmark />
        <h1 className="mt-8 text-3xl">This page does not exist</h1>
        <p>The address may be mistyped, or the page may have moved.</p>
        <p lang="hi">यह पेज मौजूद नहीं है।</p>
        <p lang="kn">ಈ ಪುಟ ಅಸ್ತಿತ್ವದಲ್ಲಿಲ್ಲ.</p>
        <div className="flex flex-wrap gap-3">
          <Link to="/" className="btn btn-pen min-h-12 px-5">Go to the homepage</Link>
          <Link to="/login" className="btn min-h-12 px-5">Sign in</Link>
        </div>
      </main>
    </>
  );
}

/** Last resort: never leave anyone on a blank screen. */
class Boundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="mx-auto max-w-[600px] px-5 py-12">
        <h1>This page stopped working</h1>
        <p>Nothing you saved is lost. Open the page again.</p>
        <p lang="hi">पेज रुक गया है। कृपया फिर से खोलें।</p>
        <p lang="kn">ಪುಟ ನಿಂತುಹೋಗಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ತೆರೆಯಿರಿ.</p>
        <div className="flex flex-wrap gap-3">
          <button className="btn btn-xl" onClick={() => window.location.reload()}>Open again</button>
          <a className="btn btn-xl" href="/">Go to the homepage</a>
        </div>
      </main>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boundary>
      <Suspense fallback={<main className="mx-auto max-w-[600px] px-4 py-10" aria-busy="true"><p role="status">ForLife Saathi…</p></main>}>
        <App />
      </Suspense>
    </Boundary>
  </StrictMode>,
);
