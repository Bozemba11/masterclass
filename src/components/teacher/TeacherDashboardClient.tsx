'use client';

import * as React from 'react';
import { useCallback, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  History,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SessionCard, type ToastPayload } from '@/components/teacher/SessionCard';
import { getInitials } from '@/lib/eat-time';
import { cn } from '@/lib/utils';
import type { TeacherDashboardData } from '@/types/teacher-dashboard';

interface ToastItem extends ToastPayload {
  readonly id: string;
}

export interface TeacherDashboardClientProps {
  readonly data: TeacherDashboardData;
}

export function TeacherDashboardClient({ data }: TeacherDashboardClientProps) {
  const [toasts, setToasts] = useState<readonly ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (payload: ToastPayload) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { ...payload, id }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
    },
    [],
  );

  const teacherInitials = getInitials(data.teacher.fullName);
  const quickStats = [
    {
      id: 'week-total',
      label: 'Sessions This Week',
      value: data.stats.totalSessionsThisWeek,
      sublabel: 'Mon - Sun (EAT)',
      icon: CalendarCheck2,
      accentClass: 'bg-sky-50 text-sky-700',
    },
    {
      id: 'today-remaining',
      label: 'Remaining Today',
      value: data.stats.scheduledToday,
      sublabel: `${data.stats.completedToday} completed today`,
      icon: CalendarClock,
      accentClass: 'bg-emerald-50 text-emerald-700',
    },
    {
      id: 'pending-reports',
      label: 'Pending Reports',
      value: data.stats.pendingReports,
      sublabel: 'Ended sessions awaiting status',
      icon: ClipboardList,
      accentClass:
        data.stats.pendingReports > 0
          ? 'bg-amber-50 text-amber-700'
          : 'bg-slate-100 text-slate-600',
    },
    {
      id: 'upcoming-7-days',
      label: 'Upcoming (7 Days)',
      value: data.stats.upcomingNext7Days,
      sublabel: 'Scheduled after today',
      icon: Sparkles,
      accentClass: 'bg-violet-50 text-violet-700',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <Avatar className="h-12 w-12 ring-2 ring-white shadow-sm">
              <AvatarFallback className="bg-emerald-700 text-sm font-semibold text-white">
                {teacherInitials}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-emerald-700">
                Teacher Dashboard
              </p>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                Welcome back, {data.teacher.fullName}
              </h1>
              <p className="text-sm text-slate-500">
                {data.todayHeaderLabel} - Code {data.teacher.employeeCode}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="px-3 py-1 text-xs">
              East Africa Time (EAT)
            </Badge>
            <Badge variant="secondary" className="px-3 py-1 text-xs">
              {data.teacher.role}
            </Badge>
          </div>
        </header>

        {data.dataNotice ? (
          <div
            role="status"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <p>{data.dataNotice}</p>
          </div>
        ) : null}

    <section aria-label="Quick statistics" className="mt-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {quickStats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.id}>
              <CardContent className="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 sm:text-sm">
                    {stat.label}
                  </span>
                  <span
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                      stat.accentClass,
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  {stat.value}
                </p>
                <p className="mt-1 text-xs text-slate-500">{stat.sublabel}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>

    <main className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
      <section
        aria-labelledby="today-sessions-heading"
        className="space-y-4 lg:col-span-7"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2
              id="today-sessions-heading"
              className="text-lg font-semibold text-slate-900"
            >
              Today's Sessions
            </h2>
            <p className="text-xs text-slate-500 sm:text-sm">
              Mark completed lessons as soon as they finish.
            </p>
          </div>
          <Badge variant="info">{data.todaySessions.length} today</Badge>
        </div>

        {data.todaySessions.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <CalendarCheck2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                No sessions scheduled for today
              </h3>
              <p className="mt-1 max-w-sm text-sm text-slate-500">
                You have a clear schedule today. Check your upcoming lessons on the
                right to prepare for the rest of the week.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {data.todaySessions.map((session) => (
              <SessionCard
                key={session.id}
                session={session}
                onNotify={pushToast}
              />
            ))}
          </div>
        )}
      </section>

      <section
        aria-labelledby="upcoming-sessions-heading"
        className="space-y-4 lg:col-span-5"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2
              id="upcoming-sessions-heading"
              className="text-lg font-semibold text-slate-900"
            >
              Upcoming (Next 7 Days)
            </h2>
            <p className="text-xs text-slate-500 sm:text-sm">
              Your confirmed schedule for the week ahead.
            </p>
          </div>
          <Badge variant="secondary">{data.upcomingSessions.length} scheduled</Badge>
        </div>

        {data.upcomingSessions.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center px-6 py-10 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <CalendarClock className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-slate-900">
                No upcoming sessions in the next 7 days
              </h3>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                New lessons assigned to you will appear here automatically.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {data.upcomingSessions.map((session) => (
              <SessionCard
                key={session.id}
                session={session}
                showDate
                onNotify={pushToast}
              />
            ))}
          </div>
        )}
      </section>
    </main>

    <section
      aria-labelledby="recent-history-heading"
      className="mt-8"
    >
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <CardTitle id="recent-history-heading">Recent History</CardTitle>
          </div>
          <span className="text-xs text-slate-500">
            Last {data.recentHistory.length} completed or cancelled
          </span>
        </CardHeader>
        <CardContent>
          {data.recentHistory.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
              No completed or cancelled sessions recorded yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {data.recentHistory.map((session) => (
                <SessionCard
                  key={session.id}
                  session={session}
                  showDate
                  compact
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  </div>

  <div
    aria-live="polite"
    aria-atomic="false"
    className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
  >
    {toasts.map((toast) => (
      <div
        key={toast.id}
        role={toast.variant === 'error' ? 'alert' : 'status'}
        className={cn(
          'pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-3.5 shadow-lg',
          toast.variant === 'success'
            ? 'border-emerald-200 text-emerald-950'
            : 'border-rose-200 text-rose-950',
        )}
      >
        {toast.variant === 'success' ? (
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
        ) : (
          <XCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-rose-600"
            aria-hidden="true"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{toast.title}</p>
          {toast.description ? (
            <p className="mt-0.5 text-xs text-slate-600">{toast.description}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => dismissToast(toast.id)}
          aria-label="Dismiss notification"
          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    ))}
      </div>
    </div>
  );
}

