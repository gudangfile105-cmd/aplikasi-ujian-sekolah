import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { resetFinishedAttempt } from "@/lib/attempt-reset";

export const dynamic = "force-dynamic";

/**
 * POST /api/attempts/[id]/reset — reset ujian siswa (ADMIN SAJA).
 * Menghapus satu attempt yang sudah selesai beserta jawaban dan nilainya,
 * supaya siswa bisa mengerjakan paket itu lagi dari awal.
 * Guru yang mencoba akan ditolak 403 — guru hanya bisa meminta admin.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const me = await requireUser(["admin"]);
  if (me instanceof Response) return me;
  const { id } = await params;
  const result = await resetFinishedAttempt(query, me, Number(id));
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, reset: result.reset });
}
