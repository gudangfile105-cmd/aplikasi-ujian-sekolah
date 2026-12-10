// Uji v1 — pecahan mentah / LaTeX bocor di pratinjau draf (2026-12-10).
// Regresi dari screenshot live Este: draf guru menampilkan mentah
// "15,6 − \frac{3}{5} × 4 + 2,4" padahal harus pecahan bertingkat.
// Mock, tanpa kunci API / DB sungguhan. Jalankan:
//   ~/workspace/aplikasi-ujian-sekolah-v2-deploy/node_modules/.bin/tsx tests/test-v1-frac-mentah.mts
import {
  normalizeMathText,
  parseMathSegments,
  canonicalizeLatex,
  renderedHasRawLatex,
  containsSlashFraction,
} from "/home/hatch/workspace/aplikasi-ujian-sekolah-deploy/src/lib/math-text.ts";
import { validateDraft } from "/home/hatch/workspace/aplikasi-ujian-sekolah-deploy/src/lib/question-types.ts";
import { buildAiPrompt } from "/home/hatch/workspace/aplikasi-ujian-sekolah-deploy/src/lib/ai-generate.ts";

let pass = 0, fail = 0;
const t = (n: string, c: boolean) => {
  c ? (pass++, console.log("PASS:", n)) : (fail++, console.log("FAIL:", n));
};

/** Simulasi render MathText: gabungkan segmen teks; pecahan jadi [num/den]. */
function renderSimulated(input: string): string {
  return parseMathSegments(normalizeMathText(input))
    .map((s) => (s.kind === "frac" ? `[${s.num}/${s.den}]` : s.text))
    .join("");
}

// ---------- (1) string persis dari screenshot Este ----------
const ESTE =
  "Hasil dari operasi hitung pecahan dan desimal berikut adalah ... 15,6 − \\frac{3}{5} × 4 + 2,4";
t("string Este dinormalisasi tetap kanonis", normalizeMathText(ESTE) === ESTE);
t(
  "string Este terurai jadi pecahan 3/5 bertingkat",
  parseMathSegments(normalizeMathText(ESTE)).some(
    (s) => s.kind === "frac" && s.num === "3" && s.den === "5"
  )
);
t("string Este tidak ada LaTeX mentah setelah render", !renderedHasRawLatex(ESTE));
t(
  "string Este ter-render tanpa '\\frac' mentah",
  !renderSimulated(ESTE).includes("\\frac")
);
t(
  "string Este ter-render sebagai pecahan bertingkat",
  renderSimulated(ESTE).includes("[3/5]")
);

// ---------- (2) semua varian LaTeX -> \frac{3}{5} kanonis ----------
const variants: [string, string][] = [
  ["\\frac{3}{5}", "frac biasa"],
  ["\\dfrac{3}{5}", "dfrac"],
  ["\\tfrac{3}{5}", "tfrac"],
  ["\\frac {3} {5}", "frac dengan spasi"],
  ["\\\\frac{3}{5}", "backslash ganda"],
  ["$\\frac{3}{5}$", "dolar di sekitar frac"],
  ["\\frac35", "frac tanpa kurung"],
  ["{3}\\over{5}", "over dengan kurung"],
  ["3\\over 5", "over tanpa kurung"],
];
for (const [v, name] of variants) {
  t(
    `varian ${name} dikanonisasi jadi \\frac{3}{5}`,
    canonicalizeLatex(v) === "\\frac{3}{5}"
  );
  t(
    `varian ${name} terurai jadi pecahan bertingkat`,
    parseMathSegments(v).some(
      (s) => s.kind === "frac" && s.num === "3" && s.den === "5"
    )
  );
  t(`varian ${name} tanpa LaTeX mentah setelah render`, !renderedHasRawLatex(v));
}
t(
  "pecahan campuran 1\\frac{1}{2}",
  parseMathSegments("1\\frac{1}{2} kg").some(
    (s) => s.kind === "frac" && s.num === "1" && s.den === "2"
  )
);
t(
  "campuran garis miring 1 1/2 -> 1\\frac{1}{2}",
  normalizeMathText("1 1/2 kg") === "1\\frac{1}{2} kg"
);

