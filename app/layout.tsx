import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "AL-Architect - Build Business Central Apps Instantly",
  description: "Generate ready-to-deploy AL-Go projects for Business Central extensions through AI-powered conversation.",
};

import { UserBadge } from "@/components/user-badge";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${inter.variable} antialiased`}
      >
        <UserBadge />
        {children}
      </body>
    </html>
  );
}
