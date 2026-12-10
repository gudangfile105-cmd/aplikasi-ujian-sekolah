/**
 * Jenis soal + validasi draf soal (dipakai server dan dibagikan ke pemutar ujian).
 * Modul ini murni (tanpa dependensi) supaya bisa diuji tanpa database.
 */
import { normalizeMathText } from "./math-text";

export type QuestionType =
  | "pilihan_ganda"
  | "pilihan_ganda_kompleks"
  | "benar_salah"
  | "isian"
  | "uraian";

export const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: "pilihan_ganda", label: "Pilihan Ganda" },
  { value: "pilihan_ganda_kompleks", label: "Pilihan Ganda Kompleks" },
  { value: "benar_salah", label: "Benar / Salah" },
  { value: "isian", label: "Isian" },
  { value: "uraian", label: "Uraian" },
];

/** Batas total soal per sekali generate (juga dipakai form di client). */
export const MAX_GENERATE_TOTAL = 40;

/** Batas soal per jenis dalam sekali generate (total tetap dibatasi MAX_GENERATE_TOTAL). */
export const MAX_GENERATE_PER_TYPE = 20;

/** Tingkat kesulitan soal hasil generate AI. */
export const DIFFICULTIES = ["mudah", "sedang", "sulit"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export function isDifficulty(v: unknown): v is Difficulty {
  return (
    typeof v === "string" &&
    (DIFFICULTIES as readonly string[]).includes(v)
  );
}

export function typeLabel(t: string): string {
  return QUESTION_TYPES.find((x) => x.value === t)?.label ?? t;
}

export function isQuestionType(v: unknown): v is QuestionType {
  return (
    typeof v === "string" &&
    (QUESTION_TYPES as { value: string }[]).some((x) => x.value === v)
  );
}

/** Draf soal hasil generate AI (atau edit manual) sebelum disimpan ke paket. */
export interface DraftQuestion {
  type: QuestionType;
  question_text: string;
  /** Pilihan jawaban (pilihan ganda / kompleks / benar-salah). Kosong untuk isian & uraian. */
  options: string[];
  /** Kunci jawaban tunggal (pilihan ganda, benar-salah). Null untuk jenis lain. */
  correct_index: number | null;
  /** Indeks jawaban benar (pilihan ganda kompleks, minimal 2). */
  correct_indexes?: number[];
  /** Nilai benar (benar-salah). */
  correct_value?: boolean;
  /** Jawaban yang diharapkan (isian). */
  expected_answer?: string;
  /** Jawaban lain yang juga diterima (isian, opsional). */
  alternatives?: string[];
  /** Jawaban model (uraian). */
  model_answer?: string;
  /** Panduan penskoran (uraian, opsional). */
  scoring_guide?: string;
  weight: number;
}

export type ValidateResult =
  | { ok: true; draft: DraftQuestion }
  | { ok: false; error: string };

const BLANK_MARKERS = ["___", "……", "......", "[...]", "…"];

function hasBlankMarker(text: string): boolean {
  return BLANK_MARKERS.some((m) => text.includes(m));
}

function asNonEmptyString(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t : null;
}

function asStringArray(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const o of v) {
    const s = asNonEmptyString(o);
    if (s === null) return null;
    out.push(s);
  }
  return out;
}

/**
 * Validasi ketat satu draf soal. Mengembalikan draf yang sudah dinormalisasi
 * (teks dipangkas, opsi dibersihkan) atau pesan kesalahan berbahasa Indonesia.
 */
