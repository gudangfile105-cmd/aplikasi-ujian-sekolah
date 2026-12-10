// Seed + setup: membuat skema (db/schema.sql) lalu mengisi data contoh.
// Dijalankan dengan: npm run db:setup   (atau: npm run db:seed)
// Membaca DATABASE_URL dari environment atau file .env.local / .env.
// Aman dijalankan ulang: semua insert memakai ON CONFLICT DO NOTHING / upsert.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import pg from "pg";
import bcrypt from "bcryptjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

// --- muat .env.local / .env secara minimal (tanpa dependensi tambahan) ---
for (const f of [".env.local", ".env"]) {
  const p = path.join(root, f);
  if (existsSync(p)) {
    for (const line of readFileSync(p, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    }
  }
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL belum diatur. Salin .env.example ke .env.local lalu isi.");
  process.exit(1);
}

const ssl =
  process.env.PGSSL === "false" ? false : { rejectUnauthorized: false };

const pool = new pg.Pool({ connectionString: url, ssl });

async function hash(pw) {
  return bcrypt.hash(pw, 10);
}

async function main() {
  const schema = readFileSync(path.join(root, "db", "schema.sql"), "utf8");
  await pool.query(schema);
  console.log("Skema dibuat/diperbarui.");

  // --- Profil sekolah (data contoh) ---
  const settings = [
    ["school_name", "SD Negeri Talang"],
    ["school_address", "Ile Mandiri, Flores Timur, Nusa Tenggara Timur"],
    ["school_principal", "—"],
    ["school_year", "2025/2026"],
  ];
  for (const [k, v] of settings) {
    await pool.query(
      `INSERT INTO settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO NOTHING`,
      [k, v]
    );
  }

  // --- Akun (kata sandi contoh — WAJIB diganti sebelum dipakai sungguhan) ---
  const accounts = [
    { name: "Administrator", username: "admin", password: "admin123", role: "admin" },
    { name: "Guru", username: "guru", password: "guru123", role: "guru" },
    { name: "Antonius Boli", username: "0081234501", password: "siswa123", role: "siswa" },
    { name: "Bernadetha Ina", username: "0081234502", password: "siswa123", role: "siswa" },
    { name: "Christianus Kelen", username: "0081234503", password: "siswa123", role: "siswa" },
    { name: "Dominika Soge", username: "0081234504", password: "siswa123", role: "siswa" },
  ];
  const userIds = {};
  for (const a of accounts) {
    const r = await pool.query(
      `INSERT INTO users (name, username, password_hash, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (username) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [a.name, a.username, await hash(a.password), a.role]
    );
    userIds[a.username] = r.rows[0].id;
  }
  console.log("Akun contoh dibuat/diperbarui.");

  // --- Penugasan kelas guru contoh: guru mengampu X-A ---
  await pool.query(
    `INSERT INTO teacher_classes (user_id, class_name) VALUES ($1, 'X-A')
     ON CONFLICT (user_id, class_name) DO NOTHING`,
    [userIds["guru"]]
  );

  // --- Siswa contoh ---
  const students = [
    { name: "Antonius Boli", nis: "0081234501", rombel: "X-A" },
    { name: "Bernadetha Ina", nis: "0081234502", rombel: "X-A" },
    { name: "Christianus Kelen", nis: "0081234503", rombel: "X-B" },
    { name: "Dominika Soge", nis: "0081234504", rombel: "X-B" },
  ];
  for (const s of students) {
    await pool.query(
      `INSERT INTO students (user_id, name, nis, rombel)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (nis) DO UPDATE SET name = EXCLUDED.name, rombel = EXCLUDED.rombel, user_id = EXCLUDED.user_id`,
      [userIds[s.nis], s.name, s.nis, s.rombel]
    );
  }
  console.log("Siswa contoh dibuat/diperbarui.");

  // --- Paket soal Matematika (Paket bersama, milik admin) + 5 soal contoh ---
  const pkg = await pool.query(
    `INSERT INTO packages (title, subject, description, owner_id)
     VALUES ('Matematika — Paket 1', 'Matematika', 'Paket contoh: 5 soal pilihan ganda.', NULL)
     ON CONFLICT DO NOTHING RETURNING id`
  );
  let pkgId = pkg.rows[0]?.id;
  if (!pkgId) {
    const existing = await pool.query(
      `SELECT id FROM packages WHERE title = 'Matematika — Paket 1' ORDER BY id LIMIT 1`
    );
    pkgId = existing.rows[0].id;
  }
  const questions = [
    {
      text: "Hasil dari 12 + 8 × 3 adalah …",
      options: ["20", "36", "44", "60"],
      correct: 1,
      weight: 1,
    },
    {
      text: "Bentuk sederhana dari \\frac{3}{4} + \\frac{1}{2} adalah …",
      options: ["1", "1\\frac{1}{4}", "1\\frac{1}{2}", "2"],
      correct: 1,
      weight: 1,
    },
    {
      text: "Jika x + 5 = 12, maka nilai x adalah …",
      options: ["5", "6", "7", "17"],
      correct: 2,
      weight: 1,
    },
    {
      text: "Luas persegi dengan sisi 9 cm adalah …",
      options: ["18 cm²", "36 cm²", "81 cm²", "90 cm²"],
      correct: 2,
      weight: 2,
    },
    {
      text: "Bilangan prima antara 10 dan 20 adalah …",
      options: ["11, 13, 17, 19", "12, 14, 16, 18", "10, 15, 20", "9, 15, 21"],
      correct: 0,
      weight: 1,
    },
  ];
  const count = await pool.query(
    `SELECT COUNT(*)::int AS n FROM questions WHERE package_id = $1`,
    [pkgId]
  );
  if (count.rows[0].n === 0) {
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      await pool.query(
        `INSERT INTO questions (package_id, question_text, options, correct_index, weight, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [pkgId, q.text, JSON.stringify(q.options), q.correct, q.weight, i + 1]
      );
    }
    console.log("5 soal contoh dimasukkan ke paket Matematika.");
  }

  // --- Jadwal contoh: Matematika untuk X-A, token MTK-2026 ---
  await pool.query(
    `INSERT INTO schedules (package_id, title, rombel, token, duration_minutes, starts_at, ends_at, status)
     VALUES ($1, 'Ujian Matematika — Kelas X-A', 'X-A', 'MTK-2026', 60, NOW(), NOW() + INTERVAL '7 days', 'active')
     ON CONFLICT (token) DO NOTHING`,
    [pkgId]
  );

  console.log("Seed selesai.");
  console.log("Akun contoh (GANTI kata sandinya sebelum dipakai sungguhan):");
  console.log("  admin  / admin123        (Admin)");
  console.log("  guru   / guru123         (Guru, mengampu X-A)");
  console.log("  Siswa masuk dengan nama + kelas di tab Siswa (tanpa NIS/kata sandi).");
  console.log("  Siswa contoh: Antonius Boli (X-A), Bernadetha Ina (X-A),");
  console.log("                Christianus Kelen (X-B), Dominika Soge (X-B).");
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
