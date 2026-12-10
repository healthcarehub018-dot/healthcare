import { prisma } from "@/lib/db";
import { generateRefCode } from "@/lib/utils";
import { leadSubmissionSchema } from "./schemas";
import type { LeadResult, LeadSubmission } from "./types";

/**
 * Lead creation for the chat assistant.
 *
 * - Reuses the existing Lead model and its validation expectations.
 * - Requires explicit user confirmation (`confirmed: true`) from the client.
 * - Never stores conversation content or health details: `message` is limited
 *   to what the visitor typed in the enquiry box, and internal notes are
 *   always identical (no chat transcript, no medical history).
 * - Skips creating duplicates when the same email enquired recently.
 */

const DUPLICATE_WINDOW_HOURS = 48;

/** Remove control characters and collapse excessive whitespace. */
function sanitizeFreeText(value: string | undefined, max: number): string {
  if (!value) return "";
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > max ? cleaned.slice(0, max).trimEnd() : cleaned;
}

export async function createChatLead(input: LeadSubmission): Promise<LeadResult> {
  const parsed = leadSubmissionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Please check the form and try again.",
    };
  }

  const data = parsed.data;
  const email = data.email.toLowerCase();

  try {
    // 1. Avoid duplicate enquiries for the same person in a short window.
    const existing = await prisma.lead.findFirst({
      where: {
        email: { equals: email, mode: "insensitive" },
        createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_HOURS * 60 * 60 * 1000) },
      },
      orderBy: { createdAt: "desc" },
      select: { referenceCode: true },
    });

    if (existing) {
      return { success: true, duplicate: true, referenceCode: existing.referenceCode };
    }

    // 2. Match an active service when the visitor gave one.
    let serviceId: string | null = null;
    const serviceSlug = data.serviceSlug?.trim();
    if (serviceSlug) {
      const service = await prisma.service.findFirst({
        where: { slug: serviceSlug, status: "ACTIVE" },
        select: { id: true },
      });
      if (service) serviceId = service.id;
    }

    // 3. Create the lead — no conversation content, no health details.
    const referenceCode = generateRefCode("SUZZ");
    const enquiry = sanitizeFreeText(data.message, 600);

    await prisma.lead.create({
      data: {
        referenceCode,
        serviceId,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone ? sanitizeFreeText(data.phone, 30) : null,
        message: enquiry || null,
        preferredContact: "email",
        source: "chatbot",
        status: "NEW",
        consentAcceptedAt: new Date(),
        internalNotes:
          "Enquiry submitted through the website chat assistant. No medical details captured.",
      },
    });

    return { success: true, referenceCode };
  } catch (_error) {
    console.error("Failed to create chat lead.");
    return {
      success: false,
      error: "We couldn't send that just now. Please try again or contact us directly.",
    };
  }
}
