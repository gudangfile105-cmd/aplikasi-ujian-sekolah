import type { Metadata } from "next";
import { Nunito, Noto_Sans_Javanese } from "next/font/google";
import "./globals.css";

const nunito = Nunito({
  subsets: ["latin"],
  weight: ["400", "700", "800", "900"],
  variable: "--font-nunito",
});

// Aksara Jawa (Hanacaraka): Nunito tidak punya glyph aksara Jawa, jadi
// tanpa font ini soal Bahasa Jawa yang mengandung aksara Jawa tampil
// sebagai kotak-kotak di perangkat yang tidak punya font Jawa bawaan.
// Noto Sans Javanese dimuat sebagai cadangan di tumpukan font (lihat
// globals.css): huruf Latin tetap Nunito, aksara Jawa jatuh ke font ini.
const notoJavanese = Noto_Sans_Javanese({
  subsets: ["javanese"],
  weight: ["400", "700"],
  variable: "--font-javanese",
});

export const metadata: Metadata = {
  title: "Aplikasi Ujian Sekolah",
  description: "Aplikasi ujian sekolah (CBT) — SD Negeri Talang",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <body className={`${nunito.variable} ${notoJavanese.variable}`}>{children}</body>
    </html>
  );
}
