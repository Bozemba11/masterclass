/**
 * TeachingSession state machine.
 *
 * Two layers:
 *  1. PURE  — `transitionSessionStatus()` + the SESSION_TRANSITIONS map. No I/O,
 *             trivially unit-testable. This is the single source of truth for
 *             "which status changes are legal, and who may request them".
 *  2. SERVICE — `executeSessionTransition()` applies a transition atomically:
 *             optimistic locking, side effects (reschedule replacement), and the
 *             audit-log row, all in ONE DB transaction.
 *
 * RULE: nothing else in the codebase may write `TeachingSession.status`.
 *
 * Status diagram
 *
 *   SCHEDULED --COMPLETE-----> COMPLETED   (terminal)
 *   SCHEDULED --CANCEL-------> CANCELLED   (terminal)
 *   SCHEDULED --RESCHEDULE---> RESCHEDULED (terminal; a NEW SCHEDULED session
 *                                           is created, linked by rescheduledFromId)
 */

// Type-only imports: the pure layer has zero runtime dependency on Prisma.
import type {
  Prisma,
  PrismaClient,
  SessionStatus,
  TeachingSession,
  UserRole,
} from '@prisma/client';

// ---------------------------------------------------------------------------
// Actions & errors
// ---------------------------------------------------------------------------

export const SessionAction = {
  COMPLETE: 'COMPLETE',
  CANCEL: 'CANCEL',
  RESCHEDULE: 'RESCHEDULE',
} as const;
export type SessionAction = (typeof SessionAction)[keyof typeof SessionAction];

export type SessionTransitionErrorCode =
  | 'ILLEGAL_TRANSITION'
  | 'FORBIDDEN'
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'CONCURRENT_MODIFICATION';

export class SessionTransitionError extends Error {
  public constructor(
    message: string,
    public readonly code: SessionTransitionErrorCode,
  ) {
    super(message);
    this.name = 'SessionTransitionError';
  }
}

// ---------------------------------------------------------------------------
// Transition table  (status -> action -> { target status, allowed roles })
// ---------------------------------------------------------------------------

interface TransitionRule {
  readonly to: SessionStatus;
  readonly allowedRoles: readonly UserRole[];
}

type TransitionMap = Readonly<
  Record<SessionStatus, Readonly<Partial<Record<SessionAction, TransitionRule>>>>
>;

/**
 * Terminal states have an empty object: no action is legal from them.
 * Role matrix (CONFIRM against the SRS):
 *   COMPLETE   -> ADMIN, TEACHER   (teacher: own sessions only, see executor)
 *   CANCEL     -> ADMIN
 *   RESCHEDULE -> ADMIN, TEACHER   (teacher: own sessions only, see executor)
 *   FINANCE    -> no session mutations
 */
export const SESSION_TRANSITIONS: TransitionMap = {
  SCHEDULED: {
    COMPLETE: { to: 'COMPLETED', allowedRoles: ['ADMIN', 'TEACHER'] },
    CANCEL: { to: 'CANCELLED', allowedRoles: ['ADMIN'] },
    RESCHEDULE: { to: 'RESCHEDULED', allowedRoles: ['ADMIN', 'TEACHER'] },
  },
  COMPLETED: {},
  CANCELLED: {},
  RESCHEDULED: {},
};

// ---------------------------------------------------------------------------
// PURE transition function
// ---------------------------------------------------------------------------

/**
 * Returns the next status, or throws.
 *  - ILLEGAL_TRANSITION: the action is not legal from `currentStatus`
 *  - FORBIDDEN:          legal action, but `userRole` may not perform it
 */
export function transitionSessionStatus(
  currentStatus: SessionStatus,
  requestedAction: SessionAction,
  userRole: UserRole,
): SessionStatus {
  const transitionsFromCurrent = SESSION_TRANSITIONS[currentStatus];

  // Object.hasOwn: `requestedAction` may originate from an HTTP payload, so
  // guard against inherited keys like "constructor" or "toString".
  if (!Object.hasOwn(transitionsFromCurrent, requestedAction)) {
    throw new SessionTransitionError(
      `Illegal transition: cannot ${requestedAction} a session that is ${currentStatus}.`,
      'ILLEGAL_TRANSITION',
    );
  }

  const rule = transitionsFromCurrent[requestedAction];
  if (rule === undefined) {
    throw new SessionTransitionError(
      `Illegal transition: cannot ${requestedAction} a session that is ${currentStatus}.`,
      'ILLEGAL_TRANSITION',
    );
  }

  if (!rule.allowedRoles.includes(userRole)) {
    throw new SessionTransitionError(
      `Role ${userRole} is not permitted to ${requestedAction} a session.`,
      'FORBIDDEN',
    );
  }

  return rule.to;
}

/** Actions a role may currently perform on a status (drives UI buttons later). */
export function getAllowedActions(
  currentStatus: SessionStatus,
  userRole: UserRole,
): SessionAction[] {
  const actions = Object.values(SessionAction);
  return actions.filter((action) => {
    const rule = SESSION_TRANSITIONS[currentStatus][action];
    return rule !== undefined && rule.allowedRoles.includes(userRole);
  });
}

// ---------------------------------------------------------------------------
// SERVICE: transactional executor
// ---------------------------------------------------------------------------

export interface RescheduleTarget {
  readonly newStart: Date;
  readonly newEnd: Date;
}

export interface ExecuteSessionTransitionInput {
  readonly sessionId: string;
  readonly action: SessionAction;
  readonly actor: { readonly id: string; readonly role: UserRole };
  /** The version the client last saw; stale => CONCURRENT_MODIFICATION. */
  readonly expectedVersion: number;
  /** Required for CANCEL. */
  readonly reason?: string;
  /** Required for RESCHEDULE. */
  readonly reschedule?: RescheduleTarget;
  readonly requestId?: string;
}

