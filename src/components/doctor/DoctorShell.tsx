"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutDoctorAction } from "@/actions/doctor";
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  Clock,
  UserRound,
  LogOut,
  Menu,
  X,
  ExternalLink,
  Stethoscope,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";

export interface DoctorShellUser {
  name: string;
  email: string;
  role: string;
  isSuperAdmin: boolean;
  specialization: string | null;
}

const NAV = [
  { label: "Overview", href: "/doctor", icon: LayoutDashboard },
  { label: "Appointments", href: "/doctor/appointments", icon: CalendarDays },
  { label: "Patients", href: "/doctor/patients", icon: Users },
  { label: "Schedule", href: "/doctor/schedule", icon: Clock },
  { label: "Profile", href: "/doctor/profile", icon: UserRound },
];

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function DoctorShell({
  user,
  children,
}: {
  user: DoctorShellUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const sidebar = (
    <div className="flex flex-col h-full bg-[#104D38] text-white select-none">
      <div className="p-6 border-b border-white/10 flex items-center justify-between">
        <Link href="/doctor" className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-[#779B7C] flex items-center justify-center font-bold text-white text-lg">
            S
          </div>
          <div>
            <span className="font-bold text-base tracking-tight block">Suzzmed Care</span>
            <span className="text-[10px] text-[#779B7C] font-semibold tracking-wider uppercase block">
              Doctor Workspace
            </span>
          </div>
        </Link>
        <Link
          href="/"
          target="_blank"
          title="Open public website"
          className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors"
        >
          <ExternalLink className="w-4 h-4" />
        </Link>
      </div>

      <div className="px-6 py-4 border-b border-white/10 bg-white/5 flex items-center gap-3">
        <div className="w-9 h-9 rounded-full bg-[#779B7C]/40 text-[#E9F1E8] flex items-center justify-center font-bold text-sm shrink-0">
          {initials(user.name) || "DR"}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-white truncate">{user.name}</p>
          <p className="text-[10px] text-[#779B7C] truncate">
            {user.isSuperAdmin ? "Super Administrator" : user.specialization || "Doctor"}
          </p>
        </div>
      </div>

      {user.isSuperAdmin && (
        <div className="mx-4 mt-4 rounded-xl bg-white/10 px-3 py-2.5 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-[#A8C7AD] shrink-0 mt-0.5" />
          <p className="text-[10px] leading-4 text-white/80">
            Super Admin view: all doctors&apos; appointments and patients are visible.
          </p>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-1" aria-label="Doctor panel">
        <h4 className="text-[10px] font-bold tracking-widest text-[#779B7C] uppercase px-3 mb-2">
          CLINICAL WORKSPACE
        </h4>
        {NAV.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href ||
            (item.href !== "/doctor" && pathname.startsWith(`${item.href}/`));
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                active
                  ? "bg-white text-[#104D38] shadow-sm"
                  : "text-white/80 hover:text-white hover:bg-white/10"
              }`}
            >
              <Icon
                className={`w-4 h-4 ${active ? "text-[#104D38]" : "text-[#779B7C]"}`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {user.isSuperAdmin && (
        <div className="px-4 pb-2">
          <Link
            href="/admin"
            className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-white/15 text-[11px] font-semibold text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <span>Open admin console</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      <div className="p-4 border-t border-white/10">
        <form action={logoutDoctorAction}>
          <button
            type="submit"
            className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-red-500/20 text-white hover:text-red-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F9F6] text-[#242824] flex flex-col lg:flex-row font-sans">
      <div className="lg:hidden bg-[#104D38] text-white px-4 py-3 flex items-center justify-between sticky top-0 z-40 shadow-md">
        <Link href="/doctor" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-[#779B7C] flex items-center justify-center font-bold text-white text-base">
            S
          </div>
          <div>
            <span className="font-bold text-sm block leading-4">Suzzmed Care</span>
            <span className="text-[9px] text-[#A8C7AD] uppercase tracking-wider">
              Doctor Workspace
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((open) => !open)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
          className="p-2 rounded-lg text-white hover:bg-white/10"
        >
          {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/60">
          <div className="fixed inset-y-0 left-0 w-72 max-w-full">{sidebar}</div>
        </div>
      )}

      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0 overflow-hidden shadow-xl">
        {sidebar}
      </aside>

      <div className="flex-1 min-w-0 flex flex-col min-h-screen overflow-x-hidden">
        <header className="hidden lg:flex items-center justify-between gap-4 px-8 py-4 border-b border-black/5 bg-white/70 backdrop-blur">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#6F7770]">
            <Stethoscope className="w-4 h-4 text-[#104D38]" aria-hidden="true" />
            <span>Clinical workspace</span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="text-[#6F7770]">{user.email}</span>
            <span className="px-2.5 py-1 rounded-full bg-[#E9F1E8] text-[#104D38] font-bold text-[10px] uppercase tracking-wider">
              {user.isSuperAdmin ? "SUPER_ADMIN" : "DOCTOR"}
            </span>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
