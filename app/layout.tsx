import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { SessionProvider } from "next-auth/react";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "RSM Solution Nexus - Digital Solutions OS",
  description: "The central operating system for AI-driven Business Central development, DevOps management, and Agent orchestration.",
};

import { AgentConfigProvider } from "@/shared/lib/context/agent-config-context";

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
        <SessionProvider>
            <AgentConfigProvider>
                {children}
            </AgentConfigProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
