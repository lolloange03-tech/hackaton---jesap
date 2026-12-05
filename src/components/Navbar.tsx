"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, GraduationCap, LayoutDashboard } from "lucide-react";
import { BRAND } from "@/lib/brand";

export function Navbar() {
  const pathname = usePathname();
  const isTutor = pathname.startsWith("/tutor");

  return (
    <header className="sticky top-0 z-30 border-b border-[#E6DFD5] bg-[#FAF8F5]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-full text-[#1C2B27] transition hover:opacity-85"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1E4D40] text-[#FAF8F5] shadow-xs">
            <GraduationCap className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <span className="font-editorial block text-lg font-semibold tracking-tight">
              {BRAND.name}
            </span>
            <span className="hidden text-[11px] font-medium text-[#52635E] sm:block">
              Tutoring peer-to-peer
            </span>
          </div>
        </Link>

        <nav aria-label="Navigazione principale" className="flex items-center gap-2">
          <Link
            href="/"
            className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${
              !isTutor
                ? "bg-[#1E4D40] text-white shadow-xs"
                : "text-[#384B46] hover:bg-[#EFEAE1]"
            }`}
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            <span>Trova il tuo tutor</span>
          </Link>

          <Link
            href="/tutor"
            className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${
              isTutor
                ? "bg-[#1E4D40] text-white shadow-xs"
                : "text-[#384B46] hover:bg-[#EFEAE1]"
            }`}
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            <span>Area Tutor</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
