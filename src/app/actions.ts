'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { Prisma, type SessionStatus, type UserRole } from '@prisma/client';
import { prisma } from '../lib/prisma';
import {
  CancelSessionSchema,
  CompleteOrCancelSessionSchema,
  CompleteSessionSchema,
  createSessionSchema,
  RecordPaymentSchema,
} from '../lib/schemas';
import {
  executeSessionTransition,
  SessionAction,
  SessionTransitionError,
} from '../lib/session-state-machine';
import {
  formatMoney,
  getStudentOutstandingBalance,
  type BalanceStatus,
} from '../lib/student-balance';

// ---------------------------------------------------------------------------
// Standardized Action Result (strict TypeScript — zero `any`)
// ---------------------------------------------------------------------------

export type FieldErrors = Record<string, string[] | undefined>;

export type ActionResult<TData> =
  | {
      readonly success: true;
      readonly data: TData;
    }
  | {
      readonly success: false;
      readonly error: string;
      readonly fieldErrors?: FieldErrors;
      readonly code?: string;
    };

export interface SessionTransitionData {
  readonly sessionId: string;
  readonly status: SessionStatus;
  readonly version: number;
  readonly completedAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancellationReason: string | null;
}

export interface RecordPaymentData {
  readonly paymentId: string;
  readonly receiptNumber: string;
  readonly ledgerEntryId: string;
  readonly receivedAt: string;
  readonly balance: {
    readonly studentId: string;
    readonly currency: string;
    readonly asOf: string;
    readonly totalDebits: string;
    readonly totalCredits: string;
    readonly outstanding: string;
    readonly status: BalanceStatus;
  };
}

export interface CreateSessionData {
  readonly sessionId: string;
  readonly status: SessionStatus;
  readonly version: number;
  readonly scheduledStart: string;
  readonly scheduledEnd: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface AuthenticatedActor {
  readonly id: string;
  readonly role: UserRole;
}

const VALID_MOCK_ROLES: ReadonlySet<UserRole> = new Set(['ADMIN', 'FINANCE', 'TEACHER']);

/**
 * Mock authentication extractor for the Walking Skeleton.
 * TODO: Replace with real session verification (e.g. NextAuth / Lucia / JWT cookie).
 *
 * Defaults to ADMIN so all Walking Skeleton flows can be exercised locally;
 * set `MOCK_ACTOR_ROLE=TEACHER` or `FINANCE` to verify role restrictions.
 */
async function getAuthenticatedActor(): Promise<AuthenticatedActor> {
  const envRole = process.env.MOCK_ACTOR_ROLE as UserRole | undefined;
  const role: UserRole =
    envRole !== undefined && VALID_MOCK_ROLES.has(envRole) ? envRole : 'ADMIN';

  return {
    id: process.env.MOCK_ACTOR_ID ?? '00000000-0000-4000-8000-000000000001',
    role,
  };
}

function getFormString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === 'string' ? value : undefined;
}

