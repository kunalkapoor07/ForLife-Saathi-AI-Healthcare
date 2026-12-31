import { useEffect, useRef, useState } from 'react';
import type { PatientSummary } from '../../../shared/types.ts';
import { call, type ApiFailure } from '../lib/http.ts';
import { exampleList, readPatientList } from '../lib/patientList.ts';
import { toFailure } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { LANG_EN, LIVES } from './words.ts';

/** The server takes 60 changes a minute from one person. After that the list waits and goes on by itself. */
const WAIT_MS = 15_000;
const MAX_BYTES = 200_000;

/** Adds many patients from a spreadsheet saved as CSV. The file is read in the browser, and nothing is saved before staff have seen every row. */
export function PatientImport({ known, onClose, onSaved }: { known: PatientSummary[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const { demo, role, say } = useClinic();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [unreadable, setUnreadable] = useState('');
  const [permission, setPermission] = useState(false);
  const [progress, setProgress] = useState<{ saved: number; of: number; waiting: boolean } | null>(null);
  const [stopped, setStopped] = useState<{ error: ApiFailure; saved: number } | null>(null);
  // Leaving the page stops after the patient that is being saved.
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const list = file ? readPatientList(file.text, known, !!demo.persistent) : null;
  const ready = list?.rows.filter((row) => !row.problem && !row.already) ?? [];
  const skipped = (list?.rows.length ?? 0) - ready.length;

  const choose = async (picked: File | undefined) => {
    setStopped(null); setUnreadable(''); setFile(null); setPermission(false);
    if (!picked) return;
    if (/\.(xlsx?|ods|numbers)$/i.test(picked.name)) return setUnreadable('This is a spreadsheet file. In Excel or Google Sheets, save it as CSV first, then choose that file.');
    if (picked.size > MAX_BYTES) return setUnreadable('This file is too large for a list of 100 patients.');
    try { setFile({ name: picked.name, text: new TextDecoder('utf-8', { fatal: true }).decode(await picked.arrayBuffer()) }); } catch { setUnreadable('The letters in this file cannot be read. Save it as “CSV UTF-8” and choose it again.'); }
  };

  const save = async () => {
    setStopped(null);
    let saved = 0;
    try {
      for (const row of ready) {
        setProgress({ saved, of: ready.length, waiting: false });
        for (;;) {
          if (!here.current) return;
          try {
            await call('POST', '/api/clinic/operations/patients', demo.sessions[role], {
              name: row.name, age: row.age, language: row.language, livesWith: row.livesWith, textSize: 'large', about: row.about,
              ...(demo.persistent ? { phone: row.phone, contactPermission: permission } : {}),
            });
            break;
          } catch (error) {
            const failure = toFailure(error);
            if (failure.code !== 'rate_limited' || failure.message.startsWith('Maximum')) throw failure;
            setProgress({ saved, of: ready.length, waiting: true });
            await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
          }
        }
        saved++;
      }
      await onSaved();
      say(`${saved} ${saved === 1 ? 'patient' : 'patients'} added.`);
      onClose();
    } catch (error) {
      setStopped({ error: toFailure(error), saved });
      // The saved ones are now "already here", so trying again never adds them twice.
      await onSaved();
    } finally {
      setProgress(null);
    }
  };

  return (
    <section aria-labelledby="import-title" className="my-4 rounded-xl border border-line bg-white p-4">
      <h2 id="import-title" className="mt-0">Import a list of patients</h2>
      <p>{demo.persistent ? 'Use fictional care records.' : 'Use made-up people only. Phone numbers are not stored in the demo.'} Save the spreadsheet as CSV. The first row names the columns: name and age{demo.persistent ? ' and phone' : ''} are needed; language, lives with and notes are optional.</p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="btn btn-pen min-h-11 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-pen"><Icon name="file" size={18} />{file ? 'Choose another file' : 'Choose a CSV file'}<input type="file" className="sr-only" accept=".csv,text/csv" disabled={!!progress} onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = ''; }} /></label>
        <a className="btn btn-plain min-h-11" download="saathi-patients-example.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(exampleList(!!demo.persistent))}`}>Download an example</a>
        <button className="btn min-h-11" disabled={!!progress} onClick={onClose}>Close</button>
      </div>
      {(unreadable || list?.error) && <p role="alert" className="mt-3 mb-0 flex items-start gap-2 font-semibold text-rust"><Icon name="alert" />{unreadable || list?.error}</p>}
      {stopped && <ErrorNote error={stopped.error} title={`Stopped after ${stopped.saved} ${stopped.saved === 1 ? 'patient' : 'patients'}`} />}

      {list && !list.error && <>
        <p role="status" className="mt-4 mb-2"><strong>{file?.name}</strong>: {ready.length} ready to add{skipped > 0 ? `, ${skipped} left out` : ''}.{list.ignored.length > 0 && ` Columns not used: ${list.ignored.join(', ')}.`}</p>
        <ul className="clinic-import" tabIndex={0} aria-label="Patients in the file">
          {list.rows.map((row) => (
            <li key={row.line} data-testid="import-row">
              <span className="min-w-0 flex-1"><strong>{row.name || `Row ${row.line}`}</strong> <span className="text-soft">{row.problem ? `row ${row.line}` : `${row.age} years, ${LANG_EN[row.language]}, ${LIVES[row.livesWith].toLowerCase()}${row.phone ? `, ${row.phone}` : ''}`}</span></span>
              {row.problem ? <span className="tag" data-tone="late">{row.problem}</span> : row.already ? <span className="tag">Already here</span> : <span className="tag" data-tone="done">Ready</span>}
            </li>
          ))}
        </ul>
        {demo.persistent && ready.length > 0 && <label className="mt-3 flex gap-2"><input type="checkbox" checked={permission} onChange={(event) => setPermission(event.target.checked)} /> Every patient on this list has authorized storage of these contact details.</label>}
        {ready.length > 0 && <button className="btn btn-pen mt-3 min-h-11" disabled={!!progress || (demo.persistent && !permission)} onClick={() => void save()}>
          {progress ? `Adding ${progress.saved + 1} of ${progress.of}…` : `Add ${ready.length} ${ready.length === 1 ? 'patient' : 'patients'}`}
        </button>}
        {progress?.waiting && <p role="status" className="mt-2 mb-0">Many patients at once: waiting a few seconds, then it goes on. Keep this page open.</p>}
      </>}
    </section>
  );
}
