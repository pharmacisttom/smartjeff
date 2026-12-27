import Link from "next/link";
import { AlertTriangle, ArrowLeft } from "lucide-react";

/**
 * Honest placeholder for routes whose workflow is not backed by persistent
 * data yet. It deliberately shows no fabricated metrics, invoices or success
 * states.
 */
export default function FeatureUnavailable({
  title,
  description,
  detail,
  backHref = "/admin/dashboard",
  backLabel = "กลับแดชบอร์ด",
}: {
  title: string;
  description: string;
  detail?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="max-w-3xl mx-auto p-6">
      <div className="rounded-3xl border border-amber-300 bg-amber-50 p-7 text-amber-950 shadow-sm dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
        <div className="flex items-start gap-4">
          <AlertTriangle className="mt-1 h-7 w-7 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-700 dark:text-amber-300">
              ยังไม่เปิดใช้งานใน Production
            </p>
            <h1 className="text-2xl font-bold">{title}</h1>
            <p className="text-sm leading-relaxed">{description}</p>
            {detail && (
              <p className="rounded-xl border border-amber-200 bg-white/60 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-500/20 dark:bg-slate-950/30 dark:text-amber-100">
                {detail}
              </p>
            )}
            <Link
              href={backHref}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-amber-800"
            >
              <ArrowLeft className="h-4 w-4" />
              {backLabel}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
