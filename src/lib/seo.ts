import type { Metadata } from "next";

/**
 * Shared metadata builder for public pages — keeps titles, descriptions,
 * canonical URLs and Open Graph tags consistent across the site without
 * repeating boilerplate in every route.
 *
 * `path` is the site-absolute route (e.g. "/about"); it becomes both the
 * canonical URL and the og:url.
 */
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://suzzmed.local";
const SITE_NAME = "Suzzmed Healthcare";

export function pageMetadata(options: {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
  type?: "website" | "article";
}): Metadata {
  const url = `${siteUrl}${options.path}`;
  const fullTitle = `${options.title} | ${SITE_NAME}`;

  return {
    title: options.title,
    description: options.description,
    alternates: { canonical: url },
    ...(options.noindex ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title: fullTitle,
      description: options.description,
      url,
      siteName: SITE_NAME,
      locale: "en_IN",
      type: options.type ?? "website",
    },
    twitter: {
      card: "summary",
      title: fullTitle,
      description: options.description,
    },
  };
}

export { siteUrl };