function formatUtcDateStamp(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

function generateReceiptNumber(now: Date): string {
  return `RCP-${formatUtcDateStamp(now)}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

class PaymentDomainError extends Error {
  public constructor(
    public readonly code: string,
    message: string,
    public readonly fieldErrors?: FieldErrors,
  ) {
    super(message);
    this.name = 'PaymentDomainError';
  }
}

// ---------------------------------------------------------------------------
// 1. Session Transition Server Actions (COMPLETE / CANCEL)
// ---------------------------------------------------------------------------

async function runSessionTransitionAction(params: {
  readonly sessionId: string;
  readonly action: SessionAction;
  readonly expectedVersion: number;
  readonly reason?: string;
  readonly logTag: string;
}): Promise<ActionResult<SessionTransitionData>> {
  let actor: AuthenticatedActor;
  try {
    actor = await getAuthenticatedActor();
  } catch (error) {
    console.error(`[${params.logTag}] Auth extraction failed:`, error);
    return {
      success: false,
      error: 'Authentication required.',
      code: 'UNAUTHENTICATED',
    };
  }

  try {
    const result = await executeSessionTransition(prisma, {
      sessionId: params.sessionId,
      action: params.action,
      actor,
      expectedVersion: params.expectedVersion,
      reason: params.reason,
    });

    revalidatePath('/teacher/dashboard');

    return {
      success: true,
      data: {
        sessionId: result.session.id,
        status: result.session.status,
        version: result.session.version,
        completedAt: result.session.completedAt?.toISOString() ?? null,
        cancelledAt: result.session.cancelledAt?.toISOString() ?? null,
        cancellationReason: result.session.cancellationReason,
      },
    };
  } catch (error) {
    if (error instanceof SessionTransitionError) {
      return {
        success: false,
        error: error.message,
        code: error.code,
      };
    }

    console.error(`[${params.logTag}] Unexpected error:`, error);
    return {
      success: false,
      error: 'Unable to update session status due to an unexpected server error.',
      code: 'INTERNAL_ERROR',
    };
  }
}

export async function completeSessionAction(
  _prevState: ActionResult<SessionTransitionData> | null,
  formData: FormData,
): Promise<ActionResult<SessionTransitionData>> {
  const parsed = CompleteSessionSchema.safeParse({
    sessionId: getFormString(formData, 'sessionId'),
    expectedVersion: getFormString(formData, 'expectedVersion'),
  });

  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed. Please review the highlighted fields.',
      fieldErrors: parsed.error.flatten().fieldErrors,
      code: 'VALIDATION_ERROR',
    };
  }

  return runSessionTransitionAction({
    sessionId: parsed.data.sessionId,
    action: SessionAction.COMPLETE,
    expectedVersion: parsed.data.expectedVersion,
    logTag: 'completeSessionAction',
  });
}

export async function cancelSessionAction(
  _prevState: ActionResult<SessionTransitionData> | null,
  formData: FormData,
): Promise<ActionResult<SessionTransitionData>> {
  const parsed = CancelSessionSchema.safeParse({
    sessionId: getFormString(formData, 'sessionId'),
    expectedVersion: getFormString(formData, 'expectedVersion'),
    reason: getFormString(formData, 'reason'),
  });

  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed. Please review the highlighted fields.',
      fieldErrors: parsed.error.flatten().fieldErrors,
      code: 'VALIDATION_ERROR',
    };
  }

  return runSessionTransitionAction({
    sessionId: parsed.data.sessionId,
    action: SessionAction.CANCEL,
    expectedVersion: parsed.data.expectedVersion,
    reason: parsed.data.reason,
    logTag: 'cancelSessionAction',
  });
}

export async function completeOrCancelSessionAction(
  formData: FormData,
): Promise<ActionResult<SessionTransitionData>> {
  const rawInput = {
    action: getFormString(formData, 'action'),
    sessionId: getFormString(formData, 'sessionId'),
    expectedVersion: getFormString(formData, 'expectedVersion'),
    reason: getFormString(formData, 'reason'),
  };

  const parsed = CompleteOrCancelSessionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed. Please review the highlighted fields.',
      fieldErrors: parsed.error.flatten().fieldErrors,
      code: 'VALIDATION_ERROR',
    };
  }

  return runSessionTransitionAction({
    sessionId: parsed.data.sessionId,
    action:
      parsed.data.action === 'COMPLETE'
        ? SessionAction.COMPLETE
        : SessionAction.CANCEL,
    expectedVersion: parsed.data.expectedVersion,
    reason: parsed.data.action === 'CANCEL' ? parsed.data.reason : undefined,
    logTag: 'completeOrCancelSessionAction',
  });
}

// ---------------------------------------------------------------------------
// 2. Record Student Payment Server Action
// ---------------------------------------------------------------------------

export async function recordStudentPaymentAction(
  formData: FormData,
): Promise<ActionResult<RecordPaymentData>> {
  const rawInput = {
    studentId: getFormString(formData, 'studentId'),
    amount: getFormString(formData, 'amount'),
    paymentMethod: getFormString(formData, 'paymentMethod'),
    reference: getFormString(formData, 'reference'),
    memo: getFormString(formData, 'memo'),
  };

  const parsed = RecordPaymentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed. Please review the highlighted fields.',
      fieldErrors: parsed.error.flatten().fieldErrors,
      code: 'VALIDATION_ERROR',
    };
  }

  let actor: AuthenticatedActor;
  try {
    actor = await getAuthenticatedActor();
  } catch (error) {
    console.error('[recordStudentPaymentAction] Auth extraction failed:', error);
    return {
      success: false,
      error: 'Authentication required.',
      code: 'UNAUTHENTICATED',
    };
  }

  if (actor.role !== 'ADMIN' && actor.role !== 'FINANCE') {
    return {
      success: false,
      error: `Role ${actor.role} is not permitted to record student payments.`,
      code: 'FORBIDDEN',
    };
  }

  const now = new Date();
  const receiptNumber = generateReceiptNumber(now);
  const currency = 'TZS';
  const decimalAmount = new Prisma.Decimal(parsed.data.amount);

  try {
    const txResult = await prisma.$transaction(async (tx) => {
      const student = await tx.student.findUnique({
        where: { id: parsed.data.studentId },
        select: { id: true },
      });

      if (student === null) {
        throw new PaymentDomainError(
          'STUDENT_NOT_FOUND',
          `Student ${parsed.data.studentId} was not found.`,
          { studentId: ['Student does not exist.'] },
        );
      }

      const payment = await tx.payment.create({
        data: {
          receiptNumber,
          studentId: parsed.data.studentId,
          amount: decimalAmount,
          currency,
          method: parsed.data.paymentMethod,
          externalReference: parsed.data.reference,
          receivedAt: now,
          notes: parsed.data.memo,
          recordedById: actor.id,
        },
      });

      const ledgerEntry = await tx.ledgerEntry.create({
        data: {
          studentId: parsed.data.studentId,
          entryType: 'PAYMENT',
          direction: 'CREDIT',
          amount: decimalAmount,
          currency,
          effectiveAt: now,
          paymentId: payment.id,
          memo: parsed.data.memo,
          createdById: actor.id,
        },
      });

      const afterPayload: Prisma.InputJsonObject = {
        receiptNumber: payment.receiptNumber,
        studentId: payment.studentId,
        amount: parsed.data.amount,
        currency,
        method: payment.method,
        externalReference: payment.externalReference,
      };
      const metadataPayload: Prisma.InputJsonObject = {
        ledgerEntryId: ledgerEntry.id,
        memo: parsed.data.memo,
      };

      await tx.auditLog.create({
        data: {
          category: 'FINANCIAL',
          action: 'PAYMENT.RECORDED',
          entityType: 'Payment',
          entityId: payment.id,
          actorId: actor.id,
          actorRole: actor.role,
          after: afterPayload,
          metadata: metadataPayload,
          occurredAt: now,
        },
      });

      const balance = await getStudentOutstandingBalance(tx, parsed.data.studentId, {
        currency,
        asOf: now,
      });

      return { payment, ledgerEntry, balance };
    });

    revalidatePath('/finance/ledger');
    revalidatePath(`/students/${parsed.data.studentId}`);

    return {
      success: true,
      data: {
        paymentId: txResult.payment.id,
        receiptNumber: txResult.payment.receiptNumber,
        ledgerEntryId: txResult.ledgerEntry.id,
        receivedAt: txResult.payment.receivedAt.toISOString(),
        balance: {
          studentId: txResult.balance.studentId,
          currency: txResult.balance.currency,
          asOf: txResult.balance.asOf.toISOString(),
          totalDebits: formatMoney(txResult.balance.totalDebits),
          totalCredits: formatMoney(txResult.balance.totalCredits),
          outstanding: formatMoney(txResult.balance.outstanding),
          status: txResult.balance.status,
        },
      },
    };
  } catch (error) {
    if (error instanceof PaymentDomainError) {
      return {
        success: false,
        error: error.message,
        fieldErrors: error.fieldErrors,
        code: error.code,
      };
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        const target = Array.isArray(error.meta?.target)
          ? error.meta.target.map(String)
          : [];
        if (target.includes('externalReference') || target.includes('method')) {
          return {
            success: false,
            error: 'A payment with this method and external reference has already been recorded.',
            fieldErrors: {
              reference: ['Duplicate reference for this payment method.'],
            },
            code: 'DUPLICATE_REFERENCE',
          };
        }
        return {
          success: false,
          error: 'Duplicate payment record detected. Please retry.',
          code: 'CONFLICT',
        };
      }

      if (error.code === 'P2003') {
        return {
          success: false,
          error: 'Invalid student or recording user reference.',
          code: 'INVALID_REFERENCE',
        };
      }
    }

    console.error('[recordStudentPaymentAction] Unexpected error:', error);
    return {
      success: false,
      error: 'Unable to record payment due to an unexpected server error.',
      code: 'INTERNAL_ERROR',
    };
  }
}

// ---------------------------------------------------------------------------
// 3. Admin Session Creation Server Action (with Overlap Conflict Detection)
// ---------------------------------------------------------------------------

class SessionSchedulingError extends Error {
  public constructor(
    public readonly code: string,
    message: string,
    public readonly fieldErrors?: FieldErrors,
  ) {
    super(message);
    this.name = 'SessionSchedulingError';
  }
}

export async function createTeachingSessionAction(
  formData: FormData,
): Promise<ActionResult<CreateSessionData>> {
  const rawInput = {
    studentId: getFormString(formData, 'studentId'),
    teacherId: getFormString(formData, 'teacherId'),
    arrangementId: getFormString(formData, 'arrangementId'),
    scheduledStart: getFormString(formData, 'scheduledStart'),
    scheduledEnd: getFormString(formData, 'scheduledEnd'),
  };

  const parsed = createSessionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed. Please review the highlighted fields.',
      fieldErrors: parsed.error.flatten().fieldErrors,
      code: 'VALIDATION_ERROR',
    };
  }

  let actor: AuthenticatedActor;
  try {
    actor = await getAuthenticatedActor();
  } catch (error) {
    console.error('[createTeachingSessionAction] Auth extraction failed:', error);
    return {
      success: false,
      error: 'Authentication required.',
      code: 'UNAUTHENTICATED',
    };
  }

  if (actor.role !== 'ADMIN') {
    return {
      success: false,
      error: `Role ${actor.role} is not permitted to schedule new sessions.`,
      code: 'FORBIDDEN',
    };
  }

  const scheduledStartUtc = new Date(parsed.data.scheduledStart);
  const scheduledEndUtc = new Date(parsed.data.scheduledEnd);
  const now = new Date();

  try {
    const created = await prisma.$transaction(async (tx) => {
      const [arrangement, teacher] = await Promise.all([
        tx.tuitionArrangement.findUnique({
          where: { id: parsed.data.arrangementId },
          select: {
            id: true,
            studentId: true,
            status: true,
          },
        }),
        tx.teacher.findUnique({
          where: { id: parsed.data.teacherId },
          select: {
            id: true,
            status: true,
          },
        }),
      ]);

      if (arrangement === null) {
        throw new SessionSchedulingError(
          'ARRANGEMENT_NOT_FOUND',
          'Selected tuition arrangement was not found.',
          { arrangementId: ['Tuition arrangement does not exist.'] },
        );
      }

      if (arrangement.studentId !== parsed.data.studentId) {
        throw new SessionSchedulingError(
          'ARRANGEMENT_MISMATCH',
          'Selected tuition arrangement does not belong to the chosen student.',
          { arrangementId: ['Arrangement does not belong to the selected student.'] },
        );
      }

      if (arrangement.status !== 'ACTIVE') {
        throw new SessionSchedulingError(
          'ARRANGEMENT_INACTIVE',
          `Cannot schedule a session on an ${arrangement.status} arrangement.`,
          { arrangementId: ['Only ACTIVE arrangements can be scheduled.'] },
        );
      }

      if (teacher === null) {
        throw new SessionSchedulingError(
          'TEACHER_NOT_FOUND',
          'Selected teacher was not found.',
          { teacherId: ['Teacher does not exist.'] },
        );
      }

      if (teacher.status !== 'ACTIVE') {
        throw new SessionSchedulingError(
          'TEACHER_INACTIVE',
          `Selected teacher is currently ${teacher.status} and cannot be booked.`,
          { teacherId: ['Only ACTIVE teachers can be assigned to sessions.'] },
        );
      }

      // Overlap math: (StartA < EndB) AND (EndA > StartB)
      const conflictingSession = await tx.teachingSession.findFirst({
        where: {
          status: { in: ['SCHEDULED', 'COMPLETED'] },
          AND: [
            { scheduledStart: { lt: scheduledEndUtc } },
            { scheduledEnd: { gt: scheduledStartUtc } },
          ],
          OR: [
            { teacherId: parsed.data.teacherId },
            { arrangement: { studentId: parsed.data.studentId } },
          ],
        },
        select: {
          id: true,
          teacherId: true,
          arrangement: {
            select: {
              studentId: true,
            },
          },
        },
      });

      if (conflictingSession !== null) {
        const hasTeacherConflict =
          conflictingSession.teacherId === parsed.data.teacherId;
        const hasStudentConflict =
          conflictingSession.arrangement.studentId === parsed.data.studentId;

        if (hasTeacherConflict && hasStudentConflict) {
          throw new SessionSchedulingError(
            'SCHEDULING_CONFLICT',
            'Both the selected teacher and student already have an overlapping session at this time.',
            {
              teacherId: ['Teacher is already booked at this time.'],
              studentId: ['Student already has a session at this time.'],
            },
          );
        }

        if (hasTeacherConflict) {
          throw new SessionSchedulingError(
            'TEACHER_CONFLICT',
            'Teacher is already booked at this time.',
            { teacherId: ['Teacher is already booked at this time.'] },
          );
        }

        throw new SessionSchedulingError(
          'STUDENT_CONFLICT',
          'Student is already booked at this time.',
          { studentId: ['Student is already booked at this time.'] },
        );
      }

      const session = await tx.teachingSession.create({
        data: {
          arrangementId: parsed.data.arrangementId,
          teacherId: parsed.data.teacherId,
          scheduledStart: scheduledStartUtc,
          scheduledEnd: scheduledEndUtc,
          status: 'SCHEDULED',
        },
      });

      const afterPayload: Prisma.InputJsonObject = {
        status: session.status,
        version: session.version,
        arrangementId: session.arrangementId,
        teacherId: session.teacherId,
        scheduledStart: session.scheduledStart.toISOString(),
        scheduledEnd: session.scheduledEnd.toISOString(),
      };

      const metadataPayload: Prisma.InputJsonObject = {
        studentId: parsed.data.studentId,
      };

      await tx.auditLog.create({
        data: {
          category: 'STATE_CHANGE',
          action: 'SESSION.CREATED',
          entityType: 'TeachingSession',
          entityId: session.id,
          actorId: actor.id,
          actorRole: actor.role,
          after: afterPayload,
          metadata: metadataPayload,
          occurredAt: now,
        },
      });

      return session;
    });

    revalidatePath('/admin/scheduling');
    revalidatePath('/teacher/dashboard');

    return {
      success: true,
      data: {
        sessionId: created.id,
        status: created.status,
        version: created.version,
        scheduledStart: created.scheduledStart.toISOString(),
        scheduledEnd: created.scheduledEnd.toISOString(),
      },
    };
  } catch (error) {
    if (error instanceof SessionSchedulingError) {
      return {
        success: false,
        error: error.message,
        fieldErrors: error.fieldErrors,
        code: error.code,
      };
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      return {
        success: false,
        error: 'Invalid student, teacher, or arrangement reference.',
        code: 'INVALID_REFERENCE',
      };
    }

    console.error('[createTeachingSessionAction] Unexpected error:', error);
    return {
      success: false,
      error: 'Unable to schedule session due to an unexpected server error.',
      code: 'INTERNAL_ERROR',
    };
  }
}
