import { useState } from 'react';
import type { Lang } from '../../../shared/types.ts';
import { loginsHere } from '../lib/account.ts';
import { call, type ApiFailure } from '../lib/http.ts';
import { useAction } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { ACCOUNT_WORDS } from './accountWords.ts';
import { PasswordField, passwordMeetsRules } from './PasswordField.tsx';
import { RecoveryCode } from './RecoveryCode.tsx';

/** Settings: change the password, or replace a lost recovery code. Both ask for the current password. */
export function AccountSecurity({ token, username, lang = 'en', clinicToken }: {
  token: string; username: string; lang?: Lang;
  /** The patient's open clinic, which this page holds only in memory. */
  clinicToken?: string;
}) {
  const w = ACCOUNT_WORDS[lang];
  const change = useAction(), replace = useAction();
  const [current, setCurrent] = useState(''), [password, setPassword] = useState(''), [show, setShow] = useState(false);
  const [submitted, setSubmitted] = useState(false), [changed, setChanged] = useState(false);
  const [confirm, setConfirm] = useState(''), [showConfirm, setShowConfirm] = useState(false), [code, setCode] = useState('');
  return <details className="sheet my-4 p-4" lang={lang}><summary className="font-bold text-pen">{w.securityTitle}</summary>
    <form className="mt-3 grid gap-3" onSubmit={e => {
      e.preventDefault();
      setChanged(false); setSubmitted(true);
      if (!passwordMeetsRules(password)) return;
      void change.run(async () => {
        await call('POST', '/api/accounts/password', token, { currentPassword: current, password, keep: [...new Set([...loginsHere(), ...(clinicToken ? [clinicToken] : [])])].filter(t => t !== token) });
        setCurrent(''); setPassword(''); setSubmitted(false); setShow(false); setChanged(true);
      });
    }}>
      {/* Lets a password manager update the right entry. */}
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      <PasswordField lang={lang} label={w.currentPassword} value={current} onChange={setCurrent} show={show} onShow={setShow} autoComplete="current-password" />
      <PasswordField lang={lang} label={w.newPassword} value={password} onChange={v => { setPassword(v); setChanged(false); }} show={show} rules autoComplete="new-password"
        error={submitted && !passwordMeetsRules(password) ? w.rulesError : undefined} />
      {change.error && <Failure lang={lang} error={change.error} />}
      <button className="btn btn-pen min-h-12" disabled={change.busy}>{change.busy ? w.wait : w.change}</button>
      {changed && <p role="status" className="m-0 font-semibold">{w.changed}</p>}
    </form>
    <form className="mt-5 grid gap-3 border-t border-line pt-4" onSubmit={e => {
      e.preventDefault();
      setCode('');
      void replace.run(async () => {
        const r = await call<{ recoveryCode: string }>('POST', '/api/accounts/recovery-code', token, { currentPassword: confirm });
        setConfirm(''); setShowConfirm(false); setCode(r.recoveryCode);
      });
    }}>
      <h2 className="m-0 text-lg">{w.newCodeTitle}</h2>
      {code ? <div><p className="mt-0">{w.saveIntro}</p><RecoveryCode lang={lang} code={code} /></div> : <>
        <p className="m-0">{w.newCodeHelp}</p>
        <PasswordField lang={lang} label={w.currentPassword} value={confirm} onChange={setConfirm} show={showConfirm} onShow={setShowConfirm} autoComplete="current-password" />
        {replace.error && <Failure lang={lang} error={replace.error} />}
        <button className="btn min-h-12" disabled={replace.busy}>{replace.busy ? w.wait : w.newCode}</button>
      </>}
    </form>
  </details>;
}

/** The server answers in English. The new password was checked here, so a 400 is about the current one. */
function Failure({ lang, error }: { lang: Lang; error: ApiFailure }) {
  const w = ACCOUNT_WORDS[lang];
  if (lang === 'en') return <ErrorNote error={error} />;
  return <p role="alert" className="m-0 font-semibold">{error.offline ? w.offline : error.status === 400 ? w.wrongPassword : w.errors[error.status] ?? w.errorTitle}</p>;
}