export interface ExecuteSessionTransitionResult {
  readonly session: TeachingSession;
  /** Only populated for RESCHEDULE. */
  readonly replacementSession: TeachingSession | null;
}

function assertPayloadIsValid(input: ExecuteSessionTransitionInput, now: Date): void {
  switch (input.action) {
    case SessionAction.COMPLETE:
      return;
    case SessionAction.CANCEL:
      if (input.reason === undefined || input.reason.trim().length === 0) {
        throw new SessionTransitionError('A cancellation reason is required.', 'INVALID_INPUT');
      }
      return;
    case SessionAction.RESCHEDULE: {
      const target = input.reschedule;
      if (target === undefined) {
        throw new SessionTransitionError('A new start and end time are required.', 'INVALID_INPUT');
      }
      if (Number.isNaN(target.newStart.getTime()) || Number.isNaN(target.newEnd.getTime())) {
        throw new SessionTransitionError('Invalid reschedule date.', 'INVALID_INPUT');
      }
      if (target.newEnd <= target.newStart) {
        throw new SessionTransitionError('New end time must be after new start time.', 'INVALID_INPUT');
      }
      if (target.newStart <= now) {
        throw new SessionTransitionError('New start time must be in the future.', 'INVALID_INPUT');
      }
      return;
    }
    default: {
      const unreachable: never = input.action;
      throw new SessionTransitionError(`Unknown action: ${String(unreachable)}`, 'INVALID_INPUT');
    }
  }
}

function buildStatusTimestamps(
  action: SessionAction,
  now: Date,
  reason: string | undefined,
): Prisma.TeachingSessionUpdateManyMutationInput {
  switch (action) {
    case SessionAction.COMPLETE:
      return { completedAt: now };
    case SessionAction.CANCEL:
      return { cancelledAt: now, cancellationReason: reason ?? null };
    case SessionAction.RESCHEDULE:
      return { rescheduledAt: now };
    default: {
      const unreachable: never = action;
      throw new SessionTransitionError(`Unknown action: ${String(unreachable)}`, 'INVALID_INPUT');
    }
  }
}

/**
 * Applies a transition atomically:
 *  1. load + optimistic-lock check
 *  2. teacher-ownership check (teachers may only act on their own sessions)
 *  3. pure state-machine check
 *  4. compare-and-swap UPDATE (status AND version in the WHERE clause)
 *  5. create replacement session (RESCHEDULE only)
 *  6. write AuditLog (STATE_CHANGE) — same transaction, so it cannot be lost
 */
export async function executeSessionTransition(
  prisma: PrismaClient,
  input: ExecuteSessionTransitionInput,
): Promise<ExecuteSessionTransitionResult> {
  const now = new Date();
  assertPayloadIsValid(input, now);

  return prisma.$transaction(async (tx) => {
    const current = await tx.teachingSession.findUnique({
      where: { id: input.sessionId },
      include: { teacher: { select: { userId: true } } },
    });

    if (current === null) {
      throw new SessionTransitionError(`Session ${input.sessionId} not found.`, 'NOT_FOUND');
    }
    if (current.version !== input.expectedVersion) {
      throw new SessionTransitionError(
        'This session was modified by someone else. Reload and try again.',
        'CONCURRENT_MODIFICATION',
      );
    }
    if (input.actor.role === 'TEACHER' && current.teacher.userId !== input.actor.id) {
      throw new SessionTransitionError('Teachers may only modify their own sessions.', 'FORBIDDEN');
    }

    const nextStatus = transitionSessionStatus(current.status, input.action, input.actor.role);

    // Compare-and-swap: succeeds only if nobody changed status/version since we read it.
    const swap = await tx.teachingSession.updateMany({
      where: { id: current.id, status: current.status, version: current.version },
      data: {
        status: nextStatus,
        version: { increment: 1 },
        ...buildStatusTimestamps(input.action, now, input.reason),
      },
    });
    if (swap.count !== 1) {
      throw new SessionTransitionError(
        'This session was modified by someone else. Reload and try again.',
        'CONCURRENT_MODIFICATION',
      );
    }

    let replacementSession: TeachingSession | null = null;
    if (input.action === SessionAction.RESCHEDULE && input.reschedule !== undefined) {
      replacementSession = await tx.teachingSession.create({
        data: {
          arrangementId: current.arrangementId,
          scheduleId: current.scheduleId,
          teacherId: current.teacherId,
          scheduledStart: input.reschedule.newStart,
          scheduledEnd: input.reschedule.newEnd,
          rescheduledFromId: current.id,
        },
      });
    }

    const session = await tx.teachingSession.findUniqueOrThrow({ where: { id: current.id } });

    const before: Prisma.InputJsonObject = {
      status: current.status,
      version: current.version,
    };
    const after: Prisma.InputJsonObject = {
      status: session.status,
      version: session.version,
    };
    const metadata: Prisma.InputJsonObject = {
      action: input.action,
      reason: input.reason ?? null,
      replacementSessionId: replacementSession?.id ?? null,
      newStart: input.reschedule?.newStart.toISOString() ?? null,
      newEnd: input.reschedule?.newEnd.toISOString() ?? null,
    };

    await tx.auditLog.create({
      data: {
        category: 'STATE_CHANGE',
        action: `SESSION.${input.action}`,
        entityType: 'TeachingSession',
        entityId: current.id,
        actorId: input.actor.id,
        actorRole: input.actor.role,
        before,
        after,
        metadata,
        requestId: input.requestId ?? null,
        occurredAt: now,
      },
    });

    return { session, replacementSession };
  });
}
