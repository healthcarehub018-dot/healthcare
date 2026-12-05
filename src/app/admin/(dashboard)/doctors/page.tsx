import React from "react";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentAdmin } from "@/lib/auth";
import {
  Stethoscope,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  UserX,
} from "lucide-react";

export const revalidate = 0;

export default async function AdminDoctorsPage({
  searchParams,
}: {
  searchParams?: { q?: string; status?: string };
}) {
  const admin = await getCurrentAdmin();
  if (!admin || admin.role !== "SUPER_ADMIN") {
    return (
      <div className="p-8 bg-red-50 text-red-700 rounded-2xl border border-red-200 text-sm">
        Access restricted. Only a Super Administrator can manage doctor accounts.
      </div>
    );
  }

  const q = searchParams?.q?.trim() ?? "";
  const status = searchParams?.status ?? "";

  const where = {
    role: "DOCTOR",
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
            {
              doctorProfile: {
                is: { specialization: { contains: q, mode: "insensitive" as const } },
              },
            },
          ],
        }
      : {}),
    ...(status === "active"
      ? { active: true }
      : status === "inactive"
      ? { active: false }
      : status === "revoked"
      ? { doctorProfile: { is: { accessEnabled: false } } }
      : {}),
  };

  const [doctors, total, activeCount, revokedCount] = await Promise.all([
    prisma.adminUser.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        doctorProfile: true,
        _count: { select: { doctorAppointments: true } },
      },
    }),
    prisma.adminUser.count({ where: { role: "DOCTOR" } }),
    prisma.adminUser.count({ where: { role: "DOCTOR", active: true } }),
    prisma.adminUser.count({
      where: {
        role: "DOCTOR",
        doctorProfile: { is: { accessEnabled: false } },
      },
    }),
  ]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#779B7C] block">
            USERS &amp; ACCESS
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
            Doctors
          </h1>
          <p className="text-xs sm:text-sm text-[#6F7770] mt-0.5">
            Create doctor accounts, manage their professional profiles, and
            control Doctor Panel access.
          </p>
        </div>
        <Link
          href="/admin/doctors/new"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#104D38] hover:bg-[#175840] text-white text-xs font-bold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Add doctor
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { label: "Total doctors", value: total, icon: Stethoscope },
          { label: "Active accounts", value: activeCount, icon: ShieldCheck },
          { label: "Panel access revoked", value: revokedCount, icon: ShieldOff },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="bg-white rounded-2xl p-5 border border-black/5 shadow-sm flex items-center justify-between"
            >
              <div>
                <p className="text-xs font-bold text-[#6F7770]">{stat.label}</p>
                <p className="text-3xl font-extrabold text-[#242824] mt-1">
                  {stat.value}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center">
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      <form className="bg-white rounded-2xl border border-black/5 shadow-sm p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6F7770] absolute left-3.5 top-3" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search name, email or specialization"
            className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
          />
        </div>
        <select
          name="status"
          defaultValue={status}
          className="px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold"
        >
          <option value="">All accounts</option>
          <option value="active">Active</option>
          <option value="inactive">Deactivated</option>
          <option value="revoked">Panel access revoked</option>
        </select>
        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-[#104D38] text-white text-xs font-bold hover:bg-[#175840]"
        >
          Filter
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-black/5 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-black/5">
          <h2 className="text-sm font-bold text-[#242824]">
            Doctor accounts ({doctors.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F9F6] text-[#6F7770] uppercase font-bold border-b border-black/5">
              <tr>
                <th className="py-3 px-5">Doctor</th>
                <th className="py-3 px-5">Specialization</th>
                <th className="py-3 px-5">Appointments</th>
                <th className="py-3 px-5">Account</th>
                <th className="py-3 px-5">Panel access</th>
                <th className="py-3 px-5 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 text-[#242824]">
              {doctors.map((doctor) => (
                <tr key={doctor.id} className="hover:bg-gray-50/80 transition-colors">
                  <td className="py-4 px-5">
                    <div className="font-bold">{doctor.name}</div>
                    <div className="text-[10px] text-[#6F7770]">{doctor.email}</div>
                  </td>
                  <td className="py-4 px-5 text-[#6F7770]">
                    {doctor.doctorProfile?.specialization || "Not set"}
                  </td>
                  <td className="py-4 px-5 font-semibold">
                    {doctor._count.doctorAppointments}
                  </td>
                  <td className="py-4 px-5">
                    {doctor.active ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-bold text-[10px] uppercase tracking-wider">
                        <ShieldCheck className="w-3.5 h-3.5" /> Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-700 font-bold text-[10px] uppercase tracking-wider">
                        <UserX className="w-3.5 h-3.5" /> Deactivated
                      </span>
                    )}
                  </td>
                  <td className="py-4 px-5">
                    {doctor.doctorProfile?.accessEnabled ? (
                      <span className="px-2.5 py-1 rounded-full bg-[#E9F1E8] text-[#104D38] font-bold text-[10px] uppercase tracking-wider">
                        Enabled
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-700 font-bold text-[10px] uppercase tracking-wider">
                        Revoked
                      </span>
                    )}
                  </td>
                  <td className="py-4 px-5 text-right">
                    <Link
                      href={`/admin/doctors/${doctor.id}`}
                      className="inline-flex px-3 py-1.5 rounded-lg bg-[#F8F9F6] border border-black/5 font-bold text-[11px] hover:bg-[#E9F1E8] text-[#104D38]"
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
              {doctors.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-gray-400">
                    No doctor accounts match this view.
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
