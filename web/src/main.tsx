import { Component, lazy, StrictMode, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { About } from './About.tsx';
import { Landing } from './Landing.tsx';
import { Link, usePath } from './lib/router.tsx';
import './styles.css';

const AccountPages = lazy(() => import('./clinic/AccountPages.tsx').then(m => ({ default: m.AccountPages })));
const Workspace = lazy(() => import('./clinic/Workspace.tsx').then(m => ({ default: m.Workspace })));
const ClinicApp = lazy(() => import('./clinic/ClinicApp.tsx').then(m => ({ default: m.ClinicApp })));
const DemoLanding = lazy(() => import('./DemoLanding.tsx').then(m => ({ default: m.DemoLanding })));
const PatientApp = lazy(() => import('./patient/PatientApp.tsx').then(m => ({ default: m.PatientApp })));
const PrintCard = lazy(() => import('./patient/PrintCard.tsx').then(m => ({ default: m.PrintCard })));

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
  return <main className="mx-auto max-w-[600px] px-5 py-12"><h1>This page does not exist</h1><Link to="/">Go to the start</Link></main>;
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
        <button className="btn btn-xl" onClick={() => window.location.reload()}>Open again</button>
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
