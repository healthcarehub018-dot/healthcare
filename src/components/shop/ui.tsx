/**
 * Shop UI primitives.
 *
 * Every class here is derived from existing Suzzmed components — the same
 * pill buttons (`rounded-full bg-[#104D38] hover:bg-[#175840]`), the same
 * cards (`bg-white rounded-3xl border border-black/5 shadow-sm`), the same
 * labels (`text-xs font-bold uppercase tracking-wider`), the same focus ring
 * (`focus:ring-2 focus:ring-[#104D38]`). No new theme is introduced.
 */
import React from "react";
import Link from "next/link";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { formatINR } from "@/lib/shop/money";
import { Package, Loader2 } from "lucide-react";

/* ------------------------------------------------------------------ Button */

type ButtonVariant = "primary" | "outline" | "white" | "danger";
type ButtonSize = "sm" | "md" | "lg";

const BUTTON_BASE =
  "inline-flex items-center justify-center gap-2 font-bold transition-all rounded-full disabled:opacity-50 disabled:cursor-not-allowed";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-[#104D38] hover:bg-[#175840] text-white shadow-md hover:shadow-lg",
  outline:
    "bg-white border border-black/10 text-[#242824] hover:border-[#104D38] hover:text-[#104D38]",
  white:
    "bg-white text-[#104D38] hover:bg-[#E9F1E8] shadow-sm",
  danger:
    "bg-red-600 hover:bg-red-700 text-white shadow-sm",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "px-4 py-2 text-xs",
  md: "px-6 py-3 text-sm",
  lg: "px-7 py-4 text-base",
};

export function ShopButton({
  variant = "primary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      className={cn(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)}
      {...props}
    />
  );
}

export function ShopLinkButton({
  variant = "primary",
  size = "md",
  className,
  href,
  ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  href: string;
}) {
  return (
    <Link
      href={href}
      className={cn(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)}
      {...props}
    />
  );
}

/* ------------------------------------------------------------------- Pills */

export function FilterPill({
  active,
  href,
  children,
  className,
}: {
  active?: boolean;
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "px-5 py-2.5 rounded-full text-sm font-semibold transition-all whitespace-nowrap",
        active
          ? "bg-[#104D38] text-white shadow-sm"
          : "bg-white border border-black/5 text-[#242824] hover:border-[#104D38]/40 hover:text-[#104D38]",
        className
      )}
    >
      {children}
    </Link>
  );
}

