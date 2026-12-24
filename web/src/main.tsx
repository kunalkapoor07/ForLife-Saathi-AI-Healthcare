import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { AccountPages } from './clinic/AccountPages.tsx';
import { Workspace } from './clinic/Workspace.tsx';
import { About } from './About.tsx';
import { ClinicApp } from './clinic/ClinicApp.tsx';
import { DemoLanding } from './DemoLanding.tsx';
import { Landing } from './Landing.tsx';
import { Link, usePath } from './lib/router.tsx';
import { PatientApp } from './patient/PatientApp.tsx';
import { PrintCard } from './patient/PrintCard.tsx';
import './styles.css';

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

createRoot(document.getElementById('root')!).render(<StrictMode><Boundary><App /></Boundary></StrictMode>);
