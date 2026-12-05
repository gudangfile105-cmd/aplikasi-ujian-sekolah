"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

type Tab = "siswa" | "petugas";

export default function LoginPage() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("siswa");

  // --- Admin / Guru (username + kata sandi) ---
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  // --- Siswa (nama + kelas, otomatis terdaftar) ---
  const [nama, setNama] = useState("");
  const [rombel, setRombel] = useState("");
  const [classes, setClasses] = useState<string[]>([]);

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Daftar kelas yang dikenal sistem (untuk dropdown siswa).
    api<{ classes: string[] }>("/api/auth/classes")
      .then((d) => setClasses(d.classes))
      .catch(() => setClasses([]));
  }, []);

  async function submitPetugas(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal masuk.");
    } finally {
      setBusy(false);
    }
  }

  async function submitSiswa(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api("/api/auth/student-login", {
        method: "POST",
        body: JSON.stringify({ name: nama, rombel }),
      });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal masuk.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <h1>Aplikasi Ujian Sekolah</h1>
        <p className="sub">SMA Negeri 1 Ile Mandiri</p>

        <div className="btn-row mb" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "siswa"}
            className={`btn ${tab === "siswa" ? "btn-primary" : ""}`}
            onClick={() => setTab("siswa")}
          >
            Siswa
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "petugas"}
            className={`btn ${tab === "petugas" ? "btn-primary" : ""}`}
            onClick={() => setTab("petugas")}
          >
            Admin / Guru
          </button>
        </div>

        {error && <div className="error">{error}</div>}

        {tab === "siswa" ? (
          <form onSubmit={submitSiswa}>
            <div className="form-row">
              <label htmlFor="nama">Nama Lengkap</label>
              <input
                id="nama"
                className="input"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                autoComplete="name"
                placeholder="Ketik nama lengkapmu"
                required
              />
            </div>
            <div className="form-row">
              <label htmlFor="rombel">Kelas</label>
              <input
                id="rombel"
                className="input"
                value={rombel}
                onChange={(e) => setRombel(e.target.value)}
                list="daftar-kelas"
                autoComplete="off"
                placeholder="Pilih atau ketik kelasmu"
                required
              />
              <datalist id="daftar-kelas">
                {classes.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
              {busy ? "Memeriksa…" : "Masuk Ujian"}
            </button>
            <p className="hint mt">
              Cukup ketik nama dan pilih kelasmu — datamu otomatis tercatat di
              daftar siswa kelas itu. Bila namamu sudah terdaftar di kelas
              yang sama, kamu langsung masuk ke data yang sama.
            </p>
          </form>
        ) : (
          <form onSubmit={submitPetugas}>
            <div className="form-row">
              <label htmlFor="username">Username</label>
              <input
                id="username"
                className="input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="Username"
                required
              />
            </div>
            <div className="form-row">
              <label htmlFor="password">Kata Sandi</label>
              <input
                id="password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="Kata sandi"
                required
              />
            </div>
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
              {busy ? "Memeriksa…" : "Masuk"}
            </button>
            <p className="hint mt">
              Khusus admin dan guru. Siswa masuk lewat tab Siswa.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
