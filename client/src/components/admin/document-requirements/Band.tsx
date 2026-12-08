import { Lock } from "lucide-react";
import type { BandSpec, BandTone } from "@/utils/documentRequirements";

// Dark text on a light ground with a border; every band says what it means in words, never by colour alone.
const TONES: Record<BandTone, string> = {
  required: "border-blue-300 bg-blue-50 text-blue-900",
  optional: "border-slate-300 bg-slate-100 text-slate-800",
  conditional: "border-sky-300 bg-sky-50 text-sky-900",
  expiry: "border-orange-300 bg-orange-50 text-orange-900",
  locked: "border-violet-300 bg-violet-50 text-violet-900",
  draft: "border-amber-400 bg-amber-100 text-amber-900",
  published: "border-emerald-400 bg-emerald-100 text-emerald-900",
  archived: "border-slate-400 bg-slate-200 text-slate-800",
};

/** A small rounded-rectangle label (6px corners, not a pill). */
export function Band({ text, tone }: BandSpec) {
  return (
    <span data-band={tone} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold ${TONES[tone]}`}>
      {tone === "locked" && <Lock className="h-3 w-3" aria-hidden />}
      {text}
    </span>
  );
}
