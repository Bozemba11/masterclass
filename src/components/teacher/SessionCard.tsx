'use client';

import * as React from 'react';
import { useActionState, useEffect, useOptimistic, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { SessionStatus } from '@prisma/client';
import {
  cancelSessionAction,
  completeSessionAction,
  type ActionResult,
  type SessionTransitionData,
} from '@/app/actions';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge, type BadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import {
  formatEatShortDate,
  formatEatTimeRange,
  getInitials,
} from '@/lib/eat-time';
import { cn } from '@/lib/utils';
import type { DashboardSessionDTO } from '@/types/teacher-dashboard';

export interface ToastPayload {
  readonly variant: 'success' | 'error';
  readonly title: string;
  readonly description?: string;
}

export interface SessionCardProps {
  readonly session: DashboardSessionDTO;
  readonly showDate?: boolean;
  readonly compact?: boolean;
  readonly onNotify?: (toast: ToastPayload) => void;
}

const cancelReasonFormSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Please enter at least 3 characters explaining why the session was cancelled.')
    .max(500, 'Cancellation reason cannot exceed 500 characters.'),
});
type CancelReasonFormValues = z.infer<typeof cancelReasonFormSchema>;

const STATUS_BADGE_META: Record<
  SessionStatus,
  { readonly label: string; readonly variant: BadgeVariant }
> = {
  SCHEDULED: { label: 'Scheduled', variant: 'info' },
  COMPLETED: { label: 'Completed', variant: 'success' },
  CANCELLED: { label: 'Cancelled', variant: 'destructive' },
  RESCHEDULED: { label: 'Rescheduled', variant: 'warning' },
};

const INITIAL_ACTION_STATE: ActionResult<SessionTransitionData> | null = null;

interface OptimisticSessionState {
  readonly status: SessionStatus;
  readonly version: number;
  readonly cancellationReason: string | null;
  readonly isOptimistic: boolean;
}

