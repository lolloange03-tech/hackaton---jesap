"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND } from "@/lib/brand";

export function Navbar() {
  const pathname = usePathname();
  const isTutor = pathname.startsWith("/tutor");

  return (
    <header className="sticky top-0 z-30 border-b border-[#DFE2EC] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          href="/"
          aria-label={`${BRAND.name}, torna alla home`}
          className="flex items-center text-[#151A30] transition hover:opacity-80"
        >
          <span aria-hidden="true" className="font-editorial text-[26px] leading-none tracking-tight lowercase">
            <span className="hl-mark">pass</span>ato
          </span>
        </Link>

        <nav aria-label="Navigazione principale" className="flex items-center gap-1 sm:gap-2">
          <Link
            href="/"
            className={`inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition ${
              !isTutor
                ? "bg-[#E8EDFC] font-semibold text-[#1F3FAE]"
                : "text-[#5A607A] hover:text-[#151A30]"
            }`}
          >
            Trova un tutor
          </Link>

          <Link
            href="/tutor"
            className={`inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition ${
              isTutor
                ? "bg-[#1F3FAE] font-semibold text-white"
                : "border border-[#DFE2EC] text-[#151A30] hover:border-[#1F3FAE] hover:text-[#1F3FAE]"
            }`}
          >
            Area Tutor
          </Link>
        </nav>
      </div>
    </header>
  );
}
