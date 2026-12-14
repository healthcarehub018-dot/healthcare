"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { getCurrentAdmin, getCurrentContentAdmin } from "@/lib/auth";
import { revalidatePublicContent } from "@/lib/revalidate";
import {
  canManageAdminAccounts,
  filterSettingsKeys,
  isExternalHref,
  normalizeAdminAccountRole,
  parseContentSectionForm,
  parseNavigationItemForm,
  parseOptionalInt,
} from "@/lib/cms-policy";

// Helper for security & auditing
// `content: false` is reserved for flows every role may use (lead updates).
async function ensureAdmin(options: { content?: boolean } = {}) {
  const admin =
    options.content === false ? await getCurrentAdmin() : await getCurrentContentAdmin();
  if (!admin) {
    throw new Error("Unauthorized. Please log in.");
  }
  return admin;
}

type Admin = NonNullable<Awaited<ReturnType<typeof getCurrentAdmin>>>;

/** Writes the audit row every mutation in this file is required to leave. */
async function audit(
  admin: Admin,
  entry: {
    entityType: string;
    entityId?: string;
    action: string;
    summary: string;
  }
): Promise<void> {
  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      ...entry,
    },
  });
}

// 1. UPDATE CONTENT SECTION (CMS)
export async function updateContentSection(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();
  const parsed = parseContentSectionForm(formData);
  if (!parsed) throw new Error("Missing pageKey/sectionKey for the content section.");

  const { pageKey, sectionKey, data } = parsed;

  // Only the fields the posted form actually carries are written, so a
  // partial editor can never blank columns it does not render.
  await prisma.contentSection.upsert({
    where: { pageKey_sectionKey: { pageKey, sectionKey } },
    update: data,
    create: {
      pageKey,
      sectionKey,
      sectionType: "CMS_SECTION",
      ...data,
    },
  });

  await audit(admin, {
    entityType: "CMS",
    entityId: `${pageKey}:${sectionKey}`,
    action: "UPDATE",
    summary: `Updated CMS section [${sectionKey}] on page [${pageKey}]`,
  });

  revalidatePath("/");
  revalidatePath("/weight-loss");
  revalidatePath("/admin/homepage");
  revalidatePath("/admin/landing-page");
  revalidatePublicContent();
}

// 2. SERVICES CRUD
export async function saveService(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();
  const id = formData.get("id") as string | null;
  const slug = formData.get("slug") as string;
  const title = formData.get("title") as string;
  const eyebrow = formData.get("eyebrow") as string;
  const summary = formData.get("summary") as string;
  const description = formData.get("description") as string;
  const heroImage = formData.get("heroImage") as string;
  const status = formData.get("status") as string;
  const ctaText = formData.get("ctaText") as string;
  const ctaUrl = formData.get("ctaUrl") as string;

  // Optional booking config — empty input means "not configured" (null), so
  // the booking UI never displays a fee/duration that was not set here.
  const feeRupees = parseOptionalInt(formData.get("consultationFee"), 100_000);
  const consultationFeePaise = feeRupees === null ? null : feeRupees * 100;
  const durationMinutes = parseOptionalInt(formData.get("durationMinutes"), 600);

  if (id) {
    await prisma.service.update({
      where: { id },
      data: {
        slug,
        title,
        eyebrow,
        summary,
        description,
        heroImage,
        status,
        ctaText,
        ctaUrl,
        consultationFeePaise,
        durationMinutes,
      },
    });
  } else {
    await prisma.service.create({
      data: {
        slug,
        title,
        eyebrow,
        summary,
        description,
        heroImage,
        status: status || "ACTIVE",
        ctaText,
        ctaUrl,
        consultationFeePaise,
        durationMinutes,
      },
    });
  }

  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "SERVICE",
      entityId: id || slug,
      action: id ? "UPDATE" : "CREATE",
      summary: `${id ? "Updated" : "Created"} service: ${title}`,
    },
  });

  revalidatePath("/");
  revalidatePath("/programs");
  revalidatePath(`/services/${slug}`);
  revalidatePath("/admin/services");
  revalidatePublicContent();
}

