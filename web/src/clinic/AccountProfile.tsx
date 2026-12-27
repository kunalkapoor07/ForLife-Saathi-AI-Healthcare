import {useState} from 'react';
import {call} from '../lib/http.ts';
import {useAction,useLoad} from '../lib/useLoad.ts';
import {ErrorNote} from '../ui/common.tsx';
import type {Lang} from '../../../shared/types.ts';
import {AccountSecurity} from './AccountSecurity.tsx';
type Profile={name:string;email:string;username:string};
export function AccountProfile({token,lang,clinicToken}:{token:string;lang?:Lang;clinicToken?:string}){
 const load=useLoad(()=>call<Profile>('GET','/api/accounts/me',token),[token]),action=useAction();
 const [draft,setDraft]=useState<Profile|null>(null),[saved,setSaved]=useState(false);
 const p=draft??load.data;
 return <><details className="sheet my-4 p-4"><summary className="font-bold text-pen">Account details</summary>{load.error&&<ErrorNote error={load.error}/>}
 {p&&<form className="grid gap-3 mt-3" onSubmit={e=>{e.preventDefault();void action.run(async()=>{await call('PATCH','/api/accounts/me',token,{name:p.name,email:p.email});setDraft(null);setSaved(true);await load.reload();});}}><label>Username<input className="field" readOnly value={p.username}/></label><label>Display name<input className="field" required maxLength={120} value={p.name} onChange={e=>{setSaved(false);setDraft({...p,name:e.target.value});}}/></label><label>Email (optional)<input className="field" type="email" value={p.email} onChange={e=>{setSaved(false);setDraft({...p,email:e.target.value});}}/></label><button className="btn btn-pen" disabled={action.busy}>Save profile</button>{saved&&<p role="status">Profile saved.</p>}{action.error&&<ErrorNote error={action.error}/>}</form>}</details>{load.data&&<AccountSecurity token={token} username={load.data.username} lang={lang} clinicToken={clinicToken}/>}</>;
}
