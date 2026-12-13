import React from "react";
import Link from "next/link";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { prisma } from "@/lib/db";
import { Badge, EmptyState, SectionHeading } from "@/components/shop/ui";

export const dynamic = "force-dynamic";

const SOURCE_LABEL: Record<string, string> = {
  assessment: "Health assessment",
  contact: "Contact form",
};

export default async function AssessmentsPage() {
  const customer = await getCurrentCustomer();
  if (!customer) return null; // layout gates

  // Read-only: submissions made with this email address. Nothing is linked
  // or modified here.
  const leads = await prisma.lead.findMany({
    where: { email: { equals: customer.email, mode: "insensitive" } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return (
    <div className="space-y-8">
      <SectionHeading
        eyebrow="History"
        title="Your Assessments"
        description="Assessments and enquiries you have submitted with this email address."
      />

      {leads.length === 0 ? (
        <EmptyState
          title="No assessments yet"
          description="Complete an assessment and your results and follow-up status will appear here."
          action={
            <Link
              href="/assessment"
              className="inline-flex items-center px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840]"
            >
              Start an assessment
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {leads.map((lead) => (
            <div
              key={lead.id}
              className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-2"
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-[#242824]">
                    {lead.goalCategory ||
                      SOURCE_LABEL[lead.source ?? ""] ||
                      "Submission"}
                  </span>
                  <Badge tone="gray">{lead.referenceCode}</Badge>
                </div>
                <Badge tone={lead.status === "CLOSED" ? "green" : "sand"}>
                  {lead.status.replace(/_/g, " ")}
                </Badge>
              </div>
              {lead.message && (
                <p className="text-sm text-[#5C635C] line-clamp-3">
                  {lead.message}
                </p>
              )}
              <p className="text-xs text-[#6A716B]">
                Submitted {new Date(lead.createdAt).toLocaleDateString()}
                {lead.source ? ` · ${SOURCE_LABEL[lead.source] ?? lead.source}` : ""}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
