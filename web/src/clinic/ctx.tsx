import { createContext, useContext } from 'react';
import type { Me, StaffRole, WorklistItem } from '../../../shared/types.ts';
import type { ClinicApi } from '../lib/api.ts';
import type { DemoSession } from '../lib/session.ts';

export interface ClinicCtx {
  api: ClinicApi;
  me: Me;
  role: StaffRole;
  demo: DemoSession;
  /** Changes whenever the demo clock moves, so pages load again. */
  tick: number;
  refreshMe: () => Promise<void>;
  say: (message: string) => void;
  /** Notes that someone looked at this urgent message. It does not make them responsible. */
  openAlert: (messageId: string) => void;
  /** Pages that load the follow-ups hand them over, so the number on Notifications matches what is on the screen. */
  countWork: (items: WorklistItem[]) => void;
  /** Browsers of this clinic that can be rung. Null until it is known. */
  receivers: number | null;
  /** Asks again which urgent messages nobody has accepted. */
  reloadAlerts: () => Promise<void>;
}
const Ctx = createContext<ClinicCtx | null>(null);
export const ClinicProvider = Ctx.Provider;
export function useClinic(): ClinicCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useClinic needs ClinicProvider');
  return c;
}
