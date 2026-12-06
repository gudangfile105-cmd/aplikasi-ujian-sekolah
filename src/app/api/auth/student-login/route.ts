import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { query, withTx } from "@/lib/db";
import { createSession, sessionCookie, hashInternalPassword } from "@/lib/auth";
import {
  normalizeStudentName,
  resolveRombel,
} from "@/lib/student-identity";

export const dynamic = "force-dynamic";

/**
 * Login siswa dengan nama + kelas saja (tanpa NIS/kata sandi).
 *
 * Alur: cari siswa berdasarkan (nama, kelas) — pencocokan tidak membedakan
 * huruf besar/kecil dan spasi ganda. Bila belum ada, buat barisnya secara
 * otomatis dengan nomor peserta otomatis (P-0001, ...). Baris itu langsung
 * tampil di daftar siswa guru kelas tersebut, monitoring, hasil, dan
 * hitungan dashboard.
 *
 * Atomisitas: pencocokan/pembuatan memakai upsert dengan indeks unik
 * (LOWER(name), rombel) di dalam satu transaksi, jadi dua perangkat yang
 * masuk sebagai siswa yang sama pada saat bersamaan tidak pernah membuat
 * dua baris atau memecah jawaban siswa. Akun pengguna internal (username
 * acak, kata sandi acak — tidak pernah ditampilkan) dibuat dan ditautkan
 * di transaksi yang sama, supaya sesi selalu menunjuk ke baris siswa
 * yang sama.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = normalizeStudentName(String(body.name ?? ""));
    if (!name || name.length > 100) {
      return NextResponse.json(
        { error: "Nama wajib diisi (maksimal 100 karakter)." },
        { status: 400 }
      );
    }
    if (!String(body.rombel ?? "").trim()) {
      return NextResponse.json(
        { error: "Kelas wajib dipilih." },
        { status: 400 }
      );
    }
    const known = await query<{ rombel: string }>(
      `SELECT rombel FROM students
       UNION SELECT class_name FROM teacher_classes
       UNION SELECT rombel FROM schedules`
    );
    const rombel = resolveRombel(
      String(body.rombel),
      known.rows.map((r) => r.rombel)
    );

    // Hash akun internal dihitung DI LUAR transaksi: bcrypt cost 10
    // menahan koneksi pool ~150ms — saat 150 siswa masuk bersamaan,
    // 150 hash berurutan membuat antrean koneksi menumpuk sampai
    // timeout. Akun internal memakai hashInternalPassword (cost 4,
    // ~4ms; kata sandinya acak 192-bit yang tak pernah diketik).
    // Dihitung sebelum transaksi supaya tidak pernah menahan koneksi.
    const internalUsername = `siswa-${randomBytes(6).toString("hex")}`;
    const internalPasswordHash = await hashInternalPassword(
      randomBytes(24).toString("hex")
    );

    const { studentId, userId } = await withTx(async (client) => {
      // 1) Upsert atomik: pemenang INSERT, yang kalah mendapat 0 baris
      //    (INSERT yang berkonflik menunggu transaksi pemenang selesai).
      const ins = await client.query<{ id: number }>(
        `INSERT INTO students (user_id, name, nis, rombel)
         VALUES (NULL, $1, 'P-' || LPAD(nextval('student_no_seq')::text, 4, '0'), $2)
         ON CONFLICT (LOWER(name), rombel) DO NOTHING RETURNING id`,
        [name, rombel]
      );
      let studentId: number;
      if (ins.rows[0]) {
        studentId = ins.rows[0].id;
      } else {
        const sel = await client.query<{ id: number }>(
          `SELECT id FROM students
           WHERE LOWER(name) = LOWER($1) AND rombel = $2`,
          [name, rombel]
        );
        if (!sel.rows[0]) {
          throw new Error("Gagal masuk. Coba lagi.");
        }
        studentId = sel.rows[0].id;
      }

      // 2) Pastikan ada akun pengguna tertaut (dibuat saat pertama masuk).
      const cur = await client.query<{ user_id: number | null }>(
        `SELECT user_id FROM students WHERE id = $1`,
        [studentId]
      );
      let userId = cur.rows[0]?.user_id ?? null;
      if (!userId) {
        const u = await client.query<{ id: number }>(
          `INSERT INTO users (name, username, password_hash, role)
           VALUES ($1, $2, $3, 'siswa') RETURNING id`,
          [name, internalUsername, internalPasswordHash]
        );
        userId = u.rows[0].id;
        await client.query(
          `UPDATE students SET user_id = $1 WHERE id = $2`,
          [userId, studentId]
        );
      }
      return { studentId, userId };
    });

    const locked = await query<{ locked: boolean }>(
      `SELECT locked FROM users WHERE id = $1`,
      [userId]
    );
    if (locked.rows[0]?.locked) {
      return NextResponse.json(
        { error: "Akun dikunci oleh pengawas. Hubungi admin." },
        { status: 403 }
      );
    }

    const token = await createSession(userId);
    const res = NextResponse.json({
      ok: true,
      user: { id: userId, name, role: "siswa" },
      student: { id: studentId, name, rombel },
    });
    res.cookies.set(sessionCookie(token));
    return res;
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
