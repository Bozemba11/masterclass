export default function TeacherDashboardLoading() {
  return (
    <div
      className="min-h-screen bg-slate-50"
      aria-busy="true"
      aria-label="Loading teacher dashboard"
    >
      <div className="mx-auto max-w-7xl animate-pulse px-4 py-6 sm:px-6 lg:px-8">
        {/* Header skeleton */}
        <div className="flex items-center gap-3.5 border-b border-slate-200 pb-6">
          <div className="h-12 w-12 rounded-full bg-slate-200" />
          <div className="space-y-2">
            <div className="h-3 w-28 rounded bg-slate-200" />
            <div className="h-6 w-56 rounded bg-slate-200" />
            <div className="h-3.5 w-40 rounded bg-slate-200" />
          </div>
        </div>

        {/* Quick stats skeleton */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-28 rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="h-3.5 w-24 rounded bg-slate-200" />
              <div className="mt-4 h-7 w-12 rounded bg-slate-200" />
              <div className="mt-2 h-3 w-28 rounded bg-slate-100" />
            </div>
          ))}
        </div>

        {/* Main 2-column skeleton */}
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="h-5 w-36 rounded bg-slate-200" />
            {Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="h-32 rounded-xl border border-slate-200 bg-white p-5"
              />
            ))}
          </div>
          <div className="space-y-3 lg:col-span-5">
            <div className="h-5 w-44 rounded bg-slate-200" />
            {Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="h-28 rounded-xl border border-slate-200 bg-white p-5"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
