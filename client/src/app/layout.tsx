import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClinicPulse -Appointments & Live Queue",
  description:
    "Healthcare appointment booking and real-time serial queue management",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
