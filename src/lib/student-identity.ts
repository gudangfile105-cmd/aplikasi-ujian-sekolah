/**
 * Identitas siswa untuk login nama + kelas (tanpa NIS/kata sandi).
 *
 * Aturan pencocokan (sama seperti aplikasi Muse):
 * - Nama: dipangkas spasi ujung dan spasi ganda di tengah; pencocokan
 *   tidak membedakan huruf besar/kecil ("antonius  boli" cocok dengan
 *   "Antonius Boli").
 * - Rombel: "x-a" -> "X-A", "kelas iv" -> "Kelas IV", "Kelas V" tetap
 *   "Kelas V". Bila kelas hasil normalisasi sudah dikenal dengan ejaan
 *   yang sedikit berbeda (mis. "Kelas X-A" vs "X-A"), dipakai ejaan yang
 *   sudah dikenal supaya tidak tercipta kelas ganda.
 * - Dua siswa di kelas yang sama dengan nama yang persis sama berbagi satu
 *   baris data — pengawasan live dan kunci akun guru adalah pengendalinya.
 */

/** Rapikan nama: pangkas spasi ujung, jadikan spasi ganda satu spasi. */
export function normalizeStudentName(name: string): string {
  return String(name ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

/** Normalisasi nama rombel ke bentuk kanonis. */
export function normalizeRombel(input: string): string {
  const clean = String(input ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!clean) return "";
  const m = clean.match(/^kelas\s+(.+)$/i);
  if (m) return `Kelas ${m[1].toUpperCase()}`;
  return clean.toUpperCase();
}

/**
 * Samakan rombel masukan dengan kelas yang sudah dikenal di sistem.
 * Mencocokkan tanpa membedakan huruf besar/kecil, dengan atau tanpa
 * awalan "Kelas ". Bila tidak ada yang cocok, kembalikan bentuk kanonis
 * (kelas baru).
 */
export function resolveRombel(input: string, known: string[]): string {
  const norm = normalizeRombel(input);
  if (!norm) return "";
  const lower = norm.toLowerCase();
  const variants = new Set<string>([
    lower,
    lower.replace(/^kelas\s+/, ""),
    `kelas ${lower.replace(/^kelas\s+/, "")}`,
  ]);
  for (const k of known) {
    if (variants.has(k.toLowerCase())) return k;
  }
  return norm;
}

/**
 * Label rombel untuk tampilan: "Kelas V" tetap "Kelas V", "V" menjadi
 * "Kelas V". Mencegah tampilan ganda "Kelas Kelas V" karena nilai yang
 * tersimpan sudah ternormalisasi dengan awalan "Kelas ".
 */
export function displayRombel(v: string): string {
  const t = v.trim();
  return /^kelas\s/i.test(t) ? t : `Kelas ${t}`;
}