/** Update only the booking config (fee/duration) of an existing service. */
export async function setServiceBookingConfigAction(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  // Admin enters rupees; stored as paise (integer minor units).
  const feeRupees = parseOptionalInt(formData.get("consultationFee"), 100_000);
  const consultationFeePaise = feeRupees === null ? null : feeRupees * 100;
  const durationMinutes = parseOptionalInt(formData.get("durationMinutes"), 600);

  const service = await prisma.service.findUnique({
    where: { id },
    select: { title: true, slug: true },
  });
  if (!service) return;

  await prisma.service.update({
    where: { id },
    data: { consultationFeePaise, durationMinutes },
  });
  await audit(admin, {
    entityType: "SERVICE",
    entityId: id,
    action: "UPDATE",
    summary: `Booking config updated for ${service.title} (fee=${consultationFeePaise ?? "none"}, duration=${durationMinutes ?? "none"})`,
  });
  // Fee/duration render on the public service, program and home pages —
  // revalidating only the admin screen left them stale until the ISR TTL.
  revalidatePath("/");
  revalidatePath("/programs");
  revalidatePath(`/services/${service.slug}`);
  revalidatePath("/admin/services");
  revalidatePublicContent();
}

export async function deleteService(id: string): Promise<void> {
  const admin = await ensureAdmin();
  const s = await prisma.service.delete({ where: { id } });

  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "SERVICE",
      entityId: id,
      action: "DELETE",
      summary: `Deleted service: ${s.title}`,
    },
  });

  revalidatePath("/");
  revalidatePath("/programs");
  revalidatePath("/admin/services");
  revalidatePublicContent();
}

// 3. PROGRAMS CRUD
export async function saveProgram(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();
  const id = formData.get("id") as string | null;
  const title = formData.get("title") as string;
  const slug = formData.get("slug") as string;
  const serviceId = (formData.get("serviceId") as string) || null;
  const description = formData.get("description") as string;
  const priceDisplay = formData.get("priceDisplay") as string;
  const priceNote = formData.get("priceNote") as string;
  const image = formData.get("image") as string;
  const availability = formData.get("availability") as string;
  const active = formData.get("active") === "true";
  const ctaLabel = formData.get("ctaLabel") as string;
  const ctaDestination = formData.get("ctaDestination") as string;

  if (id) {
    await prisma.program.update({
      where: { id },
      data: {
        title,
        slug,
        serviceId: serviceId || null,
        description,
        priceDisplay,
        priceNote,
        image,
        availability,
        active,
        ctaLabel,
        ctaDestination,
      },
    });
  } else {
    await prisma.program.create({
      data: {
        title,
        slug,
        serviceId: serviceId || null,
        description,
        priceDisplay,
        priceNote,
        image,
        availability: availability || "AVAILABLE",
        active,
        ctaLabel,
        ctaDestination,
      },
    });
  }

  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "PROGRAM",
      entityId: id || slug,
      action: id ? "UPDATE" : "CREATE",
      summary: `${id ? "Updated" : "Created"} program: ${title}`,
    },
  });

  revalidatePath("/programs");
  revalidatePath("/weight-loss");
  revalidatePath("/admin/programs");
  revalidatePublicContent();
}

export async function deleteProgram(id: string): Promise<void> {
  const admin = await ensureAdmin();
  const p = await prisma.program.delete({ where: { id } });

  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "PROGRAM",
      entityId: id,
      action: "DELETE",
      summary: `Deleted program: ${p.title}`,
    },
  });

  revalidatePath("/programs");
  revalidatePath("/weight-loss");
  revalidatePath("/admin/programs");
  revalidatePublicContent();
}

