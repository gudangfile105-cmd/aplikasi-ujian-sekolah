// Uji v1 — simbol matematika + reset ujian (2026-12-10, permintaan Este).
// Mock, tanpa kunci API / DB sungguhan. Jalankan:
//   ~/workspace/aplikasi-ujian-sekolah-v2-deploy/node_modules/.bin/tsx tests/test-v1-simbol-reset.mts
// (a) normalisasi pecahan/simbol + perlindungan tanggal/URL;
// (b) prompt AI mewajibkan \frac dan melarang garis miring;
// (c) validateDraft menormalisasi soal + jawaban isian, dan jawaban isian
//     "1/2" dari siswa tetap dinilai benar;
// (d) reset attempt: admin OK (hanya attempt itu yang terhapus), guru 403,
//     tidak ditemukan 404, in_progress 400, ada in_progress lain di paket
//     yang sama 400, dan setelah reset tidak ada lagi attempt selesai
//     untuk siswa+paket itu (siswa bisa mulai lagi dari awal).
import {
  normalizeMathText,
  parseMathSegments,
  containsSlashFraction,
} from "/home/hatch/workspace/aplikasi-ujian-sekolah-deploy/src/lib/math-text.ts";
import {
  validateDraft,
  scoreAnswer,
} from "/home/hatch/workspace/aplikasi-ujian-sekolah-deploy/src/lib/question-types.ts";
import { buildAiPrompt } from "/home/hatch/workspace/aplikasi-ujian-sekolah-deploy/src/lib/ai-generate.ts";
import {
  resetFinishedAttempt,
  type QueryFn,
} from "/home/hatch/workspace/aplikasi-ujian-sekolah-deploy/src/lib/attempt-reset.ts";

let pass = 0, fail = 0;
const t = (n: string, c: boolean) => {
  c ? (pass++, console.log("PASS:", n)) : (fail++, console.log("FAIL:", n));
};

// ---------- (a) normalisasi ----------
t("pecahan 1/2 + 1/4 -> \\frac", normalizeMathText("Hasil dari 1/2 + 1/4 adalah …") === "Hasil dari \\frac{1}{2} + \\frac{1}{4} adalah …");
t("pecahan campuran 1 1/2", normalizeMathText("1 1/2 kg") === "1\\frac{1}{2} kg");
t("kali x -> ×", normalizeMathText("12 x 3 = 36") === "12 × 3 = 36");
t("bagi : -> ÷", normalizeMathText("24 : 4 = 6") === "24 ÷ 4 = 6");
t("kurang - -> −", normalizeMathText("5 - 2 = 3") === "5 − 2 = 3");
t("tanggal 7/12/2026 tidak berubah", normalizeMathText("Ujian tanggal 7/12/2026") === "Ujian tanggal 7/12/2026");
t("tanggal ISO tidak berubah", normalizeMathText("2026-12-10") === "2026-12-10");
t("URL tidak berubah", normalizeMathText("Lihat https://example.com/a/b") === "Lihat https://example.com/a/b");
t("containsSlashFraction sebelum normalisasi", containsSlashFraction("3/4") === true);
t("containsSlashFraction sesudah normalisasi", containsSlashFraction(normalizeMathText("3/4")) === false);
const segs = parseMathSegments("Hasil dari \\frac{3}{4} + 1 adalah …");
t("parse \\frac{3}{4} jadi pecahan bertingkat", segs.some((s) => s.kind === "frac" && s.num === "3" && s.den === "4"));

// ---------- (b) prompt ----------
const prompt = buildAiPrompt({
  subject: "Matematika",
  material: "Pecahan",
  rombel: "VI",
  counts: { pilihan_ganda: 1, pilihan_ganda_kompleks: 0, benar_salah: 0, isian: 0, uraian: 0 },
  difficulty: "sedang",
});
t("prompt mewajibkan \\frac", prompt.includes("\\frac{a}{b}"));
t("prompt melarang garis miring untuk pecahan", prompt.includes("JANGAN PERNAH menulis pecahan dengan garis miring"));
t("prompt pakai × ÷ −", prompt.includes("12 × 3") && prompt.includes("24 ÷ 4") && prompt.includes("5 − 2"));
t("prompt contoh soal pecahan memakai \\frac", prompt.includes("\\frac{1}{2} + \\frac{1}{4}"));

// ---------- (c) validateDraft + isian ----------
const pg = validateDraft({
  type: "pilihan_ganda",
  question_text: "Hasil dari 1/2 + 1/4 adalah …",
  options: ["3/4", "2/6", "1/8", "4/4"],
  correct_index: 0,
  weight: 1,
});
t(
  "validateDraft PG menormalisasi teks + opsi",
  pg.ok && pg.draft.question_text.includes("\\frac{1}{2}") && pg.draft.options[0] === "\\frac{3}{4}"
);
const isian = validateDraft({
  type: "isian",
  question_text: "Hasil dari 1/2 adalah ___",
  expected_answer: "1/2",
  weight: 1,
});
t(
  "validateDraft isian menormalisasi expected_answer",
  isian.ok && isian.draft.expected_answer === "\\frac{1}{2}"
);
t(
  "jawaban isian siswa '1/2' tetap benar",
  scoreAnswer(
    { type: "isian", correct_index: 0, answer: { expected: "\\frac{1}{2}", alternatives: [] } },
    "1/2"
  ) === 1
);

