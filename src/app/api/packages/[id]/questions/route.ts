import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { canEditPackage, canSeePackage } from "@/lib/scope";
import { validateDraft, draftToRow } from "@/lib/question-types";
import { normalizeMathText } from "@/lib/math-text";

export const dynamic = "force-dynamic";

async function loadPackage(id: string) {
  const r = await query<{ id: number; owner_id: number | null }>(
    `SELECT id, owner_id FROM packages WHERE id = $1`,
    [id]
  );
  return r.rows[0] ?? null;
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const me = await requireUser(["admin", "guru"]);
  if (me instanceof Response) return me;
  const { id } = await params;
  const p = await loadPackage(id);
  if (!p) return NextResponse.json({ error: "Paket tidak ditemukan." }, { status: 404 });
  if (!canSeePackage(me, p)) {
    return NextResponse.json(
      { error: "Paket ini milik guru lain dan tidak dapat dibuka." },
      { status: 403 }
    );
  }
  const r = await query<{
    id: number;
    question_text: string;
    options: string[];
    correct_index: number;
    weight: number;
    image_url: string | null;
    sort_order: number;
    type: string;
    answer: Record<string, unknown> | null;
  }>(
    `SELECT id, question_text, options, correct_index, weight, image_url, sort_order,
            type, answer
     FROM questions WHERE package_id = $1 ORDER BY sort_order, id`,
    [id]
  );
  // Kanonisasi simbol di batas kirim: soal lama yang tersimpan sebelum
  // perbaikan ikut terkirim sebagai \frac kanonis (lihat exam/start).
  const questions = r.rows.map((q) => ({
    ...q,
    question_text: normalizeMathText(q.question_text),
    options: Array.isArray(q.options)
      ? q.options.map((o: string) => normalizeMathText(o))
      : q.options,
  }));
  return NextResponse.json({ questions });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const me = await requireUser(["admin", "guru"]);
  if (me instanceof Response) return me;
  const { id } = await params;
  const p = await loadPackage(id);
  if (!p) return NextResponse.json({ error: "Paket tidak ditemukan." }, { status: 404 });
  if (!canEditPackage(me, p)) {
    return NextResponse.json(
      {
        error:
          p.owner_id === null
            ? "Paket bersama hanya dapat diubah oleh admin."
            : "Paket ini bukan milik Anda dan tidak dapat diubah.",
      },
      { status: 403 }
    );
  }
  const body = await req.json();
  const weight = Number(body.weight ?? 1) || 1;
  const imageUrl = String(body.image_url ?? "").trim() || null;
  // Bentuk draf lengkap (dengan jenis soal) divalidasi per jenis; tanpa
  // field `type` dipakai jalur lama (pilihan ganda biasa).
  let rowData: {
    type: string;
    question_text: string;
    options: string[];
    correct_index: number;
    answer: Record<string, unknown> | null;
  };
  if (typeof body.type === "string" && body.type) {
    const v = validateDraft({ ...body, weight });
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    rowData = draftToRow(v.draft);
  } else {
    const text = String(body.question_text ?? "").trim();
    const options: string[] = Array.isArray(body.options)
      ? body.options.map((o: unknown) => String(o ?? "").trim())
      : [];
    const correct = Number(body.correct_index);
    if (!text || options.length < 2 || options.some((o) => !o)) {
      return NextResponse.json(
        { error: "Soal dan minimal 2 pilihan jawaban wajib diisi." },
        { status: 400 }
      );
    }
    if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) {
      return NextResponse.json({ error: "Kunci jawaban tidak valid." }, { status: 400 });
    }
    rowData = {
      type: "pilihan_ganda",
      question_text: text,
      options,
      correct_index: correct,
      answer: null,
    };
  }
  const max = await query<{ m: number | null }>(
    `SELECT MAX(sort_order) AS m FROM questions WHERE package_id = $1`,
    [id]
  );
  const r = await query<{ id: number }>(
    `INSERT INTO questions (package_id, question_text, options, correct_index, weight, image_url, sort_order, type, answer)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [
      id,
      rowData.question_text,
      JSON.stringify(rowData.options),
      rowData.correct_index,
      weight,
      imageUrl,
      (max.rows[0]?.m ?? 0) + 1,
      rowData.type,
      rowData.answer ? JSON.stringify(rowData.answer) : null,
    ]
  );
  return NextResponse.json({ ok: true, id: r.rows[0].id });
}