// 4. LEADS STATUS & NOTES
export async function updateLead(formData: FormData): Promise<void> {
  // Leads are the SUPPORT role's core workflow — allowed for every role.
  const admin = await ensureAdmin({ content: false });
  const id = formData.get("id") as string;
  const status = formData.get("status") as string;
  const internalNotes = formData.get("internalNotes") as string;

  const lead = await prisma.lead.update({
    where: { id },
    data: {
      status,
      internalNotes,
    },
  });

  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "LEAD",
      entityId: id,
      action: "STATUS_CHANGE",
      summary: `Updated lead [${lead.referenceCode}] status to ${status}`,
    },
  });

  revalidatePath("/admin/leads");
  revalidatePath("/admin");
}

// 5. TESTIMONIALS
export async function saveTestimonial(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();
  const id = formData.get("id") as string | null;
  const name = formData.get("name") as string;
  const roleOrLocation = formData.get("roleOrLocation") as string;
  const quote = formData.get("quote") as string;
  const image = formData.get("image") as string;
  const rating = Number(formData.get("rating") || 5);
  const serviceCategory = formData.get("serviceCategory") as string;
  const consentVerified = formData.get("consentVerified") === "true";
  const status = formData.get("status") as string;

  const finalStatus = consentVerified ? status : "DRAFT";

  if (id) {
    await prisma.testimonial.update({
      where: { id },
      data: {
        name,
        roleOrLocation,
        quote,
        image,
        rating,
        serviceCategory,
        consentVerified,
        status: finalStatus,
      },
    });
  } else {
    await prisma.testimonial.create({
      data: {
        name,
        roleOrLocation,
        quote,
        image,
        rating,
        serviceCategory,
        consentVerified,
        status: finalStatus,
      },
    });
  }

  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "TESTIMONIAL",
      entityId: id || name,
      action: id ? "UPDATE" : "CREATE",
      summary: `${id ? "Updated" : "Created"} testimonial for ${name}`,
    },
  });

  revalidatePath("/");
  revalidatePath("/reviews");
  revalidatePath("/admin/testimonials");
  revalidatePublicContent();
}

export async function deleteTestimonial(id: string): Promise<void> {
  const admin = await ensureAdmin();
  await prisma.testimonial.delete({ where: { id } });

  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "TESTIMONIAL",
      entityId: id,
      action: "DELETE",
      summary: `Deleted testimonial ${id}`,
    },
  });

  revalidatePath("/");
  revalidatePath("/reviews");
  revalidatePath("/admin/testimonials");
  revalidatePublicContent();
}

// 6. FAQS
export async function saveFAQ(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();
  const id = formData.get("id") as string | null;
  const pageKey = (formData.get("pageKey") as string) || "all";
  const category = (formData.get("category") as string) || "General";
  const question = formData.get("question") as string;
  const answer = formData.get("answer") as string;
  const published = formData.get("published") === "true";

  if (id) {
    await prisma.fAQ.update({
      where: { id },
      data: { pageKey, category, question, answer, published },
    });
  } else {
    await prisma.fAQ.create({
      data: { pageKey, category, question, answer, published },
    });
  }

  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "FAQ",
      entityId: id || question,
      action: id ? "UPDATE" : "CREATE",
      summary: `${id ? "Updated" : "Created"} FAQ: ${question}`,
    },
  });

  revalidatePath("/");
  revalidatePath("/faq");
  revalidatePath("/weight-loss");
  revalidatePath("/admin/faqs");
  revalidatePublicContent();
}

export async function deleteFAQ(id: string): Promise<void> {
  const admin = await ensureAdmin();
  await prisma.fAQ.delete({ where: { id } });

  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "FAQ",
      entityId: id,
      action: "DELETE",
      summary: `Deleted FAQ ${id}`,
    },
  });

  revalidatePath("/");
  revalidatePath("/faq");
  revalidatePath("/admin/faqs");
  revalidatePublicContent();
}

