"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND } from "@/lib/brand";

export function Navbar() {
  const pathname = usePathname();
  const isTutor = pathname.startsWith("/tutor");

  return (
    <header className="sticky top-0 z-30 border-b border-[#E4E2DC] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          href="/"
          className="flex items-center gap-2 text-[#142622] transition hover:opacity-80"
        >
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full bg-[#0E5A4B]"
          />
          <span className="font-editorial text-2xl font-medium tracking-tight">
            {BRAND.name}
          </span>
        </Link>

        <nav aria-label="Navigazione principale" className="flex items-center gap-1 sm:gap-2">
          <Link
            href="/"
            className={`inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition ${
              !isTutor
                ? "bg-[#EBF5F2] font-semibold text-[#0E5A4B]"
                : "text-[#4B5E59] hover:text-[#142622]"
            }`}
          >
            Trova un tutor
          </Link>

          <Link
            href="/tutor"
            className={`inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition ${
              isTutor
                ? "bg-[#0E5A4B] font-semibold text-white"
                : "border border-[#E4E2DC] text-[#142622] hover:border-[#0E5A4B] hover:text-[#0E5A4B]"
            }`}
          >
            Area Tutor
          </Link>
        </nav>
      </div>
    </header>
  );
}
