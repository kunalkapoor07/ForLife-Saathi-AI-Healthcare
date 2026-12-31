/** Grey lines in the shape of what is coming. Screen readers hear `label` once and nothing of the lines. */
export function Loading({ label, rows = 3, shape = 'rows' }: { label: string; rows?: number; shape?: 'rows' | 'task' }) {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">{label}</p>
      <div aria-hidden="true" className="grid gap-3">
        {shape === 'task' ? (
          <div className="rounded-3xl border-2 border-line bg-white p-5">
            <span className="bone h-4 w-20" />
            <span className="bone mt-3 h-8 w-4/5" />
            <span className="bone mt-3 h-5 w-1/2" />
            <span className="bone mt-6 h-16 w-full" />
            <span className="bone mt-3 h-16 w-full" />
          </div>
        ) : Array.from({ length: rows }, (_, i) => (
          <div key={i} className="sheet flex items-center gap-4 p-4">
            <span className="bone h-14 w-14 flex-none" />
            <span className="min-w-0 flex-1"><span className="bone h-5 w-2/5" /><span className="bone mt-2 h-4 w-3/4" /></span>
          </div>
        ))}
      </div>
    </div>
  );
}
