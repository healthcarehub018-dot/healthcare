import React from "react";
import { redirect } from "next/navigation";
import { getDoctorAccess } from "@/lib/doctor/auth";
import { DoctorLoginForm } from "@/components/doctor/DoctorLoginForm";

export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DoctorLoginPage({
  searchParams,
}: {
  searchParams?: { next?: string };
}) {
  const access = await getDoctorAccess();
  if (access.state === "ok") redirect("/doctor");

  const nextPath =
    searchParams?.next && searchParams.next.startsWith("/doctor")
      ? searchParams.next
      : "/doctor";

  return <DoctorLoginForm nextPath={nextPath} />;
}
