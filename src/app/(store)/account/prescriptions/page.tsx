import React from "react";
import { formatDateTime } from "@/lib/format";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { Badge, EmptyState, SectionHeading } from "@/components/shop/ui";

export const dynamic = "force-dynamic";

export default async function AccountPrescriptionsPage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/account");

  const prescriptions = await prisma.prescription.findMany({
    where: { customerId: customer.id },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <SectionHeading
          eyebrow="Pharmacy Compliance"
          title="Your Prescriptions"
          description="Prescriptions are stored privately and reviewed by our clinical team."
        />
        <Link
          href="/account"
          className="text-sm font-semibold text-[#104D38] hover:underline"
        >
          ← Back to Account
        </Link>
      </div>

      {prescriptions.length === 0 ? (
        <EmptyState
          title="No prescriptions uploaded"
          description="When you upload a prescription during checkout, its verification status will appear here."
        />
      ) : (
        <div className="space-y-4">
          {prescriptions.map((rx) => (
            <div
              key={rx.id}
              className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#242824]">
                    {rx.filename || "Prescription"}
                  </span>
                  <Badge
                    tone={
                      rx.status === "APPROVED"
                        ? "green"
                        : rx.status === "REJECTED"
                          ? "amber"
                          : "sand"
                    }
                  >
                    {rx.status}
                  </Badge>
                </div>
                <p className="text-xs text-[#6A716B]">
                  Uploaded {formatDateTime(rx.createdAt)}
                </p>
                {rx.reviewNotes && (
                  <p className="text-xs text-[#242824] mt-1">Note: {rx.reviewNotes}</p>
                )}
              </div>
              <a
                href={`/api/prescriptions/${rx.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-full bg-[#E9F1E8] text-[#104D38] text-xs font-semibold hover:bg-[#104D38] hover:text-white transition-colors self-start sm:self-auto"
              >
                View Document
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
