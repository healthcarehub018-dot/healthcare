/**
 * Prescription file download — owner or admin only.
 * Access rules live in getPrescriptionFile(); nothing here is public and
 * responses are marked private/no-store.
 */
import { NextRequest, NextResponse } from "next/server";
import { getPrescriptionFile } from "@/lib/shop/prescriptions";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { getCurrentAdmin } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const [customer, admin] = await Promise.all([
      getCurrentCustomer(),
      getCurrentAdmin(),
    ]);

    const file = await getPrescriptionFile(params.id, {
      customerId: customer?.id ?? null,
      isAdmin: Boolean(admin),
    });

    if (!file) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    const bytes = Buffer.from(file.data, "base64");
    const safeName = file.filename.replace(/[^A-Za-z0-9._-]/g, "_");
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(bytes.length),
        "Content-Disposition": `inline; filename="${safeName}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch (error) {
    console.error("prescription fetch error:", error);
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
