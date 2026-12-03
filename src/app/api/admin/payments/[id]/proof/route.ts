/**
 * Payment proof download — admin only.
 * Screenshots submitted with a UTR are private financial records; they are
 * served only to a verified admin session and marked no-store.
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentAdmin } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const payment = await prisma.payment.findUnique({
      where: { id: params.id },
      select: {
        proofData: true,
        proofMimeType: true,
        proofFilename: true,
      },
    });

    if (!payment?.proofData) {
      return NextResponse.json({ error: "No proof attached." }, { status: 404 });
    }

    const bytes = Buffer.from(payment.proofData, "base64");
    const safeName = (payment.proofFilename ?? "proof").replace(/[^A-Za-z0-9._-]/g, "_");
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": payment.proofMimeType || "application/octet-stream",
        "Content-Length": String(bytes.length),
        "Content-Disposition": `inline; filename="${safeName}"`,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("payment proof fetch error:", error);
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
