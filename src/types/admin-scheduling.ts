import type { BillingType, SessionStatus } from '@prisma/client';

export interface AdminScheduledSessionDTO {
  readonly id: string;
  readonly version: number;
  readonly status: SessionStatus;
  readonly scheduledStartIso: string;
  readonly scheduledEndIso: string;
  readonly arrangementId: string;
  readonly studentId: string;
  readonly studentName: string;
  readonly studentNumber: string;
  readonly teacherId: string;
  readonly teacherName: string;
  readonly teacherEmployeeCode: string;
  readonly subjectName: string;
  readonly subjectCode: string;
  readonly curriculumCode: string;
}

export interface AdminStudentOptionDTO {
  readonly id: string;
  readonly fullName: string;
  readonly studentNumber: string;
}

export interface AdminTeacherOptionDTO {
  readonly id: string;
  readonly fullName: string;
  readonly employeeCode: string;
}

export interface AdminArrangementOptionDTO {
  readonly id: string;
  readonly studentId: string;
  readonly defaultTeacherId: string;
  readonly subjectName: string;
  readonly subjectCode: string;
  readonly curriculumCode: string;
  readonly billingType: BillingType;
}

export interface AdminSchedulingPageData {
  readonly windowLabel: string;
  readonly defaultStartIso: string;
  readonly defaultEndIso: string;
  readonly sessions: readonly AdminScheduledSessionDTO[];
  readonly students: readonly AdminStudentOptionDTO[];
  readonly teachers: readonly AdminTeacherOptionDTO[];
  readonly arrangements: readonly AdminArrangementOptionDTO[];
  readonly dataNotice?: string;
}
