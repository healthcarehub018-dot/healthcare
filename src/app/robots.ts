import { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://suzzmed.local";

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin/", "/api/", "/cart", "/checkout", "/account", "/my-account", "/forgot-password", "/reset-password", "/assessment/success"],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
