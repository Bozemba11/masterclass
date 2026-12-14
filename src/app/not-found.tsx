import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
        404 — Not Found
      </p>
      <h1 className="mt-2 text-3xl font-bold text-slate-900">
        This page could not be found
      </h1>
      <p className="mt-3 text-sm text-slate-600">
        The route you requested does not exist in Masterclass Tanzania.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/"
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Back to Home
        </Link>
        <Link
          href="/admin/scheduling"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Admin Scheduling
        </Link>
        <Link
          href="/teacher/dashboard"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Teacher Dashboard
        </Link>
      </div>
    </main>
  );
}
