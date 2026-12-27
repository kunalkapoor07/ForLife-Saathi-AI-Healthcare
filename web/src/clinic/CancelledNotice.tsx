import type { CancelledTask } from '../../../shared/types.ts';
import { stamp } from '../lib/dates.ts';
import { Link } from '../lib/router.tsx';
import { useAction } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';

/** Tells the doctor that a task they approved was cancelled by a coordinator. */
export function CancelledNotice({ tasks, onSeen }: { tasks: CancelledTask[]; onSeen: (message: string) => void }) {
  const { api } = useClinic();
  const act = useAction();
  if (!tasks.length) return null;
  return (
    <section className="sheet clinic-cancelled" aria-labelledby="cancelled-tasks">
      <h2 id="cancelled-tasks"><Icon name="alert" size={20} />Cancelled by a coordinator ({tasks.length})</h2>
      <p className="m-0 text-soft">You approved {tasks.length === 1 ? 'this task' : 'these tasks'}. If one is still needed, add it to a new plan.</p>
      <ul>
        {tasks.map((task) => (
          <li key={task.id}>
            <div>
              <p className="m-0"><Link to={`/clinic/patients/${task.patientId}`} className="font-bold">{task.patientName}</Link>: {task.title}</p>
              <p className="m-0 text-[0.95rem]">{task.note ? `“${task.note}”` : 'No reason was written.'} <span className="text-soft">{task.by}, {stamp(task.at)}</span></p>
            </div>
            <button className="btn min-h-11" disabled={act.busy} aria-label={`I have seen this: ${task.patientName}, ${task.title}`} onClick={() => void act.run(async () => { await api.cancellationSeen(task.id); onSeen('Marked as seen.'); })}>I have seen this</button>
          </li>
        ))}
      </ul>
      {act.error && <ErrorNote error={act.error} />}
    </section>
  );
}
