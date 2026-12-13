import type { SessionStatus, UserRole } from '@prisma/client';

/**
 * Serializable session DTO passed from the Teacher Dashboard Server Component
 * (`src/app/teacher/dashboard/page.tsx`) to Client Components.
 *
 * Every timestamp is an ISO 8601 UTC string (no `Date` or Prisma `Decimal`
 * instances cross the RSC boundary).
 */
export interface DashboardSessionDTO {
  readonly id: string;
  readonly version: number;
  readonly status: SessionStatus;
  readonly scheduledStartIso: string;
  readonly scheduledEndIso: string;
  readonly completedAtIso: string | null;
  readonly cancelledAtIso: string | null;
  readonly cancellationReason: string | null;
  readonly studentName: string;
  readonly studentNumber: string;
  readonly subjectName: string;
  readonly subjectCode: string;
  readonly curriculumCode: string;
  readonly curriculumName: string;
}

export interface TeacherProfileDTO {
  readonly teacherId: string;
  readonly userId: string;
  readonly fullName: string;
  readonly email: string;
  readonly employeeCode: string;
  readonly role: UserRole;
}

export interface TeacherQuickStatsDTO {
  readonly totalSessionsThisWeek: number;
  readonly completedToday: number;
  readonly scheduledToday: number;
  readonly pendingReports: number;
  readonly upcomingNext7Days: number;
}

export interface TeacherDashboardData {
  readonly teacher: TeacherProfileDTO;
  readonly todayHeaderLabel: string;
  readonly stats: TeacherQuickStatsDTO;
  readonly todaySessions: readonly DashboardSessionDTO[];
  readonly upcomingSessions: readonly DashboardSessionDTO[];
  readonly recentHistory: readonly DashboardSessionDTO[];
  /** Indicates whether data came from live Postgres or empty fallback notice. */
  readonly dataNotice?: string;
}
