/**
 * Student outstanding balance — derived ONLY from the append-only ledger.
 *
 * There is no stored balance anywhere. Sign convention (from the student's view):
 *   DEBIT  (invoice issued, reversal of a payment, +adjustment)  => +amount (owes more)
 *   CREDIT (payment received, reversal of an invoice, -adjustment) => -amount (owes less)
 *
 *   outstanding = Σ DEBIT − Σ CREDIT
 *   > 0  student owes money
 *   = 0  settled
 *   < 0  student is in credit (overpaid / prepaid)
 *
 * The summation happens inside PostgreSQL on NUMERIC (exact), via groupBy; each
 * group total is then converted to decimal.js — never through a JS `number`.
 */

import Decimal from 'decimal.js';
import type { LedgerDirection, Prisma } from '@prisma/client';

/**
 * Isolated Decimal constructor so we never mutate decimal.js' global config.
 * 28 significant digits is far beyond Decimal(14,2); banker's rounding is the
 * conventional choice for money.
 */
const MoneyDecimal = Decimal.clone({ precision: 28, rounding: Decimal.ROUND_HALF_EVEN });

/** Anything exposing `ledgerEntry`: PrismaClient or a $transaction client. */
export type LedgerReader = Pick<Prisma.TransactionClient, 'ledgerEntry'>;

export type BalanceStatus = 'OWING' | 'SETTLED' | 'IN_CREDIT';

export interface StudentBalance {
  readonly studentId: string;
  readonly currency: string;
  /** Entries with effectiveAt <= asOf were included. */
  readonly asOf: Date;
  readonly totalDebits: Decimal;
  readonly totalCredits: Decimal;
  /** totalDebits − totalCredits, rounded to 2 dp. Positive = student owes. */
  readonly outstanding: Decimal;
  readonly status: BalanceStatus;
}

export interface BalanceOptions {
  /** Defaults to "TZS". Balances are never mixed across currencies. */
  readonly currency?: string;
  /** Point-in-time balance. Defaults to now. */
  readonly asOf?: Date;
}

function toDecimal(value: Prisma.Decimal | null): Decimal {
  // Prisma.Decimal is a different decimal.js copy; go through the exact string.
  return value === null ? new MoneyDecimal(0) : new MoneyDecimal(value.toString());
}

export async function getStudentOutstandingBalance(
  db: LedgerReader,
  studentId: string,
  options: BalanceOptions = {},
): Promise<StudentBalance> {
  const currency = options.currency ?? 'TZS';
  const asOf = options.asOf ?? new Date();

  const groups = await db.ledgerEntry.groupBy({
    by: ['direction'],
    where: {
      studentId,
      currency,
      effectiveAt: { lte: asOf },
    },
    _sum: { amount: true },
  });

  let totalDebits = new MoneyDecimal(0);
  let totalCredits = new MoneyDecimal(0);

  for (const group of groups) {
    const total = toDecimal(group._sum.amount);
    const direction: LedgerDirection = group.direction;
    switch (direction) {
      case 'DEBIT':
        totalDebits = totalDebits.plus(total);
        break;
      case 'CREDIT':
        totalCredits = totalCredits.plus(total);
        break;
      default: {
        const unreachable: never = direction;
        throw new Error(`Unhandled ledger direction: ${String(unreachable)}`);
      }
    }
  }

  const outstanding = totalDebits.minus(totalCredits).toDecimalPlaces(2);

  const status: BalanceStatus = outstanding.greaterThan(0)
    ? 'OWING'
    : outstanding.isZero()
      ? 'SETTLED'
      : 'IN_CREDIT';

  return {
    studentId,
    currency,
    asOf,
    totalDebits: totalDebits.toDecimalPlaces(2),
    totalCredits: totalCredits.toDecimalPlaces(2),
    outstanding,
    status,
  };
}

/** Serialise at the API boundary — JSON must carry money as strings, not numbers. */
export function formatMoney(amount: Decimal): string {
  return amount.toFixed(2);
}
