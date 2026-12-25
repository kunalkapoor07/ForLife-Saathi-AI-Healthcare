// Skeleton components for loading states

/** Skeleton loader for patient task view */
export function TaskSkeleton() {
  return (
    <div className="page-leaf animate-pulse" aria-busy="true" aria-label="Loading task">
      <div className="page-leaf-strip bg-gray-200 h-6 rounded"></div>
      <div className="px-4 pt-3 pb-5">
        <div className="h-8 bg-gray-200 rounded w-3/4 mb-4"></div>
        <div className="h-4 bg-gray-200 rounded w-full mb-2"></div>
        <div className="h-4 bg-gray-200 rounded w-2/3 mb-4"></div>
        <div className="h-12 bg-gray-200 rounded"></div>
      </div>
    </div>
  );
}

/** Skeleton loader for patient home */
export function PatientHomeSkeleton() {
  return (
    <div className="animate-pulse" aria-busy="true">
      <div className="h-6 bg-gray-200 rounded w-1/2 mb-4"></div>
      <div className="h-4 bg-gray-200 rounded w-3/4 mb-6"></div>
      <div className="h-32 bg-gray-200 rounded mb-4"></div>
      <div className="h-12 bg-gray-200 rounded mb-2"></div>
      <div className="h-12 bg-gray-200 rounded"></div>
    </div>
  );
}

/** Skeleton loader for clinic patient list */
export function PatientListSkeleton() {
  return (
    <div className="animate-pulse grid gap-3" aria-busy="true">
      {[1, 2, 3].map((i) => (
        <div key={i} className="sheet p-4">
          <div className="h-5 bg-gray-200 rounded w-1/3 mb-2"></div>
          <div className="h-4 bg-gray-200 rounded w-2/3 mb-2"></div>
          <div className="h-4 bg-gray-200 rounded w-1/4"></div>
        </div>
      ))}
    </div>
  );
}

/** Skeleton loader for clinic worklist */
export function WorklistSkeleton() {
  return (
    <div className="animate-pulse grid gap-3" aria-busy="true">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="sheet p-4 flex items-center gap-4">
          <div className="h-10 w-10 bg-gray-200 rounded-full"></div>
          <div className="flex-1">
            <div className="h-5 bg-gray-200 rounded w-1/2 mb-2"></div>
            <div className="h-4 bg-gray-200 rounded w-3/4"></div>
          </div>
        </div>
      ))}
    </div>
  );
}
