import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { createSession, sessionCookie, verifyPassword } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { username, password } = await req.json();
    if (!username || !password) {
      return NextResponse.json(
        { error: "Username dan kata sandi wajib diisi." },
        { status: 400 }
      );
    }
    const r = await query<{
      id: number;
      name: string;
      username: string;
      role: string;
      locked: boolean;
      password_hash: string;
    }>(`SELECT id, name, username, role, locked, password_hash FROM users WHERE username = $1`, [
      String(username).trim(),
    ]);
    const u = r.rows[0];
    if (!u || !(await verifyPassword(String(password), u.password_hash))) {
      return NextResponse.json(
        { error: "Username atau kata sandi salah." },
        { status: 401 }
      );
    }
    if (u.role === "siswa") {
      // Siswa tidak lagi masuk dengan NIS/kata sandi — pakai nama + kelas
      // di halaman login siswa.
      return NextResponse.json(
        { error: "Siswa masuk dengan nama dan kelas (tab Siswa)." },
        { status: 400 }
      );
    }
    if (u.locked) {
      return NextResponse.json(
        { error: "Akun dikunci oleh pengawas. Hubungi admin." },
        { status: 403 }
      );
    }
    const token = await createSession(u.id);
    const res = NextResponse.json({
      ok: true,
      user: { id: u.id, name: u.name, username: u.username, role: u.role },
    });
    res.cookies.set(sessionCookie(token));
    return res;
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
