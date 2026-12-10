import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentDoctor } from "@/lib/doctor/auth";
import {
  DoctorPageHeader,
  Card,
} from "@/components/doctor/ui";
import {
  DoctorProfileForm,
  DoctorPasswordChangeForm,
} from "@/components/doctor/DoctorProfileForms";
import {
  ShieldCheck,
  Lock,
  Stethoscope,
  BadgeCheck,
  Mail,
  UserRound,
} from "lucide-react";

export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DoctorProfilePage() {
  const doctor = await getCurrentDoctor();
  if (!doctor) redirect("/doctor/unauthorized");

  const profile = doctor.profile;

  return (
    <div className="space-y-8">
      <DoctorPageHeader
        eyebrow="ACCOUNT"
        title="Profile"
        description="Update your contact details and professional description. Role, account status and verification fields are controlled by administrators."
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          <Card className="p-6">
            <h2 className="text-base font-bold text-[#242824] mb-1 flex items-center gap-2">
              <UserRound className="w-4 h-4 text-[#104D38]" />
              Account details
            </h2>
            <p className="text-xs text-[#6A716B] mb-4">
              These fields are read-only in the Doctor Panel.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Full name
                </p>
                <p className="font-semibold text-[#242824]">{doctor.name}</p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Email
                </p>
                <p className="font-semibold text-[#242824] break-all inline-flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#5C775F]" />
                  {doctor.email}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Role
                </p>
                <p className="font-semibold text-[#242824]">
                  {doctor.isSuperAdmin ? "Super Administrator" : "Doctor"}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                  Account status
                </p>
                <p className="font-semibold text-emerald-700 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Active
                </p>
              </div>
              {!doctor.isSuperAdmin && (
                <>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                      Qualification
                    </p>
                    <p className="font-semibold text-[#242824] inline-flex items-center gap-1.5">
                      <BadgeCheck className="w-3.5 h-3.5 text-[#5C775F]" />
                      {profile?.qualification || "Not recorded"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                      Specialization
                    </p>
                    <p className="font-semibold text-[#242824] inline-flex items-center gap-1.5">
                      <Stethoscope className="w-3.5 h-3.5 text-[#5C775F]" />
                      {profile?.specialization || "Not recorded"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                      Registration / licence
                    </p>
                    <p className="font-semibold text-[#242824]">
                      {profile?.registrationNumber || "Not recorded"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A716B]">
                      Years of experience
                    </p>
                    <p className="font-semibold text-[#242824]">
                      {profile?.yearsExperience ?? "Not recorded"}
                    </p>
                  </div>
                </>
              )}
            </div>
          </Card>

          {doctor.isSuperAdmin ? (
            <Card className="p-6">
              <h2 className="text-base font-bold text-[#242824] mb-2">
                Super Administrator profile
              </h2>
              <p className="text-sm text-[#6A716B]">
                Clinical profile fields belong to doctor accounts. Manage doctor
                accounts from{" "}
                <Link
                  href="/admin/doctors"
                  className="font-bold text-[#104D38] hover:underline"
                >
                  Admin → Doctors
                </Link>
                .
              </p>
            </Card>
          ) : (
            <Card className="p-6">
              <h2 className="text-base font-bold text-[#242824] mb-1">
                Editable details
              </h2>
              <p className="text-xs text-[#6A716B] mb-4">
                You can update your phone number, photo URL and professional
                description. Qualification, specialization and registration are
                verified by administrators.
              </p>
              <DoctorProfileForm
                phone={profile?.phone ?? ""}
                photoUrl={profile?.photoUrl ?? ""}
                bio={profile?.bio ?? ""}
              />
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="text-sm font-bold text-[#242824] mb-1 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#104D38]" />
              Password
            </h2>
            <p className="text-[11px] text-[#6A716B] mb-4">
              Use at least 8 characters. You will stay signed in after changing it.
            </p>
            <DoctorPasswordChangeForm />
          </Card>

          <Card className="p-6">
            <h2 className="text-sm font-bold text-[#242824] mb-2">
              Access and permissions
            </h2>
            <p className="text-[11px] leading-5 text-[#6A716B]">
              Your role and Doctor Panel access can only be changed by a super
              administrator. If access is revoked, every /doctor page is blocked
              on the next request.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