export function validateDraft(input: unknown): ValidateResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Draf soal harus berupa objek." };
  }
  const d = input as Record<string, unknown>;
  if (!isQuestionType(d.type)) {
    return { ok: false, error: "Jenis soal tidak dikenal." };
  }
  const type = d.type as QuestionType;
  // Normalisasi simbol matematika dulu (pecahan "1/2" -> \frac{1}{2},
  // "12 x 3" -> "12 × 3", dst.) — tanggal dan URL dilindungi.
  const text = asNonEmptyString(
    typeof d.question_text === "string"
      ? normalizeMathText(d.question_text)
      : ""
  );
  if (!text) return { ok: false, error: "Teks soal wajib diisi." };
  if (text.length > 2000) {
    return { ok: false, error: "Teks soal terlalu panjang (maks. 2000 karakter)." };
  }
  const weightRaw = d.weight === undefined ? 1 : Number(d.weight);
  const weight =
    Number.isFinite(weightRaw) && weightRaw > 0 && weightRaw <= 100
      ? weightRaw
      : 1;

  if (type === "pilihan_ganda") {
    const options = asStringArray(d.options)?.map(normalizeMathText);
    if (!options || options.length !== 4) {
      return {
        ok: false,
        error: "Pilihan ganda wajib memiliki tepat 4 pilihan jawaban.",
      };
    }
    const ci = Number(d.correct_index);
    if (!Number.isInteger(ci) || ci < 0 || ci > 3) {
      return {
        ok: false,
        error: "Pilihan ganda wajib memiliki tepat 1 kunci jawaban.",
      };
    }
    return {
      ok: true,
      draft: { type, question_text: text, options, correct_index: ci, weight },
    };
  }

  if (type === "pilihan_ganda_kompleks") {
    const options = asStringArray(d.options)?.map(normalizeMathText);
    if (!options || options.length < 4) {
      return {
        ok: false,
        error: "Pilihan ganda kompleks wajib memiliki minimal 4 pilihan jawaban.",
      };
    }
    const cis = Array.isArray(d.correct_indexes)
      ? d.correct_indexes.map((x) => Number(x))
      : [];
    const uniq = [...new Set(cis)];
    if (
      uniq.length < 2 ||
      uniq.some((x) => !Number.isInteger(x) || x < 0 || x >= options.length)
    ) {
      return {
        ok: false,
        error:
          "Pilihan ganda kompleks wajib memiliki minimal 2 kunci jawaban yang valid.",
      };
    }
    return {
      ok: true,
      draft: {
        type,
        question_text: text,
        options,
        correct_index: null,
        correct_indexes: uniq.sort((a, b) => a - b),
        weight,
      },
    };
  }

  if (type === "benar_salah") {
    if (typeof d.correct_value !== "boolean") {
      return {
        ok: false,
        error: "Pernyataan benar/salah wajib memiliki nilai benar atau salah.",
      };
    }
    return {
      ok: true,
      draft: {
        type,
        question_text: text,
        options: ["Benar", "Salah"],
        correct_index: d.correct_value ? 0 : 1,
        correct_value: d.correct_value,
        weight,
      },
    };
  }

  if (type === "isian") {
    const expected = asNonEmptyString(
      typeof d.expected_answer === "string"
        ? normalizeMathText(d.expected_answer)
        : ""
    );
    if (!expected) {
      return {
        ok: false,
        error: "Soal isian wajib memiliki jawaban yang diharapkan.",
      };
    }
    const alternatives = Array.isArray(d.alternatives)
      ? d.alternatives
          .map((a) => asNonEmptyString(typeof a === "string" ? normalizeMathText(a) : ""))
          .filter((a): a is string => a !== null)
      : [];
    // Normalisasi: pastikan ada penanda titik-titik untuk jawaban.
    const question_text = hasBlankMarker(text) ? text : `${text} ___`;
    return {
      ok: true,
      draft: {
        type,
        question_text,
        options: [],
        correct_index: null,
        expected_answer: expected,
        alternatives,
        weight,
      },
    };
  }

  // uraian
  const model = asNonEmptyString(
    typeof d.model_answer === "string" ? normalizeMathText(d.model_answer) : ""
  );
  if (!model) {
    return {
      ok: false,
      error: "Soal uraian wajib memiliki jawaban model.",
    };
  }
  const guideRaw = asNonEmptyString(d.scoring_guide);
  const guide = guideRaw ? normalizeMathText(guideRaw) : undefined;
  return {
    ok: true,
    draft: {
      type,
      question_text: text,
      options: [],
      correct_index: null,
      model_answer: model,
      scoring_guide: guide,
      weight,
    },
  };
}

/** Baris yang disimpan ke tabel questions. */
export interface QuestionRowData {
  type: QuestionType;
  question_text: string;
  options: string[];
  correct_index: number;
  answer: Record<string, unknown> | null;
}

/** Petakan draf tervalidasi ke kolom tabel questions. */
export function draftToRow(draft: DraftQuestion): QuestionRowData {
  switch (draft.type) {
    case "pilihan_ganda":
      return {
        type: draft.type,
        question_text: draft.question_text,
        options: draft.options,
        correct_index: draft.correct_index ?? 0,
        answer: null,
      };
    case "pilihan_ganda_kompleks":
      return {
        type: draft.type,
        question_text: draft.question_text,
        options: draft.options,
        correct_index: draft.correct_indexes?.[0] ?? 0,
        answer: { correct_indexes: draft.correct_indexes ?? [] },
      };
    case "benar_salah":
      return {
        type: draft.type,
        question_text: draft.question_text,
        options: ["Benar", "Salah"],
        correct_index: draft.correct_value ? 0 : 1,
        answer: { value: draft.correct_value ?? false },
      };
    case "isian":
      return {
        type: draft.type,
        question_text: draft.question_text,
        options: [],
        correct_index: 0,
        answer: {
          expected: draft.expected_answer ?? "",
          alternatives: draft.alternatives ?? [],
        },
      };
    case "uraian":
      return {
        type: draft.type,
        question_text: draft.question_text,
        options: [],
        correct_index: 0,
        answer: {
          model_answer: draft.model_answer ?? "",
          scoring_guide: draft.scoring_guide ?? "",
        },
      };
  }
}

