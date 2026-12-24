import { useEffect, type ReactNode } from 'react';
import { Link } from './lib/router.tsx';
import { PrototypeLabel, Wordmark } from './ui/common.tsx';

const list = 'm-0 grid list-disc gap-1.5 pl-6';
function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section className="border-t border-line py-5"><h2 className="mt-0 mb-2 text-xl">{title}</h2>{children}</section>;
}

export function About() {
  useEffect(() => { document.title = 'What it cannot do | ForLife Saathi (prototype)'; }, []);
  return (
    <>
      <PrototypeLabel />
      <main className="mx-auto max-w-[760px] px-5 pt-4 pb-16 text-lg">
        <Wordmark />
        <h1 className="mt-6 mb-3 text-4xl">What Saathi does, and what it cannot do</h1>
        <p>This is a prototype made for a product intern assignment. It is not a ForLife service, ForLife has not reviewed it, and no patient has used it.</p>
        <Part title="What it never does">
          <ul className={list}>
            <li>It does not diagnose, prescribe, or change a medicine or a dose.</li>
            <li>It does not answer questions about medicines, symptoms or what a result means. Those go to the clinic.</li>
            <li>It does not show a patient any task or report a doctor has not approved. Other messages, such as “call 112”, are fixed in advance.</li>
            <li>It does not send WhatsApp messages, make calls or book visits. Staff copy the text and do it themselves.</li>
          </ul>
        </Part>
        <Part title="In an emergency">
          <p className="m-0">Saathi looks for emergency words and shows 112 first, then 108. In our own tests it missed some, so every patient screen also has a plain “Emergency? Call 112” link that needs no AI. Saathi is not an emergency service. Call <a href="tel:112">112</a>, or go to the nearest hospital.</p>
        </Part>
        <Part title="What is not proven yet">
          <ul className={list}>
            <li>No doctor, clinic worker or patient has been interviewed or has tested this. The design is based on published research and has to be checked with real people.</li>
            <li>Hindi and Kannada wording needs a review by native speakers who work in clinics.</li>
            <li>Kannada and Hindi voices are missing on some phones. Then Saathi shows large text instead of speaking.</li>
            <li>The numbers page counts made-up patients. It is not evidence that anything works.</li>
            <li>The clinic screens are in English only.</li>
          </ul>
        </Part>
        <Part title="Your data">
          <ul className={list}>
            <li>Do not enter real patient information. Everything here is made up.</li>
            <li>Each visitor gets a separate copy. It stops working after 24 hours.</li>
            <li>A patient’s link works like a key. Anyone who has it can open that plan. A real service would need a second check, such as a code sent to the phone.</li>
            <li>Speaking uses your browser. Chrome may send the sound to Google to turn it into words. Saathi asks first, and receives only the words.</li>
            <li>This page loads no trackers, no outside fonts and no outside scripts.</li>
          </ul>
        </Part>
        <p><Link to="/" className="btn">Back to the start</Link></p>
      </main>
    </>
  );
}
