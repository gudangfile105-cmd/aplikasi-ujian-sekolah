import { NextResponse } from "next/server";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Daftar kelas yang dikenal sistem (dari data siswa, penugasan guru, dan
 * jadwal). Publik — dipakai dropdown kelas di halaman login siswa.
 * Siswa tetap boleh mengetik kelas baru bila kelasnya belum terdaftar.
 */
export async function GET() {
  try {
    const r = await query<{ rombel: string }>(
      `SELECT rombel FROM students
       UNION SELECT class_name FROM teacher_classes
       UNION SELECT rombel FROM schedules
       ORDER BY rombel`
    );
    return NextResponse.json({ classes: r.rows.map((x) => x.rombel) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
