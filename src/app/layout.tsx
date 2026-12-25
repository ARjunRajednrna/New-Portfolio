import type { Metadata } from "next";
import { Cormorant, Outfit } from "next/font/google";
import ExperienceShell from "@/components/ExperienceShell";
import { profile } from "@/data/portfolioData";
import "./globals.css";
import "../surge/portfolio.css";
import "../components/sections/sections.css";

const display = Cormorant({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

const sans = Outfit({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: `${profile.name} – ${profile.role}`, template: `%s – ${profile.name}` },
  description:
    `${profile.role} in ${profile.location}, working with Next.js, React, Node.js and TypeScript. Dive in and find what is down there.`,
};

/** Immersive WebGL shell is intentionally client-gated. */
export const instant = false;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${sans.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <ExperienceShell>{children}</ExperienceShell>
      </body>
    </html>
  );
}
