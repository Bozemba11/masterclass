import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  DAR_ES_SALAAM_TZ,
  formatEatShortDate,
  getEatDashboardWindows,
} from '@/lib/eat-time';
import { AdminSchedulingClient } from '@/components/admin/AdminSchedulingClient';
import type {
  AdminArrangementOptionDTO,
  AdminScheduledSessionDTO,
  AdminSchedulingPageData,
  AdminStudentOptionDTO,
  AdminTeacherOptionDTO,
} from '@/types/admin-scheduling';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Admin Scheduling | Masterclass Tanzania',
  description:
    'Schedule teaching sessions, prevent teacher/student conflicts, and monitor the next 14 days.',
};

const DAY_MS = 24 * 60 * 60 * 1000;
const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;

const adminSessionInclude = {
  teacher: {
    select: {
      id: true,
      employeeCode: true,
      user: {
        select: {
          fullName: true,
        },
      },
    },
  },
  arrangement: {
    select: {
      id: true,
      studentId: true,
      student: {
        select: {
          firstName: true,
          lastName: true,
          studentNumber: true,
        },
      },
      curriculumSubject: {
        select: {
          curriculum: {
            select: {
              code: true,
            },
          },
          subject: {
            select: {
              code: true,
              name: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.TeachingSessionInclude;

type AdminSessionRow = Prisma.TeachingSessionGetPayload<{
  include: typeof adminSessionInclude;
}>;

function toAdminSessionDTO(row: AdminSessionRow): AdminScheduledSessionDTO {
  const { student, curriculumSubject } = row.arrangement;
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    scheduledStartIso: row.scheduledStart.toISOString(),
    scheduledEndIso: row.scheduledEnd.toISOString(),
    arrangementId: row.arrangement.id,
    studentId: row.arrangement.studentId,
    studentName: `${student.firstName} ${student.lastName}`.trim(),
    studentNumber: student.studentNumber,
    teacherId: row.teacher.id,
    teacherName: row.teacher.user.fullName,
    teacherEmployeeCode: row.teacher.employeeCode,
    subjectName: curriculumSubject.subject.name,
    subjectCode: curriculumSubject.subject.code,
    curriculumCode: curriculumSubject.curriculum.code,
  };
}

/**
 * Computes default start/end ISO strings in EAT (+03:00) rounded up to the
 * next whole hour so the Create Session dialog opens with valid defaults.
 */
function buildDefaultEatSlot(now: Date): {
  defaultStartIso: string;
  defaultEndIso: string;
} {
  const oneHourMs = 60 * 60 * 1000;
  const nextHourUtcMs = Math.ceil(now.getTime() / oneHourMs) * oneHourMs;
  const formatEatOffsetIso = (utcMs: number): string => {
    const eatShifted = new Date(utcMs + EAT_OFFSET_MS);
    const yyyy = eatShifted.getUTCFullYear();
    const mm = String(eatShifted.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(eatShifted.getUTCDate()).padStart(2, '0');
    const hh = String(eatShifted.getUTCHours()).padStart(2, '0');
    const min = String(eatShifted.getUTCMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T${hh}:${min}:00+03:00`;
  };

  return {
    defaultStartIso: formatEatOffsetIso(nextHourUtcMs),
    defaultEndIso: formatEatOffsetIso(nextHourUtcMs + oneHourMs),
  };
}

async function loadAdminSchedulingData(): Promise<AdminSchedulingPageData> {
  const now = new Date();
  const windows = getEatDashboardWindows(now);
  const fourteenDaysEndUtc = new Date(windows.todayStartUtc.getTime() + 14 * DAY_MS);
  const lastIncludedDayUtc = new Date(fourteenDaysEndUtc.getTime() - 1);

  const windowLabel = `${formatEatShortDate(windows.todayStartUtc.toISOString())} – ${formatEatShortDate(lastIncludedDayUtc.toISOString())} (${DAR_ES_SALAAM_TZ})`;
  const { defaultStartIso, defaultEndIso } = buildDefaultEatSlot(now);

  try {
    const [sessionRows, studentRows, teacherRows, arrangementRows] = await Promise.all([
      prisma.teachingSession.findMany({
        where: {
          scheduledStart: {
            gte: windows.todayStartUtc,
            lt: fourteenDaysEndUtc,
          },
        },
        include: adminSessionInclude,
        orderBy: { scheduledStart: 'asc' },
      }),
      prisma.student.findMany({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          studentNumber: true,
        },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      }),
      prisma.teacher.findMany({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          employeeCode: true,
          user: {
            select: {
              fullName: true,
            },
          },
        },
        orderBy: { user: { fullName: 'asc' } },
      }),
      prisma.tuitionArrangement.findMany({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          studentId: true,
          teacherId: true,
          billingType: true,
          curriculumSubject: {
            select: {
              curriculum: { select: { code: true } },
              subject: { select: { name: true, code: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const sessions = sessionRows.map(toAdminSessionDTO);
    const students: AdminStudentOptionDTO[] = studentRows.map((s) => ({
      id: s.id,
      fullName: `${s.firstName} ${s.lastName}`.trim(),
      studentNumber: s.studentNumber,
    }));
    const teachers: AdminTeacherOptionDTO[] = teacherRows.map((t) => ({
      id: t.id,
      fullName: t.user.fullName,
      employeeCode: t.employeeCode,
    }));
    const arrangements: AdminArrangementOptionDTO[] = arrangementRows.map((a) => ({
      id: a.id,
      studentId: a.studentId,
      defaultTeacherId: a.teacherId,
      subjectName: a.curriculumSubject.subject.name,
      subjectCode: a.curriculumSubject.subject.code,
      curriculumCode: a.curriculumSubject.curriculum.code,
      billingType: a.billingType,
    }));

    return {
      windowLabel,
      defaultStartIso,
      defaultEndIso,
      sessions,
      students,
      teachers,
      arrangements,
    };
  } catch (error) {
    console.error('[AdminSchedulingPage] Failed to load scheduling data:', error);
    return {
      windowLabel,
      defaultStartIso,
      defaultEndIso,
      sessions: [],
      students: [],
      teachers: [],
      arrangements: [],
      dataNotice:
        'Could not connect to PostgreSQL to load scheduling data. Verify DATABASE_URL and run Prisma migrations.',
    };
  }
}

export default async function AdminSchedulingPage() {
  const data = await loadAdminSchedulingData();
  return <AdminSchedulingClient data={data} />;
}
