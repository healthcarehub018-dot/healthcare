import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentAdmin } from "@/lib/auth";
import {
  setDoctorAccessFormAction,
  setDoctorActiveFormAction,
} from "@/actions/doctor-admin";
import { DoctorEditForm, DoctorPasswordForm } from "@/components/admin/DoctorAccountForms";
import { DoctorScheduleManager } from "@/components/admin/DoctorScheduleManager";
import { ConfirmSubmitButton } from "@/components/admin/ConfirmSubmitButton";
import {
  ArrowLeft,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  UserX,
  History,
  CalendarDays,
} from "lucide-react";

export const revalidate = 0;

export default async function DoctorDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const admin = await getCurrentAdmin();
  if (!admin || admin.role !== "SUPER_ADMIN") {
    return (
      <div className="p-8 bg-red-50 text-red-700 rounded-2xl border border-red-200 text-sm">
        Access restricted. Only a Super Administrator can manage doctor accounts.
      </div>
    );
  }

  const doctor = await prisma.adminUser.findFirst({
    where: { id: params.id, role: "DOCTOR" },
    include: {
      doctorProfile: true,
      _count: { select: { doctorAppointments: true } },
    },
  });
  if (!doctor) notFound();

  const auditEntityIds = [
    doctor.id,
    ...(doctor.doctorProfile ? [doctor.doctorProfile.id] : []),
  ];
  const auditLogs = await prisma.auditLog.findMany({
    where: {
      entityId: { in: auditEntityIds },
      entityType: {
        in: ["DOCTOR_ACCOUNT", "DOCTOR_PROFILE", "AUTH", "DOCTOR_SCHEDULE", "DOCTOR_TIME_OFF"],
      },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  const upcomingAppointments = await prisma.appointment.count({
    where: {
      doctorId: doctor.id,
      status: { notIn: ["COMPLETED", "CANCELLED"] },
    },
  });

  const [schedules, timeOffs] = await Promise.all([
    prisma.doctorSchedule.findMany({
      where: { doctorId: doctor.id },
      orderBy: { weekday: "asc" },
    }),
    prisma.doctorTimeOff.findMany({
      where: { doctorId: doctor.id },
      orderBy: { date: "asc" },
      take: 60,
    }),
  ]);

  return (
    <div className="space-y-6">
      <Link
        href="/admin/doctors"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#104D38] hover:underline"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to doctors
      </Link>

      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-5 border-b border-black/5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
            DOCTOR ACCOUNT
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
            {doctor.name}
          </h1>
          <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">{doctor.email}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
              doctor.active
                ? "bg-emerald-100 text-emerald-800"
                : "bg-red-100 text-red-700"
            }`}
          >
            {doctor.active ? (
              <UserCheck className="w-3.5 h-3.5" />
            ) : (
              <UserX className="w-3.5 h-3.5" />
            )}
            {doctor.active ? "Account active" : "Account deactivated"}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
              doctor.doctorProfile?.accessEnabled
                ? "bg-[#E9F1E8] text-[#104D38]"
                : "bg-red-100 text-red-700"
            }`}
          >
            {doctor.doctorProfile?.accessEnabled ? (
              <ShieldCheck className="w-3.5 h-3.5" />
            ) : (
              <ShieldOff className="w-3.5 h-3.5" />
            )}
            {doctor.doctorProfile?.accessEnabled
              ? "Panel access enabled"
              : "Panel access revoked"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-5">
          <p className="text-xs font-bold text-[#6A716B]">Assigned appointments</p>
          <p className="text-3xl font-extrabold text-[#242824] mt-1">
            {doctor._count.doctorAppointments}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-5">
          <p className="text-xs font-bold text-[#6A716B]">Open appointments</p>
          <p className="text-3xl font-extrabold text-[#242824] mt-1">
            {upcomingAppointments}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-5">
          <p className="text-xs font-bold text-[#6A716B]">Years of experience</p>
          <p className="text-3xl font-extrabold text-[#242824] mt-1">
            {doctor.doctorProfile?.yearsExperience ?? "—"}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-black/5 shadow-sm p-6">
          <h2 className="text-lg font-bold text-[#242824] mb-1">Professional profile</h2>
          <p className="text-xs text-[#6A716B] mb-5">
            Changes are recorded in the audit log. Role and permissions are not editable here.
          </p>
          <DoctorEditForm
            doctor={{
              id: doctor.id,
              name: doctor.name,
              email: doctor.email,
              phone: doctor.doctorProfile?.phone ?? "",
              qualification: doctor.doctorProfile?.qualification ?? "",
              specialization: doctor.doctorProfile?.specialization ?? "",
              registrationNumber: doctor.doctorProfile?.registrationNumber ?? "",
              yearsExperience: doctor.doctorProfile?.yearsExperience?.toString() ?? "",
              bio: doctor.doctorProfile?.bio ?? "",
            }}
          />
        </div>

        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6 space-y-4">
            <h2 className="text-sm font-bold text-[#242824]">Account &amp; access</h2>

            <form action={setDoctorActiveFormAction} className="space-y-2">
              <input type="hidden" name="userId" value={doctor.id} />
              <input type="hidden" name="value" value={doctor.active ? "false" : "true"} />
              <p className="text-[11px] text-[#6A716B]">
                Deactivating blocks sign-in immediately but keeps all historical
                appointments and notes.
              </p>
              <ConfirmSubmitButton
                confirmMessage={
                  doctor.active
                    ? "Deactivate this doctor account? They will be signed out on their next request."
                    : "Activate this doctor account?"
                }
                className={`w-full py-2.5 rounded-xl text-xs font-bold ${
                  doctor.active
                    ? "bg-red-50 text-red-700 hover:bg-red-100 border border-red-200"
                    : "bg-[#104D38] text-white hover:bg-[#175840]"
                }`}
              >
                {doctor.active ? "Deactivate account" : "Activate account"}
              </ConfirmSubmitButton>
            </form>

            <form action={setDoctorAccessFormAction} className="space-y-2 pt-3 border-t border-black/5">
              <input type="hidden" name="userId" value={doctor.id} />
              <input
                type="hidden"
                name="value"
                value={doctor.doctorProfile?.accessEnabled ? "false" : "true"}
              />
              <p className="text-[11px] text-[#6A716B]">
                Revoking panel access keeps the account active but blocks every
                /doctor page and API immediately.
              </p>
              <ConfirmSubmitButton
                confirmMessage={
                  doctor.doctorProfile?.accessEnabled
                    ? "Revoke Doctor Panel access for this doctor?"
                    : "Grant Doctor Panel access to this doctor?"
                }
                className={`w-full py-2.5 rounded-xl text-xs font-bold ${
                  doctor.doctorProfile?.accessEnabled
                    ? "bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200"
                    : "bg-[#104D38] text-white hover:bg-[#175840]"
                }`}
              >
                {doctor.doctorProfile?.accessEnabled
                  ? "Revoke panel access"
                  : "Grant panel access"}
              </ConfirmSubmitButton>
            </form>
          </div>

          <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6 space-y-3">
            <h2 className="text-sm font-bold text-[#242824]">Reset credentials</h2>
            <p className="text-[11px] text-[#6A716B]">
              Set a new password and share it through a secure channel. The
              doctor can change it from their profile after signing in.
            </p>
            <DoctorPasswordForm userId={doctor.id} />
          </div>

          <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6">
            <h2 className="text-sm font-bold text-[#242824] flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#104D38]" />
              Appointments
            </h2>
            <p className="text-[11px] text-[#6A716B] mt-1">
              Assign or update appointments from{" "}
              <Link href="/admin/appointments" className="font-bold text-[#104D38] hover:underline">
                Admin → Appointments
              </Link>
              .
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6">
        <h2 className="text-lg font-bold text-[#242824] mb-1 flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-[#104D38]" />
          Booking schedule &amp; availability
        </h2>
        <p className="text-xs text-[#6A716B] mb-5">
          These hours drive the public booking calendar at /appointments/book.
          Saving a schedule never modifies existing appointments.
        </p>
        <DoctorScheduleManager
          doctorId={doctor.id}
          schedules={schedules.map((s) => ({
            weekday: s.weekday,
            startTime: s.startTime,
            endTime: s.endTime,
            breakStart: s.breakStart,
            breakEnd: s.breakEnd,
            slotDurationMinutes: s.slotDurationMinutes,
            active: s.active,
          }))}
          timeOffs={timeOffs.map((t) => ({ date: t.date, reason: t.reason }))}
        />
      </div>

      <div className="bg-white rounded-2xl border border-black/5 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-black/5 flex items-center gap-2">
          <History className="w-4 h-4 text-[#104D38]" />
          <h2 className="text-sm font-bold text-[#242824]">Account activity</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F9F6] text-[#6A716B] uppercase font-bold border-b border-black/5">
              <tr>
                <th className="py-3 px-5">Timestamp</th>
                <th className="py-3 px-5">Actor</th>
                <th className="py-3 px-5">Action</th>
                <th className="py-3 px-5">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 text-[#242824]">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-3 px-5 text-[#6A716B] whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-5 font-semibold">
                    {log.adminName || "System"}
                  </td>
                  <td className="py-3 px-5">
                    <span className="px-2 py-0.5 rounded bg-gray-100 font-mono text-[10px] font-bold">
                      {log.action}
                    </span>
                  </td>
                  <td className="py-3 px-5">{log.summary}</td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-gray-400">
                    No account activity recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
