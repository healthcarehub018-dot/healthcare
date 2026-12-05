import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Doctor Panel",
  description: "Suzzmed clinical workspace.",
  robots: { index: false, follow: false },
};

export default function DoctorRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
