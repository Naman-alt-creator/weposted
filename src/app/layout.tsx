import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { SITE } from "@/core/site";
import { Toaster } from "@/ui/feedback";
import { Speed } from "@/ui/speed";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });

export const metadata: Metadata = { metadataBase: new URL(SITE), title: { default: "WePosted", template: "%s | WePosted" }, description: "From strategy to publishing, WePosted manages your social media for you." };
export const viewport: Viewport = { themeColor: "#F7F6F3" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // theme.js sets data-theme on <html> before React starts, so React is told not to mind it.
  return <html lang="en" className={inter.variable} suppressHydrationWarning><head><script src="/theme.js" /></head><body><Toaster>{children}</Toaster>{process.env.VERCEL && <Speed />}</body></html>;
}
