import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { SITE } from "@/core/site";
import { Toaster } from "@/ui/feedback";
import { Speed } from "@/ui/speed";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });

export const metadata: Metadata = { metadataBase: new URL(SITE), title: { default: "WePosted", template: "%s | WePosted" }, description: "WePosted does social and organic marketing for you." };
export const viewport: Viewport = { colorScheme: "dark", themeColor: "#060605" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={inter.variable} suppressHydrationWarning /* menu.js marks it for people who are signed in */><body><Toaster>{children}</Toaster>{process.env.VERCEL && <Speed />}</body></html>;
}