export function Badge({
  tone = "green",
  children,
  className,
}: {
  tone?: "green" | "amber" | "red" | "gray" | "blue" | "sand";
  children: React.ReactNode;
  className?: string;
}) {
  const tones = {
    green: "bg-[#E9F1E8] text-[#104D38]",
    amber: "bg-amber-100 text-amber-800",
    red: "bg-red-100 text-red-700",
    gray: "bg-gray-100 text-gray-700",
    blue: "bg-[#EAF2F5] text-[#1B6549]",
    sand: "bg-[#F5EDE6] text-[#8a6d4b]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[11px] font-bold tracking-wider uppercase px-3 py-1 rounded-full",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

/* ---------------------------------------------------------- Section header */

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  align = "left",
  className,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  align?: "left" | "center";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 mb-10 sm:mb-12",
        align === "center" ? "items-center text-center" : "sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className={cn(align === "center" && "max-w-2xl")}>
        {eyebrow && (
          <span className="text-xs font-bold tracking-widest uppercase text-[#104D38] block mb-3">
            {eyebrow}
          </span>
        )}
        <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#242824]">
          {title}
        </h2>
        {description && (
          <p className="text-base text-[#6F7770] leading-relaxed mt-3 max-w-2xl">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ Fields */

export function Field({
  label,
  hint,
  error,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
  error?: string;
}) {
  return (
    <div className={className}>
      {label && (
        <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
          {label}
        </label>
      )}
      <input
        className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#104D38] text-sm bg-white"
        {...props}
      />
      {error ? (
        <p className="text-xs text-red-600 mt-1.5">{error}</p>
      ) : hint ? (
        <p className="text-xs text-[#6F7770] mt-1.5">{hint}</p>
      ) : null}
    </div>
  );
}

export function SelectField({
  label,
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
}) {
  return (
    <div className={className}>
      {label && (
        <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
          {label}
        </label>
      )}
      <select
        className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#104D38] text-sm bg-white"
        {...props}
      >
        {children}
      </select>
    </div>
  );
}

export function TextAreaField({
  label,
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  return (
    <div className={className}>
      {label && (
        <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
          {label}
        </label>
      )}
      <textarea
        className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#104D38] text-sm bg-white"
        {...props}
      />
    </div>
  );
}

/* ------------------------------------------------------------------- Price */

export function Price({
  paise,
  className,
  strikethrough = false,
}: {
  paise: number;
  className?: string;
  strikethrough?: boolean;
}) {
  return (
    <span
      className={cn(
        "font-extrabold text-[#104D38] tabular-nums",
        strikethrough && "line-through font-semibold text-[#6F7770]",
        className
      )}
    >
      {formatINR(paise)}
    </span>
  );
}

/* ------------------------------------------------------------- Empty/Load */

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "text-center py-16 px-6 rounded-3xl bg-white border border-black/5",
        className
      )}
    >
      <div className="w-14 h-14 rounded-2xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center mx-auto mb-4">
        <Package className="w-6 h-6" />
      </div>
      <h3 className="text-lg font-bold text-[#242824]">{title}</h3>
      {description && (
        <p className="text-sm text-[#6F7770] mt-2 max-w-md mx-auto">{description}</p>
      )}
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("w-4 h-4 animate-spin", className)} />;
}

/* ------------------------------------------------------------ Status pill */

const STATUS_TONES: Record<string, string> = {
  pending: "bg-gray-100 text-gray-700",
  progress: "bg-[#EAF2F5] text-[#1B6549]",
  success: "bg-[#E9F1E8] text-[#104D38]",
  danger: "bg-red-100 text-red-700",
  muted: "bg-gray-100 text-gray-600",
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  pending_confirmation: "Pending confirmation",
  payment_pending: "Awaiting payment",
  payment_verification: "Payment verification",
  prescription_pending: "Prescription review",
  prescription_approved: "Prescription approved",
  prescription_rejected: "Prescription rejected",
  confirmed: "Confirmed",
  preparing: "Preparing",
  packed: "Packed",
  shipped: "Shipped",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refund_pending: "Refund pending",
  refunded: "Refunded",
  PENDING: "Awaiting review",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  REUPLOAD_REQUESTED: "Re-upload needed",
  SUBMITTED_FOR_VERIFICATION: "Awaiting verification",
  VERIFIED: "Verified",
  REJECTED_PAYMENT: "Rejected",
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

const STATUS_TONE_BY_KEY: Record<string, keyof typeof STATUS_TONES> = {
  payment_pending: "pending",
  pending_confirmation: "pending",
  payment_verification: "progress",
  prescription_pending: "progress",
  prescription_approved: "progress",
  prescription_rejected: "danger",
  confirmed: "success",
  preparing: "progress",
  packed: "progress",
  shipped: "progress",
  out_for_delivery: "progress",
  delivered: "success",
  cancelled: "danger",
  refund_pending: "pending",
  refunded: "muted",
  PENDING: "pending",
  APPROVED: "success",
  REJECTED: "danger",
  REUPLOAD_REQUESTED: "amber" as keyof typeof STATUS_TONES,
  SUBMITTED_FOR_VERIFICATION: "progress",
  VERIFIED: "success",
};

export function StatusPill({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const toneKey = STATUS_TONE_BY_KEY[status] ?? "muted";
  const tone =
    toneKey === "amber" ? "bg-amber-100 text-amber-800" : STATUS_TONES[toneKey];
  return (
    <span
      className={cn(
        "inline-flex items-center text-[11px] font-bold tracking-wider uppercase px-3 py-1 rounded-full",
        tone,
        className
      )}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

/* ------------------------------------------------------------------ Image */

export function ProductImage({
  src,
  alt,
  className,
  imgClassName,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  imgClassName?: string;
}) {
  if (!src) {
    return (
      <div
        className={cn(
          "bg-[#E9F1E8] flex items-center justify-center text-[#104D38]/50",
          className
        )}
        aria-hidden
      >
        <Package className="w-10 h-10" />
      </div>
    );
  }
  return (
    <div className={cn("relative overflow-hidden bg-gray-100", className)}>
      <Image
        src={src}
        alt={alt}
        fill
        sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 400px"
        className={cn("object-cover", imgClassName)}
      />
    </div>
  );
}
