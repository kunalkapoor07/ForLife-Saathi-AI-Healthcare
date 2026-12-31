import { useEffect, useRef, useState } from 'react';
import { LANG_NAME } from '../../../shared/i18n.ts';
import { IMPORT_WARNINGS, REPORT_KINDS, type ImportWarning, type Lang, type Localized, type ReportDraft, type ReportKind, type ReportValue } from '../../../shared/types.ts';
import { go, Link } from '../lib/router.tsx';
import { keepUnsent, staffKey, unsent } from '../lib/unsent.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { SAMPLE_REPORTS } from '../samples.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { useClinic } from './ctx.tsx';
import { LoadError } from './LoadError.tsx';
import { LANG_EN, RANGE, REPORT_WARNING } from './words.ts';

const KINDS: Record<ReportKind, string> = { hba1c: 'HbA1c', sugar: 'Blood sugar', lipid: 'Lipid profile', kidney: 'Kidney function', cbc: 'Blood count', thyroid: 'Thyroid', urine_acr: 'Urine ACR', other: 'Other' };
const OPEN = ['approved', 'understood', 'arranged', 'needs_help', 'done_reported', 'done_elsewhere', 'report_received'];

/** Report text not read yet, new or a correction. The scan warnings belong to it and must come back with it. */
type TypedReport = { kind: ReportKind; text: string; taskId: string; importWarnings: ImportWarning[] };
/** Changed words of a saved draft. `from` is the explanation they were typed over: a newer one replaces them. */
type TypedWords = { from: string; words: Localized; note: string };

