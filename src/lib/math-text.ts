/**
 * Simbol matematika yang benar — modul murni (tanpa dependensi/React).
 *
 * Maksud Este (2026-12-10): pecahan harus memakai GARIS PER ASLI
 * (pembilang di atas garis, penyebut di bawah), BUKAN garis miring
 * "1/2" atau "3/4". Begitu juga simbol lain: perkalian × (bukan huruf
 * x atau *), pembagian ÷ (bukan / atau :), pengurangan − (bukan -).
 *
 * Dua lapis pertahanan:
 * 1. Prompt AI WAJIB menulis pecahan sebagai \frac{a}{b} dan simbol
 *    yang benar (lihat buildAiPrompt di ai-generate.ts).
 * 2. Bila AI tetap menulis "1/2" dengan garis miring, normalisasi di
 *    sini mengubahnya menjadi \frac{1}{2} saat draf divalidasi/disimpan
 *    (validateDraft) — jadi soal yang masuk ke bank soal selalu memakai
 *    simbol yang benar. Tanggal (7/12/2026), URL, dan tanggal ISO
 *    (2026-12-10) dilindungi dan TIDAK diubah.
 */

export interface MathSegment {
  /** "text" = teks biasa; "frac" = pecahan bertingkat. */
  kind: "text" | "frac";
  text: string;
  num?: string;
  den?: string;
}

/** Pola yang dilindungi dari normalisasi: URL dan tanggal. */
const PROTECTED =
  /(https?:\/\/[^\s]+|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{1,2}-\d{1,2})/g;

/** Normalisasi simbol pada satu ruas teks yang TIDAK dilindungi. */
function normalizeSegment(s: string): string {
  let out = s;
  // Pecahan campuran dulu: "1 1/2" -> "1\frac{1}{2}".
  out = out.replace(
    /(\d+)\s+(\d{1,3})\s*\/\s*(\d{1,3})/g,
    (_, w: string, a: string, b: string) => `${w}\\frac{${a}}{${b}}`
  );
  // Pecahan sederhana: "3/4" -> "\frac{3}{4}". Hanya angka/angka,
  // bukan bagian dari kata atau URL (URL sudah dilindungi di luar).
  out = out.replace(
    /(?<![\w/])(\d{1,3})\s*\/\s*(\d{1,3})(?![\w/])/g,
    (_, a: string, b: string) => `\\frac{${a}}{${b}}`
  );
  // Perkalian: "12 x 3", "12 * 3" -> "12 × 3" (hanya antar angka).
  out = out.replace(/(\d)\s*(?:x|\*|✕)\s*(?=\d)/g, "$1 × ");
  // Pembagian dengan titik dua: "24 : 4" -> "24 ÷ 4".
  out = out.replace(/(\d)\s*:\s*(?=\d)/g, "$1 ÷ ");
  // Pengurangan: "5 - 2" / "5-2" -> "5 − 2" (tanda minus, bukan hubung).
  out = out.replace(/(\d)\s*-\s*(\d)/g, "$1 − $2");
  // Tanda minus di awal bilangan: "-5" -> "−5" (bukan di tanggal ISO,
  // yang sudah dilindungi).
  out = out.replace(/(^|[\s(])-\s*(?=\d)/g, "$1−");
  // Perbandingan dan lain-lain.
  out = out.replace(/<=/g, "≤").replace(/>=/g, "≥").replace(/!=/g, "≠");
  // Akar: "sqrt(9)" -> "√(9)".
  out = out.replace(/sqrt\s*\(/gi, "√(");
  return out;
}

/**
 * Normalisasi semua simbol matematika dalam satu teks.
 * URL dan tanggal dibiarkan apa adanya.
 */
export function normalizeMathText(input: string): string {
  if (!input) return input;
  const parts = input.split(PROTECTED);
  return parts
    .map((p) => {
      if (!p) return p;
      // Bagian yang cocok pola PROTECTED dibiarkan; sisanya dinormalisasi.
      // split() menyertakan pemisah yang cocok di hasil, jadi kenali
      // dengan menguji ulang pola tanpa flag global.
      if (/^(https?:\/\/|\d{1,2}\/\d{1,2}\/\d{2,4}$|\d{4}-\d{1,2}-\d{1,2}$)/.test(p)) return p;
      return normalizeSegment(p);
    })
    .join("");
}

/** Apakah teks masih mengandung pecahan garis miring "angka/angka"? */
export function containsSlashFraction(input: string): boolean {
  if (!input) return false;
  const stripped = input
    .replace(/https?:\/\/[^\s]+/g, "")
    .replace(/\d{1,2}\/\d{1,2}\/\d{2,4}/g, "");
  return /(?<![\w/])\d{1,3}\s*\/\s*\d{1,3}(?![\w/])/.test(stripped);
}

/**
 * Pecah teks menjadi segmen teks biasa dan pecahan \frac{a}{b}.
 * Mendukung \frac{1}{2} dan \frac12 (satu digit). Pecahan di dalam
 * pembilang/penyebut bertingkat tidak didukung — cukup untuk soal SD.
 */
export function parseMathSegments(input: string): MathSegment[] {
  const out: MathSegment[] = [];
  const re = /\\frac\{([^{}]+)\}\{([^{}]+)\}|\\frac(\d)(\d)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input)) !== null) {
    if (m.index > last) out.push({ kind: "text", text: input.slice(last, m.index) });
    const num = m[1] ?? m[3] ?? "";
    const den = m[2] ?? m[4] ?? "";
    out.push({ kind: "frac", text: m[0], num, den });
    last = m.index + m[0].length;
  }
  if (last < input.length) out.push({ kind: "text", text: input.slice(last) });
  if (out.length === 0) out.push({ kind: "text", text: input });
  return out;
}
