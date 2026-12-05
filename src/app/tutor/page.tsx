import { Suspense } from "react";
import { TutorDashboard } from "@/components/TutorDashboard";

export default function TutorPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Caricamento Dashboard Tutor...
        </div>
      }
    >
      <TutorDashboard />
    </Suspense>
  );
}
