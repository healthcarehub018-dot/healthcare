import React from "react";
import Link from "next/link";
import { getCurrentAdmin } from "@/lib/auth";
import { ArrowLeft, Stethoscope } from "lucide-react";
import { DoctorCreateForm } from "@/components/admin/DoctorAccountForms";

export const revalidate = 0;

export default async function NewDoctorPage() {
  const admin = await getCurrentAdmin();
  if (!admin || admin.role !== "SUPER_ADMIN") {
    return (
      <div className="p-8 bg-red-50 text-red-700 rounded-2xl border border-red-200 text-sm">
        Access restricted. Only a Super Administrator can create doctor accounts.
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <Link
        href="/admin/doctors"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#104D38] hover:underline"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to doctors
      </Link>

      <div className="pb-5 border-b border-black/5">
        <span className="text-xs font-bold uppercase tracking-widest text-[#779B7C] block">
          USERS &amp; ACCESS
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight flex items-center gap-2">
          <Stethoscope className="w-6 h-6 text-[#104D38]" />
          Add doctor
        </h1>
        <p className="text-xs sm:text-sm text-[#6F7770] mt-0.5">
          Create the sign-in account and the professional profile. Only verified
          qualifications and registration numbers should be entered.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6 sm:p-8">
        <DoctorCreateForm />
      </div>
    </div>
  );
}
