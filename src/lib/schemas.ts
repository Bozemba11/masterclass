import Decimal from 'decimal.js';
import { z } from 'zod';

/**
 * Shared validation schemas for the Masterclass Tanzania Application Layer.
 *
 * Rules enforced here:
 *  - UUIDs are validated before reaching Postgres.
 *  - Dates must include an explicit timezone offset (Z or ±HH:MM) and are
 *    normalized to UTC `Date` instances before hitting the domain layer.
 *  - Monetary amounts stay as strings (validated against DECIMAL(14,2)) and are
 *    never converted to JS `number`.
 */

export const PAYMENT_METHODS = [
  'CASH',
  'MOBILE_MONEY',
  'BANK_TRANSFER',
  'CARD',
  'OTHER',
] as const;

export type PaymentMethodInput = (typeof PAYMENT_METHODS)[number];

/**
 * Validates positive integers arriving from FormData strings or JSON numbers.
 * Rejects empty strings, decimals, negative numbers, and scientific notation.
 */
const positiveIntSchema = z
  .union([
    z.number().int().positive(),
    z
      .string()
      .trim()
      .regex(/^[1-9]\d*$/, 'Must be a positive whole number.')
      .transform((value) => Number.parseInt(value, 10)),
  ])
  .refine((value) => Number.isSafeInteger(value) && value > 0, {
    message: 'Version must be a valid positive integer.',
  });

/**
 * Parses an ISO 8601 datetime string with an explicit timezone offset
 * (e.g. "2026-12-14T10:00:00+03:00" or "2026-12-14T07:00:00.000Z")
 * into a UTC Date instance.
 */
const utcIsoDateSchema = z
  .string()
  .trim()
  .datetime({
    offset: true,
    message: 'Date must be an ISO 8601 string with timezone offset (e.g. +03:00 or Z).',
  })
  .transform((iso) => new Date(iso))
  .refine((date) => !Number.isNaN(date.getTime()), {
    message: 'Invalid calendar timestamp.',
  });

/**
 * Normalizes blank form inputs ("") to null so Postgres partial/nullable
 * unique constraints (such as `(method, externalReference)`) do not collide
 * on empty strings.
 */
const optionalTrimmedString = (maxLength: number, label: string) =>
  z
    .string()
    .trim()
    .max(maxLength, `${label} cannot exceed ${maxLength} characters.`)
    .optional()
    .transform((value) => (value === undefined || value.length === 0 ? null : value));

// ---------------------------------------------------------------------------
// 1. Session Transition Schemas
// ---------------------------------------------------------------------------

export const CompleteSessionSchema = z.object({
  sessionId: z.string().uuid('Invalid session ID.'),
  expectedVersion: positiveIntSchema,
});
export type CompleteSessionInput = z.infer<typeof CompleteSessionSchema>;

export const CancelSessionSchema = z.object({
  sessionId: z.string().uuid('Invalid session ID.'),
  expectedVersion: positiveIntSchema,
  reason: z
    .string()
    .trim()
    .min(3, 'A cancellation reason of at least 3 characters is required.')
    .max(500, 'Cancellation reason cannot exceed 500 characters.'),
});
export type CancelSessionInput = z.infer<typeof CancelSessionSchema>;

export const RescheduleSessionSchema = z
  .object({
    sessionId: z.string().uuid('Invalid session ID.'),
    expectedVersion: positiveIntSchema,
    newStart: utcIsoDateSchema,
    newEnd: utcIsoDateSchema,
  })
  .refine((data) => data.newEnd.getTime() > data.newStart.getTime(), {
    message: 'New end time must be strictly after new start time.',
    path: ['newEnd'],
  });
export type RescheduleSessionInput = z.infer<typeof RescheduleSessionSchema>;

/**
 * Discriminated union used by `completeOrCancelSessionAction(formData)`.
 */
export const CompleteOrCancelSessionSchema = z.discriminatedUnion('action', [
  CompleteSessionSchema.extend({ action: z.literal('COMPLETE') }),
  CancelSessionSchema.extend({ action: z.literal('CANCEL') }),
]);
export type CompleteOrCancelSessionInput = z.infer<typeof CompleteOrCancelSessionSchema>;

// ---------------------------------------------------------------------------
// 2. Payment Recording Schema
// ---------------------------------------------------------------------------

const METHODS_REQUIRING_REFERENCE: ReadonlySet<PaymentMethodInput> = new Set([
  'MOBILE_MONEY',
  'BANK_TRANSFER',
  'CARD',
]);

export const RecordPaymentSchema = z
  .object({
    studentId: z.string().uuid('Invalid student ID.'),
    amount: z
      .string()
      .trim()
      .regex(
        /^\d{1,12}(\.\d{1,2})?$/,
        'Amount must be a positive number with up to 2 decimal places (max 12 integer digits).',
      )
      .refine((value) => new Decimal(value).greaterThan(0), {
        message: 'Payment amount must be greater than zero.',
      }),
    paymentMethod: z.enum(PAYMENT_METHODS),
    reference: optionalTrimmedString(120, 'Payment reference'),
    memo: optionalTrimmedString(500, 'Memo'),
  })
  .superRefine((data, ctx) => {
    if (METHODS_REQUIRING_REFERENCE.has(data.paymentMethod) && data.reference === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reference'],
        message: `A transaction reference is required for ${data.paymentMethod.replace('_', ' ')} payments.`,
      });
    }
  });
export type RecordPaymentInput = z.infer<typeof RecordPaymentSchema>;

// ---------------------------------------------------------------------------
// 3. Admin Session Creation Schema
// ---------------------------------------------------------------------------

export const createSessionSchema = z
  .object({
    studentId: z.string().uuid('Please select a valid student.'),
    teacherId: z.string().uuid('Please select a valid teacher.'),
    arrangementId: z.string().uuid('Please select a valid tuition arrangement.'),
    scheduledStart: z
      .string()
      .trim()
      .datetime({
        offset: true,
        message:
          'Start time must be an ISO 8601 timestamp with timezone offset (e.g. +03:00 or Z).',
      }),
    scheduledEnd: z
      .string()
      .trim()
      .datetime({
        offset: true,
        message:
          'End time must be an ISO 8601 timestamp with timezone offset (e.g. +03:00 or Z).',
      }),
  })
  .superRefine((data, ctx) => {
    const start = new Date(data.scheduledStart);
    const end = new Date(data.scheduledEnd);

    if (Number.isNaN(start.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scheduledStart'],
        message: 'Invalid start timestamp.',
      });
      return;
    }

    if (Number.isNaN(end.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scheduledEnd'],
        message: 'Invalid end timestamp.',
      });
      return;
    }

    if (end.getTime() <= start.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scheduledEnd'],
        message: 'End time must be strictly after start time.',
      });
    }
  });
export type CreateSessionInput = z.infer<typeof createSessionSchema>;

