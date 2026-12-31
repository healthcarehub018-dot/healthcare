import { NextRequest, NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { getPlanPreview } from "@/lib/ai/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Locked preview endpoint. Returns ONLY the fields allow-listed by
 * `lib/ai/preview.ts` — the complete plan never leaves the server before the
 * entitlement is unlocked, so there is nothing to strip client-side.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const preview = await getPlanPreview(customer.id, params.id);
  if (!preview) {
    return NextResponse.json({ error: "Plan not found." }, { status: 404 });
  }
  return NextResponse.json(preview);
}
