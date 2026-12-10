import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getDoctorAccess } from "@/lib/doctor/auth";
import { logoutAdmin } from "@/actions/auth";
import { ShieldAlert, ArrowLeft, LogOut } from "lucide-react";

export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DoctorUnauthorizedPage() {
  const access = await getDoctorAccess();
  if (access.state === "ok") redirect("/doctor");

  const admin = access.state === "forbidden" ? access.admin : null;
  const isDoctorAccount = admin?.role === "DOCTOR";
  const isAdmin = Boolean(admin && admin.role !== "DOCTOR");

  return (
    <div className="min-h-screen bg-[#F8F9F6] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-3xl p-8 sm:p-10 shadow-xl border border-black/5 text-center">
        <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto mb-4">
          <ShieldAlert className="w-7 h-7" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-[#242824] tracking-tight">
          Doctor Panel access unavailable
        </h1>
        <p className="text-sm text-[#6A716B] mt-2 leading-6">
          {isDoctorAccount
            ? "Your Doctor Panel access may be deactivated or revoked. Please contact your administrator."
            : isAdmin
            ? "This workspace is reserved for doctors and super administrators. Administrative accounts use the admin console."
            : "Please sign in with a doctor or super administrator account."}
        </p>

        <div className="mt-7 flex flex-col gap-2.5">
          {isAdmin && (
            <Link
              href="/admin"
              className="w-full py-3 rounded-full bg-[#104D38] hover:bg-[#175840] text-white text-sm font-bold inline-flex items-center justify-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              Go to admin console
            </Link>
          )}
          {!admin && (
            <Link
              href="/doctor/login"
              className="w-full py-3 rounded-full bg-[#104D38] hover:bg-[#175840] text-white text-sm font-bold inline-flex items-center justify-center gap-2"
            >
              Sign in
            </Link>
          )}
          {admin && (
            <form action={logoutAdmin}>
              <button
                type="submit"
                className="w-full py-3 rounded-full bg-white border border-black/10 text-[#242824] hover:border-[#104D38] text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                Sign out
              </button>
            </form>
          )}
          <Link href="/" className="text-xs font-semibold text-[#6A716B] hover:text-[#104D38] mt-2">
            Return to Suzzmed Healthcare
          </Link>
        </div>
      </div>
    </div>
  );
}
