import type { Metadata } from "next";
import { Archivo, Archivo_Black, Caveat } from "next/font/google";
import { Navbar } from "@/components/Navbar";
import { BRAND } from "@/lib/brand";
import "./globals.css";

// Titoli: Archivo Black (un solo peso). Testo: Archivo. Voti e prezzi "a penna": Caveat.
const archivoBlack = Archivo_Black({
  variable: "--font-editorial",
  subsets: ["latin"],
  weight: "400",
});

const archivo = Archivo({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const caveat = Caveat({
  variable: "--font-hand",
  subsets: ["latin"],
  weight: "700",
});

export const metadata: Metadata = {
  title: `${BRAND.name} · Impara da chi l'ha già passato`,
  description: BRAND.tagline,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="it" className={`${archivoBlack.variable} ${archivo.variable} ${caveat.variable}`}>
      <body className="min-h-dvh bg-white text-[#151A30] antialiased">
        <Navbar />
        <main className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:py-12">
          {children}
        </main>
      </body>
    </html>
  );
}
