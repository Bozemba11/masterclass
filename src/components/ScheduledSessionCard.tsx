'use client';

import { useActionState, useState } from 'react';
import type { SessionStatus } from '@prisma/client';
import {
  completeOrCancelSessionAction,
  type ActionResult,
  type SessionTransitionData,
} from '../app/actions';

export interface ScheduledSessionCardProps {
  readonly session: {
    readonly id: string;
    readonly version: number;
    readonly status: SessionStatus;
    readonly scheduledStartIso: string;
    readonly scheduledEndIso: string;
    readonly studentName: string;
    readonly subjectName: string;
    readonly curriculumCode?: string;
  };
}

const DAR_ES_SALAAM_TZ = 'Africa/Dar_es_Salaam';

const dateFormatter = new Intl.DateTimeFormat('en-TZ', {
  timeZone: DAR_ES_SALAAM_TZ,
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat('en-TZ', {
  timeZone: DAR_ES_SALAAM_TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatSessionWindowEat(startIso: string, endIso: string): {
  dateLabel: string;
  timeRangeLabel: string;
} {
  const start = new Date(startIso);
  const end = new Date(endIso);
  return {
    dateLabel: dateFormatter.format(start),
    timeRangeLabel: `${timeFormatter.format(start)} – ${timeFormatter.format(end)} EAT`,
  };
}

const STATUS_BADGE_CLASSES: Record<SessionStatus, string> = {
  SCHEDULED: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  COMPLETED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  CANCELLED: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  RESCHEDULED: 'bg-amber-50 text-amber-700 ring-amber-600/20',
};

const INITIAL_ACTION_STATE: ActionResult<SessionTransitionData> | null = null;

async function submitSessionAction(
  _prevState: ActionResult<SessionTransitionData> | null,
  formData: FormData,
): Promise<ActionResult<SessionTransitionData>> {
  return completeOrCancelSessionAction(formData);
}

export function ScheduledSessionCard({ session }: ScheduledSessionCardProps) {
  const [state, formAction, isPending] = useActionState(
    submitSessionAction,
    INITIAL_ACTION_STATE,
  );
  const [showCancelForm, setShowCancelForm] = useState(false);

  const currentStatus: SessionStatus = state?.success
    ? state.data.status
    : session.status;
  const currentVersion: number = state?.success
    ? state.data.version
    : session.version;
  const isTerminal = currentStatus !== 'SCHEDULED';

  const { dateLabel, timeRangeLabel } = formatSessionWindowEat(
    session.scheduledStartIso,
    session.scheduledEndIso,
  );

  const reasonErrors =
    state !== null && !state.success ? state.fieldErrors?.reason : undefined;

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              {session.studentName}
            </h3>
            {session.curriculumCode ? (
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                {session.curriculumCode}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm font-medium text-slate-700">
            {session.subjectName}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {dateLabel} &middot; {timeRangeLabel}
          </p>
        </div>

        <span
          className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${STATUS_BADGE_CLASSES[currentStatus]}`}
        >
          {currentStatus}
        </span>
      </div>

      {/* Explicit error display (domain/state machine or validation errors) */}
      {state !== null && !state.success ? (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
        >
          <p className="font-medium">{state.error}</p>
          {state.fieldErrors ? (
            <ul className="mt-1 list-inside list-disc text-xs text-rose-700">
              {Object.entries(state.fieldErrors).flatMap(([field, messages]) =>
                (messages ?? []).map((msg) => (
                  <li key={`${field}-${msg}`}>
                    <span className="font-medium">{field}:</span> {msg}
                  </li>
                )),
              )}
            </ul>
          ) : null}
          {state.code ? (
            <p className="mt-0.5 text-xs text-rose-600">Code: {state.code}</p>
          ) : null}
        </div>
      ) : null}

      {/* Explicit success confirmation */}
      {state !== null && state.success ? (
        <div
          role="status"
          className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
        >
          Session updated to <span className="font-semibold">{state.data.status}</span>{' '}
          (v{state.data.version}).
        </div>
      ) : null}

      {!isTerminal ? (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* Complete Session Form */}
            <form action={formAction}>
              <input type="hidden" name="action" value="COMPLETE" />
              <input type="hidden" name="sessionId" value={session.id} />
              <input type="hidden" name="expectedVersion" value={currentVersion} />
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isPending ? 'Updating...' : 'Complete'}
              </button>
            </form>

            {/* Toggle Cancel Reason Drawer */}
            <button
              type="button"
              disabled={isPending}
              onClick={() => setShowCancelForm((prev) => !prev)}
              className="inline-flex items-center justify-center rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {showCancelForm ? 'Hide Cancel' : 'Cancel'}
            </button>
          </div>

          {/* Cancel Session Form (collects required reason for CancelSessionSchema) */}
          {showCancelForm ? (
            <form
              action={formAction}
              noValidate
              className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5"
            >
              <input type="hidden" name="action" value="CANCEL" />
              <input type="hidden" name="sessionId" value={session.id} />
              <input type="hidden" name="expectedVersion" value={currentVersion} />

              <div>
                <label
                  htmlFor={`cancel-reason-${session.id}`}
                  className="block text-xs font-medium text-slate-700"
                >
                  Cancellation Reason
                </label>
                <input
                  id={`cancel-reason-${session.id}`}
                  name="reason"
                  type="text"
                  aria-required="true"
                  placeholder="e.g. Student sick / guardian requested cancellation"
                  className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-rose-500 focus:outline-none focus:ring-1 focus:ring-rose-500"
                />
                {reasonErrors?.map((msg) => (
                  <p key={msg} className="mt-1 text-xs font-medium text-rose-600">
                    {msg}
                  </p>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center justify-center rounded-lg bg-rose-600 px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isPending ? 'Cancelling...' : 'Confirm Cancellation'}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
