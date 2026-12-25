import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "@/ui/feedback";
import { Speed } from "@/ui/speed";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });

export const metadata: Metadata = { title: { default: "WePosted", template: "%s | WePosted" }, description: "From strategy to publishing, WePosted manages your social media for you." };
export const viewport: Viewport = { themeColor: "#ffffff", colorScheme: "only light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={inter.variable}><body><Toaster>{children}</Toaster>{process.env.VERCEL && <Speed />}</body></html>;
}
