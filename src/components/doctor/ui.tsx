import React from "react";
import Link from "next/link";
import {
  APPOINTMENT_STATUS_LABELS,
  type AppointmentStatus,
} from "@/lib/doctor/access";

const STATUS_TONES: Record<string, string> = {
  REQUESTED: "bg-amber-100 text-amber-800 border-amber-200",
  CONFIRMED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  RESCHEDULE_REQUESTED: "bg-blue-100 text-blue-800 border-blue-200",
  CANCELLED: "bg-red-100 text-red-700 border-red-200",
  COMPLETED: "bg-[#E9F1E8] text-[#104D38] border-[#cfe2cc]",
};

export function StatusBadge({ status }: { status: string }) {
  const label =
    APPOINTMENT_STATUS_LABELS[status as AppointmentStatus] ?? status;
  const tone = STATUS_TONES[status] ?? "bg-gray-100 text-gray-700 border-gray-200";
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider ${tone}`}
    >
      <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function DoctorPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-black/5">
      <div>
        <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
          {eyebrow}
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
          {title}
        </h1>
        {description && (
          <p className="text-xs sm:text-sm text-[#6A716B] mt-1 max-w-2xl">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  href,
}: {
  label: string;
  value: number | string;
  hint?: string;
  icon: React.ReactNode;
  href?: string;
}) {
  const body = (
    <div className="bg-white rounded-2xl p-5 border border-black/5 shadow-sm hover:shadow-md transition-shadow h-full">
      <div className="flex items-center justify-between gap-3 mb-3">
        <span className="text-xs font-bold text-[#6A716B]">{label}</span>
        <span className="w-9 h-9 rounded-xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center shrink-0">
          {icon}
        </span>
      </div>
      <p className="text-3xl font-extrabold text-[#242824] tracking-tight">{value}</p>
      {hint && <p className="text-[11px] text-[#6A716B] mt-1">{hint}</p>}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#104D38] rounded-2xl">
        {body}
      </Link>
    );
  }
  return body;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="text-center py-12 px-6">
      {icon && (
        <div className="w-12 h-12 rounded-2xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center mx-auto mb-3">
          {icon}
        </div>
      )}
      <p className="text-sm font-bold text-[#242824]">{title}</p>
      {description && (
        <p className="text-xs text-[#6A716B] mt-1 max-w-md mx-auto">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Pagination({
  basePath,
  page,
  pageCount,
  query,
}: {
  basePath: string;
  page: number;
  pageCount: number;
  query: Record<string, string | undefined>;
}) {
  if (pageCount <= 1) return null;

  function href(target: number) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value) params.set(key, value);
    }
    params.set("page", String(target));
    return `${basePath}?${params.toString()}`;
  }

  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between gap-3 px-5 py-4 border-t border-black/5 text-xs"
    >
      <Link
        href={href(Math.max(1, page - 1))}
        aria-disabled={page <= 1}
        className={`px-3 py-1.5 rounded-lg border border-black/10 font-semibold ${
          page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-gray-50"
        }`}
      >
        Previous
      </Link>
      <span className="text-[#6A716B]">
        Page {page} of {pageCount}
      </span>
      <Link
        href={href(Math.min(pageCount, page + 1))}
        aria-disabled={page >= pageCount}
        className={`px-3 py-1.5 rounded-lg border border-black/10 font-semibold ${
          page >= pageCount ? "pointer-events-none opacity-40" : "hover:bg-gray-50"
        }`}
      >
        Next
      </Link>
    </nav>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`bg-white rounded-2xl border border-black/5 shadow-sm ${className}`}>
      {children}
    </div>
  );
}
