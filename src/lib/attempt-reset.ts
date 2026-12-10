/**
 * Reset ujian siswa (admin saja) — modul dengan query yang bisa diganti
 * supaya logikanya bisa diuji tanpa database.
 *
 * Reset menghapus SATU attempt yang sudah selesai beserta jawaban dan
 * nilainya, untuk paket/jadwal itu saja, supaya siswa bisa mengerjakan
 * lagi dari awal. Tidak pernah menyentuh siswa lain, paket lain, atau
 * attempt yang sedang berjalan.
 *
 * Kenapa hapus baris (bukan ubah status)? Kunci satu-kali-ujian di
 * /api/exam/start menolak paket yang sudah selesai dan indeks unik
 * idx_attempts_one_finished melarang dua nilai selesai per jadwal —
 * dengan baris yang sudah selesai dihapus, start membuat attempt baru
 * yang bersih dan daftar jadwal kembali menandai paket itu belum selesai.
 * Log pelanggaran ikut terhapus karena violation_logs memakai
 * ON DELETE CASCADE ke attempts.
 */
import type { SessionUser } from "./auth";

export type QueryFn = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[]
) => Promise<{ rows: T[]; rowCount: number | null }>;

export interface ResetAttemptInfo {
  id: number;
  student_name: string;
  rombel: string;
  schedule_title: string;
  package_title: string;
  score: number | null;
}

export type ResetAttemptResult =
  | { ok: true; reset: ResetAttemptInfo }
  | { ok: false; status: number; error: string };

export async function resetFinishedAttempt(
  queryFn: QueryFn,
  user: Pick<SessionUser, "role">,
  attemptId: number
): Promise<ResetAttemptResult> {
  if (user.role !== "admin") {
    return {
      ok: false,
      status: 403,
      error: "Hanya admin yang boleh mereset ujian. Guru bisa meminta admin untuk mereset.",
    };
  }
  if (!Number.isInteger(attemptId) || attemptId <= 0) {
    return { ok: false, status: 400, error: "Attempt tidak valid." };
  }
  const a = await queryFn<{
    id: number;
    student_id: number;
    schedule_id: number;
    package_id: number;
    status: string;
    student_name: string;
    rombel: string;
    schedule_title: string;
    package_title: string;
    score: number | null;
  }>(
    `SELECT a.id, a.student_id, a.schedule_id, sc.package_id, a.status,
            s.name AS student_name, s.rombel, sc.title AS schedule_title,
            p.title AS package_title, a.score
     FROM attempts a
     JOIN students s ON s.id = a.student_id
     JOIN schedules sc ON sc.id = a.schedule_id
     JOIN packages p ON p.id = sc.package_id
     WHERE a.id = $1`,
    [attemptId]
  );
  const att = a.rows[0];
  if (!att) {
    return { ok: false, status: 404, error: "Attempt tidak ditemukan." };
  }
  if (att.status !== "finished") {
    return {
      ok: false,
      status: 400,
      error: "Hanya ujian yang sudah selesai yang bisa direset.",
    };
  }
  // Jangan reset bila siswa masih punya attempt yang sedang berjalan
  // untuk paket yang sama — kalau tidak, start akan melanjutkan attempt
  // lama itu, bukan mulai lagi dari awal.
  const active = await queryFn<{ id: number }>(
    `SELECT a.id FROM attempts a
     JOIN schedules sc ON sc.id = a.schedule_id
     WHERE a.student_id = $1 AND sc.package_id = $2 AND a.status = 'in_progress'
     LIMIT 1`,
    [att.student_id, att.package_id]
  );
  if (active.rows.length > 0) {
    return {
      ok: false,
      status: 400,
      error: "Siswa masih punya ujian yang sedang berjalan untuk paket ini. Selesaikan atau tunggu dulu sebelum mereset.",
    };
  }
  const del = await queryFn(
    `DELETE FROM attempts WHERE id = $1 AND status = 'finished'`,
    [attemptId]
  );
  if ((del.rowCount ?? 0) === 0) {
    return {
      ok: false,
      status: 400,
      error: "Attempt sudah tidak ada atau sudah direset.",
    };
  }
  return {
    ok: true,
    reset: {
      id: att.id,
      student_name: att.student_name,
      rombel: att.rombel,
      schedule_title: att.schedule_title,
      package_title: att.package_title,
      score: att.score,
    },
  };
}
