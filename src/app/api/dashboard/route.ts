import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { canSeePackage, visibleClasses } from "@/lib/scope";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await requireUser();
  if (me instanceof Response) return me;
  const classes = await visibleClasses(me);

  const students = await query<{ n: string }>(
    me.role === "admin"
      ? `SELECT COUNT(*)::int AS n FROM students`
      : `SELECT COUNT(*)::int AS n FROM students WHERE rombel = ANY($1)`,
    me.role === "admin" ? [] : [classes]
  );

  const pkgs = await query<{ owner_id: number | null }>(
    `SELECT owner_id FROM packages`
  );
  const packageCount = pkgs.rows.filter((p) => canSeePackage(me, p)).length;

  const schedules = await query<{ n: string }>(
    me.role === "admin"
      ? `SELECT COUNT(*)::int AS n FROM schedules`
      : me.role === "guru"
        ? `SELECT COUNT(*)::int AS n FROM schedules WHERE rombel = ANY($1)`
        : `SELECT COUNT(*)::int AS n FROM schedules WHERE rombel = $1 AND status = 'active'`,
    me.role === "admin" ? [] : me.role === "guru" ? [classes] : [me.rombel]
  );

  const finished = await query<{ n: string; avg: string | null }>(
    me.role === "admin"
      ? `SELECT COUNT(*)::int AS n, AVG(score)::numeric(10,2) AS avg FROM attempts WHERE status = 'finished'`
      : me.role === "guru"
        ? `SELECT COUNT(*)::int AS n, AVG(a.score)::numeric(10,2) AS avg
           FROM attempts a JOIN students s ON s.id = a.student_id
           WHERE a.status = 'finished' AND s.rombel = ANY($1)`
        : `SELECT COUNT(*)::int AS n, AVG(a.score)::numeric(10,2) AS avg
           FROM attempts a JOIN students s ON s.id = a.student_id
           WHERE a.status = 'finished' AND s.id = $1`,
    me.role === "admin" ? [] : me.role === "guru" ? [classes] : [me.studentId]
  );

  const recent = await query<{
    id: number;
    student_name: string;
    rombel: string;
    schedule_title: string;
    status: string;
    score: number | null;
    started_at: string;
  }>(
    me.role === "admin"
      ? `SELECT a.id, s.name AS student_name, s.rombel, sc.title AS schedule_title,
              a.status, a.score, a.started_at
         FROM attempts a JOIN students s ON s.id = a.student_id
         JOIN schedules sc ON sc.id = a.schedule_id
         ORDER BY a.started_at DESC LIMIT 8`
      : me.role === "guru"
        ? `SELECT a.id, s.name AS student_name, s.rombel, sc.title AS schedule_title,
                a.status, a.score, a.started_at
           FROM attempts a JOIN students s ON s.id = a.student_id
           JOIN schedules sc ON sc.id = a.schedule_id
           WHERE s.rombel = ANY($1)
           ORDER BY a.started_at DESC LIMIT 8`
        : `SELECT a.id, s.name AS student_name, s.rombel, sc.title AS schedule_title,
                a.status, a.score, a.started_at
           FROM attempts a JOIN students s ON s.id = a.student_id
           JOIN schedules sc ON sc.id = a.schedule_id
           WHERE s.id = $1
           ORDER BY a.started_at DESC LIMIT 8`,
    me.role === "admin" ? [] : me.role === "guru" ? [classes] : [me.studentId]
  );

  return NextResponse.json({
    studentCount: Number(students.rows[0]?.n ?? 0),
    packageCount,
    scheduleCount: Number(schedules.rows[0]?.n ?? 0),
    finishedCount: Number(finished.rows[0]?.n ?? 0),
    avgScore: finished.rows[0]?.avg ? Number(finished.rows[0].avg) : null,
    recentAttempts: recent.rows,
    classes,
  });
}
