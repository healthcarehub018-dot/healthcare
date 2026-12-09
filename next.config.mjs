/**
 * Content-Security-Policy for Suzzmed Healthcare.
 *
 * The app loads no third-party scripts, analytics, fonts or embeds
 * (verified: no <Script>, gtag, iframes or cross-origin fetch in src/),
 * so the policy can be strict while staying compatible:
 *  - scripts/styles: self + inline (Next.js App Router ships inline
 *    bootstrap/RSC scripts; nonces would require middleware + streaming)
 *  - images: self, data:/blob: (next/image placeholders) and
 *    images.unsplash.com (already in images.remotePatterns)
 *  - dev adds 'unsafe-eval' for the webpack dev server
 *
 * Flip REPORT_ONLY to true to audit violations without breaking pages.
 */
const REPORT_ONLY = false;

function buildCsp() {
  const dev = process.env.NODE_ENV !== "production";
  const scriptSrc = ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])];
  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://images.unsplash.com",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  async headers() {
    const csp = buildCsp();
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: REPORT_ONLY
              ? "Content-Security-Policy-Report-Only"
              : "Content-Security-Policy",
            value: csp,
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "X-XSS-Protection",
            value: "1; mode=block",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
