import React from "react";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { prisma } from "@/lib/db";
import { Badge, EmptyState, SectionHeading } from "@/components/shop/ui";
import { NewRequestForm } from "@/components/shop/NewRequestForm";

export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, "green" | "amber" | "gray" | "sand"> = {
  OPEN: "sand",
  IN_PROGRESS: "amber",
  RESOLVED: "green",
  CLOSED: "gray",
};

export default async function RequestsPage() {
  const customer = await getCurrentCustomer();
  if (!customer) return null; // layout gates

  const requests = await prisma.supportRequest.findMany({
    where: { customerId: customer.id },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="space-y-8">
      <SectionHeading
        eyebrow="Support"
        title="Your Requests"
        description="Track support requests you have raised about orders or your account."
      />

      <div className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm">
        <h2 className="font-semibold text-[#242824] mb-4">Raise a new request</h2>
        <NewRequestForm />
      </div>

      {requests.length === 0 ? (
        <EmptyState
          title="No requests yet"
          description="Requests you submit will appear here with their status."
        />
      ) : (
        <div className="space-y-4">
          {requests.map((request) => (
            <div
              key={request.id}
              className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-2"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-[#242824]">
                  {request.subject}
                </span>
                <Badge tone={STATUS_TONE[request.status] ?? "sand"}>
                  {request.status.replace(/_/g, " ")}
                </Badge>
              </div>
              <p className="text-sm text-[#5C635C] whitespace-pre-line">
                {request.message}
              </p>
              <p className="text-xs text-[#6A716B]">
                Raised {new Date(request.createdAt).toLocaleString()}
                {request.orderId ? ` · Order ${request.orderId}` : ""}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