// ---------- (d) reset ----------
interface FakeAttempt {
  id: number; student_id: number; schedule_id: number; package_id: number;
  status: string; student_name: string; rombel: string;
  schedule_title: string; package_title: string; score: number | null;
}
function makeStore(extra: FakeAttempt[] = []) {
  const attempts: FakeAttempt[] = [
    { id: 1, student_id: 10, schedule_id: 100, package_id: 7, status: "finished", student_name: "Antonius Boli", rombel: "VI", schedule_title: "Ujian Matematika — Kelas VI", package_title: "Matematika — Paket 1", score: 80 },
    { id: 2, student_id: 11, schedule_id: 100, package_id: 7, status: "finished", student_name: "Bernadetha Ina", rombel: "VI", schedule_title: "Ujian Matematika — Kelas VI", package_title: "Matematika — Paket 1", score: 90 },
    { id: 3, student_id: 10, schedule_id: 101, package_id: 8, status: "finished", student_name: "Antonius Boli", rombel: "VI", schedule_title: "Ujian BIN — Kelas VI", package_title: "BIN — Paket 1", score: 70 },
    ...extra,
  ];
  const queryFn: QueryFn = async (text, params) => {
    if (text.includes("WHERE a.id = $1")) {
      return { rows: attempts.filter((a) => a.id === (params?.[0] as number)), rowCount: 1 };
    }
    if (text.includes("status = 'in_progress'")) {
      return {
        rows: attempts.filter(
          (a) => a.student_id === (params?.[0] as number) && a.package_id === (params?.[1] as number) && a.status === "in_progress"
        ),
        rowCount: 1,
      };
    }
    if (text.trimStart().startsWith("DELETE")) {
      const idx = attempts.findIndex((a) => a.id === (params?.[0] as number) && a.status === "finished");
      if (idx >= 0) { attempts.splice(idx, 1); return { rows: [], rowCount: 1 }; }
      return { rows: [], rowCount: 0 };
    }
    return { rows: [], rowCount: 0 };
  };
  return { attempts, queryFn };
}

const admin = { role: "admin" as const };
const guru = { role: "guru" as const };

{
  const { attempts, queryFn } = makeStore();
  const r = await resetFinishedAttempt(queryFn, admin, 1);
  t("reset admin OK dan attempt 1 terhapus", r.ok === true && !attempts.some((a) => a.id === 1));
  t("reset tidak menyentuh siswa lain (id 2)", attempts.some((a) => a.id === 2));
  t("reset tidak menyentuh paket lain (id 3)", attempts.some((a) => a.id === 3));
  t("setelah reset tidak ada attempt selesai siswa 10 paket 7", !attempts.some((a) => a.student_id === 10 && a.package_id === 7 && a.status === "finished"));
}
{
  const { attempts, queryFn } = makeStore();
  const r = await resetFinishedAttempt(queryFn, guru, 1);
  t("reset oleh guru ditolak 403", !r.ok && r.status === 403);
  t("guru tidak menghapus apa pun", attempts.length === 3);
}
{
  const { queryFn } = makeStore();
  const r = await resetFinishedAttempt(queryFn, admin, 999);
  t("attempt tidak ditemukan 404", !r.ok && r.status === 404);
}
{
  const inProgress: FakeAttempt = { id: 4, student_id: 10, schedule_id: 100, package_id: 7, status: "in_progress", student_name: "Antonius Boli", rombel: "VI", schedule_title: "Ujian Matematika — Kelas VI", package_title: "Matematika — Paket 1", score: null };
  const { attempts, queryFn } = makeStore([inProgress]);
  const r = await resetFinishedAttempt(queryFn, admin, 4);
  t("attempt in_progress ditolak 400", !r.ok && r.status === 400);
  t("attempt in_progress tidak terhapus", attempts.some((a) => a.id === 4));
}
{
  // Siswa 10 punya attempt in_progress (id 4) untuk paket 7 yang sama
  // dengan attempt selesai (id 1) -> reset ditolak, attempt selesai aman.
  const inProgress: FakeAttempt = { id: 4, student_id: 10, schedule_id: 100, package_id: 7, status: "in_progress", student_name: "Antonius Boli", rombel: "VI", schedule_title: "Ujian Matematika — Kelas VI", package_title: "Matematika — Paket 1", score: null };
  const { attempts, queryFn } = makeStore([inProgress]);
  const r = await resetFinishedAttempt(queryFn, admin, 1);
  t("ada in_progress di paket sama -> reset ditolak 400", !r.ok && r.status === 400);
  t("attempt selesai tidak terhapus bila ada in_progress", attempts.some((a) => a.id === 1));
}

console.log(`\n${pass} lolos, ${fail} gagal`);
if (fail > 0) process.exit(1);
