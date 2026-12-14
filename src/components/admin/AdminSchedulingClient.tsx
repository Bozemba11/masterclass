'use client';

import * as React from 'react';
import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import type { SessionStatus } from '@prisma/client';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Search,
  X,
} from 'lucide-react';
import type { CreateSessionData } from '@/app/actions';
import { CreateSessionDialog } from '@/components/admin/CreateSessionDialog';
import { Badge, type BadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatEatShortDate, formatEatTimeRange } from '@/lib/eat-time';
import { cn } from '@/lib/utils';
import type { AdminSchedulingPageData } from '@/types/admin-scheduling';

export interface AdminSchedulingClientProps {
  readonly data: AdminSchedulingPageData;
}

const STATUS_BADGE_MAP: Record<
  SessionStatus,
  { readonly label: string; readonly variant: BadgeVariant }
> = {
  SCHEDULED: { label: 'Scheduled', variant: 'info' },
  COMPLETED: { label: 'Completed', variant: 'success' },
  CANCELLED: { label: 'Cancelled', variant: 'destructive' },
  RESCHEDULED: { label: 'Rescheduled', variant: 'warning' },
};

type StatusFilter = 'ALL' | SessionStatus;

const STATUS_FILTERS: readonly { readonly value: StatusFilter; readonly label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'RESCHEDULED', label: 'Rescheduled' },
];

export function AdminSchedulingClient({ data }: AdminSchedulingClientProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const handleSessionCreated = useCallback((created: CreateSessionData) => {
    const label = `${formatEatShortDate(created.scheduledStart)} · ${formatEatTimeRange(created.scheduledStart, created.scheduledEnd)}`;
    setSuccessNotice(`Scheduled new teaching session for ${label}.`);
  }, []);

  const filteredSessions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return data.sessions.filter((session) => {
      if (statusFilter !== 'ALL' && session.status !== statusFilter) {
        return false;
      }
      if (!query) return true;
      return (
        session.studentName.toLowerCase().includes(query) ||
        session.studentNumber.toLowerCase().includes(query) ||
        session.teacherName.toLowerCase().includes(query) ||
        session.subjectName.toLowerCase().includes(query) ||
        session.curriculumCode.toLowerCase().includes(query)
      );
    });
  }, [data.sessions, statusFilter, searchQuery]);

  const counts = useMemo(() => {
    let scheduled = 0;
    let completed = 0;
    let cancelledOrRescheduled = 0;
    for (const s of data.sessions) {
      if (s.status === 'SCHEDULED') scheduled += 1;
      else if (s.status === 'COMPLETED') completed += 1;
      else cancelledOrRescheduled += 1;
    }
    return {
      total: data.sessions.length,
      scheduled,
      completed,
      cancelledOrRescheduled,
    };
  }, [data.sessions]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-emerald-700">
              Admin Operations
            </p>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Master Schedule (Next 14 Days)
            </h1>
            <p className="mt-1 text-sm text-slate-500">{data.windowLabel}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/teacher/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Teacher Dashboard
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Button type="button" onClick={() => setIsDialogOpen(true)}>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              Schedule New Session
            </Button>
          </div>
        </header>

        {/* DB/Environment Notice */}
        {data.dataNotice ? (
          <div
            role="status"
            className="mt-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <p>{data.dataNotice}</p>
          </div>
        ) : null}

        {/* Success Toast Banner */}
        {successNotice ? (
          <div
            role="status"
            className="mt-6 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <p className="font-medium">{successNotice}</p>
            </div>
            <button
              type="button"
              onClick={() => setSuccessNotice(null)}
              aria-label="Dismiss notification"
              className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {/* KPI Summary */}
        <section
          aria-label="14-day schedule summary"
          className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4"
        >
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-slate-500">Total (14 Days)</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{counts.total}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-slate-500">Scheduled</p>
              <p className="mt-1 text-2xl font-bold text-sky-700">{counts.scheduled}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-slate-500">Completed</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {counts.completed}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-slate-500">
                Cancelled / Rescheduled
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-700">
                {counts.cancelledOrRescheduled}
              </p>
            </CardContent>
          </Card>
        </section>

        {/* Sessions Table */}
        <Card className="mt-6">
          <CardHeader className="border-b border-slate-100">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarDays className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                Upcoming &amp; Recent Sessions
              </CardTitle>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Filter student, teacher, subject..."
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 sm:w-64"
                  />
                </div>

                <div className="flex flex-wrap gap-1">
                  {STATUS_FILTERS.map((filter) => (
                    <button
                      key={filter.value}
                      type="button"
                      onClick={() => setStatusFilter(filter.value)}
                      className={cn(
                        'rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                        statusFilter === filter.value
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                      )}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {filteredSessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <CalendarDays
                  className="h-10 w-10 text-slate-300"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-medium text-slate-700">
                  No teaching sessions match the current view
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Click &ldquo;Schedule New Session&rdquo; to assign a student and
                  teacher for an upcoming lesson.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th scope="col" className="px-5 py-3">
                        Date &amp; Time (EAT)
                      </th>
                      <th scope="col" className="px-5 py-3">
                        Student
                      </th>
                      <th scope="col" className="px-5 py-3">
                        Teacher
                      </th>
                      <th scope="col" className="px-5 py-3">
                        Subject
                      </th>
                      <th scope="col" className="px-5 py-3 text-right">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredSessions.map((session) => {
                      const statusMeta = STATUS_BADGE_MAP[session.status];
                      return (
                        <tr
                          key={session.id}
                          className="transition-colors hover:bg-slate-50/70"
                        >
                          <td className="whitespace-nowrap px-5 py-3.5">
                            <p className="font-medium text-slate-900">
                              {formatEatShortDate(session.scheduledStartIso)}
                            </p>
                            <p className="text-xs text-slate-500">
                              {formatEatTimeRange(
                                session.scheduledStartIso,
                                session.scheduledEndIso,
                              )}
                            </p>
                          </td>

                          <td className="px-5 py-3.5">
                            <p className="font-medium text-slate-900">
                              {session.studentName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {session.studentNumber}
                            </p>
                          </td>

                          <td className="px-5 py-3.5">
                            <p className="font-medium text-slate-900">
                              {session.teacherName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {session.teacherEmployeeCode}
                            </p>
                          </td>

                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-slate-900">
                                {session.subjectName}
                              </span>
                              <Badge variant="secondary">
                                {session.curriculumCode}
                              </Badge>
                            </div>
                            <p className="text-xs text-slate-500">
                              {session.subjectCode}
                            </p>
                          </td>

                          <td className="whitespace-nowrap px-5 py-3.5 text-right">
                            <Badge variant={statusMeta.variant}>
                              {statusMeta.label}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <CreateSessionDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        students={data.students}
        teachers={data.teachers}
        arrangements={data.arrangements}
        defaultStartIso={data.defaultStartIso}
        defaultEndIso={data.defaultEndIso}
        onSessionCreated={handleSessionCreated}
      />
    </div>
  );
}