// ---------- (3) desimal koma Indonesia ----------
t("desimal 15.6 -> 15,6", normalizeMathText("Hasilnya 15.6") === "Hasilnya 15,6");
t("desimal 0.5 -> 0,5", normalizeMathText("0.5 kg") === "0,5 kg");
t("desimal 2.4 -> 2,4", normalizeMathText("2.4 + 1") === "2,4 + 1");
t("ribuan 1.000 tidak berubah", normalizeMathText("1.000 siswa") === "1.000 siswa");
t(
  "tanggal bertitik 7.12.2026 tidak berubah",
  normalizeMathText("Ujian 7.12.2026") === "Ujian 7.12.2026"
);
t(
  "tanggal 7/12/2026 tidak berubah",
  normalizeMathText("Ujian 7/12/2026") === "Ujian 7/12/2026"
);
t(
  "nomor versi 1.2.3 tidak berubah",
  normalizeMathText("versi 1.2.3") === "versi 1.2.3"
);
t(
  "URL tidak berubah",
  normalizeMathText("Lihat https://example.com/a/b") === "Lihat https://example.com/a/b"
);
t(
  "desimal di jawaban isian dinormalisasi",
  (() => {
    const v = validateDraft({
      type: "isian",
      question_text: "Hasil dari 15.6 - 0.5 adalah ___",
      expected_answer: "15.1",
      weight: 1,
    });
    return (
      v.ok &&
      v.draft.question_text === "Hasil dari 15,6 − 0,5 adalah ___" &&
      v.draft.expected_answer === "15,1"
    );
  })()
);

// ---------- (4) draf AI dengan varian -> tersimpan kanonis, tanpa mentah ----------
const draft = validateDraft({
  type: "pilihan_ganda",
  question_text: ESTE,
  options: ["\\dfrac{3}{5}", "\\frac {1} {2}", "3/4", "15.6"],
  correct_index: 0,
  weight: 1,
});
t(
  "validateDraft menerima draf Este",
  draft.ok === true
);
if (draft.ok) {
  t(
    "draf tersimpan: teks kanonis \\frac{3}{5}",
    draft.draft.question_text.includes("\\frac{3}{5}")
  );
  t(
    "draf tersimpan: opsi dfrac/spasi/slash jadi kanonis",
    draft.draft.options[0] === "\\frac{3}{5}" &&
      draft.draft.options[1] === "\\frac{1}{2}" &&
      draft.draft.options[2] === "\\frac{3}{4}"
  );
  t(
    "draf tersimpan: opsi desimal jadi koma",
    draft.draft.options[3] === "15,6"
  );
  const allText = [draft.draft.question_text, ...draft.draft.options].join(" ");
  t("draf tersimpan: tanpa LaTeX mentah setelah render", !renderedHasRawLatex(allText));
  t("draf tersimpan: tanpa pecahan garis miring", !containsSlashFraction(allText));
}

// ---------- (5) prompt ----------
const prompt = buildAiPrompt({
  subject: "Matematika",
  material: "Pecahan dan desimal",
  rombel: "VI",
  counts: { pilihan_ganda: 1, pilihan_ganda_kompleks: 0, benar_salah: 0, isian: 0, uraian: 0 },
  difficulty: "sedang",
});
t("prompt mewajibkan koma desimal", prompt.includes("15,6 (bukan 15.6)"));
t("prompt melarang \\dfrac", prompt.includes("JANGAN \\dfrac"));
t("prompt melarang \\over", prompt.includes("{a}\\over{b}"));
t("prompt melarang $...$", prompt.includes("JANGAN $...$"));

console.log(`\n${pass} lolos, ${fail} gagal`);
process.exit(fail ? 1 : 0);