export function ReportPage({ id }: { id: string }) {
  const { api, me, role, say } = useClinic();
  const query = new URLSearchParams(window.location.search);
  const fromTask = query.get('task');
  const fromReport = query.get('report');
  const detail = useLoad(() => api.patient(id), [api, id]);
  const textKey = staffKey('report', id);
  const typed = useState(() => unsent<TypedReport>(textKey))[0];
  const [kind, setKind] = useState<ReportKind>(typed?.kind ?? 'hba1c');
  const [text, setText] = useState(typed?.text ?? '');
  const [taskId, setTaskId] = useState(fromTask ?? typed?.taskId ?? '');
  const [draft, setDraft] = useState<ReportDraft | null>(null);
  const [source, setSource] = useState('');
  const [words, setWords] = useState<Localized>({ en: '', hi: '', kn: '' });
  /** The other two languages start folded, but never while one of them still needs words. */
  const [othersOpen, setOthersOpen] = useState(false);
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const [editing, setEditing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [importProgress, setImportProgress] = useState('');
  const [importStatus, setImportStatus] = useState('');
  const [importError, setImportError] = useState('');
  const [importWarnings, setImportWarnings] = useState<ImportWarning[]>(typed?.importWarnings ?? []);
  const activeImport = useRef<AbortController | null>(null);
  const act = useAction();
  const on = me.clinic.features.report_explainer;
  // What is typed on this page comes back after a look at another page. The "I have checked" tick does not.
  useEffect(() => {
    const typing = !draft || editing;
    if (typing) keepUnsent(draft ? staffKey('correction', draft.reportId) : textKey, text.trim() && text !== source ? { kind, text, taskId, importWarnings } satisfies TypedReport : null);
  }, [textKey, draft, editing, source, kind, text, taskId, importWarnings]);
  useEffect(() => {
    if (!draft || role !== 'doctor') return;
    const from = JSON.stringify(draft.draftExplanation);
    keepUnsent(staffKey('words', draft.reportId), JSON.stringify(words) !== from || note.trim() ? { from, words, note } satisfies TypedWords : null);
  }, [draft, role, words, note]);
  useEffect(() => () => activeImport.current?.abort(), []);

  // Open a report that is already waiting, from ?report= or from the task that brought us here.
  const resumed = useRef(false);
  useEffect(() => {
    if (!detail.data || resumed.current) return;
    resumed.current = true;
    const r = detail.data.reports.find((x) => x.status === 'draft' && (x.id === fromReport || (!!fromTask && x.taskId === fromTask)));
    if (r) {
      setDraft({ reportId: r.id, values: r.values, draftExplanation: r.draftExplanation, warnings: r.warnings });
      const changed = role === 'doctor' ? unsent<TypedWords>(staffKey('words', r.id)) : undefined;
      const mine = changed?.from === JSON.stringify(r.draftExplanation) ? changed : undefined;
      setWords(mine?.words ?? r.draftExplanation);
      setNote(mine?.note ?? '');
      setOthersOpen(missingWords(mine?.words ?? r.draftExplanation));
      setSource(r.text);
      setKind(r.kind);
    }
  }, [detail.data, fromReport, fromTask, role]);

  if (!detail.data) return detail.error ? <LoadError error={detail.error} onRetry={detail.reload} what="load this patient" /> : <Loading label="Loading…" />;
  const { patient, tasks } = detail.data;
  const tests = tasks.filter((t) => t.kind === 'test' && OPEN.includes(t.state));
  const importFile = async () => {
    if (!documentFile || activeImport.current) return;
    const controller = new AbortController();
    activeImport.current = controller;
    const timeout = AbortSignal.timeout(90_000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    setImportError('');
    setImportStatus('');
    setImportProgress('Preparing document tools…');
    try {
      const { readReportDocument } = await import('./report-document.ts');
      const result = await readReportDocument(documentFile, signal, setImportProgress);
      setText(result.text);
      setImportWarnings([
        ...(result.lowConfidence ? ['scan_unclear' as const] : result.usedOcr ? ['read_from_scan' as const] : []),
        ...(result.truncated ? ['text_cut_off' as const] : []),
      ]);
      setImportStatus([
        result.usedOcr ? 'Text recognized from the file.' : 'Text copied from the PDF.',
        result.lowConfidence ? 'Some words may be unclear. Check each value and unit against the original.' : 'Compare the text with the original before creating a draft.',
        result.truncated ? 'Only the first 8,000 characters fit. Split the file to review the remainder.' : '',
      ].filter(Boolean).join(' '));
    } catch (error) {
      if (controller.signal.aborted) return;
      setImportError(timeout.aborted
        ? 'The file took too long to read. Try one page at a time or paste the text.'
        : error instanceof Error ? error.message : 'This file could not be read. Try a clearer copy or paste the text.');
    } finally {
      activeImport.current = null;
      if (!controller.signal.aborted) setImportProgress('');
    }
  };
  const read = (manual: boolean) => void act.run(async () => {
    const body = { kind, text, importWarnings, ...(manual ? { manual: true } : {}) };
    const r = draft ? await api.correctReport(draft.reportId, body) : await api.report(id, { ...body, ...(taskId ? { taskId } : {}) });
    keepUnsent(draft ? staffKey('correction', draft.reportId) : textKey, null);
    setDraft(r);
    setWords(r.draftExplanation);
    setOthersOpen(missingWords(r.draftExplanation));
    setSource(text.trim());
    setChecked(false);
    setEditing(false);
    window.scrollTo(0, 0);
  });
  const release = () => void act.run(async () => {
    if (!draft) return;
    await api.release(draft.reportId, words, source, note.trim() || undefined);
    forgetDraft(draft.reportId);
    go(`/clinic/patients/${id}`);
    setTimeout(() => say('Released. The patient can read it now.'), 0);
  });
  const edit = () => {
    const mine = draft && unsent<TypedReport>(staffKey('correction', draft.reportId));
    if (mine) setKind(mine.kind);
    setText(mine?.text ?? source);
    setImportWarnings(mine?.importWarnings ?? IMPORT_WARNINGS.filter((w) => draft?.warnings.includes(w)));
    setImportStatus('');
    setImportError('');
    setDocumentFile(null);
    setDiscarding(false);
    act.clear();
    setEditing(true);
    window.scrollTo(0, 0);
  };
  const discard = () => void act.run(async () => {
    if (!draft) return;
    await api.discardReport(draft.reportId);
    forgetDraft(draft.reportId);
    go(`/clinic/patients/${id}`);
    setTimeout(() => say('Draft discarded.'), 0);
  });
  const others = (['en', 'hi', 'kn'] as Lang[]).filter((l) => l !== patient.language);
  const explanation = (l: Lang) => (
    <label key={l} className="block font-semibold">{LANG_NAME[l]}{l === patient.language ? ' (patient’s language)' : ''}
      <textarea lang={l} className="field mt-1 text-[1.05rem] font-normal" rows={8} maxLength={3000} value={words[l]} onChange={(e) => setWords({ ...words, [l]: e.target.value })} readOnly={role !== 'doctor'} />
    </label>
  );
  const ready = words.en.trim() && words.hi.trim() && words.kn.trim();

  return (
    <>
      <Link to={`/clinic/patients/${id}`} className="inline-flex min-h-10 items-center gap-1"><Icon name="back" size={18} />{patient.name}</Link>
      <div className="clinic-page-heading"><div><h1>{editing ? 'Correct the report text' : draft ? 'Check the explanation' : `Add a report for ${patient.name}`}</h1></div></div>

      {(!draft || editing) && (
        <>
          {editing && <div className="banner mb-4" data-tone="late"><Icon name="alert" /><div><p>Reading the corrected text replaces the values and the explanation in this draft.</p></div></div>}
          {!on && <div className="banner mb-4"><div><p><strong>The report explainer is switched off.</strong> The doctor can write the explanation by hand. {role === 'doctor' ? <Link to="/clinic/switches">Change AI switches</Link> : 'Only the doctor can switch it on.'}</p></div></div>}
          <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
            <div className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="font-semibold">Kind of report<select className="field mt-1 font-normal" value={kind} onChange={(e) => setKind(e.target.value as ReportKind)}>{REPORT_KINDS.map((k) => <option key={k} value={k}>{KINDS[k]}</option>)}</select></label>
                {!editing && <label className="font-semibold">For which task<select className="field mt-1 font-normal" value={taskId} onChange={(e) => setTaskId(e.target.value)}><option value="">No task</option>{tests.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>}
              </div>
              <section className="sheet grid gap-3 p-4" aria-labelledby="document-import-title">
                <h2 id="document-import-title" className="m-0 flex items-center gap-2 text-lg"><Icon name="file" size={20} />Import a report file</h2>
                <p id="document-import-formats" className="m-0 text-soft">PDF, JPEG, or PNG up to 10 MB. PDFs can have up to six pages. Image and scan recognition supports English.</p>
                <label className="block font-semibold">Choose a report file
                  <input type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" aria-describedby="document-import-formats" className="field mt-1 min-w-0 max-w-full font-normal" disabled={!!importProgress || act.busy} onChange={(e) => { setDocumentFile(e.target.files?.[0] ?? null); setImportStatus(''); setImportError(''); }} />
                </label>
                <p className="m-0 text-soft">The file stays on this device. Creating a draft saves the text below in the clinic workspace.</p>
                {documentFile && text.trim() && !importStatus && <p className="m-0 text-soft">Reading the file replaces the text below.</p>}
                <button className="btn min-h-11 justify-self-start" disabled={!documentFile || !!importProgress || act.busy} onClick={() => void importFile()}>Read file on this device</button>
                <p role="status" className={importProgress || importStatus ? 'm-0' : 'sr-only'}>{importProgress || importStatus}</p>
                {importError && <p role="alert" className="m-0 text-alarm">{importError}</p>}
              </section>
              <label className="font-semibold">Text of the report<textarea className="field mt-1 font-normal" rows={9} maxLength={8000} value={text} disabled={!!importProgress} onChange={(e) => { setText(e.target.value); if (!e.target.value.trim()) setImportWarnings([]); }} /></label>
              {typed && !editing && typed.text === text && <p role="status" className="m-0 text-soft">This is the text you typed before. It is not saved yet.</p>}
              <p className="m-0 text-soft">Do not enter real patient information.</p>
              {act.error && <ErrorNote error={act.error} title="The report was not read" />}
              <div className="flex flex-wrap gap-3">
                {on && <button className="btn btn-pen min-h-12 px-5" disabled={act.busy || !!importProgress || !text.trim()} onClick={() => read(false)}>{act.busy ? 'Reading…' : 'Read values and draft'}</button>}
                <button className={`btn min-h-12 px-5 ${on ? '' : 'btn-pen'}`} disabled={act.busy || !!importProgress || !text.trim()} onClick={() => read(true)}>Write the explanation by hand</button>
                {editing && <button className="btn btn-plain min-h-12" disabled={act.busy || !!importProgress} onClick={() => { if (draft) keepUnsent(staffKey('correction', draft.reportId), null); act.clear(); setEditing(false); }}>Back to the draft</button>}
              </div>
            </div>
            {!editing && <section>
              <h2 className="mt-0 mb-2 text-lg">Use a sample report</h2>
              <div className="grid gap-2">{SAMPLE_REPORTS.map((s) => <button key={s.id} className="btn justify-start text-left" disabled={!!importProgress || act.busy} onClick={() => { setText(s.text); setKind(s.kind); setImportStatus(''); setImportWarnings([]); }}>{s.label}</button>)}</div>
            </section>}
          </div>
        </>
      )}

      {draft && !editing && (
        <>
          <p className="mt-0 max-w-[80ch]">The draft says only whether each value is inside the range printed on this report. It does not say what that means for the patient. That part is for the doctor to add.</p>
          {draft.warnings.map((w) => <div key={w} className="banner mb-2" data-tone="late"><Icon name="alert" /><div><p>{REPORT_WARNING[w]}</p></div></div>)}
          {draft.values.length > 0 && <ValuesTable values={draft.values} />}
          {source && <details className="mt-3"><summary className="min-h-11 font-semibold text-pen">Show the report text</summary><pre className="sheet whitespace-pre-wrap break-words p-4">{source}</pre></details>}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button className="btn min-h-11" disabled={act.busy} onClick={edit}>Edit report text</button>
            {!discarding && <button className="btn min-h-11" disabled={act.busy} onClick={() => setDiscarding(true)}>Discard draft</button>}
          </div>
          {discarding && (
            <div role="group" aria-label="Discard draft" className="mt-3 rounded-lg bg-marigold-wash px-4 py-3 text-marigold-ink">
              <p className="mt-0">This deletes the report text, values and explanation. You cannot undo it.</p>
              <div className="flex flex-wrap gap-3">
                <button className="btn min-h-11" disabled={act.busy} onClick={discard}>Yes, discard it</button>
                <button className="btn min-h-11" disabled={act.busy} onClick={() => setDiscarding(false)}>Keep the draft</button>
              </div>
            </div>
          )}
          {act.error && role !== 'doctor' && <ErrorNote error={act.error} title="The draft was not changed" />}

          <h2 className="mt-7 mb-1 text-xl">What the patient will read and hear</h2>
          <p className="mt-0">{patient.name} reads the {LANG_EN[patient.language]} version. If you change one language, change the others too.</p>
          {explanation(patient.language)}
          <details className="mt-3" open={othersOpen} onToggle={(e) => setOthersOpen(e.currentTarget.open)}>
            <summary className="min-h-11 py-2 font-semibold text-pen">{others.map((l) => LANG_EN[l]).join(' and ')} versions</summary>
            <p className="mt-0">The patient sees these if they change the language. Check them too.</p>
            <div className="grid gap-4 lg:grid-cols-2">{others.map(explanation)}</div>
          </details>
          {role === 'doctor' ? (
            <>
              <label className="mt-4 block font-semibold">Your own note (optional, shown as written)<textarea className="field mt-1 font-normal" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <label className="mt-4 flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 flex-none accent-pen" checked={checked} onChange={(e) => setChecked(e.target.checked)} />I have checked the values and the words against the report.</label>
              {act.error && <ErrorNote error={act.error} title="This did not work" />}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button className="btn btn-done min-h-12 px-6 text-lg" disabled={!checked || act.busy || !ready} onClick={release}>Release to patient</button>
                <Link to={`/clinic/patients/${id}`} className="btn min-h-12">Leave as draft</Link>
                {!ready && <span>All three languages need words.</span>}
              </div>
            </>
          ) : <div className="banner mt-4"><div><p><strong>Only the doctor can release this.</strong> It is saved and waiting on the doctor’s list.</p></div></div>}
        </>
      )}
    </>
  );
}

function forgetDraft(reportId: string) {
  keepUnsent(staffKey('correction', reportId), null);
  keepUnsent(staffKey('words', reportId), null);
}
const missingWords = (words: Localized) => Object.values(words).some((text) => !text.trim());

function rangeText(v: ReportValue) {
  if (v.refLow === null && v.refHigh === null) return 'None printed';
  if (v.refLow === null) return `up to ${v.refHigh}`;
  if (v.refHigh === null) return `${v.refLow} or more`;
  return `${v.refLow} to ${v.refHigh}`;
}
const flagTone = (v: ReportValue) => v.flag === 'within' ? 'done' : v.flag === 'unknown' ? 'quiet' : 'late';
/** A phone gets one card for each value, so that "Compared" is never off the screen. */
function ValuesTable({ values }: { values: ReportValue[] }) {
  return (<>
    <ul aria-label="Values read from the report" className="mt-4 mb-0 grid list-none gap-3 p-0 md:hidden">
      {values.map((v) => (
        <li key={v.key + v.sourceQuote} className="sheet p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><strong>{v.name}</strong><span className="tag" data-tone={flagTone(v)}>{RANGE[v.flag]}</span></div>
          {v.confidence < 0.7 && <p className="m-0 text-sm font-semibold text-marigold-ink">Not sure. Please check.</p>}
          <p className="my-1 text-xl font-bold tabular-nums">{v.comparator ?? ''}{v.value} <span className="text-base font-normal">{v.unit ?? '(no unit)'}</span></p>
          <p className="m-0 text-sm">Printed range: {rangeText(v)}</p>
          <p className="mt-1 mb-0 text-sm text-soft break-words">Line in the report: {v.sourceQuote.replace(/\s+/g, ' ')}</p>
        </li>
      ))}
    </ul>
    <div className="sheet mt-4 hidden overflow-x-auto md:block" tabIndex={0} role="region" aria-label="Values read from the report">
      <table className="w-full min-w-[640px] border-collapse text-left">
        <thead><tr className="border-b-2 border-pen">{['Test', 'Result', 'Range printed on the report', 'Compared', 'Line in the report'].map((h) => <th key={h} scope="col" className="px-4 py-2">{h}</th>)}</tr></thead>
        <tbody>
          {values.map((v) => (
            <tr key={v.key + v.sourceQuote} className="border-b border-line align-top last:border-0">
              <th scope="row" className="px-4 py-3">{v.name}{v.confidence < 0.7 && <span className="block text-sm font-semibold text-marigold-ink">Not sure. Please check.</span>}</th>
              <td className="px-4 py-3 text-lg font-bold tabular-nums">{v.comparator ?? ''}{v.value} <span className="text-base font-normal">{v.unit ?? '(no unit)'}</span></td>
              <td className="px-4 py-3 tabular-nums">{rangeText(v)}</td>
              <td className="px-4 py-3"><span className="tag" data-tone={flagTone(v)}>{RANGE[v.flag]}</span></td>
              <td className="px-4 py-3 text-sm">{v.sourceQuote.replace(/\s+/g, ' ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </>);
}