/** Petakan baris tabel questions kembali ke bentuk draf (untuk tampilan/edit). */
export function rowToDraft(row: {
  type?: string | null;
  question_text: string;
  options: string[] | null;
  correct_index: number | null;
  answer?: Record<string, unknown> | null;
  weight?: number | string;
}): DraftQuestion {
  const type: QuestionType = isQuestionType(row.type)
    ? row.type
    : "pilihan_ganda";
  const options = Array.isArray(row.options) ? row.options : [];
  const answer = row.answer ?? {};
  const weight = Number(row.weight) || 1;
  const base = { question_text: row.question_text, options, weight };
  switch (type) {
    case "pilihan_ganda":
      return { ...base, type, correct_index: row.correct_index ?? 0 };
    case "pilihan_ganda_kompleks": {
      const cis = Array.isArray(answer.correct_indexes)
        ? (answer.correct_indexes as unknown[])
            .map((x) => Number(x))
            .filter((x) => Number.isInteger(x))
        : [row.correct_index ?? 0];
      return { ...base, type, correct_index: null, correct_indexes: cis };
    }
    case "benar_salah":
      return {
        ...base,
        type,
        correct_index: row.correct_index ?? 0,
        correct_value:
          typeof answer.value === "boolean"
            ? answer.value
            : (row.correct_index ?? 0) === 0,
      };
    case "isian":
      return {
        ...base,
        type,
        correct_index: null,
        expected_answer: String(answer.expected ?? ""),
        alternatives: Array.isArray(answer.alternatives)
          ? (answer.alternatives as unknown[]).map((a) => String(a))
          : [],
      };
    case "uraian":
      return {
        ...base,
        type,
        correct_index: null,
        model_answer: String(answer.model_answer ?? ""),
        scoring_guide: String(answer.scoring_guide ?? ""),
      };
  }
}

/** Normalisasi jawaban teks (isian): huruf kecil, spasi dirapikan. */
export function normalizeTextAnswer(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Kredit jawaban siswa untuk soal ini (0–1) — dipakai penilaian otomatis.
 * - pilihan ganda / benar-salah: 1 bila tepat, 0 bila salah.
 * - pilihan ganda kompleks: kredit sebagian — (jawaban benar yang dipilih
 *   − pilihan salah yang dipilih) / jumlah kunci jawaban, minimal 0.
 *   Contoh: kunci {A,B}, siswa memilih {A} → 0,5; memilih {A,B} → 1;
 *   memilih {A,C} → 0.
 * - isian: 1 bila cocok (tidak peka huruf besar/kecil dan spasi).
 * - uraian: selalu 0 di sini — dinilai manual oleh guru.
 */
export function scoreAnswer(
  q: {
    type?: string | null;
    correct_index: number | null;
    answer?: Record<string, unknown> | null;
  },
  answer: unknown
): number {
  const type: QuestionType = isQuestionType(q.type) ? q.type : "pilihan_ganda";
  const ans = q.answer ?? {};
  switch (type) {
    case "pilihan_ganda":
    case "benar_salah":
      return typeof answer === "number" && answer === (q.correct_index ?? -1)
        ? 1
        : 0;
    case "pilihan_ganda_kompleks": {
      if (!Array.isArray(answer)) return 0;
      const want = Array.isArray(ans.correct_indexes)
        ? (ans.correct_indexes as unknown[]).map((x) => Number(x))
        : [q.correct_index ?? 0];
      if (want.length === 0) return 0;
      const got = new Set(answer.map((x) => Number(x)));
      const wantSet = new Set(want);
      let hits = 0;
      let falsePositives = 0;
      for (const v of got) {
        if (wantSet.has(v)) hits += 1;
        else falsePositives += 1;
      }
      return Math.max(0, (hits - falsePositives) / want.length);
    }
    case "isian": {
      if (typeof answer !== "string") return 0;
      // Siswa boleh mengetik "1/2" — normalisasi dulu ke \frac{1}{2}
      // supaya cocok dengan kunci yang sudah dinormalisasi.
      const norm = normalizeTextAnswer(normalizeMathText(answer));
      if (!norm) return 0;
      const candidates = [
        String(ans.expected ?? ""),
        ...((Array.isArray(ans.alternatives)
          ? ans.alternatives
          : []) as unknown[]).map((a) => String(a)),
      ].map((c) => normalizeTextAnswer(normalizeMathText(c)));
      return candidates.includes(norm) ? 1 : 0;
    }
    case "uraian":
      return 0;
  }
}

/**
 * Apakah jawaban siswa benar penuh untuk soal ini (penilaian otomatis).
 * Uraian tidak pernah dinilai otomatis (selalu false — perlu dinilai manual).
 */
export function isAnswerCorrect(
  q: {
    type?: string | null;
    correct_index: number | null;
    answer?: Record<string, unknown> | null;
  },
  answer: unknown
): boolean {
  return scoreAnswer(q, answer) === 1;
}
