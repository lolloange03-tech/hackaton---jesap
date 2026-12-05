import type { Metadata } from "next";
import { DM_Sans, Newsreader } from "next/font/google";
import { Navbar } from "@/components/Navbar";
import { BRAND } from "@/lib/brand";
import "./globals.css";

const newsreader = Newsreader({
  variable: "--font-editorial",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const dmSans = DM_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: `${BRAND.name} — Tutoring universitario peer-to-peer`,
  description: BRAND.tagline,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="it" className={`${newsreader.variable} ${dmSans.variable}`}>
      <body className="min-h-dvh bg-white text-[#142622] antialiased">
        <Navbar />
        <main className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:py-12">
          {children}
        </main>
      </body>
    </html>
  );
}