// 7. SETTINGS
export async function saveSettings(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();

  // Only keys the Settings / SEO screens are allowed to write. Anything
  // else in the post (a forged field, a reserved `chatbot_*`/`rl_*` key)
  // is dropped instead of silently upserted.
  const keys = filterSettingsKeys(Array.from(formData.keys()));
  const ignored = Array.from(formData.keys()).filter((k) => !keys.includes(k));

  // One transaction (P2-3): previously N sequential upserts — a failure
  // mid-loop left the settings half-saved with no way to tell which keys
  // landed. The audit row commits with the data it describes.
  const ops: Prisma.PrismaPromise<unknown>[] = keys.map((key) => {
    const val = formData.get(key) as string;
    return prisma.siteSetting.upsert({
      where: { key },
      update: { value: val },
      create: { key, value: val },
    });
  });
  ops.push(
    prisma.auditLog.create({
      data: {
        adminUserId: admin.id,
        adminName: admin.name,
        entityType: "SETTINGS",
        action: "UPDATE",
        summary:
          `Updated site settings: ${keys.join(", ")}` +
          (ignored.length ? ` (ignored ${ignored.length} non-settings field(s))` : ""),
      },
    })
  );
  await prisma.$transaction(ops);

  revalidatePath("/", "layout");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/seo");
  revalidatePublicContent();
}

// 8. LEGAL PAGES
export async function saveLegalPage(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();
  const slug = formData.get("slug") as string;
  const title = formData.get("title") as string;
  const body = formData.get("body") as string;

  await prisma.legalPage.upsert({
    where: { slug },
    update: { title, body },
    create: { slug, title, body, published: true },
  });

  await prisma.auditLog.create({
    data: {
      adminUserId: admin.id,
      adminName: admin.name,
      entityType: "LEGAL",
      entityId: slug,
      action: "UPDATE",
      summary: `Updated legal policy [${slug}]`,
    },
  });

  revalidatePath(`/${slug}`);
  revalidatePath("/admin/legal");
  revalidatePublicContent();
}

// 9. NAVIGATION
//
// These three used to live as inline `async () => { "use server"; … }`
// closures inside the navigation page with NO session check at all —
// middleware lets cookie-less requests through (src/middleware.ts) and the
// dashboard layout only runs on page GETs, not on action POSTs. They are
// now named actions behind `ensureAdmin()` with an audit row and a full
// public purge.

export async function createNavigationItem(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();
  const input = parseNavigationItemForm(formData);
  if (!input) throw new Error("Label and target URL are required.");

  // Append after the existing links instead of colliding on a fixed 99.
  const last = await prisma.navigationItem.aggregate({
    where: { location: input.location },
    _max: { sortOrder: true },
  });
  const sortOrder = (last._max.sortOrder ?? 0) + 1;

  const item = await prisma.navigationItem.create({
    data: {
      label: input.label,
      href: input.href,
      location: input.location,
      sortOrder,
      visible: input.visible,
      external: isExternalHref(input.href),
    },
  });

  await audit(admin, {
    entityType: "NAVIGATION",
    entityId: item.id,
    action: "CREATE",
    summary: `Created ${input.location} nav link: ${input.label} → ${input.href}`,
  });

  revalidatePath("/admin/navigation");
  revalidatePublicContent();
}

export async function updateNavigationItem(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();
  const id = String(formData.get("id") ?? "");
  const input = parseNavigationItemForm(formData);
  if (!id || !input) throw new Error("Missing navigation item or label/URL.");

  const existing = await prisma.navigationItem.findUnique({ where: { id } });
  if (!existing) return;

  await prisma.navigationItem.update({
    where: { id },
    data: {
      label: input.label,
      href: input.href,
      location: input.location,
      sortOrder: input.sortOrder,
      visible: input.visible,
      external: isExternalHref(input.href),
    },
  });

  await audit(admin, {
    entityType: "NAVIGATION",
    entityId: id,
    action: "UPDATE",
    summary: `Updated ${input.location} nav link: ${input.label} (order=${input.sortOrder}, visible=${input.visible})`,
  });

  revalidatePath("/admin/navigation");
  revalidatePublicContent();
}

