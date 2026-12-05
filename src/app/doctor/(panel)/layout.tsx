import React from "react";
import { redirect } from "next/navigation";
import { getDoctorAccess } from "@/lib/doctor/auth";
import { DoctorShell } from "@/components/doctor/DoctorShell";

export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DoctorPanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const access = await getDoctorAccess();

  if (access.state === "anonymous") {
    redirect("/doctor/login");
  }
  if (access.state === "forbidden") {
    redirect("/doctor/unauthorized");
  }

  const doctor = access.doctor;

  return (
    <DoctorShell
      user={{
        name: doctor.name,
        email: doctor.email,
        role: doctor.role,
        isSuperAdmin: doctor.isSuperAdmin,
        specialization: doctor.profile?.specialization ?? null,
      }}
    >
      {children}
    </DoctorShell>
  );
}
