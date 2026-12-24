import { useEffect } from 'react';
import { openShowcase } from './lib/session.ts';
import { useAction } from './lib/useLoad.ts';
import { ErrorNote } from './ui/common.tsx';
import { Link,go } from './lib/router.tsx';
import { Wordmark } from './ui/common.tsx';
import { Icon } from './ui/icons.tsx';

export function Landing(){
  const demo=useAction();
  useEffect(()=>{document.title='ForLife Saathi | Care made simpler';},[]);
  return <div className="min-h-dvh bg-white landing-clean">
    <header className="mx-auto flex max-w-[1200px] items-center justify-between px-5 py-5 md:px-8"><Wordmark/><Link to="/about" className="text-sm font-medium text-soft">About Saathi</Link></header>
    <main className="mx-auto max-w-[1200px] px-5 md:px-8">
      <section className="hero-clean grid items-center gap-10 rounded-[28px] px-6 py-9 md:grid-cols-[1.05fr_1fr] md:px-12 md:py-14">
        <div className="min-w-0">
          <h1 className="m-0 max-w-[13ch] text-[2.7rem] font-bold leading-[1.06] tracking-[-0.035em] md:text-[4rem]">Care that stays with you.</h1>
          <p className="mt-5 max-w-[43ch] text-lg text-soft md:text-xl">A simpler way for clinics and older adults to manage care plans, appointments and follow-ups — in the language they trust.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/login" className="btn btn-pen min-h-14 px-7 text-lg">Sign in <Icon name="next"/></Link>
            <Link to="/signup" className="btn min-h-14 border-pen px-7 text-lg">Create account</Link>
          </div>
          <button className="btn btn-plain mt-3 text-pen" disabled={demo.busy} onClick={()=>void demo.run(async()=>{await openShowcase();go('/clinic');})}>{demo.busy?'Opening demo…':'Try demo — no account needed'} <Icon name="next"/></button>
          {demo.error&&<ErrorNote error={demo.error}/>}
          <p className="mt-4 mb-0 text-sm text-soft">Independent assignment prototype. Use fictional care records only.</p>
        </div>
        <div className="hero-visual overflow-hidden rounded-[22px] bg-wash"><img src="/care-hero.webp" alt="An older adult and her doctor reviewing care together" className="h-full w-full object-cover" width={720} height={560}/></div>
      </section>
      <section aria-label="Who Saathi helps" className="grid gap-6 border-b border-line py-9 sm:grid-cols-2 md:gap-12">
        <div className="flex items-start gap-4"><span className="grid size-12 flex-none place-items-center rounded-xl bg-wash text-pen"><Icon name="clinic" size={26}/></span><div><h2 className="m-0 text-xl">For clinics</h2><p className="mt-2 mb-0 text-soft">One place for patients, appointments and the follow-ups that need attention.</p></div></div>
        <div className="flex items-start gap-4"><span className="grid size-12 flex-none place-items-center rounded-xl bg-leaf-wash text-leaf"><Icon name="people" size={26}/></span><div><h2 className="m-0 text-xl">For patients</h2><p className="mt-2 mb-0 text-soft">Clear next steps, large text, language choices and easy access to clinic support.</p></div></div>
      </section>
    </main>
    <footer className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-3 px-5 py-5 text-sm text-soft md:px-8"><span>ForLife Saathi</span><span>English · हिन्दी · ಕನ್ನಡ</span></footer>
  </div>;
}
