"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/client";
import type { SessionUser } from "@/lib/auth";

const MENUS: { href: string; label: string; roles: string[] }[] = [
  { href: "/dashboard", label: "Beranda & Ringkasan", roles: ["admin", "guru", "siswa"] },
  { href: "/sekolah", label: "1. Data Sekolah & Pengguna", roles: ["admin"] },
  { href: "/siswa", label: "2. Data Siswa & Kartu Ujian", roles: ["admin", "guru"] },
  { href: "/bank-soal", label: "3. Bank Soal & Multimedia", roles: ["admin", "guru"] },
  { href: "/jadwal", label: "4. Jadwal, Sesi & Token", roles: ["admin", "guru"] },
  { href: "/monitoring", label: "5. Live Monitoring & Anti-Curang", roles: ["admin", "guru"] },
  { href: "/penilaian", label: "6. Penilaian, Analisis & Leger", roles: ["admin", "guru"] },
  { href: "/sinkronisasi", label: "Sinkronisasi Offline (.JSON)", roles: ["admin"] },
  { href: "/ujian", label: "Ujian Saya", roles: ["siswa"] },
];

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  guru: "Guru",
  siswa: "Siswa",
};

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    api<{ user: SessionUser }>("/api/me")
      .then((d) => {
        setUser(d.user);
        setLoading(false);
      })
      .catch(() => router.push("/login"));
  }, [router]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.push("/login");
    router.refresh();
  }

  if (loading) return <div className="loading">Memuat…</div>;
  if (!user) return null;

  const menus = MENUS.filter((m) => m.roles.includes(user.role));

  return (
    <div className="layout">
      <aside className="sidebar">
        <h1>Aplikasi Ujian Sekolah</h1>
        <div className="sub">SMA Negeri 1 Ile Mandiri</div>
        <nav>
          {menus.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              className={`nav-link${pathname === m.href ? " active" : ""}`}
            >
              {m.label}
            </Link>
          ))}
        </nav>
        <div className="user-box">
          <div>
            <strong>{user.name}</strong>
          </div>
          <div>
            {ROLE_LABEL[user.role]}
            {user.role === "guru" && user.classes?.length
              ? ` • Kelas ${user.classes.join(", ")}`
              : ""}
            {user.role === "siswa" && user.rombel ? ` • Kelas ${user.rombel}` : ""}
          </div>
          <div className="muted">@{user.username}</div>
          <button className="btn btn-sm mt" onClick={logout}>
            Keluar
          </button>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
