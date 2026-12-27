import { useState } from 'react';
import type { Lang } from '../../../shared/types.ts';
import { copyText } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { ACCOUNT_WORDS } from './accountWords.ts';

/** The one time a recovery code can be read, copied or printed. */
export function RecoveryCode({ lang, code, print = false }: { lang: Lang; code: string; print?: boolean }) {
  const w = ACCOUNT_WORDS[lang];
  const [status, setStatus] = useState('');
  return <>
    <label>{w.recoveryCode}<input readOnly className="field font-mono text-[0.85rem]" value={code} onFocus={e => e.target.select()} /></label>
    <div className="no-print mt-3 flex flex-wrap items-center gap-2">
      <button type="button" className="btn min-h-11" onClick={async () => setStatus(await copyText(code) ? w.copied : w.copyFailed)}><Icon name="copy" />{w.copy}</button>
      {print && <button type="button" className="btn min-h-11" onClick={() => window.print()}><Icon name="print" />{w.print}</button>}
      <span role="status">{status}</span>
    </div>
  </>;
}
