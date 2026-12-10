import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SmoothScrollProvider } from "@/components/SmoothScrollProvider";
import { ChatbotMount } from "@/components/chatbot/ChatbotMount";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://suzzmed.local";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Suzzmed Healthcare | Care Designed Around You",
    template: "%s | Suzzmed Healthcare",
  },
  description:
    "Evidence-informed telehealth programs tailored to medical weight management, men's vitality, women's hormonal balance, and cellular longevity.",
  keywords: [
    "telehealth",
    "weight management",
    "GLP-1",
    "men's vitality",
    "women's wellness",
    "metabolic care",
    "doctor consultations",
  ],
  authors: [{ name: "Suzzmed Clinical Team" }],
  openGraph: {
    siteName: "Suzzmed Healthcare",
    locale: "en_IN",
    type: "website",
    url: siteUrl,
  },
  twitter: { card: "summary" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      {/* Font preloads (P2-6): both woff2 files are the only fonts the CSS
          references; hoisted into <head> by React so the font request starts
          with the HTML parse instead of after CSS + layout. */}
      <link
        rel="preload"
        as="font"
        type="font/woff2"
        href="/fonts/red-hat-text-400.woff2"
        crossOrigin="anonymous"
      />
      <link
        rel="preload"
        as="font"
        type="font/woff2"
        href="/fonts/onest-500.woff2"
        crossOrigin="anonymous"
      />
      <body className="antialiased min-h-screen bg-[#F8F9F6] text-[#242824]">
        <SmoothScrollProvider>{children}</SmoothScrollProvider>
        <ChatbotMount />
      </body>
    </html>
  );
}
