"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, GraduationCap, LayoutDashboard } from "lucide-react";
import { BRAND } from "@/lib/brand";

export function Navbar() {
  const pathname = usePathname();
  const isTutorArea = pathname.startsWith("/tutor");

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link
          href="/"
          className="flex items-center gap-2.5 font-bold text-slate-900 tracking-tight hover:opacity-90"
        >
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <GraduationCap className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-lg">{BRAND.name}</span>
          <span className="hidden sm:inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 border border-indigo-100">
            Peer Tutoring
          </span>
        </Link>

        <nav aria-label="Navigazione principale" className="flex items-center gap-2">
          <Link
            href="/"
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors min-h-[44px] ${
              !isTutorArea
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>Prenota lezione</span>
          </Link>

          <Link
            href="/tutor"
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors min-h-[44px] ${
              isTutorArea
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-700 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            <span>Dashboard Tutor</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
