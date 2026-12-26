import { createContext, useContext } from 'react';
import type { Me, StaffRole } from '../../../shared/types.ts';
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
  /** Someone is looking at this urgent message, so the second person need not be called. */
  openAlert: (messageId: string) => void;
}
const Ctx = createContext<ClinicCtx | null>(null);
export const ClinicProvider = Ctx.Provider;
export function useClinic(): ClinicCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useClinic needs ClinicProvider');
  return c;
}
