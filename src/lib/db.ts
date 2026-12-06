import { Pool, type PoolClient } from "pg";

// Satu pool Postgres untuk seluruh aplikasi (serverless-friendly).
// Semua akses data memakai DATABASE_URL — tidak ada penyimpanan file lokal.
let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("DATABASE_URL is not set");
    }
    pool = new Pool({
      connectionString: url,
      ssl:
        process.env.PGSSL === "false"
          ? false
          : { rejectUnauthorized: false },
      // 10 koneksi: cukup untuk batch query paralel (mis. dashboard),
      // jauh di bawah batas Neon (112 koneksi pada compute 0,25 CU).
      max: 10,
    });
  }
  return pool;
}

export async function query<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<{ rows: T[]; rowCount: number | null }> {
  const client = await getPool().connect();
  try {
    const res = await client.query(text, params as never[]);
    return { rows: res.rows as T[], rowCount: res.rowCount };
  } finally {
    client.release();
  }
}

/** Jalankan beberapa query dalam satu transaksi (COMMIT/ROLLBACK otomatis). */
export async function withTx<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
