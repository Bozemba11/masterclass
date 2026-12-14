'use client';

import * as React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CalendarPlus, Loader2 } from 'lucide-react';
import {
  createTeachingSessionAction,
  type CreateSessionData,
} from '@/app/actions';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { createSessionSchema, type CreateSessionInput } from '@/lib/schemas';
import { cn } from '@/lib/utils';
import type {
  AdminArrangementOptionDTO,
  AdminStudentOptionDTO,
  AdminTeacherOptionDTO,
} from '@/types/admin-scheduling';

export interface CreateSessionDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly students: readonly AdminStudentOptionDTO[];
  readonly teachers: readonly AdminTeacherOptionDTO[];
  readonly arrangements: readonly AdminArrangementOptionDTO[];
  readonly defaultStartIso: string;
  readonly defaultEndIso: string;
  readonly onSessionCreated?: (created: CreateSessionData) => void;
}

const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;

function isoToEatDatetimeLocal(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const eatShifted = new Date(date.getTime() + EAT_OFFSET_MS);
  const yyyy = eatShifted.getUTCFullYear();
  const mm = String(eatShifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(eatShifted.getUTCDate()).padStart(2, '0');
  const hh = String(eatShifted.getUTCHours()).padStart(2, '0');
  const min = String(eatShifted.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function eatDatetimeLocalToIso(localValue: string): string {
  if (!localValue) return '';
  return `${localValue}:00+03:00`;
}

const VALID_FORM_FIELDS: ReadonlySet<keyof CreateSessionInput> = new Set([
  'studentId',
  'teacherId',
  'arrangementId',
  'scheduledStart',
  'scheduledEnd',
]);

const inputBaseClass =
  'mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 shadow-xs transition focus:outline-none focus:ring-2';

const inputNormalClass =
  'border-slate-300 focus:border-emerald-500 focus:ring-emerald-500/20';

const inputErrorClass =
  'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20';

export function CreateSessionDialog({
  open,
  onOpenChange,
  students,
  teachers,
  arrangements,
  defaultStartIso,
  defaultEndIso,
  onSessionCreated,
}: CreateSessionDialogProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    control,
    watch,
    setValue,
    setError,
    reset,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateSessionInput>({
    resolver: zodResolver(createSessionSchema),
    defaultValues: {
      studentId: '',
      teacherId: '',
      arrangementId: '',
      scheduledStart: defaultStartIso,
      scheduledEnd: defaultEndIso,
    },
  });

  const selectedStudentId = watch('studentId');
  const selectedArrangementId = watch('arrangementId');
  const selectedTeacherId = watch('teacherId');

  const filteredArrangements = useMemo(() => {
    if (!selectedStudentId) return [];
    return arrangements.filter((item) => item.studentId === selectedStudentId);
  }, [arrangements, selectedStudentId]);

  useEffect(() => {
    if (open) {
      setServerError(null);
    }
  }, [open]);

  // Keep arrangementId consistent when the selected student changes
  useEffect(() => {
    if (!selectedStudentId) {
      if (selectedArrangementId !== '') {
        setValue('arrangementId', '', { shouldValidate: false });
      }
      return;
    }

    const stillValid = filteredArrangements.some(
      (item) => item.id === selectedArrangementId,
    );
    if (!stillValid) {
      if (filteredArrangements.length === 1) {
        const onlyArrangement = filteredArrangements[0];
        setValue('arrangementId', onlyArrangement.id, { shouldValidate: true });
        if (!selectedTeacherId) {
          setValue('teacherId', onlyArrangement.defaultTeacherId, {
            shouldValidate: true,
          });
        }
      } else {
        setValue('arrangementId', '', { shouldValidate: false });
      }
    }
  }, [
    selectedStudentId,
    selectedArrangementId,
    selectedTeacherId,
    filteredArrangements,
    setValue,
  ]);

  const handleArrangementChange = (arrangementId: string) => {
    setValue('arrangementId', arrangementId, { shouldValidate: true });
    const match = filteredArrangements.find((item) => item.id === arrangementId);
    if (match && !selectedTeacherId) {
      setValue('teacherId', match.defaultTeacherId, { shouldValidate: true });
    }
  };

  const onSubmit = async (values: CreateSessionInput) => {
    setServerError(null);

    const formData = new FormData();
    formData.set('studentId', values.studentId);
    formData.set('teacherId', values.teacherId);
    formData.set('arrangementId', values.arrangementId);
    formData.set('scheduledStart', values.scheduledStart);
    formData.set('scheduledEnd', values.scheduledEnd);

    const result = await createTeachingSessionAction(formData);

    if (!result.success) {
      setServerError(result.error);
      if (result.fieldErrors) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          if (
            VALID_FORM_FIELDS.has(field as keyof CreateSessionInput) &&
            messages &&
            messages.length > 0
          ) {
            setError(field as keyof CreateSessionInput, {
              type: 'server',
              message: messages[0],
            });
          }
        }
      }
      return;
    }

    reset({
      studentId: '',
      teacherId: '',
      arrangementId: '',
      scheduledStart: defaultStartIso,
      scheduledEnd: defaultEndIso,
    });
    onOpenChange(false);
    onSessionCreated?.(result.data);
    router.refresh();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSubmitting) {
          onOpenChange(nextOpen);
        }
      }}
      title="Schedule New Teaching Session"
      description="Create an individual session in East Africa Time (EAT, UTC+3). Conflicts for both teacher and student are checked automatically."
      className="max-w-lg"
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {serverError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
              aria-hidden="true"
            />
            <p className="font-medium">{serverError}</p>
          </div>
        ) : null}

        {/* Student */}
        <div>
          <label
            htmlFor="schedule-student"
            className="block text-xs font-medium text-slate-700"
          >
            Student
          </label>
          <select
            id="schedule-student"
            {...register('studentId')}
            disabled={isSubmitting}
            className={cn(
              inputBaseClass,
              errors.studentId ? inputErrorClass : inputNormalClass,
            )}
          >
            <option value="">Select a student...</option>
            {students.map((student) => (
              <option key={student.id} value={student.id}>
                {student.fullName} ({student.studentNumber})
              </option>
            ))}
          </select>
          {errors.studentId?.message ? (
            <p className="mt-1 text-xs font-medium text-rose-600">
              {errors.studentId.message}
            </p>
          ) : null}
        </div>

        {/* Arrangement (client-side filtered by selected Student) */}
        <div>
          <label
            htmlFor="schedule-arrangement"
            className="block text-xs font-medium text-slate-700"
          >
            Tuition Arrangement
          </label>
          <select
            id="schedule-arrangement"
            {...register('arrangementId', {
              onChange: (event: React.ChangeEvent<HTMLSelectElement>) =>
                handleArrangementChange(event.target.value),
            })}
            disabled={
              isSubmitting || !selectedStudentId || filteredArrangements.length === 0
            }
            className={cn(
              inputBaseClass,
              'disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500',
              errors.arrangementId ? inputErrorClass : inputNormalClass,
            )}
          >
            {!selectedStudentId ? (
              <option value="">Select a student first...</option>
            ) : filteredArrangements.length === 0 ? (
              <option value="">No active arrangements for this student</option>
            ) : (
              <>
                <option value="">Select an active arrangement...</option>
                {filteredArrangements.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.subjectName} ({item.curriculumCode}) — {item.billingType}
                  </option>
                ))}
              </>
            )}
          </select>
          {errors.arrangementId?.message ? (
            <p className="mt-1 text-xs font-medium text-rose-600">
              {errors.arrangementId.message}
            </p>
          ) : null}
        </div>

        {/* Teacher */}
        <div>
          <label
            htmlFor="schedule-teacher"
            className="block text-xs font-medium text-slate-700"
          >
            Assigned Teacher
          </label>
          <select
            id="schedule-teacher"
            {...register('teacherId')}
            disabled={isSubmitting}
            className={cn(
              inputBaseClass,
              errors.teacherId ? inputErrorClass : inputNormalClass,
            )}
          >
            <option value="">Select a teacher...</option>
            {teachers.map((teacher) => (
              <option key={teacher.id} value={teacher.id}>
                {teacher.fullName} ({teacher.employeeCode})
              </option>
            ))}
          </select>
          {errors.teacherId?.message ? (
            <p className="mt-1 text-xs font-medium text-rose-600">
              {errors.teacherId.message}
            </p>
          ) : null}
        </div>

        {/* Start & End Pickers (EAT wall-clock mapped to +03:00 ISO strings) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="schedule-start"
              className="block text-xs font-medium text-slate-700"
            >
              Start Time (EAT)
            </label>
            <Controller
              control={control}
              name="scheduledStart"
              render={({ field }) => (
                <input
                  id="schedule-start"
                  type="datetime-local"
                  disabled={isSubmitting}
                  value={isoToEatDatetimeLocal(field.value)}
                  onChange={(event) =>
                    field.onChange(eatDatetimeLocalToIso(event.target.value))
                  }
                  onBlur={field.onBlur}
                  className={cn(
                    inputBaseClass,
                    errors.scheduledStart ? inputErrorClass : inputNormalClass,
                  )}
                />
              )}
            />
            {errors.scheduledStart?.message ? (
              <p className="mt-1 text-xs font-medium text-rose-600">
                {errors.scheduledStart.message}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="schedule-end"
              className="block text-xs font-medium text-slate-700"
            >
              End Time (EAT)
            </label>
            <Controller
              control={control}
              name="scheduledEnd"
              render={({ field }) => (
                <input
                  id="schedule-end"
                  type="datetime-local"
                  disabled={isSubmitting}
                  value={isoToEatDatetimeLocal(field.value)}
                  onChange={(event) =>
                    field.onChange(eatDatetimeLocalToIso(event.target.value))
                  }
                  onBlur={field.onBlur}
                  className={cn(
                    inputBaseClass,
                    errors.scheduledEnd ? inputErrorClass : inputNormalClass,
                  )}
                />
              )}
            />
            {errors.scheduledEnd?.message ? (
              <p className="mt-1 text-xs font-medium text-rose-600">
                {errors.scheduledEnd.message}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Scheduling...
              </>
            ) : (
              <>
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                Create Session
              </>
            )}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
