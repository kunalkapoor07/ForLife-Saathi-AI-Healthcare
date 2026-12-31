import { useEffect, type ReactNode } from 'react';
import { Link } from './lib/router.tsx';
import { PrototypeLabel } from './ui/common.tsx';
import { MarketingFooter, MarketingHeader } from './Landing.tsx';

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section className="sm-part"><h2>{title}</h2><div>{children}</div></section>;
}

export function About() {
  useEffect(() => { document.title = 'What it cannot do | ForLife Saathi (prototype)'; }, []);
  return (
    <div className="saathi-marketing">
      <PrototypeLabel />
      <MarketingHeader />
      <main className="sm-container sm-about">
        <h1>What Saathi does, and what it cannot do</h1>
        <p className="sm-lead">This is a prototype made for a product intern assignment. It is not a ForLife service, ForLife has not reviewed it, and no patient has used it.</p>
        <Part title="What it never does">
          <ul>
            <li><strong>No diagnosis or prescription.</strong> It does not change a medicine or a dose.</li>
            <li><strong>No answers about medicines, symptoms or what a result means.</strong> Those go to the clinic.</li>
            <li><strong>No task or report without a doctor’s approval.</strong> Other messages, such as “call 112”, are fixed in advance.</li>
            <li><strong>No messages, calls or bookings of its own.</strong> It does not send WhatsApp messages, make calls or book visits. Staff copy the text and do it themselves.</li>
          </ul>
        </Part>
        <Part title="In an emergency">
          <p>Saathi is not an emergency service. Call <a href="tel:112">112</a>, or go to the nearest hospital.</p>
          <p>Saathi looks for emergency words and shows 112 first, then 108. In our own tests it missed some, so every patient screen also has a plain “Emergency? Call 112” link that needs no AI.</p>
        </Part>
        <Part title="What is not proven yet">
          <ul>
            <li><strong>The design.</strong> No doctor, clinic worker or patient has been interviewed or has tested this. It is based on published research and has to be checked with real people.</li>
            <li><strong>The wording.</strong> Hindi and Kannada need a review by native speakers who work in clinics.</li>
            <li><strong>The voice.</strong> Kannada and Hindi voices are missing on some phones. Then Saathi shows large text instead of speaking.</li>
            <li><strong>The numbers.</strong> The numbers page counts made-up patients. It is not evidence that anything works.</li>
            <li><strong>The clinic screens.</strong> They are in English only.</li>
          </ul>
        </Part>
        <Part title="Your data">
          <ul>
            <li><strong>Do not enter real patient information.</strong> Everything here is made up.</li>
            <li><strong>Each visitor gets a separate copy.</strong> It stops working after 24 hours.</li>
            <li><strong>A patient’s link works like a key.</strong> Anyone who has it can open that plan. A real service would need a second check, such as a code sent to the phone.</li>
            <li><strong>Speaking uses your browser.</strong> Chrome may send the sound to Google to turn it into words. Saathi asks first, and receives only the words.</li>
            <li><strong>No trackers.</strong> This page also loads no outside fonts and no outside scripts.</li>
          </ul>
        </Part>
        <p><Link to="/" className="btn min-h-12">Back to the start</Link></p>
      </main>
      <MarketingFooter />
    </div>
  );
}
