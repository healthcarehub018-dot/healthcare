/**
 * Search suggestions — type-ahead over meals + products (DB-backed, limited).
 */
import { NextRequest, NextResponse } from "next/server";
import { searchQuerySchema } from "@/lib/shop/schemas";
import { searchSuggestions } from "@/lib/shop/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const parsed = searchQuerySchema.safeParse({
      q: params.get("q") ?? "",
      type: params.get("type") ?? "all",
      limit: params.get("limit") ?? "8",
    });
    if (!parsed.success) {
      return NextResponse.json({ suggestions: [] });
    }
    const suggestions = await searchSuggestions(parsed.data.q, parsed.data.limit);
    return NextResponse.json({ suggestions });
  } catch (error) {
    console.error("search suggest error:", error);
    return NextResponse.json({ suggestions: [] }, { status: 200 });
  }
}
