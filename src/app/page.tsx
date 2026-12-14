import Link from 'next/link';
import { CalendarDays, GraduationCap, ArrowRight } from 'lucide-react';

export default function HomePage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <div className="border-b border-slate-200 pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
          Walking Skeleton
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Masterclass Tanzania Management System
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Internal ERP &amp; Education Management System — select an operational view below.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link
          href="/admin/scheduling"
          className="group rounded-xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-emerald-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
            </span>
            <ArrowRight
              className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-600"
              aria-hidden="true"
            />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            Admin Scheduling View
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Schedule teaching sessions for the next 14 days with teacher and student overlap conflict detection.
          </p>
        </Link>

        <Link
          href="/teacher/dashboard"
          className="group rounded-xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-sky-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </span>
            <ArrowRight
              className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-sky-600"
              aria-hidden="true"
            />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            Teacher Dashboard
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            View today&apos;s EAT schedule, complete lessons, and manage upcoming sessions.
          </p>
        </Link>
      </div>
    </main>
  );
}
