import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getEatDashboardWindows } from '@/lib/eat-time';
import { TeacherDashboardClient } from '@/components/teacher/TeacherDashboardClient';
import type {
  DashboardSessionDTO,
  TeacherDashboardData,
  TeacherProfileDTO,
} from '@/types/teacher-dashboard';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Teacher Dashboard | Masterclass Tanzania',
  description: 'View today&apos;s lessons, upcoming schedule, and complete teaching sessions.',
};

/**
 * Walking Skeleton mock teacher resolution.
 * TODO: Replace with real authenticated session lookup (e.g. NextAuth / Lucia).
 *
 * Reads `MOCK_TEACHER_ID` (Teacher.id) or `MOCK_ACTOR_ID` (User.id) when set,
 * falling back to the first active teacher in the database.
 */

const DEFAULT_MOCK_TEACHER_ID = '00000000-0000-4000-8000-000000000101';

const sessionInclude = {
  arrangement: {
    select: {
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
              name: true,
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

type SessionWithDetails = Prisma.TeachingSessionGetPayload<{
  include: typeof sessionInclude;
}>;

function toDashboardSessionDTO(row: SessionWithDetails): DashboardSessionDTO {
  const { student, curriculumSubject } = row.arrangement;
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    scheduledStartIso: row.scheduledStart.toISOString(),
    scheduledEndIso: row.scheduledEnd.toISOString(),
    completedAtIso: row.completedAt?.toISOString() ?? null,
    cancelledAtIso: row.cancelledAt?.toISOString() ?? null,
    cancellationReason: row.cancellationReason,
    studentName: `${student.firstName} ${student.lastName}`.trim(),
    studentNumber: student.studentNumber,
    subjectName: curriculumSubject.subject.name,
    subjectCode: curriculumSubject.subject.code,
    curriculumCode: curriculumSubject.curriculum.code,
    curriculumName: curriculumSubject.curriculum.name,
  };
}

async function resolveCurrentTeacher(): Promise<TeacherProfileDTO | null> {
  const envTeacherId = process.env.MOCK_TEACHER_ID;
  const envActorUserId = process.env.MOCK_ACTOR_ID;

  const teacherSelect = {
    id: true,
    userId: true,
    employeeCode: true,
    user: {
      select: {
        fullName: true,
        email: true,
        role: true,
      },
    },
  } satisfies Prisma.TeacherSelect;

  const teacher =
    (envTeacherId
      ? await prisma.teacher.findUnique({
          where: { id: envTeacherId },
          select: teacherSelect,
        })
      : null) ??
    (envActorUserId
      ? await prisma.teacher.findUnique({
          where: { userId: envActorUserId },
          select: teacherSelect,
        })
      : null) ??
    (await prisma.teacher.findUnique({
      where: { id: DEFAULT_MOCK_TEACHER_ID },
      select: teacherSelect,
    })) ??
    (await prisma.teacher.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
      select: teacherSelect,
    }));

  if (teacher === null) {
    return null;
  }

  return {
    teacherId: teacher.id,
    userId: teacher.userId,
    fullName: teacher.user.fullName,
    email: teacher.user.email,
    employeeCode: teacher.employeeCode,
    role: teacher.user.role,
  };
}

function buildEmptyDashboardData(
  todayHeaderLabel: string,
  notice: string,
): TeacherDashboardData {
  return {
    teacher: {
      teacherId: DEFAULT_MOCK_TEACHER_ID,
      userId: process.env.MOCK_ACTOR_ID ?? '00000000-0000-4000-8000-000000000001',
      fullName: 'Teacher Preview',
      email: 'teacher@masterclass.co.tz',
      employeeCode: 'TCH-001',
      role: 'TEACHER',
    },
    todayHeaderLabel,
    stats: {
      totalSessionsThisWeek: 0,
      completedToday: 0,
      scheduledToday: 0,
      pendingReports: 0,
      upcomingNext7Days: 0,
    },
    todaySessions: [],
    upcomingSessions: [],
    recentHistory: [],
    dataNotice: notice,
  };
}

async function loadTeacherDashboardData(): Promise<TeacherDashboardData> {
  const windows = getEatDashboardWindows(new Date());

  try {
    const teacher = await resolveCurrentTeacher();
    if (teacher === null) {
      return buildEmptyDashboardData(
        windows.todayHeaderLabel,
        'No active teacher profile found in the database. Seed a Teacher record or set MOCK_TEACHER_ID in .env to view live sessions.',
      );
    }

    const [
      todayRows,
      upcomingRows,
      recentHistoryRows,
      totalSessionsThisWeek,
      pendingReports,
    ] = await Promise.all([
      // 1. Today's sessions (all statuses within today's EAT calendar day)
      prisma.teachingSession.findMany({
        where: {
          teacherId: teacher.teacherId,
          scheduledStart: {
            gte: windows.todayStartUtc,
            lt: windows.todayEndUtc,
          },
        },
        include: sessionInclude,
        orderBy: { scheduledStart: 'asc' },
      }),

      // 2. Upcoming sessions (next 7 days after today, still SCHEDULED)
      prisma.teachingSession.findMany({
        where: {
          teacherId: teacher.teacherId,
          status: 'SCHEDULED',
          scheduledStart: {
            gte: windows.todayEndUtc,
            lt: windows.upcomingEndUtc,
          },
        },
        include: sessionInclude,
        orderBy: { scheduledStart: 'asc' },
      }),

      // 3. Recent history (last 5 COMPLETED or CANCELLED sessions)
      prisma.teachingSession.findMany({
        where: {
          teacherId: teacher.teacherId,
          status: { in: ['COMPLETED', 'CANCELLED'] },
        },
        include: sessionInclude,
        orderBy: [{ updatedAt: 'desc' }, { scheduledStart: 'desc' }],
        take: 5,
      }),

      // 4. Quick stat: total sessions scheduled/held this ISO week (EAT)
      prisma.teachingSession.count({
        where: {
          teacherId: teacher.teacherId,
          scheduledStart: {
            gte: windows.weekStartUtc,
            lt: windows.weekEndUtc,
          },
        },
      }),

      // 5. Quick stat: sessions whose scheduled end has already passed but are still SCHEDULED
      prisma.teachingSession.count({
        where: {
          teacherId: teacher.teacherId,
          status: 'SCHEDULED',
          scheduledEnd: { lte: windows.now },
        },
      }),
    ]);

    const todaySessions = todayRows.map(toDashboardSessionDTO);
    const upcomingSessions = upcomingRows.map(toDashboardSessionDTO);
    const recentHistory = recentHistoryRows.map(toDashboardSessionDTO);

    const completedToday = todaySessions.filter(
      (session) => session.status === 'COMPLETED',
    ).length;
    const scheduledToday = todaySessions.filter(
      (session) => session.status === 'SCHEDULED',
    ).length;

    return {
      teacher,
      todayHeaderLabel: windows.todayHeaderLabel,
      stats: {
        totalSessionsThisWeek,
        completedToday,
        scheduledToday,
        pendingReports,
        upcomingNext7Days: upcomingSessions.length,
      },
      todaySessions,
      upcomingSessions,
      recentHistory,
    };
  } catch (error) {
    console.error('[TeacherDashboardPage] Failed to load dashboard data:', error);
    return buildEmptyDashboardData(
      windows.todayHeaderLabel,
      'Could not connect to PostgreSQL to load live sessions. Verify DATABASE_URL and run Prisma migrations.',
    );
  }
}

export default async function TeacherDashboardPage() {
  const dashboardData = await loadTeacherDashboardData();
  return <TeacherDashboardClient data={dashboardData} />;
}
