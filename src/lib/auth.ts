import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { query } from "./db";

export type Role = "admin" | "guru" | "siswa";

export interface SessionUser {
  id: number;
  name: string;
  username: string;
  role: Role;
  locked: boolean;
  rombel?: string | null; // untuk siswa
  studentId?: number | null; // untuk siswa
  classes?: string[]; // untuk guru
}

const COOKIE = "cbt_session";
const SESSION_DAYS = 7;

export async function hashPassword(pw: string): Promise<string> {
  return bcrypt.hash(pw, 10);
}

export async function verifyPassword(
  pw: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(pw, hash);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: number): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await query(
    `INSERT INTO sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '${SESSION_DAYS} days')`,
    [userId, hashToken(token)]
  );
  return token;
}

export async function destroySession(token: string): Promise<void> {
  await query(`DELETE FROM sessions WHERE token_hash = $1`, [hashToken(token)]);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  const res = await query<{
    id: number;
    name: string;
    username: string;
    role: Role;
    locked: boolean;
  }>(
    `SELECT u.id, u.name, u.username, u.role, u.locked
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [hashToken(token)]
  );
  const u = res.rows[0];
  if (!u) return null;
  const user: SessionUser = { ...u };
  if (u.role === "siswa") {
    const s = await query<{ id: number; rombel: string }>(
      `SELECT id, rombel FROM students WHERE user_id = $1`,
      [u.id]
    );
    user.studentId = s.rows[0]?.id ?? null;
    user.rombel = s.rows[0]?.rombel ?? null;
  }
  if (u.role === "guru") {
    const c = await query<{ class_name: string }>(
      `SELECT class_name FROM teacher_classes WHERE user_id = $1 ORDER BY class_name`,
      [u.id]
    );
    user.classes = c.rows.map((r) => r.class_name);
  }
  return user;
}

export function sessionCookie(token: string) {
  return {
    name: COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
    secure: process.env.NODE_ENV === "production",
  };
}

export function clearSessionCookie() {
  return {
    name: COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}

/** Mengembalikan user atau Response 401/403. */
export async function requireUser(
  roles?: Role[]
): Promise<SessionUser | Response> {
  const user = await getSessionUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (roles && !roles.includes(user.role)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  return user;
}