export async function deleteNavigationItem(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const existing = await prisma.navigationItem.findUnique({ where: { id } });
  if (!existing) return;

  await prisma.navigationItem.delete({ where: { id } });

  await audit(admin, {
    entityType: "NAVIGATION",
    entityId: id,
    action: "DELETE",
    summary: `Deleted ${existing.location} nav link: ${existing.label} → ${existing.href}`,
  });

  revalidatePath("/admin/navigation");
  revalidatePublicContent();
}

// 10. MEDIA LIBRARY
// Same defect as navigation: inline closures that mutated MediaAsset with
// no session check, no audit row and no public purge (deleted assets stayed
// in cached page markup until the ISR TTL).

export async function createMediaAsset(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();

  const filename = String(formData.get("filename") ?? "").trim();
  const url = String(formData.get("url") ?? "").trim();
  const alt = String(formData.get("alt") ?? "").trim();
  const mimeType = String(formData.get("mimeType") ?? "").trim() || "image/jpeg";
  if (!filename || !url) throw new Error("Asset name and image URL are required.");

  const asset = await prisma.mediaAsset.create({
    data: { filename, url, alt, mimeType, sizeBytes: 250000 },
  });

  await audit(admin, {
    entityType: "MEDIA",
    entityId: asset.id,
    action: "CREATE",
    summary: `Registered media asset: ${filename}`,
  });

  revalidatePath("/admin/media");
  revalidatePublicContent();
}

export async function deleteMediaAsset(formData: FormData): Promise<void> {
  const admin = await ensureAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const existing = await prisma.mediaAsset.findUnique({ where: { id } });
  if (!existing) return;

  await prisma.mediaAsset.delete({ where: { id } });

  await audit(admin, {
    entityType: "MEDIA",
    entityId: id,
    action: "DELETE",
    summary: `Deleted media asset: ${existing.filename}`,
  });

  revalidatePath("/admin/media");
  // Public ISR pages may embed this URL — purge them so no broken image
  // survives in the cache.
  revalidatePublicContent();
}

// 11. CONTACT INBOX
// Every active role may triage messages (SUPPORT lives here), so this uses
// the session-only guard rather than the content guard.

export async function toggleContactMessageStatus(formData: FormData): Promise<void> {
  const admin = await ensureAdmin({ content: false });
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const message = await prisma.contactMessage.findUnique({ where: { id } });
  if (!message) return;

  const next = message.status === "UNREAD" ? "READ" : "UNREAD";
  await prisma.contactMessage.update({ where: { id }, data: { status: next } });

  await audit(admin, {
    entityType: "CONTACT_MESSAGE",
    entityId: id,
    action: "STATUS_CHANGE",
    summary: `Marked message from ${message.name} as ${next}`,
  });

  revalidatePath("/admin/messages");
}

// 12. ADMIN STAFF ACCOUNTS
// The inline creator on Admin → Users had NO auth check whatsoever: any
// same-origin POST could mint a SUPER_ADMIN account. Creation is now
// restricted to SUPER_ADMIN, audited, and the requested role is normalised
// through the allowlist.

export async function createAdminUser(formData: FormData): Promise<void> {
  const admin = await ensureAdmin({ content: false });
  if (!canManageAdminAccounts(admin.role)) {
    throw new Error("Only a Super Administrator can create staff accounts.");
  }

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "")
    .toLowerCase()
    .trim();
  const password = String(formData.get("password") ?? "");
  const role = normalizeAdminAccountRole(formData.get("role"));

  if (!name || !email || password.length < 8) {
    throw new Error("Name, email and a password of at least 8 characters are required.");
  }

  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing) throw new Error("An account with that email already exists.");

  const passwordHash = await bcrypt.hash(password, 10);
  const created = await prisma.adminUser.create({
    data: { name, email, passwordHash, role, active: true },
  });

  await audit(admin, {
    entityType: "ADMIN_USER",
    entityId: created.id,
    action: "CREATE",
    summary: `Created staff account ${email} with role ${role}`,
  });

  revalidatePath("/admin/users");
}