export function SessionCard({
  session,
  showDate = false,
  compact = false,
  onNotify,
}: SessionCardProps) {
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isTransitionPending, startTransition] = useTransition();

  const [completeState, completeFormAction, isCompleting] = useActionState(
    completeSessionAction,
    INITIAL_ACTION_STATE,
  );
  const [cancelState, cancelFormAction, isCancelling] = useActionState(
    cancelSessionAction,
    INITIAL_ACTION_STATE,
  );

  const confirmedState = React.useMemo<OptimisticSessionState>(() => {
    if (completeState?.success) {
      return {
        status: completeState.data.status,
        version: completeState.data.version,
        cancellationReason: completeState.data.cancellationReason,
        isOptimistic: false,
      };
    }
    if (cancelState?.success) {
      return {
        status: cancelState.data.status,
        version: cancelState.data.version,
        cancellationReason: cancelState.data.cancellationReason,
        isOptimistic: false,
      };
    }
    return {
      status: session.status,
      version: session.version,
      cancellationReason: session.cancellationReason,
      isOptimistic: false,
    };
  }, [completeState, cancelState, session.status, session.version, session.cancellationReason]);

  const [optimisticState, setOptimisticState] = useOptimistic(
    confirmedState,
    (
      prev: OptimisticSessionState,
      update: { status: SessionStatus; cancellationReason?: string | null },
    ): OptimisticSessionState => ({
      ...prev,
      status: update.status,
      cancellationReason:
        update.cancellationReason !== undefined
          ? update.cancellationReason
          : prev.cancellationReason,
      isOptimistic: true,
    }),
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors: formErrors },
  } = useForm<CancelReasonFormValues>({
    resolver: zodResolver(cancelReasonFormSchema),
    defaultValues: { reason: '' },
  });

  useEffect(() => {
    if (completeState === null) return;
    if (completeState.success) {
      onNotify?.({
        variant: 'success',
        title: 'Session marked completed',
        description: `${session.studentName} · ${session.subjectName}`,
      });
    } else {
      onNotify?.({
        variant: 'error',
        title: 'Could not complete session',
        description: completeState.error,
      });
    }
  }, [completeState, onNotify, session.studentName, session.subjectName]);

  useEffect(() => {
    if (cancelState === null) return;
    if (cancelState.success) {
      setIsCancelOpen(false);
      reset();
      onNotify?.({
        variant: 'success',
        title: 'Session cancelled',
        description: `${session.studentName} · ${session.subjectName}`,
      });
    } else {
      onNotify?.({
        variant: 'error',
        title: 'Could not cancel session',
        description: cancelState.error,
      });
    }
  }, [cancelState, onNotify, reset, session.studentName, session.subjectName]);

  const isScheduled = optimisticState.status === 'SCHEDULED';
  const isBusy = isCompleting || isCancelling || isTransitionPending;
  const badgeMeta = STATUS_BADGE_META[optimisticState.status];

  const timeRange = formatEatTimeRange(
    session.scheduledStartIso,
    session.scheduledEndIso,
  );
  const dateLabel = formatEatShortDate(session.scheduledStartIso);
  const initials = getInitials(session.studentName);

  const handleCompleteFormAction = (formData: FormData) => {
    setOptimisticState({ status: 'COMPLETED' });
    completeFormAction(formData);
  };

  const onCancelSubmit = handleSubmit((values) => {
    const formData = new FormData();
    formData.set('sessionId', session.id);
    formData.set('expectedVersion', String(confirmedState.version));
    formData.set('reason', values.reason);

    startTransition(() => {
      setOptimisticState({
        status: 'CANCELLED',
        cancellationReason: values.reason,
      });
      cancelFormAction(formData);
    });
  });

  const activeError =
    completeState !== null && !completeState.success
      ? completeState
      : cancelState !== null && !cancelState.success
        ? cancelState
        : null;

  return (
    <>
      <Card
        className={cn(
          'transition-all',
          optimisticState.isOptimistic && 'border-emerald-300 bg-emerald-50/30',
          compact && 'shadow-none',
        )}
      >
        <CardContent className={cn('p-4 sm:p-5', compact && 'p-3.5 sm:p-4')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <Avatar className={cn('h-10 w-10', compact && 'h-9 w-9')}>
                <AvatarFallback className="bg-slate-900 text-white">
                  {initials}
                </AvatarFallback>
              </Avatar>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-sm font-semibold text-slate-900 sm:text-base">
                    {session.studentName}
                  </h3>
                  <Badge variant="secondary" className="text-[11px] font-medium">
                    {session.curriculumCode}
                  </Badge>
                </div>

                <p className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                  <BookOpen className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  <span className="truncate">{session.subjectName}</span>
                </p>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 sm:text-sm">
                  {showDate ? (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {dateLabel}
                    </span>
                  ) : null}
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    {timeRange}
                  </span>
                </div>

                {optimisticState.status === 'CANCELLED' &&
                optimisticState.cancellationReason ? (
                  <p className="mt-1 rounded-md bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
                    <span className="font-medium">Reason:</span>{' '}
                    {optimisticState.cancellationReason}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-end">
              <Badge
                variant={badgeMeta.variant}
                aria-live="polite"
                className={cn(optimisticState.isOptimistic && 'animate-pulse')}
              >
                {badgeMeta.label}
                {optimisticState.isOptimistic ? ' · Saving…' : ''}
              </Badge>
            </div>
          </div>

          {activeError !== null && !isCancelOpen ? (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 sm:text-sm"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{activeError.error}</p>
                {activeError.code ? (
                  <p className="mt-0.5 text-xs text-rose-600">Code: {activeError.code}</p>
                ) : null}
              </div>
            </div>
          ) : null}

          {isScheduled ? (
            <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-3.5">
              <form action={handleCompleteFormAction} className="flex-1 sm:flex-none">
                <input type="hidden" name="sessionId" value={session.id} />
                <input
                  type="hidden"
                  name="expectedVersion"
                  value={confirmedState.version}
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={isBusy}
                  aria-label={`Mark ${session.studentName}'s ${session.subjectName} session as completed`}
                  className="w-full sm:w-auto"
                >
                  {isCompleting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      Completing…
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Complete
                    </>
                  )}
                </Button>
              </form>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => setIsCancelOpen(true)}
                aria-label={`Cancel ${session.studentName}'s ${session.subjectName} session`}
                className="flex-1 border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800 sm:flex-none">
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Dialog
        open={isCancelOpen}
        onOpenChange={(nextOpen) => {
          if (isCancelling) return;
          setIsCancelOpen(nextOpen);
          if (!nextOpen) reset();
        }}
        title="Cancel teaching session"
        description={`${session.studentName} · ${session.subjectName} (${dateLabel}, ${timeRange})`}
      >
        <form onSubmit={onCancelSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor={`cancel-reason-${session.id}`}
              className="block text-sm font-medium text-slate-700"
            >
              Cancellation reason <span className="text-rose-600">*</span>
            </label>
            <textarea
              id={`cancel-reason-${session.id}`}
              rows={3}
              autoFocus
              disabled={isCancelling}
              aria-required="true"
              aria-invalid={Boolean(formErrors.reason)}
              aria-describedby={
                formErrors.reason ? `cancel-reason-err-${session.id}` : undefined
              }
              placeholder="e.g. Student unwell, guardian requested cancellation"
              className={cn(
                'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20 disabled:bg-slate-50',
                formErrors.reason && 'border-rose-400',
              )}
              {...register('reason')}
            />
            {formErrors.reason ? (
              <p
                id={`cancel-reason-err-${session.id}`}
                role="alert"
                className="text-xs font-medium text-rose-600"
              >
                {formErrors.reason.message}
              </p>
            ) : null}
          </div>

          {cancelState !== null && !cancelState.success ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              <p className="font-medium">{cancelState.error}</p>
              {cancelState.fieldErrors?.reason?.map((msg) => (
                <p key={msg} className="mt-0.5 text-rose-700">
                  {msg}
                </p>
              ))}
            </div>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={isCancelling}
              onClick={() => {
                setIsCancelOpen(false);
                reset();
              }}
              aria-label="Keep session scheduled"
            >
              Keep session
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={isCancelling}
              aria-label={`Confirm cancellation for ${session.studentName}'s ${session.subjectName} session`}
            >
              {isCancelling ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Cancelling…
                </>
              ) : (
                'Confirm cancellation'
              )}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
